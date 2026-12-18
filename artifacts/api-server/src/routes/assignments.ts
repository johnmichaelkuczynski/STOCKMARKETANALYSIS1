import { Router, type IRouter } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  attemptsTable,
  answersTable,
  topicsTable,
  attemptProblemSnapshotsTable,
  freshQuestionHistoryTable,
} from "@workspace/db";
import {
  GetAssignmentResponse,
  ListAssignmentsResponse,
  SaveAnswerBody,
  GradeAttemptProblemResponse,
  StartAssignmentAttemptResponse,
  GetAttemptResponse,
  SubmitAttemptResponse,
  SubmitAttemptBody,
} from "@workspace/api-zod";
import { gradeAnswer } from "../lib/grading";
import { detect } from "../lib/detection";
import { gradeMultipleChoice } from "../lib/multipleChoiceGrading";
import { requireAiAllowance } from "../lib/usage";
import { validateAnswerFormat } from "../lib/answerFormat";
import { generateFreshQuestions } from "../lib/freshQuestions";
import { generateBeforePersisting } from "../lib/questionSafety";

const router: IRouter = Router();

function parseIdParam(raw: unknown): number {
  const s = Array.isArray(raw) ? raw[0] : (raw as string);
  return parseInt(s ?? "", 10);
}

router.get("/assignments", async (_req, res) => {
  const rows = await db
    .select()
    .from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1))
    .orderBy(asc(assignmentsTable.weekNumber), asc(assignmentsTable.position));
  const result = await Promise.all(
    rows.map(async (a) => {
      const counts = await db.execute(
        sql`select count(*)::int as n from problems where assignment_id = ${a.id}`,
      );
      const n = (counts.rows[0] as { n?: number } | undefined)?.n ?? 0;
      const attempts = await db
        .select()
        .from(attemptsTable)
        .where(eq(attemptsTable.assignmentId, a.id))
        .orderBy(asc(attemptsTable.id));
      const submitted = attempts.filter((x) => x.status === "submitted");
      const inProgress = attempts.find((x) => x.status === "in_progress");
      const best = submitted.reduce(
        (b, x) => (x.scorePercent != null && x.scorePercent > b ? x.scorePercent : b),
        -1,
      );
      const status: "not_started" | "in_progress" | "submitted" = inProgress
        ? "in_progress"
        : submitted.length > 0
        ? "submitted"
        : "not_started";
      const last = attempts[attempts.length - 1];
      return {
        id: a.id,
        kind: a.kind as "homework" | "test" | "midterm" | "final",
        title: a.title,
        weekNumber: a.weekNumber,
        problemCount: n,
        isTimed: a.isTimed,
        timeLimitMinutes: a.timeLimitMinutes,
        status,
        bestScore: best < 0 ? null : best,
        lastAttemptId: last?.id ?? null,
      };
    }),
  );
  res.json(ListAssignmentsResponse.parse(result));
});

router.get("/assignments/:assignmentId", async (req, res): Promise<void> => {
  const id = parseIdParam(req.params.assignmentId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const [a] = await db.select().from(assignmentsTable).where(eq(assignmentsTable.id, id));
  if (!a) {
    res.status(404).json({ error: "not found" });
    return;
  }
  res.json(
    GetAssignmentResponse.parse({
      id: a.id,
      kind: a.kind as "homework" | "test" | "midterm" | "final",
      title: a.title,
      weekNumber: a.weekNumber,
      isTimed: a.isTimed,
      timeLimitMinutes: a.timeLimitMinutes,
      instructions: a.instructions,
      // Canonical seed rows are structural blueprints only. Learner-facing
      // questions are available exclusively on an attempt snapshot.
      problems: [],
    }),
  );
});

async function loadAttempt(attemptId: number) {
  const [attempt] = await db
    .select()
    .from(attemptsTable)
    .where(eq(attemptsTable.id, attemptId));
  if (!attempt) return null;
  const answers = await db
    .select()
    .from(answersTable)
    .where(eq(answersTable.attemptId, attemptId));
  const problems = await db
    .select({
      id: attemptProblemSnapshotsTable.problemId,
      position: attemptProblemSnapshotsTable.position,
      prompt: attemptProblemSnapshotsTable.prompt,
      topicId: attemptProblemSnapshotsTable.topicId,
      topicTitle: topicsTable.title,
      hint: attemptProblemSnapshotsTable.hint,
      responseType: attemptProblemSnapshotsTable.responseType,
      options: attemptProblemSnapshotsTable.options,
    })
    .from(attemptProblemSnapshotsTable)
    .leftJoin(topicsTable, eq(attemptProblemSnapshotsTable.topicId, topicsTable.id))
    .where(eq(attemptProblemSnapshotsTable.attemptId, attemptId))
    .orderBy(asc(attemptProblemSnapshotsTable.position));
  return {
    id: attempt.id,
    assignmentId: attempt.assignmentId,
    status: attempt.status as "in_progress" | "submitted",
    startedAt: attempt.startedAt.toISOString(),
    submittedAt: attempt.submittedAt?.toISOString() ?? null,
    deadlineAt: attempt.deadlineAt?.toISOString() ?? null,
    problems,
    answers: answers.map((x) => ({
      problemId: x.problemId,
      answer: x.answer,
      keystrokeCount: x.keystrokeCount,
      eraseCount: x.eraseCount,
      bulkInsertCount: x.bulkInsertCount,
      longestBulkInsertChars: x.longestBulkInsertChars,
      rewriteSegments: x.rewriteSegments,
      durationMs: x.durationMs,
    })),
  };
}

router.post("/assignments/:assignmentId/start", async (req, res): Promise<void> => {
  res.setTimeout(5 * 60 * 1000);
  const id = parseIdParam(req.params.assignmentId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const [a] = await db.select().from(assignmentsTable).where(eq(assignmentsTable.id, id));
  if (!a) {
    res.status(404).json({ error: "assignment not found" });
    return;
  }

  // Resume any in-progress attempt
  const [existing] = await db
    .select()
    .from(attemptsTable)
    .where(and(eq(attemptsTable.assignmentId, id), eq(attemptsTable.status, "in_progress")));
  if (existing) {
    const snapshots = await db
      .select({ id: attemptProblemSnapshotsTable.id })
      .from(attemptProblemSnapshotsTable)
      .where(eq(attemptProblemSnapshotsTable.attemptId, existing.id))
      .limit(1);
    if (snapshots.length > 0) {
      const state = await loadAttempt(existing.id);
      res.json(StartAssignmentAttemptResponse.parse(state));
      return;
    }
    // A prior interrupted/legacy creation can leave an in-progress shell with
    // no immutable prompts. It is not resumable and must never surface as an
    // empty assignment (nor fall back to seeded prompts).
    await db.delete(attemptsTable).where(eq(attemptsTable.id, existing.id));
  }

  const deadlineAt =
    a.isTimed && a.timeLimitMinutes
      ? new Date(Date.now() + a.timeLimitMinutes * 60_000)
      : null;
  let created;
  try {
    created = await generateBeforePersisting(
      () => generateFreshQuestions(id),
      async (fresh) => {
        const [newAttempt] = await db.transaction(async (tx) => {
          const [attempt] = await tx
            .insert(attemptsTable)
            .values({ assignmentId: id, status: "in_progress", deadlineAt })
            .returning();
          if (!attempt) return [];
          await tx.insert(attemptProblemSnapshotsTable).values(
            fresh.map((question) => ({
              attemptId: attempt.id,
              assignmentId: id,
              topicId: question.topicId,
              problemId: question.problemId,
              position: question.position,
              prompt: question.prompt,
              responseType: question.responseType,
              options: question.options,
              correctAnswer: question.correctAnswer,
              explanation: question.explanation,
              hint: null,
              semanticFingerprint: question.semanticFingerprint,
            })),
          );
          await tx.insert(freshQuestionHistoryTable).values(
            fresh.map((question) => ({
              assignmentId: id,
              topicId: question.topicId,
              responseType: question.responseType,
              prompt: question.prompt,
              semanticFingerprint: question.semanticFingerprint,
            })),
          );
          return [attempt];
        });
        return newAttempt;
      },
    );
  } catch (error) {
    req.log.warn({ err: error }, "Fresh assignment question generation failed closed");
    res.status(503).json({
      error: "Fresh question generation is temporarily unavailable. No attempt was created.",
    });
    return;
  }
  if (!created) {
    res.status(500).json({ error: "failed to create" });
    return;
  }
  const state = await loadAttempt(created.id);
  res.json(StartAssignmentAttemptResponse.parse(state));
});

router.get("/assignments/attempts/:attemptId", async (req, res): Promise<void> => {
  const id = parseIdParam(req.params.attemptId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const state = await loadAttempt(id);
  if (!state) {
    res.status(404).json({ error: "attempt not found" });
    return;
  }
  res.json(GetAttemptResponse.parse(state));
});

router.put("/assignments/attempts/:attemptId/answer", async (req, res): Promise<void> => {
  const id = parseIdParam(req.params.attemptId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const parsed = SaveAnswerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { problemId, answer, trace } = parsed.data;

  const outcome = await db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(attemptsTable)
      .where(eq(attemptsTable.id, id))
      .for("update");
    if (!attempt) return "not_found" as const;
    if (attempt.status !== "in_progress") return "submitted" as const;
    const [snapshot] = await tx
      .select({ problemId: attemptProblemSnapshotsTable.problemId })
      .from(attemptProblemSnapshotsTable)
      .where(
        and(
          eq(attemptProblemSnapshotsTable.attemptId, id),
          eq(attemptProblemSnapshotsTable.problemId, problemId),
        ),
      );
    if (!snapshot) return "invalid_problem" as const;
    const [existing] = await tx
      .select()
      .from(answersTable)
      .where(and(eq(answersTable.attemptId, id), eq(answersTable.problemId, problemId)));

    const values = {
      attemptId: id,
      problemId,
      answer,
      keystrokeCount: trace.keystrokeCount,
      eraseCount: trace.eraseCount,
      bulkInsertCount: trace.bulkInsertCount ?? 0,
      longestBulkInsertChars: trace.longestBulkInsertChars ?? 0,
      rewriteSegments: trace.rewriteSegments ?? 0,
      durationMs: trace.durationMs,
      // A changed response invalidates any immediate grade for the prior text.
      correct: null,
      updatedAt: new Date(),
    };
    if (existing) {
      await tx.update(answersTable).set(values).where(eq(answersTable.id, existing.id));
    } else {
      await tx.insert(answersTable).values(values);
    }
    return "saved" as const;
  });

  if (outcome === "not_found") {
    res.status(404).json({ error: "attempt not found" });
    return;
  }
  if (outcome === "submitted") {
    res.status(400).json({ error: "attempt already submitted" });
    return;
  }
  if (outcome === "invalid_problem") {
    res.status(404).json({ error: "problem not found in this attempt" });
    return;
  }
  res.json({ ok: true });
});

router.post(
  "/assignments/attempts/:attemptId/problems/:problemId/grade",
  async (req, res): Promise<void> => {
    const attemptId = parseIdParam(req.params.attemptId);
    const problemId = parseIdParam(req.params.problemId);
    if (!Number.isFinite(attemptId) || !Number.isFinite(problemId)) {
      res.status(400).json({ error: "invalid id" });
      return;
    }

    const [attempt] = await db
      .select()
      .from(attemptsTable)
      .where(eq(attemptsTable.id, attemptId));
    if (!attempt) {
      res.status(404).json({ error: "attempt not found" });
      return;
    }
    if (attempt.status !== "in_progress") {
      res.status(400).json({ error: "attempt already submitted" });
      return;
    }

    const [problem] = await db
      .select()
      .from(attemptProblemSnapshotsTable)
      .where(
        and(
          eq(attemptProblemSnapshotsTable.problemId, problemId),
          eq(attemptProblemSnapshotsTable.attemptId, attemptId),
        ),
      );
    if (!problem) {
      res.status(404).json({ error: "problem not found in this attempt" });
      return;
    }

    const [saved] = await db
      .select()
      .from(answersTable)
      .where(
        and(
          eq(answersTable.attemptId, attemptId),
          eq(answersTable.problemId, problemId),
        ),
      );
    const userAnswer = saved?.answer ?? "";
    if (!userAnswer.trim()) {
      res.status(400).json({ error: "save an answer before grading it" });
      return;
    }
    const formatCheck = validateAnswerFormat({
      responseType: problem.responseType,
      prompt: problem.prompt,
      answer: userAnswer,
    });
    if (!formatCheck.valid) {
      res.json(
        GradeAttemptProblemResponse.parse({
          problemId,
          correct: false,
          score: 0,
          total: 1,
          percent: 0,
          explanation: formatCheck.message,
        }),
      );
      return;
    }

    const multipleChoiceGrade =
      problem.responseType === "multiple_choice"
        ? gradeMultipleChoice(problem, userAnswer)
        : null;
    let graded;
    if (multipleChoiceGrade) {
      graded = {
        correct: multipleChoiceGrade.correct,
        explanation: multipleChoiceGrade.correct
          ? `Correct. ${problem.explanation}`
          : `The strongest answer is: ${multipleChoiceGrade.displayedCorrectAnswer} ${problem.explanation}`,
      };
    } else {
      if (!(await requireAiAllowance(req, res, "ai_feedback"))) return;
      graded = await gradeAnswer({
        prompt: problem.prompt,
        correctAnswer: problem.correctAnswer,
        userAnswer,
      });
    }
    // Immediate grades are authoritative for this exact saved answer and are
    // reused during final submission, avoiding a second LLM grading call.
    const persisted = await db
      .update(answersTable)
      .set({ correct: graded.correct })
      .where(
        and(
          eq(answersTable.attemptId, attemptId),
          eq(answersTable.problemId, problemId),
          // The AI call above is asynchronous. Bind this grade to precisely
          // the saved text that was read, so a concurrent autosave cannot
          // receive a stale grade for an earlier answer.
          eq(answersTable.answer, userAnswer),
        ),
      )
      .returning({ id: answersTable.id });
    if (persisted.length === 0) {
      res.status(409).json({
        error: "The answer changed while it was being graded. Retry grading the current answer.",
      });
      return;
    }
    const score = graded.correct ? 1 : 0;
    res.json(
      GradeAttemptProblemResponse.parse({
        problemId,
        correct: graded.correct,
        score,
        total: 1,
        percent: score * 100,
        explanation: graded.explanation,
      }),
    );
  },
);

router.post("/assignments/attempts/:attemptId/submit", async (req, res): Promise<void> => {
  const id = parseIdParam(req.params.attemptId);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "invalid id" });
    return;
  }
  const parsed = SubmitAttemptBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { answers: finalAnswers, skipDetection } = parsed.data;
  const [attempt] = await db.select().from(attemptsTable).where(eq(attemptsTable.id, id));
  if (!attempt) {
    res.status(404).json({ error: "attempt not found" });
    return;
  }
  if (attempt.status !== "in_progress") {
    res.status(400).json({ error: "attempt already submitted" });
    return;
  }
  const problems = await db
    .select()
    .from(attemptProblemSnapshotsTable)
    .where(eq(attemptProblemSnapshotsTable.attemptId, id))
    .orderBy(asc(attemptProblemSnapshotsTable.position));
  const validProblemIds = new Set(problems.map((problem) => problem.problemId));
  const finalByProblem = new Map(finalAnswers.map((answer) => [answer.problemId, answer]));
  if (
    problems.length === 0 ||
    finalByProblem.size !== finalAnswers.length ||
    finalByProblem.size !== validProblemIds.size ||
    [...finalByProblem.keys()].some((problemId) => !validProblemIds.has(problemId))
  ) {
    res.status(400).json({ error: "final answers must contain exactly one answer for every attempt problem" });
    return;
  }

  const savedAnswers = await db
    .select()
    .from(answersTable)
    .where(eq(answersTable.attemptId, id));
  const byProblem = new Map(savedAnswers.map((a) => [a.problemId, a]));

  // Do all fallible work before persisting the authoritative final answers or
  // changing attempt status. Thus an allowance, grading, or detection failure
  // leaves this attempt recoverable and in progress.
  const perProblem: Array<{
    problemId: number;
    correct: boolean;
    userAnswer: string;
    correctAnswer: string;
    explanation: string;
  }> = [];
  const detection: Array<{ problemId: number; [key: string]: unknown }> = [];
  const staged: Array<{
    problemId: number;
    finalAnswer: (typeof finalAnswers)[number];
    graded: { correct: boolean; explanation: string };
    det: Awaited<ReturnType<typeof detect>> | null;
  }> = [];
  let score = 0;
  for (const p of problems) {
    const finalAnswer = finalByProblem.get(p.problemId)!;
    const previous = byProblem.get(p.problemId);
    const userAnswer = finalAnswer.answer;
    const formatCheck = validateAnswerFormat({
      responseType: p.responseType,
      prompt: p.prompt,
      answer: userAnswer,
    });
    const multipleChoiceGrade =
      p.responseType === "multiple_choice"
        ? gradeMultipleChoice(p, userAnswer)
        : null;
    let graded: { correct: boolean; explanation: string };
    if (!formatCheck.valid) {
      graded = {
        correct: false,
        explanation: formatCheck.message ?? "The response length is invalid.",
      };
    } else if (multipleChoiceGrade) {
      // Multiple-choice grading is deterministic and never calls AI services.
      graded = {
        correct: multipleChoiceGrade.correct,
        explanation: multipleChoiceGrade.correct
          ? p.explanation
          : `The strongest answer is: ${multipleChoiceGrade.displayedCorrectAnswer} ${p.explanation}`,
      };
    } else if (previous?.answer === userAnswer && typeof previous.correct === "boolean") {
      // Written answers are graded as soon as the learner submits each
      // question. Reuse that authoritative result at finalization so the same
      // answer is not sent to AI twice or charged against the allowance twice.
      graded = {
        correct: previous.correct,
        explanation: previous.correct
          ? `Correct. ${p.explanation}`
          : `Review the model answer: ${p.correctAnswer} ${p.explanation}`,
      };
    } else {
      // Compatibility fallback for API clients that bypassed individual
      // grading before final submission.
      if (!(await requireAiAllowance(req, res, "ai_feedback"))) return;
      graded = await gradeAnswer({
        prompt: p.prompt,
        correctAnswer: p.correctAnswer,
        userAnswer,
      });
    }
    if (graded.correct) score += 1;
    perProblem.push({
      problemId: p.problemId,
      correct: graded.correct,
      userAnswer,
      correctAnswer:
        multipleChoiceGrade?.displayedCorrectAnswer ?? p.correctAnswer,
      explanation: graded.explanation || p.explanation,
    });

    // A selected multiple-choice option is graded deterministically above. It is
    // not authored prose and must never be sent to GPTZero/the text-detection
    // pipeline or influence the result of that deterministic grade.
    let det: Awaited<ReturnType<typeof detect>> | null = null;
    if (userAnswer.trim().length > 0 && !skipDetection && p.responseType !== "multiple_choice") {
      det = await detect(userAnswer, {
        keystrokeCount: finalAnswer.trace.keystrokeCount,
        eraseCount: finalAnswer.trace.eraseCount,
        bulkInsertCount: finalAnswer.trace.bulkInsertCount ?? 0,
        longestBulkInsertChars: finalAnswer.trace.longestBulkInsertChars ?? 0,
        rewriteSegments: finalAnswer.trace.rewriteSegments ?? 0,
        durationMs: finalAnswer.trace.durationMs,
      });
      detection.push({ problemId: p.problemId, ...det });
    }
    staged.push({ problemId: p.problemId, finalAnswer, graded, det });
  }

  const total = problems.length;
  const percent = total === 0 ? 0 : (score / total) * 100;
  const committed = await db.transaction(async (tx) => {
    const [locked] = await tx.select().from(attemptsTable).where(eq(attemptsTable.id, id)).for("update");
    if (!locked) return "not_found" as const;
    if (locked.status !== "in_progress") return "submitted" as const;
    const currentAnswers = await tx.select().from(answersTable).where(eq(answersTable.attemptId, id));
    const currentByProblem = new Map(currentAnswers.map((answer) => [answer.problemId, answer]));
    for (const item of staged) {
      const trace = item.finalAnswer.trace;
      const values = {
        attemptId: id, problemId: item.problemId, answer: item.finalAnswer.answer,
        keystrokeCount: trace.keystrokeCount, eraseCount: trace.eraseCount,
        bulkInsertCount: trace.bulkInsertCount ?? 0, longestBulkInsertChars: trace.longestBulkInsertChars ?? 0,
        rewriteSegments: trace.rewriteSegments ?? 0, durationMs: trace.durationMs,
        correct: item.graded.correct,
        aiScore: item.det?.aiScore ?? null, aiFlagged: item.det?.aiFlagged ?? null,
        diachronicScore: item.det?.diachronicScore ?? null,
        diachronicFlagged: item.det?.diachronicFlagged ?? null,
        detectionRationale: item.det?.rationale ?? null, updatedAt: new Date(),
      };
      const current = currentByProblem.get(item.problemId);
      if (current) await tx.update(answersTable).set(values).where(eq(answersTable.id, current.id));
      else await tx.insert(answersTable).values(values);
    }
    await tx.update(attemptsTable).set({ status: "submitted", submittedAt: new Date(), scorePercent: percent }).where(eq(attemptsTable.id, id));
    return "committed" as const;
  });
  if (committed === "not_found") {
    res.status(404).json({ error: "attempt not found" });
    return;
  }
  if (committed === "submitted") {
    res.status(400).json({ error: "attempt already submitted" });
    return;
  }

  res.json(
    SubmitAttemptResponse.parse({
      attemptId: id,
      score,
      total,
      percent,
      perProblem,
      detection,
    }),
  );
});

export default router;
