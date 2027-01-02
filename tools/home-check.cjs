// Run with Playwright against a production build, as for entry-check.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';

async function check() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await browser.newPage({ reducedMotion: 'reduce' });
    // Let the game create its real menu, but skip software rendering from the first frame.
    await p.addInitScript(() => {
      Object.defineProperty(window, '__game', {
        configurable: true,
        set(game) {
          game.engine.render = () => {};
          Object.defineProperty(window, '__game', { value: game });
        },
      });
    });
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const screen = () => p.evaluate(() => window.__game.ui.page);
    const focus = () => p.evaluate(() => document.activeElement.getAttribute('aria-label'));
    const key = k => p.keyboard.press(k);
    const pad = async dir => {
      await p.waitForTimeout(140);
      await p.evaluate(d => window.__game.ui.nav(d), dir);
    };
    async function guest() {
      await p.goto(url);
      await p.click('.entry__guest button');
      await p.waitForFunction(() => window.__game, null, { polling: 10, timeout: 90000 });
      await key('Enter');
      assert.equal(await screen(), 'first');
      assert.equal(await p.locator('.tile__lamp').count(), 0);
      await key('Enter');
    }
    await guest();
    assert.equal(await screen(), 'patches');
    const date = () => p.locator('.patches time').textContent();
    const latest = await date();
    const width = await p.locator('.patches__panel').evaluate(e => e.clientWidth / innerWidth);
    assert.ok(width >= 0.75, 'The announcement should fill at least three quarters of a 16:9 screen');
    await key('ArrowRight');
    assert.notEqual(await date(), latest);
    await pad('left');
    assert.equal(await date(), latest);
    await key('Enter');
    assert.equal(await focus(), '시즌');
    assert.equal(await p.locator('.tile__lamp').count(), 0);
    assert.equal(await p.locator('.main .tiles > .tile').count(), 9);
    await key('ArrowUp');
    const tools = [['설정', 'settings'], ['조작', 'controls'], ['도움말', 'help'], ['패치노트', 'patches'], ['계정', 'account']];
    for (const [i, [label, id]] of tools.entries()) {
      if (i) await pad('right');
      assert.equal(await focus(), label);
      await pad('ok');
      assert.equal(await screen(), id);
      if (id === 'patches') assert.equal(await date(), latest);
      await pad('back');
      assert.equal(await focus(), label);
    }
    await pad('right');
    assert.equal(await focus(), '계정');
    await pad('down');
    assert.equal(await p.locator('.tiles .tile:focus').count(), 1);
    await p.locator('.tiles [aria-label="팀"]').click();
    assert.equal(await screen(), 'team');
    await key('Escape');
    assert.equal(await focus(), '팀');
    for (const [width, height] of [[1280,720],[844,390],[667,375],[568,320],[390,844],[320,568]]) {
      await p.setViewportSize({ width, height });
      // Even reduced motion applies a one-frame transition to rem sizes.
      await p.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      const clipped = await p.locator('.main .f').evaluateAll(items => items.filter(e => {
        const r = e.getBoundingClientRect();
        return r.x < 0 || r.y < 0 || r.right > innerWidth || r.bottom > innerHeight || e.scrollWidth > e.clientWidth + 1;
      }).map(e => e.getAttribute('aria-label')));
      assert.deepEqual(clipped, [], String(width) + ' ' + clipped);
    }
    await guest();
    assert.equal(await screen(), 'main');
    await p.locator('.main [aria-label="패치노트"]').click();
    assert.equal(await date(), latest);
    await key('Escape');
    assert.equal(await screen(), 'main');
    assert.deepEqual(errors, []);
    console.log('Home, patch history, reload, keyboard and pad navigation passed');
  } finally { await browser.close(); }
}
check().catch(e => { console.error(e); process.exitCode = 1; });
