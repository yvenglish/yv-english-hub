import { adminDb, sendPushes, userTokens, initError, APP_URL } from './_lib/firebaseAdmin.js';
import { runDailyReminders } from './_lib/dailyReminderRunner.js';

// Compatibility route, no longer scheduled in vercel.json. Manual legacy calls
// share the same 14h window and receipt as the private scheduler.
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: 'Unauthorized' });
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  if (process.env.VERCEL_ENV !== 'production') return res.status(200).json({ skipped: true });
  if (initError) return res.status(500).json({ error: 'Notification configuration unavailable' });
  try {
    const result = await runDailyReminders({ db: adminDb, sendPushes, userTokens, appUrl: APP_URL });
    return res.status(result.failed ? 500 : 200).json(result);
  } catch { return res.status(500).json({ error: 'Daily reminder unavailable' }); }
}
