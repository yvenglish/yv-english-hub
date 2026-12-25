import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { build } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { chromium } from 'playwright';

const repo = resolve(import.meta.dirname, '../..');
const temp = await mkdtemp(join(tmpdir(), 'yv-pwa-'));
const errors = [];
let serving;
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  response.setHeader('Cache-Control', 'no-cache');
  if (path === '/fcm-test.js') { response.setHeader('Content-Type', 'application/javascript'); response.end("self.addEventListener('install', () => self.skipWaiting());"); return; }
  const file = path === '/' ? '/index.html' : path;
  try {
    response.setHeader('Content-Type', file.endsWith('.html') ? 'text/html' : 'application/javascript');
    response.end(await readFile(join(serving, file)));
  } catch { response.statusCode = 404; response.end('Not found'); }
});
let browser;
try {
  await writeFile(join(temp, 'index.html'), '<!doctype html><html><head></head><body><h1 id="version"></h1><textarea id="answer"></textarea><script type="module" src="/app.js"></script></body></html>');
  const makeBuild = async version => {
    await writeFile(join(temp, 'app.js'), `import { registerSW } from 'virtual:pwa-register';
import { startPwaUpdates } from ${JSON.stringify(join(repo, 'src/services/pwaUpdates.js'))};
sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') || 0) + 1));
document.querySelector('#version').textContent = ${JSON.stringify(version)};
window.testTime = 0;
const updates = startPwaUpdates({ now: () => window.testTime });
registerSW({ immediate: true, onRegisteredSW: (_url, r) => updates.registered(r), onNeedReload: () => { window.updateDetected = true; updates.requestReload(); } });`);
    const outDir = join(temp, version);
    await build({ root: temp, configFile: false, publicDir: false, logLevel: 'error', resolve: { alias: { 'workbox-window': join(repo, 'node_modules/workbox-window/build/workbox-window.prod.es5.mjs') } }, plugins: [VitePWA({ manifest: false, registerType: 'autoUpdate', workbox: { cleanupOutdatedCaches: true, skipWaiting: true, clientsClaim: true } })], build: { outDir, emptyOutDir: true } });
    return outDir;
  };
  serving = await makeBuild('version-one');
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--no-sandbox'] });
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  assert.equal(await page.locator('#version').innerText(), 'version-one');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('loads')), '1', 'First installation must not cause a second page load');
  await page.evaluate(async () => { localStorage.setItem('saved-user-setting', 'preserved'); await navigator.serviceWorker.register('/fcm-test.js', { scope: '/firebase-cloud-messaging-push-scope' }); });
  await page.locator('#answer').fill('My unfinished answer');
  await page.evaluate(() => document.querySelector('#answer').dataset.pwaBusy = 'true');
  serving = await makeBuild('version-two');
  await page.evaluate(() => { window.testTime = 60000; dispatchEvent(new Event('focus')); });
  await page.waitForFunction(() => window.updateDetected === true, { timeout: 20000 });
  assert.equal(await page.locator('#version').innerText(), 'version-one');
  assert.equal(await page.locator('#answer').inputValue(), 'My unfinished answer');
  await page.evaluate(() => { delete document.querySelector('#answer').dataset.pwaBusy; document.querySelector('#answer').blur(); dispatchEvent(new Event('focus')); });
  await page.waitForFunction(() => document.querySelector('#version')?.textContent === 'version-two', { timeout: 20000 });
  assert.equal(await page.evaluate(() => sessionStorage.getItem('loads')), '2');
  assert.equal(await page.evaluate(() => localStorage.getItem('saved-user-setting')), 'preserved');
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).some(r => r.scope.endsWith('/firebase-cloud-messaging-push-scope'))), true);
  await context.setOffline(true); await page.reload();
  assert.equal(await page.locator('#version').innerText(), 'version-two', 'Updated app must still open offline');
  await context.setOffline(false);
  assert.deepEqual(errors, []);
  console.log('PWA: real version-one → version-two update, draft protection, single reload, storage/push registration preservation and offline reopening passed.');
} finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); await rm(temp, { recursive: true, force: true }); }
