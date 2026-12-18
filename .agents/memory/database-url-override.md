---
name: Course database selection
description: Keep the stock market clone separate from the source app's database.
---

# Use the course-owned database

The user reported on 2026-12-18 that they replaced the inherited Neon setting because it belonged to the app this stock market course was cloned from. The old database identity assumptions do not apply to the clone.

**Why:** The source app's learner data must stay separate. A changed setting alone does not establish the active database's identity.

**How to apply:** Verify the intended target read-only before switching connections or running startup initialization. Never overwrite another course's data or force a schema push.
