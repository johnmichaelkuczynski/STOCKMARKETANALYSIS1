---
name: Course database selection
description: Protect the psychoanalysis database from cross-product NEON_DATABASE_URL collisions.
---

# Use the course-owned database

Prefer `DATABASE_URL` for this app. Treat `NEON_DATABASE_URL` only as a fallback when `DATABASE_URL` is absent.

**Why:** On 2026-09-06, `DATABASE_URL` contained the intact psychoanalysis course (32 topics), while `NEON_DATABASE_URL` had been reassigned to a different product containing six IQ-reasoning topics. Preferring the latter caused startup to refuse an unsafe seed. Neither database should be overwritten to resolve a connection mix-up.

**How to apply:** Before changing database precedence, compare only non-sensitive content identity (course marker, topic count, and content version). Never seed a non-empty database lacking the psychoanalysis marker, and never use forced Drizzle push against legacy data. Startup compatibility work must remain additive and non-destructive.
