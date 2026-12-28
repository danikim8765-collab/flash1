import { CAPE } from '../../track/cape';
import type { Track } from '../../track/track';
import type { Edge } from './barriers';
import type { PlantSet } from './foliage';
import { Face } from './geo';
import { band, house, noise2, Occ, type HouseStyle } from './kit';
import { dressSea } from './mareaSea';
import { church, farTown, harbourRow, hillTown, PASTEL } from './mareaTown';
import { balloons } from './props';
import type { Stage } from './stage';

const VILLA: HouseStyle = { kind: 'villa', walls: PASTEL, roofs: ['#b5593a', '#a94f33', '#c0683f', '#9c4a34'], wins: ['winA', 'winB', 'winC'], doors: ['doorA', 'doorB'], glow: 0.08, plinth: '#b9a88e' };

export async function dressMarea(st: Stage, edges: Record<1 | -1, Edge>, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', dn = Math.min(1, spec.density), K = P.kinds, sea = edges[-1];
  // ── lighthouse on its rock in the sea, dead ahead at the end of the start straight ──
  { const [x, z] = CAPE.lighthouse, y = site.ground(x, z), g = st.cellAt(x, z); site.claim(x, z, 12); st.marks.lighthouse = [x, y, z]; g.frame(x, y, z, 0, 1.15);
    g.paint('#cfc4ae', 0.95, 0, 0, 1).ao(0.7, 1); g.cyl(0, -6, 0, 11, 9.5, 8, 14); g.lathe(0, 2, 0, [[4.4, 0], [3.9, 8], [3.5, 16], [3.15, 24], [2.9, 31]], 18, (i) => g.paint(i % 2 ? '#d2452f' : '#fbf8f1', 0.7, 0, 0, 0.6));
    g.paint('#33414a', 0.6, 0.3); g.cyl(0, 33, 0, 4.1, 4.1, 0.5, 18); g.paint('#ffffff', 0.7); for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.283; g.box(Math.sin(a) * 3.9, 33.5, Math.cos(a) * 3.9, 0.08, 1.1, 0.08, 15); }
    g.paint('#ffe9b8', 0.1, 0, 2.6, 0); g.cyl(0, 33.5, 0, 1.9, 1.9, 3.1, 12, false); g.paint('#d2452f', 0.6); g.dome(0, 36.6, 0, 2.4, 2.1, 14, 3); g.cyl(0, 38.6, 0, 0.12, 0.05, 2, 5);
    st.halo(x, y + 40, z, '#ffe2a8', 9, 0.8); st.light(x, y + 40, z, '#ffe2a8', 3, 40, 'lamp'); house(st, g, atlas, x - 17, z - 4, 1.9, 11, 7, 1, VILLA, rng); }
  // ── the chapel on the outcrop at the bell-tower corner ──
  { const [x, z] = CAPE.chapel, [lo, hi] = site.footing(x, z, 0.8, 9, 7); church(st, st.cellAt(x, z), x, hi, z, lo, 0.8, 0.62, '#ffffff'); site.claim(x, z, 12); for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.3, X = x + Math.sin(a) * 15, Z = z + Math.cos(a) * 13; if (site.ground(X, Z) > 6) st.plant(K.cypress, X, site.ground(X, Z) - 0.2, Z, rng.range(0.6, 0.95), a, [1, 1, 0.9]); } }
  await breathe();
  dressSea(st, sea, P); await breathe();
  await farTown(st, P, breathe);
  await hillTown(st, P, -120, 40, 128, breathe); await breathe();
  // ── 포구: the fishermen's houses below the road ──
  harbourRow(st, (k) => { const s = 4146 + k * 7.9 + Math.floor(k / 4) * 13, i = track.idx(s), o = 25; return [sea.x[i] + sea.ox[i] * o, sea.z[i] + sea.oz[i] * o, sea.yaw(i) + Math.PI]; }, 11);
  // ── umbrella pines on the points of rock that reach out from the road: they frame the water and leave it open between them ──
  for (const [s0, half, n] of [[1580, 34, 9], [1880, 22, 6], [2640, 36, 10], [3868, 24, 5]] as const) for (let k = 0, m = 0; k < n * 8 && m < (low ? n * 0.6 : n); k++) { const i = track.idx(s0 + rng.range(-half, half)), o = rng.range(9, 26), x = sea.x[i] + sea.ox[i] * o, z = sea.z[i] + sea.oz[i] * o; if (site.ground(x, z) < sea.y[i] - 7 || !site.free(x, z, 3)) continue; site.claim(x, z, 3.5); st.plant(K.pine, x, site.ground(x, z) - 0.2, z, rng.range(0.85, 1.35), rng.range(0, 6), [1.04, 1, 0.9]); m++; }

  // ── the corniche: tall palms and lamps along the low stretches of the shore road, far enough apart to see between them ──
  for (const [a, b] of [[2096, 2330], [3070, 3290], [3400, 3560], [3990, 4120], [4330, 4540], [4600, 4850]] as const) for (let s = a, k = 0; s < b; s += 19, k++) { const i = track.idx(s), o = 1.9, x = sea.x[i] + sea.ox[i] * o, z = sea.z[i] + sea.oz[i] * o; if (k % 2) st.prop('lamp', x, sea.y[i] - 0.25, z, sea.yaw(i)); else st.plant(K.palm, x, sea.y[i] - 0.3, z, rng.range(1.0, 1.35), rng.range(0, 6), [1.05, 1, 0.9]); }
  // ── bougainvillea and oleander spilling over behind the rails inland ──
  for (let s = 0; s < track.length; s += low ? 9 : 4) { if (noise2(s / 46, 3, 17) < 0.56) continue; const e = edges[1], i = track.idx(s), o = 3.6 + rng.range(-0.5, 0.9), x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o; if (!site.free(x, z, 1, Occ.Road | Occ.Built)) continue; const pink = noise2(s / 46, 9, 5), c: [number, number, number] = pink > 0.62 ? [2.1, 0.5, 1.15] : pink > 0.4 ? [2.2, 0.72, 0.62] : [1.9, 1.75, 1.5]; st.plant(K.scrub, x, Math.max(site.ground(x, z), e.y[i] - 0.6) - 0.1, z, rng.range(0.95, 1.6), rng.range(0, 6.28), c); }

  await countryside(st, P, low, dn, breathe);
  balloons(st, low ? 2 : 5, [['#e4572e', '#fff3dc'], ['#17678a', '#f3c34a'], ['#f0a93a', '#fdf6e6'], ['#2a9d8f', '#fff3dc']]);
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
  const put = (kind: keyof typeof K & string, x: number, z: number, k: number, r: number, stretch = 1) => { if (!site.free(x, z, r, Occ.Road | Occ.Built)) return false; const y = site.ground(x, z); if (y < CAPE.sea + 0.5 || !inland(x, z) || !site.free(x, z, 3, Occ.Road)) return false; st.plant(K[kind], x, y - 0.15, z, k, rng.range(0, 6.28), warm(rng.range(0.8, 1.16)), 0, stretch); return true; };
  const ring: V2[] = []; for (let i = 0; i < track.n; i += 8) ring.push([track.x[i], track.z[i]]);
  const inland = (x: number, z: number) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > z !== ring[j][1] > z && x < ((ring[j][0] - ring[i][0]) * (z - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c; return c; };

  // the opening shot flies over this corner: compose its view first, the rest of the lap follows
  const c = track.corners[Math.floor(track.corners.length * 0.35)], q = track.at(c.apex - 40, 0), ahead = (f: number, l: number): V2 => [q.x + q.tx * f + q.lx * l, q.z + q.tz * f + q.lz * l];
  const villages: [V2, number][] = [], groves: [V2, number][] = [], fields: V2[] = [];
  const far = (p: V2, d: number) => villages.every(([v]) => Math.hypot(v[0] - p[0], v[1] - p[1]) > d);
  for (const [f, l, n] of [[205, 95, 40], [300, -70, 34], [120, -165, 26], [60, 190, 22]] as const) { const p = ahead(f, l); if (inland(...p)) villages.push([p, n]); }
  for (const [f, l, n] of [[70, 62, 26], [30, -62, 22], [-40, 88, 18], [120, 150, 26], [-90, -80, 16], [180, -20, 18], [-120, 130, 22]] as const) groves.push([ahead(f, l), n]);
  for (const [f, l] of [[10, 118], [-55, 150], [40, -115], [-20, -130], [130, 45], [-110, 60], [95, -90], [160, 175], [230, 10]] as const) fields.push(ahead(f, l));
  for (let k = 0; k < 900 && villages.length < (low ? 11 : 17); k++) { const s = rng.next() * L, side = 1 as const, p = track.at(s, side * (site.wall(s, side) + rng.range(45, 190))), v: V2 = [p.x, p.z]; if (inland(...v) && down(...v)[1] < 0.34 && far(v, 215)) villages.push([v, rng.int(16, 34)]); }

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
  for (let k = 0; k < 500 && fields.length < 170; k++) { const s = rng.next() * L, side = 1 as const, p = track.at(s, side * (site.wall(s, side) + rng.range(26, 260))); fields.push([p.x, p.z]); }
  let vines = 0, orch = 0; const maxV = low ? 20 : Math.round(58 * dn + 6), maxO = low ? 14 : 34;
  for (const [X, Z] of fields) {
    if (!inland(X, Z)) continue; const [yaw, sl] = down(X, Z), w = rng.range(34, 62), d = rng.range(26, 46);
    if (sl > 0.42) continue;
    for (const f of [1, 0.72, 0.5]) { if (!site.freeBox(X, Z, yaw, (w * f) / 2 + 1, (d * f) / 2 + 1)) continue; site.claimBox(X, Z, yaw, (w * f) / 2, (d * f) / 2); if ((vines <= orch * 2 || orch >= maxO) && vines < maxV) { vineyard(st, X, Z, yaw, w * f, d * f, low || roadside(track, X, Z) > 105, sl); vines++; } else if (orch < maxO) { orchard(X, Z, yaw, w * f, d * f); orch++; } break; }
  }
  function orchard(X: number, Z: number, yaw: number, w: number, d: number) { const co = Math.cos(yaw), si = Math.sin(yaw), p = low ? 9.5 : 7.6, k0 = rng.range(0.6, 0.85); for (let v = -d / 2 + 2; v < d / 2; v += p) for (let u = -w / 2 + 2; u < w / 2; u += p) { if (rng.chance(0.07)) continue; const x = X + co * u + si * v + rng.range(-0.5, 0.5), z = Z - si * u + co * v + rng.range(-0.5, 0.5); st.plant(K.olive, x, site.ground(x, z) - 0.15, z, k0 * rng.range(0.85, 1.2), rng.range(0, 6.28), warm(rng.range(0.92, 1.14))); } }
  await breathe();

  // ── groves of umbrella pines with scrub at their feet; a handful of old giants among saplings ──
  for (let k = 0; k < 400 && groves.length < (low ? 38 : 72); k++) { const s = rng.next() * L, side = 1 as const, near = rng.chance(0.62), p = track.at(s, side * (site.wall(s, side) + (near ? rng.range(16, 40) : rng.range(60, 230)))); if (site.pitSide(s, side, 10) && near) continue; groves.push([[p.x, p.z], rng.int(8, 26)]); }
  for (const [[X, Z], size] of groves) {
    if (!inland(X, Z)) continue; const n = Math.round(size * (low ? 0.6 : 0.5 + 0.5 * dn)), kind = rng.chance(0.72) ? 'pine' : 'olive', R = 3.3 * Math.sqrt(size) + 3, sx = rng.range(0.7, 1.4);
    for (let k = 0, m = 0; k < n * 4 && m < n; k++) { const t = rng.range(0, 6.28), r = R * Math.sqrt(rng.next()), x = X + Math.cos(t) * r * sx, z = Z + (Math.sin(t) * r) / sx, edge = r / R, s = kind === 'pine' ? rng.range(1.0, 1.5) - edge * rng.range(0.1, 0.62) : rng.range(0.6, 1.25); if (put(rng.chance(0.9) ? kind : 'cypress', x, z, Math.max(0.55, s), 2.9)) { site.claim(x, z, 2.9); m++; } }
    for (let k = 0; k < (low ? 4 : 13); k++) { const t = rng.range(0, 6.28), r = R * rng.range(0.7, 1.45); scrub(X + Math.cos(t) * r * sx, Z + (Math.sin(t) * r) / sx); }
  }
  await breathe();
  // ── drifts of macchia across the open hillside ──
  function scrub(x: number, z: number) { if (site.free(x, z, 1, Occ.Road | Occ.Verge | Occ.Built) && inland(x, z)) st.plant(K.scrub, x, site.ground(x, z) - 0.12, z, rng.range(0.6, 1.5), rng.range(0, 6.28), [rng.range(0.85, 1.25), rng.range(0.85, 1.05), rng.range(0.6, 0.85)], 0, rng.range(0.75, 1.1)); }
  const drifts = low ? 110 : Math.round(330 * dn);
  for (let k = 0; k < drifts; k++) { const s = rng.next() * L, side = 1 as const, p = track.at(s, side * (site.wall(s, side) + 5 + rng.next() ** 1.6 * 230)); if (site.pitSide(s, side, 10) || noise2(p.x / 110, p.z / 110, 33) < 0.36) continue; const n = low ? 4 : rng.int(4, 9), a = rng.range(0, 6.28), len = rng.range(6, 20); for (let m = 0; m < n; m++) { const u = rng.range(-1, 1) * len, v = rng.range(-1, 1) * len * 0.35; scrub(p.x + Math.cos(a) * u - Math.sin(a) * v, p.z + Math.sin(a) * u + Math.cos(a) * v); } }
  // ── palms in short avenues beside the road, longest along the sea front ──
  band(st, [K.palm], { step: low ? 26 : 17, rows: 1, from: 6.5, gap: 1, r: 3, scale: [0.72, 1.2], tint: warm, keep: (s, side) => side > 0 && noise2(s / 170, side, 5) > 0.42 });
  band(st, [K.cypress], { step: low ? 12 : 8, rows: 1, from: 9, gap: 1, r: 3, scale: [0.7, 1.25], tint: warm, keep: (s, side) => side > 0 && noise2(s / 130, side, 9) > 0.64, stretch: [0.9, 1.25] });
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
export { Occ };
