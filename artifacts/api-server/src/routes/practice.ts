import { Router, type IRouter } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  topicsTable,
  practiceSessionsTable,
  practiceProblemsTable,
  practiceAttemptsTable,
} from "@workspace/db";
import {
  StartPracticeSessionBody,
  StartPracticeSessionResponse,
  NextPracticeProblemBody,
  NextPracticeProblemResponse,
  GradePracticeAnswerBody,
  GradePracticeAnswerResponse,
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
  explanation: string;
  options?: string[] | null;
}, format: PracticeResponseFormat): boolean {
  const prompt = problem.prompt.trim();
  const baseValid =
    prompt.length >= 80 &&
    typeof problem.correctAnswer === "string" &&
    problem.correctAnswer.trim().length > 0 &&
    !/\b(define|what (?:is|are) .+ called|what does .+ mean|difference between)\b/i.test(
      prompt,
    );
  if (!baseValid) return false;
  if (format !== "multiple_choice") return true;
  return (
    Array.isArray(problem.options) &&
    problem.options.length === 4 &&
    problem.options.every((option) => typeof option === "string" && option.trim().length > 0) &&
    problem.options.filter((option) => option === problem.correctAnswer).length === 1
  );
}

async function pickTopicId(
  weekNumber: number | null | undefined,
  preferred: number | null | undefined,
  focusOnWeaknesses: boolean,
): Promise<{ id: number; title: string; weekNumber: number }> {
  if (preferred != null) {
    const [t] = await db.select().from(topicsTable).where(eq(topicsTable.id, preferred));
    if (t) return { id: t.id, title: t.title, weekNumber: t.weekNumber };
  }
  const candidates = weekNumber
    ? await db.select().from(topicsTable).where(eq(topicsTable.weekNumber, weekNumber))
    : await db.select().from(topicsTable);

  if (focusOnWeaknesses) {
    const stats = await db.execute(sql`
      select topic_id, count(*)::int as n, avg(case when correct then 1.0 else 0.0 end) as acc
      from practice_attempts group by topic_id
    `);
    const byId = new Map<number, { n: number; acc: number }>();
    for (const r of stats.rows as Array<{ topic_id: number; n: number; acc: number }>) {
      byId.set(Number(r.topic_id), { n: Number(r.n), acc: Number(r.acc) });
    }
    // weight = (1 - accuracy) + small bonus for low-attempted topics
    const scored = candidates.map((t) => {
      const s = byId.get(t.id);
      const acc = s?.acc ?? 0.5;
      const n = s?.n ?? 0;
      const weight = (1 - acc) * 2 + (n < 3 ? 1 : 0) + Math.random() * 0.3;
      return { t, weight };
    });
    scored.sort((a, b) => b.weight - a.weight);
    const choice = scored[0]?.t ?? candidates[Math.floor(Math.random() * candidates.length)]!;
    return { id: choice.id, title: choice.title, weekNumber: choice.weekNumber };
  }
  const choice = candidates[Math.floor(Math.random() * candidates.length)]!;
  return { id: choice.id, title: choice.title, weekNumber: choice.weekNumber };
}

router.post("/practice/sessions", async (req, res): Promise<void> => {
  const parsed = StartPracticeSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { weekNumber, topicId, tutorEnabled, focusOnWeaknesses, initialDifficulty } =
    parsed.data;
  const startDifficulty =
    typeof initialDifficulty === "number" && !Number.isNaN(initialDifficulty)
      ? Math.max(1, Math.min(5, initialDifficulty))
      : 2.0;
  const [created] = await db
    .insert(practiceSessionsTable)
    .values({
      weekNumber: weekNumber ?? null,
      topicId: topicId ?? null,
      tutorEnabled,
      focusOnWeaknesses: focusOnWeaknesses ?? true,
      difficulty: startDifficulty,
    })
    .returning();
  if (!created) {
    res.status(500).json({ error: "failed" });
    return;
  }
  res.json(
    StartPracticeSessionResponse.parse({
      id: created.id,
      tutorEnabled: created.tutorEnabled,
      difficulty: created.difficulty,
      weekNumber: created.weekNumber,
      topicId: created.topicId,
      focusOnWeaknesses: created.focusOnWeaknesses,
    }),
  );
});

router.post("/practice/sessions/:sessionId/next", async (req, res): Promise<void> => {
  const sessionId = parseIdParam(req.params.sessionId);
  const parsed = NextPracticeProblemBody.safeParse(req.body);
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

  const topic = await pickTopicId(
    session.weekNumber,
    parsed.data.topicId ?? session.topicId,
    session.focusOnWeaknesses,
  );

  const lastProblems = await db
    .select({ prompt: practiceProblemsTable.prompt })
    .from(practiceProblemsTable)
    .where(
      and(
        eq(practiceProblemsTable.sessionId, sessionId),
        eq(practiceProblemsTable.topicId, topic.id),
      ),
    )
    .orderBy(desc(practiceProblemsTable.id))
    .limit(3);

  const difficulty = Math.max(1, Math.min(5, session.difficulty));
  const difficultyLabel =
    difficulty <= 1.7
      ? "very easy"
      : difficulty <= 2.5
      ? "easy"
      : difficulty <= 3.3
      ? "medium"
      : difficulty <= 4.1
      ? "hard"
      : "challenging";

  const userRequest = parsed.data.request?.trim() || "";
  const sequenceRow = await db.execute(sql`
    select count(*)::int as count from practice_problems
  `);
  const sequenceIndex = Number(
    (sequenceRow.rows[0] as { count?: number } | undefined)?.count ?? 0,
  );
  const format = practiceFormatAt(sequenceIndex);
  const requiredFormat = formatInstruction(format);
  let generated: {
    prompt: string;
    correctAnswer: string;
    explanation: string;
    options?: string[] | null;
  };
  if (!(await requireAiAllowance(req, res, "ai_generation"))) return;
  try {
    generated = await chatJson<{
      prompt: string;
      correctAnswer: string;
      explanation: string;
      options: string[];
    }>(
      `You generate a single practice problem for Basic Tenets of Psychoanalysis. It MUST be on "${topic.title}" at difficulty "${difficultyLabel}" (${difficulty.toFixed(
        1,
        )}/5). Present a concise, named, realistic scenario that tests application rather than recall. Required response format: ${requiredFormat} ${
          format === "multiple_choice"
            ? '"options" must contain exactly four plausible choices and "correctAnswer" must exactly equal one option.'
            : '"options" must be null and "correctAnswer" must be a model response that obeys the required length.'
        } "explanation" must be one short sentence.\n\nRespond as strict JSON: {"prompt": string, "options": string[] | null, "correctAnswer": string, "explanation": string}. Avoid these recent prompts: ${JSON.stringify(
        lastProblems.map((p) => p.prompt),
      )}.`,
      userRequest || `Generate a new ${difficultyLabel} ${format.replaceAll("_", " ")} problem on ${topic.title}.`,
    );
    if (!isValidReasoningProblem(generated, format)) {
      throw new Error("generated problem did not meet scenario-reasoning requirements");
    }
  } catch {
    const correctAnswer =
      `Maya applies "${topic.title}" by connecting the recurring shift to the unconscious conflict or relationship pattern organized by that concept.`;
    generated =
      format === "multiple_choice"
        ? {
            prompt: `In a supervised case conference, Maya notices a recurring change in affect and behavior around one relationship; which answer best applies "${topic.title}" to the case?`,
            correctAnswer,
            options: [
              correctAnswer,
              "The change is irrelevant because only conscious statements matter.",
              "The behavior should be interpreted without considering its context.",
              "The named concept applies only when the person explicitly recognizes it.",
            ],
            explanation:
              "The best answer links the observed pattern directly to the named psychoanalytic concept.",
          }
        : {
            prompt: `In a supervised case conference, Maya notices a recurring change in affect and behavior around one relationship. ${requiredFormat} Apply "${topic.title}" by linking the decisive observation to the operative psychoanalytic process.`,
            correctAnswer:
              format === "one_paragraph"
                ? `${correctAnswer} The recurring affect is the decisive observation. The formulation infers an unconscious conflict rather than treating the behavior as accidental. The relationship context shows where the pattern becomes active. Further inquiry should follow Maya's associations and repetitions. That inquiry would test and deepen the psychoanalytic formulation.`
                : correctAnswer,
            options: null,
            explanation:
              "A strong answer links the observed pattern directly to the named psychoanalytic concept.",
          };
  }
  const options =
    format === "multiple_choice" && Array.isArray(generated.options)
      ? shuffle(generated.options)
      : null;

  const [stored] = await db
    .insert(practiceProblemsTable)
    .values({
      sessionId,
      topicId: topic.id,
      prompt: generated.prompt,
      responseType: practiceResponseType(format),
      options,
      correctAnswer: generated.correctAnswer,
      explanation: generated.explanation,
      difficulty,
    })
    .returning();
  if (!stored) {
    res.status(500).json({ error: "failed" });
    return;
  }

  res.json(
    NextPracticeProblemResponse.parse({
      id: stored.id,
      prompt: stored.prompt,
      topicId: topic.id,
      topicTitle: topic.title,
      difficulty,
      responseType: practiceResponseType(format),
      options,
    }),
  );
});

router.post("/practice/sessions/:sessionId/grade", async (req, res): Promise<void> => {
  const sessionId = parseIdParam(req.params.sessionId);
  const parsed = GradePracticeAnswerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const { problemId, answer, trace } = parsed.data;
  const [session] = await db
    .select()
    .from(practiceSessionsTable)
    .where(eq(practiceSessionsTable.id, sessionId));
  if (!session) {
    res.status(404).json({ error: "session not found" });
    return;
  }
  const [problem] = await db
    .select()
    .from(practiceProblemsTable)
    .where(
      and(
        eq(practiceProblemsTable.id, problemId),
        eq(practiceProblemsTable.sessionId, sessionId),
      ),
    );
  if (!problem) {
    res.status(404).json({ error: "problem not found in this session" });
    return;
  }

  const isMultipleChoice = problem.responseType === "multiple_choice";
  const formatCheck = validateAnswerFormat({
    responseType: problem.responseType,
    prompt: problem.prompt,
    answer,
  });
  if (
    !isMultipleChoice &&
    formatCheck.valid &&
    !(await requireAiAllowance(req, res, "ai_feedback"))
  ) {
    return;
  }
  const graded = !formatCheck.valid
    ? {
        correct: false,
        explanation: formatCheck.message ?? "The response length is invalid.",
      }
    : isMultipleChoice
    ? {
        correct: answer.trim() === problem.correctAnswer.trim(),
        explanation:
          answer.trim() === problem.correctAnswer.trim()
            ? "Correct."
            : `The best answer is: ${problem.correctAnswer}`,
      }
    : await gradePracticeEssay({
        prompt: problem.prompt,
        correctAnswer: problem.correctAnswer,
        userAnswer: answer,
      }).then((result) => ({
        correct: result.correct,
        explanation: result.feedback,
      }));

  const shouldGenerateTutorTip =
    isMultipleChoice && session.tutorEnabled && !graded.correct;
  if (
    shouldGenerateTutorTip &&
    !(await requireAiAllowance(req, res, "ai_feedback"))
  ) {
    return;
  }

  await db.insert(practiceAttemptsTable).values({
    sessionId,
    problemId,
    topicId: problem.topicId,
    answer,
    correct: graded.correct,
    difficulty: problem.difficulty,
    trace,
  });

  const delta = graded.correct ? 0.4 : -0.5;
  const newDifficulty = Math.max(1, Math.min(5, session.difficulty + delta));
  await db
    .update(practiceSessionsTable)
    .set({ difficulty: newDifficulty })
    .where(eq(practiceSessionsTable.id, sessionId));

  let tutorTip: string | null = null;
  if (shouldGenerateTutorTip) {
    try {
      tutorTip = (
        await chatJson<{ tip: string }>(
          "You are a kind, concise psychoanalytic theory tutor. Given a case problem, the model answer, and the student's wrong attempt, give ONE focused next-step tip about accurately applying the named psychoanalytic concept to the scenario (2 sentences max). Respond as strict JSON: {\"tip\": string}.",
          JSON.stringify({
            prompt: problem.prompt,
            correctAnswer: problem.correctAnswer,
            studentAnswer: answer,
          }),
        )
      ).tip;
    } catch {
      tutorTip = null;
    }
  }

  res.json(
    GradePracticeAnswerResponse.parse({
      problemId,
      correct: graded.correct,
      correctAnswer: problem.correctAnswer,
      explanation: graded.explanation || problem.explanation,
      newDifficulty,
      tutorTip,
    }),
  );
});

export default router;
