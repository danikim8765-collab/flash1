import type { Track } from '../../track/track';
import type { Edge } from './barriers';
import type { PlantSet } from './foliage';
import { Face, type Geo } from './geo';
import { band, house, noise2, rock, Occ, type HouseStyle } from './kit';
import { balloons } from './props';
import type { Stage } from './stage';

const VILLA: HouseStyle = { kind: 'villa', walls: ['#ffffff', '#fbfaf6', '#fffdf8', '#f6ead4', '#f3d9bd', '#fdf8ee', '#f8f4ea'], roofs: ['#b5593a', '#a94f33', '#c0683f', '#9c4a34'], wins: ['winA', 'winB', 'winC'], doors: ['doorA', 'doorB'], glow: 0.08, plinth: '#b9a88e' };

export async function dressMarea(st: Stage, edges: Record<1 | -1, Edge>, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', b = track.bounds, dn = Math.min(1, spec.density);
  const shore = (x: number) => { for (let z = b.maxZ + 40; z < b.maxZ + 260; z += 2) if (site.ground(x, z) < 0.4) return z; return b.maxZ + 130; };

  // ── lighthouse on the headland, dead ahead at the end of the start straight ──
  { let x = b.maxX + 62, z = b.maxZ + 6; for (let k = 0; k < 30 && !site.free(x, z, 14); k++) x += 6; site.claim(x, z, 14); st.marks.lighthouse = [x, site.ground(x, z), z];
    const g = st.cellAt(x, z), y = site.ground(x, z); g.frame(x, y, z);
    g.paint('#cfc4ae', 0.95, 0, 0, 1).ao(0.7, 1); g.cyl(0, -6, 0, 11, 9.5, 8, 14); g.lathe(0, 2, 0, [[4.4, 0], [3.9, 8], [3.5, 16], [3.15, 24], [2.9, 31]], 18, (i) => g.paint(i % 2 ? '#d2452f' : '#fbf8f1', 0.7, 0, 0, 0.6));
    g.paint('#33414a', 0.6, 0.3); g.cyl(0, 33, 0, 4.1, 4.1, 0.5, 18); g.paint('#ffffff', 0.7); for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; g.box(Math.sin(a) * 3.9, 33.5, Math.cos(a) * 3.9, 0.08, 1.1, 0.08, 15); }
    g.paint('#ffe9b8', 0.1, 0, 2.6, 0); g.cyl(0, 33.5, 0, 1.9, 1.9, 3.1, 12, false); g.paint('#d2452f', 0.6); g.dome(0, 36.6, 0, 2.4, 2.1, 14, 3); g.cyl(0, 38.6, 0, 0.12, 0.05, 2, 5);
    st.halo(x, y + 35, z, '#ffe2a8', 9, 0.8); st.light(x, y + 35, z, '#ffe2a8', 3, 40, 'lamp'); house(st, g, atlas, x - 15, z + 9, 2.6, 12, 8, 1, VILLA, rng); }
  // ── church with a campanile on the hill inside the lap ──
  { let best = -1, X = 0, Z = 0; for (let k = 0; k < 260; k++) { const x = rng.range(b.minX + 300, b.maxX - 500), z = rng.range(b.maxZ - 330, b.maxZ - 90); if (!site.free(x, z, 17)) continue; const v = site.ground(x, z); if (v > best) { best = v; X = x; Z = z; } }
    if (best > 0) { site.claim(X, Z, 18); const g = st.cellAt(X, Z), [lo, hi] = site.footing(X, Z, 0, 13, 13), y = hi; st.marks.church = [X, y, Z]; g.frame(X, y, Z, 0.15);
      g.paint('#b9a88e', 0.95).ao(0.6, 0.9); g.box(0, lo - y - 1, 0, 30, y - lo + 1.3, 22); g.paint('#fbf5e8', 0.85, 0, 0, 0.7).ao(0.85, 1); g.box(-3, 0, 0, 20, 10, 11, Face.Sides); g.paint('#ffffff', 0.8).ao(1, 1); for (const f of [0, Math.PI]) g.sub(-3, 0, 0, f, () => { for (let k = -2; k <= 2; k++) g.panel(k * 3.7, 3.4, 5.56, 1.7, 3.6, atlas.get('winC')); }); for (const f of [1, -1]) g.sub(-3, 0, 0, (f * Math.PI) / 2, () => { g.panel(0, 0.3, 10.06, 3, 4.4, atlas.get('doorB')); g.panel(0, 6.2, 10.06, 2, 2, atlas.get('winC')); });
      g.paint('#b5593a', 0.85, 0, 0, 1).ao(1, 1); g.gable(-3, 10, 0, 20, 11, 3.4, 0.5, '#fbf5e8');
      g.paint('#fbf5e8', 0.85).ao(1, 1); g.cyl(-7, 10, 0, 4, 4, 4.5, 16, false); g.paint('#3c8fa0', 0.45, 0.1, 0, 0.4); g.dome(-7, 14.5, 0, 4.3, 4.4, 18, 5); g.paint('#e9c46a', 0.3, 0.8); g.cyl(-7, 18.8, 0, 0.14, 0.03, 2.4, 5);
      g.paint('#f3e4c8', 0.85, 0, 0, 0.7).ao(0.85, 1); g.box(10, 0, 0, 5.2, 24, 5.2, Face.Sides); g.paint('#33414a', 0.9).ao(1, 1); for (const f of [0, 1, 2, 3]) g.sub(10, 0, 0, (f * Math.PI) / 2, () => { g.panel(0, 18, 2.64, 2.2, 4); }); g.paint('#fbf5e8', 0.85); g.box(10, 24, 0, 5.9, 0.6, 5.9, Face.All); g.paint('#b5593a', 0.85); g.hip(10, 24.7, 0, 5.4, 5.4, 4.4, 0.2); } }
  await breathe();

  marina(st, shore, low); await breathe();

  await countryside(st, P, low, dn, breathe);
  // rocks along the shore and on the slopes
  for (let k = 0; k < (low ? 24 : 110); k++) { const x = rng.range(b.minX - 300, b.maxX + 320), sh = k % 2 === 0, z = sh ? shore(x) + rng.range(-2, 5) : rng.range(b.minZ - 100, b.maxZ); if (!site.free(x, z, 3)) continue; const r = rng.range(0.7, sh ? 2.6 : 2); g3(st, x, z).frame(0, 0, 0); rock(g3(st, x, z), x, site.ground(x, z) - 0.4, z, r, r * rng.range(0.7, 1.1), rng.pick(['#c9b596', '#b8a487', '#d8c8a8']), rng); }
  balloons(st, low ? 2 : 5, [['#e4572e', '#fff3dc'], ['#17678a', '#f3c34a'], ['#f0a93a', '#fdf6e6'], ['#2a9d8f', '#fff3dc']]);
  void edges;
}
type V2 = [x: number, z: number];
/**
 * People and plants keep together: houses in tight villages on the slopes, vineyards and olive orchards as worked rectangles around them,
 * umbrella pines in groves, cypresses in files along the lanes, scrub in drifts, and bare hillside left between it all.
 */
async function countryside(st: Stage, P: PlantSet, low: boolean, dn: number, breathe: () => Promise<void>) {
  const { track, site, atlas } = st, rng = site.rng, b = track.bounds, L = track.length, K = P.kinds;
  const warm = (k: number): [number, number, number] => [k * 1.04, k, k * 0.9];
  const down = (x: number, z: number): [yaw: number, slope: number] => { const e = 6, gx = (site.ground(x + e, z) - site.ground(x - e, z)) / 12, gz = (site.ground(x, z + e) - site.ground(x, z - e)) / 12; return [Math.atan2(-gx, -gz), Math.hypot(gx, gz)]; };
  const put = (kind: keyof typeof K & string, x: number, z: number, k: number, r: number, stretch = 1) => { if (!site.free(x, z, r, Occ.Road | Occ.Built)) return false; const y = site.ground(x, z); if (y < 2.6 || !site.free(x, z, 3, Occ.Road)) return false; st.plant(K[kind], x, y - 0.15, z, k, rng.range(0, 6.28), warm(rng.range(0.8, 1.16)), 0, stretch); return true; };
  const inland = (x: number, z: number) => x > site.x0 + 60 && x < site.x0 + site.w * 3 - 60 && z > site.z0 + 60 && site.ground(x, z) > 3.2;

  // the opening shot flies over this corner: compose its view first, the rest of the lap follows
  const c = track.corners[Math.floor(track.corners.length * 0.35)], q = track.at(c.apex - 40, 0), ahead = (f: number, l: number): V2 => [q.x + q.tx * f + q.lx * l, q.z + q.tz * f + q.lz * l];
  const villages: [V2, number][] = [], groves: [V2, number][] = [], fields: V2[] = [];
  const far = (p: V2, d: number) => villages.every(([v]) => Math.hypot(v[0] - p[0], v[1] - p[1]) > d);
  for (const [f, l, n] of [[205, 95, 40], [300, -70, 34], [120, -165, 26], [60, 190, 22]] as const) { const p = ahead(f, l); if (inland(...p)) villages.push([p, n]); }
  for (const [f, l, n] of [[70, 62, 26], [30, -62, 22], [-40, 88, 18], [120, 150, 26], [-90, -80, 16], [180, -20, 18], [-120, 130, 22]] as const) groves.push([ahead(f, l), n]);
  for (const [f, l] of [[10, 118], [-55, 150], [40, -115], [-20, -130], [130, 45], [-110, 60], [95, -90], [160, 175], [230, 10]] as const) fields.push(ahead(f, l));
  for (let k = 0; k < 900 && villages.length < (low ? 9 : 13); k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, p = track.at(s, side * (site.wall(s, side) + rng.range(45, 190))), v: V2 = [p.x, p.z]; if (inland(...v) && down(...v)[1] < 0.34 && far(v, 300)) villages.push([v, rng.int(16, 34)]); }

  // ── villages: houses packed along the contour, taller toward the heart, a bell tower in the bigger ones ──
  const share = low ? 0.42 : 0.62 + 0.38 * dn;
  for (const [[X, Z], size] of villages) {
    const n = Math.round(size * share), [ya] = down(X, Z), a0 = Math.round(ya / 0.2) * 0.2, co = Math.cos(a0), si = Math.sin(a0); let made = 0;
    if (size > 24 && site.free(X, Z, 6)) { const g = st.cellAt(X, Z), y = site.footing(X, Z, a0, 3, 3)[1]; site.claimBox(X, Z, a0, 3.4, 3.4); g.frame(X, y, Z, a0); g.paint('#f6ead4', 0.85, 0, 0, 0.7).ao(0.8, 1); g.box(0, -5, 0, 4.6, 24, 4.6, Face.Sides); g.paint('#33414a', 0.9).ao(1, 1); for (let f = 0; f < 4; f++) g.sub(0, 0, 0, (f * Math.PI) / 2, () => g.panel(0, 14, 2.34, 1.7, 3.2)); g.paint('#fbf5e8', 0.85); g.box(0, 19, 0, 5.2, 0.5, 5.2, Face.All); g.paint('#b5593a', 0.85); g.hip(0, 19.5, 0, 4.8, 4.8, 3.6, 0.2); }
    for (let k = 1; k < n * 5 && made < n; k++) {
      // lanes run along the slope: positions snap to rows 12.5 m apart, houses shoulder to shoulder in a row
      const r = 6.4 * Math.sqrt(k), t = k * 2.39996, u = r * Math.cos(t) * 1.25 + rng.range(-1.5, 1.5), v = Math.round((r * Math.sin(t) * 0.85) / 12.5) * 12.5 + rng.range(-1.2, 1.2), x = X + co * u + si * v, z = Z - si * u + co * v, w = rng.range(6.2, 11.5), d = rng.range(6, 8.6), a = a0 + rng.range(-0.09, 0.09);
      if (!inland(x, z) || !site.freeBox(x, z, a, w / 2 + 0.2, d / 2 + 0.2)) continue; const [lo, hi] = site.footing(x, z, a, w / 2, d / 2); if (hi - lo > 4.6) continue; site.claimBox(x, z, a, w / 2 - 0.4, d / 2 - 0.2);
      house(st, st.cellAt(x, z), atlas, x, z, a, w, d, r < 17 ? (rng.chance(0.6) ? 3 : 2) : rng.chance(0.6) ? 2 : 1, VILLA, rng, low || roadside(track, x, z) > 80 ? 0 : 1); made++;
    }
    // gardens on the edge of the village, a file of cypresses along the lane that leads to it
    for (let k = 0; k < (low ? 5 : 13); k++) { const t = rng.range(0, 6.28), r = rng.range(12, 46); put(rng.pick(['cypress', 'olive', 'cypress', 'pine', 'palm']), X + Math.cos(t) * r, Z + Math.sin(t) * r, rng.range(0.6, 1.15), 2.9); }
    const t = a0 + rng.pick([0, 1.5708, 3.1416]), dx = Math.sin(t), dz = Math.cos(t); for (let k = 0; k < (low ? 7 : 13); k++) for (const o of low ? [0] : [-3.4, 3.4]) put('cypress', X + dx * (40 + k * 6.5) + dz * o, Z + dz * (40 + k * 6.5) - dx * o, rng.range(0.72, 1.08), 2, rng.range(0.9, 1.2));
    for (let k = 0; k < 3; k++) { const a = rng.range(0, 6.28), r = rng.range(62, 95); fields.push([X + Math.cos(a) * r, Z + Math.sin(a) * r]); }
  }
  await breathe();

  // ── worked land: terraced vineyards and olive orchards ──
  for (let k = 0; k < 500 && fields.length < 95; k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, p = track.at(s, side * (site.wall(s, side) + rng.range(28, 150))); fields.push([p.x, p.z]); }
  let vines = 0, orch = 0; const maxV = low ? 20 : Math.round(46 * dn + 6), maxO = low ? 9 : 20;
  for (const [X, Z] of fields) {
    if (!inland(X, Z)) continue; const [yaw, sl] = down(X, Z), w = rng.range(34, 62), d = rng.range(26, 46);
    if (sl > 0.42) continue;
    for (const f of [1, 0.72, 0.5]) { if (!site.freeBox(X, Z, yaw, (w * f) / 2 + 1, (d * f) / 2 + 1)) continue; site.claimBox(X, Z, yaw, (w * f) / 2, (d * f) / 2); if ((vines <= orch * 2 || orch >= maxO) && vines < maxV) { vineyard(st, X, Z, yaw, w * f, d * f, low || roadside(track, X, Z) > 105, sl); vines++; } else if (orch < maxO) { orchard(X, Z, yaw, w * f, d * f); orch++; } break; }
  }
  function orchard(X: number, Z: number, yaw: number, w: number, d: number) { const co = Math.cos(yaw), si = Math.sin(yaw), p = low ? 9.5 : 7.6, k0 = rng.range(0.6, 0.85); for (let v = -d / 2 + 2; v < d / 2; v += p) for (let u = -w / 2 + 2; u < w / 2; u += p) { if (rng.chance(0.07)) continue; const x = X + co * u + si * v + rng.range(-0.5, 0.5), z = Z - si * u + co * v + rng.range(-0.5, 0.5); st.plant(K.olive, x, site.ground(x, z) - 0.15, z, k0 * rng.range(0.85, 1.2), rng.range(0, 6.28), warm(rng.range(0.92, 1.14))); } }
  await breathe();

  // ── groves of umbrella pines with scrub at their feet; a handful of old giants among saplings ──
  for (let k = 0; k < 400 && groves.length < (low ? 34 : 62); k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, near = rng.chance(0.62), p = track.at(s, side * (site.wall(s, side) + (near ? rng.range(16, 40) : rng.range(60, 230)))); if (site.pitSide(s, side, 10) && near) continue; groves.push([[p.x, p.z], rng.int(8, 26)]); }
  for (const [[X, Z], size] of groves) {
    if (!inland(X, Z)) continue; const n = Math.round(size * (low ? 0.6 : 0.5 + 0.5 * dn)), kind = rng.chance(0.72) ? 'pine' : 'olive', R = 3.3 * Math.sqrt(size) + 3, sx = rng.range(0.7, 1.4);
    for (let k = 0, m = 0; k < n * 4 && m < n; k++) { const t = rng.range(0, 6.28), r = R * Math.sqrt(rng.next()), x = X + Math.cos(t) * r * sx, z = Z + (Math.sin(t) * r) / sx, edge = r / R, s = kind === 'pine' ? rng.range(1.0, 1.5) - edge * rng.range(0.1, 0.62) : rng.range(0.6, 1.25); if (put(rng.chance(0.9) ? kind : 'cypress', x, z, Math.max(0.55, s), 2.9)) { site.claim(x, z, 2.9); m++; } }
    for (let k = 0; k < (low ? 4 : 13); k++) { const t = rng.range(0, 6.28), r = R * rng.range(0.7, 1.45); scrub(X + Math.cos(t) * r * sx, Z + (Math.sin(t) * r) / sx); }
  }
  await breathe();
  // ── drifts of macchia across the open hillside ──
  function scrub(x: number, z: number) { if (site.free(x, z, 1, Occ.Road | Occ.Verge | Occ.Built) && site.ground(x, z) > 2.8) st.plant(K.scrub, x, site.ground(x, z) - 0.12, z, rng.range(0.6, 1.5), rng.range(0, 6.28), [rng.range(0.85, 1.25), rng.range(0.85, 1.05), rng.range(0.6, 0.85)], 0, rng.range(0.75, 1.1)); }
  const drifts = low ? 110 : Math.round(330 * dn);
  for (let k = 0; k < drifts; k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, p = track.at(s, side * (site.wall(s, side) + 5 + rng.next() ** 1.6 * 230)); if (site.pitSide(s, side, 10) || noise2(p.x / 110, p.z / 110, 33) < 0.36) continue; const n = low ? 4 : rng.int(4, 9), a = rng.range(0, 6.28), len = rng.range(6, 20); for (let m = 0; m < n; m++) { const u = rng.range(-1, 1) * len, v = rng.range(-1, 1) * len * 0.35; scrub(p.x + Math.cos(a) * u - Math.sin(a) * v, p.z + Math.sin(a) * u + Math.cos(a) * v); } }
  // ── palms in short avenues beside the road, longest along the sea front ──
  band(st, [K.palm], { step: low ? 26 : 17, rows: 1, from: 6.5, gap: 1, r: 3, scale: [0.72, 1.2], tint: warm, keep: (s, side) => noise2(s / 170, side, 5) > 0.5 });
  band(st, [K.cypress], { step: low ? 12 : 8, rows: 1, from: 9, gap: 1, r: 3, scale: [0.7, 1.25], tint: warm, keep: (s, side) => noise2(s / 130, side, 9) > 0.68, stretch: [0.9, 1.25] });
}
/** metres to the nearest piece of track, coarse */
export function roadside(t: Track, x: number, z: number) { let m = 1e9; for (let i = 0; i < t.n; i += 8) { const dx = t.x[i] - x, dz = t.z[i] - z, d = dx * dx + dz * dz; if (d < m) m = d; } return Math.sqrt(m); }
/** rows of vines that follow the contour, dry-stone walls where the slope needs a terrace */
export function vineyard(st: Stage, X: number, Z: number, yaw: number, w: number, d: number, low: boolean, slope: number, greens = ['#4f6430', '#5a6c35', '#4a5f33', '#626b34', '#6d6233']) {
  const { site } = st, rng = site.rng, g = st.cellAt(X, Z), co = Math.cos(yaw), si = Math.sin(yaw), gap = low ? 4 : 2.9, seg = low ? 15 : 10, green = rng.pick(greens), H = 1.15, every = slope > 0.12 ? 4 : 99, n = Math.max(2, Math.round(w / seg));
  g.frame(0, 0, 0); const at = (u: number, v: number, h: number): [number, number, number] => { const x = X + co * u + si * v, z = Z - si * u + co * v; return [x, site.ground(x, z) + h, z]; };
  let r = 0; for (let v = -d / 2 + 1; v < d / 2 - 0.5; v += gap, r++) {
    if (r % every === every - 1) { g.paint('#c4b190', 0.95, 0, 0, 1); for (let k = 0; k < n; k++) { const u0 = -w / 2 + (w * k) / n, u1 = u0 + w / n; g.ao(0.7, 1); g.quad(...at(u0, v + 0.3, -0.7), ...at(u1, v + 0.3, -0.7), ...at(u1, v, 0.45), ...at(u0, v, 0.45)); g.ao(1, 1); g.quad(...at(u0, v, 0.45), ...at(u1, v, 0.45), ...at(u1, v - 0.8, 0.3), ...at(u0, v - 0.8, 0.3)); } continue; }
    const in0 = rng.range(0, 2.5), in1 = rng.range(0, 2.5), ww = w - in0 - in1; g.paint(green, 0.95, 0, 0, 1);
    for (let k = 0; k < n; k++) { const u0 = -w / 2 + in0 + (ww * k) / n, u1 = u0 + ww / n, h = H * rng.range(0.85, 1.12); g.ao(0.5, 1.15); g.quad(...at(u0, v + 0.42, -0.1), ...at(u1, v + 0.42, -0.1), ...at(u1, v + 0.12, h), ...at(u0, v + 0.12, h)); g.quad(...at(u1, v - 0.42, -0.1), ...at(u0, v - 0.42, -0.1), ...at(u0, v + 0.12, h), ...at(u1, v + 0.12, h)); }
  }
}
const g3 = (st: Stage, x: number, z: number) => st.cellAt(x, z);

function marina(st: Stage, shore: (x: number) => number, low: boolean) {
  const { track, site } = st, b = track.bounds, rng = site.rng, x0 = b.minX + 80, x1 = b.maxX - 30;
  // promenade and quay wall, 24 m pieces following the coast
  let px = x0, pz = shore(x0);
  for (let x = x0 + 24; x <= x1; x += 24) {
    const z = shore(x), cx = (px + x) / 2, cz = (pz + z) / 2, yaw = Math.atan2(-(z - pz), x - px), len = Math.hypot(x - px, z - pz) + 0.6, g = st.cellAt(cx, cz); g.frame(cx, 0, cz, yaw);
    g.paint('#cbbda2', 0.9, 0, 0, 1).ao(0.6, 0.95); g.box(0, -7, 1, len, 9.0, 7, Face.F | Face.L | Face.R); g.paint('#dccfb6', 0.85, 0, 0, 1).ao(1, 1); g.box(0, 1.85, 1, len, 0.15, 7, Face.T); g.paint('#f2eadb', 0.85); g.box(0, 2, 4.2, len, 0.35, 0.5);
    if (!low) { g.paint('#2f3f48', 0.6, 0.3).ao(0.9, 1); g.cyl(0, 2, 3.4, 0.09, 0.06, 4.2, 5, false); g.paint('#ffe2ae', 0.4, 0, 3, 0); g.dome(0, 6.2, 3.4, 0.28, 0.34, 8, 3); st.halo(cx + Math.sin(yaw) * 3.4, 6.35, cz + Math.cos(yaw) * 3.4, '#ffd9a0', 1.1, 0.4); }
    px = x; pz = z;
  }
  // piers with boats on both sides
  const hulls = ['#ffffff', '#f4f6f8', '#15324a', '#ffffff', '#7a1f2b', '#e9eef2', '#1f5c6e'];
  for (let x = x0 + 30, k = 0; x < x1; x += low ? 118 : 74, k++) {
    if (k % 6 === 4) { beach(st, x, shore(x), low); continue; }
    const z0 = shore(x) + 3, len = rng.range(70, 104), g = st.cellAt(x, z0 + len / 2); g.frame(x, 0, z0); g.paint('#a58763', 0.9, 0, 0, 1).ao(0.7, 1); g.box(0, 0.75, len / 2, 2.6, 0.3, len, Face.All);
    g.paint('#6d5a45', 0.95); for (let q = 6; q < len; q += 11) for (const e of [-1, 1]) g.cyl(e * 1.25, -4, q, 0.16, 0.16, 6.0, 5);
    for (const side of [-1, 1]) for (let q = 9; q < len - 4; q += rng.range(6.4, 9)) { if (rng.chance(0.12)) continue; const L = rng.range(9, 15.5); yacht(g, side * (2.4 + L / 2), q, (side * Math.PI) / 2, L, rng.pick(hulls), rng.chance(0.62), rng.chance(0.5) ? '#1f4a63' : '#c9b38c', low); }
    if (!low) for (let q = 14; q < len; q += 24) { g.paint('#2f3f48', 0.6); g.box(1.1, 1.05, q, 0.12, 1.0, 0.12, 15); g.paint('#ffe2ae', 0.4, 0, 3, 0); g.box(1.1, 2.05, q, 0.2, 0.2, 0.2, Face.All); }
  }
  // superyachts off the pier heads and sails on the horizon
  for (let k = 0; k < (low ? 1 : 4); k++) { const x = b.minX + 420 + k * 330 + rng.range(-40, 40), z = shore(x) + 175 + rng.range(0, 60), g = st.cellAt(x, z); g.frame(x, 0, z, rng.range(-0.3, 0.3) + (k % 2) * Math.PI); superyacht(g, 46 + (k % 2) * 14); }
  for (let k = 0; k < (low ? 7 : 22); k++) { const x = rng.range(b.minX - 350, b.maxX + 380), z = b.maxZ + rng.range(290, 440), g = st.cellAt(x, z), L = rng.range(10, 15); g.frame(x, 0, z, 0); yacht(g, 0, 0, rng.range(-0.7, 0.7) + Math.PI / 2, L, '#ffffff', true, '#ffffff', low, true); }
}
function yacht(g: Geo, x: number, z: number, yaw: number, L: number, hull: string, sail: boolean, trim: string, low: boolean, up = false) {
  g.sub(x, 0, z, yaw, () => {
    const B = L * 0.27, F = L * 0.11 + 0.35; g.buoy = 0.55;
    g.paint(hull, 0.25, 0.05, 0, 0.15).ao(0.8, 1);
    // hull: stern flat, bow pointed (+Z)
    const h = L / 2, q = [[-B / 2, -h], [-B / 2, h * 0.15], [-B * 0.3, h * 0.62], [0, h]], n = q.length;
    for (let i = 0; i + 1 < n; i++) for (const s of [1, -1]) { const [ax, az] = q[i], [bx, bz] = q[i + 1], y0 = -0.3, a = F + (i / n) * 0.3, b2 = F + ((i + 1) / n) * 0.3, k = 0.72; if (s > 0) g.quad(ax * k, y0, az, bx * k, y0, bz * 0.94, bx, b2, bz, ax, a, az); else g.quad(-bx * k, y0, bz * 0.94, -ax * k, y0, az, -ax, a, az, -bx, b2, bz); }
    g.quad(B / 2 * 0.72, -0.3, -h, -B / 2 * 0.72, -0.3, -h, -B / 2, F, -h, B / 2, F, -h);
    g.paint('#c79a63', 0.75, 0, 0, 0.6).ao(1, 1); for (let i = 0; i + 1 < n; i++) { const [ax, az] = q[i], [bx, bz] = q[i + 1], a = F - 0.04 + (i / n) * 0.3, c = F - 0.04 + ((i + 1) / n) * 0.3; g.quad(ax, a, az, bx, c, bz, -bx, c, bz, -ax, a, az); }
    g.paint(sail ? '#f7f8f8' : '#ffffff', 0.35).ao(0.95, 1); g.box(0, F, -h * 0.05, B * 0.58, L * 0.055 + 0.25, L * 0.36); g.paint('#13212b', 0.08, 0.4); g.box(0, F + 0.22, -h * 0.05, B * 0.6, L * 0.028, L * 0.3, Face.Sides);
    if (!sail) { g.paint('#ffffff', 0.35); g.box(0, F + L * 0.055 + 0.25, -h * 0.18, B * 0.5, 0.95, L * 0.2); g.paint('#13212b', 0.08, 0.4); g.box(0, F + L * 0.055 + 0.5, -h * 0.17, B * 0.52, 0.45, L * 0.2, Face.Sides); g.paint(trim, 0.8); g.box(0, F + L * 0.055 + 1.2, -h * 0.3, B * 0.56, 0.1, L * 0.3, Face.All); }
    else {
      const M = L * 1.25; g.paint('#e8ecef', 0.4, 0.3); g.cyl(0, F, h * 0.14, 0.13, 0.09, M, low ? 3 : 5, false); g.beam(0, F + 1.5, h * 0.12, 0, F + 1.45, -h * 0.78, 0.13); g.paint(trim, 0.85); if (!up) g.beam(0, F + 1.72, h * 0.1, 0, F + 1.66, -h * 0.74, 0.34, 0.3);
      if (!low) { g.paint('#dfe4e8', 0.5); g.box(0, F + M * 0.55, h * 0.14, L * 0.16, 0.1, 0.1, Face.All); }
      if (up) { g.paint('#fffaf0', 0.8, 0, 0.12, 0.1).ao(1, 1); const T = F + M * 0.97, z0 = h * 0.1; for (const f of [1, -1]) { const X = 0.02 * f, bel = L * 0.05; const t3 = (a: number[], b: number[], c: number[]) => (f > 0 ? g.tri3(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]) : g.tri3(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2])); t3([X, F + 1.7, z0], [X, T, z0], [X + bel, F + 1.7, -h * 0.76]); t3([X, F + 0.7, h * 0.96], [X, T * 0.9, z0 + 0.3], [X + bel, F + 0.9, h * 0.05]); } }
    }
    g.buoy = 0;
  });
}
function superyacht(g: Geo, L: number) {
  const B = L * 0.19; g.buoy = 0.18; g.paint('#1b3346', 0.2, 0.1, 0, 0.1).ao(0.8, 1); const h = L / 2, q = [[-B / 2, -h], [-B / 2, h * 0.3], [-B * 0.32, h * 0.7], [0, h * 1.02]], F = 3.6;
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const [ax, az] = q[i], [bx, bz] = q[i + 1], a = F + i * 0.4, c = F + (i + 1) * 0.4; if (s > 0) g.quad(ax * 0.8, -0.5, az, bx * 0.7, -0.5, bz * 0.93, bx, c, bz, ax, a, az); else g.quad(-bx * 0.7, -0.5, bz * 0.93, -ax * 0.8, -0.5, az, -ax, a, az, -bx, c, bz); }
  g.quad(B * 0.4, -0.5, -h, -B * 0.4, -0.5, -h, -B / 2, F, -h, B / 2, F, -h); g.paint('#c79a63', 0.7).ao(1, 1); for (let i = 0; i < 3; i++) { const [ax, az] = q[i], [bx, bz] = q[i + 1]; g.quad(ax, F + i * 0.4 - 0.05, az, bx, F + i * 0.4 + 0.35, bz, -bx, F + i * 0.4 + 0.35, bz, -ax, F + i * 0.4 - 0.05, az); }
  for (let k = 0; k < 3; k++) { const w = B * (0.84 - k * 0.13), l = L * (0.62 - k * 0.15), z = -L * (0.06 + k * 0.015), y = F + k * 2.7; g.paint('#ffffff', 0.3, 0.05, 0, 0.1); g.box(0, y, z, w, 2.5, l); g.paint('#0f1c26', 0.06, 0.5, 0, 0); g.box(0, y + 0.95, z + 0.05, w + 0.06, 1.05, l * 0.94, Face.Sides); g.paint('#ffffff', 0.3); g.box(0, y + 2.45, z - 0.6, w + 0.7, 0.22, l + 1.6, Face.All); }
  g.paint('#ffffff', 0.35); g.beam(0, F + 8, -L * 0.1, 0, F + 13, -L * 0.14, 0.7, 1.2); g.dome(-1.4, F + 8.2, -L * 0.05, 0.9, 1.3, 8, 3); g.dome(1.4, F + 8.2, -L * 0.05, 0.9, 1.3, 8, 3); g.buoy = 0;
}
function beach(st: Stage, x: number, z: number, low: boolean) {
  const { site } = st, rng = site.rng, cols = ['#e4572e', '#fff3dc', '#17678a', '#f3c34a', '#2a9d8f'];
  for (let r = 0; r < (low ? 1 : 3); r++) for (let k = -5; k <= 5; k++) { const X = x + k * 5 + rng.range(-0.7, 0.7), Z = z - 9 - r * 5.4, y = site.ground(X, Z); if (!site.free(X, Z, 1.4)) continue; const g = st.cellAt(X, Z), s = rng.range(0, 6); g.frame(X, y, Z, s); g.paint('#f2efe8', 0.7).ao(1, 1); g.cyl(0, 0, 0, 0.05, 0.05, 2.5, 4, false); const c = cols[(k + 5 + r) % 5]; for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283; g.paint(i % 2 ? c : '#fffaf0', 0.85, 0, 0.04, 0.1); g.tri3(Math.sin(a) * 1.7, 2.05, Math.cos(a) * 1.7, Math.sin(b) * 1.7, 2.05, Math.cos(b) * 1.7, 0, 2.65, 0); g.tri3(Math.sin(b) * 1.7, 2.04, Math.cos(b) * 1.7, Math.sin(a) * 1.7, 2.04, Math.cos(a) * 1.7, 0, 2.6, 0); } g.paint('#ffffff', 0.8); g.box(0.9, 0.18, 0.2, 0.62, 0.12, 1.8, Face.All); }
}
export { Occ };
