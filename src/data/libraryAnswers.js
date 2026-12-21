// Resposta mais recente por aluno, idioma e episódio. Guarda o enunciado da época do envio.
export const MAX_LIBRARY_ANSWER_LENGTH = 2000;
export const getLibrarySubmission = (profile, course, episodeId) => profile?.libraryAnswers?.[course]?.[episodeId] || null;

export const restoreLibraryAnswers = (questions = [], submission) => {
  const old = submission?.questions || [];
  const used = new Set();
  return Object.fromEntries(questions.map((q, index) => {
    const match = old.findIndex((item, i) => !used.has(i) && item.question === q.label);
    if (match === -1) return [index, ''];
    used.add(match);
    return [index, old[match].answer || ''];
  }));
};

export const buildLibrarySubmission = ({ episode, course, answers, now, previous }) => {
  if (!episode?.id || (episode.course || 'en') !== course) throw new Error('Episódio de outro curso');
  const questions = (episode.questions || []).map((q, index) => ({
    question: String(q.label || ''),
    answer: String(answers[index] || '').trim().slice(0, MAX_LIBRARY_ANSWER_LENGTH)
  }));
  if (!questions.some(q => q.answer)) throw new Error('Escreva uma resposta');
  return {
    episodeId: episode.id, episodeTitle: episode.title || '', course,
    questions, submittedAt: now, firstSubmittedAt: previous?.firstSubmittedAt || previous?.submittedAt || now
  };
};

export const listLibrarySubmissions = (students, course) => students.flatMap(student =>
  Object.values(student.libraryAnswers?.[course] || {})
    .filter(item => item?.course === course && Array.isArray(item.questions))
    .map(item => ({ ...item, studentId: student.id, studentName: student.name || 'Aluno' }))
).sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
