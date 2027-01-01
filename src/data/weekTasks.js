import { getCourse } from './courses.js';

export const weekIsPublished = week => Boolean(week) && !week.isDraft && week.published !== false && !['draft', 'cancelled'].includes(week.status);
export function weekTaskSignature(week) {
  if (!weekIsPublished(week) || !week.task?.prompt?.trim()) return '';
  return JSON.stringify([week.studentId, getCourse(week), week.task.type || 'text', week.task.prompt.trim()]);
}

// Persist the outbox in the same write as the material. Ordinary title/link edits
// do not create another alert, and removing a task cancels a queued alert.
export function weekTaskNotificationPatch(previous, next, stamp) {
  const signature = weekTaskSignature(next);
  if (signature === weekTaskSignature(previous)) return {};
  return { taskNotificationPending: Boolean(signature), taskNotificationQueuedAt: stamp };
}

const dateValue = value => value?.toMillis?.() ?? Date.parse(value);
export function latestPublishedWeek(weeks, now = Date.now()) {
  return weeks.filter(weekIsPublished).map(week => {
    const lessonDates = [week.lessonDate, ...Object.values(week.lessonDates || {})].map(dateValue).filter(Number.isFinite);
    const dates = lessonDates.length ? lessonDates : [dateValue(week.createdAt)].filter(Number.isFinite);
    const held = dates.filter(value => value <= now);
    return { week, date: held.length ? Math.max(...held) : NaN };
  }).filter(item => Number.isFinite(item.date)).sort((a, b) => b.date - a.date || a.week.id.localeCompare(b.week.id))[0] || null;
}

export function weekTaskMessage(week) {
  const es = getCourse(week) === 'es';
  return {
    title: es ? '📚 ¡Tu nueva tarea está lista!' : '📚 Sua nova tarefa está pronta!',
    body: es ? 'La profe publicó una clase con una tarea para ti. Abre el Hub y practica a tu ritmo. 💜' : 'A teacher publicou uma aula com tarefa para você. Abra o Hub e pratique no seu ritmo. 💜',
    actions: [{ action: 'open-task', title: es ? 'Ver mi tarea' : 'Ver minha tarefa' }],
    link: `/review?${new URLSearchParams({ week: week.id, course: getCourse(week) })}`,
    tag: `week-task-${week.id}`,
    ttlSeconds: 24 * 60 * 60
  };
}
