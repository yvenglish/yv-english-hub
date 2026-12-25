import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForActiveWorker } from '../src/services/serviceWorkerReady.js';

class Worker extends EventTarget {
  constructor(state = 'installing') { super(); this.state = state; }
  change(state) { this.state = state; this.dispatchEvent(new Event('statechange')); }
}
class Registration extends EventTarget {
  constructor(worker) { super(); this.installing = worker; this.active = null; this.waiting = null; }
  activate(worker) { this.installing = null; this.waiting = null; this.active = worker; worker.change('activated'); }
}

test('already activated notification worker resolves immediately', async () => {
  const registration = new Registration();
  registration.active = new Worker('activated');
  assert.equal(await waitForActiveWorker(registration), registration);
});

test('new installation waits through installed and activating before resolving', async () => {
  const worker = new Worker();
  const registration = new Registration(worker);
  let resolved = false;
  const ready = waitForActiveWorker(registration).then(result => { resolved = true; return result; });
  worker.change('installed');
  registration.installing = null; registration.waiting = worker;
  worker.change('activating');
  await Promise.resolve();
  assert.equal(resolved, false);
  registration.activate(worker);
  assert.equal(await ready, registration);
});

test('active registration still waits if its worker is activating', async () => {
  const registration = new Registration();
  registration.active = new Worker('activating');
  let resolved = false;
  const ready = waitForActiveWorker(registration).then(() => { resolved = true; });
  await Promise.resolve();
  assert.equal(resolved, false);
  registration.active.change('activated');
  await ready;
  assert.equal(resolved, true);
});

test('updatefound attaches the new worker when registration initially has none', async () => {
  const registration = new Registration();
  const ready = waitForActiveWorker(registration);
  const worker = new Worker();
  registration.installing = worker;
  registration.dispatchEvent(new Event('updatefound'));
  registration.activate(worker);
  assert.equal(await ready, registration);
});

test('failed worker installation rejects instead of attempting subscription', async () => {
  const worker = new Worker();
  const registration = new Registration(worker);
  const ready = waitForActiveWorker(registration);
  worker.change('redundant');
  await assert.rejects(ready, /não conseguiu ser ativado/);
});

test('stalled worker registration times out and removes its listeners', async () => {
  const worker = new Worker();
  const registration = new Registration(worker);
  const removed = [];
  for (const target of [worker, registration]) {
    const original = target.removeEventListener.bind(target);
    target.removeEventListener = (...args) => { removed.push(args[0]); original(...args); };
  }
  await assert.rejects(waitForActiveWorker(registration, 5), /demorou para ativar/);
  assert.deepEqual(removed.sort(), ['statechange', 'updatefound']);
});

test('successful activation removes listeners from replaced workers too', async () => {
  const first = new Worker();
  const second = new Worker();
  const registration = new Registration(first);
  let cleaned = false;
  first.removeEventListener = () => { cleaned = true; };
  const ready = waitForActiveWorker(registration);
  registration.installing = second;
  registration.dispatchEvent(new Event('updatefound'));
  first.change('redundant');
  registration.activate(second);
  await ready;
  assert.equal(cleaned, true);
});
