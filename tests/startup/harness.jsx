import React from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider, useAuth } from '../../src/context/AuthContext';
import { ThemeProvider } from '../../src/context/ThemeContext';
import '../../src/index.css';
export function Probe() {
  const { currentUser, userData } = useAuth();
  return <h1>{currentUser ? `Ready: ${userData.name}` : 'Login'}</h1>;
}
createRoot(document.getElementById('root')).render(<React.StrictMode><ThemeProvider><AuthProvider><Probe /></AuthProvider></ThemeProvider></React.StrictMode>);
