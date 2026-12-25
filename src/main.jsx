import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { registerSW } from 'virtual:pwa-register'
import { startPwaUpdates } from './services/pwaUpdates'

console.log('YV Language Club - v1.1.0');

// Depois de um deploy, os arquivos das páginas mudam de nome. Quem estava com a versão antiga aberta
// tenta carregar um arquivo que não existe mais: recarrega uma vez para pegar a versão nova.
window.addEventListener('vite:preloadError', (event) => {
  const lastReload = Number(sessionStorage.getItem('chunkReloadAt') || 0);
  if (Date.now() - lastReload < 10000) return; // evita loop de reload
  event.preventDefault();
  sessionStorage.setItem('chunkReloadAt', String(Date.now()));
  window.location.reload();
});

if ('serviceWorker' in navigator) {
  const updates = startPwaUpdates();
  registerSW({
    immediate: true,
    onRegisteredSW: (_url, registration) => updates.registered(registration),
    onNeedReload: () => updates.requestReload()
  });
}
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <AuthProvider>
        <App />
      </AuthProvider>
    </ThemeProvider>
  </React.StrictMode>,
)
