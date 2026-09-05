---
name: App access model
description: Owner mandate for staged anonymous, Google-authenticated, and paid course access.
---

# App access model

Keep the landing page and course downloads public. Allow five meaningful anonymous actions, then require Google sign-in through Clerk. Signed-in users receive ten additional meaningful actions, then require an active or trialing Stripe subscription.

**Why:** On 2026-09-05, the owner explicitly superseded the previous fully public access rule with staged access and a live Stripe paywall.

**How to apply:** Enforce counted actions and paid entitlement on the server, not only in dialogs. Count lecture opens, tutor messages, practice starts/answers, answer grading, and graded-assignment starts. Preserve public landing and PDF/TXT access.
