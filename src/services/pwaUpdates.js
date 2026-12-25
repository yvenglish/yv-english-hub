// Updates the root PWA registration only. Push registrations, login and private
// browser storage are left intact.
export function startPwaUpdates({ win = window, doc = document, nav = navigator, now = Date.now, reload = () => win.location.reload() } = {}) {
  let registration;
  let checking = false;
  let lastCheck = -Infinity;
  let pendingReload = false;
  let reloading = false;
  let disposed = false;
  let retryTimer;
  const visible = () => doc.visibilityState !== 'hidden';
  const editing = () => Boolean(doc.querySelector('[data-pwa-busy="true"]') || doc.activeElement?.matches('input, textarea, select, [contenteditable="true"]') || [...doc.querySelectorAll('audio, video')].some(media => !media.paused && !media.ended));
  const flush = () => {
    if (disposed || reloading || !pendingReload) return;
    win.clearTimeout(retryTimer);
    if (!visible() || editing()) { retryTimer = win.setTimeout(flush, 2000); return; }
    reloading = true;
    reload();
  };
  const check = async () => {
    if (disposed || checking || !registration || registration.installing || !visible() || nav.onLine === false || now() - lastCheck < 30000) return false;
    checking = true; lastCheck = now();
    try { await registration.update(); return true; }
    catch { return false; } // Offline and transient failures keep the current app usable.
    finally { checking = false; }
  };
  const resume = () => { flush(); void check(); };
  for (const event of ['focus', 'pageshow', 'online']) win.addEventListener(event, resume);
  doc.addEventListener('visibilitychange', resume);
  const interval = win.setInterval(check, 5 * 60 * 1000);
  return {
    registered(value) { registration = value; void check(); },
    requestReload() { pendingReload = true; flush(); },
    check,
    dispose() {
      disposed = true; win.clearInterval(interval); win.clearTimeout(retryTimer);
      for (const event of ['focus', 'pageshow', 'online']) win.removeEventListener(event, resume);
      doc.removeEventListener('visibilitychange', resume);
    }
  };
}
