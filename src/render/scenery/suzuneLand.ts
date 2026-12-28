/** The land SUZUNE lies in: the amusement park on the hill behind the grandstand, the paddock, the village, factories, ponds, and the woods over all of it. */
import * as THREE from 'three';
import { clamp, lerp, mod } from '../../core/math';
import { blankSample } from '../../track/track';
import { ROOF_FROM } from '../engine/landmask';
import type { PlantSet } from './foliage';
import { Face, type Geo } from './geo';
import { noise2 } from './kit';
import { vehicle } from './props';
import { face, type Block, type V3 } from './silverstone';
import { Occ } from './site';
import type { Stage } from './stage';

type BlockOf = (st: Stage, b: readonly number[]) => Block;
/** where the big wheel stands, and what its gondolas are painted */
export const WHEEL = { x: 575, z: -241, r: 21.5, hub: 27.5 };
const CABINS = ['#d8402f', '#f0c12e', '#2f8f5b', '#2d6fb0', '#e8822a', '#e6e8e6', '#d46a8c', '#5bb0c4'];
const PASTEL = ['#f2e6cf', '#f4d8c4', '#dfe9ea', '#f6efe0', '#e7dccb', '#f1cdb5'], TOPS = ['#c8432f', '#2f7f6d', '#d99a2b', '#3a6ea5', '#8a4f7d', '#b5533a'];

/** the big piece of scenery that belongs here; from 150 m beside the road on without shadows */
function cell(st: Stage, x: number, z: number) {
  const t = st.track; let near = false; for (let i = 0; i < t.n && !near; i += 8) near = (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2 < 150 ** 2; return st.cellAt(x, z, !near);
}

/** stands and dances of the visitors: a few people round a point */
function crowd(st: Stage, x: number, z: number, r: number, n: number) {
  const { site, track, spec } = st, rng = site.rng; if (spec.tier === 'low') return; const s = track.project(x, z, -1).s;
  for (let k = 0; k < n * spec.crowd; k++) { const a = rng.range(0, 6.28), q = Math.sqrt(rng.next()) * r, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; if (site.free(X, Z, 1, Occ.Road | Occ.Built)) st.person(s, X, site.ground(X, Z) - 0.05, Z, rng.range(1.5, 1.8), rng.int(0, 31) / 32, 0, 0.5, rng.next(), 0.5, 0.5, 0.5, 0); }
}

// ───────────────────────── the park ─────────────────────────
export function park(st: Stage) { wheel(st); coaster(st); swingShip(st); carousel(st); karts(st); gate(st); slides(st); }

function wheel(st: Stage) {
  const { site, spec, track } = st, low = spec.tier === 'low', { x, z, r: R, hub: H } = WHEEL, a = track.at(5600, 0), yaw = Math.atan2(-a.tz, a.tx), [lo, hi] = site.footing(x, z, yaw, 11, 8), y = lerp(lo, hi, 0.6), g = cell(st, x, z), n = low ? 16 : 32;
  site.claimBox(x, z, yaw, 15, 10); st.marks.wheel = [x, y + H, z];
  // red legs, a platform with a ticket house and a striped roof
  g.frame(x, y, z, yaw); g.paint('#c9372a', 0.45, 0.15).ao(0.85, 1); for (const e of [-1, 1]) { for (const l of [-1, 1]) g.beam(l * 9.5, -1, e * 6.2, l * 0.5, H, e * 2.0, 0.85, 0.85); g.beam(-6.2, H * 0.36, e * 4.8, 6.2, H * 0.36, e * 4.8, 0.45); g.beam(-3.4, H * 0.66, e * 3.4, 3.4, H * 0.66, e * 3.4, 0.4); if (!low) { g.beam(-8, 4, e * 5.6, 6.2, H * 0.36, e * 4.8, 0.22); g.beam(8, 4, e * 5.6, -6.2, H * 0.36, e * 4.8, 0.22); } }
  g.box(0, H - 1.7, 0, 3.4, 3.4, 4.6, Face.All); g.paint('#d5d2c8', 0.9).ao(0.6, 1); g.box(0, lo - y - 1, 0, 26, y - lo + 2, 15, Face.NoBottom); g.paint('#f3f1ea', 0.8).ao(0.7, 1); g.box(-8, 1, 4, 5, 3, 4, Face.Sides); g.paint('#c9372a', 0.7).ao(1, 1); g.hip(-8, 4, 4, 5.4, 4.4, 1.6, 0.3); g.paint('#f3f1ea', 0.7); g.box(0, 1, 7.4, 26, 1.1, 0.1, Face.All); g.box(0, 1, -7.4, 26, 1.1, 0.1, Face.All);
  // the turning rim: white tubes and spokes, a coloured star of lamps
  const w = st.geo(2600); w.frame(0, 0, 0); const p = (k: number, r: number): [number, number] => { const q = (k / n) * 6.28319; return [Math.cos(q) * r, Math.sin(q) * r]; };
  for (let k = 0; k < n; k++) { const [ax, ay] = p(k, R), [bx, by] = p(k + 1, R), [cx, cy] = p(k, R - 1.7), [dx, dy] = p(k + 1, R - 1.7); for (const e of [-1.5, 1.5]) { w.paint('#f4f5f3', 0.45, 0.15).ao(1, 1); w.beam(ax, ay, e, bx, by, e, 0.3); w.beam(cx, cy, e, dx, dy, e, 0.22); if (!low) w.beam(ax, ay, e, dx, dy, e, 0.13); if (k % 2 === 0) w.beam(0, 0, e * 0.9, cx, cy, e, 0.2); } w.paint(k % 2 ? '#c9372a' : '#f4f5f3', 0.45, 0.15); w.beam(ax, ay, -1.5, ax, ay, 1.5, 0.26); }
  w.paint('#c9372a', 0.4, 0.2); w.lathe(0, -1.7, 0, [[0.01, 0], [1.5, 0.1], [1.9, 1.7], [1.5, 3.3], [0.01, 3.4]], 10); for (let k = 0; k < 8; k++) { const [ax, ay] = p((k / 8) * n, 7.4), [bx, by] = p(((k + 1) / 8) * n, 7.4); for (const e of [-1.45, 1.45]) w.beam(ax, ay, e, bx, by, e, 0.2); }
  const m = st.part(w, 2600); m.position.set(x, y + H, z); m.rotation.order = 'YXZ'; m.rotation.y = yaw;
  const cab = st.geo(400); cab.frame(0, 0, 0); cab.paint('#ffffff', 0.4, 0.08).ao(0.85, 1); cab.box(0, -2.55, 0, 1.9, 0.95, 1.9, Face.All); cab.box(0, -0.75, 0, 2.05, 0.28, 2.05, Face.All); cab.paint('#33454c', 0.15, 0.3).ao(1, 1); cab.box(0, -1.6, 0, 1.75, 0.85, 1.75, Face.Sides); cab.paint('#8c9698', 0.5, 0.4); cab.beam(0, -0.5, 0, 0, 0.15, 0, 0.14);
  const c = st.partInst(cab, n, 2600), M = new THREE.Matrix4().makeRotationY(yaw), cy = Math.cos(yaw), sy = Math.sin(yaw), col = new THREE.Color(); for (let k = 0; k < n; k++) c.setColorAt(k, col.set(CABINS[k % CABINS.length]));
  const turn = (t: number) => { const q = -t * 0.02; m.rotation.z = q; m.updateMatrix(); for (let k = 0; k < n; k++) { const b = q + (k / n) * 6.28319, u = Math.cos(b) * R; M.elements[12] = x + cy * u; M.elements[13] = y + H + Math.sin(b) * R; M.elements[14] = z - sy * u; c.setMatrixAt(k, M); } c.instanceMatrix.needsUpdate = true; };
  turn(0); st.ticks.push(turn); crowd(st, x + 22, z - 14, 26, 60);
}

/** a steel coaster below the wheel: lift hill, drop, two humps and a wide turn, a train that keeps running */
function coaster(st: Stage) {
  const { site, spec } = st, low = spec.tier === 'low', N = low ? 60 : 90, P: [number, number, number][] = [
    [724, 6, -212], [746, 13, -222], [770, 23, -233], [790, 27, -243], [806, 22, -256], [815, 9, -270], [820, 5, -284], [812, 11, -298], [796, 17, -303], [778, 14, -297], [762, 6, -288], [746, 10, -281], [730, 14, -278], [714, 10, -272], [702, 6, -260], [700, 8, -244], [704, 7, -226], [712, 5, -214]];
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), n = P.length;
  const X = new Float32Array(N + 1), Y = new Float32Array(N + 1), Z = new Float32Array(N + 1); let base = 0; for (const [x, , z] of P) base += site.ground(x, z) / n;
  for (let i = 0; i <= N; i++) { const u = (i / N) * n, k = Math.floor(u) % n, t = u - Math.floor(u), q = [P[(k + n - 1) % n], P[k], P[(k + 1) % n], P[(k + 2) % n]]; X[i] = cr(q[0][0], q[1][0], q[2][0], q[3][0], t); Z[i] = cr(q[0][2], q[1][2], q[2][2], q[3][2], t); Y[i] = Math.max(base + cr(q[0][1], q[1][1], q[2][1], q[3][1], t), site.ground(X[i], Z[i]) + 2.2); }
  const L = new Float32Array(N + 1); for (let i = 0; i < N; i++) L[i + 1] = L[i] + Math.hypot(X[i + 1] - X[i], Y[i + 1] - Y[i], Z[i + 1] - Z[i]);
  for (let i = 0; i < N; i++) {
    const g = cell(st, X[i], Z[i]), dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], l = Math.hypot(dx, dz) || 1, ox = (-dz / l) * 0.6, oz = (dx / l) * 0.6; g.frame(0, 0, 0); g.paint('#e8542e', 0.4, 0.15).ao(1, 1); for (const e of [-1, 1]) g.beam(X[i] + ox * e, Y[i], Z[i] + oz * e, X[i + 1] + ox * e, Y[i + 1], Z[i + 1] + oz * e, 0.2);
    if (!low) g.beam(X[i], Y[i] - 0.55, Z[i], X[i + 1], Y[i + 1] - 0.55, Z[i + 1], 0.3); if (!low || i % 2) { g.beam(X[i] - ox, Y[i], Z[i] - oz, X[i] + ox, Y[i], Z[i] + oz, 0.12); }
    if (i % (low ? 4 : 3) === 0) { const y = site.ground(X[i], Z[i]); g.paint('#f1f2ee', 0.5, 0.15).ao(0.8, 1); const w = clamp((Y[i] - y) * 0.13, 0.4, 2.6); for (const e of [-1, 1]) g.beam(X[i] + (ox / 0.6) * w * e, y - 1, Z[i] + (oz / 0.6) * w * e, X[i], Y[i] - 0.5, Z[i], 0.26); }
  }
  site.claimBox(760, -256, -0.5, 66, 48);
  const c = st.geo(200); c.frame(0, 0, 0); c.paint('#2a63a8', 0.35, 0.15).ao(0.8, 1); c.box(0, 0.15, 0, 1.4, 0.75, 2.1, Face.All); c.paint('#f2c230', 0.4); c.box(0, 0.9, 0.85, 1.42, 0.2, 0.4, Face.All); c.paint('#2b2f33', 0.8); c.box(0, 0.9, -0.2, 1.0, 0.75, 0.7, Face.All);
  const cars = low ? 3 : 6, inst = st.partInst(c, cars, 900), M = new THREE.Matrix4(), e = M.elements, T = L[N]; let hint = 0;
  // speed from height: slow over the crest, fast through the dip; one table turns time into distance
  const K = 256, at = new Float32Array(K + 1); { const top = Math.max(...Y), S = 720, tt = new Float32Array(S + 1), put = (d: number) => { let i = 0; while (i < N - 1 && L[i + 1] < d) i++; const f = (d - L[i]) / (L[i + 1] - L[i] || 1); return lerp(Y[i], Y[i + 1], f); }; for (let i = 0; i < S; i++) { const d = ((i + 0.5) / S) * T, climb = d < T * 0.17; tt[i + 1] = tt[i] + T / S / (climb ? 4 : Math.sqrt(16 + 2 * 8.4 * Math.max(0, top - put(d)))); } for (let k = 0, i = 0; k <= K; k++) { const w = (k / K) * tt[S]; while (i < S - 1 && tt[i + 1] < w) i++; at[k] = ((i + (w - tt[i]) / (tt[i + 1] - tt[i] || 1)) / S) * T; } st.ticks.push((t) => run(t, tt[S])); }
  const run = (t: number, span: number) => {
    const u = (mod(t, span) / span) * K, k = Math.min(K - 1, Math.floor(u)), d0 = lerp(at[k], at[k + 1], u - k);
    for (let q = 0; q < cars; q++) { const d = mod(d0 - q * 2.3, T); if (L[hint] > d) hint = 0; while (hint < N - 1 && L[hint + 1] < d) hint++; const i = hint, f = (d - L[i]) / (L[i + 1] - L[i] || 1); let fx = X[i + 1] - X[i], fy = Y[i + 1] - Y[i], fz = Z[i + 1] - Z[i]; const l = 1 / Math.hypot(fx, fy, fz); fx *= l; fy *= l; fz *= l; const h = 1 / Math.hypot(fx, fz), rx = fz * h, rz = -fx * h; e[0] = rx; e[1] = 0; e[2] = rz; e[4] = fy * rz; e[5] = fz * rx - fx * rz; e[6] = -fy * rx; e[8] = fx; e[9] = fy; e[10] = fz; e[12] = lerp(X[i], X[i + 1], f); e[13] = lerp(Y[i], Y[i + 1], f); e[14] = lerp(Z[i], Z[i + 1], f); inst.setMatrixAt(q, M); }
    inst.instanceMatrix.needsUpdate = true;
  }; run(0, 1);
}

/** the swinging pirate ship */
function swingShip(st: Stage) {
  const { site } = st, x = 668, z = -286, y = site.ground(x, z), g = cell(st, x, z), yaw = 0.5, H = 13; site.claimBox(x, z, yaw, 11, 6); g.frame(x, y, z, yaw); g.paint('#2f7f6d', 0.45, 0.15).ao(0.8, 1); for (const e of [-1, 1]) for (const l of [-1, 1]) g.beam(l * 5.4, -0.5, e * 3, 0, H, e * 2.6, 0.5); g.beam(0, H, -2.8, 0, H, 2.8, 0.6); g.paint('#d9cfb8', 0.9); g.box(0, -1, 0, 18, 1.6, 8, Face.NoBottom);
  const s = st.geo(400); s.frame(0, 0, 0); s.paint('#e8c36a', 0.5, 0.1).ao(1, 1); for (const l of [-1, 1]) for (const e of [-1.2, 1.2]) s.beam(0, 0, e, l * 4.4, -9.2, e, 0.2); const hull: [number, number, number][] = [[-7.6, -7.4, 0.3], [-5.6, -9.6, 1.4], [-2, -10.8, 1.7], [2, -10.8, 1.7], [5.6, -9.6, 1.4], [7.6, -7.4, 0.3]];
  for (let k = 0; k + 1 < hull.length; k++) { const [a, b, w] = hull[k], [c, d, v] = hull[k + 1]; s.paint(k % 2 ? '#8c3b2a' : '#7c3325', 0.6).ao(0.8, 1); s.quad(a, b, w, c, d, v, c, d + 1.8, v + 0.2, a, b + 1.8, w + 0.2); s.quad(c, d, -v, a, b, -w, a, b + 1.8, -w - 0.2, c, d + 1.8, -v - 0.2); s.quad(a, b, -w, c, d, -v, c, d, v, a, b, w); s.paint('#3a3230', 0.9); s.quad(a, b + 1.2, w, c, d + 1.2, v, c, d + 1.2, -v, a, b + 1.2, -w); }
  const m = st.part(s, 700); m.position.set(x, y + H, z); m.rotation.order = 'YXZ'; m.rotation.y = yaw; st.ticks.push((t) => { m.rotation.z = Math.sin(t * 1.35) * 0.95; m.updateMatrix(); }); crowd(st, x + 12, z + 8, 14, 24);
}

/** the round tent of the merry-go-round, the space tower beside it */
function carousel(st: Stage) {
  const { site, spec } = st, low = spec.tier === 'low'; for (const [x, z, r, a, b] of [[655, -470, 8, '#c8432f', '#f6efe0'], [690, -540, 6, '#2f7f6d', '#f6efe0'], [762, -430, 7, '#3a6ea5', '#f2c230']] as const) { if (!site.free(x, z, r + 1, Occ.Road)) continue; const y = site.ground(x, z), g = cell(st, x, z), n = low ? 8 : 16; site.claim(x, z, r + 2); g.frame(x, y, z); g.paint('#e6dcc6', 0.9).ao(0.7, 1); g.cyl(0, -1, 0, r, r, 1.5, n); g.paint('#e0b64a', 0.5, 0.2); g.cyl(0, 0.5, 0, 1.2, 1.2, 4.4, 8, false); for (let k = 0; k < n; k++) { const p = (k / n) * 6.2832, q = ((k + 1) / n) * 6.2832; g.paint(k % 2 ? a : b, 0.7).ao(1, 1); g.tri3(Math.sin(p) * r * 1.08, 4.6, Math.cos(p) * r * 1.08, Math.sin(q) * r * 1.08, 4.6, Math.cos(q) * r * 1.08, 0, 7.6, 0); g.quad(Math.sin(p) * r * 1.08, 3.8, Math.cos(p) * r * 1.08, Math.sin(q) * r * 1.08, 3.8, Math.cos(q) * r * 1.08, Math.sin(q) * r * 1.08, 4.6, Math.cos(q) * r * 1.08, Math.sin(p) * r * 1.08, 4.6, Math.cos(p) * r * 1.08); if (k % 2 === 0) { g.paint('#f3f1ea', 0.6); g.box(Math.sin(p) * r * 0.75, 0.9, Math.cos(p) * r * 0.75, 0.9, 1.3, 1.5, Face.NoBottom); } } crowd(st, x + r + 4, z, 10, 18); }
}

/** the kart track on the plateau behind the last corner: grey ribbon, red and white edges, white tyres, a low club house */
function karts(st: Stage) {
  const { site, spec } = st, low = spec.tier === 'low', P: [number, number][] = [[446, -436], [488, -424], [524, -428], [534, -446], [516, -458], [482, -452], [468, -464], [486, -478], [522, -474], [544, -486], [534, -506], [496, -510], [468, -500], [444, -506], [428, -492], [430, -458]], n = P.length, N = low ? 64 : 128, W = 4.2;
  const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), at = (i: number): [number, number] => { const u = (mod(i, N) / N) * n, k = Math.floor(u) % n, t = u - Math.floor(u), q = [-1, 0, 1, 2].map((e) => P[(k + e + n) % n]); return [cr(q[0][0], q[1][0], q[2][0], q[3][0], t), cr(q[0][1], q[1][1], q[2][1], q[3][1], t)]; };
  const edge = (i: number, w: number, h: number): [number, number, number] => { const [ax, az] = at(i - 1), [bx, bz] = at(i + 1), [x, z] = at(i), l = Math.hypot(bx - ax, bz - az), X = x - ((bz - az) / l) * w, Z = z + ((bx - ax) / l) * w; return [X, Math.max(site.ground(X, Z), site.ground(x, z)) + h, Z]; };
  for (let i = 0; i < N; i++) { const c = at(i), g = cell(st, c[0], c[1]), put = (a: number, b: number, h: number) => { const p = edge(i, a, h), q = edge(i + 1, a, h), r = edge(i + 1, b, h), s = edge(i, b, h); g.quad(...p, ...q, ...r, ...s); }; g.frame(0, 0, 0); g.paint('#5d5f60', 0.9, 0, 0, 0.7).ao(1, 1); put(-W, W, 0.32); for (const e of [-1, 1]) { g.paint(i % 2 ? '#c8372f' : '#f1f1ec', 0.7, 0, 0, 0.4); put(e > 0 ? W : -W - 0.7, e > 0 ? W + 0.7 : -W, 0.36); } site.claim(c[0], c[1], 6); if (i % 4 === 0) { const b = edge(i, (i % 8 ? 1 : -1) * (W + 3), 0); g.paint('#ecebe5', 0.7).ao(0.6, 1); g.frame(b[0], b[1], b[2], Math.atan2(at(i + 1)[0] - at(i - 1)[0], at(i + 1)[1] - at(i - 1)[1])); g.box(0, -0.2, 0, 1, 1, 5, Face.NoBottom); g.frame(0, 0, 0); } }
  const cols = ['#c8372f', '#2d6fb0', '#f0c12e', '#2f8f5b'], c = st.geo(160); c.frame(0, 0, 0); c.paint('#ffffff', 0.4, 0.1).ao(0.8, 1); c.box(0, 0.12, 0, 1.3, 0.35, 1.9, Face.All); c.paint('#1c2024', 0.8); c.box(0, 0.45, -0.25, 0.5, 0.75, 0.45, Face.All); c.paint('#f3f3ee', 0.4); c.box(0, 1.2, -0.25, 0.32, 0.32, 0.34, Face.All); if (low) return;
  const m = 7, inst = st.partInst(c, m, 500), M = new THREE.Matrix4(), col = new THREE.Color(), e = M.elements, xs = new Float32Array(N + 1), ys = new Float32Array(N + 1), zs = new Float32Array(N + 1); for (let i = 0; i <= N; i++) { const q = edge(i, 0, 0.36); xs[i] = q[0]; ys[i] = q[1]; zs[i] = q[2]; } for (let k = 0; k < m; k++) inst.setColorAt(k, col.set(cols[k % 4]));
  const run = (t: number) => { for (let k = 0; k < m; k++) { const u = mod(t * (2.5 + (k % 3) * 0.08) + k * 17.3, N), i = Math.floor(u), f = u - i; let fx = xs[i + 1] - xs[i], fz = zs[i + 1] - zs[i]; const l = 1 / Math.hypot(fx, fz); fx *= l; fz *= l; e[0] = fz; e[2] = -fx; e[8] = fx; e[10] = fz; e[12] = lerp(xs[i], xs[i + 1], f); e[13] = lerp(ys[i], ys[i + 1], f); e[14] = lerp(zs[i], zs[i + 1], f); inst.setMatrixAt(k, M); } inst.instanceMatrix.needsUpdate = true; }; run(0); st.ticks.push(run);
}

/** the way in: a wide white arch with coloured globes on it */
function gate(st: Stage) {
  const { site, atlas } = st, x = 606, z = -468, y = site.ground(x, z), yaw = 2.9, g = cell(st, x, z); if (!site.freeBox(x, z, yaw, 15, 2, Occ.Road)) return; site.claimBox(x, z, yaw, 16, 3); g.frame(x, y, z, yaw); g.paint('#f4f4ef', 0.6).ao(0.8, 1); for (const e of [-1, 1]) { g.box(e * 13, -1, 0, 3, 11, 3, Face.NoBottom); g.paint(e > 0 ? '#c8432f' : '#2f7f6d', 0.5); g.dome(e * 13, 10, 0, 2, 2.4, 10, 3); g.paint('#f4f4ef', 0.6); } g.box(0, 7, 0, 24, 2.8, 1.2, Face.All); for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { g.paint('#ffffff', 0.45, 0, 0.05, 0.1).ao(1, 1); g.panel(0, 7.3, 0.63, 17.6, 2.2, atlas.get('title')); }); for (let k = 0; k < 7; k++) { g.paint(CABINS[k], 0.4); g.dome((k - 3) * 3.2, 9.8, 0, 0.8, 1, 8, 3); } crowd(st, x, z + 16, 18, 60);
}

/** tubes of the water park down the slope towards the east */
function slides(st: Stage) {
  const { site, spec } = st, low = spec.tier === 'low'; for (const [x, z, r, hex, h] of [[934, -296, 9, '#2d8fb8', 11], [956, -316, 7, '#f0b52e', 9]] as const) { const y = site.ground(x, z), g = cell(st, x, z), n = low ? 14 : 30; g.frame(x, y, z); g.paint('#eef0ee', 0.6, 0.1).ao(0.8, 1); g.box(0, -1, 0, 3, h + 2, 3, Face.Sides); g.paint(hex, 0.3, 0.05); let p: [number, number, number] = [r, h, 0]; for (let k = 1; k <= n; k++) { const a = (k / n) * 13, q: [number, number, number] = [Math.cos(a) * r + (k / n) * 10, h * (1 - k / n) + 1, Math.sin(a) * r]; g.beam(...p, ...q, 1.5, 1.1); p = q; } site.claim(x, z, r + 3); }
}

// ───────────────────────── village, works, paddock ─────────────────────────
export async function countryside(st: Stage, blockOf: BlockOf, breathe: () => Promise<void>) {
  const { track, site, spec } = st, sv = track.survey!, low = spec.tier === 'low';
  for (const r of sv.roads) lane(st, r);
  for (const raw of sv.buildings) {
    const kind = raw[0]; if (kind === 1 || kind === 2 || kind === 3 || kind === 6) continue;
    const b = blockOf(st, raw); if (b.w * b.d < 20 || !site.freeBox(b.x, b.z, b.yaw, b.w / 2, b.d / 2, Occ.Road) || !site.freeBox(b.x, b.z, b.yaw, Math.max(1, b.w / 2 - 1), Math.max(1, b.d / 2 - 1), Occ.Built)) continue;
    site.claimBox(b.x, b.z, b.yaw, b.w / 2 + 1.5, b.d / 2 + 1.5);
    if (kind === 4 || kind === 5) offices(st, b, kind === 4 ? 3 : 2); else if (kind === 7) hall7(st, b); else if (kind === 20) funhouse(st, b); else if (b.w * b.d > 330 || b.w > 26) works(st, b); else minka(st, b);
  }
  await breathe(); ponds(st); paddock(st); stalls(st); await breathe(); parked(st); banners(st); if (!low) wires(st);
}

/** nothing grows on a road (the ground itself shows it: engine/landmask.ts) */
function lane(st: Stage, r: readonly number[]) {
  const w = Math.max(2.4, r[0] / 10) / 2; for (let i = 2; i + 3 < r.length; i += 2) { const ax = r[i] / 10, az = r[i + 1] / 10, bx = r[i + 2] / 10, bz = r[i + 3] / 10, n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 4)); for (let k = 0; k <= n; k++) st.site.claim(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, w + 1.2, Occ.Clear); }
}
/** where trees and stalls may stand: not on a road either */
const KEEP = Occ.Road | Occ.Verge | Occ.Built | Occ.Clear;

/** a house of the village: pale boards or plaster, two storeys, a heavy grey tiled roof with wide eaves, the smaller lean-to roof round its foot */
function minka(st: Stage, b: Block) {
  const { site, atlas, spec } = st, rng = site.rng, low = spec.tier === 'low', [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 1.6), g = cell(st, b.x, b.z), two = b.w * b.d > 62, H = two ? 5.7 : 3.1, wall = rng.pick(['#efeae0', '#e2dccf', '#d9d3c4', '#c9bfae', '#8f7c69', '#e9e7e2']), roof = rng.pick(['#4c5157', '#565b60', '#43484f', '#5b5450', '#6a5148']);
  g.frame(b.x, y, b.z, b.yaw); g.paint(wall, 0.9, 0, 0, 0.7).ao(0.72, 1); g.box(0, lo - y - 1, 0, b.w, H + y - lo + 1, b.d, Face.Sides); g.paint(roof, 0.62, 0.05, 0, 0.9).ao(1, 1); if (rng.chance(0.55)) g.hip(0, H, 0, b.w, b.d, Math.min(b.w, b.d) * 0.27, 0.9); else g.gable(0, H, 0, b.w, b.d, b.d * 0.25, 0.8, wall);
  if (two && !low) { g.paint(roof, 0.62, 0.05, 0, 0.9); for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { g.quad(-b.w / 2 - 0.4, 2.5, b.d / 2 + 1.1, b.w / 2 + 0.4, 2.5, b.d / 2 + 1.1, b.w / 2, 3.1, b.d / 2, -b.w / 2, 3.1, b.d / 2); }); }
  const n = Math.max(2, Math.round(b.w / 3)), win = rng.pick(['winA', 'winB', 'winC']); for (const f of low ? [0] : [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let r = 0; r < (two ? 2 : 1); r++) for (let k = 0; k < n; k++) { if (rng.chance(0.15)) continue; g.paint(wall, 0.6, 0, 0.03, 0.2).ao(1, 1); g.panel((k - (n - 1) / 2) * (b.w / n), 0.7 + r * 2.8, b.d / 2 + 0.04, 1.8, 1.4, atlas.get(!r && !f && k === 0 ? 'doorA' : win)); } });
}
/** works and warehouses: long pale sheet-metal halls, ribbed roofs in several bays, a band of windows under the eaves */
function works(st: Stage, b: Block) {
  const { site, atlas, spec } = st, rng = site.rng, low = spec.tier === 'low', [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 2), big = b.w * b.d > 3500, h = big ? 10 : clamp(b.d * 0.3, 5, 8), g = cell(st, b.x, b.z), c = rng.pick(['#d8dbda', '#c9cfcf', '#dcd8cc', '#b9c4c6']), bays = Math.max(1, Math.round(b.w / (big ? 24 : 40))), m = b.w / bays;
  g.frame(b.x, y, b.z, b.yaw); g.paint(c, 0.65, 0.1, 0, 0.8).ao(0.75, 1); g.box(0, lo - y - 1, 0, b.w, h + y - lo + 1, b.d, Face.Sides); g.paint(big ? '#aeb7b8' : rng.pick(['#7f8f96', '#9aa5a6', '#6f8a80', '#a9a294']), 0.6, 0.15, 0, 0.9).ao(1, 1);
  for (let k = 0; k < bays; k++) { const X = (k - (bays - 1) / 2) * m; g.sub(X, 0, 0, Math.PI / 2, () => g.gable(0, h, 0, b.d, m, big ? 2.6 : m > 30 ? 2.4 : 3, 0.3, c)); }
  const n = low ? 0 : Math.floor(b.w / 9); for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let k = 0; k < n; k++) { const X = (k - (n - 1) / 2) * 9; if (k % 5 === 2) { g.paint('#8d979b', 0.7, 0.1).ao(0.85, 1); g.panel(X, 0, b.d / 2 + 0.04, 5, 4.6); } else { g.paint('#ffffff', 0.15, 0.3, 0.03, 0.2).ao(1, 1); g.panel(X, h - 2.2, b.d / 2 + 0.04, 7, 1.3, atlas.get('glass')); } } });
}
/** the grey two-storey offices where the teams work */
function offices(st: Stage, b: Block, floors: number) {
  const { site, atlas, spec } = st, low = spec.tier === 'low', [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 1.4), H = floors * 3.4 + 0.5, g = cell(st, b.x, b.z), n = Math.max(2, Math.round(b.w / 4)); g.frame(b.x, y, b.z, b.yaw); g.paint('#e4e6e4', 0.8, 0, 0, 0.7).ao(0.72, 1); g.box(0, lo - y - 1, 0, b.w, H + y - lo + 1, b.d, Face.Sides); g.paint('#aab0b0', 0.85, 0, 0, 0.9).ao(1, 1); g.box(0, H - 0.05, 0, b.w + 0.7, 0.35, b.d + 0.7, Face.All); g.paint('#f1f2ef', 0.7); g.box(0, H + 0.3, 0, b.w + 0.7, 0.5, 0.2, Face.All);
  for (const f of low ? [0] : [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let r = 0; r < floors; r++) { if (r) { g.paint('#c4c9c8', 0.8).ao(0.8, 1); g.box(0, r * 3.4 - 0.1, b.d / 2 + 0.8, b.w, 0.18, 1.6, Face.All); g.paint('#8d9796', 0.6, 0.2).ao(1, 1); g.box(0, r * 3.4 + 0.95, b.d / 2 + 1.56, b.w, 0.07, 0.07, Face.All); } for (let k = 0; k < n; k++) { g.paint('#ffffff', 0.2, 0.2, 0.05, 0.2).ao(1, 1); g.panel((k - (n - 1) / 2) * (b.w / n), r * 3.4 + 1, b.d / 2 + 0.04, b.w / n - 0.8, 1.5, atlas.get('glass')); } } });
  if (!low) for (let k = 0; k < 5; k++) { g.paint('#c9cecd', 0.6, 0.2).ao(0.8, 1); g.box((k - 2) * b.w * 0.17, H + 0.3, b.d * 0.2 * (k % 2 ? 1 : -1), 2.2, 1.3, 1.4); }
}
/** the theatre at the foot of the wheel: a white vault on dark glass */
function hall7(st: Stage, b: Block) {
  const { site, atlas } = st, [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 1.5), g = cell(st, b.x, b.z), H = 6.5, n = 8, w = b.w + 3, d = b.d + 3; g.frame(b.x, y, b.z, b.yaw); g.paint('#e9e9e4', 0.8).ao(0.7, 1); g.box(0, lo - y - 1, 0, b.w, H + y - lo + 1, b.d, Face.Sides); g.paint('#ffffff', 0.12, 0.35, 0.05).ao(1, 1); for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let k = 0; k < 6; k++) g.panel((k - 2.5) * (b.w / 6), 0.5, b.d / 2 + 0.05, b.w / 6 - 0.3, 4.8, atlas.get('glass')); });
  g.paint('#f5f5f1', 0.5, 0.08, 0, 0.35).ao(1, 1); for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI, c = ((k + 1) / n) * Math.PI, z0 = (Math.cos(a) * d) / 2, z1 = (Math.cos(c) * d) / 2, y0 = H + Math.sin(a) * 4.4, y1 = H + Math.sin(c) * 4.4; g.quad(-w / 2, y0, z0, w / 2, y0, z0, w / 2, y1, z1, -w / 2, y1, z1); g.tri3(w / 2, y0, z0, w / 2, H, 0, w / 2, y1, z1); g.tri3(w / 2, y0, z0, w / 2, y1, z1, w / 2, H, 0); g.tri3(-w / 2, y0, z0, -w / 2, y1, z1, -w / 2, H, 0); }
}
/** shops and rides of the park: bright walls, cheerful roofs */
function funhouse(st: Stage, b: Block) {
  const { site, atlas, spec } = st, rng = site.rng, low = spec.tier === 'low', [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = Math.min(hi, lo + 1.8), g = cell(st, b.x, b.z), A = b.w * b.d, H = A > 900 ? 8.5 : A > 260 ? 5.2 : 3.6, wall = rng.pick(PASTEL), top = rng.pick(TOPS); g.frame(b.x, y, b.z, b.yaw); g.paint(wall, 0.85, 0, 0, 0.5).ao(0.75, 1); g.box(0, lo - y - 1, 0, b.w, H + y - lo + 1, b.d, Face.Sides);
  if (A > 900) { g.paint('#e7e4da', 0.8, 0, 0, 0.7).ao(1, 1); g.box(0, H, 0, b.w + 0.6, 0.6, b.d + 0.6, Face.All); g.paint(top, 0.6); g.box(0, H - 1.4, 0.1, b.w + 0.3, 1, b.d + 0.3, Face.Sides); g.paint('#cfcabd', 0.8); g.box(b.w * 0.2, H + 0.6, 0, b.w * 0.2, 2.4, b.d * 0.4); } else { g.paint(top, 0.7, 0, 0, 0.6).ao(1, 1); const r = rng.next(); if (r < 0.45) g.hip(0, H, 0, b.w, b.d, Math.min(b.w, b.d) * 0.36, 0.7); else if (r < 0.8) g.gable(0, H, 0, b.w, b.d, b.d * 0.34, 0.6, wall); else { g.box(0, H, 0, b.w + 0.5, 0.5, b.d + 0.5, Face.All); g.cyl(0, H + 0.5, 0, Math.min(b.w, b.d) * 0.3, 0.05, 4, 8); } }
  const n = Math.max(1, Math.round(b.w / 4)); for (const f of low ? [0] : [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let k = 0; k < n; k++) { g.paint('#ffffff', 0.18, 0.2, 0.08, 0.1).ao(1, 1); g.panel((k - (n - 1) / 2) * (b.w / n), 0.6, b.d / 2 + 0.05, b.w / n - 0.9, 2.1, atlas.get('glass')); } if (!low && A < 900) for (let k = 0; k < n * 2; k++) { g.paint(k % 2 ? '#f6f3ea' : top, 0.8).ao(1, 1); const a = (k / (n * 2) - 0.5) * b.w, c = a + b.w / (n * 2); g.quad(a, 2.6, b.d / 2 + 1.3, c, 2.6, b.d / 2 + 1.3, c, 3.1, b.d / 2 + 0.04, a, 3.1, b.d / 2 + 0.04); } });
}

/** still, dark water: balancing ponds and the old irrigation ponds of the valley */
function ponds(st: Stage) {
  const { track, site } = st; for (const l of track.survey!.ponds ?? []) {
    const P: THREE.Vector2[] = []; let cx = 0, cz = 0, lo = 1e9; for (let i = 0; i < l.length; i += 2) { const x = l[i] / 10, z = l[i + 1] / 10; P.push(new THREE.Vector2(x, z)); cx += x; cz += z; } cx /= P.length; cz /= P.length; let rim = 0; for (const p of P) { rim += site.ground(p.x, p.y) / P.length; lo = Math.min(lo, site.ground(lerp(cx, p.x, 0.5), lerp(cz, p.y, 0.5))); } const y = Math.min(rim, Math.max(lo, site.ground(cx, cz)) + 0.35), g = cell(st, cx, cz); g.frame(0, 0, 0); g.paint('#3b5651', 0.07, 0.25, 0, 0).ao(1, 1);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P, [])) { const u = P[a], v = P[b], w = P[c]; if ((v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x) < 0) g.tri3(u.x, y, u.y, v.x, y, v.y, w.x, y, w.y); else g.tri3(u.x, y, u.y, w.x, y, w.y, v.x, y, v.y); }
    for (const p of P) for (let f = 0; f <= 1; f += 0.2) site.claim(lerp(cx, p.x, f), lerp(cz, p.y, f), 4, Occ.Clear);
  }
}

/** rows of transporters, vans and white marquees behind the pit hall and beside the offices */
function paddock(st: Stage) {
  const { track, site, spec } = st, rng = site.rng, low = spec.tier === 'low', p = blankSample(), cols = ['#eceeec', '#c8372f', '#22303a', '#f0c12e', '#e4e8ea', '#2d6fb0', '#1f7a5c', '#d8dbda'], L = track.length;
  const row = (s0: number, s1: number, d: number, tents: number, gap: number) => { for (let s = s0; s < s1;) { const tent = rng.chance(tents), w = tent ? 10 : 3.4; track.at(mod(s + w / 2, L), -d, p); const x = p.x, z = p.z, yaw = Math.atan2(-p.lx, -p.lz) + (rng.chance(0.5) ? Math.PI : 0); s += w + (low ? gap * 3 : gap); if (!site.freeBox(x, z, yaw, w / 2, 4.6, Occ.Road | Occ.Built) || rng.chance(0.12)) continue; site.claimBox(x, z, yaw, w / 2, 4.8); if (tent) tentAt(st, x, z, yaw, w, 8); else vehicle(cell(st, x, z), x, site.ground(x, z) + 0.06, z, yaw, rng.chance(0.7) ? 'truck' : rng.chance(0.6) ? 'van' : 'bus', rng.pick(cols)); } };
  row(5486, 5796, 67, 0.12, 1.3); if (!low) row(5500, 5790, 82, 0.3, 1.6); row(5520, 5780, 97, 0.45, 2); if (!low) { row(5700, 5790, 116, 0.6, 2.4); row(L + 10, L + 70, 70, 0.5, 3); row(L + 16, L + 90, 88, 0.4, 3); }
  // people carry things about between them
  for (let s = 5500; s < 5790; s += 22) { track.at(s, -74.5, p); crowd(st, p.x, p.z, 7, 7); }
}
function tentAt(st: Stage, x: number, z: number, yaw: number, w: number, d: number, hex = '#f5f6f3') { const g = cell(st, x, z), y = st.site.ground(x, z), h = 2.7; g.frame(x, y, z, yaw); g.paint('#eef0ed', 0.8, 0, 0.03, 0.05).ao(0.85, 1); g.box(0, -0.7, 0, w, h + 0.7, d, Face.Sides); g.paint(hex, 0.8, 0, 0.03, 0.05).ao(1, 1); g.hip(0, h, 0, w, d, Math.min(w, d) * 0.28, 0.2); }

/** the square behind the grandstand: pyramid tents selling caps and noodles, people between them */
function stalls(st: Stage) {
  const { site, spec } = st, rng = site.rng, low = spec.tier === 'low'; const kinds = [['yataiA', '#c8372f'], ['yataiB', '#2f7f6d'], ['yataiC', '#e39a2c'], ['yataiD', '#f3f3ee']] as const;
  for (const [k, hex] of kinds) st.propKind(k, 640, (g) => { g.paint('#d9d8d0', 0.6, 0.1).ao(0.8, 1); for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(a * 1.9, -0.4, b * 1.9, 0.09, 2.9, 0.09, Face.Sides); g.paint('#eeeae0', 0.8).ao(0.7, 1); g.box(0, -0.3, 1.5, 3.7, 1.3, 0.7, Face.NoBottom); g.paint(hex, 0.8, 0, 0.02, 0).ao(1, 1); g.hip(0, 2.5, 0, 4, 4, 1.3, 0.1); for (let f = 0; f < 4; f++) g.sub(0, 0, 0, (f * Math.PI) / 2, () => { g.paint(hex, 0.8).ao(0.9, 1); g.panel(0, 2.15, 2.06, 4.1, 0.36); }); });
  const row = (x: number, z: number, a: number, n: number) => { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < n; k++) { const u = k * 5, X = x + c * u, Z = z - s * u; if (!site.freeBox(X, Z, a, 2.2, 2.2, Occ.Road | Occ.Built)) continue; site.claimBox(X, Z, a, 2.6, 2.6); st.prop(rng.pick(kinds)[0], X, site.ground(X, Z), Z, a, 1, 1, 1, rng.range(0.92, 1.04)); if (!low) crowd(st, X + s * 4.5, Z + c * 4.5, 4, 5); } };
  row(600, -262, -0.88, 12); row(608, -276, -0.88, 12); row(560, -300, -0.88, 8); row(560, -372, -1.2, 9); row(664, -128, -0.88, 12); row(674, -140, -0.88, 12); row(700, -96, -0.88, 8); row(462, -350, -0.9, 8);
}

const PAINTS: [string, string][] = [['kei0', '#e9ebea'], ['kei1', '#30363b'], ['kei2', '#9fb6bd'], ['kei3', '#8c2f2a'], ['kei4', '#c9ccca']];
/** small, tall, square cars: the ones people really come in */
function parked(st: Stage) {
  const { track, site, spec } = st, rng = site.rng, p = blankSample(); if (spec.tier === 'low') return; let all = spec.tier === 'medium' ? 1100 : 2200;
  for (const [k, hex] of PAINTS) st.propKind(k, 560, (g) => { g.paint(hex, 0.3, 0.25, 0, 0.1).ao(0.55, 1); g.box(0, 0.3, 0, 1.56, 0.66, 3.5); g.paint('#141a1f', 0.12, 0.4).ao(1, 1); const a = 0.96, h = 1.66; g.quad(-0.74, a, 1.15, 0.74, a, 1.15, 0.66, h, 0.72, -0.66, h, 0.72).quad(0.74, a, -1.7, -0.74, a, -1.7, -0.68, h, -1.62, 0.68, h, -1.62).quad(0.74, a, 1.15, 0.74, a, -1.7, 0.68, h, -1.62, 0.66, h, 0.72).quad(-0.74, a, -1.7, -0.74, a, 1.15, -0.66, h, 0.72, -0.68, h, -1.62); g.paint(hex, 0.3, 0.25); g.quad(-0.66, h, 0.72, 0.66, h, 0.72, 0.68, h, -1.62, -0.68, h, -1.62); });
  const near = (l: readonly number[]) => { let x = 0, z = 0; for (let i = 0; i < l.length; i += 2) { x += l[i]; z += l[i + 1]; } x /= l.length * 5; z /= l.length * 5; const q = track.project(x, z, -1, p); return Math.hypot(x - track.x[q.i], z - track.z[q.i]); };
  for (const lot of [...track.survey!.lots].sort((a, b) => near(a) - near(b))) {
    const n = lot.length / 2; if (n < 3) continue; let k = 0, best = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(lot[j * 2] - lot[i * 2], lot[j * 2 + 1] - lot[i * 2 + 1]); if (l > best) { best = l; k = i; } x0 = Math.min(x0, lot[i * 2] / 10); x1 = Math.max(x1, lot[i * 2] / 10); z0 = Math.min(z0, lot[i * 2 + 1] / 10); z1 = Math.max(z1, lot[i * 2 + 1] / 10); }
    const j = (k + 1) % n, ux = (lot[j * 2] - lot[k * 2]) / best, uz = (lot[j * 2 + 1] - lot[k * 2 + 1]) / best, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2, yaw = Math.atan2(-uz, ux); let left = Math.min(all, spec.tier === 'medium' ? 150 : 300);
    const inside = (x: number, z: number) => { let c = false; for (let i = 0, q = n - 1; i < n; q = i++) { const ax = lot[i * 2] / 10, az = lot[i * 2 + 1] / 10, bx = lot[q * 2] / 10, bz = lot[q * 2 + 1] / 10; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; };
    for (let v = -R, r = 0; v < R; v += r++ % 2 ? 10.6 : 4.6) for (let u = -R; u < R && left > 0; u += 2.5) { const x = cx + ux * u - uz * v, z = cz + uz * u + ux * v; if (!inside(x, z) || !rng.chance(0.86) || !site.free(x, z, 2, Occ.Road | Occ.Built)) continue; st.prop(rng.pick(PAINTS)[0], x, site.ground(x, z) + 0.03, z, yaw + (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.03, 0.03), 1, rng.range(0.88, 1.08), rng.range(0.96, 1.22), rng.range(0.75, 1.1)); left--; all--; }
  }
}

/** tall narrow banners on a pole with an arm, in rows along the ways in, and loudspeakers on masts behind the fences */
function banners(st: Stage) {
  const { track, site, spec } = st, low = spec.tier === 'low', p = blankSample();
  for (const [k, hex, two] of [['noboriA', '#c8372f', '#f5f3ec'], ['noboriB', '#1f7a5c', '#f5f3ec'], ['noboriC', '#f0c12e', '#23303a'], ['noboriD', '#f5f3ec', '#c8372f']] as const) st.propKind(k, 380, (g) => { g.paint('#eceeec', 0.5, 0.1).ao(1, 1); g.box(-0.4, -0.3, 0, 0.05, 4.9, 0.05, Face.Sides); g.box(0, 4.45, 0, 0.8, 0.04, 0.04, Face.All); for (const e of [0, Math.PI]) g.sub(0, 0, 0, e, () => { for (let q = 0; q < 5; q++) { g.paint(hex, 0.75, 0, 0.03, 0.1).ao(1, 1); g.flag = 0.02 + (4 - q) * 0.03; g.panel(0, 0.9 + q * 0.7, 0.015, 0.72, 0.7); if (q === 1 || q === 3) { g.paint(two, 0.75, 0, 0.03, 0.1); g.panel(0, 1.08 + q * 0.7, 0.024, 0.42, 0.34); } } g.flag = 0; }); });
  let n = 0; for (const [side, a, b, gap, o] of [[1, 650, 745, 6, 11], [1, 5202, 5300, 6, 6.6], [1, 2010, 2160, 9, 4.4], [-1, 2566, 2690, 6, 5.6], [-1, 4690, 4830, 7, 4.6], [1, 62, 232, 7, 5.4], [-1, 3440, 3570, 8, 4.6], [1, 850, 980, 8, 19]] as const) for (let s = a; s < b; s += gap * (low ? 2 : 1)) { const k = ['noboriA', 'noboriD', 'noboriB', 'noboriC'][Math.floor(n++ / 5) % 4], d = site.wall(s, side) + o; track.at(s, side * d, p); if (!site.free(p.x, p.z, 0.8, Occ.Road)) continue; st.prop(k, p.x, site.ground(p.x, p.z), p.z, Math.atan2(-p.tx, -p.tz) + 0.25, 1, 1, 1, 1); }
  st.propKind('horn', 260, (g) => { g.paint('#7f8a87', 0.5, 0.3).ao(0.9, 1); g.box(0, -0.5, 0, 0.12, 7.6, 0.12, Face.Sides); g.paint('#d7d9d3', 0.5); for (const a of [0.5, 2.6]) g.sub(0, 6.5, 0, a, () => { g.beam(0, 0, 0, 0, 0, 0.35, 0.16); const r = 0.34; for (let k = 0; k < 6; k++) { const u = (k / 6) * 6.2832, v = ((k + 1) / 6) * 6.2832; g.tri3(Math.cos(u) * r, Math.sin(u) * r, 0.75, Math.cos(v) * r, Math.sin(v) * r, 0.75, 0, 0, 0.6); g.tri3(Math.cos(v) * r, Math.sin(v) * r, 0.75, Math.cos(u) * r, Math.sin(u) * r, 0.75, 0, 0, 0.3); } }); });
  for (let s = 40; s < track.length; s += low ? 180 : 74) for (const side of [1, -1] as const) { if (site.pitSide(s, side, 20) || track.onDeck(track.idx(s)) || track.snug(track.idx(s)) > 0.2 || (Math.floor(s / 74) + (side > 0 ? 0 : 1)) % 2) continue; track.at(s, side * (site.wall(s, side) + 4.2), p); if (site.free(p.x, p.z, 1, Occ.Road)) st.prop('horn', p.x, site.ground(p.x, p.z), p.z, Math.atan2(p.tx, p.tz)); }
}

/** concrete poles with sagging wires along the village roads */
function wires(st: Stage) {
  const { track, site } = st, p = blankSample(); let n = 0; st.propKind('pole', 700, (g) => { g.paint('#a7a49b', 0.85).ao(0.8, 1); g.cyl(0, -0.6, 0, 0.17, 0.11, 10.6, 6, false); g.paint('#7c8385', 0.6, 0.3); for (const h of [8.2, 9.3]) g.box(0, h, 0, 1.9, 0.1, 0.1, Face.All); g.paint('#8c9696', 0.6, 0.2); g.box(0.36, 6.4, 0, 0.5, 0.9, 0.5, Face.All); });
  for (const r of track.survey!.roads) { if (r[0] < 45 || r[1] || n > 260) continue; let left = 16, prev: [number, number, number] | null = null; for (let i = 2; i + 3 < r.length; i += 2) { const ax = r[i] / 10, az = r[i + 1] / 10, bx = r[i + 2] / 10, bz = r[i + 3] / 10, l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue; const ox = -(bz - az) / l, oz = (bx - ax) / l, w = r[0] / 20 + 1.6; while (left < l) { const f = left / l, x = lerp(ax, bx, f) + ox * w, z = lerp(az, bz, f) + oz * w; left += 34; const q = track.project(x, z, -1, p), out = Math.hypot(x - track.x[q.i], z - track.z[q.i]) - (q.d > 0 ? track.wallL[q.i] : track.wallR[q.i]); if (out < 16 || out > 300 || !site.free(x, z, 1.5, Occ.Road | Occ.Built)) { prev = null; continue; } const y = site.ground(x, z); st.prop('pole', x, y, z, Math.atan2(-(bz - az), bx - ax) + Math.PI / 2); n++; if (prev) { const g = st.cellAt(x, z, true), nx = track.x[q.i] - x, nz = track.z[q.i] - z, side: V3 = [nx, 0, nz]; g.frame(0, 0, 0).paint('#2f3437', 0.8).ao(1, 1); /* a flat ribbon turned to the road is all one sees of a wire */ for (const e of [-0.8, 0.8]) for (let k = 0; k < 3; k++) { const a = k / 3, b = (k + 1) / 3, sag = (t: number) => -3.6 * t * (1 - t); const u: V3 = [lerp(prev[0], x, a) + ox * e, lerp(prev[1], y, a) + 9.38 + sag(a), lerp(prev[2], z, a) + oz * e], v: V3 = [lerp(prev[0], x, b) + ox * e, lerp(prev[1], y, b) + 9.38 + sag(b), lerp(prev[2], z, b) + oz * e]; face(g, u, v, [v[0], v[1] + 0.055, v[2]], [u[0], u[1] + 0.055, u[2]], side); } } prev = [x, y, z]; } left -= l; } }
}

// ───────────────────────── the woods ─────────────────────────
/** as high as they were measured: dark cedars planted in blocks, evergreen oaks, deciduous oaks in new leaf, bamboo running down into the valleys */
export async function plants(st: Stage, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec } = st, rng = site.rng, low = spec.tier === 'low', K = P.kinds, W = track.survey!.wood, C = W.cell, p = blankSample(), at = (ix: number, iz: number) => (ix < 0 || iz < 0 || ix >= W.w || iz >= W.h ? 0 : W.tall[iz * W.w + ix]); let n = 0;
  const tree = (x: number, z: number, h: number, inner: number, dark: boolean) => {
    const y = site.ground(x, z) - 0.25, yaw = rng.range(0, 6.28), g = rng.range(0.8, 1.12), bam = noise2(x / 85, z / 85, 21), sug = noise2(x / 130, z / 130, 4), q = rng.next(); n++;
    if (bam > 0.76 && q < 0.8) st.plant(K.take, x, y, z, clamp(h / 11, 0.75, 1.35) * inner, yaw, [g * 0.7, g * 0.72, g * 0.62], 0, 1 / inner);
    else if (dark ? sug > 0.38 && q < 0.86 : sug > 0.7 && q < 0.4) st.plant(K.sugi, x, y, z, clamp((h * 1.12) / 18, 0.45, 1.3) * inner, yaw, [g * 0.66, g * 0.74, g * 0.56], 0, 1.04 / inner);
    else if (dark || q < 0.24) st.plant(K.kashi, x, y, z, (h / K.kashi.height) * inner, yaw, [g * 0.74, g * 0.84, g * 0.56], 0, 1 / inner);
    else { const v = rng.next(), t: [number, number, number] = v < 0.5 ? [g * 0.8, g * 0.78, g * 0.66] : v < 0.78 ? [g * 1.06, g * 0.92, g * 0.86] : v < 0.92 ? [g * 0.66, g * 0.7, g * 0.6] : [g * 1.16, g * 0.88, g * 0.98]; st.plant(K.nara, x, y, z, (h / K.nara.height) * inner, yaw, t, 0, 1.02 / inner); }
  };
  for (let iz = 0; iz < W.h; iz++) {
    if (iz % 24 === 0) await breathe();
    for (let ix = 0; ix < W.w; ix++) {
      const t = at(ix, iz), l = W.rows ? W.rows[iz * W.w + ix] : 0; if (!t && !l) continue; const x0 = W.x0 + (ix + 0.5) * C, z0 = W.z0 + (iz + 0.5) * C, dark = !!W.spruce[iz * W.w + ix];
      if (!t) { const x = x0 + rng.range(-0.35, 0.35) * C, z = z0 + rng.range(-0.35, 0.35) * C; if ((!low || rng.chance(0.55)) && site.free(x, z, 1.4, KEEP)) tree(x, z, clamp((l - rng.next() * 0.6) * 5, 3.5, 16), 1, dark); continue; }
      track.project(x0, z0, -1, p); const out = Math.hypot(x0 - track.x[p.i], z0 - track.z[p.i]) - (p.d > 0 ? track.wallL[p.i] : track.wallR[p.i]), rim = !at(ix - 1, iz) || !at(ix + 1, iz) || !at(ix, iz - 1) || !at(ix, iz + 1), odd = (ix + iz * 2) % 5;
      const want = out < 30 ? (low ? 1.4 : 3.8) : out < ROOF_FROM + 24 ? (low ? 1 : 3.1) : rim ? (low ? 0.9 : out < 420 ? 2.6 : 1.4) : out < 300 ? (odd < 3 ? 0 : low ? 0.6 : 0.9) : 0;
      for (let k = want; k > 0; k--) { if (k < 1 && !rng.chance(k)) break; const x = x0 + rng.range(-0.5, 0.5) * C, z = z0 + rng.range(-0.5, 0.5) * C; if (!site.free(x, z, 1.4, KEEP)) continue; tree(x, z, clamp((t - rng.next() * 0.75) * 5, 3.5, 22), out > 90 && !rim ? 1.3 : 1, dark); }
    }
  }
  // a belt of trees on the crest behind the terraces: what one sees above the heads from the road
  for (const [side, a, b, from] of [[1, 640, 1262, 34], [1, 1262, 1420, 22], [-1, 1440, 1600, 24], [1, 1930, 2170, 22], [-1, 2540, 2880, 26], [-1, 3330, 3900, 24], [1, 4040, 4340, 18], [-1, 4660, 4900, 20], [1, 4960, 5190, 24], [1, 160, 420, 30]] as const) for (let s = a; s < b; s += low ? 14 : 6.5) for (let r = 0; r < (low ? 1 : 3); r++) {
    const q = track.at(s + rng.range(-3, 3), side * (site.wall(s, side) + from + r * 7 + rng.range(-3, 3)), p), x = q.x, z = q.z; if (noise2(x / 42, z / 42, 31) < 0.4 || !site.free(x, z, 2.4, KEEP)) continue; tree(x, z, rng.range(6, 12), 1, noise2(x / 70, z / 70, 8) > 0.55); site.claim(x, z, 1.4);
  }
  st.marks.trees = [n, 0, 0];
  // bushes and young bamboo on the banks, where nobody mows
  for (let q = 0; q < (low ? 170 : 760); q++) { const s = rng.next() * track.length, side = rng.chance(0.5) ? 1 : -1; track.at(s, side * (site.wall(s, side) + rng.range(4.5, 32)), p); if (site.pitSide(s, side, 20) || !site.free(p.x, p.z, 2, KEEP) || noise2(p.x / 55, p.z / 55, 9) < 0.42) continue; const g = rng.range(0.8, 1.1), y = site.ground(p.x, p.z) - 0.2; if (rng.chance(0.86)) st.plant(K.bush, p.x, y, p.z, rng.range(0.6, 1.5), rng.range(0, 6.28), [g * 0.84, g * 0.84, g * 0.62], 0, rng.range(0.7, 1.1)); else st.plant(K.nara, p.x, y, p.z, rng.range(0.32, 0.6), rng.range(0, 6.28), [g * 0.9, g * 0.84, g * 0.74]); }
}
