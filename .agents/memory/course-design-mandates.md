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
ALL questions must pose a specific concrete scenario. The entire graded certification
uses a course-wide distribution of 60% multiple choice, 30% exactly-one-sentence
answers, 8% one-to-three-sentence answers, and 2% one-paragraph answers of five to
seven sentences. The course should be presented as taking 4–6 hours. Never add
one-word/single-term answers, bare yes/no, definitions, or abstract recitation.
Each graded question must be saved in full and return an explicit percentage as soon as
the student submits that answer; do not defer all grading to the end or substitute a
qualitative label for the numerical grade.
Multiple-choice correct positions must not cluster in A: balance seeded graded items
evenly across A–D and unbiasedly shuffle generated practice options. Every stored
correct answer must exactly match one and only one of the four displayed options.

**Why:** The owner explicitly superseded the earlier nine-question, one-day format with
this mixed response distribution and 4–6 hour duration.
**How to apply:** Use a 50-question graded pool when exact percentages are required:
30 multiple choice, 15 one-sentence, 4 one-to-three-sentence, and 1 five-to-seven-
sentence paragraph. For smaller generated sets, use the closest whole-number mix over
time. Grade semantic understanding fairly while enforcing the displayed length.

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
