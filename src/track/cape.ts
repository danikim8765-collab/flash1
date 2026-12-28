import { clamp01, fbm2, lerp, noise2, smoothstep } from '../core/math';
import type { Track } from './track';

/**
 * The land of Punta Marea: a rocky cape in the Mediterranean. The lap follows its shore counter-clockwise, so whatever lies to the right of the
 * road is sea: harbour in the south, open water in the east, a bay with a town on its far shore in the north, coves between the fingers of land.
 * Only the ground behind the barriers is shaped here. The road, the run-off and the barriers do not know about it.
 */

/** along the lap: how far the land goes on behind the outer barrier before it falls to the sea, and how wide the shelf at its foot is (0 = cliff straight into the water) */
const SHORE: [s: number, reach: number, shelf: number][] = [
  [300, 14, 20], [640, 10, 20], [740, 6, 0], [1100, 3, 0], [1230, 3, 0], [1420, 3, 0], [1530, 5, 0], [1580, 13, 0], [1640, 5, 0], [1830, 3, 0], [1880, 14, 0], [1930, 3, 0], [2080, 3, 4], [2280, 3, 14], [2420, 3, 10],
  [2560, 4, 0], [2640, 14, 0], [2720, 4, 0], [2990, 3, 0], [3060, 4, 26], [3290, 4, 30], [3360, 4, 6], [3560, 3, 0], [3780, 4, 0], [3870, 34, 0], [3960, 4, 0], [4090, 3, 6], [4180, 5, 30], [4300, 4, 24], [4390, 3, 4], [4530, 3, 8], [4640, 5, 42], [4800, 8, 46],
];
/** hills inside the lap: x, z, radius, height */
const HILLS: [number, number, number, number][] = [[-120, 60, 330, 56], [250, 40, 210, 26], [600, -150, 220, 30], [-660, -110, 240, 34], [-60, -330, 130, 15], [-430, 110, 200, 20]];

export const CAPE = {
  /** height of the sea: close under the start straight, so that the water shows over the wall of the shore road */
  sea: 3,
  /** the quay behind the pits and along the start straight */
  quay: (x: number) => lerp(392, 356, smoothstep(250, 330, x)),
  /** the far shore of the northern bay */
  north: (x: number) => -688 - 30 * noise2(x / 190, 3, 5) - 18 * noise2(x / 67, 8, 5) - 205 * smoothstep(430, 760, x) - 120 * smoothstep(-520, -760, x),
  /** how far the drawn land reaches beyond the northernmost point of the lap */
  beyond: 640,
  lighthouse: [806, 322] as const,
  /** the outcrop with the chapel at the north-western corner */
  chapel: [-905, -395] as const,
};

function shoreAt(s: number, L: number): [number, number] {
  const n = SHORE.length; let k = n - 1; for (let i = 0; i < n; i++) if (SHORE[i][0] <= s) k = i;
  const a = SHORE[s < SHORE[0][0] ? n - 1 : k], b = SHORE[s < SHORE[0][0] ? 0 : (k + 1) % n], span = (b[0] - a[0] + L) % L || L, t = smoothstep(0, 1, ((s - a[0] + L) % L) / span);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}
const blob = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)); return Math.hypot(x - ax - dx * t, z - az - dz * t); };

export function capeLand(t: Track, x0: number, z0: number, cell: number, w: number, h: number): Float32Array {
  const height = new Float32Array(w * h), step = 5, L = t.length, px: number[] = [], pz: number[] = [];
  for (let i = 0; i < t.n; i += 6) { px.push(t.x[i]); pz.push(t.z[i]); }
  const inside = (x: number, z: number) => { let c = false; for (let i = 0, j = px.length - 1; i < px.length; j = i++) if (pz[i] > z !== pz[j] > z && x < ((px[j] - px[i]) * (z - pz[i])) / (pz[j] - pz[i]) + px[i]) c = !c; return c; };
  for (let iz = 0; iz < h; iz++) for (let ix = 0; ix < w; ix++) {
    const x = x0 + ix * cell, z = z0 + iz * cell;
    let sw = 0, sy = 0, best = 1e18, bi = 0;
    for (let i = 0; i < t.n; i += step) { const dx = t.x[i] - x, dz = t.z[i] - z, q = dx * dx + dz * dz; if (q < best) { best = q; bi = i; } const wt = 1 / (q * q + 40); sw += wt; sy += wt * t.y[i]; }
    const lat = (x - t.x[bi]) * t.lx[bi] + (z - t.z[bi]) * t.lz[bi], dist = Math.sqrt(best), wall = lat > 0 ? t.wallL[bi] : t.wallR[bi], out = Math.max(0, dist - wall - 1), road = sy / sw - CAPE.sea, rough = fbm2(x / 210, z / 210, 4, 7);
    let y: number; // above the sea
    if (inside(x, z) || (out <= 0 && lat > 0)) {
      y = road; const up = smoothstep(6, 120, out);
      let hill = 0; for (const [cx, cz, r, a] of HILLS) { const q = 1 - smoothstep(0.1, 1, Math.hypot(x - cx, z - cz) / r); hill = Math.max(hill, a * q) + Math.min(hill, a * q) * 0.35; }
      y += up * (hill + 4 + rough * 12);
    } else {
      const s = bi * t.ds; let [reach, shelf] = shoreAt(s, L), top = road;
      if (z > 296 && x > -620 && x < 640) { reach = CAPE.quay(x) - 320 - 18; shelf = 0; top = lerp(road, 0.9, smoothstep(2, 16, out)); }
      reach += 5 * noise2(x / 34, z / 34, 9) * (shelf > 0 || reach < 5 ? 0.4 : 1);
      const drop = lerp(13, 22, clamp01(road / 16)), low = shelf > 0 ? Math.min(0.9, road - 0.4) : -3, a = out - reach;
      y = lerp(top, low, smoothstep(0, drop, a));
      if (shelf > 0) y = lerp(y, -3, smoothstep(shelf * 0.55, shelf + 14, a - drop));
      y -= 11 * smoothstep(0, 130, a - drop - shelf);
      // the rock the lighthouse stands on, and the one with the chapel
      const l = blob(x, z, 700, 306, CAPE.lighthouse[0], CAPE.lighthouse[1]) + 7 * rough; y = Math.max(y, lerp(5.2 + 2.5 * smoothstep(740, 800, x), -9, smoothstep(17, 46, l)));
      const c = blob(x, z, -880, -350, CAPE.chapel[0], CAPE.chapel[1]) + 7 * rough; y = Math.max(y, lerp(15, -9, smoothstep(24, 52, c)));
      // the far shore: a mountain that comes straight down to the bay
      const d = CAPE.north(x) - z, ends = smoothstep(1130, 860, x) * smoothstep(-1120, -880, x);
      if (d > -60) {
        const gully = noise2(x / 120, 1, 6), m = 118 * smoothstep(0, 1, d / (300 + 50 * gully)) + 34 * smoothstep(40, 200, d) * rough + 9 * noise2(x / 60, z / 60, 4) * smoothstep(20, 90, d);
        y = Math.max(y, lerp(-9, lerp(2.4, 3.2, clamp01(d / 14)) + m, smoothstep(-34, 0, d) * ends));
      }
    }
    height[iz * w + ix] = CAPE.sea + y - (out <= 0 ? 0.35 + cell * 1.2 * Math.abs(t.slope[bi]) * 0.5 : lerp(0.35, 0, smoothstep(0, 20, out)));
  }
  return height;
}
