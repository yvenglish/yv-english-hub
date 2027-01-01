import { getCourse } from './courses.js';

export const isTaskReviewed = task => ['reviewed', 'corrected'].includes(task?.status) && Boolean(task.feedback);
export const taskReviewVersion = task => task.reviewRevision || task.reviewedAt || 'legacy';
export const taskReviewUnread = (task, ...seenMaps) => isTaskReviewed(task) && !seenMaps.some(seen => seen?.[task.id] === taskReviewVersion(task));
export const taskReviewLink = task => `/progress?${new URLSearchParams({ review: task.id, course: getCourse(task) })}`;

export function taskReviewLoginDestination(value) {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/';
  try {
    const url = new URL(value, 'https://hub.invalid');
    const allowed = url.pathname === '/progress' || (url.pathname === '/review' && (url.searchParams.has('week') || url.searchParams.get('notice') === 'daily')) || (url.pathname === '/' && url.searchParams.get('notice') === 'lesson');
    return url.origin === 'https://hub.invalid' && allowed ? url.pathname + url.search : '/';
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
    body: es ? 'La profe te ha dejado un feedback para seguir avanzando. Míralo en Progreso.' : 'Seu próximo passo está no feedback da teacher. Vem ver no Progress!',
    actions: [{ action: 'view-feedback', title: es ? 'Ver corrección' : 'Ver correção' }],
    link: taskReviewLink(task)
  };
}
