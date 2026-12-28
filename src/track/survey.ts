import { mod } from '../core/math';
import { INTERLAGOS_DATA } from './interlagos.data';
import { INTERLAGOS_LINE } from './interlagos.line';
import { INTERLAGOS_PLAN } from './interlagos';
import { SPA_DATA } from './spa.data';
import { SPA_LINE } from './spa.line';
import { SPA_PLAN } from './spa';
import { SILVERSTONE_DATA } from './silverstone.data';
import { SILVERSTONE_LINE } from './silverstone.line';
import { SILVERSTONE_PLAN } from './silverstone';

import { MONZA_DATA } from './monza.data';
import { MONZA_LINE } from './monza.line';
import { MONZA_PLAN } from './monza';

import { SUZUKA_DATA } from './suzuka.data';
import { SUZUKA_LINE } from './suzuka.line';
import { SUZUKA_PLAN } from './suzuka';

/** A circuit that was measured instead of drawn: heights, widths, run-off, barriers and the land around it come from a survey of the real place. */
export type SurveyId = 'spa' | 'silverstone' | 'monza' | 'suzuka' | 'interlagos';

/** What the survey does not know, set by hand. All positions in metres from the start line */
export interface SurveyPlan {
  corners: { name: string; s0: number; apex: number; s1: number; dir: 1 | -1 }[];
  /** [side, from, to, width, how much further than usual a car may sit over it] */
  kerbs: [1 | -1, number, number, number, number?][];
  /** Inside edges with an immediate penalty beyond the kerb [side, from, to]. */
  cuts?: [side: 1 | -1, from: number, to: number, beyond?: number][];
  /** painted run-off: [side, from, to] */
  paint: [1 | -1, number, number][];
  /** a service road between the grass and the barrier: [side, from, to, width] */
  lanes?: [1 | -1, number, number, number][];
  /** [detection, start, end] */
  drs: [number, number, number][];
  /** where the three timed parts of a lap begin */
  sectors: [number, number, number];
}

export interface Survey {
  id: SurveyId;
  /** changes with the measurements (the outlines in the menu are made from them) */
  stamp: string;
  plan: SurveyPlan;
  length: number;
  /** centre line and heights at n points, one after the other every length/n metres */
  n: number;
  x: Float64Array; y: Float64Array; z: Float64Array;
  hw: Float64Array;
  /** cross slope, + = the left side is higher */
  cross: Float64Array;
  /** per side [left, right]: barrier beyond the white line, tarmac beyond the white line, what comes after it (0 tarmac, 1 grass, 2 gravel) */
  wall: Float64Array[]; apron: Float64Array[]; run: Float64Array[];
  /** per side: how far past the white line the lawn before a gravel bed reaches, 0 = none */
  strip: Float64Array[] | null;
  /** where the lap runs over itself: metres from the start line of the road below and of the one above it, and the bridge between its abutments */
  over: { below: number; above: number; from: number; to: number } | null;
  /** ground beside the road: height above the plane of the road at `offs` metres past the white line, n rows of offs.length, per side */
  offs: readonly number[]; side: Float64Array[];
  /** the quickest line for this game's car, offset to the left every 2 m (tools/spa/line.ts) */
  line: Float64Array;
  /** pit lane: |d| of its middle (0 = not here), |d| of the wall between it and the road */
  pitD: Float64Array; pitWall: Float64Array;
  /** the pit exit cuts inside the hairpin: nodes where the lane leaves the first leg and joins the second */
  loop: readonly [number, number];
  exit: { x: Float64Array; z: Float64Array };
  /** a pit entry that is a road of its own for a while: the nodes of the lap between which it runs, and its middle in the world, even steps */
  entry: { a: number; b: number; x: Float64Array; y: Float64Array; z: Float64Array } | null;
  pit: { s0: number; s1: number; s2: number; s3: number; box0: number; box1: number; wall0: number; wall1: number; laneD: number; boxD: number; garageD: number; wallD: number };
  land: { x0: number; z0: number; cell: number; w: number; h: number; y: Float64Array };
  /** the same in a fine mesh round the crossing */
  patch: { x0: number; z0: number; cell: number; w: number; h: number; y: Float64Array } | null;
  /** height of the woods, 5 m a step, 0 = open; `rows` = the same for single trees between the woods */
  wood: { x0: number; z0: number; cell: number; w: number; h: number; tall: Uint8Array; spruce: Uint8Array; rows: Uint8Array | null };
  /** still water: outlines like the car parks' */
  ponds?: readonly (readonly number[])[];
  /** on the grid of the woods: 0 green, 1-2 worn, 3-4 mostly bare, 5-6 bare; even = sand-coloured, odd = grey */
  cover: Uint8Array;
  /** car parks and paddocks: outlines x z x z … in decimetres */
  lots: readonly (readonly number[])[];
  /** fields people park on: cars, but no hard ground */
  meadows?: readonly (readonly number[])[];
  /** skyline: rings of n points round cx,cz */
  far: { n: number; cx: number; cz: number; rings: { h: Float64Array; r: Float64Array }[] };
  /** [kind, height dm, ground dm, x z x z … dm] */
  buildings: readonly (readonly number[])[];
  /** [width dm, 1 = unpaved, x z x z … dm] */
  roads: readonly (readonly number[])[];
}

function bytes(s: string): Uint8Array {
  const T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', back = new Uint8Array(128); for (let i = 0; i < 64; i++) back[T.charCodeAt(i)] = i;
  let n = s.length; while (n && s[n - 1] === '=') n--;
  const out = new Uint8Array((n * 3) >> 2);
  for (let i = 0, o = 0, acc = 0, bits = 0; i < n; i++) { acc = ((acc << 6) | back[s.charCodeAt(i)]) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; } }
  return out;
}
/** whole numbers, written as differences (unless told otherwise) in 7-bit groups */
export function unpack(s: string, scale: number, delta = true): Float64Array {
  const b = bytes(s), out: number[] = []; let last = 0;
  for (let i = 0; i < b.length;) { let u = 0, m = 1, q: number; do { q = b[i++]; u += (q & 127) * m; m *= 128; } while (q & 128); const v = u % 2 ? -(u + 1) / 2 : u / 2; last = delta ? last + v : v; out.push(last / scale); }
  return Float64Array.from(out);
}

/** the way back, for the tools that write such data */
export function pack(a: ArrayLike<number>, scale: number): string {
  const T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', b: number[] = []; let last = 0, o = '';
  for (let i = 0; i < a.length; i++) { const v = Math.round(a[i] * scale), d = v - last; last = v; let u = d < 0 ? -2 * d - 1 : 2 * d; while (u > 127) { b.push((u & 127) | 128); u = Math.floor(u / 128); } b.push(u); }
  for (let i = 0; i < b.length; i += 3) { const v = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0); o += T[v >> 18] + T[(v >> 12) & 63] + (i + 1 < b.length ? T[(v >> 6) & 63] : '=') + (i + 2 < b.length ? T[v & 63] : '='); }
  return o;
}

const cache: Partial<Record<SurveyId, Survey>> = {};
export function surveyOf(id: SurveyId): Survey {
  const hit = cache[id]; if (hit) return hit;
  const [D, line, plan] = id === 'interlagos' ? [INTERLAGOS_DATA, INTERLAGOS_LINE, INTERLAGOS_PLAN] as const : id === 'silverstone' ? [SILVERSTONE_DATA, SILVERSTONE_LINE, SILVERSTONE_PLAN] as const : id === 'monza' ? [MONZA_DATA, MONZA_LINE, MONZA_PLAN] as const : id === 'suzuka' ? [SUZUKA_DATA, SUZUKA_LINE, SUZUKA_PLAN] as const : [SPA_DATA, SPA_LINE, SPA_PLAN] as const;
  const K = D.offs.length, n = D.n;
  const turn = (a: Float64Array) => { const o = new Float64Array(a.length); for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) o[i * K + k] = a[k * n + i]; return o; };
  const runs = (s: string) => { const a = new Uint8Array(D.wood.w * D.wood.h), rle = unpack(s, 1, false); for (let i = 0, o = 0; i < rle.length; i += 2) { a.fill(rle[i], o, o + rle[i + 1]); o += rle[i + 1]; } return a; };
  const wood = runs(D.wood.rle), spruce = wood.map((q) => q >> 3); wood.forEach((q, i) => { wood[i] = q & 7; });
  const fh = unpack(D.far.h, 1), fr = unpack(D.far.r, 0.1), rings = Array.from({ length: fh.length / D.far.n }, (_, q) => ({ h: fh.subarray(q * D.far.n, (q + 1) * D.far.n), r: fr.subarray(q * D.far.n, (q + 1) * D.far.n) }));
  return (cache[id] = {
    id, stamp: `${D.x.length} ${D.x.slice(4000, 4040)} ${line.slice(300, 340)}`, plan, length: D.length, n, x: unpack(D.x, 1000), y: unpack(D.y, 1000), z: unpack(D.z, 1000), hw: unpack(D.hw, 100), cross: unpack(D.cross, 2000),
    wall: [unpack(D.wallL, 10), unpack(D.wallR, 10)], apron: [unpack(D.apronL, 10), unpack(D.apronR, 10)], run: [unpack(D.runL, 1), unpack(D.runR, 1)],
    strip: 'stripL' in D ? [unpack(D.stripL, 10), unpack(D.stripR, 10)] : null, over: 'over' in D ? { below: D.over[0], above: D.over[1], from: D.over[2], to: D.over[3] } : null, patch: 'patch' in D ? { ...D.patch, y: unpack(D.patch.y, 20) } : null, ponds: 'ponds' in D ? D.ponds : undefined,
    line: unpack(line, 100), offs: D.offs, side: [turn(unpack(D.tabL, 20)), turn(unpack(D.tabR, 20))], pitD: unpack(D.pitD, 100), pitWall: unpack(D.pitWall, 100), loop: D.loop as unknown as [number, number], exit: { x: unpack(D.exit.x, 100), z: unpack(D.exit.z, 100) },
    entry: 'entry' in D ? { a: D.entry.a, b: D.entry.b, x: unpack(D.entry.x, 100), y: unpack(D.entry.y, 100), z: unpack(D.entry.z, 100) } : null,
    pit: D.pit, land: { ...D.land, y: unpack(D.land.y, 8) }, wood: { x0: D.wood.x0, z0: D.wood.z0, cell: D.wood.cell, w: D.wood.w, h: D.wood.h, tall: wood, spruce, rows: 'rows' in D.wood ? runs(D.wood.rows) : null }, cover: runs(D.wood.cover), lots: D.lots, meadows: 'meadows' in D ? D.meadows : undefined, far: { ...D.far, rings }, buildings: D.buildings, roads: D.roads,
  });
}

/** smooth closed curve through values that lie one step apart (C² spline): value at position u in steps */
export function loopSpline(v: Float64Array): (u: number) => number {
  const n = v.length, m = new Float64Array(n);
  for (let pass = 0; pass < 40; pass++) for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n; m[i] = (6 * (v[a] - 2 * v[i] + v[b]) - m[a] - m[b]) / 4; }
  return (u) => { const f = mod(u, n), i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f), s = 1 - t; return s * v[i] + t * v[j] + ((s * s * s - s) * m[i] + (t * t * t - t) * m[j]) / 6; };
}
/** straight lines between values one step apart */
export const loopLinear = (v: ArrayLike<number>, n: number, stride = 1, at = 0) => (u: number): number => { const f = mod(u, n), i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f); return v[i * stride + at] * (1 - t) + v[j * stride + at] * t; };
