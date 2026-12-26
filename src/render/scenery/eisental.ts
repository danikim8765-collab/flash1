import * as THREE from 'three';
import { mod } from '../../core/math';
import type { Edge } from './barriers';
import type { PlantSet } from './foliage';
import { Face, type Geo } from './geo';
import { band, field, house, noise2, rock, type HouseStyle } from './kit';
import { Occ } from './site';
import type { Stage } from './stage';

const CHALET: HouseStyle = { kind: 'chalet', walls: ['#e9e2d2', '#e3dac6', '#efe9dc'], roofs: ['#4a443f', '#5b4636', '#57504a', '#6b3a2c'], wins: ['winA', 'winC'], doors: ['doorA', 'doorB'], glow: 0.45, plinth: '#807c74' };

export async function dressEisental(st: Stage, edges: Record<1 | -1, Edge>, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', b = track.bounds, dn = Math.min(1.25, spec.density), K = P.kinds;
  mill(st); viaduct(st, low); cableCar(st, low); await breathe();
  /** pastures: 1 in the middle of a clearing */
  const meadow = (x: number, z: number) => noise2(x / 210, z / 210, 11) * 0.75 + noise2(x / 80, z / 80, 12) * 0.25;

  // ── hamlets on the pastures ──
  let made = 0; const want = low ? 26 : 84;
  for (let k = 0; k < 5000 && made < want; k++) {
    const x = rng.range(b.minX - 260, b.maxX + 260), z = rng.range(b.minZ - 220, b.maxZ + 260); if (meadow(x, z) < 0.6) continue;
    const e = 5, gx = site.ground(x + e, z) - site.ground(x - e, z), gz = site.ground(x, z + e) - site.ground(x, z - e), sl = Math.hypot(gx, gz); if (sl > 4.6) continue;
    const w = rng.range(9, 13), d = rng.range(9, 14), yaw = sl > 0.7 ? Math.atan2(-gx, -gz) : rng.range(0, 6.28); if (!site.freeBox(x, z, yaw, w / 2 + 3, d / 2 + 4)) continue; site.claimBox(x, z, yaw, w / 2 + 2, d / 2 + 3); house(st, st.cellAt(x, z), atlas, x, z, yaw, w, d, rng.chance(0.4) ? 3 : 2, CHALET, rng, low ? 0 : 1); made++;
  }
  // ── cows and paddock fences where a pasture meets the road ──
  let cows = 0; for (let k = 0; k < 1500 && cows < (low ? 10 : 46); k++) { const s = rng.next() * track.length, side = rng.chance(0.5) ? 1 : -1, q = track.at(s, side * (site.wall(s, side) + rng.range(9, 44))), x = q.x, z = q.z; if (meadow(x, z) < 0.54 || !site.free(x, z, 3) || site.pitSide(s, side, 30)) continue; for (let c = 0; c < 4; c++) { const X = x + rng.range(-9, 9), Z = z + rng.range(-9, 9); if (!site.free(X, Z, 2)) continue; site.claim(X, Z, 3); const g = st.nearAt(s); g.frame(X, site.ground(X, Z), Z, rng.range(0, 6.28), rng.range(0.92, 1.05)); cow(g, rng.int(0, 2), rng.chance(0.6)); cows++; } if (cows === 0) st.marks.cows = [x, site.ground(x, z), z]; }
  for (const side of [1, -1] as const) { const e = edges[side], stp = Math.max(2, Math.round(4 / track.ds)); for (let i = 0; i < track.n; i += stp) { const j = (i + stp) % track.n, s = i * track.ds, o = 5.4, ax = e.x[i] + e.ox[i] * o, az = e.z[i] + e.oz[i] * o, bx = e.x[j] + e.ox[j] * o, bz = e.z[j] + e.oz[j] * o; if (low || site.pitSide(s, side, 20) || meadow(ax, az) < 0.5 || Math.hypot(bx - ax, bz - az) > 6 || !site.free(ax, az, 1, Occ.Road | Occ.Built) || !site.free(bx, bz, 1, Occ.Road | Occ.Built)) continue; const g = st.nearAt(s), ya = site.ground(ax, az), yb = site.ground(bx, bz); g.frame(0, 0, 0); g.paint('#8a6a48', 0.95, 0, 0, 1).ao(0.8, 1); g.box(ax, ya - 0.5, az, 0.14, 1.75, 0.14, 15); g.beam(ax, ya + 0.55, az, bx, yb + 0.55, bz, 0.05, 0.13); g.beam(ax, ya + 1.0, az, bx, yb + 1.0, bz, 0.05, 0.13); } }
  await breathe();
  // ── rocks, bigger the steeper it gets ──
  for (let k = 0; k < (low ? 40 : 210); k++) { const s = rng.next() * track.length, side = rng.chance(0.5) ? 1 : -1, q = track.at(s, side * (site.wall(s, side) + 4 + rng.next() ** 2 * 60)), x = q.x, z = q.z; if (!site.free(x, z, 3) || site.pitSide(s, side, 20)) continue; const r = rng.range(0.6, 2.4), g = st.nearAt(s); g.frame(0, 0, 0); rock(g, x, site.ground(x, z) - 0.3, z, r, r * rng.range(0.7, 1.4), rng.pick(['#8d9089', '#7b7e78', '#9a988c', '#6f756c']), rng); site.claim(x, z, 2.9); }
  // ── the forest ──
  const cool = (k: number): [number, number, number] => [k * 0.92, k * 0.96, k * 0.9], con = [K.conifer, K.conifer2, K.conifer];
  band(st, con, { step: (low ? 6.8 : 5.6) / dn, rows: low ? 3 : 4, from: 8, gap: low ? 13 : 9, r: 3, scale: [0.72, 1.42], tint: cool, stretch: [0.92, 1.18], keep: (_s, _d, row, x, z) => meadow(x, z) < 0.53 + row * 0.02 }); await breathe();
  band(st, [K.birch, K.birch, K.leafy], { step: low ? 40 : 17, rows: 2, from: 6.4, gap: 9, r: 3, scale: [0.75, 1.15], tint: (k) => [k * 1.05, k, k * 0.92], keep: (s, side) => noise2(s / 120, side * 3, 17) > 0.45 });
  field(st, con, { pitch: (low ? 25 : 19.5) / Math.sqrt(dn), r: 4, scale: [0.95, 1.75], tint: cool, stretch: [0.95, 1.2], keep: (x, z) => meadow(x, z) < 0.57 }); await breathe();
  field(st, [K.leafy, K.birch], { pitch: low ? 90 : 62, r: 4, scale: [0.8, 1.3], tint: (k) => [k * 1.02, k, k * 0.9], keep: () => true });
}
function cow(g: Geo, k: number, graze: boolean) {
  const c = ['#8a5a36', '#efe9df', '#3a2f28'][k], c2 = ['#f2e8d8', '#6b4327', '#efe9df'][k]; g.paint(c, 0.9, 0, 0, 0.8).ao(0.7, 1); g.box(0, 0.72, 0, 0.66, 0.78, 1.7, Face.All); g.paint(c2, 0.9); g.box(0, 0.78, -0.25, 0.68, 0.45, 0.6, Face.Sides); g.box(0, 0.68, -0.45, 0.34, 0.14, 0.4, Face.All);
  g.paint(c, 0.9); for (const a of [-0.24, 0.24]) for (const b of [-0.68, 0.68]) g.box(a, 0, b, 0.16, 0.76, 0.18, 15); g.beam(0, 0.72, -0.86, 0, 1.4, -0.86, 0.07); const y = graze ? 0.25 : 1.35; g.beam(0, 1.25, 0.8, 0, y + 0.2, 1.25, 0.3, 0.42); g.box(0, y, 1.35, 0.28, 0.32, 0.55, Face.All); g.paint(c2, 0.9); g.box(0, y - 0.01, 1.62, 0.24, 0.22, 0.1, Face.All); g.paint('#e8dfc8', 0.7); for (const a of [-1, 1]) g.beam(a * 0.12, y + 0.3, 1.2, a * 0.3, y + 0.48, 1.22, 0.05); g.paint(c, 0.9); g.box(0, y + 0.18, 1.14, 0.62, 0.1, 0.1, Face.All);
}

/** water mill with a turning wheel on the outside of the corner named after it */
function mill(st: Stage) {
  const { track, site, atlas } = st, rng = site.rng, c = track.corners.find((q) => q.name.includes('물레')) ?? track.corners[8], side = (-c.dir) as 1 | -1; let best: [number, number, number, number] | null = null;
  for (let s = c.s0 - 60; s < c.s1 + 70 && !best; s += 8) for (const o of [17, 22, 28]) { const q = track.at(s, side * (site.wall(s, side) + o)), yaw = Math.atan2(-side * q.lx, -side * q.lz); if (site.freeBox(q.x, q.z, yaw, 11, 7)) { best = [q.x, q.z, yaw, s]; break; } }
  if (!best) return; const [x, z, yaw] = best; site.claimBox(x, z, yaw, 13, 9); const g = st.cellAt(x, z), [lo] = site.footing(x, z, yaw, 8, 5), y = site.ground(x, z); st.marks.mill = [x, y, z];
  const T = house(st, g, atlas, x, z, yaw, 13, 10, 2, { ...CHALET, wins: ['winA'], glow: 0.7, plinth: '#8d8a82' }, rng, 1); g.frame(x, y, z, yaw);
  // race and trough in front of the gable wall, wheel on the side that faces the road
  g.paint('#77736a', 0.95, 0, 0, 1).ao(0.7, 1); g.box(0, lo - y - 1, 7.8, 19, y - lo + 1.5, 0.5); g.box(0, lo - y - 1, 10.6, 19, y - lo + 1.5, 0.5); g.paint('#7fb0bd', 0.06, 0.2, 0.05, 0); g.box(0, 0.2, 9.2, 19, 0.1, 2.5, Face.T);
  g.paint('#6b4a2e', 0.9); g.box(-8, T - y - 1.2, 9.2, 9.6, 0.6, 1.3, Face.All); for (const a of [-12, -8, -5]) g.box(a, 0, 9.2, 0.35, T - y - 1.2, 0.35, 15); g.paint('#d9eef2', 0.2, 0, 0.35, 0); g.quad(-3.9, 0.3, 9.9, -2.9, 0.3, 9.9, -3.2, T - y - 0.8, 9.6, -3.8, T - y - 0.8, 9.6);
  const w = st.geo(900); w.frame(0, 0, 0).paint('#5d3f27', 0.9, 0, 0, 1).ao(1, 1); const R = 3.3, N = 14; for (const e of [-0.75, 0.75]) for (let k = 0; k < N; k++) { const a = (k / N) * 6.2832, a2 = ((k + 1) / N) * 6.2832; w.beam(Math.cos(a) * R, Math.sin(a) * R, e, Math.cos(a2) * R, Math.sin(a2) * R, e, 0.16, 0.5); if (k % 2 === 0) w.beam(0, 0, e, Math.cos(a) * R, Math.sin(a) * R, e, 0.16, 0.2); } w.paint('#7d5a3a', 0.9); for (let k = 0; k < N; k++) { const a = (k / N) * 6.2832; w.beam(Math.cos(a) * (R - 0.1), Math.sin(a) * (R - 0.1), -0.72, Math.cos(a) * (R - 0.1), Math.sin(a) * (R - 0.1), 0.72, 0.7, 0.08); } w.beam(0, 0, -1.6, 0, 0, 1.2, 0.35);
  const m = st.part(w, 480), co = Math.cos(yaw), si = Math.sin(yaw), lx = -0.6, lz = 9.2; m.position.set(x + co * lx + si * lz, y + R + 0.05, z - si * lx + co * lz); m.rotation.set(0, yaw, 0, 'YXZ'); st.ticks.push((t) => { m.rotation.z = -t * 0.55; });
}

/** railway viaduct across the valley with a small red train */
function viaduct(st: Stage, low: boolean) {
  const { track, site } = st, b = track.bounds, A: [number, number] = [b.minX + 684, b.minZ + 499], B: [number, number] = [b.minX + 290, b.minZ + 319], L = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L, yaw = Math.atan2(dx, dz), span = 24, y = Math.min(62, Math.max(site.ground(A[0], A[1]), site.ground(B[0], B[1])) + 3); st.marks.viaduct = [(A[0] + B[0]) / 2, y, (A[1] + B[1]) / 2];
  const ext = 90, n = Math.floor((L + ext * 2) / span), stone = st.atlas.get('stone'), W = 5.2, rad = span / 2 - 1.9;
  for (let k = 0; k < n; k++) {
    const u = -ext + k * span, X = A[0] + dx * (u + span / 2), Z = A[1] + dz * (u + span / 2), gr = Math.min(site.ground(X, Z), site.ground(X - dx * 11, Z - dz * 11)), g = st.cellAt(X, Z), h = y - gr; g.frame(X, y, Z, yaw);
    g.paint('#a5a196', 0.95, 0, 0, 1).ao(1, 1); g.box(0, -1.2, 0, W + 0.5, 1.2, span, Face.All); g.box(-W / 2, 0, 0, 0.35, 0.95, span); g.box(W / 2, 0, 0, 0.35, 0.95, span); g.paint('#5e5a52', 1); g.box(0, 0.02, 0, W - 0.5, 0.1, span, Face.T); if (h < 4) continue;
    // arch: spandrel walls and soffit
    const seg = low ? 6 : 9, top = -1.2, spring = top - 1.0 - rad;
    for (let q = 0; q < seg; q++) { const a = (q / seg) * Math.PI, c = ((q + 1) / seg) * Math.PI, z0 = -Math.cos(a) * rad, z1 = -Math.cos(c) * rad, y0 = spring + Math.sin(a) * rad, y1 = spring + Math.sin(c) * rad, r = st.atlas.part('stone', q / seg, 0, (q + 1) / seg, 1); g.paint('#d2cdc0', 0.95, 0, 0, 1).ao(1, 1); g.quad(W / 2, y0, z0, W / 2, top, z0, W / 2, top, z1, W / 2, y1, z1, r); g.quad(-W / 2, y1, z1, -W / 2, top, z1, -W / 2, top, z0, -W / 2, y0, z0, r); g.paint('#8d897e', 0.95).ao(0.7, 0.7); g.quad(-W / 2, y0, z0, W / 2, y0, z0, W / 2, y1, z1, -W / 2, y1, z1); }
    const pz = span / 2, gp = Math.min(site.ground(X + dx * pz, Z + dz * pz), site.ground(X, Z)) - y - 2; g.paint('#d2cdc0', 0.95, 0, 0, 1).ao(0.7, 1); const pw = span - 2 * rad; for (let q = gp; q < top; q += 9) { const hh = Math.min(9, top - q); g.box(0, q, pz, W + (top - q) * 0.05, hh, pw + (q < spring ? (spring - q) * 0.03 : 0), Face.Sides, stone); }
    site.claim(X + dx * pz, Z + dz * pz, 5);
  }
  if (low) return; const t = st.geo(900); t.frame(0, 0, 0); for (let k = 0; k < 4; k++) { const z = (k - 1.5) * 15.4; t.paint(k === 3 ? '#b3261e' : '#c92f25', 0.4, 0.1, 0, 0.3).ao(0.85, 1); t.box(0, 0.7, z, 2.7, 2.9, 14.6, Face.Sides | Face.T); t.paint('#14181c', 0.1, 0.4, 0.08, 0); t.box(0, 2.0, z, 2.74, 0.85, 13, Face.Sides); t.paint('#f3efe4', 0.6); t.box(0, 1.6, z, 2.75, 0.14, 14.6, Face.Sides); t.paint('#3a3d40', 0.8); t.box(0, 3.6, z, 2.3, 0.3, 13.6); t.box(0, 0.15, z, 2.2, 0.6, 12, Face.Sides); }
  const m = st.part(t, 1400), from = -ext + 34, len = L + ext * 2 - 68; m.rotation.y = yaw; st.ticks.push((tm) => { const p = mod(tm * 13, len * 2 + 500), u = p < len ? p : p < len + 250 ? len : p < len * 2 + 250 ? len * 2 + 250 - p : 0; m.position.set(A[0] + dx * (from + u), y + 0.1, A[1] + dz * (from + u)); });
}

/** gondola line from the south rim over the start straight up to the northern hill */
function cableCar(st: Stage, low: boolean) {
  const { site } = st, A: [number, number] = [-250, 600], B: [number, number] = [-120, 215], L = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L, yaw = Math.atan2(dx, dz), ya = site.ground(...A) + 27, yb = site.ground(...B) + 13, sag = 15, Y = (f: number) => ya + (yb - ya) * f - Math.sin(f * Math.PI) * sag; st.marks.cable = [A[0] + dx * L * 0.45, Y(0.45), A[1] + dz * L * 0.45];
  const at = (f: number, o: number): [number, number, number] => [A[0] + dx * L * f + Math.cos(yaw) * o, Y(f), A[1] + dz * L * f - Math.sin(yaw) * o];
  for (const [p, y1] of [[A, ya], [B, yb]] as const) { const g = st.cellAt(p[0], p[1]), y = site.ground(p[0], p[1]), H = y1 - y; site.claimBox(p[0], p[1], yaw, 9, 10); g.frame(p[0], y, p[1], yaw); g.paint('#7d8a90', 0.6, 0.4).ao(0.8, 1); for (const a of [-1, 1]) for (const c of [-1, 1]) g.beam(a * 2.6, -2, c * 2.6, a * 1.2, H, c * 1.0, 0.36); g.paint('#d1342b', 0.5); g.box(0, H, 0, 9, 0.7, 2.4, Face.All); if (H > 20) for (let k = 5; k < H; k += 6) g.box(0, k, 0, 5.2 * (1 - k / H / 2), 0.25, 5.2 * (1 - k / H / 2), Face.Sides); }
  for (let k = 0; k < 16; k++) { const f = k / 16, h = (k + 1) / 16; for (const o of [-4, 4]) { const a = at(f, o), c = at(h, o), g = st.cellAt(a[0], a[2]); g.frame(0, 0, 0).paint('#2f353a', 0.6, 0.5).ao(1, 1); g.beam(a[0], a[1] + 0.8, a[2], c[0], c[1] + 0.8, c[2], 0.12); } }
  const c = st.geo(400); c.frame(0, 0, 0); c.paint('#d1342b', 0.35, 0.1, 0, 0.2).ao(0.9, 1); c.box(0, -5.2, 0, 2.3, 0.95, 2.9, Face.All); c.paint('#12202a', 0.06, 0.5, 0.05, 0); c.box(0, -4.25, 0, 2.25, 1.3, 2.85, Face.Sides); c.paint('#f3efe4', 0.5); c.box(0, -2.95, 0, 2.4, 0.35, 3.0, Face.All); c.paint('#3a4248', 0.5, 0.5); c.beam(0, -2.7, 0, 0, 0.7, 0, 0.16); c.box(0, 0.6, 0, 0.3, 0.3, 1.2, Face.All);
  const n = low ? 6 : 12, m = st.partInst(c, n, 1500), M = new THREE.Matrix4(); M.makeRotationY(yaw);
  st.ticks.push((t) => { for (let k = 0; k < n; k++) { const q = mod(k / n + t * 0.0085, 1) * 2, up = q < 1, f = up ? q : 2 - q, o = up ? 4 : -4; M.elements[12] = A[0] + dx * L * f + Math.cos(yaw) * o; M.elements[13] = Y(f); M.elements[14] = A[1] + dz * L * f - Math.sin(yaw) * o; m.setMatrixAt(k, M); } m.instanceMatrix.needsUpdate = true; });
}
