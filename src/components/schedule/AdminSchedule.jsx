import { useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { db } from '../../config/firebase';
import AdminModal from '../admin/AdminModal';
import { getUserCourses } from '../../data/courses';
import { dateInZone, DEFAULT_TIME_ZONE, durationForPlan, editSeriesRules, expandLessons, toInstant, validateRule } from '../../data/lessonSchedule';
import { loadAdminSchedule, saveLessonException, saveLessonSeries, saveQuickRecord } from '../../services/lessonService';
import './schedule.css';

const blankRule = () => ({ from: dateInZone(Date.now()), until: '', weekdays: [new Date(`${dateInZone(Date.now())}T12:00:00`).getDay() || 7], time: '19:00', timeZone: DEFAULT_TIME_ZONE, durationMinutes: 60, meetUrl: '', weekId: '' });
const dayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const labelDate = l => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone: l.timeZone }).format(new Date(l.start));

export default function AdminSchedule({ students, weeks, course, studentId = '', compact = false, onSaved }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [filterStudent, setFilterStudent] = useState(studentId);
  const [month, setMonth] = useState(dateInZone(Date.now()).slice(0, 7));
  const [editor, setEditor] = useState(null);
  const [record, setRecord] = useState(null);
  const [recess, setRecess] = useState(null);
  const [now, setNow] = useState(Date.now());
  const reload = async () => { setData(await loadAdminSchedule(course)); };
  useEffect(() => {
    let alive = true;
    setData(null); setError(''); setEditor(null); setRecord(null); setRecess(null);
    loadAdminSchedule(course).then(d => { if (alive) setData(d); }).catch(() => { if (alive) setError('Não foi possível carregar a agenda. Confira a conexão e as permissões do Firebase.'); });
    return () => { alive = false; };
  }, [course]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const eligible = students.filter(s => s.active && getUserCourses(s).includes(course));
  const lessons = useMemo(() => data ? expandLessons(data.series.map(s => ({ ...s, plan: students.find(u => u.id === s.studentId)?.plan || s.plan })), data.exceptions, data.breaks, { now }) : [], [data, students, now]);
  const filtered = lessons.filter(l => !filterStudent || l.studentId === filterStudent);
  const pending = filtered.filter(l => l.pending);
  const visible = filtered.filter(l => dateInZone(l.start, l.timeZone).startsWith(month));
  const studentName = id => students.find(s => s.id === id)?.name || 'Aluno';
  const run = async action => {
    setBusy(true); setError(''); setNotice('');
    try { await action(); await reload(); onSaved?.(); setNotice('Alterações salvas.'); return true; }
    catch (err) { setError(err.message || 'Não foi possível salvar. Tente novamente.'); return false; }
    finally { setBusy(false); }
  };
  const openEditor = lesson => {
    setError('');
    setEditor(lesson ? { lesson, studentId: lesson.studentId, scope: 'one', rule: { ...lesson, from: dateInZone(lesson.start, lesson.timeZone), time: new Intl.DateTimeFormat('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: lesson.timeZone }).format(new Date(lesson.start)) } } : { studentId: filterStudent || eligible[0]?.id || '', scope: 'all', rule: blankRule() });
  };
  const openRecord = l => {
    const week = weeks.find(w => w.id === l.weekId);
    setError(''); setRecord({ lesson: l, weekId: l.weekId || '', title: week?.title || '', description: week?.description || '', vocabulary: week?.vocabularyNotes || '', task: week?.task?.prompt || '', taskType: week?.task?.type || 'text', url: '', linkTitle: '' });
  };
  const saveEditor = async event => {
    event.preventDefault();
    const s = students.find(s => s.id === editor.studentId);
    await run(async () => {
      if (!s || !getUserCourses(s).includes(course)) throw new Error('Selecione um aluno deste idioma.');
      const rule = validateRule(editor.lesson && editor.scope === 'one' ? { ...editor.rule, until: '' } : editor.rule, s.plan);
      if (rule.weekId && !weeks.some(w => w.id === rule.weekId && w.studentId === s.id && (w.course || 'en') === course)) throw new Error('Selecione uma semana deste aluno e idioma.');
      if (editor.lesson && editor.scope === 'one') {
        await saveLessonException(editor.lesson, { start: toInstant(rule.from, rule.time, rule.timeZone), timeZone: rule.timeZone, durationMinutes: rule.durationMinutes, plan: s.plan, meetUrl: rule.meetUrl, weekId: rule.weekId, status: 'scheduled' });
      } else if (editor.lesson) {
        const series = data.series.find(x => x.id === editor.lesson.seriesId);
        const rules = editSeriesRules(series, rule, editor.scope, editor.lesson.originalDate);
        // A series edit cannot erase detached exceptions or records.
        await saveLessonSeries(series.id, { studentId: s.id, course, plan: s.plan, rules }, series.updatedAt);
      } else {
        await saveLessonSeries(null, { studentId: s.id, course, plan: s.plan, rules: [rule] });
      }
      setEditor(null);
    });
  };
  const cancel = l => {
    if (!window.confirm(`Desmarcar a aula de ${studentName(l.studentId)} em ${labelDate(l)}? As próximas continuam iguais.`)) return;
    run(() => saveLessonException(l, { status: 'cancelled' }));
  };
  const restore = l => run(async () => {
    const series = data.series.find(s => s.id === l.seriesId);
    const rule = [...series.rules].reverse().find(r => r.from <= l.originalDate && (!r.until || r.until >= l.originalDate));
    if (!rule) throw new Error('Esta ocorrência não pertence mais à série atual. Use Editar para agendá-la.');
    await saveLessonException(l, { start: toInstant(l.originalDate, rule.time, rule.timeZone), timeZone: rule.timeZone, durationMinutes: durationForPlan(l.plan, rule.durationMinutes), meetUrl: rule.meetUrl, status: 'scheduled' });
  });
  const saveRecord = async e => {
    e.preventDefault();
    await run(async () => {
      if (!record.title.trim() || !record.description.trim()) throw new Error('Preencha o tema e o que foi trabalhado.');
      await saveQuickRecord(record.lesson, { ...record, links: record.url.trim() ? [{ type: 'link', title: record.linkTitle.trim() || 'Material da aula', url: record.url.trim() }] : [] });
      setRecord(null);
    });
  };
  const rows = list => list.map(l => <article key={l.id} className="agenda-row">
    <div><strong>{studentName(l.studentId)}</strong><p>{labelDate(l)} · {l.durationMinutes} min</p><small>{l.timeZone} · {l.inRecess ? `Recesso: ${l.recessTitle}` : l.status === 'cancelled' ? 'Cancelada' : l.recordedAt ? 'Registrada no histórico' : l.noRecord ? 'Sem registro necessário' : l.pending ? 'Registro pendente' : 'Agendada'}</small>{l.weekId && <p>{weeks.find(w => w.id === l.weekId)?.title || 'Material vinculado'}</p>}</div>
    <div className="agenda-actions">
      {!l.inRecess && l.status !== 'cancelled' && Date.parse(l.end) <= now && <button disabled={busy} onClick={() => openRecord(l)}>{l.recordedAt ? 'Editar registro' : 'Registrar aula'}</button>}
      {l.pending && <button disabled={busy} onClick={() => run(() => saveLessonException(l, { noRecord: true }))}>Não precisa de registro</button>}
      {l.noRecord && <button disabled={busy} onClick={() => run(() => saveLessonException(l, { noRecord: false }))}>Solicitar registro</button>}
      {!compact && <><button disabled={busy} onClick={() => openEditor(l)}>Editar / remarcar</button><button disabled={busy} onClick={() => restore(l)}>Voltar ao horário habitual</button>{l.status !== 'cancelled' && <button disabled={busy} onClick={() => cancel(l)}>Desmarcar</button>}</>}
    </div>
  </article>);
  const err = error && <p className="agenda-error" role="alert">{error}</p>;
  return <section className="agenda-admin" aria-label="Agenda e registros de aula">
    <div className="agenda-heading"><div><p className="eyebrow">{compact ? 'Após a aula' : 'Agenda de aulas'}</p><h2>{compact ? `${pending.length} aulas aguardando registro` : 'Encontros e materiais'}</h2></div>{!compact && <div className="agenda-actions"><button disabled={busy || !data || !eligible.length} onClick={() => openEditor(null)}>+ Agendar aula</button><button disabled={busy || !data} onClick={() => setRecess({ studentId: filterStudent || 'all', from: dateInZone(now), until: dateInZone(now), title: '' })}>Cadastrar recesso</button></div>}</div>
    {err}{notice && <p role="status">{notice}</p>}
    {!data ? <p>{error ? 'Agenda indisponível.' : 'Carregando agenda…'}</p> : <>
      {!compact && <div className="agenda-actions">{!studentId && <label>Aluno<select aria-label="Aluno" value={filterStudent} onChange={e => setFilterStudent(e.target.value)}><option value="">Todos</option>{eligible.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}<label>Mês<input type="month" value={month} onChange={e => setMonth(e.target.value)} /></label></div>}
      <details open className="agenda-pending"><summary>Registros pendentes ({pending.length})</summary>{pending.length ? rows(pending) : <p>Nenhuma aula aguardando registro.</p>}</details>
      {!compact && <><h3>Aulas do mês ({visible.length})</h3>{visible.length ? rows(visible) : <p>Nenhuma aula neste mês.</p>}<h3>Recessos</h3>{data.breaks.filter(b => !filterStudent || b.studentId === 'all' || b.studentId === filterStudent).map(b => <div className="agenda-row" key={b.id}><span>{b.title || 'Recesso'} · {b.from} a {b.until} · {b.studentId === 'all' ? 'Todos os alunos deste idioma' : studentName(b.studentId)}</span><button disabled={busy} onClick={() => run(() => deleteDoc(doc(db, 'lesson_breaks', b.id)))}>Remover recesso</button></div>)}</>}
    </>}
    {editor && <AdminModal title={editor.lesson ? 'Editar aula' : 'Agendar aula'} onClose={() => !busy && setEditor(null)}><form className="agenda-form" onSubmit={saveEditor}>
      {err}<label>Aluno<select aria-label="Aluno" required disabled={!!editor.lesson} value={editor.studentId} onChange={e => setEditor({ ...editor, studentId: e.target.value, rule: { ...editor.rule, weekId: '' } })}><option value="">Selecionar</option>{eligible.map(s => <option key={s.id} value={s.id}>{s.name} · {s.plan}</option>)}</select></label>
      <p>Idioma: {course === 'es' ? 'Español' : 'English'}</p>
      {editor.lesson && <label>Aplicar alteração<select aria-label="Aplicar alteração" value={editor.scope} onChange={e => setEditor({ ...editor, scope: e.target.value })}><option value="one">Somente esta aula</option><option value="following">Esta e as próximas</option><option value="all">Todas as aulas da série</option></select></label>}
      {['from', 'time', 'timeZone'].map((key, i) => <label key={key}>{['Data', 'Horário de início', 'Fuso horário'][i]}<input required type={['date', 'time', 'text'][i]} list={key === 'timeZone' ? 'lesson-timezones' : undefined} value={editor.rule[key]} onChange={e => setEditor({ ...editor, rule: { ...editor.rule, [key]: e.target.value } })} /></label>)}
      <datalist id="lesson-timezones">{['America/Sao_Paulo', 'America/New_York', 'Europe/Lisbon', 'Europe/Madrid', 'Europe/Paris'].map(z => <option key={z}>{z}</option>)}</datalist>
      {(!editor.lesson || editor.scope !== 'one') && <><fieldset><legend>Repetir toda semana</legend><div className="agenda-weekdays">{dayNames.map((day, i) => <label key={day}><input type="checkbox" checked={editor.rule.weekdays.includes(i + 1)} onChange={e => setEditor({ ...editor, rule: { ...editor.rule, weekdays: e.target.checked ? [...editor.rule.weekdays, i + 1] : editor.rule.weekdays.filter(d => d !== i + 1) } })} />{day}</label>)}</div></fieldset><label>Repetir até (opcional)<input type="date" min={editor.rule.from} value={editor.rule.until || ''} onChange={e => setEditor({ ...editor, rule: { ...editor.rule, until: e.target.value } })} /></label></>}
      <label>Duração em minutos<input type="number" min="15" max="480" required disabled={students.find(s => s.id === editor.studentId)?.plan !== 'Performance'} value={durationForPlan(students.find(s => s.id === editor.studentId)?.plan, editor.rule.durationMinutes)} onChange={e => setEditor({ ...editor, rule: { ...editor.rule, durationMinutes: Number(e.target.value) } })} /></label>
      <label>Link do Google Meet<input type="url" placeholder="https://meet.google.com/abc-defg-hij" value={editor.rule.meetUrl} onChange={e => setEditor({ ...editor, rule: { ...editor.rule, meetUrl: e.target.value } })} /></label>
      <label>Material / semana (opcional)<select aria-label="Material / semana (opcional)" value={editor.rule.weekId} onChange={e => setEditor({ ...editor, rule: { ...editor.rule, weekId: e.target.value } })}><option value="">Vincular depois</option>{weeks.filter(w => w.studentId === editor.studentId && (w.course || 'en') === course).map(w => <option key={w.id} value={w.id}>{w.title}</option>)}</select></label>
      <p>O material é vinculado a este encontro. Nas aulas seguintes você pode vincular outra semana ou criar o registro depois da aula.</p>
      <button disabled={busy}>{busy ? 'Salvando…' : 'Salvar agenda'}</button>
    </form></AdminModal>}
    {record && <AdminModal title="Registro rápido da aula" onClose={() => !busy && setRecord(null)}><form className="agenda-form" onSubmit={saveRecord}>
      <p>{studentName(record.lesson.studentId)} · {labelDate(record.lesson)}</p>{err}
      <label>Salvar em<select aria-label="Salvar em" value={record.weekId} onChange={e => { const w = weeks.find(w => w.id === e.target.value); setRecord({ ...record, weekId: e.target.value, title: w?.title || '', description: w?.description || '', vocabulary: w?.vocabularyNotes || '', task: w?.task?.prompt || '', taskType: w?.task?.type || 'text' }); }}><option value="">Criar semana no histórico</option>{weeks.filter(w => w.studentId === record.lesson.studentId && (w.course || 'en') === course).map(w => <option key={w.id} value={w.id}>{w.title}</option>)}</select></label>
      {[['title', 'Tema da aula', true], ['description', 'O que vimos na aula', true], ['vocabulary', 'Vocabulário e estruturas', false], ['task', 'Tarefa (opcional)', false]].map(([key, label, required]) => <label key={key}>{label}<textarea aria-label={label} required={required} rows={key === 'title' ? 1 : 3} value={record[key]} onChange={e => setRecord({ ...record, [key]: e.target.value })} /></label>)}
      {record.task.trim() && <label>Formato da tarefa<select aria-label="Formato da tarefa" value={record.taskType} onChange={e => setRecord({ ...record, taskType: e.target.value })}><option value="text">Texto</option><option value="audio">Áudio</option><option value="both">Texto e áudio</option></select></label>}
      <label>Nome do material<input value={record.linkTitle} onChange={e => setRecord({ ...record, linkTitle: e.target.value })} /></label><label>Adicionar material ou link<input type="url" value={record.url} onChange={e => setRecord({ ...record, url: e.target.value })} /></label>
      <p>O registro aparece no histórico existente e nas últimas aulas do Review. Materiais já vinculados são preservados.</p><button disabled={busy}>{busy ? 'Salvando…' : 'Salvar no histórico'}</button>
    </form></AdminModal>}
    {recess && <AdminModal title="Recesso" onClose={() => !busy && setRecess(null)}><form className="agenda-form" onSubmit={e => { e.preventDefault(); run(async () => {
      if (recess.until < recess.from) throw new Error('O fim do recesso deve ser posterior ao início.');
      await setDoc(doc(collection(db, 'lesson_breaks')), { ...recess, course, createdAt: new Date().toISOString() }); setRecess(null);
    }); }}>
      {err}<label>Alunos<select aria-label="Alunos" value={recess.studentId} onChange={e => setRecess({ ...recess, studentId: e.target.value })}><option value="all">Todos deste idioma</option>{eligible.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Nome<input value={recess.title} onChange={e => setRecess({ ...recess, title: e.target.value })} /></label>{[['from', 'De'], ['until', 'Até']].map(([key, label]) => <label key={key}>{label}<input required type="date" value={recess[key]} onChange={e => setRecess({ ...recess, [key]: e.target.value })} /></label>)}<p>As datas são inclusivas e seguem o fuso de cada agenda. As aulas voltam normalmente depois do período.</p><button disabled={busy}>Salvar recesso</button>
    </form></AdminModal>}
  </section>;
}
