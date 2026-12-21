import { course } from "../lib/courseFiles";
import { Router, type IRouter } from "express";
import { and, eq, sql } from "drizzle-orm";
import {
  db,
  topicsTable,
  practiceSessionsTable,
  practiceProblemsTable,
  practiceAttemptsTable,
  freshQuestionHistoryTable,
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
import { requireAiAllowance } from "../lib/usage";
import { practiceFormatAt, practiceResponseType } from "../lib/practiceFormats";
import { generateFreshPracticeQuestion } from "../lib/freshQuestions";

const router: IRouter = Router();

function parseIdParam(raw: unknown): number {
  const s = Array.isArray(raw) ? raw[0] : (raw as string);
  return parseInt(s ?? "", 10);
}

async function pickTopicId(
  weekNumber: number | null | undefined,
  preferred: number | null | undefined,
  focusOnWeaknesses: boolean,
): Promise<{ id: number; title: string; weekNumber: number }> {
  if (preferred != null) {
    const [t] = await db.select().from(topicsTable).where(eq(topicsTable.id, preferred));
    if (t && t.weekNumber === 1 && t.position < 900) return { id: t.id, title: t.title, weekNumber: t.weekNumber };
  }
  const candidates = (weekNumber
    ? await db.select().from(topicsTable).where(eq(topicsTable.weekNumber, weekNumber))
    : await db.select().from(topicsTable)).filter(t=>t.weekNumber===1 && t.position<900);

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
  if (!(await requireAiAllowance(req, res, "ai_generation"))) return;
  let generated: Awaited<ReturnType<typeof generateFreshPracticeQuestion>>;
  try {
    generated = await generateFreshPracticeQuestion({
      topicId: topic.id,
      format,
      difficultyLabel,
      userRequest,
    });
  } catch (error) {
    req.log.warn({ err: error }, "Fresh topic-practice question generation failed closed");
    res.status(503).json({ error: "Fresh practice questions are temporarily unavailable. Please try again." });
    return;
  }
  const options = format === "multiple_choice" ? generated.options : null;

  // The item and its novelty reservation must commit together. Otherwise a
  // failed history write would let a later request regenerate the same case.
  let stored: typeof practiceProblemsTable.$inferSelect;
  try {
    stored = await db.transaction(async (tx) => {
      const [problem] = await tx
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
      if (!problem) throw new Error("practice problem insert returned no row");
      await tx.insert(freshQuestionHistoryTable).values({
        assignmentId: null,
        topicId: topic.id,
        purpose: "topic_practice",
        responseType: problem.responseType,
        semanticFingerprint: generated.semanticFingerprint,
        prompt: problem.prompt,
      });
      return problem;
    });
  } catch {
    res.status(503).json({
      error: "Fresh practice questions are temporarily unavailable. Please try again.",
    });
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
          `You are a kind, concise ${course().teaching.lectureSubject} tutor. Given a case problem, the model answer, and the student's wrong attempt, give ONE focused next-step tip about accurately applying the named ${course().teaching.concept} concept to the scenario (2 sentences max). Respond as strict JSON: {\"tip\": string}.`,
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
      percent: graded.correct ? 100 : 0,
      correctAnswer: problem.correctAnswer,
      explanation: graded.explanation || problem.explanation,
      newDifficulty,
      tutorTip,
    }),
  );
});

export default router;
