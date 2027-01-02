/**
 * The circuits as they look from the road, and what they cost: the same places with the same settings every time, so that a change can be put beside what was there before.
 *   npx vite --port 5173 &   node tools/scenery-check.cjs shots/after [--port 5173] [--q medium] [--only spa,monza] [--views 0,2] [--jobs 2] [--wet 0.8] [--time 0]
 * Writes <circuit>-<view>.png and cost.json: draw calls and triangles of the whole picture, megabytes of textures and render targets, kilobytes of
 * pictures loaded for the circuit, and with `--time n` the milliseconds a frame takes (the median of n; only worth comparing on the same machine, one job at a time).
 */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = process.argv[2], PORT = arg('port', '5173'), Q = arg('q', 'medium'), TIME = +arg('time', '0');
const ALL = ['spa', 'silverstone', 'monza', 'suzuka', 'interlagos', 'beodeul', 'marea', 'hanbit', 'eisental', 'sarab'];
/** share of the lap, metres left of the middle, height, degrees to the left, degrees up, lens: five from the cockpit, two to the side as a cameraman would stop there */
const VIEWS = [[0.02, 0, 1.6, 0, -1.5, 62], [0.22, 0, 1.6, 0, -1.5, 62], [0.45, 0, 1.6, 0, -1.5, 62], [0.7, 0, 1.6, 0, -1.5, 62], [0.97, 0, 1.6, 0, -1.5, 62], [0.22, 0, 2.4, 48, 3, 34], [0.985, 0, 2.4, -42, 5, 34], [0.985, 0, 2.4, 42, 5, 34]];
const only = arg('only', '') ? arg('only', '').split(',') : ALL, views = arg('views', '') ? arg('views', '').split(',').map(Number) : VIEWS.map((_, i) => i);
/** adds up what the page asks the graphics card to keep */
const meter = () => {
  const P = WebGL2RenderingContext.prototype, size = new Map(), rb = new Map(), on = {}; let at = 0;
  const px = (f) => ({ 0x8058: 4, 0x8c43: 4, 0x881a: 8, 0x8c3a: 4, 0x8814: 16, 0x8229: 1, 0x822b: 2, 0x8cac: 4, 0x81a6: 4, 0x88f0: 4, 0x822d: 2, 0x822f: 4, 0x822e: 4, 0x8230: 8, 0x8cad: 8, 0x81a5: 2 })[f] ?? 4;
  const wrap = (n, f) => { const o = P[n]; P[n] = function (...a) { f.call(this, a); return o.apply(this, a); }; };
  wrap('activeTexture', (a) => { at = a[0]; }); wrap('bindTexture', (a) => { on[at + ':' + a[0]] = a[1]; on[a[0]] = a[1]; });
  const cube = (t) => (t >= 0x8515 && t <= 0x851a ? 0x8513 : t), cur = (t) => on[at + ':' + cube(t)];
  wrap('texStorage2D', function (a) { let b = 0; for (let l = 0; l < a[1]; l++) b += Math.max(1, a[3] >> l) * Math.max(1, a[4] >> l); size.set(cur(a[0]), b * px(a[2]) * (a[0] === 0x8513 ? 6 : 1)); });
  wrap('texStorage3D', function (a) { let b = 0; for (let l = 0; l < a[1]; l++) b += Math.max(1, a[3] >> l) * Math.max(1, a[4] >> l) * (a[0] === 0x8c1a ? a[5] : Math.max(1, a[5] >> l)); size.set(cur(a[0]), b * px(a[2])); });
  wrap('texImage2D', function (a) { if (a.length < 9) return; const t = cur(a[0]); if (a[1] === 0 && !(a[0] > 0x8515)) size.set(t, 0); size.set(t, (size.get(t) ?? 0) + a[3] * a[4] * px(a[2])); });
  wrap('deleteTexture', (a) => size.delete(a[0])); let r = null; wrap('bindRenderbuffer', (a) => { r = a[1]; }); wrap('deleteRenderbuffer', (a) => rb.delete(a[0]));
  wrap('renderbufferStorage', (a) => rb.set(r, a[2] * a[3] * px(a[1]))); wrap('renderbufferStorageMultisample', (a) => rb.set(r, a[3] * a[4] * px(a[2]) * Math.max(1, a[1])));
  window.__mb = () => { let t = 0, b = 0; for (const v of size.values()) t += v; for (const v of rb.values()) b += v; return { textures: +(t / 1048576).toFixed(1), buffers: +(b / 1048576).toFixed(1) }; };
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const file = path.join(OUT, 'cost.json'), cost = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {}, queue = only.slice();
  // a browser for each job: one browser draws everything in a single thread
  const open = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const work = async () => {
    const b = await open();
    for (let c; (c = queue.shift());) {
      const p = await b.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 }); let kb = 0; await p.addInitScript(meter);
      p.on('response', async (r) => { if (/\.(webp|jpg|png|ktx2|avif)(\?|$)/.test(r.url())) try { kb += (await r.body()).length / 1024; } catch { /* gone */ } });
      p.on('pageerror', (e) => console.log(c, '[pageerror]', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(c, '[error]', m.text().slice(0, 600)); });
      await p.goto(`http://127.0.0.1:${PORT}/dev/scenery.html?c=${c}&q=${Q}&engine=1&wet=${arg('wet', '0')}`, { waitUntil: 'load', timeout: 120000 }); await p.waitForFunction('window.__ready === true', null, { timeout: 120000, polling: 200 });
      const out = { views: {} };
      for (const i of views) {
        const v = VIEWS[i], r = await p.evaluate(async ([v, n]) => {
          const s = T.length * v[0], p = T.at(s, v[1]), yaw = Math.atan2(p.tx, p.tz) + (v[3] * Math.PI) / 180, up = (v[4] * Math.PI) / 180 + Math.atan(p.slope ?? 0) * Math.cos((v[3] * Math.PI) / 180), e = [p.x, p.y + v[2], p.z];
          // the bench takes an eye and a point to look at
          const q = [...e, e[0] + Math.sin(yaw) * Math.cos(up) * 50, e[1] + Math.sin(up) * 50, e[2] + Math.cos(yaw) * Math.cos(up) * 50, v[5]].map((x) => x.toFixed(3)).join(','); shot(q); shot(q); const ms = [], gl = ENG.renderer.getContext();
          // drawing is over when the card says so, not when the last command has been sent
          const over = async () => { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); while (gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise((r) => { const m = new MessageChannel(); m.port1.onmessage = r; m.port2.postMessage(0); }); gl.deleteSync(f); };
          for (let k = 0; k < n; k++) { await over(); const t = performance.now(); shot(q); await over(); ms.push(performance.now() - t); }
          return { calls: ENG.stats.calls, tris: ENG.stats.triangles, ms: n ? Math.round(ms.sort((a, b) => a - b)[n >> 1]) : undefined };
        }, [v, TIME]); out.views[i] = r; await p.screenshot({ path: path.join(OUT, `${c}-${i}.png`), timeout: 120000 });
      }
      Object.assign(out, await p.evaluate('__mb()'), { loadedKB: Math.round(kb) }); cost[c] = out; console.log(c, 'calls', Math.max(...Object.values(out.views).map((v) => v.calls)), 'tris', Math.max(...Object.values(out.views).map((v) => v.tris)), 'MB', out.textures, '+', out.buffers, 'KB', out.loadedKB, TIME ? 'ms ' + Object.values(out.views).map((v) => v.ms) : '');
      await p.close();
    }
    await b.close();
  };
  await Promise.all(Array.from({ length: +arg('jobs', '2') }, work)); fs.writeFileSync(file, JSON.stringify(cost, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
