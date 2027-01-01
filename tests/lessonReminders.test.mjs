import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dueLessonReminders, lessonReminderDue, lessonReminderMessage } from '../src/data/lessonReminders.js';
import { runLessonReminders, sendLessonReminder, lessonReminderId } from '../api/_lib/lessonReminderRunner.js';
import { POST } from '../api/lesson-reminder.js';

const instant = Date.parse('2026-12-24T18:00:00Z');
const student = { id: 'u1', role: 'student', active: true, courses: ['en', 'es'], plan: 'Fluency', fcmTokens: ['device'], notificationTimeZone: 'Europe/Paris' };
const series = { id: 's1', studentId: 'u1', course: 'en', plan: 'Fluency', rules: [{ from: '2026-12-24', weekdays: [4], time: '17:00', timeZone: 'America/Sao_Paulo', durationMinutes: 60, meetUrl: 'https://meet.google.com/abc-defg-hij' }] };
const due = (s = [series], exceptions = [], breaks = [], students = [student], now = instant) => dueLessonReminders(s, exceptions, breaks, students, now);
const lesson = due()[0];
const exception = patch => ({ ...lesson, ...patch });

test('reminder is due from two hours until ninety minutes before the actual lesson', () => {
  assert.equal(lessonReminderDue(lesson, instant - 1), false);
  assert.equal(lessonReminderDue(lesson, instant), true);
  assert.equal(lessonReminderDue(lesson, instant + 30 * 60000), true);
  assert.equal(lessonReminderDue(lesson, instant + 30 * 60000 + 1), false);
  assert.equal(lessonReminderDue(lesson, Date.parse(lesson.start)), false);
});
test('weekly dates, cancellations, recesses and already recorded lessons are respected', () => {
  assert.equal(due().length, 1);
  assert.equal(due([series], [exception({ status: 'cancelled' })]).length, 0);
  assert.equal(due([series], [], [{ course: 'en', studentId: 'all', from: '2026-12-24', until: '2026-12-24' }]).length, 0);
  assert.equal(due([series], [exception({ recordedAt: '2026-12-24T17:00:00Z' })]).length, 0);
  assert.equal(due([series], [], [], [student], instant + 86400000).length, 0);
});
test('rescheduling removes the old reminder and uses the changed start time', () => {
  const moved = exception({ start: '2026-12-25T20:00:00Z' });
  assert.equal(due([series], [moved]).length, 0);
  const nextDay = due([series], [moved], [], [student], instant + 86400000);
  assert.equal(nextDay.length, 1); assert.equal(nextDay[0].id, lesson.id);
  assert.equal(nextDay[0].start, moved.start);
});
test('a detached occurrence moved from outside the scanned period still receives its reminder', () => {
  const moved = { ...exception({}), id: 's1_2026-10-01', originalDate: '2026-10-01' };
  assert.ok(due([series], [moved]).some(item => item.id === moved.id));
});
test('international date boundaries use instants rather than the server timezone', () => {
  const international = { ...series, rules: [{ ...series.rules[0], from: '2026-12-25', weekdays: [5], time: '10:00', timeZone: 'Pacific/Kiritimati' }] };
  assert.equal(due([international])[0].start, '2026-12-24T20:00:00Z');
});
test('inactive, other-role and unenrolled users do not receive reminders', () => {
  for (const patch of [{ active: false }, { role: 'master' }, { courses: ['es'] }]) assert.equal(due([series], [], [], [{ ...student, ...patch }]).length, 0);
});
test('messages include the student timezone, localized copy, Hub link and expiring delivery', () => {
  const message = lessonReminderMessage(lesson, student, instant);
  assert.match(message.body, /21:00/); assert.match(message.body, /GMT\+1/); assert.equal(message.ttlSeconds, 7200);
  assert.equal(message.link, '/?notice=lesson&course=en');
  const es = lessonReminderMessage({ ...lesson, course: 'es' }, { ...student, notificationTimeZone: 'invalid' }, instant);
  assert.match(es.body, /clase de español/); assert.match(es.body, /17:00/); assert.match(es.body, /GMT-3/);
  assert.equal(es.actions[0].title, 'Ver mi clase');
  assert.equal(es.link, '/?notice=lesson&course=es');
});
test('reminder identity is stable for equivalent timestamps and changes after a real reschedule', () => {
  assert.equal(lessonReminderId(lesson), lessonReminderId({ ...lesson, start: '2026-12-24T20:00:00.000Z' }));
  assert.notEqual(lessonReminderId(lesson), lessonReminderId({ ...lesson, start: '2026-12-24T21:00:00Z' }));
});

function fixture() {
  const data = new Map([['users/u1', structuredClone(student)], ['lesson_series/s1', structuredClone(series)]]);
  const snapshot = path => ({ id: path.split('/').at(-1), ref: reference(path), exists: data.has(path), data: () => structuredClone(data.get(path)) });
  const reference = path => ({ path, id: path.split('/').at(-1), get: async () => snapshot(path) });
  const query = (path, filters = []) => ({ path, query: true, where: (key, op, value) => query(path, [...filters, { key, op, value }]), doc: id => reference(`${path}/${id}`), get: async () => ({ docs: [...data].filter(([key, value]) => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/') && filters.every(f => f.op === '==' ? value[f.key] === f.value : f.op === '>=' ? value[f.key] >= f.value : value[f.key] <= f.value)).map(([key]) => snapshot(key)) }) });
  let queue = Promise.resolve();
  const db = { collection: path => query(path), runTransaction: callback => {
    const job = queue.then(async () => {
      const writes = [];
      const result = await callback({ get: ref => ref.query ? ref.get() : Promise.resolve(snapshot(ref.path)), set: (ref, value) => writes.push([ref.path, structuredClone(value)]) });
      writes.forEach(([key, value]) => data.set(key, value)); return result;
    });
    queue = job.catch(() => {}); return job;
  } };
  const calls = [];
  let time = instant;
  const options = { db, now: () => time, appUrl: 'https://hub.example', userTokens: u => u.fcmTokens || [], sendPushes: async targets => { calls.push(targets); return { sent: 1, failed: 0 }; } };
  return { data, calls, options, setTime: value => { time = value; } };
}
test('scheduled scan sends once per occurrence and deduplicates later or duplicate runs', async () => {
  const f = fixture();
  assert.equal((await runLessonReminders(f.options)).notifiedLessons, 1);
  assert.equal(f.calls[0][0].link, 'https://hub.example/?notice=lesson&course=en');
  assert.equal((await runLessonReminders(f.options)).skipped, 1); assert.equal(f.calls.length, 1);
});
test('cancellation, recess or moving a lesson after the scan is rechecked before delivery', async () => {
  for (const change of ['cancel', 'recess', 'move', 'series']) {
    const f = fixture();
    if (change === 'cancel') f.data.set(`lesson_occurrences/${lesson.id}`, exception({ status: 'cancelled' }));
    if (change === 'move') f.data.set(`lesson_occurrences/${lesson.id}`, exception({ start: '2027-01-10T20:00:00Z' }));
    if (change === 'recess') f.data.set('lesson_breaks/b1', { course: 'en', studentId: 'u1', from: '2026-12-24', until: '2026-12-25' });
    if (change === 'series') f.data.set('lesson_series/s1', { ...series, rules: [{ ...series.rules[0], time: '20:00' }] });
    assert.equal((await sendLessonReminder({ ...f.options, lesson })).reason, 'changed_or_not_due');
    assert.equal(f.calls.length, 0);
  }
});
test('account and opt-in are also checked at delivery time', async () => {
  for (const patch of [{ active: false }, { courses: ['es'] }, { fcmTokens: [] }]) {
    const f = fixture(); f.data.set('users/u1', { ...student, ...patch });
    assert.ok((await sendLessonReminder({ ...f.options, lesson })).reason); assert.equal(f.calls.length, 0);
    assert.equal([...f.data.keys()].some(key => key.startsWith('lesson_reminders/')), false);
  }
});
test('failed deliveries release their lease and retry on a later run within the window', async () => {
  const f = fixture();
  assert.equal((await runLessonReminders({ ...f.options, sendPushes: async () => { throw new Error('offline'); } })).failed, 1);
  assert.equal(f.data.get(`lesson_reminders/${lessonReminderId(lesson)}`).attemptId, null);
  f.setTime(instant + 15 * 60000);
  assert.equal((await runLessonReminders(f.options)).notifiedLessons, 1);
});
test('zero delivered devices permits retry but a late run does not send a stale reminder', async () => {
  const f = fixture();
  assert.equal((await runLessonReminders({ ...f.options, sendPushes: async () => ({ sent: 0, failed: 1 }) })).failed, 1);
  f.setTime(instant + 31 * 60000);
  assert.equal((await runLessonReminders(f.options)).due, 0); assert.equal(f.calls.length, 0);
});
test('overlapping invocations cannot claim the same reminder simultaneously', async () => {
  const f = fixture(); let release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const first = sendLessonReminder({ ...f.options, lesson, sendPushes: async () => { started(); await new Promise(resolve => { release = resolve; }); return { sent: 1 }; } });
  await ready;
  assert.equal((await sendLessonReminder({ ...f.options, lesson })).reason, 'sending');
  release(); assert.equal((await first).sent, 1);
});
test('moving an already notified lesson creates a reminder for its new actual start', async () => {
  const f = fixture(); await runLessonReminders(f.options);
  f.data.set(`lesson_occurrences/${lesson.id}`, exception({ start: '2026-12-25T20:00:00Z' }));
  f.setTime(instant + 86400000);
  assert.equal((await runLessonReminders(f.options)).notifiedLessons, 1); assert.equal(f.calls.length, 2);
});
test('private scheduler rejects ordinary requests and does not send from preview', async () => {
  assert.equal((await POST(new Request('https://hub.example/api/lesson-reminder', { method: 'POST' }))).status, 400);
  const before = process.env.VERCEL_ENV; process.env.VERCEL_ENV = 'preview';
  try {
    const response = await POST(new Request('https://hub.example/api/lesson-reminder', { method: 'POST', headers: {
      'ce-specversion': '1.0', 'ce-type': 'com.vercel.schedule.v1beta', 'ce-source': '/schedule/default/lesson-reminder', 'ce-id': 'run1', 'ce-vssscheduleid': 'sch1', 'ce-vssschedulename': 'lesson-reminder', 'ce-vssnamespace': 'default', 'ce-vssscheduledat': new Date(instant).toISOString(), 'ce-vssschedulesource': 'static', 'ce-vssexpression': '*/15 * * * *'
    } }));
    assert.equal(response.status, 200);
  } finally { if (before === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = before; }
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(config.schedules['lesson-reminder'].function, 'api/lesson-reminder');
  assert.equal(config.schedules['lesson-reminder'].schedule, '*/15 * * * *');
  assert.equal(config.functions['api/lesson-reminder.js'].experimentalTriggers[0].type, 'schedule/v1beta');
  assert.equal(config.crons, undefined, 'Retired twice-daily cron must not run alongside the new daily job');
});
