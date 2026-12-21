import { eq, inArray, sql } from "drizzle-orm";
import {
  assignmentsTable,
  db,
  lecturesTable,
  problemsTable,
  seedMetaTable,
  topicsTable,
} from "@workspace/db";
import { logger } from "./logger";

import { course } from './courseFiles';

async function writeCourseContent(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
): Promise<void> {
  const {topics: COURSE_TOPICS, assignments: ASSIGNMENTS} = course();
  const current = await tx.select().from(topicsTable);
  const activeTopicSlugs = COURSE_TOPICS.map((topic) => topic.slug);
  const existingBySlug = new Map(current.map((topic) => [topic.slug, topic]));

  if (current.length > 0) {
    const legacyCourse = existingBySlug.has("the-unconscious");
    const alreadyHasMarketCourse = activeTopicSlugs.some((slug) =>
      existingBySlug.has(slug),
    );
    if (!legacyCourse && !alreadyHasMarketCourse) {
      throw new Error(
        "Refusing to replace an unrecognized non-empty course database.",
      );
    }

    if (legacyCourse) {
      const archiveIds = current
        .filter(
          (topic) =>
            topic.weekNumber === 1 && !activeTopicSlugs.includes(topic.slug),
        )
        .map((topic) => topic.id);
      if (archiveIds.length > 0) {
        await tx
          .update(topicsTable)
          .set({ position: 1000, weekNumber: 999 })
          .where(inArray(topicsTable.id, archiveIds));
        for (const old of current.filter(
          (t) =>
            archiveIds.includes(t.id) && t.slug.startsWith("reasoning-primer-"),
        )) {
          await tx
            .update(topicsTable)
            .set({ slug: `archived-${old.id}-${old.slug}` })
            .where(eq(topicsTable.id, old.id));
          existingBySlug.delete(old.slug);
        }
        await tx
          .update(lecturesTable)
          .set({ weekNumber: 999 })
          .where(inArray(lecturesTable.topicId, archiveIds));
        await tx
          .update(assignmentsTable)
          .set({ weekNumber: 999 })
          .where(eq(assignmentsTable.weekNumber, 1));
      }
    }
  }

  const topicIds = new Map<string, number>();
  for (let i = 0; i < COURSE_TOPICS.length; i++) {
    const topic = COURSE_TOPICS[i]!;
    const existing = existingBySlug.get(topic.slug);
    let topicId: number;
    if (existing) {
      topicId = existing.id;
      await tx
        .update(topicsTable)
        .set({
          title: topic.title,
          blurb: topic.blurb,
          weekNumber: 1,
          position: i,
        })
        .where(eq(topicsTable.id, topicId));
      await tx
        .update(lecturesTable)
        .set({
          weekNumber: 1,
          title: topic.title,
          body: topic.body,
          bodyMedium: topic.bodyMedium,
          bodyLong: topic.bodyLong,
        })
        .where(eq(lecturesTable.topicId, topicId));
    } else {
      const [inserted] = await tx
        .insert(topicsTable)
        .values({
          slug: topic.slug,
          title: topic.title,
          blurb: topic.blurb,
          weekNumber: 1,
          position: i,
        })
        .returning();
      if (!inserted) throw new Error(`Failed to insert topic ${topic.slug}`);
      topicId = inserted.id;
      await tx.insert(lecturesTable).values({
        topicId,
        weekNumber: 1,
        title: topic.title,
        body: topic.body,
        bodyMedium: topic.bodyMedium,
        bodyLong: topic.bodyLong,
      });
    }
    topicIds.set(topic.slug, topicId);
  }

  const activeAssignments = await tx
    .select()
    .from(assignmentsTable)
    .where(eq(assignmentsTable.weekNumber, 1));
  if (activeAssignments.length > 0) {
    if (
      activeAssignments.length === ASSIGNMENTS.length &&
      activeAssignments.every((a) => ASSIGNMENTS[a.position]?.title === a.title)
    )
      return;
    throw new Error(
      "Unrecognized active assignments; refusing to mix courses.",
    );
  }

  const tests = ASSIGNMENTS.filter(a=>a.kind==='test').flatMap(a=>a.problems);
  for (let i = 0; i < ASSIGNMENTS.length; i++) {
    const assignment = ASSIGNMENTS[i]!;
    const [inserted] = await tx
      .insert(assignmentsTable)
      .values({
        kind: assignment.kind,
        title: assignment.title,
        weekNumber: 1,
        position: i,
        isTimed: false,
        timeLimitMinutes: null,
        instructions: assignment.instructions,
      })
      .returning();
    if (!inserted) throw new Error(`Failed to insert ${assignment.title}`);
    // Preserve the original mixed-format distribution. These are structural
    // references only; attempts always receive freshly generated questions.
    const bank = assignment.kind === 'final' ? [...tests, ...assignment.problems] : assignment.problems;
    const homework = assignment.kind === "homework";
    const size = homework ? 12 : 13;
    for (let position = 0; position < size; position++) {
      const last = position === size - 1;
      const multiple = position < (homework ? 7 : 8);
      const paragraph = last && assignment.kind === "final";
      const brief =
        !paragraph &&
        (last || (position === 11 && assignment.kind === "final"));
      const problem = paragraph
        ? assignment.problems[0]!
        : bank[position % bank.length]!;
      const topicId = topicIds.get(problem.topicSlug);
      if (!topicId) throw new Error(`Unknown topic slug ${problem.topicSlug}`);
      await tx.insert(problemsTable).values({
        assignmentId: inserted.id,
        topicId,
        position,
        prompt: problem.prompt,
        responseType: multiple
          ? "multiple_choice"
          : paragraph || brief
            ? "essay"
            : "short_answer",
        options: multiple
          ? [
              problem.correctAnswer,
              COURSE_TOPICS.find(t=>t.slug===problem.topicSlug)!.distractor,
            ]
          : null,
        correctAnswer: problem.correctAnswer,
        explanation: problem.explanation,
        hint: problem.hint,
      });
    }
  }
}

export async function seedOptionsCourseIfNeeded(): Promise<void> {
  const {version: OPTIONS_COURSE_VERSION, topics: COURSE_TOPICS, assignments: ASSIGNMENTS} = course();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(824921)`);
    const version = await tx
      .select({ value: seedMetaTable.value })
      .from(seedMetaTable)
      .where(eq(seedMetaTable.key, "content_version"));
    if (version[0]?.value === OPTIONS_COURSE_VERSION) {
      logger.info("Options course content is current; skipping seed");
      return;
    }

    await writeCourseContent(tx);
    await seedOptionsReasoningPrimers(tx);
    await tx
      .insert(seedMetaTable)
      .values({ key: "content_version", value: OPTIONS_COURSE_VERSION })
      .onConflictDoUpdate({
        target: seedMetaTable.key,
        set: { value: OPTIONS_COURSE_VERSION, updatedAt: new Date() },
      });
  });
  logger.info(
    { topics: COURSE_TOPICS.length, assignments: ASSIGNMENTS.length },
    "Options course content seeded without deleting learner history",
  );
}

async function seedOptionsReasoningPrimers(
  tx: Parameters<typeof writeCourseContent>[0],
): Promise<void> {
  const PRIMERS = course().primers;
  for (let index = 0; index < PRIMERS.length; index++) {
    const primer = PRIMERS[index]!;
    const [existing] = await tx
      .select()
      .from(topicsTable)
      .where(eq(topicsTable.slug, primer.slug));
    if (!existing) {
      const [inserted] = await tx
        .insert(topicsTable)
        .values({
          slug: primer.slug,
          title: primer.title,
          weekNumber: 1,
          blurb: primer.blurb,
          position: 900 + index,
        })
        .returning();
      if (!inserted) throw new Error(`Failed to insert primer ${primer.slug}`);
      await tx.insert(lecturesTable).values({
        topicId: inserted.id,
        weekNumber: 1,
        title: primer.lectureTitle,
        body: primer.body,
      });
      continue;
    }

    await tx
      .update(topicsTable)
      .set({
        title: primer.title,
        blurb: primer.blurb,
        weekNumber: 1,
        position: 900 + index,
      })
      .where(eq(topicsTable.id, existing.id));
    await tx
      .update(lecturesTable)
      .set({ weekNumber: 1, title: primer.lectureTitle, body: primer.body })
      .where(eq(lecturesTable.topicId, existing.id));
  }
}
