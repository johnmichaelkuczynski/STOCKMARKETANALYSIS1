import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test from "node:test";
import pg from "pg";
import {
  exactCollisionIndices,
  generateBeforePersisting,
  hasSubstantiveStructuralFingerprint,
  hasValidMultipleChoiceOptions,
  otherCandidates,
  retainValidRepairs,
  scopedComparators,
  structuralFingerprintCollisionIndices,
} from "./questionSafety";
import { generateFreshPracticeQuestion, generateFreshQuestions } from "./freshQuestions";
import { generateVariantItems } from "./reasoning";
import type { ChatJsonOptions } from "./ai";

type QueryResult = unknown[];
const sourceFile = (path: string) => readFile(resolve(process.cwd(), path), "utf8");

function fakeDatabase(results: QueryResult[]) {
  let index = 0;
  const chain = () => {
    const value = results[index++] ?? [];
    const query: Record<string, unknown> = {};
    for (const method of ["from", "where", "orderBy", "leftJoin", "limit"]) {
      query[method] = () => query;
    }
    query.then = (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => Promise.resolve(value).then(resolve, reject);
    return query;
  };
  return { select: () => chain() };
}

function generatedItem(position: number, suffix = "") {
  return {
    position,
    prompt: `Scenario: A student at position ${position} reviews conflicting evidence ${suffix} before deciding what it supports.`,
    options: ["The evidence supports a tentative inference", "The evidence proves every possible cause"],
    correctAnswer: "The evidence supports a tentative inference",
    explanation: "The first option preserves the evidential limit stated in the concrete scenario.",
    semanticFingerprint: `structure: evidence review ${position} ${suffix}; relationships: learner and evidence; sequence: observations then decision; decisive evidence: conflicting observations ${position}; reasoning task: infer only what the evidence supports`,
  };
}

function generatorDatabase(
  legacy: string[] = [],
  history: Array<Record<string, unknown>> = [],
  diagnosticLegacy: string[] = [],
) {
  return fakeDatabase([
    [{ id: 1, kind: "homework" }],
    Array.from({ length: 12 }, (_, position) => ({
      problemId: position + 1,
      topicId: position < 2 ? 10 : position + 10,
      position,
      responseType: "multiple_choice",
      seededPrompt: "seeded structural blueprint",
      lecture: "The reading teaches cautious inference from observations.",
      topicTitle: `Topic ${position}`,
    })),
    legacy.map((prompt) => ({ prompt, topicId: 10 })),
    diagnosticLegacy.map((prompt) => ({ prompt })),
    history,
  ]) as unknown as NonNullable<Parameters<typeof generateFreshQuestions>[2]>["database"];
}

test("rejects normalized legacy/history and same-batch prompt collisions", () => {
  const candidates = [
    { prompt: "Scenario: A student avoids a difficult meeting." },
    { prompt: "  SCENARIO:   A STUDENT avoids a difficult meeting. " },
    { prompt: "Scenario: A parent changes the subject after criticism." },
  ];
  assert.deepEqual(
    exactCollisionIndices(candidates, ["Scenario: A parent changes the subject after criticism."]),
    [0, 1, 2],
  );
});

test("rejects cosmetic name swaps represented by the same abstract structure", () => {
  const sameStructure =
    "structure: avoidance after criticism; relationships: learner and authority; sequence: feedback then withdrawal; decisive evidence: withdrawal follows feedback; reasoning task: infer a defensive function";
  assert.deepEqual(
    structuralFingerprintCollisionIndices(
      [{ semanticFingerprint: sameStructure }, { semanticFingerprint: sameStructure }],
      [],
    ),
    [0, 1],
  );
  assert.deepEqual(
    structuralFingerprintCollisionIndices([{ semanticFingerprint: sameStructure }], [sameStructure]),
    [0],
  );
});

test("comparison streams exclude unrelated topics, purposes, and the candidate itself", () => {
  const history = [
    { id: "same", topicId: 4, purpose: "assignment" },
    { id: "other-topic", topicId: 5, purpose: "assignment" },
    { id: "other-purpose", topicId: 4, purpose: "topic_practice" },
  ];
  assert.deepEqual(scopedComparators(history, 4, "assignment").map((row) => row.id), ["same"]);

  const batch = [
    { position: 1, topicId: 4 },
    { position: 2, topicId: 4 },
    { position: 3, topicId: 5 },
  ];
  assert.deepEqual(
    otherCandidates(batch, 1, (row) => row.topicId === 4).map((row) => row.position),
    [2],
  );
});

test("partial repairs retain accepted slots and return only unresolved positions", () => {
  const retained = { prompt: "accepted" };
  const slots: Array<{ prompt: string } | undefined> = [retained, undefined, undefined];
  const unresolved = retainValidRepairs(
    slots,
    [1, 2],
    [{ prompt: "valid repair" }, { prompt: "" }],
    (item) => item.prompt.length > 0,
  );
  assert.equal(slots[0], retained);
  assert.equal(slots[1]?.prompt, "valid repair");
  assert.equal(slots[2], undefined);
  assert.deepEqual(unresolved, [2]);
});

test("real assignment generation repairs exact legacy/history collisions without replacing accepted positions", async () => {
  const first = Array.from({ length: 12 }, (_, position) => generatedItem(position, "first"));
  const calls: Array<{ system: string; body: Record<string, unknown> }> = [];
  let generationRound = 0;
  const generateJson = (async (system: string, user: string) => {
    const body = JSON.parse(user) as Record<string, unknown>;
    calls.push({ system, body });
    if (system.includes("novelty judge")) return { accepted: true, rejections: [] };
    generationRound += 1;
    return generationRound === 1
      ? { questions: first }
      : {
          questions: [
            generatedItem(0, "repaired"),
            generatedItem(1, "repaired"),
            generatedItem(2, "repaired"),
          ],
        };
  }) as typeof import("./ai").chatJson;
  const result = await generateFreshQuestions(1, "assignment", {
    database: generatorDatabase(
      [first[0]!.prompt],
      [{
        prompt: first[1]!.prompt,
        semanticFingerprint: "different historical structure",
        topicId: 10,
        purpose: "assignment",
      }],
      [first[2]!.prompt],
    ),
    generateJson,
  });
  assert.equal(result[0]!.prompt.includes("repaired"), true);
  assert.equal(result[1]!.prompt.includes("repaired"), true);
  assert.equal(result[2]!.prompt.includes("repaired"), true);
  assert.equal(result[3]!.prompt, first[3]!.prompt);
  const repairBody = calls.filter((call) => !call.system.includes("novelty judge"))[1]!.body;
  assert.deepEqual(
    (repairBody.blueprints as Array<{ position: number }>).map(({ position }) => position),
    [0, 1, 2],
  );
});

test("real generation rejects a semantic name swap and scopes novelty comparisons", async () => {
  const first = Array.from({ length: 12 }, (_, position) => generatedItem(position, "original"));
  const bodies: Record<string, unknown>[] = [];
  let generationRound = 0;
  const generateJson = (async (system: string, user: string) => {
    const body = JSON.parse(user) as Record<string, unknown>;
    bodies.push(body);
    if (system.includes("novelty judge")) {
      if (generationRound === 1) {
        return {
          accepted: false,
          rejections: [{ position: 0, reason: "Only the person's name changed." }],
        };
      }
      return { accepted: true, rejections: [] };
    }
    generationRound += 1;
    return generationRound === 1
      ? { questions: first }
      : { questions: [generatedItem(0, "structurally-new")] };
  }) as typeof import("./ai").chatJson;
  await generateFreshQuestions(1, "assignment", {
    database: generatorDatabase([], [
      {
        prompt: "same topic and purpose",
        semanticFingerprint: "same-stream",
        topicId: 10,
        purpose: "assignment",
      },
      {
        prompt: "unrelated topic",
        semanticFingerprint: "wrong-topic",
        topicId: 99,
        purpose: "assignment",
      },
      {
        prompt: "unrelated purpose",
        semanticFingerprint: "wrong-purpose",
        topicId: 10,
        purpose: "topic_practice",
      },
    ]),
    generateJson,
  });
  const judge = bodies.find((body) => Array.isArray(body.comparisonGroups))!;
  const group = (judge.comparisonGroups as Array<Record<string, unknown>>)[0]!;
  const prior = group.priorComparators as {
    recentPurposeHistory: Array<{ semanticFingerprint: string }>;
  };
  assert.deepEqual(prior.recentPurposeHistory, [{ semanticFingerprint: "same-stream" }]);
  const others = group.otherSameTopicCandidates as Array<{ position: number }>;
  assert.equal(others.some(({ position }) => position === 0), false);
  assert.equal(others.every(({ position }) => position === 1), true);
});

test("real generation retains partial valid model output and requests only unresolved positions", async () => {
  let generationRound = 0;
  const generateJson = (async (system: string) => {
    if (system.includes("novelty judge")) return { accepted: true, rejections: [] };
    generationRound += 1;
    return generationRound === 1
      ? { questions: Array.from({ length: 11 }, (_, position) => generatedItem(position, "kept")) }
      : { questions: [generatedItem(11, "repair")] };
  }) as typeof import("./ai").chatJson;
  const result = await generateFreshQuestions(1, "assignment", {
    database: generatorDatabase(),
    generateJson,
  });
  assert.equal(result[0]!.prompt.includes("kept"), true);
  assert.equal(result[11]!.prompt.includes("repair"), true);
  assert.equal(generationRound, 2);
});

test("adaptive practice rejects cross-stream exact history while keeping semantic history scoped", async () => {
  const repeated = generatedItem(0, "cross-stream");
  const repaired = generatedItem(0, "fresh-practice");
  const calls: Record<string, unknown>[] = [];
  let generationRound = 0;
  const generateJson = (async (system: string, user: string) => {
    const body = JSON.parse(user) as Record<string, unknown>;
    calls.push(body);
    if (system.includes("novelty judge")) {
      return {
        accepted: true,
        groundingAccepted: true,
        noveltyAccepted: true,
        noveltyComparatorIndex: null,
        noveltyMatchedDimensions: [],
      };
    }
    generationRound += 1;
    return { question: generationRound === 1 ? repeated : repaired };
  }) as typeof import("./ai").chatJson;
  const database = fakeDatabase([
    [{ id: 10, title: "Practice topic" }],
    [{ body: "The reading supports cautious inference from case evidence." }],
    [],
    [{ semanticFingerprint: "same-topic-practice-fingerprint" }],
    [{ prompt: "A seeded prompt unrelated to this candidate." }],
    [{ prompt: repeated.prompt }],
  ]) as unknown as NonNullable<
    Parameters<typeof generateFreshPracticeQuestion>[1]
  >["database"];
  const result = await generateFreshPracticeQuestion(
    {
      topicId: 10,
      format: "multiple_choice",
      difficultyLabel: "easy",
      userRequest: "",
    },
    { database, generateJson },
  );
  assert.equal(result.prompt, repaired.prompt);
  assert.equal(generationRound, 2);
  const noveltyBody = calls.find((body) =>
    Array.isArray(body.recentGeneratedSemanticFingerprints),
  )!;
  assert.deepEqual(noveltyBody.recentGeneratedSemanticFingerprints, [
    "same-topic-practice-fingerprint",
  ]);
});

test("reasoning generation rejects an exact canonical assignment-bank collision", async () => {
  const cannedPrompt = "A manager sees two reports disagree and asks what conclusion is warranted.";
  const freshPrompt = "A reviewer compares dated records and asks which conclusion follows from both.";
  let generationRound = 0;
  const generateJson = (async (system: string) => {
    if (system.includes("novelty judge")) {
      return { accepted: true, rejections: [] };
    }
    generationRound += 1;
    return {
      items: [{
        prompt: generationRound === 1 ? cannedPrompt : freshPrompt,
        options: ["Only the shared evidence is supported", "Every possible explanation is proven"],
        skillArea: "analysis",
        semanticFingerprint: `structure: report comparison ${generationRound}; relationships: reviewer and records; sequence: records arrive then comparison; decisive evidence: disagreement across dated records; reasoning task: identify the limited supported conclusion`,
      }],
    };
  }) as typeof import("./ai").chatJson;
  const database = fakeDatabase([
    [],
    [],
    [],
    [{ prompt: cannedPrompt }],
  ]) as unknown as NonNullable<
    Parameters<typeof generateVariantItems>[5]
  >["database"];
  const result = await generateVariantItems(
    "general",
    "before",
    [{
      id: 1,
      position: 0,
      type: "mcq",
      prompt: "blueprint",
      payload: { options: ["a", "b"] },
      scoring: { correctIndex: 0, skillArea: "analysis" },
    }],
    1,
    "assessment-1",
    { database, generateJson },
  );
  assert.equal(result[0]!.prompt, freshPrompt);
  assert.equal(generationRound, 2);
});

test("reasoning generation bounds generation and judge requests without SDK retries", async () => {
  const requestOptions: ChatJsonOptions[] = [];
  const generateJson = (async (
    system: string,
    _user: string,
    _model?: string,
    _maxCompletionTokens?: number,
    options?: ChatJsonOptions,
  ) => {
    requestOptions.push(options ?? {});
    if (system.includes("semantic-novelty judge")) {
      return { accepted: true, rejections: [] };
    }
    return {
      items: [{
        prompt: "A reviewer compares two reports that disagree. Which conclusion is supported by both reports?",
        options: ["Only their shared observations are supported", "Every possible cause is proven"],
        skillArea: "analysis",
        semanticFingerprint:
          "structure: conflicting report review; relationships: reviewer and records; sequence: reports arrive then comparison; decisive evidence: the reports disagree on causes; reasoning task: identify only the conclusion supported by both",
      }],
    };
  }) as typeof import("./ai").chatJson;
  const database = fakeDatabase([[], [], [], []]) as unknown as NonNullable<
    Parameters<typeof generateVariantItems>[5]
  >["database"];

  const result = await generateVariantItems(
    "general",
    "before",
    [],
    1,
    "bounded-options",
    { database, generateJson, generationBudgetMs: 1_000 },
  );

  assert.equal(result.length, 1);
  assert.equal(requestOptions.length, 2);
  for (const options of requestOptions) {
    assert.equal(options.maxRetries, 0);
    assert.equal(options.signal instanceof AbortSignal, true);
    assert.equal(typeof options.timeout, "number");
    assert.equal((options.timeout ?? 0) > 0 && (options.timeout ?? 0) <= 1_000, true);
  }
});

test("reasoning generation deadline aborts an in-flight request and stops retries", async () => {
  let calls = 0;
  const generateJson = (async (
    _system: string,
    _user: string,
    _model?: string,
    _maxCompletionTokens?: number,
    options?: ChatJsonOptions,
  ) => {
    calls += 1;
    const signal = options?.signal;
    assert.ok(signal);
    await new Promise<never>((_resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  }) as typeof import("./ai").chatJson;
  const database = fakeDatabase([[], [], [], []]) as unknown as NonNullable<
    Parameters<typeof generateVariantItems>[5]
  >["database"];

  await assert.rejects(
    generateVariantItems("general", "before", [], 1, "deadline", {
      database,
      generateJson,
      generationBudgetMs: 10,
    }),
    /Unable to produce a fresh diagnostic assessment/,
  );
  assert.equal(calls, 1);
});

test("assignment persistence is never reached when fresh generation fails closed", async () => {
  let persisted = false;
  await assert.rejects(
    generateBeforePersisting(
      async () => {
        throw new Error("fresh generation exhausted");
      },
      async () => {
        persisted = true;
      },
    ),
    /fresh generation exhausted/,
  );
  assert.equal(persisted, false);
});

test("all generated multiple-choice fixtures are exactly two or three distinct options", () => {
  assert.equal(hasValidMultipleChoiceOptions(["best", "worse"], "best"), true);
  assert.equal(hasValidMultipleChoiceOptions(["best", "worse", "worst"], "best"), true);
  assert.equal(hasValidMultipleChoiceOptions(["a", "b", "c", "d"], "a"), false);
  assert.equal(hasValidMultipleChoiceOptions(["same", "same"], "same"), false);
  assert.equal(hasValidMultipleChoiceOptions(["a", "b"], "missing"), false);
});

test("assignment and practice fingerprints require all five substantive structural fields", () => {
  assert.equal(hasSubstantiveStructuralFingerprint("four word fingerprint only"), false);
  assert.equal(
    hasSubstantiveStructuralFingerprint(
      "structure: evidence conflict; relationships: learner and reviewer; sequence: report then correction; decisive evidence: correction changes the only supported fact; reasoning task: infer the limited conclusion from that correction",
    ),
    true,
  );
});

test("learner-visible generation routes fail closed and finalization keeps race guards", async () => {
  const [fresh, reasoning, tutor, assignments, practice] = await Promise.all([
    sourceFile("src/lib/freshQuestions.ts"),
    sourceFile("src/lib/reasoning.ts"),
    sourceFile("src/routes/tutor.ts"),
    sourceFile("src/routes/assignments.ts"),
    sourceFile("src/routes/practice.ts"),
  ]);
  assert.equal(
    fresh.includes("Unable to produce a validated semantically novel question set"),
    true,
  );
  assert.equal(reasoning.includes("Unable to produce a fresh diagnostic assessment"), true);
  assert.equal(tutor.includes("Fresh lecture starters are temporarily unavailable"), true);
  assert.equal(
    assignments.includes("Fresh question generation is temporarily unavailable. No attempt was created."),
    true,
  );
  assert.match(practice, /generateFreshPracticeQuestion/);
  assert.doesNotMatch(practice, /problemsTable\.prompt/);

  assert.match(assignments, /final answers must contain exactly one answer for every attempt problem/);
  assert.match(assignments, /eq\(answersTable\.answer, userAnswer\)/);
  assert.match(assignments, /if \(attempt\.status !== "in_progress"\)/);
  assert.match(assignments, /answer: item\.finalAnswer\.answer/);
});

test("database history schema enforces one normalized prompt reservation across concurrent writers", async () => {
  const [schema, storage] = await Promise.all([
    sourceFile("../../lib/db/src/schema/course.ts"),
    sourceFile("src/storage.ts"),
  ]);
  assert.match(schema, /fresh_question_history_prompt_key_unique/);
  assert.match(schema, /generatedAlwaysAs/);
  assert.match(storage, /create unique index if not exists fresh_question_history_prompt_key_unique/);
  assert.match(storage, /delete from fresh_question_history newer/);
  assert.match(storage, /lock table fresh_question_history in access exclusive mode/);
  assert.doesNotMatch(storage, /drop (index|column).*fresh_question_history_prompt_key/);
});

test("concurrent normalized prompt reservations cannot both commit", async () => {
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is required for the reservation integration test");
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL);
  const connection = {
    connectionString: process.env.DATABASE_URL,
    ...(!isLocal && process.env.DATABASE_SSL !== "false"
      ? { ssl: { rejectUnauthorized: false } }
      : {}),
  };
  const first = new pg.Client(connection);
  const second = new pg.Client(connection);
  const marker = `Scenario: concurrent reservation ${process.pid}-${Date.now()}`;
  let secondCode: string | null = null;
  await Promise.all([first.connect(), second.connect()]);
  try {
    await Promise.all([first.query("begin"), second.query("begin")]);
    await first.query(
      `insert into fresh_question_history
       (purpose, response_type, semantic_fingerprint, prompt)
       values ('concurrency_test', 'short_answer', 'first reservation', $1)`,
      [marker],
    );
    const competingInsert = second
      .query(
        `insert into fresh_question_history
         (purpose, response_type, semantic_fingerprint, prompt)
         values ('concurrency_test', 'short_answer', 'second reservation', $1)`,
        [`  ${marker.toUpperCase()}   `],
      )
      .catch((error: { code?: string }) => {
        secondCode = error.code ?? null;
      });
    await first.query("commit");
    await competingInsert;
    await second.query("rollback");
    assert.equal(secondCode, "23505");
    await first.query(
      "delete from fresh_question_history where purpose = 'concurrency_test' and prompt = $1",
      [marker],
    );
  } finally {
    await Promise.allSettled([
      first.query("rollback"),
      second.query("rollback"),
    ]);
    await Promise.allSettled([first.end(), second.end()]);
  }
});