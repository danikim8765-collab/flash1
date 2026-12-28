import type { Edge } from './barriers';
import type { Atlas } from './atlas';
import type { PlantSet } from './foliage';
import { Face, type Geo, type Rect } from './geo';
import { band, field, noise2, rock, Occ } from './kit';
import { roadside, vineyard } from './marea';
import { balloons } from './props';
import type { Stage } from './stage';

type V2 = [x: number, z: number];
type V3 = [x: number, y: number, z: number];
/** top of the paving; the ground behind it lies a hand lower */
const TOP = 1.25, PAVE = 12;
const ROOFS = ['#59636b', '#4e575f', '#646c70', '#566066'], TIMBER = '#6b4830', PLASTER = ['#fbf7ec', '#f4eddc', '#ffffff', '#f1e6d2'];

/** Buddle-nae: tiled roofs, willows and cherry trees along canals that the road crosses on stone bridges. */
export async function dressRiver(st: Stage, edges: Record<1 | -1, Edge>, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', K = P.kinds, dn = Math.min(1, spec.density), L = track.length, b = track.bounds;
  const leaf = (k: number): [number, number, number] => [k * 0.98, k * 1.02, k * 0.86], pink = (k: number): [number, number, number] => [0.5 + k * 0.55, 0.48 + k * 0.5, 0.5 + k * 0.52];
  const offRoad = (x: number, z: number, r: number) => site.free(x, z, r, Occ.Road | Occ.Verge);

  props(st); if (track.inner) { await yard(st, P, breathe); return; }
  for (const s of crossings(st)) roadBridge(st, s);
  const banks = quays(st, low); await breathe();

  // ── along the water: a willow, a lantern, a cherry tree, houses that look at the canal ──
  const landmark: V2[] = [];
  for (const { p, n, yaw, k } of banks) {
    const at = (d: number, u = 0): V2 => [p[0] + n[0] * d + Math.cos(yaw) * u, p[1] + n[1] * d - Math.sin(yaw) * u];
    const [lx, lz] = at(1.7); if (k % 5 === 2 && offRoad(lx, lz, 2)) st.prop('lantern', lx, TOP, lz, yaw);
    const every = low ? 6 : 4, [tx, tz] = at(4.6, rng.range(-1.2, 1.2));
    if (k % every === 0 && offRoad(tx, tz, 4)) { const w = noise2(tx / 90, tz / 90, 3) > 0.42; st.plant(w ? K.willow : K.cherry, tx, TOP - 0.1, tz, rng.range(0.82, 1.18), rng.range(0, 6.28), (w ? leaf : pink)(rng.range(0.86, 1.12))); }
    if (k % 9 === 4 && !low) { const [x, z] = at(7.6); if (offRoad(x, z, 2)) st.prop('bench', x, TOP, z, yaw); }
    if (k % 7 === 3) { const [x, z] = at(-rng.range(2, 3.6)); if (offRoad(x, z, 6)) st.prop('lotus', x, 0.05, z, rng.range(0, 6.28), rng.range(0.8, 1.3), 1, rng.range(0.8, 1.3)); }
    if (k % 13 === 6) { const [x, z] = at(-3.4); if (offRoad(x, z, 7)) boat(st, x, z, yaw + Math.PI / 2 + rng.range(-0.08, 0.08), rng.chance(0.34), low); }
  }
  mill(st, banks); pavilions(st, banks, landmark); await breathe();

  let next = 0;
  for (const { p, n, yaw, k } of banks) {
    if (k < next && k > 0) continue; if (k === 0) next = 0;
    const w = rng.range(8, 13.5), d = rng.range(6.4, 8.4), off = PAVE + 1.4 + d / 2, x = p[0] + n[0] * off, z = p[1] + n[1] * off;
    if (rng.chance(0.1) || !site.freeBox(x, z, yaw, w / 2, d / 2 - 0.6, Occ.Road | Occ.Verge)) continue;
    if (landmark.some((q) => Math.hypot(q[0] - x, q[1] - z) < 14)) continue;
    site.claimBox(x, z, yaw, w / 2 + 0.5, d / 2 + 0.4); hanok(st, st.cellAt(x, z), atlas, x, z, yaw + Math.PI, w, d, low || roadside(track, x, z) > 150 ? 0 : 1, rng.chance(0.16) ? 2 : 1); next = k + Math.ceil((w + rng.range(1.4, 4)) / 5);
  }
  await breathe();

  // ── the road runs through the village: houses right behind the barrier, in rows with gaps for the view of the water ──
  for (const side of [1, -1] as const) for (let s = 20; s < L - 20;) {
    const w = rng.range(8.5, 13), d = rng.range(6.4, 8), here = s + w / 2; s += w + rng.range(1.5, 5);
    if (noise2(here / 120, side * 2.7, 12) < 0.44 || site.pitSide(here, side, 30)) { s += 8; continue; }
    const q = track.at(here, side * (site.wall(here, side) + 5.4 + d / 2)), yaw = Math.atan2(-q.lx * side, -q.lz * side);
    if (!site.freeBox(q.x, q.z, yaw, w / 2 + 0.3, d / 2 + 0.3)) continue; const [lo, hi] = site.footing(q.x, q.z, yaw, w / 2, d / 2); if (hi - lo > 2.4 || lo < 0.7) continue;
    site.claimBox(q.x, q.z, yaw, w / 2 + 0.3, d / 2 + 0.3); hanok(st, st.cellAt(q.x, q.z), atlas, q.x, q.z, yaw, w, d, low ? 0 : 1, rng.chance(0.2) ? 2 : 1);
  }
  await breathe();

  // lanterns line the road through the village and stand close on the bridges
  { const over = crossings(st); for (const side of [1, -1] as const) for (let s = 6; s < L; s += low ? 24 : 12) {
    const on = over.some((c) => Math.abs(s - c) < 34); if (site.pitSide(s, side, 20) || (!on && (Math.round(s / 12) % 2 || noise2(s / 120, side * 2.7, 12) < 0.4))) continue;
    const q = track.at(s, side * (site.wall(s, side) + (on ? 1.1 : 2.7))); if (!on && !site.free(q.x, q.z, 1, Occ.Built)) continue; st.prop('lantern', q.x, on ? q.y + 0.62 : Math.max(q.y - 0.4, site.ground(q.x, q.z)), q.z, Math.atan2(q.lx * side, q.lz * side));
  } }

  // ── lanes behind them: more roofs, gardens, pines ──
  const hearts: [V2, number][] = [[[-150, 120], 26], [[250, 120], 26], [[-430, 60], 24], [[470, 60], 22], [[-120, -140], 26], [[300, -30], 18], [[790, 60], 20], [[-880, 60], 18], [[-120, -480], 20], [[330, -370], 20], [[-520, -210], 18], [[720, -170], 16], [[-150, 300], 10], [[260, 300], 10]];
  for (const [[X, Z], size] of hearts) {
    const a0 = rng.range(-0.5, 0.5), co = Math.cos(a0), si = Math.sin(a0), n = Math.round(size * (low ? 0.5 : 0.6 + 0.4 * dn)); let made = 0;
    for (let k = 1; k < n * 5 && made < n; k++) {
      const r = 7.4 * Math.sqrt(k), t = k * 2.39996, u = r * Math.cos(t) * 1.3, v = Math.round((r * Math.sin(t)) / 14) * 14 + rng.range(-1, 1), x = X + co * u + si * v, z = Z - si * u + co * v, w = rng.range(8, 13), d = rng.range(6.2, 8), a = a0 + (rng.chance(0.2) ? Math.PI / 2 : 0) + rng.range(-0.05, 0.05);
      if (!site.freeBox(x, z, a, w / 2 + 0.8, d / 2 + 0.8)) continue; const [lo, hi] = site.footing(x, z, a, w / 2, d / 2); if (hi - lo > 3 || lo < 0.7) continue;
      site.claimBox(x, z, a, w / 2 + 0.3, d / 2 + 0.3); hanok(st, st.cellAt(x, z), atlas, x, z, a, w, d, low || roadside(track, x, z) > 100 ? 0 : 1, 1); made++;
    }
    for (let k = 0; k < (low ? 5 : 16); k++) { const t = rng.range(0, 6.28), r = rng.range(8, 62), x = X + Math.cos(t) * r, z = Z + Math.sin(t) * r; if (site.free(x, z, 2.9) && site.ground(x, z) > 0.7) { const c = rng.chance(0.45); st.plant(c ? K.cherry : K.pine, x, site.ground(x, z) - 0.15, z, rng.range(0.7, 1.05), rng.range(0, 6.28), (c ? pink : leaf)(rng.range(0.85, 1.1))); site.claim(x, z, 2.9); } }
  }
  await breathe();

  // ── fields: rape in full yellow, tea in dark rows ──
  let made = 0;
  for (let k = 0; k < 900 && made < (low ? 16 : Math.round(20 + 24 * dn)); k++) {
    const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, q = track.at(s, side * (site.wall(s, side) + rng.range(24, 170))), yaw = Math.round(rng.range(0, 6)) * 0.52, w = rng.range(34, 60), d = rng.range(24, 40); if (site.ground(q.x, q.z) < 0.7) continue;
    for (const f of [1, 0.7]) if (site.freeBox(q.x, q.z, yaw, (w * f) / 2 + 1, (d * f) / 2 + 1)) { site.claimBox(q.x, q.z, yaw, (w * f) / 2, (d * f) / 2); vineyard(st, q.x, q.z, yaw, w * f, d * f, low || roadside(track, q.x, q.z) > 105, 0, made % 3 ? ['#e0bd1c', '#d6b024', '#e8c833'] : ['#43702f', '#4c7a33']); made++; break; }
  }
  await breathe();

  // ── trees beside the road in runs of one kind, then woods toward the hills ──
  const run = (s: number, side: number) => noise2(s / 150, side * 3.1, 5);
  band(st, [K.cherry], { step: low ? 15 : 9.5, rows: 1, from: 6.5, gap: 1, r: 3, scale: [0.8, 1.15], tint: pink, keep: (s, side) => run(s, side) > 0.52 });
  band(st, [K.willow], { step: low ? 18 : 12, rows: 1, from: 7.5, gap: 1, r: 3, scale: [0.85, 1.15], tint: leaf, keep: (s, side) => run(s, side) < 0.36 });
  band(st, [K.leafy, K.leafy, K.pine, K.cherry], { step: low ? 22 : 13, rows: 3, from: 16, gap: 11, r: 3, scale: [0.7, 1.2], tint: leaf, keep: (s, side, row, x, z) => noise2(x / 60, z / 60, 8 + row) > 0.55 });
  field(st, [K.leafy, K.leafy, K.pine], { pitch: low ? 26 : 15.5 / Math.sqrt(0.55 + 0.45 * dn), r: 3, scale: [0.8, 1.45], tint: leaf, keep: (x, z) => { const o = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ); return noise2(x / 95, z / 95, 21) + Math.min(0.5, Math.max(-0.2, (o - 60) / 420)) > 0.72; } });
  for (let k = 0; k < (low ? 16 : 60); k++) { const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, q = track.at(s, side * (site.wall(s, side) + rng.range(6, 60))); if (!site.free(q.x, q.z, 2)) continue; const r = rng.range(0.5, 1.5); rock(st.cellAt(q.x, q.z), q.x, site.ground(q.x, q.z) - 0.3, q.z, r, r * 0.8, rng.pick(['#aaa598', '#97938a', '#bdb8aa']), rng); }
  balloons(st, low ? 1 : 3, [['#e8694a', '#fff6e4'], ['#1f8a70', '#ffd9df'], ['#f2c230', '#fff6e4']]);
  void edges;
}

/** round the practice ground: a double row of cherry trees and lanterns behind the barrier, a village on the rise, fields and woods */
async function yard(st: Stage, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', K = P.kinds, dn = Math.min(1, spec.density), L = track.length, b = track.bounds, side = track.sides[0];
  const leaf = (k: number): [number, number, number] => [k * 0.98, k * 1.02, k * 0.86], pink = (k: number): [number, number, number] => [0.5 + k * 0.55, 0.48 + k * 0.5, 0.5 + k * 0.52];
  for (let s = 6; s < L; s += low ? 40 : 20) { if (site.pitSide(s, side, 20)) continue; const q = track.at(s, side * (site.wall(s, side) + 2.4)); st.prop('lantern', q.x, Math.max(q.y - 0.4, site.ground(q.x, q.z)), q.z, Math.atan2(q.lx * side, q.lz * side)); }
  const hearts: [V2, number][] = [[[-620, -210], 20], [[-300, -300], 24], [[60, -290], 22], [[400, -300], 24], [[690, -60], 20], [[640, 230], 20], [[-700, 90], 20], [[-540, 290], 18], [[330, 330], 18], [[-60, 340], 16]];
  for (const [[X, Z], size] of hearts) {
    const a0 = rng.range(-0.3, 0.3), co = Math.cos(a0), si = Math.sin(a0), n = Math.round(size * (low ? 0.5 : 0.6 + 0.4 * dn)); let made = 0;
    for (let k = 1; k < n * 6 && made < n; k++) {
      const r = 7.6 * Math.sqrt(k), t = k * 2.39996, u = r * Math.cos(t) * 1.4, v = Math.round((r * Math.sin(t)) / 15) * 15, x = X + co * u + si * v, z = Z - si * u + co * v, w = rng.range(8, 13), d = rng.range(6.2, 8), a = a0 + (rng.chance(0.2) ? Math.PI / 2 : 0) + rng.range(-0.05, 0.05);
      if (!site.freeBox(x, z, a, w / 2 + 0.8, d / 2 + 0.8)) continue; const [lo, hi] = site.footing(x, z, a, w / 2, d / 2); if (hi - lo > 3) continue;
      site.claimBox(x, z, a, w / 2 + 0.3, d / 2 + 0.3); hanok(st, st.cellAt(x, z), atlas, x, z, a, w, d, low || roadside(track, x, z) > 110 ? 0 : 1, rng.chance(0.14) ? 2 : 1); made++;
    }
    for (let k = 0; k < (low ? 5 : 14); k++) { const t = rng.range(0, 6.28), r = rng.range(8, 62), x = X + Math.cos(t) * r, z = Z + Math.sin(t) * r; if (site.free(x, z, 2.9)) { const c = rng.chance(0.5); st.plant(c ? K.cherry : K.pine, x, site.ground(x, z) - 0.15, z, rng.range(0.7, 1.05), rng.range(0, 6.28), (c ? pink : leaf)(rng.range(0.86, 1.1))); } }
  }
  await breathe();
  let made = 0;
  for (let k = 0; k < 700 && made < (low ? 12 : Math.round(16 + 16 * dn)); k++) {
    const s = rng.next() * L, q = track.at(s, side * (site.wall(s, side) + rng.range(40, 190))), yaw = Math.round(rng.range(0, 6)) * 0.52, w = rng.range(34, 60), d = rng.range(24, 40);
    for (const f of [1, 0.7]) if (site.freeBox(q.x, q.z, yaw, (w * f) / 2 + 1, (d * f) / 2 + 1)) { site.claimBox(q.x, q.z, yaw, (w * f) / 2, (d * f) / 2); vineyard(st, q.x, q.z, yaw, w * f, d * f, low || roadside(track, q.x, q.z) > 105, 0, made % 3 ? ['#e0bd1c', '#d6b024', '#e8c833'] : ['#43702f', '#4c7a33']); made++; break; }
  }
  await breathe();
  band(st, [K.cherry], { step: low ? 15 : 9.5, rows: 1, from: 6.5, gap: 1, r: 3, scale: [0.85, 1.15], tint: pink, keep: (s) => noise2(s / 210, 4.4, 5) > 0.4 });
  band(st, [K.willow], { step: low ? 18 : 12, rows: 1, from: 7.5, gap: 1, r: 3, scale: [0.85, 1.15], tint: leaf, keep: (s) => noise2(s / 210, 4.4, 5) < 0.36 });
  band(st, [K.leafy, K.leafy, K.pine, K.cherry], { step: low ? 22 : 13, rows: 2, from: 17, gap: 11, r: 3, scale: [0.7, 1.2], tint: leaf, keep: (_s, _side, row, x, z) => noise2(x / 60, z / 60, 8 + row) > 0.6 });
  field(st, [K.leafy, K.leafy, K.pine], { pitch: low ? 26 : 15.5 / Math.sqrt(0.55 + 0.45 * dn), r: 3, scale: [0.8, 1.45], tint: leaf, keep: (x, z) => { const o = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ); return noise2(x / 95, z / 95, 21) + Math.min(0.5, Math.max(-0.2, (o - 90) / 420)) > 0.7; } });
  balloons(st, low ? 1 : 3, [['#e8694a', '#fff6e4'], ['#1f8a70', '#ffd9df'], ['#f2c230', '#fff6e4']]);
}

interface Bank { p: V2; /** away from the water */ n: V2; /** local +Z looks away from the water */ yaw: number; k: number }
const lerp2 = (a: V2, c: V2, t: number): V2 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];

/** quay walls and paving on both sides of every canal; returns the places along the edge, 5 m apart */
function quays(st: Stage, low: boolean): Bank[] {
  const { track, site, atlas } = st, half = track.def.water!.half, out: Bank[] = [], stone = atlas.get('stone'), pave = atlas.get('pave');
  for (const l of track.canals) for (const side of [1, -1]) {
    const pts: V2[] = [], nor: V2[] = [];
    for (let i = 0; i < l.length; i++) { const a = l[Math.max(0, i - 1)], c = l[Math.min(l.length - 1, i + 1)], m = Math.hypot(c[0] - a[0], c[1] - a[1]), n: V2 = [((c[1] - a[1]) / m) * side, (-(c[0] - a[0]) / m) * side]; nor.push(n); pts.push([l[i][0] + n[0] * half, l[i][1] + n[1] * half]); }
    let k = 0, open = false;
    for (let i = 0; i + 1 < pts.length; i++) for (let q = 0; q < (low ? 1 : 2); q++) {
      const f = low ? 1 : 0.5, A = lerp2(pts[i], pts[i + 1], q * f), B = lerp2(pts[i], pts[i + 1], (q + 1) * f), nA = lerp2(nor[i], nor[i + 1], q * f), nB = lerp2(nor[i], nor[i + 1], (q + 1) * f), mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, n: V2 = [(nA[0] + nB[0]) / 2, (nA[1] + nB[1]) / 2];
      const wet = track.waterAt(mx + n[0] * 0.8, mz + n[1] * 0.8) < half - 0.6; // another canal joins here
      if (wet !== open) { open = wet; const c = wet ? A : B, m = wet ? nA : nB; bastion(st, c[0] + m[0] * 5.4, c[1] + m[1] * 5.4); }
      if (wet || !site.free(mx, mz, 1.5, Occ.Road)) { k++; continue; }
      const g = st.cellAt(mx, mz); g.frame(0, 0, 0);
      const at = (e: 0 | 1, d: number, y: number): V3 => { const p = e ? B : A, m = e ? nB : nA; return [p[0] + m[0] * d, y, p[1] + m[1] * d]; };
      /** a strip along the edge from (d0, y0) to (d1, y1), seen from the water or from above */
      const strip = (d0: number, y0: number, d1: number, y1: number, r?: Rect) => { if (side > 0) g.quad(...at(0, d0, y0), ...at(1, d0, y0), ...at(1, d1, y1), ...at(0, d1, y1), r); else g.quad(...at(1, d0, y0), ...at(0, d0, y0), ...at(0, d1, y1), ...at(1, d1, y1), r); };
      g.paint('#cfc8b8', 0.92, 0, 0, 1).ao(0.42, 0.95); strip(0, -1.9, 0, TOP, { ...stone, v0: stone.v0 + (stone.v1 - stone.v0) * 0.3 });
      g.paint('#ece6d8', 0.85, 0, 0, 0.8).ao(1, 1); strip(-0.18, TOP - 0.05, -0.18, TOP + 0.3); strip(-0.18, TOP + 0.3, 0.55, TOP + 0.3); strip(0.55, TOP + 0.3, 0.56, TOP);
      // as wide as there is room before the road's barrier or the next canal
      let w = 2; while (w < PAVE && site.free(mx + n[0] * w, mz + n[1] * w, 1, Occ.Road) && track.waterAt(mx + n[0] * (w + 1), mz + n[1] * (w + 1)) > half + 1) w += 1;
      g.paint('#d3c8b3', 0.9, 0, 0, 1).ao(0.95, 1); strip(0.5, TOP, w / 2, TOP, pave); strip(w / 2, TOP, w, TOP - 0.05, pave); g.ao(1, 0.5); strip(w, TOP - 0.05, w + 0.05, TOP - 3);
      out.push({ p: [mx, mz], n, yaw: Math.atan2(n[0], n[1]), k }); k++;
    }
  }
  // where a canal ends, the quay closes it off
  for (const l of track.canals) for (const e of [0, l.length - 1]) { const p = l[e], q = l[e ? e - 1 : 1], yaw = Math.atan2(p[0] - q[0], p[1] - q[1]); if (track.canals.some((o) => o !== l && o.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < half))) continue; const g = st.cellAt(p[0], p[1]); g.frame(p[0], 0, p[1], yaw + Math.PI); g.paint('#cfc8b8', 0.92, 0, 0, 1).ao(0.45, 0.95); g.panel(0, -1.9, 0, half * 2, TOP + 1.9, stone); g.paint('#d3c8b3', 0.9, 0, 0, 1).ao(1, 1); g.box(0, TOP - 0.3, -7, half * 2 + 24, 0.3, 14, Face.T); }
  return out;
}
/** round stone head where two canals meet */
function bastion(st: Stage, x: number, z: number) { const g = st.cellAt(x, z); if (!st.site.free(x, z, 5, Occ.Road)) return; g.frame(x, 0, z); g.paint('#cfc8b8', 0.92, 0, 0, 1).ao(0.45, 0.95); g.cyl(0, -1.9, 0, 6, 5.7, TOP + 1.95, 18, false); g.paint('#ece6d8', 0.85, 0, 0, 0.8).ao(1, 1); g.cyl(0, TOP - 0.05, 0, 5.95, 5.95, 0.3, 18, false); g.paint('#d3c8b3', 0.9, 0, 0, 1); g.disc(0, TOP + 0.25, 0, 5.95, 18); }

/** places on the lap where a canal runs underneath */
function crossings(st: Stage): number[] {
  const t = st.track, out: number[] = [];
  for (let i = 0; i < t.n; i++) { const w = t.waterAt(t.x[i], t.z[i]); if (w < 6 && w <= t.waterAt(t.x[(i + 1) % t.n], t.z[(i + 1) % t.n]) && !out.some((s) => Math.abs(s - i * t.ds) < 60)) out.push(i * t.ds); }
  return out;
}
/** stone faces with arches on both sides of the road, a parapet on top */
function roadBridge(st: Stage, s0: number) {
  const { track, site, atlas } = st, half = track.def.water!.half, R = atlas.get('stone'), cell = 6, span = 6.8, pier = 8.2;
  const arch = (u: number) => { const k = Math.round(u / pier), q = (u - k * pier) / (span / 2); return Math.abs(k) <= 1 && Math.abs(q) < 1 ? 0.15 + 2.35 * Math.sqrt(1 - q * q) : -1.9; };
  for (const side of [1, -1] as const) {
    const q0 = track.at(s0, side * site.wall(s0, side)), g = st.cellAt(q0.x, q0.z); g.frame(0, 0, 0);
    // how the canal lies under this edge: its middle may sit before or after the crossing of the centre lines
    let mid = 0, best = 1e9; for (let u = -40; u <= 40; u += 1) { const p = track.at(s0 + u, side * (site.wall(s0 + u, side) + 1)), w = track.waterAt(p.x, p.z); if (w < best) { best = w; mid = u; } }
    const E = half + 15, at = (u: number, d: number): V3 => { const s = s0 + mid + u, p = track.at(s, side * (site.wall(s, side) + d)); return [p.x, p.y, p.z]; }, sub = (u: number, y0: number, y1: number): Rect => { const a = (((u % cell) + cell) % cell) / cell, w = R.u1 - R.u0, h = R.v1 - R.v0; return { u0: R.u0 + w * a, u1: R.u0 + w * (a + 1 / cell), v0: R.v0 + (h * (y0 + 2)) / 8, v1: R.v0 + (h * Math.min(8, y1 + 2)) / 8 }; };
    const face = (a: V3, c: V3, d: V3, e: V3, r?: Rect) => (side > 0 ? g.quad(...c, ...a, ...e, ...d, r) : g.quad(...a, ...c, ...d, ...e, r));
    for (let u = -E; u < E; u += 1) {
      const o0 = at(u, 1.5), o1 = at(u + 1, 1.5), i0 = at(u, 0.75), i1 = at(u + 1, 0.75), h0 = arch(u), h1 = arch(u + 1), T = 0.62, y = (p: V3, v: number): V3 => [p[0], v, p[2]];
      g.paint('#d6cfbe', 0.92, 0, 0, 1).ao(0.72, 1); face(y(o0, h0), y(o1, h1), y(o1, o1[1] + T), y(o0, o0[1] + T), sub(u, Math.max(h0, h1), o0[1] + T));
      g.paint('#ece6d8', 0.85, 0, 0, 0.8).ao(1, 1); face(y(o0, o0[1] + T), y(o1, o1[1] + T), y(i1, i1[1] + T), y(i0, i0[1] + T)); face(y(i1, i1[1] - 0.1), y(i0, i0[1] - 0.1), y(i0, i0[1] + T), y(i1, i1[1] + T));
      if (h0 > 0 || h1 > 0) { const b0 = at(u, -6), b1 = at(u + 1, -6); g.paint('#6f6a5e', 0.95, 0, 0, 1).ao(0.7, 0.25); face(y(o1, h1), y(o0, h0), y(b0, h0), y(b1, h1)); g.paint('#1b1f1d', 1).ao(0.4, 0.4); face(y(b0, -1), y(b1, -1), y(b1, h1 + 0.02), y(b0, h0 + 0.02)); }
    }
  }
}

/** curved tiled roof with lifted corners over w × d, eaves at height y */
function roof(g: Geo, a: Atlas, w: number, d: number, y: number, rise: number, hex: string, o = 1.15) {
  const t = a.get('tiles'), W = w / 2 + o, D = d / 2 + o, up = 0.42, rx = Math.max(0.3, W - D * 0.92), mx = (W + rx) / 2 + 0.12, md = D * 0.52, my = y + rise * 0.34, ry = y + rise;
  g.paint(hex, 0.75, 0, 0, 0.7);
  for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => {
    g.ao(0.86, 1); g.quad(-W, y + up, D, -W * 0.45, y, D, -mx * 0.45, my, md, -mx, my + 0.12, md, t); g.quad(-W * 0.45, y, D, W * 0.45, y, D, mx * 0.45, my, md, -mx * 0.45, my, md, t); g.quad(W * 0.45, y, D, W, y + up, D, mx, my + 0.12, md, mx * 0.45, my, md, t);
    g.ao(1, 1.06); g.quad(-mx, my + 0.12, md, mx, my + 0.12, md, rx, ry, 0, -rx, ry, 0, t);
    // the short side: hip below, small gable above
    g.ao(0.86, 1); g.quad(W, y + up, D, W, y + up, -D, mx, my + 0.12, -md, mx, my + 0.12, md, t);
  });
  g.ao(0.94, 1); for (const k of [1, -1]) { if (k > 0) g.tri3(mx, my + 0.12, md, mx, my + 0.12, -md, rx, ry, 0); else g.tri3(-mx, my + 0.12, -md, -mx, my + 0.12, md, -rx, ry, 0); }
  g.paint('#c9ccc8', 0.8, 0, 0, 0.5); g.box(0, ry - 0.08, 0, rx * 2 + 0.7, 0.3, 0.42); g.paint('#8a5f3f', 0.9).ao(0.5, 0.5); g.quad(W, y + 0.02, D, -W, y + 0.02, D, -W, y + 0.02, -D, W, y + 0.02, -D);
}
/** plaster between timber posts on a stone base; the front looks along +Z of yaw */
function hanok(st: Stage, g: Geo, a: Atlas, x: number, z: number, yaw: number, w: number, d: number, detail: number, floors: number) {
  const rng = st.site.rng, [lo, hi] = st.site.footing(x, z, yaw, w / 2, d / 2), y = hi + 0.6, H = 2.7, n = Math.max(3, Math.round(w / 2.4)), bay = w / n, wall = rng.pick(PLASTER), tile = rng.pick(ROOFS);
  g.frame(x, y, z, yaw); g.paint('#c2bbab', 0.95, 0, 0, 1).ao(0.6, 1); g.box(0, lo - y - 0.5, 0, w + 1.1, y - lo + 0.5, d + 1.1, Face.Sides | Face.T, undefined);
  for (let f = 0; f < floors; f++) {
    const Y = f * (H + 1.15), k = 1 - f * 0.22, ww = w * k, dd = d * k;
    g.paint(wall, 0.9, 0, 0, 0.6).ao(0.82, 0.94); g.box(0, Y, 0, ww, H, dd, Face.Sides);
    for (const [r, len, off, cnt] of [[0, ww, dd / 2, n], [Math.PI, ww, dd / 2, n], [Math.PI / 2, dd, ww / 2, 2], [-Math.PI / 2, dd, ww / 2, 2]] as const) g.sub(0, Y, 0, r, () => {
      const front = r === 0, bw = len / cnt;
      for (let i = 0; i < cnt; i++) { const X = (i - (cnt - 1) / 2) * bw; g.paint('#ffffff', 0.8, 0, 0.02, 0.2).ao(0.9, 1); if (front && !f && i === (cnt >> 1)) g.panel(X, 0.05, off + 0.05, bw * 0.78, 2.15, a.get('doorA')); else if (front || (detail && rng.chance(0.55))) g.panel(X, 0.75, off + 0.05, bw * 0.74, 1.4, a.get(rng.chance(0.6) ? 'winA' : 'winB')); }
      if (detail || front) { g.paint(TIMBER, 0.85).ao(0.8, 1); g.panel(0, H - 0.34, off + 0.06, len, 0.26); if (detail) for (let i = 0; i <= cnt; i++) g.panel((i - cnt / 2) * bw + (i ? (i === cnt ? -0.1 : 0) : 0.1), 0, off + 0.07, 0.2, H); }
    });
    roof(g, a, ww, dd, Y + H - 0.06, f + 1 < floors ? 1.5 : 2.1 + d * 0.06, tile, f + 1 < floors ? 0.9 : 1.15);
  }
}
/** open pavilions on the corners of the village, one of them two storeys high */
function pavilions(st: Stage, banks: Bank[], taken: V2[]) {
  const { track, atlas, site } = st;
  for (const [X, Z, S] of [[-640, 60, 1.5], [40, -190, 1.1], [-300, -200, 1.1], [640, 220, 1.3]] as const) {
    let best = banks[0], bd = 1e9; for (const b of banks) { const q = Math.hypot(b.p[0] - X, b.p[1] - Z); if (q < bd && site.free(b.p[0] + b.n[0] * 6, b.p[1] + b.n[1] * 6, 7, Occ.Road | Occ.Verge)) { bd = q; best = b; } }
    const x = best.p[0] + best.n[0] * 6.2, z = best.p[1] + best.n[1] * 6.2, g = st.cellAt(x, z); taken.push([x, z]); if (S === 1.5) st.marks.pavilion = [x, TOP, z];
    g.frame(x, TOP, z, best.yaw + Math.PI, S); g.paint('#d8d1c1', 0.9, 0, 0, 1).ao(0.7, 1); g.box(0, 0, 0, 7, 0.6, 7); const tiers = S > 1.3 ? 2 : 1;
    for (let f = 0; f < tiers; f++) { const Y = 0.6 + f * 4.1, w = 5.6 - f * 1.3; g.paint('#a8432f', 0.75).ao(0.85, 1); for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (i || j) g.cyl((i * w) / 2, Y, (j * w) / 2, 0.17, 0.15, 2.9, 7, false); g.paint('#1f7a63', 0.75); g.box(0, Y + 2.75, 0, w + 0.5, 0.4, w + 0.5, Face.All); g.paint('#8a5f3f', 0.85); for (const r of [0, 1, 2, 3]) g.sub(0, Y, 0, (r * Math.PI) / 2, () => { g.box(0, 0.72, w / 2, w, 0.1, 0.12, Face.All); for (let i = -3; i <= 3; i++) g.box((i * w) / 7, 0, w / 2, 0.07, 0.72, 0.07, 15); }); g.sub(0, 0, 0, Math.PI / 2, () => roof(g, atlas, w, w - 0.9, Y + 3.1, f + 1 < tiers ? 1.5 : 2.6, '#4e575f', 1.3)); }
  }
  // footbridges, high in the middle so that boats pass
  for (const l of track.canals) for (let i = 9, last = -99; i + 1 < l.length; i++) { const [x, z] = l[i], yaw = Math.atan2(l[i + 1][0] - x, l[i + 1][1] - z); if (i - last < 17 || roadside(track, x, z) < 62 || track.canals.some((c) => c !== l && c.some((p) => Math.hypot(p[0] - x, p[1] - z) < 45))) continue; last = i; footbridge(st, x, z, yaw, i % 2 === 0); }
}
function footbridge(st: Stage, x: number, z: number, yaw: number, red: boolean) {
  const g = st.cellAt(x, z), half = st.track.def.water!.half + 3.5, n = 10, W = 1.7, y = (q: number) => TOP + 0.1 + 2.5 * (1 - q * q); g.frame(x, 0, z, yaw);
  for (let k = 0; k < n; k++) { const a = -1 + (2 * k) / n, c = a + 2 / n, xa = a * half, xc = c * half, ya = y(a), yc = y(c), t = 0.55;
    g.paint('#d3c8b3', 0.9, 0, 0, 1).ao(1, 1); g.quad(xa, ya, W, xc, yc, W, xc, yc, -W, xa, ya, -W); g.paint(red ? '#8d3b2a' : '#d6cfbe', 0.85, 0, 0, 0.8);
    for (const s of [1, -1]) g.sub(0, 0, 0, s > 0 ? 0 : Math.PI, () => { const [p, q, yp, yq] = s > 0 ? [xa, xc, ya, yc] : [-xc, -xa, yc, ya]; g.ao(0.7, 1); g.quad(p, yp - t, W, q, yq - t, W, q, yq + 0.12, W, p, yp + 0.12, W); g.ao(1, 1); g.beam(p, yp + 0.95, W, q, yq + 0.95, W, 0.12); g.box(p, yp, W, 0.14, 1, 0.14, 15); }); g.paint('#5b564a', 0.95).ao(0.5, 0.5); g.quad(xa, ya - t, -W, xc, yc - t, -W, xc, yc - t, W, xa, ya - t, W); }
}
/** water mill beside the first bridge, its wheel turning */
function mill(st: Stage, banks: Bank[]) {
  const { site, atlas } = st, X = 560, Z = 215; let b: Bank | null = null, bd = 1e9;
  for (const q of banks) { const d = Math.hypot(q.p[0] - X, q.p[1] - Z); if (d < bd && q.n[1] < 0 && site.free(q.p[0] + q.n[0] * 7, q.p[1] + q.n[1] * 7, 8, Occ.Road | Occ.Verge)) { bd = d; b = q; } }
  if (!b) return; const x = b.p[0] + b.n[0] * 6.2, z = b.p[1] + b.n[1] * 6.2; hanok(st, st.cellAt(x, z), atlas, x, z, b.yaw + Math.PI / 2, 8.5, 6.5, 1, 1); st.marks.mill = [x, TOP, z];
  const g = st.geo(900), R = 3.1; g.frame(0, 0, 0); g.paint('#6e4b30', 0.9, 0, 0, 1).ao(1, 1);
  for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.2832, c = ((k + 1) / 14) * 6.2832, P = (q: number, r: number, zz: number): V3 => [Math.cos(q) * r, Math.sin(q) * r, zz]; for (const zz of [-0.65, 0.65]) g.beam(...P(a, R, zz), ...P(c, R, zz), 0.14, 0.24); g.beam(...P(a, 0.2, 0), ...P(a, R, 0), 0.12); g.beam(...P(a, R - 0.1, -0.7), ...P(a, R - 0.1, 0.7), 0.5, 0.07); }
  g.beam(0, 0, -1, 0, 0, 3, 0.34);
  const m = st.part(g, 420), px = b.p[0] - b.n[0] * 1.3, pz = b.p[1] - b.n[1] * 1.3; m.position.set(px, 1.7, pz); m.rotation.order = 'YXZ'; m.rotation.y = b.yaw; st.ticks.push((t) => { m.rotation.z = -t * 0.5; m.updateMatrix(); m.updateMatrixWorld(); });
}
function boat(st: Stage, x: number, z: number, yaw: number, sail: boolean, low: boolean) {
  const g = st.cellAt(x, z), L = 7.4, B = 1.9, h = L / 2, q: V2[] = [[B * 0.36, -h], [B / 2, -h * 0.35], [B / 2, h * 0.35], [B * 0.3, h]]; g.frame(x, 0, z, yaw); g.buoy = 0.35;
  g.paint('#7a5233', 0.85, 0, 0, 0.9).ao(0.6, 1); for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const [a, az] = q[i], [c, cz] = q[i + 1], ya = i ? 0.55 : 0.85, yc = i < 2 ? 0.55 : 0.95; if (s > 0) g.quad(a * 0.8, -0.3, az, c * 0.8, -0.3, cz * 0.95, c, yc, cz, a, ya, az); else g.quad(-c * 0.8, -0.3, cz * 0.95, -a * 0.8, -0.3, az, -a, ya, az, -c, yc, cz); }
  g.quad(B * 0.3, -0.3, -h, -B * 0.3, -0.3, -h, -B * 0.36, 0.85, -h, B * 0.36, 0.85, -h); g.quad(-B * 0.24, -0.3, h * 0.95, B * 0.24, -0.3, h * 0.95, B * 0.3, 0.95, h, -B * 0.3, 0.95, h); g.paint('#a77a50', 0.9).ao(1, 1); for (let i = 0; i < 3; i++) { const [a, az] = q[i], [c, cz] = q[i + 1]; g.quad(a, 0.4, az, c, 0.4, cz, -c, 0.4, cz, -a, 0.4, az); }
  if (sail) { g.paint('#6b4830', 0.9); g.cyl(0, 0.4, h * 0.15, 0.08, 0.05, 6.4, 5, false); g.paint('#d9a54c', 0.9, 0, 0.05, 0.3); for (let k = 0; k < 4; k++) for (const f of [1, -1]) { const y0 = 1.5 + k * 1.15, w0 = 1.5 - k * 0.13, w1 = 1.5 - (k + 1) * 0.13, zz = h * 0.15 + f * 0.03, b = 0.22; if (f > 0) g.quad(-w0, y0, zz + b, w0, y0, zz + b, w1, y0 + 1.12, zz, -w1, y0 + 1.12, zz); else g.quad(w0, y0, zz + b, -w0, y0, zz + b, -w1, y0 + 1.12, zz, w1, y0 + 1.12, zz); } }
  else { g.paint('#6b4830', 0.9); if (!low) for (const s of [-1, 1]) for (const k of [-1, 1]) g.box(s * B * 0.42, 0.4, k * 1.2 - 0.3, 0.08, 1.35, 0.08, 15); g.paint(st.site.rng.pick(['#e8694a', '#fbf2df', '#1f8a70']), 0.9, 0, 0.02, 0.3).ao(1, 1); for (const s of [1, -1]) g.sub(0, 0, -0.3, s > 0 ? 0 : Math.PI, () => { g.quad(B * 0.55, 1.7, 1.6, B * 0.55, 1.7, -1.6, 0, 2.15, -1.6, 0, 2.15, 1.6); g.quad(B * 0.55, 1.69, -1.6, B * 0.55, 1.69, 1.6, 0, 2.14, 1.6, 0, 2.14, -1.6); }); }
  g.buoy = 0;
}
function props(st: Stage) {
  st.propKind('lantern', 190, (g) => {
    g.paint(TIMBER, 0.85).ao(0.75, 1); g.cyl(0, 0, 0, 0.09, 0.07, 3.5, 6, false); g.beam(0, 3.35, 0, 0, 3.35, -0.95, 0.09); g.paint('#c9a24a', 0.5, 0.4); g.cyl(0, 2.98, -0.85, 0.06, 0.12, 0.16, 6);
    g.paint('#d8432f', 0.6, 0, 0.35, 0); g.cyl(0, 2.55, -0.85, 0.24, 0.17, 0.42, 8, false); g.paint('#2a62b8', 0.6, 0, 0.35, 0); g.cyl(0, 2.2, -0.85, 0.17, 0.24, 0.35, 8, false); g.paint('#d8432f', 0.7); g.box(0, 1.75, -0.85, 0.05, 0.45, 0.05, 15);
  });
  st.propKind('bench', 120, (g) => { g.paint('#8a5f3f', 0.85).ao(0.8, 1); g.box(0, 0.4, 0, 1.9, 0.09, 0.5, Face.All); g.paint('#c2bbab', 0.95); for (const k of [-0.7, 0.7]) g.box(k, 0, 0, 0.3, 0.4, 0.42); });
  st.propKind('lotus', 170, (g) => {
    for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.55 * Math.sqrt(k) + 0.1, x = Math.cos(a) * r * 1.5, z = Math.sin(a) * r; g.paint(k % 3 ? '#4f8a45' : '#5f9a4c', 0.7, 0, 0, 0.5).ao(1, 1); g.disc(x, 0.02 + (k % 3) * 0.015, z, 0.42 + (k % 4) * 0.07, 7); }
    for (const [x, z] of [[0.7, 0.4], [-0.8, -0.3]]) { g.paint('#f7a9bd', 0.6, 0, 0.05, 0).ao(0.9, 1); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.2832, c = a + 0.9; g.tri3(x, 0.12, z, x + Math.sin(a) * 0.2, 0.42, z + Math.cos(a) * 0.2, x + Math.sin(c) * 0.2, 0.42, z + Math.cos(c) * 0.2); g.tri3(x, 0.12, z, x + Math.sin(c) * 0.2, 0.42, z + Math.cos(c) * 0.2, x + Math.sin(a) * 0.2, 0.42, z + Math.cos(a) * 0.2); } }
  });
}
