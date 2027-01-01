import { adminDb, initError } from './_lib/firebaseAdmin.js';
import { notificationStatus } from './_lib/notificationJobStatus.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const result = await notificationStatus({ db: adminDb, firebaseReady: !initError });
  const ready = result.configuration.firebase && result.historyAvailable;
  return res.status(ready ? 200 : 503).json(result);
}
