// Run with Playwright against a production build, as for entry-check.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';

/** The car in the hand: what the camera does when the cursor runs over the menu, and when the car is dragged, pressed and left again. */
async function turning(p) {
  const shot = () => p.evaluate(() => { const q = window.__game.showroom.room.shot; return { az: q.az, el: q.el, r: q.r }; });
  const screen = () => p.evaluate(() => window.__game.ui.page);
  const rest = async (ms = 900) => { await p.waitForTimeout(ms); return shot(); };
  const near = (a, b, d, what) => assert.ok(Math.abs(a - b) < d, `${what}: ${a} and ${b}`);
  const { width: w, height: h } = p.viewportSize(), x = w * .5, y = h * .33;
  const drag = async (dx, dy) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 6 }); await p.waitForTimeout(150); await p.mouse.up(); };
  await p.waitForFunction(() => window.__game.showroom.room?.car.ready);
  const home = await rest(1500);
  for (const name of ['그랑프리', '차고']) {
    const q = await p.locator(`.tiles [aria-label="${name}"]`).boundingBox();
    await p.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 3 });
    const now = await rest();
    near(now.r, home.r, .02, `The camera stays where it is over ${name}`);
    near(now.el, home.el, .01, `The camera stays where it is over ${name}`);
  }
  assert.equal(await p.locator('.main__turn:not(.gone)').count(), 1);
  await drag(-w * .3, h * .1);
  const turned = await rest();
  assert.ok(Math.abs(turned.az - home.az) > .8, 'A drag turns the car');
  near(turned.el, home.el, .01, 'It only goes round while the menu is there');
  near((await rest()).az, turned.az, .001, 'It stays the way it was turned');
  assert.equal(await p.locator('.main__turn:not(.gone)').count(), 0);
  assert.equal(await screen(), 'main');
  const tile = await p.locator('.tiles [aria-label="팀"]').boundingBox();
  await p.mouse.move(tile.x + 8, tile.y + 8); near((await rest()).az, turned.az, .001, 'Nor does the menu turn it back');
  await p.mouse.click(3, h * .5); assert.equal(await screen(), 'main', 'Beside the car a press does nothing');
  await p.mouse.click(x, y); assert.equal(await screen(), 'look');
  assert.equal(await p.locator('.tiles').count(), 0);
  const look = await rest(1500); near(look.az, turned.az, .001, 'The car stays turned when the menu goes');
  await drag(0, h * .2); assert.ok((await rest()).el > look.el + .2, 'Now one looks at it from above too');
  await p.mouse.move(x, y); for (let i = 0; i < 12; i++) await p.mouse.wheel(0, -120);
  assert.ok((await rest()).r < look.r * .6, 'The wheel goes nearer');
  const side = (await shot()).az; await p.keyboard.press('Escape'); assert.equal(await screen(), 'main');
  const back = await rest(2000); near(back.az, side, .01, 'Back in the menu the car is still turned'); near(back.r, home.r, .05, 'The camera has gone back'); near(back.el, home.el, .01, 'The camera has gone back');
  await p.mouse.click(x, y); await p.waitForTimeout(200); await p.mouse.click(w * .2, h * .8); assert.equal(await screen(), 'main', 'A second press brings the menu back, and presses nothing in it');
  await p.locator('.tiles [aria-label="팀"]').click(); await p.keyboard.press('Escape');
  const again = await rest(2500); near(Math.atan2(Math.sin(again.az - home.az), Math.cos(again.az - home.az)), 0, .2, 'After another page the home picture is back');
}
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
    async function guest(first) {
      await p.goto(url);
      await p.click('.entry__guest button');
      if (first) { await p.waitForSelector('[data-spec]'); assert.equal(await p.evaluate(() => document.activeElement.className), 'entry__pick best'); await p.waitForTimeout(400); await key('Enter'); } // the machine: asked once
      await p.waitForFunction(() => window.__game, null, { polling: 10, timeout: 90000 });
      await key('Enter');
      assert.equal(await screen(), 'first');
      assert.equal(await p.locator('.tile__lamp').count(), 0);
      await key('Enter');
    }
    await guest(true);
    assert.equal(await screen(), 'patches');
    const date = () => p.locator('.patches time').textContent();
    const latest = await date();
    const panel = await p.locator('.patches__panel').boundingBox();
    const viewport = p.viewportSize();
    assert.ok(panel.width >= viewport.width * .83 && panel.height >= viewport.height * .8, 'Large announcement panel');
    assert.match(latest, /^\d{2}\.\d{2}\.\d{2}$/);
    const body = p.locator('.patches__body');
    assert.ok(await body.locator('section p').count());
    assert.ok(await body.locator('.patches__summary:last-child li').count());
    const close = p.getByRole('button', { name: '패치노트 닫기' });
    const x = await close.boundingBox();
    assert.ok(x.x > panel.x + panel.width * .9 && x.y < panel.y + panel.height * .1);
    await key('ArrowRight');
    assert.notEqual(await date(), latest);
    await pad('left');
    assert.equal(await date(), latest);
    await key('Enter');
    assert.equal(await focus(), '시즌');
    assert.equal(await p.locator('.tile__lamp').count(), 0);
    assert.equal(await p.locator('.main .tiles > .tile').count(), 9);
    await turning(p);
    await p.locator('.tiles [aria-label="시즌"]').focus();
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
    assert.equal(await p.locator('.main__turn').count(), 0, 'The hint is for whoever has never turned the car');
    await p.locator('.main [aria-label="패치노트"]').click();
    assert.equal(await date(), latest);
    await p.setViewportSize({ width: 568, height: 320 });
    await p.getByRole('button', { name: '이전 글' }).click();
    assert.notEqual(await date(), latest);
    const bottom = await p.locator('.patches__panel').evaluate(e => e.getBoundingClientRect().bottom);
    assert.ok(bottom < (await p.locator('.patches .hints').boundingBox()).y);
    await pad('down');
    assert.ok(await body.evaluate(e => e.scrollTop > 0));
    const summary = body.locator('.patches__summary');
    await key('End');
    assert.ok(await summary.evaluate(e => e.getBoundingClientRect().bottom <= e.parentElement.getBoundingClientRect().bottom + 1));
    await key('ArrowLeft');
    assert.equal(await date(), latest);
    assert.equal(await body.evaluate(e => e.scrollTop), 0);
    await close.click();
    assert.equal(await screen(), 'main');
    assert.equal(await focus(), '패치노트');
    assert.deepEqual(errors, []);
    console.log('Home, patch history, reload, keyboard and pad navigation passed');
  } finally { await browser.close(); }
}
check().catch(e => { console.error(e); process.exitCode = 1; });
