/** Drives the real page with real key events: node tools/keys.cjs "<query>" outPrefix "Enter;ArrowDown*2;wait500;shot;hold:ArrowUp:3000;shot;info" [--port 5200] [--w 1366] [--h 768] */
const { chromium } = require('playwright');
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: +opt('w', 1366), height: +opt('h', 768) } });
  const seen = new Set(), log = (m) => { if (!seen.has(m)) { seen.add(m); console.log(m); } };
  p.on('pageerror', (e) => log('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n')));
  p.on('console', (m) => { if (m.type() === 'error') log('[error] ' + m.text()); });
  p.on('requestfailed', (r) => log('[failed] ' + r.url()));
  const t0 = Date.now(); await p.goto(`http://127.0.0.1:${opt('port', 5200)}/${a[0]}`); await p.waitForFunction(() => window.__game, null, { timeout: 40000 }); await p.waitForTimeout(1200);
  let n = 0;
  for (const step of a[2].split(';')) {
    const s = step.trim(); if (!s) continue; let m;
    if (s === 'shot') { const f = `${a[1]}-${n++}.png`; await p.screenshot({ path: f }); console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', f); }
    else if (s === 'info') console.log(await p.evaluate(() => { const g = window.__game, c = g.session?.playerCar?.(0); return JSON.stringify({ state: g.state, phase: g.session?.phase, t: g.session?.time?.toFixed(1), kmh: c && Math.round(c.st.speed * 3.6), s: c && Math.round(c.st.s), focus: document.activeElement?.textContent?.slice(0, 30) }); }));
    else if ((m = s.match(/^wait(\d+)$/))) await p.waitForTimeout(+m[1]);
    else if ((m = s.match(/^hold:(\w+):(\d+)$/))) { await p.keyboard.down(m[1]); await p.waitForTimeout(+m[2]); await p.keyboard.up(m[1]); }
    else if ((m = s.match(/^down:(\w+)$/))) await p.keyboard.down(m[1]);
    else if ((m = s.match(/^up:(\w+)$/))) await p.keyboard.up(m[1]);
    else if (s.startsWith('js:')) console.log('js', JSON.stringify(await p.evaluate(s.slice(3))));
    else { const [k, c] = s.split('*'); for (let i = 0; i < (+c || 1); i++) { await p.keyboard.press(k); await p.waitForTimeout(140); } }
  }
  await b.close();
})().catch((e) => { console.log('FAILED', e.message); process.exit(1); });
