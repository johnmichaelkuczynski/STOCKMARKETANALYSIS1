import { z } from 'zod';

const text = z.string().min(1).regex(/\S/);
const item = z.object({
  prompt: text, options: z.array(text).min(2), modelAnswer: text,
  skillArea: z.enum(['analysis','inference','evaluation','deduction','induction']).optional(),
});
const phases = <T extends z.ZodTypeAny>(value: T) => z.object({
  before: value, third: value, twothirds: value, after: value,
});
const specs = phases(z.object({ level: text, topicFocus: text }));
const lesson = z.object({slug: text, title: text, blurb: text, body: text});

// Server-only source format. The public catalog is a separate allowlist.
export const CourseFile = z.object({
  title: text, subject: text, version: text.default('1'), summary: text,
  description: text.optional(), takeaway: text.optional(),
  topics: z.array(lesson.extend({
    bodyMedium: text, bodyLong: text, distractor: text,
    focus: z.array(text).min(1).optional(),
  })).min(1).max(900),
  primers: z.array(lesson.extend({lectureTitle: text})).length(2),
  assignments: z.array(z.object({
    kind: z.enum(['homework','test','final']), title: text, instructions: text,
    problems: z.array(z.object({
      topicSlug: text, prompt: text, correctAnswer: text, explanation: text, hint: text,
    })).min(1),
  })).min(1),
  diagnostics: z.object({
    labels: phases(text), subjectSpecs: specs, generalSpecs: specs,
    subjectItems: phases(z.array(item).min(1)), generalItems: z.array(item).min(1),
    subjectInstructions: text, blurb: text, thirdCallout: text, twothirdsCallout: text,
    scanText: text, equivalence: z.object({prompt: text, correctAnswer: text, userAnswer: text}),
  }),
  teaching: z.object({
    starterExamples: text, lectureSubject: text, concept: text, advisory: text, grading: text,
    expertise: text, tutor: text, finalFocus: text,
  }),
}).superRefine((course, ctx) => {
  const topics = new Set(course.topics.map(t => t.slug));
  if (new Set([...course.topics, ...course.primers].map(t=>t.slug)).size !== course.topics.length + course.primers.length)
    ctx.addIssue({code:'custom', message:'Duplicate topic or primer slug'});
  for (const a of course.assignments) for (const p of a.problems) {
    if (!topics.has(p.topicSlug)) ctx.addIssue({code:'custom', message:`Unknown topic in ${a.title}`});
  }
});
