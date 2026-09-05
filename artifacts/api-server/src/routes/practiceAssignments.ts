import { Router, type IRouter } from "express";
import { asc, eq } from "drizzle-orm";
import {
  db,
  assignmentsTable,
  problemsTable,
  topicsTable,
  practiceSessionsTable,
  practiceProblemsTable,
  practiceAttemptsTable,
  freshQuestionHistoryTable,
} from "@workspace/db";
import {
  GeneratePracticeAssignmentResponse,
  GradePracticeAssignmentBody,
  GradePracticeAssignmentResponse,
} from "@workspace/api-zod";
import { gradePracticeEssay } from "../lib/grading";
import { validateAnswerFormat } from "../lib/answerFormat";
import { requireAiAllowance } from "../lib/usage";
import { generateFreshQuestions } from "../lib/freshQuestions";

const router: IRouter = Router();

function parseIdParam(raw: unknown): number {
  const s = Array.isArray(raw) ? raw[0] : (raw as string);
  return parseInt(s ?? "", 10);
}

// Generate a fresh, never-graded PRACTICE version of a graded assignment.
// Each call produces a brand-new set of problems modeled on the source
// assignment (same topics, same kind, same reasoning-answer format) — so the
// student can drill infinitely many practice homeworks / tests / midterms /
// finals before sitting the real one.
router.post(
  "/assignments/:assignmentId/practice",
  async (req, res): Promise<void> => {
    res.setTimeout(5 * 60 * 1000);
    const assignmentId = parseIdParam(req.params.assignmentId);
    if (!Number.isFinite(assignmentId)) {
      res.status(400).json({ error: "invalid assignmentId" });
      return;
    }

    const [assignment] = await db
      .select()
      .from(assignmentsTable)
      .where(eq(assignmentsTable.id, assignmentId));
    if (!assignment) {
      res.status(404).json({ error: "assignment not found" });
      return;
    }

    const sourceProblems = await db
      .select({
        topicId: problemsTable.topicId,
        topicTitle: topicsTable.title,
      })
      .from(problemsTable)
      .leftJoin(topicsTable, eq(problemsTable.topicId, topicsTable.id))
      .where(eq(problemsTable.assignmentId, assignmentId))
      .orderBy(asc(problemsTable.position));

    if (sourceProblems.length === 0) {
      res.status(404).json({ error: "assignment has no problems" });
      return;
    }

    if (!(await requireAiAllowance(req, res, "ai_generation"))) return;
    let generated: Awaited<ReturnType<typeof generateFreshQuestions>>;
    try {
      generated = await generateFreshQuestions(assignmentId, "assignment_practice");
    } catch (error) {
      req.log.warn(
        { err: error },
        "Fresh assignment-practice question generation failed closed",
      );
      res.status(503).json({ error: "Fresh practice questions are temporarily unavailable. Please try again." });
      return;
    }

    // A session is usable only with its complete problem set and the matching
    // novelty reservations, so commit all three writes as one unit.
    let session: typeof practiceSessionsTable.$inferSelect;
    let inserted: (typeof practiceProblemsTable.$inferSelect)[];
    try {
      const persisted = await db.transaction(async (tx) => {
        const [newSession] = await tx
          .insert(practiceSessionsTable)
          .values({
            weekNumber: assignment.weekNumber,
            topicId: null,
            assignmentId: assignment.id,
            mode: "assignment",
            tutorEnabled: true,
            focusOnWeaknesses: false,
            difficulty: 2.5,
          })
          .returning();
        if (!newSession) throw new Error("practice session insert returned no row");
        const problems = await tx
          .insert(practiceProblemsTable)
          .values(
            generated.map((p) => ({
              sessionId: newSession.id,
              topicId: p.topicId,
              prompt: p.prompt,
              responseType: p.responseType,
              options: p.options,
              correctAnswer: p.correctAnswer,
              explanation: p.explanation,
              difficulty: 2.5,
            })),
          )
          .returning();
        if (problems.length !== generated.length)
          throw new Error("practice problem insert was incomplete");
        await tx.insert(freshQuestionHistoryTable).values(
          generated.map((p) => ({
            assignmentId: assignment.id,
            topicId: p.topicId,
            responseType: p.responseType,
            semanticFingerprint: p.semanticFingerprint,
            prompt: p.prompt,
            purpose: "assignment_practice",
          })),
        );
        return { session: newSession, problems };
      });
      session = persisted.session;
      inserted = persisted.problems;
    } catch {
      res.status(503).json({
        error: "Fresh practice questions are temporarily unavailable. Please try again.",
      });
      return;
    }

    const topicTitleById = new Map(
      sourceProblems.map((t) => [t.topicId, t.topicTitle ?? null]),
    );

    res.json(
      GeneratePracticeAssignmentResponse.parse({
        sessionId: session.id,
        assignmentId: assignment.id,
        title: assignment.title,
        kind: assignment.kind,
        instructions: "Choose the best answer for each question. Each should take about one minute.",
        problems: inserted.map((p) => ({
          id: p.id,
          prompt: p.prompt,
          topicId: p.topicId,
          topicTitle: topicTitleById.get(p.topicId) ?? null,
        responseType: p.responseType,
          options: p.options,
        })),
      }),
    );
  },
);

// Grade only the answers supplied in this request. The client submits one
// problem at a time for immediate feedback; retaining the array input keeps
// existing callers compatible without creating blank attempts for other items.
router.post(
  "/practice/assignment-sessions/:sessionId/grade",
  async (req, res): Promise<void> => {
    const sessionId = parseIdParam(req.params.sessionId);
    if (!Number.isFinite(sessionId)) {
      res.status(400).json({ error: "invalid sessionId" });
      return;
    }
    const parsed = GradePracticeAssignmentBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const [session] = await db
      .select()
      .from(practiceSessionsTable)
      .where(eq(practiceSessionsTable.id, sessionId));
    if (!session) {
      res.status(404).json({ error: "session not found" });
      return;
    }
    if (session.mode !== "assignment") {
      res
        .status(400)
        .json({ error: "session is not an assignment practice session" });
      return;
    }

    const sessionProblems = await db
      .select()
      .from(practiceProblemsTable)
      .where(eq(practiceProblemsTable.sessionId, sessionId))
      .orderBy(asc(practiceProblemsTable.id));

    const answerByProblem = new Map(
      parsed.data.answers.map((a) => [a.problemId, a]),
    );
    const problems = sessionProblems.filter((problem) => answerByProblem.has(problem.id));
    if (problems.length !== answerByProblem.size) {
      res.status(404).json({ error: "one or more problems are not in this session" });
      return;
    }

    const results = [];
    for (const problem of problems) {
      const submitted = answerByProblem.get(problem.id)!;
      const answer = submitted.answer;
      const formatCheck = validateAnswerFormat({
        responseType: problem.responseType,
        prompt: problem.prompt,
        answer,
      });
      let graded: { correct: boolean; feedback: string };
      if (!formatCheck.valid) {
        graded = {
          correct: false,
          feedback: formatCheck.message ?? "The response length is invalid.",
        };
      } else if (problem.responseType === "multiple_choice") {
        // Multiple-choice grading is deterministic and never consumes AI
        // allowance or reaches any AI/authorship-detection service.
        const correct = answer.trim() === problem.correctAnswer.trim();
        graded = {
          correct,
          feedback: correct ? "Correct." : `The best answer is: ${problem.correctAnswer}`,
        };
      } else {
        // Reserve the metered action directly before the only AI call.
        if (!(await requireAiAllowance(req, res, "ai_feedback"))) return;
        graded = await gradePracticeEssay({
          prompt: problem.prompt,
          correctAnswer: problem.correctAnswer,
          userAnswer: answer,
        });
      }

      await db.insert(practiceAttemptsTable).values({
        sessionId,
        problemId: problem.id,
        topicId: problem.topicId,
        answer,
        correct: graded.correct,
        difficulty: problem.difficulty,
        trace: submitted.trace ?? null,
      });
      results.push({
        problemId: problem.id,
        prompt: problem.prompt,
        correct: graded.correct,
        userAnswer: answer,
        correctAnswer: problem.correctAnswer,
        feedback: graded.feedback,
      });
    }

    const total = results.length;
    const score = results.filter((r) => r.correct).length;
    const percent = total > 0 ? Math.round((score / total) * 100) : 0;

    res.json(
      GradePracticeAssignmentResponse.parse({
        score,
        total,
        percent,
        results,
      }),
    );
  },
);

export default router;
