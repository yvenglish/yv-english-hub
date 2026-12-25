import React, { Suspense } from 'react';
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
import AppLoading from './components/AppLoading';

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
  const { activeCourse } = useAuth();

  return (
    <BrowserRouter>
      <InstallPrompt />
      <BadgeToast />
      <StreakGoalCelebration />
      <NotificationSync />
      <XpToast />
      <JourneyFlightWatcher />
      <Suspense fallback={<AppLoading es={activeCourse === 'es'} />}>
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
