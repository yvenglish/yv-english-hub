import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useLessonSchedule from '../../hooks/useLessonSchedule';
import { dateInZone, meetLink, nextLesson } from '../../data/lessonSchedule';
import { Temporal } from '@js-temporal/polyfill';
import './schedule.css';

export default function NextLessonCard({ weeks = [] }) {
  const { activeCourse } = useAuth();
  const { lessons, now, loading, error, retry } = useLessonSchedule();
  const es = activeCourse === 'es';
  const lesson = nextLesson(lessons, now);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const locale = es ? 'es-ES' : 'pt-BR';
  const date = lesson && new Date(lesson.start);
  const format = options => new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(date);
  const distance = lesson ? Temporal.PlainDate.from(dateInZone(now, zone)).until(Temporal.PlainDate.from(dateInZone(lesson.start, zone))).days : 0;
  const label = Date.parse(lesson?.start) <= now ? (es ? 'En curso' : 'Em andamento') : distance === 0 ? (es ? 'Hoy' : 'Hoje') : distance === 1 ? (es ? 'Mañana' : 'Amanhã') : es ? `En ${distance} días` : `Em ${distance} dias`;
  const week = weeks.find(w => w.id === lesson?.weekId);
  let url = '';
  try { url = meetLink(lesson?.meetUrl); } catch { /* An invalid saved link must not open another site. */ }
  return <section className="next-lesson">
    <div className="next-lesson-head"><p>{es ? 'Próxima clase' : 'Próxima aula'}</p>{lesson && <span className="next-lesson-label">{label}</span>}</div>
    {loading ? <p>{es ? 'Cargando agenda…' : 'Carregando agenda…'}</p> : error ? <p role="alert">{es ? 'No se pudo cargar la agenda. Inténtalo de nuevo.' : 'Não foi possível carregar a agenda. Tente novamente.'}<button className="lesson-secondary" onClick={retry}>{es ? 'Reintentar' : 'Tentar novamente'}</button></p> : !lesson ? <p>{es ? 'La profe todavía no ha programado tu próxima clase.' : 'Sua próxima aula ainda não foi agendada pela teacher.'}</p> : <>
      <div className="lesson-calendar"><b>{format({ month: 'short' })}</b><strong>{format({ day: '2-digit' })}</strong><span>{format({ weekday: 'short' })}</span></div>
      <h2>{week?.title || (es ? 'Tu encuentro con la profe' : 'Seu encontro com a teacher')}</h2>
      <div className="lesson-facts"><span>{es ? 'Horario' : 'Horário'}<br/><strong>{format({ hour: '2-digit', minute: '2-digit' })}</strong></span><span>{es ? 'Duración' : 'Duração'}<br/><strong>{lesson.durationMinutes} min</strong></span></div>
      <p style={{ color: 'var(--muted)', fontSize: '.8rem' }}>{es ? 'Tu zona horaria' : 'Seu fuso horário'}: {zone}</p>
      {url ? <a className="lesson-join" href={url} target="_blank" rel="noopener noreferrer">{es ? 'Entrar en clase' : 'Entrar na aula'}</a> : <p>{es ? 'La profe añadirá el enlace de Meet.' : 'A teacher vai adicionar o link do Meet.'}</p>}
      {week && <Link className="lesson-secondary" to="/review" state={{ openWeekId: week.id }}>{es ? 'Ver material' : 'Ver material'}</Link>}
      <Link className="lesson-secondary" to="/history">{es ? 'Ver mis clases' : 'Ver minhas aulas'}</Link>
    </>}
  </section>;
}
