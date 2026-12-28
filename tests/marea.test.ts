import { describe, expect, it } from 'vitest';
import { CAPE } from '../src/track/cape';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const t = new Track(circuitById('marea'));

describe('푼타 마레아 follows the shore', () => {
  it('has open water beyond the right-hand wall nearly all the way round', () => {
    let wet = 0, n = 0;
    for (let s = 0; s < t.length; s += 25) {
      const i = t.idx(s); n++;
      // the harbour front and the beaches are the widest strips of land
      for (let o = 5; o <= 110; o += 5) if (t.groundHeight(t.x[i] - t.lx[i] * (t.wallR[i] + o), t.z[i] - t.lz[i] * (t.wallR[i] + o)) < CAPE.sea - 0.3) { wet++; break; }
    }
    expect(wet / n).toBeGreaterThan(0.97);
  });
  it('keeps the road out of the sea and the land under the road', () => {
    for (let i = 0; i < t.n; i += 8) {
      expect(t.y[i]).toBeGreaterThan(CAPE.sea + 0.5);
      for (const f of [-1, -0.5, 0, 0.5, 1]) { const d = f * t.hw[i]; expect(t.groundHeight(t.x[i] + t.lx[i] * d, t.z[i] + t.lz[i] * d)).toBeLessThan(t.y[i] + 0.05); }
    }
  });
});
