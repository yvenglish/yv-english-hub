import test from 'node:test';
import assert from 'node:assert/strict';
import { startPwaUpdates } from '../src/services/pwaUpdates.js';

function fixture() {
  let time = 0, checks = 0, reloads = 0, busy = false, editing = false, playing = false;
  const timers = new Map(); let timerId = 0;
  const win = new EventTarget();
  win.setInterval = fn => { timers.set(++timerId, fn); return timerId; };
  win.setTimeout = win.setInterval;
  win.clearInterval = id => timers.delete(id); win.clearTimeout = win.clearInterval;
  const doc = new EventTarget(); doc.visibilityState = 'visible';
  doc.querySelector = () => busy ? {} : null;
  doc.querySelectorAll = () => playing ? [{ paused: false, ended: false }] : [];
  doc.activeElement = { matches: () => editing };
  const nav = { onLine: true };
  const registration = { update: async () => { checks++; }, installing: null };
  const updates = startPwaUpdates({ win, doc, nav, now: () => time, reload: () => { reloads++; } });
  return { win, doc, nav, registration, updates, timers, counts: () => ({ checks, reloads }), advance: ms => { time += ms; }, busy: value => { busy = value; }, edit: value => { editing = value; }, playing: value => { playing = value; } };
}
test('checks the registered PWA on startup and returning to the foreground, with throttling', async () => {
  const f = fixture(); f.updates.registered(f.registration); await Promise.resolve();
  assert.equal(f.counts().checks, 1);
  f.win.dispatchEvent(new Event('focus')); assert.equal(f.counts().checks, 1);
  f.advance(30000); f.doc.dispatchEvent(new Event('visibilitychange')); await Promise.resolve();
  assert.equal(f.counts().checks, 2); assert.equal(f.counts().reloads, 0);
  f.updates.dispose();
});
test('offline, hidden and installing states do not start an update request', async () => {
  const f = fixture(); f.nav.onLine = false; f.updates.registered(f.registration);
  assert.equal(await f.updates.check(), false);
  f.nav.onLine = true; f.doc.visibilityState = 'hidden'; assert.equal(await f.updates.check(), false);
  f.doc.visibilityState = 'visible'; f.registration.installing = {}; assert.equal(await f.updates.check(), false);
  assert.equal(f.counts().checks, 0); f.updates.dispose();
});
test('transient failures are contained and can be retried when online again', async () => {
  const f = fixture(); f.registration.update = async () => { throw new Error('offline'); };
  f.updates.registered(f.registration); await Promise.resolve();
  f.advance(30000); f.registration.update = async () => {};
  assert.equal(await f.updates.check(), true); assert.equal(f.counts().reloads, 0); f.updates.dispose();
});
test('concurrent resume events share the active update request', async () => {
  const f = fixture(); let release; let count = 0;
  f.registration.update = () => { count++; return new Promise(resolve => { release = resolve; }); };
  f.updates.registered(f.registration); f.advance(60000); f.win.dispatchEvent(new Event('focus')); f.win.dispatchEvent(new Event('online'));
  assert.equal(count, 1); release(); await Promise.resolve(); f.updates.dispose();
});
test('first registration does not reload; a new version reloads at most once', () => {
  const f = fixture(); f.updates.registered(f.registration); assert.equal(f.counts().reloads, 0);
  f.updates.requestReload(); f.updates.requestReload(); f.win.dispatchEvent(new Event('focus'));
  assert.equal(f.counts().reloads, 1); f.updates.dispose();
});
test('draft answers and recording defer reload until the activity is finished', () => {
  const f = fixture(); f.busy(true); f.updates.requestReload(); assert.equal(f.counts().reloads, 0);
  f.busy(false); f.win.dispatchEvent(new Event('focus')); assert.equal(f.counts().reloads, 1); f.updates.dispose();
});
test('focused fields, playing media and hidden apps defer reload', () => {
  const f = fixture(); f.edit(true); f.updates.requestReload(); assert.equal(f.counts().reloads, 0);
  f.edit(false); f.playing(true); f.win.dispatchEvent(new Event('focus')); assert.equal(f.counts().reloads, 0);
  f.playing(false); f.doc.visibilityState = 'hidden'; f.win.dispatchEvent(new Event('focus')); assert.equal(f.counts().reloads, 0);
  f.doc.visibilityState = 'visible'; f.doc.dispatchEvent(new Event('visibilitychange')); assert.equal(f.counts().reloads, 1); f.updates.dispose();
});
test('disposing clears timers and listeners without touching storage or other workers', async () => {
  const f = fixture(); f.updates.registered(f.registration); await Promise.resolve(); f.updates.dispose();
  assert.equal(f.timers.size, 0); f.advance(60000); f.win.dispatchEvent(new Event('focus'));
  f.updates.requestReload(); assert.deepEqual(f.counts(), { checks: 1, reloads: 0 });
});
