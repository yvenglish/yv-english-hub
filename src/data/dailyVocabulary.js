export const DAILY_TAPS_REQUIRED = 3;
const normalize = value => value.trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase();
export const dailyWordKey = (term, translation) => JSON.stringify([normalize(term), normalize(translation)]);

// IDs privados e estáveis, distintos de IDs do vocabulário global.
export const dailyWordId = async (course, term, translation) => {
  const bytes = new TextEncoder().encode(dailyWordKey(term, translation));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return 'daily_' + course + '_' + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
};
export const dailyWordAfterTap = (previous, { id, term, translation, course }) => ({
  id, term: previous?.term || term.trim(), translation: previous?.translation || translation.trim(), course,
  taps: Math.min(DAILY_TAPS_REQUIRED, Math.max(0, Number(previous?.taps) || 0) + 1)
});
export const getDailyVocabulary = (userData, course) => Object.values(userData?.dailyVocabulary?.[course] || {});
export const getSavedDailyWords = (userData, course) => getDailyVocabulary(userData, course)
  .filter(word => word.course === course && word.id && word.taps >= DAILY_TAPS_REQUIRED);
export const findDailyWord = (userData, course, term, translation) => getDailyVocabulary(userData, course)
  .find(word => dailyWordKey(word.term, word.translation) === dailyWordKey(term, translation));
