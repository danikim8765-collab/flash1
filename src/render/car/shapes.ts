/** The table of shapes: what every vertex of a piece one can buy looks like on each of the parts, for all models of the car at once. */
import { KIT_AT, KIT_BITS, SLOTS } from '../../data/parts';
import { MORPH, type MeshData } from './mesh';

const W = 512;
export interface ShapeTable { data: Float32Array; w: number; h: number; /** per slot: where its rows start, how many shapes it has */ piece: Int32Array<ArrayBuffer>; /** GLSL: the same as a constant */ glsl: string }
/**
 * Puts the shapes of these models into one texture, slot by slot. The vertices of the second model and the following are numbered on
 * from the ones before (in place, so a model can only be in one table).
 */
export function shapeTable(models: MeshData[]): ShapeTable {
  const slots = models[0].morph!.map(({ slot, n }) => ({ slot, n, parts: models.map((d) => d.morph!.find((q) => q.slot === slot)?.data ?? new Float32Array(0)) })), size = slots.reduce((s, q) => s + q.parts.reduce((t, d) => t + d.length, 0), 0);
  const h = Math.max(1, Math.ceil(size / 4 / W)), data = new Float32Array(W * h * 4), piece = new Int32Array(ROWS * 2); let at = 0;
  for (const { slot, n, parts } of slots) {
    piece[slot * 2] = at / MORPH; piece[slot * 2 + 1] = n; let before = 0;
    parts.forEach((d, l) => {
      data.set(d, at); at += d.length;
      const q = models[l].part; if (before) for (let i = 0; i < q.length; i += 4) { const k = q[i + 2] + 256 * q[i + 3]; if (k && q[i + 1] === slot) { q[i + 2] = (k + before) & 255; q[i + 3] = (k + before) >> 8; } }
      before += n ? d.length / MORPH / n : 0;
    });
    if (before > 65534) throw new Error(`car: ${before} vertices in slot ${slot}`);
  }
  return { data, w: W, h, piece, glsl: `\nconst ivec2 PIECE[${ROWS}] = ivec2[${ROWS}](${Array.from({ length: ROWS }, (_, i) => `ivec2(${piece[i * 2]}, ${piece[i * 2 + 1]})`).join(', ')});\n` };
}
/** rows of `PIECE`, one per slot and one for none */
export const ROWS = SLOTS.length + 1;
/** GLSL, needs `PIECE`: where the shape `v` of vertex `k` of a slot is in the texture */
export const SHAPE_AT = /* glsl */ `
ivec2 shapeAt(int slot, int k, int v){ int i = (PIECE[slot].x + (k - 1) * PIECE[slot].y + v - 1) * 2; return ivec2(i % ${W}, i / ${W}); }
`;
/** GLSL: number of the part in a slot (1 …) out of the number of a whole kit (data/parts.ts, kitCode) */
export const FITTED = /* glsl */ `
int kitPart(int kit, int slot){ ${SLOTS.map((s, i) => `if (slot == ${i + 1}) return (kit >> ${KIT_AT[s]}) & ${(1 << KIT_BITS[s]) - 1};`).join(' ')} return 0; }
`;
