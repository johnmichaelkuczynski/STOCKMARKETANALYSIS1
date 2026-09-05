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
} from "@workspace/db";
import {
  GeneratePracticeAssignmentResponse,
  GradePracticeAssignmentBody,
  GradePracticeAssignmentResponse,
} from "@workspace/api-zod";
import { chatJson } from "../lib/ai";
import { gradePracticeEssay } from "../lib/grading";
import { validateAnswerFormat } from "../lib/answerFormat";
import { shuffle } from "../lib/shuffle";
import { requireAiAllowance } from "../lib/usage";
import {
  formatInstruction,
  practiceFormatAt,
  practiceResponseType,
  type PracticeResponseFormat,
} from "../lib/practiceFormats";

const router: IRouter = Router();

function parseIdParam(raw: unknown): number {
  const s = Array.isArray(raw) ? raw[0] : (raw as string);
  return parseInt(s ?? "", 10);
}

function isValidReasoningProblem(problem: {
  prompt: string;
  correctAnswer: string;
  options: string[];
}): boolean {
  const prompt = problem.prompt.trim();
  return (
    prompt.length >= 80 &&
    typeof problem.correctAnswer === "string" &&
    problem.correctAnswer.trim().length > 0 &&
    Array.isArray(problem.options) &&
    problem.options.length === 4 &&
    problem.options.every((option) => typeof option === "string" && option.trim().length > 0) &&
    problem.options.filter((option) => option === problem.correctAnswer).length === 1 &&
    !/\b(define|what (?:is|are) .+ called|what does .+ mean|difference between)\b/i.test(
      prompt,
    )
  );
}

// Generate a fresh, never-graded PRACTICE version of a graded assignment.
// Each call produces a brand-new set of problems modeled on the source
// assignment (same topics, same kind, same reasoning-answer format) — so the
// student can drill infinitely many practice homeworks / tests / midterms /
// finals before sitting the real one.
router.post(
  "/assignments/:assignmentId/practice",
  async (req, res): Promise<void> => {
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
        prompt: problemsTable.prompt,
        correctAnswer: problemsTable.correctAnswer,
        options: problemsTable.options,
        topicId: problemsTable.topicId,
        topicTitle: topicsTable.title,
        position: problemsTable.position,
      })
      .from(problemsTable)
      .leftJoin(topicsTable, eq(problemsTable.topicId, topicsTable.id))
      .where(eq(problemsTable.assignmentId, assignmentId))
      .orderBy(asc(problemsTable.position));

    if (sourceProblems.length === 0) {
      res.status(404).json({ error: "assignment has no problems" });
      return;
    }

    // Cap how many we generate per set to keep generation snappy; mirror the
    // real assignment's length up to the cap.
    const templates = sourceProblems.slice(0, 10);

    const existingSets = await db
      .select({ id: practiceSessionsTable.id })
      .from(practiceSessionsTable)
      .where(eq(practiceSessionsTable.mode, "assignment"));
    const formats = templates.map((_, index) =>
      practiceFormatAt(existingSets.length * templates.length + index),
    );
    let generated: Array<{
      prompt: string;
      correctAnswer: string;
      explanation: string;
      options?: string[] | null;
    }> = [];
    if (!(await requireAiAllowance(req, res, "ai_generation"))) return;
    try {
      const out = await chatJson<{
        problems: Array<{
          prompt: string;
          correctAnswer: string;
          explanation: string;
          options: string[];
        }>;
      }>(
        `Write a PRACTICE version of a Basic Tenets of Psychoanalysis ${assignment.kind} titled "${assignment.title}". Produce EXACTLY ${templates.length} NEW scenario-based questions in the same order. Each must test direct application of the same psychoanalytic topic in a different named case. Follow each requested response format exactly. Multiple-choice items need exactly four plausible options and one best answer; text items need options=null and a model answer of the required length. Keep "explanation" to one short sentence. Respond as strict JSON: {"problems": [{"prompt": string, "options": string[] | null, "correctAnswer": string, "explanation": string}, ...]}.`,
        JSON.stringify({
          assignmentKind: assignment.kind,
          assignmentTitle: assignment.title,
          templates: templates.map((t, i) => ({
            number: i + 1,
            topic: t.topicTitle ?? "psychoanalytic theory",
            promptStyleExample: t.prompt,
            modelAnswerExample: t.correctAnswer,
            optionStyleExamples: t.options,
            requiredResponseFormat: formatInstruction(formats[i]!),
          })),
        }),
      );
      generated = Array.isArray(out?.problems) ? out.problems : [];
    } catch {
      generated = [];
    }

    // Fall back to the grounded source item if generation failed/short.
    const finalProblems = templates.map((t, i) => {
      const g = generated[i];
      const format = formats[i]!;
      if (
        g &&
        typeof g.prompt === "string" &&
        g.prompt.trim() &&
        typeof g.correctAnswer === "string" &&
        g.correctAnswer.trim() &&
        (format === "multiple_choice"
          ? isValidReasoningProblem({
              ...g,
              options: Array.isArray(g.options) ? g.options : [],
            })
          : true)
      ) {
        return {
          topicId: t.topicId,
          prompt:
            format === "multiple_choice"
              ? g.prompt.trim()
              : `${g.prompt.trim()} ${formatInstruction(format)}`,
          correctAnswer: g.correctAnswer,
          responseType: practiceResponseType(format),
          options:
            format === "multiple_choice" && Array.isArray(g.options)
              ? shuffle(g.options)
              : null,
          explanation:
            (g.explanation ?? "").trim() ||
            "Explain your reasoning using the core concept this problem targets.",
        };
      }
      const sourceOptions =
        Array.isArray(t.options) &&
        t.options.length === 4 &&
        t.options.filter((option) => option === t.correctAnswer).length === 1
          ? t.options
          : [
              "The case shows only a conscious decision.",
              "The behavior has no relation to the named concept.",
              "The named concept applies without reference to the case details.",
              "The case cannot be understood using psychoanalytic concepts.",
            ]
              .filter((option) => option !== t.correctAnswer)
              .slice(0, 3)
              .concat(t.correctAnswer);
      return {
        topicId: t.topicId,
        prompt:
          format === "multiple_choice"
            ? t.prompt
            : `${t.prompt} ${formatInstruction(format)}`,
        correctAnswer: t.correctAnswer,
        responseType: practiceResponseType(format),
        options: format === "multiple_choice" ? sourceOptions : null,
        explanation:
          "The best answer directly applies the relevant psychoanalytic concept to the observed sequence.",
      };
    });

    const [session] = await db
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
    if (!session) {
      res.status(500).json({ error: "failed to create practice session" });
      return;
    }

    const inserted = await db
      .insert(practiceProblemsTable)
      .values(
        finalProblems.map((p) => ({
          sessionId: session.id,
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

    const topicTitleById = new Map(
      templates.map((t) => [t.topicId, t.topicTitle ?? null]),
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

// Grade every answer in a practice-assignment set and return rich coaching
// feedback per problem. Practice is never penalized — the score is purely
// informational so the student can see if they're ready for the real thing.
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

    const problems = await db
      .select()
      .from(practiceProblemsTable)
      .where(eq(practiceProblemsTable.sessionId, sessionId))
      .orderBy(asc(practiceProblemsTable.id));

    const answerByProblem = new Map(
      parsed.data.answers.map((a) => [a.problemId, a]),
    );

    const needsAiFeedback = problems.some((problem) => {
      const answer = answerByProblem.get(problem.id)?.answer ?? "";
      return (
        problem.responseType !== "multiple_choice" &&
        answer.trim().length > 0 &&
        validateAnswerFormat({
          responseType: problem.responseType,
          prompt: problem.prompt,
          answer,
        }).valid
      );
    });
    if (
      needsAiFeedback &&
      !(await requireAiAllowance(req, res, "ai_feedback"))
    ) {
      return;
    }

    const results = await Promise.all(
      problems.map(async (problem) => {
        const submitted = answerByProblem.get(problem.id);
        const answer = submitted?.answer ?? "";
        const formatCheck = validateAnswerFormat({
          responseType: problem.responseType,
          prompt: problem.prompt,
          answer,
        });
        const graded = !formatCheck.valid
          ? {
              correct: false,
              feedback:
                formatCheck.message ?? "The response length is invalid.",
            }
          : problem.responseType === "multiple_choice"
            ? {
                correct: answer.trim() === problem.correctAnswer.trim(),
                feedback:
                  answer.trim() === problem.correctAnswer.trim()
                    ? "Correct."
                    : `The best answer is: ${problem.correctAnswer}`,
              }
            : await gradePracticeEssay({
                prompt: problem.prompt,
                correctAnswer: problem.correctAnswer,
                userAnswer: answer,
              });

        await db.insert(practiceAttemptsTable).values({
          sessionId,
          problemId: problem.id,
          topicId: problem.topicId,
          answer,
          correct: graded.correct,
          difficulty: problem.difficulty,
          trace: submitted?.trace ?? null,
        });

        return {
          problemId: problem.id,
          prompt: problem.prompt,
          correct: graded.correct,
          userAnswer: answer,
          correctAnswer: problem.correctAnswer,
          feedback: graded.feedback,
        };
      }),
    );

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
