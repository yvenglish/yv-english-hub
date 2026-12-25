import { Temporal } from '@js-temporal/polyfill';

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo';
export const dateInZone = (instant, zone = DEFAULT_TIME_ZONE) => Temporal.Instant.from(new Date(instant).toISOString()).toZonedDateTimeISO(zone).toPlainDate().toString();
export const addDays = (date, days) => Temporal.PlainDate.from(date).add({ days }).toString();
export const lessonId = (seriesId, date) => `${seriesId}_${date}`;
export const durationForPlan = (plan, duration = 60) => plan === 'Performance' ? Number(duration) : 60;
export function toInstant(date, time, timeZone = DEFAULT_TIME_ZONE) {
  return Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(timeZone).toInstant().toString();
}
export function meetLink(value) {
  if (!value?.trim()) return '';
  const url = new URL(value.trim());
  if (url.protocol !== 'https:' || url.hostname !== 'meet.google.com' || !/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(url.pathname)) throw new Error('Use um link válido do Google Meet: https://meet.google.com/abc-defg-hij');
  return url.href;
}
export function firstRuleDate(rule) {
  for (let offset = 0; offset < 7; offset++) {
    const day = addDays(rule.from, offset);
    if (rule.weekdays.includes(Temporal.PlainDate.from(day).dayOfWeek)) return day;
  }
  return rule.from;
}
export function validateRule(rule, plan) {
  Temporal.PlainDate.from(rule.from);
  if (rule.until && rule.until < rule.from) throw new Error('A data final deve ser igual ou posterior ao início.');
  if (rule.until) Temporal.PlainDate.from(rule.until);
  // Reject nonexistent/ambiguous local times at registration rather than silently shifting them.
  Temporal.PlainDateTime.from(`${rule.from}T${rule.time}`).toZonedDateTime(rule.timeZone, { disambiguation: 'reject' });
  if (!rule.weekdays?.length || rule.weekdays.some(d => !Number.isInteger(d) || d < 1 || d > 7)) throw new Error('Selecione os dias da semana.');
  const durationMinutes = durationForPlan(plan, rule.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 480) throw new Error('A duração deve estar entre 15 e 480 minutos.');
  return { from: rule.from, time: rule.time, timeZone: rule.timeZone, weekdays: [...new Set(rule.weekdays)].sort(), durationMinutes, meetUrl: meetLink(rule.meetUrl), weekId: rule.weekId || '', materialDate: rule.weekId ? firstRuleDate(rule) : '', until: rule.until || '' };
}

// Segments preserve prior dates when an edit applies to this and following lessons.
export function editSeriesRules(series, nextRule, scope, originalDate) {
  const rules = [...series.rules].sort((a, b) => a.from.localeCompare(b.from));
  if (scope === 'all') return [{ ...nextRule, from: rules[0].from }];
  const cutoff = addDays(originalDate, -1);
  return [...rules.filter(r => r.from < originalDate).map(r => ({ ...r, until: !r.until || r.until > cutoff ? cutoff : r.until })), { ...nextRule, from: originalDate }];
}

export function expandLessons(seriesList, exceptions = [], breaks = [], { from, to, now = Date.now() } = {}) {
  const overrides = new Map(exceptions.map(o => [o.id, o]));
  const visited = new Set();
  const result = [];
  const finish = (base) => {
    const change = overrides.get(base.id) || {};
    visited.add(base.id);
    const lesson = { ...base, ...change, id: base.id, studentId: base.studentId, course: base.course, seriesId: base.seriesId, plan: base.plan, seriesUpdatedAt: base.seriesUpdatedAt, originalDate: base.originalDate };
    lesson.durationMinutes = durationForPlan(lesson.plan, lesson.durationMinutes);
    lesson.end = new Date(Date.parse(lesson.start) + lesson.durationMinutes * 60000).toISOString();
    const day = dateInZone(lesson.start, lesson.timeZone);
    const recess = breaks.find(b => b.course === lesson.course && (b.studentId === 'all' || b.studentId === lesson.studentId) && day >= b.from && day <= b.until);
    lesson.inRecess = !!recess;
    lesson.recessTitle = recess?.title || '';
    lesson.pending = Date.parse(lesson.end) <= Number(now) && lesson.status !== 'cancelled' && !lesson.inRecess && !lesson.recordedAt && !lesson.noRecord;
    if ((!from || day >= from) && (!to || day <= to)) result.push(lesson);
  };
  for (const series of seriesList) {
    for (const rule of series.rules || []) {
      const horizon = to || addDays(dateInZone(now, rule.timeZone), 370);
      const end = rule.until && rule.until < horizon ? rule.until : horizon;
      const first = from && from > rule.from ? from : rule.from;
      for (let day = first; day <= end; day = addDays(day, 1)) {
        if (!rule.weekdays.includes(Temporal.PlainDate.from(day).dayOfWeek)) continue;
        finish({ ...rule, id: lessonId(series.id, day), seriesId: series.id, seriesUpdatedAt: series.updatedAt || '', studentId: series.studentId, course: series.course, plan: series.plan, originalDate: day, weekId: day === (rule.materialDate || firstRuleDate(rule)) ? rule.weekId || '' : '', start: toInstant(day, rule.time, rule.timeZone), status: 'scheduled' });
      }
    }
  }
  // Detached exceptions remain attached to their original occurrence even after series edits.
  for (const change of exceptions) {
    const owner = seriesList.find(s => s.id === change.seriesId && s.studentId === change.studentId && s.course === change.course);
    if (!visited.has(change.id) && change.start && owner) finish({ ...change, plan: owner.plan, seriesUpdatedAt: owner.updatedAt || '' });
  }
  return result.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
export function nextLesson(lessons, now = Date.now()) {
  return lessons.find(l => l.status !== 'cancelled' && !l.inRecess && Date.parse(l.end) > Number(now)) || null;
}
export function pendingLessons(lessons) { return lessons.filter(l => l.pending); }
