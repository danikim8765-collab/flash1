import { CAPE } from '../../track/cape';
import type { Edge } from './barriers';
import { Face, type Geo } from './geo';
import { noise2, Occ, rock } from './kit';
import type { PlantSet } from './foliage';
import { vehicle } from './props';
import type { PlantKind, Stage } from './stage';

type V3 = [number, number, number];

/** everything that floats, moors, washes ashore or lies in the sun around the cape of Punta Marea */
export function dressSea(st: Stage, sea: Edge, P: PlantSet) {
  const low = st.spec.tier === 'low';
  kinds(st, low); harbour(st, low, P); basin(st, low); beaches(st, sea, low); fishing(st, sea, low); stacks(st, sea, low, P); traffic(st, low);
}

const HULLS = ['#ffffff', '#15324a', '#f4f0e6'];
function kinds(st: Stage, low: boolean) {
  HULLS.forEach((h, k) => st.propKind(`sloop${k}`, 760, (g) => yacht(g, 0, 0, 0, 12, h, true, k === 1 ? '#f2ede0' : '#1f4a63', true)));
  st.propKind('motor0', 760, (g) => yacht(g, 0, 0, 0, 12, '#ffffff', false, '#1f6f86', true)); st.propKind('motor1', 760, (g) => yacht(g, 0, 0, 0, 14, '#1d2f3d', false, '#e9dcc0', true));
  st.propKind('sail0', 2200, (g) => yacht(g, 0, 0, 0, 12, '#ffffff', true, '#ffffff', true, true)); st.propKind('sail1', 2200, (g) => yacht(g, 0, 0, 0, 12, '#8a2430', true, '#ffffff', true, true, '#f3d9a4'));
  [['#2a7fa6', '#f6f1e4'], ['#f6f1e4', '#c8452f'], ['#2f8a63', '#f3c34a']].forEach(([a, b], k) => st.propKind(`gozzo${k}`, 420, (g) => gozzo(g, a, b)));
  [['#e4572e', '#fffaf0'], ['#17789a', '#fffaf0'], ['#f2b632', '#fffaf0'], ['#ffffff', '#f3ead8']].forEach(([a, b], k) => st.propKind(`shade${k}`, 420, (g) => parasol(g, a, b, low)));
  [['#d9512f', '#fbf6ea'], ['#1f7f95', '#fbf6ea']].forEach(([a, b], k) => st.propKind(`hut${k}`, 460, (g) => {
    for (let q = 0; q < 4; q++) { g.paint(q % 2 ? b : a, 0.8, 0, 0, 0.3).ao(0.8, 1); g.panel(-0.75 + q * 0.5, 0, 0.9, 0.5, 2.1); } g.paint(b, 0.8).ao(0.7, 1); g.box(0, 0, 0, 2, 2.1, 1.8, Face.L | Face.R | Face.B); g.paint(a, 0.7).ao(1, 1); g.sub(0, 0, 0, Math.PI / 2, () => g.gable(0, 2.1, 0, 1.8, 2, 0.75, 0.15, b));
  }));
  st.propKind('boulder0', 520, (g) => rock(g, 0, 0, 0, 1, 0.9, '#cdbd9f', st.site.rng, low ? 4 : 5)); st.propKind('boulder1', 520, (g) => rock(g, 0, 0, 0, 1, 1.2, '#b7a68a', st.site.rng, low ? 4 : 5));
  st.propKind('lamp', 520, (g) => { g.paint('#2f3f48', 0.6, 0.3).ao(0.9, 1); g.cyl(0, 0, 0, 0.09, 0.06, 4.2, 4, false); g.box(0, 4.1, 0, 0.9, 0.08, 0.08, Face.All); g.paint('#fff0cf', 0.4, 0, 1.1, 0); for (const k of [-1, 1]) g.box(k * 0.42, 3.72, 0, 0.26, 0.36, 0.26, Face.NoBottom | Face.D); });
  st.propKind('buoy', 700, (g) => { g.buoy = 0.8; g.paint('#ff6a1f', 0.5, 0, 0.1, 0.2).ao(0.8, 1); g.cyl(0, -0.3, 0, 0.55, 0.42, 0.9, 6); g.cyl(0, 0.6, 0, 0.08, 0.03, 1.2, 3, false); g.buoy = 0; });
}

const SEA = CAPE.sea;
/** the harbour: quay and promenade beside the start straight, piers full of masts, a mole with beacons that keeps the swell out */
function harbour(st: Stage, low: boolean, P: PlantSet) {
  const { track, site, atlas } = st, rng = site.rng, x0 = -330, x1 = 690, q = CAPE.quay, wide = 20;
  for (let x = x0; x < x1; x += 24) {
    const za = q(x), zb = q(x + 24), cx = x + 12, cz = (za + zb) / 2, yaw = Math.atan2(-(zb - za), 24), len = Math.hypot(24, zb - za) + 0.8, g = st.cellAt(cx, cz); g.frame(cx, SEA, cz, yaw);
    g.paint('#cbbda2', 0.9, 0, 0, 1).ao(0.5, 0.95); g.box(0, -7, 0, len, 7.8, 2, Face.F | Face.L | Face.R); g.paint('#f1e8d6', 0.85, 0, 0, 0.9).ao(1, 1); for (let k = -1; k <= 1; k++) g.quad((k - 0.5) * (len / 3), 0.82, 1, (k + 0.5) * (len / 3), 0.82, 1, (k + 0.5) * (len / 3), 0.88, -wide, (k - 0.5) * (len / 3), 0.88, -wide, atlas.get('pave'));
    g.paint('#f7f2e6', 0.85); g.box(0, 0.8, 0.7, len, 0.28, 0.5); st.prop('lamp', cx, SEA + 0.85, cz - 3, 0); site.claimBox(cx, cz - wide / 2 + 2, 0, 12, wide / 2 + 1);
    if (!low || Math.round(x / 24) % 2) for (let k = 0; k < 2; k++) { const X = x + 6 + k * 12; if (rng.chance(0.75)) st.prop(rng.pick(['gozzo0', 'gozzo1', 'gozzo2', 'motor0']), X, SEA, q(X) + 6, rng.chance(0.5) ? 0 : Math.PI, 1, 1, 1, rng.range(0.9, 1.1)); }
  }
  // palms and café shades on the promenade, thin enough to look through
  for (let x = 344; x < 680; x += 27) { const z = q(x) - 11; st.plant(P.kinds.palm, x, SEA + 0.75, z, rng.range(0.85, 1.15), rng.range(0, 6), [1.06, 1, 0.9]); for (let k = 0; k < (low ? 1 : 4); k++) st.prop(k % 2 ? 'shade3' : 'shade0', x + 7 + k * 3.7, SEA + 0.9, z + rng.range(-3, 4), rng.range(0, 6)); }
  // piers
  for (let x = -290, n = 0; x < 640; x += low ? 92 : 58, n++) {
    const z0 = q(x) + 1, len = 78 + 18 * noise2(n * 0.7, 2, 3) + (x > 330 ? 30 : 0); pier(st, x, z0, len, low);
    for (const s of [-1, 1]) for (let d = 10; d < len - 3; d += rng.range(5.4, 7.2)) { if (rng.chance(0.1)) continue; const L = rng.range(0.75, 1.3); st.prop(rng.chance(0.68) ? `sloop${rng.int(0, 2)}` : `motor${rng.int(0, 1)}`, x + s * (2 + L * 6), SEA, z0 + d, (s * Math.PI) / 2 + rng.range(-0.04, 0.04), L, L, L, rng.range(0.92, 1.06)); }
  }
  // the mole
  const M: [number, number][] = [[-420, 470], [-360, 556], [120, 574], [470, 556], [640, 500]];
  for (let k = 0; k + 1 < M.length; k++) {
    const [ax, az] = M[k], [bx, bz] = M[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 60), yaw = Math.atan2(-(bz - az), bx - ax);
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, g = st.cellAt(x, z); g.frame(x, SEA, z, yaw); g.paint('#d2c5aa', 0.92, 0, 0, 1).ao(0.55, 0.95); g.box(0, -5, 0, L / n + 1, 6.3, 8, Face.F | Face.B | Face.T); g.paint('#f1eadb', 0.88).ao(0.8, 1); g.box(0, 1.3, 3.2, L / n + 1, 0.8, 1.2);
      for (let r = 0; r < (low ? 4 : 11); r++) { const u = rng.range(-0.5, 0.5) * (L / n), v = rng.range(5, 9), c = Math.cos(yaw), s = Math.sin(yaw), R = rng.range(1.2, 2.6); st.prop(`boulder${r % 2}`, x + c * u + s * v, SEA - 0.4 - rng.range(0, 0.6), z - s * u + c * v, rng.range(0, 6), R, R, R, rng.range(0.85, 1.1)); } }
  }
  for (const [[x, z], hex] of [[M[0], '#2f9a5a'], [M[4], '#d2452f']] as const) { const g = st.cellAt(x, z); g.frame(x, SEA + 2, z); g.paint('#f1eadb', 0.8).ao(0.7, 1); g.cyl(0, -6, 0, 7, 6, 6.2, 12); g.paint(hex, 0.6); g.cyl(0, 0, 0, 1.5, 1.1, 7, 10); g.paint('#ffffff', 0.6); g.cyl(0, 3, 0, 1.36, 1.24, 1.4, 10, false); g.paint(hex, 0.5, 0, 2, 0); g.dome(0, 7, 0, 0.9, 1.3, 8, 3); }
  for (const [x, z, L] of [[-240, 536, 52], [-60, 544, 64], [130, 556, 46], [300, 548, 58], [452, 540, 50]] as const) { const g = st.cellAt(x, z); g.frame(x, SEA, z, Math.PI / 2 + (x % 3 ? 0 : Math.PI)); superyacht(g, L, low); }
  // the paddock between the garages and the quay: lorries in rows, white marquees
  for (let x = -316, k = 0; x < 226; x += 13, k++) for (const z of low ? [350] : [350, 364]) { if (!site.freeBox(x, z, 0, 3.5, 5.5, Occ.Road | Occ.Verge | Occ.Built)) continue; site.claimBox(x, z, 0, 4, 6); const y = site.ground(x, z), g = st.cellAt(x, z);
    if ((k + (z > 355 ? 2 : 0)) % 5 < 3) vehicle(g, x, y + 0.05, z, rng.chance(0.5) ? 0 : Math.PI, 'truck', rng.pick(['#f4f5f7', '#1d3a5f', '#c8372f', '#2a2f38', '#e8a53a']));
    else { g.frame(x, y, z); g.paint('#fbf8f0', 0.8, 0, 0.04, 0.2).ao(0.85, 1); g.box(0, 0.2, 0, 9.5, 2.7, 9.5, Face.Sides); g.hip(0, 2.9, 0, 10, 10, 2.8, 0.3); } }
  void track;
}
function pier(st: Stage, x: number, z0: number, len: number, low: boolean, dir = 1) {
  const g = st.cellAt(x, z0 + (dir * len) / 2); g.frame(x, SEA, z0, dir > 0 ? 0 : Math.PI); g.paint('#b0916a', 0.9, 0, 0, 1).ao(0.7, 1); g.box(0, 0.75, len / 2, 2.6, 0.3, len, Face.All);
  g.paint('#6d5a45', 0.95); if (!low) for (let q = 6; q < len; q += 14) for (const e of [-1, 1]) g.box(e * 1.25, -3, q, 0.28, 5, 0.28, Face.Sides);
}

/** the yacht basin between the two northern legs: seen from three sides, so the piers run far out */
function basin(st: Stage, low: boolean) {
  const rng = st.site.rng, shore = (x: number) => { for (let z = -225; z > -420; z -= 2) if (st.site.ground(x, z) < SEA - 0.6) return z; return -300; };
  for (let x = 172; x <= 360; x += low ? 94 : 62) { const z0 = shore(x) + 4, len = 118 - Math.abs(x - 266) * 0.35; pier(st, x, z0, len, low, -1); for (const s of [-1, 1]) for (let d = 9; d < len - 3; d += rng.range(7.5, 10)) { if (rng.chance(0.12)) continue; const L = rng.range(1.1, 1.75); st.prop(rng.chance(0.66) ? `sloop${rng.int(0, 2)}` : `motor${rng.int(0, 1)}`, x + s * (2 + L * 6), SEA, z0 - d, (s * Math.PI) / 2, L, L, L, rng.range(0.92, 1.06)); } }
  for (const [x, z, yaw, L] of [[214, -470, 0.5, 44], [330, -500, -0.7, 56], [30, -545, 1.9, 50], [-330, -330, 0.3, 46]] as const) { const g = st.cellAt(x, z); g.frame(x, SEA, z, yaw); superyacht(g, L, low); }
}

/** rows of parasols wherever the shelf under the road is sand */
function beaches(st: Stage, sea: Edge, low: boolean) {
  const { track, site } = st, rng = site.rng;
  const row = (a: number, b: number, kinds: string[], hut: string) => {
    for (let s = a, k = 0; s < b; s += low ? 8.4 : 4.4, k++) {
      const i = track.idx(s), yaw = sea.yaw(i); let first = true;
      for (let o = 8, r = 0; o < 74 && r < (low ? 2 : 5); o += 1) {
        const x = sea.x[i] + sea.ox[i] * o + rng.range(-0.5, 0.5), z = sea.z[i] + sea.oz[i] * o + rng.range(-0.5, 0.5), y = site.ground(x, z); if (y > SEA + 1.75 || y < SEA + 0.35 || !site.free(x, z, 1, Occ.Road | Occ.Verge | Occ.Built)) continue;
        if (first) { first = false; if (k % 4 === 0) { st.prop(hut, x, y, z, yaw + Math.PI, 1, 1, 1, rng.range(0.92, 1.06)); site.claim(x, z, 1.6); } o += 3.6; continue; }
        if (rng.chance(0.12)) { o += 4; r++; continue; } st.prop(kinds[(r + Math.floor(k / 9)) % kinds.length], x, y, z, yaw + rng.range(-0.3, 0.3), 1, 1, 1, rng.range(0.92, 1.08)); r++; o += 4;
      }
    }
  };
  row(3062, 3292, ['shade1', 'shade3', 'shade1'], 'hut1'); row(4590, 4866, ['shade0', 'shade2', 'shade0', 'shade3'], 'hut0'); row(2290, 2430, ['shade2', 'shade3'], 'hut1');
  // swimmers' line of buoys and a few small boats off each beach
  for (const [a, b, off] of [[3066, 3290, 78], [4600, 4860, 104]] as const) for (let s = a; s < b; s += 13) { const i = track.idx(s), x = sea.x[i] + sea.ox[i] * off, z = sea.z[i] + sea.oz[i] * off; if (site.ground(x, z) < SEA - 1) st.prop('buoy', x, SEA, z, s); if (Math.round(s) % 3 === 0) st.prop(`gozzo${Math.round(s) % 2}`, x + sea.ox[i] * 14, SEA, z + sea.oz[i] * 14, s, 1, 1, 1); }
}

/** 포구: wooden boats on the slip and on their moorings, short jetties, nets on racks */
function fishing(st: Stage, sea: Edge, low: boolean) {
  const { track, site } = st, rng = site.rng;
  for (let s = 4130; s < 4330; s += low ? 9 : 4.6) { const i = track.idx(s); for (const [lo, hi, p] of [[0.2, 1.1, 0.5], [-3.4, -1.6, 0.7], [-7, -5, 0.35]] as const) for (let o = 10; o < 110; o += 2) { const x = sea.x[i] + sea.ox[i] * o, z = sea.z[i] + sea.oz[i] * o, y = site.ground(x, z) - SEA; if (y < lo || y > hi) continue; if (rng.chance(p)) st.prop(`gozzo${rng.int(0, 2)}`, x, SEA + Math.max(0, y + 0.15), z, y > 0 ? sea.yaw(i) + rng.range(-0.3, 0.3) : rng.range(0, 6), 1.1, 1.1, 1.1, rng.range(0.9, 1.1)); break; } }
  for (const s of [4160, 4205, 4252]) { const i = track.idx(s), yaw = sea.yaw(i) + Math.PI, o0 = 34, x = sea.x[i] + sea.ox[i] * o0, z = sea.z[i] + sea.oz[i] * o0, g = st.cellAt(x, z); g.frame(x, SEA, z, yaw); g.paint('#8f7355', 0.92, 0, 0, 1).ao(0.7, 1); g.box(0, 0.9, 20, 2.4, 0.25, 44, Face.All); g.paint('#5f4d3a', 0.95); for (let q = 0; q < 42; q += 7) for (const e of [-1, 1]) g.box(e * 1.1, -3, q, 0.24, 4.6, 0.24, Face.Sides); }
}

/** sea stacks off the eastern cliffs, boulders at the foot of every shore */
function stacks(st: Stage, sea: Edge, low: boolean, P: PlantSet) {
  const { track, site } = st, rng = site.rng;
  for (const [x, z, r, h] of [[1010, -150, 20, 52], [1066, -214, 30, 86], [1112, -176, 13, 34], [1010, -340, 17, 44], [948, -520, 20, 52], [986, -556, 11, 26], [-968, -560, 14, 30], [-1010, -120, 18, 41], [-1052, -152, 10, 22], [902, 118, 9, 17], [-120, -520, 7, 12]] as const) stack(st, P.kinds.scrub, x, z, r, h, low);
  for (let s = 0; s < track.length; s += low ? 16 : 6) {
    if (s < 760 || s > 4870) continue; const i = track.idx(s); let o = 10; while (o < 90 && site.ground(sea.x[i] + sea.ox[i] * o, sea.z[i] + sea.oz[i] * o) > SEA - 0.3) o += 1.5; if (o >= 90) continue;
    const beach = (s > 3050 && s < 3300) || s > 4585 || (s > 2280 && s < 2440) || (s > 4130 && s < 4330); for (let k = 0; k < (beach ? (rng.chance(0.06) ? 1 : 0) : low ? 1 : 2); k++) { const q = o + rng.range(-7, 5), x = sea.x[i] + sea.ox[i] * q + rng.range(-3, 3), z = sea.z[i] + sea.oz[i] * q + rng.range(-3, 3); if (!site.free(x, z, 1.5, Occ.Road | Occ.Verge)) continue; const R = rng.range(1, 3.6); st.prop(`boulder${k}`, x, site.ground(x, z) - 0.5, z, rng.range(0, 6), R, R * rng.range(0.7, 1.2), R, rng.range(0.85, 1.12)); }
  }
}
function stack(st: Stage, green: PlantKind, x: number, z: number, r: number, h: number, low: boolean) {
  const g = st.cellAt(x, z), seg = low ? 9 : 17, rings = low ? 6 : 11, P: V3[][] = [], n = (a: number, t: number, f: number, q: number) => noise2(Math.sin(a) * f + x, Math.cos(a) * f + t * 1.6 + z, q);
  // limestone splits upright: deep clefts that run from the crest to the water, a waist worn thin by the waves, macchia wherever it finds a ledge
  for (let j = 0; j <= rings; j++) { const t = j / rings, row: V3[] = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.2832, crest = h * (0.62 + 0.66 * n(a, 0, 1.0, 5)), k = r * (j === 1 ? 0.9 : 1.15 - 0.62 * t - 0.2 * t ** 4) * (0.5 + 0.62 * n(a, 0, 2.1, 7) + 0.34 * n(a, t * 4.5, 4.2, 9) + 0.2 * n(a, t * 9, 9, 3)); row.push([x + Math.sin(a) * k + t * r * 0.22, j ? crest * t : -5, z + Math.cos(a) * k * 0.85]); } P.push(row); }
  const m: V3 = [0, 0, 0]; for (const p of P[rings]) for (let q = 0; q < 3; q++) m[q] += p[q] / seg; m[1] += r * 0.22; P.push(P[rings].map((p, i) => [p[0] + (m[0] - p[0]) * 0.55, p[1] + (m[1] - p[1]) * (0.5 + 0.5 * n(i, 0, 2, 3)), p[2] + (m[2] - p[2]) * 0.55])); P.push(P[rings].map(() => [...m] as V3));
  const id = (j: number, i: number) => P[j][(i + seg) % seg], base = g.nv, w = g.white; g.frame(0, SEA, 0);
  for (let j = 0; j < P.length; j++) for (let i = 0; i <= seg; i++) {
    const p = id(j, i), a = id(j, i + 1), b = id(j, i - 1), c = id(Math.min(P.length - 1, j + 1), i), d = id(Math.max(0, j - 1), i), ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (j >= rings) { nx *= 0.4; nz *= 0.4; ny = Math.abs(ny) + 1; }
    const t = j / rings, e = n((i / seg) * 6.2832, t * 4, 4, 4), up = ny / (Math.hypot(nx, ny, nz) || 1); g.paint(j < 1 ? '#5a544a' : (j > rings || t > 0.55) && (up > 0.55 || e > 0.74) ? '#5f6a3a' : n((i / seg) * 6.2832, 0, 5.5, 13) * 0.7 + e * 0.3 > 0.52 ? '#c9c2b4' : n((i / seg) * 6.2832, 0, 5.5, 13) * 0.7 + e * 0.3 > 0.34 ? '#a8a195' : '#7d776d', 0.95, 0, 0, 1); const hollow = Math.hypot(p[0] - (a[0] + b[0]) / 2, p[2] - (a[2] + b[2]) / 2) * Math.sign((p[0] - x) * ((a[0] + b[0]) / 2 - p[0]) + (p[2] - z) * ((a[2] + b[2]) / 2 - p[2])); // the clefts lie in shade
    g.vert(...p, nx, ny, nz, w.u0, w.v0, Math.max(0.42, Math.min(1.12, 0.94 - (hollow / r) * 2.6)) * (j % 3 === 1 ? 0.86 : 1));
  }
  if (r > 15) for (let k = 0; k < 5; k++) { const a = k * 1.3 + x, p = SEA + m[1] - r * 0.12; st.plant(green, m[0] + Math.sin(a) * r * 0.2, p, m[2] + Math.cos(a) * r * 0.2, 2.2, a, [0.8, 0.85, 0.7]); }
  for (let j = 0; j + 1 < P.length; j++) for (let i = 0; i < seg; i++) { const q = base + j * (seg + 1) + i, u = q + seg + 1; g.tri(q, q + 1, u + 1); g.tri(q, u + 1, u); }
}

/** sails on open water, a ferry across the northern bay and motorboats that draw their wakes */
function traffic(st: Stage, low: boolean) {
  const { site, track } = st, rng = site.rng, b = track.bounds; let n = 0;
  for (let k = 0; k < 900 && n < (low ? 34 : 88); k++) {
    // most of them where the road can see them over its wall: a good way out, in loose company
    const open = k % 4, x = open === 0 ? rng.range(b.maxX + 210, b.maxX + 900) : open === 1 ? rng.range(b.minX - 950, b.minX - 190) : rng.range(b.minX - 430, b.maxX + 430), z = open < 2 ? rng.range(-560, b.maxZ + 240) : open === 2 ? rng.range(-850, -520) : rng.range(b.maxZ + 290, b.maxZ + 900); if (site.ground(x, z) > SEA - 6 || (z > 380 && z < 575 && x > -430 && x < 660)) continue; n++;
    const S = rng.range(1.1, 2.4), wind = rng.chance(0.7) ? 0.6 : -2.3; st.prop(rng.chance(0.86) ? 'sail0' : 'sail1', x, SEA, z, wind + rng.range(-0.35, 0.35), S, S, S);
  }
  for (const [x, z, yaw, L] of [[1010, 60, 0.3, 62], [-1040, 90, 2.7, 58], [980, -400, 1.2, 48], [780, 520, 1.4, 66], [-700, 480, -1.3, 54]] as const) { const g = st.cellAt(x, z); g.frame(x, SEA, z, yaw); superyacht(g, L, low); }
  const g = st.geo(900); g.frame(0, 0, 0); ferry(g, st); const f = st.part(g, 2600);
  const boats = (low ? [] : [[-330, -470, 96, 60, 0.115, 0], [975, -200, 70, 210, 0.075, 2], [520, 455, 0, 0, 0, 0]].slice(0, 2)).map(([x, z, rx, rz, w, p]) => { const h = st.geo(300); h.frame(0, 0, 0); yacht(h, 0, 0, 0, 9, '#ffffff', false, '#e4572e', true); wake(h, 30, 3.2); const m = st.part(h, 1500); return { m, x, z, rx, rz, w, p }; });
  const place = (m: typeof f, x: number, z: number, dx: number, dz: number) => { m.position.set(x, SEA, z); m.rotation.y = Math.atan2(dx, dz); m.updateMatrix(); m.updateMatrixWorld(true); };
  f.matrixAutoUpdate = false; for (const q of boats) q.m.matrixAutoUpdate = false;
  st.ticks.push((t) => {
    const u = (t * 0.0042) % 2, fwd = u < 1; place(f, -760 + (fwd ? u : 2 - u) * 1560, -548 + 22 * Math.sin(u * 6.283), fwd ? 1 : -1, 0);
    for (let i = 0; i < boats.length; i++) { const q = boats[i], a = t * q.w + q.p; place(q.m, q.x + Math.cos(a) * q.rx, q.z + Math.sin(a) * q.rz, -Math.sin(a) * q.rx, Math.cos(a) * q.rz); }
  });
}
function wake(g: Geo, len: number, w: number) { g.paint('#e9f3f2', 0.6, 0, 0.12, 0.6).ao(1, 1); for (const s of [-1, 1]) { const a: V3 = [0, 0.12, 2], b: V3 = [s * w, 0.1, -len], c: V3 = [s * w * 0.45, 0.1, -len * 0.92]; if (s > 0) g.tri3(...a, ...b, ...c); else g.tri3(...a, ...c, ...b); } g.tri3(0, 0.14, -2, 0.9, 0.1, -len * 0.5, -0.9, 0.1, -len * 0.5); }
function ferry(g: Geo, st: Stage) {
  const L = 64, B = 13, t = st.atlas.get('ship'); g.paint('#1f4f78', 0.4, 0.05, 0, 0.3).ao(0.8, 1); hull(g, L, B, 5, -0.8);
  for (let k = 0; k < 2; k++) { const y = 5 + k * 6, l = L * (0.8 - k * 0.2), z = -L * 0.05; g.paint('#ffffff', 0.45, 0, 0, 0.2).ao(0.95, 1); g.box(0, y, z, B - 1.4 - k * 2, 6, l, Face.L | Face.R, t); g.box(0, y, z, B - 1.4 - k * 2, 6, l, Face.F | Face.B | Face.T); } g.paint('#e2572b', 0.5); g.box(0, 17, -L * 0.18, 3.6, 5.5, 6); g.paint('#ffffff', 0.5); g.box(0, 19, -L * 0.18, 3.7, 1.4, 6.1); wake(g, 110, 9);
}
/** pointed hull with a flat stern; bow +Z */
function hull(g: Geo, L: number, B: number, F: number, y0: number) {
  const h = L / 2, q = [[-B / 2, -h], [-B / 2, h * 0.3], [-B * 0.32, h * 0.72], [0, h * 1.02]];
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) { const [ax, az] = q[i], [bx, bz] = q[i + 1], a = F + i * 0.12 * F, c = F + (i + 1) * 0.12 * F; if (s > 0) g.quad(ax * 0.8, y0, az, bx * 0.7, y0, bz * 0.93, bx, c, bz, ax, a, az); else g.quad(-bx * 0.7, y0, bz * 0.93, -ax * 0.8, y0, az, -ax, a, az, -bx, c, bz); }
  g.quad(B * 0.4, y0, -h, -B * 0.4, y0, -h, -B / 2, F, -h, B / 2, F, -h); for (let i = 0; i < 3; i++) { const [ax, az] = q[i], [bx, bz] = q[i + 1], a = F + i * 0.12 * F - 0.05, c = F + (i + 1) * 0.12 * F - 0.05; g.quad(ax, a, az, bx, c, bz, -bx, c, bz, -ax, a, az); }
}

function gozzo(g: Geo, a: string, b: string) {
  g.buoy = 0.6; g.paint(a, 0.6, 0, 0, 0.6).ao(0.7, 1); const P = [[0, -2.7], [-0.85, -1.4], [-1, 0], [-0.8, 1.5], [0, 2.9]];
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) { const [ax, az] = P[i], [bx, bz] = P[i + 1], u = i === 0 ? 1 : 0.75, w = i === 3 ? 1 : 0.75; if (s > 0) g.quad(ax * 0.6, -0.25, az * 0.92, bx * 0.6, -0.25, bz * 0.92, bx, w, bz, ax, u, az); else g.quad(-bx * 0.6, -0.25, bz * 0.92, -ax * 0.6, -0.25, az * 0.92, -ax, u, az, -bx, w, bz); }
  g.paint(b, 0.7).ao(1, 1); for (let i = 0; i < 4; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1]; g.quad(ax * 0.96, 0.66, az, bx * 0.96, 0.66, bz, -bx * 0.96, 0.66, bz, -ax * 0.96, 0.66, az); } g.paint(a, 0.7); g.box(0, 0.66, -0.7, 0.9, 0.85, 1.1); g.buoy = 0;
}
function parasol(g: Geo, a: string, b: string, low: boolean) {
  g.paint('#f2efe8', 0.7).ao(1, 1); g.box(0, 0, 0, 0.06, 2.4, 0.06, Face.Sides); const n = low ? 4 : 8; for (let i = 0; i < n; i++) { const p = (i / n) * 6.283, q = ((i + 1) / n) * 6.283; g.paint(i % 2 ? a : b, 0.85, 0, 0.04, 0.1); g.tri3(Math.sin(p) * 1.75, 2.05, Math.cos(p) * 1.75, Math.sin(q) * 1.75, 2.05, Math.cos(q) * 1.75, 0, 2.7, 0); if (!low) g.tri3(Math.sin(q) * 1.75, 2.04, Math.cos(q) * 1.75, Math.sin(p) * 1.75, 2.04, Math.cos(p) * 1.75, 0, 2.6, 0); }
  for (const k of [-1, 1]) { g.paint(k > 0 ? a : '#fbf8f0', 0.8); g.box(k * 0.95, 0.24, 0.2, 0.62, 0.1, 1.3, Face.NoBottom); g.quad(k * 0.95 - 0.31, 0.34, -0.45, k * 0.95 + 0.31, 0.34, -0.45, k * 0.95 + 0.31, 0.85, -0.95, k * 0.95 - 0.31, 0.85, -0.95); }
}
export function yacht(g: Geo, x: number, z: number, yaw: number, L: number, hullHex: string, sail: boolean, trim: string, low: boolean, up = false, cloth = '#fffaf0') {
  g.sub(x, 0, z, yaw, () => {
    const B = L * 0.27, F = L * 0.11 + 0.35, h = L / 2; g.buoy = 0.55; g.paint(hullHex, 0.25, 0.05, 0, 0.15).ao(0.8, 1);
    const q = [[-B / 2, -h], [-B / 2, h * 0.15], [-B * 0.3, h * 0.62], [0, h]], n = q.length;
    for (let i = 0; i + 1 < n; i++) for (const s of [1, -1]) { const [ax, az] = q[i], [bx, bz] = q[i + 1], y0 = -0.3, a = F + (i / n) * 0.3, b2 = F + ((i + 1) / n) * 0.3, k = 0.72; if (s > 0) g.quad(ax * k, y0, az, bx * k, y0, bz * 0.94, bx, b2, bz, ax, a, az); else g.quad(-bx * k, y0, bz * 0.94, -ax * k, y0, az, -ax, a, az, -bx, b2, bz); }
    g.quad((B / 2) * 0.72, -0.3, -h, (-B / 2) * 0.72, -0.3, -h, -B / 2, F, -h, B / 2, F, -h);
    g.paint('#d8b98a', 0.75, 0, 0, 0.6).ao(1, 1); for (let i = 0; i + 1 < n; i++) { const [ax, az] = q[i], [bx, bz] = q[i + 1], a = F - 0.04 + (i / n) * 0.3, c = F - 0.04 + ((i + 1) / n) * 0.3; g.quad(ax, a, az, bx, c, bz, -bx, c, bz, -ax, a, az); }
    g.paint('#ffffff', 0.35).ao(0.95, 1); g.box(0, F, -h * 0.05, B * 0.58, L * 0.055 + 0.25, L * 0.36); g.paint('#13212b', 0.08, 0.4); g.box(0, F + 0.22, -h * 0.05, B * 0.6, L * 0.028, L * 0.3, Face.Sides);
    if (!sail) { g.paint('#ffffff', 0.35); g.box(0, F + L * 0.055 + 0.25, -h * 0.18, B * 0.5, 0.95, L * 0.2); g.paint('#13212b', 0.08, 0.4); g.box(0, F + L * 0.055 + 0.5, -h * 0.17, B * 0.52, 0.45, L * 0.2, Face.F | Face.L | Face.R); g.paint(trim, 0.8); g.box(0, F + L * 0.055 + 1.2, -h * 0.3, B * 0.56, 0.1, L * 0.3, Face.NoBottom); }
    else {
      const M = L * 1.25; g.paint('#eef1f3', 0.4, 0.2); g.cyl(0, F, h * 0.14, 0.15, 0.1, M, low ? 3 : 5, false); g.paint(trim, 0.85); if (!up) { g.box(0, F + 1.45, -h * 0.32, 0.32, 0.34, h * 0.86, Face.NoBottom); }
      if (up) { g.paint(cloth, 0.8, 0, 0.12, 0.1).ao(1, 1); const T = F + M * 0.97, z0 = h * 0.1; for (const f of [1, -1]) { const X = 0.02 * f, bel = L * 0.05; const t3 = (a: number[], b: number[], c: number[]) => (f > 0 ? g.tri3(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]) : g.tri3(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2])); t3([X, F + 1.7, z0], [X, T, z0], [X + bel, F + 1.7, -h * 0.76]); t3([X, F + 0.7, h * 0.96], [X, T * 0.9, z0 + 0.3], [X + bel, F + 0.9, h * 0.05]); } }
    }
    g.buoy = 0;
  });
}
export function superyacht(g: Geo, L: number, low: boolean) {
  const B = L * 0.19, F = 3.6; g.buoy = 0.18; g.paint('#1b3346', 0.2, 0.1, 0, 0.1).ao(0.8, 1); hull(g, L, B, F, -0.5);
  for (let k = 0; k < 3; k++) { const w = B * (0.84 - k * 0.13), l = L * (0.62 - k * 0.15), z = -L * (0.06 + k * 0.015), y = F + k * 2.7; g.paint('#ffffff', 0.3, 0.05, 0, 0.1); g.box(0, y, z, w, 2.5, l, Face.Sides); g.paint('#0f1c26', 0.06, 0.5, 0, 0); g.box(0, y + 0.95, z + 0.05, w + 0.06, 1.05, l * 0.94, Face.Sides); g.paint('#ffffff', 0.3); g.box(0, y + 2.45, z - 0.6, w + 0.7, 0.22, l + 1.6, Face.NoBottom); }
  g.paint('#ffffff', 0.35); g.beam(0, F + 8, -L * 0.1, 0, F + 13, -L * 0.14, 0.7, 1.2); if (!low) for (const k of [-1.4, 1.4]) g.dome(k, F + 8.2, -L * 0.05, 0.9, 1.3, 8, 3); g.buoy = 0;
}
