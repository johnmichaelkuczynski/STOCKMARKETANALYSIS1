import { and, asc, desc, eq, isNull } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  diagnosticItemsTable,
  freshQuestionHistoryTable,
  lecturesTable,
  problemsTable,
  topicsTable,
} from "@workspace/db";
import { chatJson, TEXT_MODEL } from "./ai";
import {
  hasSubstantiveStructuralFingerprint,
  hasValidMultipleChoiceOptions,
  normalizeQuestionText,
  otherCandidates,
  scopedComparators,
  structuralFingerprintCollisionIndices,
} from "./questionSafety";

type Blueprint = {
  problemId: number;
  topicId: number;
  position: number;
  responseType: "essay" | "short_answer" | "multiple_choice";
  responseFormat: "one_sentence" | "one_to_three_sentences" | "one_paragraph" | "multiple_choice";
};

export type FreshQuestion = Blueprint & {
  prompt: string;
  options: string[] | null;
  correctAnswer: string;
  explanation: string;
  semanticFingerprint: string;
};

type GeneratedItem = {
  position: number;
  prompt: string;
  options: string[] | null;
  correctAnswer: string;
  explanation: string;
  semanticFingerprint: string;
};

function parseGenerated(value: unknown): { questions: GeneratedItem[] } {
  // Some models occasionally omit the requested wrapper or use the common
  // "items" wrapper despite an explicit contract. Normalize only those root
  // shapes; every substantive field remains mandatory and is validated below.
  const candidate =
    Array.isArray(value)
      ? value
      : typeof value === "object" && value !== null
        ? ((value as { questions?: unknown; items?: unknown }).questions ??
          (value as { items?: unknown }).items)
        : undefined;
  if (!Array.isArray(candidate)) throw new Error("generated schema: root shape");
  const questions = candidate.map((raw): GeneratedItem => {
    if (typeof raw !== "object" || raw === null)
      throw new Error("generated schema: item shape");
    const item = raw as Record<string, unknown>;
    if (!Number.isInteger(item.position))
      throw new Error("generated schema: item position");
    if (typeof item.prompt !== "string")
      throw new Error("generated schema: item prompt");
    if (typeof item.correctAnswer !== "string")
      throw new Error("generated schema: item key");
    if (typeof item.explanation !== "string")
      throw new Error("generated schema: item explanation");
    if (typeof item.semanticFingerprint !== "string")
      throw new Error("generated schema: item fingerprint");
    const options = item.options === undefined ? null : item.options;
    if (
      options !== null &&
      (!Array.isArray(options) || !options.every((option) => typeof option === "string"))
    ) {
      throw new Error("generated schema: item options");
    }
    return {
      position: item.position as number,
      prompt: item.prompt,
      options: options as string[] | null,
      correctAnswer: item.correctAnswer,
      explanation: item.explanation,
      semanticFingerprint: item.semanticFingerprint,
    };
  });
  return { questions };
}

function sentenceCount(value: string): number {
  return value
    .trim()
    .split(/[.!?]+(?:\s|$)/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

function normalizedPrompt(value: string): string {
  return normalizeQuestionText(value);
}

function validateQuestion(question: FreshQuestion): string | null {
  if (question.prompt.trim().length < 30) return "question prompt is too short";
  if (!question.correctAnswer.trim()) return "answer key is empty";
  if (question.explanation.trim().length < 20) return "explanation is too short";
  if (!/^scenario:/i.test(question.prompt.trim()))
    return "question must begin with a concrete Scenario:";
  if (
    /\b(?:which|what)\s+(?:options\s+)?(?:concept|idea|principle|law|theory|mechanism|term|label|formulation|stage)\b/i.test(
      question.prompt,
    ) ||
    /\bwhat does (?:this|the) (?:pattern|case|scenario|sequence) (?:illustrate|demonstrate|show)\b/i.test(
      question.prompt,
    )
  ) {
    return "question must test reasoning rather than ask the learner to identify a named concept";
  }
  if (question.responseType === "multiple_choice") {
    if (!hasValidMultipleChoiceOptions(question.options, question.correctAnswer))
      return "multiple-choice questions require exactly two or three distinct nonempty options and an exact displayed key";
  } else {
    if (question.options !== null) return "written questions must not include options";
    if (question.responseFormat === "one_sentence" && !/exactly one sentence/i.test(question.prompt))
      return "one-sentence requirement missing from prompt";
    if (
      question.responseFormat === "one_to_three_sentences" &&
      !/one to three sentences/i.test(question.prompt)
    )
      return "one-to-three sentence requirement missing from prompt";
    if (
      question.responseFormat === "one_paragraph" &&
      !/one paragraph of five to seven sentences/i.test(question.prompt)
    )
      return "paragraph-length requirement missing from prompt";
    const answerSentences = sentenceCount(question.correctAnswer);
    if (question.responseFormat === "one_sentence" && answerSentences !== 1)
      return "one-sentence question needs a one-sentence answer key";
    if (
      question.responseFormat === "one_to_three_sentences" &&
      (answerSentences < 1 || answerSentences > 3)
    )
      return "one-to-three sentence question needs a matching answer key";
    if (
      question.responseFormat === "one_paragraph" &&
      (answerSentences < 5 || answerSentences > 7)
    )
      return "paragraph question needs a five-to-seven sentence answer key";
  }
  if (!hasSubstantiveStructuralFingerprint(question.semanticFingerprint))
    return "semantic fingerprint must contain substantive structure, relationships, sequence, decisive evidence, and reasoning task fields";
  return null;
}

/**
 * Produces an entire fresh, validated question set. Seed rows only supply
 * structural fields below; their learner-facing prompt/options/key are never
 * included in the generation prompt or returned from this service.
 */
export async function generateFreshQuestions(
  assignmentId: number,
  purpose: "assignment" | "assignment_practice" = "assignment",
  dependencies: {
    database?: typeof db;
    generateJson?: typeof chatJson;
  } = {},
): Promise<FreshQuestion[]> {
  const database = dependencies.database ?? db;
  const generateJson = dependencies.generateJson ?? chatJson;
  const [assignment] = await database
    .select()
    .from(assignmentsTable)
    .where(eq(assignmentsTable.id, assignmentId));
  if (!assignment) throw new Error("assignment not found");

  const seedRows = await database
    .select({
      problemId: problemsTable.id,
      topicId: problemsTable.topicId,
      position: problemsTable.position,
      responseType: problemsTable.responseType,

      lecture: lecturesTable.body,
      topicTitle: topicsTable.title,
    })
    .from(problemsTable)
    .leftJoin(lecturesTable, eq(lecturesTable.topicId, problemsTable.topicId))
    .leftJoin(topicsTable, eq(topicsTable.id, problemsTable.topicId))
    .where(eq(problemsTable.assignmentId, assignmentId))
    .orderBy(asc(problemsTable.position));
  const expectedCounts: Record<string, number> = {
    homework: 12,
    test: 13,
    midterm: 13,
    final: 13,
  };
  const expectedCount = expectedCounts[assignment.kind];
  // Do not silently accept a malformed or newly introduced assignment kind:
  // each graded kind needs an intentional structural blueprint count.
  if (expectedCount === undefined)
    throw new Error(`unsupported assignment kind for question generation: ${assignment.kind}`);
  if (seedRows.length !== expectedCount)
    throw new Error("assignment question blueprint count is invalid");

  const blueprints: Blueprint[] = seedRows.map((row) => ({
    problemId: row.problemId,
    topicId: row.topicId,
    position: row.position,
    responseType: row.responseType as Blueprint["responseType"],
    responseFormat: row.responseType === "multiple_choice" ? "multiple_choice" : row.responseType === "short_answer" ? "one_sentence" : assignment.kind === "final" && row.position === 12 ? "one_paragraph" : "one_to_three_sentences",
  }));
  const courseReadings = [...new Set(seedRows.map(r=>r.lecture))].join("\n\n");
  const lectureContext = seedRows.map((row) => ({
    position: row.position,
    topic: row.topicTitle,
    lecture: assignment.kind === "final" && row.position === 12 ? courseReadings : row.lecture ?? "",
    focus: assignment.kind === "final" && row.position === 12 ? "Explain why a correct directional forecast can lose money using time value, theta, vega and implied volatility in a new case" : row.topicTitle?.startsWith("Option pricing") ? ["intrinsic vs time value", "pricing inputs and implied volatility", "expected payoff and assumptions", "delta and gamma", "theta and expiration", "vega and volatility crush", "short vs long maturities", "direction vs profit"][row.position % 8] : ["comparing IV and RV", "volatility risk premium", "crash risk for sellers", "IV history", "post-crash shares versus calls", "forecast versus outcome", "risk of rare losses"][row.position % 7],
  }));
  const [legacy, diagnosticLegacy, history] = await Promise.all([
    database
      .select({ prompt: problemsTable.prompt, topicId: problemsTable.topicId })
      .from(problemsTable)
      .orderBy(asc(problemsTable.id)),
    database
      .select({ prompt: diagnosticItemsTable.prompt })
      .from(diagnosticItemsTable)
      .where(isNull(diagnosticItemsTable.attemptId)),
    database
      .select({
        prompt: freshQuestionHistoryTable.prompt,
        semanticFingerprint: freshQuestionHistoryTable.semanticFingerprint,
        topicId: freshQuestionHistoryTable.topicId,
        purpose: freshQuestionHistoryTable.purpose,
      })
      .from(freshQuestionHistoryTable)
      .orderBy(desc(freshQuestionHistoryTable.createdAt)),
  ]);
  // Structural comparison is topic-scoped below, but literal repetition is
  // forbidden globally, including across unrelated topics and purposes.
  const globalExactPrompts = new Set(
    [...legacy, ...diagnosticLegacy, ...history].map((row) => normalizedPrompt(row.prompt)),
  );

  const rounds = 8;
  type FailureCategory =
    | "model/json-parse"
    | "schema"
    | "count/positions"
    | "format-validation"
    | "novelty-schema"
    | "novelty-rejection"
    | "novelty-rejected-items"
    | "selective-repair-rounds";
  const failures: Record<FailureCategory, number> = {
    "model/json-parse": 0,
    schema: 0,
    "count/positions": 0,
    "format-validation": 0,
    "novelty-schema": 0,
    "novelty-rejection": 0,
    "novelty-rejected-items": 0,
    "selective-repair-rounds": 0,
  };
  const generatedByPosition = new Map<number, FreshQuestion>();
  let positionsToGenerate = blueprints.map((blueprint) => blueprint.position);
  let repairReasons = new Map<number, string>();
  for (let pass = 1; pass <= rounds; pass++) {
    if (positionsToGenerate.length < blueprints.length) {
      failures["selective-repair-rounds"] += 1;
    }
    let failureStage: FailureCategory = "model/json-parse";
    try {
      const requestedPositions = new Set(positionsToGenerate);
      const requestedBlueprints = blueprints.filter((blueprint) =>
        requestedPositions.has(blueprint.position),
      );
      const rawGenerated = await generateJson(
          'You create rigorous, original options and volatility assessment questions. Return only exactly one JSON object with this shape: {"questions":[{"position":number,"prompt":string,"options":string[]|null,"correctAnswer":string,"explanation":string,"semanticFingerprint":string}]}. Do not use alternate field names, root arrays, "items", or additional wrappers.',
          JSON.stringify({
            task:
              'Create exactly one NEW scenario-based question for every supplied blueprint and return exactly {"questions":[...]} with position, prompt, options, correctAnswer, explanation, and semanticFingerprint on every item. Use options:null for written questions. Use only the lecture text as teaching source. Do not reuse or paraphrase any pre-existing question. Include a semanticFingerprint that describes abstract scenario structure, relationships, event sequence, decisive evidence, and reasoning task without names or cosmetic wording. For repair directives, replace the rejected structure with a meaningfully different combination of relationship roles/dynamics, event sequence, decisive evidence, and required inference; changing names or cosmetic wording is never sufficient. Do not use alternate field names or wrappers.',
            rules: [
              "multiple_choice: exactly two or three plausible options; correctAnswer must be exactly one option string",
              "one_sentence: prompt explicitly says 'Answer in exactly one sentence.'",
              "one_to_three_sentences: prompt explicitly says 'Answer in one to three sentences.'",
              "one_paragraph: prompt explicitly says 'Write one paragraph of five to seven sentences.'",
              "The correctAnswer must itself obey the requested written-answer sentence count.",
              "Every item needs a concrete scenario and requires options reasoning, not definition recall.",
              "Begin every prompt with 'Scenario:' so the concrete case is explicit.",
              "Explanation must explain why the key follows from the scenario.",
               "Every question and answer must be fully supportable from the supplied antecedent lecture plus the facts stated in the scenario; never require outside knowledge.",
               "Test the underlying idea through the case rather than asking learners to recall the name of a law, rule, theory, principle, mechanism, stage, or technical label.",
               "Minimize named labels. If an unfamiliar label is absolutely necessary and does not appear in the supplied lecture, define it plainly inside the question before asking the learner to use it.",
               "Never use stems such as 'Which concept/idea/principle/formulation is this?' or 'What does this illustrate?'. Ask which complete explanation is best supported by the case.",
               "Multiple-choice options must be complete plain-language explanations. Even a term introduced in the lecture must not be the clue that selects the answer; if included at all, place it after the explanation as secondary vocabulary.",
               "Use generic roles such as 'an investor', 'a trader', or 'a seller' instead of unnecessary personal names, organizations, products, or invented named entities.",
            ],
            blueprints: requestedBlueprints.map(({ problemId: _ignored, ...blueprint }) => blueprint),
            lectures: lectureContext.filter((lecture) => requestedPositions.has(lecture.position)),
            repairDirectives:
              pass === 1
                ? []
                : requestedBlueprints.map((blueprint) => ({
                    position: blueprint.position,
                    abstractReason: repairReasons.get(blueprint.position) ?? "insufficient structural difference",
                    priorSemanticFingerprint:
                      generatedByPosition.get(blueprint.position)?.semanticFingerprint ?? null,
                  })),
            forbiddenRecentStructures: requestedBlueprints.map((blueprint) => ({
              position: blueprint.position,
              semanticFingerprints: history
              .filter((row) =>
                scopedComparators(history, blueprint.topicId, purpose).includes(row),
              )
                .slice(0, 20)
                .map((row) => row.semanticFingerprint),
            })),
            acceptedSameBatchFingerprints: [...generatedByPosition.values()]
              .filter((question) => !requestedPositions.has(question.position))
              .map((question) => ({
                position: question.position,
                semanticFingerprint: question.semanticFingerprint,
              })),
          }),
          TEXT_MODEL,
          16_000,
        );
      failureStage = "schema";
      const generated = parseGenerated(rawGenerated).questions;
      const requestedGenerated = generated.filter((item) =>
        requestedPositions.has(item.position),
      );
      const pendingPositions: number[] = [];
      let hadCountIssue = false;
      let hadFormatIssue = false;
      for (const blueprint of requestedBlueprints) {
        const matches = requestedGenerated.filter(
          (item) => item.position === blueprint.position,
        );
        if (matches.length !== 1) {
          hadCountIssue = true;
          pendingPositions.push(blueprint.position);
          repairReasons.set(
            blueprint.position,
            "Return exactly one complete question for this missing or duplicated position.",
          );
          continue;
        }
        const replacement = { ...blueprint, ...matches[0] } as FreshQuestion;
        const invalidReason = validateQuestion(replacement);
        if (invalidReason) {
          hadFormatIssue = true;
          pendingPositions.push(blueprint.position);
          repairReasons.set(blueprint.position, invalidReason);
          continue;
        }
        // Preserve every uniquely returned, valid replacement even when the
        // same model response omitted or malformed another requested position.
        // The next bounded round then requests only the unresolved positions.
        generatedByPosition.set(replacement.position, replacement);
      }
      if (hadCountIssue) failures["count/positions"] += 1;
      if (hadFormatIssue) failures["format-validation"] += 1;
      if (pendingPositions.length > 0) {
        positionsToGenerate = pendingPositions;
        continue;
      }
      const questions = blueprints.map((blueprint) => generatedByPosition.get(blueprint.position)!);
      if (questions.some((question) => !question)) {
        failures["count/positions"] += 1;
        continue;
      }
      const wholeSetInvalid = questions
        .map(validateQuestion)
        .filter((reason): reason is string => !!reason);
      if (wholeSetInvalid.length) {
        failures["format-validation"] += 1;
        continue;
      }
      const sameBatchCounts = new Map<string, number>();
      for (const question of questions) {
        const normalized = normalizedPrompt(question.prompt);
        sameBatchCounts.set(normalized, (sameBatchCounts.get(normalized) ?? 0) + 1);
      }
      const exactRejections = questions
        .filter((question) => {
          const normalized = normalizedPrompt(question.prompt);
          return globalExactPrompts.has(normalized) || (sameBatchCounts.get(normalized) ?? 0) > 1;
        })
        .map((question) => ({
          position: question.position,
          reason: "The normalized prompt is an exact repetition; replace its complete case structure.",
        }));
      if (exactRejections.length > 0) {
        failures["novelty-rejection"] += 1;
        failures["novelty-rejected-items"] += exactRejections.length;
        positionsToGenerate = exactRejections.map((rejection) => rejection.position);
        repairReasons = new Map(
          exactRejections.map((rejection) => [rejection.position, rejection.reason]),
        );
        continue;
      }
      const structuralRejections = questions.flatMap((question) => {
        const scopedHistory = scopedComparators(history, question.topicId, purpose);
        const sameTopicOthers = otherCandidates(
          questions,
          question.position,
          (candidate) => candidate.topicId === question.topicId,
        );
        const collision = structuralFingerprintCollisionIndices(
          [{ semanticFingerprint: question.semanticFingerprint }],
          [
            ...scopedHistory.map((row) => row.semanticFingerprint),
            ...sameTopicOthers.map((row) => row.semanticFingerprint),
          ],
        );
        return collision.length
          ? [{
              position: question.position,
              reason:
                "The abstract case structure repeats same-stream history or another same-topic candidate; replace roles, sequence, evidence, and inference.",
            }]
          : [];
      });
      if (structuralRejections.length > 0) {
        failures["novelty-rejection"] += 1;
        failures["novelty-rejected-items"] += structuralRejections.length;
        positionsToGenerate = structuralRejections.map(({ position }) => position);
        repairReasons = new Map(
          structuralRejections.map(({ position, reason }) => [position, reason]),
        );
        continue;
      }
      failureStage = "model/json-parse";
      const noveltyRaw = await generateJson<unknown>(
        "You are a strict semantic novelty judge. Return JSON only.",
        JSON.stringify({
          task:
             "Judge both antecedent grounding and semantic novelty. GROUNDING IS MANDATORY: reject any candidate whose prompt, options, key, or explanation requires a fact or principle not stated or reasonably inferable from its supplied antecedent reading and scenario. Reject stems asking which concept, idea, principle, law, theory, mechanism, term, label, formulation, or stage a case illustrates. Reject terminology/name recall and gratuitous named labels even when the reading introduced them. Multiple-choice options must stand as complete plain-language explanations; a learner must not be able to answer merely by matching a remembered label. A label absent from the reading is allowed only when the question itself immediately defines it in plain language, making the answer derivable without outside knowledge. Reject unnecessary personal names, organizations, products, or invented named entities when a generic role would express the same case. Prefer testing the underlying idea without naming it. For novelty, compare each candidate only against generated comparators inside its own comparison group; NEVER compare a candidate with itself or unrelated topics/purposes. Sharing a concept or response format alone is NOT duplication. Reject only when the concrete case substantially matches across relationship roles/dynamics, event sequence, decisive evidence, and required inference. Changed names and cosmetic wording never establish novelty. For every grounding or novelty rejection return its position and a concise abstract repair reason without quoting comparator text. Return no rejection for accepted positions.",
          comparisonGroups: questions.map((question) => ({
            candidate: {
              position: question.position,
              topicId: question.topicId,
              prompt: question.prompt,
               options: question.options,
               correctAnswer: question.correctAnswer,
               explanation: question.explanation,
              semanticFingerprint: question.semanticFingerprint,
            },
             antecedentReading: lectureContext.find(
               (lecture) => lecture.position === question.position,
             ),
            otherSameTopicCandidates: questions
              .filter((other) =>
                otherCandidates(questions, question.position, (candidate) =>
                  candidate.topicId === question.topicId,
                ).includes(other),
              )
              .map((other) => ({
                position: other.position,
                prompt: other.prompt,
                semanticFingerprint: other.semanticFingerprint,
              })),
            priorComparators: {
              purpose,
              recentPurposeHistory: history
                .filter((row) =>
                  scopedComparators(history, question.topicId, purpose).includes(row),
                )
                .slice(0, 40)
                .map(({ semanticFingerprint }) => ({ semanticFingerprint })),
            },
          })),
          response: {
            accepted: "boolean; true only when rejections is empty",
            rejections: [{ position: "number", reason: "abstract string with no quoted prompt wording" }],
          },
        }),
        TEXT_MODEL,
      );
      failureStage = "novelty-schema";
      if (
        typeof noveltyRaw !== "object" ||
        noveltyRaw === null ||
        typeof (noveltyRaw as { accepted?: unknown }).accepted !== "boolean"
      ) {
        failures["novelty-schema"] += 1;
        continue;
      }
      const novelty = noveltyRaw as {
        accepted: boolean;
        rejections?: Array<{ position: number; reason: string }>;
      };
      if (
        !Array.isArray(novelty.rejections) ||
          novelty.rejections.some(
            (rejection) =>
              !Number.isInteger(rejection?.position) ||
              !generatedByPosition.has(rejection.position) ||
              typeof rejection?.reason !== "string" ||
              !rejection.reason.trim(),
          ) ||
        new Set(novelty.rejections.map((rejection) => rejection.position)).size !==
          novelty.rejections.length
      ) {
        failures["novelty-schema"] += 1;
        continue;
      }
      if (novelty.accepted && novelty.rejections.length === 0) {
        return questions;
      }
      if (!novelty.accepted && novelty.rejections.length > 0) {
        failures["novelty-rejection"] += 1;
        failures["novelty-rejected-items"] += novelty.rejections.length;
        positionsToGenerate = novelty.rejections.map((rejection) => rejection.position);
        repairReasons = new Map(
          novelty.rejections.map((rejection) => [
            rejection.position,
            // This text is used only as an internal repair directive and is
            // never logged or returned by the API.
            rejection.reason.slice(0, 500),
          ]),
        );
        continue;
      }
      failures["novelty-schema"] += 1;
    } catch {
      failures[failureStage] += 1;
    }
  }
  // Rejection details may quote comparison-bank content, so retain them only
  // inside retries and never expose them in an API error.
  throw new Error(
    `Unable to produce a validated semantically novel question set after ${rounds} bounded rounds; failure categories=${JSON.stringify(failures)}`,
  );
}

/** Generate one adaptive-practice item without consulting a seeded question. */
export async function generateFreshPracticeQuestion(input: {
  topicId: number;
  format: Blueprint["responseFormat"];
  difficultyLabel: string;
  userRequest: string;
}, dependencies: {
  database?: typeof db;
  generateJson?: typeof chatJson;
} = {}): Promise<FreshQuestion> {
  const database = dependencies.database ?? db;
  const generateJson = dependencies.generateJson ?? chatJson;
  const [topic] = await database
    .select()
    .from(topicsTable)
    .where(eq(topicsTable.id, input.topicId));
  if (!topic) throw new Error("practice topic not found");
  const [lecture] = await database
    .select({ body: lecturesTable.body })
    .from(lecturesTable)
    .where(eq(lecturesTable.topicId, input.topicId));
  if (!lecture) throw new Error("practice lecture not found");

  const [allGeneratedHistory, semanticHistory, legacy, diagnosticLegacy] = await Promise.all([
    database
      .select({ prompt: freshQuestionHistoryTable.prompt })
      .from(freshQuestionHistoryTable)
      .orderBy(desc(freshQuestionHistoryTable.createdAt)),
    database
      .select({
        semanticFingerprint: freshQuestionHistoryTable.semanticFingerprint,
      })
      .from(freshQuestionHistoryTable)
      .where(
        and(
          eq(freshQuestionHistoryTable.topicId, input.topicId),
          eq(freshQuestionHistoryTable.purpose, "topic_practice"),
        ),
      )
      .orderBy(desc(freshQuestionHistoryTable.createdAt))
      .limit(40),
    database
      .select({ prompt: problemsTable.prompt })
      .from(problemsTable)
      .orderBy(asc(problemsTable.id)),
    database
      .select({ prompt: diagnosticItemsTable.prompt })
      .from(diagnosticItemsTable)
      .where(isNull(diagnosticItemsTable.attemptId)),
  ]);
  const responseType =
    input.format === "multiple_choice"
      ? "multiple_choice"
      : input.format === "one_paragraph"
        ? "essay"
        : "short_answer";
  const blueprint: Blueprint = {
    problemId: 0,
    topicId: topic.id,
    position: 0,
    responseType,
    responseFormat: input.format,
  };
  let lastReason = "unknown generation failure";
  const failures = {
    modelOrJson: 0,
    schema: 0,
    format: 0,
    exactCollision: 0,
    grounding: 0,
    novelty: 0,
    malformedReview: 0,
  };
  for (let pass = 0; pass < 8; pass++) {
    try {
      const raw = await generateJson<{ question?: GeneratedItem }>(
        "You create rigorous, original options and volatility practice questions. Return JSON only.",
        JSON.stringify({
          task:
            'Create one fresh scenario-based application question using only the supplied lecture. Return exactly one JSON object shaped {"question":{"position":number,"prompt":string,"options":string[]|null,"correctAnswer":string,"explanation":string,"semanticFingerprint":string}} with no alternate field names or wrappers. It must be semantically new, not merely a renamed or cosmetically reworded prior case. Before drafting, compare against every forbidden fingerprint and choose a case that differs from each one in at least three of four dimensions: relationships, sequence, decisive evidence, and reasoning task. Supply a semanticFingerprint describing scenario structure, relationships, event sequence, decisive evidence, and reasoning task.',
          topic: topic.title,
          lecture: lecture.body,
          difficulty: input.difficultyLabel,
          learnerRequest: input.userRequest || null,
          responseFormat: input.format,
          rules: [
            "Begin the prompt with 'Scenario:'.",
            "multiple_choice has exactly two or three distinct, nonempty plausible options and correctAnswer exactly equals one option.",
            "one_sentence says 'Answer in exactly one sentence.' and has a one-sentence key.",
            "one_to_three_sentences says 'Answer in one to three sentences.' and has a matching key.",
            "one_paragraph says 'Write one paragraph of five to seven sentences.' and has a five-to-seven-sentence key.",
            "Require application to decisive case evidence, never definition recall.",
             "The question and answer must be completely supportable from the supplied lecture and scenario; never require outside knowledge.",
             "Test the underlying idea instead of asking for the name of a law, rule, theory, principle, mechanism, stage, or technical label.",
             "Minimize named labels. If an unfamiliar label is indispensable and absent from the lecture, define it plainly inside the question.",
             "Never ask which concept, idea, principle, formulation, mechanism, or stage the case illustrates; ask which complete plain-language explanation is best supported.",
             "MC options must be complete plain-language explanations, not bare labels or label-led clues.",
             "Use generic roles rather than unnecessary personal names, organizations, products, or invented named entities.",
          ],
          forbiddenRecentStructures: semanticHistory
            .slice(0, 20)
            .map(({ semanticFingerprint }) => semanticFingerprint),
          priorRejectionReason: pass ? lastReason : null,
          response: { question: { position: 0, prompt: "", options: null, correctAnswer: "", explanation: "", semanticFingerprint: "" } },
        }),
        TEXT_MODEL,
      );
      if (!raw.question) {
        failures.schema += 1;
        lastReason = "LLM response has no question";
        continue;
      }
      const question = { ...blueprint, ...raw.question } as FreshQuestion;
      const invalid = validateQuestion(question);
      if (invalid) {
        failures.format += 1;
        lastReason = invalid;
        continue;
      }
      const normalized = normalizedPrompt(question.prompt);
      if (
        allGeneratedHistory.some((row) => normalizedPrompt(row.prompt) === normalized) ||
        legacy.some((row) => normalizedPrompt(row.prompt) === normalized) ||
        diagnosticLegacy.some((row) => normalizedPrompt(row.prompt) === normalized)
      ) {
        failures.exactCollision += 1;
        lastReason =
          "The normalized prompt is an exact repetition; replace its complete case structure.";
        continue;
      }
      const review = await generateJson<{
        accepted?: unknown;
        groundingAccepted?: unknown;
        noveltyAccepted?: unknown;
        noveltyComparatorIndex?: unknown;
        noveltyMatchedDimensions?: unknown;
      }>(
        "You are a strict antecedent-grounding and semantic-novelty judge. Return JSON only.",
        JSON.stringify({
          task:
             "Accept only if BOTH conditions hold. First, the prompt, options, key, and explanation must be fully answerable from the supplied antecedent lecture plus scenario facts, without outside knowledge or terminology recall. Reject stems asking which concept, idea, principle, formulation, mechanism, term, or stage the case illustrates. Reject gratuitous named labels even when introduced; MC options must be complete plain-language explanations and cannot use a remembered label as the answer clue. A label absent from the lecture is allowed only when the question itself immediately defines it plainly. Reject unnecessary personal names, organizations, products, or invented named entities when generic roles would work. Prefer testing the idea without its name. Second, compare the candidate only with prior abstract fingerprints for this same topic and purpose. Reject novelty only when ONE identified prior comparator substantially matches at least three of these exact dimensions: relationships, sequence, decisive evidence, reasoning task. The same lecture concept, general role, response format, or broad inference by itself is explicitly NOT duplication; names and cosmetic paraphrases do not establish novelty. If noveltyAccepted is false, noveltyComparatorIndex must identify the zero-based comparator and noveltyMatchedDimensions must list at least three of those exact dimension names. Otherwise return noveltyComparatorIndex:null and an empty dimension list.",
           antecedentReading: { topic: topic.title, lecture: lecture.body },
           candidate: {
             prompt: question.prompt,
             options: question.options,
             correctAnswer: question.correctAnswer,
             explanation: question.explanation,
             semanticFingerprint: question.semanticFingerprint,
           },
          recentGeneratedSemanticFingerprints: semanticHistory.map(
            ({ semanticFingerprint }) => semanticFingerprint,
          ),
          response: {
            accepted: true,
            groundingAccepted: true,
            noveltyAccepted: true,
            noveltyComparatorIndex: null,
            noveltyMatchedDimensions: [],
          },
        }),
        TEXT_MODEL,
      );
      const matchedDimensions = Array.isArray(review.noveltyMatchedDimensions)
        ? review.noveltyMatchedDimensions
        : null;
      const allowedDimensions = new Set([
        "relationships",
        "sequence",
        "decisive evidence",
        "reasoning task",
      ]);
      const comparatorIndexIsValid =
        Number.isInteger(review.noveltyComparatorIndex) &&
        (review.noveltyComparatorIndex as number) >= 0 &&
        (review.noveltyComparatorIndex as number) < semanticHistory.length;
      const noveltyEvidenceIsValid =
        review.noveltyAccepted === true
          ? review.noveltyComparatorIndex === null &&
            matchedDimensions !== null &&
            matchedDimensions.length === 0
          : review.noveltyAccepted === false &&
            comparatorIndexIsValid &&
            matchedDimensions !== null &&
            matchedDimensions.length >= 3 &&
            new Set(matchedDimensions).size === matchedDimensions.length &&
            matchedDimensions.every(
              (dimension) =>
                typeof dimension === "string" && allowedDimensions.has(dimension),
            );
      if (
        typeof review.accepted !== "boolean" ||
        typeof review.groundingAccepted !== "boolean" ||
        typeof review.noveltyAccepted !== "boolean" ||
        !noveltyEvidenceIsValid ||
        review.accepted !==
          (review.groundingAccepted === true && review.noveltyAccepted === true)
      ) {
        failures.malformedReview += 1;
        lastReason = "grounding and novelty review was malformed";
        continue;
      }
      if (!review.groundingAccepted || !review.noveltyAccepted) {
        if (!review.groundingAccepted) failures.grounding += 1;
        if (!review.noveltyAccepted) failures.novelty += 1;
        if (!review.groundingAccepted) {
          lastReason =
            "The candidate was not fully answerable from the supplied lecture and scenario facts; remove outside assumptions and label recall.";
        } else {
          const comparatorIndex = review.noveltyComparatorIndex as number;
          lastReason =
            `The candidate is too close to this forbidden prior structure: ${semanticHistory[comparatorIndex]?.semanticFingerprint ?? "unknown comparator"}. ` +
            `The judge found overlap in ${matchedDimensions!.join(", ")}. Replace at least three of relationships, event sequence, decisive evidence, and reasoning task—not names or wording.`;
        }
        continue;
      }
      return question;
    } catch (error) {
      failures.modelOrJson += 1;
      lastReason = error instanceof Error ? error.message : String(error);
    }
  }
  void lastReason;
  throw new Error(
    `Unable to produce a validated, grounded, semantically novel practice question; failure categories=${JSON.stringify(failures)}`,
  );
}
