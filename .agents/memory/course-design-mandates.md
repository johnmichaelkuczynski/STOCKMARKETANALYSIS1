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
Every learner-visible multiple-choice item must have exactly two or three distinct
options—never four—and its stored correct answer must exactly match one displayed
option. Rotate/shuffle generated options so the correct position does not cluster.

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

## Preserve untimed study and visible proof features
All assignments, tests, and finals are untimed; never enforce or display a course,
assignment, test, or exam deadline. Every lecture must offer a **Bulletin Points**
preset immediately left of **Short**, render that preset as unordered bullets, and link
directly to its related assignments. Keep the live grading proof visible and substantive:
it must write real assignment answers, show actual and expected answers, grading path,
percentage, feedback, saved/grader text matches, and multiple-choice detection bypass.

**Why:** These are explicit owner requirements for a self-paced course whose grading
claims must be independently inspectable in the interface.
**How to apply:** Treat timing, lecture presets/links, and diagnostic evidence as product
requirements rather than optional polish. Future course reseeds and UI refactors must
preserve them.

## Fresh-question novelty must be strict without vetoing the topic itself
Use normalized exact-prompt collision checks globally, including invisible seeded
blueprints. Semantic checks must compare abstract five-field fingerprints only within
the same generation stream (same topic/purpose, exact reasoning assessment, or lecture),
and must explicitly exclude a candidate from its own comparator set. Raw seeded prompts
must not be semantic comparators because they define the required topic and therefore
make legitimate fresh questions appear repetitive. Reasoning formats are alternatives,
so retake history is scoped to the exact assessment rather than pooled across formats.

Selective repair must retain accepted positions. If a model repair returns only some
requested positions, retain every uniquely returned, individually valid replacement
and regenerate only missing, duplicated, invalid, or semantically rejected positions.
Never discard a valid partial repair, expose a partial set, or fall back to seeded text.
Accepted reasoning positions must be frozen rather than re-judged after each repair.
A novelty rejection must identify one comparator and substantial overlap in at least
three of four dimensions (relationships, sequence, decisive evidence, reasoning task);
feed those matched dimensions back into the next repair. A blanket rejection based on
the shared topic, general role, format, or broad inference is invalid.

**Why:** Live generation repeatedly failed closed when judges compared candidates to
themselves or topic-defining seed text, and when one malformed position caused valid
repairs to be discarded. Exact collisions plus stream-scoped structural fingerprints
blocked real repetition while allowing complete fresh sets to finish.
**How to apply:** Require fingerprints labeled structure, relationships, sequence,
decisive evidence, and reasoning task. Names/cosmetic paraphrases never establish
novelty; sharing a psychoanalytic concept alone never establishes duplication.

## Every question must be grounded in its antecedent reading
Every learner-visible prompt, option, key, explanation, model answer, practice item,
reasoning item, and tutor starter must be answerable entirely from the reading that
precedes it plus facts stated inside the question. Before-course reasoning has no prior
reading, so it must state every needed premise inside the case. Do not test recall of
names, laws, rules, principles, stages, mechanisms, or technical labels. Prefer the
underlying idea without its name. If an unfamiliar label is genuinely indispensable,
define it immediately in ordinary language inside the question. Use generic roles
instead of unnecessary personal, organization, or product names.

**Why:** The user explicitly made antecedent-only answerability the overriding question
standard and rejected outside-knowledge and vocabulary-recall questions.
**How to apply:** Supply the actual phase-appropriate lecture text to generators and
acceptance judges. Require complete plain-language MC explanations rather than bare or
label-led options. Tutor records should carry an internal exact support quote and answer
outline; verify the quote deterministically against the lecture before acceptance.
