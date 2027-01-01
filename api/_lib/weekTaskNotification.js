import { createHash } from 'node:crypto';
import { getCourse, getUserCourses } from '../../src/data/courses.js';
import { weekTaskMessage, weekTaskSignature } from '../../src/data/weekTasks.js';
import { deliverOnce } from './deliverOnce.js';

export const weekTaskNotificationId = (id, signature) => createHash('sha256').update(JSON.stringify([id, signature])).digest('hex');
const MAX_AGE = 48 * 60 * 60 * 1000;

export async function sendWeekTaskNotification({ db, weekId, sendPushes, userTokens, appUrl, now = Date.now }) {
  const weekRef = db.collection('weeks').doc(weekId);
  const saved = await weekRef.get();
  const signature = weekTaskSignature(saved.data());
  const queuedAt = saved.data()?.taskNotificationQueuedAt;
  const receipt = db.collection('week_task_notifications').doc(weekTaskNotificationId(weekId, signature));
  const result = await deliverOnce({ db, receipt, sendPushes, appUrl, now, prepare: async tx => {
    const week = await tx.get(weekRef);
    const material = week.data();
    if (!material?.taskNotificationPending || !signature || weekTaskSignature(material) !== signature || material.taskNotificationQueuedAt !== queuedAt) return { reason: 'changed_or_removed' };
    const age = now() - Date.parse(queuedAt);
    if (!Number.isFinite(age) || age < 0 || age > MAX_AGE) return { reason: 'expired' };
    const student = await tx.get(db.collection('users').doc(material.studentId));
    const owner = student.data();
    if (!student.exists || owner.role !== 'student' || owner.active !== true || !getUserCourses(owner).includes(getCourse(material))) return { reason: 'unavailable' };
    const tokens = userTokens(owner);
    if (!tokens.length) return { reason: 'no_devices' };
    return { ref: student.ref, tokens, message: weekTaskMessage({ ...material, id: weekId }) };
  } });
  if (result.sent > 0 || ['already_sent', 'changed_or_removed', 'expired', 'unavailable', 'no_devices'].includes(result.reason)) {
    await db.runTransaction(async tx => {
      const current = await tx.get(weekRef);
      if (!current.exists || current.data().taskNotificationQueuedAt !== queuedAt || weekTaskSignature(current.data()) !== signature) return;
      tx.set(weekRef, { taskNotificationPending: false }, { merge: true });
    });
  }
  return result;
}

export async function runWeekTaskNotifications({ db, sendPushes, userTokens, appUrl, now = Date.now }) {
  const pending = await db.collection('weeks').where('taskNotificationPending', '==', true).get();
  const totals = { due: pending.docs.length, notified: 0, sent: 0, skipped: 0, failed: 0 };
  for (const week of pending.docs) {
    try {
      const result = await sendWeekTaskNotification({ db, weekId: week.id, sendPushes, userTokens, appUrl, now });
      if (result.sent > 0) { totals.notified++; totals.sent += result.sent; if (result.failed) totals.failed++; }
      else if (result.reason) totals.skipped++; else totals.failed++;
    } catch { totals.failed++; }
  }
  return totals;
}
