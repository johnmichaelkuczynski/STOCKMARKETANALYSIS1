import { listCourses, setBaseUrl, type CourseListing } from '@workspace/api-client-react';

const root = import.meta.env.BASE_URL.replace(/\/$/, '');
export function coursePath(id: string) {
  return id === 'course-01' ? root : `${root}/learn/${id}`;
}

// Resolve before importing App: existing navigation and query caches are
// scoped to one course per document. Bookmarks and concurrent tabs stay independent.
export let courses: CourseListing[];
export let course: CourseListing;
export let courseApi: string;
export async function loadCourses() {
  courses = await listCourses({ cache: 'no-store' });
  const path = location.pathname.slice(root.length);
  const id = path.startsWith('/learn/') ? path.split('/')[2] : 'course-01';
  const selected = courses.find(c => c.id === id);
  if (!selected) throw new Error('Course not found');
  course = selected;
  const prefix = id === 'course-01' ? '' : `/api/courses/${id}`;
  setBaseUrl(prefix);
  courseApi = `${prefix}/api`;
  document.title = `${course.title} — AI-Powered Course`;
}
