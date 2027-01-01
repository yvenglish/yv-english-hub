import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyReminderSlot, dailyReminderMessage } from '../src/data/dailyReminders.js';
import { runDailyReminders, sendDailyReminder } from '../api/_lib/dailyReminderRunner.js';
import legacyHandler from '../api/streak-reminder.js';
import { adminFixture } from './helpers/adminDb.mjs';

const instant = Date.parse('2027-01-02T17:05:00Z');
const user = { role: 'student', active: true, courses: ['en'], name: 'Ana Maria', plan: 'Fluency', fcmTokens: ['phone'], notificationTimeZone: 'America/Sao_Paulo' };
const fixture = () => adminFixture({ 'users/u1': user, 'users/es': { ...user, courses: ['es'], notificationTimeZone: 'Europe/Madrid' }, 'users/off': { ...user, active: false }, 'users/teacher': { ...user, role: 'master' }, 'users/no-push': { ...user, fcmTokens: [] } }, instant);

test('daily reminder is due at 14h local, with bounded scheduler jitter and no morning/evening slot', () => {
  assert.equal(dailyReminderSlot(user, Date.parse('2027-01-02T16:59:59Z')), null);
  assert.equal(dailyReminderSlot(user, instant).day, '2027-01-02');
  assert.ok(dailyReminderSlot(user, Date.parse('2027-01-02T17:44:59Z')));
  assert.equal(dailyReminderSlot(user, Date.parse('2027-01-02T17:45:00Z')), null);
  for (const time of ['2027-01-02T15:00:00Z', '2027-01-02T23:00:00Z']) assert.equal(dailyReminderSlot(user, Date.parse(time)), null);
});
test('student timezones, DST, international date boundaries and invalid zones are handled', () => {
  const madrid = { ...user, notificationTimeZone: 'Europe/Madrid' };
  assert.ok(dailyReminderSlot(madrid, Date.parse('2027-07-01T12:05:00Z')));
  assert.ok(dailyReminderSlot(madrid, Date.parse('2027-01-01T13:05:00Z')));
  assert.equal(dailyReminderSlot({ ...user, notificationTimeZone: 'Pacific/Kiritimati' }, Date.parse('2027-01-01T00:05:00Z')).day, '2027-01-01');
  assert.equal(dailyReminderSlot({ ...user, notificationTimeZone: 'invalid' }, instant).timeZone, 'America/Sao_Paulo');
});
test('copy respects course, plan and an already completed study day', () => {
  const slot = dailyReminderSlot(user, instant);
  assert.match(dailyReminderMessage(user, slot).body, /Ana, seu Daily/);
  assert.doesNotMatch(dailyReminderMessage({ ...user, plan: 'Foundation' }, slot).body, /Daily/);
  const es = dailyReminderMessage({ ...user, courses: ['es'] }, slot);
  assert.match(es.body, /tu Daily/); assert.equal(es.link, '/review?notice=daily&course=es');
  assert.match(dailyReminderMessage({ ...user, lastStreakDate: slot.day }, slot).body, /já deu um passo/);
  assert.equal(es.ttlSeconds, 14400);
});
test('one daily per student/date across scheduler retries and deployments; next day sends again', async () => {
  const f = fixture();
  assert.equal((await runDailyReminders(f.options)).notified, 1);
  assert.equal(f.calls[0][0].ref.path, 'users/u1');
  assert.equal((await runDailyReminders(f.options)).notified, 0);
  assert.equal(f.calls.length, 1);
  f.setTime(instant + 86400000);
  assert.equal((await runDailyReminders(f.options)).notified, 1);
});
test('a failing or partial send retries safely and does not resend successful devices', async () => {
  const f = fixture(); const slot = dailyReminderSlot(user, instant);
  const send = overrides => sendDailyReminder({ ...f.options, studentId: 'u1', slot, ...overrides });
  await assert.rejects(send({ sendPushes: async () => { throw new Error('offline'); } }));
  assert.equal((await send({ sendPushes: async () => ({ sent: 0, failed: 1 }) })).sent, 0);
  assert.equal((await send({ sendPushes: async () => ({ sent: 1, failed: 1 }) })).sent, 1);
  assert.equal((await send({})).reason, 'already_sent');
});
test('overlapping runs share a lease, and a changed timezone/inactive owner is rechecked', async () => {
  const f = fixture(); const slot = dailyReminderSlot(user, instant);
  const send = overrides => sendDailyReminder({ ...f.options, studentId: 'u1', slot, ...overrides });
  let release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const first = send({ sendPushes: async () => { started(); await new Promise(resolve => { release = resolve; }); return { sent: 1 }; } });
  await ready; assert.equal((await send({})).reason, 'sending'); release(); await first;
  const another = fixture(); another.data.get('users/u1').notificationTimeZone = 'Europe/Madrid';
  assert.equal((await sendDailyReminder({ ...another.options, studentId: 'u1', slot })).reason, 'not_due');
});
test('legacy route rejects absent secret and literal Bearer undefined without running any jobs', async () => {
  const previous = process.env.CRON_SECRET; delete process.env.CRON_SECRET;
  try {
    const res = { status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; } };
    await legacyHandler({ method: 'GET', headers: { authorization: 'Bearer undefined' } }, res);
    assert.equal(res.code, 401);
  } finally { if (previous !== undefined) process.env.CRON_SECRET = previous; }
});
