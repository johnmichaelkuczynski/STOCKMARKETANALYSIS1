---
name: Course design mandates (Basic Tenets of Psychoanalysis)
description: Non-obvious user mandates about the AI course UX that look removable but are intentional and must be preserved.
---

# Course design mandates

These are explicit user requirements that a future agent might wrongly "clean up"
because they seem unwarranted for a plain-language, no-math course. They are intentional.

## Math keyboard is mandatory everywhere
A symbol palette (`MathKeyboard`) must be present on EVERY freeform input — answer
inputs (practice, practice-assignments, real assignments) AND the AI tutor chat
boxes — even though the course subject is non-technical and "doesn't seem to warrant it."

**Why:** Direct user mandate ("MAKE SURE THE MATH KEYBOARD IS PRESENT, INCLUDING WITH
AI TUTOR, EVEN IF THE SUBJECT-MATTER DOES NOT SEEM TO WARRANT IT").
**How to apply:** Do not remove the keyboard from any input. Math-keyboard insertions
must count as `keystrokeCount` (not bulk-insert) in the keystroke
trace, or legitimate symbol use false-flags the AI-authorship detector.

## Questions must require operational reasoning, never recitation
ALL questions — homeworks, unit test, final, practice assignments, AND the adaptive
topic drill — must pose a specific concrete scenario. Written responses must require
exactly one reasoned sentence; graded coursework must mix those with scenario-based
multiple choice. Never require essays, multi-paragraph responses, one-word/single-term
answers, bare yes/no, definitions, or abstract recitation.

**Why:** The user required the prior 3–7 sentence workload to be reduced by 80% and
explicitly rejected an essay-only course, while preserving operational understanding.
**How to apply:** Any new question-generation prompt must forbid definitions/one-word
answers and demand a concrete case plus either one reasoned sentence or four plausible
scenario-based choices. Do not raise written response length again without an explicit
user request.

## Teach psychoanalysis affirmatively
The entire course teaches psychoanalytic concepts as accurate and operative. Lectures,
assignments, practice, tutoring, and grading must ask students to understand and apply
the concepts—not defend the field, challenge whether it is true, reduce interpretations
to tentative hypotheses, or supply non-psychoanalytic rebuttals. Do not include
scientific-status, testability, critique, neuroscience-comparison, or other apologetic
topics; use substantive psychoanalytic material such as the analytic frame and
psychoanalytic listening instead.

**Why:** The user explicitly rejected recurring debunking, falsifiability, provisional,
and “only a hypothesis” framing as contrary to the purpose of a course in psychoanalysis.
**How to apply:** New content generators and graders should reward correct psychoanalytic
application. Preserve distinctions within psychoanalytic theory, but never add material
whose purpose is to defend, validate, compare, critique, or question psychoanalysis.
