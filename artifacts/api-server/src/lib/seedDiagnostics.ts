import { sql } from "drizzle-orm";
import {
  db,
  diagnosticAssessmentsTable,
  diagnosticItemsTable,
} from "@workspace/db";
import { logger } from "./logger";
import { diagnosticSeed } from "./diagnosticContent";

// Rotate an options array by a random offset so the (originally-first) correct
// option lands at a random index, returning the new array plus the new correct
// index. This keeps authoring simple (write the correct option first) while
// avoiding both an "always A" pattern and any deterministic coupling between an
// item's public `position` and its hidden correct index.
function rotateOptions(options: string[]): {
  options: string[];
  correctIndex: number;
} {
  const n = options.length;
  const off = Math.floor(Math.random() * n);
  const rotated = new Array<string>(n);
  for (let k = 0; k < n; k++) {
    rotated[(k + off) % n] = options[k]!;
  }
  return { options: rotated, correctIndex: off };
}

// Archive the previous course as a unit. Attempts and their responses retain
// their original assessment IDs, item keys and labels.
export async function seedDiagnosticsIfEmpty(): Promise<void> {
  const DIAGNOSTIC_SEED = diagnosticSeed();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(824922)`);
    const current = await tx
      .select()
      .from(diagnosticAssessmentsTable)
      .where(sql`position >= 0`);
    if (
      current.length === DIAGNOSTIC_SEED.length &&
      current.every((row) => DIAGNOSTIC_SEED[row.position]?.title === row.title)
    )
      return;
    if (current.length)
      await tx
        .update(diagnosticAssessmentsTable)
        .set({ position: sql`-id` })
        .where(sql`position >= 0`);
    let itemTotal = 0;
    for (let i = 0; i < DIAGNOSTIC_SEED.length; i++) {
      const a = DIAGNOSTIC_SEED[i]!;
      const [inserted] = await tx
        .insert(diagnosticAssessmentsTable)
        .values({
          instrument: a.instrument,
          phase: a.phase,
          format: a.format,
          title: a.title,
          subtitle: a.subtitle,
          instructions: a.instructions,
          position: i,
        })
        .returning();
      if (!inserted) throw new Error(`Failed to insert assessment ${a.title}`);

      let pos = 0;
      for (const item of a.items) {
        const { options, correctIndex } = rotateOptions(item.options);
        await tx.insert(diagnosticItemsTable).values({
          assessmentId: inserted.id,
          position: pos,
          // Every diagnostic item is option-based with one keyed-correct answer;
          // the assessment's `format` decides how it is presented and answered.
          type: "mcq",
          prompt: item.prompt,
          payload: { options },
          scoring: {
            correctIndex,
            modelAnswer: item.modelAnswer,
            ...(item.skillArea ? { skillArea: item.skillArea } : {}),
          },
        });
        pos += 1;
        itemTotal += 1;
      }
    }
    logger.info(
      { assessments: DIAGNOSTIC_SEED.length, items: itemTotal },
      "Diagnostic seed complete",
    );
  });
}
