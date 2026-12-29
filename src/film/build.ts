/**
 * The set of the loading film: the first kilometre and a half of the chosen circuit, reduced to simple shapes. Made in the worker
 * from the same Track the race uses, so road, corners, kerbs and barriers are the real ones; what stands beside it is one flat
 * colour per face, and the shader gives it its texture. It is what one sees through the door of the garage and along the pit lane.
 */
import { CAPE } from '../track/cape';
import { Rng, clamp, lerp, loopDelta, mod, noise2, smoothstep } from '../core/math';
import { PALETTES } from '../render/engine/palette';
import { Surface, blankSample, type Track, type TrackSample } from '../track/track';
import { TEAMS } from '../data/teams';
import { heights, setEnd } from './plot';

/** what a face is made of */
export const K = { road: 0, kerb: 1, grass: 2, gravel: 3, pave: 4, wall: 5, facade: 6, roof: 7, leaf: 8, sign: 9, crowd: 10, water: 11, plain: 12, bark: 13 } as const;
export const STRIDE = 36;
export interface FilmSet {
  verts: Uint8Array; index: Uint32Array;
  /** indices up to here lie on the ground and throw no shadow */
  flat: number;
  /** x, y, z, size, r, g, b, kind (0 halo, 1 halo with a cone of light under it) */
  glows: Float32Array;
  /** the film may be driven between these distances */
  from: number; to: number;
}
type V = [number, number, number];
const rgb = (h: string): V => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as V;
/** palettes hold linear light, faces hold display values */
const lin = (c: readonly number[], k = 1): V => c.map((v) => Math.pow(v * k, 1 / 2.2)) as V;

class Geo {
  private ab = new ArrayBuffer(STRIDE * 65536); private f = new Float32Array(this.ab); private b = new Uint8Array(this.ab); private i8 = new Int8Array(this.ab);
  n = 0; idx: number[] = [];
  col: V = [1, 1, 1]; kind: number = K.plain; seed = 0; glow = 0; a = 0; base = 0;
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, w = 0): number {
    if ((this.n + 1) * STRIDE > this.ab.byteLength) { const o = this.b; this.ab = new ArrayBuffer(o.byteLength * 2); this.f = new Float32Array(this.ab); this.b = new Uint8Array(this.ab); this.i8 = new Int8Array(this.ab); this.b.set(o); }
    const i = this.n * 9, o = this.n * STRIDE, f = this.f, l = 127 / (Math.hypot(nx, ny, nz) || 1);
    f[i] = x; f[i + 1] = y; f[i + 2] = z; f[i + 3] = u; f[i + 4] = w; f[i + 5] = this.base;
    this.i8[o + 24] = nx * l; this.i8[o + 25] = ny * l; this.i8[o + 26] = nz * l;
    for (let k = 0; k < 3; k++) this.b[o + 28 + k] = clamp(this.col[k], 0, 1) * 255; this.b[o + 31] = this.a * 255;
    this.b[o + 32] = this.kind; this.b[o + 33] = this.seed * 255; this.b[o + 34] = this.glow * 255;
    return this.n++;
  }
  quad(a: V, b: V, c: V, d: V, n: V, u0 = 0, w0 = 0, u1 = 1, w1 = 1) {
    const i = this.v(...a, ...n, u0, w0); this.v(...b, ...n, u1, w0); this.v(...c, ...n, u1, w1); this.v(...d, ...n, u0, w1); this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  done() { return { verts: this.b.slice(0, this.n * STRIDE), index: Uint32Array.from(this.idx) }; }
}

/** upright box; the turned x axis is its width */
function box(g: Geo, x: number, z: number, y0: number, y1: number, yaw: number, w: number, d: number, o: { side?: number; top?: number; topCol?: V; u?: number; noTop?: boolean } = {}) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number, y: number): V => [x + a * c + b * s, y, z - a * s + b * c], N = (a: number, b: number): V => [a * c + b * s, 0, -a * s + b * c];
  const W = w / 2, D = d / 2, h = y1 - y0, k = g.kind, col = g.col; if (o.side !== undefined) g.kind = o.side;
  g.quad(P(W, D, y0), P(-W, D, y0), P(-W, D, y1), P(W, D, y1), N(0, 1), 0, 0, w, h); g.quad(P(-W, -D, y0), P(W, -D, y0), P(W, -D, y1), P(-W, -D, y1), N(0, -1), 0, 0, w, h);
  g.quad(P(W, -D, y0), P(W, D, y0), P(W, D, y1), P(W, -D, y1), N(1, 0), 0, 0, d, h); g.quad(P(-W, D, y0), P(-W, -D, y0), P(-W, -D, y1), P(-W, D, y1), N(-1, 0), 0, 0, d, h);
  if (!o.noTop) { g.kind = o.top ?? K.roof; if (o.topCol) g.col = o.topCol; g.quad(P(-W, -D, y1), P(W, -D, y1), P(W, D, y1), P(-W, D, y1), [0, 1, 0], 0, 0, w, d); }
  g.kind = k; g.col = col;
}
/** pitched roof over a box, ridge along the width */
function gable(g: Geo, x: number, z: number, y: number, yaw: number, w: number, d: number, h: number, over: number, roof: V) {
  const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number, q: number): V => [x + a * c + b * s, q, z - a * s + b * c], W = w / 2 + over, D = d / 2 + over, k = g.kind, col = g.col, dr = (h * over) / (d / 2);
  g.kind = K.facade; const E = w / 2; for (const e of [1, -1]) { const n: V = [e * c, 0, -e * s], i = g.v(...P(e * E, d / 2, y), ...n, 0, 0); g.v(...P(e * E, -d / 2, y), ...n, 0, 0); g.v(...P(e * E, 0, y + h), ...n, 0, 0); g.idx.push(i, i + 1, i + 2); }
  g.kind = K.roof; g.col = roof; for (const e of [1, -1]) g.quad(P(-W, e * D, y - dr), P(W, e * D, y - dr), P(W, 0, y + h), P(-W, 0, y + h), [e * s * h, d / 2, e * c * h], 0, 0, w, D);
  g.kind = k; g.col = col;
}
function cone(g: Geo, x: number, z: number, y0: number, y1: number, r0: number, r1: number, n: number, twist = 0) {
  const sl = (r0 - r1) / Math.max(0.01, y1 - y0);
  for (let i = 0; i < n; i++) {
    const a = twist + (i / n) * 6.2832, b = twist + ((i + 1) / n) * 6.2832, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const k = g.v(x + ca * r0, y0, z + sa * r0, ca, sl, sa, i / n, 0); g.v(x + cb * r0, y0, z + sb * r0, cb, sl, sb, (i + 1) / n, 0); g.v(x + cb * r1, y1, z + sb * r1, cb, sl, sb, (i + 1) / n, 1); g.v(x + ca * r1, y1, z + sa * r1, ca, sl, sa, i / n, 1); g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
}
const ICO: V[] = [], ICOF: number[] = [];
{ const t = (1 + Math.sqrt(5)) / 2, l = Math.hypot(1, t); for (const [a, b, c] of [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]) ICO.push([a / l, b / l, c / l]);
  ICOF.push(0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1); }
function blob(g: Geo, x: number, y: number, z: number, rx: number, ry: number, turn: number) {
  const c = Math.cos(turn), s = Math.sin(turn), k = g.n; for (const [a, b, d] of ICO) { const p = a * c + d * s, q = -a * s + d * c; g.v(x + p * rx, y + b * ry, z + q * rx, p / rx, b / ry, q / rx, a, b); }
  for (const i of ICOF) g.idx.push(k + i);
}

/** the glow of a shop window: the shader puts frames and shelves into whatever carries exactly this one */
const SHOP = 0.42;
export function buildSet(t: Track, tierLow: boolean): FilmSet {
  const g = new Geo(), rng = new Rng(77), theme = t.def.theme, pal = PALETTES[theme], L = t.length, S0 = -470, S1 = setEnd(t), smp = blankSample(), glows: number[] = [], open = !!t.inner;
  const at = (s: number, d: number, o: TrackSample = smp) => t.at(mod(s, L), d, o), idx = (s: number) => t.idx(mod(s, L)), P = (s: number, d: number, up = 0): V => { const q = at(s, d); return [q.x, q.y + up, q.z]; };
  const glow = (x: number, y: number, z: number, size: number, hex: string, kind = 0) => { const c = rgb(hex); glows.push(x, y, z, size, c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2, kind); };
  const wall = (i: number, side: 1 | -1) => (side > 0 ? t.wallL[i] : t.wallR[i]);
  const ground = (x: number, z: number, r: number): number => { const y = t.groundHeight(x, z); return y - 1.6 * (1 - smoothstep(6, 19, r)) - 1.2 * (1 - smoothstep(-6, 4, r)); };
  // the way out of the pits of a measured circuit, which leaves the side of the road
  const way: V[] = []; if (t.pitRoad) { const r = t.pitRoad, X: number[] = [], Z: number[] = []; for (let i = Math.max(0, r.s2 - 8); i < r.n; i++) { X.push(r.x[i]); Z.push(r.z[i]); } heights(t, X, Z).forEach((y, i) => way.push([X[i], y, Z[i]])); }
  const beside = (x: number, z: number): number => { let e = 1e18; for (let i = 0; i < way.length; i += 2) e = Math.min(e, (way[i][0] - x) ** 2 + (way[i][2] - z) ** 2); return Math.sqrt(e) - 5.5; };
  const rim = (x: number, z: number): number => { const p = t.project(x, z); const ad = Math.hypot(p.x - t.x[p.i], p.z - t.z[p.i]), e = Math.max(Math.abs(p.d), ad - 3) - wall(p.i, p.d > 0 ? 1 : -1); return e < 40 && way.length ? Math.min(e, beside(x, z)) : e; };

  // ── the ground ──
  const step = 5, rows = Math.floor((S1 - S0) / step), GA = lin(pal.grassA, 1.5), GB = lin(pal.grassB, 1.5), tar = lin(pal.tar), grav = lin(pal.gravel);
  const surf = (k: number): [number, V] => (k === Surface.Grass ? [K.grass, GB] : k === Surface.Gravel ? [K.gravel, grav] : [K.pave, k === Surface.Runoff ? lin(pal.bandA, 1.2) : lin(pal.tar, 1.35)]);
  const strip = (kind: number, col: V, a: number[], b: number[], u: (s: number, e: 0 | 1) => [number, number], lift = [0, 0], ends = [0, 0]) => {
    g.kind = kind; g.col = col; let p = -1;
    for (let r = 0; r <= rows; r++) {
      const s = S0 + r * step; if (Math.abs(a[r] - b[r]) < 0.02) { p = -1; continue; }
      const A = P(s, a[r], lift[0]), B = P(s, b[r], lift[1]); A[1] -= ends[0]; B[1] -= ends[1]; if (kind === K.road) g.a = clamp(t.line[idx(s)] / 24 + 0.5, 0, 1);
      const i = g.v(...A, 0, 1, 0, ...u(s, 0)); g.v(...B, 0, 1, 0, ...u(s, 1)); if (p >= 0) g.idx.push(p, p + 1, i + 1, p, i + 1, i); p = i;
    }
    g.a = 0;
  };
  const each = (f: (i: number, s: number) => number) => Array.from({ length: rows + 1 }, (_, r) => f(idx(S0 + r * step), S0 + r * step));
  const hw = each((i) => t.hw[i]);
  for (let k = -2; k < 2; k++) { const a = hw.map((h) => (h * k) / 2), b = hw.map((h) => (h * (k + 1)) / 2); strip(K.road, tar, a, b, (s, e) => [(t.hw[idx(s)] * (k + e)) / 2, s]); }
  for (const side of [1, -1] as const) {
    const kw = each((i) => (side > 0 ? t.kerbL[i] : t.kerbR[i])), in0 = hw.map((h) => h * side), in1 = hw.map((h, r) => (h + kw[r]) * side), boxes = each((_, s) => +(!!t.survey && side === t.pit.side && t.inPitRange(mod(s, L), t.pit.s1 - 16, t.pit.s2 + 6))), out = each((i) => Math.max(t.hw[i] + 0.4, wall(i, side)) * side).map((o, r) => (boxes[r] ? Math.max(Math.abs(o), t.pit.garageD + 2) * side : o)), inner = t.inner === side;
    strip(K.kerb, lin(pal.kerbA), in0, in1, (s, e) => [s, e], [0.01, 0.06]);
    // run-off changes its material along the lap: one strip per material, up to where the next begins
    // (a measured circuit is not level across: the pit lane lies higher or lower than the road, so there the strip is laid in three parts)
    const cols = t.survey ? [in1, in1.map((a, r) => (boxes[r] ? (t.pit.laneD - 5) * side : lerp(a, out[r], 0.33))), in1.map((a, r) => (boxes[r] ? (t.pit.laneD - 0.7) * side : lerp(a, out[r], 0.66))), out] : [in1, out];
    for (const m of [Surface.Grass, Surface.Gravel, Surface.Asphalt, Surface.Runoff]) { const [k, c] = surf(m), own = each((i) => +((side > 0 ? t.runL[i] : t.runR[i]) === m || (inner && m === Surface.Asphalt))).map((v, r) => (boxes[r] ? +(m === Surface.Asphalt) : v)), on = own.map((v, r) => v || (boxes[r - 1] > boxes[r] ? 0 : own[r - 1])); for (let q = 1; q < cols.length; q++) { const a = cols[q - 1], b = cols[q]; strip(k, c, a, b.map((o, r) => (on[r] ? o : a[r])), (s, e) => { const r = Math.round((s - S0) / step); return [e ? b[r] : a[r], s]; }, [-0.01 * q, q === cols.length - 1 ? -0.02 : -0.01 * (q + 1)]); } }
    if (inner) continue;
    // out to the land, a little lower with every metre so it dips under the terrain
    const far = out.map((o, r) => { const q = way.length ? P(S0 + r * step, o + side * 5) : null; return q && beside(q[0], q[2]) < 5 ? o : o + side * 15; }); strip(theme === 'city' ? K.pave : K.grass, theme === 'city' ? lin(pal.grassB) : GB, out, far, (s, e) => { const r = Math.round((s - S0) / step), q = P(s, e ? far[r] : out[r]); return [q[0], q[2]]; }, [-0.02, 0], [0, 1.1]);
  }
  // the lane itself, with its two lines, and grass that falls away from it
  for (let i = 0, p = -1; i < way.length; i++) {
    const [x, y, z] = way[i], b = way[Math.min(way.length - 1, i + 1)], a = way[Math.max(0, i - 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (b[2] - a[2]) / l, nz = -(b[0] - a[0]) / l, m = t.project(x, z), k = g.n; if (Math.abs(m.d) < t.hw[m.i] - 1) { p = -1; continue; }
    const put = (d: number, up: number) => g.v(x + nx * d, y + up, z + nz * d, 0, 1, 0, 90 + d, i * 2);
    g.kind = K.grass; g.col = GB; for (const e of [-1, 1]) { put(e * 13, -1.3); put(e * 4.3, 0); } g.kind = K.pave; g.col = lin(pal.tar, 1.25); put(-4.4, 0.03); put(4.4, 0.03); g.col = rgb('#d9d9d3'); for (const e of [-3.25, 3.13]) { put(e, 0.045); put(e + 0.12, 0.045); }
    if (p >= 0) for (let q = 0; q < 10; q += 2) g.idx.push(p + q, p + q + 1, k + q + 1, p + q, k + q + 1, k + q); p = k;
  }
  // land
  {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let r = 0; r <= rows; r += 4) { const q = at(S0 + r * step, 0); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const pad = 300, c = tierLow ? 26 : 18, nx = Math.ceil((x1 - x0 + 2 * pad) / c), nz = Math.ceil((z1 - z0 + 2 * pad) / c), k0 = g.n; g.kind = theme === 'city' ? K.pave : K.grass;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 - pad + i * c, z = z0 - pad + j * c, y = ground(x, z, rim(x, z)), e = 8, n = noise2(x / 60, z / 60, 5); g.col = GA.map((v, q) => lerp(v, GB[q], n)) as V; if (theme === 'city') g.col = lin(pal.grassB, 0.8);
      g.v(x, y, z, t.groundHeight(x - e, z) - t.groundHeight(x + e, z), 2 * e, t.groundHeight(x, z - e) - t.groundHeight(x, z + e), x, z);
      if (i && j) { const a = k0 + (j - 1) * (nx + 1) + i - 1; g.idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
    }
    if (t.def.water || t.def.terrain.seaAngle !== undefined) { g.kind = K.water; g.col = theme === 'coast' ? rgb('#4fb6c9') : rgb('#6fb9b0'); const w = 1400, y = t.def.terrain.cape ? CAPE.sea : 0; g.quad([x0 - w, y, z0 - w], [x1 + w, y, z0 - w], [x1 + w, y, z1 + w], [x0 - w, y, z1 + w], [0, 1, 0], x0 - w, z0 - w, x1 + w, z1 + w); }
  }
  const flat = g.idx.length;

  // ── what stands on it ──
  const teams = TEAMS.map((q) => rgb(q.ui)), accents: V[] = [rgb('#ff3d14'), rgb('#f7f6f2'), ...teams];
  const pit = t.pit, ps = pit.side, inPit = (s: number) => { const q = mod(s, L); return pit.wall0 <= pit.wall1 ? q > pit.wall0 && q < pit.wall1 : q > pit.wall0 || q < pit.wall1; };
  // barriers: panels in one colour each, 10 m long
  for (const side of t.sides) for (let s = S0; s < S1; s += 10) {
    if (side === ps && inPit(s) && !open) continue; const a = idx(s), b = idx(s + 10), A = P(s, (wall(a, side) + 0.1) * side), B = P(s + 10, (wall(b, side) + 0.1) * side); if (side === ps && way.length && Math.min(beside(A[0], A[2]), beside(B[0], B[2]), beside((A[0] + B[0]) / 2, (A[2] + B[2]) / 2)) < -0.5) continue; const q = at(s, 0), n: V = [-q.lx * side, 0, -q.lz * side], H = theme === 'city' ? 1.15 : 1.0, bright = rng.chance(theme === 'city' ? 0.5 : 0.34);
    g.kind = K.wall; g.seed = rng.next(); g.base = A[1]; g.col = bright ? accents[Math.floor(rng.next() * accents.length)] : rgb('#c9ccd2');
    g.quad(A, B, [B[0], B[1] + H, B[2]], [A[0], A[1] + H, A[2]], n, s, 0, s + 10, 1); const o: V = [q.lx * side * 0.3, 0, q.lz * side * 0.3]; g.col = rgb('#8d929b');
    g.quad([A[0], A[1] + H, A[2]], [B[0], B[1] + H, B[2]], [B[0] + o[0], B[1] + H, B[2] + o[2]], [A[0] + o[0], A[1] + H, A[2] + o[2]], [0, 1, 0]);
    // catch fence posts
    if (theme === 'city' || inPit(s) || Math.abs(s) < 220) for (const h of [0, 5]) { const p = P(s + h, (wall(a, side) + 0.35) * side); g.kind = K.plain; g.col = rgb('#5b626d'); box(g, p[0], p[2], p[1], p[1] + 3.6, Math.atan2(q.tx, q.tz), 0.09, 0.09); }
  }
  g.seed = 0;
  // the steel rails of a pit exit that runs by itself, where the race has them
  if (t.exit) {
    const e = t.exit, w = e.way; for (const side of [1, -1] as const) { const outer = side === ps, end = Math.floor(outer ? e.shut : e.open), pt = (i: number): V => { const o = side * (outer ? e.rim[i] : 4.7); return [w.x[i] + w.tz[i] * o, w.y[i] + w.lean![i] * o, w.z[i] - w.tx[i] * o]; };
      for (let i = 0; i + 2 <= end; i += 2) { const A = pt(i), B = pt(i + 2), n: V = [-w.tz[i] * side, 0, w.tx[i] * side]; g.kind = K.plain; g.base = A[1]; for (const [y0, y1, c] of [[0.2, 0.44, '#a3a9ac'], [0.5, 0.74, '#b4babc'], [0.8, 1.04, '#c3c8ca']] as const) { g.col = rgb(c); g.quad([A[0], A[1] + y0, A[2]], [B[0], B[1] + y0, B[2]], [B[0], B[1] + y1, B[2]], [A[0], A[1] + y1, A[2]], n); } g.col = rgb('#6c7173'); box(g, A[0] - n[0] * 0.12, A[2] - n[2] * 0.12, A[1] - 0.4, A[1] + 1.08, Math.atan2(w.tx[i], w.tz[i]), 0.12, 0.12); } }
  }
  // the pit wall; the building behind the lane belongs to the garage (garage.ts)
  for (let s = S0, k = 0; s < S1; s += 8, k++) if (inPit(s)) {
    const q = at(s, 0), yaw = Math.atan2(q.tx, q.tz), w = P(s + 4, t.pitWallD(mod(s + 4, L)) * ps), n = Math.floor(rng.next() * 20); g.base = w[1]; g.kind = K.wall; g.seed = 0.1; g.col = n < 10 && k % 2 ? teams[n] : n > 16 ? rgb('#ff3d14') : rgb('#d6d3ca'); box(g, w[0], w[2], w[1] - 0.3, w[1] + 1.02, yaw, 0.3, 8, { top: K.plain, topCol: rgb('#c4c1b8') });
    g.kind = K.plain; g.col = rgb('#6a7077'); for (const h of [0, 4]) { const f = P(s + h, t.pitWallD(mod(s + h, L)) * ps); box(g, f[0], f[2], f[1] + 1, f[1] + 2.55, yaw, 0.07, 0.07); } box(g, w[0], w[2], w[1] + 2.5, w[1] + 2.56, yaw, 0.05, 8); g.seed = 0;
  }
  const arch = (s: number, col: V, w0: number, h: number, start: boolean) => {
    // its feet stay off the way out of the pits
    if (!start && way.length) while (s < S1 - 90 && [1, -1].some((e) => { const f = P(s, (t.hw[idx(s)] + w0) * e); return beside(f[0], f[2]) < 1; })) s += 20;
    const q = at(s, 0), yaw = Math.atan2(q.tx, q.tz), hw0 = t.hw[idx(s)] + w0, y = q.y, cx = q.x, cz = q.z, lx = q.lx, lz = q.lz; g.base = y; g.kind = K.plain; g.col = rgb('#4a515c'); for (const e of [1, -1]) box(g, cx + lx * hw0 * e, cz + lz * hw0 * e, y - 0.5, y + h + 1.7, yaw, 0.7, 0.7);
    g.kind = K.sign; g.glow = 0.35; const n = start ? 14 : 9, W = (hw0 * 2) / n; for (let k = 0; k < n; k++) { const d = -hw0 + W * (k + 0.5); g.col = start ? (k % 2 ? rgb('#f7f6f2') : rgb('#20252d')) : k % 3 === 1 ? rgb('#f7f6f2') : col; box(g, cx + lx * d, cz + lz * d, y + h, y + h + 1.6, yaw, W, 0.8); }
    if (start) { g.glow = 1; g.col = rgb('#ff2a14'); for (let k = 0; k < 5; k++) { const d = (k - 2) * 1.5; box(g, cx + lx * d - q.tx * 0.6, cz + lz * d - q.tz * 0.6, y + h - 1.1, y + h - 0.25, yaw, 0.85, 0.3); glow(cx + lx * d - q.tx * 0.9, y + h - 0.68, cz + lz * d - q.tz * 0.9, 1.7, '#ff2a14'); } }
    g.glow = 0;
  };
  if (!open) { arch(0, rgb('#ff3d14'), 2.2, 6.4, true); arch(-262, rgb('#ff3d14'), 2.4, 6.6, false); arch(392, teams[2], 2.4, 6.8, false); arch(760, rgb('#ff3d14'), 2.4, 6.8, false); }
  // grandstands along the straight, opposite the garages, and one more on the way
  const stand = (s0: number, s1: number, side: 1 | -1, rowsN: number) => {
    for (let s = s0; s < s1; s += 26) {
      const i = idx(s + 13), q = at(s + 13, 0, blankSample()), yaw = Math.atan2(q.tx, q.tz), d0 = wall(i, side) + 5; g.base = q.y;
      for (let r = 0; r < rowsN; r++) { const d = d0 + r * 1.5; g.kind = K.crowd; g.seed = rng.next(); g.col = teams[Math.floor(rng.next() * teams.length)].map((v) => lerp(v, 0.72, 0.55)) as V; box(g, q.x + q.lx * side * d, q.z + q.lz * side * d, q.y - 0.4, q.y + 1.5 + r * 0.95, yaw, 1.5, 24.5, { top: K.crowd }); }
      const d = d0 + rowsN * 0.75, h = q.y + rowsN * 0.95 + 5; g.kind = K.plain; g.col = rgb('#eef0f2'); box(g, q.x + q.lx * side * d, q.z + q.lz * side * d, h, h + 0.35, yaw, rowsN * 1.55 + 1, 25, { topCol: rgb('#f7f6f2') });
      g.col = rgb('#59616d'); for (const e of [-11, 0, 11]) { const b = d0 + rowsN * 1.5; box(g, q.x + q.lx * side * b + q.tx * e, q.z + q.lz * side * b + q.tz * e, q.y - 1, h, yaw, 0.35, 0.35); }
    }
  };
  if (!open) { stand(-150, 110, -ps as 1 | -1, 9); if (S1 > 560) stand(470, 548, 1, 7); }

  const free = (x: number, z: number, r: number) => rim(x, z) > r && !(t.def.water && t.waterAt(x, z) < t.def.water.half + t.def.water.bank + r) && t.groundHeight(x, z) > (t.def.terrain.cape ? CAPE.sea + 0.7 : t.def.terrain.seaAngle !== undefined ? 0.7 : -9);
  const nearStand = (s: number, side: number) => (side === -ps && s > -170 && s < 130) || (side === ps && inPit(s)) || (s > 455 && s < 560 && side === 1);
  const spot = (s: number, side: 1 | -1, off: number): V => { const q = at(s, 0), d = (wall(idx(s), side) + off) * side, x = q.x + q.lx * d, z = q.z + q.lz * d; return [x, t.groundHeight(x, z), z]; };
  const heading = (s: number) => { const q = at(s, 0); return Math.atan2(q.tx, q.tz); };
  const trunk = (x: number, y: number, z: number, h: number, r: number, c = '#6b5240') => { g.kind = K.bark; g.col = rgb(c); g.base = y; cone(g, x, z, y - 0.4, y + h, r, r * 0.6, 5); };
  const leafy = (x: number, y: number, z: number, r: number, h: number, col: V) => { trunk(x, y, z, h * 0.5, r * 0.09 + 0.08); g.kind = K.leaf; g.seed = rng.next(); g.col = col; blob(g, x, y + h * 0.62, z, r, r * 0.86, rng.range(0, 6)); blob(g, x + r * 0.5, y + h * 0.48, z - r * 0.35, r * 0.68, r * 0.6, rng.range(0, 6)); blob(g, x - r * 0.42, y + h * 0.5, z + r * 0.45, r * 0.7, r * 0.58, rng.range(0, 6)); };
  const willow = (x: number, y: number, z: number, k: number) => { trunk(x, y, z, 5 * k, 0.4); g.kind = K.leaf; g.seed = rng.next(); g.col = rgb('#86b04a'); blob(g, x, y + 6.6 * k, z, 4 * k, 2.2 * k, rng.range(0, 6)); g.glow = 0.5; cone(g, x, z, y + 1.4 * k, y + 6.8 * k, 4.4 * k, 3.5 * k, 9, rng.next()); g.glow = 0; };
  const pine = (x: number, y: number, z: number, h: number) => { trunk(x, y, z, h * 0.3, 0.26); g.kind = K.leaf; g.seed = rng.next(); g.col = [0.17 + rng.next() * 0.07, 0.36 + rng.next() * 0.09, 0.22]; const w = h * 0.21; cone(g, x, z, y + h * 0.13, y + h * 0.56, w, w * 0.32, 7, rng.next()); cone(g, x, z, y + h * 0.42, y + h, w * 0.7, 0.02, 7, rng.next()); };
  const palm = (x: number, y: number, z: number, h: number) => {
    trunk(x, y, z, h, 0.24, '#8a6d4c'); g.kind = K.leaf; g.seed = rng.next(); g.col = rgb('#5d8a3c'); const t0 = rng.next() * 6;
    for (let k = 0; k < 9; k++) { const a = t0 + (k / 9) * 6.283, c = Math.cos(a), s = Math.sin(a), w = 0.42, R = h * 0.3 + 1; const m: V = [x + c * R * 0.55, y + h + 0.75, z + s * R * 0.55], e: V = [x + c * R, y + h - 0.9, z + s * R], o: V = [x, y + h, z]; const q = (p: V, u: number): V => [p[0] - s * u, p[1], p[2] + c * u]; g.quad(q(o, -w * 0.4), q(o, w * 0.4), q(m, w), q(m, -w), [c * -0.3, 1, s * -0.3]); g.quad(q(m, -w), q(m, w), q(e, 0.05), q(e, -0.05), [c, 1, s]); }
  };
  const house = (p: V, yaw: number, w: number, d: number, h: number, wallC: string, roofC: string, pitch: number, over: number) => { g.kind = K.facade; g.seed = 0.55 + rng.next() * 0.4; g.base = p[1]; g.col = rgb(wallC); box(g, p[0], p[2], p[1] - 2.5, p[1] + h, yaw, w, d, { side: K.facade, noTop: pitch > 0 }); if (pitch > 0) gable(g, p[0], p[2], p[1] + h, yaw, w, d, pitch, over, rgb(roofC)); g.seed = 0; };
  const mast = (s: number, side: 1 | -1, h: number, reach: number, hex: string, size: number, conic: boolean) => {
    const p = spot(s, side, 1.6), q = at(s, 0), y = P(s, wall(idx(s), side) * side)[1]; g.base = y; g.kind = K.plain; g.col = rgb('#555c67'); const yaw = Math.atan2(q.tx, q.tz); box(g, p[0], p[2], y - 1.5, y + h, yaw, 0.18, 0.18); const ex = p[0] - q.lx * side * reach, ez = p[2] - q.lz * side * reach; box(g, (p[0] + ex) / 2, (p[2] + ez) / 2, y + h - 0.1, y + h, yaw, reach, 0.1);
    g.kind = K.sign; g.glow = 1; g.col = rgb(hex); box(g, ex, ez, y + h - 0.25, y + h - 0.1, yaw, 0.9, 0.4); g.glow = 0; glow(ex, y + h - 0.3, ez, size, hex, conic ? 1 : 0);
  };
  const both: (1 | -1)[] = open ? [t.sides[0]] : [1, -1], more = tierLow ? 1.8 : 1;
  if (theme === 'city') {
    const walls = ['#8b8fa3', '#a08f86', '#7d889c', '#b0a396', '#7f8ea0', '#9c9a94', '#70768a', '#94919c'], neon = ['#ff3b5c', '#4fc4e8', '#ffb020', '#3fd9a8', '#ff5a2a', '#ffd9a0'];
    for (const side of both) for (let s = S0; s < S1;) {
      const w = rng.range(15, 27); if (nearStand(s + w / 2, side)) { s += w; continue; } const p = spot(s + w / 2, side, 12 + rng.range(0, 3)), h = rng.chance(0.3) ? rng.range(34, 74) : rng.range(12, 27), yaw = heading(s + w / 2);
      if (rim(p[0], p[2]) > 8) {
        g.kind = K.facade; g.seed = rng.next() * 0.45; g.base = p[1]; g.col = rgb(walls[Math.floor(rng.next() * walls.length)]); box(g, p[0], p[2], p[1] - 1, p[1] + h, yaw, 13, w - 0.8, { side: K.facade }); g.seed = 0;
        const q = at(s + w / 2, 0), f = 6.6 * side, fx = p[0] - q.lx * f, fz = p[2] - q.lz * f, c = neon[Math.floor(rng.next() * neon.length)]; g.kind = K.sign; g.glow = 0.9; g.col = rgb(c); box(g, fx, fz, p[1] + 3.6, p[1] + 5, yaw, 0.3, w * rng.range(0.4, 0.8));
        if (rng.chance(0.55)) { const u = rng.range(-0.35, 0.35) * w, c2 = neon[Math.floor(rng.next() * neon.length)]; g.col = rgb(c2); box(g, fx - q.lx * side * 0.7 + q.tx * u, fz - q.lz * side * 0.7 + q.tz * u, p[1] + 6, p[1] + Math.min(h - 1, rng.range(9.5, 14)), yaw, 1.5, 0.3); glow(fx - q.lx * side + q.tx * u, p[1] + 8.5, fz - q.lz * side + q.tz * u, 7, c2); }
        g.glow = 0; g.kind = K.sign; g.glow = SHOP; g.col = rgb('#ffd9a8'); box(g, fx, fz, p[1] + 0.3, p[1] + 3.1, yaw, 0.2, w * 0.82); g.glow = 0;
      }
      s += w;
    }
    for (let s = S0 + 10, k = 0; s < S1; s += 32, k++) for (const side of [1, -1] as const) mast(s + (side > 0 ? 0 : 16), side, 9, 2.6, side > 0 ? '#ffcb86' : '#ffdcab', 5, true);
  } else {
    if (theme === 'desert') for (let s = S0 + 10; s < S1; s += 64) for (const side of both) if (!nearStand(s, side)) mast(s + (side > 0 ? 0 : 32), side, 15, 2.2, '#fff0d2', 8, true);
    // near the barrier in rows, further out loosely
    for (const side of both) for (let s = S0, k = 0; s < S1; s += rng.range(9, 15) * more, k++) {
      if (nearStand(s, side)) continue; const [x, y, z] = spot(s, side, rng.range(7, 13)); if (!free(x, z, 5)) continue;
      if (theme === 'river') { if (k % 9 === 4) { g.kind = K.plain; g.base = y; g.col = rgb('#5b4636'); box(g, x, z, y, y + 2.5, 0, 0.12, 0.12); g.kind = K.sign; g.glow = 0.7; g.col = rgb('#ffd59a'); box(g, x, z, y + 1.9, y + 2.7, 0.4, 0.5, 0.5); g.glow = 0; glow(x, y + 2.3, z, 1.6, '#ffc277'); } else if (k % 3 === 0) willow(x, y, z, rng.range(0.85, 1.25)); else leafy(x, y, z, rng.range(2.4, 3.6), rng.range(6, 8), rgb(k % 3 === 1 ? '#f3b9c8' : '#e9a3b8')); }
      else if (theme === 'forest' || theme === 'ardennes') { pine(x, y, z, rng.range(11, 21)); }
      else if (theme === 'airfield') { leafy(x, y, z, rng.range(2.8, 4.4), rng.range(6, 10), rgb(k % 3 ? '#5f8440' : '#7a9349')); }
      else if (theme === 'satoyama') { if (k % 4 === 0) pine(x, y, z, rng.range(9, 16)); else leafy(x, y, z, rng.range(2.6, 4), rng.range(6, 9), rgb(k % 3 ? '#5d7f43' : '#86a055')); }
      else if (theme === 'coast') { if (k % 3 === 0) palm(x, y, z, rng.range(8, 12)); else if (k % 3 === 1) { trunk(x, y, z, 1.6, 0.2); g.kind = K.leaf; g.seed = rng.next(); g.col = rgb('#3f6b43'); const h = rng.range(8, 13); cone(g, x, z, y + 0.8, y + h * 0.5, 0.75, 1.1, 7); cone(g, x, z, y + h * 0.5, y + h, 1.1, 0.02, 7); } else leafy(x, y, z, rng.range(2, 3), rng.range(4.5, 6), rgb('#8f9d58')); }
      else if (k % 2 === 0) palm(x, y, z, rng.range(8, 12));
    }
    for (const side of both) for (let s = S0 + 12; s < S1; s += rng.range(17, 32) * more) {
      if (nearStand(s, side)) continue; const off = rng.range(24, 46), p = spot(s, side, off); if (!free(p[0], p[2], 12)) continue; const yaw = heading(s) + (rng.chance(0.5) ? 0 : Math.PI / 2) + rng.range(-0.12, 0.12);
      if (theme === 'river') house(p, yaw, rng.range(8, 13), rng.range(6.5, 8.5), rng.range(3, 3.6), ['#fbf7ec', '#f4eddc', '#ffffff', '#f1e6d2'][Math.floor(rng.next() * 4)], ['#59636b', '#4e575f', '#646c70'][Math.floor(rng.next() * 3)], 2.6, 1.1);
      else if (theme === 'airfield') house(p, yaw, rng.range(9, 14), rng.range(7, 9), rng.range(4.6, 6), ['#a4694c', '#c9b48f', '#efe9dc', '#96583f'][Math.floor(rng.next() * 4)], ['#5a4f49', '#6e4a3c', '#4c5258'][Math.floor(rng.next() * 3)], 3, 0.4);
      else if (theme === 'satoyama') house(p, yaw, rng.range(9, 13), rng.range(7, 9), rng.range(3.2, 5.6), ['#efe9dc', '#d9cfbc', '#c9b79c', '#e7e4da'][Math.floor(rng.next() * 4)], ['#3c4349', '#474d52', '#54504c'][Math.floor(rng.next() * 3)], 2.2, 0.9);
      else if (theme === 'coast') house(p, yaw, rng.range(8, 14), rng.range(7, 10), rng.range(5, 9), ['#fffdf8', '#f6ead4', '#f3d9bd', '#fbfaf6'][Math.floor(rng.next() * 4)], ['#b5593a', '#a94f33', '#c0683f'][Math.floor(rng.next() * 3)], 1.9, 0.5);
      else if (theme === 'forest' || theme === 'ardennes') { if (rng.chance(0.3)) house(p, yaw, rng.range(9, 12), rng.range(8, 10), rng.range(4, 5.6), ['#e8dfcf', '#8a6248'][Math.floor(rng.next() * 2)], '#5a4a40', 3.8, 1.2); else for (let q = 0; q < 3; q++) { const r = spot(s + rng.range(-9, 9), side, off + rng.range(-8, 14)); if (free(r[0], r[2], 6)) pine(r[0], r[1], r[2], rng.range(14, 26)); } }
      else { const h = rng.range(5, 13); house(p, yaw, rng.range(8, 15), rng.range(8, 13), h, ['#d9b58a', '#c99c70', '#e2c49b', '#b98a62'][Math.floor(rng.next() * 4)], '#c99c70', 0, 0); if (rng.chance(0.3)) house([p[0] + 6, p[1], p[2] + 4], yaw, 4.4, 4.4, h + rng.range(7, 13), '#dcb98f', '#c99c70', 0, 0); }
    }
  }
  g.base = 0; const d = g.done(); void loopDelta;
  return { ...d, flat, glows: Float32Array.from(glows), from: S0 + 30, to: S1 - 60 };
}
