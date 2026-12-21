import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { db } from '../config/firebase';
import { collection, query, where, getDocs, doc, updateDoc, setDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import { requestNotificationPermission } from '../services/notificationService';
import WeekTask from '../components/production/WeekTask';
import HomeFeed from '../components/home/HomeFeed';
import { inCourse } from '../data/courses';
import { studyDay } from '../data/srs';
import { pickDailyAssignment } from '../data/dailyRules';
import { UI_TEXTS } from '../data/uiTexts';

export default function StudentHub() {
  const { currentUser, userData, logout, recordDailyCompletion, addWordToFlashcards, activeCourse, activeCourseInfo, reviewBatchesToday, awardXp } = useAuth();
  const h = UI_TEXTS[activeCourse];
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  
  const [weeks, setWeeks] = useState([]);
  const [selectedWeek, setSelectedWeek] = useState(null);

  // Daily Content State
  const [dailyDay, setDailyDay] = useState(() => studyDay());
  const dailyScope = JSON.stringify([currentUser?.uid, activeCourse, dailyDay, userData?.plan]);
  const dailyScopeRef = useRef(dailyScope);
  dailyScopeRef.current = dailyScope;
  const dailyRequestRef = useRef(0);
  const dailyAnswerRef = useRef(null);
  const [dailyResult, setDailyResult] = useState(null);
  const currentDaily = dailyResult?.scope === dailyScope ? dailyResult : null;
  const dailyAssignment = currentDaily?.assignment || null;
  const dailyContentDetails = currentDaily?.details || null;
  const hasNextPending = dailyAssignment?.status === 'completed' && (currentDaily?.pendingTodayCount || 0) > 0;
  const dailyFetching = !currentDaily || currentDaily.loading;
  const dailyError = currentDaily?.error;
  const [showDailyModal, setShowDailyModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [dailyLoading, setDailyLoading] = useState(false);
  
  // Reading State
  const [activeTranslation, setActiveTranslation] = useState(null);
  const [dueCount, setDueCount] = useState(null); // palavras da Daily Review (vem do feed; null = carregando)
  const [addedWords, setAddedWords] = useState([]);
  const [addingWord, setAddingWord] = useState(false);
  
  // Notification State
  const [showNotificationBanner, setShowNotificationBanner] = useState(false);

  // Video Modal State
  const [activeVideoUrl, setActiveVideoUrl] = useState(null);
  const [streakGoalAchieved, setStreakGoalAchieved] = useState(false);

  // Extra Content State
  const [extraContents, setExtraContents] = useState([]);
  const [localCompletedExtras, setLocalCompletedExtras] = useState([]);

  const formatDriveUrl = (url) => {
    if (url.includes('drive.google.com') && url.includes('/view')) {
      return url.replace('/view', '/preview').split('?')[0];
    }
    return url;
  };

  // Guarda o curso já carregado: trocar de curso no seletor recarrega o conteúdo
  const initializedRef = useRef(null);
  
  useEffect(() => {
    if (currentUser && userData && initializedRef.current !== activeCourse) {
      const isFirstLoad = initializedRef.current === null;
      initializedRef.current = activeCourse;
      fetchWeeks();
      fetchExtraContents();
      
      if (isFirstLoad && 'Notification' in window && Notification.permission === 'default' && userData?.plan !== 'Foundation') {
         setShowNotificationBanner(true);
      }
    }
  }, [currentUser, userData, activeCourse]);

  useEffect(() => {
    const refreshDay = () => setDailyDay(studyDay());
    const timer = setInterval(refreshDay, 15000);
    window.addEventListener('focus', refreshDay);
    document.addEventListener('visibilitychange', refreshDay);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshDay);
      document.removeEventListener('visibilitychange', refreshDay);
    };
  }, []);

  useEffect(() => {
    setShowDailyModal(false);
    setShowCompleteModal(false);
    setShowGoalModal(false);
    setActiveTranslation(null);
    setAddedWords([]);
    setDailyLoading(false);
    if (currentUser && userData?.plan !== 'Foundation') fetchDailyAssignment();
    return () => { dailyRequestRef.current += 1; };
  }, [dailyScope]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (userData?.completedExtraContents) {
      setLocalCompletedExtras(userData.completedExtraContents);
    }
  }, [userData]);

  const handleEnableNotifications = async () => {
    const success = await requestNotificationPermission(currentUser.uid);
    if (success) {
      setShowNotificationBanner(false);
      alert('Notificações ativadas com sucesso!');
    } else {
      alert('Não foi possível ativar as notificações.');
    }
  };

  // Read location state for global search selection
  useEffect(() => {
    if (location.state?.openWeekId && weeks.length > 0) {
      const targetWeek = weeks.find(w => w.id === location.state.openWeekId);
      if (targetWeek) {
        setSelectedWeek(targetWeek);
      }
    }
  }, [location.state?.openWeekId, weeks]);

  const fetchWeeks = async () => {
    try {
      const q = query(collection(db, 'weeks'), where('studentId', '==', currentUser.uid));
      const snap = await getDocs(q);
      const fetchedWeeks = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(w => inCourse(w, activeCourse));
      fetchedWeeks.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
      setWeeks(fetchedWeeks);
    } catch (err) { console.error(err); }
  };

  const fetchExtraContents = async () => {
    try {
      const q = query(collection(db, 'extra_contents'), where('course', '==', activeCourse), where('assignedTo', 'array-contains-any', [currentUser.uid, 'all']));
      const snap = await getDocs(q);
      const fetched = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => inCourse(c, activeCourse));
      setExtraContents(fetched);
    } catch (err) { console.error(err); }
  };

  const handleToggleExtraCompleted = async (contentId) => {
    const isCompleted = localCompletedExtras.includes(contentId);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        completedExtraContents: isCompleted ? arrayRemove(contentId) : arrayUnion(contentId)
      });
      setLocalCompletedExtras(prev => 
        isCompleted ? prev.filter(id => id !== contentId) : [...prev, contentId]
      );
      if (!isCompleted) await awardXp(['extra_content'], `extra:${contentId}`);
    } catch (err) { console.error(err); }
  };

  const fetchDailyAssignment = async (advance = false) => {
    if (!currentUser || !['Fluency', 'Performance'].includes(userData?.plan)) return;
    const scope = dailyScope;
    const request = ++dailyRequestRef.current;
    const isCurrent = () => dailyScopeRef.current === scope && dailyRequestRef.current === request;
    const today = dailyDay;
    setDailyResult(prev => ({ ...(prev?.scope === scope ? prev : {}), scope, loading: true, error: false }));

    try {
      const [snap, bankSnap] = await Promise.all([
        getDocs(query(collection(db, 'daily_assignments'), where('studentId', '==', currentUser.uid))),
        getDocs(query(collection(db, 'daily_bank'), where('course', '==', activeCourse)))
      ]);
      if (!isCurrent()) return;
      const bank = bankSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(item => inCourse(item, activeCourse));
      const bankById = new Map(bank.map(item => [item.id, item]));
      const assignments = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => inCourse(a, activeCourse));
      // Confere o curso do texto, além do curso do agendamento. Não apaga histórico.
      const valid = assignments.filter(a => bankById.has(a.contentId));
      let { target, pendingTodayCount, needsAutopilot } = pickDailyAssignment(valid, today, { course: activeCourse, advance });
      if (needsAutopilot) {
        const used = new Set(assignments.map(a => a.contentId));
        const picked = bank.find(item => !used.has(item.id));
        if (picked) {
          const id = `auto_${currentUser.uid}_${activeCourse}_${today}`;
          const payload = {
            studentId: currentUser.uid, contentId: picked.id, scheduledDate: today,
            status: 'pending', course: activeCourse, createdAt: new Date().toISOString(), isAutoPilot: true
          };
          // ID único por aluno, curso e dia, inclusive em abas concorrentes.
          try {
            await setDoc(doc(db, 'daily_assignments', id), payload);
            target = { id, ...payload };
            pendingTodayCount = 1;
          } catch (err) {
            const retry = await getDocs(query(collection(db, 'daily_assignments'), where('studentId', '==', currentUser.uid)));
            const existing = retry.docs.map(d => ({ id: d.id, ...d.data() })).find(a => a.id === id && inCourse(a, activeCourse) && bankById.has(a.contentId));
            if (!existing) throw err;
            target = existing;
            pendingTodayCount = existing.status === 'pending' ? 1 : 0;
          }
        }
      }
      if (!isCurrent()) return;
      const details = target ? { ...bankById.get(target.contentId) } : null;
      if (details && !details.questions && details.question) {
        details.questions = [{ questionText: details.question, options: details.options, correctOption: details.correctOption }];
      }
      setDailyResult({ scope, assignment: target, details, pendingTodayCount, loading: false, error: false });
      setActiveTranslation(null);
      setAddedWords([]);
    } catch (err) {
      console.error('Erro ao carregar a Daily:', err);
      if (isCurrent()) setDailyResult(prev => ({ ...(prev?.scope === scope ? prev : {}), scope, loading: false, error: true }));
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const studentName = userData?.name || 'Aluno';
  // Conteúdos extras ainda não vistos (até 3). Os vistos saem da home na próxima visita e ficam no Histórico.
  const seenAtLoad = userData?.completedExtraContents || [];
  const unseenExtras = extraContents.filter(c => !seenAtLoad.includes(c.id)).slice(0, 3);
  const planName = userData?.plan || 'Foundation';

  const handleDailyClick = () => {
    if (planName === 'Foundation') setShowUpgradeModal(true);
    else {
      setShowDailyModal(true);
      if (!dailyFetching && !dailyLoading) fetchDailyAssignment(dailyAssignment?.status === 'pending');
    }
  };

  const handleFlashcardsClick = () => navigate('/flashcards');



  const renderContentWithVocab = (content) => {
    if (!content) return null;
    const paragraphs = content.split('\n').filter(p => p.trim() !== '');

    return paragraphs.map((p, pIndex) => {
      const regex = /\[([^\]]+)\]\(([^)]+)\)/g;
      let match;
      let lastIndex = 0;
      const elements = [];

      while ((match = regex.exec(p)) !== null) {
        if (match.index > lastIndex) {
          elements.push(p.slice(lastIndex, match.index));
        }

        const vocabText = match[1];
        const translation = match[2];
        elements.push(
          <button 
            key={`vocab-${pIndex}-${match.index}`} 
            type="button"
            className="vocab" 
            onClick={() => setActiveTranslation({ text: vocabText, translation })}
          >
            {vocabText}
          </button>
        );

        lastIndex = regex.lastIndex;
      }

      if (lastIndex < p.length) {
        elements.push(p.slice(lastIndex));
      }

      return <p key={pIndex} style={{ marginBottom: '15px' }}>{elements.length > 0 ? elements : p}</p>;
    });
  };

  const handleAddWordToFlashcards = async () => {
    if (!activeTranslation || addingWord) return;
    setAddingWord(true);
    try {
      await addWordToFlashcards(activeTranslation.text, activeTranslation.translation);
      setAddedWords(prev => [...prev, activeTranslation.text.toLowerCase()]);
    } catch (err) {
      console.error(err);
      alert('Não foi possível adicionar a palavra. Tente novamente.');
    }
    setAddingWord(false);
  };

  const handleAnswerDaily = async (questionIndex, optionKey) => {
    if (dailyFetching || dailyAnswerRef.current === dailyScope || !dailyAssignment || !dailyContentDetails || dailyAssignment.status === 'completed') return;
    const scope = dailyScope;
    dailyAnswerRef.current = scope;
    setDailyLoading(true);
    const newAnswers = { ...(dailyAssignment.studentAnswers || {}), [questionIndex]: optionKey };
    const questionsList = dailyContentDetails.questions || [];
    const isFinished = questionsList.length > 0 && Object.keys(newAnswers).length === questionsList.length;
    try {
      const updateData = { studentAnswers: newAnswers };
      if (isFinished) {
        updateData.status = 'completed';
        updateData.completedAt = new Date().toISOString();
        updateData.score = questionsList.filter((q, idx) => newAnswers[idx] === q.correctOption).length;
        updateData.totalQuestions = questionsList.length;
      }
      await updateDoc(doc(db, 'daily_assignments', dailyAssignment.id), updateData);
      if (dailyScopeRef.current === scope) {
        setDailyResult(prev => prev?.scope === scope ? {
          ...prev, assignment: { ...dailyAssignment, ...updateData },
          pendingTodayCount: Math.max(0, (prev.pendingTodayCount || 0) - (isFinished && dailyAssignment.scheduledDate === dailyDay ? 1 : 0))
        } : prev);
      }
      if (isFinished) {
        let reached = false;
        try {
          const result = await recordDailyCompletion();
          reached = result?.goalJustReached || false;
        } catch (err) { console.error('Erro ao registrar o progresso da Daily:', err); }
        if (dailyScopeRef.current === scope) {
          await fetchDailyAssignment();
          if (dailyScopeRef.current === scope) {
            if (reached) setShowGoalModal(true);
            else setShowCompleteModal(true);
          }
        }
      }
    } catch (err) {
      console.error(err);
      if (dailyScopeRef.current === scope) alert(h.dailySaveError);
    } finally {
      if (dailyAnswerRef.current === scope) dailyAnswerRef.current = null;
      if (dailyScopeRef.current === scope) setDailyLoading(false);
    }
  };


  return (
    <div className="site-shell unlocked">
      <header className="hero" style={{ paddingTop: 40 }}>
        <div className="hero-inner">
          <div className="hero-grid">
            <div className="hero-body">
              <p className="eyebrow">{h.eyebrow}</p>
              <h1>{activeCourseInfo.greeting},<br/><em>{studentName}</em> ✦</h1>
              <p className="hero-sub">{h.heroSub}</p>
              <div className="hero-actions">
                <button onClick={() => document.getElementById('weeksSection').scrollIntoView({ behavior: 'smooth' })}>{h.seeWeeks}</button>
                <button className="ghost" onClick={handleFlashcardsClick}>{h.studyFlashcards}</button>
              </div>
            </div>

            <aside className="hero-panel">
              <span>{h.todayKicker}</span>
              {/* Checklist do dia: Daily e Daily Review ganham ✓ quando concluídos.
                  A Daily Review conta como feita depois da primeira rodada de 7 (ou se não há nada para revisar). */}
              <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
                {[
                  { icon: '📌', label: h.todayDaily, done: dailyAssignment?.status === 'completed' && !hasNextPending && !dailyFetching && !dailyError, locked: planName === 'Foundation', onClick: handleDailyClick },
                  { icon: '🔥', label: h.todayReview, done: reviewBatchesToday > 0 || dueCount === 0, onClick: () => navigate('/flashcards') }
                ].map(item => (
                  <button key={item.label} type="button" onClick={item.onClick} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, background: item.done ? 'rgba(46,213,115,0.12)' : 'rgba(255,255,255,0.06)', border: `1px solid ${item.done ? 'rgba(46,213,115,0.4)' : 'rgba(255,255,255,0.1)'}`, borderRadius: 14, padding: '12px 14px', color: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                    <b style={{ fontWeight: 700, fontSize: '0.95rem' }}>{item.icon} {item.label}</b>
                    <i aria-label={item.done ? 'feito' : 'pendente'} style={{ fontStyle: 'normal', width: 26, height: 26, flexShrink: 0, borderRadius: 7, display: 'grid', placeItems: 'center', fontSize: '0.95rem', fontWeight: 900, border: `2px solid ${item.done ? '#2ed573' : 'rgba(255,255,255,0.45)'}`, background: item.done ? '#2ed573' : 'transparent', color: '#fff' }}>
                      {item.locked ? '🔒' : item.done ? '✓' : ''}
                    </i>
                  </button>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '4px 14px 0', color: '#fff' }}>
                  <b style={{ fontWeight: 700, fontSize: '0.95rem' }}>⚡ {h.todayStreak}</b>
                  <b style={{ color: 'var(--amber-soft)', fontWeight: 800 }}>{h.todayStreakDays(userData?.currentStreak || 0)}</b>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </header>

      <main>
        {showNotificationBanner && (
          <div style={{ background: 'rgba(138, 124, 255, 0.15)', border: '1px solid var(--purple)', borderRadius: 16, padding: '16px 24px', marginBottom: 30, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 15 }}>
            <div>
              <h4 style={{ margin: '0 0 5px 0', color: '#fff', fontSize: '1rem' }}>{h.reminderTitle}</h4>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.85rem' }}>{h.reminderText}</p>
            </div>
            <button onClick={handleEnableNotifications} style={{ background: 'var(--purple)', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: 99, fontWeight: 'bold', cursor: 'pointer' }}>
              {h.enableAlerts}
            </button>
          </div>
        )}

        <section className="quick-grid" aria-label="Atalhos principais">
          <button className="feature-card" onClick={handleDailyClick}>
            <span className="feature-icon">📌</span>
            <span className="feature-kicker">{h.dailyKicker}</span>
            <strong>{h.dailyTitle}</strong>
            <small>
              {dailyFetching && planName !== 'Foundation' ? h.loading
                : dailyError ? h.dailyLoadError
                : hasNextPending ? h.dailyMore
                : dailyAssignment ? (dailyAssignment.status === 'completed' ? h.dailyDone : h.dailyNew)
                : planName === 'Foundation' ? h.dailyUpToDate : h.dailyUnavailable}
            </small>
          </button>

          <button className="feature-card" onClick={handleFlashcardsClick}>
            <span className="feature-icon">🃏</span>
            <span className="feature-kicker">{h.reviewKicker}</span>
            <strong>{h.reviewTitle}</strong>
            <small>{h.reviewText}</small>
          </button>
          
          <button className="feature-card" onClick={() => window.open('https://the-fluency-times.vercel.app/', '_blank')}>
            <span className="feature-icon" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span>🗞️</span>
              <span style={{ fontSize: '0.65rem', background: 'rgba(200, 136, 58, 0.15)', padding: '2px 8px', borderRadius: 99, color: 'var(--amber)', fontWeight: 800 }}>{h.newsBadge}</span>
            </span>
            <span className="feature-kicker">{h.newsKicker}</span>
            <strong>{h.newsTitle}</strong>
            <small>{h.newsText}</small>
          </button>

          <button className="feature-card" onClick={() => navigate('/library')}>
            <span className="feature-icon" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
              <span>🎧</span>
              <span style={{ fontSize: '0.65rem', background: 'rgba(138, 124, 255, 0.15)', padding: '2px 8px', borderRadius: 99, color: 'var(--purple)', fontWeight: 800 }}>{h.libraryBadge}</span>
            </span>
            <span className="feature-kicker">{h.libraryKicker}</span>
            <strong>{h.libraryTitle}</strong>
            <small>{h.libraryText}</small>
          </button>
        </section>

        <HomeFeed onDueCount={setDueCount} />

        <section className="section-block" id="weeksSection">
          <div className="section-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <p>{h.weeksKicker}</p>
              <h2>{h.latestWeeksTitle}</h2>
            </div>
            {weeks.length > 2 && <button onClick={() => navigate('/history')} style={{ background: 'none', border: 'none', color: 'var(--amber)', fontWeight: 800, cursor: 'pointer', fontSize: '1rem' }}>{h.seeHistory}</button>}
          </div>
          <section className="weeks-grid">
            {weeks.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>{h.noWeeks}</p>
            ) : (
              // As 2 semanas mais recentes; o resto fica no Histórico
              weeks.map((week, index) => ({ week, number: index + 1 })).slice(-2).reverse().map(({ week, number }) => (
                <article key={week.id} className="week-card" onClick={() => setSelectedWeek(week)}>
                  <div className="card-head">
                    <p className="card-number">{h.weekLabel} {number}</p>
                    <h2 className="card-title">{week.title}</h2>
                    {week.task && <span style={{ display: 'inline-block', marginTop: 6, fontSize: '0.7rem', fontWeight: 800, color: 'var(--amber)', textTransform: 'uppercase' }}>{h.hasTask}</span>}
                  </div>
                  <div className="card-body">
                    <p className="card-focus">{week.description}</p>
                    <div className="card-cta">
                      <span>{h.seeMaterial}</span>
                      <span className="card-cta-arrow">→</span>
                    </div>
                  </div>
                </article>
              ))
            )}
          </section>
        </section>

        <section className="section-block" id="extraContentSection" style={{ marginTop: 40, borderTop: '1px solid var(--line)', paddingTop: 40 }}>
          <div className="section-heading">
            <p>{h.extraKicker}</p>
            <h2 style={{ fontSize: '1.4rem' }}>{h.extraTitle}</h2>
            <span>{h.extraText}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 15 }}>
            {unseenExtras.length === 0 ? (
              <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>{h.noExtra}</p>
            ) : (
              unseenExtras.map(content => (
                <article key={content.id} style={{ background: 'var(--paper)', borderRadius: 16, border: '1px solid var(--line)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {content.image ? (
                        <img src={content.image} alt={content.title} style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--line)' }} />
                      ) : (
                        <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--cream)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--muted)', fontSize: '1.2rem', border: '1px solid var(--line)' }}>
                          📄
                        </div>
                      )}
                      <div>
                        <h3 style={{ margin: '0 0 4px', fontSize: '1rem', color: 'var(--text)' }}>{content.title}</h3>
                        <span style={{ fontSize: '0.7rem', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 'bold' }}>
                          {content.level} • {content.type}
                        </span>
                      </div>
                    </div>
                    {localCompletedExtras.includes(content.id) ? (
                      <button onClick={() => handleToggleExtraCompleted(content.id)} style={{ background: 'transparent', border: '1px solid #2D7158', padding: '4px 10px', borderRadius: 99, fontSize: '0.7rem', cursor: 'pointer', color: '#2D7158', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
                        {h.seen}
                      </button>
                    ) : (
                      <button onClick={() => handleToggleExtraCompleted(content.id)} style={{ background: 'transparent', border: '1px solid var(--line)', padding: '4px 10px', borderRadius: 99, fontSize: '0.7rem', cursor: 'pointer', color: 'var(--text)', whiteSpace: 'nowrap' }}>
                        {h.markSeen}
                      </button>
                    )}
                  </div>
                  
                  <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--muted)', lineHeight: 1.5 }}>{content.summary}</p>
                  
                  {content.links && content.links.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                      {content.links.map((link, idx) => (
                        <a key={idx} href={link.url} target="_blank" rel="noopener noreferrer" style={{ padding: '6px 12px', background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 8, fontSize: '0.75rem', color: 'var(--text)', textDecoration: 'none', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 5 }}>
                          ↗ {link.platform}
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </section>

      </main>

      {showUpgradeModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20, 10, 20, 0.85)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <div style={{ background: 'var(--paper)', width: '100%', maxWidth: 450, borderRadius: 28, overflow: 'hidden', position: 'relative', border: '1px solid var(--plum)', textAlign: 'center', padding: 40 }}>
            <button onClick={() => setShowUpgradeModal(false)} style={{ position: 'absolute', top: 20, right: 20, background: 'var(--cream)', border: '1px solid var(--line)', color: 'var(--text)', width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', display: 'grid', placeItems: 'center', fontWeight: 'bold' }}>✕</button>
            <span style={{ fontSize: '3.5rem', display: 'block', margin: '0 auto 15px' }}>🔒</span>
            <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '2.2rem', color: 'var(--plum)', marginBottom: 15, lineHeight: 1.1 }}>{h.upgradeTitle}</h2>
            <p style={{ color: 'var(--text)', fontSize: '1rem', lineHeight: 1.6, marginBottom: 30 }}>
              {h.upgradeBefore} <strong>Fluency</strong> {h.upgradeAfter}
            </p>
            <button onClick={() => setShowUpgradeModal(false)} style={{ padding: '14px 28px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 999, fontWeight: 800, fontSize: '1rem', width: '100%', cursor: 'pointer' }}>{h.understood}</button>
          </div>
        </div>
      )}

      {showDailyModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20, 10, 20, 0.6)', backdropFilter: 'blur(8px)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20, animation: 'fadeIn 0.3s ease-out' }}>
          <div style={{ background: 'var(--paper)', width: '100%', maxWidth: 800, borderRadius: 32, overflow: 'hidden', position: 'relative', border: '1px solid var(--line)', maxHeight: '100%', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ padding: '30px 30px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--line)', flexShrink: 0 }}>
              <div>
                <span style={{ fontSize: '0.7rem', background: 'rgba(200, 136, 58, 0.15)', padding: '2px 8px', borderRadius: 99, color: 'var(--amber)', fontWeight: 'bold', textTransform: 'uppercase' }}>{h.dailyModalKicker}</span>
                <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '1.8rem', color: 'var(--plum)', margin: '10px 0 0' }}>{h.dailyModalTitle}</h2>
              </div>
              <button onClick={() => setShowDailyModal(false)} style={{ background: 'var(--cream)', border: '1px solid var(--line)', color: 'var(--text)', width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', display: 'grid', placeItems: 'center', fontWeight: 'bold' }}>✕</button>
            </div>

            <div style={{ padding: '30px', overflowY: 'auto', flex: 1, background: 'var(--paper)', WebkitOverflowScrolling: 'touch' }}>
              {dailyFetching ? (
                <p style={{ textAlign: 'center', color: 'var(--muted)' }}>{h.loading}</p>
              ) : dailyError ? (
                <div style={{ textAlign: 'center', padding: '40px 0' }}>
                  <p>{h.dailyLoadError}</p>
                  <button onClick={() => fetchDailyAssignment()}>{h.dailyRetry}</button>
                </div>
              ) : !dailyAssignment || !dailyContentDetails ? (
                <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--muted)' }}>
                  <span style={{ fontSize: '3rem', display: 'block', margin: '0 auto 15px' }}>✨</span>
                  <p>{h.dailyUnavailable}</p>
                </div>
              ) : (
                <>
                  <div style={{ marginBottom: 30 }}>
                    <h3 style={{ fontSize: '1.6rem', color: 'var(--text)', margin: '0 0 15px' }}>{dailyContentDetails.title}</h3>
                    
                    {/* TRANSLATION DISPLAY */}
                    <div className="translation-display" style={{ 
                        position: 'sticky',
                        zIndex: 4,
                        top: -10, // slightly up to look good in modal
                        minHeight: 82,
                        padding: '16px 22px',
                        margin: '-2px 0 30px',
                        border: '1px solid rgba(200,136,58,0.35)', // matches amber
                        borderRadius: 18,
                        background: 'rgba(20,10,30,0.95)',
                        boxShadow: '0 13px 32px rgba(0,0,0,0.25)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 18,
                        backdropFilter: 'blur(12px)'
                    }}>
                      {activeTranslation ? (
                        <>
                          <span style={{ color: '#bbaacb', fontSize: '0.85rem' }}>{activeTranslation.text}</span>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
                            <strong style={{ fontFamily: 'Georgia, serif', fontSize: '1.3rem', color: '#fff', textAlign: 'right' }}>{activeTranslation.translation}</strong>
                            {planName !== 'Foundation' && (
                              addedWords.includes(activeTranslation.text.toLowerCase()) ? (
                                <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#2ed573' }}>{h.inFlashcards}</span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={handleAddWordToFlashcards}
                                  disabled={addingWord}
                                  style={{ padding: '4px 12px', fontSize: '0.75rem', fontWeight: 800, background: 'transparent', color: 'var(--amber)', border: '1px solid var(--amber)', borderRadius: 999, cursor: addingWord ? 'wait' : 'pointer' }}
                                >
                                  {addingWord ? h.adding : '+ Flashcards'}
                                </button>
                              )
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          <span style={{ color: '#bbaacb', fontSize: '0.85rem' }}>{h.clickWord}</span>
                          <strong style={{ fontFamily: 'Georgia, serif', fontSize: '1.3rem', color: '#fff', opacity: 0.5, textAlign: 'right' }}>{h.translationHere}</strong>
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 28, flexWrap: 'wrap', gap: 20 }}>
                      <div>
                        <p style={{ fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 800, color: 'var(--muted)', margin: '0 0 5px 0' }}>{h.read}</p>
                        <h4 style={{ margin: 0, fontFamily: 'Georgia, serif', fontSize: '2.4rem', fontWeight: 500, color: 'var(--text)' }}>{h.theText}</h4>
                      </div>
                    </div>

                    <div className="reading-content" style={{ 
                        borderLeft: '2px solid var(--amber)',
                        padding: '2px 0 2px 28px',
                        fontFamily: 'Georgia, "Times New Roman", serif',
                        fontSize: '1.18rem',
                        lineHeight: 1.7,
                        color: 'var(--text)'
                    }}>
                      {renderContentWithVocab(dailyContentDetails.content)}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                    {dailyContentDetails.questions?.map((q, index) => {
                      const isDone = dailyAssignment.status === 'completed';
                      const currentAnswers = dailyAssignment.studentAnswers || {};
                      const isSelectedOpt = (opt) => currentAnswers[index] === opt;
                      const isCorrectOpt = (opt) => q.correctOption === opt;
                      
                      return (
                        <div key={index} style={{ background: 'var(--paper)', border: '1px solid var(--plum-mid)', padding: 25, borderRadius: 20 }}>
                          <h4 style={{ margin: '0 0 20px', fontSize: '1.1rem', color: 'var(--plum)' }}>{index + 1}. {q.questionText}</h4>
                          <div style={{ display: 'grid', gap: 12 }}>
                            {['A', 'B', 'C', 'D'].map(opt => {
                              const optionText = q.options ? q.options[opt] : '';
                              let bgColor = 'var(--cream)';
                              let borderColor = 'var(--line)';
                              let textColor = 'var(--text)';
                              let icon = null;

                              if (isDone) {
                                if (isSelectedOpt(opt) && isCorrectOpt(opt)) {
                                  bgColor = '#EAF7F1'; borderColor = '#2D7158'; textColor = '#2D7158'; icon = '✅';
                                } else if (isSelectedOpt(opt) && !isCorrectOpt(opt)) {
                                  bgColor = '#FDEBEB'; borderColor = '#9D2828'; textColor = '#9D2828'; icon = '❌';
                                } else if (isCorrectOpt(opt)) {
                                  bgColor = '#EAF7F1'; borderColor = '#2D7158'; textColor = '#2D7158'; icon = '✅';
                                }
                              } else {
                                if (isSelectedOpt(opt)) {
                                  bgColor = 'var(--plum-light)'; borderColor = 'var(--plum)'; textColor = 'var(--plum)'; icon = '🔘';
                                }
                              }

                              return (
                                <button 
                                  key={opt}
                                  disabled={isDone || dailyLoading || dailyFetching}
                                  onClick={() => handleAnswerDaily(index, opt)}
                                  style={{ 
                                    display: 'flex', alignItems: 'center', gap: 15, padding: '16px 20px', 
                                    background: bgColor, border: `1px solid ${borderColor}`, borderRadius: 12, 
                                    cursor: isDone ? 'default' : 'pointer', textAlign: 'left',
                                    color: textColor, transition: '0.2s', width: '100%',
                                    opacity: isDone && !isSelectedOpt(opt) && !isCorrectOpt(opt) ? 0.5 : 1
                                  }}
                                >
                                  <span style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--paper)', border: `1px solid ${borderColor}`, display: 'grid', placeItems: 'center', fontWeight: 'bold', flexShrink: 0 }}>{opt}</span>
                                  <span style={{ flex: 1, fontSize: '0.95rem' }}>{optionText}</span>
                                  {icon && <span style={{ fontSize: '1.2rem' }}>{icon}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {dailyAssignment.status === 'completed' && (
                    <div style={{ marginTop: 25, textAlign: 'center', padding: 20, background: '#EAF7F1', borderRadius: 16, color: '#2D7158', border: '1px solid #2D7158' }}>
                      <span style={{ fontSize: '2rem', display: 'block', marginBottom: 10 }}>🎉</span>
                      <h3 style={{ margin: '0 0 5px' }}>{h.exerciseDone}</h3>
                      <p style={{ margin: hasNextPending ? '0 0 15px' : 0 }}>{h.score(dailyAssignment.score, dailyAssignment.totalQuestions)}</p>
                      {hasNextPending && (
                        <div>
                        <p>{h.dailyMore}</p>
                        <button disabled={dailyFetching} onClick={() => fetchDailyAssignment(true)} style={{ padding: '10px 20px', background: '#2D7158', color: '#fff', border: 'none', borderRadius: 99, fontWeight: 'bold', cursor: 'pointer' }}>
                          {h.nextExercise}
                        </button>
                        </div>
                      )}
                    </div>
                  )}
                  
                  {dailyAssignment.status === 'pending' && Object.keys(dailyAssignment.studentAnswers || {}).length > 0 && Object.keys(dailyAssignment.studentAnswers || {}).length < (dailyContentDetails.questions?.length || 1) && (
                    <div style={{ marginTop: 25, textAlign: 'center', padding: 15, color: 'var(--muted)' }}>
                      {h.remaining((dailyContentDetails.questions?.length || 1) - Object.keys(dailyAssignment.studentAnswers || {}).length)}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedWeek && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20, 10, 20, 0.6)', backdropFilter: 'blur(8px)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20, animation: 'fadeIn 0.3s ease-out' }}>
          <div style={{ background: 'var(--paper)', width: '100%', maxWidth: 650, borderRadius: 32, overflow: 'hidden', position: 'relative', border: '1px solid var(--line)', maxHeight: '100%', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}>
            <div style={{ background: 'radial-gradient(ellipse at 100% 0%,rgba(200,136,58,.15),transparent 50%),linear-gradient(140deg,var(--plum),var(--plum-mid))', padding: '40px 30px', position: 'relative', flexShrink: 0 }}>
              <button onClick={() => {
                setSelectedWeek(null);
                navigate(location.pathname, { replace: true, state: {} });
              }} style={{ position: 'absolute', top: 20, right: 20, background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', display: 'grid', placeItems: 'center', fontWeight: 'bold' }}>✕</button>
              <h2 style={{ margin: '0 0 10px', fontSize: '2.4rem', color: '#fff', fontFamily: '"Playfair Display", serif' }}>{selectedWeek.title}</h2>
              <p style={{ color: 'rgba(255,255,255,0.85)', margin: 0, fontSize: '1rem', maxWidth: '90%', lineHeight: 1.5 }}>{selectedWeek.description}</p>
            </div>
            <div style={{ padding: '30px', overflowY: 'auto', flex: 1, background: 'var(--paper)', WebkitOverflowScrolling: 'touch' }}>
              {(!selectedWeek.links || selectedWeek.links.length === 0) ? (
                <>
                  <h3 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 20, fontWeight: 800 }}>{h.classMaterials}</h3>
                  <div style={{ padding: 30, textAlign: 'center', background: 'var(--cream)', borderRadius: 20, border: '1px dashed var(--line)' }}>
                    <p style={{ color: 'var(--muted)', margin: 0 }}>{h.noClassMaterials}</p>
                  </div>
                </>
              ) : (
                <div style={{ display: 'grid', gap: 24 }}>
                  {selectedWeek.links.filter(l => l.type === 'recording').length > 0 && (
                    <div>
                      <h3 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 15, fontWeight: 800 }}>{h.recordings}</h3>
                      <div style={{ display: 'grid', gap: 14 }}>
                        {selectedWeek.links.filter(l => l.type === 'recording').map((link, i) => (
                          <div key={i} onClick={() => {
                            if (window.innerWidth <= 768) {
                              window.open(link.url, '_blank', 'noopener,noreferrer');
                            } else {
                              setActiveVideoUrl(formatDriveUrl(link.url));
                            }
                          }} style={{ display: 'flex', justifyContent: 'space-between', padding: '20px', background: 'var(--cream)', borderRadius: 20, color: 'var(--text)', border: '1px solid var(--line)', alignItems: 'center', cursor: 'pointer' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 15 }}>
                              <div style={{ width: 44, height: 44, background: 'var(--paper)', borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: '1.2rem', color: 'var(--plum)' }}>▶️</div>
                              <div><span style={{ fontWeight: 'bold', fontSize: '1.05rem', display: 'block' }}>{link.title}</span></div>
                            </div>
                            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--plum)', color: '#fff', display: 'grid', placeItems: 'center' }}>▶</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedWeek.links.filter(l => l.type !== 'recording').length > 0 && (
                    <div>
                      <h3 style={{ fontSize: '0.9rem', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 15, fontWeight: 800 }}>{h.extraMaterials}</h3>
                      <div style={{ display: 'grid', gap: 14 }}>
                        {selectedWeek.links.filter(l => l.type !== 'recording').map((link, i) => (
                          <a key={i} href={link.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', justifyContent: 'space-between', padding: '20px', background: 'var(--cream)', borderRadius: 20, textDecoration: 'none', color: 'var(--text)', border: '1px solid var(--line)', alignItems: 'center' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 15 }}>
                              <div style={{ width: 44, height: 44, background: 'var(--paper)', borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: '1.2rem' }}>🔗</div>
                              <div><span style={{ fontWeight: 'bold', fontSize: '1.05rem', display: 'block' }}>{link.title}</span></div>
                            </div>
                            <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--plum)', color: '#fff', display: 'grid', placeItems: 'center' }}>→</div>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
              {selectedWeek.task && (
                <div style={{ marginTop: 24 }}>
                  <WeekTask week={selectedWeek} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Video Modal */}
      {activeVideoUrl && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.95)', zIndex: 9999, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 20, backdropFilter: 'blur(5px)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', maxWidth: 900, margin: '0 auto 20px', gap: 10 }}>
            <button onClick={() => {
              setActiveVideoUrl(null);
              setSelectedWeek(null);
              navigate(location.pathname, { replace: true, state: {} });
            }} style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', padding: '10px 20px', borderRadius: 99, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 'bold' }}>{h.backHome}</button>
            <button onClick={() => setActiveVideoUrl(null)} style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)', color: '#fff', width: 44, height: 44, borderRadius: '50%', cursor: 'pointer', display: 'grid', placeItems: 'center', fontWeight: 'bold', flexShrink: 0 }}>✕</button>
          </div>
          <div style={{ background: '#000', width: '100%', maxWidth: 900, margin: '0 auto', borderRadius: 16, overflow: 'hidden', position: 'relative', boxShadow: '0 20px 40px rgba(0,0,0,0.5)', height: '70vh', minHeight: 300 }}>
            <iframe 
              src={activeVideoUrl} 
              style={{ width: '100%', height: '100%', border: 'none' }} 
              allow="autoplay; fullscreen" 
              title="Gravação da Aula"
            ></iframe>
          </div>
        </div>
      )}
      {showGoalModal && (
        <div data-result-modal style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20, 10, 20, 0.85)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <div style={{ background: 'var(--paper)', width: '100%', maxWidth: 450, borderRadius: 28, overflow: 'hidden', position: 'relative', border: '1px solid #FF5A1E', textAlign: 'center', padding: '50px 40px', boxShadow: '0 20px 60px rgba(255, 90, 30, 0.2)' }}>
            <span style={{ fontSize: '5rem', display: 'block', margin: '0 auto 15px', animation: 'bounce 1s infinite' }}>{streakGoalAchieved ? '🏆' : '🔥'}</span>
            <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '2.5rem', color: '#FF5A1E', marginBottom: 15, lineHeight: 1.1 }}>
              {streakGoalAchieved ? h.goalDone : h.goalReached}
            </h2>
            <p style={{ color: 'var(--text)', fontSize: '1.1rem', lineHeight: 1.6, marginBottom: 10 }}>
              {streakGoalAchieved 
                ? h.goalDoneText(userData?.streakGoal || 3)
                : h.goalReachedText}
            </p>
            <p style={{ color: 'var(--muted)', fontSize: '0.95rem', marginBottom: 30 }}>{h.streakBefore} <strong>{userData?.currentStreak || 0} {h.days}</strong>{h.streakAfter}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {hasNextPending && (
                <>
                  <p>{h.dailyMore}</p>
                  <button onClick={() => { setShowCompleteModal(false); setShowGoalModal(false); fetchDailyAssignment(true); }} style={{ padding: '14px 28px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 999, fontWeight: 800, cursor: 'pointer' }}>{h.nextExercise}</button>
                </>
              )}
              <button onClick={() => { setShowGoalModal(false); setStreakGoalAchieved(false); }} style={{ padding: '16px 28px', background: '#FF5A1E', color: '#fff', border: 'none', borderRadius: 999, fontWeight: 800, fontSize: '1.1rem', width: '100%', cursor: 'pointer', transition: '0.2s' }}>{h.close}</button>
            </div>
          </div>
        </div>
      )}

      {showCompleteModal && (
        <div data-result-modal style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(20, 10, 20, 0.85)', backdropFilter: 'blur(12px)', zIndex: 2000, display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <div style={{ background: 'var(--paper)', width: '100%', maxWidth: 450, borderRadius: 28, overflow: 'hidden', position: 'relative', border: '1px solid var(--plum)', textAlign: 'center', padding: '50px 40px', boxShadow: '0 20px 60px rgba(138, 124, 255, 0.2)' }}>
            <span style={{ fontSize: '5rem', display: 'block', margin: '0 auto 15px', animation: 'bounce 1s infinite' }}>🎉</span>
            <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '2.5rem', color: 'var(--plum)', marginBottom: 15, lineHeight: 1.1 }}>{h.dailyFinished}</h2>
            <p style={{ color: 'var(--text)', fontSize: '1.1rem', lineHeight: 1.6, marginBottom: 30 }}>{h.dailyFinishedText}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {hasNextPending && (
                <>
                  <p>{h.dailyMore}</p>
                  <button onClick={() => { setShowCompleteModal(false); setShowGoalModal(false); fetchDailyAssignment(true); }} style={{ padding: '14px 28px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 999, fontWeight: 800, cursor: 'pointer' }}>{h.nextExercise}</button>
                </>
              )}
              <button onClick={() => setShowCompleteModal(false)} style={{ padding: '16px 28px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 999, fontWeight: 800, fontSize: '1.1rem', width: '100%', cursor: 'pointer', transition: '0.2s' }}>{h.close}</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
