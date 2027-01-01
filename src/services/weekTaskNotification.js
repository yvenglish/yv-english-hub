import { auth } from '../config/firebase';

// Best effort immediately after the durable outbox write. A closed tab or an
// unavailable API leaves the saved week eligible for the private scheduler.
export async function notifyWeekTaskPublished(weekId) {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    await fetch('/api/send-notification', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type: 'week_task', weekId }), signal: AbortSignal.timeout(5000) });
  } catch { /* The durable outbox retries without treating a saved lesson as failed. */ }
}
