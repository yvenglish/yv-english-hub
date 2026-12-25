import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useLessonSchedule from '../../hooks/useLessonSchedule';
import { dateInZone, meetLink, nextLesson } from '../../data/lessonSchedule';
import { Temporal } from '@js-temporal/polyfill';
import { Video, Clock3, Hourglass, ArrowUpRight } from 'lucide-react';
import './schedule.css';
import './nextLessonCard.css';

export default function NextLessonCard({ weeks = [] }) {
  const { activeCourse, userCourses, setActiveCourse } = useAuth();
  const location = useLocation();
  const cardRef = useRef(null);
  const focusedReminder = useRef(false);
  const { lessons, now, loading, error, retry } = useLessonSchedule();
  const es = activeCourse === 'es';
  const lesson = nextLesson(lessons, now);
  const notice = new URLSearchParams(location.search);
  const fromReminder = notice.get('notice') === 'lesson';
  const requestedCourse = notice.get('course');
  useEffect(() => {
    if (fromReminder && userCourses.includes(requestedCourse) && requestedCourse !== activeCourse) setActiveCourse(requestedCourse);
  }, [fromReminder, requestedCourse, activeCourse, userCourses, setActiveCourse]);
  useEffect(() => {
    if (!fromReminder) { focusedReminder.current = false; return; }
    if (loading || requestedCourse !== activeCourse || focusedReminder.current) return;
    focusedReminder.current = true;
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    cardRef.current?.focus({ preventScroll: true });
  }, [fromReminder, requestedCourse, activeCourse, loading]);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const locale = es ? 'es-ES' : 'pt-BR';
  const date = lesson && new Date(lesson.start);
  const format = options => new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(date);
  const distance = lesson ? Temporal.PlainDate.from(dateInZone(now, zone)).until(Temporal.PlainDate.from(dateInZone(lesson.start, zone))).days : 0;
  const label = Date.parse(lesson?.start) <= now ? (es ? 'En curso' : 'Em andamento') : distance === 0 ? (es ? 'Hoy' : 'Hoje') : distance === 1 ? (es ? 'Mañana' : 'Amanhã') : es ? `En ${distance} días` : `Em ${distance} dias`;
  const week = weeks.find(w => w.id === lesson?.weekId);
  const timeZoneLabel = lesson ? new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(date).find(part => part.type === 'timeZoneName')?.value : '';
  let url = '';
  try { url = meetLink(lesson?.meetUrl); } catch { /* An invalid saved link must not open another site. */ }
  return <section id="next-lesson" ref={cardRef} tabIndex={-1} className="next-lesson next-lesson-card" style={{ scrollMarginTop: 84 }}>
    <div className="next-lesson-head"><p><Video size={15} strokeWidth={1.7} aria-hidden="true" />{es ? 'Próxima clase' : 'Próxima aula'}</p>{lesson && <span className="next-lesson-label">{label}</span>}</div>
    {loading ? <p>{es ? 'Cargando agenda…' : 'Carregando agenda…'}</p> : error ? <p role="alert">{es ? 'No se pudo cargar la agenda. Inténtalo de nuevo.' : 'Não foi possível carregar a agenda. Tente novamente.'}<button className="lesson-secondary" onClick={retry}>{es ? 'Reintentar' : 'Tentar novamente'}</button></p> : !lesson ? <p>{es ? 'La profe todavía no ha programado tu próxima clase.' : 'Sua próxima aula ainda não foi agendada pela teacher.'}</p> : <>
      <div className="lesson-overview">
        <div className="lesson-calendar"><b>{format({ month: 'short' })}</b><strong>{format({ day: '2-digit' })}</strong><span>{format({ weekday: 'short' })}</span></div>
        <div className="lesson-topic"><p>{es ? 'Tu próxima conversación' : 'Sua próxima conversa'}</p><h2>{week?.title || (es ? 'Clase de español' : 'Aula de inglês')}</h2><span>Google Meet</span></div>
      </div>
      <dl className="lesson-details">
        <div><dt><Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />{es ? 'Horario' : 'Horário'}</dt><dd>{format({ hour: '2-digit', minute: '2-digit' })}</dd></div>
        <div><dt><Hourglass size={16} strokeWidth={1.5} aria-hidden="true" />{es ? 'Duración' : 'Duração'}</dt><dd>{lesson.durationMinutes}<small> min</small></dd></div>
      </dl>
      <p className="lesson-zone" title={zone}>{es ? 'Tu hora local' : 'Seu horário local'} <span aria-hidden="true">·</span> {timeZoneLabel}</p>
      {url ? <a className="lesson-join" href={url} target="_blank" rel="noopener noreferrer"><Video size={18} strokeWidth={1.7} aria-hidden="true" /><span>{es ? 'Entrar en clase' : 'Entrar na aula'}</span><ArrowUpRight size={16} aria-hidden="true" /></a> : <p>{es ? 'La profe añadirá el enlace de Meet.' : 'A teacher vai adicionar o link do Meet.'}</p>}
      <div className="lesson-footer">{week && <Link className="lesson-secondary" to="/review" state={{ openWeekId: week.id }}>Ver material <ArrowUpRight size={13} aria-hidden="true" /></Link>}
      <Link className="lesson-secondary" to="/history">{es ? 'Ver mis clases' : 'Ver minhas aulas'} <ArrowUpRight size={13} aria-hidden="true" /></Link></div>
    </>}
  </section>;
}
