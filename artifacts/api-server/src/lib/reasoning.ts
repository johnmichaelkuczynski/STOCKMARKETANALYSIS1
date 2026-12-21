import { course } from "./courseFiles";
import { chatText, chatJson } from "./ai";
import { gradeAnswer } from "./grading";
import { logger } from "./logger";
import { genSpecFor, type SkillArea, type Phase } from "./diagnosticContent";
import { asc, desc, eq, isNull } from "drizzle-orm";
import {
  db,
  diagnosticItemsTable,
  freshQuestionHistoryTable,
  lecturesTable,
  problemsTable,
  topicsTable,
} from "@workspace/db";

// Shape of a persisted diagnostic item row (payload/scoring are jsonb).
export interface DiagnosticItemRow {
  id: number;
  position: number;
  type: string;
  prompt: string;
  payload: unknown;
  scoring: unknown;
}

// One student response (matches ReasoningResponseInput in the OpenAPI spec).
export interface ResponseInput {
  itemId: number;
  selectedIndex?: number | null;
  writtenAnswer?: string | null;
}

export type DiagFormat = "mcq" | "hybrid" | "written";
export type ReasoningMetricLike = ReasoningMetric;
export type Instrument = "subject" | "general";

// How many questions each test length contains, per instrument. Kept short so a
// test never feels long; the same counts apply to both instruments.
export type TestLength = "short" | "medium" | "long";

const LENGTH_COUNTS: Record<Instrument, Record<TestLength, number>> = {
  subject: { short: 4, medium: 8, long: 12 },
  general: { short: 4, medium: 8, long: 12 },
};

export function itemCountFor(
  instrument: Instrument,
  length: TestLength,
): number {
  return LENGTH_COUNTS[instrument][length];
}

export interface ReasoningMetric {
  label: string;
  value: string;
  detail?: string | null;
}

// Per-item grade, persisted in the attempt's score summary so a later review
// shows exactly what was graded without re-running the model.
export interface PerItemGrade {
  isCorrect: boolean | null;
  correctIndex: number | null;
  modelAnswer: string | null;
  rationale: string | null;
}

export interface ScoreSummary {
  instrument: Instrument;
  format: DiagFormat;
  headline: string;
  metrics: ReasoningMetric[];
  // Per-item grade by item id. Persisted so a later review is reconstructable.
  gradesByItem: Record<number, PerItemGrade>;
}

interface ItemScoring {
  correctIndex: number;
  modelAnswer?: string;
  skillArea?: SkillArea;
}
interface ItemPayload {
  options: string[];
}

const SKILL_LABELS: Record<SkillArea, string> = {
  analysis: "Analysis",
  inference: "Inference",
  evaluation: "Evaluation",
  deduction: "Deduction",
  induction: "Induction",
};

function itemScoring(item: DiagnosticItemRow): ItemScoring {
  return item.scoring as ItemScoring;
}
function itemOptions(item: DiagnosticItemRow): string[] {
  return (item.payload as ItemPayload).options ?? [];
}
function referenceAnswer(item: DiagnosticItemRow): string {
  const sc = itemScoring(item);
  if (sc.modelAnswer && sc.modelAnswer.trim().length > 0) return sc.modelAnswer;
  const opts = itemOptions(item);
  return opts[sc.correctIndex] ?? "";
}

// --- Model-judged correct option (mcq/hybrid, general only) ---------------
// Independently determine the genuinely correct option for each item using the
// model's own reasoning rather than trusting the stored answer key. The stored
// key is passed only as a fallible hint. On any failure it falls back to the
// stored key per item.
export async function judgeReasoning(
  items: DiagnosticItemRow[],
): Promise<Map<number, number>> {
  const result = new Map<number, number>();
  for (const it of items) result.set(it.id, itemScoring(it).correctIndex);
  if (items.length === 0) return result;

  try {
    const out = await chatJson<{
      answers: { id: number; correctIndex: number }[];
    }>(
      [
        "You are an expert in critical reasoning, logic, and argument analysis. For each multiple-choice question, determine which single option is GENUINELY correct, reasoning from first principles.",
        "A `hint_index` is provided per question — it is the answer key currently stored in the system, but it MAY BE WRONG. Treat it only as a fallible hint; if your own analysis shows a different option is correct, return that index instead.",
        "Return exactly one 0-based option index per question id.",
        'Output strict JSON {"answers": [{"id": number, "correctIndex": number}]} with one entry for every question id provided.',
      ].join("\n"),
      JSON.stringify({
        questions: items.map((it) => ({
          id: it.id,
          question: it.prompt,
          options: itemOptions(it),
          hint_index: itemScoring(it).correctIndex,
        })),
      }),
    );
    for (const a of out.answers ?? []) {
      const item = items.find((it) => it.id === a.id);
      if (!item) continue;
      const optCount = itemOptions(item).length;
      if (
        typeof a.correctIndex === "number" &&
        a.correctIndex >= 0 &&
        a.correctIndex < optCount
      ) {
        result.set(a.id, a.correctIndex);
      }
    }
  } catch (err) {
    logger.warn({ err }, "judgeCritical failed; falling back to stored keys");
  }
  return result;
}

// --- Grading -------------------------------------------------------------

function buildMetrics(
  instrument: Instrument,
  items: DiagnosticItemRow[],
  grades: Map<number, PerItemGrade>,
): { metrics: ReasoningMetric[]; headline: string } {
  let correct = 0;
  let total = 0;
  const perSkill = new Map<SkillArea, { correct: number; total: number }>();

  for (const item of items) {
    const g = grades.get(item.id);
    if (!g || g.isCorrect === null) continue;
    total += 1;
    if (g.isCorrect) correct += 1;
    const skill = itemScoring(item).skillArea;
    if (skill) {
      const b = perSkill.get(skill) ?? { correct: 0, total: 0 };
      b.total += 1;
      if (g.isCorrect) b.correct += 1;
      perSkill.set(skill, b);
    }
  }

  const percent = total > 0 ? Math.round((correct / total) * 100) : 0;
  const metrics: ReasoningMetric[] = [
    { label: "Overall", value: `${correct} / ${total} (${percent}%)` },
  ];
  if (instrument === "general") {
    for (const skill of Object.keys(SKILL_LABELS) as SkillArea[]) {
      const b = perSkill.get(skill);
      if (!b) continue;
      metrics.push({
        label: SKILL_LABELS[skill],
        value: `${b.correct} / ${b.total}`,
      });
    }
  }
  return {
    metrics,
    headline: `You answered ${correct} of ${total} correctly (${percent}%).`,
  };
}

// Grade every item for the attempt, returning a per-item grade map and a score
// summary. mcq/hybrid correctness is the chosen option matching the (model-
// judged, for general reasoning) correct option; written correctness is AI semantic
// equivalence against the item's model answer. Hybrid keeps the written
// justification for review but scores on the option choice.
export async function gradeAssessment(
  instrument: Instrument,
  format: DiagFormat,
  items: DiagnosticItemRow[],
  responses: ResponseInput[],
): Promise<{ summary: ScoreSummary; grades: Map<number, PerItemGrade> }> {
  const byItem = new Map(responses.map((r) => [r.itemId, r]));
  const grades = new Map<number, PerItemGrade>();

  if (format === "written") {
    // AI-grade each written answer against the model answer (in parallel).
    await Promise.all(
      items.map(async (item) => {
        const resp = byItem.get(item.id);
        const written = (resp?.writtenAnswer ?? "").trim();
        const model = referenceAnswer(item);
        if (!written) {
          grades.set(item.id, {
            isCorrect: false,
            correctIndex: null,
            modelAnswer: model,
            rationale: "No answer was provided.",
          });
          return;
        }
        const { correct, explanation } = await gradeAnswer({
          prompt: item.prompt,
          correctAnswer: model,
          userAnswer: written,
        });
        grades.set(item.id, {
          isCorrect: correct,
          correctIndex: null,
          modelAnswer: model,
          rationale: explanation,
        });
      }),
    );
  } else {
    // mcq / hybrid: correctness from the chosen option.
    const judged =
      instrument === "general"
        ? await judgeReasoning(items)
        : new Map<number, number>();
    for (const item of items) {
      const sc = itemScoring(item);
      const correctIndex = judged.get(item.id) ?? sc.correctIndex;
      const resp = byItem.get(item.id);
      const selectedIndex =
        typeof resp?.selectedIndex === "number" ? resp.selectedIndex : null;
      grades.set(item.id, {
        isCorrect: selectedIndex === null ? null : selectedIndex === correctIndex,
        correctIndex,
        // Hybrid shows the model answer alongside the captured justification.
        modelAnswer: format === "hybrid" ? referenceAnswer(item) : null,
        rationale: null,
      });
    }
  }

  const { metrics, headline } = buildMetrics(instrument, items, grades);
  const summary: ScoreSummary = {
    instrument,
    format,
    headline,
    metrics,
    gradesByItem: Object.fromEntries(grades),
  };
  return { summary, grades };
}

// --- Written feedback (AI with deterministic fallback) --------------------

function deterministicFeedback(
  instrument: Instrument,
  summary: ScoreSummary,
): string {
  const overall = summary.metrics.find((m) => m.label === "Overall");
  if (instrument === "general") {
    const weak = summary.metrics
      .filter((m) => m.label !== "Overall")
      .filter((m) => {
        const [c, t] = m.value.split(" / ").map((n) => parseInt(n, 10));
        return Number.isFinite(c) && Number.isFinite(t) && t > 0 && c / t < 0.5;
      })
      .map((m) => m.label);
    const weakLine =
      weak.length > 0
        ? ` Your strongest opportunity for growth is in ${weak.join(", ")}; revisit how to spot assumptions and what conclusions the evidence actually licenses.`
        : " Your reasoning was solid across the items.";
    return `Thanks for working through this reasoning check.${overall?.value ? ` You scored ${overall.value}.` : ""}${weakLine} Remember that a strong answer follows only from the reasons given — distinguish what is stated, what is assumed, and what is merely plausible.`;
  }
  return `Thanks for working through these ${course().teaching.concept} cases.${overall?.value ? ` You scored ${overall.value}.` : ""} Strong answers identify the decisive observation, distinguish it from interpretation, and state an alternative or evidential limit.`;
}

export async function generateFeedback(
  instrument: Instrument,
  assessmentTitle: string,
  summary: ScoreSummary,
): Promise<string> {
  const metricsText = summary.metrics
    .map((m) => `- ${m.label}: ${m.value}${m.detail ? ` (${m.detail})` : ""}`)
    .join("\n");
  const system =
    instrument === "subject"
      ? `You are an instructor giving warm, specific feedback on a student's ${course().teaching.concept} reasoning check (brief realistic cases). 2-4 sentences. Note overall performance and offer one concrete way to link an observation to a revisable interpretation while considering alternatives. Use only the metrics provided; do not invent numbers. Plain prose, no markdown headings.`
      : "You are a reasoning instructor giving warm, specific feedback on a student's general-reasoning check. 2-4 sentences. Note overall performance and the skill areas to strengthen, using only the metrics provided. Plain prose, no markdown headings.";
  const user = `Assessment: ${assessmentTitle}\nResult summary: ${summary.headline}\nMetrics:\n${metricsText}`;
  try {
    const text = await chatText(system, user);
    if (text && text.length > 20) return text;
  } catch {
    // fall through to deterministic feedback
  }
  return deterministicFeedback(instrument, summary);
}

// --- Retake variant generation ------------------------------------------
// On a retake we generate a fresh set of items of the SAME KIND as the seeded
// template (same instrument, item count, and answer structure) but with
// different scenarios/questions. If generation is unavailable or invalid, the
// caller fails closed rather than exposing a seeded template.

// Content of an item ready to be inserted (no id / attemptId / position yet).
export interface GeneratedItemContent {
  type: string;
  prompt: string;
  payload: unknown;
  scoring: unknown;
  semanticFingerprint: string;
}

function validSemanticFingerprint(fingerprint: unknown, prompt: string): fingerprint is string {
  if (typeof fingerprint !== "string") return false;
  const normalized = fingerprint.trim();
  if (normalized.length < 80 || normalized.split(/\s+/).length < 12) return false;
  // Requiring each dimension makes this an abstract case-model rather than a
  // short alias or a copied question.
  if (
    !/\bstructure\s*:/i.test(normalized) ||
    !/\brelationships?\s*:/i.test(normalized) ||
    !/\bsequence\s*:/i.test(normalized) ||
    !/\bdecisive evidence\s*:/i.test(normalized) ||
    !/\breasoning task\s*:/i.test(normalized)
  )
    return false;
  // Do not infer names from capitalization: sentence-start words such as
  // "During", "Explain", "His", and "She" are otherwise false positives.
  // The exact labeled fields make the fingerprint structural, and the
  // generation contract independently forbids names and cosmetic details.
  void prompt;
  return true;
}

function rotateOptions(options: string[]): { options: string[]; correctIndex: number } {
  const n = options.length;
  const off = Math.floor(Math.random() * n);
  const rotated = new Array<string>(n);
  for (let k = 0; k < n; k++) {
    rotated[(k + off) % n] = options[k]!;
  }
  return { options: rotated, correctIndex: off };
}

function normalizePrompt(prompt: string): string {
  return prompt.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function exactPromptCollisionIndices(
  candidates: GeneratedItemContent[],
  comparisonPrompts: string[],
  newlyGeneratedIndices: Set<number>,
): number[] {
  const external = new Set(comparisonPrompts.map(normalizePrompt));
  const collisions = new Set<number>();
  const batchGroups = new Map<string, number[]>();
  candidates.forEach((candidate, index) => {
    const normalized = normalizePrompt(candidate.prompt);
    if (external.has(normalized)) collisions.add(index);
    const group = batchGroups.get(normalized) ?? [];
    group.push(index);
    batchGroups.set(normalized, group);
  });
  for (const group of batchGroups.values()) {
    if (group.length < 2) continue;
    const retained = group.find((index) => !newlyGeneratedIndices.has(index));
    const keeper = retained ?? group[0]!;
    for (const index of group) {
      if (index !== keeper) collisions.add(index);
    }
  }
  return [...collisions].sort((a, b) => a - b);
}

async function generateGeneralVariant(
  skills: SkillArea[],
  phase: Phase,
  comparisonFingerprints: string[],
  repairReasons: { candidatePosition: number; reason: string }[],
  generateJson: typeof chatJson = chatJson,
): Promise<GeneratedItemContent[]> {
  const spec = genSpecFor("general", phase);
  const system =
    "You are an assessment author writing ORIGINAL general-reasoning multiple-choice questions. " +
    "Each question must measure genuine reasoning (not recall, and NOT mere agreement with authority), have either two or three distinct nonempty answer options with one unambiguously best answer, and target the requested skill area. " +
    "List the CORRECT option FIRST, followed by one or two plausible but wrong distractors. " +
    "Write fresh questions on varied, neutral everyday topics. " +
    "Every question must be fully answerable from the facts stated in its case. Do not require the learner to know the name of any law, rule, theory, principle, test, fallacy, or technical label. If a label is indispensable, define it plainly inside the question. " +
    "Use generic roles instead of unnecessary personal names, organizations, products, or invented named entities. " +
    `Difficulty: ${spec.level} ` +
    "For every item include semanticFingerprint using exactly these abstract fields: " +
    "`structure: ...; relationships: ...; sequence: ...; decisive evidence: ...; reasoning task: ...`. " +
    "It must describe the underlying reasoning pattern, not quote the prompt, and must exclude all names and cosmetic wording. " +
    'Respond ONLY as JSON of the form {"items":[{"prompt":"...","options":["correct","wrong","wrong"],"skillArea":"analysis","semanticFingerprint":"structure: ...; relationships: ...; sequence: ...; decisive evidence: ...; reasoning task: ..."}]}.';
  const user =
    `Write ${skills.length} new questions, one per skill area in THIS exact order: ${JSON.stringify(skills)}.\n` +
    `Skill areas mean: analysis (identify assumptions/claims/conclusions), inference (what the evidence supports), evaluation (judge argument quality/sources), deduction (what necessarily follows), induction (strength of generalization/causal/analogy).\n` +
    `Avoid substantial overlap with these recent same-instrument-and-phase and retained same-batch abstract fingerprints. Sharing only a concept or question format is allowed; use different roles/dynamics, event sequence, decisive evidence, and inference:\n${JSON.stringify(comparisonFingerprints)}\n` +
    `Repair these original candidate positions using the abstract rejection guidance, if any:\n${JSON.stringify(repairReasons)}`;
  const out = await generateJson<{
    items?: { prompt?: unknown; options?: unknown; skillArea?: unknown; semanticFingerprint?: unknown }[];
  }>(system, user, undefined, 16_000);
  const raw = out.items;
  if (!Array.isArray(raw) || raw.length !== skills.length) {
    throw new Error("general variant: wrong item count");
  }
  return raw.map((q, i) => {
    const expectedSkill = skills[i]!;
    const prompt = q.prompt;
    const options = q.options;
    if (typeof prompt !== "string" || prompt.trim().length < 8) {
      throw new Error("general variant: bad prompt");
    }
    if (
      !Array.isArray(options) ||
        (options.length !== 2 && options.length !== 3) ||
        !options.every((o) => typeof o === "string" && o.trim().length > 0) ||
        new Set(options).size !== options.length
    ) {
      throw new Error("general variant: bad options");
    }
    if (!validSemanticFingerprint(q.semanticFingerprint, prompt)) {
      throw new Error("general variant: invalid semantic fingerprint");
    }
    const correctText = (options[0] as string).trim();
    const { options: rotated, correctIndex } = rotateOptions(options as string[]);
    return {
      type: "mcq" as const,
      prompt: prompt.trim(),
      payload: { options: rotated },
      semanticFingerprint: q.semanticFingerprint.trim(),
      scoring: {
        correctIndex,
        skillArea: expectedSkill,
        modelAnswer: correctText,
      },
    };
  });
}

async function generateSubjectVariant(
  count: number,
  phase: Phase,
  comparisonFingerprints: string[],
  repairReasons: { candidatePosition: number; reason: string }[],
  antecedentMaterial: string,
  generateJson: typeof chatJson = chatJson,
): Promise<GeneratedItemContent[]> {
  const spec = genSpecFor("subject", phase);
  const system =
    `You are an assessment author writing ORIGINAL questions for ${course().title}. ` +
    "Every question must be a brief, realistic, tasteful CASE stated in at least two sentences and reward REASONING from a decisive observation, never definition recall or a one-word fact. The model answer must explain the inference and its limit in 2-4 sentences. " +
    "Each has either two or three distinct nonempty answer options with one clearly best, well-supported answer. " +
    "List the CORRECT option FIRST, followed by one or two plausible but worse distractors (such as an over-simple single-cause claim or an irrelevant one). " +
    "Also write a 2-4 sentence model answer explaining why the first option is best, which observation is decisive, and what remains uncertain. " +
    "Every prompt, option, and model answer must be completely supportable from the supplied ANTECEDENT MATERIAL plus the facts stated in the case; never require outside knowledge. Test the underlying idea instead of asking for the name of a law, rule, theory, principle, mechanism, stage, or technical label. Minimize named labels even when introduced. If an unfamiliar label is absolutely necessary and absent from the antecedent material, define it plainly inside the question before asking the learner to use it. " +
    "Never ask which concept, idea, principle, formulation, mechanism, or stage a case illustrates. Ask which complete plain-language explanation is best supported. Options must be self-contained explanations, not bare labels or label-led clues. " +
    "Use generic roles instead of unnecessary personal names, organizations, products, or invented named entities. " +
    "Keep the subject matter tasteful and age-appropriate—never graphic, sensational, or diagnostic of a real person. Preserve uncertainty, distinguish observation from inference, and include plausible alternatives. " +
    `Difficulty: ${spec.level} ` +
    `Stay strictly within this scope: ${spec.topicFocus} ` +
    "For every item include semanticFingerprint using exactly these abstract fields: " +
    "`structure: ...; relationships: ...; sequence: ...; decisive evidence: ...; reasoning task: ...`. " +
    "It must describe the underlying case pattern, not quote the case, and must exclude all names and cosmetic wording. " +
    'Respond ONLY as JSON of the form {"items":[{"prompt":"multi-sentence case ending in a question","options":["best","worse","worse"],"modelAnswer":"2-4 sentence evidential explanation","semanticFingerprint":"structure: ...; relationships: ...; sequence: ...; decisive evidence: ...; reasoning task: ..."}]}.';
  const user =
    `Write ${count} new, distinct ${course().teaching.concept} case questions within the scope above.\n` +
    `ANTECEDENT MATERIAL ALREADY AVAILABLE TO THE LEARNER:\n${antecedentMaterial}\n` +
    `Avoid substantial overlap with these recent same-instrument-and-phase and retained same-batch abstract fingerprints. Sharing only a concept or question format is allowed; use different roles/dynamics, event sequence, decisive evidence, and inference:\n${JSON.stringify(comparisonFingerprints)}\n` +
    `Repair these original candidate positions using the abstract rejection guidance, if any:\n${JSON.stringify(repairReasons)}`;
  const out = await generateJson<{
    items?: { prompt?: unknown; options?: unknown; modelAnswer?: unknown; semanticFingerprint?: unknown }[];
  }>(system, user, undefined, 16_000);
  const raw = out.items;
  if (!Array.isArray(raw) || raw.length !== count) {
    throw new Error("subject variant: wrong item count");
  }
  return raw.map((q) => {
    const prompt = q.prompt;
    const options = q.options;
    const modelAnswer = q.modelAnswer;
    if (typeof prompt !== "string" || prompt.trim().length < 20) {
      throw new Error("subject variant: bad prompt");
    }
    if (
      !Array.isArray(options) ||
        (options.length !== 2 && options.length !== 3) ||
        !options.every((o) => typeof o === "string" && o.trim().length > 0) ||
        new Set(options).size !== options.length
    ) {
      throw new Error("subject variant: bad options");
    }
    const correctText = (options[0] as string).trim();
    if (typeof modelAnswer !== "string" || modelAnswer.trim().length < 20) {
      throw new Error("subject variant: bad model answer");
    }
    if (!validSemanticFingerprint(q.semanticFingerprint, prompt)) {
      throw new Error("subject variant: invalid semantic fingerprint");
    }
    const model = modelAnswer.trim();
    const { options: rotated, correctIndex } = rotateOptions(options as string[]);
    return {
      type: "mcq" as const,
      prompt: prompt.trim(),
      payload: { options: rotated },
      semanticFingerprint: q.semanticFingerprint.trim(),
      scoring: { correctIndex, modelAnswer: model },
    };
  });
}

const DIAGNOSTIC_GENERATION_BUDGET_MS = 120_000;

export async function generateVariantItems(
  instrument: Instrument,
  phase: Phase,
  templateItems: DiagnosticItemRow[],
  count: number,
  assessmentScope?: string,
  dependencies: {
    database?: typeof db;
    generateJson?: typeof chatJson;
    generationBudgetMs?: number;
  } = {},
): Promise<GeneratedItemContent[]> {
  if (count <= 0) return [];
  const database = dependencies.database ?? db;
  const generateJson = dependencies.generateJson ?? chatJson;
  const generationBudgetMs =
    dependencies.generationBudgetMs ?? DIAGNOSTIC_GENERATION_BUDGET_MS;
  const deadline = Date.now() + generationBudgetMs;
  const controller = new AbortController();
  const deadlineTimer = setTimeout(
    () =>
      controller.abort(
        new Error("Diagnostic question generation exceeded its time budget"),
      ),
    generationBudgetMs,
  );
  deadlineTimer.unref?.();
  const boundedGenerateJson: typeof chatJson = async <T = unknown>(
    system: string,
    user: string,
    model?: string,
    maxCompletionTokens?: number,
  ): Promise<T> => {
    const remainingMs = deadline - Date.now();
    if (controller.signal.aborted || remainingMs <= 0) {
      if (!controller.signal.aborted) {
        controller.abort(
          new Error("Diagnostic question generation exceeded its time budget"),
        );
      }
      throw controller.signal.reason;
    }
    return generateJson<T>(system, user, model, maxCompletionTokens, {
      signal: controller.signal,
      timeout: remainingMs,
      maxRetries: 0,
    });
  };
  try {
    return await generateVariantItemsWithinBudget(
      instrument,
      phase,
      templateItems,
      count,
      assessmentScope,
      database,
      boundedGenerateJson,
      controller.signal,
    );
  } finally {
    clearTimeout(deadlineTimer);
  }
}

async function generateVariantItemsWithinBudget(
  instrument: Instrument,
  phase: Phase,
  templateItems: DiagnosticItemRow[],
  count: number,
  assessmentScope: string | undefined,
  database: typeof db,
  generateJson: typeof chatJson,
  generationSignal: AbortSignal,
): Promise<GeneratedItemContent[]> {
  const historyPurpose = assessmentScope
    ? `reasoning_assessment:${assessmentScope}`
    : `reasoning_assessment:${instrument}:${phase}`;
  const counters = {
    rounds: 0,
    generatedItems: 0,
    generationFailures: 0,
    exactCollisionRejections: 0,
    groundingRejections: 0,
    semanticRejections: 0,
    malformedJudgeResponses: 0,
  };
  let allGeneratedPrompts: { prompt: string }[];
  let semanticHistory: { semanticFingerprint: string }[];
  let templates: { prompt: string }[];
  let canonicalProblems: { prompt: string }[];
  let subjectAntecedentMaterial = "";
  try {
    [allGeneratedPrompts, semanticHistory, templates, canonicalProblems] = await Promise.all([
      database
        .select({ prompt: freshQuestionHistoryTable.prompt })
        .from(freshQuestionHistoryTable),
      database
        .select({ semanticFingerprint: freshQuestionHistoryTable.semanticFingerprint })
        .from(freshQuestionHistoryTable)
        .where(eq(freshQuestionHistoryTable.purpose, historyPurpose))
        .orderBy(desc(freshQuestionHistoryTable.createdAt))
        .limit(120),
      database
        .select({ prompt: diagnosticItemsTable.prompt })
        .from(diagnosticItemsTable)
        .where(isNull(diagnosticItemsTable.attemptId)),
      database
        .select({ prompt: problemsTable.prompt })
        .from(problemsTable),
    ]);
    if (instrument === "subject") {
      const readings = await database
        .select({
          position: topicsTable.position,
          title: topicsTable.title,
          body: lecturesTable.body,
        })
        .from(lecturesTable)
        .innerJoin(topicsTable, eq(topicsTable.id, lecturesTable.topicId))
        .orderBy(asc(topicsTable.position));
      const phaseFraction: Record<Phase, number> = {
        before: 0,
        third: 1 / 3,
        twothirds: 2 / 3,
        after: 1,
      };
      const sessions = readings.filter(r=>r.position<900);
      const availableCount = Math.ceil(sessions.length * phaseFraction[phase]);
      subjectAntecedentMaterial =
        availableCount === 0
          ? "No course reading precedes this assessment. Therefore every question must define all options ideas needed to answer it and must be solvable entirely from the case facts and definitions inside the question."
          : sessions
              .slice(0, availableCount)
              .map(
                (reading) =>
                  `READING: ${reading.title}\n${reading.body}`,
              )
              .join("\n\n");
    }
  } catch {
    logger.warn(
      { instrument, phase, count, failureKind: "history_lookup" },
      "Fresh reasoning generation failed",
    );
    throw new Error("Unable to load novelty history for a fresh diagnostic assessment");
  }
  const recentFingerprints = semanticHistory.map(({ semanticFingerprint }) => semanticFingerprint);
  const exactComparisonPrompts = [
    ...allGeneratedPrompts.map(({ prompt }) => prompt),
    ...templates.map(({ prompt }) => prompt),
    ...canonicalProblems.map(({ prompt }) => prompt),
  ];
  const skillPool: SkillArea[] = templateItems.map(
    (item) => itemScoring(item).skillArea ?? "analysis",
  );
  const fallbackSkills: SkillArea[] = [
    "analysis",
    "inference",
    "evaluation",
    "deduction",
    "induction",
  ];
  const skillSource = skillPool.length > 0 ? skillPool : fallbackSkills;
  const requiredSkills = Array.from(
    { length: count },
    (_, index) => skillSource[index % skillSource.length]!,
  );
  const slots: Array<GeneratedItemContent | undefined> = Array.from({
    length: count,
  });
  const acceptedIndices = new Set<number>();
  const rejectionReasons = new Map<number, string>();

  for (let round = 0; round < 8; round++) {
    if (generationSignal.aborted) break;
    counters.rounds = round + 1;
    const missingIndices = slots
      .map((item, index) => (item === undefined ? index : -1))
      .filter((index) => index >= 0);
    try {
      if (missingIndices.length > 0) {
        const retainedFingerprints = slots.flatMap((item) =>
          item ? [item.semanticFingerprint] : [],
        );
        const comparisonFingerprints = [
          ...recentFingerprints,
          ...retainedFingerprints,
        ];
        const repairGuidance = missingIndices.flatMap((index) => {
          const reason = rejectionReasons.get(index);
          return reason
            ? [{ candidatePosition: index + 1, reason }]
            : [];
        });
        const replacements =
          instrument === "general"
            ? await generateGeneralVariant(
                missingIndices.map((index) => requiredSkills[index]!),
                phase,
                comparisonFingerprints,
                repairGuidance,
                 generateJson,
              )
            : await generateSubjectVariant(
                missingIndices.length,
                phase,
                comparisonFingerprints,
                repairGuidance,
                 subjectAntecedentMaterial,
                 generateJson,
              );
        if (replacements.length !== missingIndices.length) {
          throw new Error("replacement count mismatch");
        }
        missingIndices.forEach((index, replacementIndex) => {
          slots[index] = replacements[replacementIndex]!;
          rejectionReasons.delete(index);
        });
        counters.generatedItems += replacements.length;
      }

      if (slots.some((item) => item === undefined)) {
        counters.generationFailures++;
        continue;
      }
      const merged = slots as GeneratedItemContent[];
      const exactCollisions = exactPromptCollisionIndices(
        merged,
        exactComparisonPrompts,
        new Set(missingIndices),
      );
      if (exactCollisions.length > 0) {
        counters.exactCollisionRejections += exactCollisions.length;
        for (const index of exactCollisions) {
          slots[index] = undefined;
          acceptedIndices.delete(index);
          rejectionReasons.set(
            index,
            "The normalized prompt exactly duplicates an existing or same-batch prompt.",
          );
        }
      }
      let reviewIndices = missingIndices.filter(
        (index) => !exactCollisions.includes(index),
      );
      if (reviewIndices.length === 0) continue;

      const novelty = await generateJson<unknown>(
        'You are a strict grounding and semantic-novelty judge. Return JSON exactly shaped {"accepted":boolean,"rejections":[{"candidateIndex":number,"kind":"grounding"|"novelty","matchedDimensions":string[],"reason":string}]}.',
        JSON.stringify({
          task:
            "Judge only the supplied candidate groups; retained candidates appear only as comparators and must not be re-judged. Accept only if grounding and novelty pass. For subject candidates, grounding fails if a prompt, option, or model answer requires information outside the supplied antecedent material and case facts, asks which concept/idea/principle/formulation/mechanism/stage a case illustrates, asks for terminology/name recall, or gratuitously invokes a named label even when introduced. Options must be complete plain-language explanations; a remembered label cannot be the clue that selects the answer. A subject label absent from the antecedent material is allowed only when the question immediately defines it plainly. For all candidates, reject unnecessary personal names, organizations, products, or invented named entities when a generic role would work. For before-course subject items and all general-reasoning items, every fact and reasoning rule needed for the answer must be in the case. Prefer testing ideas without names. Novelty fails only when one comparator substantially matches at least three exact dimensions: relationships, sequence, decisive evidence, reasoning task. Sharing a concept, skill, format, general role, or broad inference is not duplication. For grounding rejection use kind=grounding and matchedDimensions=[]. For novelty rejection use kind=novelty and list at least three exact dimension names. Return no rejection for an accepted candidate.",
          instrument,
          antecedentMaterial:
            instrument === "subject" ? subjectAntecedentMaterial : null,
          comparisonGroups: reviewIndices.map((index) => ({
            candidatePosition: index + 1,
            candidateIndex: index,
            candidatePrompt: merged[index]!.prompt,
            candidateOptions: (merged[index]!.payload as ItemPayload).options,
            candidateModelAnswer: (merged[index]!.scoring as ItemScoring).modelAnswer,
            candidateFingerprint: merged[index]!.semanticFingerprint,
            recentSameInstrumentAndPhaseFingerprints: recentFingerprints,
            otherSameBatchCandidates: merged
              .map((other, otherIndex) => ({
                candidatePosition: otherIndex + 1,
                candidateIndex: otherIndex,
                semanticFingerprint: other.semanticFingerprint,
              }))
              .filter(({ candidateIndex }) => candidateIndex !== index),
          })),
          response: { accepted: true, rejections: [] },
        }),
      );
      const candidateResponse =
        typeof novelty === "object" &&
        novelty !== null &&
        !Array.isArray(novelty) &&
        Object.keys(novelty).length === 2 &&
        typeof (novelty as { accepted?: unknown }).accepted === "boolean" &&
        Array.isArray((novelty as { rejections?: unknown }).rejections)
          ? (novelty as {
              accepted: boolean;
              rejections: unknown[];
            })
          : null;
      const parsedRejections: Array<{
        candidateIndex: number;
        kind: "grounding" | "novelty";
        matchedDimensions: string[];
        reason: string;
      }> = [];
      const seenIndices = new Set<number>();
      const allowedDimensions = new Set([
        "relationships",
        "sequence",
        "decisive evidence",
        "reasoning task",
      ]);
      let validResponse = candidateResponse !== null;
      if (candidateResponse) {
        for (const rejection of candidateResponse.rejections) {
          if (
            typeof rejection !== "object" ||
            rejection === null ||
            Array.isArray(rejection) ||
            Object.keys(rejection).length !== 4
          ) {
            validResponse = false;
            break;
          }
          const { candidateIndex, kind, matchedDimensions, reason } = rejection as {
            candidateIndex?: unknown;
            kind?: unknown;
            matchedDimensions?: unknown;
            reason?: unknown;
          };
          if (
            !Number.isInteger(candidateIndex) ||
            (candidateIndex as number) < 0 ||
            (candidateIndex as number) >= count ||
            !reviewIndices.includes(candidateIndex as number) ||
            seenIndices.has(candidateIndex as number) ||
            (kind !== "grounding" && kind !== "novelty") ||
            !Array.isArray(matchedDimensions) ||
            (kind === "grounding" && matchedDimensions.length !== 0) ||
            (kind === "novelty" &&
              (matchedDimensions.length < 3 ||
                new Set(matchedDimensions).size !== matchedDimensions.length ||
                !matchedDimensions.every(
                  (dimension) =>
                    typeof dimension === "string" &&
                    allowedDimensions.has(dimension),
                ))) ||
            typeof reason !== "string" ||
            reason.trim().length === 0
          ) {
            validResponse = false;
            break;
          }
          seenIndices.add(candidateIndex as number);
          parsedRejections.push({
            candidateIndex: candidateIndex as number,
            kind,
            matchedDimensions: matchedDimensions as string[],
            reason: reason.trim(),
          });
        }
        if (
          (candidateResponse.accepted && parsedRejections.length !== 0) ||
          (!candidateResponse.accepted && parsedRejections.length === 0)
        ) {
          validResponse = false;
        }
      }
      if (!validResponse || !candidateResponse) {
        counters.malformedJudgeResponses++;
        for (const index of reviewIndices) {
          slots[index] = undefined;
          acceptedIndices.delete(index);
        }
        continue;
      }
      if (candidateResponse.accepted && parsedRejections.length === 0) {
        reviewIndices.forEach((index) => acceptedIndices.add(index));
        if (acceptedIndices.size === count) return merged;
        continue;
      }
      const rejectedIndices = new Set(
        parsedRejections.map(({ candidateIndex }) => candidateIndex),
      );
      for (const index of reviewIndices) {
        if (!rejectedIndices.has(index)) acceptedIndices.add(index);
      }
      counters.groundingRejections += parsedRejections.filter(
        ({ kind }) => kind === "grounding",
      ).length;
      counters.semanticRejections += parsedRejections.filter(
        ({ kind }) => kind === "novelty",
      ).length;
      for (const { candidateIndex, kind, matchedDimensions, reason } of parsedRejections) {
        slots[candidateIndex] = undefined;
        acceptedIndices.delete(candidateIndex);
        rejectionReasons.set(
          candidateIndex,
          kind === "novelty"
            ? `${reason} Change the matched dimensions: ${matchedDimensions.join(", ")}.`
            : reason,
        );
      }
    } catch {
      counters.generationFailures++;
      slots.forEach((_item, index) => {
        if (!acceptedIndices.has(index)) slots[index] = undefined;
      });
      if (generationSignal.aborted) break;
    }
  }
  logger.warn(
    {
      instrument,
      phase,
      count,
      failureKind: "generation_exhausted",
      ...counters,
      remainingPositions: slots.filter((item) => item === undefined).length,
    },
    "Fresh reasoning generation failed",
  );
  throw new Error(
    `Unable to produce a fresh diagnostic assessment after ${counters.rounds} rounds ` +
      `(generated=${counters.generatedItems}, generationFailures=${counters.generationFailures}, ` +
      `exactCollisions=${counters.exactCollisionRejections}, groundingRejections=${counters.groundingRejections}, semanticRejections=${counters.semanticRejections}, ` +
      `malformedJudgments=${counters.malformedJudgeResponses})`,
  );
}

// --- Review ---------------------------------------------------------------

// A per-question review row: the item, what the student answered, and the
// correct answer. Built after submission so the student can see their work.
export interface ReviewItem {
  itemId: number;
  prompt: string;
  options: string[] | null;
  selectedIndex: number | null;
  correctIndex: number | null;
  isCorrect: boolean | null;
  writtenAnswer: string | null;
  modelAnswer: string | null;
  rationale: string | null;
}

export function buildReview(
  format: DiagFormat,
  items: DiagnosticItemRow[],
  responses: ResponseInput[],
  grades: Map<number, PerItemGrade>,
): ReviewItem[] {
  const byItem = new Map(responses.map((r) => [r.itemId, r]));
  return items.map((item) => {
    const resp = byItem.get(item.id);
    const g = grades.get(item.id);
    const showOptions = format !== "written";
    return {
      itemId: item.id,
      prompt: item.prompt,
      options: showOptions ? itemOptions(item) : null,
      selectedIndex:
        showOptions && typeof resp?.selectedIndex === "number"
          ? resp.selectedIndex
          : null,
      correctIndex: showOptions ? (g?.correctIndex ?? null) : null,
      isCorrect: g?.isCorrect ?? null,
      writtenAnswer: format !== "mcq" ? (resp?.writtenAnswer ?? null) : null,
      modelAnswer: g?.modelAnswer ?? null,
      rationale: g?.rationale ?? null,
    };
  });
}

// Strip the hidden scoring key before sending an item to the client. The
// written format hides the options entirely.
export function publicItem(item: DiagnosticItemRow, format: DiagFormat) {
  return {
    id: item.id,
    position: item.position,
    prompt: item.prompt,
    options: format === "written" ? null : itemOptions(item),
  };
}

// Rebuild the per-item grade map from a persisted score summary (used when
// resuming a submitted attempt for review, without re-grading).
export function gradesFromSummary(
  summary: ScoreSummary | null,
): Map<number, PerItemGrade> {
  const map = new Map<number, PerItemGrade>();
  if (!summary?.gradesByItem) return map;
  for (const [k, v] of Object.entries(summary.gradesByItem)) {
    map.set(Number(k), v);
  }
  return map;
}
