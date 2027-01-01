import { collection, doc, getDocs, onSnapshot, query, where, runTransaction } from 'firebase/firestore';
import { db } from '../config/firebase';
import { meetLink, dateInZone } from '../data/lessonSchedule';
import { weekTaskNotificationPatch } from '../data/weekTasks';
import { notifyWeekTaskPublished } from './weekTaskNotification';

const rows = snap => snap.docs.map(d => ({ ...d.data(), id: d.id }));
export function watchSchedule(studentId, course, onData, onError) {
  const data = { series: [], exceptions: [], breaks: [], loading: true };
  const ready = new Set();
  const sources = [['lesson_series', 'series'], ['lesson_occurrences', 'exceptions'], ['lesson_breaks', 'breaks']];
  const stops = sources.map(([name, key]) => onSnapshot(query(collection(db, name), where('studentId', key === 'breaks' ? 'in' : '==', key === 'breaks' ? [studentId, 'all'] : studentId), where('course', '==', course)), snap => {
    data[key] = rows(snap); ready.add(key); onData({ ...data, loading: ready.size < 3 });
  }, err => { data.error = true; ready.add(key); onData({ ...data, loading: ready.size < 3 }); onError?.(err); }));
  return () => stops.forEach(stop => stop());
}
export async function loadAdminSchedule(course) {
  const results = await Promise.all(['lesson_series', 'lesson_occurrences', 'lesson_breaks'].map(name => getDocs(query(collection(db, name), where('course', '==', course)))));
  return { series: rows(results[0]), exceptions: rows(results[1]), breaks: rows(results[2]) };
}
export async function saveLessonSeries(id, payload, expectedUpdatedAt) {
  const ref = id ? doc(db, 'lesson_series', id) : doc(collection(db, 'lesson_series'));
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (id && (!snap.exists() || snap.data().updatedAt !== expectedUpdatedAt)) throw new Error('A agenda foi alterada em outra tela. Recarregue antes de salvar.');
    tx.set(ref, { ...payload, updatedAt: new Date().toISOString() });
  });
  return ref.id;
}
export async function saveLessonException(lesson, patch) {
  if (patch.meetUrl) patch = { ...patch, meetUrl: meetLink(patch.meetUrl) };
  const ref = doc(db, 'lesson_occurrences', lesson.id);
  await runTransaction(db, async tx => {
    const [snap, series] = await Promise.all([tx.get(ref), tx.get(doc(db, 'lesson_series', lesson.seriesId))]);
    if (!series.exists() || (series.data().updatedAt || '') !== (lesson.seriesUpdatedAt || '')) throw new Error('A agenda semanal foi alterada em outra tela. Recarregue antes de editar.');
    if ((snap.data()?.updatedAt || '') !== (lesson.updatedAt || '')) throw new Error('Esta aula mudou em outra tela. Recarregue a agenda.');
    const { pending: _pending, inRecess: _inRecess, recessTitle: _title, end: _end, ...base } = lesson;
    tx.set(ref, { ...base, ...patch, updatedAt: new Date().toISOString() });
  });
}
export async function saveQuickRecord(lesson, form) {
  const ref = doc(db, 'lesson_occurrences', lesson.id);
  const target = form.weekId || `lesson_${lesson.id}`;
  const weekRef = doc(db, 'weeks', target);
  await runTransaction(db, async tx => {
    const [occurrence, week, series] = await Promise.all([tx.get(ref), tx.get(weekRef), tx.get(doc(db, 'lesson_series', lesson.seriesId))]);
    if (!series.exists() || (series.data().updatedAt || '') !== (lesson.seriesUpdatedAt || '')) throw new Error('A agenda semanal foi alterada em outra tela. Recarregue antes de registrar.');
    if ((occurrence.data()?.updatedAt || '') !== (lesson.updatedAt || '')) throw new Error('Esta aula mudou em outra tela. Recarregue antes de registrar.');
    if (lesson.status === 'cancelled' || lesson.inRecess) throw new Error('Aulas canceladas ou em recesso não precisam de registro.');
    if (form.weekId && !week.exists()) throw new Error('Esta semana foi removida. Selecione outro material ou crie um novo registro.');
    const existing = week.exists() ? week.data() : {};
    if (week.exists() && (existing.studentId !== lesson.studentId || (existing.course || 'en') !== lesson.course)) throw new Error('O material deve pertencer ao mesmo aluno e idioma.');
    const stamp = new Date().toISOString();
    const date = lesson.start;
    const localDate = dateInZone(date, lesson.timeZone);
    const links = [...(existing.links || [])];
    for (const link of form.links || []) {
      const url = new URL(link.url);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Use um link http ou https para o material.');
      if (!links.some(l => l.url === link.url)) links.push(link);
    }
    const { pending: _p, inRecess: _r, recessTitle: _t, end: _e, ...base } = lesson;
    const material = {
      ...existing, studentId: lesson.studentId, course: lesson.course,
      title: form.title.trim(), description: form.description.trim(), vocabularyNotes: form.vocabulary.trim(),
      task: form.task.trim() ? { ...(existing.task || {}), prompt: form.task.trim(), type: form.taskType || 'text' } : null,
      links, createdAt: existing.createdAt || date, updatedAt: stamp,
      publishedAt: existing.publishedAt || (week.exists() ? existing.createdAt || date : stamp),
      lessonDate: date, year: localDate.slice(0, 4), month: String(Number(localDate.slice(5, 7))),
      lessonIds: [...new Set([...(existing.lessonIds || []), lesson.id])],
      lessonDates: { ...(existing.lessonDates || {}), [lesson.id]: date }
    };
    tx.set(weekRef, { ...material, ...weekTaskNotificationPatch(existing, material, stamp) });
    tx.set(ref, { ...base, weekId: target, recordedAt: stamp, noRecord: false, updatedAt: stamp });
  });
  if (form.task.trim()) void notifyWeekTaskPublished(target);
  return target;
}
