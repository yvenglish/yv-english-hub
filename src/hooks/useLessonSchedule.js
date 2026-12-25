import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { watchSchedule } from '../services/lessonService';
import { expandLessons } from '../data/lessonSchedule';
export default function useLessonSchedule() {
  const { currentUser, activeCourse, userData } = useAuth();
  const scope = `${currentUser?.uid}:${activeCourse}`;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!currentUser) return;
    return watchSchedule(currentUser.uid, activeCourse, data => setState({ ...data, scope }), () => setState({ scope, error: true, loading: false, series: [], exceptions: [], breaks: [] }));
  }, [currentUser?.uid, activeCourse, attempt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 15000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const current = state?.scope === scope ? state : null;
  const lessons = useMemo(() => current ? expandLessons(current.series.map(s => ({ ...s, plan: userData?.plan || s.plan })), current.exceptions, current.breaks, { now }) : [], [current, now, userData?.plan]);
  return { ...current, loading: !current || current.loading, lessons, now, retry: () => setAttempt(n => n + 1) };
}
