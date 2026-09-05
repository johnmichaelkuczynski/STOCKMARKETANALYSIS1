import { Router, type IRouter } from "express";
import { eq, asc, sql } from "drizzle-orm";
import {
  db,
  topicsTable,
  lecturesTable,
  assignmentsTable,
  problemsTable,
  attemptsTable,
} from "@workspace/db";
import {
  GetCourseOverviewResponse,
  GetWeekResponse,
  GetLectureResponse,
  ListTopicsResponse,
  RewriteLectureBody,
  GenerateLectureExamplesBody,
} from "@workspace/api-zod";
import { chatText } from "../lib/ai";
import { logger } from "../lib/logger";
import { requireAiAllowance } from "../lib/usage";

const router: IRouter = Router();

const WEEK_TITLES: Record<number, { title: string; summary: string }> = {
  1: {
    title: "Basic Tenets of Psychoanalysis",
    summary:
      "A focused 4–6 hour course in thirty foundational topics—from unconscious conflict and dreams to transference, the analytic frame, and contemporary listening. It establishes the concepts and case-based reasoning needed for the later Nano Evolutionary Psychology course.",
  },
};

async function buildWeek(weekNumber: number) {
  const lectures = await db
    .select({
      id: lecturesTable.id,
      title: lecturesTable.title,
      topicId: lecturesTable.topicId,
    })
    .from(lecturesTable)
    .where(eq(lecturesTable.weekNumber, weekNumber))
    .orderBy(asc(lecturesTable.id));

  const assignments = await db
    .select()
    .from(assignmentsTable)
    .where(eq(assignmentsTable.weekNumber, weekNumber))
    .orderBy(asc(assignmentsTable.position));

  const assignmentSummaries = await Promise.all(
    assignments.map(async (a) => {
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
        (best, x) =>
          x.scorePercent != null && x.scorePercent > best ? x.scorePercent : best,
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

  const meta = WEEK_TITLES[weekNumber] ?? {
    title: `Week ${weekNumber}`,
    summary: "",
  };

  return {
    weekNumber,
    title: meta.title,
    summary: meta.summary,
    lectures,
    assignments: assignmentSummaries,
  };
}

router.get("/course/overview", async (_req, res) => {
  const weeks = await Promise.all([1].map(buildWeek));
  const assignmentsTotal = weeks.reduce((s, w) => s + w.assignments.length, 0);
  const assignmentsCompleted = weeks.reduce(
    (s, w) => s + w.assignments.filter((a) => a.status === "submitted").length,
    0,
  );
  const practiceCountRow = await db.execute(
    sql`select count(*)::int as n from practice_attempts`,
  );
  const practiceCount =
    (practiceCountRow.rows[0] as { n?: number } | undefined)?.n ?? 0;

  res.json(
    GetCourseOverviewResponse.parse({
      title: "Basic Tenets of Psychoanalysis",
      weeks,
      totals: { assignmentsCompleted, assignmentsTotal, practiceCount },
    }),
  );
});

router.get("/course/weeks/:weekNumber", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.weekNumber)
    ? req.params.weekNumber[0]
    : req.params.weekNumber;
  const weekNumber = parseInt(raw ?? "", 10);
  if (!Number.isFinite(weekNumber) || weekNumber < 1 || weekNumber > 1) {
    res.status(400).json({ error: "invalid weekNumber" });
    return;
  }
  const week = await buildWeek(weekNumber);
  res.json(GetWeekResponse.parse(week));
});

router.get("/course/lectures/:lectureId", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.lectureId)
    ? req.params.lectureId[0]
    : req.params.lectureId;
  const lectureId = parseInt(raw ?? "", 10);
  if (!Number.isFinite(lectureId)) {
    res.status(400).json({ error: "invalid lectureId" });
    return;
  }
  const [lecture] = await db
    .select()
    .from(lecturesTable)
    .where(eq(lecturesTable.id, lectureId));
  if (!lecture) {
    res.status(404).json({ error: "lecture not found" });
    return;
  }
  const relatedAssignments = await db
    .select({
      id: assignmentsTable.id,
      title: assignmentsTable.title,
      kind: assignmentsTable.kind,
      position: assignmentsTable.position,
    })
    .from(problemsTable)
    .innerJoin(assignmentsTable, eq(problemsTable.assignmentId, assignmentsTable.id))
    .where(eq(problemsTable.topicId, lecture.topicId))
    .groupBy(
      assignmentsTable.id,
      assignmentsTable.title,
      assignmentsTable.kind,
      assignmentsTable.position,
    )
    .orderBy(asc(assignmentsTable.position));
  res.json(
    GetLectureResponse.parse({
      ...lecture,
      relatedAssignments: relatedAssignments.map(({ position: _position, ...assignment }) => ({
        ...assignment,
        kind: assignment.kind as "homework" | "test" | "midterm" | "final",
      })),
    }),
  );
});

function parseLectureId(req: { params: { lectureId?: string | string[] } }): number | null {
  const raw = Array.isArray(req.params.lectureId)
    ? req.params.lectureId[0]
    : req.params.lectureId;
  if (!raw || !/^\d+$/.test(raw)) return null;
  const lectureId = parseInt(raw, 10);
  return Number.isFinite(lectureId) ? lectureId : null;
}

// Rewrite a lecture from the student's own instruction (more examples on a
// point, a clearer illustration of a principle, shorter sentences, etc.). The
// result is persisted as the lecture's custom version so it survives reloads
// and can be refined further.
router.post(
  "/course/lectures/:lectureId/rewrite",
  async (req, res): Promise<void> => {
    const lectureId = parseLectureId(req);
    if (lectureId === null) {
      res.status(400).json({ error: "invalid lectureId" });
      return;
    }
    const parsed = RewriteLectureBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const instruction = parsed.data.instruction.trim();
    const baseLevel = parsed.data.baseLevel ?? "short";

    const [lecture] = await db
      .select()
      .from(lecturesTable)
      .where(eq(lecturesTable.id, lectureId));
    if (!lecture) {
      res.status(404).json({ error: "lecture not found" });
      return;
    }

    // Pick the version to rewrite from. Fall back to the short body whenever the
    // requested base hasn't been generated yet.
    const base =
      baseLevel === "long"
        ? lecture.bodyLong
        : baseLevel === "medium"
          ? lecture.bodyMedium
          : baseLevel === "custom"
            ? lecture.bodyCustom
            : lecture.body;
    const sourceBody = (base && base.trim().length > 0 ? base : lecture.body).trim();

    const sys =
      "You are a psychoanalytic theory lecturer revising your own lecture at a student's request. " +
      "You are given the CURRENT lecture and ONE instruction from the student about how to revise it. " +
      "Apply the instruction faithfully. ABSOLUTE RULES, no exceptions:\n" +
      "1. KEEP every concept, claim, and learning objective from the current lecture. Never drop material or change what the lecture teaches — only adjust how it is presented per the instruction.\n" +
      "2. Preserve the existing examples; you may add to or clarify them, but do not silently replace them with different ones unless the instruction explicitly asks you to.\n" +
      "3. Keep headings and section order intact. You may add sub-sections (e.g. extra examples) when the instruction calls for it.\n" +
      "4. Preserve distinctions among observation, clinical inference, metapsychological hypothesis, historical claim, and empirical evidence. Do not invent facts, citations, case outcomes, or quotations.\n" +
      "5. Use clear, formal Markdown and maintain ethical uncertainty in clinical examples.\n" +
      "6. Return ONLY the rewritten Markdown lecture body — no preface, no commentary, no surrounding code fences.";
    const user =
      `LECTURE TITLE: ${lecture.title}\n\n` +
      `STUDENT INSTRUCTION:\n"""\n${instruction}\n"""\n\n` +
      `CURRENT LECTURE:\n"""\n${sourceBody}\n"""`;

    if (!(await requireAiAllowance(req, res, "ai_generation"))) return;

    let rewritten = "";
    try {
      rewritten = (await chatText(sys, user)).trim();
    } catch {
      res
        .status(502)
        .json({ error: "The rewrite service is unavailable right now. Please try again in a moment." });
      return;
    }
    // Guard against an empty / truncated response clobbering the lecture.
    if (rewritten.length < Math.min(200, sourceBody.length * 0.4)) {
      res.status(502).json({
        error: "The model returned an unusable rewrite — please rephrase your instruction and try again.",
      });
      return;
    }

    const [updated] = await db
      .update(lecturesTable)
      .set({ bodyCustom: rewritten, customInstruction: instruction })
      .where(eq(lecturesTable.id, lectureId))
      .returning();
    res.json(GetLectureResponse.parse(updated));
  },
);

// Discard a lecture's custom rewrite and revert to the original.
router.delete(
  "/course/lectures/:lectureId/rewrite",
  async (req, res): Promise<void> => {
    const lectureId = parseLectureId(req);
    if (lectureId === null) {
      res.status(400).json({ error: "invalid lectureId" });
      return;
    }
    const [updated] = await db
      .update(lecturesTable)
      .set({ bodyCustom: null, customInstruction: null })
      .where(eq(lecturesTable.id, lectureId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: "lecture not found" });
      return;
    }
    res.json(GetLectureResponse.parse(updated));
  },
);

// Generate (and cache) the "with lots of examples" variant for a given base
// length. Keeps the same content and structure as that length, but adds at
// least one vivid illustration to every point.
router.post(
  "/course/lectures/:lectureId/examples",
  async (req, res): Promise<void> => {
    const lectureId = parseLectureId(req);
    if (lectureId === null) {
      res.status(400).json({ error: "invalid lectureId" });
      return;
    }
    const parsed = GenerateLectureExamplesBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const level = parsed.data.level;

    const [lecture] = await db
      .select()
      .from(lecturesTable)
      .where(eq(lecturesTable.id, lectureId));
    if (!lecture) {
      res.status(404).json({ error: "lecture not found" });
      return;
    }

    const examplesColumn =
      level === "long"
        ? "bodyLongExamples"
        : level === "medium"
          ? "bodyMediumExamples"
          : "bodyShortExamples";

    // Already generated for this length — return as-is so toggling is instant.
    if (lecture[examplesColumn] && lecture[examplesColumn]!.trim().length > 0) {
      res.json(GetLectureResponse.parse(lecture));
      return;
    }

    const base =
      level === "long"
        ? lecture.bodyLong
        : level === "medium"
          ? lecture.bodyMedium
          : lecture.body;
    const sourceBody = (base && base.trim().length > 0 ? base : lecture.body).trim();

    const sys =
      "You are a psychoanalytic theory lecturer adding illustrations to your own lecture. " +
      "You are given the CURRENT lecture. Return the SAME lecture, unchanged in what it teaches, but with vivid illustrations added. ABSOLUTE RULES, no exceptions:\n" +
      "1. KEEP every concept, claim, heading, section, and learning objective exactly as they are, in the same order. Do not remove, reorder, or rewrite the existing explanation — only ADD to it.\n" +
      "2. For EVERY distinct point the lecture makes, add AT LEAST ONE concrete, vivid illustration that makes the point easy to picture: a short scenario, a real-to-life case sketch, an everyday analogy, or a worked example. Keep illustrations tasteful and age-appropriate — never graphic or sensational.\n" +
      "3. Set off each illustration so it reads as an example (e.g. a short *Example:* sentence or a brief italicized vignette) rather than blending into the original text.\n" +
      "4. Preserve distinctions among observation, clinical inference, metapsychological hypothesis, historical claim, and empirical evidence. Do not invent facts, statistics, citations, case outcomes, or quotations; identify examples as illustrative.\n" +
      "5. Use clear, formal Markdown and keep clinical examples tasteful, non-diagnostic, and ethically cautious.\n" +
      "6. Return ONLY the augmented Markdown lecture body — no preface, no commentary, no surrounding code fences.";
    const user =
      `LECTURE TITLE: ${lecture.title}\n\n` +
      `CURRENT LECTURE:\n"""\n${sourceBody}\n"""`;

    if (!(await requireAiAllowance(req, res, "ai_generation"))) return;

    let augmented = "";
    try {
      augmented = (await chatText(sys, user)).trim();
    } catch {
      res.status(502).json({
        error: "The example service is unavailable right now. Please try again in a moment.",
      });
      return;
    }
    // Guard against an empty / truncated response. The augmented version should
    // be at least as long as the source it expands on.
    if (augmented.length < Math.max(200, sourceBody.length * 0.9)) {
      res.status(502).json({
        error: "The model returned an unusable result — please try again in a moment.",
      });
      return;
    }

    const [updated] = await db
      .update(lecturesTable)
      .set({ [examplesColumn]: augmented })
      .where(eq(lecturesTable.id, lectureId))
      .returning();
    res.json(GetLectureResponse.parse(updated));
  },
);

function normalizeBulletPoints(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, "")
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .replace(/^#{1,6}\s+/, "")
        .replace(/^(?:[-*+]|\d+[.)])\s+/, "")
        .trim(),
    )
    .filter(Boolean)
    .map((line) => `- ${line}`)
    .join("\n");
}

// A concise, server-generated study variant. Normalization at the boundary is
// deliberate: it guarantees the renderer receives unordered Markdown bullets,
// even if the model returns headings or numbered-list markers.
router.post(
  "/course/lectures/:lectureId/bullet-points",
  async (req, res): Promise<void> => {
    const lectureId = parseLectureId(req);
    if (lectureId === null) {
      res.status(400).json({ error: "invalid lectureId" });
      return;
    }
    const [lecture] = await db
      .select()
      .from(lecturesTable)
      .where(eq(lecturesTable.id, lectureId));
    if (!lecture) {
      res.status(404).json({ error: "lecture not found" });
      return;
    }
    if (!(await requireAiAllowance(req, res, "ai_generation"))) return;

    const sys =
      "You create concise study notes for a psychoanalytic theory lecture. " +
      "Return only 6 to 12 standalone Markdown unordered list items. " +
      "Every non-empty line must begin with '- '. Never use headings, numbered lists, prose outside a bullet, or code fences. " +
      "Use select illustrative details when useful, retain the lecture's core principles and important distinctions, and do not invent facts.";
    let generated = "";
    try {
      generated = (await chatText(
        sys,
        `LECTURE TITLE: ${lecture.title}\n\nLECTURE:\n"""\n${lecture.body}\n"""`,
      )).trim();
    } catch {
      res.status(502).json({
        error: "The bulletin-points service is unavailable right now. Please try again in a moment.",
      });
      return;
    }
    const body = normalizeBulletPoints(generated);
    if (!body) {
      res.status(502).json({
        error: "The model returned unusable bulletin points. Please try again in a moment.",
      });
      return;
    }
    res.json({ body });
  },
);

router.get("/course/topics", async (_req, res) => {
  const rows = await db
    .select()
    .from(topicsTable)
    .orderBy(asc(topicsTable.position));
  res.json(ListTopicsResponse.parse(rows));
});

// --- Public course PDF download (no auth, no AI) ---
// Short lecture for every topic, plus a sampler of homework problems and
// exam questions, compiled into a single downloadable PDF.
function mdToPlain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/```[a-z]*\n?/g, "").trim(),
    )
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .trim();
}

async function loadCourseReaderData() {
  const topics = await db
    .select()
    .from(topicsTable)
    .orderBy(asc(topicsTable.position));

  const lectures = await db
    .select({
      topicId: lecturesTable.topicId,
      title: lecturesTable.title,
      body: lecturesTable.body,
    })
    .from(lecturesTable)
    .orderBy(asc(lecturesTable.id));
  const lectureByTopic = new Map(lectures.map((l) => [l.topicId, l]));

  return { topics, lectureByTopic };
}

// --- Public course TXT download (no auth, no AI) ---
router.get("/course/download-txt", async (_req, res) => {
  try {
    const { topics, lectureByTopic } = await loadCourseReaderData();

    const lines: string[] = [];
    const rule = "=".repeat(72);
    lines.push("BASIC TENETS OF PSYCHOANALYSIS");
    lines.push("Formal Course Reader");
    lines.push(
      "Thirty topic lectures. Online questions are freshly generated for each attempt.",
    );
    lines.push(rule, "", "TOPICS COVERED", "");
    for (const t of topics) lines.push(`  ${t.slug}  ${t.title}`);
    lines.push("", rule);

    for (const t of topics) {
      const lec = lectureByTopic.get(t.id);
      if (!lec) continue;
      lines.push("", lec.title.toUpperCase(), "-".repeat(lec.title.length), "");
      lines.push(mdToPlain(lec.body));
      lines.push("", rule);
    }

    lines.push("", "ONLINE PRACTICE AND ASSESSMENTS", "");
    lines.push("Questions are generated freshly online for each attempt and are not included in this reader.", rule);
    lines.push("", "End of course reader.");

    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="basic-tenets-of-psychoanalysis-course.txt"',
    );
    res.send(lines.join("\n"));
  } catch (err) {
    logger.error({ err }, "TXT export error");
    res.status(500).json({ error: "Failed to generate course text file" });
  }
});

router.get("/course/download-pdf", async (_req, res) => {
  try {
    const { default: PDFDocument } = await import("pdfkit");

    const { topics, lectureByTopic } = await loadCourseReaderData();

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="basic-tenets-of-psychoanalysis-course.pdf"',
    );

    const doc = new PDFDocument({ margin: 54, bufferPages: true });
    doc.pipe(res);

    // Title page
    doc.font("Times-Bold").fontSize(30).text("Basic Tenets of Psychoanalysis", { align: "center" });
    doc.moveDown(0.5);
    doc
      .font("Times-Roman")
      .fontSize(14)
      .text("Formal Course Reader", { align: "center" });
    doc.moveDown(0.3);
    doc
      .fontSize(11)
      .fillColor("#555555")
      .text(
        "Thirty topic lectures. Online questions are freshly generated for each attempt.",
        { align: "center" },
      );
    doc.fillColor("black");
    doc.moveDown(2);
    doc.font("Times-Bold").fontSize(16).text("Topics Covered");
    doc.moveDown(0.5);
    doc.font("Times-Roman").fontSize(12);
    for (const t of topics) {
      doc.text(`${t.slug}  ${t.title}`, { indent: 12 });
      doc.moveDown(0.2);
    }

    // Lectures
    for (const t of topics) {
      const lec = lectureByTopic.get(t.id);
      if (!lec) continue;
      doc.addPage();
      doc.font("Times-Bold").fontSize(18).text(`Topic ${t.slug}: ${t.title}`);
      doc.moveDown(0.6);
      doc.font("Times-Roman").fontSize(11.5);
      for (const para of mdToPlain(lec.body).split(/\n{2,}/)) {
        doc.text(para.replace(/\n/g, " "), { align: "justify" });
        doc.moveDown(0.6);
      }
    }

    // Online questions are intentionally omitted: seeded prompts must never be
    // distributed as learner-visible material.
    doc.addPage();
    doc.font("Times-Bold").fontSize(18).text("Online Practice and Assessments");
    doc.moveDown(0.6);
    doc.font("Times-Roman").fontSize(11.5);
    doc.text(
      "Practice, graded assignments, and diagnostic assessments are available online. Each question is generated freshly for its attempt, so question samplers are intentionally omitted from this download.",
      { align: "justify" },
    );

    doc
      .moveDown(1.5)
      .fontSize(10)
      .fillColor("#555555")
      .text(
        "Answers, AI tutoring, adaptive practice, and graded assignments are available in the online Basic Tenets of Psychoanalysis course.",
      );

    doc.end();
  } catch (err) {
    logger.error({ err }, "Course PDF error");
    if (!res.headersSent) {
      res.status(500).json({ error: "Failed to generate course PDF" });
    } else {
      res.end();
    }
  }
});

export default router;
