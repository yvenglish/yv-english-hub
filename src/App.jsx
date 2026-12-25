import React, { Suspense, useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import InstallPrompt from './components/InstallPrompt';
import BadgeToast from './components/BadgeToast';
import StreakGoalCelebration from './components/StreakGoalCelebration';
import NotificationSync from './components/NotificationSync';
import XpToast from './components/xp/XpToast';
import JourneyFlightWatcher from './components/journey/JourneyFlightWatcher';
import { FEATURES } from './data/features';
import StudentLayout from './components/layout/StudentLayout';

const Login = React.lazy(() => import('./pages/Login'));
const StudentHub = React.lazy(() => import('./pages/StudentHub'));
const AdminHub = React.lazy(() => import('./pages/AdminHub'));
const Flashcards = React.lazy(() => import('./pages/Flashcards'));
const Account = React.lazy(() => import('./pages/Account'));
const Library = React.lazy(() => import('./pages/Library'));
const Glossary = React.lazy(() => import('./pages/Glossary'));
const VoiceLab = React.lazy(() => import('./pages/VoiceLab'));
const Progress = React.lazy(() => import('./pages/Progress'));
const History = React.lazy(() => import('./pages/History'));
const Journey = React.lazy(() => import('./pages/Journey'));

function PrivateRoute({ children, requireMaster }) {
  const { currentUser, userData } = useAuth();
  const location = useLocation();
  
  if (!currentUser) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (requireMaster && userData?.role !== 'master') return <Navigate to="/" />;
  if (!requireMaster && userData?.role === 'master') return <Navigate to="/admin" />;
  
  return children;
}

function App() {
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 4000);
    return () => clearTimeout(timer);
  }, []);

  const SplashContent = (
    <div style={{ 
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
      background: '#15121b', display: 'flex', justifyContent: 'center', 
      alignItems: 'center', zIndex: 9999 
    }}>
      <img 
        src="/logocirculartransparente.png" 
        alt="" 
        style={{
          width: 140, height: 140,
          animation: 'pulse-transparent 2.5s infinite ease-in-out'
        }} 
      />
      <style>
        {`
          @keyframes pulse-transparent {
            0% { transform: scale(0.9); opacity: 0.7; }
            50% { transform: scale(1.05); opacity: 1; filter: drop-shadow(0 0 15px rgba(200, 136, 58, 0.4)); }
            100% { transform: scale(0.9); opacity: 0.7; }
          }
        `}
      </style>
    </div>
  );

  if (showSplash) {
    return SplashContent;
  }

  return (
    <BrowserRouter>
      <InstallPrompt />
      <BadgeToast />
      <StreakGoalCelebration />
      <NotificationSync />
      <XpToast />
      <JourneyFlightWatcher />
      <Suspense fallback={SplashContent}>
        <Routes>
          <Route path="/login" element={<Login />} />
          
          {/* Rotas do Aluno agrupadas no StudentLayout */}
          <Route element={<PrivateRoute><StudentLayout /></PrivateRoute>}>
            <Route path="/" element={<StudentHub key="home" />} />
            <Route path="/review" element={<StudentHub key="review" section="review" />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/flashcards" element={<Flashcards />} />
            <Route path="/library" element={<Library />} />
            <Route path="/voice-lab" element={FEATURES.voiceLab ? <VoiceLab /> : <Navigate to="/" replace />} />
            <Route path="/glossary" element={<Glossary />} />
            <Route path="/account" element={<Account />} />
            <Route path="/history" element={<History />} />
            <Route path="/viagem" element={<Journey />} />
          </Route>

          <Route path="/admin" element={<PrivateRoute requireMaster><AdminHub /></PrivateRoute>} />


        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
