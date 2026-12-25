import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpRight, CheckCheck, MessageSquareText, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTaskReviews } from '../../context/useTaskReviews';
import { taskReviewVersion } from '../../data/taskReviews';
import { getTaskTypeLabel } from '../../data/production';
import TaskFeedback from '../production/TaskFeedback';
import './correctedTasks.css';

function ReviewDialog({ review, course, onClose, markSeen }) {
  const dialogRef = useRef(null);
  const [readError, setReadError] = useState(false);
  const es = course === 'es';
  const version = taskReviewVersion(review);
  useEffect(() => {
    const dialog = dialogRef.current;
    const focusBefore = document.activeElement;
    const overflowBefore = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => { dialog.close(); document.body.style.overflow = overflowBefore; focusBefore?.focus(); };
  }, []);
  useEffect(() => {
    let alive = true;
    setReadError(false);
    markSeen(review).catch(() => { if (alive) setReadError(true); });
    return () => { alive = false; };
  }, [review.id, version, markSeen]); // eslint-disable-line react-hooks/exhaustive-deps
  return <dialog ref={dialogRef} className="task-review-dialog" aria-labelledby="task-review-title" onCancel={onClose} onClose={onClose}>
    <header><div><p className="eyebrow">{es ? 'Tu tarea corregida' : 'Sua tarefa corrigida'}</p><h2 id="task-review-title">{review.weekTitle || (es ? 'Tarea de clase' : 'Tarefa da aula')}</h2></div><button type="button" onClick={onClose} aria-label={es ? 'Cerrar corrección' : 'Fechar correção'}><X size={22} aria-hidden="true" /></button></header>
    <TaskFeedback feedback={review.feedback} course={course} />
    <div className="task-review-answer"><h3>{es ? 'Lo que enviaste' : 'O que você enviou'}</h3>{review.prompt && <p className="task-review-prompt">{review.prompt}</p>}{review.text && <p>{review.text}</p>}{review.audioUrl && <audio controls src={review.audioUrl} />}</div>
    {readError && <p role="alert">{es ? 'No se pudo marcar como vista.' : 'Não foi possível marcar como vista.'} <button type="button" onClick={() => markSeen(review).then(() => setReadError(false)).catch(() => setReadError(true))}>{es ? 'Reintentar' : 'Tentar novamente'}</button></p>}
    <button className="task-review-done" type="button" onClick={onClose}>{es ? 'Volver a Progreso' : 'Voltar ao Progress'}</button>
  </dialog>;
}

export default function CorrectedTasks() {
  const { activeCourse, userCourses, setActiveCourse } = useAuth();
  const { reviews, allReviews, unreadCount, unread, loading, error, retry, markSeen } = useTaskReviews();
  const [params, setParams] = useSearchParams();
  const id = params.get('review');
  const requestedCourse = params.get('course');
  const target = allReviews.find(task => task.id === id);
  const targetCourse = target ? target.course || 'en' : requestedCourse;
  useEffect(() => {
    if (id && userCourses.includes(targetCourse) && targetCourse !== activeCourse) setActiveCourse(targetCourse);
  }, [id, targetCourse, userCourses, activeCourse, setActiveCourse]);
  const selected = reviews.find(task => task.id === id);
  const es = activeCourse === 'es';
  const close = () => setParams(previous => { const next = new URLSearchParams(previous); next.delete('review'); next.delete('course'); return next; }, { replace: true });
  if (loading) return null;
  if (error) return <section className="task-corrections"><p role="alert">{es ? 'No se pudieron cargar tus correcciones.' : 'Não foi possível carregar suas correções.'} <button type="button" onClick={retry}>{es ? 'Reintentar' : 'Tentar novamente'}</button></p></section>;
  if (!reviews.length && !id) return null;
  return <section id="task-corrections" className="task-corrections" aria-labelledby="task-corrections-title">
    <div className="task-corrections-heading"><div><p className="eyebrow">{es ? 'De la profe para ti' : 'Da teacher para você'}</p><h2 id="task-corrections-title">{es ? 'Tareas corregidas' : 'Tarefas corrigidas'}</h2></div><MessageSquareText size={25} aria-hidden="true" /></div>
    <p className="task-corrections-summary" role="status">{unreadCount ? (es ? `${unreadCount} ${unreadCount === 1 ? 'corrección nueva' : 'correcciones nuevas'} para ti.` : `${unreadCount} ${unreadCount === 1 ? 'nova correção' : 'novas correções'} para você.`) : (es ? 'Ya has visto todas tus correcciones.' : 'Você já viu todas as suas correções.')}</p>
    {id && !selected && (!userCourses.includes(targetCourse) || targetCourse === activeCourse) && <p role="alert">{es ? 'Esta corrección no está disponible.' : 'Esta correção não está disponível.'}</p>}
    <div className="task-corrections-list">{[...reviews].sort((a, b) => Number(unread(b)) - Number(unread(a))).map(task => <button type="button" key={task.id} className={`task-correction-item${unread(task) ? ' is-unread' : ''}`} aria-haspopup="dialog" onClick={() => setParams({ review: task.id, course: activeCourse })}>
      <span className="task-correction-icon">{unread(task) ? <MessageSquareText size={20} aria-hidden="true" /> : <CheckCheck size={20} aria-hidden="true" />}</span>
      <span className="task-correction-details"><strong>{task.weekTitle || (es ? 'Tarea de clase' : 'Tarefa da aula')}</strong><small>{getTaskTypeLabel(task.type, activeCourse)}{task.reviewedAt && !Number.isNaN(Date.parse(task.reviewedAt)) ? ` · ${new Date(task.reviewedAt).toLocaleDateString(es ? 'es-ES' : 'pt-BR', { day: '2-digit', month: 'short' })}` : ''}</small><span className="task-correction-state">{unread(task) ? (es ? 'Nueva · Ver corrección' : 'Nova · Ver correção') : (es ? 'Vista · Volver a ver' : 'Vista · Ver novamente')}</span></span><ArrowUpRight size={18} aria-hidden="true" />
    </button>)}</div>
    {selected && <ReviewDialog key={selected.id} review={selected} course={activeCourse} onClose={close} markSeen={markSeen} />}
  </section>;
}
