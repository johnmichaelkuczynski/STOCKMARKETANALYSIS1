---
name: Safe course content updates
description: How to update seeded course reference data without deleting learner attempts, grades, or practice history.
---

# Non-destructive seeded course content

Course content (topics/lectures/assignments/problems) is **data rows** seeded by the API server on startup, not files. So changing the seed file does NOT update databases that already have rows — dev and prod keep the old content.

**Rule:** Startup seeding may populate an empty database, but a content-version mismatch in a non-empty database must never truncate or replace learner-owned records. Preserve the existing database and require a targeted, non-destructive migration for curriculum changes.

**Why:** Course tables are referenced by attempts, answers, snapshots, grades, and practice history. A full reseed on version drift can erase learner work merely because reference copy changed.

**How to apply:** Use stable natural keys such as slugs to update only intended topic, lecture, assignment, or problem rows. Keep IDs referenced by learner data stable. Add new rows with upserts, retire obsolete rows only after checking references, and stamp the content version only after the targeted migration commits.

**Curriculum-size coupling:** the number of topics/units is hardcoded in places beyond the seed — the system diagnostic asserts a minimum topic count, and the course overview route iterates a fixed week list and bounds `weekNumber` validation. When you change how many topics/units the curriculum has, update these in lockstep or the operator diagnostic false-fails and overview leaks phantom units.

**Version drift:** A mismatch is a signal that migration work is needed, not permission to wipe data. Log it clearly and continue serving preserved data until a safe migration is available.

**Domain-string scatter (subject conversions):** changing the course *subject* (e.g. data-analytics → evo-psych) is NOT just a seed edit. The subject name leaks into LLM prompt strings across every route (grading/tutor/practice/course/diagnostics/admin), the reasoning-instrument generator+feedback prompts in `reasoning.ts` (separate from the curriculum seed), AND frontend copy (index.html, Landing/Layout/App/Dashboard/Reasoning). Always grep the whole `api-server/src` + `qr-course/src` tree for the old subject before declaring a conversion done — the seed is the smallest part. Note: reasoning dilemmas are everyday-judgment scenarios, so keep their prompt framing domain-agnostic, not tied to the course subject.
