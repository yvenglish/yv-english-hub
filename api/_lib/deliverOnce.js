import { randomUUID } from 'node:crypto';

// Shared across deployments: the receipt and short lease prevent concurrent jobs
// from sending the same event twice. Partial success is not resent to all devices.
export async function deliverOnce({ db, receipt, prepare, sendPushes, appUrl, now = Date.now }) {
  const attemptId = randomUUID();
  const claimed = await db.runTransaction(async tx => {
    const previous = await tx.get(receipt);
    if (previous.data()?.sentAt) return { reason: 'already_sent' };
    if (previous.data()?.attemptId && now() - previous.data().attemptedAt < 120000) return { reason: 'sending' };
    const prepared = await prepare(tx);
    if (prepared.reason) return prepared;
    tx.set(receipt, { attemptedAt: now(), attemptId, sentAt: null });
    return prepared;
  });
  if (claimed.reason) return { sent: 0, reason: claimed.reason };
  const finish = async delivered => db.runTransaction(async tx => {
    const snapshot = await tx.get(receipt);
    if (snapshot.data()?.attemptId !== attemptId) return;
    tx.set(receipt, { ...snapshot.data(), attemptId: null, ...(delivered ? { sentAt: new Date(now()).toISOString() } : {}) });
  });
  try {
    const { message, tokens, ref } = claimed;
    const result = await sendPushes([{ ...message, tokens, ref, link: new URL(message.link, appUrl).href }]);
    await finish(result.sent > 0);
    return result;
  } catch (error) { await finish(false); throw error; }
}
