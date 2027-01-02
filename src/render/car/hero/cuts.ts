/** Where the skins of the car go into one another. The panels of the close-up model end there, so that each can be taken off whole. */
import type { Loft, V3 } from '../mesh';
import { COVER, MONO, POD, floorEdge, floorY } from '../shape';

type P2 = [number, number];
const rings = new Map<Loft, Map<number, P2[]>>();
/** the section of a skin at z, closed towards the middle of the car */
function ring(l: Loft, z: number): P2[] {
  let m = rings.get(l); if (!m) rings.set(l, (m = new Map())); const k = Math.round(z * 1e4); let r = m.get(k); if (r) return r;
  r = Array.from({ length: l.segs * 12 + 1 }, (_, i): P2 => { const p = l.at(z, i / 12); return [p[0], p[1]]; }); r.push([-.01, r[r.length - 1][1]], [-.01, r[0][1]]); m.set(k, r); return r;
}
const within = (l: Loft, p: V3, z0: number, z1: number) => { if (p[2] > z1 || p[2] < z0) return false; const r = ring(l, p[2]); let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** survival cell, sidepod, cover, floor: is this place behind their skin? */
export const inMono = (p: V3) => within(MONO, p, -.13, 2.95), inPod = (p: V3) => within(POD, p, -1.45, .54), inCover = (p: V3) => within(COVER, p, -2, 0), inFloor = (p: V3) => p[1] < floorY(Math.max(-1.95, p[2])) + .004 && Math.abs(p[0]) < floorEdge(p[2]);
/** goes along t from a to b and stops where `in_` begins */
function stop(l: Loft, z: number, a: number, b: number, in_: (p: V3) => boolean): number {
  const n = Math.ceil(Math.abs(b - a) / .08); let lo = a; for (let i = 1; i <= n; i++) { const t = a + ((b - a) * i) / n; if (!in_(l.at(z, t))) { lo = t; continue; } let hi = t; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (in_(l.at(z, m))) hi = m; else lo = m; } return lo; } return b;
}
const keep = (f: (z: number) => number) => { const m = new Map<number, number>(); return (z: number) => { const k = Math.round(z * 1e5); let v = m.get(k); if (v === undefined) m.set(k, (v = f(z))); return v; }; };
/** how far round its section the cover is seen; from where to where the sidepod is */
export const coverEnd = keep((z) => stop(COVER, z, 1.2, COVER.segs, (p) => inPod(p) || inMono(p) || inFloor(p)));
export const podTop = keep((z) => stop(POD, z, 2, 0, (p) => inCover(p) || inMono(p)));
export const podLow = keep((z) => stop(POD, z, 4, POD.segs, (p) => inMono(p) || inFloor(p)));
