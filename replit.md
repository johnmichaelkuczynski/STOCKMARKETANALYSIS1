# Basic Tenets of Psychoanalysis

**A formal, rigorous course in foundational psychoanalytic theory, technique, historical development, and scientific debate for adult researchers, professionals, and advanced students.**

## Product

- Thirty curriculum topics, exactly matching this sequence: **The unconscious: most of the mind is hidden from the mind; Psychic determinism: nothing mental is accidental; Repression: the mind actively keeps knowledge from itself; Drives: wish, want, and the engine of mental life; The pleasure principle and the reality principle; Id, ego, superego: the structural model; Conscious, preconscious, unconscious: the topographic model; Infantile sexuality and the stages of development; The Oedipus complex and the formation of conscience; Fixation and regression; Defense mechanisms: denial, projection, reaction formation, sublimation, rationalization; Symptom formation: the symptom as compromise; Dreams as wish fulfillment: manifest content and latent content; Dream work: condensation, displacement, symbolization, secondary revision; Parapraxes: slips, errors, and forgetting as evidence; Free association and the fundamental rule; Transference: the past replayed on the analyst; Countertransference; Resistance and working through; Interpretation and insight as the mechanism of cure; Anxiety: signal anxiety and its sources; Narcissism and object relations; Mourning, melancholia, and identification; Ambivalence and the conflict of opposed wishes; The death drive and repetition compulsion; Civilization and the cost of instinctual renunciation; The unconscious in everyday life: jokes, art, and religion; Post-Freudian revisions: Jung, Adler, Klein, Lacan; The scientific status of psychoanalysis: evidence, testability, critique; Psychoanalysis and the modern mind sciences**
- Short, Medium, and Long versions of every curriculum lecture
- Section-scoped AI tutor and generated starter questions grounded in the current lecture
- Adaptive topic practice, two homework sets, a timed course test, and a cumulative final
- Subject and General Reasoning diagnostics in multiple-choice, hybrid, and written formats at four course phases
- Semantic grading, static AI detection, and diachronic keystroke-pattern detection
- Public course access and PDF/TXT downloads without login
- Analytics for assignment results, topic mastery, and recent activity

All assessment content uses concrete, tasteful clinical, developmental, research, or everyday cases. Questions require multi-sentence reasoning from observation to a bounded formulation, not definitions or unsupported labels. Course materials distinguish observation from interpretation, clinical formulations from metapsychological hypotheses, and efficacy evidence from mechanism evidence.

The two reasoning primers are stored as auxiliary topic records at positions 900 and 901. The formal curriculum itself has exactly thirty topics; the backend system diagnostic checks that fixed count.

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
- Seeded curriculum and assignments: `artifacts/api-server/src/lib/seed.ts`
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
- Seed version `2026-08-25-basic-tenets-psychoanalysis-v2` transactionally replaces stale curriculum and diagnostic rows.
- Model prompts require case-based reasoning and explicit evidential limits. They must not diagnose real people or use graphic/sensational examples.
- GPTZero failure does not block grading; static fallback and diachronic scoring remain available.

## Invariants

- Preserve public access, mechanics, grading, diagnostics, analytics, and data shapes when changing content.
- Math keyboards remain on every freeform answer and tutor input. Math-keyboard insertions count as genuine keystrokes.
- The “Topics Covered in This Course” rail remains compact and unnumbered, with PDF and TXT download controls beneath it.
- Do not change frontend or video files as part of backend curriculum maintenance unless explicitly requested.