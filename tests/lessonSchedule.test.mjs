import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dateInZone, durationForPlan, editSeriesRules, expandLessons, lessonId, meetLink, nextLesson, pendingLessons, toInstant, validateRule } from '../src/data/lessonSchedule.js';
const rule = { from: '2026-12-01', until: '', weekdays: [2, 4], time: '19:00', timeZone: 'America/Sao_Paulo', durationMinutes: 60, meetUrl: 'https://meet.google.com/abc-defg-hij', weekId: 'w1', materialDate: '2026-12-22' };
const series = { id: 's1', studentId: 'u1', course: 'en', plan: 'Fluency', rules: [rule] };
const now = Date.parse('2026-12-24T22:30:00Z');
const expand = (exceptions = [], breaks = [], options = {}) => expandLessons([series], exceptions, breaks, { from: '2026-12-22', to: '2026-12-31', now, ...options });

test('weekly recurrence keeps fixed weekdays and local times', () => {
  const lessons = expand();
  assert.deepEqual(lessons.map(l => l.originalDate), ['2026-12-22', '2026-12-24', '2026-12-29', '2026-12-31']);
  assert.equal(lessons[0].start, '2026-12-22T22:00:00Z');
  assert.equal(lessons[0].durationMinutes, 60);
});
test('one lesson rescheduled preserves identity, material, and following meetings', () => {
  const lesson = expand()[0];
  const lessons = expand([{ ...lesson, start: '2026-12-23T23:00:00Z' }]);
  assert.equal(lessons[0].id, lesson.id);
  assert.equal(lessons[0].weekId, 'w1');
  assert.equal(lessons[0].originalDate, '2026-12-22');
  assert.equal(lessons[1].start, '2026-12-24T22:00:00Z');
});
test('moved occurrence outside source date range is included exactly once', () => {
  const base = expand()[0];
  const lessons = expand([{ ...base, start: '2027-01-04T22:00:00Z' }], [], { from: '2027-01-01', to: '2027-01-10' });
  assert.equal(lessons.filter(l => l.id === base.id).length, 1);
  assert.equal(lessons.find(l => l.id === base.id).weekId, 'w1');
});
test('a moved future occurrence can be the next lesson', () => {
  const [lesson] = expand();
  const lessons = expand([{ ...lesson, start: '2026-12-24T23:00:00Z' }]);
  assert.equal(nextLesson(lessons, Date.parse('2026-12-24T23:01:00Z')).id, lesson.id);
});
test('ongoing lesson remains current until its end', () => {
  const lessons = expand();
  assert.equal(nextLesson(lessons, now).originalDate, '2026-12-24');
  assert.equal(nextLesson(lessons, Date.parse('2026-12-24T23:00:00Z')).originalDate, '2026-12-29');
});
test('cancelled lesson is not next or pending; following recurrence remains', () => {
  const lessons = expand([{ ...expand()[1], status: 'cancelled' }]);
  assert.equal(nextLesson(lessons, now).originalDate, '2026-12-29');
  assert.deepEqual(pendingLessons(lessons).map(l => l.originalDate), ['2026-12-22']);
});
test('record/no-record clears pending without deleting lesson material', () => {
  for (const patch of [{ recordedAt: new Date(now).toISOString() }, { noRecord: true }]) {
    const lessons = expand([{ ...expand()[0], ...patch }]);
    assert.equal(pendingLessons(lessons).length, 0);
    assert.equal(lessons[0].weekId, 'w1');
  }
});
test('recess is inclusive and scoped by language and student', () => {
  const recess = { from: '2026-12-22', until: '2026-12-24', course: 'en', studentId: 'all', title: 'Natal' };
  assert.equal(pendingLessons(expand([], [recess])).length, 0);
  assert.equal(nextLesson(expand([], [recess]), now).originalDate, '2026-12-29');
  for (const patch of [{ course: 'es' }, { studentId: 'someone_else' }]) {
    assert.equal(pendingLessons(expand([], [{ ...recess, ...patch }])).length, 1);
  }
});
test('rescheduled lesson uses effective date when determining recess', () => {
  const moved = { ...expand()[0], start: '2026-12-26T22:00:00Z' };
  const lessons = expand([moved], [{ from: '2026-12-22', until: '2026-12-24', studentId: 'u1', course: 'en' }]);
  assert.equal(lessons.find(l => l.id === moved.id).inRecess, false);
});
test('following edits preserve past schedule and change only future rules', () => {
  const rules = editSeriesRules(series, { ...rule, time: '20:00' }, 'following', '2026-12-24');
  const lessons = expandLessons([{ ...series, rules }], [], [], { from: '2026-12-22', to: '2026-12-31', now });
  assert.equal(lessons[0].start, '2026-12-22T22:00:00Z');
  assert.equal(lessons[1].start, '2026-12-24T23:00:00Z');
  assert.equal(lessons[2].start, '2026-12-29T23:00:00Z');
});
test('series edits preserve detached exceptions and recorded history', () => {
  const old = { ...expand()[0], recordedAt: '2026-12-23T00:00:00Z' };
  const rules = editSeriesRules(series, { ...rule, weekdays: [3] }, 'all', '2026-12-24');
  const lessons = expandLessons([{ ...series, rules }], [old], [], { from: '2026-12-22', to: '2026-12-31', now });
  assert.equal(lessons.filter(l => l.id === old.id).length, 1);
  assert.equal(lessons.find(l => l.id === old.id).recordedAt, old.recordedAt);
});
test('timezone respects daylight saving and international date boundaries', () => {
  assert.equal(toInstant('2027-03-07', '19:00', 'America/New_York'), '2027-03-08T00:00:00Z');
  assert.equal(toInstant('2027-03-14', '19:00', 'America/New_York'), '2027-03-14T23:00:00Z');
  assert.equal(dateInZone('2026-12-25T01:00:00Z', 'America/Sao_Paulo'), '2026-12-24');
  assert.equal(dateInZone('2026-12-25T01:00:00Z', 'Europe/Madrid'), '2026-12-25');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});
test('Foundation and Fluency always last one hour; Performance is flexible', () => {
  for (const plan of ['Foundation', 'Fluency']) {
    assert.equal(durationForPlan(plan, 90), 60);
    assert.equal(validateRule({ ...rule, durationMinutes: 90 }, plan).durationMinutes, 60);
  }
  assert.equal(validateRule({ ...rule, durationMinutes: 90 }, 'Performance').durationMinutes, 90);
});
test('invalid schedule inputs and unsafe Meet links are rejected', () => {
  for (const change of [{ weekdays: [] }, { weekdays: [8] }, { timeZone: 'invalid' }, { until: '2026-11-30' }, { durationMinutes: 0 }, { durationMinutes: 1000 }, { time: '25:00' }]) assert.throws(() => validateRule({ ...rule, ...change }, 'Performance'));
  for (const url of ['javascript:alert(1)', 'https://meet.google.com.evil.com/abc-defg-hij', 'https://example.com', 'http://meet.google.com/abc-defg-hij', 'https://meet.google.com/']) assert.throws(() => meetLink(url));
  assert.equal(meetLink(''), '');
  assert.equal(meetLink('https://meet.google.com/abc-defg-hij'), rule.meetUrl);
});
test('nonexistent or ambiguous initial DST time is rejected', () => {
  assert.throws(() => validateRule({ ...rule, from: '2027-03-14', time: '02:30', timeZone: 'America/New_York' }, 'Fluency'));
  assert.throws(() => validateRule({ ...rule, from: '2027-11-07', time: '01:30', timeZone: 'America/New_York' }, 'Fluency'));
});
test('repeated daily expansion is deterministic, including stable occurrence IDs', () => {
  const first = expand();
  assert.deepEqual(expand(), first);
  assert.equal(first[0].id, lessonId('s1', '2026-12-22'));
});
test('old exceptions cannot restore Performance duration after a plan downgrade', () => {
  const old = { ...expand()[0], plan: 'Performance', durationMinutes: 90 };
  const lessons = expandLessons([{ ...series, plan: 'Foundation' }], [old], [], { from: '2026-12-22', to: '2026-12-24', now });
  assert.equal(lessons[0].durationMinutes, 60);
});
test('a pending registration stays pending on later days until recorded', () => {
  const later = expand([], [], { now: Date.parse('2027-01-02T00:00:00Z') });
  assert.equal(pendingLessons(later).length, 4);
  assert.equal(pendingLessons(later)[0].id, 's1_2026-12-22');
});
test('weekly recurrence does not repeatedly reuse and overwrite the initial material', () => {
  const lessons = expand();
  assert.equal(lessons[0].weekId, 'w1');
  assert.ok(lessons.slice(1).every(l => !l.weekId));
});
