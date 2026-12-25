import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, LockKeyhole, BookOpenText, RotateCcw, Flame, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { UI_TEXTS } from '../../data/uiTexts';
import { getSavedDailyWords } from '../../data/dailyVocabulary';
import { inCourse } from '../../data/courses';
import { REVIEW_BATCH_SIZE } from '../../data/srs';
import { fetchByIds } from '../../services/firestoreHelpers';

export default function HomeTodayChecklist({ day, dailyAvailable, dailyAssignment, dailyFetching, dailyError, hasNextPending }) {
  const { currentUser, userData, activeCourse, getDueFlashcards, reviewBatchesToday } = useAuth();
  const navigate = useNavigate();
  const h = UI_TEXTS[activeCourse];
  const es = activeCourse === 'es';
  const locked = userData?.plan === 'Foundation';
  const [due, setDue] = useState(null);
  const scope = `${currentUser?.uid}:${activeCourse}:${day}`;
  const personalWords = getSavedDailyWords(userData, activeCourse);
  const personalKey = personalWords.map(w => w.id).join(',');
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const progress = await getDueFlashcards();
        const personal = new Set(personalWords.map(w => w.id));
        const global = await fetchByIds('vocabulary_global', progress.map(w => w.wordId).filter(id => !personal.has(id)), activeCourse);
        const ids = new Set([...personal, ...global.filter(w => inCourse(w, activeCourse)).map(w => w.id)]);
        if (alive) setDue({ scope, count: progress.filter(w => ids.has(w.wordId)).length });
      } catch { if (alive) setDue({ scope, error: true }); }
    })();
    return () => { alive = false; };
  }, [scope, reviewBatchesToday, personalKey, userData?.wordsStudiedToday]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = due?.scope === scope ? due.count : null;
  const reviewError = due?.scope === scope && due.error;
  const dailyDone = !locked && !dailyFetching && !dailyError && dailyAssignment?.status === 'completed' && !hasNextPending;
  const reviewDone = !reviewError && (reviewBatchesToday > 0 || count === 0);
  const doneText = es ? 'Completado' : 'Concluído';
  const loadingText = es ? 'Cargando…' : 'Carregando…';
  const dailyStatus = locked ? h.todayDailyLocked : dailyFetching ? loadingText : dailyError ? h.dailyRetry : dailyDone ? doneText : dailyAssignment ? (es ? 'Para hoy' : 'Para fazer hoje') : dailyAvailable ? (es ? 'Texto disponible' : 'Texto disponível') : (es ? 'Sin texto nuevo hoy' : 'Sem novo texto hoje');
  const reviewStatus = reviewError ? h.dailyRetry : reviewDone ? (reviewBatchesToday > 0 ? doneText : es ? 'Al día' : 'Em dia') : count == null ? loadingText : es ? `${Math.min(count, REVIEW_BATCH_SIZE)} palabras para hoy` : `${Math.min(count, REVIEW_BATCH_SIZE)} palavras para hoje`;
  const items = [
    { key: 'daily', label: h.todayDaily, status: dailyStatus, done: dailyDone, locked, Icon: BookOpenText, focus: 'daily-panel' },
    { key: 'review', label: h.todayReview, status: reviewStatus, done: reviewDone, Icon: RotateCcw, focus: 'review-vocabulary-panel' }
  ];
  return <aside className="home-today-checklist" aria-label={h.todayKicker}>
    <div className="home-today-heading"><p>{h.todayKicker}</p><span>{Number(dailyDone) + Number(reviewDone)} / {locked ? 1 : 2}</span></div>
    <div className="home-today-items">{items.map(({ key, label, status, done, locked: isLocked, Icon, focus }) => <button key={key} type="button" data-checklist-item={key} data-completed={done ? 'true' : 'false'} className={`home-today-item${done ? ' is-done' : ''}`} onClick={() => navigate('/review', { state: { focus } })}>
      <Icon className="home-today-icon" size={20} strokeWidth={1.7} aria-hidden="true" /><span className="home-today-copy"><strong>{label}</strong><small>{status}</small></span>
      <span className={`home-today-check${done ? ' is-checked' : ''}`} aria-hidden="true">{isLocked ? <LockKeyhole size={14} /> : done ? <Check size={17} strokeWidth={2.5} /> : null}</span>
    </button>)}</div>
    <button className="home-today-streak" type="button" onClick={() => navigate('/progress')}><span><Flame size={19} aria-hidden="true" />{h.todayStreak}</span><strong>{h.todayStreakDays(userData?.currentStreak || 0)}</strong><ArrowUpRight size={14} aria-hidden="true" /></button>
  </aside>;
}
