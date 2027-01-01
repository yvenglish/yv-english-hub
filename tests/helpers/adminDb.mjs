// Serialized transactions model Firestore's retry/lease behavior, including merge
// writes. This store is only used by tests and never connects to Firebase.
export function adminFixture(initial, instant) {
  const data = new Map(Object.entries(structuredClone(initial)));
  const reference = path => ({ path, id: path.split('/').at(-1), get: async () => snapshot(path), set: async (value, options) => write(path, value, options) });
  const snapshot = path => ({ id: path.split('/').at(-1), ref: reference(path), exists: data.has(path), data: () => structuredClone(data.get(path)) });
  const write = (path, value, options) => data.set(path, options?.merge ? { ...data.get(path), ...structuredClone(value) } : structuredClone(value));
  const query = (path, filters = []) => ({ path, query: true, doc: id => reference(`${path}/${id}`), where: (key, op, value) => query(path, [...filters, { key, op, value }]), get: async () => ({ docs: [...data].filter(([key, value]) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/') && filters.every(f => f.op === '==' ? value[f.key] === f.value : f.op === '>=' ? value[f.key] >= f.value : value[f.key] <= f.value)).map(([key]) => snapshot(key)) }) });
  let queue = Promise.resolve(), time = instant;
  const db = { collection: path => query(path), runTransaction: callback => {
    const job = queue.then(async () => {
      const writes = [];
      const result = await callback({ get: ref => ref.query ? ref.get() : Promise.resolve(snapshot(ref.path)), set: (ref, value, options) => writes.push([ref.path, value, options]) });
      writes.forEach(args => write(...args)); return result;
    });
    queue = job.catch(() => {}); return job;
  } };
  const calls = [];
  const options = { db, now: () => time, appUrl: 'https://hub.example', userTokens: user => [...new Set(user.fcmTokens || [])], sendPushes: async targets => { calls.push(targets); return { sent: targets.reduce((n, target) => n + target.tokens.length, 0), failed: 0 }; } };
  return { db, data, calls, options, setTime: value => { time = value; } };
}
