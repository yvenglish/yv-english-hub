import { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { notificationPermission, requestNotificationPermission } from '../services/notificationService';
import './notificationPrompt.css';

const seenInSession = new Set();

export default function NotificationPrompt() {
  const { currentUser, userData, activeCourse } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const dialogRef = useRef(null);
  const uid = currentUser?.uid;
  const es = activeCourse === 'es';
  useEffect(() => {
    if (!uid || !userData || userData.role === 'master' || userData.active === false || notificationPermission() !== 'default') return;
    const key = `yv_notification_prompt_seen_${uid}`;
    let seen = seenInSession.has(uid);
    try { seen = seen || localStorage.getItem(key) === '1'; } catch { /* Session memory still prevents repeated prompts. */ }
    if (seen) return;
    seenInSession.add(uid);
    try { localStorage.setItem(key, '1'); } catch { /* Private browsing can deny persistence. */ }
    setOpen(true);
  }, [uid, userData]);
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => { dialog.close(); document.body.style.overflow = previousOverflow; };
  }, [open]);
  const enable = async () => {
    if (busy) return;
    setBusy(true); setError(false);
    try {
      const enabled = await requestNotificationPermission(uid);
      if (enabled) setOpen(false); else setError(true);
    } catch { setError(true); }
    finally { setBusy(false); }
  };
  if (!open) return null;
  return <dialog ref={dialogRef} className="notification-prompt" aria-labelledby="notification-prompt-title" aria-describedby="notification-prompt-copy" onClose={() => setOpen(false)} onCancel={event => { if (busy) event.preventDefault(); else setOpen(false); }}>
    <button type="button" className="notification-prompt-close" disabled={busy} aria-label={es ? 'Cerrar recordatorio' : 'Fechar lembrete'} onClick={() => setOpen(false)}><X size={20} aria-hidden="true" /></button>
    <div className="notification-prompt-icon"><BellRing size={27} strokeWidth={1.5} aria-hidden="true" /></div>
    <p className="notification-prompt-kicker">{es ? 'A tu ritmo, cada día' : 'No seu ritmo, todos os dias'}</p>
    <h2 id="notification-prompt-title">{es ? '¿Un recordatorio para estudiar?' : 'Um lembrete para estudar?'}</h2>
    <p id="notification-prompt-copy" className="notification-prompt-copy">{es ? 'Activa las notificaciones para recordar tu práctica y mantener tu racha.' : 'Ative as notificações para lembrar da sua prática e manter sua sequência.'}</p>
    {error && <p className="notification-prompt-error" role="alert">{es ? 'No se pudieron activar las notificaciones. Puedes intentarlo de nuevo o configurarlas después en Mi cuenta.' : 'Não foi possível ativar as notificações. Você pode tentar novamente ou configurar depois em Minha Conta.'}</p>}
    <div className="notification-prompt-actions"><button type="button" className="notification-prompt-enable" disabled={busy} onClick={enable}>{busy ? (es ? 'Activando…' : 'Ativando…') : (es ? 'Activar notificaciones' : 'Ativar notificações')}</button><button type="button" className="notification-prompt-later" disabled={busy} onClick={() => setOpen(false)}>{es ? 'Ahora no' : 'Agora não'}</button></div>
    <small>{es ? 'Puedes cambiar esta opción en Mi cuenta.' : 'Você pode alterar essa opção em Minha Conta.'}</small>
  </dialog>;
}
