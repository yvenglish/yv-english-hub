import { createServer } from 'vite';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import react from '@vitejs/plugin-react';
import { checkTaskReviews } from './taskReviewsCheck.mjs';
import { checkPwaLayout } from './pwaLayoutCheck.mjs';
const root = resolve(import.meta.dirname, '../..');
const server = await createServer({ root, configFile: false, optimizeDeps: { entries: ['tests/ui/harness.html'] }, plugins: [react(), { name: 'isolated-harness', configureServer(server) { server.middlewares.use((req, _res, next) => { if (req.headers.accept?.includes('text/html')) req.url = '/tests/ui/harness.html'; next(); }); } }], resolve: { alias: [
  { find: /^firebase\/firestore$/, replacement: resolve(root, 'tests/ui/firestoreMock.js') },
  { find: /^(?:.*\/context\/|\.\/)AuthContext(?:\.jsx)?$/, replacement: resolve(root, 'tests/ui/authMock.jsx') },
  { find: /.*\/config\/firebase(?:\.js)?$/, replacement: resolve(root, 'tests/ui/configMock.js') }
] }, server: { host: '127.0.0.1', port: 4175 }, appType: 'spa' });
await server.listen();
const browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), headless: true, args: ['--no-sandbox'] });
const errors = [];
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Sao_Paulo' });
const page = await context.newPage();
await page.addInitScript(() => {
  Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' });
  Notification.requestPermission = async () => { window.notificationPermissionRequests = (window.notificationPermissionRequests || 0) + 1; return 'granted'; };
});
page.on('pageerror', err => errors.push(err.message));
await page.clock.install({ time: new Date('2026-12-24T22:30:00Z') });
await page.route('https://firestore.googleapis.com/**', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ documents: ['en', 'es'].map(language => ({ name: `articles/${language}`, fields: { title: { stringValue: `News fixture ${language}` }, language: { stringValue: language }, publishDate: { stringValue: '2026-12-24' } } })) }) }));
await page.route('https://**', route => route.request().url().includes('firestore.googleapis.com') ? route.fallback() : route.abort());
const base = 'http://127.0.0.1:4175';
const visible = async locator => { await locator.waitFor({ state: 'visible', timeout: 10000 }); assert.equal(await locator.isVisible(), true); };
if (process.argv.includes('--pwa-layout')) {
  try { await checkPwaLayout({ browser, base, errors }); assert.deepEqual(errors, []); }
  finally { await browser.close(); await server.close(); }
  process.exit(0);
}
try {
  await page.goto(base);
  await visible(page.getByRole('dialog', { name: 'Um lembrete para estudar?', exact: true }));
  assert.equal(await page.evaluate(() => window.notificationPermissionRequests || 0), 0, 'Native permission must only be requested after an explicit click');
  await page.screenshot({ path: '/tmp/hub-notification-modal.png' });
  await page.getByRole('button', { name: 'Ativar notificações', exact: true }).click();
  await visible(page.getByRole('alert').filter({ hasText: 'Não foi possível ativar as notificações.' }));
  assert.equal(await page.evaluate(() => window.notificationPermissionRequests), 1);
  await page.getByRole('button', { name: 'Agora não', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('yv_notification_prompt_seen_u1')), '1');
  await page.reload();
  await visible(page.getByText('Próxima aula', { exact: true }));
  assert.equal(await page.getByRole('dialog').count(), 0, 'Dismissed prompt must stay dismissed after reload');
  await visible(page.getByRole('link', { name: 'Entrar na aula', exact: true }));
  await visible(page.getByText('7 palavras para hoje', { exact: true }));
  assert.equal(await page.locator('[data-checklist-item="daily"]').getAttribute('data-completed'), 'false');
  assert.equal(await page.locator('[data-checklist-item="review"]').getAttribute('data-completed'), 'false');

  await page.screenshot({ path: '/tmp/hub-home-mobile.png', fullPage: true });
  await visible(page.getByText('News fixture en', { exact: true }));
  const gaps = await page.locator('.home-content').evaluate(main => [...main.children].filter(el => getComputedStyle(el).display !== 'none').slice(0, 6).map((el, i, blocks) => i ? Math.round(el.getBoundingClientRect().top - blocks[i - 1].getBoundingClientRect().bottom) : 0).slice(1));
  assert.deepEqual(gaps, [24, 24, 24, 40, 24], 'Home blocks should have consistent spacing, with extra room before news');
  assert.equal(await page.locator('.latest-lesson').evaluate(card => card.previousElementSibling.classList.contains('next-lesson')), true, 'Latest published week belongs immediately after the next lesson');
  await visible(page.locator('.latest-lesson').getByText('Aula 4', { exact: true }));
  await visible(page.locator('.latest-lesson').getByText('Tarefa enviada', { exact: true }));
  await page.locator('.latest-lesson').getByRole('button', { name: 'Ver aula e tarefa', exact: true }).click();
  await visible(page.getByRole('dialog', { name: 'Aula 4', exact: true }));
  await visible(page.getByRole('dialog').getByText('Material preservado', { exact: true }));
  await page.getByRole('button', { name: 'Fechar aula', exact: true }).click();
  await page.evaluate(() => window.mock.data.set('weeks/new-release', { studentId: 'u1', course: 'en', title: 'Semana publicada agora', description: 'Uma tarefa nova para uma aula antiga.', createdAt: '2026-12-01T12:00:00Z', lessonDate: '2026-12-01T12:00:00Z', publishedAt: '2026-12-24T22:29:00Z', task: { prompt: 'Write about today', type: 'text' } }));
  await page.locator('.mobile-bottom-nav').getByText('Review', { exact: true }).click();
  await page.locator('.mobile-bottom-nav').getByText('Home', { exact: true }).click();
  await visible(page.locator('.latest-lesson').getByText('Semana publicada agora', { exact: true }));
  await visible(page.locator('.latest-lesson').getByText('Tarefa para praticar', { exact: true }));
  await page.evaluate(() => window.mock.data.delete('weeks/new-release'));
  assert.deepEqual(await page.locator('.mobile-bottom-nav .mobile-tab').allTextContents(), ['Home', 'Review', 'Games', 'Library', 'Progress']);
  assert.equal(await page.locator('.home-news-shortcut .feature-card').count(), 1);
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Review', exact: true }).click();
  await visible(page.getByText('Dinner plans', { exact: true }));
  await page.evaluate(() => { const a = window.mock.data.get('daily_assignments/a1'); a.status = 'completed'; a.completedAt = '2026-12-24T22:00:00Z'; });
  await page.locator('.mobile-bottom-nav').getByText('Home', { exact: true }).click();
  await visible(page.locator('[data-checklist-item="daily"]').getByText('Concluído', { exact: true }));
  assert.equal(await page.locator('[data-checklist-item="daily"]').getAttribute('data-completed'), 'true');
  await page.evaluate(() => { const a = window.mock.data.get('daily_assignments/a1'); a.status = 'pending'; delete a.completedAt; });
  await page.locator('[data-checklist-item="daily"]').click();
  await visible(page.getByText('Dinner plans', { exact: true }));

  const cardToDailyGap = await page.evaluate(() => document.querySelector('.review-daily-panel').getBoundingClientRect().top - document.querySelector('.review-vocabulary').getBoundingClientRect().bottom);
  assert.ok(cardToDailyGap < 50, 'Daily should follow the vocabulary review without a viewport-sized gap');
  assert.equal(await page.getByText('Meu deck', { exact: true }).count(), 0);
  await page.screenshot({ path: '/tmp/hub-review-mobile.png', fullPage: true });
  await visible(page.getByText('Outras tarefas pendentes', { exact: true }));
  assert.equal(await page.locator('.weeks-grid .week-card').count(), 3);
  assert.equal(await page.locator('.weeks-grid').getByText('Tarefa pendente', { exact: true }).count(), 2);
  await page.locator('.mobile-bottom-nav').getByText('Games', { exact: true }).click();
  await visible(page.getByText('Meu deck', { exact: true }));
  assert.equal(await page.locator('.review-hero').count(), 0);
  await page.locator('.mobile-bottom-nav').getByText('Progress', { exact: true }).click();
  await visible(page.getByText('Conquistas', { exact: true }));
  await page.getByRole('button', { name: 'Alterar meta', exact: true }).click();
  await page.getByRole('group', { name: 'Escolher meta', exact: true }).getByRole('button', { name: '14 dias', exact: true }).click();
  await page.getByRole('button', { name: 'Salvar meta', exact: true }).click();
  await visible(page.getByText('Meta atualizada.', { exact: true }));
  assert.equal(await page.getByRole('progressbar', { name: 'Avanço da meta', exact: true }).getAttribute('aria-valuetext'), '2 dias / 14 dias');
  await page.getByRole('button', { name: 'Alterar meta', exact: true }).click();
  await page.getByRole('group', { name: 'Escolher meta', exact: true }).getByRole('button', { name: '7 dias', exact: true }).click();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  assert.equal(await page.getByRole('progressbar', { name: 'Avanço da meta', exact: true }).getAttribute('aria-valuetext'), '2 dias / 14 dias');
  await page.locator('.progress-details').screenshot({ path: '/tmp/hub-progress-goals.png' });

  await page.getByRole('button', { name: /8 palavras estudadas/ }).click();
  await visible(page.getByRole('dialog', { name: 'Palavras estudadas', exact: true }));
  assert.equal(await page.locator('.progress-words-list li').count(), 8);
  assert.equal(await page.getByRole('dialog').getByText('casa', { exact: true }).count(), 0);
  await page.getByRole('searchbox', { name: 'Buscar palavra ou tradução', exact: true }).fill('palavra 2');
  assert.equal(await page.locator('.progress-words-list li').count(), 1);
  await visible(page.getByRole('dialog').getByText('word 2', { exact: true }));
  await page.getByRole('searchbox').fill('no-result');
  await visible(page.getByText('Nenhuma palavra encontrada.', { exact: true }));
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  await page.getByRole('button', { name: /3 palavras consolidadas/ }).click();
  await visible(page.getByRole('dialog', { name: 'Palavras consolidadas', exact: true }));
  assert.equal(await page.locator('.progress-words-list li').count(), 3);
  await page.screenshot({ path: '/tmp/hub-progress-words.png' });
  await page.getByRole('button', { name: 'Fechar lista', exact: true }).click();

  await page.getByRole('button', { name: 'Minha Conta', exact: true }).click();
  await visible(page.getByRole('dialog'));
  await page.getByRole('dialog').getByRole('button', { name: 'ES', exact: true }).click();
  assert.deepEqual(await page.locator('.mobile-bottom-nav .mobile-tab').allTextContents(), ['Inicio', 'Repaso', 'Juegos', 'Biblioteca', 'Progreso']);
  await visible(page.getByRole('button', { name: 'Cambiar meta', exact: true }));
  assert.equal(await page.getByRole('dialog').count(), 0, 'Course changes must not repeat the notification prompt');
  await page.getByRole('button', { name: 'Cambiar meta', exact: true }).click();
  await visible(page.getByRole('button', { name: 'Guardar meta', exact: true }));
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();

  await page.getByRole('button', { name: /1 palabras estudiadas/ }).click();
  await visible(page.getByRole('dialog', { name: 'Palabras estudiadas', exact: true }));
  assert.equal(await page.locator('.progress-words-list li').count(), 1);
  assert.equal(await page.getByRole('dialog').getByText('word 2', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Cerrar lista', exact: true }).click();

  await page.locator('.mobile-bottom-nav').getByText('Inicio', { exact: true }).click();
  await visible(page.getByText('El Tiempo de Fluencia', { exact: true }));
  await visible(page.getByText('Noticias a tu nivel', { exact: true }));
  await visible(page.locator('.latest-lesson').getByText('Última clase publicada', { exact: true }));
  await visible(page.locator('.latest-lesson').getByText('Pronombres', { exact: true }));
  await visible(page.getByText('Próxima clase', { exact: true }));
  await visible(page.locator('[data-checklist-item="review"]').getByText('Al día', { exact: true }));
  assert.equal(await page.locator('[data-checklist-item="review"]').getAttribute('data-completed'), 'true');

  await visible(page.getByRole('link', { name: 'Entrar en clase', exact: true }));
  await visible(page.getByText('Horario', { exact: true }));
  await visible(page.getByText('Duración', { exact: true }));

  await page.getByRole('button', { name: 'Mi cuenta', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  for (const width of [320, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    assert.equal(overflow, false, `Horizontal overflow at ${width}px`);
    assert.equal(await page.locator('.mobile-bottom-nav').isVisible(), width <= 768);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/review?week=wes&course=es`);
  await visible(page.getByRole('dialog', { name: 'Pronombres', exact: true }));
  await page.getByRole('button', { name: 'Cerrar clase', exact: true }).click();
  assert.equal(await page.getByRole('dialog').count(), 0, 'Closing a notification-linked task must not reopen it');
  await page.goto(`${base}/review?notice=daily&course=es`);
  await visible(page.locator('.mobile-bottom-nav').getByText('Repaso', { exact: true }));
  await page.getByRole('button', { name: 'Mi cuenta', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'EN', exact: true }).click();
  assert.equal(await page.locator('.mobile-bottom-nav .mobile-tab').first().textContent(), 'Home', 'Consumed notification links must not lock the language selector');
  await page.goto(`${base}/admin-check`);
  await visible(page.getByText('Registros pendentes (1)', { exact: true }));
  await page.locator('.agenda-pending').getByRole('button', { name: 'Registrar aula', exact: true }).click();
  await page.screenshot({ path: '/tmp/hub-quick-record.png', fullPage: true });
  await page.getByLabel('Tema da aula', { exact: true }).fill('Delivery and orders');
  await page.getByLabel('O que vimos na aula', { exact: true }).fill('Praticamos pedidos e problemas no delivery.');
  await page.getByLabel('Vocabulário e estruturas', { exact: true }).fill('missing, wrong order');
  await page.getByLabel('Tarefa (opcional)', { exact: true }).fill('Write about a delivery problem.');
  await page.evaluate(() => { window.mock.failNextCommit = true; });
  await page.getByRole('button', { name: 'Salvar no histórico', exact: true }).click();
  await visible(page.getByText('Falha simulada de conexão', { exact: true }).last());
  assert.equal(await page.evaluate(() => window.mock.data.has('lesson_occurrences/s1_2026-12-22')), false);
  assert.equal(await page.evaluate(() => window.mock.data.get('weeks/w1').title), 'Aula 1');
  assert.equal(await page.evaluate(() => window.mock.data.get('weeks/w1').taskNotificationPending), undefined, 'A failed save must not queue a notification');
  await page.getByRole('button', { name: 'Salvar no histórico', exact: true }).click();
  await visible(page.getByText('Registros pendentes (0)', { exact: true }));
  assert.equal(await page.evaluate(() => window.mock.data.get('weeks/w1').title), 'Delivery and orders');
  assert.equal(await page.evaluate(() => window.mock.data.get('weeks/w1').links.length), 1);
  assert.equal(await page.evaluate(() => window.mock.data.get('weeks/w1').taskNotificationPending), true);
  assert.ok(await page.evaluate(() => window.mock.data.get('lesson_occurrences/s1_2026-12-22').recordedAt));
  await page.getByRole('button', { name: 'Editar / remarcar', exact: true }).nth(1).click();
  await page.getByLabel('Data', { exact: true }).fill('2026-12-25');
  await page.getByLabel('Horário de início', { exact: true }).fill('20:00');
  assert.equal(await page.getByLabel('Duração em minutos').isDisabled(), true);
  await page.getByRole('button', { name: 'Salvar agenda', exact: true }).click();
  assert.equal(await page.evaluate(() => window.mock.data.get('lesson_occurrences/s1_2026-12-24').start), '2026-12-25T23:00:00Z');
  assert.equal(await page.evaluate(() => window.mock.data.get('lesson_series/s1').rules[0].time), '19:00');
  await page.getByRole('button', { name: '+ Agendar aula', exact: true }).click();
  await page.getByLabel('Aluno', { exact: true }).last().selectOption('u2');
  assert.equal(await page.getByLabel('Duração em minutos').isDisabled(), false);
  await page.getByLabel('Duração em minutos').fill('90');
  await page.getByRole('button', { name: 'Salvar agenda', exact: true }).click();
  assert.ok(await page.evaluate(() => [...window.mock.data].some(([k, v]) => k.startsWith('lesson_series/') && v.studentId === 'u2' && v.rules[0].durationMinutes === 90)));
  await page.getByRole('button', { name: 'Cadastrar recesso', exact: true }).click();
  await page.getByLabel('De', { exact: true }).fill('2026-12-29');
  await page.getByLabel('Até', { exact: true }).fill('2026-12-31');
  await page.getByLabel('Nome', { exact: true }).fill('Fim de ano');
  await page.getByRole('button', { name: 'Salvar recesso', exact: true }).click();
  await visible(page.getByText('America/Sao_Paulo · Recesso: Fim de ano', { exact: true }).first());
  await page.getByRole('button', { name: 'Remover recesso', exact: true }).click();
  await visible(page.getByText('America/Sao_Paulo · Agendada', { exact: true }).first());
  const secondLesson = page.locator('.agenda-row').filter({ hasText: '25 de dez. de 2026' });
  page.once('dialog', dialog => dialog.accept());
  await secondLesson.getByRole('button', { name: 'Desmarcar', exact: true }).click();
  await visible(page.getByText('America/Sao_Paulo · Cancelada', { exact: true }));
  await secondLesson.getByRole('button', { name: 'Voltar ao horário habitual', exact: true }).click();
  assert.equal(await page.evaluate(() => window.mock.data.get('lesson_occurrences/s1_2026-12-24').status), 'scheduled');
  await page.getByRole('link', { name: 'Histórico do aluno', exact: true }).click();
  await visible(page.getByRole('heading', { name: /Histórico|Historial/ }).first());
  await visible(page.getByText('Delivery and orders', { exact: true }));
  assert.equal(await page.getByText('Aula 1', { exact: true }).count(), 0);
  await checkTaskReviews({ page, base, visible });
  for (const permission of ['default', 'denied', 'granted']) {
    const freshContext = await browser.newContext({ viewport: { width: 320, height: 740 } });
    const fresh = await freshContext.newPage();
    fresh.on('pageerror', err => errors.push(err.message));
    await fresh.addInitScript(permission => {
      window.testInitialCourse = 'es';
      Object.defineProperty(Notification, 'permission', { configurable: true, get: () => permission });
    }, permission);
    await fresh.route('https://**', route => route.abort());
    await fresh.goto(base);
    await visible(fresh.locator('[data-checklist-item="daily"]'));
    if (permission === 'default') {
      await visible(fresh.getByRole('dialog', { name: '¿Un recordatorio para estudiar?', exact: true }));
      await visible(fresh.getByRole('button', { name: 'Activar notificaciones', exact: true }));
      assert.equal(await fresh.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await fresh.keyboard.press('Escape');
      assert.equal(await fresh.getByRole('dialog').count(), 0);
      await fresh.reload();
      await visible(fresh.locator('[data-checklist-item="daily"]'));
    }
    assert.equal(await fresh.getByRole('dialog').count(), 0, `No repeated or unnecessary prompt for ${permission} permission`);
    await freshContext.close();
  }
  await checkPwaLayout({ browser, base, errors });
  assert.deepEqual(errors, []);
  console.log('UI: corrected tasks, live badges, seen revisions, EN/ES links, admin push retry, first-entry modal, navigation, 320–1440px and lesson agenda passed.');
} catch (err) { console.error('Page errors:', errors); console.error('Overflow:', await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => [e.tagName, e.className, Math.round(e.getBoundingClientRect().right)]).slice(0, 25))); console.error((await page.locator('body').innerText()).slice(0, 3500)); throw err; } finally { await browser.close(); await server.close(); }
