/** Run against npm run dev. Chromium sends real multi-contact events through the screen
 * controls. Only the clock and intermediate drawing are accelerated (see keydrive.cjs). */
const { chromium } = require('playwright');
const { mkdirSync } = require('node:fs');
const assert = require('node:assert/strict');
const [url = 'http://127.0.0.1:5173/', shots] = process.argv.slice(2);

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e); });
  const tap = selector => page.locator(selector).first().tap();
  const save = async name => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    await page.evaluate(async () => {
      await document.fonts.ready;
      const g = window.__game;
      if (!g) return;
      window.paint = true;
      g.engine.stale = true;
      g.tick(1 / 60);
    });
    await page.screenshot({ path: shots + '/' + name + '.jpg', quality: 88 });
    await page.evaluate(() => { window.paint = false; });
  };
  await page.addInitScript(() => {
    for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const draw = WebGL2RenderingContext.prototype[f];
      WebGL2RenderingContext.prototype[f] = function (...args) { if (window.paint) draw.apply(this, args); };
    }
  });
  await page.goto(url);
  await page.waitForSelector('.entry__guest');
  await save('login');
  await tap('.entry__guest button');
  await page.waitForTimeout(450);
  await tap('[data-spec="low"]');
  await page.waitForSelector('.title');
  assert.match(await page.locator('.title').innerText(), /화면을 눌러 시작/);
  if (shots) await page.waitForFunction(() => window.__game.showroom.room?.car.ready);
  await page.evaluate(() => {
    const g = window.__game;
    window.liveFrame = g.frame.bind(g); g.frame = () => {};
    window.advance = n => { for (let i = 0; i < n; i++) g.tick(1 / 60); };
  });
  if (shots) await page.evaluate(() => window.advance(70));
  await save('title');
  await tap('.title');
  await tap('[aria-label="이지"]');
  await tap('.patches__close');
  const advance = n => page.evaluate(n => window.advance(n), n);
  await advance(80);
  await save('home');
  await tap('[aria-label="차고"]');
  await advance(80);
  await save('garage');
  await tap('[aria-label="엔진"]');
  await tap('.touch-nav');
  await tap('.touch-nav');
  await tap('[aria-label="그랑프리"]');
  await tap('.card--len:last-child');
  await tap('.card[data-id="marea"]');
  await tap('[aria-label="랩"]');
  await tap('[aria-label="날씨"] .opt__a--l');
  await tap('[aria-label="그리드"]');
  await advance(80);
  await page.waitForTimeout(320);
  await save('setup');
  await tap('[aria-label="조향"]');
  assert.match(await page.locator('.setup').innerText(), /3랩/);
  await page.evaluate(() => { window.__game.frame = window.liveFrame; });
  await tap('.btn--go');
  await page.waitForFunction(() => ['intro','race'].includes(window.__game.state), null, { timeout: 120000 });
  if (await page.locator('.intro').count()) await tap('.intro .touch-nav');
  await page.waitForSelector('.drive__dial');
  await page.evaluate(() => {
    const g = window.__game;
    g.frame = () => {};
    const render = g.engine.render.bind(g.engine);
    g.engine.render = (...args) => { if (window.paint) render(...args); };
  });
  await checkSteering(page, tap, advance, save);
  await save('grid');
  console.log('Grid ready');
  await drive(page, tap, advance, save);
  assert.deepEqual(errors, []);
}
async function checkSteering(page, tap, advance, save) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const input = () => page.evaluate(() => window.__game.input.out[0]);
  const dial = await page.locator('.drive__dial').boundingBox();
  const pedal = await page.locator('.drive__throttle').boundingBox();
  const rim = angle => ({
    x: dial.x + dial.width * (.5 + .4 * Math.sin(angle)),
    y: dial.y + dial.height * (.5 - .4 * Math.cos(angle)), id: 1,
  });
  const gas = { x: pedal.x + pedal.width / 2, y: pedal.y + pedal.height / 2, id: 2 };
  await send('touchStart', rim(0), gas);
  await send('touchMove', rim(-.52), gas);
  await page.waitForFunction(() => window.__game.input.fingers[0].wheel < .5, null, { timeout: 5000 });
  await advance(8);
  const left = await input();
  assert.ok(left.steer > 0 && left.steer < 1 && left.throttle > 0 && left.throttle < 1);
  await save('wheel');
  await send('touchMove', rim(.65), gas);
  await page.waitForFunction(() => window.__game.input.fingers[0].wheel > .5, null, { timeout: 5000 });
  await advance(10);
  assert.ok((await input()).steer < 0);
  await send('touchEnd');
  await advance(15);
  assert.equal((await input()).steer, 0);

  const nextMethod = async () => {
    await tap('.drive__pause');
    await tap('.mrow:has-text("설정")');
    await tap('.tab:has-text("어시스트")');
    await tap('[aria-label="조향"]');
    await tap('.touch-nav');
    await tap('.mrow:has-text("계속")');
  };
  await nextMethod();
  // Project a simulated orientation along screen-right even on a portrait-native phone.
  const roll = degrees => page.evaluate(degrees => {
    const angle = screen.orientation.angle * Math.PI / 180;
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {
      beta: degrees * Math.sin(angle), gamma: degrees * Math.cos(angle),
    }));
    for (let i = 0; i < 12; i++) window.__game.tick(1 / 60);
  }, degrees);
  await roll(0);
  await roll(16);
  assert.ok((await input()).steer < 0);
  await roll(-12);
  assert.ok((await input()).steer > 0);
  await tap('.drive__centre');
  await roll(-12);
  assert.equal((await input()).steer, 0);
  await roll(0);
  await save('tilt');
  await nextMethod();
  assert.equal(await page.locator('.drive__centre').count(), 0);
  console.log('Wheel, pedals, simulated tilt and centring OK');
}

async function drive(page, tap, advance, save) {
  await tap('.drive__pause');
  assert.equal(await page.locator('.drive__key:visible').count(), 0);
  await save('pause');
  await tap('.mrow:has-text("계속")');
  await tap('.drive__tyre');
  await tap('.drive__compound:has-text("M")');
  await tap('.drive__pit');
  const report = () => page.evaluate(() => {
    const g = window.__game, s = g.session, c = s.playerCar(0).st;
    return { t: s.time, lap: c.lap, speed: c.speed, pit: c.pit.phase, tyre: c.compound, next: c.pit.next, state: g.state, done: c.finished, retired: c.retired };
  });
  assert.equal(await page.evaluate(() => window.__game.bot), 0);
  assert.equal((await report()).next, 'M');
  assert.equal((await report()).pit, 'requested');
  await tap('.drive__pit');
  assert.equal((await report()).pit, 'none');
  const cdp = await page.context().newCDPSession(page);
  const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const at = async (name, x, y, id) => {
    const r = await page.locator('.drive__' + name).boundingBox();
    return { x: r.x + x * r.width, y: r.y + y * r.height, id };
  };
  const wheel = await at('wheel', .5, .5, 1), gas = await at('throttle', .5, .65, 2);
  await send('touchStart', wheel, gas);
  const read = () => page.evaluate(() => window.__game.input.out[0]);
  await advance(3);
  const partial = await read();
  assert.ok(partial.throttle > .3 && partial.throttle < .6);
  await send('touchMove', { ...wheel, x: wheel.x - 42 }, { ...gas, y: gas.y - 120 });
  await page.waitForFunction(() => window.__game.input.fingers[0].overtake, null, { timeout: 5000 });
  await advance(8);
  const held = await read();
  assert.ok(held.steer > 0 && held.steer < 1 && held.boost && held.throttle === 1, JSON.stringify(held));
  await send('touchCancel');
  assert.deepEqual(await page.evaluate(() => [scrollX, scrollY, visualViewport.scale]), [0, 0, 1]);
  await advance(15);
  assert.equal((await read()).steer, 0);
  assert.equal((await read()).throttle, 0);
  // As in keydrive.cjs, convert the racing line to a finger position, never set the car controls.
  await page.evaluate(async () => { window.follow = await import('/src/sim/follow.ts'); });
  const width = (await page.locator('.drive__wheel').boundingBox()).width;
  await send('touchStart', wheel);
  const phases = new Set();
  let called = false, race = false;
  for (let i = 0; i < 6000; i++) {
    const st = await page.evaluate(() => {
      const g = window.__game, s = g.session, v = s.playerCar(0);
      return window.follow.steerToward(v, s.track, i => s.track.line[i], s.weather.wetLine);
    });
    const x = wheel.x - width * .5 * Math.sign(st) * (.06 + .8 * Math.pow(Math.abs(st), 1 / 1.45));
    await send('touchMove', { ...wheel, x });
    await advance(6);
    const r = await report();
    if (i % 300 === 0 || !phases.has(r.pit)) console.log(r.t.toFixed(1), r.lap, r.pit, r.tyre);
    if (r.state !== 'race') break;
    if (!race && r.t > 8) {
      race = true;
      await save('race');
    }
    if (!called && r.t > 25) {
      await send('touchEnd');
      await tap('.drive__pit');
      await send('touchStart', wheel);
      called = true;
    }
    if (r.pit === 'box' && !phases.has('box')) { await advance(32); await save('box'); }
    if (phases.has('exit') && r.pit === 'none' && !phases.has('rejoin')) { await save('rejoin'); phases.add('rejoin'); }
    phases.add(r.pit);
  }
  await send('touchEnd');
  await advance(340);
  const result = await report();
  console.log(result, phases);
  assert.ok(result.done && !result.retired);
  assert.equal(result.lap, 3);
  assert.equal(result.tyre, 'M');
  for (const phase of ['entry','lane','box','exit','rejoin']) assert.ok(phases.has(phase), phase);
  assert.equal(result.state, 'results');
  await save('results');
  await tap('.res__acts .btn:has-text("메뉴")');
  await page.waitForSelector('.main');
  assert.equal(await page.locator('.drive__key:visible').count(), 0);
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing', '--mute-audio'] });
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
