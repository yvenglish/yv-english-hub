import { randomUUID } from 'node:crypto';
import { getUserCourses } from '../../src/data/courses.js';

export const NEW_YEAR_CAMPAIGN = 'new-year-2027';
export const GREETING_START = Date.parse('2027-01-01T00:00:00-03:00');
export const GREETING_END = Date.parse('2027-01-02T00:00:00-03:00');
export const greetingDue = now => now >= GREETING_START && now < GREETING_END;

export function newYearMessage(student, appUrl, now) {
  const courses = getUserCourses(student);
  const es = courses.includes('es') && !courses.includes('en');
  return {
    title: es ? '✨ ¡Feliz 2027!' : '✨ Feliz 2027!',
    body: es
      ? 'Un nuevo año para descubrir el mundo y vivir nuevas historias. Que no falten la ilusión, las buenas conversaciones y los motivos para sonreír. Con cariño, Yas 💜'
      : 'Um novo ano para descobrir o mundo e viver novas histórias. Que não faltem coragem, boas conversas e motivos para sorrir. Com carinho, Yas 💜',
    tag: NEW_YEAR_CAMPAIGN,
    link: new URL('/', appUrl).href,
    ttlSeconds: Math.max(0, Math.min(6 * 60 * 60, Math.floor((GREETING_END - now) / 1000)))
  };
}

export async function sendNewYearGreeting({ db, studentId, sendPushes, userTokens, appUrl, now = Date.now }) {
  if (!greetingDue(now())) return { reason: 'outside_window' };
  const userRef = db.collection('users').doc(studentId);
  const delivery = db.collection('notification_campaign_deliveries').doc(`${NEW_YEAR_CAMPAIGN}_${encodeURIComponent(studentId)}`);
  const attemptId = randomUUID();
  const claim = await db.runTransaction(async tx => {
    const [previous, student] = await Promise.all([tx.get(delivery), tx.get(userRef)]);
    const prior = previous.data();
    const owner = student.data();
    if (!student.exists || owner.role !== 'student' || owner.active !== true) return { reason: 'unavailable' };
    if (prior?.sentAt) return { reason: 'already_sent', devices: prior.devices || 0, failedDevices: prior.failedDevices || 0 };
    if (prior?.attemptId && now() - prior.attemptedAt < 120000) return { reason: 'sending' };
    const tokens = userTokens(owner);
    if (!tokens.length) return { reason: 'no_devices' };
    if (!greetingDue(now())) return { reason: 'outside_window' };
    tx.set(delivery, { campaignId: NEW_YEAR_CAMPAIGN, attemptId, attemptedAt: now(), sentAt: null });
    return { owner, tokens };
  });
  if (claim.reason) return claim;
  const finish = async result => db.runTransaction(async tx => {
    const previous = await tx.get(delivery);
    if (previous.data()?.attemptId !== attemptId) return;
    tx.set(delivery, { ...previous.data(), attemptId: null, devices: result.sent || 0, failedDevices: result.failed || 0,
      ...(result.sent > 0 ? { sentAt: new Date(now()).toISOString() } : {}) });
  });
  try {
    const result = await sendPushes([{ ref: userRef, tokens: claim.tokens, ...newYearMessage(claim.owner, appUrl, now()) }]);
    await finish(result);
    return result;
  } catch (error) { await finish({ sent: 0, failed: claim.tokens.length }); throw error; }
}

// A fixed, explicitly requested greeting, dispatched only by the existing private
// production scheduler on Jan 1. Shared Firestore receipts deduplicate both projects.
export async function runNewYearGreetings(options) {
  const { db, now = Date.now } = options;
  if (!greetingDue(now())) return { state: 'outside_window' };
  const students = await db.collection('users').where('role', '==', 'student').get();
  const active = students.docs.filter(doc => doc.data().active === true);
  const totals = { students: active.length, notified: 0, devices: 0, failedDevices: 0, withoutPush: 0, pending: 0, failed: 0, unavailable: 0 };
  for (const student of active) {
    try {
      const result = await sendNewYearGreeting({ ...options, studentId: student.id });
      if (result.sent > 0 || result.reason === 'already_sent') {
        totals.notified++; totals.devices += result.sent || result.devices || 0; totals.failedDevices += result.failed || result.failedDevices || 0;
      } else if (result.reason === 'no_devices') totals.withoutPush++;
      else if (result.reason === 'sending') totals.pending++;
      else if (result.reason) totals.unavailable++;
      else totals.failed++;
    } catch { totals.failed++; }
  }
  const state = totals.failed || totals.pending ? 'pending' : totals.notified ? 'sent_to_enabled_devices' : 'no_enabled_devices';
  await db.collection('notification_campaigns').doc(NEW_YEAR_CAMPAIGN).set({ ...totals, state, lastRunAt: new Date(now()).toISOString() });
  return { state, ...totals };
}

// Explicit public projection: no names, student counts, tokens or message contents.
export async function readNewYearStatus(db) {
  const snapshot = await db.collection('notification_campaigns').doc(NEW_YEAR_CAMPAIGN).get();
  const data = snapshot.data();
  if (!data) return { campaign: NEW_YEAR_CAMPAIGN, state: 'waiting_for_dispatch' };
  return { campaign: NEW_YEAR_CAMPAIGN,
    state: ['pending', 'sent_to_enabled_devices', 'no_enabled_devices'].includes(data.state) ? data.state : 'unknown',
    sent: data.notified > 0, waitingForPermission: data.withoutPush > 0, hasDeliveryFailures: data.failed > 0 || data.failedDevices > 0,
    lastRunAt: typeof data.lastRunAt === 'string' && Number.isFinite(Date.parse(data.lastRunAt)) ? new Date(data.lastRunAt).toISOString() : null };
}
