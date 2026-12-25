import { useEffect, useState } from 'react';

// Used while restoring the session and loading a route. Never renders an empty root.
export default function AppLoading({ error = false, onRetry, es = false }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return <main className="app-loading" aria-busy={!error}>
    <img src="/logocirculartransparente.png" alt="YV Language Club" width="112" height="112" />
    <p role="status">{error ? (es ? 'No pudimos abrir tu espacio.' : 'Não conseguimos abrir seu espaço.') : (es ? 'Abriendo tu espacio…' : 'Abrindo seu espaço…')}</p>
    {(slow || error) && <>
      <p className="app-loading-help">{es ? 'Comprueba tu conexión e inténtalo de nuevo. Tu sesión se mantiene.' : 'Confira sua conexão e tente novamente. Seu login continua salvo.'}</p>
      <button type="button" onClick={onRetry || (() => window.location.reload())}>{es ? 'Intentar de nuevo' : 'Tentar novamente'}</button>
    </>}
  </main>;
}
