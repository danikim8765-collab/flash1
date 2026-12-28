import { describe, expect, it } from 'vitest';
import { lapBot } from '../tools/handling';
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { press } from '../tools/twitch';

// The promise of the game: on/off keys are enough to drive cleanly, and braver driving is rewarded.
describe.each(CIRCUITS.map((c) => [c.id, c] as const))('%s', (_id, def) => {
  // a beginner's circuit is shorter and has less to brake for, so the same difference in driving is worth fewer seconds there
  const t = new Track(def), worth = def.easy ? 0.6 : 1;
  it('is a sane circuit', () => {
    expect(t.length).toBeGreaterThan(def.easy ? 3500 : 3800);
    expect(t.corners.length).toBeGreaterThan(def.easy ? 7 : 9);
    for (let i = 0; i < t.n; i++) {
      expect(t.wallL[i]).toBeGreaterThan(t.hw[i]);
      expect(t.wallR[i]).toBeGreaterThan(t.hw[i]);
      const kerb = !t.survey ? 0 : t.line[i] > 0 ? t.rideL[i] : t.rideR[i]; // where a measured circuit's flat kerbs are part of the way round
      expect(Math.abs(t.line[i])).toBeLessThan(t.hw[i] + kerb);
      const p = t.project(t.x[i] + t.lx[i] * 4, t.z[i] + t.lz[i] * 4, i);
      expect(Math.abs(p.d - 4)).toBeLessThan(0.6);
    }
  });
  it('keyboard-only bot laps cleanly and pace scales with commitment', () => {
    // (a real road is a third narrower than ours, so on/off keys need a little more air there)
    const fast = lapBot(t, { keys: true, pace: t.survey ? 0.92 : 0.97 }), easy = lapBot(t, { keys: true, pace: 0.8 });
    expect(fast.hits + easy.hits).toBe(0);
    expect(fast.off + easy.off).toBeLessThan(0.5);
    expect(fast.lap[0]).toBeLessThan(easy.lap[0] - 4 * worth);
    // (more of this one lap is long fast corners than of any other, and there every bit of caution costs time)
    expect(fast.lap[0]).toBeLessThan(t.refLap * (t.def.id === 'silverstone' ? 1.065 : t.def.id === 'suzuka' ? 1.07 : 1.06)); // (and on the hill there are eleven of them)
    expect(fast.beta).toBeLessThan(20); // not ice
  });
  it('worn tyres and rain cost time, the right tyre wins it back', () => {
    const base = lapBot(t, { pace: 0.95 }).lap[0];
    expect(lapBot(t, { pace: 0.95, wear: 0.95 }).lap[0]).toBeGreaterThan(base + 4 * worth);
    const slick = lapBot(t, { pace: 0.93, wet: 0.5 }).lap[0], inter = lapBot(t, { pace: 0.93, wet: 0.5, cmp: 'I' }).lap[0];
    expect(inter).toBeLessThan(slick - 5);
  });
});

// A key says only yes or no, so how long it is held must be the amount.
describe('arrow keys', () => {
  it.each([140, 200, 300])('at %i km/h a tap stays in the lane, holding on takes the corner', (v) => {
    const tap = press(v, 0.1), nudge = press(v, 0.2), hold = press(v, 1);
    expect(tap.shift).toBeGreaterThan(0.3); // still answers
    expect(tap.shift).toBeLessThan(1.6);
    expect(nudge.shift).toBeLessThan(6);
    expect(hold.g).toBeGreaterThan(v > 250 ? 5 : v > 180 ? 3.2 : 2.4); // all the grip there is
    expect(hold.tPeak).toBeLessThan(0.95);
    expect(hold.cam).toBeLessThan(hold.rate * 1.02); // the view never swings faster than the car
  });
});
