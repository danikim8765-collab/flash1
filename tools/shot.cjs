// usage: node tools/shot.cjs <url> <out.png> [--w 1280] [--h 720] [--dsf 1] [--wait ms-after-ready] [--timeout s] [--eval "js"] [--shots "js1;;js2"] 
// Waits for window.__ready === true (or --timeout). Prints console errors. With --shots, evaluates each snippet, waits, and writes out-0.png, out-1.png …
const { chromium } = require('playwright');
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: +opt('w', 1280), height: +opt('h', 720) }, deviceScaleFactor: +opt('dsf', 1) });
  let errs = 0;
  p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /THREE|GL|shader/i.test(m.text())) || a.includes('--log')) { if (errs++ < 40) console.log(`[${m.type()}]`, m.text().slice(0, 1500)); } });
  p.on('pageerror', (e) => console.log('[pageerror]', e.stack || e.message));
  const t0 = Date.now();
  await p.goto(a[0], { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction('window.__ready === true', null, { timeout: +opt('timeout', 90) * 1000, polling: 200 }).catch(() => console.log('!! not ready in time'));
  console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  const wait = +opt('wait', 300);
  const ev = opt('eval'); if (ev) console.log('eval →', JSON.stringify(await p.evaluate(ev)));
  const shots = opt('shots');
  if (shots) { let i = 0; for (const s of shots.split(';;')) { const r = await p.evaluate(s); if (r !== undefined && r !== null) console.log(i, JSON.stringify(r)); await p.waitForTimeout(wait); await p.screenshot({ path: a[1].replace('.png', `-${i++}.png`), timeout: 120000 }); } }
  else { await p.waitForTimeout(wait); await p.screenshot({ path: a[1], timeout: 120000 }); }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
