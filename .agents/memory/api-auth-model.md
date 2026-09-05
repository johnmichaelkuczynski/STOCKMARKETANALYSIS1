---
name: App access model
description: Owner mandate for staged anonymous, Google-authenticated, and paid course access.
---

# App access model

Keep the landing page, course, and downloads publicly browsable. Keep separate login and payment buttons permanently visible. Allow five anonymous AI generations, then require Google sign-in through Clerk. Signed-in users receive ten additional AI generations, then require an active or trialing Stripe subscription.

**Why:** On 2026-09-05, the owner explicitly required optional login and payment controls to remain visible while enforcement occurs only after each complimentary AI-token allowance is exhausted.

**How to apply:** Enforce AI usage and paid entitlement on the server, not only in dialogs. Count direct, user-triggered AI generation such as tutor replies, generated practice, lecture rewrites, and AI-written grading feedback. Never count browsing, lecture opens, assignment starts, ordinary navigation, or deterministic multiple-choice grading.
