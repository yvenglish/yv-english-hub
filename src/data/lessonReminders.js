import { addDays, dateInZone, expandLessons } from './lessonSchedule.js';
import { getUserCourses } from './courses.js';

export const LESSON_REMINDER_LEAD_MS = 2 * 60 * 60 * 1000;
export const LESSON_REMINDER_GRACE_MS = 30 * 60 * 1000;
export function lessonReminderDue(lesson, now) {
  const due = Date.parse(lesson.start) - LESSON_REMINDER_LEAD_MS;
  return lesson.status !== 'cancelled' && !lesson.inRecess && !lesson.recordedAt && Number.isFinite(due) && now >= due && now <= due + LESSON_REMINDER_GRACE_MS;
}
export function reminderDateRange(now) {
  const day = dateInZone(now, 'UTC');
  return { from: addDays(day, -2), to: addDays(day, 2), now };
}
export function dueLessonReminders(series, exceptions, breaks, students, now) {
  const owners = new Map(students.filter(student => student.role === 'student' && student.active === true).map(student => [student.id, student]));
  const lessons = expandLessons(series.filter(item => owners.has(item.studentId) && getUserCourses(owners.get(item.studentId)).includes(item.course))
    .map(item => ({ ...item, plan: owners.get(item.studentId).plan || item.plan })), exceptions, breaks, reminderDateRange(now));
  return lessons.filter(lesson => lessonReminderDue(lesson, now));
}
export function lessonReminderMessage(lesson, student, now) {
  const es = lesson.course === 'es';
  let timeZone = student.notificationTimeZone || lesson.timeZone;
  try { new Intl.DateTimeFormat('en', { timeZone }).format(); } catch { timeZone = lesson.timeZone; }
  const date = new Intl.DateTimeFormat(es ? 'es-ES' : 'pt-BR', { timeZone, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset' }).format(new Date(lesson.start));
  const name = (student.name || '').trim().split(/\s+/)[0].slice(0, 24);
  return {
    title: es ? '☕ ¡Nos vemos en clase!' : '☕ Sua aula está chegando!',
    body: `${date}\n${name ? `${name}, ` : ''}${es ? 'nos vemos en el Hub para tu clase de español.' : 'te espero no Hub para praticar inglês.'}`,
    actions: [{ action: 'open-lesson', title: es ? 'Ver mi clase' : 'Ver minha aula' }],
    link: `/?${new URLSearchParams({ notice: 'lesson', course: lesson.course })}`,
    tag: `lesson-${lesson.id}-${Date.parse(lesson.start)}`,
    ttlSeconds: Math.max(0, Math.floor((Date.parse(lesson.start) - now) / 1000))
  };
}
