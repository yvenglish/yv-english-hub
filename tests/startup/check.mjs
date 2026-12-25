import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '../..');
const server = await createServer({ root, configFile: false, optimizeDeps: { entries: ['tests/startup/harness.jsx'] }, plugins: [react(), {
  name: 'real-startup-harness',
  transformIndexHtml: { order: 'pre', handler: html => html.replace('/src/main.jsx', '/tests/startup/harness.jsx') }
}], resolve: { alias: [
  { find: /^firebase\/auth$/, replacement: resolve(root, 'tests/startup/authMock.js') },
  { find: /^firebase\/firestore$/, replacement: resolve(root, 'tests/startup/firestoreMock.js') },
  { find: /.*\/config\/firebase(?:\.js)?$/, replacement: resolve(root, 'tests/startup/configMock.js') }
] }, server: { host: '127.0.0.1', port: 0 } });
await server.listen();
const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
const base = server.resolvedUrls.local[0];
const errors = [];
const open = async (options = {}, course = 'en') => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ options, course }) => {
    localStorage.setItem('yv_course', course);
    window.startup = { user: { uid: 'u1' }, profile: { name: 'Yasmin', role: 'student', active: true, courses: ['en', 'es'], xpWelcome: {}, currentStreak: 3, lastStreakDate: '2020-01-01' },
      pendingReads: [], reads: 0, signOuts: 0, loginWrites: 0, transactions: 0, ...options };
    window.alert = () => {};
  }, { options, course });
  // Font server may stall: it must not block either the loader or the session.
  await page.route('https://fonts.googleapis.com/**', () => {});
  await page.clock.install();
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  return { page, context };
};
const visible = locator => locator.waitFor({ state: 'visible', timeout: 5000 });
try {
  let { page, context } = await open({ holdProfile: true, holdMaintenance: true });
  await visible(page.locator('.app-loading').getByRole('status').filter({ hasText: 'Abrindo seu espaço' }));
  assert.equal(await page.locator('#root').evaluate(el => el.children.length > 0), true);
  assert.equal(await page.locator('html').getAttribute('class'), 'dark');
  assert.equal(await page.getByRole('heading').count(), 0, 'No private route before validation');
  await page.clock.fastForward(8500);
  await visible(page.getByRole('button', { name: 'Tentar novamente' }));
  await page.evaluate(() => { window.startup.holdProfile = false; window.startup.pendingReads.splice(0).forEach(fn => fn()); });
  await visible(page.getByRole('heading', { name: 'Ready: Yasmin' }));
  assert.equal(await page.evaluate(() => window.startup.loginWrites > 0 && window.startup.transactions > 0), true);
  assert.equal(await page.locator('.app-loading').count(), 0, 'Pending writes must not block startup');
  await context.close();

  ({ page, context } = await open({ failMaintenance: true }));
  await visible(page.getByRole('heading', { name: 'Ready: Yasmin' }));
  assert.equal(await page.evaluate(() => window.startup.signOuts), 0, 'Maintenance failure must not sign out');
  await context.close();

  ({ page, context } = await open({ failProfile: true }, 'es'));
  await visible(page.getByRole('status').filter({ hasText: 'No pudimos abrir tu espacio.' }));
  assert.equal(await page.evaluate(() => window.startup.signOuts), 0, 'Transient read failure preserves login');
  await page.evaluate(() => { window.startup.failProfile = false; });
  await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
  await visible(page.getByRole('heading', { name: 'Ready: Yasmin' }));
  await context.close();

  for (const profile of [null, { role: 'student', active: false }]) {
    ({ page, context } = await open({ profile }));
    await visible(page.getByRole('heading', { name: 'Login', exact: true }));
    assert.ok(await page.evaluate(() => window.startup.signOuts > 0));
    await context.close();
  }

  ({ page, context } = await open({ holdProfile: true }));
  await visible(page.getByRole('status').filter({ hasText: 'Abrindo seu espaço' }));
  await page.evaluate(() => window.startup.emitUser(null));
  await visible(page.getByRole('heading', { name: 'Login', exact: true }));
  await page.evaluate(() => window.startup.pendingReads.splice(0).forEach(fn => fn()));
  await page.waitForTimeout(100);
  assert.equal(await page.getByRole('heading').innerText(), 'Login', 'Stale profile must not restore a signed-out session');
  await context.close();
  assert.deepEqual(errors, []);
  console.log('Startup: visible during delayed profile/font requests, pending/failed maintenance, retry without logout, EN/ES, invalid accounts and stale auth callbacks passed.');
} finally { await browser.close(); await server.close(); }
