import { adminDb, initError } from './_lib/firebaseAdmin.js';
import { readNewYearStatus } from './_lib/newYearGreeting.js';

// Read-only dispatch receipt. Never exposes recipients or accepts a send request.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (initError) return res.status(503).json({ state: 'configuration_unavailable' });
  try { return res.status(200).json(await readNewYearStatus(adminDb)); }
  catch { return res.status(503).json({ state: 'dispatch_status_unavailable' }); }
}
