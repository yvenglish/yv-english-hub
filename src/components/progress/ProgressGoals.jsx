import { useState } from 'react';
import { GraduationCap, Flame, Pencil } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { levelProgress } from '../../data/xp';
import { STREAK_GOALS } from '../../data/srs';
import './progress.css';

export default function ProgressGoals() {
  const { userData, activeCourse, setStreakGoal } = useAuth();
  const es = activeCourse === 'es';
  const xp = levelProgress(userData?.xp || 0);
  const goal = userData?.streakGoal || 3;
  const streak = userData?.currentStreak || 0;
  const [editing, setEditing] = useState(false);
  const [draftGoal, setDraftGoal] = useState(goal);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const options = [...new Set([...STREAK_GOALS, goal])].sort((a, b) => a - b);
  const goalProgress = Math.min(100, Math.round(streak / goal * 100));
  const days = number => es ? `${number} ${number === 1 ? 'día' : 'días'}` : `${number} ${number === 1 ? 'dia' : 'dias'}`;
  const save = async () => {
    if (saving || !options.includes(draftGoal)) return;
    setSaving(true); setError(false);
    try { await setStreakGoal(draftGoal); setEditing(false); setSaved(true); }
    catch { setError(true); }
    finally { setSaving(false); }
  };

  return <div className="progress-grid progress-details">
    <section className="progress-detail-card progress-level-card">
      <h3 className="progress-detail-label"><GraduationCap size={18} strokeWidth={1.6} aria-hidden="true" />{es ? 'Nivel actual' : 'Nível atual'}</h3>
      <div className="progress-level-heading"><strong>{es ? 'Nivel' : 'Nível'} {xp.level}</strong><span>{es ? 'Siguiente' : 'Próximo'}: {xp.level + 1}</span></div>
      <div className="progress-track" role="progressbar" aria-label={es ? 'Avance de nivel' : 'Avanço de nível'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={xp.pct} aria-valuetext={`${xp.current} / ${xp.needed} XP`}><span style={{ width: `${xp.pct}%` }} /></div>
      <div className="progress-level-footer"><span>{userData?.xp || 0} XP</span><strong>{es ? `Faltan ${xp.toNext} XP` : `Faltam ${xp.toNext} XP`}</strong></div>
    </section>

    <section className="progress-detail-card progress-goal-card" aria-label={es ? 'Meta de estudio' : 'Meta de estudo'}>
      <div className="progress-goal-heading"><h3 className="progress-detail-label"><Flame size={18} strokeWidth={1.6} aria-hidden="true" />{es ? 'Constancia' : 'Constância'}</h3>{!editing && <button className="progress-edit-goal" type="button" onClick={() => { setDraftGoal(goal); setEditing(true); setSaved(false); setError(false); }}><Pencil size={13} aria-hidden="true" />{es ? 'Cambiar meta' : 'Alterar meta'}</button>}</div>
      <div className="progress-goal-summary"><div><strong>{streak}<span> / {goal}</span></strong><p>{es ? (streak === 1 ? 'día seguido' : 'días seguidos') : (streak === 1 ? 'dia seguido' : 'dias seguidos')}</p></div><span className="progress-goal-target">Meta<strong>{days(goal)}</strong></span></div>
      <div className="progress-track" role="progressbar" aria-label={es ? 'Avance de la meta' : 'Avanço da meta'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalProgress} aria-valuetext={`${days(streak)} / ${days(goal)}`}><span style={{ width: `${goalProgress}%` }} /></div>
      <p className="progress-goal-remaining">{streak >= goal ? (es ? '¡Meta alcanzada!' : 'Meta atingida!') : (es ? `Te quedan ${days(goal - streak)} para alcanzar tu meta.` : `Faltam ${days(goal - streak)} para atingir sua meta.`)}</p>
      {saved && <p className="progress-goal-saved" role="status">{es ? 'Meta actualizada.' : 'Meta atualizada.'}</p>}
      {editing && <div className="progress-goal-editor">
        <p>{es ? '¿Cuántos días seguidos quieres estudiar?' : 'Quantos dias seguidos você quer estudar?'}</p>
        <div className="progress-goal-options" role="group" aria-label={es ? 'Elegir meta' : 'Escolher meta'}>{options.map(value => <button type="button" key={value} aria-pressed={draftGoal === value} disabled={saving} onClick={() => setDraftGoal(value)}>{days(value)}</button>)}</div>
        <small>{es ? 'Cambiar la meta no reinicia tu racha.' : 'Alterar a meta não reinicia sua sequência.'}</small>
        {error && <p className="progress-goal-error" role="alert">{es ? 'No se pudo guardar la meta. Inténtalo de nuevo.' : 'Não foi possível salvar a meta. Tente novamente.'}</p>}
        <div className="progress-goal-actions"><button className="progress-goal-cancel" type="button" disabled={saving} onClick={() => { setEditing(false); setError(false); }}>Cancelar</button><button className="progress-goal-save" type="button" disabled={saving || draftGoal === goal} onClick={save}>{saving ? (es ? 'Guardando…' : 'Salvando…') : (es ? 'Guardar meta' : 'Salvar meta')}</button></div>
      </div>}
    </section>
  </div>;
}
