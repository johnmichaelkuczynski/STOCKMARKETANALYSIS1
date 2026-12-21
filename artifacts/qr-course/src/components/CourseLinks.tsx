import { course, courses, coursePath } from '@/lib/course';

export function CourseLinks({ dashboard = false }: { dashboard?: boolean }) {
  return (
    <nav aria-label="Courses" className={`grid gap-2 ${dashboard ? '' : 'grid-cols-2 md:grid-cols-1'}`}>
      {courses.map(entry => {
        const active = entry.id === course.id;
        return (
          <a
            key={entry.id}
            href={`${coursePath(entry.id)}/${dashboard ? 'dashboard' : ''}`}
            aria-current={active ? 'page' : undefined}
            className={`rounded-lg border px-4 py-3 transition-colors ${active
              ? 'bg-primary border-primary text-primary-foreground'
              : 'bg-card border-border text-primary hover:border-primary hover:bg-secondary'}`}
          >
            <span className="block font-serif font-bold text-lg">Course {Number(entry.id.slice(7))}</span>
            <span className="block text-sm leading-snug mt-1">{entry.subject}</span>
          </a>
        );
      })}
    </nav>
  );
}
