import AdminSchedule from '../components/schedule/AdminSchedule';
import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { db } from '../config/firebase';
import { collection, getDocs, getDoc, query, where, doc, updateDoc, addDoc, deleteDoc, runTransaction } from 'firebase/firestore';
import LibraryAdminTab from '../components/admin/LibraryAdminTab';
import VoiceLabAdminTab from '../components/admin/VoiceLabAdminTab';
import ExtraContentAdminTab from '../components/admin/ExtraContentAdminTab';
import AnalyticsDashboard from '../components/admin/AnalyticsDashboard';
import AdminModal from '../components/admin/AdminModal';
import { createStudent } from '../services/studentService';
import ProductionAdminTab from '../components/admin/ProductionAdminTab';
import GamesAdminTab from '../components/admin/GamesAdminTab';
import LeadsAdminTab from '../components/admin/LeadsAdminTab';
import JourneyAdmin from '../components/admin/JourneyAdmin';
import { TASK_TYPES } from '../data/production';
import { weekTaskNotificationPatch } from '../data/weekTasks';
import { notifyWeekTaskPublished } from '../services/weekTaskNotification';
import { COURSES, inCourse, getUserCourses } from '../data/courses';
import { SUGGESTED_DECK_ICONS, getDeckIcon } from '../data/deckIcons';
import { DAILY_LEVELS } from '../data/adaptiveDaily';
import './AdminHub.css';

// Jogos que a teacher pode desligar em cada deck
const DECK_GAME_MODES = [
  { id: 'match', label: '🧩 Combinar' },
  { id: 'blast', label: '🚀 Blast' },
  { id: 'listen', label: '👂 Ouça e escolha' },
  { id: 'hangman', label: '🔤 Forca' },
  { id: 'write', label: '✍️ Escrever' }
];

const ADMIN_TAB_LABELS = {
  agenda: 'Agenda e registros',
  analytics: 'Analytics',
  students: 'Alunos',
  diagnosticos: 'Diagnósticos',
  'correções': 'Correções',
  weeks: 'Semanas',
  daily: 'Daily Content',
  vocabulary: 'Vocabulário Global',
  games: 'Jogos',
  library: 'Biblioteca',
  'voice-lab': 'Voice Lab',
  extra: 'Conteúdo Extra'
};

export default function AdminHub() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('students');
  // Curso que o admin está gerenciando: filtra os conteúdos e marca os novos
  const [adminCourse, setAdminCourse] = useState('en');
  const [students, setStudents] = useState([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [loading, setLoading] = useState(false);
  
  // Admin UI Modals
  const [isWeekModalOpen, setIsWeekModalOpen] = useState(false);
  const [isDailyModalOpen, setIsDailyModalOpen] = useState(false);
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);
  const [isDeckModalOpen, setIsDeckModalOpen] = useState(false);

  // Global Data for Dashboard
  const [globalAssignments, setGlobalAssignments] = useState([]);

  // Student Profiles
  const [editingStudent, setEditingStudent] = useState(null);
  const [studentToDelete, setStudentToDelete] = useState(null);
  const [selectedStudentProfile, setSelectedStudentProfile] = useState(null);
  const [newStudent, setNewStudent] = useState(null); // { name, email, plan, dueDate } quando o formulário está aberto

  // Weeks State
  const [weeks, setWeeks] = useState([]);
  const [editingWeek, setEditingWeek] = useState(null);
  const [weekTitle, setWeekTitle] = useState('');
  const [weekDescription, setWeekDescription] = useState('');
  const [weekStudents, setWeekStudents] = useState([]);
  const [weekLinks, setWeekLinks] = useState([]);
  const [weekTaskPrompt, setWeekTaskPrompt] = useState('');
  const [weekTaskType, setWeekTaskType] = useState('text');
  const [currentLinkTitle, setCurrentLinkTitle] = useState('');
  const [currentLinkUrl, setCurrentLinkUrl] = useState('');
  const [currentLinkType, setCurrentLinkType] = useState('link'); // 'link' or 'recording'
  
  const [weekYear, setWeekYear] = useState(new Date().getFullYear().toString());
  const [weekMonth, setWeekMonth] = useState((new Date().getMonth() + 1).toString());
  const [weekNumber, setWeekNumber] = useState('1');
  
  const [expandedYear, setExpandedYear] = useState(new Date().getFullYear().toString());
  const [expandedMonth, setExpandedMonth] = useState((new Date().getMonth() + 1).toString());
  // Daily State
  const [dailySubTab, setDailySubTab] = useState('bank');
  const [bankItems, setBankItems] = useState([]);
  const [dailySearch, setDailySearch] = useState('');
  const [editingBankItem, setEditingBankItem] = useState(null);
  const [dailyTitle, setDailyTitle] = useState('');
  const [dailyTags, setDailyTags] = useState('');
  const [dailyLevel, setDailyLevel] = useState('');
  const [dailyLearningGoal, setDailyLearningGoal] = useState('');
  const [dailyContent, setDailyContent] = useState('');
  const [dailyQuestions, setDailyQuestions] = useState([
    { question: '', optA: '', optB: '', optC: '', optD: '', correct: 'A' }
  ]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictData, setConflictData] = useState(null);

  // Vocabulary State
  const [vocabSubTab, setVocabSubTab] = useState('words'); // words, decks, assign
  const [vocabWords, setVocabWords] = useState([]);
  const [decks, setDecks] = useState([]);
  const [editingWord, setEditingWord] = useState(null);
  const [wordTerm, setWordTerm] = useState('');
  const [wordTranslation, setWordTranslation] = useState('');
  const [wordImage, setWordImage] = useState('');
  const [wordTags, setWordTags] = useState('');
  const [wordSentences, setWordSentences] = useState([]);
  const [vocabWordSearch, setVocabWordSearch] = useState('');
  const [editingDeck, setEditingDeck] = useState(null);
  const [deckTitle, setDeckTitle] = useState('');
  const [deckDescription, setDeckDescription] = useState('');
  const [deckIcon, setDeckIcon] = useState('');
  const [deckDisabledModes, setDeckDisabledModes] = useState([]); // jogos desligados neste deck
  const [deckWordIds, setDeckWordIds] = useState([]);
  const [deckWordSearch, setDeckWordSearch] = useState('');
  const [vocabAssignStudents, setVocabAssignStudents] = useState([]);
  const [vocabAssignType, setVocabAssignType] = useState('deck');
  const [vocabAssignDeckId, setVocabAssignDeckId] = useState('');
  const [vocabAssignWordIds, setVocabAssignWordIds] = useState([]);

  const [assignWordSearch, setAssignWordSearch] = useState('');
  const [studentVocabAssignments, setStudentVocabAssignments] = useState([]);
  const [allVocabAssignments, setAllVocabAssignments] = useState([]);
  const [profileVocabAssignments, setProfileVocabAssignments] = useState([]);
  const [vocabAssignGroupBy, setVocabAssignGroupBy] = useState('student');
  // Scheduling State
  const [scheduleStudents, setScheduleStudents] = useState([]);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleContentId, setScheduleContentId] = useState('');
  const [studentAssignments, setStudentAssignments] = useState([]);

  useEffect(() => {
    setScheduleStudents([]);
    setScheduleContentId('');
    setStudentAssignments([]);
    setConflictModalOpen(false);
    setConflictData(null);
    fetchStudents();
    fetchGlobalAssignments();
    fetchWeeks();
    fetchDecks();
    fetchVocabWords();
    fetchDailyBank();
  }, [adminCourse]); // eslint-disable-line react-hooks/exhaustive-deps

  // O admin também troca de cores com o curso selecionado
  useEffect(() => {
    document.documentElement.dataset.course = adminCourse;
    return () => { delete document.documentElement.dataset.course; };
  }, [adminCourse]);

  useEffect(() => {
    if (activeTab === 'weeks') fetchWeeks();
    if (activeTab === 'daily') fetchDailyBank();
    if (activeTab === 'vocabulary') {
      fetchVocabWords();
      fetchDecks();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'vocabulary' && vocabSubTab === 'assign') {
      if (vocabAssignStudents.length === 1) {
        fetchVocabAssignments();
      } else if (vocabAssignStudents.length === 0) {
        fetchAllVocabAssignments();
      }
    } else {
      setStudentVocabAssignments([]);
    }
  }, [activeTab, vocabSubTab, vocabAssignStudents]);

  useEffect(() => {
    if (selectedStudentProfile) {
      const fetchProfileVocab = async () => {
        try {
          const q = query(collection(db, 'vocab_assignments'), where('studentId', '==', selectedStudentProfile.id));
          const snap = await getDocs(q);
          setProfileVocabAssignments(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
        } catch (err) { console.error(err); }
      };
      fetchProfileVocab();
    }
  }, [selectedStudentProfile]);

  useEffect(() => {
    if (activeTab === 'daily' && dailySubTab === 'schedule' && scheduleStudents.length === 1) {
      fetchAssignments();
    } else {
      setStudentAssignments([]);
    }
  }, [activeTab, dailySubTab, scheduleStudents]);

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, 'users'), where('role', '==', 'student'));
      const snap = await getDocs(q);
      // Só alunos do curso selecionado (inclui quem faz os dois cursos)
      const studentList = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(s => getUserCourses(s).includes(adminCourse));
      setStudents(studentList);
    } catch (err) { console.error(err); } 
    setLoading(false);
  };

  const handleCreateStudent = async () => {
    if (!newStudent.name.trim() || !newStudent.email.trim() || !newStudent.password) return alert('Preencha nome, email e senha!');
    if (newStudent.password.length < 6) return alert('A senha precisa ter pelo menos 6 caracteres.');
    setLoading(true);
    try {
      await createStudent(newStudent);
      alert(`Aluno criado! Envie para ${newStudent.email} o email e a senha de acesso.`);
      setNewStudent(null);
      fetchStudents();
    } catch (err) {
      console.error(err);
      const messages = {
        'auth/email-already-in-use': 'Já existe uma conta com esse email.',
        'auth/invalid-email': 'Email inválido.',
        'auth/weak-password': 'Senha fraca: use pelo menos 6 caracteres.'
      };
      alert(messages[err.code] || 'Erro ao criar aluno.');
    }
    setLoading(false);
  };

  const confirmDeleteStudent = async () => {
    if (!studentToDelete) return;
    setLoading(true);
    try {
      await deleteDoc(doc(db, 'users', studentToDelete.id));
      setStudentToDelete(null);
      setEditingStudent(null);
      fetchStudents();
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  const fetchGlobalAssignments = async () => {
    try {
      const snap = await getDocs(collection(db, 'daily_assignments'));
      setGlobalAssignments(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(a => inCourse(a, adminCourse)));
    } catch (err) { console.error(err); }
  };

  const fetchWeeks = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'weeks'));
      setWeeks(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(w => inCourse(w, adminCourse)));
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  const fetchDailyBank = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'daily_bank'));
      setBankItems(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(b => inCourse(b, adminCourse)));
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  const fetchAssignments = async () => {
    if (scheduleStudents.length !== 1) return;
    setLoading(true);
    try {
      const q = query(collection(db, 'daily_assignments'), where('studentId', '==', scheduleStudents[0]));
      const snap = await getDocs(q);
      setStudentAssignments(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(a => inCourse(a, adminCourse)));
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  const fetchVocabWords = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'vocabulary_global'));
      setVocabWords(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(w => inCourse(w, adminCourse)));
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  const fetchDecks = async () => {
    setLoading(true);
    try {
      const snap = await getDocs(collection(db, 'decks'));
      setDecks(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).filter(d => inCourse(d, adminCourse)));
    } catch (err) { console.error(err); }
    setLoading(false);
  };

  const fetchVocabAssignments = async () => {
    if (vocabAssignStudents.length !== 1) return;
    try {
      const q = query(collection(db, 'vocab_assignments'), where('studentId', '==', vocabAssignStudents[0]));
      const snap = await getDocs(q);
      setStudentVocabAssignments(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    } catch (err) { console.error(err); }
  };

  const fetchAllVocabAssignments = async () => {
    try {
      const snap = await getDocs(collection(db, 'vocab_assignments'));
      setAllVocabAssignments(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    } catch (err) { console.error(err); }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const formatDate = (isoString) => {
    if (!isoString) return 'Nunca logou';
    return new Date(isoString).toLocaleString('pt-BR');
  };

  // Weeks Functions
  const handleAddLink = () => {
    if (!currentLinkTitle || !currentLinkUrl) return;
    setWeekLinks([...weekLinks, { title: currentLinkTitle, url: currentLinkUrl, type: currentLinkType }]);
    setCurrentLinkTitle('');
    setCurrentLinkUrl('');
    setCurrentLinkType('link');
  };
  const handleRemoveLink = (index) => setWeekLinks(weekLinks.filter((_, i) => i !== index));

  const startEditWeek = (week) => {
    setEditingWeek(week);
    setWeekTitle(week.title);
    setWeekDescription(week.description);
    setWeekStudents([week.studentId]);
    setWeekLinks(week.links || []);
    setWeekTaskPrompt(week.task?.prompt || '');
    setWeekTaskType(week.task?.type || 'text');
    
    const dt = week.createdAt ? new Date(week.createdAt) : new Date();
    setWeekYear(week.year || dt.getFullYear().toString());
    setWeekMonth(week.month || (dt.getMonth() + 1).toString());
    setWeekNumber(week.weekNumber || '1');
    setIsWeekModalOpen(true);
  };

  const cancelEditWeek = () => {
    setEditingWeek(null);
    setWeekTitle(''); setWeekDescription(''); setWeekStudents([]); setWeekLinks([]);
    setWeekTaskPrompt(''); setWeekTaskType('text');
    setWeekYear(new Date().getFullYear().toString());
    setWeekMonth((new Date().getMonth() + 1).toString());
    setWeekNumber('1');
    setIsWeekModalOpen(false);
  };

  const handleSaveWeek = async () => {
    if (weekStudents.length === 0) return alert("Selecione pelo menos um aluno!");
    setLoading(true);
    try {
      if (editingWeek) {
        if (weekStudents.length !== 1) {
          setLoading(false);
          return alert("Na edição, deixe apenas o aluno original selecionado.");
        }
        const payload = {
          title: weekTitle,
          description: weekDescription,
          studentId: weekStudents[0],
          links: weekLinks,
          task: weekTaskPrompt.trim() ? { prompt: weekTaskPrompt.trim(), type: weekTaskType } : null,
          year: weekYear,
          month: weekMonth,
          weekNumber: weekNumber,
          updatedAt: new Date().toISOString()
        };
        const weekRef = doc(db, 'weeks', editingWeek.id);
        await runTransaction(db, async tx => {
          const saved = await tx.get(weekRef);
          if (!saved.exists()) throw new Error('Esta semana foi removida. Recarregue a lista.');
          const current = saved.data();
          tx.set(weekRef, { ...current, ...payload, ...weekTaskNotificationPatch(current, { ...current, ...payload }, payload.updatedAt) });
        });
        if (payload.task) void notifyWeekTaskPublished(editingWeek.id);
      } else {
        for (const studentId of weekStudents) {
          const payload = {
            title: weekTitle,
            description: weekDescription,
            studentId,
            links: weekLinks,
            task: weekTaskPrompt.trim() ? { prompt: weekTaskPrompt.trim(), type: weekTaskType } : null,
            year: weekYear,
            month: weekMonth,
            weekNumber: weekNumber,
            updatedAt: new Date().toISOString()
          };
          const material = { ...payload, course: adminCourse, createdAt: payload.updatedAt, publishedAt: payload.updatedAt };
          const saved = await addDoc(collection(db, 'weeks'), { ...material, ...weekTaskNotificationPatch(null, material, payload.updatedAt) });
          if (payload.task) void notifyWeekTaskPublished(saved.id);
        }
      }
      setIsWeekModalOpen(false);
      cancelEditWeek();
      fetchWeeks();
    } catch (err) { alert("Erro ao salvar semana."); console.error(err); }
    setLoading(false);
  };

  const handleDeleteWeek = async (id, skipConfirm = false) => {
    if (!skipConfirm && !window.confirm("Excluir esta semana?")) return;
    await deleteDoc(doc(db, 'weeks', id));
    fetchWeeks();
  };

  // Daily Bank Functions
  const startEditBankItem = (item) => {
    setEditingBankItem(item);
    setDailyTitle(item.title || '');
    setDailyTags(Array.isArray(item.tags) ? item.tags.join(', ') : item.tags || '');
    setDailyLevel(item.level || '');
    setDailyLearningGoal(item.learningGoal || '');
    setDailyContent(item.content || '');
    
    // Migration logic for old items
    if (item.questions && item.questions.length > 0) {
      setDailyQuestions(item.questions.map(q => ({
        question: q.questionText || q.question,
        optA: q.options?.A || '',
        optB: q.options?.B || '',
        optC: q.options?.C || '',
        optD: q.options?.D || '',
        correct: q.correctOption || 'A'
      })));
    } else if (item.question) {
      setDailyQuestions([{
        question: item.question,
        optA: item.options?.A || '',
        optB: item.options?.B || '',
        optC: item.options?.C || '',
        optD: item.options?.D || '',
        correct: item.correctOption || 'A'
      }]);
      setDailyQuestions([{ question: '', optA: '', optB: '', optC: '', optD: '', correct: 'A' }]);
    }
    setIsDailyModalOpen(true);
  };

  const cancelEditBankItem = () => {
    setEditingBankItem(null);
    setDailyTitle(''); setDailyTags(''); setDailyLevel(''); setDailyLearningGoal(''); setDailyContent('');
    setDailyQuestions([{ question: '', optA: '', optB: '', optC: '', optD: '', correct: 'A' }]);
    setIsDailyModalOpen(false);
  };

  const handleAddQuestion = () => {
    setDailyQuestions([...dailyQuestions, { question: '', optA: '', optB: '', optC: '', optD: '', correct: 'A' }]);
  };

  const handleUpdateQuestion = (index, field, value) => {
    const newQs = [...dailyQuestions];
    newQs[index][field] = value;
    setDailyQuestions(newQs);
  };
  const handleRemoveQuestion = (index) => setDailyQuestions(dailyQuestions.filter((_, i) => i !== index));

  const handleSaveDailyBank = async () => {
    if (!dailyTitle || !dailyContent || dailyQuestions.length === 0) {
      return alert("Preencha título, texto e ao menos uma pergunta!");
    }
    setLoading(true);
    try {
      const payload = {
        title: dailyTitle,
        tags: dailyTags,
        level: dailyLevel,
        learningGoal: dailyLearningGoal,
        content: dailyContent,
        questions: dailyQuestions.map(q => ({
          questionText: q.question,
          options: { A: q.optA, B: q.optB, C: q.optC, D: q.optD },
          correctOption: q.correct
        })),
        updatedAt: new Date().toISOString()
      };

      if (editingBankItem) {
        await updateDoc(doc(db, 'daily_bank', editingBankItem.id), payload);
      } else {
        await addDoc(collection(db, 'daily_bank'), { ...payload, course: adminCourse, createdAt: new Date().toISOString() });
      }
      cancelEditBankItem();
      setIsDailyModalOpen(false);
      fetchDailyBank();
    } catch (err) { alert("Erro ao salvar no banco."); console.error(err); }
    setLoading(false);
  };

  const handleDeleteBankItem = async (id) => {
    if (!window.confirm("Excluir exercício do banco?")) return;
    await deleteDoc(doc(db, 'daily_bank', id));
    fetchDailyBank();
  };

  // Schedule Functions
  const executeSchedule = async (studentsList, contentId, date) => {
    setLoading(true);
    try {
      const content = await getDoc(doc(db, 'daily_bank', contentId));
      if (!content.exists() || !inCourse(content.data(), adminCourse)) {
        alert('O conteúdo selecionado não pertence a este idioma. Selecione novamente.');
        setScheduleContentId('');
        return;
      }
      for (const studentId of studentsList) {
        const student = await getDoc(doc(db, 'users', studentId));
        if (!student.exists() || !getUserCourses(student.data()).includes(adminCourse)) {
          alert('Um aluno selecionado não está matriculado neste idioma. Revise a seleção.');
          return;
        }
      }
      for (const studentId of studentsList) {
        const payload = {
          studentId,
          contentId,
          scheduledDate: date,
          status: 'pending',
          course: adminCourse,
          createdAt: new Date().toISOString()
        };
        await addDoc(collection(db, 'daily_assignments'), payload);
      }
      
      alert(`Foram criados ${studentsList.length} agendamentos com sucesso!`);
      setScheduleDate(''); setScheduleContentId('');
      if (studentsList.length === 1) fetchAssignments();
      fetchGlobalAssignments();
    } catch (err) { console.error(err); alert('Não foi possível concluir o agendamento.'); }
    finally {
      setLoading(false);
      setConflictModalOpen(false);
    }
  };

  const handleScheduleAssignment = async () => {
    if (scheduleStudents.length === 0 || !scheduleDate || !scheduleContentId) return alert("Preencha tudo!");
    
    const conflicts = [];
    for (const studentId of scheduleStudents) {
      const existing = globalAssignments.find(a => a.studentId === studentId && a.scheduledDate === scheduleDate && inCourse(a, adminCourse));
      if (existing) {
        const studentObj = students.find(s => s.id === studentId);
        conflicts.push(studentObj ? studentObj.name : studentId);
      }
    }

    if (conflicts.length > 0) {
      setConflictData({ conflicts, scheduleStudents, scheduleContentId, scheduleDate });
      setConflictModalOpen(true);
      return;
    }

    executeSchedule(scheduleStudents, scheduleContentId, scheduleDate);
  };

  const handleDeleteAssignment = async (id) => {
    if (!window.confirm("Excluir agendamento?")) return;
    await deleteDoc(doc(db, 'daily_assignments', id));
    fetchAssignments();
    fetchGlobalAssignments();
  };

  // Vocabulary CRUD Functions
  const handleImportVocabJSON = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        // Aceita uma lista de palavras ou { "deck": { "title", "description", "icon" }, "words": [...] }
        const data = JSON.parse(event.target.result);
        const words = Array.isArray(data) ? data : data.words;
        const deckInfo = Array.isArray(data) ? null : data.deck;
        if (!Array.isArray(words)) throw new Error('Use uma lista de palavras ou { "deck": {...}, "words": [...] }.');
        if (deckInfo && !deckInfo.title) throw new Error('O deck precisa de "title".');
        const courseLabel = COURSES[adminCourse].label;
        const msg = deckInfo
          ? `Importar ${words.length} flashcards no deck "${deckInfo.title}" (${courseLabel})?`
          : `Importar ${words.length} flashcards (${courseLabel})?`;
        if (!window.confirm(msg)) return;
        setLoading(true);

        // Palavras que já existem neste curso são reaproveitadas, sem duplicar
        const existingByTerm = new Map(vocabWords.map(w => [w.term.trim().toLowerCase(), w.id]));
        const wordIds = [];
        let created = 0;
        for (const item of words) {
          if (!item.term || !item.translation) continue;
          const key = item.term.trim().toLowerCase();
          let id = existingByTerm.get(key);
          if (!id) {
            const ref = await addDoc(collection(db, 'vocabulary_global'), {
              term: item.term.trim(),
              translation: item.translation,
              imageUrl: item.imageUrl || '',
              hint: item.hint || '',
              tags: Array.isArray(item.tags) ? item.tags : (item.tags || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
              sentences: item.sentences || [],
              course: adminCourse,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            });
            id = ref.id;
            existingByTerm.set(key, id);
            created++;
          }
          if (!wordIds.includes(id)) wordIds.push(id);
        }

        let deckMsg = '';
        if (deckInfo) {
          // Deck com o mesmo nome no curso recebe as palavras novas; senão, cria um deck novo
          const existingDeck = decks.find(d => d.title.trim().toLowerCase() === deckInfo.title.trim().toLowerCase());
          if (existingDeck) {
            const merged = [...new Set([...(existingDeck.wordIds || []), ...wordIds])];
            await updateDoc(doc(db, 'decks', existingDeck.id), { wordIds: merged, updatedAt: new Date().toISOString() });
            deckMsg = ` Deck "${existingDeck.title}" atualizado (${merged.length} palavras).`;
          } else {
            await addDoc(collection(db, 'decks'), {
              title: deckInfo.title.trim(),
              description: deckInfo.description || '',
              icon: deckInfo.icon || '',
              disabledModes: Array.isArray(deckInfo.disabledGames) ? deckInfo.disabledGames : [],
              wordIds,
              course: adminCourse,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            });
            deckMsg = ` Deck "${deckInfo.title}" criado com ${wordIds.length} palavras.`;
          }
          fetchDecks();
        }
        fetchVocabWords();
        alert(`Importação concluída! ${created} palavras novas, ${wordIds.length - created} já existiam.${deckMsg}`);
      } catch (err) {
        console.error(err);
        alert("Erro ao ler JSON: " + err.message);
      } finally {
        setLoading(false);
      }
    };
    reader.readAsText(file);
    e.target.value = null;
  };

  const handleImportDailyJSON = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = JSON.parse(event.target.result);
        if (!Array.isArray(data)) throw new Error("JSON deve ser uma array.");
        if (!window.confirm(`Importar ${data.length} dailies?`)) return;
        setLoading(true);
        for (const item of data) {
          if (item.title && item.content) {
            await addDoc(collection(db, 'daily_bank'), {
              title: item.title,
              tags: item.tags || '',
              level: DAILY_LEVELS.includes(item.level) ? item.level : '',
              learningGoal: item.learningGoal || '',
              content: item.content,
              questions: item.questions || [],
              course: adminCourse,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            });
          }
        }
        fetchDailyBank();
        alert("Importação concluída com sucesso!");
      } catch (err) {
        console.error(err);
        alert("Erro ao ler JSON: " + err.message);
      } finally {
        setLoading(false);
      }
    };
    reader.readAsText(file);
    e.target.value = null;
  };

  const handleSaveWord = async () => {
    if (!wordTerm || !wordTranslation) return alert('Preencha termo e tradução!');
    setLoading(true);
    try {
      const payload = { 
        term: wordTerm, 
        translation: wordTranslation, 
        imageUrl: wordImage, 
        tags: wordTags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
          sentences: wordSentences,
        updatedAt: new Date().toISOString() 
      };
      if (editingWord) await updateDoc(doc(db, 'vocabulary_global', editingWord.id), payload);
      else await addDoc(collection(db, 'vocabulary_global'), { ...payload, course: adminCourse, createdAt: new Date().toISOString() });
      setEditingWord(null); setWordTerm(''); setWordTranslation(''); setWordImage(''); setWordTags(''); setWordSentences([]);
      setIsWordModalOpen(false);
      fetchVocabWords();
    } catch (e) { console.error(e); alert('Erro ao salvar.'); }
    setLoading(false);
  };

  const handleDeleteWord = async (id) => {
    if (!window.confirm('Excluir palavra?')) return;
    await deleteDoc(doc(db, 'vocabulary_global', id));
    fetchVocabWords();
  };

  const handleSaveDeck = async () => {
    if (!deckTitle || deckWordIds.length === 0) return alert('Preencha o título e adicione pelo menos 1 palavra!');
    setLoading(true);
    try {
      const payload = { 
        title: deckTitle, 
        description: deckDescription, 
        icon: deckIcon,
        disabledModes: deckDisabledModes,
        wordIds: deckWordIds, 
        updatedAt: new Date().toISOString() 
      };
      if (editingDeck) await updateDoc(doc(db, 'decks', editingDeck.id), payload);
      else await addDoc(collection(db, 'decks'), { ...payload, course: adminCourse, createdAt: new Date().toISOString() });
      setEditingDeck(null); setDeckTitle(''); setDeckDescription(''); setDeckWordIds([]); setDeckIcon(''); setDeckDisabledModes([]);
      setIsDeckModalOpen(false);
      fetchDecks();
    } catch (e) { console.error(e); alert('Erro ao salvar deck.'); }
    setLoading(false);
  };

  const handleDeleteDeck = async (id) => {
    if (!window.confirm('Excluir deck?')) return;
    await deleteDoc(doc(db, 'decks', id));
    fetchDecks();
  };

  const handleSaveVocabAssign = async () => {
    if (vocabAssignStudents.length === 0) return alert('Selecione pelo menos um aluno!');
    if (vocabAssignType === 'deck' && !vocabAssignDeckId) return alert('Selecione um deck!');
    if (vocabAssignType === 'words' && vocabAssignWordIds.length === 0) return alert('Selecione pelo menos 1 palavra!');
    
    setLoading(true);
    try {
      for (const studentId of vocabAssignStudents) {
        const payload = {
          studentId: studentId,
          type: vocabAssignType,
          deckId: vocabAssignType === 'deck' ? vocabAssignDeckId : null,
          wordIds: vocabAssignType === 'words' ? vocabAssignWordIds : null,
          createdAt: new Date().toISOString()
        };
        await addDoc(collection(db, 'vocab_assignments'), payload);
      }
      setVocabAssignDeckId(''); setVocabAssignWordIds([]);
      if (vocabAssignStudents.length === 1) fetchVocabAssignments();
    } catch (e) { console.error(e); }
    setLoading(false);
  };

  const handleDeleteVocabAssign = async (id) => {
    if (!window.confirm('Tem certeza?')) return;
    try {
      await deleteDoc(doc(db, 'vocab_assignments', id));
      fetchVocabAssignments();
    } catch (err) { console.error(err); }
  };

  const handleDeleteProfileVocab = async (id) => {
    if (!window.confirm('Tem certeza que deseja remover este acesso do aluno?')) return;
    try {
      await deleteDoc(doc(db, 'vocab_assignments', id));
      setProfileVocabAssignments(prev => prev.filter(a => a.id !== id));
    } catch (err) { console.error(err); }
  };

  const handleDeleteGlobalVocab = async (id) => {
    if (!window.confirm('Tem certeza que deseja remover este acesso do aluno?')) return;
    try {
      await deleteDoc(doc(db, 'vocab_assignments', id));
      setAllVocabAssignments(prev => prev.filter(a => a.id !== id));
    } catch (err) { console.error(err); }
  };

  const handleRemoveSingleWord = async (assignId, wordIdToRemove, currentWordIds, isGlobal = false) => {
    if (!window.confirm('Remover esta palavra?')) return;
    try {
      const newWordIds = currentWordIds.filter(id => id !== wordIdToRemove);
      if (newWordIds.length === 0) {
        await deleteDoc(doc(db, 'vocab_assignments', assignId));
        if (isGlobal) setAllVocabAssignments(prev => prev.filter(a => a.id !== assignId));
        else setProfileVocabAssignments(prev => prev.filter(a => a.id !== assignId));
      } else {
        await updateDoc(doc(db, 'vocab_assignments', assignId), { wordIds: newWordIds });
        const updateState = prev => prev.map(a => a.id === assignId ? { ...a, wordIds: newWordIds } : a);
        if (isGlobal) setAllVocabAssignments(updateState);
        else setProfileVocabAssignments(updateState);
      }
    } catch (err) { console.error(err); }
  };

  const getStudentName = (id) => students.find(s => s.id === id)?.name || 'Desconhecido';
  const [viewingWeek, setViewingWeek] = useState(null);

  const groupedWeeks = useMemo(() => {
    return weeks.reduce((acc, week) => {
      const dt = week.createdAt ? new Date(week.createdAt) : new Date();
      const year = week.year || dt.getFullYear().toString();
      const month = week.month || (dt.getMonth() + 1).toString();
      
      if (!acc[year]) acc[year] = {};
      if (!acc[year][month]) acc[year][month] = [];
      acc[year][month].push(week);
      return acc;
    }, {});
  }, [weeks]);

  const getBankItemTitle = (id) => bankItems.find(i => i.id === id)?.title || 'Excluído';

  // Dashboard Alerts
  const alerts = students.filter(s => s.active && s.plan !== 'Foundation').map(s => {
    const pendingCount = globalAssignments.filter(a => a.studentId === s.id && a.status === 'pending').length;
    return { student: s, count: pendingCount };
  }).filter(res => res.count < 3);

  // Student Profile View
  if (selectedStudentProfile) {
    const s = selectedStudentProfile;
    const sWeeks = weeks.filter(w => w.studentId === s.id);
    const sAssigns = globalAssignments.filter(a => a.studentId === s.id).sort((a,b) => new Date(b.scheduledDate) - new Date(a.scheduledDate));
    const pendingCount = sAssigns.filter(a => a.status === 'pending').length;
    
    return (
      <div className="site-shell unlocked" style={{ background: 'var(--paper)', minHeight: '100vh', color: 'var(--text)' }}>
        <header className="hero" style={{ paddingBottom: 20 }}>
          <div className="hero-inner" style={{ paddingBottom: 20 }}>
            <nav className="hero-nav">
              <button onClick={() => setSelectedStudentProfile(null)} style={{ background: 'var(--cream)', border: '1px solid var(--line)', color: 'var(--text)', padding: '8px 16px', borderRadius: 99, cursor: 'pointer', fontWeight: 'bold' }}>
                ← Voltar ao Painel
              </button>
            </nav>
            <div style={{ marginTop: 20 }}>
              <span style={{ fontSize: '0.8rem', background: 'var(--plum)', color: '#fff', padding: '4px 12px', borderRadius: 99, fontWeight: 'bold' }}>{s.plan}</span>
              <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '2.5rem', margin: '10px 0' }}>{s.name}</h1>
              <p style={{ margin: 0, color: 'var(--muted)' }}>{s.email} | Último login: {formatDate(s.lastLogin)}</p>
            </div>
          </div>
        </header>

        <div style={{ maxWidth: 1040, margin: '0 auto', padding: '0 20px' }}><AdminSchedule key={`${adminCourse}-${s.id}`} students={students} weeks={weeks} course={adminCourse} studentId={s.id} onSaved={fetchWeeks} /></div>
        <main className="admin-grid-2" style={{ maxWidth: 1040, margin: '0 auto', padding: '34px 20px' }}>
          <div>
            <h2 style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>Semanas de Aula ({sWeeks.length})</h2>
            <div style={{ display: 'grid', gap: 10, marginTop: 15 }}>
              {Object.keys(groupedWeeks).sort((a,b) => b - a).map(yr => {
                const yearMonths = groupedWeeks[yr];
                const hasWeeksInYear = Object.values(yearMonths).some(monthWeeks => monthWeeks.some(w => w.studentId === s.id));
                if (!hasWeeksInYear) return null;
                
                return (
                  <details key={yr} open={yr === new Date().getFullYear().toString()} style={{ background: 'var(--cream)', borderRadius: 12, border: '1px solid var(--line)' }}>
                    <summary style={{ padding: 15, fontWeight: 'bold', cursor: 'pointer', outline: 'none' }}>Ano {yr}</summary>
                    <div style={{ padding: '0 15px 15px', display: 'grid', gap: 10 }}>
                      {Object.keys(yearMonths).sort((a,b) => b - a).map(m => {
                        const mWeeks = yearMonths[m].filter(w => w.studentId === s.id).sort((a, b) => (parseInt(a.weekNumber) || 1) - (parseInt(b.weekNumber) || 1));
                        if (mWeeks.length === 0) return null;
                        return (
                          <details key={m} style={{ background: 'var(--paper)', borderRadius: 8, border: '1px solid var(--line)' }}>
                            <summary style={{ padding: 10, fontSize: '0.9rem', fontWeight: 'bold', cursor: 'pointer', outline: 'none' }}>{["", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"][m]}</summary>
                            <div style={{ padding: '0 10px 10px', display: 'grid', gap: 8 }}>
                              {mWeeks.map(w => (
                                <div key={w.id} onClick={() => setViewingWeek(w)} style={{ background: 'var(--bg)', padding: 10, borderRadius: 8, border: '1px solid var(--line)', cursor: 'pointer' }}>
                                  <h4 style={{ margin: '0 0 5px', color: 'var(--plum)', textDecoration: 'underline' }}>{w.title || `Semana ${w.weekNumber}`}</h4>
                                  <p style={{ fontSize: '0.85rem', color: 'var(--muted)', margin: 0 }}>{w.links?.length || 0} link(s) anexado(s)</p>
                                </div>
                              ))}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  </details>
                );
              })}
              {sWeeks.length === 0 && <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>Nenhuma semana cadastrada.</p>}
            </div>
          </div>
          <div>
            <h2 style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>Daily Content</h2>
            {pendingCount < 3 && s.plan !== 'Foundation' && (
              <div style={{ background: '#FFF8EC', border: '1px solid var(--amber)', padding: 15, borderRadius: 12, color: 'var(--amber)', fontWeight: 'bold', marginBottom: 15 }}>
                ⚠️ Atenção: Aluno tem apenas {pendingCount} exercícios planejados. O Auto-Pilot buscará novos automaticamente se acabarem.
              </div>
            )}
            <div style={{ display: 'grid', gap: 10, marginTop: 15, maxHeight: 600, overflowY: 'auto' }}>
              {sAssigns.map(a => (
                <div key={a.id} style={{ background: a.status === 'completed' ? '#EAF7F1' : 'var(--paper)', color: a.status === 'completed' ? '#1E293B' : 'var(--text)', padding: 15, borderRadius: 12, border: '1px solid var(--line)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                    <strong>{new Date(a.scheduledDate + 'T00:00:00').toLocaleDateString('pt-BR')}</strong>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span style={{ fontSize: '0.7rem', fontWeight: 'bold', color: a.status === 'completed' ? '#2D7158' : 'var(--amber)' }}>
                        {a.status === 'completed' ? (a.completedAt ? `CONCLUÍDO EM ${new Date(a.completedAt).toLocaleDateString('pt-BR')}` : 'CONCLUÍDO') : a.status.toUpperCase()}
                      </span>
                      <button onClick={() => handleDeleteAssignment(a.id)} style={{ background: 'none', border: 'none', color: '#ffb1b1', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 'bold', textDecoration: 'underline' }}>
                        Remover
                      </button>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem' }}>{getBankItemTitle(a.contentId)}</p>
                  {a.isAutoPilot && <small style={{ display: 'block', marginTop: 6, opacity: .85 }}>Auto-Pilot{a.autoPilotReason?.targetLevel ? ' · Nível-alvo ' + a.autoPilotReason.targetLevel : ''}{a.autoPilotReason?.review?.length ? ' · Reforço: ' + a.autoPilotReason.review.join(', ') : ''}{a.autoPilotReason?.focus?.length ? ' · Foco: ' + a.autoPilotReason.focus.join(', ') : ''}</small>}
                  {a.status === 'completed' && a.totalQuestions > 0 && <small>{a.score}/{a.totalQuestions} acertos</small>}
                </div>
              ))}
            </div>

            <h2 style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10, marginTop: 30 }}>Flashcards & Vocabulário ({profileVocabAssignments.length})</h2>
            <div style={{ display: 'grid', gap: 10, marginTop: 15, maxHeight: 600, overflowY: 'auto' }}>
              {profileVocabAssignments.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>Nenhum material atribuído.</p>
              ) : (
                profileVocabAssignments.map(assign => (
                  <div key={assign.id} style={{ background: 'var(--paper)', padding: 15, borderRadius: 12, border: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99, background: 'rgba(138, 124, 255, 0.15)', color: 'var(--purple)', fontWeight: 'bold' }}>
                        {assign.type === 'deck' ? 'DECK' : 'PALAVRAS SOLTAS'}
                      </span>
                      <p style={{ margin: '8px 0 0', fontWeight: 'bold', fontSize: '0.95rem' }}>
                        {assign.type === 'deck' 
                          ? (decks.find(d => d.id === assign.deckId)?.title || 'Deck Excluído')
                          : (
                              <details style={{ cursor: 'pointer' }}>
                                <summary style={{ outline: 'none' }}>{assign.wordIds?.length || 0} palavras atribuídas</summary>
                                <div style={{ marginTop: 10, padding: 10, background: 'var(--bg)', borderRadius: 8, fontSize: '0.85rem', fontWeight: 'normal', maxHeight: 150, overflowY: 'auto' }}>
                                  {assign.wordIds?.map(wid => {
                                    const word = vocabWords.find(w => w.id === wid);
                                    return word ? (
                                      <div key={wid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                        <span>• <strong>{word.term}</strong>: {word.translation}</span>
                                        <button onClick={(e) => { e.preventDefault(); handleRemoveSingleWord(assign.id, wid, assign.wordIds, false); }} style={{ background: 'none', border: 'none', color: '#ffb1b1', cursor: 'pointer', fontSize: '0.75rem', padding: '2px 6px' }} title="Remover palavra">✕</button>
                                      </div>
                                    ) : null;
                                  })}
                                </div>
                              </details>
                            )}
                      </p>
                    </div>
                    <button onClick={() => handleDeleteProfileVocab(assign.id)} style={{ background: 'rgba(255,140,140,0.1)', color: '#ffb1b1', border: '1px solid rgba(255,140,140,0.3)', padding: '6px 12px', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Remover</button>
                  </div>
                ))
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="site-shell unlocked" style={{ background: 'var(--paper)', minHeight: '100vh', color: 'var(--text)' }}>
      <header className="hero" style={{ paddingBottom: 20 }}>
        <div className="hero-inner" style={{ paddingBottom: 20 }}>
          <nav className="hero-nav">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <img src="/logo.png" alt="YV English" className="logo" style={{ width: 60 }} />
              <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '1.5rem', margin: 0 }}>Admin Panel</h1>
            </div>
            <div className="nav-actions">
              <button className="logout-btn" onClick={handleLogout}>Sair do Admin</button>
            </div>
          </nav>
        </div>
      </header>

      <main style={{ maxWidth: 1040, margin: '0 auto', padding: '34px 20px' }}>
        
        {studentToDelete && (
          <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
            <div style={{ background: 'var(--paper)', padding: 30, borderRadius: 16, maxWidth: 400, width: '100%', boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
              <h2 style={{ margin: '0 0 15px', color: 'red' }}>Excluir Aluno?</h2>
              <p style={{ margin: '0 0 20px', lineHeight: 1.5 }}>
                Tem certeza que deseja excluir o aluno <strong>{studentToDelete.name}</strong>?
                <br /><br />
                <span style={{ fontSize: '0.85rem', color: 'var(--amber)' }}>
                  Atenção: Excluir um aluno aqui apagará seu perfil e histórico de estudos, mas <strong>não exclui</strong> sua conta do Firebase Auth (o login). Isso deve ser feito manualmente no painel do Firebase se desejar revogar o acesso completamente.
                </span>
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button onClick={() => setStudentToDelete(null)} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Cancelar</button>
                <button disabled={loading} onClick={confirmDeleteStudent} style={{ padding: '10px 20px', background: 'red', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Sim, Excluir</button>
              </div>
            </div>
          </div>
        )}

        {alerts.length > 0 && (
          <div style={{ background: '#FFF8EC', border: '1px solid var(--amber)', padding: 15, borderRadius: 16, marginBottom: 25, display: 'flex', alignItems: 'center', gap: 15 }}>
            <span style={{ fontSize: '1.5rem' }}>⚠️</span>
            <div>
              <strong style={{ display: 'block', color: 'var(--amber)' }}>Alerta de Estoque do Daily Content</strong>
              <span style={{ fontSize: '0.9rem', color: '#92400E' }}>
                Os seguintes alunos têm menos de 3 dias planejados: {alerts.map(a => `${a.student.name} (${a.count})`).join(', ')}. O Auto-Pilot tentará cobrir falhas automaticamente.
              </span>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: '0.85rem' }}>Curso:</strong>
          {Object.values(COURSES).map(c => (
            <button key={c.id} onClick={() => setAdminCourse(c.id)} style={{ padding: '8px 16px', borderRadius: 999, border: adminCourse === c.id ? 'none' : '1px solid var(--line)', background: adminCourse === c.id ? 'var(--amber)' : 'transparent', color: adminCourse === c.id ? '#fff' : 'var(--text)', fontWeight: 800, cursor: 'pointer' }}>
              {c.label}
            </button>
          ))}
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>Semanas, Daily, vocabulário, biblioteca, Voice Lab e extras mostram e criam conteúdo deste curso.</span>
        </div>

        <div className="admin-main-tabs">
          {['analytics', 'agenda', 'students', 'diagnosticos', 'correções', 'weeks', 'daily', 'vocabulary', 'games', 'library', 'voice-lab', 'extra'].map(tab => (
            <button key={tab} onClick={() => setActiveTab(tab)} style={{ padding: '10px 20px', whiteSpace: 'nowrap', borderRadius: 999, border: activeTab === tab ? 'none' : '1px solid var(--line)', background: activeTab === tab ? 'var(--plum)' : 'transparent', color: activeTab === tab ? '#fff' : 'var(--text)', cursor: 'pointer', fontWeight: 800, textTransform: 'capitalize' }}>
              {ADMIN_TAB_LABELS[tab]}
            </button>
          ))}
        </div>

        <AdminSchedule key={`${adminCourse}-${activeTab === 'agenda'}`} students={students} weeks={weeks} course={adminCourse} compact={activeTab !== 'agenda'} onSaved={fetchWeeks} />

        {activeTab === 'analytics' && (
          <AnalyticsDashboard students={students} globalAssignments={globalAssignments} onSelectStudent={setSelectedStudentProfile} />
        )}

        {activeTab === 'students' && (
          <section>
            <h2>Gestão de Alunos</h2>
            
            <div style={{ marginBottom: 20 }}>
              <input type="text" placeholder="Buscar aluno (nome ou email)..." value={studentSearch} onChange={e => setStudentSearch(e.target.value)} style={{ width: '100%', padding: '12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', marginBottom: 15 }} />
              <button onClick={() => setNewStudent({ name: '', email: '', password: '', plan: 'Foundation', dueDate: '', courses: [adminCourse] })} style={{ padding: '12px 24px', background: 'var(--amber)', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 800, cursor: 'pointer' }}>
                + Novo Aluno
              </button>
            </div>

            {newStudent && (
              <div style={{ padding: 20, marginBottom: 20, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
                <h3>Novo Aluno</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--muted)' }}>Para trocar a senha depois, o aluno usa "Esqueci minha senha" no login.</p>
                <div style={{ display: 'grid', gap: 15, marginTop: 15 }}>
                  <input type="text" placeholder="Nome" value={newStudent.name} onChange={e => setNewStudent({...newStudent, name: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                  <input type="email" placeholder="Email" value={newStudent.email} onChange={e => setNewStudent({...newStudent, email: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                  <input type="text" placeholder="Senha (mínimo 6 caracteres)" autoComplete="off" value={newStudent.password} onChange={e => setNewStudent({...newStudent, password: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                  <select value={newStudent.plan} onChange={e => setNewStudent({...newStudent, plan: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                    <option value="Foundation">Foundation</option><option value="Fluency">Fluency</option><option value="Performance">Performance</option>
                  </select>
                  <div style={{ display: 'flex', gap: 15, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Cursos:</label>
                    {Object.values(COURSES).map(c => {
                      const current = getUserCourses(newStudent);
                      const checked = current.includes(c.id);
                      return (
                        <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={checked} onChange={() => {
                            const next = checked ? current.filter(x => x !== c.id) : [...current, c.id];
                            if (next.length > 0) setNewStudent({...newStudent, courses: next});
                          }} />
                          {c.label}
                        </label>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Dia de Vencimento da Mensalidade</label>
                    <input type="number" min="1" max="31" placeholder="Ex: 5" value={newStudent.dueDate} onChange={e => setNewStudent({...newStudent, dueDate: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                  </div>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <button onClick={handleCreateStudent} disabled={loading} style={{ padding: '10px 20px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>{loading ? 'Criando...' : 'Criar Aluno'}</button>
                    <button onClick={() => setNewStudent(null)} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 8, cursor: 'pointer' }}>Cancelar</button>
                  </div>
                </div>
              </div>
            )}

            {editingStudent && (
              <div style={{ padding: 20, marginBottom: 20, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
                <h3>Editar Aluno</h3>
                <div style={{ display: 'grid', gap: 15, marginTop: 15 }}>
                  <input type="text" value={editingStudent.name} onChange={e => setEditingStudent({...editingStudent, name: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                  <select value={editingStudent.plan} onChange={e => setEditingStudent({...editingStudent, plan: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                    <option value="Foundation">Foundation</option><option value="Fluency">Fluency</option><option value="Performance">Performance</option>
                  </select>
                  <select value={editingStudent.active ? 'true' : 'false'} onChange={e => setEditingStudent({...editingStudent, active: e.target.value === 'true'})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                    <option value="true">Ativo</option><option value="false">Inativo</option>
                  </select>
                  <div style={{ display: 'flex', gap: 15, alignItems: 'center', flexWrap: 'wrap' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Cursos:</label>
                    {Object.values(COURSES).map(c => {
                      const current = getUserCourses(editingStudent);
                      const checked = current.includes(c.id);
                      return (
                        <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={checked} onChange={() => {
                            const next = checked ? current.filter(x => x !== c.id) : [...current, c.id];
                            if (next.length > 0) setEditingStudent({...editingStudent, courses: next});
                          }} />
                          {c.label}
                        </label>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Dia de Vencimento da Mensalidade</label>
                    <input type="number" min="1" max="31" placeholder="Ex: 5" value={editingStudent.dueDate || ''} onChange={e => setEditingStudent({...editingStudent, dueDate: e.target.value})} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                  </div>
                  <div style={{ display: 'grid', gap: 10, border: '1px solid var(--line)', borderRadius: 12, padding: 14 }}>
                    <b>Perfil pedagógico · Auto-Pilot</b>
                    <small>Defina o nível e os temas prioritários de cada idioma. Use as mesmas tags do banco de Dailies.</small>
                    {getUserCourses(editingStudent).map(course => {
                      const profile = editingStudent.dailyProfile?.[course] || {};
                      const change = patch => setEditingStudent(prev => ({ ...prev, dailyProfile: { ...prev.dailyProfile, [course]: { ...prev.dailyProfile?.[course], ...patch } } }));
                      return <div key={course} style={{ display: 'grid', gap: 8 }}>
                        <label>{COURSES[course].label} · Nível
                          <select value={profile.level || ''} onChange={e => change({ level: e.target.value })} style={{ marginLeft: 8 }}>
                            <option value="">Não definido</option>
                            {DAILY_LEVELS.map(l => <option key={l}>{l}</option>)}
                          </select>
                        </label>
                        <label>Temas / dificuldades
                          <input style={{ width: '100%' }} value={profile.focusTags || ''} onChange={e => change({ focusTags: e.target.value })} placeholder="Ex.: present simple, work, travel" />
                        </label>
                      </div>;
                    })}
                  </div>
                  <JourneyAdmin key={editingStudent.id} student={editingStudent} onChange={setEditingStudent} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button onClick={async () => { await updateDoc(doc(db, 'users', editingStudent.id), { name: editingStudent.name, plan: editingStudent.plan, active: editingStudent.active, dueDate: editingStudent.dueDate || null, courses: getUserCourses(editingStudent), dailyProfile: editingStudent.dailyProfile || {} }); setEditingStudent(null); fetchStudents(); }} style={{ padding: '10px 20px', background: 'var(--purple)', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Salvar</button>
                      <button onClick={() => setEditingStudent(null)} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 8, cursor: 'pointer' }}>Cancelar</button>
                    </div>
                    <button onClick={() => setStudentToDelete(editingStudent)} style={{ padding: '10px 20px', background: 'transparent', border: '1px solid red', color: 'red', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>Excluir Aluno</button>
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gap: 14 }}>
              {students.filter(s => s.name.toLowerCase().includes(studentSearch.toLowerCase()) || s.email.toLowerCase().includes(studentSearch.toLowerCase())).map(student => (
                <div key={student.id} className="admin-flex-between" style={{ padding: 20, background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 16 }}>
                  <div>
                    <h3 style={{ margin: '0 0 4px' }}>{student.name} {!student.active && <span style={{ background: '#ff4d4d', color: '#fff', fontSize: '0.65rem', padding: '2px 6px', borderRadius: 4, fontWeight: 'bold' }}>INATIVO</span>}</h3>
                    <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted)' }}>{student.email}</p>
                  </div>
                  <div className="admin-student-actions-wrapper">
                    <span title="Cursos" style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--muted)', border: '1px solid var(--line)', padding: '3px 8px', borderRadius: 99 }}>{getUserCourses(student).map(c => COURSES[c].short).join(' · ')}</span>
                    <span style={{ background: 'rgba(138, 124, 255, 0.15)', color: 'var(--purple)', padding: '4px 12px', borderRadius: 99, fontSize: '0.8rem', fontWeight: 800 }}>{student.plan}</span>
                    <div className="admin-student-actions">
                      <button onClick={() => setEditingStudent(student)} style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 6, cursor: 'pointer' }}>Editar Acesso</button>
                      <button onClick={() => setSelectedStudentProfile(student)} style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 'bold' }}>Ver Perfil Completo</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'weeks' && (
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ margin: 0 }}>Semanas de Aula</h2>
              <button onClick={() => { cancelEditWeek(); setIsWeekModalOpen(true); }} style={{ padding: '8px 16px', background: 'var(--amber)', color: '#000', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>
                + Nova Semana
              </button>
            </div>
            
            {isWeekModalOpen && (
              <AdminModal title={editingWeek ? '✏️ Editando Semana' : '+ Nova Semana'} onClose={() => { cancelEditWeek(); setIsWeekModalOpen(false); }}>
                <div style={{ display: 'grid', gap: 15 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <select value={weekYear} onChange={e => setWeekYear(e.target.value)} style={{ padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                    <option value="2024">2024</option>
                    <option value="2025">2025</option>
                    <option value="2026">2026</option>
                    <option value="2027">2027</option>
                    <option value="2028">2028</option>
                  </select>
                  <select value={weekMonth} onChange={e => setWeekMonth(e.target.value)} style={{ flex: 1, minWidth: 120, padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                    <option value="1">Janeiro</option>
                    <option value="2">Fevereiro</option>
                    <option value="3">Março</option>
                    <option value="4">Abril</option>
                    <option value="5">Maio</option>
                    <option value="6">Junho</option>
                    <option value="7">Julho</option>
                    <option value="8">Agosto</option>
                    <option value="9">Setembro</option>
                    <option value="10">Outubro</option>
                    <option value="11">Novembro</option>
                    <option value="12">Dezembro</option>
                  </select>
                  <select value={weekNumber} onChange={e => setWeekNumber(e.target.value)} style={{ padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }}>
                    <option value="1">Semana 1</option>
                    <option value="2">Semana 2</option>
                    <option value="3">Semana 3</option>
                    <option value="4">Semana 4</option>
                    <option value="5">Semana 5</option>
                  </select>
                  <input type="text" value={weekTitle} onChange={e => setWeekTitle(e.target.value)} placeholder="Título (opcional)" style={{ flex: 2, minWidth: 200, padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)' }} />
                </div>
                <textarea value={weekDescription} onChange={e => setWeekDescription(e.target.value)} rows="3" placeholder="Descrição" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }}></textarea>
                <div style={{ padding: 15, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--bg)', display: 'grid', gap: 10 }}>
                  <h4 style={{ margin: 0, fontSize: '0.9rem' }}>✍️ Tarefa da Semana (opcional)</h4>
                  <textarea value={weekTaskPrompt} onChange={e => setWeekTaskPrompt(e.target.value)} rows="3" placeholder="Ex: Record a 1-minute audio describing your weekend using the past simple." style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)' }}></textarea>
                  <select value={weekTaskType} onChange={e => setWeekTaskType(e.target.value)} style={{ padding: '10px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--paper)', color: 'var(--text)' }}>
                    {Object.entries(TASK_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <div style={{ padding: 15, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--bg)' }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem' }}>Selecionar Alunos ({weekStudents.length})</h4>
                  {weekStudents.length > 0 && !editingWeek && (
                    <button onClick={() => setWeekStudents([])} style={{ background: 'none', border: 'none', color: 'var(--plum)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 'bold', marginBottom: 10 }}>Limpar Seleção</button>
                  )}
                  <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                    {students.filter(s => s.active).map(s => (
                      <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem', cursor: 'pointer', background: 'var(--paper)', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)', opacity: (editingWeek && !weekStudents.includes(s.id)) ? 0.5 : 1 }}>
                        <input 
                          type="checkbox" 
                          checked={weekStudents.includes(s.id)}
                          disabled={editingWeek && !weekStudents.includes(s.id)}
                          onChange={e => {
                            if (e.target.checked) setWeekStudents([...weekStudents, s.id]);
                            else setWeekStudents(weekStudents.filter(id => id !== s.id));
                          }}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>
                <div style={{ padding: 15, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12 }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem' }}>Links Extras</h4>
                  <div style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                    <select value={currentLinkType} onChange={e => setCurrentLinkType(e.target.value)} style={{ padding: '8px', borderRadius: 6, border: '1px solid var(--line)' }}>
                      <option value="link">Link</option>
                      <option value="recording">Gravação</option>
                    </select>
                    <input type="text" value={currentLinkTitle} onChange={e => setCurrentLinkTitle(e.target.value)} placeholder="Título" style={{ flex: 1, padding: '8px', borderRadius: 6, border: '1px solid var(--line)' }} />
                    <input type="text" value={currentLinkUrl} onChange={e => setCurrentLinkUrl(e.target.value)} placeholder="URL" style={{ flex: 2, padding: '8px', borderRadius: 6, border: '1px solid var(--line)' }} />
                    <button onClick={handleAddLink} style={{ padding: '8px 16px', background: 'var(--amber)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 'bold' }}>+ Add</button>
                  </div>
                  <ul>{weekLinks.map((l, i) => <li key={i}>[{l.type === 'recording' ? 'Gravação' : 'Link'}] {l.title} <button onClick={() => handleRemoveLink(i)} style={{ marginLeft: 10, color: 'red', cursor: 'pointer', background: 'none', border: 'none' }}>X</button></li>)}</ul>
                </div>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button disabled={loading} onClick={handleSaveWeek} style={{ padding: '12px 24px', background: 'var(--amber)', color: '#000', border: 'none', borderRadius: 12, fontWeight: 800, cursor: 'pointer', width: '100%' }}>
                    {loading ? 'Salvando...' : 'Salvar Semana'}
                  </button>
                </div>
              </AdminModal>
            )}
            {/* Year Tabs */}
            <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 10, marginBottom: 15 }}>
              {Object.keys(groupedWeeks).sort((a,b) => b - a).map(yr => (
                <button key={yr} onClick={() => { setExpandedYear(yr); setExpandedMonth(Object.keys(groupedWeeks[yr]).sort((a,b) => a - b)[0]); }} style={{ padding: '8px 16px', background: expandedYear === yr ? 'var(--plum)' : 'var(--paper)', color: expandedYear === yr ? '#fff' : 'var(--text)', border: '1px solid var(--line)', borderRadius: 20, cursor: 'pointer', fontWeight: 'bold' }}>
                  {yr}
                </button>
              ))}
            </div>
            
            {/* Month Tabs */}
            {expandedYear && groupedWeeks[expandedYear] && (
              <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 10, marginBottom: 20 }}>
                {Object.keys(groupedWeeks[expandedYear]).sort((a,b) => a - b).map(m => (
                  <button key={m} onClick={() => setExpandedMonth(m)} style={{ padding: '8px 16px', background: expandedMonth === m ? 'var(--purple)' : 'var(--cream)', color: expandedMonth === m ? '#fff' : 'var(--text)', border: '1px solid var(--line)', borderRadius: 20, cursor: 'pointer' }}>
                    {["", "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"][m]}
                  </button>
                ))}
              </div>
            )}
            
            {/* Weeks Table */}
            {expandedYear && expandedMonth && groupedWeeks[expandedYear]?.[expandedMonth] && (
              <div style={{ overflowX: 'auto', background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: 600 }}>
                  <thead>
                    <tr style={{ background: 'var(--cream)', borderBottom: '1px solid var(--line)' }}>
                      <th style={{ padding: 15 }}>Aluno</th>
                      {[...Array(Math.max(1, ...groupedWeeks[expandedYear][expandedMonth].map(w => parseInt(w.weekNumber) || 1)))].map((_, i) => (
                        <th key={i} style={{ padding: 15, textAlign: 'center' }}>Semana {i + 1}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(new Set([
                      ...students.filter(s => s.active).map(s => s.id),
                      ...groupedWeeks[expandedYear][expandedMonth].map(w => w.studentId)
                    ])).map(studentId => {
                      const stWeeks = groupedWeeks[expandedYear][expandedMonth].filter(w => w.studentId === studentId);
                      return (
                        <tr key={studentId} style={{ borderBottom: '1px solid var(--line)' }}>
                          <td style={{ padding: 15, fontWeight: 'bold', borderRight: '1px solid var(--line)' }}>{getStudentName(studentId)}</td>
                          {[...Array(Math.max(1, ...groupedWeeks[expandedYear][expandedMonth].map(w => parseInt(w.weekNumber) || 1)))].map((_, i) => {
                            const w = stWeeks.find(sw => (parseInt(sw.weekNumber) || 1) === i + 1);
                            return (
                              <td key={i} style={{ padding: 15, borderRight: '1px solid var(--line)', textAlign: 'center' }}>
                                {w ? (
                                  <div onClick={() => setViewingWeek(w)} style={{ cursor: 'pointer', color: 'var(--plum)', fontWeight: 'bold', textDecoration: 'underline', display: 'inline-block' }}>
                                    {w.title || `S${w.weekNumber}`}
                                  </div>
                                ) : <span style={{ color: 'var(--muted)' }}>-</span>}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === 'daily' && (
          <section>
            <div className="admin-flex-between" style={{ marginBottom: 20 }}>
              <h2>Daily Content</h2>
              <div style={{ display: 'flex', background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 999, overflow: 'hidden' }}>
                <button onClick={() => setDailySubTab('bank')} style={{ padding: '8px 16px', background: dailySubTab === 'bank' ? 'var(--plum)' : 'transparent', color: dailySubTab === 'bank' ? '#fff' : 'var(--text)', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Banco Global</button>
                <button onClick={() => setDailySubTab('schedule')} style={{ padding: '8px 16px', background: dailySubTab === 'schedule' ? 'var(--plum)' : 'transparent', color: dailySubTab === 'schedule' ? '#fff' : 'var(--text)', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Agendar</button>
              </div>
            </div>

            {dailySubTab === 'bank' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 20 }}>
                  <div style={{ position: 'relative' }}>
                    <input type="file" id="importDailyJSON" accept=".json" onChange={handleImportDailyJSON} style={{ display: 'none' }} />
                    <button onClick={() => document.getElementById('importDailyJSON').click()} style={{ background: 'var(--amber)', color: '#000', padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Importar JSON</button>
                  </div>
                  <button onClick={() => { cancelEditBankItem(); setIsDailyModalOpen(true); }} style={{ background: 'var(--amber)', color: '#000', padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>
                    + Criar Exercício no Banco
                  </button>
                </div>

                {isDailyModalOpen && (
                  <AdminModal title={editingBankItem ? '✏️ Editando Exercício' : '+ Criar Exercício no Banco'} onClose={() => { cancelEditBankItem(); setIsDailyModalOpen(false); }}>
                  <div style={{ display: 'grid', gap: 15 }}>
                    <div style={{ display: 'flex', gap: 15 }}>
                      <input type="text" value={dailyTitle} onChange={e => setDailyTitle(e.target.value)} placeholder="Título" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                      <input type="text" value={dailyTags} onChange={e => setDailyTags(e.target.value)} placeholder="Tags (ex: to be, past)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                    </div>
                    <label>Nível do texto (CEFR) <select value={dailyLevel} onChange={e => setDailyLevel(e.target.value)}>
                      <option value="">Não definido</option>
                      {DAILY_LEVELS.map(l => <option key={l}>{l}</option>)}
                    </select></label>
                    <input type="text" value={dailyLearningGoal} onChange={e => setDailyLearningGoal(e.target.value)} placeholder="Learning Goal (ex: Talk about coworkers) - Visível só para admin" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                    <textarea value={dailyContent} onChange={e => setDailyContent(e.target.value)} rows="12" placeholder="Texto base da lição..." style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }}></textarea>

                    <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 15, background: 'var(--paper)' }}>
                      <h4 style={{ margin: '0 0 15px', color: 'var(--plum)' }}>Perguntas Múltipla Escolha ({dailyQuestions.length})</h4>
                      {dailyQuestions.map((q, i) => (
                        <div key={i} style={{ background: 'var(--cream)', padding: 15, borderRadius: 12, marginBottom: 15, border: '1px dashed var(--line)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <strong>Pergunta {i + 1}</strong>
                            {dailyQuestions.length > 1 && <button onClick={() => handleRemoveQuestion(i)} style={{ color: 'red', background: 'transparent', border: 'none', cursor: 'pointer' }}>Remover</button>}
                          </div>
                          <input type="text" value={q.question} onChange={e => handleUpdateQuestion(i, 'question', e.target.value)} placeholder="Qual é a pergunta?" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', margin: '10px 0' }} />
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                            {['A','B','C','D'].map(opt => (
                              <div key={opt} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span>{opt}</span>
                                <input type="text" value={q[`opt${opt}`]} onChange={e => handleUpdateQuestion(i, `opt${opt}`, e.target.value)} style={{ flex: 1, padding: '8px', borderRadius: 6, border: '1px solid var(--line)' }} />
                              </div>
                            ))}
                          </div>
                          <div style={{ marginTop: 10 }}>
                            <label style={{ fontWeight: 'bold', fontSize: '0.85rem', color: 'var(--amber)' }}>Correta:</label>
                            <select value={q.correct} onChange={e => handleUpdateQuestion(i, 'correct', e.target.value)} style={{ marginLeft: 10, padding: 5 }}>
                              <option value="A">A</option><option value="B">B</option><option value="C">C</option><option value="D">D</option>
                            </select>
                          </div>
                        </div>
                      ))}
                      <button onClick={handleAddQuestion} style={{ padding: '8px 16px', background: 'var(--paper)', border: '1px solid var(--plum)', color: 'var(--plum)', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer', width: '100%' }}>+ Adicionar Outra Pergunta</button>
                    </div>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <button disabled={loading} onClick={handleSaveDailyBank} style={{ padding: '12px 24px', background: 'var(--amber)', color: '#000', border: 'none', borderRadius: 12, fontWeight: 800, cursor: 'pointer', width: '100%' }}>
                        {loading ? 'Salvando...' : 'Salvar Exercício'}
                      </button>
                    </div>
                  </div>
                  </AdminModal>
                )}

                <div style={{ display: 'grid', gap: 14 }}>
                  <input type="text" placeholder="Buscar no banco (título, tag ou objetivo)..." value={dailySearch} onChange={e => setDailySearch(e.target.value)} style={{ width: '100%', padding: '12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', marginBottom: 5 }} />
                  {bankItems.filter(item => (item.title || '').toLowerCase().includes(dailySearch.toLowerCase()) || String(item.tags || '').toLowerCase().includes(dailySearch.toLowerCase()) || (item.learningGoal || '').toLowerCase().includes(dailySearch.toLowerCase())).map(item => (
                    <div key={item.id} style={{ padding: 20, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <div>
                          <span style={{ fontSize: '0.7rem', background: 'rgba(200, 136, 58, 0.15)', padding: '2px 8px', borderRadius: 99, color: 'var(--amber)', fontWeight: 'bold' }}>{Array.isArray(item.tags) ? item.tags.join(", ") : item.tags}{item.level ? " · " + item.level : ""}</span>
                          <h3 style={{ margin: '8px 0 4px' }}>{item.title}</h3>
                          {item.learningGoal && <p style={{ fontSize: '0.85rem', color: 'var(--plum)', margin: '0 0 8px', fontWeight: 'bold' }}>🎯 {item.learningGoal}</p>}
                          <p style={{ fontSize: '0.85rem', color: 'var(--muted)', margin: 0 }}>{item.questions ? item.questions.length : 1} pergunta(s)</p>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button onClick={() => startEditBankItem(item)} style={{ background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Editar</button>
                          <button onClick={() => handleDeleteBankItem(item.id)} style={{ background: 'transparent', border: '1px solid red', color: 'red', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Excluir</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {dailySubTab === 'schedule' && (
              <div>
                <div style={{ padding: 20, background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 16, marginBottom: 30 }}>
                  <h4 style={{ margin: '0 0 10px' }}>Selecionar Alunos ({scheduleStudents.length})</h4>
                  {scheduleStudents.length > 0 && (
                    <button onClick={() => setScheduleStudents([])} style={{ background: 'none', border: 'none', color: 'var(--plum)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 'bold', marginBottom: 10 }}>Limpar Seleção</button>
                  )}
                  <div style={{ maxHeight: 300, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                    {students.filter(s => s.active).map(s => (
                      <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem', cursor: 'pointer', background: 'var(--paper)', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--line)' }}>
                        <input 
                          type="checkbox" 
                          checked={scheduleStudents.includes(s.id)}
                          onChange={e => {
                            if (e.target.checked) setScheduleStudents([...scheduleStudents, s.id]);
                            else setScheduleStudents(scheduleStudents.filter(id => id !== s.id));
                          }}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>

                {scheduleStudents.length > 0 && (
                  <>
                    <div className="admin-flex-row" style={{ padding: 20, border: '1px dashed var(--plum)', borderRadius: 16, marginBottom: 30 }}>
                      <div style={{ flex: 1 }}><label>Data</label><input id="scheduleDateInput" type="date" value={scheduleDate} onChange={e => setScheduleDate(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} /></div>
                      <div style={{ flex: 2 }}><label>Conteúdo</label><select value={scheduleContentId} onChange={e => setScheduleContentId(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }}><option value="">Selecione...</option>{bankItems.filter(i => inCourse(i, adminCourse)).map(i => <option key={i.id} value={i.id}>{i.title}</option>)}</select></div>
                      <button disabled={loading} onClick={handleScheduleAssignment} style={{ padding: '10px 20px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer', height: 40 }}>Agendar</button>
                    </div>

                    {scheduleStudents.length === 1 ? (
                      <div style={{ display: 'grid', gap: 10 }}>
                      {[...studentAssignments].sort((a,b) => new Date(a.scheduledDate) - new Date(b.scheduledDate)).map(assign => (
                        <div key={assign.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 15, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12 }}>
                          <div>
                            <strong>{new Date(assign.scheduledDate + 'T00:00:00').toLocaleDateString('pt-BR')}</strong>
                            <span style={{ marginLeft: 10, fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99, background: assign.status === 'completed' ? '#EAF7F1' : '#FFF8EC', color: assign.status === 'completed' ? '#2D7158' : 'var(--amber)' }}>{assign.status.toUpperCase()}</span>
                            <p style={{ margin: '5px 0 0' }}>{getBankItemTitle(assign.contentId)}</p>
                          </div>
                          <button onClick={() => handleDeleteAssignment(assign.id)} style={{ border: 'none', background: 'none', color: 'red', textDecoration: 'underline', cursor: 'pointer' }}>Excluir</button>
                        </div>
                      ))}
                    </div>
                    ) : (
                      <div style={{ padding: 20, textAlign: 'center', background: 'var(--cream)', borderRadius: 12, border: '1px solid var(--line)', color: 'var(--muted)' }}>
                        Modo em lote ativado. Você está atribuindo Daily Content para {scheduleStudents.length} alunos simultaneamente. A lista de agendamentos individuais não é exibida neste modo.
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === 'vocabulary' && (
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2>Vocabulário Global</h2>
              <div className="admin-subtabs">
                <button onClick={() => setVocabSubTab('words')} style={{ padding: '8px 16px', background: vocabSubTab === 'words' ? 'var(--plum)' : 'transparent', color: vocabSubTab === 'words' ? '#fff' : 'var(--text)', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Palavras Avulsas</button>
                <button onClick={() => setVocabSubTab('decks')} style={{ padding: '8px 16px', background: vocabSubTab === 'decks' ? 'var(--plum)' : 'transparent', color: vocabSubTab === 'decks' ? '#fff' : 'var(--text)', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Decks Temáticos</button>
                <button onClick={() => setVocabSubTab('assign')} style={{ padding: '8px 16px', background: vocabSubTab === 'assign' ? 'var(--plum)' : 'transparent', color: vocabSubTab === 'assign' ? '#fff' : 'var(--text)', border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Atribuir ao Aluno</button>
              </div>
            </div>

            {vocabSubTab === 'words' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 20 }}>
                  <div style={{ position: 'relative' }}>
                    <input type="file" id="importVocabJSON" accept=".json" onChange={handleImportVocabJSON} style={{ display: 'none' }} />
                    <button onClick={() => document.getElementById('importVocabJSON').click()} style={{ background: 'var(--amber)', color: '#000', padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>Importar JSON</button>
                  </div>
                  <button onClick={() => { setEditingWord(null); setWordTerm(''); setWordTranslation(''); setWordImage(''); setWordTags(''); setWordSentences([]); setIsWordModalOpen(true); }} style={{ background: 'var(--amber)', color: '#000', padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>
                    + Nova Palavra no Banco
                  </button>
                </div>

                {isWordModalOpen && (
                  <AdminModal title={editingWord ? '✏️ Editando Palavra' : '+ Nova Palavra no Banco'} onClose={() => { setEditingWord(null); setWordTerm(''); setWordTranslation(''); setWordImage(''); setWordTags(''); setWordSentences([]); setIsWordModalOpen(false); }}>
                    <div style={{ display: 'grid', gap: 15 }}>
                      <div className="admin-flex-row">
                        <input type="text" value={wordTerm} onChange={e => setWordTerm(e.target.value)} placeholder="Termo em Inglês (ex: Apple)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                        <input type="text" value={wordTranslation} onChange={e => setWordTranslation(e.target.value)} placeholder="Tradução (ex: Maçã)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                      </div>
                      <div className="admin-flex-row">
                        <input type="text" value={wordTags} onChange={e => setWordTags(e.target.value)} placeholder="Tags separadas por vírgula (ex: clothes, travel)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                        <input type="text" value={wordImage} onChange={e => setWordImage(e.target.value)} placeholder="Link da Imagem (opcional)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                      </div>

                      <div style={{ display: 'grid', gap: 10, marginTop: 10, marginBottom: 15 }}>
                        <h4 style={{ margin: 0 }}>Frases de Exemplo (Opcional)</h4>
                        {wordSentences.map((s, idx) => (
                          <div key={idx} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                            <input type="text" value={s.english} onChange={e => { const newS = [...wordSentences]; newS[idx].english = e.target.value; setWordSentences(newS); }} placeholder="Frase em Inglês" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                            <input type="text" value={s.portuguese} onChange={e => { const newS = [...wordSentences]; newS[idx].portuguese = e.target.value; setWordSentences(newS); }} placeholder="Tradução (opcional)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                            <button onClick={() => setWordSentences(wordSentences.filter((_, i) => i !== idx))} style={{ background: '#ff4d4d', color: 'white', padding: '10px', borderRadius: 8, border: 'none', cursor: 'pointer', minWidth: '40px' }}>X</button>
                          </div>
                        ))}
                        <button onClick={() => setWordSentences([...wordSentences, { english: '', portuguese: '' }])} style={{ padding: '8px', background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>+ Adicionar Frase</button>
                      </div>
                      
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button disabled={loading} onClick={handleSaveWord} style={{ padding: '12px 24px', background: 'var(--amber)', color: '#000', border: 'none', borderRadius: 12, fontWeight: 800, cursor: 'pointer', width: '100%' }}>
                          {loading ? 'Salvando...' : 'Salvar Palavra'}
                        </button>
                      </div>
                    </div>
                  </AdminModal>
                )}

                <div style={{ display: 'grid', gap: 14 }}>
                  <input type="text" placeholder="Buscar palavra no banco (título, tradução ou tag)..." value={vocabWordSearch} onChange={e => setVocabWordSearch(e.target.value)} style={{ width: '100%', padding: '12px', borderRadius: 8, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', marginBottom: 5 }} />
                  {vocabWords.filter(w => {
                    const searchLower = vocabWordSearch.toLowerCase().replace('#', '');
                    const matchesTerm = w.term.toLowerCase().includes(searchLower);
                    const matchesTrans = w.translation.toLowerCase().includes(searchLower);
                    const matchesTag = w.tags && w.tags.some(tag => tag.toLowerCase().includes(searchLower));
                    return matchesTerm || matchesTrans || matchesTag;
                  }).map(w => (
                    <div key={w.id} className="admin-flex-between" style={{ padding: 20, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
                      <div style={{ display: 'flex', gap: 15, alignItems: 'center' }}>
                        {w.imageUrl && <img src={w.imageUrl} alt={w.term} style={{ width: 50, height: 50, objectFit: 'cover', borderRadius: 8 }} />}
                        <div>
                          <h3 style={{ margin: '0 0 5px' }}>{w.term}</h3>
                          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted)' }}>{w.translation}</p>
                          {w.tags && w.tags.length > 0 && (
                            <div style={{ display: 'flex', gap: 5, marginTop: 8 }}>
                              {w.tags.map(tag => <span key={tag} style={{ fontSize: '0.7rem', background: 'var(--bg)', padding: '2px 8px', borderRadius: 99, color: 'var(--muted)' }}>#{tag}</span>)}
                            </div>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => { setEditingWord(w); setWordTerm(w.term); setWordTranslation(w.translation); setWordImage(w.imageUrl || ''); setWordTags((w.tags || []).join(', ')); setWordSentences(w.sentences || []); setIsWordModalOpen(true); }} style={{ background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Editar</button>
                        <button onClick={() => handleDeleteWord(w.id)} style={{ background: 'transparent', border: '1px solid red', color: 'red', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Excluir</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {vocabSubTab === 'decks' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
                  <button onClick={() => { setEditingDeck(null); setDeckTitle(''); setDeckDescription(''); setDeckWordIds([]); setDeckIcon(''); setDeckDisabledModes([]); setIsDeckModalOpen(true); }} style={{ background: 'var(--amber)', color: '#000', padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 'bold' }}>
                    + Novo Deck
                  </button>
                </div>
                {isDeckModalOpen && (
                  <AdminModal title={editingDeck ? '✏️ Editando Deck' : '+ Novo Deck'} onClose={() => { setEditingDeck(null); setDeckTitle(''); setDeckDescription(''); setDeckWordIds([]); setDeckIcon(''); setDeckDisabledModes([]); setIsDeckModalOpen(false); }}>
                    <div style={{ display: 'grid', gap: 15 }}>
                    <div className="admin-flex-row">
                      <input type="text" value={deckTitle} onChange={e => setDeckTitle(e.target.value)} placeholder="Título do Deck (ex: Body Parts)" style={{ flex: 2, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                      <input type="text" value={deckIcon} onChange={e => setDeckIcon(e.target.value)} placeholder="Emoji (opcional, ex: 👕)" style={{ flex: 1, padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--muted)', marginRight: 4 }}>Sugestões:</span>
                      {SUGGESTED_DECK_ICONS.map(icon => (
                        <button key={icon} type="button" onClick={() => setDeckIcon(icon)} style={{ fontSize: '1.2rem', padding: '2px 6px', borderRadius: 8, cursor: 'pointer', border: deckIcon === icon ? '2px solid var(--amber)' : '1px solid var(--line)', background: 'transparent' }}>{icon}</button>
                      ))}
                      {!deckIcon && deckTitle && <span style={{ fontSize: '0.75rem', color: 'var(--muted)', marginLeft: 6 }}>Sem emoji, o aluno vê {getDeckIcon({ title: deckTitle })}</span>}
                    </div>
                    <input type="text" value={deckDescription} onChange={e => setDeckDescription(e.target.value)} placeholder="Descrição (opcional)" style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)' }} />
                    <div style={{ display: 'grid', gap: 6 }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 'bold' }}>Jogos deste deck <span style={{ fontWeight: 400, color: 'var(--muted)' }}>(Cartões e Aprender ficam sempre ligados)</span></span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                        {DECK_GAME_MODES.map(m => (
                          <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: '0.9rem' }}>
                            <input type="checkbox" checked={!deckDisabledModes.includes(m.id)} onChange={() => setDeckDisabledModes(prev => prev.includes(m.id) ? prev.filter(x => x !== m.id) : [...prev, m.id])} />
                            {m.label}
                          </label>
                        ))}
                      </div>
                    </div>
                    
                    <div style={{ padding: 15, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12 }}>
                      <h4 style={{ margin: '0 0 10px' }}>Selecionar Palavras ({deckWordIds.length})</h4>
                      <input type="text" placeholder="Buscar palavra ou tag..." value={deckWordSearch} onChange={e => setDeckWordSearch(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', marginBottom: 10 }} />
                      <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gap: 8 }}>
                        {vocabWords.filter(w => {
                          const searchLower = deckWordSearch.toLowerCase().replace('#', '');
                          const matchesTerm = w.term.toLowerCase().includes(searchLower);
                          const matchesTrans = w.translation.toLowerCase().includes(searchLower);
                          const matchesTag = w.tags && w.tags.some(tag => tag.toLowerCase().includes(searchLower));
                          return matchesTerm || matchesTrans || matchesTag;
                        }).map(w => (
                          <label key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                            <input 
                              type="checkbox" 
                              checked={deckWordIds.includes(w.id)}
                              onChange={(e) => {
                                if (e.target.checked) setDeckWordIds([...deckWordIds, w.id]);
                                else setDeckWordIds(deckWordIds.filter(id => id !== w.id));
                              }}
                            />
                            <strong>{w.term}</strong> - {w.translation}
                          </label>
                        ))}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 10 }}>
                      <button disabled={loading} onClick={handleSaveDeck} style={{ padding: '12px 24px', background: 'var(--amber)', color: '#000', border: 'none', borderRadius: 12, fontWeight: 800, cursor: 'pointer', width: '100%' }}>
                        {loading ? 'Salvando...' : 'Salvar Deck'}
                      </button>
                    </div>
                  </div>
                  </AdminModal>
                )}

                <div style={{ display: 'grid', gap: 14 }}>
                  {decks.map(d => (
                    <div key={d.id} className="admin-flex-between" style={{ padding: 20, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 16 }}>
                      <div>
                        <h3 style={{ margin: '0 0 5px' }}>{d.icon ? d.icon + ' ' : ''}{d.title}</h3>
                        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--muted)' }}>{d.description} • {d.wordIds?.length || 0} palavras</p>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button onClick={() => { setEditingDeck(d); setDeckTitle(d.title); setDeckDescription(d.description || ''); setDeckIcon(d.icon || ''); setDeckDisabledModes(d.disabledModes || []); setDeckWordIds(d.wordIds || []); setIsDeckModalOpen(true); }} style={{ background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Editar</button>
                        <button onClick={() => handleDeleteDeck(d.id)} style={{ background: 'transparent', border: '1px solid red', color: 'red', borderRadius: 8, padding: '6px 12px', cursor: 'pointer' }}>Excluir</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {vocabSubTab === 'assign' && (
              <div>
                <div style={{ padding: 20, background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 16, marginBottom: 30 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <h4 style={{ margin: 0 }}>Selecionar Alunos ({vocabAssignStudents.length})</h4>
                    {vocabAssignStudents.length > 0 && (
                      <button onClick={() => setVocabAssignStudents([])} style={{ background: 'none', border: 'none', color: 'var(--plum)', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 'bold' }}>Limpar Seleção</button>
                    )}
                  </div>
                  <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gap: 8, padding: 10, background: 'var(--paper)', borderRadius: 8, border: '1px solid var(--line)' }}>
                    {students.filter(s => s.active).map(s => (
                      <label key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '5px 0' }}>
                        <input 
                          type="checkbox" 
                          checked={vocabAssignStudents.includes(s.id)}
                          onChange={(e) => {
                            if (e.target.checked) setVocabAssignStudents([...vocabAssignStudents, s.id]);
                            else setVocabAssignStudents(vocabAssignStudents.filter(id => id !== s.id));
                          }}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>

                {vocabAssignStudents.length > 0 && (
                  <>
                    <div style={{ padding: 20, border: '1px dashed var(--plum)', borderRadius: 16, marginBottom: 30 }}>
                      <div style={{ display: 'flex', gap: 20, marginBottom: 15 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 'bold', cursor: 'pointer' }}>
                          <input type="radio" name="assignType" checked={vocabAssignType === 'deck'} onChange={() => setVocabAssignType('deck')} />
                          Atribuir Deck Fechado
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 'bold', cursor: 'pointer' }}>
                          <input type="radio" name="assignType" checked={vocabAssignType === 'words'} onChange={() => setVocabAssignType('words')} />
                          Atribuir Palavras Soltas
                        </label>
                      </div>

                      {vocabAssignType === 'deck' ? (
                        <select value={vocabAssignDeckId} onChange={e => setVocabAssignDeckId(e.target.value)} style={{ width: '100%', padding: '10px', borderRadius: 8, border: '1px solid var(--line)', marginBottom: 15 }}>
                          <option value="">Selecione o Deck...</option>
                          {decks.map(d => <option key={d.id} value={d.id}>{d.title} ({d.wordIds?.length || 0} palavras)</option>)}
                        </select>
                      ) : (
                        <div style={{ padding: 15, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12, marginBottom: 15 }}>
                          <h4 style={{ margin: '0 0 10px' }}>Selecionar Palavras</h4>
                          <input type="text" placeholder="Buscar palavra..." value={assignWordSearch} onChange={e => setAssignWordSearch(e.target.value)} style={{ width: '100%', padding: '8px', borderRadius: 6, border: '1px solid var(--line)', background: 'var(--bg)', color: 'var(--text)', marginBottom: 10 }} />
                          <div style={{ maxHeight: 200, overflowY: 'auto', display: 'grid', gap: 8 }}>
                            {vocabWords.filter(w => w.term.toLowerCase().includes(assignWordSearch.toLowerCase()) || w.translation.toLowerCase().includes(assignWordSearch.toLowerCase())).map(w => (
                              <label key={w.id} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                                <input 
                                  type="checkbox" 
                                  checked={vocabAssignWordIds.includes(w.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) setVocabAssignWordIds([...vocabAssignWordIds, w.id]);
                                    else setVocabAssignWordIds(vocabAssignWordIds.filter(id => id !== w.id));
                                  }}
                                />
                                <strong>{w.term}</strong> - {w.translation}
                              </label>
                            ))}
                          </div>
                        </div>
                      )}
                      
                      <button disabled={loading} onClick={handleSaveVocabAssign} style={{ padding: '10px 20px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 'bold', cursor: 'pointer' }}>
                        Atribuir ao Aluno
                      </button>
                    </div>

                    {vocabAssignStudents.length === 1 ? (
                      <div style={{ display: 'grid', gap: 10 }}>
                        <h3 style={{ margin: '0 0 10px' }}>Atribuições Deste Aluno</h3>
                        {studentVocabAssignments.map(assign => (
                          <div key={assign.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 15, background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12 }}>
                            <div>
                              <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99, background: 'rgba(138, 124, 255, 0.15)', color: 'var(--purple)', fontWeight: 'bold' }}>
                                {assign.type === 'deck' ? 'DECK' : 'PALAVRAS SOLTAS'}
                              </span>
                              <p style={{ margin: '8px 0 0', fontWeight: 'bold' }}>
                                {assign.type === 'deck' 
                                  ? (decks.find(d => d.id === assign.deckId)?.title || 'Deck Excluído')
                                  : `${assign.wordIds?.length || 0} palavras selecionadas`
                                }
                              </p>
                            </div>
                            <button onClick={() => handleDeleteVocabAssign(assign.id)} style={{ border: 'none', background: 'none', color: 'red', textDecoration: 'underline', cursor: 'pointer' }}>Remover</button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ padding: 15, background: '#FFF8EC', border: '1px solid var(--amber)', borderRadius: 12, color: 'var(--amber)', fontWeight: 'bold', textAlign: 'center' }}>
                        Modo em lote ativado. Você está atribuindo material para {vocabAssignStudents.length} alunos simultaneamente.
                      </div>
                    )}
                  </>
                )}
                
                {vocabAssignStudents.length === 0 && (
                  <div style={{ marginTop: 30 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, paddingBottom: 10, borderBottom: '1px solid var(--line)' }}>
                      <h3 style={{ margin: 0 }}>Todas as Atribuições Ativas ({allVocabAssignments.length})</h3>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <button onClick={() => setVocabAssignGroupBy('student')} style={{ padding: '6px 12px', borderRadius: 8, background: vocabAssignGroupBy === 'student' ? 'var(--plum)' : 'var(--paper)', color: vocabAssignGroupBy === 'student' ? '#fff' : 'var(--text)', border: '1px solid var(--line)', cursor: 'pointer', fontWeight: 'bold' }}>Por Aluno</button>
                        <button onClick={() => setVocabAssignGroupBy('material')} style={{ padding: '6px 12px', borderRadius: 8, background: vocabAssignGroupBy === 'material' ? 'var(--plum)' : 'var(--paper)', color: vocabAssignGroupBy === 'material' ? '#fff' : 'var(--text)', border: '1px solid var(--line)', cursor: 'pointer', fontWeight: 'bold' }}>Por Material</button>
                      </div>
                    </div>

                    {vocabAssignGroupBy === 'student' ? (
                      <div style={{ display: 'grid', gap: 15, maxHeight: 600, overflowY: 'auto' }}>
                        {Object.entries(
                          allVocabAssignments.reduce((acc, curr) => {
                            if (!acc[curr.studentId]) acc[curr.studentId] = [];
                            acc[curr.studentId].push(curr);
                            return acc;
                          }, {})
                        ).map(([studentId, assigns]) => (
                          <div key={studentId} style={{ background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12, padding: 15 }}>
                            <h4 style={{ margin: '0 0 10px', color: 'var(--orange-soft)' }}>{getStudentName(studentId)}</h4>
                            <div style={{ display: 'grid', gap: 8 }}>
                              {assigns.map(a => (
                                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg)', padding: '10px 15px', borderRadius: 8 }}>
                                  <div>
                                    <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99, background: 'rgba(138, 124, 255, 0.15)', color: 'var(--purple)', fontWeight: 'bold', marginRight: 10 }}>
                                      {a.type === 'deck' ? 'DECK' : 'PALAVRAS SOLTAS'}
                                    </span>
                                    <span style={{ fontWeight: 'bold' }}>
                                      {a.type === 'deck' ? (decks.find(d => d.id === a.deckId)?.title || 'Deck Excluído') : (
                                        <details style={{ cursor: 'pointer' }}>
                                          <summary style={{ outline: 'none' }}>{a.wordIds?.length || 0} palavras</summary>
                                          <div style={{ marginTop: 10, padding: 10, background: 'var(--paper)', borderRadius: 8, fontSize: '0.85rem', fontWeight: 'normal', maxHeight: 150, overflowY: 'auto' }}>
                                            {a.wordIds?.map(wid => {
                                              const word = vocabWords.find(w => w.id === wid);
                                              return word ? (
                                                <div key={wid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                                  <span>• <strong>{word.term}</strong></span>
                                                  <button onClick={(e) => { e.preventDefault(); handleRemoveSingleWord(a.id, wid, a.wordIds, true); }} style={{ background: 'none', border: 'none', color: '#ffb1b1', cursor: 'pointer', fontSize: '0.75rem', padding: '2px 6px' }} title="Remover palavra">✕</button>
                                                </div>
                                              ) : null;
                                            })}
                                          </div>
                                        </details>
                                      )}
                                    </span>
                                  </div>
                                  <button onClick={() => handleDeleteGlobalVocab(a.id)} style={{ background: 'none', border: 'none', color: '#ffb1b1', textDecoration: 'underline', cursor: 'pointer' }}>Remover</button>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 15, maxHeight: 600, overflowY: 'auto' }}>
                        {/* Grouping by Deck and Words */}
                        {decks.map(deck => {
                          const assignmentsForDeck = allVocabAssignments.filter(a => a.type === 'deck' && a.deckId === deck.id);
                          if (assignmentsForDeck.length === 0) return null;
                          return (
                            <div key={deck.id} style={{ background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12, padding: 15 }}>
                              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
                                <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99, background: 'rgba(138, 124, 255, 0.15)', color: 'var(--purple)', fontWeight: 'bold', marginRight: 10 }}>DECK</span>
                                <h4 style={{ margin: 0 }}>{deck.title}</h4>
                              </div>
                              <div style={{ display: 'grid', gap: 8 }}>
                                {assignmentsForDeck.map(a => (
                                  <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg)', padding: '10px 15px', borderRadius: 8 }}>
                                    <span>{getStudentName(a.studentId)}</span>
                                    <button onClick={() => handleDeleteGlobalVocab(a.id)} style={{ background: 'none', border: 'none', color: '#ffb1b1', textDecoration: 'underline', cursor: 'pointer' }}>Remover</button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                        
                        {/* Independent Words */}
                        <div style={{ background: 'var(--paper)', border: '1px solid var(--line)', borderRadius: 12, padding: 15 }}>
                           <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
                                <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: 99, background: 'rgba(138, 124, 255, 0.15)', color: 'var(--purple)', fontWeight: 'bold', marginRight: 10 }}>PALAVRAS SOLTAS</span>
                                <h4 style={{ margin: 0 }}>Atribuições Manuais de Palavras</h4>
                           </div>
                           <div style={{ display: 'grid', gap: 8 }}>
                              {allVocabAssignments.filter(a => a.type === 'words').length === 0 && <p style={{ color: 'var(--muted)', margin: 0 }}>Nenhuma atribuição de palavras soltas ativa.</p>}
                              {allVocabAssignments.filter(a => a.type === 'words').map(a => (
                                  <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', background: 'var(--bg)', padding: '10px 15px', borderRadius: 8 }}>
                                    <div>
                                      <span>{getStudentName(a.studentId)}</span>
                                      <details style={{ cursor: 'pointer', marginTop: 5 }}>
                                        <summary style={{ outline: 'none', fontSize: '0.85rem', color: 'var(--muted)' }}>{a.wordIds?.length || 0} palavras</summary>
                                        <div style={{ marginTop: 10, padding: 10, background: 'var(--paper)', borderRadius: 8, fontSize: '0.85rem', fontWeight: 'normal', maxHeight: 150, overflowY: 'auto' }}>
                                          {a.wordIds?.map(wid => {
                                            const word = vocabWords.find(w => w.id === wid);
                                            return word ? (
                                              <div key={wid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                                                <span>• <strong>{word.term}</strong></span>
                                                <button onClick={(e) => { e.preventDefault(); handleRemoveSingleWord(a.id, wid, a.wordIds, true); }} style={{ background: 'none', border: 'none', color: '#ffb1b1', cursor: 'pointer', fontSize: '0.75rem', padding: '2px 6px' }} title="Remover palavra">✕</button>
                                              </div>
                                            ) : null;
                                          })}
                                        </div>
                                      </details>
                                    </div>
                                    <button onClick={() => handleDeleteGlobalVocab(a.id)} style={{ background: 'none', border: 'none', color: '#ffb1b1', textDecoration: 'underline', cursor: 'pointer', marginTop: 2 }}>Remover</button>
                                  </div>
                              ))}
                           </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === 'library' && <LibraryAdminTab setLoading={setLoading} adminCourse={adminCourse} />}
        {activeTab === 'voice-lab' && (
          <VoiceLabAdminTab setLoading={setLoading} adminCourse={adminCourse} />
        )}

        {activeTab === 'extra' && (
          <ExtraContentAdminTab setLoading={setLoading} students={students} adminCourse={adminCourse} />
        )}
        {activeTab === 'games' && <GamesAdminTab setLoading={setLoading} adminCourse={adminCourse} decks={decks} vocabWords={vocabWords} />}
        {activeTab === 'diagnosticos' && <LeadsAdminTab setLoading={setLoading} />}
        {activeTab === 'correções' && <ProductionAdminTab setLoading={setLoading} adminCourse={adminCourse} />}
      </main>

      {/* Daily Conflict Modal */}
      {conflictModalOpen && conflictData && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'var(--paper)', width: '90%', maxWidth: 500, padding: 30, borderRadius: 20 }}>
            <h3 style={{ margin: '0 0 15px', color: 'var(--plum)' }}>⚠️ Conflito de Agendamento</h3>
            <p style={{ margin: '0 0 15px', color: 'var(--text)' }}>
              Os seguintes alunos já possuem um Daily agendado para o dia <strong>{conflictData.scheduleDate.split('-').reverse().join('/')}</strong>:
            </p>
            <ul style={{ margin: '0 0 25px 20px', color: 'var(--muted)' }}>
              {conflictData.conflicts.map(c => <li key={c}>{c}</li>)}
            </ul>
            <p style={{ margin: '0 0 25px', fontWeight: 'bold' }}>O que você deseja fazer?</p>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button onClick={() => executeSchedule(conflictData.scheduleStudents, conflictData.scheduleContentId, conflictData.scheduleDate)} style={{ padding: '14px 20px', background: 'var(--plum)', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 'bold', cursor: 'pointer' }}>
                Sim, agendar MAIS UM para o mesmo dia
              </button>
              <button onClick={() => {
                 setConflictModalOpen(false);
                 document.getElementById('scheduleDateInput')?.focus();
              }} style={{ padding: '14px 20px', background: 'var(--amber)', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 'bold', cursor: 'pointer' }}>
                Agendar em outra data
              </button>
              <button onClick={() => setConflictModalOpen(false)} style={{ padding: '14px 20px', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)', borderRadius: 12, fontWeight: 'bold', cursor: 'pointer' }}>
                Cancelar agendamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Viewing Week Modal */}
      {viewingWeek && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.8)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={(e) => { if (e.target === e.currentTarget) setViewingWeek(null); }}>
          <div style={{ background: 'var(--paper)', width: '90%', maxWidth: 600, maxHeight: '90vh', overflowY: 'auto', padding: 30, borderRadius: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
              <div>
                <span style={{ fontSize: '0.8rem', background: 'var(--plum)', color: '#fff', padding: '4px 10px', borderRadius: 99, fontWeight: 'bold' }}>{getStudentName(viewingWeek.studentId)}</span>
                <h2 style={{ margin: '10px 0 0', color: 'var(--text)' }}>{viewingWeek.title || `Semana ${viewingWeek.weekNumber}`}</h2>
              </div>
              <button onClick={() => setViewingWeek(null)} style={{ background: 'none', border: 'none', fontSize: '1.5rem', cursor: 'pointer', color: 'var(--text)' }}>×</button>
            </div>
            
            {viewingWeek.description && (
              <div style={{ background: 'var(--cream)', padding: 15, borderRadius: 12, marginBottom: 20 }}>
                <p style={{ margin: 0, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{viewingWeek.description}</p>
              </div>
            )}
            
            {viewingWeek.links && viewingWeek.links.length > 0 && (
              <div style={{ marginBottom: 20 }}>
                <h4 style={{ margin: '0 0 10px' }}>Links & Gravações</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {viewingWeek.links.map((link, idx) => (
                    <a key={idx} href={link.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', padding: 12, background: 'var(--cream)', border: '1px solid var(--line)', borderRadius: 12, textDecoration: 'none', color: 'var(--text)' }}>
                      <span style={{ fontSize: '1.2rem', marginRight: 10 }}>{link.type === 'recording' ? '🎥' : '🔗'}</span>
                      <span style={{ flex: 1, fontWeight: 'bold' }}>{link.title}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--plum)', textDecoration: 'underline' }}>Abrir</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
            
            <div style={{ display: 'flex', gap: 10, marginTop: 30 }}>
              <button onClick={() => {
                setViewingWeek(null);
                setActiveTab('weeks');
                startEditWeek(viewingWeek);
              }} style={{ flex: 1, padding: '12px', background: 'var(--amber)', color: '#fff', border: 'none', borderRadius: 12, fontWeight: 'bold', cursor: 'pointer' }}>
                ✏️ Editar Semana
              </button>
              <button onClick={() => {
                if (window.confirm("Excluir esta semana?")) {
                  handleDeleteWeek(viewingWeek.id, true);
                  setViewingWeek(null);
                }
              }} style={{ flex: 1, padding: '12px', background: 'transparent', border: '1px solid red', color: 'red', borderRadius: 12, fontWeight: 'bold', cursor: 'pointer' }}>
                🗑️ Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
