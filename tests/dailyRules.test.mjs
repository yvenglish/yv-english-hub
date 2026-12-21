import test from 'node:test';
import assert from 'node:assert/strict';
import { pickDailyAssignment } from '../src/data/dailyRules.js';
import { studyDay } from '../src/data/srs.js';

const today = '2026-12-21';
const yesterday = '2026-12-20';
const tomorrow = '2026-12-22';
const pending = (id, date = today, course = 'en', extra = {}) => ({ id, course, scheduledDate: date, status: 'pending', ...extra });
const completed = (id, date = today, course = 'en', completedAt = date + 'T12:00:00') => ({ ...pending(id, date, course), status: 'completed', completedAt });
const pick = (items, options = {}, day = today) => pickDailyAssignment(items, day, options);

test('a Daily concluída ontem não é a Daily de hoje', () => {
  assert.deepEqual(pick([completed('old', yesterday)]), { target: null, pendingTodayCount: 0, needsAutopilot: true });
});
test('atividade concluída hoje não gera outra automática', () => {
  assert.equal(pick([completed('first')]).target.id, 'first');
  assert.equal(pick([completed('first')]).needsAutopilot, false);
});
test('conclusão em inglês não bloqueia espanhol e vice-versa', () => {
  const items = [completed('en'), pending('es', today, 'es')];
  assert.equal(pick(items, { course: 'es' }).target.id, 'es');
  assert.equal(pick(items, { course: 'en' }).target.id, 'en');
  assert.equal(pick([completed('es', today, 'es')]).needsAutopilot, true);
});
test('dois agendamentos hoje exigem clicar em Próximo', () => {
  const items = [completed('a'), pending('b')];
  assert.equal(pick(items).target.id, 'a');
  assert.equal(pick(items).pendingTodayCount, 1);
  assert.equal(pick(items, { advance: true }).target.id, 'b');
});
test('após terminar todos, não há próxima Daily', () => {
  const result = pick([completed('a'), completed('b')], { advance: true });
  assert.equal(result.target.status, 'completed');
  assert.equal(result.pendingTodayCount, 0);
  assert.equal(result.needsAutopilot, false);
});
test('um exercício iniciado pode ser retomado após recarregar', () => {
  assert.equal(pick([completed('a'), pending('b', today, 'en', { studentAnswers: { 0: 'A' } })]).target.id, 'b');
});
test('atrasado continua pendente e é feito quando não há agendado hoje', () => {
  assert.equal(pick([pending('old', yesterday), pending('later', tomorrow)]).target.id, 'old');
  assert.equal(pick([pending('old', yesterday), pending('new')]).target.id, 'new');
});
test('conclusão de atrasado conta para hoje e não libera mais atrasados', () => {
  const result = pick([completed('old', yesterday, 'en', today + 'T12:00:00'), pending('other', yesterday)], { advance: true });
  assert.equal(result.target.id, 'old');
  assert.equal(result.pendingTodayCount, 0);
});
test('ao virar o dia, próxima atividade passa a estar disponível', () => {
  const result = pick([completed('old'), pending('new', tomorrow)], {}, tomorrow);
  assert.equal(result.target.id, 'new');
});
test('conteúdo futuro não fica disponível antes da data', () => {
  assert.equal(pick([pending('future', tomorrow)]).needsAutopilot, true);
});
test('dia de estudo mantém a virada local às 6h', () => {
  assert.equal(studyDay(new Date(2026, 11, 22, 5, 59)), today);
  assert.equal(studyDay(new Date(2026, 11, 22, 6, 0)), tomorrow);
});
