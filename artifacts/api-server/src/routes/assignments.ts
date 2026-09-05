import { Router, type IRouter } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  problemsTable,
  attemptsTable,
  answersTable,
  topicsTable,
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

const router: IRouter = Router();

function parseIdParam(raw: unknown): number {
  const s = Array.isArray(raw) ? raw[0] : (raw as string);
  return parseInt(s ?? "", 10);
}

router.get("/assignments", async (_req, res) => {
  const rows = await db
    .select()
    .from(assignmentsTable)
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
  const problems = await db
    .select({
      id: problemsTable.id,
      position: problemsTable.position,
      prompt: problemsTable.prompt,
      topicId: problemsTable.topicId,
      topicTitle: topicsTable.title,
      hint: problemsTable.hint,
      responseType: problemsTable.responseType,
      options: problemsTable.options,
    })
    .from(problemsTable)
    .leftJoin(topicsTable, eq(problemsTable.topicId, topicsTable.id))
    .where(eq(problemsTable.assignmentId, id))
    .orderBy(asc(problemsTable.position));
  res.json(
    GetAssignmentResponse.parse({
      id: a.id,
      kind: a.kind as "homework" | "test" | "midterm" | "final",
      title: a.title,
      weekNumber: a.weekNumber,
      isTimed: a.isTimed,
      timeLimitMinutes: a.timeLimitMinutes,
      instructions: a.instructions,
      problems,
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
  return {
    id: attempt.id,
    assignmentId: attempt.assignmentId,
    status: attempt.status as "in_progress" | "submitted",
    startedAt: attempt.startedAt.toISOString(),
    submittedAt: attempt.submittedAt?.toISOString() ?? null,
    deadlineAt: attempt.deadlineAt?.toISOString() ?? null,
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
    const state = await loadAttempt(existing.id);
    res.json(StartAssignmentAttemptResponse.parse(state));
    return;
  }

  const deadlineAt =
    a.isTimed && a.timeLimitMinutes
      ? new Date(Date.now() + a.timeLimitMinutes * 60_000)
      : null;
  const [created] = await db
    .insert(attemptsTable)
    .values({ assignmentId: id, status: "in_progress", deadlineAt })
    .returning();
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
    if (attempt.deadlineAt && new Date() > attempt.deadlineAt) {
      return "expired" as const;
    }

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
  if (outcome === "expired") {
    res.status(403).json({ error: "time limit exceeded" });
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
      .from(problemsTable)
      .where(
        and(
          eq(problemsTable.id, problemId),
          eq(problemsTable.assignmentId, attempt.assignmentId),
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
          ? "Correct."
          : `The strongest answer is: ${multipleChoiceGrade.displayedCorrectAnswer}`,
      };
    } else {
      if (!(await requireAiAllowance(req, res, "ai_feedback"))) return;
      graded = await gradeAnswer({
        prompt: problem.prompt,
        correctAnswer: problem.correctAnswer,
        userAnswer,
      });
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

  const submission = await db.transaction(async (tx) => {
    const [attempt] = await tx
      .select()
      .from(attemptsTable)
      .where(eq(attemptsTable.id, id))
      .for("update");
    if (!attempt) return null;
    if (
      attempt.status === "in_progress" &&
      attempt.deadlineAt &&
      new Date() > attempt.deadlineAt
    ) {
      return { expired: true as const, attempt, problems: [] };
    }

    const problems = await tx
      .select()
      .from(problemsTable)
      .where(eq(problemsTable.assignmentId, attempt.assignmentId))
      .orderBy(asc(problemsTable.position));
    const validProblemIds = new Set(problems.map((problem) => problem.id));
    const existingAnswers = await tx
      .select()
      .from(answersTable)
      .where(eq(answersTable.attemptId, id));
    const existingByProblem = new Map(
      existingAnswers.map((answerRow) => [answerRow.problemId, answerRow]),
    );
    const finalByProblem = new Map(
      finalAnswers
        .filter((answerInput) => validProblemIds.has(answerInput.problemId))
        .map((answerInput) => [answerInput.problemId, answerInput]),
    );

    for (const [problemId, answerInput] of finalByProblem) {
      const values = {
        attemptId: id,
        problemId,
        answer: answerInput.answer,
        keystrokeCount: answerInput.trace.keystrokeCount,
        eraseCount: answerInput.trace.eraseCount,
        bulkInsertCount: answerInput.trace.bulkInsertCount ?? 0,
        longestBulkInsertChars: answerInput.trace.longestBulkInsertChars ?? 0,
        rewriteSegments: answerInput.trace.rewriteSegments ?? 0,
        durationMs: answerInput.trace.durationMs,
        updatedAt: new Date(),
      };
      const existing = existingByProblem.get(problemId);
      if (existing) {
        await tx.update(answersTable).set(values).where(eq(answersTable.id, existing.id));
      } else {
        await tx.insert(answersTable).values(values);
      }
    }

    await tx
      .update(attemptsTable)
      .set({ status: "submitted", submittedAt: new Date() })
      .where(eq(attemptsTable.id, id));

    return { expired: false as const, attempt, problems };
  });

  if (!submission) {
    res.status(404).json({ error: "attempt not found" });
    return;
  }
  if (submission.expired) {
    res.status(403).json({ error: "time limit exceeded" });
    return;
  }
  const { problems } = submission;
  const answers = await db
    .select()
    .from(answersTable)
    .where(eq(answersTable.attemptId, id));
  const byProblem = new Map(answers.map((a) => [a.problemId, a]));

  const perProblem = [];
  const detection = [];
  let score = 0;
  for (const p of problems) {
    const a = byProblem.get(p.id);
    const userAnswer = a?.answer ?? "";
    const formatCheck = validateAnswerFormat({
      responseType: p.responseType,
      prompt: p.prompt,
      answer: userAnswer,
    });
    const multipleChoiceGrade =
      p.responseType === "multiple_choice"
        ? gradeMultipleChoice(p, userAnswer)
        : null;
    const graded = !formatCheck.valid
      ? {
          correct: false,
          explanation: formatCheck.message ?? "The response length is invalid.",
        }
      : multipleChoiceGrade
        ? {
            correct: multipleChoiceGrade.correct,
            explanation: multipleChoiceGrade.correct
              ? p.explanation
              : `The strongest answer is: ${multipleChoiceGrade.displayedCorrectAnswer} ${p.explanation}`,
          }
        : await gradeAnswer({
            prompt: p.prompt,
            correctAnswer: p.correctAnswer,
            userAnswer,
          });
    if (graded.correct) score += 1;
    perProblem.push({
      problemId: p.id,
      correct: graded.correct,
      userAnswer,
      correctAnswer:
        multipleChoiceGrade?.displayedCorrectAnswer ?? p.correctAnswer,
      explanation: graded.explanation || p.explanation,
    });

    if (a && userAnswer.trim().length > 0 && !skipDetection) {
      const det = await detect(userAnswer, {
        keystrokeCount: a.keystrokeCount,
        eraseCount: a.eraseCount,
        bulkInsertCount: a.bulkInsertCount,
        longestBulkInsertChars: a.longestBulkInsertChars,
        rewriteSegments: a.rewriteSegments,
        durationMs: a.durationMs,
      });
      detection.push({ problemId: p.id, ...det });
      await db
        .update(answersTable)
        .set({
          correct: graded.correct,
          aiScore: det.aiScore,
          aiFlagged: det.aiFlagged,
          diachronicScore: det.diachronicScore,
          diachronicFlagged: det.diachronicFlagged,
          detectionRationale: det.rationale,
        })
        .where(eq(answersTable.id, a.id));
    } else if (a) {
      await db
        .update(answersTable)
        .set({ correct: graded.correct })
        .where(eq(answersTable.id, a.id));
    }
  }

  const total = problems.length;
  const percent = total === 0 ? 0 : (score / total) * 100;
  await db
    .update(attemptsTable)
    .set({
      status: "submitted",
      submittedAt: new Date(),
      scorePercent: percent,
    })
    .where(eq(attemptsTable.id, id));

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
