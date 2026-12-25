import test from 'node:test';
import assert from 'node:assert/strict';
import { claimXp, studyProgress, dailyAnswer } from '../src/data/studyProgress.js';
const today = '2026-12-21';
const next = (data, words, options) => ({ ...data, ...studyProgress(data,words,today,options).updates });
test('duas operações sobre estado atualizado acumulam XP e palavras sem duplicar streak', () => {
  const a = next({xp:100}, 3, {actions:['daily'],claim:'daily:a',daily:true});
  const b = next(a, 7, {actions:['review_round'],review:true});
  assert.equal(b.xp,145); assert.equal(b.wordsStudiedToday,10); assert.equal(b.currentStreak,1); assert.equal(b.dailyStreak,1); assert.equal(b.reviewBatches.count,1);
});
test('mesma conclusão não concede XP, palavras ou streak novamente', () => {
  const a = next({},3,{actions:['daily'],claim:'daily:a',daily:true});
  assert.deepEqual(studyProgress(a,3,today,{actions:['daily'],claim:'daily:a',daily:true}).updates,{});
  assert.deepEqual(claimXp({...a,xpClaimed:['lib:x']},['library_episode'],today,'lib:x').updates,{});
});
test('tetos de XP e contagem de revisão persistem a cada operação', () => {
  let data = {};
  for(let i=0;i<7;i++) data=next(data,1,{actions:['study']});
  assert.equal(data.xp,40); assert.equal(data.wordsStudiedToday,7);
  data=next(data,7,{actions:['review_round'],review:true}); data=next(data,7,{actions:['review_round'],review:true});
  assert.equal(data.reviewBatches.count,2); assert.equal(data.xp,70);
});
test('meta de streak só rende bônus uma vez; daily adicional no mesmo dia é distinta', () => {
  const a=next({currentStreak:2,lastStreakDate:'2026-12-20',dailyStreak:2,lastDailyDate:'2026-12-20'},3,{actions:['daily'],claim:'daily:a',daily:true});
  const b=next(a,3,{actions:['daily'],claim:'daily:b',daily:true});
  assert.equal(a.xp,80); assert.equal(b.xp,110); assert.equal(b.goalsCompleted,1); assert.equal(b.currentStreak,3); assert.equal(b.dailyStreak,3);
});
test('respostas concorrentes são combinadas e conclusão não é sobrescrita', () => {
  const qs = Array.from({length:2},()=>({options:{A:'a',B:'b'},correctOption:'A'}));
  let assignment={status:'pending'};
  Object.assign(assignment,dailyAnswer(assignment,qs,0,'A','now'));
  Object.assign(assignment,dailyAnswer(assignment,qs,1,'B','now'));
  assert.equal(assignment.status,'completed'); assert.equal(assignment.score,1);
  assert.equal(dailyAnswer(assignment,qs,1,'A','now'),null);
});
test('review concluído em inglês não marca o checklist de espanhol', () => {
  const en = next({}, 7, { actions: ['review_round'], review: true, course: 'en' });
  assert.equal(en.reviewBatchesByCourse.en.count, 1);
  assert.equal(en.reviewBatchesByCourse.es, undefined);
  const es = next(en, 7, { actions: ['review_round'], review: true, course: 'es' });
  assert.equal(es.reviewBatchesByCourse.en.count, 1);
  assert.equal(es.reviewBatchesByCourse.es.count, 1);
});
test('review por curso reinicia a contagem quando muda o dia de estudo', () => {
  const data = { reviewBatchesByCourse: { en: { date: '2026-12-20', count: 3 } } };
  const result = next(data, 7, { review: true, course: 'en' });
  assert.equal(result.reviewBatchesByCourse.en.date, today);
  assert.equal(result.reviewBatchesByCourse.en.count, 1);
});
