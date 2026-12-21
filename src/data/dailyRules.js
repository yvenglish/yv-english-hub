import { studyDay } from './srs.js';

// Uma Daily por dia e idioma. Somente agendamentos de hoje oferecem "Próximo".
// Atrasados permanecem pendentes e são retomados quando não há um agendamento de hoje.
export const pickDailyAssignment = (assignments, today = studyDay(), { course = 'en', advance = false } = {}) => {
  const valid = assignments
    .filter(a => (a.course || 'en') === course && a.scheduledDate && a.scheduledDate <= today)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || (a.createdAt || '').localeCompare(b.createdAt || '') || (a.id || '').localeCompare(b.id || ''));
  const pendingToday = valid.filter(a => a.status === 'pending' && a.scheduledDate === today);
  const pendingOverdue = valid.filter(a => a.status === 'pending' && a.scheduledDate < today);
  const doneToday = valid.filter(a => a.status === 'completed' && a.completedAt && studyDay(a.completedAt) === today)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  const lastDone = doneToday[doneToday.length - 1];
  const pendingTodayCount = pendingToday.length;
  const started = pendingToday.find(a => Object.keys(a.studentAnswers || {}).length > 0);
  if (lastDone && !advance && !started) return { target: lastDone, pendingTodayCount, needsAutopilot: false };
  if (pendingTodayCount > 0) return { target: started || pendingToday[0], pendingTodayCount, needsAutopilot: false };
  if (lastDone) return { target: lastDone, pendingTodayCount: 0, needsAutopilot: false };
  if (pendingOverdue.length > 0) return { target: pendingOverdue[0], pendingTodayCount: 0, needsAutopilot: false };
  // Nunca mostrar um concluído de outro dia como a Daily de hoje.
  return { target: null, pendingTodayCount: 0, needsAutopilot: true };
};
