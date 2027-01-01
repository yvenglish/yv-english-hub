import { randomUUID } from 'node:crypto';

export const NOTIFICATION_JOBS = ['daily-reminder', 'lesson-reminder', 'week-task'];
const projectScope = () => process.env.VERCEL_PROJECT_ID || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'local';
const statusId = (scope, name) => `${encodeURIComponent(scope)}__${name}`;

// Operational timestamps only: no recipient, token, message or credential is stored here.
export async function trackNotificationJob({ db, name, scope = projectScope(), executionId = randomUUID(), now = Date.now }, run) {
  if (!NOTIFICATION_JOBS.includes(name)) throw new Error('Unknown notification job');
  const ref = db.collection('notification_job_status').doc(statusId(scope, name));
  const startedAt = new Date(now()).toISOString();
  try { await ref.set({ executionId, startedAt, finishedAt: null, status: 'running' }, { merge: true }); }
  catch { console.warn('Notification job status unavailable:', name); }
  const finish = async status => {
    try {
      await db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        if (snap.data()?.executionId !== executionId) return;
        tx.set(ref, { status, finishedAt: new Date(now()).toISOString(), ...(status === 'ok' ? { lastSuccessAt: new Date(now()).toISOString() } : {}) }, { merge: true });
      });
    } catch { console.warn('Notification job status unavailable:', name); }
  };
  try {
    const result = await run();
    await finish(result?.failed > 0 ? 'failed' : 'ok');
    return result;
  } catch (error) { await finish('failed'); throw error; }
}

const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;

// This is public readiness information, never a delivery receipt or a scheduler-auth bypass.
export async function notificationStatus({ db, firebaseReady, scope = projectScope() }) {
  const configuration = { firebase: Boolean(firebaseReady), scheduler: 'private-15-minute-schedule' };
  let historyAvailable = false;
  const jobs = Object.fromEntries(NOTIFICATION_JOBS.map(name => [name, null]));
  if (firebaseReady && db) {
    try {
      const snapshots = await Promise.all(NOTIFICATION_JOBS.map(name => db.collection('notification_job_status').doc(statusId(scope, name)).get()));
      snapshots.forEach((snap, index) => {
        const data = snap.data();
        if (data) jobs[NOTIFICATION_JOBS[index]] = { status: ['running', 'ok', 'failed'].includes(data.status) ? data.status : 'unknown',
          startedAt: timestamp(data.startedAt), finishedAt: timestamp(data.finishedAt), lastSuccessAt: timestamp(data.lastSuccessAt) };
      });
      historyAvailable = true;
    } catch { /* The public response must never expose private Firebase errors. */ }
  }
  return { configuration, historyAvailable, jobs };
}
