import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { pushDestination } from '../api/_lib/pushDestination.js';

const script = await readFile(new URL('../public/firebase-messaging-sw.js', import.meta.url), 'utf8');
async function click(data, windows = []) {
  let handler, pending, importedAfterHandler = false;
  const opened = [];
  vm.runInNewContext(script, { URL, console: { log() {} },
    self: { location: { origin: 'https://hub.example' }, addEventListener: (event, fn) => { if (event === 'notificationclick') handler = fn; } },
    importScripts: () => { importedAfterHandler = Boolean(handler); },
    firebase: { initializeApp() {}, messaging: () => ({ onBackgroundMessage() {} }) },
    clients: { matchAll: async () => windows, openWindow: async url => opened.push(url) }
  });
  handler({ notification: { data, close() {} }, stopImmediatePropagation() {}, waitUntil: p => { pending = p; } });
  await pending;
  return { opened, importedAfterHandler };
}
test('background FCM correction click opens its task and installs the handler before Firebase', async () => {
  const result = await click({ FCM_MSG: { data: { link: 'https://hub.example/progress?review=w1&course=es' } } });
  assert.deepEqual(result.opened, ['https://hub.example/progress?review=w1&course=es']);
  assert.equal(result.importedAfterHandler, true);
});
test('foreground notification click navigates an existing app tab to the correction', async () => {
  const calls = [];
  const result = await click({ link: '/progress?review=w1&course=en' }, [{ url: 'https://hub.example/', focus() {}, navigate: async url => { calls.push(url); return { focus: async () => calls.push('focus') }; } }]);
  assert.deepEqual(calls, ['https://hub.example/progress?review=w1&course=en', 'focus']); assert.deepEqual(result.opened, []);
});
test('external and invalid click destinations return to the app', async () => {
  assert.deepEqual((await click({ link: 'https://external.example/' })).opened, ['https://hub.example/']);
  assert.deepEqual((await click({ link: 'javascript:alert(1)' })).opened, ['https://hub.example/']);
});
test('a scheduler on the other Hub origin opens the task inside this installed app', async () => {
  const destination = pushDestination('https://yv-english-hub-ten.vercel.app/review?week=w1&course=es', 'https://yv-english-hub-ten.vercel.app');
  assert.equal(destination.local, '/review?week=w1&course=es');
  assert.deepEqual((await click({ FCM_MSG: { data: { link: destination.local } } })).opened, ['https://hub.example/review?week=w1&course=es']);
  assert.equal(pushDestination('javascript:alert(1)', 'https://hub.example').local, '/');
});
