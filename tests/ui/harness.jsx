/* eslint-disable react/only-export-components -- Isolated test harness, not a production component module. */
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import { AuthProvider } from './authMock';
import { ThemeProvider } from '../../src/context/ThemeContext';
import StudentLayout from '../../src/components/layout/StudentLayout';
import StudentHub from '../../src/pages/StudentHub';
import Flashcards from '../../src/pages/Flashcards';
import Progress from '../../src/pages/Progress';
import History from '../../src/pages/History';
import AdminSchedule from '../../src/components/schedule/AdminSchedule';
import ProductionAdminTab from '../../src/components/admin/ProductionAdminTab';
import { students } from './firestoreMock';
import '../../src/index.css';
function Admin() {
  const [, refresh] = useState(0);
  const weeks = [...window.mock.data].filter(([key]) => key.startsWith('weeks/')).map(([key, value]) => ({ ...value, id: key.split('/')[1] }));
  return <main className="hub-page"><Link to="/history">Histórico do aluno</Link><AdminSchedule students={students} weeks={weeks} course="en" onSaved={() => refresh(n => n + 1)} /></main>;
}
createRoot(document.getElementById('root')).render(<AuthProvider><ThemeProvider><BrowserRouter><Routes>
  <Route path="/admin-check" element={<Admin />} />
  <Route path="/correction-admin-check" element={<ProductionAdminTab setLoading={() => {}} adminCourse="en" />} />
  <Route element={<StudentLayout />}><Route path="/" element={<StudentHub key="home" />} /><Route path="/review" element={<StudentHub key="review" section="review" />} /><Route path="/flashcards" element={<Flashcards />} /><Route path="/progress" element={<Progress />} /><Route path="/history" element={<History />} /><Route path="/library" element={<div className="hub-page">Library</div>} /><Route path="/account" element={<div>Account</div>} /></Route>
</Routes></BrowserRouter></ThemeProvider></AuthProvider>);
