// Escolha determinística, por idioma, baseada em metadados da teacher e resultados reais.
// Não interpreta XP como proficiência nem estima CEFR a partir de poucas questões.
export const DAILY_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const courseOf = item => item.course || 'en';
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
export const dailyTags = value => [...new Set((Array.isArray(value) ? value : String(value || '').split(/[,;|\n]/)).map(normalize).filter(Boolean))];
export const dailyLevel = item => {
  const level = String(item.level || '').toUpperCase();
  if (DAILY_LEVELS.includes(level)) return level;
  return dailyTags(item.tags).map(t => t.toUpperCase()).find(t => DAILY_LEVELS.includes(t)) || '';
};
const topics = item => dailyTags(item.tags).filter(t => !DAILY_LEVELS.includes(t.toUpperCase()));
const validQuestions = item => {
  const questions = Array.isArray(item.questions) && item.questions.length ? item.questions : item.question ? [item] : [];
  return questions.length > 0 && questions.every(q => q.correctOption && q.options?.[q.correctOption] && (q.questionText || q.question));
};

export function pickAdaptiveDaily(bank, assignments, { course = 'en', profile = {}, today } = {}) {
  const pool = bank.filter(item => courseOf(item) === course && item.content && validQuestions(item));
  const byId = new Map(pool.map(item => [item.id, item]));
  const own = assignments.filter(a => courseOf(a) === course);
  const used = new Set(own.map(a => a.contentId));
  const recent = own.filter(a => a.status === 'completed' && a.totalQuestions > 0 && Number.isFinite(a.score) && byId.has(a.contentId))
    .sort((a,b) => String(b.completedAt || '').localeCompare(String(a.completedAt || ''))).slice(0, 10);
  const latest = recent.slice(0, 3);
  const configured = DAILY_LEVELS.indexOf(profile.level);
  // Só adapta um degrau com evidência suficiente, sem mudar o nível definido pela teacher.
  const sameLevel = latest.filter(a => dailyLevel(byId.get(a.contentId)) === profile.level);
  const total = sameLevel.reduce((n,a) => n + a.totalQuestions, 0);
  const accuracy = total ? sameLevel.reduce((n,a) => n + a.score, 0) / total : null;
  let target = configured;
  if (configured >= 0 && sameLevel.length >= 2 && total >= 5) {
    if (accuracy < .60) target = Math.max(0, configured - 1);
    else if (accuracy >= .85 && sameLevel.length >= 3) target = Math.min(DAILY_LEVELS.length - 1, configured + 1);
  }
  const focus = new Set(dailyTags(profile.focusTags));
  const stats = new Map();
  recent.forEach((a,i) => {
    const ratio = Math.max(0, Math.min(1, a.score / a.totalQuestions));
    for (const t of topics(byId.get(a.contentId))) {
      const old = stats.get(t) || { sum: 0, weight: 0 };
      const weight = 1 / (1 + i * .25);
      stats.set(t, { sum: old.sum + ratio * weight, weight: old.weight + weight });
    }
  });
  const candidates = pool.filter(item => !used.has(item.id));
  // Não repete textos nem antecipa os agendados pela teacher. Conteúdo sem nível segue disponível.
  return candidates.map(item => {
    const level = DAILY_LEVELS.indexOf(dailyLevel(item));
    const ts = topics(item);
    const matched = ts.filter(t => focus.has(t));
    const weak = ts.filter(t => stats.has(t) && stats.get(t).sum / stats.get(t).weight < .7);
    const novel = ts.filter(t => !stats.has(t));
    // Compatibilidade de nível vem antes de tags; sem nível não é tratado como iniciante.
    const distance = target < 0 ? 0 : level < 0 ? 4.5 : Math.abs(level - target) * 3;
    const score = -distance * 10 + Math.min(2, weak.length) * 4 + Math.min(2, matched.length) * 3 + Math.min(2, novel.length);
    return { item, score, reason: { targetLevel: DAILY_LEVELS[target] || null, focus: matched, review: weak, date: today || null } };
  }).sort((a,b) => b.score - a.score || String(a.item.createdAt || '').localeCompare(String(b.item.createdAt || '')) || a.item.id.localeCompare(b.item.id))[0] || null;
}
