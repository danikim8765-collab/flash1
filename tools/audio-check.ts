/**
 * Renders the real audio graph offline in Chromium and judges it by numbers and spectrograms.
 *   npx vite --port 5205 --strictPort &   then   npx tsx tools/audio-check.ts [scene …] [--url http://127.0.0.1:5205] [--wav dir] [--set '{"engine":0}'] [--tag -x]
 * Pictures go to shots/audio-<scene>.png.
 */
import { createRequire } from 'node:module';
import { centroid, db, fitPitch, harmonics, rmsOf, spectrogram, stats, wav } from './audio-lib';

const { chromium } = createRequire(import.meta.url)('playwright');
const argv = process.argv.slice(2), opt = (k: string, d: string) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv.splice(i, 2)[1]; };
const repeat = +opt('repeat', '1'); // best of n renders, for a cost figure on a busy machine
const url = opt('url', 'http://127.0.0.1:5205'), wavDir = opt('wav', ''), patch = opt('set', '{}'), tag = opt('tag', ''), want = argv;
interface R { rate: number; seconds: number; renderMs: number; updateMs: number; maxSources: number; log: Record<string, number[]>; ch: string[] }
const dec = (s: string) => { const b = Buffer.from(s, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`   ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++; };
const f1 = (v: number) => v.toFixed(1);

const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.on('console', (m: { type(): string; text(): string }) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[' + m.type() + ']', m.text().slice(0, 400)); });
page.on('pageerror', (e: Error) => { console.log('[pageerror]', e.stack); failed++; });
await page.goto(url + '/dev/audio.html'); await page.waitForFunction('window.__ready === true');
const all: string[] = await page.evaluate('window.lab.scenes');
for (const name of want.length ? want : all) {
  let r: R = await page.evaluate(`window.lab.render(${JSON.stringify(name)}, ${patch})`);
  for (let i = 1; i < repeat; i++) { const q: R = await page.evaluate(`window.lab.render(${JSON.stringify(name)}, ${patch})`); if (q.renderMs < r.renderMs) r = q; }
  const L = dec(r.ch[0]), Rr = dec(r.ch[1]), M = new Float32Array(L.length), rate = r.rate;
  for (let i = 0; i < M.length; i++) M[i] = (L[i] + Rr[i]) / 2;
  const s = stats(L), s2 = stats(Rr), pk = Math.max(s.peak, s2.peak);
  console.log(`\n■ ${name}: ${r.seconds}s  peak ${f1(pk)} dBFS  rms ${f1(s.rms)}/${f1(s2.rms)}  graph ${(r.renderMs / r.seconds / 10).toFixed(2)} % of a core  update ${(r.updateMs / r.seconds / 60).toFixed(3)} ms/frame  max running sources ${r.maxSources}`);
  check(!s.bad && !s2.bad, 'no NaN'); check(pk < -0.1, 'below full scale'); check(Math.abs(s.dc) < 0.004, `DC ${s.dc.toFixed(4)}`);
  if (!['ui', 'events', 'impacts', 'pit', 'menu', 'results'].includes(name)) { let q = 0; for (let a = rate; a + 4800 < M.length; a += 4800) if (rmsOf(M, a, a + 4800) < 0.003) q++; check(q === 0, `no silent holes (${q})`); }
  const music = name === 'menu' || name === 'results';
  spectrogram(`shots/audio-${name}${tag}.png`, M, rate, { fMax: 12000, log: music });
  if (wavDir) wav(`${wavDir}/${name}${tag}.wav`, [L, Rr], rate);

  // clicks: energy above 15 kHz per 5 ms against its neighbourhood (no one-shots play in these scenes)
  if (name === 'sweep' || name.startsWith('passby')) {
    const n = Math.floor(rate * 0.005), e: number[] = []; let a = 0, b = 0;
    for (let i = rate; i + n < M.length; i += n) { let q = 0; for (let k = i; k < i + n; k++) { const d2 = M[k] - 2 * M[k - 1] + M[k - 2], d4 = d2 - 2 * a + b; b = a; a = d2; q = Math.max(q, Math.abs(d4)); } e.push(q); }
    let worst = 0, at = 0; for (let i = 20; i < e.length - 20; i++) { const w = e.slice(i - 20, i + 21).sort((x, y) => x - y)[20], k = e[i] / (w + 1e-7); if (k > worst) { worst = k; at = 1 + i * 0.005; } }
    check(worst < 3.2, `no clicks: sharpest 5 ms is ${worst.toFixed(2)}× its surroundings (at ${at.toFixed(2)} s)`);
  }
  if (name === 'sweep') {
    const lv: number[] = []; for (let t = 0.5; t < 15.6; t += 0.1) lv.push(db(rmsOf(M, Math.round(t * rate), Math.round((t + 0.1) * rate))));
    let worst = 0; for (let i = 6; i < lv.length - 6; i++) { const around = (lv[i - 6] + lv[i + 6]) / 2; worst = Math.max(worst, Math.abs(lv[i] - around)); }
    check(worst < 1.6, `cross-fades: level never leaves its trend by more than ${f1(worst)} dB; ${f1(lv[0])} → ${f1(lv[lv.length - 1])} dB`);
    for (const t of [1, 4, 7, 10, 13, 15]) {
      const rpm = 4200 + (8350 * (t - 0.02)) / 16, want3 = rpm / 20, at = Math.round(t * rate) - 4096, got = fitPitch(M, at, 8192, rate, want3 * 0.88, want3 * 1.12), h = harmonics(M.subarray(at, at + 8192) as Float32Array, rate, want3, 12, 8192);
      check(Math.abs(got / want3 - 1) < 0.03, `${rpm.toFixed(0)} rpm: firing order ${f1(want3)} Hz, measured ${f1(got)} Hz, centroid ${centroid(M, at, 8192, rate).toFixed(0)} Hz, harmonics ${h.map((v) => v.toFixed(0)).join(' ')}`);
    }
  }
  if (name.startsWith('passby')) {
    // pitch of the firing order well before and after the microphone
    const f0 = 11600 / 20, U = 86, seg = (t: number, k: number) => fitPitch(M, Math.round(t * rate), 16384, rate, f0 * k * 0.93, f0 * k * 1.07, 4) / f0, before = seg(2.0, 343 / (343 - U)), after = seg(4.6, 343 / (343 + U));
    console.log(`   Doppler: approaching ×${before.toFixed(3)} (theory ${(343 / (343 - U)).toFixed(3)}), leaving ×${after.toFixed(3)} (theory ${(343 / (343 + U)).toFixed(3)})`);
    check(before / after > 1.5, `pitch falls by a factor of ${(before / after).toFixed(2)}`);
    const e = (t: number) => db(rmsOf(M, Math.round(t * rate), Math.round((t + 0.15) * rate))); console.log('   level at 0.5,2,3,3.4,3.6,4,5,6 s:', [0.5, 2, 3, 3.4, 3.6, 4, 5, 6].map((t) => f1(e(t))).join('  '));
  }
  if (name === 'layers') { const nm = ['engine', '+squeal', '+lock-up', '+scrub', '+kerb', '+gravel', '+grass', '+boost', '300 km/h']; console.log('   ' + nm.map((n, i) => `${n} ${f1(db(rmsOf(M, Math.round((i * 2 + 0.8) * rate), Math.round((i * 2 + 1.9) * rate))))} dB / ${centroid(M, Math.round((i * 2 + 0.9) * rate), 32768, rate).toFixed(0)} Hz`).join('\n   ')); }
  if (name === 'ui') console.log('   ' + ['move', 'select', 'back', 'toggle', 'error', 'start'].map((n, i) => { const a = Math.round((i * 1.1 + 0.05) * rate), b = a + rate; return `${n}: peak ${f1(stats(M.subarray(a, b) as Float32Array).peak)}, loudest 50 ms ${f1(Math.max(...Array.from({ length: 18 }, (_, k) => db(rmsOf(M, a + k * 2400, a + (k + 1) * 2400)))))}`; }).join('\n   '));
  if (r.log.kmh) {
    const g = r.log.gear, n = g.length; let up = 0, dn = 0; for (let i = 1; i < n; i++) { if (g[i] > g[i - 1]) up++; if (g[i] < g[i - 1]) dn++; }
    console.log(`   drive: top ${Math.max(...r.log.kmh).toFixed(0)} km/h, ${up} upshifts, ${dn} downshifts, sources mean ${(r.log.sources.reduce((a, b) => a + b, 0) / n).toFixed(1)}, live nodes mean ${(r.log.nodes.reduce((a, b) => a + b, 0) / n).toFixed(0)} max ${Math.max(...r.log.nodes).toFixed(0)}`);
    // follow the simulated crank speed with the loudest pitch
    let hit = 0, tot = 0; for (let i = 60; i < n - 30; i += 12) { const at = Math.round((r.log.t[i] + 0.004) * rate) - 1024; if (Math.abs(r.log.rpm[i] - r.log.rpm[i - 3]) > 260 || r.log.rpm[i] < 5000) continue; const w = r.log.rpm[i] / 20, p = fitPitch(M, at, 4096, rate, w * 0.8, w * 1.25, 5); tot++; if (Math.abs(p / w - 1) < 0.05) hit++; }
    console.log(`   pitch tracking of the crank: ${hit}/${tot} windows within 5 %`);
  }
}
await browser.close();
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
