// Drives the real game page: node tools/play.cjs "<query>" <outPrefix> "<step>;;<step>…" [--w --h --port --wait --dsf]
// Each step is JS run in the page ("ff(20)" = fast-forward 20 s, "shot" = nothing special). A screenshot follows every step.
const { chromium } = require('playwright');
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: +opt('w', 1280), height: +opt('h', 720) }, deviceScaleFactor: +opt('dsf', 1) });
  let n = 0; const seen = new Set();
  p.on('console', (m) => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !seen.has(t) && n++ < 25) { seen.add(t); console.log(`[${m.type()}]`, t.slice(0, 700)); } });
  p.on('pageerror', (e) => { const k = e.message; if (!seen.has(k) && seen.add(k) && n++ < 25) console.log('[pageerror]', (e.stack || e.message).slice(0, 900)); });
  const t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  await p.goto(`http://127.0.0.1:${opt('port', 5200)}/${a[0]}`, { waitUntil: 'load', timeout: 120000 });
  if (a[0].includes('auto=')) { await p.waitForFunction("['intro','race'].includes(window.__game?.state)", null, { timeout: 110000, polling: 300 }).catch(async () => console.log('!! not in race; state', await p.evaluate('window.__game?.state'))); }
  else await p.waitForFunction('window.__game', null, { timeout: 60000 });
  console.log('loaded', T());
  await p.evaluate(() => { window.ff = (s) => window.__game.fastForward(s); window.info = () => { const g = window.__game, s = g.session, c = s && (s.playerCar(0)?.st ?? s.cars[0]); return { state: g.state, phase: s?.phase, t: s?.time.toFixed(1), kmh: c && Math.round(c.u * 3.6), lap: c?.lap, s: c && Math.round(c.s), d: c?.d.toFixed(1), tier: g.engine.tier, ...g.engine.stats }; }; });
  let i = 0;
  for (const s of (a[2] ?? '').split(';;')) {
    if (s && s !== 'shot') { const r = await p.evaluate(s).catch((e) => 'ERR ' + e.message.slice(0, 300)); if (r !== undefined && r !== null) console.log(i, JSON.stringify(r)); }
    await p.waitForTimeout(+opt('wait', 1500));
    await p.screenshot({ path: `${a[1]}-${i++}.png`, timeout: 120000 }); console.log('shot', i - 1, T(), JSON.stringify(await p.evaluate('info()')));
  }
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
