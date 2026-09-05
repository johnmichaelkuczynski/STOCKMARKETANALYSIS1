---
name: External Neon database selection
description: Replit injects DATABASE_URL, so this app explicitly prefers the separate NEON_DATABASE_URL secret for external Neon.
---

# External Neon must use the dedicated secret

In this project `process.env.DATABASE_URL` resolves to host `helium`, db `heliumdb` — a Replit-platform-injected value. There is **no** `.env` or code that sets it.

- A user can add a `DATABASE_URL` *secret* (e.g. an external Neon URL), but the platform-injected `DATABASE_URL` **wins**, so the app keeps using `heliumdb`. The user's external URL is then unreadable from env/shell/sandbox because it's shadowed everywhere.
- `checkDatabase()` may report `provisioned: false` even though the app has a fully working database at `heliumdb` (the skill's provisioning check and the app's actual `DATABASE_URL` are not the same source of truth).
- The app and Drizzle tooling explicitly prefer `NEON_DATABASE_URL`, then fall back to `DATABASE_URL`. This avoids the platform override without removing Replit's database.

**Why:** A user-set `DATABASE_URL` cannot reliably override Replit's injected value, but a separately named secret remains available.
**How to apply:** Put external Neon credentials only in `NEON_DATABASE_URL`; verify source by the non-secret startup diagnostic and host/dbname classification. Never print the URL.

## Resolution + post-switch schema push
Once `NEON_DATABASE_URL` exists, the app uses the external DB. Two follow-on gotchas:

- **Re-run the schema push against the NEW DB.** `pnpm --filter @workspace/db run push` targets whatever `DATABASE_URL` is in the shell. A push done while the OLD platform DB was active does NOT migrate the new external DB. Symptom: boot logs show `Seed failed … column "body_*_examples" of relation "lectures" does not exist` while `/api/course/overview` still returns correct content (old rows survive via base `body`/`body_medium`/`body_long` columns; the failing reseed transaction rolls back so the version stamp never commits → it retries every boot). Fix: run `push` again now that the shell `DATABASE_URL` points at the external DB, then restart. Healthy boot reads `Seed: course content present and current, skipping`.
- **Stale log files mislead.** `/tmp/logs/*api-server*` keeps pre-fix boots; always `refresh_all_logs` and read the newest file before concluding the DB is broken.

For an older copy of this course database, startup compatibility provisioning is additive:
preserve legacy question columns, add current `response_type`/`options` columns, and create
missing snapshot, freshness-history, usage-metering, entitlement, and Stripe-event tables.
Do not use a forced Drizzle push because it may interpret legacy columns as destructive renames.
