import test from 'node:test';
import assert from 'node:assert/strict';
import { pickAdaptiveDaily } from '../src/data/adaptiveDaily.js';
const quiz = { questionText: 'Q', options: { A: 'yes', B: 'no' }, correctOption: 'A' };
const item = (id, tags, level = 'A2', course = 'en') => ({ id, tags, level, course, content: 'text', questions: [quiz] });
const done = (id, score, course = 'en') => ({ contentId: id, status: 'completed', score, totalQuestions: 3, completedAt: '2026-12-20T10:00:00Z', course });
const choose = (bank, history, profile = {}, course = 'en') => pickAdaptiveDaily(bank, history, { profile, course, today: '2026-12-21' });
test('nível e interesses distintos personalizam o mesmo banco', () => {
  const bank = [item('a', 'work'), item('b','travel'), item('c','work','B2')];
  assert.equal(choose(bank, [], { level: 'A2', focusTags: 'travel' }).item.id, 'b');
  assert.equal(choose(bank, [], { level: 'B2', focusTags: 'work' }).item.id, 'c');
});
test('tema com dificuldade ganha prioridade', () => {
  const bank = [item('old','past'),item('a','travel'),item('b','past')];
  assert.equal(choose(bank,[done('old',1)]).item.id,'b');
});
test('nível ajusta um degrau para reforço ou avanço com evidência', () => {
  const bank = [item('old1','work'),item('old2','work'),item('old3','work'),item('a','work','A1'),item('b','work'),item('c','work','B1')];
  assert.equal(choose(bank,[done('old1',0),done('old2',1)],{level:'A2'}).item.id,'a');
  assert.equal(choose(bank,[done('old1',3),done('old2',3),done('old3',3)],{level:'A2'}).item.id,'c');
  assert.equal(choose(bank,[done('old1',3)],{level:'A2'}).item.id,'b');
});
test('idioma, histórico, agendamento futuro e texto inválido são respeitados', () => {
  const bank = [item('a','work','A2','es'),item('b','work'),item('c','work'),{...item('d','work'),questions:[]}];
  assert.equal(choose(bank,[done('b',3),{contentId:'c',status:'pending',course:'en'}]),null);
  assert.equal(choose(bank,[],{},'es').item.id,'a');
});
test('sem metadados novos, tags antigas e idioma ainda funcionam', () => {
  const bank = [item('a','past, A2',''),item('b','travel','')];
  assert.equal(choose(bank,[],{level:'A2'}).item.id,'a');
});
