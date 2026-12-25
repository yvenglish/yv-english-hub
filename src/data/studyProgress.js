import { applyXp } from './xp.js';
import { addDays, nextStreakGoal } from './srs.js';

// Funções puras: devem ser executadas sobre o snapshot lido DENTRO da transação.
export function claimXp(data, actions, today, claim = null) {
  if (claim && (data.xpClaimed || []).includes(claim)) return applyXp(data, [], today);
  const result = applyXp(data, actions, today);
  if (claim && result.gained > 0) result.updates.xpClaimed = [...(data.xpClaimed || []), claim];
  return result;
}

export function studyProgress(data, words, today, { actions = [], claim = null, daily = false, review = false, course = null } = {}) {
  if (claim && (data.xpClaimed || []).includes(claim)) return { updates: {}, xpResult: applyXp(data, [], today), goalJustReached: false, streakGoalCompleted: false, newStreak: data.currentStreak || 0 };
  const count = (data.lastStudyDate === today ? data.wordsStudiedToday || 0 : 0) + Math.max(0, words || 0);
  let streak = data.currentStreak || 0;
  let date = data.lastStreakDate || null;
  const goalJustReached = count >= 1 && date !== today;
  const goalUpdates = {};
  let streakGoalCompleted = false;
  if (goalJustReached) {
    streak = [addDays(today, -1), addDays(today, -2)].includes(date) ? streak + 1 : 1;
    date = today;
    const target = data.streakGoal || 3;
    const streakStart = addDays(today, -(streak - 1));
    if (streak >= target && !(data.goalReached?.goal === target && data.goalReached?.streakStart === streakStart)) {
      streakGoalCompleted = true;
      Object.assign(goalUpdates, { goalReached: { goal: target, streakStart }, goalsCompleted: (data.goalsCompleted || 0) + 1, streakGoal: nextStreakGoal(target) });
    }
  }
  const xpResult = claimXp(data, [...actions, ...(streakGoalCompleted ? ['streak_goal'] : [])], today, claim);
  const updates = { ...xpResult.updates, wordsStudiedToday: count, currentStreak: streak, lastStudyDate: today, lastStreakDate: date, ...goalUpdates };
  if (daily) Object.assign(updates, { lastDailyDate: today, dailyStreak: data.lastDailyDate === today ? data.dailyStreak || 1 : data.lastDailyDate === addDays(today, -1) ? (data.dailyStreak || 0) + 1 : 1 });
  if (review) {
    updates.reviewBatches = { date: today, count: (data.reviewBatches?.date === today ? data.reviewBatches.count || 0 : 0) + 1 };
    if (['en', 'es'].includes(course)) {
      const previous = data.reviewBatchesByCourse?.[course];
      updates.reviewBatchesByCourse = { ...data.reviewBatchesByCourse, [course]: { date: today, count: (previous?.date === today ? previous.count || 0 : 0) + 1 } };
    }
  }
  return { updates, xpResult, goalJustReached, streakGoalCompleted, newStreak: streak };
}

export function dailyAnswer(assignment, questions, index, option, now) {
  if (assignment.status === 'completed') return null;
  if (!questions[index]?.options || !Object.hasOwn(questions[index].options, option)) throw new Error('Resposta inválida');
  const studentAnswers = { ...assignment.studentAnswers, [index]: option };
  const finished = questions.length > 0 && questions.every((q,i) => Object.hasOwn(q.options || {}, studentAnswers[i]));
  return { studentAnswers, ...(finished ? {
    status: 'completed', completedAt: now,
    score: questions.filter((q,i) => studentAnswers[i] === q.correctOption).length,
    totalQuestions: questions.length
  } : {}) };
}
