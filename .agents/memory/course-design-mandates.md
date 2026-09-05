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
contains exactly 8 multiple-choice questions and 1 exactly-one-sentence response, with
no essays or paragraphs. Generated assignment practice and adaptive topic practice
are four-option multiple choice so learners can answer in about one minute. Never add
further long responses, one-word/single-term answers, bare yes/no, definitions, or
abstract recitation.
Each graded question must be saved in full and return an explicit percentage as soon as
the student submits that answer; do not defer all grading to the end or substitute a
qualitative label for the numerical grade.
Multiple-choice correct positions must not cluster in A: balance seeded graded items
evenly across A–D and unbiasedly shuffle generated practice options. Every stored
correct answer must exactly match one and only one of the four displayed options.

**Why:** This is a one-day certification. The user rejected hour-long answers and harsh
free-response practice grading while preserving operational understanding.
**How to apply:** New practice generation must use four concise choices. For the single
graded written item, capturing the central psychoanalytic mechanism earns credit even
if a secondary detail is missing; note omissions briefly rather than assigning zero.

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
