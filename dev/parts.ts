/** Part lab: every part of the garage as the bench draws it. ?slot=engine (or all) &yaw=0 (radians turned) &n=5 (views per part) &w=336&h=200&dpr=1&team=mirae&tier=high&bg=light
 *  &edge=1: turns every part once round and says how near it comes to the edge of its picture (share of the height or width, left right top bottom; 0 = it touches) */
import { PARTS } from '../src/data/parts';
import { teamById } from '../src/data/teams';
import { finishOf, livery, loadFonts } from '../src/render/car/assets';
import { PartBench } from '../src/render/workshop/bench';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d), slot = q.get('slot') ?? 'all', w = num('w', 336), h = num('h', 200), dpr = num('dpr', 1), n = num('n', 1);
await loadFonts(); const b = new PartBench((q.get('tier') ?? 'high') as 'high'), t = teamById(q.get('team') ?? 'mirae'); for (const _ of b.setup()) void _;
b.paint({ data: livery({ team: t, drivers: [t.drivers[0], t.drivers[1]] }, 1536), size: 1536, finish: finishOf(t), primary: t.primary, accent: t.accent }); b.size(w, h, dpr);
const list = PARTS.filter((p) => slot === 'all' || p.slot === slot || p.id === slot), g = document.getElementById('g')!; g.style.gridTemplateColumns = `repeat(${n > 1 ? n : 5}, ${w}px)`; const ms: Record<string, number> = {};
for (const p of list) { const t0 = performance.now(); b.make(p.id); ms[p.id] = Math.round(performance.now() - t0); }
await b.warm();
for (const p of list) for (let i = 0; i < n; i++) {
  b.draw(p.id, num('yaw', 0) + (i / n) * Math.PI * 2); const c = document.createElement('canvas'); c.width = w * dpr; c.height = h * dpr; c.style.cssText = `width:${w}px;height:${h}px;background:${q.get('bg') === 'light' ? '#f7f6f2' : 'radial-gradient(ellipse 60% 62% at 50% 56%, #39414d, #14181e 100%)'}`; c.getContext('2d')!.drawImage(b.canvas, 0, 0); g.append(c); ms[p.id + ' tris'] = b.renderer.info.render.triangles;
}
if (q.has('edge')) {
  const c = document.createElement('canvas'), W = 168, H = 100; c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true })!, out: Record<string, number[]> = {};
  for (const p of list) { let l = W, r = W, t = H, d = H; for (let i = 0; i < 20; i++) { b.draw(p.id, (i / 20) * Math.PI * 2); x.clearRect(0, 0, W, H); x.drawImage(b.canvas, 0, 0, W, H); const a = x.getImageData(0, 0, W, H).data; for (let y = 0; y < H; y++) for (let u = 0; u < W; u++) if (a[(y * W + u) * 4 + 3] > 150) { l = Math.min(l, u); r = Math.min(r, W - 1 - u); t = Math.min(t, y); d = Math.min(d, H - 1 - y); } } out[p.id] = [l / W, r / W, t / H, d / H].map((v) => +v.toFixed(2)); }
  for (const s of ['engine', 'front', 'rear', 'brake', 'susp', 'battery']) console.log(s, [0, 1, 2, 3].map((k) => Math.min(...list.filter((p) => p.slot === s).map((p) => out[p.id][k]))).join(' '));
}
console.log(JSON.stringify(ms)); Object.assign(window, { lab: b, __ready: true });
