import { describe, expect, it } from 'vitest';
import { STRIDE, buildSet } from '../src/film/build';
import { CIRCUITS, YARD } from '../src/track/circuits';
import { Track } from '../src/track/track';

/** the loading film builds a kilometre and a half of every circuit by itself: whole, small, and with the road where the road is */
describe('the set of the loading film', () => {
  it.each([...CIRCUITS, YARD])('$id', (def) => {
    const t = new Track(def);
    for (const low of [false, true]) {
      const q = buildSet(t, low), n = q.verts.byteLength / STRIDE, f = new Float32Array(q.verts.buffer.slice(q.verts.byteOffset, q.verts.byteOffset + q.verts.byteLength)); let worst = 0, bad = 0;
      for (let i = 0; i < q.index.length; i++) worst = Math.max(worst, q.index[i]); expect(worst).toBeLessThan(n); expect(q.index.length % 3).toBe(0); expect(q.flat).toBeGreaterThan(0); expect(q.flat).toBeLessThan(q.index.length);
      for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) if (!Number.isFinite(f[(i * STRIDE) / 4 + k])) bad++; expect(bad).toBe(0);
      // light enough to be drawn twice a frame while a race is being loaded
      expect(q.index.length / 3).toBeLessThan(low ? 60000 : 110000); expect(q.to - q.from).toBeGreaterThan(900);
    }
  });
});
