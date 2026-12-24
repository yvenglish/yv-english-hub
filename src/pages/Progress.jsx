import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from '../context/AuthContext';
import { visibleBadges, getBadgeText } from '../data/badges';
import { levelProgress } from '../data/xp';
import { STREAK_GOALS, wordStatus } from '../data/srs';
import { getSavedDailyWords } from '../data/dailyVocabulary';
import { inCourse } from '../data/courses';
import { fetchByIds } from '../services/firestoreHelpers';
import ProgressWordDialog from '../components/progress/ProgressWordDialog';
import '../components/schedule/schedule.css';

export default function Progress() {
  const { currentUser, userData, activeCourse, setStreakGoal } = useAuth();
  const es = activeCourse === 'es';
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const [wordView, setWordView] = useState(null);
  useEffect(() => {
    let alive = true; setStats(null); setError(false); setWordView(null);
    (async () => {
      try {
        const [wordsSnap, weeksSnap, dailySnap] = await Promise.all([
          getDocs(collection(db, 'users', currentUser.uid, 'flashcard_progress')),
          getDocs(query(collection(db, 'weeks'), where('studentId', '==', currentUser.uid))),
          getDocs(query(collection(db, 'daily_assignments'), where('studentId', '==', currentUser.uid)))
        ]);
        const personal = getSavedDailyWords(userData, activeCourse);
        const personalIds = new Set(personal.map(w => w.id));
        const global = await fetchByIds('vocabulary_global', wordsSnap.docs.map(d => d.id).filter(id => !personalIds.has(id)), activeCourse);
        const vocabulary = new Map([...global.filter(w => inCourse(w, activeCourse)), ...personal].map(word => [word.id, word]));
        const words = wordsSnap.docs.filter(d => vocabulary.has(d.id)).map(d => ({
          id: d.id, term: vocabulary.get(d.id).term || '', translation: vocabulary.get(d.id).translation || '', mastered: wordStatus(d.data()) === 'mastered'
        })).sort((a, b) => a.term.localeCompare(b.term, activeCourse));
        if (alive) setStats({ words: words.length, mastered: words.filter(word => word.mastered).length, vocabulary: words,
          weeks: weeksSnap.docs.filter(d => inCourse(d.data(), activeCourse)).length,
          daily: dailySnap.docs.filter(d => inCourse(d.data(), activeCourse) && d.data().status === 'completed').length });
      } catch { if (alive) setError(true); }
    })();
    return () => { alive = false; };
  }, [currentUser.uid, activeCourse, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const xp = levelProgress(userData?.xp || 0);
  const goal = userData?.streakGoal || 3;
  const owned = new Set(userData?.badges || []);
  return <main className="hub-page">
    <p className="eyebrow">{es ? 'Tu evolución' : 'Sua evolução'}</p><h1>{es ? 'Progreso' : 'Progress'}</h1>
    <h2>{es ? 'En este idioma' : 'Neste idioma'}</h2>
    {error ? <p role="alert">{es ? 'No se pudo cargar tu progreso.' : 'Não foi possível carregar seu progresso.'}<button onClick={() => setRetry(n => n + 1)}>{es ? 'Reintentar' : 'Tentar novamente'}</button></p> : !stats ? <p>{es ? 'Cargando…' : 'Carregando…'}</p> : <div className="progress-grid">
      {[[stats.weeks, es ? 'materiales de clase' : 'materiais de aula', null], [stats.words, es ? 'palabras estudiadas' : 'palavras estudadas', 'studied'], [stats.mastered, es ? 'palabras consolidadas' : 'palavras consolidadas', 'mastered'], [stats.daily, es ? 'actividades Daily completadas' : 'atividades Daily concluídas', null]].map(([value, label, view]) => view ? (
        <button type="button" className="progress-stat progress-stat-link" key={label} onClick={() => setWordView(view)} aria-haspopup="dialog"><strong>{value}</strong><span>{label}</span><small>{es ? 'Ver palabras' : 'Ver palavras'} <span aria-hidden="true">↗</span></small></button>
      ) : <div className="progress-stat" key={label}><strong>{value}</strong><span>{label}</span></div>)}
    </div>}
    {wordView && stats && <ProgressWordDialog words={stats.vocabulary} masteredOnly={wordView === 'mastered'} course={activeCourse} onClose={() => setWordView(null)} />}
    <h2>{es ? 'Metas y nivel de tu perfil' : 'Metas e nível do seu perfil'}</h2><p style={{ color: 'var(--muted)' }}>{es ? 'El XP, la racha y las insignias reúnen tu actividad de todos los idiomas.' : 'XP, sequência de estudos e conquistas reúnem sua atividade em todos os idiomas.'}</p>
    <div className="progress-grid"><div className="progress-stat"><strong>{es ? 'Nivel' : 'Nível'} {xp.level}</strong><span>{userData?.xp || 0} XP · {xp.toNext} XP {es ? 'para el siguiente nivel' : 'para o próximo nível'}</span><progress max="100" value={xp.pct} style={{ width: '100%', marginTop: 18 }} aria-label={es ? 'Avance de nivel' : 'Avanço de nível'} /></div><div className="progress-stat"><strong>{userData?.currentStreak || 0} / {goal}</strong><span>{es ? 'días seguidos / meta' : 'dias seguidos / meta'}</span><label style={{ display: 'block', marginTop: 14 }}>{es ? 'Cambiar meta' : 'Alterar meta'}<select aria-label={es ? 'Cambiar meta' : 'Alterar meta'} disabled={saving} value={goal} onChange={async e => { setSaving(true); try { await setStreakGoal(Number(e.target.value)); } catch { setError(true); } finally { setSaving(false); } }}>{STREAK_GOALS.map(g => <option key={g} value={g}>{g} {es ? 'días' : 'dias'}</option>)}</select></label></div></div>
    <h2>{es ? 'Logros' : 'Conquistas'}</h2><div className="progress-badges">{visibleBadges().map(b => <article key={b.id} className="progress-badge" style={{ opacity: owned.has(b.id) ? 1 : .5 }}><span style={{ fontSize: '2rem', filter: owned.has(b.id) ? undefined : 'grayscale(1)' }}>{b.icon}</span><h3>{getBadgeText(b, activeCourse).title}</h3><small>{getBadgeText(b, activeCourse).description}</small><small>{owned.has(b.id) ? (es ? 'Conseguido' : 'Conquistado') : (es ? 'Por conseguir' : 'A conquistar')}</small></article>)}</div>
    <p><Link className="lesson-secondary" to="/viagem">{es ? 'Mi viaje' : 'Minha viagem'}</Link><Link className="lesson-secondary" to="/history">{es ? 'Historial de clases' : 'Histórico de aulas'}</Link></p>
  </main>;
}
