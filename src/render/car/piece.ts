/** One part of the garage out of the model of the car, in the shape its number has: the very triangles that are bolted on, without the car. */
import { bodyData } from './assets';
import { MONO_AT } from './shape';
import { ATLAS, SW } from './layout';
import { MORPH, type MeshData } from './mesh';

export type Piece = 'front' | 'rear' | 'susp';
const SLOT = { front: 2, rear: 3, susp: 5 } as const;
/** the front wing comes with the nose it hangs on, cut off here (m from the middle of the car); of the suspension it is the front left corner */
export const NOSE = 2.40;

export function bodyPiece(what: Piece, v: number): MeshData {
  const d = bodyData(0), shape = d.morph!.find((q) => q.slot === SLOT[what])!, { position: P, part: Q, index: I } = d, slot = SLOT[what], ids: number[] = [], at = new Map<number, number>(), idx: number[] = [];
  const own = (i: number) => Q[i * 4 + 2] + Q[i * 4 + 3] > 0 && Q[i * 4 + 1] === slot, flat = (a: number, b: number, c: number) => [0, 1, 2].every((k) => P[a * 3 + k] === P[b * 3 + k] && P[b * 3 + k] === P[c * 3 + k]);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2], mine = own(a);
    // the arms of the suspension only: its springs are drawn finer than the car has them (workshop/pieces.ts)
    const on = what === 'susp' ? mine && P[a * 3] > 0 && P[a * 3 + 2] > 0 && !flat(a, b, c) : mine || (what === 'front' && Math.min(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]) > NOSE);
    if (on) for (const i of [a, b, c]) { let j = at.get(i); if (j === undefined) { at.set(i, (j = ids.length)); ids.push(i); } idx.push(j); }
  }
  const n = ids.length, o: MeshData = { position: new Float32Array(n * 3), normal: new Int16Array(n * 4), uv: new Uint16Array(n * 4), mat: new Uint8Array(n * 4), part: new Uint8Array(n * 4), index: n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
  ids.forEach((i, j) => {
    o.position.set(P.subarray(i * 3, i * 3 + 3), j * 3); o.normal.set(d.normal.subarray(i * 4, i * 4 + 4), j * 4); o.uv.set(d.uv.subarray(i * 4, i * 4 + 4), j * 4); o.mat.set(d.mat.subarray(i * 4, i * 4 + 4), j * 4);
    const k = Q[i * 4 + 2] + 256 * Q[i * 4 + 3]; if (!k || !v || Q[i * 4 + 1] !== slot) return;
    // what the vertex shader does on the car (material.ts, SHAPE_VERT), done once
    const m = shape.data, e = ((k - 1) * shape.n + v - 1) * MORPH, s = Math.round(m[e + 7]); o.position.set(m.subarray(e, e + 3), j * 3); for (let c = 0; c < 3; c++) o.normal[j * 4 + c] = Math.round(m[e + 4 + c] * 32767); o.mat[j * 4 + 3] = Math.round(m[e + 3] * 255);
    if (s > 0) { const q = s - 1, w = q & 31, uv = [(SW.x + ((w % SW.cols) + .5) * SW.size) / ATLAS, (SW.y + (Math.floor(w / SW.cols) + .5) * SW.size) / ATLAS]; for (let c = 0; c < 4; c++) o.uv[j * 4 + c] = Math.round(uv[c & 1] * 65535); o.mat[j * 4] = Math.round((((q >> 5) & 31) / 31) * 255); o.mat[j * 4 + 1] = Math.round((((q >> 10) & 31) / 31) * 255); o.mat[j * 4 + 2] = q >> 15; }
  });
  return o;
}
/** outline of the nose where it is cut, left half from the top to the bottom */
export const noseCut = (): [number, number][] => Array.from({ length: 13 }, (_, i) => { const p = MONO_AT(NOSE + .03, i / 12); return [p[0], p[1]]; });
