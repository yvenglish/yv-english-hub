import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyWordId, dailyWordAfterTap, dailyWordKey, getSavedDailyWords, findDailyWord } from '../src/data/dailyVocabulary.js';
const card = { id: 'daily_en_example', term: 'get by', translation: 'se virar', course: 'en' };
test('somente o terceiro toque salva o card', () => {
  let word;
  for (let n = 1; n <= 3; n++) {
    word = dailyWordAfterTap(word, card);
    assert.equal(word.taps, n);
    const profile = { dailyVocabulary: { en: { [card.id]: word } } };
    assert.equal(getSavedDailyWords(profile, 'en').length, n === 3 ? 1 : 0);
  }
  assert.equal(dailyWordAfterTap(word, card).taps, 3);
});
test('mesma expressão com diferença de maiúscula e espaço usa o mesmo ID', async () => {
  assert.equal(await dailyWordId('en', 'Get  by', ' Se virar '), await dailyWordId('en', 'get by', 'se virar'));
});
test('idiomas e traduções diferentes têm IDs diferentes', async () => {
  assert.notEqual(await dailyWordId('en', 'hotel', 'hotel'), await dailyWordId('es', 'hotel', 'hotel'));
  assert.notEqual(await dailyWordId('en', 'bank', 'banco'), await dailyWordId('en', 'bank', 'margem'));
});
test('deck é do perfil do aluno e isolado por curso', () => {
  const word = { ...card, taps: 3 };
  const profile = { dailyVocabulary: { en: { [card.id]: word }, es: {} } };
  assert.deepEqual(getSavedDailyWords(profile, 'en'), [word]);
  assert.deepEqual(getSavedDailyWords(profile, 'es'), []);
  assert.deepEqual(getSavedDailyWords({}, 'en'), []);
  assert.equal(findDailyWord(profile, 'en', 'GET BY', 'se virar'), word);
  assert.equal(findDailyWord(profile, 'es', 'GET BY', 'se virar'), undefined);
});
