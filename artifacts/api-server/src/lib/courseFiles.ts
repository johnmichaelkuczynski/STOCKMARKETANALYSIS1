import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { currentCourseId } from '@workspace/db';
import { CourseFile, ListCoursesResponse } from '@workspace/api-zod';
import { logger } from './logger';

// Production runs from the repository root, pnpm development from api-server.
const directory = existsSync('courses/course-01.json') ? resolve('courses') : resolve('../../courses');
const courses = new Map<string, ReturnType<typeof load>>();
function load(id: string) {
  const data = CourseFile.parse(JSON.parse(readFileSync(resolve(directory, `${id}.json`), 'utf8')));
  const fullTitle = `${data.title}: ${data.subject}`;
  const filename = data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || id;
  const problems = (kind: string) => data.assignments.filter(a=>a.kind===kind).flatMap(a=>a.problems);
  const homework = problems('homework');
  const finals = problems('final');
  const exams = [...finals, ...problems('test')];
  const readerSamples = [
    {title: 'Practice Homework (Sampler)', questions: homework.map((q,i) => ({
      label: `Problem ${i + 1} (Topic ${q.topicSlug})`, prompt: q.prompt,
    }))},
    {title: 'Sample Exam Questions', questions: exams.map((q,i) => ({
      label: `Question ${i + 1} (${i < finals.length ? 'Final' : 'Course Test'} — ${fullTitle})`, prompt: q.prompt,
    }))},
  ];
  return { ...data, id, fullTitle, filename, readerSamples };
}

// Only filenames discovered here can select a database. A broken future file
// should not prevent access to a working course or expose any answer keys.
export function discoverCourses() {
  const found = [];
  for (const file of readdirSync(directory).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))) {
    if (!/^course-(?:0[1-9]|[1-9]\d{1,5})\.json$/.test(file)) continue;
    const id = file.slice(0,-5);
    try {
      const entry = courses.get(id) ?? load(id);
      courses.set(id,entry);
      found.push(entry);
    } catch (err) {
      if (id === 'course-01') throw err;
      logger.error({err,file}, 'Invalid course file');
    }
  }
  return found;
}

export function course() {
  const id = currentCourseId();
  const data = courses.get(id) ?? discoverCourses().find(c=>c.id===id);
  if (!data) throw new Error(`Missing ${id}.json`);
  return data;
}

export function catalog() {
  return ListCoursesResponse.parse(discoverCourses().map(c=>({
    id:c.id, title:c.title, subject:c.subject, filename:c.filename,
    description:c.description ?? c.summary, takeaway:c.takeaway ?? c.summary,
    topics:c.topics.map(t=>t.title), lectureSubject:c.teaching.lectureSubject,
    sampleCount:c.readerSamples.reduce((n,s)=>n+s.questions.length,0),
    third:c.diagnostics.labels.third, twothirds:c.diagnostics.labels.twothirds,
    diagnosticBlurb:c.diagnostics.blurb, thirdCallout:c.diagnostics.thirdCallout,
    twothirdsCallout:c.diagnostics.twothirdsCallout,
  })));
}
