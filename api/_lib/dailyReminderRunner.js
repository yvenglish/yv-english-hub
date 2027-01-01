import { dailyReminderSlot, dailyReminderMessage } from '../../src/data/dailyReminders.js';
import { getUserCourses } from '../../src/data/courses.js';
import { deliverOnce } from './deliverOnce.js';

export async function sendDailyReminder({ db, studentId, slot, sendPushes, userTokens, appUrl, now = Date.now }) {
  const receipt = db.collection('daily_reminders').doc(`${encodeURIComponent(studentId)}_${slot.day}`);
  return deliverOnce({ db, receipt, sendPushes, appUrl, now, prepare: async tx => {
    const student = await tx.get(db.collection('users').doc(studentId));
    const owner = student.data();
    if (!student.exists || owner.role !== 'student' || owner.active !== true || !getUserCourses(owner).length) return { reason: 'unavailable' };
    const currentSlot = dailyReminderSlot(owner, now());
    if (!currentSlot || currentSlot.day !== slot.day) return { reason: 'not_due' };
    const tokens = userTokens(owner);
    if (!tokens.length) return { reason: 'no_devices' };
    return { ref: student.ref, tokens, message: dailyReminderMessage(owner, currentSlot) };
  } });
}

export async function runDailyReminders({ db, sendPushes, userTokens, appUrl, now = Date.now }) {
  const students = await db.collection('users').where('role', '==', 'student').get();
  const totals = { due: 0, notified: 0, sent: 0, skipped: 0, failed: 0 };
  for (const student of students.docs) {
    if (student.data().active !== true) continue;
    const slot = dailyReminderSlot(student.data(), now());
    if (!slot) continue;
    totals.due++;
    try {
      const result = await sendDailyReminder({ db, studentId: student.id, slot, sendPushes, userTokens, appUrl, now });
      if (result.sent > 0) { totals.notified++; totals.sent += result.sent; if (result.failed) totals.failed++; }
      else if (result.reason) totals.skipped++; else totals.failed++;
    } catch { totals.failed++; }
  }
  return totals;
}
