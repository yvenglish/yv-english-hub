import { useAuth } from '../../context/AuthContext';
import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';
import './interactionAccents.css';

export default function StudentLayout() {
  const { activeCourse } = useAuth();
  return (
    <div className="student-layout" key={activeCourse} style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)' }}>
      <Navbar />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <Outlet />
      </div>
    </div>
  );
}
