import { Router, type IRouter } from "express";
import { asc, desc, eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import {
  db,
  databaseConnectionSource,
  topicsTable,
  lecturesTable,
  assignmentsTable,
  problemsTable,
  attemptsTable,
  answersTable,
  attemptProblemSnapshotsTable,
  freshQuestionHistoryTable,
  practiceSessionsTable,
  practiceProblemsTable,
  practiceAttemptsTable,
  diagnosticAttemptsTable,
} from "@workspace/db";
import { chatText, chatJson, FAST_MODEL } from "../lib/ai";
import { detect, gptzeroAiScore } from "../lib/detection";
import { gradeAnswer } from "../lib/grading";
import { gradeMultipleChoice } from "../lib/multipleChoiceGrading";
import { generateFreshQuestions } from "../lib/freshQuestions";

const router: IRouter = Router();

type Step = {
  name: string;
  ok: boolean;
  ms: number;
  detail?: string;
  error?: string;
};

async function run(name: string, fn: () => Promise<string | void>): Promise<Step> {
  const t0 = Date.now();
  try {
    const detail = await fn();
    return { name, ok: true, ms: Date.now() - t0, detail: detail ?? undefined };
  } catch (e) {
    const err = e instanceof Error ? e.message : String(e);
    return { name, ok: false, ms: Date.now() - t0, error: err };
  }
}

// ---------- Diagnostic 1: system checks ----------
router.get("/diagnostics/system", async (_req, res) => {
  const steps: Step[] = [];

  steps.push(
    await run("Environment: database URL present", async () => {
      if (!process.env.NEON_DATABASE_URL && !process.env.DATABASE_URL) {
        throw new Error("NEON_DATABASE_URL and DATABASE_URL are both unset");
      }
      return databaseConnectionSource;
    }),
  );

  steps.push(
    await run("Database: SELECT 1", async () => {
      const r = await db.execute(sql`select 1 as ok`);
      const ok = (r.rows[0] as { ok?: number } | undefined)?.ok;
      if (Number(ok) !== 1) throw new Error("unexpected result");
      return "round-trip ok";
    }),
  );

  steps.push(
    await run("Database: course content seeded", async () => {
      const t = await db.select().from(topicsTable).where(eq(topicsTable.weekNumber, 1));
      const l = await db.select().from(lecturesTable).where(eq(lecturesTable.weekNumber, 1));
      const a = await db.select().from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1));
      const p = await db.select().from(problemsTable).where(sql`assignment_id in (select id from assignments where week_number=1)`);
      const courseTopics = t.filter((topic) => topic.position < 900);
      if (courseTopics.length !== 2)
        throw new Error(`expected 2 curriculum topics, found ${courseTopics.length}`);
      if (l.length < 4) throw new Error(`only ${l.length} lectures`);
      if (a.length < 1) throw new Error("no assignments");
      if (p.length < 1) throw new Error("no problems");
      return `${t.length} topics · ${l.length} lectures · ${a.length} assignments · ${p.length} problems`;
    }),
  );

  steps.push(
    await run("OpenAI integration: chat completion (fast model)", async () => {
      const txt = await chatText(
        "You answer with a single word only.",
        "Reply with exactly the word PONG.",
        FAST_MODEL,
      );
      if (!txt) throw new Error("empty completion");
      return `responded (${txt.length} chars)`;
    }),
  );

  steps.push(
    await run("OpenAI integration: JSON mode", async () => {
      const out = await chatJson<{ ok: boolean }>(
        "Reply only with strict JSON.",
        'Return exactly {"ok": true}.',
        FAST_MODEL,
      );
      if (!out || out.ok !== true) throw new Error("did not return ok:true");
      return "json round-trip ok";
    }),
  );

  steps.push(
    await run("Detection pipeline: heuristic + scoring", async () => {
      const r = await detect("The quick brown fox jumps over the lazy dog.", {
        keystrokeCount: 40,
        eraseCount: 2,
        bulkInsertCount: 0,
        longestBulkInsertChars: 0,
        rewriteSegments: 0,
        durationMs: 8000,
      });
      if (typeof r.aiScore !== "number") throw new Error("no aiScore");
      return `aiScore=${r.aiScore.toFixed(2)} diachronic=${r.diachronicScore.toFixed(2)}`;
    }),
  );

  steps.push(
    await run("GPTZero: API connectivity", async () => {
      if (!process.env.GPTZERO_API_KEY)
        throw new Error("GPTZERO_API_KEY is not set");
      const score = await gptzeroAiScore(
        "Comparing implied and realized volatility can reveal how much uncertainty is priced into an option, but an abrupt market shock can still produce large losses for sellers.",
      );
      if (score == null)
        throw new Error("GPTZero returned no score (key invalid or API down)");
      return `live API responded · ai=${(score * 100).toFixed(0)}%`;
    }),
  );

  steps.push(
    await run("Grader: equivalence check", async () => {
      const g = await gradeAnswer({
        prompt:
          "A stock rises after earnings, but a call loses value as implied volatility drops. Explain how.",
        correctAnswer:
          "The positive delta effect was outweighed by the vega loss as implied volatility fell.",
        userAnswer:
          "The rise helped the call, but the drop in expected swings took away even more premium.",
      });
      if (!g.correct) throw new Error("equivalent options answer was rejected");
      return "semantic equivalence ok";
    }),
  );

  const ok = steps.every((s) => s.ok);
  res.json({ ok, generatedAt: new Date().toISOString(), steps });
});

// ---------- Diagnostic 2: synthetic student ----------
function syntheticTrace(text: string, durationMs = 12_000) {
  return {
    keystrokeCount: Math.max(1, text.length),
    eraseCount: 1,
    bulkInsertCount: 0,
    longestBulkInsertChars: 0,
    rewriteSegments: 0,
    durationMs,
  };
}

function answerHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

async function generateSubstantiveAnswer(
  prompt: string,
  correctAnswer: string,
): Promise<{ answer: string; source: "live AI" | "deterministic fallback" }> {
  const generated = await chatText(
    [
      "Write a substantive student answer to the supplied options and volatility assignment question.",
      "Use the supplied model answer as the factual standard.",
      "Follow the response-length instruction in the question exactly; if none is given, answer in one or two sentences.",
      "Do not use headings, labels, bullets, a preface, or quotation marks around the answer.",
      "Preserve uncertainty and distinguish observation from inference.",
    ].join(" "),
    JSON.stringify({ question: prompt, modelAnswer: correctAnswer }),
    FAST_MODEL,
  );
  const answer = generated.trim();
  if (answer.length >= 20) {
    return { answer, source: "live AI" };
  }
  return {
    // The course's seeded model answer is a substantive, format-compliant
    // fallback if the live model gives an empty response.
    answer: correctAnswer,
    source: "deterministic fallback",
  };
}

type AssignmentProofResult = {
  attemptId: number;
  score: number;
  total: number;
  percent: number;
  perProblem: Array<{
    problemId: number;
    correct: boolean;
    userAnswer: string;
    correctAnswer: string;
    explanation: string;
  }>;
  detection?: Array<{ problemId: number }>;
};

type AssignmentProofState = {
  answers: Array<{
    problemId: number;
    answer: string;
  }>;
};

async function internalJson<T>(
  path: string,
  init?: RequestInit,
): Promise<{ status: number; data: T }> {
  const port = process.env.PORT ?? "8080";
  const response = await fetch(`http://127.0.0.1:${port}/api${path}`, init);
  const text = await response.text();
  let data: T;
  try {
    data = JSON.parse(text) as T;
  } catch {
    throw new Error(`HTTP ${response.status} returned non-JSON: ${text.slice(0, 200)}`);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${text.slice(0, 500)}`);
  }
  return { status: response.status, data };
}

// ---------- Diagnostic 3: live answer-and-grade proof ----------
router.post("/diagnostics/assignment-answer-proof", async (_req, res) => {
  res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
  res.setTimeout(5 * 60 * 1000);

  const send = (event: Record<string, unknown>) => {
    if (!res.writableEnded) res.write(`${JSON.stringify(event)}\n`);
  };

  let attemptId: number | null = null;
  let cleaned = false;
  try {
    const assignments = await db
      .select()
      .from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1))
      .orderBy(desc(assignmentsTable.id));
    const assignment = assignments[0];
    if (!assignment) throw new Error("No assignment is available for the proof test");
    // Start with the same genuinely generated set used by learner attempts.
    // Canonical problems are never queried or used as proof content.
    const fresh = await generateFreshQuestions(assignment.id);
    let problems: Array<{
      id: number;
      responseType: string;
      prompt: string;
      correctAnswer: string;
      options: string[] | null;
    }> = fresh.map((question) => ({
      id: question.problemId,
      responseType: question.responseType,
      prompt: question.prompt,
      correctAnswer: question.correctAnswer,
      options: question.options,
    }));
    if (problems.length === 0) throw new Error("The generated attempt has no problems");
    if (
      !problems.some((p) => p.responseType === "multiple_choice") ||
      !problems.some((p) => p.responseType !== "multiple_choice")
    ) {
      throw new Error(
        "The proof requires an assignment containing both written and multiple-choice questions",
      );
    }

    const [created] = await db.transaction(async (tx) => {
      const [newAttempt] = await tx
        .insert(attemptsTable)
        .values({ assignmentId: assignment.id, status: "in_progress" })
        .returning();
      if (!newAttempt) return [];
      await tx.insert(attemptProblemSnapshotsTable).values(
        fresh.map((question) => ({
          attemptId: newAttempt.id,
          assignmentId: assignment.id,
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
          assignmentId: assignment.id,
          topicId: question.topicId,
          responseType: question.responseType,
          prompt: question.prompt,
          semanticFingerprint: question.semanticFingerprint,
        })),
      );
      return [newAttempt];
    });
    if (!created) throw new Error("Could not create an isolated proof-test attempt");
    attemptId = created.id;

    send({
      type: "started",
      assignmentTitle: assignment.title,
      problemCount: problems.length,
        detail:
          "Created an isolated attempt with flexible written and deterministic multiple-choice grading; it will be deleted when the test finishes.",
    });

    const finalAnswers = [];
    for (const [index, problem] of problems.entries()) {
      const isMultipleChoice = problem.responseType === "multiple_choice";
      const multipleChoice = isMultipleChoice
        ? gradeMultipleChoice(problem, problem.correctAnswer)
        : null;
      const generated = isMultipleChoice
        ? {
            answer: multipleChoice!.displayedCorrectAnswer,
            source: "deterministic correct option" as const,
          }
        : await generateSubstantiveAnswer(problem.prompt, problem.correctAnswer);
      const paragraphs = generated.answer.split(/\n\s*\n/).filter(Boolean).length;
      const proof = {
        problemId: problem.id,
        answer: generated.answer,
        trace: syntheticTrace(generated.answer, 5 * 60_000),
        responseType: problem.responseType,
        expectedAnswer: multipleChoice?.displayedCorrectAnswer ?? problem.correctAnswer,
      };
      finalAnswers.push(proof);
      send({
        type: "answer",
        problemId: problem.id,
        index,
        prompt: problem.prompt,
        answer: generated.answer,
        expectedAnswer: multipleChoice?.displayedCorrectAnswer ?? problem.correctAnswer,
        responseType: problem.responseType,
        gradingPath: isMultipleChoice
          ? "Deterministic option comparison (no GPTZero or text detection)"
          : "Flexible semantic written-answer grading",
        chars: generated.answer.length,
        paragraphs,
        hash: answerHash(generated.answer),
        source: generated.source,
      });

      const staleFragment = generated.answer.slice(0, 28);
      await internalJson<{ ok: boolean }>(
        `/assignments/attempts/${attemptId}/answer`,
        {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            problemId: problem.id,
            answer: staleFragment,
            trace: syntheticTrace(staleFragment, 1_000),
          }),
        },
      );
      send({
        type: "fragment",
        problemId: problem.id,
        detail: `Deliberately saved an obsolete ${staleFragment.length}-character fragment before final submission.`,
      });
    }

    send({
      type: "submitting",
      detail: "Sending the complete live answers through the real assignment submission endpoint.",
    });
    const submitted = await internalJson<AssignmentProofResult>(
      `/assignments/attempts/${attemptId}/submit`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers: finalAnswers, skipDetection: false }),
      },
    );
    const stored = await internalJson<AssignmentProofState>(
      `/assignments/attempts/${attemptId}`,
    );

    const lateSave = await fetch(
      `http://127.0.0.1:${process.env.PORT ?? "8080"}/api/assignments/attempts/${attemptId}/answer`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          problemId: problems[0]!.id,
          answer: "late stale fragment",
          trace: syntheticTrace("late stale fragment", 1_000),
        }),
      },
    );

    let allExact = lateSave.status === 400;
    for (const proof of finalAnswers) {
      const storedAnswer =
        stored.data.answers.find((answer) => answer.problemId === proof.problemId)
          ?.answer ?? "";
      const graded = submitted.data.perProblem.find(
        (result) => result.problemId === proof.problemId,
      );
      const gradedAnswer = graded?.userAnswer ?? "";
      const exactStoredMatch = storedAnswer === proof.answer;
      const exactGradedMatch = gradedAnswer === proof.answer;
      const isMultipleChoice = proof.responseType === "multiple_choice";
      const detected = submitted.data.detection?.some(
        (result) => result.problemId === proof.problemId,
      );
      allExact =
        allExact &&
        exactStoredMatch &&
        exactGradedMatch &&
        !!graded &&
        (!isMultipleChoice || !detected);

      send({
        type: "verification",
        problemId: proof.problemId,
        generatedAnswer: proof.answer,
        storedAnswer,
        gradedAnswer,
        generatedChars: proof.answer.length,
        storedChars: storedAnswer.length,
        gradedChars: gradedAnswer.length,
        generatedHash: answerHash(proof.answer),
        storedHash: answerHash(storedAnswer),
        gradedHash: answerHash(gradedAnswer),
        paragraphs: proof.answer.split(/\n\s*\n/).filter(Boolean).length,
        exactStoredMatch,
        exactGradedMatch,
        expectedAnswer: graded?.correctAnswer ?? proof.expectedAnswer,
        responseType: proof.responseType,
        gradingPath: isMultipleChoice
          ? "Deterministic option comparison"
          : "Flexible semantic written-answer grading",
        detectionBypassed: isMultipleChoice && !detected,
        detectionProof: isMultipleChoice
          ? !detected
            ? "PASS: this multiple-choice answer is absent from the detection results; production code bypassed GPTZero/text detection."
            : "FAIL: this multiple-choice answer appeared in the detection results."
          : "Written answer was eligible for the normal text-detection pipeline.",
        gradedCorrect: graded?.correct ?? false,
        gradePercent: graded?.correct ? 100 : 0,
        graderExplanation: graded?.explanation ?? "No grader result was returned.",
      });
    }

    send({
      type: "late-save",
      ok: lateSave.status === 400,
      status: lateSave.status,
      detail:
        lateSave.status === 400
          ? "A late stale fragment was rejected after finalization."
          : "A late stale fragment was not rejected.",
    });

    await db.delete(attemptsTable).where(eq(attemptsTable.id, attemptId));
    cleaned = true;
    send({
      type: "complete",
      ok: allExact,
      score: submitted.data.score,
      total: submitted.data.total,
      percent: submitted.data.percent,
      detail: allExact
        ? "PASS: every generated character was stored and graded exactly."
        : "FAIL: at least one stored or graded answer differed from what was generated.",
    });
  } catch (error) {
    send({
      type: "failed",
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    if (attemptId != null && !cleaned) {
      await db
        .delete(attemptsTable)
        .where(eq(attemptsTable.id, attemptId))
        .catch(() => undefined);
    }
    if (!res.writableEnded) res.end();
  }
});

router.post("/diagnostics/synthetic-run", async (_req, res) => {
  const steps: Step[] = [];
  res.setTimeout(10 * 60 * 1000);

  // Course discovery
  let topics: { id: number; title: string; weekNumber: number }[] = [];
  let lectures: { id: number; body: string }[] = [];
  let assignments: { id: number; title: string; weekNumber: number; kind: string }[] = [];

  steps.push(
    await run("Load course catalog", async () => {
      const t = await db.select().from(topicsTable).where(eq(topicsTable.weekNumber, 1)).orderBy(asc(topicsTable.position));
      topics = t.map((x) => ({ id: x.id, title: x.title, weekNumber: x.weekNumber }));
      const l = await db.select().from(lecturesTable).where(eq(lecturesTable.weekNumber, 1)).orderBy(asc(lecturesTable.id));
      lectures = l.map((x) => ({ id: x.id, body: x.body }));
      const a = await db
        .select()
        .from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1))
        .orderBy(asc(assignmentsTable.weekNumber), asc(assignmentsTable.position));
      assignments = a.map((x) => ({
        id: x.id,
        title: x.title,
        weekNumber: x.weekNumber,
        kind: x.kind,
      }));
      return `${topics.length} topics, ${lectures.length} lectures, ${assignments.length} assignments`;
    }),
  );

  steps.push(
    await run("Read each lecture", async () => {
      let total = 0;
      for (const l of lectures) {
        const [row] = await db
          .select()
          .from(lecturesTable)
          .where(eq(lecturesTable.id, l.id));
        if (!row) throw new Error(`lecture ${l.id} missing`);
        total += (row.body ?? "").length;
      }
      return `read ${lectures.length} lectures (${total} chars total)`;
    }),
  );

  // Walk every assignment: start, answer each problem, submit
  for (const a of assignments) {
    steps.push(
      // eslint-disable-next-line no-loop-func
      await run(
        `Assignment "${a.title}" (week ${a.weekNumber}, ${a.kind})`,
        async () => {
          // Use one disposable attempt and its own immutable snapshots. Never
          // join a new attempt to snapshots from another learner attempt.
          let attemptId: number | null = null;
          try {
            const fresh = await generateFreshQuestions(a.id);
            const created = await db.transaction(async (tx) => {
              const [newAttempt] = await tx
                .insert(attemptsTable)
                .values({ assignmentId: a.id, status: "in_progress" })
                .returning();
              if (!newAttempt) throw new Error("could not start diagnostic attempt");
              await tx.insert(attemptProblemSnapshotsTable).values(
                fresh.map((question) => ({
                  attemptId: newAttempt.id, assignmentId: a.id, topicId: question.topicId,
                  problemId: question.problemId, position: question.position, prompt: question.prompt,
                  responseType: question.responseType, options: question.options,
                  correctAnswer: question.correctAnswer, explanation: question.explanation,
                  hint: null, semanticFingerprint: question.semanticFingerprint,
                })),
              );
              await tx.insert(freshQuestionHistoryTable).values(
                fresh.map((question) => ({
                  assignmentId: a.id, topicId: question.topicId, responseType: question.responseType,
                  prompt: question.prompt, semanticFingerprint: question.semanticFingerprint,
                })),
              );
              return newAttempt;
            });
            attemptId = created.id;
            const problems = await db
              .select()
              .from(attemptProblemSnapshotsTable)
              .where(eq(attemptProblemSnapshotsTable.attemptId, attemptId))
              .orderBy(asc(attemptProblemSnapshotsTable.position));
            if (problems.length !== fresh.length) throw new Error("diagnostic snapshots were not persisted");

            // Save an answer for every problem
            for (const p of problems) {
              const synthetic = p.correctAnswer; // synthetic student "knows" the answer
              const trace = syntheticTrace(synthetic);
              await db
                .insert(answersTable)
                .values({
                  attemptId,
                  problemId: p.problemId,
                  answer: synthetic,
                  keystrokeCount: trace.keystrokeCount,
                  eraseCount: trace.eraseCount,
                  bulkInsertCount: trace.bulkInsertCount,
                  longestBulkInsertChars: trace.longestBulkInsertChars,
                  rewriteSegments: trace.rewriteSegments,
                  durationMs: trace.durationMs,
                })
                .onConflictDoNothing();
            }

            // Grade + AI/diachronic detection on every answer
            const answers = await db
              .select()
              .from(answersTable)
              .where(eq(answersTable.attemptId, attemptId));
            const byProblem = new Map(answers.map((x) => [x.problemId, x]));
            let score = 0;
            for (const p of problems) {
              const ans = byProblem.get(p.problemId);
              const ua = ans?.answer ?? "";
              const choice = p.responseType === "multiple_choice" ? gradeMultipleChoice(p, ua) : null;
              const graded = choice
                ? { correct: choice.correct }
                : await gradeAnswer({ prompt: p.prompt, correctAnswer: p.correctAnswer, userAnswer: ua });
              if (graded.correct) score += 1;
              if (ans && ua.trim().length > 0 && p.responseType !== "multiple_choice") {
                const det = await detect(ua, {
                  keystrokeCount: ans.keystrokeCount,
                  eraseCount: ans.eraseCount,
                  bulkInsertCount: ans.bulkInsertCount,
                  longestBulkInsertChars: ans.longestBulkInsertChars,
                  rewriteSegments: ans.rewriteSegments,
                  durationMs: ans.durationMs,
                });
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
                  .where(eq(answersTable.id, ans.id));
              } else if (ans) {
                await db.update(answersTable).set({ correct: graded.correct }).where(eq(answersTable.id, ans.id));
              }
            }
            const pct = (score / problems.length) * 100;
            await db
              .update(attemptsTable)
              .set({
                status: "submitted",
                submittedAt: new Date(),
                scorePercent: pct,
              })
              .where(eq(attemptsTable.id, attemptId));
            return `submitted ${problems.length} answers · score ${pct.toFixed(0)}%`;
          } finally {
            if (attemptId != null) await db.delete(attemptsTable).where(eq(attemptsTable.id, attemptId));
          }
        },
      ),
    );
  }

  // Practice loop (adaptive + tutor)
  let sessionId: number | null = null;
  steps.push(
    await run("Start practice session (tutor on, focus on weaknesses)", async () => {
      const [s] = await db
        .insert(practiceSessionsTable)
        .values({
          weekNumber: null,
          topicId: null,
          tutorEnabled: true,
          focusOnWeaknesses: true,
          difficulty: 2.0,
        })
        .returning();
      if (!s) throw new Error("could not create session");
      sessionId = s.id;
      return `session #${s.id}`;
    }),
  );

  for (let i = 0; i < 2; i++) {
    steps.push(
      // eslint-disable-next-line no-loop-func
      await run(`Practice problem ${i + 1}: generate + grade + adapt`, async () => {
        if (!sessionId) throw new Error("no session");
        const topic = topics[Math.floor(Math.random() * topics.length)]!;
         const [antecedent] = await db
           .select({ body: lecturesTable.body })
           .from(lecturesTable)
           .where(eq(lecturesTable.topicId, topic.id));
         if (!antecedent) throw new Error("no antecedent lecture for practice topic");
        const gen = await chatJson<{
          prompt: string;
          correctAnswer: string;
          explanation: string;
        }>(
           `You generate a single Stock Market Analysis 1 practice problem on "${topic.title}" at easy difficulty. Use a specific, realistic, tasteful case with generic roles instead of unnecessary personal names, organizations, products, or invented named entities, and require a reasoned 2-4 sentence answer. Every question and answer must be fully supportable from the supplied antecedent lecture plus the case facts; never require outside knowledge. Test the underlying idea instead of asking for the name of a law, rule, theory, principle, mechanism, stage, or technical label. Never ask which concept, idea, formulation, mechanism, or stage a case illustrates. Ask for a complete plain-language explanation supported by the case. Minimize named labels; if an unfamiliar label is indispensable and absent from the lecture, define it plainly inside the question. Never ask for definitions, abstract comparisons, terminology recall, one-word answers, or bare yes/no. Avoid investment recommendations. Respond as strict JSON: {"prompt": string, "correctAnswer": string, "explanation": string}.`,
           `New problem on ${topic.title}.\n\nANTECEDENT LECTURE:\n${antecedent.body}`,
        );
        const [stored] = await db
          .insert(practiceProblemsTable)
          .values({
            sessionId,
            topicId: topic.id,
            prompt: gen.prompt,
            correctAnswer: gen.correctAnswer,
            explanation: gen.explanation,
            difficulty: 2.0,
          })
          .returning();
        if (!stored) throw new Error("could not store problem");
        const graded = await gradeAnswer({
          prompt: stored.prompt,
          correctAnswer: stored.correctAnswer,
          userAnswer: stored.correctAnswer,
        });
        await db.insert(practiceAttemptsTable).values({
          sessionId,
          problemId: stored.id,
          topicId: stored.topicId,
          answer: stored.correctAnswer,
          correct: graded.correct,
          difficulty: stored.difficulty,
          trace: syntheticTrace(stored.correctAnswer),
        });
        return `topic=${topic.title} · correct=${graded.correct}`;
      }),
    );
  }

  steps.push(
    await run("AI tutor: ask with lecture context", async () => {
      const ctx = (lectures[0]?.body ?? "").slice(0, 400);
      const txt = await chatText(
        "You are a concise tutor. Reply in 2 sentences.",
        `Context from a lecture:\n"""${ctx}"""\n\nStudent question: In Maya's case conference, a recurring behavior appears only when criticism is anticipated. Which observation supports the lecture's formulation, what remains inferential, and why?`,
      );
      if (!txt) throw new Error("tutor returned nothing");
      return `${txt.length} chars`;
    }),
  );

  steps.push(
    await run("AI detection scan (pasted-style text should flag)", async () => {
      const r = await detect(
        "Comparing implied and realized volatility can reveal how much uncertainty is priced into an option, but an abrupt market shock can still produce large losses for sellers.",
        {
          keystrokeCount: 8,
          eraseCount: 0,
          bulkInsertCount: 1,
          longestBulkInsertChars: 160,
          rewriteSegments: 0,
          durationMs: 1200,
        },
      );
      return `aiScore=${r.aiScore.toFixed(2)} (flagged=${r.aiFlagged}) · diachronic=${r.diachronicScore.toFixed(
        2,
      )} (flagged=${r.diachronicFlagged})`;
    }),
  );

  steps.push(
    await run("Analytics: summary + topics + activity", async () => {
      const submitted = await db
        .select()
        .from(attemptsTable)
        .where(eq(attemptsTable.status, "submitted"));
      const practice = await db.select().from(practiceAttemptsTable);
      const t = await db.select().from(topicsTable).where(eq(topicsTable.weekNumber, 1));
      return `${submitted.length} submitted attempts · ${practice.length} practice attempts · ${t.length} topics`;
    }),
  );

  steps.push(
    await run("Analytics report (LLM narrative)", async () => {
      const out = await chatJson<{ narrative: string; recommendations: string[] }>(
        "You are an academic advisor. Reply as strict JSON.",
        'Return {"narrative": "ok", "recommendations": ["a","b","c"]}.',
      );
      if (!out.narrative) throw new Error("no narrative");
      return `narrative ${out.narrative.length} chars · ${out.recommendations.length} recs`;
    }),
  );

  const ok = steps.every((s) => s.ok);
  res.json({ ok, generatedAt: new Date().toISOString(), steps });
});

// ---------- Diagnostic 3: OpenAI answer-legitimacy quality control ----------
// Independently re-derives answers only for immutable, freshly generated
// learner snapshots. Seeded blueprints are deliberately never displayed or
// graded by this diagnostic.
router.post("/diagnostics/quality-control", async (_req, res) => {
  const steps: Step[] = [];
  res.setTimeout(10 * 60 * 1000);

  // Build a sample of problems spread across every assignment/unit.
  let sample: {
    id: number;
    prompt: string;
    correctAnswer: string;
    assignmentTitle: string;
    weekNumber: number;
    kind: string;
    lectureBody: string;
  }[] = [];

  // For cumulative assessments (test/midterm/final), the answer key legitimately
  // draws on examples from across the whole unit, not just the single topic the
  // problem is tagged to. Grounding such a key in only its own topic's lecture
  // false-flags correct keys that cite content taught in a sibling topic. We
  // therefore build a per-unit combined lecture text and use it for cumulative
  // problems, while keeping homework scoped to its own topic's lecture.
  const unitLectures = new Map<number, string>();
  const CUMULATIVE_KINDS = new Set(["test", "midterm", "final"]);

  steps.push(
    await run("Collect fresh attempt snapshots for review", async () => {
      let disposableAttemptId: number | null = null;
      try {
        let rows = await db
          .select({
            id: attemptProblemSnapshotsTable.id,
            prompt: attemptProblemSnapshotsTable.prompt,
            correctAnswer: attemptProblemSnapshotsTable.correctAnswer,
            assignmentTitle: assignmentsTable.title,
            weekNumber: assignmentsTable.weekNumber,
            kind: assignmentsTable.kind,
            lectureBody: lecturesTable.body,
          })
          .from(attemptProblemSnapshotsTable)
          .innerJoin(
            assignmentsTable,
            eq(attemptProblemSnapshotsTable.assignmentId, assignmentsTable.id),
          )
          .innerJoin(lecturesTable, eq(lecturesTable.topicId, attemptProblemSnapshotsTable.topicId))
          .where(eq(assignmentsTable.weekNumber, 1)).orderBy(asc(assignmentsTable.weekNumber), asc(attemptProblemSnapshotsTable.position));
        if (rows.length === 0) {
          const [assignment] = await db
            .select()
            .from(assignmentsTable).where(eq(assignmentsTable.weekNumber, 1))
            .orderBy(asc(assignmentsTable.weekNumber), asc(assignmentsTable.position))
            .limit(1);
          if (!assignment) throw new Error("no assignment available for fresh snapshot review");
          const fresh = await generateFreshQuestions(assignment.id);
          const created = await db.transaction(async (tx) => {
            const [attempt] = await tx
              .insert(attemptsTable)
              .values({ assignmentId: assignment.id, status: "in_progress" })
              .returning();
            if (!attempt) throw new Error("could not create quality-control attempt");
            await tx.insert(attemptProblemSnapshotsTable).values(
              fresh.map((question) => ({
                attemptId: attempt.id,
                assignmentId: assignment.id,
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
                assignmentId: assignment.id,
                topicId: question.topicId,
                responseType: question.responseType,
                prompt: question.prompt,
                semanticFingerprint: question.semanticFingerprint,
              })),
            );
            return attempt;
          });
          disposableAttemptId = created.id;
          rows = await db
            .select({
              id: attemptProblemSnapshotsTable.id,
              prompt: attemptProblemSnapshotsTable.prompt,
              correctAnswer: attemptProblemSnapshotsTable.correctAnswer,
              assignmentTitle: assignmentsTable.title,
              weekNumber: assignmentsTable.weekNumber,
              kind: assignmentsTable.kind,
              lectureBody: lecturesTable.body,
            })
            .from(attemptProblemSnapshotsTable)
            .innerJoin(
              assignmentsTable,
              eq(attemptProblemSnapshotsTable.assignmentId, assignmentsTable.id),
            )
            .innerJoin(lecturesTable, eq(lecturesTable.topicId, attemptProblemSnapshotsTable.topicId))
            .where(eq(attemptProblemSnapshotsTable.attemptId, disposableAttemptId))
            .orderBy(asc(attemptProblemSnapshotsTable.position));
          if (rows.length !== fresh.length) throw new Error("quality-control snapshots were not persisted");
        }

      // Sample up to MAX_REVIEW problems with guaranteed per-unit coverage:
      // group by unit, give each unit an equal quota, then evenly stride within
      // the unit. This keeps the check fast but never skips a unit even if the
      // problem distribution across units is uneven.
      const MAX_REVIEW = 12;
      if (rows.length <= MAX_REVIEW) {
        sample = rows;
      } else {
        const byUnit = new Map<number, typeof rows>();
        for (const r of rows) {
          const list = byUnit.get(r.weekNumber) ?? [];
          list.push(r);
          byUnit.set(r.weekNumber, list);
        }
        const units = [...byUnit.keys()].sort((a, b) => a - b);
        const base = Math.floor(MAX_REVIEW / units.length);
        let remainder = MAX_REVIEW % units.length;
        const picked: typeof rows = [];
        for (const u of units) {
          const list = byUnit.get(u)!;
          const quota = Math.min(list.length, base + (remainder > 0 ? 1 : 0));
          if (remainder > 0) remainder -= 1;
          const stride = list.length / quota;
          for (let i = 0; i < quota; i++) {
            picked.push(list[Math.floor(i * stride)]!);
          }
        }
        sample = picked;
      }

      // Build the per-unit combined lecture text used to ground cumulative
      // assessment keys. Each topic's lecture is truncated and concatenated
      // (with its title) so a Final/test key can be judged against everything
      // the unit actually taught, not just one topic.
      const allLectures = await db
        .select({
          weekNumber: lecturesTable.weekNumber,
          title: lecturesTable.title,
          body: lecturesTable.body,
        })
        .from(lecturesTable)
        .innerJoin(topicsTable, eq(topicsTable.id, lecturesTable.topicId))
        .where(eq(lecturesTable.weekNumber, 1)).orderBy(asc(lecturesTable.weekNumber), asc(topicsTable.position));
      const PER_LECTURE_CAP = 2200;
      const byUnitText = new Map<number, string[]>();
      for (const l of allLectures) {
        const list = byUnitText.get(l.weekNumber) ?? [];
        list.push(`### ${l.title}\n${l.body.slice(0, PER_LECTURE_CAP)}`);
        byUnitText.set(l.weekNumber, list);
      }
      // Cap the combined per-unit text so token cost stays bounded if the
      // curriculum grows to many topics per unit.
      const UNIT_TEXT_CAP = 12000;
      for (const [week, parts] of byUnitText) {
        unitLectures.set(week, parts.join("\n\n").slice(0, UNIT_TEXT_CAP));
      }

        return `reviewing ${sample.length} of ${rows.length} problems`;
      } finally {
        if (disposableAttemptId != null) {
          await db.delete(attemptsTable).where(eq(attemptsTable.id, disposableAttemptId));
        }
      }
    }),
  );

  let legitimate = 0;
  let suspect = 0;
  for (const p of sample) {
    steps.push(
      // eslint-disable-next-line no-loop-func
      await run(
        `${p.assignmentTitle} (day ${p.weekNumber}, ${p.kind}): "${p.prompt.slice(0, 80)}${
          p.prompt.length > 80 ? "…" : ""
        }"`,
        async () => {
          // The course is grounded in a specific source text, whose framework and
          // terminology can differ from mainstream treatments. The check judges
          // keys against what the course actually teaches — not generic textbook
            // options pricing. Homework is scoped to its own topic's lecture, but
          // cumulative assessments (test/midterm/final) draw on examples from
          // across the whole unit, so they are grounded in every lecture in the
          // unit; otherwise a correct key citing a sibling topic's example
          // (e.g. one lecture's case study reused on the final) is false-flagged
          // as "not in this lecture".
          const isCumulative = CUMULATIVE_KINDS.has(p.kind);
          const lecture = isCumulative
            ? (unitLectures.get(p.weekNumber) ?? p.lectureBody.slice(0, 3500))
            : p.lectureBody.slice(0, 3500);
          const sourceLabel = isCumulative
            ? "the course lectures for this unit"
            : "the course lecture";

          // Phase 1 — independently re-derive the answer from the prompt + the
          // course's own lecture material, blind to the seeded key, so the
          // verdict can't just rubber-stamp the key.
          const derived = await chatText(
            "You are a strong student in Stock Market Analysis 1 answering a scenario-based problem. " +
              `Base your answer on ${sourceLabel} provided, using its framework and terminology rather than outside theories. ` +
              "Answer the prompt directly with concise, multi-sentence reasoning tied to the scenario. " +
              "Do not restate the prompt or add commentary.\n\n=== COURSE LECTURE MATERIAL ===\n" +
              lecture,
            p.prompt,
          );

          // Phase 2 — judge whether the seeded key is a legitimate answer, given
          // the course lecture material, the prompt, and our independent answer,
          // using the grader's semantic-equivalence philosophy.
          const verdict = await chatJson<{
            legitimate: boolean;
            confidence: number;
            rationale: string;
          }>(
            "You are an academic quality-control reviewer for Stock Market Analysis 1. " +
              `You are given ${sourceLabel} the problem is drawn from, a problem prompt, the SHORT answer key the course grades students against, and an independently derived answer produced without seeing the key. ` +
              "Judge the key ONLY against what the provided course material teaches — its definitions, framework, terminology, and examples — not against outside or mainstream treatments that the course does not use. " +
              "When the provided material contains multiple lectures, an example or term taught in ANY of them counts as taught by the course; do not flag a key merely because the example appears in a different lecture than the one most associated with the prompt. " +
              "Answers are graded by semantic equivalence: a key is legitimate if it is a correct, on-topic answer that a fair grader would accept given the course material — it does NOT have to be the only possible answer, the most general phrasing, exhaustive, or identical to the independent answer. " +
              "Use the independent answer only as a cross-check; the key and the independent answer can both be correct while differing in wording or emphasis. Watch for polarity on yes/no and negated prompts. " +
              "Mark a key NOT legitimate ONLY when it is genuinely defective relative to the course material: factually wrong by the course's own account, off-topic, self-contradictory, or so ambiguous it could not be graded fairly. " +
              "Do not penalize a key merely for being brief, for being one of several acceptable answers, for omitting nuance the short format can't carry, or for using the course's terminology instead of mainstream terms. " +
              'Respond as strict JSON: {"legitimate": boolean, "confidence": number between 0 and 1, "rationale": string (1-2 sentences)}.',
            JSON.stringify({
              course_lecture_material: lecture,
              prompt: p.prompt,
              answer_key: p.correctAnswer,
              independently_derived_answer: derived.trim(),
            }),
          );

          // Harden parsing: any malformed verdict is a diagnostic failure, not a
          // pass — we can't trust a QC result we couldn't validate.
          if (typeof verdict.legitimate !== "boolean")
            throw new Error("grader returned no boolean verdict");
          if (
            typeof verdict.confidence !== "number" ||
            !Number.isFinite(verdict.confidence) ||
            verdict.confidence < 0 ||
            verdict.confidence > 1
          )
            throw new Error(
              `grader returned invalid confidence: ${String(verdict.confidence)}`,
            );
          if (
            typeof verdict.rationale !== "string" ||
            !verdict.rationale.trim()
          )
            throw new Error("grader returned no rationale");
          const rationale = verdict.rationale.trim();
          const conf = Math.round(verdict.confidence * 100);
          if (verdict.legitimate) {
            legitimate += 1;
            return `legitimate (confidence ${conf}%) — ${rationale}`;
          }
          suspect += 1;
          throw new Error(
            `flagged as not legitimate (confidence ${conf}%) — ${rationale}`,
          );
        },
      ),
    );
  }

  steps.push(
    await run("Quality-control summary", async () => {
      return `${legitimate} legitimate · ${suspect} flagged out of ${sample.length} reviewed`;
    }),
  );

  const ok = steps.every((s) => s.ok);
  res.json({ ok, generatedAt: new Date().toISOString(), steps });
});

// ---------- Expand lectures: generate medium / long versions with more examples ----------
router.post("/diagnostics/expand-lectures", async (req, res) => {
  const rawLevel = String(req.query.level ?? "");
  if (rawLevel !== "medium" && rawLevel !== "long") {
    res.status(400).json({ error: "level must be 'medium' or 'long'" });
    return;
  }
  const level: "medium" | "long" = rawLevel;

  const rawId = req.query.id;
  let onlyId: number | null = null;
  if (rawId !== undefined && rawId !== "") {
    const parsed = Number(rawId);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      res.status(400).json({ error: "id must be a positive integer" });
      return;
    }
    onlyId = parsed;
  }

  const all = await db
    .select({
      id: lecturesTable.id,
      title: lecturesTable.title,
      body: lecturesTable.body,
      bodyMedium: lecturesTable.bodyMedium,
      bodyLong: lecturesTable.bodyLong,
    })
    .from(lecturesTable).where(eq(lecturesTable.weekNumber, 1))
    .orderBy(asc(lecturesTable.id));
  const lectures = onlyId !== null ? all.filter((l) => l.id === onlyId) : all;
  if (onlyId !== null && lectures.length === 0) {
    res.status(404).json({ error: `no lecture with id ${onlyId}` });
    return;
  }

  const ratio = level === "long" ? "roughly 2x to 3x the length of the SHORT version" : "roughly 1.5x to 2x the length of the SHORT version";
  const moreExamples =
    level === "long"
      ? "At least TWO additional worked-through options cases for every concept beyond what the short version has—use contrasting observations, alternative formulations, and evidential limits."
      : "At least ONE additional fully worked example for every concept beyond what the short version has.";
  const moreExplanation =
    level === "long"
       ? "Considerably more explanation: motivate each inference, explain why it is warranted, name common interpretive errors, and add a brief evidential check after each worked case."
       : "Noticeably more explanation: clarify each concept, motivate each inference, and add a short evidential-limits note where useful.";

  const sys =
    `You are a options pricing lecturer producing the ${level.toUpperCase()} version of a lecture. ` +
    "You are given the SHORT version of the lecture. Rewrite it as a longer teaching version. RULES, no exceptions:\n" +
    "1. KEEP every heading and every concept from the SHORT version, in the same order, with the same names. You may add new sub-sections only when needed to introduce additional examples — but no new top-level topics.\n" +
    `2. ${moreExplanation}\n` +
    `3. ${moreExamples} Use \`## Example\` / \`### Example 1\`, \`### Example 2\` headings, with clear thought experiments and worked-through cases.\n` +
    `4. Length target: ${ratio}.\n` +
    "5. Formal, clear English. No filler and no 'in conclusion'. Preserve distinctions among observation, inference, historical claim, and empirical evidence; examples carry the load.\n" +
    "6. Return ONLY the rewritten Markdown lecture body. No preface, no commentary, no code fences around the whole thing.";

  let updated = 0;
  let failed = 0;
  const concurrency = 3;
  for (let i = 0; i < lectures.length; i += concurrency) {
    const batch = lectures.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (l) => {
        try {
          const user = `LECTURE TITLE: ${l.title}\n\nSHORT VERSION:\n"""\n${l.body}\n"""`;
          const expanded = await chatText(sys, user);
          if (!expanded || expanded.trim().length < l.body.length * 0.85) {
            failed++;
            return;
          }
          const patch =
            level === "long"
              ? { bodyLong: expanded.trim() }
              : { bodyMedium: expanded.trim() };
          await db.update(lecturesTable).set(patch).where(eq(lecturesTable.id, l.id));
          updated++;
        } catch {
          failed++;
        }
      }),
    );
  }

  res.json({ ok: failed === 0, level, updated, failed, total: lectures.length });
});

// ---------- Reset: wipe all student progress, keep course content ----------
router.post("/diagnostics/reset", async (_req, res) => {
  // Delete in dependency order. Course content (topics, lectures, assignments,
  // problems) is preserved; only student progress / generated practice is wiped.
  await db.delete(practiceAttemptsTable);
  await db.delete(practiceProblemsTable);
  await db.delete(practiceSessionsTable);
  await db.delete(answersTable);
  await db.delete(attemptsTable);
  // Diagnostic attempts are student progress; seeded assessments/items are kept.
  await db.delete(diagnosticAttemptsTable);
  res.json({ ok: true, resetAt: new Date().toISOString() });
});

export default router;
