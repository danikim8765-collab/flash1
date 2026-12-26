import type { Rng } from '../../core/math';
import type { Edge } from './barriers';
import type { PlantSet } from './foliage';
import { Face, type Geo } from './geo';
import { band, field, house, noise2, rock, type HouseStyle } from './kit';
import { balloons } from './props';
import { Occ } from './site';
import type { Stage } from './stage';

const ADOBE: HouseStyle = { kind: 'adobe', walls: ['#d9b488', '#cfa679', '#e2c49c', '#c99b70', '#e8d3b0'], roofs: ['#d9b488'], wins: ['winA', 'winB', 'winC'], doors: ['doorA', 'doorB'], glow: 0.62, plinth: '#b88d62' };
const STRATA = ['#8f674d', '#9c745a', '#865d46', '#a17b60', '#936a51', '#7f5a47', '#a88367'];

export async function dressSarab(st: Stage, edges: Record<1 | -1, Edge>, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', b = track.bounds, L = track.length, dn = Math.min(1.2, spec.density), K = P.kinds;
  pavilion(st);
  // ── floodlight masts: the rhythm of the lap ──
  for (let s = 34, k = 0; s < L; s += low ? 92 : 62, k++) {
    let side = (k % 2 ? 1 : -1) as 1 | -1; if (site.pitSide(s, side, 14)) side = -side as 1 | -1; const e = edges[side], i = track.idx(s), o = 4.6, x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o; if (!site.free(x, z, 1.4, Occ.Road | Occ.Built) || !e.kind[i]) continue; site.claim(x, z, 2);
    const y = site.ground(x, z), g = st.nearAt(s), H = 21; g.frame(x, y, z, e.yaw(i)); g.paint('#8c8f92', 0.5, 0.5, 0, 0.4).ao(0.7, 1); g.cyl(0, -1, 0, 0.32, 0.16, H + 1, low ? 4 : 7, false); g.paint('#c9b79a', 0.9); g.box(0, -1, 0, 1.3, 1.7, 1.3);
    g.paint('#3b3e42', 0.6, 0.3).ao(1, 1); g.box(0, H - 1.2, 0.35, 4.4, 2.3, 0.3, Face.All); g.paint('#fff1d6', 0.4, 0, 9, 0); for (const a of low ? [0] : [-1.5, -0.5, 0.5, 1.5]) for (const c of low ? [0] : [0, 1]) g.quad(a * 1.05 - (low ? 1.9 : 0.4), H - 1.05 + c * 1.05, 0.55, a * 1.05 + (low ? 1.9 : 0.4), H - 1.05 + c * 1.05, 0.55, a * 1.05 + (low ? 1.9 : 0.4), H - 0.2 + c * 1.05 + (low ? 1 : 0), 0.52, a * 1.05 - (low ? 1.9 : 0.4), H - 0.2 + c * 1.05 + (low ? 1 : 0), 0.52);
    const lx = x - e.ox[i] * 1, lz = z - e.oz[i] * 1; st.light(x - e.ox[i] * 5, y + H * 0.75, z - e.oz[i] * 5, '#ffe9c6', 5, 40, 'flood'); st.halo(lx, y + H, lz, '#ffe9c6', 5.5, 0.55); if (!low) st.cone(lx, y + H, lz, '#ffe2b4', H, 1.2, 9, 0.1);
  }
  await breathe();
  // ── wind-tower town by the paddock and smaller hamlets elsewhere ──
  const towns: [number, number, number][] = []; for (let k = 0; k < 4000 && towns.length < (low ? 4 : 8); k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, q = track.at(s, side * (site.wall(s, side) + rng.range(48, 105))); if (site.free(q.x, q.z, 24, Occ.Road | Occ.Verge | Occ.Built) && towns.every((t) => Math.hypot(t[0] - q.x, t[1] - q.z) > 330)) towns.push([q.x, q.z, s]); }
  towns.forEach(([X, Z], t) => {
    if (!t) st.marks.town = [X, site.ground(X, Z), Z]; const n = low ? 6 : 15, a0 = rng.range(0, 1.5);
    for (let k = 0; k < n * 3; k++) { const a = k * 2.4, r = 7 * Math.sqrt(k) + 2, x = X + Math.cos(a) * r + rng.range(-2, 2), z = Z + Math.sin(a) * r + rng.range(-2, 2), w = rng.range(7, 13), d = rng.range(6, 10), yaw = a0 + rng.int(0, 3) * 1.5708; if (!site.freeBox(x, z, yaw, w / 2 + 0.7, d / 2 + 0.7)) continue; site.claimBox(x, z, yaw, w / 2, d / 2); const g = st.cellAt(x, z), fl = rng.int(1, 3), top = house(st, g, atlas, x, z, yaw, w, d, fl, ADOBE, rng, low ? 0 : 1); if (k % 3 === 0) windTower(st, g, w * 0.25, top, -d * 0.2, rng); }
    st.light(X, site.ground(X, Z) + 5, Z, '#ffb45e', 2.4, 34, 'lantern');
  });
  await breathe();
  // ── tents with lanterns close to the road ──
  let tents = 0; for (let k = 0; k < 900 && tents < (low ? 9 : 42); k++) { const s = rng.next() * L, side = (rng.chance(0.5) ? 1 : -1) as 1 | -1, q = track.at(s, side * (site.wall(s, side) + rng.range(10, 20))), yaw = Math.atan2(-side * q.lx, -side * q.lz), w = rng.range(7, 12); if (site.pitSide(s, side, 20) || !site.freeBox(q.x, q.z, yaw, w / 2 + 1, 5)) continue; site.claimBox(q.x, q.z, yaw, w / 2 + 1, 5); if (!tents) st.marks.tent = [q.x, q.y, q.z]; tents++; tent(st, st.nearAt(s), q.x, site.ground(q.x, q.z), q.z, yaw, w, s, low); }
  // ── lantern garlands along the start straight and into every corner ──
  if (!low) for (const c of [0, ...track.corners.map((q) => q.s0 - 40)]) for (const side of [1, -1] as const) { const e = edges[side]; for (let k = 0; k < (c ? 7 : 26); k++) { const s = c + k * 9 - (c ? 0 : 110), i = track.idx(s), j = track.idx(s + 9), o = 2.4; if (site.pitSide(s, side, 12) || !e.kind[i] || !site.free(e.x[i] + e.ox[i] * o, e.z[i] + e.oz[i] * o, 1, Occ.Road | Occ.Built)) continue; const g = st.nearAt(s), ax = e.x[i] + e.ox[i] * o, az = e.z[i] + e.oz[i] * o, bx = e.x[j] + e.ox[j] * o, bz = e.z[j] + e.oz[j] * o, ay = e.y[i] + 4.5, by = e.y[j] + 4.5; g.frame(0, 0, 0); g.paint('#5b4028', 0.9).ao(0.9, 1); g.box(ax, e.y[i] - 0.4, az, 0.12, 5, 0.12, 15); for (let q = 0; q < 3; q++) { const f = q / 3, h = (q + 1) / 3, y0 = ay + (by - ay) * f - Math.sin(f * 3.14) * 0.6, y1 = ay + (by - ay) * h - Math.sin(h * 3.14) * 0.6; g.paint('#33261a', 0.9); g.beam(ax + (bx - ax) * f, y0, az + (bz - az) * f, ax + (bx - ax) * h, y1, az + (bz - az) * h, 0.03); const m = (f + h) / 2, lx = ax + (bx - ax) * m, lz = az + (bz - az) * m, ly = (y0 + y1) / 2; g.paint(q % 2 ? '#ffb45e' : '#ff8a3a', 0.5, 0, 4, 0); g.lathe(lx, ly - 0.42, lz, [[0.05, 0], [0.17, 0.12], [0.17, 0.28], [0.05, 0.4]], 6); st.halo(lx, ly - 0.2, lz, '#ffa850', 0.75, 0.5); } if (k % 3 === 0) st.light(ax, ay - 0.4, az, '#ffa850', 0.8, 11, 'lantern'); } }
  await breathe();
  // ── mesas and buttes ──
  let mes = 0; for (let k = 0; k < 2500 && mes < (low ? 16 : 40); k++) { const x = rng.range(site.x0 + 60, site.x0 + site.w * 3 - 60), z = rng.range(site.z0 + 60, site.z0 + site.h * 3 - 60), r = rng.range(9, 34), h = r * rng.range(0.6, 1.9); if (!site.free(x, z, r * 1.25 + 7) || noise2(x / 260, z / 260, 4) < 0.42) continue; site.claim(x, z, r * 1.15); mesa(st.cellAt(x, z), x, site.footing(x, z, 0, r * 0.8, r * 0.8)[0] - 3, z, r, h + 3, rng, low ? 9 : 14); if (!mes) st.marks.mesa = [x, site.ground(x, z), z]; mes++; }
  for (let k = 0; k < (low ? 30 : 150); k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, q = track.at(s, side * (site.wall(s, side) + 5 + rng.next() ** 2 * 70)); if (!site.free(q.x, q.z, 3) || site.pitSide(s, side, 20)) continue; const r = rng.range(0.6, 2.8), g = st.nearAt(s); g.frame(0, 0, 0); rock(g, q.x, site.ground(q.x, q.z) - 0.3, q.z, r, r * rng.range(0.6, 1.2), rng.pick(STRATA), rng); site.claim(q.x, q.z, 2.9); }
  // ── camels on the crest above the start straight ──
  { let best = -1e9, X = 0, Z = 0; for (let x = b.minX + 500; x < b.maxX - 500; x += 12) for (let z = b.maxZ + 95; z < b.maxZ + 235; z += 9) { const v = site.ground(x, z) - Math.abs(z - b.maxZ - 150) * 0.03; if (v > best && site.free(x, z, 6)) { best = v; X = x; Z = z; } } st.marks.camels = [X, site.ground(X, Z), Z]; for (let k = 0; k < 9; k++) { const x = X + (k - 4) * 6.2; let z = Z; for (let q = 0; q < 8; q++) for (const d of [-4, 4]) if (site.ground(x, z + d) > site.ground(x, z)) z += d; const g = st.cellAt(x, z); if (!site.free(x, z, 2)) continue; g.frame(x, site.ground(x, z) - 0.05, z, -Math.PI / 2 + rng.range(-0.12, 0.12), rng.range(1.05, 1.25)); camel(g, k % 3 !== 1); } }
  // ── palms: oases beside the road ──
  const warm = (k: number): [number, number, number] => [k * 1.02, k * 0.96, k * 0.86];
  band(st, [K.palm], { step: low ? 16 : 10, rows: 3, from: 7, gap: 8, r: 3, scale: [0.72, 1.18], tint: warm, keep: (s, side, row) => noise2(s / 150, side * 2, 8) > 0.47 + row * 0.03, stretch: [0.85, 1.2] });
  band(st, [K.palm], { step: low ? 60 : 31, rows: 1, from: 6, gap: 1, r: 3, scale: [0.8, 1.05], tint: warm, keep: () => true });
  band(st, [K.shrub], { step: low ? 44 : 15, rows: 3, from: 6, gap: 15, r: 2.6, scale: [0.3, 0.75], tint: (k) => [k * 1.1, k, k * 0.8], keep: () => rng.chance(0.55) });
  field(st, [K.shrub, K.palm, K.shrub], { pitch: (low ? 62 : 56) / dn, r: 4, scale: [0.6, 1.1], tint: warm, keep: (x, z) => noise2(x / 140, z / 140, 6) > 0.48 });
  balloons(st, low ? 2 : 4, [['#c9402a', '#f6dfb4'], ['#1f6f73', '#f0c890'], ['#6a2f4a', '#f3b35a']]);
}
function windTower(st: Stage, g: Geo, x: number, top: number, z: number, rng: Rng) {
  const base = g, w = 3, h = rng.range(6, 10); // continues in the frame of the house below it
  const y0 = top - st.site.ground(0, 0) * 0; void y0; const f = base.originY(), Y = top - f - 0.2; base.paint('#d9b488', 0.95, 0, 0, 1).ao(0.9, 1); base.box(x, Y, z, w, h, w); base.paint('#ffffff', 0.7, 0, 0.75, 0.1).ao(1, 1);
  for (let k = 0; k < 4; k++) base.sub(x, 0, z, (k * Math.PI) / 2, () => { base.panel(-0.72, Y + h * 0.5, w / 2 + 0.04, 1.15, h * 0.4, st.atlas.get('lattice')); base.panel(0.72, Y + h * 0.5, w / 2 + 0.04, 1.15, h * 0.4, st.atlas.get('lattice')); }); base.paint('#c99b70', 0.95); base.box(x, Y + h, z, w + 0.5, 0.4, w + 0.5, Face.All); for (const a of [-1, 1]) for (const c of [-1, 1]) base.box(x + a * 1.4, Y + h + 0.4, z + c * 1.4, 0.4, 0.6, 0.4);
}
function tent(st: Stage, g: Geo, x: number, y: number, z: number, yaw: number, w: number, s: number, low: boolean) {
  const d = 6.4, c = st.atlas.get('cloth'), rng = st.site.rng; g.frame(x, y, z, yaw); g.paint(rng.pick(['#ffffff', '#f0d8b0', '#e8c8a0']), 0.95, 0, 0.12, 0.6).ao(0.85, 1);
  const H = 3.5, e = 2.1; for (const f of [1, -1]) { const q = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) => (f > 0 ? g.quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, c) : g.quad(bx, by - 0.03, bz, ax, ay - 0.03, az, dx, dy - 0.03, dz, cx, cy - 0.03, cz, c)); q(-w / 2, e, d / 2, w / 2, e, d / 2, w / 2 - 0.8, H, 0, -w / 2 + 0.8, H, 0); q(w / 2, 0.4, -d / 2 - 0.6, -w / 2, 0.4, -d / 2 - 0.6, -w / 2 + 0.8, H, 0, w / 2 - 0.8, H, 0); q(w / 2 + 0.7, 0.2, d / 2, w / 2 + 0.7, 0.2, -d / 2, w / 2 - 0.8, H, 0, w / 2, e, d / 2); q(-w / 2 - 0.7, 0.2, -d / 2, -w / 2 - 0.7, 0.2, d / 2, -w / 2, e, d / 2, -w / 2 + 0.8, H, 0); }
  g.paint('#5b4028', 0.9).ao(0.9, 1); for (const a of [-1, 0, 1]) { g.box((a * w) / 2.05, 0, d / 2 - 0.1, 0.12, e, 0.12, 15); g.beam((a * w) / 2, e, d / 2, (a * w) / 2 + a, 0, d / 2 + 2.6, 0.03); } g.paint('#a5382a', 0.95, 0, 0.12, 0.8); g.box(0, 0.02, 0.4, w * 0.82, 0.06, d * 0.7, Face.T); g.paint('#1f6f73', 0.95, 0, 0.1); g.box(-w * 0.25, 0.05, -1.5, w * 0.4, 0.4, 0.8); g.box(w * 0.25, 0.05, -1.5, w * 0.4, 0.4, 0.8); g.paint('#e8c8a0', 0.95, 0, 0.2); g.box(0, 0.05, -0.2, 1.1, 0.35, 0.7);
  g.paint('#ffb45e', 0.4, 0, 6, 0).ao(1, 1); const cy = Math.cos(yaw), sy = Math.sin(yaw); for (const a of low ? [0] : [-0.3, 0.3]) { g.lathe(a * w, e - 0.55, d / 2 - 0.4, [[0.05, 0], [0.18, 0.12], [0.18, 0.3], [0.05, 0.45]], 6); st.halo(x + cy * a * w + sy * (d / 2 - 0.4), y + e - 0.3, z - sy * a * w + cy * (d / 2 - 0.4), '#ffa850', 1.3, 0.6); } st.light(x, y + 2, z, '#ffa850', 1.8, 14, 'lantern');
  if (!low) for (let k = 0; k < 3; k++) { const a = rng.range(-0.4, 0.4) * w, b = d / 2 + rng.range(0.6, 2); st.person(s, x + cy * a + sy * b, y, z - sy * a + cy * b, rng.range(1.62, 1.84), rng.int(0, 31) / 32, 0, 0.5, 0.05, 0.62, 0.55, 0.46, 0.2); }
}
/** layered sandstone: noisy plan, ledges at every hard stratum */
function mesa(g: Geo, x: number, y: number, z: number, r: number, h: number, rng: Rng, seg: number) {
  const lv = Math.max(4, Math.min(9, Math.round(h / 4))), ph = rng.range(0, 9), plan: number[] = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.2832; plan.push(0.8 + 0.42 * noise2(Math.cos(a) * 1.7 + ph, Math.sin(a) * 1.7 + ph) + rng.range(-0.05, 0.05)); }
  const V = (i: number, rr: number, yy: number): [number, number, number] => { const a = ((i % seg) / seg) * 6.2832, k = plan[i % seg] * rr; return [x + Math.sin(a) * k * 1.15, yy + (yy > y + 0.5 && yy < y + h - 0.5 ? Math.sin(i * 2.7 + ph) * h * 0.035 : 0), z + Math.cos(a) * k * 0.9]; }; g.frame(0, 0, 0); let r0 = r * 1.25, y0 = y;
  for (let k = 0; k < lv; k++) { const f = (k + 1) / lv, y1 = y + h * f * (k === lv - 1 ? 1 : rng.range(0.96, 1.02)), r1 = r * (1.16 - 0.5 * f ** 0.7) * rng.range(0.92, 1.05), ry = r1 * rng.range(0.86, 0.985); g.paint(STRATA[Math.floor(rng.next() * STRATA.length)], 0.95, 0, 0, 1).ao(0.82, 1); for (let i = 0; i < seg; i++) { const a = V(i, r0, y0), b = V(i + 1, r0, y0), c = V(i + 1, r1, y1), d = V(i, r1, y1); g.quad(...a, ...b, ...c, ...d); const e = V(i + 1, ry, y1 + 0.02), q = V(i, ry, y1 + 0.02); g.quad(...d, ...c, ...e, ...q); } r0 = ry; y0 = y1; }
  g.paint('#a88367', 0.95, 0, 0, 1).ao(1, 1); for (let i = 0; i < seg; i++) { const a = V(i, r0, y0), b = V(i + 1, r0, y0); g.tri3(...a, ...b, x, y0 + 0.5, z); }
}
function camel(g: Geo, rider: boolean) {
  g.paint('#a9794c', 0.95, 0, 0, 0.8).ao(0.75, 1); for (const a of [-0.28, 0.28]) for (const b of [-0.75, 0.7]) { g.box(a, 0, b, 0.17, 1.25, 0.19, 15); } g.box(0, 1.15, 0, 0.72, 0.72, 2.0, Face.All); g.dome(0, 1.8, -0.05, 0.42, 0.75, 7, 3); g.beam(0, 1.6, 0.95, 0, 1.55, 1.55, 0.32, 0.42); g.beam(0, 1.5, 1.5, 0, 2.6, 1.85, 0.24, 0.3); g.box(0, 2.45, 2.05, 0.26, 0.3, 0.62, Face.All); g.beam(0, 1.7, -1.0, 0, 0.9, -1.12, 0.07);
  g.paint('#a5382a', 0.95); g.box(0, 1.86, -0.05, 0.86, 0.12, 0.95, Face.All); g.box(0, 1.3, -0.05, 0.8, 0.56, 0.85, Face.L | Face.R); if (rider) { g.paint('#f1e6d0', 0.95); g.box(0, 2.45, -0.1, 0.46, 0.8, 0.36, Face.All); g.paint('#6b4327', 0.9); g.box(0, 3.25, -0.08, 0.22, 0.26, 0.24, Face.All); g.paint('#f1e6d0', 0.95); g.box(0, 3.42, -0.1, 0.32, 0.18, 0.34, Face.All); }
}
/** a polished pavilion that all but disappears into the sky, straight ahead at the end of the start straight */
function pavilion(st: Stage) {
  const { track, site } = st, b = track.bounds, dir = Math.sign(track.tx[0]) || -1; let c = track.corners[0], x = 0, z = 0, ok = false; const p = track.at(c.s0, 0); for (let k = 0; k < 40 && !ok; k++) { x = p.x + track.tx[0] * (95 + k * 8); z = p.z + track.tz[0] * (95 + k * 8) - 0; ok = site.free(x, z, 24); } if (!ok) return; site.claim(x, z, 27); void b; void dir; c = track.corners[0];
  const g = st.cellAt(x, z), [lo, hi] = site.footing(x, z, 0, 20, 20), y = hi + 0.4; st.marks.pavilion = [x, y, z]; g.frame(x, y, z); g.paint('#cdb48c', 0.9, 0, 0, 1).ao(0.8, 1); g.cyl(0, lo - y - 2, 0, 27, 25, y - lo + 2, 40); g.paint('#3f8fa0', 0.05, 0.3, 0.02, 0); g.cyl(0, -0.4, 0, 23, 23, 0.5, 40);
  g.paint('#f4f4f4', 0.04, 1, 0, 0).ao(1, 1); const pr: [number, number][] = []; for (let k = 0; k <= 10; k++) { const a = (k / 10) * 3.14159; pr.push([14.5 + Math.cos(a - 1.5708) * 5.2, 5.4 - Math.cos(a) * 3.0]); } for (let k = 10; k >= 0; k--) { const a = (k / 10) * 3.14159; pr.push([14.5 - Math.sin(a) * 4.4, 5.4 - Math.cos(a) * 3.0]); } g.lathe(0, 0, 0, pr, 48); g.paint('#fff1d6', 0.4, 0, 3, 0); g.cyl(0, 2.2, 0, 14.6, 14.6, 0.12, 48, false); g.paint('#f4f4f4', 0.04, 1, 0, 0); for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.2832; g.cyl(Math.sin(a) * 14.5, 0, Math.cos(a) * 14.5, 0.22, 0.22, 2.6, 8, false); } g.dome(0, 0, 0, 5.2, 6.4, 28, 8);
  for (let k = 0; k < 6; k++) { const a = k * 1.047; st.light(x + Math.sin(a) * 15, y + 2, z + Math.cos(a) * 15, '#ffe2b4', 1.5, 16, 'lantern'); } st.halo(x, y + 3, z, '#ffd9a0', 26, 0.1);
}
