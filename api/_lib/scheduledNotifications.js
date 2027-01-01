import { runLessonReminders } from './lessonReminderRunner.js';
import { runDailyReminders } from './dailyReminderRunner.js';
import { runWeekTaskNotifications } from './weekTaskNotification.js';
import { trackNotificationJob } from './notificationJobStatus.js';

export async function runScheduledNotifications(options, executionId) {
  const failures = [];
  // Isolate the jobs: an outage affecting one kind must not stop the others.
  for (const [name, run] of [['lesson-reminder', runLessonReminders], ['daily-reminder', runDailyReminders], ['week-task', runWeekTaskNotifications]]) {
    try {
      const result = await trackNotificationJob({ db: options.db, name, executionId, now: options.now }, () => run(options));
      console.info(name, { executionId, ...result });
      if (result.failed) failures.push(name);
    } catch (error) { failures.push(name); console.error(`${name} failed:`, error); }
  }
  if (failures.length) throw new Error(`Notification jobs failed: ${failures.join(', ')}`);
}
