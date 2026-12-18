import { Router, type IRouter } from "express";
import { and, asc, desc, eq, isNull, gte } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  attemptsTable,
  diagnosticAssessmentsTable,
  diagnosticItemsTable,
  diagnosticAttemptsTable,
  diagnosticResponsesTable,
  freshQuestionHistoryTable,
} from "@workspace/db";
import {
  ListReasoningAssessmentsResponse,
  GetReasoningAssessmentResponse,
  StartReasoningAttemptResponse,
  StartReasoningAttemptBody,
  SubmitReasoningAttemptResponse,
  SubmitReasoningAttemptBody,
  GetGradebookResponse,
} from "@workspace/api-zod";
import {
  gradeAssessment,
  generateFeedback,
  generateVariantItems,
  itemCountFor,
  buildReview,
  publicItem,
  gradesFromSummary,
  type TestLength,
  type DiagnosticItemRow,
  type GeneratedItemContent,
  type ResponseInput,
  type ReasoningMetric,
  type ScoreSummary,
  type DiagFormat,
} from "../lib/reasoning";

const router: IRouter = Router();

// Diagnostics are ungraded practice: the entire course grade is coursework.
const COURSEWORK_WEIGHT = 100;

function parseIdParam(raw: unknown): number {
  const s = Array.isArray(raw) ? raw[0] : (raw as string);
  return parseInt(s ?? "", 10);
}

type Instrument = "subject" | "general";
type Phase = "before" | "third" | "twothirds" | "after";

// Attempt length was not historically stored on the attempt row. A snapshot is
// complete when its item count matches any supported length for its instrument;
// a non-retake open must resume that snapshot regardless of the new request's
// omitted/default length.
function isCompleteAttemptSnapshot(instrument: Instrument, itemCount: number): boolean {
  const validCounts = (["short", "medium", "long"] as const).map((length) =>
    itemCountFor(instrument, length),
  );
  return validCounts.includes(itemCount);
}

type ItemRowRaw = typeof diagnosticItemsTable.$inferSelect;

function mapItemRows(rows: ItemRowRaw[]): DiagnosticItemRow[] {
  return rows.map((r) => ({
    id: r.id,
    position: r.position,
    type: r.type,
    prompt: r.prompt,
    payload: r.payload,
    scoring: r.scoring,
  }));
}

// The seeded "template" items for an assessment (attemptId IS NULL). Used for
// the first take, the assessment preview, and as the blueprint for retake
// generation.
async function loadTemplateItems(assessmentId: number): Promise<DiagnosticItemRow[]> {
  const rows = await db
    .select()
    .from(diagnosticItemsTable)
    .where(
      and(
        eq(diagnosticItemsTable.assessmentId, assessmentId),
        isNull(diagnosticItemsTable.attemptId),
      ),
    )
    .orderBy(asc(diagnosticItemsTable.position));
  return mapItemRows(rows);
}

// Attempt items are immutable fresh snapshots. Seed rows are never presentable.
async function loadItemsForAttempt(
  assessmentId: number,
  attemptId: number,
): Promise<DiagnosticItemRow[]> {
  const rows = await db
    .select()
    .from(diagnosticItemsTable)
    .where(eq(diagnosticItemsTable.attemptId, attemptId))
    .orderBy(asc(diagnosticItemsTable.position));
  return mapItemRows(rows);
}

// Persist freshly generated items, tagged to an attempt.
async function insertAttemptItems(
  assessmentId: number,
  attemptId: number,
  contents: GeneratedItemContent[],
): Promise<void> {
  if (contents.length === 0) return;
  await db.insert(diagnosticItemsTable).values(
    contents.map((c, i) => ({
      assessmentId,
      attemptId,
      position: i,
      type: c.type,
      prompt: c.prompt,
      payload: c.payload,
      scoring: c.scoring,
    })),
  );
}

router.get("/reasoning/assessments", async (_req, res) => {
  const assessments = await db
    .select()
    .from(diagnosticAssessmentsTable)
    .where(gte(diagnosticAssessmentsTable.position, 0))
    .orderBy(asc(diagnosticAssessmentsTable.position));
  const result = await Promise.all(
    assessments.map(async (a) => {
      const items = await db
        .select({ id: diagnosticItemsTable.id })
        .from(diagnosticItemsTable)
        .where(
          and(
            eq(diagnosticItemsTable.assessmentId, a.id),
            isNull(diagnosticItemsTable.attemptId),
          ),
        );
      const attempts = await db
        .select()
        .from(diagnosticAttemptsTable)
        .where(eq(diagnosticAttemptsTable.assessmentId, a.id))
        .orderBy(asc(diagnosticAttemptsTable.id));
      const submitted = attempts.find((x) => x.status === "submitted");
      const inProgress = attempts.find((x) => x.status === "in_progress");
      const status: "not_started" | "in_progress" | "passed" = submitted
        ? "passed"
        : inProgress
        ? "in_progress"
        : "not_started";
      const last = attempts[attempts.length - 1];
      return {
        id: a.id,
        instrument: a.instrument as Instrument,
        phase: a.phase as Phase,
        format: a.format as DiagFormat,
        title: a.title,
        subtitle: a.subtitle,
        itemCount: items.length,
        status,
        lastAttemptId: last?.id ?? null,
      };
    }),
  );
  res.json(ListReasoningAssessmentsResponse.parse(result));
});

router.get("/reasoning/assessments/:assessmentId", async (req, res): Promise<void> => {
  const id = parseIdParam(req.params.assessmentId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const [a] = await db
    .select()
    .from(diagnosticAssessmentsTable)
    .where(eq(diagnosticAssessmentsTable.id, id));
  if (!a) {
    res.status(404).json({ error: "not found" });
    return;
  }
  const format = a.format as DiagFormat;
  const attempts = await db
    .select()
    .from(diagnosticAttemptsTable)
    .where(eq(diagnosticAttemptsTable.assessmentId, id));
  const status: "not_started" | "in_progress" | "passed" = attempts.some(
    (x) => x.status === "submitted",
  )
    ? "passed"
    : attempts.some((x) => x.status === "in_progress")
    ? "in_progress"
    : "not_started";
  res.json(
    GetReasoningAssessmentResponse.parse({
      id: a.id,
      instrument: a.instrument as Instrument,
      phase: a.phase as Phase,
      format,
      title: a.title,
      subtitle: a.subtitle,
      instructions: a.instructions,
      status,
      // Seed rows are blueprint-only. Questions arrive only after /start
      // creates and persists this learner's fresh immutable attempt.
      items: [],
    }),
  );
});

router.post("/reasoning/assessments/:assessmentId/start", async (req, res): Promise<void> => {
  res.setTimeout(5 * 60 * 1000);
  const id = parseIdParam(req.params.assessmentId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const parsedBody = StartReasoningAttemptBody.safeParse(req.body ?? {});
  if (!parsedBody.success) {
    res.status(400).json({ error: parsedBody.error.message });
    return;
  }
  const retake = parsedBody.data.retake === true;

  const [a] = await db
    .select()
    .from(diagnosticAssessmentsTable)
    .where(eq(diagnosticAssessmentsTable.id, id));
  if (!a) {
    res.status(404).json({ error: "assessment not found" });
    return;
  }
  const format = a.format as DiagFormat;
  const length = (parsedBody.data.length ?? "medium") as TestLength;
  const instrument = a.instrument as Instrument;
  const phase = a.phase as Phase;
  const count = itemCountFor(instrument, length);

  // On a normal open we resume an in-progress attempt (so a refresh mid-test
  // never loses progress) or surface an already-passed attempt for review.
  // On a retake the student explicitly restarted: discard any unfinished
  // attempt so a brand-new set of questions is generated at the chosen length.
  const existing = await db
    .select()
    .from(diagnosticAttemptsTable)
    .where(eq(diagnosticAttemptsTable.assessmentId, id))
    .orderBy(asc(diagnosticAttemptsTable.id));
  if (retake) {
    const unfinished = existing.filter((x) => x.status === "in_progress");
    for (const att of unfinished) {
      await db
        .delete(diagnosticItemsTable)
        .where(eq(diagnosticItemsTable.attemptId, att.id));
      await db
        .delete(diagnosticAttemptsTable)
        .where(eq(diagnosticAttemptsTable.id, att.id));
    }
  }
  let reusable = retake
    ? undefined
    : existing.find((x) => x.status === "in_progress") ??
      existing.find((x) => x.status === "submitted");
  if (reusable) {
    const items = await loadItemsForAttempt(id, reusable.id);
    // Legacy attempts can predate immutable attempt-owned item snapshots.
    // They must never produce an empty test/review or fall back to seed rows.
    // Non-retake opens preserve any complete supported snapshot even when the
    // request omits length (and therefore defaults differently). Only legacy
    // zero/partial snapshots are unusable and replaced.
    if (!isCompleteAttemptSnapshot(instrument, items.length)) {
      if (reusable.status === "in_progress") {
        try {
          await db.transaction(async (tx) => {
            await tx
              .delete(diagnosticResponsesTable)
              .where(eq(diagnosticResponsesTable.attemptId, reusable!.id));
            await tx
              .delete(diagnosticItemsTable)
              .where(eq(diagnosticItemsTable.attemptId, reusable!.id));
            await tx
              .delete(diagnosticAttemptsTable)
              .where(eq(diagnosticAttemptsTable.id, reusable!.id));
          });
        } catch {
          res.status(503).json({
            error: "Fresh assessment questions are temporarily unavailable. Please try again.",
          });
          return;
        }
      }
      // Keep a submitted legacy record for audit/history, but do not expose an
      // empty or incomplete review from the normal start flow.
      reusable = undefined;
    }
  }
  if (reusable) {
    const items = await loadItemsForAttempt(id, reusable.id);
    const reviewed = reusable.status === "submitted";
    const summary = reviewed
      ? (reusable.scoreSummary as ScoreSummary | null)
      : null;
    const storedResponses = reviewed
      ? ((reusable.responses as ResponseInput[] | null) ?? [])
      : [];
    // Reuse the per-item grades persisted at submit time so the review shows the
    // exact answers/feedback it was graded against (no re-grading).
    const grades = gradesFromSummary(summary);
    res.json(
      StartReasoningAttemptResponse.parse({
        id: reusable.id,
        assessmentId: reusable.assessmentId,
        status: reusable.status as "in_progress" | "submitted",
        startedAt: reusable.startedAt.toISOString(),
        submittedAt: reusable.submittedAt?.toISOString() ?? null,
        passed: reusable.passed,
        feedback: reusable.feedback,
        headline: summary?.headline ?? null,
        metrics: (summary?.metrics as ReasoningMetric[] | undefined) ?? null,
        review: reviewed
          ? buildReview(format, items, storedResponses, grades)
          : null,
        items: items.map((it) => publicItem(it, format)),
      }),
    );
    return;
  }

  let created: typeof diagnosticAttemptsTable.$inferSelect | undefined;
  try {
    [created] = await db
      .insert(diagnosticAttemptsTable)
      .values({ assessmentId: id, status: "in_progress" })
      .returning();
  } catch {
    res.status(503).json({
      error: "Fresh assessment questions are temporarily unavailable. Please try again.",
    });
    return;
  }
  if (!created) {
    res.status(503).json({
      error: "Fresh assessment questions are temporarily unavailable. Please try again.",
    });
    return;
  }

  // Every occurrence of the assessment presents freshly generated questions of
  // the same kind (different scenarios/items) — including the very first take
  // and any take after a course reset. The seeded template is only the
  // structural blueprint only; generation failures fail closed rather than
  // exposing a seeded template.
  const template = await loadTemplateItems(id);
  let variant: GeneratedItemContent[];
  try {
    variant = await generateVariantItems(instrument, phase, template, count, String(id));
    if (variant.length !== count) throw new Error("wrong generated item count");
    await insertAttemptItems(id, created.id, variant);
    await db.insert(freshQuestionHistoryTable).values(
      variant.map((item) => ({
        assignmentId: null,
        topicId: null,
        purpose: `reasoning_assessment:${id}`,
        responseType: "multiple_choice",
        semanticFingerprint: item.semanticFingerprint,
        prompt: item.prompt,
      })),
    );
  } catch (error) {
    req.log.warn(
      {
        assessmentId: id,
        attemptId: created.id,
        instrument,
        phase,
        count,
        error:
          error instanceof Error
            ? { name: error.name, message: error.message }
            : { name: "UnknownError" },
      },
      "Fresh reasoning assessment generation failed",
    );
    await db.delete(diagnosticItemsTable).where(eq(diagnosticItemsTable.attemptId, created.id));
    await db.delete(diagnosticAttemptsTable).where(eq(diagnosticAttemptsTable.id, created.id));
    res.status(503).json({ error: "Fresh assessment questions are temporarily unavailable. Please try again." });
    return;
  }
  const items = await loadItemsForAttempt(id, created.id);
  if (items.length !== count) {
    await db.delete(diagnosticAttemptsTable).where(eq(diagnosticAttemptsTable.id, created.id));
    res.status(503).json({ error: "Fresh assessment questions are temporarily unavailable. Please try again." });
    return;
  }

  res.json(
    StartReasoningAttemptResponse.parse({
      id: created.id,
      assessmentId: created.assessmentId,
      status: "in_progress",
      startedAt: created.startedAt.toISOString(),
      submittedAt: null,
      passed: null,
      feedback: null,
      items: items.map((it) => publicItem(it, format)),
    }),
  );
});

router.post("/reasoning/assessments/:assessmentId/submit", async (req, res): Promise<void> => {
  const id = parseIdParam(req.params.assessmentId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const parsed = SubmitReasoningAttemptBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [a] = await db
    .select()
    .from(diagnosticAssessmentsTable)
    .where(eq(diagnosticAssessmentsTable.id, id));
  if (!a) {
    res.status(404).json({ error: "assessment not found" });
    return;
  }

  const responses = parsed.data.responses as ResponseInput[];

  // Attach only to an existing immutable fresh attempt. A caller must start an
  // assessment before submitting; seed rows are never a grading fallback.
  // Order DESC so we always target the NEWEST attempt: a length restart deletes
  // the prior in-progress attempt, but if a race ever leaves more than one, the
  // student is answering the most recently generated items, so grade against
  // those (matching item IDs) rather than a stale older attempt.
  const attempts = await db
    .select()
    .from(diagnosticAttemptsTable)
    .where(eq(diagnosticAttemptsTable.assessmentId, id))
    .orderBy(desc(diagnosticAttemptsTable.id));
  const target =
    attempts.find((x) => x.status === "in_progress") ?? attempts[0];

  if (!target) {
    res.status(409).json({ error: "Start a fresh assessment attempt before submitting." });
    return;
  }
  const items = await loadItemsForAttempt(id, target.id);
  if (items.length === 0) {
    res.status(409).json({ error: "This assessment attempt has no fresh questions." });
    return;
  }
  const instrument = a.instrument as Instrument;
  const format = a.format as DiagFormat;
  // Grade the attempt format-aware: mcq/hybrid by chosen option (critical uses
  // a model judge for the genuinely correct option), written by AI semantic
  // equivalence against each item's model answer. The per-item grades are
  // persisted on the summary so a later review needs no re-grading.
  const { summary, grades } = await gradeAssessment(
    instrument,
    format,
    items,
    responses,
  );
  const feedback = await generateFeedback(instrument, a.title, summary);

  // Pass/Fail policy: submitting the assessment is a pass.
  const passed = true;

  let attemptId: number;
  if (target) {
    attemptId = target.id;
    await db
      .update(diagnosticAttemptsTable)
      .set({
        status: "submitted",
        passed,
        feedback,
        responses,
        scoreSummary: summary,
        submittedAt: new Date(),
      })
      .where(eq(diagnosticAttemptsTable.id, target.id));
  } else {
    const [created] = await db
      .insert(diagnosticAttemptsTable)
      .values({
        assessmentId: id,
        status: "submitted",
        passed,
        feedback,
        responses,
        scoreSummary: summary,
        submittedAt: new Date(),
      })
      .returning();
    if (!created) {
      res.status(500).json({ error: "failed to record attempt" });
      return;
    }
    attemptId = created.id;
  }

  // Persist one normalized row per answered item (replacing any prior rows for
  // this attempt). isCorrect/writtenAnswer come from the format-aware grading.
  await db
    .delete(diagnosticResponsesTable)
    .where(eq(diagnosticResponsesTable.attemptId, attemptId));
  const byItem = new Map(responses.map((r) => [r.itemId, r]));
  const rows = items.map((item) => {
    const resp = byItem.get(item.id);
    const grade = grades.get(item.id);
    return {
      attemptId,
      itemId: item.id,
      selectedIndex: format === "written" ? null : resp?.selectedIndex ?? null,
      writtenAnswer:
        format === "mcq" ? null : resp?.writtenAnswer?.trim() || null,
      isCorrect: grade?.isCorrect ?? null,
    };
  });
  if (rows.length > 0) {
    await db.insert(diagnosticResponsesTable).values(rows);
  }

  res.json(
    SubmitReasoningAttemptResponse.parse({
      attemptId,
      passed,
      feedback,
      headline: summary.headline,
      metrics: summary.metrics,
      review: buildReview(format, items, responses, grades),
    }),
  );
});

router.get("/reasoning/grades", async (_req, res) => {
  // ---- Coursework (100%) ----
  const assignments = await db
    .select()
    .from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1))
    .orderBy(asc(assignmentsTable.weekNumber), asc(assignmentsTable.position));
  const coursework = await Promise.all(
    assignments.map(async (a) => {
      const attempts = await db
        .select()
        .from(attemptsTable)
        .where(eq(attemptsTable.assignmentId, a.id));
      const submitted = attempts.filter((x) => x.status === "submitted");
      const inProgress = attempts.some((x) => x.status === "in_progress");
      const best = submitted.reduce(
        (b, x) => (x.scorePercent != null && x.scorePercent > b ? x.scorePercent : b),
        -1,
      );
      const status: "not_started" | "in_progress" | "submitted" =
        submitted.length > 0 ? "submitted" : inProgress ? "in_progress" : "not_started";
      return {
        id: a.id,
        kind: a.kind as "homework" | "test" | "midterm" | "final",
        title: a.title,
        weekNumber: a.weekNumber,
        status,
        bestScore: best < 0 ? null : best,
      };
    }),
  );
  const courseworkAvg =
    coursework.length === 0
      ? 0
      : coursework.reduce((s, c) => s + (c.bestScore ?? 0), 0) / coursework.length;

  // ---- Diagnostics (ungraded practice — 0% of grade) ----
  // Listed for the student's own reference only; completing them never changes
  // the grade. Each logical test is one (instrument, phase) group offered in
  // three selectable answer formats; the formats are ALTERNATIVES, so progress
  // is measured per group, not per assessment row.
  const assessments = await db
    .select()
    .from(diagnosticAssessmentsTable)
    .where(gte(diagnosticAssessmentsTable.position, 0))
    .orderBy(asc(diagnosticAssessmentsTable.position));

  type GroupAcc = {
    repId: number;
    repPosition: number;
    instrument: Instrument;
    phase: Phase;
    title: string;
    passed: boolean;
    inProgress: boolean;
  };
  const groups = new Map<string, GroupAcc>();
  for (const a of assessments) {
    const attempts = await db
      .select()
      .from(diagnosticAttemptsTable)
      .where(eq(diagnosticAttemptsTable.assessmentId, a.id));
    const passed = attempts.some((x) => x.status === "submitted" && x.passed);
    const inProgress = attempts.some((x) => x.status === "in_progress");
    const key = `${a.instrument}:${a.phase}`;
    const existing = groups.get(key);
    // Strip the trailing " · <format>" suffix so the group row carries the
    // shared base title regardless of which format was authored first.
    const baseTitle = a.title.split(" · ")[0]!;
    if (!existing) {
      groups.set(key, {
        repId: a.id,
        repPosition: a.position,
        instrument: a.instrument as Instrument,
        phase: a.phase as Phase,
        title: baseTitle,
        passed,
        inProgress,
      });
    } else {
      existing.passed = existing.passed || passed;
      existing.inProgress = existing.inProgress || inProgress;
      // Keep the earliest-positioned assessment as the group representative.
      if (a.position < existing.repPosition) {
        existing.repId = a.id;
        existing.repPosition = a.position;
      }
    }
  }

  const reasoning = Array.from(groups.values())
    .sort((x, y) => x.repPosition - y.repPosition)
    .map((g) => {
      const status: "not_started" | "in_progress" | "passed" = g.passed
        ? "passed"
        : g.inProgress
        ? "in_progress"
        : "not_started";
      return {
        id: g.repId,
        instrument: g.instrument,
        phase: g.phase,
        title: g.title,
        status,
      };
    });
  const passedCount = reasoning.filter((r) => r.status === "passed").length;

  // The whole grade is coursework; diagnostics are ungraded practice.
  const courseworkEarned = (courseworkAvg / 100) * COURSEWORK_WEIGHT;
  const overall = courseworkEarned;

  const letterGrade =
    overall >= 90
      ? "A"
      : overall >= 80
      ? "B"
      : overall >= 70
      ? "C"
      : overall >= 60
      ? "D"
      : "F";

  res.json(
    GetGradebookResponse.parse({
      overallPercent: Math.round(overall * 10) / 10,
      letterGrade,
      components: [
        {
          key: "coursework",
          label: "Coursework",
          weightPercent: COURSEWORK_WEIGHT,
          earnedPercent: Math.round(courseworkEarned * 10) / 10,
          detail: `Average ${Math.round(courseworkAvg)}% across ${coursework.length} assignments`,
        },
        {
          key: "diagnostics",
          label: "Diagnostic checks",
          weightPercent: 0,
          earnedPercent: 0,
          detail: `Ungraded practice — does not affect your grade (${passedCount} of ${reasoning.length} taken)`,
        },
      ],
      coursework,
      reasoning,
    }),
  );
});

export default router;
