import test from 'node:test';
import assert from 'node:assert/strict';
import { trackNotificationJob, notificationStatus } from '../api/_lib/notificationJobStatus.js';
import { runScheduledNotifications } from '../api/_lib/scheduledNotifications.js';
import { adminFixture } from './helpers/adminDb.mjs';

const instant = Date.parse('2027-01-02T17:05:00Z');
test('job readiness is scoped by deployment and exposes only operational states/timestamps', async () => {
  const f = adminFixture({}, instant);
  await trackNotificationJob({ ...f.options, name: 'daily-reminder', scope: 'project-one', executionId: 'private-id' }, async () => ({ sent: 5 }));
  const status = await notificationStatus({ db: f.db, firebaseReady: true, scope: 'project-one' });
  assert.equal(status.jobs['daily-reminder'].status, 'ok');
  assert.equal(status.jobs['daily-reminder'].finishedAt, new Date(instant).toISOString());
  assert.doesNotMatch(JSON.stringify(status), /private-id|token|recipient|"sent"|secret/i);
  assert.equal((await notificationStatus({ db: f.db, firebaseReady: true, scope: 'project-two' })).jobs['daily-reminder'], null);
  assert.equal((await notificationStatus({ db: null, firebaseReady: false })).configuration.firebase, false);
});
test('status records failures but unavailable diagnostics never block real sends', async () => {
  const f = adminFixture({}, instant);
  await assert.rejects(trackNotificationJob({ ...f.options, name: 'week-task', scope: 'p' }, async () => { throw new Error('offline'); }));
  assert.equal((await notificationStatus({ db: f.db, firebaseReady: true, scope: 'p' })).jobs['week-task'].status, 'failed');
  const db = { collection: () => ({ doc: () => ({ set: async () => { throw new Error('offline'); } }) }), runTransaction: async () => { throw new Error('offline'); } };
  assert.deepEqual(await trackNotificationJob({ db, name: 'daily-reminder' }, async () => ({ sent: 1 })), { sent: 1 });
});
test('a failed lesson scan does not block daily reminders or task publications', async () => {
  const f = adminFixture({ 'users/u1': { role: 'student', active: true, plan: 'Fluency', courses: ['en'], fcmTokens: ['device'] }, 'weeks/w1': { studentId: 'u1', course: 'en', task: { type: 'text', prompt: 'Practice' }, taskNotificationPending: true, taskNotificationQueuedAt: new Date(instant - 1000).toISOString() } }, instant);
  const db = { ...f.db, collection: name => name === 'lesson_series' ? { get: async () => { throw new Error('Unavailable agenda'); } } : f.db.collection(name) };
  await assert.rejects(runScheduledNotifications({ ...f.options, db }, 'run-test'), /lesson-reminder/);
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[0][0].title, /inglês/); assert.match(f.calls[1][0].title, /tarefa/);
});
