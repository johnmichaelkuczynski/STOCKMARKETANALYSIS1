import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

const connectionString =
  process.env.DATABASE_URL?.trim() ||
  process.env.NEON_DATABASE_URL?.trim();

if (!connectionString) {
  throw new Error(
    "DATABASE_URL or NEON_DATABASE_URL must be set.",
  );
}

export const databaseConnectionSource = process.env.DATABASE_URL?.trim()
  ? "DATABASE_URL"
  : "NEON_DATABASE_URL";

// Enable SSL for managed providers (Neon, Render, Supabase, etc.).
// Local URLs (localhost / 127.0.0.1) keep SSL off.
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
const sslDisabled = process.env.DATABASE_SSL === "false";
const useSsl = !isLocal && !sslDisabled;

const settings = {
  connectionString,
  ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
};
export const pool = new Pool(settings);
const primary = drizzle(pool, { schema });
const scope = new AsyncLocalStorage<{ id: string; client: typeof primary }>();
export const currentCourseId = () => scope.getStore()?.id ?? "course-01";

// Keep Course 1 on its original pool. Never SET search_path on a shared
// connection: concurrent requests (including streaming AI work) can overlap.
export function makeCourseScope(id: string, namespace: string) {
  if (!/^sma_course_[0-9]+$/.test(namespace)) throw new Error("Invalid course schema");
  const scoped = new Pool({
    ...settings, max: 3, options: `-c search_path=${namespace},public`,
    async onConnect(connection) {
      const result = await connection.query('select current_schema() as name');
      if (result.rows[0]?.name !== namespace) throw new Error('Course schema unavailable');
    },
  });
  const client = drizzle(scoped, {schema});
  return <T>(run: () => T) => scope.run({ id, client }, run);
}

export const db = new Proxy(primary, {
  get(target, key) {
    const client = scope.getStore()?.client ?? target;
    const value = Reflect.get(client, key);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export * from "./schema";
