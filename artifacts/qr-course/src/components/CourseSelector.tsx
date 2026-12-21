import { ChevronDown } from 'lucide-react';
import { course, courses, coursePath } from '@/lib/course';

export function CourseSelector({dashboard = false}: {dashboard?: boolean}) {
  return (
    <span className="relative inline-flex items-center gap-1 rounded focus-within:ring-2 focus-within:ring-ring">
      {course.title}<ChevronDown aria-hidden="true" className="size-4 shrink-0" />
      <select
        aria-label="Select course"
        className="absolute inset-0 w-full h-full cursor-pointer opacity-0 text-base"
        value={course.id}
        onChange={e => window.location.assign(`${coursePath(e.target.value)}/${dashboard ? 'dashboard' : ''}`)}
      >
        {courses.map(c => <option key={c.id} value={c.id}>{c.title}: {c.subject}</option>)}
      </select>
    </span>
  );
}
