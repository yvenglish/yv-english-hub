import { useState, useEffect } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { listLibrarySubmissions } from '../../data/libraryAnswers';

export default function LibraryResponsesAdmin({ course }) {
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(false);
    getDocs(query(collection(db, 'users'), where('role', '==', 'student')))
      .then(snap => { if (alive) setStudents(snap.docs.map(d => ({ ...d.data(), id: d.id }))); })
      .catch(err => { console.error(err); if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [course, refresh]);

  const submissions = listLibrarySubmissions(students, course);
  const term = search.trim().toLowerCase();
  const filtered = submissions.filter(s => !term || `${s.studentName} ${s.episodeTitle}`.toLowerCase().includes(term));

  return (
    <section style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <strong>Respostas enviadas ({submissions.length})</strong>
        <button type="button" disabled={loading} onClick={() => setRefresh(n => n + 1)} style={{ border: '1px solid var(--line)', borderRadius: 8, color: 'var(--text)', background: 'var(--paper)', padding: '8px 12px', cursor: 'pointer' }}>Atualizar</button>
      </div>
      <input type="search" placeholder="Buscar aluno ou episódio..." value={search} onChange={e => setSearch(e.target.value)} style={{ width: '100%', background: 'var(--paper)', color: 'var(--text)', border: '1px solid var(--line)', padding: 12, borderRadius: 10 }} />
      {loading ? <p>Carregando respostas...</p> : error ? <p role="alert">Não foi possível carregar as respostas. Clique em Atualizar para tentar novamente.</p> :
        filtered.length === 0 ? <p style={{ color: 'var(--muted)' }}>Nenhuma resposta encontrada neste idioma.</p> : filtered.map(s => (
          <details key={s.studentId + ':' + s.episodeId} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: 16, background: 'var(--paper)' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--text)', fontWeight: 700 }}>
              {s.studentName} — {s.episodeTitle}
              <span style={{ display: 'block', fontSize: '.8rem', fontWeight: 400, color: 'var(--muted)', marginTop: 4 }}>{s.submittedAt ? new Date(s.submittedAt).toLocaleString('pt-BR') : ''}</span>
            </summary>
            <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
              {s.questions.map((q, index) => (
                <div key={index} style={{ background: 'var(--cream)', padding: 12, borderRadius: 10 }}>
                  <strong>{index + 1}. {q.question}</strong>
                  <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginTop: 8, color: 'var(--text)' }}>{q.answer || 'Não respondida'}</p>
                </div>
              ))}
            </div>
          </details>
        ))}
    </section>
  );
}
