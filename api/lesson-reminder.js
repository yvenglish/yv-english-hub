import { handleSchedule } from '@vercel/schedules';
import { adminDb, APP_URL, initError, sendPushes, userTokens } from './_lib/firebaseAdmin.js';
import { runLessonReminders } from './_lib/lessonReminderRunner.js';

// Private Vercel Schedule target. Preview builds never send real student reminders.
export const POST = handleSchedule(async metadata => {
  if (process.env.VERCEL_ENV !== 'production') return;
  if (metadata.name !== 'lesson-reminder') throw new Error('Unexpected schedule');
  if (initError) throw new Error(initError);
  const result = await runLessonReminders({ db: adminDb, sendPushes, userTokens, appUrl: APP_URL });
  console.info('lesson-reminder', { executionId: metadata.executionId, ...result });
  if (result.failed) throw new Error(`Falha no envio de ${result.failed} lembrete(s) de aula.`);
});
