import { ArrowUpRight, BookOpen, CalendarDays } from 'lucide-react';
import { Link } from 'react-router-dom';
import { latestPublishedWeek } from '../../data/weekTasks';
import './latestLesson.css';

export default function LatestLessonCard({ weeks, submissions, course, onOpen, error, onRetry }) {
  const es = course === 'es';
  const latest = latestPublishedWeek(weeks);
  if (!latest && !error) return null;
  const week = latest?.week;
  const status = week?.task ? submissions[week.id]?.status : null;
  const taskLabel = !week?.task ? null : ['reviewed', 'corrected'].includes(status)
    ? (es ? 'Tarea corregida' : 'Tarefa corrigida') : status === 'submitted'
      ? (es ? 'Tarea enviada' : 'Tarefa enviada') : (es ? 'Tarea para practicar' : 'Tarefa para praticar');
  return <section className="latest-lesson" aria-labelledby="latest-lesson-heading">
    <div className="latest-lesson-heading"><span className="latest-lesson-icon"><BookOpen size={23} aria-hidden="true" /></span><p>{es ? 'Retoma desde aquí' : 'Continue de onde parou'}</p><Link to="/history">{es ? 'Historial' : 'Histórico'}<ArrowUpRight size={15} aria-hidden="true" /></Link></div>
    <h2 id="latest-lesson-heading">{es ? 'Última clase publicada' : 'Última aula publicada'}</h2>
    {error ? <p role="alert">{es ? 'No se pudo cargar la clase.' : 'Não foi possível carregar a aula.'} <button type="button" onClick={onRetry}>{es ? 'Intentar de nuevo' : 'Tentar novamente'}</button></p> : <>
      <div className="latest-lesson-meta"><span><CalendarDays size={14} aria-hidden="true" />{es ? 'Publicada el' : 'Publicada em'} <time dateTime={new Date(latest.date).toISOString()}>{new Intl.DateTimeFormat(es ? 'es-ES' : 'pt-BR', { day: 'numeric', month: 'short' }).format(latest.date)}</time></span>{taskLabel && <span className="latest-lesson-status">{taskLabel}</span>}</div>
      <h3>{week.title}</h3><p className="latest-lesson-description">{week.description}</p>
      <button type="button" className="latest-lesson-open" onClick={() => onOpen(week)}>{week.task ? (es ? 'Ver clase y tarea' : 'Ver aula e tarefa') : (es ? 'Ver material de la clase' : 'Ver material da aula')}<ArrowUpRight size={18} aria-hidden="true" /></button>
    </>}
  </section>;
}
