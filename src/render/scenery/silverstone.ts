/**
 * LARKSTONE: the old airfield, its long winged pit building, stands, camps and hedgerows, each where the survey found it (src/track/survey.ts).
 * Shapes and colours are our own; nobody's name or logo is copied.
 */
import { clamp, lerp, mod } from '../../core/math';
import { blankSample } from '../../track/track';
import { SILVERSTONE_DATA } from '../../track/silverstone.data';
import { unpack } from '../../track/survey';
import { type Edge, Pad, Wall } from './barriers';
import { grandstand, standing } from './crowd';
import type { PlantSet } from './foliage';
import { Face, type Geo, type Rect } from './geo';
import { house, noise2, type HouseStyle } from './kit';
import { bigScreen, vehicle } from './props';
import { Occ } from './site';
import type { Stage } from './stage';
import { ROOF_FROM } from '../engine/landmask';

type Edges = Record<1 | -1, Edge>;
export type V3 = [number, number, number];
/** Northamptonshire brick, honey stone and white render */
const VILLAGE: HouseStyle = { kind: 'villa', walls: ['#9c5f45', '#a86c50', '#c3ae88', '#e9e4d8', '#8f553e'], roofs: ['#5a4a42', '#4b4f55', '#6d4b3d', '#54504a'], wins: ['winA', 'winB'], doors: ['doorA', 'doorB'], glow: 0.35, plinth: '#7f7a70' };

export interface Block { x: number; z: number; yaw: number; w: number; d: number; y: number; kind: number; h: number; fill: number }
/** a surveyed outline as the smallest rectangle round it, its front (+Z) turned to the road */
export function blockOf(st: Stage, b: readonly number[]): Block {
  const P: [number, number][] = []; let area = 0; for (let i = 3; i < b.length; i += 2) P.push([b[i] / 10, b[i + 1] / 10]); P.forEach(([x, z], i) => { const q = P[(i + 1) % P.length]; area += (x * q[1] - q[0] * z) / 2; });
  let best = { A: 1e12, x: 0, z: 0, a: 0, w: 0, d: 0 };
  for (let q = 0; q < 180; q++) {
    const a = (q * Math.PI) / 360, c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of P) { const u = x * c - z * s, v = x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0); if (A < best.A - 0.5) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { A, x: u * c + v * s, z: -u * s + v * c, a, w: u1 - u0, d: v1 - v0 }; }
  }
  let { a: yaw, w, d } = best; if (d > w) { yaw += Math.PI / 2; [w, d] = [d, w]; }
  const p = st.track.project(best.x, best.z, -1), i = p.i, tx = st.track.x[i] - best.x, tz = st.track.z[i] - best.z; if (Math.sin(yaw) * tx + Math.cos(yaw) * tz < 0) yaw += Math.PI;
  return { x: best.x, z: best.z, yaw, w, d, y: b[2] / 10, kind: b[0], h: b[1] / 10, fill: Math.abs(area) / best.A };
}
/** a flat face given in world metres, turned so that it looks along n */
export function face(g: Geo, a: V3, b: V3, c: V3, d: V3, n: V3, t?: Rect) {
  const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]], k = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
  if (k >= 0) g.quad(...a, ...b, ...c, ...d, t); else g.quad(...b, ...a, ...d, ...c, t);
}

// ───────────── before the barriers are built: what protects which stretch, and where people sit
export function planSilverstone(st: Stage, edges: Edges) {
  const { track, site, spec } = st, sv = track.survey!, low = spec.tier === 'low', L = edges[1], R = edges[-1], len = track.length;
  /** a row of stands along a front line of w metres round (x, z) */
  const seats = (x: number, z: number, yaw: number, w: number, rows: number, roof: boolean, fill = 0.88) => {
    const n = Math.max(1, Math.round(w / 32)), bw = w / n, D = rows * 0.86, p = blankSample();
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) * bw - w / 2, X = x + Math.cos(yaw) * u, Z = z - Math.sin(yaw) * u, cx = X - Math.sin(yaw) * D / 2, cz = Z - Math.cos(yaw) * D / 2; if (!site.freeBox(cx, cz, yaw, bw / 2 - 1, D / 2 - 1, Occ.Road)) continue;
      const [lo, hi] = site.footing(cx, cz, yaw, bw / 2, D / 2), y = clamp(lerp(lo, hi, 0.6), hi - 3, lo + 3), s = track.project(X, Z, -1, p).s; site.claimBox(cx, cz, yaw, bw / 2 + 1, D / 2 + 3); grandstand(st, X, y, Z, yaw, bw - 0.3, rows, 'airfield', roof, fill, s);
      const e = edges[p.d > 0 ? 1 : -1]; if (Math.abs(p.d) < 60) e.set(e.fence, s - bw / 2 - 8, s + bw / 2 + 8, 1);
    }
  };
  for (const [e, a, b] of [[L, 284, 352], [L, 758, 830], [R, 916, 984], [R, 1862, 1930], [L, 2060, 2144], [L, 2992, 3084], [L, 3592, 3660], [R, 3764, 3830], [L, 3900, 3984], [L, 4922, 5036], [R, 5374, 5404], [L, 5462, 5574]] as const) e.set(e.pad, a, b, Pad.Tyres);
  for (const [e, a, b] of [[L, 5660, len], [L, 0, 236], [R, 2470, 2860], [L, 2230, 2380], [L, 2500, 2660]] as const) e.set(e.kind, a, b, Wall.Concrete);
  for (const [e, a, b] of [[L, 5660, len], [L, 0, 420], [R, 2470, 2860], [L, 2960, 3140], [L, 3560, 3700], [L, 4880, 5080], [L, 5440, 5660]] as const) e.set(e.fence, a, b, 1);
  // the lap's rail opens where the way into the pits leaves
  const c = track.cut; if (c) { const shut: number[] = []; for (let i = 0; i < track.n; i++) { const s = i * track.ds; if (s < c.s0 - 40 || s > c.s1 + 40) continue; let near = 1e9; for (let k = 0; k < c.n; k++) near = Math.min(near, Math.hypot(c.x[k] - R.x[i], c.z[k] - R.z[i])); if (near < 4.5) shut.push(i); } for (const i of shut) for (const q of [-1, 0, 1]) { const j = (i + q + track.n) % track.n; R.kind[j] = Wall.None; R.fence[j] = R.pad[j] = 0; } }
  R.set(R.kind, 5778, 5814, Wall.None);                                                        // the wing's own foot stands there
  // boards: none where the rail folds round the inside of a tight corner, both faces where the road comes back behind them
  for (const e of [L, R]) {
    const n = track.n, bare = (e.bare = new Uint8Array(n));
    for (let i = 0; i < n; i++) {
      const a = (i - 6 + n) % n, b = (i + 6) % n; if (Math.hypot(e.x[b] - e.x[a], e.z[b] - e.z[a]) < 12 * track.ds * 0.5 || e.ox[a] * e.ox[b] + e.oz[a] * e.oz[b] < 0.9) { bare[i] = 1; continue; }
      for (let o = 6; o < 70 && !bare[i]; o += 8) { const x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o; if (!site.free(x, z, 1, Occ.Road)) bare[i] = 2; }
      if (c) for (let k = 0; k < c.n && bare[i] !== 1; k += 3) { const m = Math.hypot(c.x[k] - e.x[i], c.z[k] - e.z[i]); if (m < 8) bare[i] = 1; else if (m < 40) bare[i] = 2; }
    }
  }
  wing(st);
  for (const raw of sv.buildings) {
    if (raw[0] < 10 || raw[0] === 12) continue; const b = blockOf(st, raw), rows = Math.max(9, Math.min(low ? 17 : 21, Math.floor(b.d / 0.88)));
    if (b.fill < 0.6) { // bent round the outside of the corner: bay by bay along the barrier
      for (let s = 5524; s < 5642; s += 30) { const i = track.idx(s), e = L; seats(e.x[i] + e.ox[i] * 7, e.z[i] + e.oz[i] * 7, e.yaw(i), 29.5, low ? 16 : 18, false); } continue;
    }
    seats(b.x + Math.sin(b.yaw) * b.d / 2, b.z + Math.cos(b.yaw) * b.d / 2, b.yaw, b.w, rows, raw[0] === 10);
  }
  // race-weekend stands on scaffolding: [from the start line, side, metres behind the barrier, width, rows]
  for (const [s, side, o, w, rows] of [[2050, -1, 6, 40, 12], [3180, 1, 7, 62, 13], [3560, 1, 6, 32, 11], [4760, 1, 8, 62, 13], [5130, 1, 8, 62, 12]] as const) {
    if (low && rows < 12) continue; const e = edges[side], i = track.idx(s); let far = 0; for (let k = -w / 2; k <= w / 2; k += 4) { const j = track.idx(s + k); far = Math.max(far, (e.x[j] - e.x[i]) * e.ox[i] + (e.z[j] - e.z[i]) * e.oz[i]); }
    if (far < 9) seats(e.x[i] + e.ox[i] * (o + far), e.z[i] + e.oz[i] * (o + far), e.yaw(i), w, rows, false);
  }
  // … and everybody else stands on the grass banks
  if (!low) for (const [side, a, b, off, dens, depth] of [[1, 300, 420, 3, 1.2, 8], [1, 640, 690, 3, 1.4, 8], [-1, 960, 1060, 3, 1.0, 7], [1, 1080, 1180, 3, 1.0, 6], [1, 1240, 1520, 3, 0.4, 4], [-1, 1960, 2120, 4, 1.2, 8], [1, 2690, 2810, 3, 0.8, 5], [1, 2960, 3180, 3, 1.9, 10], [1, 3240, 3420, 3, 1.0, 5], [1, 3560, 3660, 3, 2.0, 9], [1, 3880, 3960, 3, 2.0, 10], [1, 4010, 4300, 3, 1.1, 6], [1, 4400, 4840, 3, 0.7, 5], [1, 4870, 5060, 3, 2.0, 11], [1, 5180, 5420, 3, 1.4, 8], [1, 5430, 5520, 3, 1.6, 8]] as const) standing(st, edges[side], a, b - a, off, dens, depth);
  for (const [e, s, w, o] of [[L, 5712, 12, 8], [L, 118, 12, 7], [L, 640, 11, 7], [R, 1010, 11, 7], [R, 2010, 12, 8], [R, 2350, 11, 7], [L, 3150, 12, 7], [R, 3560, 12, 7], [R, 3900, 11, 8], [R, 4960, 12, 8], [L, 5410, 11, 7], [R, 5610, 12, 9]] as const) void (bigScreen(st, e, s, w, o) || bigScreen(st, e, s + 26, w, o + 2));
}

// ───────────── the long pit building: a glass hall under one folded blade of a roof that lifts to a tip at each end
/** the roof's front edge above the tarmac, at places along the straight (metres from the start line) */
const FOLD: [number, number][] = [[-178, 25.5], [-122, 15.2], [-52, 13.4], [6, 18.2], [66, 13.4], [150, 15.4], [222, 27]];
const fold = (s: number) => { let k = 0; while (k < FOLD.length - 2 && s > FOLD[k + 1][0]) k++; const [a, p] = FOLD[k], [b, q] = FOLD[k + 1]; return lerp(p, q, clamp((s - a) / (b - a), 0, 1)); };
function wing(st: Stage) {
  const { track, site, spec, atlas } = st, low = spec.tier === 'low', p = blankSample(), S0 = -160, S1 = 210, ya = track.at(S0, -30, p).y, yb = track.at(S1, -30, p).y, base = (s: number) => lerp(ya, yb, (s - S0) / (S1 - S0));
  const P = (s: number, d: number, h: number): V3 => { track.at(mod(s, track.length), -d, p); return [p.x, base(s) + h, p.z]; };
  const out = (s: number): V3 => { track.at(mod(s, track.length), 0, p); return [p.lx, 0, p.lz]; }, along = (s: number): V3 => { track.at(mod(s, track.length), 0, p); return [p.tx, 0, p.tz]; }, neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
  const glass = atlas.get('glass'), title = atlas.get('title'), G0 = -84, G1 = 192;         // between G0 and G1 the ground floor is the garages (pit.ts)
  // the plan narrows to a tip at both ends, as the roof does
  const front = (s: number) => (s < G0 ? lerp(31.5, 26.6, clamp((s - S0) / (G0 - S0), 0, 1)) : 26.6), back = (s: number) => (s < -140 ? lerp(45, 58, (s - S0) / 20) : s > 190 ? lerp(58, 50, (s - 190) / 20) : 58);
  const lip = (s: number) => (s < -140 ? lerp(34, 20.5, clamp((s + 178) / 38, 0, 1)) : s > 186 ? lerp(20.5, 31, clamp((s - 186) / 36, 0, 1)) : 20.5), tail = (s: number) => (s < -140 ? lerp(38, 62, clamp((s + 178) / 38, 0, 1)) : s > 186 ? lerp(62, 36, clamp((s - 186) / 36, 0, 1)) : 62);
  const step = low ? 15 : 7.5, bays: [number, number][] = []; for (let s = S0; s < S1 - 0.1;) { const e = Math.min(S1, s + step); bays.push([s, e]); s = e; }
  for (const [a, b] of bays) {
    const mid = (a + b) / 2, g = st.cellAt(...((q: V3) => [q[0], q[2]] as [number, number])(P(mid, 42, 0))), n = out(mid), t = along(mid), fa = front(a), fb = front(b), ba = back(a), bb = back(b), garage = mid > G0 && mid < G1; g.frame(0, 0, 0);
    const wall = (da: number, db: number, ha: number, hb: number, ka: number, kb: number, look: V3, r?: Rect) => face(g, P(a, da, ha), P(b, db, hb), P(b, db, kb), P(a, da, ka), look, r);
    const top = (s: number, d: number) => fold(s) - 0.5 - 0.035 * Math.max(0, d - 26);                          // underside of the roof
    if (!garage) { // glazed halls at both ends, floor by floor
      g.paint('#c9cfd4', 0.6, 0.1, 0, 0.6).ao(0.7, 1); wall(fa, fb, -2, -2, 0.5, 0.5, n);
      for (let f = 0; f < 2; f++) { g.paint('#ffffff', 0.12, 0.35, 0.06, 0.1).ao(1, 1); wall(fa, fb, 0.5 + f * 4.9, 0.5 + f * 4.9, 4.7 + f * 4.9, 4.7 + f * 4.9, n, glass); g.paint('#e6eaec', 0.6, 0.1).ao(1, 1); wall(fa - 0.3, fb - 0.3, 4.7 + f * 4.9, 4.7 + f * 4.9, 5.4 + f * 4.9, 5.4 + f * 4.9, n); }
    }
    // the hall over the garages, set back behind its terrace; its glass follows the fold of the roof
    const ha = garage ? 32 : fa, hb = garage ? 32 : fb; g.paint('#dfe4e7', 0.7).ao(1, 1); if (garage) face(g, P(a, 24.8, 10.35), P(b, 24.8, 10.35), P(b, 33, 10.35), P(a, 33, 10.35), [0, 1, 0]);
    g.paint('#ffffff', 0.12, 0.38, 0.05, 0.1).ao(1, 1); wall(ha, hb, 10.2, 10.2, top(a, ha), top(b, hb), n, glass);
    g.paint('#5c666f', 0.5, 0.3).ao(1, 1); if (!low) { g.beam(...P(a, ha - 0.12, 10.2), ...P(a, ha - 0.12, top(a, ha)), 0.22, 0.3); wall(ha - 0.08, hb - 0.08, lerp(10.2, top(a, ha), 0.48), lerp(10.2, top(b, hb), 0.48), lerp(10.2, top(a, ha), 0.48) + 0.28, lerp(10.2, top(b, hb), 0.48) + 0.28, n); }
    // the paddock side: white metal below, a band of windows, glass under the roof
    g.paint('#dde2e5', 0.55, 0.15, 0, 0.04).ao(0.8, 1); wall(ba, bb, -3, -3, 5, 5, neg(n)); g.paint('#ffffff', 0.14, 0.3, 0.06, 0.1).ao(1, 1); wall(ba, bb, 5, 5, 9, 9, neg(n), glass); g.paint('#e6eaec', 0.55, 0.15).ao(1, 1); wall(ba, bb, 9, 9, top(a, ba), top(b, bb), neg(n));
    // the roof: a skin like an aeroplane's, thin at the front, thickest over the glass
    const R = (s: number, k: number): V3 => { const l = lip(s), w = tail(s) - l, d = l + w * k; return P(s, d, fold(s) + (k < 0.32 ? lerp(0, 1.7, Math.sin((k / 0.32) * 1.5708)) : lerp(1.7, -1.1, (k - 0.32) / 0.68))); }, U = (s: number, k: number): V3 => { const q = R(s, k), l = lip(s), w = tail(s) - l; q[1] = base(s) + (k < 0.32 ? fold(s) - 0.28 - k * 0.7 : top(s, l + w * k)); return q; };
    const K = low ? [0, 0.3, 1] : [0, 0.08, 0.2, 0.34, 0.66, 1]; for (let q = 0; q + 1 < K.length; q++) {
      g.paint(q % 2 ? '#e4e8ea' : '#eceff0', 0.42, 0.28, 0, 0.35).ao(1, 1); face(g, R(a, K[q]), R(b, K[q]), R(b, K[q + 1]), R(a, K[q + 1]), [0, 1, 0]);
      g.paint('#ece4ea', 0.7, 0.05, 0.05, 0.15).ao(0.95, 0.95); face(g, U(a, K[q]), U(b, K[q]), U(b, K[q + 1]), U(a, K[q + 1]), [0, -1, 0]);
    }
    g.paint('#f4f6f7', 0.35, 0.2).ao(1, 1); face(g, U(a, 0), U(b, 0), R(b, 0), R(a, 0), n); face(g, U(a, 1), U(b, 1), R(b, 1), R(a, 1), neg(n)); if (!low) { g.paint('#c4cbd0', 0.5, 0.3); const u = R(a, 0.08), v = R(a, 1); g.beam(u[0], u[1] + 0.45, u[2], v[0], v[1] + 0.12, v[2], 0.1, 0.14); }
    // slanted struts from the terrace to the front of the roof
    if (garage) { const lean = Math.round((mid - S0) / step) % 2 ? 1 : -1, u = P(mid, 26.2, 10.2), v = P(mid + lean * step * 0.5, 22.4, fold(mid + lean * step * 0.5) - 0.4); g.paint('#eef1f2', 0.45, 0.25).ao(1, 1); g.beam(...u, ...v, 0.24, 0.3); if (!low) { g.paint('#cfd6dc', 0.35, 0.6); g.beam(...P(a, 25.0, 11.4), ...P(b, 25.0, 11.4), 0.06, 0.06); g.beam(...P(a, 25.0, 10.9), ...P(b, 25.0, 10.9), 0.04, 0.04); } }
    if (garage && !low) for (let k = 0; k < 7 * spec.crowd; k++) { const s = lerp(a, b, site.rng.next()), q = P(s, site.rng.range(25.4, 30.5), 10.38); st.person(mod(s, track.length), ...q, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), 0.5, 0.5, 0.5, 0.02); }
    // claimed for good, bay by bay
    for (let d = Math.min(fa, fb) - 1; d < Math.max(ba, bb) + 4; d += 3) { const q = P(mid, d, 0); site.claim(q[0], q[2], 5); }
    void t;
  }
  // the tips: the roof runs on alone to a point, and the gable under it is glass
  for (const [s, tip, dir] of [[S0, -178, -1], [S1, 222, 1]] as const) {
    const q = P(s, 40, 0), g = st.cellAt(q[0], q[2]), n = along(s), look = dir > 0 ? n : neg(n), f = front(s), b = back(s), H = fold(s) - 0.6; g.frame(0, 0, 0);
    g.paint('#ffffff', 0.12, 0.36, 0.06, 0.1).ao(1, 1); for (let k = 0; k < 3; k++) { const h0 = 0.4 + k * 4.9, h1 = k < 2 ? h0 + 4.4 : H; face(g, P(s, f, h0), P(s, b, h0), P(s, b, h1), P(s, f, h1), look, glass); } g.paint('#e6eaec', 0.6, 0.1); for (const h of [-2, 4.8, 9.7]) face(g, P(s, f, h), P(s, b, h), P(s, b, h + (h < 0 ? 2.5 : 0.6)), P(s, f, h + (h < 0 ? 2.5 : 0.6)), look);
    const l = lip(s), e = tail(s), r0 = fold(s), r1 = fold(tip), A = P(s, l, r0), B = P(s, e, r0 - 1.1), M = P(s, l + (e - l) * 0.32, r0 + 1.7), T = P(tip, lerp(lip(tip), tail(tip), 0.4), r1), a2 = P(s, l, r0 - 0.4), b2 = P(s, e, r0 - 1.5);
    const tri = (u: V3, v: V3, w: V3, up: number) => { const nx = (v[2] - u[2]) * (w[0] - u[0]) - (v[0] - u[0]) * (w[2] - u[2]); if (nx * up >= 0) g.tri3(...u, ...v, ...w); else g.tri3(...v, ...u, ...w); };
    g.paint('#eceff0', 0.42, 0.28, 0, 0.35).ao(1, 1); tri(A, M, T, 1); tri(M, B, T, 1); g.paint('#dfe4e7', 0.7, 0.05, 0.05).ao(0.95, 0.95); tri(a2, b2, T, -1); g.paint('#f4f6f7', 0.35, 0.2).ao(1, 1); g.beam(...A, ...T, 0.4, 0.3); g.beam(...B, ...T, 0.4, 0.3);
    const u = P(s, f, 0), v = P(lerp(s, tip, 0.55), lerp(f, 37, 0.5), lerp(r0, r1, 0.55) - 0.6); g.beam(...u, ...v, 0.42, 0.5);
  }
  // the circuit's name on the glass, readable from the grid and from the last corner
  for (const [s, w, h] of [[6, 30, 11.6], [-120, 26, 6.2], [150, 26, 11.2]] as const) { const q = P(s, s < G0 ? front(s) - 0.7 : 31.4, h), g = st.cellAt(q[0], q[2]), m = out(s); g.frame(q[0], q[1], q[2], Math.atan2(m[0], m[2])); g.paint('#142238', 0.5).ao(1, 1); g.box(0, -0.15, 0.1, w + 0.5, w / 8 + 0.3, 0.2, Face.All); g.paint('#ffffff', 0.45, 0, 0.14, 0.1); g.panel(0, 0, 0.22, w, w / 8, title); }
}

// ───────────── after them: everything that only stands there
export async function dressSilverstone(st: Stage, _edges: Edges, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, sv = track.survey!, rng = site.rng, low = spec.tier === 'low';
  entryLane(st); hotel(st); await breathe();
  for (const raw of sv.buildings) {
    const b = blockOf(st, raw); if (b.kind === 1 || b.kind === 2 || b.kind === 10 || b.kind === 11) continue; const y = site.ground(b.x, b.z), p = track.project(b.x, b.z, -1), near = Math.hypot(b.x - track.x[p.i], b.z - track.z[p.i]) - (p.d > 0 ? track.wallL[p.i] : track.wallR[p.i]) < 70;
    if (b.w * b.d < 24 || !site.freeBox(b.x, b.z, b.yaw, b.w / 2, b.d / 2, Occ.Road)) continue;
    const taken = !site.freeBox(b.x, b.z, b.yaw, Math.max(1, b.w / 2 - 1), Math.max(1, b.d / 2 - 1), Occ.Built); if (taken) continue;
    site.claimBox(b.x, b.z, b.yaw, b.w / 2 + 1.5, b.d / 2 + 1.5);
    if (b.kind === 3 || b.kind === 12) pavilion(st, b);
    else if (b.x > 440 && b.x < 720 && b.z > -620 && b.z < -180) residence(st, b, y);
    else if (b.z < -770 && b.w > 90 && b.d < 24) bays(st, b);
    else if (b.w > 17 || b.d > 15) shed(st, b, y, near);
    else if (b.x > -300 && b.x < -60 && b.z > -290 && b.z < -90) house(st, st.cellAt(b.x, b.z), atlas, b.x, b.z, b.yaw, b.w, b.d, b.w > 9 ? 2 : 1, VILLAGE, rng, low ? 0 : 1);
    else if (b.w > 8 && near && b.d > 5) cabin(st, b, y);
    else house(st, st.cellAt(b.x, b.z), atlas, b.x, b.z, b.yaw, b.w, b.d, b.w > 11 ? 2 : 1, VILLAGE, rng, low ? 0 : 1);
  }
  for (const r of sv.roads) lane(st, r);
  await breathe();
  fair(st); feathers(st); paddocks(st); camps(st); carParks(st); await breathe();
  hedges(st, P); await plants(st, P, breathe);
}

/** the way into the pits: its own road behind the last straight, between a painted wall and a rail, under the tip of the wing */
function entryLane(st: Stage) {
  const { track, site, spec, atlas } = st, c = track.cut; if (!c) return; const low = spec.tier === 'low', W = 4.4;
  const at = (i: number, d: number, h: number): V3 => [c.x[i] + c.tz[i] * d, c.y[i] + h, c.z[i] - c.tx[i] * d], step = low ? 2 : 1;
  for (let i = 0; i + step < c.n; i += step) {
    const j = i + step, s = c.s0 + ((c.s1 - c.s0) * i) / (c.n - 1), g = st.cellAt(c.x[i], c.z[i]), up: V3 = [0, 1, 0]; g.frame(0, 0, 0); void s;
    for (const e of [-1, 1]) { g.paint('#6a6d60', 0.95, 0, 0, 0.5).ao(0.7, 1); face(g, at(i, e * (W + 1.1), -0.9), at(j, e * (W + 1.1), -0.9), at(j, e * W, 0.02), at(i, e * W, 0.02), [c.tz[i] * e, 0.6, -c.tx[i] * e]); }
    // left: a low wall with boards on it; right: a rail
    if (i > 3 && i < c.n - 4) {
      const L = W + 0.35, side = (d: number, o: V3, h0: number, h1: number, r?: Rect) => face(g, at(i, d, h0), at(j, d, h0), at(j, d, h1), at(i, d, h1), o, r), l: V3 = [c.tz[i], 0, -c.tx[i]], m: V3 = [-l[0], 0, -l[2]];
      const ad = Math.floor(i / 16) % 3 === 1 && !low; g.paint(ad ? '#ffffff' : '#d3d5d2', 0.7, 0, 0, 0.8).ao(0.7, 1); if (ad) { const k = (i % 16) / 16; side(L, m, 0.05, 1.0, atlas.part(`ad${Math.floor(i / 48) % 6}`, k, 0, k + 1 / 16, 1)); } else side(L, m, -0.4, 1.0); g.paint('#d3d5d2', 0.8, 0, 0, 0.9).ao(0.6, 1); side(L + 0.3, l, -0.6, 1.0); g.paint('#1f4fa3', 0.6).ao(1, 1); face(g, at(i, L, 1.0), at(j, L, 1.0), at(j, L + 0.3, 1.0), at(i, L + 0.3, 1.0), up);
      g.paint('#c3c9cc', 0.42, 0.6, 0, 0.12).ao(0.8, 1); for (let q = 0; q < (low ? 1 : 3); q++) { const h = 0.16 + q * 0.3; side(-L, l, h, h + (low ? 0.86 : 0.27)); side(-L - 0.06, m, h, h + (low ? 0.86 : 0.27)); } if (i % 4 < step) { const q = at(i, -L - 0.14, -0.5); g.paint('#6c7173', 0.7, 0.4); g.box(q[0], q[1], q[2], 0.12, 1.55, 0.12, Face.NoBottom); }
    }
    site.claim(c.x[i], c.z[i], 6.5);
  }
  // PIT IN boards and the first 80
  for (const [i, e] of [[8, 1], [8, -1]] as const) { const q = at(i, e * (W + 1.3), 0), g = st.nearAt(c.s0); g.frame(q[0], q[1], q[2], Math.atan2(-c.tx[i], -c.tz[i])); g.paint('#23262b', 0.7).ao(1, 1); g.box(0, -0.5, -0.05, 0.1, 2.9, 0.1); g.paint('#1f4fa3', 0.5); g.box(0, 1.7, 0, 1.5, 1.0, 0.08, Face.All); g.paint('#ffffff', 0.5, 0, 0.1); g.panel(0, 1.78, 0.05, 0.84, 0.84, atlas.get('limitStart')); }
}

/** the hotel on the start straight, terraces toward the grid, and the glass bridge from it to the wing */
function hotel(st: Stage) {
  const { track, site, spec, atlas } = st, low = spec.tier === 'low', raw = track.survey!.buildings.find((b) => b[0] === 2); if (!raw) return; const b = blockOf(st, raw), g = st.cellAt(b.x, b.z), y = b.y, H = 3.4, F = 6, n = Math.round(b.w / 4.1), m = b.w / n;
  site.claimBox(b.x, b.z, b.yaw, b.w / 2 + 2, b.d / 2 + 3); g.frame(b.x, y, b.z, b.yaw); g.paint('#e3e5e6', 0.8, 0, 0, 0.25).ao(0.8, 1); g.box(0, -2, 0, b.w, F * H + 3.2, b.d, Face.Sides); g.paint('#4c545c', 0.7, 0.1).ao(1, 1); g.box(0, F * H + 1.2, 0, b.w + 0.8, 0.5, b.d + 0.8, Face.All); g.box(b.w * 0.3, F * H + 1.7, 0, 16, 2.6, b.d * 0.6); g.box(-b.w * 0.28, F * H + 1.7, 0, 10, 2.2, b.d * 0.5);
  for (const [f, len, off] of [[0, b.w, b.d / 2], [Math.PI, b.w, b.d / 2]] as const) g.sub(0, 0, 0, f, () => {
    for (let r = 0; r < F; r++) for (let k = 0; k < n; k++) { const X = (k - (n - 1) / 2) * m, dark = (k * 5 + r * 3) % 7 < 2; if (dark) { g.paint('#39424b', 0.6, 0.1).ao(1, 1); g.panel(X, 0.6 + r * H, off + 0.02, m, H); } g.paint('#ffffff', 0.14, 0.3, (k * 7 + r * 5) % 6 === 0 ? 0.35 : 0.05, 0.1).ao(1, 1); if (r) g.panel(X, 1.0 + r * H, off + 0.05, m - 1.3, 2.3, atlas.get('glass')); else g.panel(X, 0.5, off + 0.05, m - 0.4, 3.1, atlas.get('glass')); }
    void len;
    if (f === 0) for (let r = 1; r < F; r += low ? 2 : 1) { // balconies with people on them
      g.paint('#eef0f1', 0.7).ao(0.8, 1); g.box(0, 0.6 + r * H, off + 0.9, b.w - 4, 0.2, 1.8, Face.All); g.paint('#ffffff', 0.15, 0.4, 0, 0.1).ao(1, 1); g.box(0, 0.85 + r * H, off + 1.75, b.w - 4, 0.95, 0.05, Face.F | Face.B); g.paint('#cfd6dc', 0.35, 0.6); g.box(0, 1.8 + r * H, off + 1.75, b.w - 4, 0.07, 0.08);
    }
  });
  if (!low) { const c = Math.cos(b.yaw), q = Math.sin(b.yaw), s = track.project(b.x, b.z, -1).s; for (let r = 1; r < F; r++) for (let k = 0; k < 46 * spec.crowd; k++) { const X = site.rng.range(-b.w / 2 + 3, b.w / 2 - 3), Z = b.d / 2 + site.rng.range(0.3, 1.5); st.person(s, b.x + c * X + q * Z, y + 0.82 + r * H, b.z - q * X + c * Z, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), 0.5, 0.5, 0.5, 0.02); } }
  g.paint('#142238', 0.5).ao(1, 1); g.box(b.w * 0.3, F * H + 2.3, 5.8, 13, 1.7, 0.2, Face.All); g.paint('#ffffff', 0.45, 0, 0.15); g.panel(b.w * 0.3, F * H + 2.35, 5.92, 12.6, 1.57, atlas.get('title'));
  // the bridge, between two garages, high enough for the start gantry's neighbours
  const s = 5862.5, a = track.at(s, 0), u = b.w && 41, v = 31, h = 8.1, wd = v + u, X0 = (u - v) / 2, k = st.cellAt(a.x, a.z), yaw = Math.atan2(-a.tx, -a.tz); k.frame(a.x, a.y, a.z, yaw); // local +X is the right-hand side of the road
  k.paint('#e6eaec', 0.6, 0.1).ao(0.85, 1); k.box(-X0, h, 0, wd, 0.5, 4.4, Face.All); k.box(-X0, h + 3.5, 0, wd, 0.35, 4.8, Face.All);
  for (const f of [0, Math.PI]) k.sub(-X0, 0, 0, f, () => { const q = Math.round(wd / 5); for (let i = 0; i < q; i++) { const X = (i - (q - 1) / 2) * (wd / q); k.paint('#ffffff', 0.12, 0.36, 0.06, 0.1).ao(1, 1); k.panel(X, h + 0.5, 2.1, wd / q - 0.2, 3.0, atlas.get('glass')); k.paint('#8f989f', 0.5, 0.4); k.beam(X - wd / q / 2, h + 0.5, 2.18, X + wd / q / 2, h + 3.5, 2.18, 0.12, 0.12); } k.paint('#ffffff', 0.45, 0, 0.12).ao(1, 1); for (const e of [-1, 1]) k.panel(e * 11 + (f ? 1 : -1) * -X0, h - 1.25, 2.26, 12, 1.5, atlas.get('title')); k.paint('#1f4fa3', 0.5); k.box(0, h - 0.06, 2.24, wd, 0.62, 0.05, Face.F); });
  for (const X of [-u + 1.2, -(site.wall(s, 1) + 2.4)]) { k.paint('#dfe4e7', 0.7).ao(0.7, 1); k.box(X, -2, 0, 1.0, h + 2, 2.6, Face.Sides); const w = track.at(s, -X); site.claim(w.x, w.z, 4); }
}

/** a glass clubhouse with a terrace on its roof, people on both */
function pavilion(st: Stage, b: Block) {
  const { site, atlas, spec, track } = st, g = st.cellAt(b.x, b.z), [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 2), fl = b.kind === 12 ? 3 : 2, H = fl * 3.8, n = Math.round(b.w / 4), m = b.w / n; g.frame(b.x, y, b.z, b.yaw);
  g.paint('#eef0ef', 0.75, 0, 0, 0.7).ao(0.75, 1); g.box(0, lo - y - 1, 0, b.w, H + y - lo + 1, b.d, Face.Sides);
  for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let r = 0; r < fl; r++) for (let k = 0; k < n; k++) { g.paint('#ffffff', 0.12, 0.35, 0.08, 0.1).ao(1, 1); g.panel((k - (n - 1) / 2) * m, 0.3 + r * 3.8, b.d / 2 + 0.04, m - 0.25, 3.1, atlas.get('glass')); } });
  g.paint('#f3f5f5', 0.6).ao(0.9, 1); for (let r = 1; r <= fl; r++) g.box(0, r * 3.8 - 0.35, 1.3, b.w + 1.4, 0.35, b.d + 4, Face.All); g.paint('#cfd6dc', 0.35, 0.6); for (let r = 1; r <= fl; r++) g.box(0, r * 3.8 + 1.0, b.d / 2 + 3.2, b.w + 1.2, 0.07, 0.07); g.paint('#dfe4e7', 0.5, 0.2); g.sub(0, 0, 0, 0, () => { g.quad(-b.w * 0.42, H + 3.3, b.d / 2 + 1, b.w * 0.42, H + 4.6, b.d / 2 + 1, b.w * 0.42, H + 4.0, -b.d / 2, -b.w * 0.42, H + 2.7, -b.d / 2); g.quad(b.w * 0.42, H + 4.5, b.d / 2 + 1, -b.w * 0.42, H + 3.2, b.d / 2 + 1, -b.w * 0.42, H + 2.6, -b.d / 2, b.w * 0.42, H + 3.9, -b.d / 2); for (const e of [-0.36, 0, 0.36]) for (const z of [b.d / 2, -b.d / 2 + 1]) g.box(e * b.w, H, z, 0.16, 3.6 + e, 0.16, Face.Sides); });
  const c = Math.cos(b.yaw), q = Math.sin(b.yaw), s = track.project(b.x, b.z, -1).s; if (spec.tier !== 'low') for (let r = 1; r <= fl; r++) for (let k = 0; k < b.w * 1.5 * spec.crowd; k++) { const X = site.rng.range(-b.w / 2, b.w / 2), Z = r === fl ? site.rng.range(-b.d / 2 + 1, b.d / 2 + 3) : b.d / 2 + site.rng.range(0.4, 3); st.person(s, b.x + c * X + q * Z, y + r * 3.8, b.z - q * X + c * Z, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), 0.5, 0.5, 0.5, 0.02); }
}
/** new houses for guests by the fast corners: dark timber and white render, roofs in one slope */
function residence(st: Stage, b: Block, y: number) {
  const { site, atlas } = st, g = st.cellAt(b.x, b.z), low = st.spec.tier === 'low', [lo] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), H = 6.4, n = Math.max(2, Math.round(b.w / 3.6)); g.frame(b.x, y, b.z, b.yaw); const wood = site.rng.pick(['#5c4b3f', '#6d5a4a', '#4a4541']);
  g.paint('#ecebe6', 0.85, 0, 0, 0.6).ao(0.75, 1); g.box(0, lo - y - 1, 0, b.w, 3.4 + y - lo + 1, b.d, Face.Sides); g.paint(wood, 0.85, 0, 0, 0.9).ao(0.9, 1); g.box(0, 3.4, 0.3, b.w + 0.3, H - 3.4, b.d + 0.6, Face.Sides | Face.D); g.paint('#3a4046', 0.7, 0.1).ao(1, 1); g.quad(-b.w / 2 - 0.5, H + 1.3, b.d / 2 + 1.2, b.w / 2 + 0.5, H + 1.3, b.d / 2 + 1.2, b.w / 2 + 0.5, H, -b.d / 2 - 0.4, -b.w / 2 - 0.5, H, -b.d / 2 - 0.4); g.box(0, H - 0.1, 0.4, b.w + 0.6, 0.2, b.d + 1, Face.Sides); g.paint(wood, 0.85).ao(0.8, 0.9); g.quad(b.w / 2 + 0.5, H + 1.2, b.d / 2 + 1.2, -b.w / 2 - 0.5, H + 1.2, b.d / 2 + 1.2, -b.w / 2 - 0.5, H - 0.1, b.d / 2, b.w / 2 + 0.5, H - 0.1, b.d / 2);
  for (const f of low ? [0] : [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { g.paint('#ffffff', 0.13, 0.32, site.rng.chance(0.2) ? 0.4 : 0.05, 0.1).ao(1, 1); g.panel((k - (n - 1) / 2) * (b.w / n), 0.3 + r * 3.4, b.d / 2 + (r ? 0.63 : 0.04), b.w / n - 0.7, 2.5, atlas.get('glass')); } });
}
/** the old pits: a long low row of garages, flat roof, a gallery of guests above */
function bays(st: Stage, b: Block) {
  const { site, atlas, spec, track } = st, low = spec.tier === 'low', [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 1.5), g = st.cellAt(b.x, b.z), n = Math.round(b.w / 5.8), m = b.w / n, H = 4.2; g.frame(b.x, y, b.z, b.yaw);
  g.paint('#eceeed', 0.75, 0, 0, 0.8).ao(0.7, 1); g.box(0, lo - y - 1, 0, b.w, H + y - lo + 1, b.d, Face.Sides); g.paint('#1f4fa3', 0.5).ao(1, 1); g.box(0, H - 0.55, 0.05, b.w + 0.1, 0.4, b.d + 0.1, Face.Sides);
  for (let k = 0; k < n; k++) { const X = (k - (n - 1) / 2) * m; g.paint(k % 3 ? '#2b3036' : '#c8ced2', 0.6, 0.1).ao(k % 3 ? 0.4 : 0.8, 1); g.panel(X, 0, b.d / 2 + 0.04, m - 1.2, 3.2); if (!low) { g.paint('#ffffff', 0.13, 0.3, 0.06).ao(1, 1); g.panel(X, H + 0.4, b.d / 2 - 2.6, m - 0.2, 2.6, atlas.get('glass')); } }
  g.paint('#dfe3e5', 0.6).ao(0.9, 1); g.box(0, H, 1.2, b.w + 0.6, 0.4, b.d + 3, Face.All); if (!low) { g.box(0, H + 0.4, -1.4, b.w - 1, 3, b.d - 2.6, Face.Sides); g.paint('#59626a', 0.5, 0.2); g.box(0, H + 3.4, -0.4, b.w, 0.3, b.d + 1, Face.All); g.paint('#cfd6dc', 0.35, 0.6); g.box(0, H + 1.45, b.d / 2 + 2.6, b.w, 0.07, 0.07); }
  const c = Math.cos(b.yaw), q = Math.sin(b.yaw), s = track.project(b.x, b.z, -1).s; if (!low) for (let k = 0; k < b.w * 1.2 * spec.crowd; k++) { const X = site.rng.range(-b.w / 2, b.w / 2), Z = b.d / 2 + site.rng.range(-2.2, 2.3); st.person(s, b.x + c * X + q * Z, y + H + 0.38, b.z - q * X + c * Z, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), 0.5, 0.5, 0.5, 0.02); }
}
/** workshops of the racing teams round the airfield: metal walls, a strip of windows, roller doors */
function shed(st: Stage, b: Block, y: number, near: boolean) {
  const { site, atlas } = st, g = st.cellAt(b.x, b.z), h = clamp(b.h || (b.w > 30 ? 7 : 4.8), 4, 11), [lo] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2); g.frame(b.x, y, b.z, b.yaw); const c = site.rng.pick(['#c9cfd2', '#b4bcc0', '#dcdedc', '#8f9aa2', '#5e6a74']), flat = b.d > 24;
  g.paint(c, 0.6, 0.15, 0, 0.35).ao(0.75, 1); g.box(0, lo - y - 1, 0, b.w, h + y - lo + 1, b.d, Face.Sides); g.paint('#e3e6e7', 0.55, 0.15, 0, 0.8).ao(1, 1); if (flat) { g.box(0, h, 0, b.w + 0.3, 0.5, b.d + 0.3, Face.All); g.paint('#9aa3a9', 0.7, 0.2); for (let k = 0; k < 4; k++) g.box((k - 1.5) * b.w * 0.22, h + 0.5, (k % 2 ? 1 : -1) * b.d * 0.18, 3, 1.4, 2.2); } else g.gable(0, h, 0, b.w, b.d, b.d * 0.09, 0.4, c);
  const n = Math.floor(b.w / 7); for (const f of near ? [0, Math.PI] : [0]) g.sub(0, 0, 0, f, () => { for (let k = 0; k < n; k++) { const X = (k - (n - 1) / 2) * 7; if (k % 3 === 1) { g.paint('#eceeef', 0.6, 0.1).ao(0.9, 1); g.panel(X, 0, b.d / 2 + 0.03, 4.4, Math.min(4.2, h - 0.8)); } else { g.paint('#ffffff', 0.15, 0.3, 0.05, 0.1).ao(1, 1); g.panel(X, 0.9, b.d / 2 + 0.03, 5.8, 1.6, atlas.get('glass')); if (h > 6) g.panel(X, 4.0, b.d / 2 + 0.03, 5.8, 1.6, atlas.get('glass')); } } g.paint('#1f4fa3', 0.5).ao(1, 1); g.panel(0, h - 0.7, b.d / 2 + 0.04, b.w, 0.35); });
}
/** a hospitality unit: white panels, glass front, a flat canopy */
function cabin(st: Stage, b: Block, y: number) {
  const { site, atlas } = st, g = st.cellAt(b.x, b.z), [lo] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), n = Math.max(1, Math.round(b.w / 3.4)); g.frame(b.x, y, b.z, b.yaw); g.paint('#f0f1f0', 0.75, 0, 0, 0.6).ao(0.75, 1); g.box(0, lo - y - 1, 0, b.w, 3.3 + y - lo + 1, b.d, Face.Sides); g.paint('#dfe3e5', 0.6).ao(1, 1); g.box(0, 3.3, 0.8, b.w + 0.8, 0.25, b.d + 2.2, Face.All); for (let k = 0; k < n; k++) { g.paint('#ffffff', 0.13, 0.3, 0.08).ao(1, 1); g.panel((k - (n - 1) / 2) * (b.w / n), 0.3, b.d / 2 + 0.03, b.w / n - 0.3, 2.6, atlas.get('glass')); }
}
/** nothing is planted on a public lane (the ground itself shows it: engine/landmask.ts) */
function lane(st: Stage, r: readonly number[]) {
  const w = Math.max(2.4, r[0] / 10) / 2; for (let i = 2; i + 3 < r.length; i += 2) { const ax = r[i] / 10, az = r[i + 1] / 10, bx = r[i + 2] / 10, bz = r[i + 3] / 10, n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 4)); for (let k = 0; k <= n; k++) st.site.claim(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, w + 1.2); }
}

function marquee(st: Stage, x: number, z: number, yaw: number, w: number, d: number, tall = false) {
  const g = st.cellAt(x, z), y = st.site.ground(x, z), h = tall ? 3.6 : 2.6; g.frame(x, y, z, yaw); g.paint('#f4f5f3', 0.8, 0, 0.03, 0.05).ao(0.85, 1); g.box(0, -0.7, 0, w, h + 0.7, d, Face.Sides); g.paint('#ffffff', 0.13, 0.3, 0.08).ao(1, 1); if (w > 8) g.panel(0, 0.2, d / 2 + 0.03, w * 0.8, h * 0.8, st.atlas.get('glass')); g.paint('#fbfbf8', 0.8, 0, 0.03, 0.05).ao(1, 1); g.gable(0, h, 0, w + 0.2, d + 0.2, Math.min(w, d) * 0.2, 0.15, '#f1f2f0');
}
/** the working yards: behind the wing in rows of lorries and motorhomes, by the old pits, and white tents wherever a race weekend puts them */
function paddocks(st: Stage) {
  const { track, site, spec } = st, rng = site.rng, low = spec.tier === 'low', cols = ['#e8eaec', '#c5281f', '#1f2a33', '#dfe3e6', '#1f4fa3', '#2d8a7a', '#e8eaec', '#e6952a'];
  // [x, z of a corner row, heading of the rows, rows, length, spacing between rows, share of tents, share filled]
  const q = track.at(20, 0), H = Math.atan2(q.tx, q.tz);
  const yard = (x0: number, z0: number, a: number, rows: number, len: number, gap: number, tents: number, full: number) => {
    const ux = Math.sin(a), uz = Math.cos(a), vx = -Math.cos(a), vz = Math.sin(a);              // u runs along a row, v from row to row, to its right
    for (let r = 0; r < rows; r++) for (let u = 0; u < len;) {
      const tent = noise2(u * 0.03 + x0, r * 0.7 + z0, 13) < tents, w = tent ? rng.pick([10, 12, 15]) : 3.6, x = x0 + ux * (u + w / 2) + vx * r * gap, z = z0 + uz * (u + w / 2) + vz * r * gap, yaw = a + Math.PI / 2 + (r % 2 ? Math.PI : 0); u += w + (tent ? 2.5 : low ? 9 : 1.2); if (!rng.chance(full)) continue;
      const hw = w / 2, hd = tent ? 5 : 4.6; if (!site.freeBox(x, z, yaw, hw, hd, Occ.Built | Occ.Road)) continue; site.claimBox(x, z, yaw, hw, hd);
      if (tent) marquee(st, x, z, yaw, w, 9.4, w > 12); else vehicle(st.cellAt(x, z), x, site.ground(x, z) + 0.06, z, yaw, rng.chance(0.82) ? 'truck' : rng.chance(0.5) ? 'bus' : 'van', rng.pick(cols));
    }
  };
  const w0 = track.at(track.length - 120, -70); yard(w0.x, w0.z, H, low ? 2 : 4, 300, 17, 0.28, 0.9);
  yard(-60, -758, -1.52, low ? 1 : 3, 250, 15, 0.2, 0.8); yard(290, -640, 0.02, low ? 1 : 3, 240, 16, 0.5, 0.75); yard(560, -10, 0.12, low ? 1 : 2, 110, 15, 0.7, 0.9); yard(-265, 505, 2.52, low ? 1 : 2, 120, 15, 0.5, 0.9); yard(150, 215, -0.35, 2, 110, 16, 0.4, 0.8); yard(-470, -330, 1.52, low ? 1 : 3, 90, 16, 0.8, 0.8); yard(-90, 45, 1.75, low ? 1 : 2, 100, 14, 0.8, 0.85);
}

/** the summer fair in the middle: a big wheel, a stage, rows of stalls, and on the old runway the helicopters guests came in */
function fair(st: Stage) {
  const { site, spec, track } = st, rng = site.rng, low = spec.tier === 'low', person = (x: number, z: number, y: number) => st.person(track.project(x, z, -1).s, x, y, z, rng.range(1.6, 1.85), rng.int(0, 31) / 32, 0, 0.5, rng.next(), 0.5, 0.5, 0.5, 0);
  { // the wheel, 38 m
    const x = -38, z = -398, R = 17, H = 20.5, y = site.ground(x, z), g = st.cellAt(x, z), n = low ? 12 : 24, yaw = 0.75; site.claimBox(x, z, yaw, 13, 9); g.frame(x, y, z, yaw); const p = (a: number, r: number): [number, number] => [Math.cos(a) * r, H + Math.sin(a) * r];
    g.paint('#f0f2f3', 0.45, 0.3).ao(1, 1); for (const e of [-1, 1]) { for (const l of [-1, 1]) g.beam(l * 8.5, 0, e * 4.6, 0, H, e * 1.5, 0.5, 0.5); for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, b = ((k + 1) / n) * 6.2832, [ax, ay] = p(a, R), [bx, by] = p(b, R), [cx, cy] = p(a, R - 1.6), [dx, dy] = p(b, R - 1.6); g.beam(ax, ay, e * 1.1, bx, by, e * 1.1, 0.2, 0.2); if (!low) { g.beam(cx, cy, e * 1.1, dx, dy, e * 1.1, 0.14, 0.14); g.beam(ax, ay, e * 1.1, dx, dy, e * 1.1, 0.1, 0.1); } if (k % 2 === 0) g.beam(0, H, e * 1.0, ax, ay, e * 1.1, 0.12, 0.12); } }
    g.paint('#1f4fa3', 0.4, 0.2); g.box(0, H - 0.9, 0, 1.8, 1.8, 3.6, Face.All); g.box(0, 0, 0, 20, 0.8, 9, Face.NoBottom);
    for (let k = 0; k < n; k++) { const [ax, ay] = p((k / n) * 6.2832, R + 0.1); g.paint(['#c5302c', '#1f4fa3', '#e8a53a', '#f2f4f5'][k % 4], 0.45, 0.1).ao(1, 1); g.box(ax, ay - 2.3, 0, 1.7, 0.95, 1.7, Face.All); g.box(ax, ay - 0.35, 0, 1.9, 0.22, 1.9, Face.All); g.paint('#ffffff', 0.12, 0.3, 0.05).ao(1, 1); g.box(ax, ay - 1.35, 0, 1.6, 1.0, 1.6, Face.Sides); }
  }
  { // the stage
    const x = 30, z = -318, y = site.ground(x, z), g = st.cellAt(x, z), yaw = -2.5; site.claimBox(x, z, yaw, 17, 10); g.frame(x, y, z, yaw); g.paint('#20252b', 0.7).ao(0.8, 1); g.box(0, -0.5, 0, 30, 2.1, 14, Face.NoBottom); g.box(0, 1.6, -6.6, 24, 9.6, 0.5, Face.All); g.paint('#8d969d', 0.5, 0.5); for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(a * 13.5, 0, b * 6.4, 0.7, 12.4, 0.7, Face.Sides); g.paint('#1a1f26', 0.6); g.quad(-15.5, 11.6, 8.4, 15.5, 11.6, 8.4, 15.5, 13.4, -7.4, -15.5, 13.4, -7.4); g.quad(15.5, 11.5, 8.4, -15.5, 11.5, 8.4, -15.5, 13.3, -7.4, 15.5, 13.3, -7.4); g.box(0, 11.2, 8.4, 31, 0.9, 0.4, Face.All); for (const a of [-1, 1]) g.box(a * 12.6, 1.6, 6.4, 2.2, 7, 1.4, Face.All);
    st.screen(g, 0, 3.6, -6.2, 13, 6.2, 8, 1, 1.4, '#ffffff', 'live'); for (const a of [-1, 1]) { g.paint('#1b1e24', 0.6, 0.3).ao(0.8, 1); g.box(a * 18.6, 0, 3.6, 5.9, 10.4, 0.6, Face.All); st.screen(g, a * 18.6, 6.2, 3.95, 5.4, 3.4, 8, 0, 1.4, '#ffffff', 'live'); } g.paint('#ffffff', 0.45, 0, 0.2).ao(1, 1); g.panel(0, 11.25, 8.63, 6.6, 0.82, st.atlas.get('title'));
    if (!low) { const c = Math.cos(yaw), s = Math.sin(yaw); for (let k = 0; k < 620 * spec.crowd; k++) { const v = 11 + rng.next() ** 1.4 * 34, u = rng.range(-0.55, 0.55) * (18 + v), X = x + c * u + s * v, Z = z - s * u + c * v; if (site.free(X, Z, 1, Occ.Road | Occ.Built)) person(X, Z, site.drawn(X, Z) - 0.05); } }
  }
  // stalls with striped roofs: along the ways behind the stands and round the wheel
  for (const [k, hex] of [['stallA', '#c5302c'], ['stallB', '#1f4fa3'], ['stallC', '#e8a53a']] as const) st.propKind(k, 700, (g) => { g.paint('#f1f1ec', 0.75).ao(0.7, 1); g.box(0, -0.3, -0.3, 4.4, 1.35, 2.2, Face.NoBottom); g.box(0, 1.0, -1.25, 4.4, 1.5, 0.12, Face.All); for (const e of [-1, 1]) { g.box(e * 2.15, 1.0, -0.3, 0.1, 1.5, 2.2, Face.All); g.box(e * 2.15, -0.3, 1.5, 0.07, 2.9, 0.07, Face.Sides); } g.paint('#2a2f35', 0.8).ao(0.6, 0.8); g.panel(0, 1.05, -1.15, 4.2, 1.4); for (let q = 0; q < 6; q++) { g.paint(q % 2 ? '#f4f4ef' : hex, 0.8).ao(1, 1); const a = -2.5 + (q * 5) / 6, b = a + 5 / 6; g.quad(a, 2.55, 1.75, b, 2.55, 1.75, b, 3.15, -0.2, a, 3.15, -0.2).quad(b, 2.55, -1.5, a, 2.55, -1.5, a, 3.15, -0.2, b, 3.15, -0.2); g.quad(a, 2.25, 1.76, b, 2.25, 1.76, b, 2.55, 1.76, a, 2.55, 1.76); } });
  const row = (x: number, z: number, a: number, n: number) => { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < n; k++) { const u = k * 6.2, X = x + c * u, Z = z - s * u; if (!site.freeBox(X, Z, a, 2.8, 2.4, Occ.Road | Occ.Built)) continue; site.claimBox(X, Z, a, 3, 2.6); st.prop(rng.pick(['stallA', 'stallB', 'stallC']), X, site.ground(X, Z), Z, a, 1, 1, 1, rng.range(0.9, 1.05)); if (!low) for (let q = 0; q < 5 * spec.crowd; q++) { const v = rng.range(2.4, 7), w = rng.range(-3, 3); person(X + c * w + s * v, Z - s * w + c * v, site.drawn(X + c * w + s * v, Z - s * w + c * v) - 0.05); } } };
  row(-75, -372, 0.75, 9); row(-60, -350, 0.75, 9); row(-15, -442, 2.5, 7); row(230, -940, 0.06, 14); row(500, -870, -1.2, 11); row(612, -120, -1.45, 12); row(-60, 962, 0.05, 12); row(-640, 470, 1.4, 12); row(-470, 690, -0.7, 11); row(-60, -165, 0.2, 10); row(-420, -455, -1.0, 9); row(330, 300, 1.1, 12);
  // helicopters
  st.propKind('heli', 900, (g) => { g.paint('#1d3557', 0.25, 0.3, 0, 0.1).ao(0.75, 1); g.box(0, 0.75, 0.2, 1.7, 1.55, 3.6, Face.All); g.box(0, 1.35, -3.9, 0.5, 0.6, 4.8, Face.All); g.box(0, 1.3, -6.1, 0.14, 1.8, 0.9, Face.All); g.box(0, 2.3, 0, 1.0, 0.5, 2.0, Face.All); g.paint('#e8a53a', 0.4); g.box(0, 1.1, 0.2, 1.72, 0.16, 3.62, Face.Sides); g.paint('#10161c', 0.1, 0.5).ao(1, 1); g.quad(-0.84, 1.0, 2.02, 0.84, 1.0, 2.02, 0.7, 2.28, 1.3, -0.7, 2.28, 1.3); for (const e of [-1, 1]) g.sub(e * 0.862, 0, 0.4, (e * Math.PI) / 2, () => g.panel(0, 1.4, 0, 2.6, 0.75)); g.paint('#c9ced2', 0.4, 0.5); g.box(0, 2.8, 0, 0.16, 0.5, 0.16, Face.Sides); for (const a of [0.4, 1.45]) g.sub(0, 3.28, 0, a, () => g.box(0, 0, 0, 10.4, 0.05, 0.3, Face.All)); for (const e of [-1, 1]) { g.box(e * 0.95, 0.12, 0.2, 0.1, 0.1, 3.8, Face.All); g.box(e * 0.85, 0.12, 0.9, 0.08, 0.7, 0.08, Face.Sides); g.box(e * 0.85, 0.12, -0.7, 0.08, 0.7, 0.08, Face.Sides); } });
  for (let k = 0; k < (low ? 4 : 11); k++) { const t = k * 19, x = 172 - t * 0.86, z = 26 + t * 0.52; if (site.free(x, z, 7, Occ.Road | Occ.Built)) { site.claim(x, z, 6); st.prop('heli', x, site.ground(x, z), z, 0.55 + rng.range(-0.15, 0.15), 1, 1, 1, rng.range(0.8, 1.3)); } }
}
/** tall narrow banners behind the rail of the straights: they stream past and give the flat land something upright */
function feathers(st: Stage) {
  const { track, site, spec } = st, low = spec.tier === 'low', p = blankSample();
  for (const [k, hex, two] of [['featherA', '#1f4fa3', '#f2f4f5'], ['featherB', '#c5302c', '#f2f4f5'], ['featherC', '#e8a53a', '#14233d']] as const) st.propKind(k, 420, (g) => { g.paint('#c9ced2', 0.4, 0.5).ao(1, 1); g.box(-0.42, -0.3, 0, 0.06, 5.3, 0.06, 15); for (const e of [0, Math.PI]) g.sub(0, 0, 0, e, () => { const m = e ? -1 : 1; for (let q = 0; q < 5; q++) { g.paint(q === 3 ? two : hex, 0.75, 0, 0.03, 0.1).ao(1, 1); g.flag = 0.04 + q * 0.03; g.panel(m * 0.02, 0.9 + q * 0.8, 0.02, 0.84 - (q === 4 ? 0.24 : 0), 0.8); } g.flag = 0; }); });
  let n = 0; for (const [side, a, b, gap] of [[1, 1170, 1520, 17], [-1, 1160, 1700, 23], [1, 4180, 4860, 23], [-1, 4180, 4800, 29], [1, 2500, 2900, 21], [-1, 3140, 3420, 23], [1, 3160, 3400, 19], [-1, 5060, 5290, 19], [1, 5090, 5400, 23], [-1, 300, 640, 25], [1, 380, 640, 19], [-1, 1960, 2300, 19]] as const) for (let s = a; s < b; s += gap * (low ? 2 : 1)) { const g = Math.floor(n++ / 4) % 3, d = site.wall(s, side) + 3.4; track.at(s, side * d, p); if (!site.free(p.x, p.z, 0.8, Occ.Road | Occ.Built)) continue; st.prop(['featherA', 'featherB', 'featherC'][g], p.x, site.ground(p.x, p.z), p.z, Math.atan2(-p.tx, -p.tz), 1, 1, 1, 1); }
}

/** people who came for the whole weekend: tents and vans in loose rows, flags on poles, a few of the owners about */
function camps(st: Stage) {
  const { site, spec, track } = st, rng = site.rng, low = spec.tier === 'low';
  const tent = (hex: string, w: number, l: number, h: number) => (g: Geo) => { g.paint(hex, 0.85, 0, 0.02, 0).ao(0.8, 1); const a = w / 2, b = l / 2, r = b * 0.45; for (const e of [-1, 1]) { const f = e > 0; g.quad(e * a, 0, f ? b : -b, e * a, 0, f ? -b : b, e * a * 0.55, h * 0.78, f ? -r * 1.3 : r * 1.3, e * a * 0.55, h * 0.78, f ? r * 1.3 : -r * 1.3); g.quad(e * a * 0.55, h * 0.78, f ? r * 1.3 : -r * 1.3, e * a * 0.55, h * 0.78, f ? -r * 1.3 : r * 1.3, 0, h, f ? -r : r, 0, h, f ? r : -r); g.quad(f ? -a : a, 0, e * b, f ? a : -a, 0, e * b, (f ? a : -a) * 0.55, h * 0.78, e * r * 1.3, (f ? -a : a) * 0.55, h * 0.78, e * r * 1.3); g.tri3((f ? -a : a) * 0.55, h * 0.78, e * r * 1.3, (f ? a : -a) * 0.55, h * 0.78, e * r * 1.3, 0, h, e * r); } g.paint('#2a2f33', 0.9).ao(1, 1); g.tri3(-a * 0.35, 0.02, b + 0.02, a * 0.35, 0.02, b + 0.02, 0, h * 0.62, b * 0.62 + 0.02); };
  const kinds: [string, string, number, number, number][] = [['tentA', '#3f7d58', 2.6, 4.2, 1.7], ['tentB', '#c96a2b', 2.4, 3.4, 1.5], ['tentC', '#2f5f9a', 3.2, 5.4, 2.0], ['tentD', '#b9bdb2', 2.8, 4.6, 1.8]]; for (const [n, hex, w, l, h] of kinds) st.propKind(n, 560, tent(hex, w, l, h));
  st.propKind('camper', 760, (g) => { g.paint('#f1f2f0', 0.5, 0.05, 0.03, 0).ao(0.8, 1); g.box(0, 0.4, -0.5, 2.2, 2.3, 4.6); g.box(0, 0.4, 2.3, 2.1, 1.1, 1.2); g.paint('#10161c', 0.12, 0.4).ao(1, 1); g.quad(-1, 1.5, 2.9, 1, 1.5, 2.9, 0.95, 2.35, 1.85, -0.95, 2.35, 1.85); for (const e of [-1, 1]) g.sub(e * 1.11, 0, -0.4, (e * Math.PI) / 2, () => g.panel(0, 1.4, 0, 2.6, 0.7)); g.paint('#1f4fa3', 0.5); for (const e of [-1, 1]) g.sub(e * 1.115, 0, -0.4, (e * Math.PI) / 2, () => g.panel(0, 0.9, 0, 4.4, 0.18)); });
  /** a flag of four cloths on its pole; `cloth` paints the k-th of them */
  const flag = (cloth: (g: Geo, k: number, x: number, w: number, y: number) => void) => (g: Geo) => { g.paint('#d8dadd', 0.5, 0.4).ao(1, 1); g.box(0, -0.3, 0, 0.07, 6.3, 0.07, 15); for (const e of [0, Math.PI]) g.sub(0, 0, 0, e, () => { for (let k = 0; k < 4; k++) { g.flag = 0.05 + k * 0.3; cloth(g, k, (e ? -1 : 1) * (0.25 + k * 0.42), 0.42, 4.7); } g.flag = 0; }); };
  const white = (g: Geo) => g.paint('#f2f3f1', 0.8, 0, 0.03, 0.1).ao(1, 1), red = (g: Geo) => g.paint('#c3202a', 0.8, 0, 0.02, 0.1).ao(1, 1);
  st.propKind('poleA', 620, flag((g, k, x, w, y) => { white(g); g.panel(x, y, 0.01, w, 1.15); red(g); g.panel(x, y + 0.47, 0.014, w, 0.21); if (k === 1) g.panel(x + (x > 0 ? 1 : -1) * w * 0.3, y, 0.013, 0.17, 1.15); }));
  st.propKind('poleB', 620, flag((g, k, x, w, y) => { g.paint(k < 2 ? '#1d6b62' : '#eef0ee', 0.8, 0, 0.03, 0.1).ao(1, 1); g.panel(x, y, 0.01, w, 1.15); }));
  st.propKind('poleC', 620, flag((g, _k, x, w, y) => { for (let q = 0; q < 3; q++) { g.paint(['#e98a1f', '#14233d', '#e98a1f'][q], 0.8, 0, 0.03, 0.1).ao(1, 1); g.panel(x, y + q * 0.38, 0.01, w, 0.39); } }));
  // camp grounds round the lap: middle, half sizes, heading. The first four are the big ones one sees from the road
  const grounds: [number, number, number, number, number][] = [[430, 330, 95, 70, 0.5], [-120, 975, 120, 34, 0.12], [560, 470, 90, 60, 0.28], [360, 660, 60, 110, 0.3], [-800, -330, 70, 110, 0], [820, -330, 90, 100, 0.4], [-330, 850, 70, 60, 0.7], [-760, -860, 90, 70, 0.1], [860, 130, 110, 120, 0.2], [610, 200, 60, 40, 0.3]];
  let left = low ? 170 : spec.tier === 'medium' ? 620 : 1150; const each = left / grounds.length * 1.5;
  for (const [x, z, a, b, yaw] of grounds) {
    const c = Math.cos(yaw), s = Math.sin(yaw); let here = each;
    for (let v = -b, r = 0; v < b; v += r++ % 2 ? 9.5 : 6.5) for (let u = -a; u < a; u += rng.range(4.2, 7)) {
      if (here <= 0 || left <= 0) break; if (noise2(u * 0.03 + x, v * 0.03 + z, 3) < 0.34) continue; const X = x + c * u + s * v, Z = z - s * u + c * v; if (!site.free(X, Z, 3) || site.behind(X, Z) < 14) continue; const y = site.ground(X, Z), k = rng.next(); site.claim(X, Z, 2); here--; left--;
      st.prop(k < 0.24 ? 'camper' : rng.pick(kinds)[0], X, y, Z, yaw + (r % 2 ? 0 : Math.PI) + rng.range(-0.12, 0.12), rng.range(0.9, 1.15), rng.range(0.9, 1.1), rng.range(0.9, 1.15), rng.range(0.8, 1.15)); if (rng.chance(0.14)) st.prop(rng.pick(['poleA', 'poleA', 'poleB', 'poleC']), X + 2.6, y, Z, rng.range(-0.5, 0.5), 1, rng.range(0.8, 1.2), 1, rng.range(0.6, 1.1));
      if (!low && k > 0.5) st.person(track.project(X, Z, -1).s, X + 2.4, site.drawn(X + 2.4, Z + 1.4) - 0.05, Z + 1.4, rng.range(1.6, 1.85), rng.int(0, 31) / 32, 0, 0.5, rng.next(), 0.5, 0.5, 0.5, 0);
    }
  }
}

const PAINTS: [string, string][] = [['car0', '#c9cdd1'], ['car1', '#23272c'], ['car2', '#9c2720'], ['car3', '#2c4a73'], ['car4', '#e9ebec']];
/** the old runways and hardstandings are car parks this weekend */
function carParks(st: Stage) {
  const { site, spec, track } = st, rng = site.rng, p = blankSample(); if (spec.tier === 'low') return;
  for (const [n, hex] of PAINTS) st.propKind(n, 620, (g) => { g.paint(hex, 0.3, 0.3, 0, 0.1).ao(0.55, 1); g.box(0, 0.32, 0, 1.76, 0.56, 4.3); g.paint('#10151a', 0.12, 0.4).ao(1, 1); const a = 0.86, h = 1.46; g.quad(-0.8, a, 1.0, 0.8, a, 1.0, 0.64, h, 0.35, -0.64, h, 0.35).quad(0.8, a, -2.0, -0.8, a, -2.0, -0.64, h, -1.6, 0.64, h, -1.6).quad(0.8, a, 1.0, 0.8, a, -2.0, 0.64, h, -1.6, 0.64, h, 0.35).quad(-0.8, a, -2.0, -0.8, a, 1.0, -0.64, h, 0.35, -0.64, h, -1.6); g.paint(hex, 0.3, 0.3); g.quad(-0.64, h, 0.35, 0.64, h, 0.35, 0.64, h, -1.6, -0.64, h, -1.6); });
  let all = spec.tier === 'medium' ? 1300 : 2600;
  const fill = (lot: readonly number[], share: number) => {
    const n = lot.length / 2; let k = 0, best = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(lot[j * 2] - lot[i * 2], lot[j * 2 + 1] - lot[i * 2 + 1]); if (l > best) { best = l; k = i; } x0 = Math.min(x0, lot[i * 2] / 10); x1 = Math.max(x1, lot[i * 2] / 10); z0 = Math.min(z0, lot[i * 2 + 1] / 10); z1 = Math.max(z1, lot[i * 2 + 1] / 10); }
    const j = (k + 1) % n, ux = (lot[j * 2] - lot[k * 2]) / best, uz = (lot[j * 2 + 1] - lot[k * 2 + 1]) / best, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2, near = track.project(cx, cz, -1, p), off = Math.hypot(cx - track.x[near.i], cz - track.z[near.i]), full = off < 260 ? share : share * 0.55, yaw = Math.atan2(-uz, ux); let left = Math.min(all, spec.tier === 'medium' ? 110 : 230);
    const inside = (x: number, z: number) => { let c = false; for (let i = 0, q = n - 1; i < n; q = i++) { const ax = lot[i * 2] / 10, az = lot[i * 2 + 1] / 10, bx = lot[q * 2] / 10, bz = lot[q * 2 + 1] / 10; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; };
    for (let v = -R, r = 0; v < R; v += r++ % 2 ? 11.2 : 5.2) for (let u = -R; u < R && left > 0; u += 2.75) { const x = cx + ux * u - uz * v, z = cz + uz * u + ux * v; if (!inside(x, z) || !rng.chance(full * (0.65 + 0.5 * Math.sin(u * 0.13 + r))) || !site.free(x, z, 2, Occ.Road | Occ.Built)) continue; st.prop(PAINTS[rng.chance(0.3) ? 0 : rng.int(1, 4)][0], x, site.ground(x, z) + 0.03, z, yaw + (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.04, 0.04), 1, rng.range(0.95, 1.16), rng.range(0.92, 1.06), rng.range(0.75, 1.1)); left--; all--; }
  };
  const near = (l: readonly number[]) => { let x = 0, z = 0; for (let i = 0; i < l.length; i += 2) { x += l[i]; z += l[i + 1]; } x /= l.length * 5; z /= l.length * 5; const q = track.project(x, z, -1, p); return Math.hypot(x - track.x[q.i], z - track.z[q.i]); };
  // hardstandings near the lap that the map does not call car parks: outside the hangar straight, inside it, behind the far corner
  for (const r of [[2250, 5400, 2900, 4300, 3150, 4420, 2500, 5520], [4950, 1200, 6200, 1150, 6250, 2050, 5050, 2100], [600, 5300, 1000, 4450, 1330, 4600, 930, 5450], [-1600, 9550, 600, 9400, 600, 9700, -1600, 9850], [4700, -7600, 4950, -7600, 5000, -6400, 4760, -6400]]) fill(r, 0.7);
  for (const lot of [...track.survey!.lots, ...(track.survey!.meadows ?? [])].sort((a, b) => near(a) - near(b))) if (lot.length >= 6) fill(lot, 0.7);
}

/** hawthorn along the lanes and field edges, with an oak left standing here and there */
function hedges(st: Stage, P: PlantSet) {
  const { site, spec } = st, rng = site.rng, low = spec.tier === 'low', K = P.kinds, step = low ? 6.4 : 3.3;
  for (const l of SILVERSTONE_DATA.hedges as readonly (readonly number[])[]) for (let i = 0; i + 3 < l.length; i += 2) {
    const ax = l[i] / 10, az = l[i + 1] / 10, bx = l[i + 2] / 10, bz = l[i + 3] / 10, len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / step), yaw = Math.atan2(-(bz - az), bx - ax);
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = lerp(ax, bx, t) + rng.range(-0.3, 0.3), z = lerp(az, bz, t) + rng.range(-0.3, 0.3); if (!site.free(x, z, 1.4, Occ.Road | Occ.Built)) continue; const g = rng.range(0.78, 1.05); st.plant(K.hedge, x, site.ground(x, z) - 0.2, z, rng.range(0.95, 1.25) * (low ? 1.7 : 1), yaw + (rng.chance(0.5) ? Math.PI : 0), [g * 0.92, g, g * 0.78], 0, rng.range(0.8, 1.15) / (low ? 1.6 : 1)); if (rng.chance(0.09)) st.plant(K.oak, x, site.ground(x, z) - 0.2, z, rng.range(0.6, 1), rng.range(0, 6.28), [g * 0.95, g, g * 0.8]); }
  }
}

/** woods as high as they were measured, single oaks and ashes where the canopy shows them, bushes on the banks */
async function plants(st: Stage, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec } = st, rng = site.rng, low = spec.tier === 'low', K = P.kinds, W = track.survey!.wood, C = W.cell, p = blankSample(), at = (ix: number, iz: number) => (ix < 0 || iz < 0 || ix >= W.w || iz >= W.h ? 0 : W.tall[iz * W.w + ix]); let n = 0;
  const lone = new Uint8Array(W.w * W.h), rle = unpack(SILVERSTONE_DATA.wood.rows, 1, false); for (let i = 0, o = 0; i < rle.length; i += 2) { lone.fill(rle[i], o, o + rle[i + 1]); o += rle[i + 1]; }
  const tree = (x: number, z: number, h: number, inner: number, tall: boolean) => { const g = rng.range(0.76, 1.12), yaw = rng.range(0, 6.28), y = site.ground(x, z) - 0.2; if (rng.chance(tall ? 0.42 : 0.3)) st.plant(K.ash, x, y, z, (h / K.ash.height) * inner, yaw, [g * 0.98, g * 1.03, g * 0.84], 0, 1.05 / inner); else st.plant(K.oak, x, y, z, (h / K.oak.height) * inner, yaw, [g * 0.94, g * 0.98, g * 0.8], 0, 1.04 / inner); n++; };
  for (let iz = 0; iz < W.h; iz++) {
    if (iz % 24 === 0) await breathe();
    for (let ix = 0; ix < W.w; ix++) {
      const t = at(ix, iz), l = lone[iz * W.w + ix]; if (!t && !l) continue; const x0 = W.x0 + (ix + 0.5) * C, z0 = W.z0 + (iz + 0.5) * C;
      if (!t) { const x = x0 + rng.range(-0.35, 0.35) * C, z = z0 + rng.range(-0.35, 0.35) * C; if ((!low || rng.chance(0.55)) && site.free(x, z, 1.4, Occ.Road | Occ.Verge | Occ.Built)) tree(x, z, clamp((l - rng.next() * 0.6) * 5, 3.5, 20), 1, false); continue; }
      track.project(x0, z0, -1, p); const out = Math.hypot(x0 - track.x[p.i], z0 - track.z[p.i]) - (p.d > 0 ? track.wallL[p.i] : track.wallR[p.i]), rim = !at(ix - 1, iz) || !at(ix + 1, iz) || !at(ix, iz - 1) || !at(ix, iz + 1), odd = (ix + iz * 2) % 5;
      const want = out < 30 ? (low ? 1.2 : 2.6) : out < ROOF_FROM + 24 ? (low ? 0.8 : 2.0) : rim ? (low ? 0.8 : out < 420 ? 1.7 : 1.0) : out < 300 ? (odd < 3 ? 0 : low ? 0.6 : 0.9) : 0;
      for (let k = want; k > 0; k--) { if (k < 1 && !rng.chance(k)) break; const x = x0 + rng.range(-0.5, 0.5) * C, z = z0 + rng.range(-0.5, 0.5) * C; if (!site.free(x, z, 1.4, Occ.Road | Occ.Verge | Occ.Built)) continue; const h = clamp((t - rng.next() * 0.75) * 5, 3, 27), inner = out > 90 && !rim ? 1.3 : 1; if (W.spruce[iz * W.w + ix] && rng.chance(0.8)) { const g = rng.range(0.62, 0.95); st.plant(K.conifer, x, site.ground(x, z) - 0.2, z, Math.max(0.5, (h / 15) * 0.85), rng.range(0, 6.28), [g * 0.86, g * 0.93, g * 0.86], 0, 1.2); n++; } else tree(x, z, h, inner, true); }
    }
  }
  st.marks.trees = [n, 0, 0];
  for (let q = 0; q < (low ? 150 : 620); q++) { const s = rng.next() * track.length, side = rng.chance(0.5) ? 1 : -1, d = site.wall(s, side) + rng.range(5, 34); track.at(s, side * d, p); if (site.pitSide(s, side, 20) || !site.free(p.x, p.z, 2) || noise2(p.x / 60, p.z / 60, 9) < 0.5) continue; const g = rng.range(0.8, 1.05); st.plant(rng.chance(0.75) ? K.bush : K.oak, p.x, site.ground(p.x, p.z) - 0.25, p.z, rng.range(0.4, 0.95) * (rng.chance(0.2) ? 0.6 : 1), rng.range(0, 6.28), [g * 0.92, g, g * 0.78]); }
}
