import test from 'node:test';
import assert from 'node:assert/strict';
import { GREETING_START, GREETING_END, NEW_YEAR_CAMPAIGN, greetingDue, newYearMessage, sendNewYearGreeting, runNewYearGreetings, readNewYearStatus } from '../api/_lib/newYearGreeting.js';
import statusHandler from '../api/new-year-status.js';

const instant = Date.parse('2027-01-01T19:00:00Z');
function fixture() {
  const users = {
    en: { role: 'student', active: true, name: 'Aluno EN', courses: ['en'], fcmTokens: ['en-token'] },
    es: { role: 'student', active: true, name: 'Aluno ES', courses: ['es'], fcmTokens: ['es-token'] },
    off: { role: 'student', active: true, courses: ['en'], fcmTokens: [] },
    inactive: { role: 'student', active: false, fcmTokens: ['inactive-token'] },
    teacher: { role: 'master', active: true, fcmTokens: ['teacher-token'] }
  };
  const data = new Map(Object.entries(users).map(([id, user]) => [`users/${id}`, structuredClone(user)]));
  const snapshot = path => ({ id: path.split('/').at(-1), exists: data.has(path), data: () => structuredClone(data.get(path)) });
  const reference = path => ({ path, get: async () => snapshot(path), set: async value => data.set(path, structuredClone(value)) });
  const query = (path, filters = []) => ({ where: (key, op, value) => query(path, [...filters, { key, op, value }]), doc: id => reference(`${path}/${id}`), get: async () => ({ docs: [...data].filter(([key, value]) => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/') && filters.every(f => value[f.key] === f.value)).map(([key]) => snapshot(key)) }) });
  let queue = Promise.resolve();
  const db = { collection: path => query(path), runTransaction: fn => {
    const job = queue.then(async () => { const writes = []; const result = await fn({ get: ref => Promise.resolve(snapshot(ref.path)), set: (ref, value) => writes.push([ref.path, structuredClone(value)]) }); writes.forEach(([key, value]) => data.set(key, value)); return result; });
    queue = job.catch(() => {}); return job;
  } };
  const calls = []; let time = instant;
  const options = { db, now: () => time, appUrl: 'https://hub.example', userTokens: user => [...new Set(user.fcmTokens || [])], sendPushes: async targets => { calls.push(targets); return { sent: 1, failed: 0 }; } };
  return { db, data, calls, options, setTime: value => { time = value; } };
}
test('campaign is limited to January 1 in São Paulo and never touches storage outside that window', async () => {
  assert.equal(greetingDue(GREETING_START - 1), false); assert.equal(greetingDue(GREETING_START), true);
  assert.equal(greetingDue(GREETING_END - 1), true); assert.equal(greetingDue(GREETING_END), false);
  assert.deepEqual(await runNewYearGreetings({ db: { collection: () => { throw new Error('must not access storage'); } }, now: () => GREETING_END }), { state: 'outside_window' });
});
test('fixed greeting is localized, uses one tag and expires by the end of the day', () => {
  const en = newYearMessage({ courses: ['en'] }, 'https://hub.example/admin', instant);
  const es = newYearMessage({ courses: ['es'] }, 'https://hub.example', GREETING_END - 10000);
  assert.equal(en.title, '✨ Feliz 2027!'); assert.match(en.body, /Com carinho, Yas 💜/);
  assert.equal(es.title, '✨ ¡Feliz 2027!'); assert.match(es.body, /Con cariño, Yas 💜/);
  assert.equal(en.tag, es.tag); assert.equal(en.tag, NEW_YEAR_CAMPAIGN);
  assert.equal(en.ttlSeconds, 21600); assert.equal(es.ttlSeconds, 10);
  assert.equal(en.link, 'https://hub.example/');
});
test('all active opted-in students receive once; teachers, inactive accounts and disabled devices do not', async () => {
  const f = fixture(); const first = await runNewYearGreetings(f.options);
  assert.equal(first.notified, 2); assert.equal(first.withoutPush, 1); assert.equal(first.state, 'sent_to_enabled_devices');
  assert.equal(f.calls.length, 2);
  assert.deepEqual(f.calls.map(call => call[0].tokens[0]).sort(), ['en-token', 'es-token']);
  assert.match(f.calls.find(call => call[0].tokens[0] === 'es-token')[0].body, /Con cariño/);
  await runNewYearGreetings(f.options); assert.equal(f.calls.length, 2, 'Repeated scheduler runs/projects must not resend');
  f.data.get('users/off').fcmTokens = ['new-device'];
  const next = await runNewYearGreetings(f.options); assert.equal(next.notified, 3); assert.equal(f.calls.length, 3);
  const status = await readNewYearStatus(f.db);
  assert.equal(status.sent, true); assert.equal(status.waitingForPermission, false);
  assert.doesNotMatch(JSON.stringify(status), /en-token|es-token|"students"|"notified"|"devices"|Aluno|attemptId/);
});
test('recipient account and token availability are rechecked inside the delivery transaction', async () => {
  const f = fixture();
  f.data.get('users/en').active = false;
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en' })).reason, 'unavailable');
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'off' })).reason, 'no_devices');
  assert.equal(f.calls.length, 0);
});
test('overlapping invocations share one lease', async () => {
  const f = fixture(); let release, started;
  const ready = new Promise(resolve => { started = resolve; });
  const first = sendNewYearGreeting({ ...f.options, studentId: 'en', sendPushes: async () => { started(); await new Promise(resolve => { release = resolve; }); return { sent: 1 }; } });
  await ready;
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en' })).reason, 'sending');
  release(); await first;
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en' })).reason, 'already_sent');
});
test('failed attempts release the lease; partial delivery does not resend to successful devices', async () => {
  const f = fixture();
  await assert.rejects(sendNewYearGreeting({ ...f.options, studentId: 'en', sendPushes: async () => { throw new Error('FCM unavailable'); } }));
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en', sendPushes: async () => ({ sent: 0, failed: 1 }) })).sent, 0);
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en', sendPushes: async () => ({ sent: 1, failed: 1 }) })).sent, 1);
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en' })).reason, 'already_sent');
  assert.equal(f.calls.length, 0);
});
test('expired leases can retry, but the campaign cannot run after its cutoff', async () => {
  const f = fixture();
  f.data.set(`notification_campaign_deliveries/${NEW_YEAR_CAMPAIGN}_en`, { attemptId: 'abandoned', attemptedAt: instant - 121000 });
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'en' })).sent, 1);
  f.setTime(GREETING_END);
  assert.equal((await sendNewYearGreeting({ ...f.options, studentId: 'es' })).reason, 'outside_window');
});
test('public status is a fixed read-only projection, and never accepts a send request', async () => {
  const f = fixture(); assert.equal((await readNewYearStatus(f.db)).state, 'waiting_for_dispatch');
  f.data.set(`notification_campaigns/${NEW_YEAR_CAMPAIGN}`, { state: 'private', studentId: 'secret', recipients: ['secret'], lastRunAt: 'invalid' });
  assert.doesNotMatch(JSON.stringify(await readNewYearStatus(f.db)), /private|secret|recipients|invalid/);
  const res = { status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; }, setHeader() {} };
  await statusHandler({ method: 'POST' }, res); assert.equal(res.code, 405);
});
