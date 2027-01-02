// Run against a production build with Playwright. Pass a URL and optionally a screenshot directory.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const [url = 'http://127.0.0.1:4173/', shots] = process.argv.slice(2);

async function check() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    if (shots) mkdirSync(shots, { recursive: true });
    const page = await browser.newPage();
    const failures = [];
    page.on('pageerror', e => failures.push(e.message));
    await page.goto(url);
    await page.locator('.entry__guest button').waitFor();
    const bytes = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(r => r.name.endsWith('.js')).reduce((sum, r) => sum + r.decodedBodySize, 0));
    console.log('Initial JavaScript bytes', bytes);
    if (bytes > 1500000) failures.push('Initial scripts exceed 1500 kB before driver selection');
    for (const [width, height] of [[1100,620], [1280,720], [390,844], [360,740], [844,390], [667,375], [568,320], [320,568]]) {
      await page.setViewportSize({ width, height });
      for (const mode of ['login', 'signup']) {
        assert.equal(await page.locator('input[type=password]').getAttribute('autocomplete'),
          mode === 'signup' ? 'new-password' : 'current-password');
        await page.mouse.move(0, 0);
        await page.evaluate(async () => { await document.fonts.ready; });
        const clipped = await page.locator('.entry').evaluate(root => {
          root.scrollTop = 0;
          return Array.from(root.querySelectorAll('h1, label, input, p, button')).filter(el => {
            const b = el.getBoundingClientRect();
            return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight;
          }).map(el => el.textContent || el.placeholder);
        });
        const name = mode + '-' + width + 'x' + height;
        if (shots) await page.screenshot({ path: shots + '/' + name + '.png' });
        if (clipped.length) failures.push(name + ' ' + clipped.join(', '));
        await page.locator('.entry__body > button').click();
      }
    }
    // A failed deferred import must offer a way back, with no blank canvas.
    const gameChunk = '**/game-*.js';
    await page.route(gameChunk, route => route.abort());
    await page.locator('.entry__guest button').click();
    await page.locator('.boot-fail button').waitFor({ timeout: 5000 });
    await page.unroute(gameChunk);
    await page.locator('.boot-fail button').click();
    await page.locator('.entry__guest button').waitFor();
    await page.locator('.entry__guest button').click();
    await page.waitForFunction(() => !!window.__game && !document.getElementById('boot'));
    assert.deepEqual(failures, []);
    console.log('Login, signup and retry checks passed');
  } finally { await browser.close(); }
}
check().catch(e => { console.error(e); process.exitCode = 1; });
