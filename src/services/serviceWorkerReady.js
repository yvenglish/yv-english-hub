// Wait for this exact registration, not the page's unrelated root/PWA worker.
export function waitForActiveWorker(registration, timeoutMs = 15000) {
  if (registration.active?.state === 'activated') return Promise.resolve(registration);
  return new Promise((resolve, reject) => {
    const watched = new Set();
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      registration.removeEventListener('updatefound', inspect);
      watched.forEach(worker => worker.removeEventListener('statechange', inspect));
    };
    const finish = error => {
      if (settled) return;
      settled = true; cleanup();
      if (error) reject(error); else resolve(registration);
    };
    function inspect() {
      if (registration.active?.state === 'activated') return finish();
      const workers = [registration.installing, registration.waiting, registration.active].filter(Boolean);
      workers.forEach(worker => {
        if (!watched.has(worker)) { watched.add(worker); worker.addEventListener('statechange', inspect); }
      });
      if (watched.size && [...watched].every(worker => worker.state === 'redundant') && !workers.some(worker => worker.state !== 'redundant')) {
        finish(new Error('O serviço de notificações não conseguiu ser ativado. Tente novamente.'));
      }
    }
    const timer = setTimeout(() => finish(new Error('O serviço de notificações demorou para ativar. Tente novamente.')), timeoutMs);
    registration.addEventListener('updatefound', inspect);
    inspect();
  });
}
