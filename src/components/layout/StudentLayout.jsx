import { useAuth } from '../../context/AuthContext';
import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import NotificationPrompt from '../NotificationPrompt';
import TaskReviewsProvider from '../../context/TaskReviewsProvider';
import '../progress/correctedTasks.css';
import './interactionAccents.css';

export default function StudentLayout() {
  const { activeCourse, currentUser } = useAuth();
  return (
    <TaskReviewsProvider key={currentUser?.uid}><div className="student-layout" key={activeCourse} style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)' }}>
      <Navbar />
      <NotificationPrompt />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Outlet />
      </div>
    </div></TaskReviewsProvider>
  );
}
