/* eslint-disable react/only-export-components -- Isolated test harness, not a production component module. */
import { createContext, useContext, useEffect, useState } from 'react';
import { COURSES } from '../../src/data/courses';
import { doc, getDocs, collection, setDoc, onSnapshot } from './firestoreMock';
const Context = createContext(null);
export function AuthProvider({ children }) {
  const [activeCourse, changeCourse] = useState(() => window.testInitialCourse || 'en');
  const [plan, changePlan] = useState('Fluency');
  const [goal, setGoal] = useState(3);
  const [user, setUser] = useState(() => window.mock.data.get('users/u1'));
  useEffect(() => onSnapshot(doc(null, 'users/u1'), snap => setUser(snap.data())), []);
  window.testPlan = changePlan;
  return <Context.Provider value={{
    currentUser: { uid: 'u1' }, userData: { ...user, plan, streakGoal: goal }, activeCourse,
    activeCourseInfo: COURSES[activeCourse], userCourses: ['en', 'es'],
    setActiveCourse: course => { document.documentElement.dataset.course = course; changeCourse(course); },
    setStreakGoal: async g => setGoal(g), logout: async () => {},
    getDueFlashcards: async () => (await getDocs(collection(null, 'users/u1/flashcard_progress'))).docs.map(d => ({ ...d.data(), wordId: d.id })).filter(d => d.nextReviewDate <= '2026-12-24'),
    getDifficultFlashcards: async () => [], getGameScores: async () => ({}),
    recordStudy: async () => ({}), saveGameScore: async () => ({}), toggleFavoriteWord: async () => {},
    registerDailyWordTap: async () => ({}), recordDailyCompletion: async () => ({}),
    updateFlashcardProgress: async (id, score) => setDoc(doc(null, 'users/u1/flashcard_progress', id), { nextReviewDate: '2027-01-01', repetitions: score }),
    reviewBatchesToday: 0, toggleExtraCompleted: async () => {}, submitWeekTask: async () => {},
  }}>{children}</Context.Provider>;
}
export const useAuth = () => useContext(Context);
