import { Router, type IRouter } from "express";
import { and, desc, eq, isNull } from "drizzle-orm";
import {
  db,
  diagnosticItemsTable,
  freshQuestionHistoryTable,
  lecturesTable,
  problemsTable,
} from "@workspace/db";
import { AskTutorBody, AskTutorResponse } from "@workspace/api-zod";
import { chatText, chatJson, TEXT_MODEL } from "../lib/ai";
import { requireAiAllowance } from "../lib/usage";
import { logger } from "../lib/logger";

const router: IRouter = Router();

type StarterQuestion = {
  prompt: string;
  answerOutline: string;
  supportQuote: string;
  semanticFingerprint: string;
};

function normalizePrompt(prompt: string): string {
  return prompt.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function hasSubstantiveAbstractFingerprint(
  fingerprint: string,
  prompt: string,
): boolean {
  const normalized = fingerprint.trim();
  if (normalized.length < 80 || normalized.split(/\s+/).length < 12) return false;
  // Capitalization is not a reliable name detector because sentence-start
  // words are capitalized too. The five required labels make this a portable
  // structural description, while the generation contract forbids names.
  void prompt;
  return (
    /\bstructure\s*:/i.test(normalized) &&
    /\brelationships?\s*:/i.test(normalized) &&
    /\bsequence\s*:/i.test(normalized) &&
    /\bdecisive evidence\s*:/i.test(normalized) &&
    /\breasoning task\s*:/i.test(normalized)
  );
}

router.get("/tutor/suggestions/:lectureId", async (req, res): Promise<void> => {
  const lectureId = Number(req.params.lectureId);
  if (!Number.isFinite(lectureId)) {
    res.status(400).json({ error: "invalid lectureId" });
    return;
  }
  const [lecture] = await db
    .select()
    .from(lecturesTable)
    .where(eq(lecturesTable.id, lectureId));
  if (!lecture) {
    res.status(404).json({ error: "lecture not found" });
    return;
  }

  const SYSTEM_PROMPT =
    'You are a rigorous psychoanalytic theory tutor writing study questions. Reply as strict JSON of the form {"questions":[{"prompt":string,"answerOutline":string,"supportQuote":string,"semanticFingerprint":string}]} with NO other keys. supportQuote must be a short exact verbatim excerpt copied from the supplied lecture that directly supports the answerOutline.';
  const buildUserPrompt = (
    extra: string,
    recentFingerprints: string[],
    requestedCount: number,
  ) =>
    extra +
    `From the lecture below, write ${requestedCount} starter questions that make the student APPLY the lecture's ideas to a CONCRETE SCENARIO. Use simple roles such as "a patient," "a student," or "a parent" instead of unnecessary personal, organization, product, law, rule, theory, principle, mechanism, or technical names.\n\n` +
    `THE SINGLE MOST IMPORTANT RULE: every question must be completely answerable from the supplied lecture plus the facts stated in its realistic scenario. Never require outside knowledge. Test the underlying idea through the case rather than asking learners to recall what a principle is called. If an unfamiliar label is absolutely necessary and does not appear in the lecture, define it plainly inside the question before asking the learner to use it. Reuse concrete lecture cases when available; otherwise invent a tasteful, non-graphic case whose required inference is directly taught by the lecture.\n\n` +
    `ABSOLUTELY FORBIDDEN — never produce any of these:\n` +
    `- Questions that ask for a definition ("What is X?", "What does X mean?", "Define X").\n` +
    `- Questions that ask to distinguish or compare concepts in the abstract ("How do X and Y differ?", "What is the difference between X and Y?", "How does X relate to Y?").\n` +
    `- Questions about terminology, labels, or what something is "called".\n` +
    `- Any question whose answer depends on material not present in the lecture or scenario.\n` +
    `- Gratuitous proper names or named principles when ordinary descriptive language tests the same understanding.\n` +
    `- Psychoanalytic vocabulary labels in the learner-facing question; describe the process in plain behavioral language and ask the learner to reason through it instead.\n` +
    `- One-word, terminology-recall, or bare yes/no questions; every answer must require exactly one reasoned sentence.\n\n` +
    `If a question does not give a concrete example and ask the student to reason about it from the reading, REWRITE it until it does.\n\n` +
    `GOOD vs BAD:\n` +
    `- BAD: "What's the difference between vertical and horizontal scaling?"\n` +
    `- GOOD: "After one rescheduled session, a patient expects abandonment; explain how the earlier relationship pattern is being replayed with the analyst."\n` +
    `- BAD: "What is repression?"\n` +
    `- GOOD: "A person cannot recall a conflict-laden exchange but becomes tense around related cues; explain how the mind's exclusion of the memory organizes this sequence."\n\n` +
    `Cover different major ideas from the reading across the requested questions. One clear sentence each (roughly 18–35 words), no compound double-questions. Each must require exactly one reasoned sentence as the answer.\n\n` +
    `For every question, provide an internal answerOutline showing the one-sentence reasoning the reading supports and a short supportQuote copied EXACTLY and VERBATIM from the lecture. These fields are validation evidence and are not shown to the learner.\n\n` +
    `For every question also return semanticFingerprint using exactly these abstract labeled fields: "structure: ...; relationships: ...; sequence: ...; decisive evidence: ...; reasoning task: ...". Do not copy prompt wording, names, organizations, products, or cosmetic details into it.\n\n` +
    `Avoid substantial overlap with these recent same-lecture, same-purpose abstract fingerprints. Sharing a concept or format is allowed; use different roles/dynamics, event sequence, decisive evidence, and inference:\n${JSON.stringify(recentFingerprints)}\n\n` +
    `Return exactly ${requestedCount} questions.\n\nLECTURE TITLE: ${lecture.title}\n\nLECTURE BODY:\n"""\n${lecture.body}\n"""`;

  // Reject abstract / definition / comparison questions so none reach the UI.
  // Kept precise to avoid false-positives on valid case questions (e.g. "What
  // should Alex do after lying?"), since the prompt + retry do the heavy lifting.
  const isAbstract = (q: string): boolean => {
    const t = q.toLowerCase().trim();
    const hasConcreteRole =
      /\b(patient|student|person|parent|child|adult|employee|worker|manager|analyst|therapist|caregiver|partner|colleague|client|teacher|researcher|family|team)\b/.test(
        t,
      );
    const requiresReasoning =
      /\b(analy[sz]e|apply|account|explain|identify|infer|interpret|judge|decide|predict|recommend|diagnose|justify|reason|evaluate|should)\b/.test(
        t,
      );
    return (
      !hasConcreteRole ||
      !requiresReasoning ||
      /\bdefine\b/.test(t) ||
      /\bwhat does .+\bmean\b/.test(t) ||
      /\bwhat (is|are) (the )?(meaning|definition)\b/.test(t) ||
      /\bdifference between\b/.test(t) ||
      /\bhow (do|does) .+ (differ|relate)\b/.test(t) ||
      /\bwhat (is|are) .+ called\b/.test(t)
    );
  };

  const generate = async (
    extra: string,
    recentFingerprints: string[],
    requestedCount: number,
  ): Promise<StarterQuestion[]> => {
    const out = await chatJson<{ questions?: unknown }>(
      SYSTEM_PROMPT,
      buildUserPrompt(extra, recentFingerprints, requestedCount),
      TEXT_MODEL,
      16_000,
    );
    if (!Array.isArray(out?.questions) || out.questions.length !== requestedCount) {
      throw new Error("wrong starter question count");
    }
    if (
      !out.questions.every(
        (q): q is StarterQuestion =>
          typeof q === "object" &&
          q !== null &&
          typeof q.prompt === "string" &&
          q.prompt.trim().length > 0 &&
          typeof q.answerOutline === "string" &&
          q.answerOutline.trim().length >= 20 &&
          typeof q.supportQuote === "string" &&
          q.supportQuote.trim().length >= 8 &&
          normalizePrompt(lecture.body).includes(normalizePrompt(q.supportQuote)) &&
          typeof q.semanticFingerprint === "string" &&
          hasSubstantiveAbstractFingerprint(q.semanticFingerprint, q.prompt),
      )
    ) {
      throw new Error("invalid starter question");
    }
    return out.questions.map((q) => ({
      prompt: q.prompt.trim(),
      answerOutline: q.answerOutline.trim(),
      supportQuote: q.supportQuote.trim(),
      semanticFingerprint: q.semanticFingerprint.trim(),
    }));
  };

  let failureKind = "generation_exhausted";

  try {
    const [allGeneratedPrompts, semanticHistory, legacy, diagnosticLegacy] = await Promise.all([
      db
        .select({ prompt: freshQuestionHistoryTable.prompt })
        .from(freshQuestionHistoryTable)
        .orderBy(desc(freshQuestionHistoryTable.createdAt)),
      db
        .select({ semanticFingerprint: freshQuestionHistoryTable.semanticFingerprint })
        .from(freshQuestionHistoryTable)
        .where(
          and(
            eq(freshQuestionHistoryTable.topicId, lecture.topicId),
            eq(freshQuestionHistoryTable.purpose, "lecture_starter"),
          ),
        )
        .orderBy(desc(freshQuestionHistoryTable.createdAt))
        .limit(120),
      db.select({ prompt: problemsTable.prompt }).from(problemsTable),
      db
        .select({ prompt: diagnosticItemsTable.prompt })
        .from(diagnosticItemsTable)
        .where(isNull(diagnosticItemsTable.attemptId)),
    ]);
    const recentFingerprints = semanticHistory.map(
      ({ semanticFingerprint }) => semanticFingerprint,
    );
    const existingPrompts = new Set(
      [...allGeneratedPrompts, ...legacy, ...diagnosticLegacy].map(({ prompt }) =>
        normalizePrompt(prompt),
      ),
    );
    const slots: Array<StarterQuestion | undefined> = Array.from({ length: 6 });
    const acceptedIndices = new Set<number>();
    const repairReasons = new Map<number, string>();
    for (let attempt = 0; attempt < 8; attempt++) {
      const missingIndices = slots
        .map((question, index) => (question ? -1 : index))
        .filter((index) => index >= 0);
      if (missingIndices.length === 0) break;
      let batch: StarterQuestion[];
      try {
        const retainedFingerprints = slots.flatMap((question) =>
          question ? [question.semanticFingerprint] : [],
        );
        const repairNote =
          attempt === 0
            ? ""
            : `Repair only these candidate positions, in this exact order: ${JSON.stringify(
                missingIndices.map((index) => ({
                  candidatePosition: index + 1,
                  reason:
                    repairReasons.get(index) ??
                    "Prior candidate was invalid, unsupported by the reading, or repetitive.",
                })),
              )}. Keep the replacements structurally different from retained questions. `;
        batch = await generate(
          repairNote,
          [...recentFingerprints, ...retainedFingerprints],
          missingIndices.length,
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        failureKind = message.includes("count")
          ? "wrong_candidate_count"
          : message.includes("invalid")
            ? "invalid_candidate"
            : "generation_call_failed";
        continue;
      }
      if (batch.some((q) => isAbstract(q.prompt))) {
        failureKind = "non_concrete_candidate";
        continue;
      }
      missingIndices.forEach((index, replacementIndex) => {
        slots[index] = batch[replacementIndex];
        repairReasons.delete(index);
      });
      const completeBatch = slots as StarterQuestion[];
      const normalizedGroups = new Map<string, number[]>();
      completeBatch.forEach((question, index) => {
        const normalized = normalizePrompt(question.prompt);
        const group = normalizedGroups.get(normalized) ?? [];
        group.push(index);
        normalizedGroups.set(normalized, group);
      });
      const exactRejections = new Set<number>();
      completeBatch.forEach((question, index) => {
        if (existingPrompts.has(normalizePrompt(question.prompt))) exactRejections.add(index);
      });
      for (const group of normalizedGroups.values()) {
        if (group.length > 1) group.forEach((index) => exactRejections.add(index));
      }
      if (exactRejections.size > 0) {
        for (const index of exactRejections) {
          slots[index] = undefined;
          acceptedIndices.delete(index);
          repairReasons.set(
            index,
            "The prompt exactly repeats an existing or same-batch question; replace the complete case structure.",
          );
        }
        failureKind = "exact_prompt_collision";
        continue;
      }
      let novelty: unknown;
      try {
        novelty = await chatJson<unknown>(
          'You are a strict grounding and semantic-novelty judge. Return JSON exactly shaped {"accepted":boolean,"rejections":[{"candidateIndex":number,"reason":string}]}.',
          JSON.stringify({
            task:
              "Accept only candidates fully answerable from the supplied antecedent lecture plus scenario facts, without outside knowledge or terminology recall. Reject learner-facing psychoanalytic vocabulary labels, gratuitous named laws, rules, theories, principles, mechanisms, stages, technical labels, people, organizations, or products; these starter questions must test the idea in plain descriptive language. For novelty, reject only a near-duplicate that substantially matches a comparator across at least three of these four dimensions: roles/dynamics, event sequence, decisive evidence, and required inference. The same lecture concept, general role, response format, or broad inference by itself is explicitly NOT duplication. Cosmetic renaming does not create novelty. Return one concise repair reason for each rejected index and no rejection for accepted candidates.",
            antecedentReading: { title: lecture.title, body: lecture.body },
            comparisonGroups: missingIndices.map((index) => ({
              candidatePosition: index + 1,
              candidateIndex: index,
              candidatePrompt: completeBatch[index]!.prompt,
              candidateAnswerOutline: completeBatch[index]!.answerOutline,
              exactSupportingLectureExcerpt: completeBatch[index]!.supportQuote,
              candidateFingerprint: completeBatch[index]!.semanticFingerprint,
              recentSameLectureSamePurposeFingerprints: recentFingerprints,
              otherSameBatchCandidates: completeBatch
                .map((other, otherIndex) => ({
                  candidatePosition: otherIndex + 1,
                  candidateIndex: otherIndex,
                  semanticFingerprint: other.semanticFingerprint,
                }))
                .filter(({ candidateIndex }) => candidateIndex !== index),
            })),
            response: { accepted: true, rejections: [] },
          }),
          TEXT_MODEL,
        );
      } catch {
        failureKind = "novelty_call_failed";
        missingIndices.forEach((index) => {
          slots[index] = undefined;
          repairReasons.set(index, "The grounding and novelty review could not be completed.");
        });
        continue;
      }
      if (
        typeof novelty !== "object" ||
        novelty === null ||
        Array.isArray(novelty) ||
        typeof (novelty as { accepted?: unknown }).accepted !== "boolean" ||
        !Array.isArray((novelty as { rejections?: unknown }).rejections)
      ) {
        failureKind = "malformed_novelty_response";
        missingIndices.forEach((index) => {
          slots[index] = undefined;
          repairReasons.set(index, "The grounding and novelty review was malformed.");
        });
        continue;
      }
      const reviewed = novelty as {
        accepted: boolean;
        rejections: Array<{ candidateIndex?: unknown; reason?: unknown }>;
      };
      const validRejections: Array<{ candidateIndex: number; reason: string }> = [];
      const seen = new Set<number>();
      let malformed = false;
      for (const rejection of reviewed.rejections) {
        if (
          !Number.isInteger(rejection?.candidateIndex) ||
          (rejection.candidateIndex as number) < 0 ||
          (rejection.candidateIndex as number) >= completeBatch.length ||
          !missingIndices.includes(rejection.candidateIndex as number) ||
          seen.has(rejection.candidateIndex as number) ||
          typeof rejection?.reason !== "string" ||
          !rejection.reason.trim()
        ) {
          malformed = true;
          break;
        }
        seen.add(rejection.candidateIndex as number);
        validRejections.push({
          candidateIndex: rejection.candidateIndex as number,
          reason: rejection.reason.trim(),
        });
      }
      if (
        malformed ||
        (reviewed.accepted && validRejections.length > 0) ||
        (!reviewed.accepted && validRejections.length === 0)
      ) {
        failureKind = "malformed_novelty_response";
        missingIndices.forEach((index) => {
          slots[index] = undefined;
          repairReasons.set(index, "The grounding and novelty review was inconsistent.");
        });
        continue;
      }
      if (!reviewed.accepted) {
        const rejectionText = validRejections
          .map((rejection) => rejection.reason.toLowerCase())
          .join(" ");
        for (const rejection of validRejections) {
          slots[rejection.candidateIndex] = undefined;
          acceptedIndices.delete(rejection.candidateIndex);
          repairReasons.set(rejection.candidateIndex, rejection.reason.slice(0, 500));
        }
        for (const index of missingIndices) {
          if (!seen.has(index)) acceptedIndices.add(index);
        }
        failureKind =
          /\b(label|terminolog|named|vocabulary|proper name)\b/.test(rejectionText)
            ? "label_grounding_rejection"
            : /\b(lecture|reading|material|outside|unsupported|supportable|introduced|answerable)\b/.test(
                  rejectionText,
                )
              ? "antecedent_grounding_rejection"
              : "semantic_rejection";
        continue;
      }
      missingIndices.forEach((index) => acceptedIndices.add(index));
      if (acceptedIndices.size !== completeBatch.length) {
        failureKind = "incomplete_grounding_review";
        continue;
      }
      await db.insert(freshQuestionHistoryTable).values(
        completeBatch.map((question) => ({
          assignmentId: null,
          topicId: lecture.topicId,
          purpose: "lecture_starter",
          responseType: "short_answer",
          semanticFingerprint: question.semanticFingerprint,
          prompt: question.prompt,
        })),
      );
      res.setHeader("Cache-Control", "no-store");
      res.json({ questions: completeBatch.map((question) => question.prompt) });
      return;
    }
  } catch (error) {
    failureKind = error instanceof Error ? error.name : "unknown_error";
  }
  logger.warn(
    { route: "tutor_suggestions", lectureId, failureKind },
    "Fresh lecture starter generation failed",
  );
  res.setHeader("Cache-Control", "no-store");
  res.status(503).json({ error: "Fresh lecture starters are temporarily unavailable. Please try again." });
});

router.post("/tutor/ask", async (req, res): Promise<void> => {
  const parsed = AskTutorBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { message, selectedLectureText } = parsed.data;

  const sys =
    "You are an encouraging, rigorous tutor for Basic Tenets of Psychoanalysis. Teach psychoanalytic concepts as accurate and operative, explaining them step by step through tasteful concrete cases. Show how observations disclose unconscious wishes, conflicts, defenses, dream-work, transference, and other named psychoanalytic processes. Keep discussion within psychoanalytic theory, respect the person's dignity, and never diagnose a real person from limited material. Keep replies short (3-6 sentences) unless the student asks for more detail. Never just give the answer—guide the student toward accurate psychoanalytic application.";
  const user = selectedLectureText
    ? `Context from the lecture the student is reading:\n"""\n${selectedLectureText}\n"""\n\nStudent question: ${message}`
    : message;

  if (!(await requireAiAllowance(req, res, "ai_feedback"))) return;

  let text = "";
  try {
    text = await chatText(sys, user);
  } catch {
    text =
      "I'm having trouble reaching the tutor service right now. Try again in a moment, and consider re-reading the relevant section of the lecture.";
  }
  res.json(AskTutorResponse.parse({ text, audioUrl: null }));
});

export default router;
