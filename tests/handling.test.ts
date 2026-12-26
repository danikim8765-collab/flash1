import { describe, expect, it } from 'vitest';
import { lapBot } from '../tools/handling';
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';

// The promise of the game: on/off keys are enough to drive cleanly, and braver driving is rewarded.
describe.each(CIRCUITS.map((c) => [c.id, c] as const))('%s', (_id, def) => {
  const t = new Track(def);
  it('is a sane circuit', () => {
    expect(t.length).toBeGreaterThan(3800);
    expect(t.corners.length).toBeGreaterThan(9);
    for (let i = 0; i < t.n; i++) {
      expect(t.wallL[i]).toBeGreaterThan(t.hw[i]);
      expect(t.wallR[i]).toBeGreaterThan(t.hw[i]);
      expect(Math.abs(t.line[i])).toBeLessThan(t.hw[i]);
      const p = t.project(t.x[i] + t.lx[i] * 4, t.z[i] + t.lz[i] * 4, i);
      expect(Math.abs(p.d - 4)).toBeLessThan(0.6);
    }
  });
  it('keyboard-only bot laps cleanly and pace scales with commitment', () => {
    const fast = lapBot(t, { keys: true, pace: 0.97 }), easy = lapBot(t, { keys: true, pace: 0.8 });
    expect(fast.hits + easy.hits).toBe(0);
    expect(fast.off + easy.off).toBeLessThan(0.5);
    expect(fast.lap[0]).toBeLessThan(easy.lap[0] - 4);
    expect(fast.lap[0]).toBeLessThan(t.refLap * 1.06);
    expect(fast.beta).toBeLessThan(20); // not ice
  });
  it('worn tyres and rain cost time, the right tyre wins it back', () => {
    const base = lapBot(t, { pace: 0.95 }).lap[0];
    expect(lapBot(t, { pace: 0.95, wear: 0.95 }).lap[0]).toBeGreaterThan(base + 4);
    const slick = lapBot(t, { pace: 0.93, wet: 0.5 }).lap[0], inter = lapBot(t, { pace: 0.93, wet: 0.5, cmp: 'I' }).lap[0];
    expect(inter).toBeLessThan(slick - 5);
  });
});
