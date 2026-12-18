# Stock Market Analysis 1: Options and Volatility

One-day intensive based on the supplied course reader. The curriculum consists of two sessions: Option pricing and the Greeks, then Implied vs. realized volatility. Two supplementary reasoning primers follow. Preserve the four homework and three exam samples in downloads. Online attempts use fresh cases grounded in the lectures.

- Short, Medium, and Long versions of every curriculum lecture
- Section-scoped AI tutor and generated starter questions grounded in the current lecture
- Adaptive topic practice, two homework sets, a course test, and a cumulative final
- Subject and General Reasoning diagnostics in multiple-choice, hybrid, and written formats at four course phases
- Semantic grading, static AI detection, and diachronic keystroke-pattern detection
- Public course access and PDF/TXT downloads without login
- Analytics for assignment results, topic mastery, and recent activity

## Commands

```bash
pnpm install
pnpm run typecheck
pnpm run typecheck:libs
pnpm --filter @workspace/api-server run typecheck
pnpm --filter @workspace/db run push
pnpm --filter @workspace/api-spec run codegen
```

Do not run `pnpm dev` at the workspace root. Artifact services are managed by Replit workflows.

## Required environment

- `DATABASE_URL`
- `GPTZERO_API_KEY` for the primary static detector; absence is non-fatal
- `SESSION_SECRET` where session infrastructure requires it
- OpenAI access uses Replit AI Integrations

## Architecture map

- OpenAPI source: `lib/api-spec/openapi.yaml`
- Generated server validators: `lib/api-zod/src/generated/`
- Generated React Query client: `lib/api-client-react/src/generated/`
- Drizzle schema: `lib/db/src/schema/`
- API routes: `artifacts/api-server/src/routes/`
- Seeded curriculum and assignments: `artifacts/api-server/src/lib/stockMarketCourse.ts`
- Diagnostic curriculum: `artifacts/api-server/src/lib/diagnosticContent.ts`
- Retake generation and diagnostic grading: `artifacts/api-server/src/lib/reasoning.ts`
- General grading: `artifacts/api-server/src/lib/grading.ts`
- Detection: `artifacts/api-server/src/lib/detection.ts`
- AI wrapper: `artifacts/api-server/src/lib/ai.ts`

## Architecture decisions

- OpenAPI remains the source of truth. Never hand-edit generated Zod or React Query files.
- Preserve all existing route paths and API data shapes.
- Server handlers validate generated request and response schemas.
- Use `req.log` in handlers and the singleton `logger` elsewhere; never add `console.log` to server code.
- Archive previous courses and their learner history separately. Never clear attempts or responses on version changes.
- Distinguish model sensitivities and historical tendencies from guaranteed outcomes.
- GPTZero failure does not block grading; static fallback and diachronic scoring remain available.

## Invariants

- Preserve public access, mechanics, grading, diagnostics, analytics, and data shapes when changing content.
- Math keyboards remain on every freeform answer and tutor input. Math-keyboard insertions count as genuine keystrokes.
- The “Topics Covered in This Course” rail remains compact and unnumbered, with PDF and TXT download controls beneath it.
- Do not change frontend or video files as part of backend curriculum maintenance unless explicitly requested.