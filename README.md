# Basic Tenets of Psychoanalysis

A formal, rigorous, self-paced course for adult learners entering psychoanalytic theory, history, technique, and debates about evidence.

## Curriculum

The curriculum contains exactly thirty course topics:

1. The unconscious: most of the mind is hidden from the mind
2. Psychic determinism: nothing mental is accidental
3. Repression: the mind actively keeps knowledge from itself
4. Drives: wish, want, and the engine of mental life
5. The pleasure principle and the reality principle
6. Id, ego, superego: the structural model
7. Conscious, preconscious, unconscious: the topographic model
8. Infantile sexuality and the stages of development
9. The Oedipus complex and the formation of conscience
10. Fixation and regression
11. Defense mechanisms: denial, projection, reaction formation, sublimation, rationalization
12. Symptom formation: the symptom as compromise
13. Dreams as wish fulfillment: manifest content and latent content
14. Dream work: condensation, displacement, symbolization, secondary revision
15. Parapraxes: slips, errors, and forgetting as evidence
16. Free association and the fundamental rule
17. Transference: the past replayed on the analyst
18. Countertransference
19. Resistance and working through
20. Interpretation and insight as the mechanism of cure
21. Anxiety: signal anxiety and its sources
22. Narcissism and object relations
23. Mourning, melancholia, and identification
24. Ambivalence and the conflict of opposed wishes
25. The death drive and repetition compulsion
26. Civilization and the cost of instinctual renunciation
27. The unconscious in everyday life: jokes, art, and religion
28. Post-Freudian revisions: Jung, Adler, Klein, Lacan
29. The scientific status of psychoanalysis: evidence, testability, critique
30. Psychoanalysis and the modern mind sciences

Each lecture is available at Short, Medium, and Long depth. The treatment is historically informed and conceptually exacting: it distinguishes observation from interpretation, clinical pattern from metapsychological hypothesis, and therapeutic outcome from evidence for a proposed mechanism.

## Learning and assessment

- Section-scoped AI tutoring grounded in the lecture being read
- Adaptive practice by topic and persistent difficulty
- Two homework sets, a timed course test, and a cumulative final
- Concrete, multi-sentence case analysis rather than definition recall
- Subject and General Reasoning diagnostics in multiple formats, lengths, and phases
- Semantic grading with per-problem rationale
- Static and diachronic keystroke-pattern AI-authorship screening
- Public PDF and TXT course readers with no account required
- Analytics for assignment performance and topic mastery

All freeform answer and tutor inputs retain the existing math keyboard. Routes, public access, API data shapes, grading mechanics, and diagnostic mechanics remain unchanged.

## Technical architecture

- Contract-first Express API with OpenAPI-generated Zod validators and React Query hooks
- PostgreSQL and Drizzle for curriculum, attempts, practice, diagnostics, and analytics
- Server-Sent Events and model-backed tutoring/generation
- Transactional curriculum reseeding through a versioned `seed_meta` marker
- GPTZero-backed static detection with non-blocking fallbacks, plus keystroke-trace analysis

The seed contains thirty curriculum topics plus two diagnostic-primer records. The system diagnostic verifies the fixed thirty-topic curriculum count.

## Run locally

```bash
pnpm install
pnpm run typecheck
pnpm --filter @workspace/api-server run dev
pnpm --filter @workspace/qr-course run dev
```

The course and API require the environment variables documented in `replit.md`. Secrets are never committed to the repository.