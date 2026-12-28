import { mod } from '../../core/math';
import { type Edge, Pad, Wall } from './barriers';
import { placeStands, standing } from './crowd';
import { bigScreen } from './props';
import type { Stage } from './stage';
import { terrace } from './suzune';

/** footbridges: one frames the lighthouse at the end of the start straight, one the northern bay */
export const MAREA_BRIDGES = [520, 2706];

/** The outer side of the lap is the coast road: a knee-high stone wall instead of rails, no boards and no fence, so that nothing stands between the road and the sea. */
export function planShore(st: Stage, edges: Record<1 | -1, Edge>) {
  const { track, site } = st, e = edges[-1], bare = (e.bare = new Uint8Array(track.n));
  for (let i = 0; i < track.n; i++) if (!site.pitSide(i * track.ds, -1, 6)) { bare[i] = 1; e.kind[i] = Wall.Parapet; if (e.pad[i]) e.pad[i] = Pad.Wrap; }
}

/** People sit inland and look over the road at the water: roofed blocks where it is level, stone terraces like an old theatre where the hill comes down to the road. */
export function planMarea(st: Stage, edges: Record<1 | -1, Edge>, bridges: number[]) {
  const L = st.track.length, low = st.spec.tier === 'low', e = edges[1];
  placeStands(st, edges, 'coast', bridges, (put, near) => {
    for (let k = -8; k <= 4; k++) { const s = mod(k * 37 + 12, L); if (!near(s, 24)) put(s, 1, 35, k === -1 || k === 0 ? 20 : 17, k > -7 && k < 4, 5, 0.9); }
    for (const [s, w, rows, roof] of [[420, 31, 12, true], [454, 31, 12, true], [600, 31, 14, true], [634, 31, 14, true], [1010, 31, 12, false], [1330, 35, 13, true], [1367, 35, 13, true], [1716, 31, 12, false], [1750, 31, 12, false], [2190, 35, 13, true], [2227, 35, 13, true],
      [2480, 31, 10, false], [2944, 31, 11, true], [3190, 35, 13, true], [3227, 35, 13, true], [3460, 31, 10, false], [3690, 35, 13, true], [3727, 35, 13, true], [4052, 31, 11, false], [4330, 35, 12, true], [4367, 35, 12, true], [4700, 31, 12, false]] as const) put(s, 1, w, rows, roof, 4.5, 0.86);
  });
  const seat = ['#d8c49c', '#e3d5b6', '#cdb68c'];
  [[806, 880, 8], [1216, 1300, 9], [1440, 1500, 9], [1800, 1846, 8], [2116, 2170, 10], [2380, 2440, 8], [2752, 2800, 8], [3120, 3166, 8], [3560, 3600, 7], [3930, 4000, 10], [4130, 4250, 11], [4460, 4520, 9]].forEach(([a, b, rows], k) => terrace(st, e, a, b, 5, low ? Math.ceil(rows * 0.7) : rows, seat[k % 3], 0.74));
  if (!low) {
    // the promenade past the pits, and people sitting on the wall all along the shore
    for (const [a, b, d, deep] of [[345, 690, 0.8, 9], [1540, 1640, 0.5, 6], [1862, 1905, 0.8, 6], [2160, 2290, 0.2, 3], [2600, 2690, 0.6, 7], [3080, 3270, 0.15, 2.6], [3820, 3910, 0.7, 9], [4150, 4300, 0.25, 3], [4600, 4800, 0.2, 4]] as const) standing(st, edges[-1], a, b - a, 1.2, d, deep);
  }
  for (const [s, w] of [[250, 12], [700, 11], [1180, 11], [1690, 11], [2150, 11], [2900, 11], [3150, 11], [3640, 11], [4290, 11], [4640, 12]] as const) void (bigScreen(st, e, s, w, 6) || bigScreen(st, e, mod(s + 26, L), w, 8));
}
