import test from 'node:test';
import assert from 'node:assert/strict';
import { isTaskReviewed, taskReviewVersion, taskReviewUnread, taskReviewsForStudent, taskReviewMessage, taskReviewLoginDestination } from '../src/data/taskReviews.js';
import { sendTaskReviewNotification } from '../api/_lib/taskReviewNotification.js';

const review = { id: 'w1', studentId: 'u1', course: 'en', status: 'reviewed', feedback: { comment: 'Good work' }, reviewRevision: 'r1', reviewedAt: '2026-12-25T12:00:00Z' };
test('login returns to an internal correction link and rejects external destinations', () => {
  assert.equal(taskReviewLoginDestination('/progress?review=w1&course=es'), '/progress?review=w1&course=es');
  assert.equal(taskReviewLoginDestination('/?notice=lesson&course=es'), '/?notice=lesson&course=es');
  assert.equal(taskReviewLoginDestination('/review?week=w1&course=es'), '/review?week=w1&course=es');
  assert.equal(taskReviewLoginDestination('/review?notice=daily&course=en'), '/review?notice=daily&course=en');
  for (const value of [undefined, '//outside.example/progress', 'https://outside.example/progress', '/login', '/\\outside.example/progress']) assert.equal(taskReviewLoginDestination(value), '/');
});
test('only corrected tasks owned by the enrolled student appear, sorted by correction date', () => {
  const tasks = [review, { ...review, id: 'foreign', studentId: 'u2' }, { ...review, id: 'pending', status: 'submitted' }, { ...review, id: 'es1', course: 'es' }, { ...review, id: 'new', reviewedAt: '2026-12-26T12:00:00Z' }, { ...review, id: 'fr', course: 'fr' }];
  assert.deepEqual(taskReviewsForStudent(tasks, 'u1', ['en', 'es'], 'en').map(t => t.id), ['new', 'w1']);
  assert.deepEqual(taskReviewsForStudent(tasks, 'u1', ['en', 'es'], 'es').map(t => t.id), ['es1']);
});
test('seen acknowledgements are per revision, so an edited correction becomes unread', () => {
  assert.equal(taskReviewUnread(review), true);
  assert.equal(taskReviewUnread(review, { w1: 'r1' }), false);
  assert.equal(taskReviewUnread({ ...review, reviewRevision: 'r2' }, { w1: 'r1' }), true);
  assert.equal(taskReviewUnread(review, {}, { w1: 'r1' }), false);
});
test('legacy reviewed records remain visible without a migration', () => {
  const legacy = { ...review, course: undefined, status: 'corrected', reviewRevision: null };
  assert.equal(isTaskReviewed(legacy), true);
  assert.equal(taskReviewVersion(legacy), legacy.reviewedAt);
  assert.equal(taskReviewsForStudent([legacy], 'u1', ['en'], 'en').length, 1);
});
test('push copy and deep links follow the corrected task language without exposing feedback text', () => {
  const es = taskReviewMessage({ ...review, id: 'a?b&c', course: 'es' });
  assert.match(es.title, /corregida/);
  const link = new URL(es.link, 'https://hub.example');
  assert.equal(link.pathname, '/progress'); assert.equal(link.searchParams.get('review'), 'a?b&c'); assert.equal(link.searchParams.get('course'), 'es');
  assert.equal(es.body.includes(review.feedback.comment), false);
  assert.match(taskReviewMessage(review).title, /corrigida/);
});

function fixture(task = review, student = { active: true, courses: ['en', 'es'], fcmTokens: ['device1'] }) {
  const data = new Map([['submissions/w1', { ...task }], ['users/u1', student]]);
  const ref = path => ({ path });
  const db = { collection: name => ({ doc: id => ref(`${name}/${id}`) }), runTransaction: async callback => callback({
    get: async r => ({ id: r.path.split('/').at(-1), ref: r, exists: data.has(r.path), data: () => structuredClone(data.get(r.path)) }),
    update: (r, updates) => data.set(r.path, { ...data.get(r.path), ...updates })
  }) };
  const calls = [];
  const send = async (overrides = {}) => sendTaskReviewNotification({ db, sendPushes: async targets => { calls.push(targets); return { sent: 1, failed: 0 }; }, userTokens: user => user.fcmTokens || [], submissionId: 'w1', revision: taskReviewVersion(task), appOrigin: 'https://hub.example', ...overrides });
  return { data, calls, send };
}
test('correction push goes to the stored owner with a direct link and is not resent on retry', async () => {
  const f = fixture();
  assert.equal((await f.send()).sent, 1);
  assert.equal(f.calls[0][0].ref.path, 'users/u1');
  assert.equal(f.calls[0][0].link, 'https://hub.example/progress?review=w1&course=en');
  assert.equal((await f.send()).reason, 'already_sent'); assert.equal(f.calls.length, 1);
});
test('failed push releases its lease for retry and never removes the saved feedback', async () => {
  const f = fixture();
  await assert.rejects(f.send({ sendPushes: async () => { throw new Error('offline'); } }), /offline/);
  assert.equal(f.data.get('submissions/w1').reviewPushAttempt, null);
  assert.deepEqual(f.data.get('submissions/w1').feedback, review.feedback);
  assert.equal((await f.send()).sent, 1);
});
test('zero delivered devices leaves the correction eligible for a retry', async () => {
  const f = fixture();
  await f.send({ sendPushes: async () => ({ sent: 0, failed: 1 }) });
  assert.equal(f.data.get('submissions/w1').reviewPushVersion, undefined);
  assert.equal((await f.send()).sent, 1);
});
test('no device is an explicit result and inactive or unenrolled students cannot receive pushes', async () => {
  const none = fixture(review, { active: true, courses: ['en'], fcmTokens: [] });
  assert.equal((await none.send()).reason, 'no_devices'); assert.equal(none.calls.length, 0);
  await assert.rejects(fixture(review, { active: false, courses: ['en'] }).send(), /indisponível/);
  await assert.rejects(fixture(review, { active: true, courses: ['es'] }).send(), /indisponível/);
});
test('stale requests cannot notify an old revision and pending submissions cannot send', async () => {
  const f = fixture();
  await assert.rejects(f.send({ revision: 'old' }), /atualizada/);
  await assert.rejects(fixture({ ...review, status: 'submitted' }).send(), /indisponível/);
  await assert.rejects(f.send({ submissionId: 'nested/path' }), /inválida/);
  assert.equal(f.calls.length, 0);
});
test('active lease prevents overlapping sends; an expired lease may be retried', async () => {
  const f = fixture({ ...review, reviewPushAttempt: { revision: 'r1', startedAt: 1000 } });
  assert.equal((await f.send({ now: () => 1100 })).reason, 'sending');
  assert.equal((await f.send({ now: () => 122000 })).sent, 1);
});
test('a newer correction is not overwritten by completion of an older push', async () => {
  const f = fixture();
  await f.send({ sendPushes: async () => {
    f.data.set('submissions/w1', { ...review, reviewRevision: 'r2', reviewPushAttempt: { revision: 'r2', attemptId: 'new' } });
    return { sent: 1 };
  } });
  assert.equal(f.data.get('submissions/w1').reviewPushAttempt.attemptId, 'new');
  assert.equal(f.data.get('submissions/w1').reviewPushVersion, undefined);
});
