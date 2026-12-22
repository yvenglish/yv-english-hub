import { useState, useEffect, useRef } from 'react';
import { db } from '../../config/firebase';
import { collection, getDocsFromServer, doc, updateDoc, addDoc, deleteDoc, runTransaction } from 'firebase/firestore';
import { EPISODES as STATIC_EPISODES } from '../../data/libraryData';
import AdminModal from './AdminModal';
import LibraryResponsesAdmin from './LibraryResponsesAdmin';

import { inCourse } from '../../data/courses';
import { invalidateLibraryCache } from '../../services/libraryCache';
import { isLegacyLibraryEpisode } from '../../data/libraryRepair';

export default function LibraryAdminTab({ setLoading, adminCourse }) {
  const [episodes, setEpisodes] = useState([]);
  const [legacyEpisodes, setLegacyEpisodes] = useState([]);
  const [loadError, setLoadError] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const repairLock = useRef(false);
  const fetchVersion = useRef(0);
  const [editingEpisode, setEditingEpisode] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showResponses, setShowResponses] = useState(false);

  // Form states
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [level, setLevel] = useState('easy-peasy');
  const [estimatedTime, setEstimatedTime] = useState('');
  const [type, setType] = useState('Video');
  const [tags, setTags] = useState('');
  const [externalLink, setExternalLink] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  
  const [hasVideo, setHasVideo] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);
  const [embed, setEmbed] = useState('');
  const [videoFile, setVideoFile] = useState('');
  const [audioFile, setAudioFile] = useState('');
  
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryPt, setSummaryPt] = useState('');
  const [transcript, setTranscript] = useState('');
  
  const [vocabulary, setVocabulary] = useState([]);
  const [questions, setQuestions] = useState([]);

  useEffect(() => {
    fetchEpisodes();
  }, [adminCourse]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchEpisodes = async () => {
    const version = ++fetchVersion.current;
    setLoading(true);
    setLoadError(false);
    try {
      const snap = await getDocsFromServer(collection(db, 'library_episodes'));
      if (version !== fetchVersion.current) return;
      const all = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      setEpisodes(all.filter(ep => inCourse(ep, adminCourse)));
      setLegacyEpisodes(all.filter(isLegacyLibraryEpisode));
    } catch (err) {
      console.error(err);
      if (version === fetchVersion.current) setLoadError(true);
    } finally {
      if (version === fetchVersion.current) setLoading(false);
    }
  };

  // Corrige apenas o campo de idioma, preservando IDs, edições, mídia e vínculos dos alunos.
  // Os episódios anteriores ao suporte a idiomas são de inglês (convenção em data/courses.js).
  const repairLegacyEpisodes = async () => {
    if (repairLock.current || !legacyEpisodes.length) return;
    repairLock.current = true;
    setRepairing(true);
    let repaired = 0;
    try {
      for (let i = 0; i < legacyEpisodes.length; i += 100) {
        const refs = legacyEpisodes.slice(i, i + 100).map(ep => doc(db, 'library_episodes', ep.id));
        repaired += await runTransaction(db, async tx => {
          const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
          let count = 0;
          for (const snap of snapshots) {
            if (snap.exists() && isLegacyLibraryEpisode(snap.data())) {
              tx.update(snap.ref, { course: 'en' });
              count++;
            }
          }
          return count;
        });
      }
      invalidateLibraryCache();
      alert(repaired + ' episódios recuperados para inglês. Os conteúdos originais foram preservados.');
    } catch (err) {
      console.error(err);
      alert('A recuperação não terminou. ' + repaired + ' episódios já foram corrigidos; tente novamente para os demais.');
    } finally {
      invalidateLibraryCache();
      await fetchEpisodes();
      setRepairing(false);
      repairLock.current = false;
    }
  };

  const handleMigrateStatic = async () => {
    if (adminCourse !== 'en' || loadError) return;
    // A migração de material estático não é uma recuperação: só pode ocorrer num banco de inglês vazio.
    const existing = await getDocsFromServer(collection(db, 'library_episodes'));
    if (existing.docs.some(d => inCourse(d.data(), 'en'))) return alert('Já existem episódios em inglês. Use a recuperação de idioma, sem importar duplicatas.');
    if (!window.confirm(`Importar ${STATIC_EPISODES.length} episódios originais? Use apenas se o banco estiver vazio.`)) return;
    setLoading(true);
    try {
      for (const ep of STATIC_EPISODES) {
        // Mapeia para o novo formato ou salva como está (evitando conflito com ID do documento vs ep.id estático)
        const payload = { ...ep, course: 'en', originalId: ep.id, migratedAt: new Date().toISOString() };
        delete payload.id; // deixa o firestore criar um id
        await addDoc(collection(db, 'library_episodes'), payload);
      }
      alert("Migração concluída com sucesso!");
      invalidateLibraryCache();
      fetchEpisodes();
    } catch (err) {
      console.error(err);
      alert("Erro ao migrar.");
    }
    setLoading(false);
  };

  const startEdit = (ep = null) => {
    if (ep) {
      setEditingEpisode(ep);
      setTitle(ep.title || '');
      setSource(ep.source || '');
      setLevel(ep.level || 'easy-peasy');
      setEstimatedTime(ep.estimatedTime || '');
      setType(ep.type || 'Video');
      setTags((ep.tags || []).join(', '));
      setExternalLink(ep.externalLink || '');
      
      setHasVideo(ep.hasVideo || false);
      setHasAudio(ep.hasAudio || false);
      setEmbed(ep.embed || '');
      setVideoFile(ep.videoFile || '');
      setAudioFile(ep.audioFile || '');
      setImageUrl(ep.imageUrl || '');
      
      setSummaryEn(ep.summary?.en || '');
      setSummaryPt(ep.summary?.pt || '');
      setTranscript(ep.transcript || '');
      
      setVocabulary(ep.vocabulary || []);
      setQuestions(ep.questions || []);
    } else {
      setEditingEpisode('new');
      setTitle(''); setSource(''); setLevel('easy-peasy'); setEstimatedTime(''); setType('Video'); setTags(''); setExternalLink(''); setImageUrl('');
      setHasVideo(false); setHasAudio(false); setEmbed(''); setVideoFile(''); setAudioFile('');
      setSummaryEn(''); setSummaryPt(''); setTranscript('');
      setVocabulary([]); setQuestions([]);
    }
  };

  const cancelEdit = () => {
    setEditingEpisode(null);
  };

  const handleSave = async () => {
    if (!title) return alert("Preencha o título.");
    setLoading(true);
    try {
      const payload = {
        title, source, level, estimatedTime, type, externalLink, imageUrl,
        hasVideo, hasAudio, embed, videoFile, audioFile,
        tags: tags.split(',').map(t => t.trim()).filter(Boolean),
        summary: { en: summaryEn, pt: summaryPt },
        transcript: transcript || null,
        vocabulary,
        questions,
        updatedAt: new Date().toISOString(),
        course: editingEpisode === 'new' ? adminCourse : editingEpisode.course || 'en'
      };

      if (editingEpisode !== 'new') {
        await updateDoc(doc(db, 'library_episodes', editingEpisode.id), payload);
      } else {
        await addDoc(collection(db, 'library_episodes'), { ...payload, course: adminCourse, createdAt: new Date().toISOString() });
      }
      cancelEdit();
      invalidateLibraryCache();
      fetchEpisodes();
    } catch (err) {
      console.error(err);
      alert("Erro ao salvar.");
    }
    setLoading(false);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Excluir este episódio da biblioteca?")) return;
    setLoading(true);
    await deleteDoc(doc(db, 'library_episodes', id));
    invalidateLibraryCache();
    fetchEpisodes();
  };

  return (
    <section>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2>Biblioteca (Episódios & PDFs)</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => setShowResponses(v => !v)} style={{ padding: '8px 16px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>{showResponses ? 'Ver episódios' : 'Respostas dos alunos'}</button>
          <button onClick={() => { setShowResponses(false); startEdit(); }} style={{ padding: '8px 16px', background: 'var(--amber)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>
            + Novo Conteúdo
          </button>
          {adminCourse === 'en' && !loadError && episodes.length === 0 && (
            <button onClick={handleMigrateStatic} style={{ padding: '8px 16px', background: '#333', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>
              ⚠️ Migrar libraryData.js
            </button>
          )}
        </div>
      </div>

      {loadError && <p role="alert">Não foi possível consultar o banco de episódios. <button onClick={fetchEpisodes}>Tentar novamente</button></p>}
      {!loadError && legacyEpisodes.length > 0 && (
        <div role="status" style={{ padding: 16, border: '1px solid var(--amber)', borderRadius: 12, marginBottom: 16, display: 'grid', gap: 8 }}>
          <strong>{legacyEpisodes.length} episódios antigos estão sem idioma e não aparecem para os alunos.</strong>
          <span>Recupere os episódios de inglês sem criar cópias ou apagar conteúdo, respostas e progresso.</span>
          <button type="button" disabled={repairing} onClick={repairLegacyEpisodes} style={{ justifySelf: 'start', padding: '10px 16px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer' }}>{repairing ? 'Recuperando...' : 'Recuperar episódios antigos'}</button>
        </div>
      )}
      {showResponses ? <LibraryResponsesAdmin course={adminCourse} /> : <>
      <div style={{ marginBottom: 20 }}>
        <input 
          type="text" 
          placeholder="Buscar por título ou tag..." 
          value={searchQuery} 
          onChange={e => setSearchQuery(e.target.value)} 
          style={{ width: '100%', padding: '12px 16px', borderRadius: 12, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)', outline: 'none' }} 
        />
      </div>

      {editingEpisode && (
        <AdminModal title={editingEpisode === 'new' ? '+ Criar Novo Conteúdo' : '✏️ Editando Conteúdo'} onClose={cancelEdit}>
          <div style={{ display: 'grid', gap: 20 }}>
            <div style={{ display: 'flex', gap: 15 }}>
              <div style={{ flex: 2 }}><label>Título</label><input type="text" value={title} onChange={e=>setTitle(e.target.value)} style={inputStyle} /></div>
              <div style={{ flex: 1 }}><label>Fonte (Autor/Canal)</label><input type="text" value={source} onChange={e=>setSource(e.target.value)} style={inputStyle} /></div>
            </div>
            
            <div style={{ display: 'flex', gap: 15 }}>
              <div style={{ flex: 1 }}>
                <label>Nível</label>
                <select value={level} onChange={e=>setLevel(e.target.value)} style={inputStyle}>
                  <option value="easy-peasy">Easy Peasy</option><option value="easy">Easy</option>
                  <option value="medium">Medium</option><option value="hard">Hard</option>
                </select>
              </div>
              <div style={{ flex: 1 }}><label>Tempo (ex: 5 min)</label><input type="text" value={estimatedTime} onChange={e=>setEstimatedTime(e.target.value)} style={inputStyle} /></div>
              <div style={{ flex: 1 }}><label>Tipo (Vídeo, PDF, etc)</label><input type="text" value={type} onChange={e=>setType(e.target.value)} style={inputStyle} /></div>
            </div>

            <div style={{ display: 'flex', gap: 15 }}>
              <div style={{ flex: 1 }}><label>Tags (vírgula)</label><input type="text" value={tags} onChange={e=>setTags(e.target.value)} style={inputStyle} /></div>
              <div style={{ flex: 1 }}><label>Link Externo / PDF URL</label><input type="text" value={externalLink} onChange={e=>setExternalLink(e.target.value)} style={inputStyle} /></div>
              <div style={{ flex: 1 }}><label>Capa (URL da Imagem)</label><input type="text" value={imageUrl} onChange={e=>setImageUrl(e.target.value)} style={inputStyle} /></div>
            </div>

            <div style={{ padding: 20, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--cream)' }}>
              <h4 style={{ margin: '0 0 15px' }}>Mídia</h4>
              <div style={{ display: 'flex', gap: 20, marginBottom: 15 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={hasVideo} onChange={e=>setHasVideo(e.target.checked)} /> Tem Vídeo?</label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={hasAudio} onChange={e=>setHasAudio(e.target.checked)} /> Tem Áudio?</label>
              </div>
              <div style={{ display: 'grid', gap: 15 }}>
                <div><label>Embed (código do iframe do YouTube)</label><textarea rows={3} value={embed} onChange={e=>setEmbed(e.target.value)} style={inputStyle} /></div>
                <div style={{ display: 'flex', gap: 15 }}>
                  <div style={{ flex: 1 }}><label>Arquivo de Vídeo (.mp4 na /public)</label><input type="text" value={videoFile} onChange={e=>setVideoFile(e.target.value)} style={inputStyle} /></div>
                  <div style={{ flex: 1 }}><label>Arquivo de Áudio (.mp3 na /public)</label><input type="text" value={audioFile} onChange={e=>setAudioFile(e.target.value)} style={inputStyle} /></div>
                </div>
              </div>
            </div>

            <div style={{ padding: 20, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--cream)' }}>
              <h4 style={{ margin: '0 0 15px' }}>Textos</h4>
              <div style={{ display: 'grid', gap: 15 }}>
                <div><label>Resumo (Inglês)</label><textarea rows={3} value={summaryEn} onChange={e=>setSummaryEn(e.target.value)} style={inputStyle} /></div>
                <div><label>Resumo (Português)</label><textarea rows={3} value={summaryPt} onChange={e=>setSummaryPt(e.target.value)} style={inputStyle} /></div>
                <div><label>Transcrição (pode pular se for link ou vídeo simples)</label><textarea rows={20} value={transcript} onChange={e=>setTranscript(e.target.value)} style={{ ...inputStyle, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }} /></div>
              </div>
            </div>

            {/* Vocab e Questions */}
            <div style={{ display: 'flex', gap: 20 }}>
              <div style={{ flex: 1, padding: 20, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--cream)' }}>
                <h4 style={{ margin: '0 0 15px' }}>Key Words ({vocabulary.length})</h4>
                {vocabulary.map((v, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                    <input type="text" placeholder="Termo" value={v.term} onChange={e => { const n = [...vocabulary]; n[i].term = e.target.value; setVocabulary(n); }} style={inputStyle} />
                    <input type="text" placeholder="Significado" value={v.meaning} onChange={e => { const n = [...vocabulary]; n[i].meaning = e.target.value; setVocabulary(n); }} style={inputStyle} />
                    <button onClick={() => setVocabulary(vocabulary.filter((_, idx) => idx !== i))} style={{ background: 'transparent', color: 'red', border: 'none', cursor: 'pointer' }}>X</button>
                  </div>
                ))}
                <button onClick={() => setVocabulary([...vocabulary, {term:'', meaning:''}])} style={{ padding: '8px 12px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 8, cursor: 'pointer', width: '100%', fontWeight: 'bold' }}>+ Adicionar Palavra</button>
              </div>

              <div style={{ flex: 1, padding: 20, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--cream)' }}>
                <h4 style={{ margin: '0 0 15px' }}>Perguntas ({questions.length})</h4>
                {questions.map((q, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                    <input type="text" placeholder="Qual é a pergunta?" value={q.label} onChange={e => { const n = [...questions]; n[i].label = e.target.value; setQuestions(n); }} style={inputStyle} />
                    <button onClick={() => setQuestions(questions.filter((_, idx) => idx !== i))} style={{ background: 'transparent', color: 'red', border: 'none', cursor: 'pointer' }}>X</button>
                  </div>
                ))}
                <button onClick={() => setQuestions([...questions, {label: '', name: `question_${questions.length+1}`}])} style={{ padding: '8px 12px', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 8, cursor: 'pointer', width: '100%', fontWeight: 'bold' }}>+ Adicionar Pergunta</button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 15, marginTop: 15 }}>
              <button onClick={handleSave} style={{ padding: '14px 28px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 800, cursor: 'pointer' }}>Salvar Conteúdo</button>
              <button onClick={cancelEdit} style={{ padding: '14px 28px', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 12, fontWeight: 800, cursor: 'pointer' }}>Cancelar</button>
            </div>
          </div>
        </AdminModal>
      )}

      <div style={{ display: 'grid', gap: 15 }}>
        {episodes.filter(ep => {
          if (!searchQuery) return true;
          const q = searchQuery.toLowerCase();
          const matchTitle = ep.title?.toLowerCase().includes(q);
          const matchTags = (ep.tags || []).some(tag => tag.toLowerCase().includes(q));
          return matchTitle || matchTags;
        }).map(ep => (
          <div key={ep.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 20, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
            <div>
              <span style={{ fontSize: '0.7rem', background: 'rgba(138, 124, 255, 0.15)', padding: '4px 10px', borderRadius: 99, color: 'var(--purple)', fontWeight: 'bold', textTransform: 'uppercase', marginRight: 10 }}>{ep.level}</span>
              <span style={{ fontSize: '0.7rem', background: 'var(--cream)', padding: '4px 10px', borderRadius: 99, color: 'var(--muted)', fontWeight: 'bold', textTransform: 'uppercase' }}>{ep.type}</span>
              <h3 style={{ margin: '8px 0 4px', fontSize: '1.2rem', fontFamily: '"Playfair Display", serif' }}>{ep.title}</h3>
              <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted)' }}>{ep.source}</p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => startEdit(ep)} style={{ padding: '8px 16px', background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Editar</button>
              <button onClick={() => handleDelete(ep.id)} style={{ padding: '8px 16px', background: 'transparent', color: 'red', border: '1px solid red', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Excluir</button>
            </div>
          </div>
        ))}
      </div>
      </>}
    </section>
  );
}

const inputStyle = {
  width: '100%',
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid var(--line)',
  outline: 'none',
  fontFamily: 'inherit',
  background: 'var(--paper)',
  color: 'var(--text)',
  display: 'block',
  marginTop: 4
};
