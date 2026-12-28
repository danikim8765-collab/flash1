import { CAPE } from '../../track/cape';
import type { Rng } from '../../core/math';
import type { Atlas } from './atlas';
import type { PlantSet } from './foliage';
import { Face, type Geo } from './geo';
import { noise2, Occ, rock } from './kit';
import type { Stage } from './stage';

/** plaster of a Ligurian harbour town: ochre, rose, terracotta, cream, lemon, a little sea blue */
export const PASTEL = ['#f0c98e', '#e9a679', '#e58f73', '#f4dfb8', '#f7ecd6', '#eebf9b', '#f2d07f', '#d9806a', '#f6e3c8', '#e7b48f', '#fbf5e9', '#c9d6d2', '#f0d9a6', '#e8a98f'];
const TILES = ['#c2643f', '#b5593a', '#cc7347', '#a94f33', '#bd6a44'];

/** a town house as it looks from across the water: a painted front, plain sides, a roof. About fifteen triangles. `lo`: lowest ground under it */
export function townHouse(g: Geo, a: Atlas, x: number, y: number, z: number, lo: number, yaw: number, w: number, d: number, floors: number, rng: Rng, back = false) {
  const wall = rng.pick(PASTEL), H = floors * 3.1 + 0.3, bays = w > 8 ? 3 : 2, t = a.part(rng.pick(['frontA', 'frontB', 'frontC']), 0, 0, bays / 3, floors / 4), side = a.part('frontC', 0, 0.02, d > 8 ? 0.667 : 0.334, floors / 4);
  g.frame(x, y, z, yaw); g.paint(wall, 0.92, 0, 0, 0.55).ao(0.84, 1); g.box(0, 0, 0, w, H, d, Face.F, t); if (back) g.box(0, 0, 0, w, H, d, Face.B, t); g.box(0, 0, 0, w, H, d, Face.L | Face.R, side);
  if (y - lo > 0.4) { g.paint('#cdb893', 0.95, 0, 0, 1).ao(0.6, 0.85); g.box(0, lo - y - 1, 0, w + 0.3, y - lo + 1.02, d + 0.3, Face.F | Face.L | Face.R); }
  if (rng.chance(0.24)) { g.paint(wall, 0.92).tint(1.05).ao(0.98, 1); g.box(0, H, 0, w, 0.7, d, Face.NoBottom); if (rng.chance(0.4)) { g.paint('#fbf5e9', 0.85); g.box(w * 0.2, H + 0.7, -d * 0.15, w * 0.4, 2.3, d * 0.4); } }
  else { g.paint(rng.pick(TILES), 0.88, 0, 0, 0.9).ao(1, 1); const o = 0.45, r = Math.min(w, d) * 0.24, hw = w / 2 + o, hd = d / 2 + o, u = a.get('tiles'); if (rng.chance(0.55)) { g.quad(-hw, H - 0.1, hd, hw, H - 0.1, hd, hw, H + r, 0, -hw, H + r, 0, u); g.quad(hw, H - 0.1, -hd, -hw, H - 0.1, -hd, -hw, H + r, 0, hw, H + r, 0, u); g.paint(wall, 0.92); g.tri3(w / 2, H, d / 2, w / 2, H, -d / 2, w / 2, H + r, 0); g.tri3(-w / 2, H, -d / 2, -w / 2, H, d / 2, -w / 2, H + r, 0); }
    else { const k = Math.max(0, w - d) / 2; g.quad(-hw, H - 0.1, hd, hw, H - 0.1, hd, k, H + r, 0, -k, H + r, 0, u); g.quad(hw, H - 0.1, -hd, -hw, H - 0.1, -hd, -k, H + r, 0, k, H + r, 0, u); g.tri3(hw, H - 0.1, hd, hw, H - 0.1, -hd, k, H + r, 0); g.tri3(-hw, H - 0.1, -hd, -hw, H - 0.1, hd, -k, H + r, 0); } }
  return y + H;
}

/** nave, tiled dome on a drum, bell tower */
export function church(st: Stage, g: Geo, x: number, y: number, z: number, lo: number, yaw: number, k: number, wall = '#fbf1dc') {
  const a = st.atlas; g.frame(x, y, z, yaw, k); g.paint('#b9a88e', 0.95).ao(0.6, 0.9); g.box(0, (lo - y) / k - 1, 0, 30, (y - lo) / k + 1.3, 22); g.paint(wall, 0.85, 0, 0, 0.6).ao(0.85, 1); g.box(-3, 0, 0, 20, 10, 11, Face.Sides);
  g.paint('#ffffff', 0.8).ao(1, 1); for (const f of [0, Math.PI]) g.sub(-3, 0, 0, f, () => { for (let q = -2; q <= 2; q++) g.panel(q * 3.7, 3.4, 5.56, 1.7, 3.6, a.get('winC')); }); for (const f of [1, -1]) g.sub(-3, 0, 0, (f * Math.PI) / 2, () => { g.panel(0, 0.3, 10.06, 3, 4.4, a.get('doorB')); g.panel(0, 6.2, 10.06, 2, 2, a.get('winC')); });
  g.paint('#b5593a', 0.85, 0, 0, 1).ao(1, 1); g.gable(-3, 10, 0, 20, 11, 3.4, 0.5, wall); g.paint(wall, 0.85).ao(1, 1); g.cyl(-7, 10, 0, 4.4, 4.4, 5, 16, false);
  g.paint('#ffffff', 0.35, 0.05, 0, 0.3); { const t = a.get('majolica'); for (let j = 0; j < 5; j++) { const p = (j / 5) * 1.5, q = ((j + 1) / 5) * 1.5, r0 = Math.cos(p) * 4.8, r1 = Math.cos(q) * 4.8, y0 = 15 + Math.sin(p) * 5.4, y1 = 15 + Math.sin(q) * 5.4; for (let i = 0; i < 14; i++) { const b = (i / 14) * 6.2832, c = ((i + 1) / 14) * 6.2832; g.quad(-7 + Math.sin(b) * r0, y0, Math.cos(b) * r0, -7 + Math.sin(c) * r0, y0, Math.cos(c) * r0, -7 + Math.sin(c) * r1, y1, Math.cos(c) * r1, -7 + Math.sin(b) * r1, y1, Math.cos(b) * r1, t); } } }
  g.paint('#e9c46a', 0.3, 0.8); g.cyl(-7, 20.2, 0, 0.3, 0.05, 2.4, 5); campanile(g, a, 10, 0, 24);
}
function campanile(g: Geo, a: Atlas, x: number, z: number, H: number) {
  g.paint('#f3d9ae', 0.85, 0, 0, 0.7).ao(0.85, 1); g.box(x, 0, z, 5.2, H, 5.2, Face.Sides); g.paint('#33414a', 0.9).ao(1, 1); for (let f = 0; f < 4; f++) g.sub(x, 0, z, (f * Math.PI) / 2, () => { g.panel(0, H - 6, 2.64, 2.2, 4); g.paint('#fffdf6', 0.8); g.panel(0, H * 0.5, 2.64, 1.2, 2, a.get('winC')); g.paint('#33414a', 0.9); });
  g.paint('#fbf5e8', 0.85); g.box(x, H, z, 5.9, 0.6, 5.9, Face.All); g.box(x, H * 0.68, z, 5.6, 0.4, 5.6, Face.All); g.paint('#b5593a', 0.85); g.hip(x, H + 0.6, z, 5.4, 5.4, 4.6, 0.2);
}
/** a crenellated round tower with a curtain wall */
function castle(st: Stage, x: number, z: number, yaw: number, k: number) {
  const g = st.cellAt(x, z, true), y = st.site.ground(x, z); g.frame(x, y, z, yaw, k); g.paint('#d6bd92', 0.95, 0, 0, 1).ao(0.62, 1);
  g.box(0, -12, 0, 34, 20, 16, Face.Sides | Face.T); g.box(6, 8, -2, 12, 9, 10, Face.Sides | Face.T); g.cyl(-17, -12, 8, 6.6, 5.6, 27, 12); g.cyl(17, -12, 8, 5.4, 4.6, 24, 12); for (let i = 0; i < 9; i++) g.box(-14 + i * 3.6, 8, 7.4, 1.6, 1.3, 1, Face.NoBottom); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; g.box(-17 + Math.sin(a) * 5, 15, 8 + Math.cos(a) * 5, 1.7, 1.4, 1.7, Face.NoBottom); }
  g.paint('#3b3a34', 0.9); for (const q of [-9, -3, 3, 9]) g.panel(q, 1, 8.05, 0.9, 2.2); g.paint('#d2452f', 0.7); g.cyl(-17, 15, 8, 0.12, 0.08, 9, 4, false); g.box(-15.4, 21.6, 8, 3.2, 2, 0.08, Face.All);
}

/** the town on the far shore of the northern bay: it climbs from an arcaded waterfront up the mountain, street above street */
export async function farTown(st: Stage, P: PlantSet, breathe: () => Promise<void>) {
  const { site, atlas, spec } = st, rng = site.rng, low = spec.tier === 'low', share = low ? 0.5 : spec.tier === 'medium' ? 0.8 : 1;
  const thick = (x: number) => Math.max(Math.exp(-(((x - 150) / 250) ** 2)), 0.62 * Math.exp(-(((x + 420) / 120) ** 2)), 0.5 * Math.exp(-(((x - 700) / 70) ** 2)), 0.42 * Math.exp(-(((x + 800) / 80) ** 2)));
  const keep: [number, number, number][] = [[118, 92, 30], [-405, 60, 24]]; // places left open for the churches: x, metres up from the shore, radius
  for (let r = 0; r < 17; r++) for (let x = -900; x < 900;) {
    const w = rng.range(6.4, 11.5), d = rng.range(7, 9.5), k = thick(x), up = 13 + r * 15.5 + 6 * noise2(x / 70, r, 4), z = CAPE.north(x) - up; x += w + (rng.chance(0.2) ? rng.range(2, 9) : 0.1);
    if (k < 0.1 || r > 17 * k + 1 || !rng.chance((0.94 - 0.42 * (r / (17 * k + 1)) ** 2) * (low ? (r ? 0.62 : 0.8) : 0.98)) || keep.some(([kx, ku, kr]) => Math.hypot(x - kx, up - ku) < kr)) continue;
    const yaw = rng.range(-0.12, 0.12) + Math.atan2(CAPE.north(x + 20) - CAPE.north(x - 20), 40) * -0.8, [lo, hi] = site.footing(x, z, yaw, w / 2, d / 2); if (lo < CAPE.sea + 1) continue; const W = low ? w * 1.25 : w;
    townHouse(st.cellAt(x, z, true), atlas, x, Math.min(hi - 0.6, lo + 4), z, lo, yaw, W, d, r === 0 ? 4 : rng.int(2, 4), rng); site.claimBox(x, z, yaw, w / 2, d / 2);
  }
  await breathe();
  for (const [x, up, k, yaw] of [[118, 92, 1.25, 0.1], [-405, 60, 0.95, -0.2]] as const) { const z = CAPE.north(x) - up, [lo, hi] = site.footing(x, z, yaw, 15 * k, 11 * k); church(st, st.cellAt(x, z, true), x, Math.min(hi, lo + 9), z, lo, yaw, k); if (x > 0) st.marks.town = [x, hi, z]; }
  castle(st, 470, CAPE.north(470) - 176, -0.2, 1.25); castle(st, -760, CAPE.north(-760) - 46, 0.3, 0.9);
  // waterfront: a paved quay, arcades, boats pulled alongside
  for (let x = -520; x < 560; x += 30) { const za = CAPE.north(x), zb = CAPE.north(x + 30), g = st.cellAt(x, za, true); g.frame(x + 15, CAPE.sea, (za + zb) / 2, Math.atan2(-(zb - za), 30)); g.paint('#d9ccb1', 0.9, 0, 0, 1).ao(0.55, 1); g.box(0, -6, -2, 30.6, 8.6, 12, Face.F | Face.T | Face.L | Face.R); if (thick(x) > 0.35) { g.paint(rng.pick(['#e4572e', '#17789a', '#f2b632', '#fffaf0']), 0.85); g.quad(-11, 4.6, 3.4, 11, 4.6, 3.4, 11, 5.6, 0, -11, 5.6, 0, atlas.get('awning')); if (!low) for (let k = 0; k < 3; k++) st.prop(rng.pick(['gozzo0', 'motor0', 'sloop0', 'sloop1']), x + k * 10 + 3, CAPE.sea, za + 9 + rng.range(0, 5), rng.range(-0.2, 0.2) + (k % 2 ? Math.PI : 0), 1, 1, 1); } }
  // terraces: dry-stone walls with vines and lemon trees between the last houses and the rock
  for (let k = 0, n = 0; k < 1400 && n < (low ? 70 : 210); k++) {
    const x = rng.range(-930, 940), up = rng.range(14, 262), z = CAPE.north(x) - up; if (!site.free(x, z, 10, Occ.Built) || site.ground(x, z) < CAPE.sea + 4) continue; n++; const len = rng.range(22, 58), g = st.cellAt(x, z, true), y0 = site.ground(x - len / 2, z), y1 = site.ground(x + len / 2, z); g.frame(0, 0, 0);
    g.paint('#cbb890', 0.95, 0, 0, 1).ao(0.7, 1); g.quad(x - len / 2, y0 - 2, z, x + len / 2, y1 - 2, z, x + len / 2, y1 + 1.6, z, x - len / 2, y0 + 1.6, z); g.paint(rng.pick(['#5c6e34', '#6f7a3a', '#4f6632']), 0.95, 0, 0, 1).ao(0.7, 1.1); g.quad(x - len / 2, y0 + 1.6, z - 0.4, x + len / 2, y1 + 1.6, z - 0.4, x + len / 2, y1 + 3.1, z - 1.2, x - len / 2, y0 + 3.1, z - 1.2);
  }
  await breathe();
  const K = P.kinds, trees = Math.round((low ? 260 : 900) * share); // the mountain is green: pines, olives and the dark strokes of cypresses among the houses
  for (let k = 0, n = 0; k < trees * 4 && n < trees; k++) { const x = rng.range(-1040, 1060), up = rng.range(16, 280), z = CAPE.north(x) - up, y = site.ground(x, z); if (y < CAPE.sea + 4 || !site.free(x, z, 1, Occ.Built) || noise2(x / 60, z / 45, 21) < 0.36) continue; n++; const c = rng.next(), t = rng.range(0.8, 1.12); st.plant(c < 0.42 ? K.pine : c < 0.7 ? K.olive : c < 0.92 ? K.cypress : K.palm, x, y - 0.3, z, rng.range(0.7, 1.25), rng.range(0, 6), [t * 1.03, t, t * 0.9]); }
  if (!low) for (let k = 0; k < 90; k++) { const x = rng.range(-1000, 1020), z = CAPE.north(x) - (rng.chance(0.5) ? rng.range(-5, 3) : rng.range(120, 280)), R = rng.range(3, 9); if (!site.free(x, z, R, Occ.Built)) continue; const g = st.cellAt(x, z, true); g.frame(0, 0, 0); rock(g, x, site.ground(x, z) - 1, z, R, R * rng.range(0.6, 1.1), rng.pick(['#d3c3a2', '#c4b190', '#ddd0b2']), rng, 5); }
}

/** the old town on the hill in the middle of the cape: rings of houses round a church, visible from almost everywhere on the lap */
export async function hillTown(st: Stage, P: PlantSet, X: number, Z: number, R: number, breathe: () => Promise<void>) {
  const { site, atlas, spec } = st, rng = site.rng, low = spec.tier === 'low'; let top = -1, cx = X, cz = Z;
  for (let a = -60; a <= 60; a += 6) for (let b = -60; b <= 60; b += 6) { const y = site.ground(X + a, Z + b); if (y > top) { top = y; cx = X + a; cz = Z + b; } }
  { const [lo, hi] = site.footing(cx, cz, 0.15, 17, 13); site.claimBox(cx, cz, 0.15, 18, 14); church(st, st.cellAt(cx, cz), cx, hi, cz, lo, 0.15, 1.15); st.marks.church = [cx, hi, cz]; }
  for (let r = 27, n = 0; r < R; r += 14.5, n++) for (let a = n * 0.7; a < n * 0.7 + 6.283;) {
    const w = rng.range(6.6, 11), d = rng.range(7, 9), x = cx + Math.sin(a) * r * 1.25, z = cz + Math.cos(a) * r; a += (w + (rng.chance(0.3) ? rng.range(2, 8) : 0.4)) / (r * 1.12);
    if (!rng.chance((low ? 0.52 : 0.95) - (r / R) ** 2 * 0.45)) continue; const yaw = Math.atan2(x - cx, (z - cz) * 1.25) + rng.range(-0.08, 0.08); if (!site.freeBox(x, z, yaw, w / 2 - 0.5, d / 2 - 0.5)) continue; const [lo, hi] = site.footing(x, z, yaw, w / 2, d / 2); site.claimBox(x, z, yaw, w / 2 - 0.4, d / 2 - 0.4);
    townHouse(st.cellAt(x, z), atlas, x, Math.min(hi, lo + 2.4), z, lo, yaw, w, d, r < 50 ? rng.int(3, 4) : rng.int(2, 3), rng);
  }
  await breathe();
  for (let k = 0; k < (low ? 40 : 120); k++) { const a = rng.range(0, 6.28), r = rng.range(26, R * 1.35), x = cx + Math.sin(a) * r * 1.2, z = cz + Math.cos(a) * r; if (site.free(x, z, 2)) { site.claim(x, z, 2); const t = rng.range(0.85, 1.1); st.plant(rng.pick([P.kinds.cypress, P.kinds.olive, P.kinds.cypress, P.kinds.pine]), x, site.ground(x, z) - 0.2, z, rng.range(0.65, 1.15), rng.range(0, 6), [t, t, t * 0.9]); } }
}

/** a row of tall narrow houses shoulder to shoulder, fronts to the water */
export function harbourRow(st: Stage, at: (k: number) => [x: number, z: number, yaw: number], n: number) {
  const { site, atlas } = st, rng = site.rng; for (let k = 0; k < n; k++) { const [x, z, yaw] = at(k), w = 7.6, d = 8; if (!site.freeBox(x, z, yaw, w / 2 - 1, d / 2 - 0.6, Occ.Road | Occ.Verge | Occ.Built)) continue; const [lo, hi] = site.footing(x, z, yaw, w / 2, d / 2); site.claimBox(x, z, yaw, w / 2 - 0.5, d / 2); townHouse(st.cellAt(x, z), atlas, x, Math.max(CAPE.sea + 1.6, Math.min(hi, lo + 2.5)), z, lo, yaw, w, d, rng.chance(0.3) ? 3 : 2, rng, true); }
}
