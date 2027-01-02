// Run against a production build with Playwright. Pass a URL and optionally a screenshot directory.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const [url = 'http://127.0.0.1:4173/', shots] = process.argv.slice(2);

const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('flash-one/settings')));
/** What kind of machine is this? Asked once, also of those who have played before; fits every screen; the answer counts. */
async function machine(browser) {
  const failures = [], start = async (settings, query = '') => {
    const page = await (await browser.newContext({ viewport: { width: 1180, height: 820 } })).newPage(); page.on('pageerror', e => failures.push(e.message));
    // the real game, but nothing is really drawn: that takes minutes without a graphics card
    await page.addInitScript(() => { for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[f] = () => {}; });
    await page.goto(url + 'favicon.svg'); if (settings) await page.evaluate(s => localStorage.setItem('flash-one/settings', JSON.stringify(s)), settings);
    await page.goto(url + query); await page.locator('.entry__guest button').click(); return page;
  };
  const game = (page) => page.waitForFunction(() => window.__game && { ...window.__game.settings, tier: window.__game.engine.tier }, null, { timeout: 60000 }).then(h => h.jsonValue());
  // somebody who has picked the quality by hand
  const old = await start({ quality: 'ultra', fov: 82 }); await old.locator('.entry [data-spec]').first().waitFor();
  assert.ok(await old.locator('.entry .best').evaluate(e => e === document.activeElement));
  await old.mouse.down(); await old.mouse.up(); // a second, hasty press where the guest button was is no answer
  assert.deepEqual(await old.locator('.entry [data-spec]').evaluateAll(l => l.map(e => e.dataset.spec)), ['high', 'medium', 'low', 'keep']);
  assert.equal(await old.locator('.entry [data-spec].best').count(), 1);
  for (const [width, height] of [[1180,820], [1100,620], [1280,720], [390,844], [360,740], [844,390], [667,375], [568,320], [320,568]]) {
    await old.setViewportSize({ width, height }); await old.evaluate(async () => { await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); });
    const clipped = await old.locator('.entry').evaluate(root => { root.scrollTop = 0; const all = Array.from(root.querySelectorAll('h1, p, button')), box = all.map(e => e.getBoundingClientRect());
      return all.filter((_, i) => { const b = box[i]; return b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight || box.some((c, j) => j !== i && b.left < c.right - 1 && c.left < b.right - 1 && b.top < c.bottom - 1 && c.top < b.bottom - 1); }).map(e => e.textContent); });
    if (shots) await old.screenshot({ path: `${shots}/machine-${width}x${height}.png` });
    if (clipped.length) failures.push(`machine-${width}x${height} ` + clipped.join(', '));
  }
  await old.locator('.entry [data-spec="keep"]').click(); let s = await game(old);
  assert.equal(s.quality, 'ultra'); assert.equal(s.tier, 'ultra'); assert.equal(s.fov, 82); assert.deepEqual(await saved(old), { quality: 'ultra', fov: 82, spec: 'high' });
  await old.goto(url); await old.locator('.entry__guest button').click(); await game(old); // not again
  // the same, but for a lighter race; and somebody new, on keys
  const [lighter, fresh, link] = await Promise.all([start({ quality: 'ultra', fov: 82 }), start(null), start(null, '?q=medium')]);
  await lighter.waitForTimeout(400); await lighter.locator('.entry [data-spec="low"]').click(); s = await game(lighter); assert.equal(s.quality, 'auto'); assert.equal(s.tier, 'low'); assert.equal(s.fov, 82);
  await fresh.locator('.entry .best').waitFor(); assert.equal(await fresh.locator('.entry [data-spec]').count(), 3);
  await fresh.locator('.entry [data-spec="low"]').focus(); await fresh.keyboard.press('ArrowUp'); await fresh.keyboard.press('Enter'); s = await game(fresh); assert.equal(s.spec, 'medium'); assert.equal(s.tier, 'medium');
  s = await game(link); assert.equal(s.tier, 'medium'); assert.equal(s.spec, null, 'A link with ?q= says it all');
  return failures;
}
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
    await page.locator('.entry [data-spec="medium"]').waitFor(); await page.waitForTimeout(400);
    await page.locator('.entry [data-spec="medium"]').click();
    await page.locator('.boot-fail button').waitFor({ timeout: 5000 });
    await page.unroute(gameChunk);
    await page.locator('.boot-fail button').click();
    await page.locator('.entry__guest button').waitFor();
    await page.locator('.entry__guest button').click();
    await page.waitForFunction(() => !!window.__game && !document.getElementById('boot'));
    failures.push(...await machine(browser));
    assert.deepEqual(failures, []);
    console.log('Login, signup, machine and retry checks passed');
  } finally { await browser.close(); }
}
check().catch(e => { console.error(e); process.exitCode = 1; });
