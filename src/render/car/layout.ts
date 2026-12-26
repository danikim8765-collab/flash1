/**
 * Livery atlas layout, in a 1024×1024 design space shared by the geometry (UVs) and the painters.
 * Every bodywork island is "unrolled": one axis is z in metres, the other metres along the section from the centre line.
 */
import type { UV } from './mesh';
export const ATLAS = 1024;

export interface Island { x: number; y: number; w: number; h: number; /** metric coordinate at left / right / top / bottom edge */ u0: number; u1: number; v0: number; v1: number }
const isl = (x: number, y: number, w: number, h: number, u0: number, u1: number, v0: number, v1: number): Island => ({ x, y, w, h, u0, u1, v0, v1 });

const mono: [number, number] = [2.98, -0.22], cover: [number, number] = [0.04, -2.02], pod: [number, number] = [0.74, -1.5];
const fin: [number, number] = [-1.12, -1.66], rwe: [number, number] = [-1.72, -2.42], fwe: [number, number] = [2.88, 2.34];
export const ISL = {
  // sides: seen from the left the nose points to the left edge, seen from the right to the right edge
  monoL: isl(4, 4, 800, 165, mono[0], mono[1], 0, 0.66), monoR: isl(4, 173, 800, 165, mono[1], mono[0], 0, 0.66),
  coverL: isl(4, 342, 472, 212, cover[0], cover[1], -0.3, 0.62), coverR: isl(4, 558, 472, 212, cover[1], cover[0], -0.3, 0.62),
  podL: isl(482, 342, 536, 212, pod[0], pod[1], 0, 0.92), podR: isl(482, 558, 536, 212, pod[1], pod[0], 0, 0.92),
  // number panel on the nose, one per driver: u = x (left +), v = z
  num0: isl(812, 4, 100, 165, -0.17, 0.17, 2.02, 2.58), num1: isl(916, 4, 100, 165, -0.17, 0.17, 2.02, 2.58),
  helmet0: isl(812, 173, 204, 80, -Math.PI, Math.PI, 1.6, -1.2), helmet1: isl(812, 257, 204, 80, -Math.PI, Math.PI, 1.6, -1.2),
  // front wing from above (reads from the front), rear wing front and back faces
  fwing: isl(4, 774, 456, 118, -0.97, 0.97, 2.4, 2.95),
  rwFront: isl(464, 774, 290, 100, -0.5, 0.5, 0, 0.46), rwBack: isl(464, 878, 290, 100, 0.5, -0.5, 0, 0.46),
  rwEndL: isl(758, 774, 126, 140, rwe[0], rwe[1], 0.98, 0.27), rwEndR: isl(890, 774, 126, 140, rwe[1], rwe[0], 0.98, 0.27),
  fwEndL: isl(4, 896, 130, 62, fwe[0], fwe[1], 0.32, 0.04), fwEndR: isl(138, 896, 130, 62, fwe[1], fwe[0], 0.32, 0.04),
  finL0: isl(758, 918, 126, 50, fin[0], fin[1], -0.27, 0), finL1: isl(890, 918, 126, 50, fin[0], fin[1], -0.27, 0),
  finR0: isl(758, 972, 126, 50, fin[1], fin[0], -0.27, 0), finR1: isl(890, 972, 126, 50, fin[1], fin[0], -0.27, 0),
  halo: isl(272, 896, 188, 62, 0, 1, 0, 1),
} as const;
export type IslandName = keyof typeof ISL;

export const uvIn = (i: Island, u: number, v: number): UV => {
  const a = Math.max(0, Math.min(1, (u - i.u0) / (i.u1 - i.u0))), b = Math.max(0, Math.min(1, (v - i.v0) / (i.v1 - i.v0)));
  return [(i.x + 0.5 + a * (i.w - 1)) / ATLAS, (i.y + 0.5 + b * (i.h - 1)) / ATLAS];
};

/** flat colours that are not part of a designed island */
export const SWATCHES = [
  'primary', 'secondary', 'accent', 'carbon', 'black', 'steel', 'titan', 'white', 'red', 'suit', 'glove', 'mirror', 'visor', 'interior', 'headrest', 'halo',
  'camA', 'camB', 'hot', 'belt', 'btn1', 'btn2', 'btn3', 'light', 'rubber', 'brass', 'mount', 'floor',
] as const;
export type Swatch = (typeof SWATCHES)[number];
export const SW = { x: 4, y: 964, size: 28, cols: 14 };
export const swatchXY = (s: Swatch): [number, number] => { const i = SWATCHES.indexOf(s); return [SW.x + (i % SW.cols) * SW.size, SW.y + Math.floor(i / SW.cols) * SW.size]; };
export const sw = (s: Swatch): UV => { const [x, y] = swatchXY(s); return [(x + SW.size / 2) / ATLAS, (y + SW.size / 2) / ATLAS]; };
