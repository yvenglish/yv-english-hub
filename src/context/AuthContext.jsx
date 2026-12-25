import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { auth, db } from '../config/firebase';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { doc, getDoc, setDoc, getDocs, collection, query, where, arrayUnion, getCountFromServer, runTransaction, onSnapshot } from 'firebase/firestore';
import { buildLibrarySubmission, getLibrarySubmission } from '../data/libraryAnswers';
import { dailyWordId, dailyWordAfterTap } from '../data/dailyVocabulary';
import { BADGES } from '../data/badges';
import { getUserCourses, COURSES } from '../data/courses';
import { scheduleReview, DIFFICULT_LAPSES, studyDay } from '../data/srs';
import { claimXp, studyProgress, dailyAnswer } from '../data/studyProgress';
import { welcomeBonus, levelFromXp } from '../data/xp';
import { newJourney, getJourney, cityState } from '../data/journey';
import AppLoading from '../components/AppLoading';

const AuthContext = createContext();

// Dia de estudo com virada às 6h (offsetDays = -1 para ontem)
const getStudyDayStr = (offsetDays = 0) => studyDay(new Date(), offsetDays);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState(false);
  const [authAttempt, setAuthAttempt] = useState(0);
  const [unlockedBadges, setUnlockedBadges] = useState([]); // fila de badges recém-conquistadas para o toast
  const [xpEvents, setXpEvents] = useState([]); // fila de "+20 XP" / "Nível 5!" para o XpToast
  const [goalCelebration, setGoalCelebration] = useState(null); // { goal, next, streak } quando bate a meta de streak
  const [courseChoice, setCourseChoice] = useState(() => {
    try { return localStorage.getItem('yv_course'); } catch { return null; }
  });

  // Curso ativo do aluno: a última escolha no seletor, se ele ainda fizer esse curso
  const userCourses = getUserCourses(userData);
  const activeCourse = userCourses.includes(courseChoice) ? courseChoice : userCourses[0];

  const setActiveCourse = (course) => {
    setCourseChoice(course);
    try { localStorage.setItem('yv_course', course); } catch { /* sem storage */ }
  };

  // O tema de cores segue o curso (ver [data-course] no index.css). No admin, quem define é o seletor de curso do AdminHub.
  useEffect(() => {
    const root = document.documentElement;
    if (!userData) delete root.dataset.course;
    else if (userData.role !== 'master') root.dataset.course = activeCourse;
  }, [userData, activeCourse]);

  useEffect(() => {
    let disposed = false;
    let version = 0;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const attempt = ++version;
      const isCurrent = () => !disposed && version === attempt && auth.currentUser?.uid === user?.uid;
      setLoading(true);
      setStartupError(false);
      try {
        if (user) {
          // Fetch user data from Firestore
          const docRef = doc(db, 'users', user.uid);
          const docSnap = await getDoc(docRef);
          if (!isCurrent()) return;

          if (docSnap.exists()) {
            const data = docSnap.data();

            if (data.role === 'master' ? data.active === false : data.role !== 'student' || data.active !== true) {
              await signOut(auth);
              setUserData(null);
              setCurrentUser(null);
              alert('Sua conta foi desativada. Entre em contato com a YV English.');
              return;
            }

            // A limpeza do streak também lê o estado atual, sem sobrescrever estudo de outra aba.
            setCurrentUser(user);
            setUserData(data);
            // The validated profile opens immediately. Maintenance writes may wait
            // for connectivity and must never block startup or sign the user out.
            if (data.currentStreak > 0 && ![0,-1,-2].map(getStudyDayStr).includes(data.lastStreakDate)) void runTransaction(db, async tx => {
              if (!isCurrent()) return;
              const snap = await tx.get(docRef);
              if (!isCurrent() || !snap.exists()) return;
              const profile = snap.data();
              if (profile.currentStreak > 0 && ![0,-1,-2].map(getStudyDayStr).includes(profile.lastStreakDate)) {
                const updates = { currentStreak: 0, wordsStudiedToday: 0 };
                tx.update(docRef, updates);
                return { ...profile, ...updates };
              }
              return profile;
            }).catch(error => console.warn('Atualização do streak adiada:', error));

            // Update lastLogin tracking
            void setDoc(docRef, { lastLogin: new Date().toISOString() }, { merge: true })
              .catch(error => console.warn('Registro de acesso adiado:', error));
          } else {
            await signOut(auth);
            setUserData(null);
            setCurrentUser(null);
            alert('Cadastro pendente. Entre em contato com a YV English.');
          }
        } else {
          setCurrentUser(null);
          setUserData(null);
        }
      } catch (error) {
        if (!isCurrent()) return;
        console.error('Falha ao validar cadastro', error);
        setCurrentUser(null);
        setUserData(null);
        setStartupError(true);
      } finally {
        if (isCurrent()) setLoading(false);
      }
    });

    return () => { disposed = true; unsubscribe(); };
  }, [authAttempt]);

  // Snapshot autoritativo mantém XP/progresso sincronizados entre abas e dispositivos.
  useEffect(() => {
    if (!currentUser) return;
    return onSnapshot(doc(db, 'users', currentUser.uid), snap => {
      if (snap.exists() && auth.currentUser?.uid === currentUser.uid) setUserData(snap.data());
    }, err => console.error('Sincronização do perfil:', err));
  }, [currentUser]);

  const login = (email, password) => signInWithEmailAndPassword(auth, email, password);
  const logout = () => signOut(auth);
  const resetPassword = (email) => sendPasswordResetEmail(auth, email);

  // Confere o catálogo e concede as badges novas. "data" é o userData já com as últimas alterações.
  const awardBadges = async (data) => {
    if (!currentUser) return [];
    const owned = data.badges || [];

    let wordsCount = 0;
    if (!owned.includes('words_100')) {
      try {
        const agg = await getCountFromServer(collection(db, `users/${currentUser.uid}/flashcard_progress`));
        wordsCount = agg.data().count;
      } catch (err) { console.error(err); } // offline: confere na próxima vez
    }

    const stats = {
      streak: data.currentStreak || 0,
      dailyStreak: data.dailyStreak || 0,
      wordsCount,
      voiceLabCount: (data.voiceLabProgress || []).length,
      libraryLevels: data.libraryLevelsCompleted || [],
      goals: data.goalsCompleted || 0,
      records: data.recordsCount || 0
    };
    const earned = BADGES.filter(b => !owned.includes(b.id) && b.check(stats));
    if (earned.length === 0) return [];

    const ref = doc(db, 'users', currentUser.uid);
    const fresh = await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const owned = snap.data().badges || [];
      const missing = earned.filter(b => !owned.includes(b.id));
      if (missing.length) tx.update(ref, { badges: arrayUnion(...missing.map(b => b.id)) });
      return missing;
    });
    setUnlockedBadges(prev => [...prev, ...fresh]);
    return fresh;
  };

  const dismissUnlockedBadge = useCallback(() => setUnlockedBadges(prev => prev.slice(1)), []);

  const pushXpEvent = (result, profile = userData) => {
    if (!(result.gained > 0)) return;
    // Chegou numa cidade nova da viagem?
    let city = null;
    const journey = getJourney(profile, activeCourse);
    if (journey && result.updates?.xp != null) {
      const before = cityState(journey, result.updates.xp - result.gained, activeCourse);
      const after = cityState(journey, result.updates.xp, activeCourse);
      if (after.hops > before.hops) {
        city = { name: after.cityName, from: before.cityName, code: after.country.code, fromIndex: before.cityIndex, toIndex: after.cityIndex, cities: after.country.cities, revisit: after.revisit };
        // Se o voo internacional desse país já foi visto, registra a cidade nova como vista também
        const seen = profile?.journeySeen?.[activeCourse];
        if (!(journey.past || []).length || seen?.startedAt === journey.current.startedAt) {
          markJourneySeen(activeCourse, { startedAt: journey.current.startedAt, hops: after.hops }).catch(err => console.error('Viagem:', err));
        }
      }
    }
    setXpEvents(prev => [...prev, { id: `${Date.now()}-${Math.random()}`, amount: result.gained, levelUp: result.levelUp, boosted: result.multiplier > 1, city }]);
  };

  // Guarda o que o aluno já viu da viagem (para cada animação aparecer uma vez só)
  const markJourneySeen = useCallback(async (course, seen) => {
    if (!currentUser) return;
    await setDoc(doc(db, 'users', currentUser.uid), { journeySeen: { [course]: seen } }, { merge: true });
    setUserData(prev => ({ ...prev, journeySeen: { ...(prev?.journeySeen || {}), [course]: seen } }));
  }, [currentUser]);

  // Voo de boas-vindas à viagem já visto neste curso (aparece uma vez para cada aluno)
  const markJourneyIntro = useCallback(async (course) => {
    if (!currentUser) return;
    await setDoc(doc(db, 'users', currentUser.uid), { journeyIntro: { [course]: true } }, { merge: true });
    setUserData(prev => ({ ...prev, journeyIntro: { ...(prev?.journeyIntro || {}), [course]: true } }));
  }, [currentUser]);

  // Primeira visita à viagem do curso atual: começa no primeiro país
  const startJourney = useCallback(async () => {
    if (!currentUser) return;
    const journey = newJourney(0);
    await setDoc(doc(db, 'users', currentUser.uid), { journey: { [activeCourse]: journey } }, { merge: true });
    setUserData(prev => ({ ...prev, journey: { ...(prev?.journey || {}), [activeCourse]: journey } }));
  }, [currentUser, activeCourse]);
  const dismissXpEvent = useCallback(() => setXpEvents(prev => prev.slice(1)), []);

  // Bônus de boas-vindas do XP: uma vez por aluno, pelo histórico de antes do XP existir
  const welcomeRunning = useRef(null);
  useEffect(() => {
    if (!currentUser || !userData || userData.role !== 'student' || userData.xpWelcome || welcomeRunning.current === currentUser.uid) return;
    welcomeRunning.current = currentUser.uid;
    const uid = currentUser.uid;
    const docsOf = async (q) => { try { return (await getDocs(q)).docs; } catch (err) { console.warn(err); return []; } };
    (async () => {
      const dailyDocs = await docsOf(query(collection(db, 'daily_assignments'), where('studentId', '==', uid)));
      const taskDocs = await docsOf(query(collection(db, 'submissions'), where('studentId', '==', uid)));
      const ref = doc(db, 'users', uid);
      const result = await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const profile = snap.data();
        if (profile.xpWelcome) return null;
        const claimed = profile.xpClaimed || [];
        const bonus = welcomeBonus({
          dailies: dailyDocs.filter(d => d.data().status === 'completed' && !claimed.includes('daily:' + d.id)).length,
          episodes: profile.libraryProgress || [],
          extras: profile.completedExtraContents || [],
          tasks: taskDocs.map(d => d.id),
          voiceLab: (userData.voiceLabProgress || []).length,
          goals: userData.goalsCompleted || 0,
          records: userData.recordsCount || 0,
          claimed
        });
        const xpWelcome = { amount: bonus.amount, parts: bonus.parts, date: new Date().toISOString() };
        const xp = (profile.xp || 0) + bonus.amount;
        tx.update(ref, { xpWelcome, xp, ...(bonus.claims.length ? { xpClaimed: arrayUnion(...bonus.claims) } : {}) });
        return { bonus, xp };
      });
      if (result?.bonus.amount > 0 && auth.currentUser?.uid === uid) {
        setXpEvents(prev => [...prev, { id: `welcome-${uid}`, amount: result.bonus.amount, welcome: true, level: levelFromXp(result.xp) }]);
      }
    })().catch(err => { console.error('Bônus de XP:', err); welcomeRunning.current = null; });
  }, [currentUser, userData]);

  // Toda alteração acumulativa é calculada a partir do snapshot lido dentro da transação.
  const changeProfile = async (calculate) => {
    if (!currentUser) throw new Error('Sessão indisponível');
    const uid = currentUser.uid;
    const ref = doc(db, 'users', uid);
    const result = await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Perfil indisponível');
      const profile = snap.data();
      const result = await calculate(profile, tx);
      if (Object.keys(result.updates || {}).length) tx.set(ref, result.updates, { merge: true });
      return { ...result, profile: { ...profile, ...result.updates } };
    });
    // Efeitos visuais só acontecem depois do commit, nunca numa tentativa da transação.
    if (auth.currentUser?.uid === uid) {
      if (result.xpResult) {
        try { pushXpEvent(result.xpResult, result.profile); } catch (err) { console.error('Evento XP:', err); }
      }
      if (result.streakGoalCompleted) setGoalCelebration({ goal: result.updates.goalReached.goal, next: result.updates.streakGoal, streak: result.newStreak });
      if (result.checkBadges) {
        try { result.earnedBadges = await awardBadges(result.profile); }
        catch (err) { console.error('Badges:', err); }
      }
    }
    return result;
  };

  const awardXp = async (actions, claim = null) => changeProfile(profile => {
    const xpResult = claimXp(profile, actions, getStudyDayStr(), claim);
    return { updates: xpResult.updates, xpResult };
  });

  const recordStudy = async (wordsCount, _extraUpdates = {}, xp = {}) => {
    const today = getStudyDayStr();
    return changeProfile(profile => ({ ...studyProgress(profile, wordsCount, today, { ...xp, course: activeCourse }), checkBadges: true }));
  };

  // Respostas, conclusão, XP e streak da Daily são uma única operação atômica.
  const recordDailyCompletion = async (assignmentId, questions, index, option) => {
    const today = getStudyDayStr();
    const now = new Date().toISOString();
    return changeProfile(async (profile, tx) => {
      const ref = doc(db, 'daily_assignments', assignmentId);
      const snap = await tx.get(ref);
      const assignment = snap.data();
      if (!snap.exists() || assignment.studentId !== currentUser.uid || (assignment.course || 'en') !== activeCourse) throw new Error('Daily indisponível');
      const answer = dailyAnswer(assignment, questions, index, option, now);
      if (!answer) return { updates: {}, assignment: { id: assignmentId, ...assignment }, goalJustReached: false };
      tx.update(ref, answer);
      const progress = answer.status === 'completed' ? studyProgress(profile, 3, today, { actions: ['daily'], claim: 'daily:' + assignmentId, daily: true }) : { updates: {} };
      return { ...progress, assignment: { id: assignmentId, ...assignment, ...answer }, checkBadges: answer.status === 'completed' };
    });
  };

  const toggleExtraCompleted = async (id, completed) => changeProfile(profile => {
    const ids = new Set(profile.completedExtraContents || []);
    if (completed) ids.add(id); else ids.delete(id);
    const xpResult = claimXp(profile, completed ? ['extra_content'] : [], getStudyDayStr(), 'extra:' + id);
    return { updates: { completedExtraContents: [...ids], ...xpResult.updates }, xpResult };
  });

  const submitWeekTask = async (payload) => changeProfile((profile, tx) => {
    const progress = studyProgress(profile, 1, getStudyDayStr(), { actions: ['week_task'], claim: 'task:' + payload.weekId });
    tx.set(doc(db, 'submissions', payload.weekId), payload);
    return { ...progress, checkBadges: true };
  });

  // Concede retroativamente as badges de nível para episódios já concluídos
  const syncLibraryLevels = async (levels) => {
    if (!levels.some(l => l && !(userData?.libraryLevelsCompleted || []).includes(l))) return;
    return changeProfile(profile => {
    const current = profile.libraryLevelsCompleted || [];
    const missing = levels.filter(l => l && !current.includes(l));
    return { updates: missing.length ? { libraryLevelsCompleted: [...new Set([...current, ...missing])] } : {}, checkBadges: missing.length > 0 };
    });
  };

  const setStreakGoal = async (goal) => {
    if (!currentUser || !userData) return;
    // Trocar a meta mantém o streak; se a nova meta já foi alcançada, ela conta no próximo dia de estudo
    const updates = { streakGoal: goal };
    await setDoc(doc(db, 'users', currentUser.uid), updates, { merge: true });
    setUserData(prev => ({ ...prev, ...updates }));
  };

  // Palavras marcadas com ⭐ (formam o deck "Favoritas")
  const toggleFavoriteWord = async (wordId) => {
    const add = !(userData?.favoriteWords || []).includes(wordId);
    return changeProfile(profile => {
      const ids = new Set(profile.favoriteWords || []);
      if (add) ids.add(wordId); else ids.delete(wordId);
      return { updates: { favoriteWords: [...ids] } };
    });
  };

  const toggleLibraryFavorite = async (episodeId) => {
    const add = !(userData?.libraryFavorites || []).includes(episodeId);
    return changeProfile(profile => {
      const ids = new Set(profile.libraryFavorites || []);
      if (add) ids.add(episodeId); else ids.delete(episodeId);
      return { updates: { libraryFavorites: [...ids] } };
    });
  };

  const toggleLibraryProgress = async (episodeId, level) => {
    const marking = !(userData?.libraryProgress || []).includes(episodeId);
    return changeProfile(profile => {
      const ids = new Set(profile.libraryProgress || []);
      if (marking) ids.add(episodeId); else ids.delete(episodeId);
      const xpResult = claimXp(profile, marking ? ['library_episode'] : [], getStudyDayStr(), 'lib:' + episodeId);
      return { updates: { libraryProgress: [...ids], ...(marking && level ? { libraryLevelsCompleted: [...new Set([...(profile.libraryLevelsCompleted || []), level])] } : {}), ...xpResult.updates }, xpResult, checkBadges: marking };
    });
  };

  const recordVoiceLabProgress = async (challengeId) => {
    const result = await changeProfile(profile => {
      const current = profile.voiceLabProgress || [];
      if (current.includes(challengeId)) return { updates: {} };
      const progress = studyProgress(profile, 1, getStudyDayStr(), { actions: ['voice_lab'], claim: 'voice:' + challengeId });
      return { ...progress, updates: { ...progress.updates, voiceLabProgress: [...current, challengeId] }, checkBadges: true };
    });
    return { earnedBadge: (result.earnedBadges || []).length > 0 };
  };

  const updateFlashcardProgress = async (wordId, score) => {
    if (!currentUser) return;
    const ref = doc(db, `users/${currentUser.uid}/flashcard_progress`, wordId);
    const today = getStudyDayStr();
    try {
      await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        const next = scheduleReview(snap.exists() ? snap.data() : {}, score, today);
        tx.set(ref, { ...next, lastStudied: new Date().toISOString() }, { merge: true });
      });
    } catch (err) { console.error('Erro ao salvar flashcard:', err); }
  };

  // Usa o documento privado do aluno; as regras existentes já autorizam aluno e teacher.
  const saveLibraryAnswers = async (episode, answers) => changeProfile(profile => {
    const course = activeCourse;
    if (profile.active !== true || !getUserCourses(profile).includes(course)) throw new Error('Curso indisponível');
    const previous = getLibrarySubmission(profile, course, episode.id);
    const submission = buildLibrarySubmission({ episode, course, answers, now: new Date().toISOString(), previous });
    const progress = previous ? { updates: {}, newStreak: profile.currentStreak || 0 } : studyProgress(profile, 7, getStudyDayStr());
    return { ...progress, updates: { ...progress.updates, libraryAnswers: {
      ...profile.libraryAnswers, [course]: { ...profile.libraryAnswers?.[course], [episode.id]: submission }
    } }, submission, first: !previous, checkBadges: !previous };
  });

  // Três consultas à mesma palavra/tradução salvam um card privado no curso do aluno.
  // Não cria vocabulary_global, vocab_assignments ou conteúdo no admin.
  const registerDailyWordTap = async (term, translation) => {
    if (!currentUser || !['Fluency', 'Performance'].includes(userData?.plan)) return null;
    const uid = currentUser.uid;
    const course = activeCourse;
    const id = await dailyWordId(course, term, translation);
    const ref = doc(db, 'users', uid);
    const entry = await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists()) throw new Error('Perfil indisponível');
      const profile = snapshot.data();
      if (!getUserCourses(profile).includes(course) || !['Fluency', 'Performance'].includes(profile.plan)) throw new Error('Curso indisponível');
      const previous = profile.dailyVocabulary?.[course]?.[id];
      if (previous?.taps >= 3) return previous;
      const next = dailyWordAfterTap(previous, { id, term, translation, course });
      transaction.set(ref, { dailyVocabulary: { [course]: { [id]: next } } }, { merge: true });
      return next;
    });
    if (auth.currentUser?.uid === uid) {
      setUserData(prev => {
        if (!prev) return prev;
        const existing = prev.dailyVocabulary?.[course]?.[id];
        if ((existing?.taps || 0) >= entry.taps) return prev;
        return { ...prev, dailyVocabulary: {
          ...prev.dailyVocabulary, [course]: { ...prev.dailyVocabulary?.[course], [id]: entry }
        } };
      });
    }
    return entry;
  };

  // Recorde de um jogo (users/{uid}/game_scores/{gameId}). Jogar conta para o streak.
  const saveGameScore = async (gameId, score) => changeProfile(async (profile, tx) => {
    const ref = doc(db, `users/${currentUser.uid}/game_scores`, gameId);
    const snap = await tx.get(ref);
    const prev = snap.exists() ? snap.data() : { best: 0, plays: 0 };
    const previous = prev.best || 0;
    const isRecord = previous > 0 && score > previous;
    const best = Math.max(score, previous);
    tx.set(ref, { best, plays: (prev.plays || 0) + 1, lastScore: score, lastPlayed: new Date().toISOString() }, { merge: true });
    const progress = studyProgress(profile, Math.max(1, score), getStudyDayStr(), { actions: isRecord ? ['game', 'record'] : ['game'] });
    return { ...progress, updates: { ...progress.updates, ...(isRecord ? { recordsCount: (profile.recordsCount || 0) + 1 } : {}) }, isRecord, best, previous, firstPlay: previous === 0, checkBadges: true };
  });

  const getGameScores = async () => {
    if (!currentUser) return {};
    const snap = await getDocs(collection(db, `users/${currentUser.uid}/game_scores`));
    return Object.fromEntries(snap.docs.map(d => [d.id, d.data()]));
  };

  // Rodadas da Daily Review concluídas hoje (cada rodada tem até 7 palavras)
  const courseReview = userData?.reviewBatchesByCourse?.[activeCourse];
  const reviewBatchesToday = courseReview ? (courseReview.date === getStudyDayStr() ? courseReview.count : 0) : userCourses.length === 1 && userData?.reviewBatches?.date === getStudyDayStr() ? userData.reviewBatches.count : 0;

  // Cards para revisar hoje, dos mais atrasados para os mais recentes
  const getDueFlashcards = async () => {
    if (!currentUser) return [];
    const q = query(
      collection(db, `users/${currentUser.uid}/flashcard_progress`),
      where('nextReviewDate', '<=', getStudyDayStr())
    );
    const snap = await getDocs(q);
    return snap.docs
      .map(d => ({ wordId: d.id, ...d.data() }))
      .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));
  };

  // Palavras que o aluno errou várias vezes e ainda não consolidou
  const getDifficultFlashcards = async () => {
    if (!currentUser) return [];
    const q = query(
      collection(db, `users/${currentUser.uid}/flashcard_progress`),
      where('lapses', '>=', DIFFICULT_LAPSES)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ wordId: d.id, ...d.data() })).filter(p => (p.repetitions || 0) < 3);
  };


  const value = {
    currentUser,
    userData,
    userCourses,
    activeCourse,
    activeCourseInfo: COURSES[activeCourse],
    setActiveCourse,
    login,
    logout,
    resetPassword,
    recordStudy,
    recordDailyCompletion,
    syncLibraryLevels,
    unlockedBadges,
    xpEvents,
    startJourney,
    markJourneySeen,
    markJourneyIntro,
    dismissXpEvent,
    awardXp,
    goalCelebration,
    dismissGoalCelebration: () => setGoalCelebration(null),
    dismissUnlockedBadge,
    toggleLibraryFavorite,
    toggleFavoriteWord,
    toggleLibraryProgress,
    recordVoiceLabProgress,
    updateFlashcardProgress,
    getDueFlashcards,
    getDifficultFlashcards,
    reviewBatchesToday,
    saveGameScore,
    getGameScores,
    toggleExtraCompleted,
    submitWeekTask,
    registerDailyWordTap,
    saveLibraryAnswers,
    setStreakGoal
  };

  return (
    <AuthContext.Provider value={value}>
      {loading || startupError ? <AppLoading key={authAttempt} error={startupError} es={courseChoice === 'es'} onRetry={() => setAuthAttempt(n => n + 1)} /> : children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
