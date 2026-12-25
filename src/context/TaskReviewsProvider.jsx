import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, runTransaction, where } from 'firebase/firestore';
import { db } from '../config/firebase';
import { useAuth } from './AuthContext';
import { TaskReviewsContext } from './useTaskReviews';
import { isTaskReviewed, taskReviewsForStudent, taskReviewUnread, taskReviewVersion } from '../data/taskReviews';

export default function TaskReviewsProvider({ children }) {
  const { currentUser, userData, userCourses, activeCourse } = useAuth();
  const uid = currentUser?.uid;
  const [state, setState] = useState({ owner: null, items: [], loading: true, error: false });
  const [seenHere, setSeenHere] = useState({});
  const [retryKey, setRetryKey] = useState(0);
  useEffect(() => {
    if (!uid) return;
    setState({ owner: uid, items: [], loading: true, error: false });
    return onSnapshot(query(collection(db, 'submissions'), where('studentId', '==', uid)), snap => {
      setState({ owner: uid, items: snap.docs.map(d => ({ ...d.data(), id: d.id })), loading: false, error: false });
    }, () => setState({ owner: uid, items: [], loading: false, error: true }));
  }, [uid, retryKey]);
  const allReviews = useMemo(() => taskReviewsForStudent(state.owner === uid ? state.items : [], uid, userCourses), [state, uid, userCourses]);
  const reviews = allReviews.filter(task => (task.course || 'en') === activeCourse);
  const unread = task => taskReviewUnread(task, userData?.seenTaskReviews, seenHere);
  const markSeen = useCallback(async task => {
    if (!uid || task.studentId !== uid) return;
    const version = taskReviewVersion(task);
    const acknowledged = await runTransaction(db, async tx => {
      const ref = doc(db, 'users', uid);
      const current = await tx.get(doc(db, 'submissions', task.id));
      const profile = await tx.get(ref);
      if (!profile.exists()) throw new Error('Perfil indisponível');
      if (!current.exists() || current.data().studentId !== uid || !isTaskReviewed(current.data()) || taskReviewVersion(current.data()) !== version) return false;
      const seen = profile.data().seenTaskReviews || {};
      if (seen[task.id] !== version) tx.set(ref, { seenTaskReviews: { ...seen, [task.id]: version } }, { merge: true });
      return true;
    });
    if (acknowledged) setSeenHere(previous => ({ ...previous, [task.id]: version }));
  }, [uid]);
  return <TaskReviewsContext.Provider value={{ reviews, allReviews, unread, unreadCount: reviews.filter(unread).length, markSeen,
    loading: state.owner !== uid || state.loading, error: state.owner === uid && state.error, retry: () => setRetryKey(n => n + 1) }}>{children}</TaskReviewsContext.Provider>;
}
