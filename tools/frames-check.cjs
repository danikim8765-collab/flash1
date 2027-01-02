// How many pictures does the game really draw? Run with Playwright against a production build, as for entry-check.cjs:
//   node tools/frames-check.cjs [url]
// Plays on pretended screens of 60, 120 and 144 Hz (own clock, nothing is really drawn), so it needs no graphics card and the numbers are exact.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';

async function open(browser, query, settings) {
  const p = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript((settings) => {
    if (settings) localStorage.setItem('flash-one/settings', JSON.stringify(settings));
    const P = WebGL2RenderingContext.prototype; for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const o = P[f]; P[f] = function (...a) { if (!window.__dry) o.apply(this, a); }; }
    const raf = window.requestAnimationFrame.bind(window), now = performance.now.bind(performance); let list = [], own = false, t = 0;
    window.requestAnimationFrame = (f) => (own ? list.push(f) : raf((x) => (own ? list.push(f) : f(x)))); performance.now = () => (own ? t : now());
    /** pictures per second on a screen of `hz`, after a second to get used to it */
    window.__screen = async (hz, seconds = 4) => {
      window.__dry = true; if (!own) { t = now(); own = true; await new Promise((r) => setTimeout(r, 100)); }
      const e = window.__game.engine, R = e.render; let n = 0; e.render = function (...a) { n++; return R.apply(this, a); };
      for (let i = 0; i < hz * (seconds + 1); i++) { if (i === hz) n = 0; t += 1000 / hz; const l = list; list = []; for (const f of l) f(t); if (i % 30 === 0) await new Promise((r) => setTimeout(r)); }
      delete e.render; return n / seconds;
    };
  }, settings);
  await p.goto(url + query); await p.click('.entry__guest button');
  const spec = p.locator('.entry [data-spec].best'); await Promise.race([spec.waitFor().then(() => p.waitForTimeout(400)).then(() => spec.click()), p.waitForFunction(() => window.__game, null, { timeout: 60000 })]); // older builds do not ask
  return { p, errors, on: (hz, s) => p.evaluate(([hz, s]) => window.__screen(hz, s), [hz, s]) };
}
async function home(browser, failures) {
  const { p, errors, on } = await open(browser, '?film=0', { quality: 'auto' });
  await p.waitForFunction(() => window.__game?.showroom?.room?.car.ready && window.__game.state === 'menu', null, { timeout: 60000 });
  const want = (name, v, most, least = 0) => { console.log(name.padEnd(34), v.toFixed(1), 'pictures per second'); if (v > most || v < least) failures.push(`${name}: ${v}, wanted ${least} to ${most}`); };
  for (const hz of [60, 144]) want(`home, ${hz} Hz`, await on(hz), 31, 1);
  await p.evaluate(() => { const h = window.__game.hand; h.grab(); h.drag(.3, 0); h.release(0, 0); });
  for (const hz of [60, 144]) want(`home, turned by hand, ${hz} Hz`, await on(hz), 1.5, .5);
  await p.evaluate(() => { const h = window.__game.hand, step = h.step.bind(h); h.grab(); h.step = (dt) => { h.drag(dt * .4, 0); step(dt); }; });
  want('home, dragging, 60 Hz', await on(60), 60, 59); failures.push(...errors);
}
async function race(browser, failures) {
  const { p, errors, on } = await open(browser, '?auto=gp&film=0&c=hanbit&laps=3&bot=0.95&grid=14&d=1&cars=20', { quality: 'low' });
  await p.waitForFunction(() => ['intro', 'race'].includes(window.__game?.state), null, { timeout: 90000 }); await p.evaluate(() => { window.__dry = true; const g = window.__game; if (g.state === 'intro') g.toGrid(); g.fastForward(12); });
  const want = (name, v, most, least = 0) => { console.log(name.padEnd(34), v.toFixed(1), 'pictures per second'); if (v > most || v < least) failures.push(`${name}: ${v}, wanted ${least} to ${most}`); };
  want('race, 60 Hz', await on(60), 60, 59.7); want('race, 120 Hz', await on(120), 60.3, 59.7); want('race, 144 Hz', await on(144), 72.3, 71.7);
  await p.evaluate(() => window.__game.updateSettings({ targetFps: 120 })); want('race, 120 Hz, "프레임 120"', await on(120), 120, 119.5);
  await p.evaluate(() => window.__game.updateSettings({ targetFps: 30 })); want('race, 60 Hz, "프레임 30"', await on(60), 30.3, 29.7); await p.evaluate(() => window.__game.updateSettings({ targetFps: 60 }));
  await p.evaluate(() => window.__game.pause()); for (const hz of [60, 144]) want(`paused, ${hz} Hz`, await on(hz), 1.5, .5); failures.push(...errors);
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] }), failures = [];
  try { await Promise.all([home(browser, failures), race(browser, failures)]); assert.deepEqual(failures, []); console.log('Nothing is drawn for nothing'); } finally { await browser.close(); }
})().catch((e) => { console.error(e.message); process.exitCode = 1; });
