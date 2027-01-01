import { getUserCourses } from './courses.js';

export const DAILY_REMINDER_HOUR = 14;
export const DAILY_REMINDER_WINDOW_MINUTES = 45;
export const DEFAULT_NOTIFICATION_ZONE = 'America/Sao_Paulo';
export function dailyReminderSlot(student, now) {
  let timeZone = student.notificationTimeZone || student.timeZone || DEFAULT_NOTIFICATION_ZONE;
  try { new Intl.DateTimeFormat('en', { timeZone }).format(now); } catch { timeZone = DEFAULT_NOTIFICATION_ZONE; }
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(part => [part.type, part.value]));
  if (Number(parts.hour) !== DAILY_REMINDER_HOUR || Number(parts.minute) >= DAILY_REMINDER_WINDOW_MINUTES) return null;
  return { day: `${parts.year}-${parts.month}-${parts.day}`, timeZone };
}

export function dailyReminderMessage(student, slot) {
  const courses = getUserCourses(student);
  const es = courses.length === 1 && courses[0] === 'es';
  const course = es ? 'es' : 'en';
  const paid = ['Fluency', 'Performance'].includes(student.plan);
  const studied = student.lastStreakDate === slot.day;
  const name = (student.name || '').trim().split(/\s+/)[0].slice(0, 24);
  return {
    title: es ? '🌤️ Un ratito para tu español' : '🌤️ Um tempinho para o seu inglês',
    body: studied
      ? (es ? '¡Ya diste un paso hoy! Si te apetece, vuelve al Hub para repasar unas palabras. 💜' : 'Você já deu um passo hoje! Se quiser, volte ao Hub para revisar algumas palavras. 💜')
      : `${name ? `${name}, ` : ''}${es ? (paid ? 'tu Daily y tu repaso te esperan. Unos minutos para seguir avanzando. 💜' : 'tu repaso de vocabulario te espera. Unos minutos para seguir avanzando. 💜') : (paid ? 'seu Daily e sua revisão estão esperando. Alguns minutos para continuar avançando. 💜' : 'sua revisão de vocabulário está esperando. Alguns minutos para continuar avançando. 💜')}`,
    actions: [{ action: 'open-review', title: es ? 'Vamos a practicar' : 'Vamos praticar' }],
    link: `/review?${new URLSearchParams({ notice: 'daily', course })}`,
    tag: `daily-study-${slot.day}`,
    ttlSeconds: 4 * 60 * 60
  };
}
