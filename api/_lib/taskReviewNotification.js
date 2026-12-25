import { randomUUID } from 'node:crypto';
import { isTaskReviewed, taskReviewVersion, taskReviewMessage } from '../../src/data/taskReviews.js';
import { getCourse, getUserCourses } from '../../src/data/courses.js';

// The submission is the durable in-app notification. A short lease avoids duplicate pushes
// when the teacher retries or two requests overlap; a failed delivery can be retried.
export async function sendTaskReviewNotification({ db, sendPushes, userTokens, submissionId, revision, appOrigin, now = Date.now }) {
  if (typeof submissionId !== 'string' || !submissionId || submissionId.includes('/') || submissionId.length > 1500) throw new Error('Tarefa inválida');
  const ref = db.collection('submissions').doc(submissionId);
  const attemptId = randomUUID();
  const claimed = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const task = snap.data();
    if (!snap.exists || !isTaskReviewed(task) || !task.studentId) throw new Error('Correção indisponível');
    const version = taskReviewVersion(task);
    if (revision !== version) throw new Error('Esta correção foi atualizada. Recarregue a lista.');
    if (task.reviewPushVersion === version) return { reason: 'already_sent' };
    if (task.reviewPushAttempt?.revision === version && now() - task.reviewPushAttempt.startedAt < 120000) return { reason: 'sending' };
    const student = await tx.get(db.collection('users').doc(task.studentId));
    if (!student.exists || student.data().active !== true || !getUserCourses(student.data()).includes(getCourse(task))) throw new Error('Aluno ou curso indisponível');
    const tokens = userTokens(student.data());
    if (!tokens.length) return { reason: 'no_devices' };
    tx.update(ref, { reviewPushAttempt: { revision: version, attemptId, startedAt: now() } });
    return { task: { ...task, id: snap.id }, student, tokens, version };
  });
  if (claimed.reason) return { sent: 0, reason: claimed.reason };
  const finish = async delivered => db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.data()?.reviewPushAttempt?.attemptId !== attemptId) return;
    tx.update(ref, { reviewPushAttempt: null, ...(delivered ? { reviewPushVersion: claimed.version } : {}) });
  });
  let result;
  try {
    const message = taskReviewMessage(claimed.task);
    result = await sendPushes([{ ref: claimed.student.ref, tokens: claimed.tokens, ...message, link: new URL(message.link, appOrigin).href }]);
  } catch (error) { await finish(false); throw error; }
  await finish(result.sent > 0);
  return result;
}
