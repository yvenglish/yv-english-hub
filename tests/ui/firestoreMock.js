// In-memory fixtures used only by the separate UI test server. No Firebase project is contacted.
const today = '2026-12-24';
const data = new Map();
const put = (key, value) => data.set(key, value);
export const students = [
  { id: 'u1', name: 'Aluno Teste', email: 'teste@example.com', active: true, plan: 'Fluency', courses: ['en', 'es'] },
  { id: 'u2', name: 'Performance Teste', active: true, plan: 'Performance', courses: ['en'] },
  { id: 'u3', name: 'Foundation Teste', active: true, plan: 'Foundation', courses: ['en'] }
];
for (const student of students) put(`users/${student.id}`, { ...student, xp: 120, currentStreak: 2, streakGoal: 3, badges: ['streak_3'], libraryProgress: [], completedExtraContents: [] });
for (let i = 1; i <= 4; i++) put(`weeks/w${i}`, { studentId: 'u1', course: 'en', title: `Aula ${i}`, description: `Material ${i}`, createdAt: `2026-12-${10 + i}T20:00:00Z`, links: [{ type: 'link', title: 'Material preservado', url: 'https://example.com/material' }], task: { type: 'text', prompt: `Tarefa ${i}` } });
put('weeks/wes', { studentId: 'u1', course: 'es', title: 'Pronombres', description: 'Material en español', createdAt: '2026-12-15T20:00:00Z' });
put('submissions/w4', { studentId: 'u1', course: 'en', status: 'submitted' });
put('lesson_series/s1', { studentId: 'u1', course: 'en', plan: 'Fluency', updatedAt: 'v1', rules: [{ from: '2026-12-22', weekdays: [2, 4], time: '19:00', timeZone: 'America/Sao_Paulo', durationMinutes: 60, meetUrl: 'https://meet.google.com/abc-defg-hij', weekId: 'w1' }] });
put('lesson_series/ses', { studentId: 'u1', course: 'es', plan: 'Fluency', updatedAt: 'es1', rules: [{ from: '2026-12-24', weekdays: [4], time: '21:00', timeZone: 'America/Sao_Paulo', durationMinutes: 60, meetUrl: 'https://meet.google.com/abc-defg-hij', weekId: 'wes' }] });
for (let i = 1; i <= 8; i++) {
  put(`vocabulary_global/v${i}`, { term: `word ${i}`, translation: `palavra ${i}`, course: 'en' });
  put(`users/u1/flashcard_progress/v${i}`, { nextReviewDate: i === 8 ? '2027-01-01' : today, repetitions: i % 3, wordId: `v${i}` });
}
put('users/u1/flashcard_progress/esword', { nextReviewDate: '2027-01-01', repetitions: 2, wordId: 'esword' });
put('vocabulary_global/esword', { term: 'casa', translation: 'casa', course: 'es' });
put('decks/d1', { title: 'Meu deck', description: 'Deck completo', course: 'en', wordIds: Array.from({ length: 8 }, (_, i) => `v${i + 1}`) });
put('vocab_assignments/a1', { studentId: 'u1', course: 'en', type: 'deck', deckId: 'd1' });
put('daily_bank/b1', { course: 'en', title: 'Dinner plans', content: 'I [cancel](cancelar) dinner with a friend.', questions: [{ questionText: 'What do I cancel?', options: { A: 'Dinner', B: 'Work', C: 'A class', D: 'A trip' }, correctOption: 'A' }] });
put('daily_assignments/a1', { studentId: 'u1', course: 'en', contentId: 'b1', scheduledDate: today, status: 'pending' });

const watchers = new Set();
export const collection = (_db, ...segments) => ({ path: segments.join('/') });
export const doc = (base, ...segments) => ({ path: segments.length ? [base?.path, ...segments].filter(Boolean).join('/') : `${base.path}/new_${data.size}` });
export const where = (key, op, value) => ({ key, op, value });
export const query = (ref, ...filters) => ({ ...ref, filters });
export const documentId = () => '__name__';
const entry = (key, value) => ({ id: key.split('/').at(-1), exists: () => value !== undefined, data: () => structuredClone(value) });
export const getDoc = async ref => entry(ref.path, data.get(ref.path));
export const getDocs = async ref => {
  const prefix = `${ref.path}/`;
  const docs = [...data].filter(([key, value]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/') && (ref.filters || []).every(f => {
    const field = f.key === '__name__' ? key.split('/').at(-1) : value[f.key];
    if (f.op === '==') return field === f.value;
    if (f.op === 'in') return f.value.includes(field);
    if (f.op === '<=') return field <= f.value;
    if (f.op === '>=') return field >= f.value;
    if (f.op === 'array-contains-any') return (field || []).some(x => f.value.includes(x));
    return true;
  })).map(([key, value]) => entry(key, value));
  return { docs, size: docs.length, empty: docs.length === 0 };
};
export const getDocsFromServer = getDocs;
const notify = () => watchers.forEach(fn => fn());
export const setDoc = async (ref, value, options) => { data.set(ref.path, options?.merge ? { ...data.get(ref.path), ...value } : structuredClone(value)); notify(); };
export const updateDoc = async (ref, value) => setDoc(ref, value, { merge: true });
export const addDoc = async (ref, value) => { const target = doc(ref); await setDoc(target, value); return target; };
export const deleteDoc = async ref => { data.delete(ref.path); notify(); };
export const onSnapshot = (ref, callback) => { const update = () => (ref.path.split('/').length % 2 ? getDocs(ref) : getDoc(ref)).then(callback); watchers.add(update); update(); return () => watchers.delete(update); };
export const runTransaction = async (_db, callback) => {
  const writes = [];
  const value = await callback({ get: getDoc, set: (ref, payload, options) => writes.push([ref.path, options?.merge ? { ...data.get(ref.path), ...structuredClone(payload) } : structuredClone(payload)]) });
  if (window.mock.failNextCommit) { window.mock.failNextCommit = false; throw new Error('Falha simulada de conexão'); }
  writes.forEach(([key, payload]) => data.set(key, payload)); notify(); return value;
};
export const arrayUnion = (...values) => values;
window.mock = { data, getDocs, getDoc, setDoc, failNextCommit: false };
