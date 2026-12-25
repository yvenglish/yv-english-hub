import { useState, useEffect, useRef } from 'react';
import { collection, getDocs, doc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../config/firebase';
import { TASK_TYPES, RUBRIC, RUBRIC_LEVELS } from '../../data/production';
import { inCourse } from '../../data/courses';
import { taskReviewVersion } from '../../data/taskReviews';

// The correction remains saved and visible in Progress even if push delivery fails.
const notifyStudent = async (submissionId, revision) => {
  const idToken = await auth.currentUser.getIdToken();
  const response = await fetch('/api/send-notification', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ type: 'task_review', submissionId, revision })
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Falha no envio');
  return result;
};

export default function ProductionAdminTab({ setLoading, adminCourse }) {
  const [submissions, setSubmissions] = useState([]);
  const saveLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [filter, setFilter] = useState('submitted');
  const [reviewing, setReviewing] = useState(null); // { id, ...submission, feedback }

  const fetchSubmissions = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'submissions'));
      setSubmissions(snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(s => inCourse(s, adminCourse)));
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  useEffect(() => { fetchSubmissions(); }, [adminCourse]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = submissions.filter(s => s.status === 'submitted').sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  const reviewed = submissions.filter(s => s.status === 'reviewed').sort((a, b) => (b.reviewedAt || '').localeCompare(a.reviewedAt || ''));
  const list = filter === 'submitted' ? pending : reviewed;

  const startReview = (s) => { setNotice(null); setReviewing({ ...s, feedback: s.feedback || { comment: '' } }); };

  const setScore = (key, value) => {
    const current = reviewing.feedback[key];
    setReviewing({ ...reviewing, feedback: { ...reviewing.feedback, [key]: current === value ? null : value } });
  };

  const deliverNotification = async (id, revision) => {
    setNotice({ text: 'Correção salva no site. Enviando notificação…' });
    try {
      const result = await notifyStudent(id, revision);
      const text = result.sent > 0 || result.reason === 'already_sent' ? 'Correção salva no site e notificação enviada.'
        : result.reason === 'no_devices' ? 'Correção salva no site. O aluno ainda não tem aparelhos com notificações ativadas.'
        : result.reason === 'sending' ? 'Correção salva no site. A notificação já está sendo enviada.'
        : 'Correção salva no site, mas a notificação não chegou. Você pode tentar enviar novamente.';
      setNotice({ text, ...(result.sent === 0 && (!result.reason || result.reason === 'sending') ? { retry: { id, revision } } : {}) });
    } catch {
      setNotice({ text: 'Correção salva no site, mas não foi possível enviar a notificação.', retry: { id, revision } });
    }
  };

  const handleSaveReview = async () => {
    if (saveLock.current || !reviewing) return;
    if (!reviewing.feedback.comment?.trim() && !RUBRIC.some(r => reviewing.feedback[r.key])) {
      setNotice({ text: 'Adicione um comentário ou avalie pelo menos um critério antes de enviar.' }); return;
    }
    saveLock.current = true; setSaving(true); setLoading(true); setNotice(null);
    const id = reviewing.id;
    const update = { status: 'reviewed', feedback: reviewing.feedback, reviewedAt: new Date().toISOString(), reviewRevision: crypto.randomUUID() };
    try {
      await updateDoc(doc(db, 'submissions', id), update);
      setReviewing(null);
      await fetchSubmissions();
      await deliverNotification(id, taskReviewVersion(update));
    } catch (err) {
      console.error(err);
      setNotice({ text: 'Não foi possível salvar a correção. Tente novamente.' });
    } finally { saveLock.current = false; setSaving(false); setLoading(false); }
  };

  const formatDate = (iso) => iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';

  return (
    <section>
      <h2>Correções</h2>
      {notice && <div role="status" style={{ padding: 14, marginBottom: 18, border: '1px solid var(--line)', borderRadius: 12, color: 'var(--text)' }}>{notice.text}{notice.retry && <button type="button" disabled={saving} onClick={async () => { setSaving(true); await deliverNotification(notice.retry.id, notice.retry.revision); setSaving(false); }} style={{ marginLeft: 10 }}>Reenviar notificação</button>}</div>}

      <div style={{ display: 'flex', gap: 10, marginBottom: 20 }}>
        {[['submitted', `Pendentes (${pending.length})`], ['reviewed', `Corrigidas (${reviewed.length})`]].map(([value, label]) => (
          <button key={value} onClick={() => setFilter(value)} style={{ padding: '8px 16px', borderRadius: 999, border: filter === value ? 'none' : '1px solid var(--line)', background: filter === value ? 'var(--purple)' : 'transparent', color: filter === value ? '#fff' : 'var(--text)', fontWeight: 800, cursor: 'pointer' }}>{label}</button>
        ))}
      </div>

      {list.length === 0 && (
        <p style={{ color: 'var(--muted)' }}>{filter === 'submitted' ? 'Nenhuma tarefa esperando correção. 🎉' : 'Nenhuma tarefa corrigida ainda.'}</p>
      )}

      <div style={{ display: 'grid', gap: 14 }}>
        {list.map(s => (
          <div key={s.id} style={{ padding: 20, background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 16 }}>
            <div className="admin-flex-between" style={{ marginBottom: 10 }}>
              <div>
                <h3 style={{ margin: '0 0 4px' }}>{s.studentName || 'Aluno'}</h3>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--muted)' }}>{s.weekTitle} · {TASK_TYPES[s.type]} · enviado {formatDate(s.submittedAt)}</p>
              </div>
              {reviewing?.id !== s.id && (
                <button onClick={() => startReview(s)} disabled={saving} style={{ padding: '8px 16px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>
                  {s.status === 'reviewed' ? 'Editar correção' : 'Corrigir'}
                </button>
              )}
            </div>

            <p style={{ margin: '0 0 10px', fontSize: '0.9rem', color: 'var(--muted)', whiteSpace: 'pre-wrap' }}><strong>Tarefa:</strong> {s.prompt}</p>
            {s.text && <div style={{ padding: 14, background: 'var(--paper)', borderRadius: 12, whiteSpace: 'pre-wrap', lineHeight: 1.5, marginBottom: 10 }}>{s.text}</div>}
            {s.audioUrl && <audio controls src={s.audioUrl} style={{ width: '100%', marginBottom: 10 }} />}

            {reviewing?.id === s.id && (
              <div style={{ display: 'grid', gap: 14, padding: 16, background: 'var(--paper)', borderRadius: 12, border: '1px solid var(--line)' }}>
                {RUBRIC.map(r => (
                  <div key={r.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.9rem' }}>{r.label}</strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {[1, 2, 3].map(v => (
                        <button key={v} onClick={() => setScore(r.key, v)} title={RUBRIC_LEVELS[v]} style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid var(--line)', background: reviewing.feedback[r.key] === v ? 'var(--amber)' : 'transparent', color: reviewing.feedback[r.key] === v ? '#fff' : 'var(--text)', fontWeight: 800, cursor: 'pointer' }}>
                          {'★'.repeat(v)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
                <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--muted)' }}>Clique de novo para desmarcar um critério que não se aplica.</p>
                <textarea value={reviewing.feedback.comment || ''} onChange={e => setReviewing({ ...reviewing, feedback: { ...reviewing.feedback, comment: e.target.value } })} rows="5" placeholder="Comentário e correções para o aluno..." style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={handleSaveReview} disabled={saving} style={{ padding: '10px 20px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>Enviar correção</button>
                  <button onClick={() => setReviewing(null)} disabled={saving} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 8, cursor: 'pointer' }}>Cancelar</button>
                </div>
              </div>
            )}

            {s.status === 'reviewed' && reviewing?.id !== s.id && s.feedback && (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--muted)' }}>
                {RUBRIC.filter(r => s.feedback[r.key]).map(r => `${r.label} ${'★'.repeat(s.feedback[r.key])}`).join(' · ')}
                {s.feedback.comment ? ` — "${s.feedback.comment.slice(0, 80)}${s.feedback.comment.length > 80 ? '…' : ''}"` : ''}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
