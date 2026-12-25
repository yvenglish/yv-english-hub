import assert from 'node:assert/strict';

export async function checkPwaLayout({ browser, base, errors }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'denied' });
  });
  await page.route('https://**', route => route.abort());
  try {
    await page.goto(base);
    await page.locator('.pwa-student-shell .student-content .home-content').waitFor();
    const geometry = () => page.evaluate(() => {
      const nav = document.querySelector('.mobile-bottom-nav');
      const rect = nav.getBoundingClientRect();
      const content = document.querySelector('.student-content');
      return { navTop: rect.top, navBottom: rect.bottom, contentBottom: content.getBoundingClientRect().bottom,
        navPosition: getComputedStyle(nav).position, scrollTop: content.scrollTop,
        pageHeight: document.documentElement.scrollHeight, viewportHeight: innerHeight, pageScroll: scrollY };
    });
    for (const viewport of [{ width: 390, height: 844 }, { width: 430, height: 932 }, { width: 390, height: 500 }, { width: 740, height: 390 }]) {
      await page.setViewportSize(viewport);
      const before = await geometry();
      assert.equal(before.navPosition, 'relative', 'Installed navigation must occupy its own row, outside scrolling content');
      assert.ok(Math.abs(before.navBottom - before.viewportHeight) < 2, 'Bar must meet the bottom edge');
      assert.ok(Math.abs(before.contentBottom - before.navTop) < 2, 'Content must stop above the navigation');
      assert.equal(before.pageHeight, before.viewportHeight, 'The document must not scroll in standalone mode');
      for (const top of [500, 1200, 0, 600]) {
        await page.locator('.student-content').evaluate((pane, top) => pane.scrollTo({ top, behavior: 'instant' }), top);
        const after = await geometry();
        assert.equal(after.navTop, before.navTop, 'Up/down scrolling must not displace the bar');
        assert.equal(after.pageScroll, 0);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.mobile-bottom-nav').getByText('Review', { exact: true }).tap();
    await page.waitForURL('**/review', { timeout: 5000, waitUntil: 'commit' });
    await page.locator('.review-heading').waitFor({ timeout: 5000 });
    assert.ok((await geometry()).scrollTop < 2, 'Tab changes must start at the top of the content pane');
    await page.locator('.mobile-bottom-nav').getByText('Home', { exact: true }).tap();
    await page.locator('.home-content').waitFor({ timeout: 5000 });
    const client = await context.newCDPSession(page);
    await page.locator('.student-content').evaluate(pane => pane.scrollTo({ top: 0, behavior: 'instant' }));
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 400 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: 150 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    assert.ok((await geometry()).scrollTop > 0, 'Touch gestures must still scroll the content');
    const before = await geometry();
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: before.navTop + 20 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y: before.navTop - 120 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal((await geometry()).navTop, before.navTop);
    await page.setViewportSize({ width: 1024, height: 844 });
    assert.equal(await page.locator('.mobile-bottom-nav').isVisible(), false);
    assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).overflowY), 'visible', 'Desktop scrolling remains on the document');
    console.log('PWA layout: dedicated content scroll, bottom tab row, touch scrolling, viewport resize, tab reset and desktop fallback passed.');
  } finally { await context.close(); }
}
