import { useEffect, useLayoutEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { Outlet, useLocation } from 'react-router-dom';
import Navbar from './Navbar';
import NotificationPrompt from '../NotificationPrompt';
import TaskReviewsProvider from '../../context/TaskReviewsProvider';
import '../progress/correctedTasks.css';
import './interactionAccents.css';

export default function StudentLayout() {
  const { activeCourse, currentUser } = useAuth();
  const { pathname, search } = useLocation();
  const contentRef = useRef(null);
  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)');
    const sync = () => document.documentElement.classList.toggle('pwa-student-shell', standalone.matches || navigator.standalone === true);
    sync();
    standalone.addEventListener('change', sync);
    return () => { standalone.removeEventListener('change', sync); document.documentElement.classList.remove('pwa-student-shell'); };
  }, []);
  useLayoutEffect(() => { contentRef.current?.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname, search, activeCourse]);
  return (
    <TaskReviewsProvider key={currentUser?.uid}><div className="student-layout" key={activeCourse} style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)' }}>
      <Navbar />
      <NotificationPrompt />
      <div className="student-content" ref={contentRef} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Outlet />
      </div>
    </div></TaskReviewsProvider>
  );
}
