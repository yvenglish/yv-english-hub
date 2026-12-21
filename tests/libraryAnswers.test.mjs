import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLibrarySubmission, getLibrarySubmission, restoreLibraryAnswers, listLibrarySubmissions, MAX_LIBRARY_ANSWER_LENGTH } from '../src/data/libraryAnswers.js';

const episode = { id: 'ep1', title: 'Interview', course: 'en', questions: [{ label: 'Who?' }, { label: 'Where?' }] };
const now = '2026-12-21T12:00:00.000Z';
const first = buildLibrarySubmission({ episode, course: 'en', answers: { 0: ' Anna ', 1: 'London' }, now });
test('salva perguntas, respostas, idioma, episódio e data', () => {
  assert.deepEqual(first.questions, [{question:'Who?',answer:'Anna'},{question:'Where?',answer:'London'}]);
  assert.equal(first.course, 'en'); assert.equal(first.episodeId, 'ep1'); assert.equal(first.submittedAt, now);
});
test('reabre as respostas corretas mesmo com perguntas reordenadas', () => {
  assert.deepEqual(restoreLibraryAnswers([{label:'Where?'},{label:'Who?'},{label:'New?'}], first), {0:'London',1:'Anna',2:''});
});
test('novo envio preserva a data do primeiro', () => {
  const updated = buildLibrarySubmission({ episode, course:'en', answers:{0:'Maria'}, now:'2026-12-22T12:00:00.000Z', previous:first });
  assert.equal(updated.firstSubmittedAt, now); assert.equal(updated.questions[0].answer,'Maria');
});
test('idioma e episódio são independentes', () => {
  const profile = { libraryAnswers:{ en:{ ep1:first }, es:{} } };
  assert.equal(getLibrarySubmission(profile,'en','ep1'),first);
  assert.equal(getLibrarySubmission(profile,'es','ep1'),null);
  assert.equal(getLibrarySubmission(profile,'en','other'),null);
  assert.throws(() => buildLibrarySubmission({ episode, course:'es', answers:{0:'x'}, now }));
});
test('não salva formulário vazio e limita resposta', () => {
  assert.throws(() => buildLibrarySubmission({ episode, course:'en', answers:{0:'  '}, now }));
  const long = buildLibrarySubmission({ episode, course:'en', answers:{0:'a'.repeat(MAX_LIBRARY_ANSWER_LENGTH+1)}, now });
  assert.equal(long.questions[0].answer.length,MAX_LIBRARY_ANSWER_LENGTH);
});
test('admin lista somente o idioma selecionado e associa o aluno', () => {
  const students = [{ id:'a', name:'Anna', libraryAnswers:{ en:{ep1:first}, es:{} } }, { id:'b',name:'Bob' }];
  assert.equal(listLibrarySubmissions(students,'en')[0].studentName,'Anna');
  assert.equal(listLibrarySubmissions(students,'es').length,0);
});
