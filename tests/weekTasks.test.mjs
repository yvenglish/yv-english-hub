import test from 'node:test';
import assert from 'node:assert/strict';
import { latestPublishedWeek, weekTaskNotificationPatch, weekTaskMessage } from '../src/data/weekTasks.js';
import { sendWeekTaskNotification, runWeekTaskNotifications } from '../api/_lib/weekTaskNotification.js';
import { adminFixture } from './helpers/adminDb.mjs';

const instant = Date.parse('2027-01-02T17:05:00Z');
const stamp = new Date(instant - 1000).toISOString();
const week = { studentId: 'u1', course: 'en', title: 'Plans', description: 'Our class', task: { type: 'text', prompt: 'Write about your plans' }, createdAt: stamp, taskNotificationPending: true, taskNotificationQueuedAt: stamp };
const user = { role: 'student', active: true, courses: ['en', 'es'], fcmTokens: ['phone'] };
const fixture = () => adminFixture({ 'weeks/w1': week, 'users/u1': user }, instant);
test('publication queues only a new/changed task; routine edits and identical saves do not', () => {
  assert.equal(weekTaskNotificationPatch(null, week, stamp).taskNotificationPending, true);
  assert.deepEqual(weekTaskNotificationPatch(week, { ...week, title: 'Edited', links: [] }, stamp), {});
  assert.deepEqual(weekTaskNotificationPatch(week, { ...week, task: { ...week.task, prompt: ` ${week.task.prompt} ` } }, stamp), {});
  assert.equal(weekTaskNotificationPatch(week, { ...week, task: { ...week.task, prompt: 'New task' } }, stamp).taskNotificationPending, true);
  assert.equal(weekTaskNotificationPatch(week, { ...week, task: null }, stamp).taskNotificationPending, false);
  assert.deepEqual(weekTaskNotificationPatch(null, { ...week, status: 'draft' }, stamp), {});
  assert.equal(weekTaskNotificationPatch({ ...week, status: 'draft' }, week, stamp).taskNotificationPending, true);
});
test('Home shows the latest published week, independently of its class date; drafts stay hidden', () => {
  const items = [{ ...week, id: 'old-class-new-material', lessonDate: '2026-12-01T17:00:00Z', publishedAt: stamp }, { ...week, id: 'new-class-older-material', createdAt: '2027-01-01T17:00:00Z', lessonDate: '2027-01-02T17:00:00Z' }, { ...week, id: 'draft', isDraft: true }, { ...week, id: 'bad', createdAt: 'bad' }];
  assert.equal(latestPublishedWeek(items, instant).week.id, 'old-class-new-material');
  assert.equal(latestPublishedWeek([{ ...items[0], lessonDate: '2027-01-05T17:00:00Z' }, items[1]], instant).week.id, 'old-class-new-material', 'Already released homework is visible even before its class');
  assert.equal(latestPublishedWeek([{ ...items[1], updatedAt: '2027-01-02T17:04:00Z' }, items[0]], instant).week.id, 'old-class-new-material', 'Routine edits do not replace the publication ordering');
  assert.equal(latestPublishedWeek([], instant), null);
  assert.equal(latestPublishedWeek([{ ...week, id: 'legacy', course: undefined }], instant).week.id, 'legacy');
  assert.equal(latestPublishedWeek([{ ...week, id: 'not-released-yet', publishedAt: '2027-02-01T10:00:00Z' }], instant), null);
});
test('new task alerts use saved owner/course and deep links; repeating the queue does not resend', async () => {
  const f = fixture();
  assert.equal((await runWeekTaskNotifications(f.options)).notified, 1);
  assert.equal(f.calls[0][0].ref.path, 'users/u1');
  assert.equal(f.calls[0][0].link, 'https://hub.example/review?week=w1&course=en');
  assert.equal(f.data.get('weeks/w1').taskNotificationPending, false);
  f.data.get('weeks/w1').taskNotificationPending = true;
  assert.equal((await sendWeekTaskNotification({ ...f.options, weekId: 'w1' })).reason, 'already_sent');
  assert.equal(f.calls.length, 1);
  const es = weekTaskMessage({ ...week, id: 'a?b', course: 'es' });
  assert.match(es.title, /tarea/); assert.equal(new URL(es.link, 'https://hub.example').searchParams.get('week'), 'a?b');
  assert.doesNotMatch(es.body, /Write about your plans/);
});
test('failures keep the outbox pending for automatic retry, and edited tasks receive a new alert', async () => {
  const f = fixture();
  assert.equal((await runWeekTaskNotifications({ ...f.options, sendPushes: async () => { throw new Error('offline'); } })).failed, 1);
  assert.equal(f.data.get('weeks/w1').taskNotificationPending, true);
  assert.equal((await runWeekTaskNotifications(f.options)).notified, 1);
  f.data.set('weeks/w1', { ...week, task: { ...week.task, prompt: 'Different task' } });
  assert.equal((await runWeekTaskNotifications(f.options)).notified, 1);
  assert.equal(f.calls.length, 2);
});
test('missing permission, inactive or unenrolled accounts and removed/draft/expired tasks never send', async () => {
  for (const patch of [{ active: false }, { role: 'master' }, { courses: ['es'] }, { fcmTokens: [] }]) {
    const f = fixture(); f.data.set('users/u1', { ...user, ...patch });
    await runWeekTaskNotifications(f.options); assert.equal(f.calls.length, 0); assert.equal(f.data.get('weeks/w1').taskNotificationPending, false);
  }
  for (const patch of [{ task: null }, { status: 'draft' }, { published: false }, { taskNotificationQueuedAt: '2026-12-01T10:00:00Z' }]) {
    const f = fixture(); f.data.set('weeks/w1', { ...week, ...patch });
    await runWeekTaskNotifications(f.options); assert.equal(f.calls.length, 0);
  }
});
test('overlapping instant and scheduled sends share a lease; a new edit remains pending', async () => {
  const f = fixture(); let started, release;
  const ready = new Promise(resolve => { started = resolve; });
  const first = sendWeekTaskNotification({ ...f.options, weekId: 'w1', sendPushes: async () => { started(); await new Promise(resolve => { release = resolve; }); return { sent: 1 }; } });
  await ready;
  assert.equal((await sendWeekTaskNotification({ ...f.options, weekId: 'w1' })).reason, 'sending');
  f.data.set('weeks/w1', { ...week, task: { ...week.task, prompt: 'New while sending' } });
  release(); await first;
  assert.equal(f.data.get('weeks/w1').taskNotificationPending, true);
  assert.equal((await runWeekTaskNotifications(f.options)).notified, 1);
});
