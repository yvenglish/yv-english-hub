import { getCourse } from './courses.js';

export const isTaskReviewed = task => ['reviewed', 'corrected'].includes(task?.status) && Boolean(task.feedback);
export const taskReviewVersion = task => task.reviewRevision || task.reviewedAt || 'legacy';
export const taskReviewUnread = (task, ...seenMaps) => isTaskReviewed(task) && !seenMaps.some(seen => seen?.[task.id] === taskReviewVersion(task));
export const taskReviewLink = task => `/progress?${new URLSearchParams({ review: task.id, course: getCourse(task) })}`;

export function taskReviewLoginDestination(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/';
  try {
    const url = new URL(value, 'https://hub.invalid');
    return url.origin === 'https://hub.invalid' && url.pathname === '/progress' ? url.pathname + url.search : '/';
  } catch { return '/'; }
}

export function taskReviewsForStudent(items, studentId, courses, course) {
  return items.filter(item => item.studentId === studentId && isTaskReviewed(item) && courses.includes(getCourse(item)) && (!course || getCourse(item) === course))
    .sort((a, b) => String(b.reviewedAt || '').localeCompare(String(a.reviewedAt || '')) || a.id.localeCompare(b.id));
}

export function taskReviewMessage(task) {
  const es = getCourse(task) === 'es';
  return {
    title: es ? '✨ ¡Tu tarea está corregida!' : '✨ Sua tarefa foi corrigida!',
    body: es ? 'La profe ha dejado su feedback. Ábrelo en Progreso.' : 'A teacher deixou seu feedback. Abra em Progress.',
    link: taskReviewLink(task)
  };
}
