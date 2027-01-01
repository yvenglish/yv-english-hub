import { createHash, randomUUID } from 'node:crypto';
import { dueLessonReminders, lessonReminderDue, lessonReminderMessage, reminderDateRange } from '../../src/data/lessonReminders.js';
import { expandLessons } from '../../src/data/lessonSchedule.js';
import { getUserCourses } from '../../src/data/courses.js';

const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
export const lessonReminderId = lesson => createHash('sha256').update(JSON.stringify([lesson.studentId, lesson.course, lesson.id, Date.parse(lesson.start)])).digest('hex');

export async function sendLessonReminder({ db, lesson, sendPushes, userTokens, appUrl, now = Date.now }) {
  const reminder = db.collection('lesson_reminders').doc(lessonReminderId(lesson));
  const attemptId = randomUUID();
  const claim = await db.runTransaction(async tx => {
    const [previous, series, occurrence, student, breaks] = await Promise.all([
      tx.get(reminder), tx.get(db.collection('lesson_series').doc(lesson.seriesId)),
      tx.get(db.collection('lesson_occurrences').doc(lesson.id)), tx.get(db.collection('users').doc(lesson.studentId)),
      tx.get(db.collection('lesson_breaks').where('course', '==', lesson.course))
    ]);
    if (previous.data()?.sentAt) return { reason: 'already_sent' };
    if (previous.data()?.attemptId && now() - previous.data().attemptedAt < 120000) return { reason: 'sending' };
    const owner = student.data();
    if (!series.exists || !student.exists || owner.role !== 'student' || owner.active !== true || !getUserCourses(owner).includes(lesson.course)) return { reason: 'unavailable' };
    const tokens = userTokens(owner);
    if (!tokens.length) return { reason: 'no_devices' };
    const current = expandLessons([{ ...series.data(), id: series.id, plan: owner.plan || series.data().plan }], occurrence.exists ? [{ ...occurrence.data(), id: occurrence.id }] : [], rows(breaks), reminderDateRange(now()))
      .find(item => item.id === lesson.id && item.start === lesson.start && item.studentId === lesson.studentId && item.course === lesson.course);
    if (!current || !lessonReminderDue(current, now())) return { reason: 'changed_or_not_due' };
    tx.set(reminder, { lessonId: current.id, studentId: current.studentId, course: current.course, start: current.start, attemptId, attemptedAt: now(), sentAt: null });
    return { current, owner, tokens, ref: student.ref };
  });
  if (claim.reason) return { sent: 0, reason: claim.reason };
  const finish = async sent => db.runTransaction(async tx => {
    const snap = await tx.get(reminder);
    if (snap.data()?.attemptId !== attemptId) return;
    tx.set(reminder, { ...snap.data(), attemptId: null, ...(sent ? { sentAt: new Date(now()).toISOString() } : {}) });
  });
  let result;
  try {
    const message = lessonReminderMessage(claim.current, claim.owner, now());
    result = await sendPushes([{ ref: claim.ref, tokens: claim.tokens, ...message, link: new URL(message.link, appUrl).href }]);
  } catch (error) { await finish(false); throw error; }
  await finish(result.sent > 0);
  return result;
}

export async function runLessonReminders({ db, sendPushes, userTokens, appUrl, now = Date.now }) {
  const range = reminderDateRange(now());
  const [students, series, occurrences, breaks] = await Promise.all([
    db.collection('users').where('role', '==', 'student').get(), db.collection('lesson_series').get(),
    db.collection('lesson_occurrences').where('start', '>=', `${range.from}T00:00:00`).where('start', '<=', `${range.to}T23:59:59.999Z`).get(),
    db.collection('lesson_breaks').where('until', '>=', range.from).get()
  ]);
  const due = dueLessonReminders(rows(series), rows(occurrences), rows(breaks), rows(students), now());
  const totals = { due: due.length, notifiedLessons: 0, sent: 0, skipped: 0, failed: 0 };
  for (const lesson of due) {
    try {
      const result = await sendLessonReminder({ db, lesson, sendPushes, userTokens, appUrl, now });
      if (result.sent > 0) { totals.notifiedLessons++; totals.sent += result.sent; if (result.failed) totals.failed++; }
      else if (result.reason) totals.skipped++; else totals.failed++;
    } catch { totals.failed++; }
  }
  return totals;
}
