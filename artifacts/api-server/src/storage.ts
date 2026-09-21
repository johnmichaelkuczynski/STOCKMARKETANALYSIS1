import {
  db,
  usersTable,
  visitsTable,
  uniqueVisitorsTable,
  type User,
} from "@workspace/db";
import { desc, eq, gte, sql } from "drizzle-orm";

export const storage = {
  // External Neon databases can contain an earlier version of this app's
  // schema. Keep legacy columns intact and add only the current runtime
  // columns/tables so connecting an existing database never destroys data.
  async ensureCurrentSchemaCompatibility(): Promise<void> {
    await db.execute(sql`
      alter table problems
        add column if not exists response_type text not null default 'essay',
        add column if not exists options jsonb
    `);
    await db.execute(sql`
      alter table practice_problems
        add column if not exists response_type text not null default 'short_answer',
        add column if not exists options jsonb
    `);
    await db.execute(sql`
      create table if not exists usage_identities (
        subject text primary key,
        kind text not null,
        created_at timestamptz not null default now()
      )
    `);
    await db.execute(sql`
      create table if not exists usage_events (
        id integer generated always as identity primary key,
        subject text not null,
        action text not null,
        request_key text not null,
        created_at timestamptz not null default now()
      )
    `);
    await db.execute(sql`
      create unique index if not exists usage_events_request_key_unique
        on usage_events (request_key)
    `);
    await db.execute(sql`
      create table if not exists entitlements (
        clerk_user_id text primary key,
        stripe_customer_id text,
        stripe_subscription_id text,
        status text not null default 'inactive',
        updated_at timestamptz not null default now()
      )
    `);
    await db.execute(sql`
      create table if not exists stripe_events (
        event_id text primary key,
        processed_at timestamptz not null default now()
      )
    `);
    await db.execute(sql`
      create table if not exists course_certificates (
        serial text primary key,
        clerk_user_id text not null unique,
        learner_name text not null,
        course_name text not null,
        grade_percent double precision not null,
        issued_at timestamptz not null default now()
      )
    `);
  },

  async getUserById(id: number): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, id));
    return user;
  },

  async getUserByGoogleId(googleId: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.googleId, googleId));
    return user;
  },

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.email, email));
    return user;
  },

  async createUserWithGoogle(data: {
    username: string;
    googleId: string;
    email: string | null;
    displayName: string | null;
  }): Promise<User> {
    const [user] = await db.insert(usersTable).values(data).returning();
    return user!;
  },

  async updateUserGoogle(
    id: number,
    data: { googleId?: string; displayName?: string | null },
  ): Promise<User> {
    const [user] = await db
      .update(usersTable)
      .set(data)
      .where(eq(usersTable.id, id))
      .returning();
    return user!;
  },

  async recordVisit(userId: number, email: string | null): Promise<void> {
    await db.insert(visitsTable).values({ userId, email });
  },

  async getVisits(limit: number) {
    return db
      .select()
      .from(visitsTable)
      .orderBy(desc(visitsTable.visitedAt))
      .limit(limit);
  },

  async getVisitTimestampsSince(since: Date | null): Promise<Date[]> {
    const rows = since
      ? await db
          .select({ visitedAt: visitsTable.visitedAt })
          .from(visitsTable)
          .where(gte(visitsTable.visitedAt, since))
      : await db.select({ visitedAt: visitsTable.visitedAt }).from(visitsTable);
    return rows.map((r) => r.visitedAt);
  },

  // Idempotent provisioning so fresh databases work without a manual step
  // (drizzle push requires a TTY in this environment).
  async ensureUniqueVisitorsTable(): Promise<void> {
    await db.execute(sql`
      create table if not exists unique_visitors (
        id serial primary key,
        visitor_id text not null unique,
        first_seen_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        hits integer not null default 1
      )
    `);
    await db.execute(sql`
      alter table unique_visitors
        add column if not exists ai_tokens integer not null default 0
    `);
  },

  // Graded questions are generated per attempt.  Provision these tables using
  // idempotent SQL because interactive drizzle migrations are unavailable in
  // the hosted runtime.  This runs before the server begins accepting routes.
  async ensureAssignmentQuestionTables(): Promise<void> {
    await db.execute(sql`
      create table if not exists attempt_problem_snapshots (
        id serial primary key,
        attempt_id integer not null references attempts(id) on delete cascade,
        problem_id integer not null references problems(id),
        assignment_id integer references assignments(id) on delete cascade,
        topic_id integer references topics(id),
        purpose text not null default 'assignment',
        position integer not null,
        prompt text not null,
        response_type text not null,
        options jsonb,
        correct_answer text not null,
        explanation text not null,
        hint text,
        semantic_fingerprint text not null,
        created_at timestamptz not null default now(),
        unique (attempt_id, problem_id)
      )
    `);
    await db.execute(sql`
      create table if not exists fresh_question_history (
        id serial primary key,
        assignment_id integer not null references assignments(id) on delete cascade,
        topic_id integer not null references topics(id),
        response_type text not null,
        semantic_fingerprint text not null,
        prompt text not null,
        prompt_key text generated always as (
          md5(lower(regexp_replace(btrim(normalize(prompt, NFKC)), '[[:space:]]+', ' ', 'g')))
        ) stored,
        created_at timestamptz not null default now()
      )
    `);
    // Existing databases were initially provisioned for assignment-only
    // history. Make the shared novelty corpus usable by practice, starters,
    // and diagnostics without requiring an interactive migration. This must
    // follow CREATE TABLE so a fresh database never attempts to ALTER a table
    // that does not yet exist.
    await db.execute(sql`
      alter table fresh_question_history
        alter column assignment_id drop not null,
        alter column topic_id drop not null,
        add column if not exists purpose text not null default 'assignment'
    `);
    // Add the reservation atomically while blocking concurrent history writes.
    // Once installed, later startups take the lock briefly but never remove the
    // column or unique index, so rolling replicas always retain protection.
    await db.transaction(async (tx) => {
      await tx.execute(sql`lock table fresh_question_history in access exclusive mode`);
      await tx.execute(sql`
        delete from fresh_question_history newer
        using fresh_question_history older
        where newer.id > older.id
          and md5(lower(regexp_replace(btrim(normalize(newer.prompt, NFKC)), '[[:space:]]+', ' ', 'g'))) =
              md5(lower(regexp_replace(btrim(normalize(older.prompt, NFKC)), '[[:space:]]+', ' ', 'g')))
      `);
      await tx.execute(sql`
        alter table fresh_question_history
          add column if not exists prompt_key text generated always as (
            md5(lower(regexp_replace(btrim(normalize(prompt, NFKC)), '[[:space:]]+', ' ', 'g')))
          ) stored
      `);
      await tx.execute(sql`
        create unique index if not exists fresh_question_history_prompt_key_unique
          on fresh_question_history (prompt_key)
      `);
    });
    await db.execute(sql`
      create index if not exists attempt_problem_snapshots_attempt_position_idx
        on attempt_problem_snapshots (attempt_id, position)
    `);
    await db.execute(sql`
      create index if not exists fresh_question_history_recent_idx
        on fresh_question_history (created_at desc)
    `);
  },

  // --- Anonymous AI usage metering (free preview before forced login) ---
  // Atomically reserve an allowance BEFORE any AI work: the update only
  // succeeds while the visitor is under the limit, so concurrent requests
  // cannot all slip past the check, and unregistered/forged visitor ids
  // (no row) are rejected outright.
  async reserveAnonAiTokens(
    visitorId: string,
    reserve: number,
    limit: number,
  ): Promise<boolean> {
    const r = await db.execute(
      sql`update unique_visitors
          set ai_tokens = ai_tokens + ${reserve}
          where visitor_id = ${visitorId} and ai_tokens < ${limit}
          returning ai_tokens`,
    );
    return r.rows.length > 0;
  },

  // Reconcile the reservation with the actual generated size (delta may be
  // negative when the response was smaller than the reservation).
  async adjustAnonAiTokens(visitorId: string, delta: number): Promise<void> {
    await db.execute(
      sql`update unique_visitors
          set ai_tokens = greatest(0, ai_tokens + ${delta})
          where visitor_id = ${visitorId}`,
    );
  },

  // Register a brand-new visitor id (server-generated only).
  async createUniqueVisitor(visitorId: string): Promise<void> {
    await db
      .insert(uniqueVisitorsTable)
      .values({ visitorId })
      .onConflictDoNothing();
  },

  // Update an existing visitor. Never inserts, so a caller replaying
  // arbitrary cookie values cannot inflate the unique count.
  async touchUniqueVisitor(visitorId: string): Promise<boolean> {
    const rows = await db
      .update(uniqueVisitorsTable)
      .set({
        lastSeenAt: sql`now()`,
        hits: sql`${uniqueVisitorsTable.hits} + 1`,
      })
      .where(eq(uniqueVisitorsTable.visitorId, visitorId))
      .returning({ id: uniqueVisitorsTable.id });
    return rows.length > 0;
  },

  async countUniqueVisitors(): Promise<{
    allTime: number;
    last24Hours: number;
    lastWeek: number;
    lastMonth: number;
    lastYear: number;
  }> {
    const [row] = (
      await db.execute(sql`
        select
          count(*)::int as all_time,
          count(*) filter (where last_seen_at >= now() - interval '1 day')::int as last_24_hours,
          count(*) filter (where last_seen_at >= now() - interval '7 days')::int as last_week,
          count(*) filter (where last_seen_at >= now() - interval '30 days')::int as last_month,
          count(*) filter (where last_seen_at >= now() - interval '365 days')::int as last_year
        from unique_visitors
      `)
    ).rows as Array<{
      all_time: number;
      last_24_hours: number;
      last_week: number;
      last_month: number;
      last_year: number;
    }>;
    return {
      allTime: Number(row?.all_time ?? 0),
      last24Hours: Number(row?.last_24_hours ?? 0),
      lastWeek: Number(row?.last_week ?? 0),
      lastMonth: Number(row?.last_month ?? 0),
      lastYear: Number(row?.last_year ?? 0),
    };
  },
};
