import { describe, expect, it } from 'vitest';
import { Surface, Track } from '../src/track/track';
import { CIRCUITS, YARD, circuitById } from '../src/track/circuits';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';

/** one flying lap of a lone computer driver: how heavy the car was where, and whether it ever lifted */
function lap(t: Track, id: string, weather: 'dry' | 'rain', seed = 7) {
  const s = new RaceSession(t, makeRaceConfig({ circuitId: id, laps: 3, cars: 2, players: [], seed, weather, difficulty: 1 })); s.beginStart();
  const press = new Float32Array(t.n).fill(1), v = new Float32Array(t.n), gas = new Float32Array(t.n).fill(1); let off = 0, kerb = 0, t0 = 0;
  for (let k = 0; k < 400 * 120 && s.cars[0].lap < 2 && !s.cars[0].retired; k++) {
    s.step(1 / 120); const c = s.cars[0]; if (c.lap < 1) continue; if (!t0) t0 = s.time;
    press[c.ti] = (c.press[0] + c.press[1]) / 2; v[c.ti] = c.speed * 3.6; gas[c.ti] = c.throttle; // a wide moment on the paved run-off is part of driving in the rain, grass and gravel are not
    if (c.offTrack && !c.retired && c.surf.some((q) => q === Surface.Grass || q === Surface.Gravel)) off += 1 / 120; if (c.s > 860 && c.s < 1200 && c.surf.includes(Surface.Kerb)) kerb += 1 / 120;
  }
  const over = (a: Float32Array, s0: number, s1: number, f: (...x: number[]) => number) => f(...a.subarray(t.idx(s0), t.idx(s1)));
  return { out: s.cars[0].retired, time: s.time - t0, off, kerb, press, v, gas, over };
}

describe('the measured lap (spa)', () => {
  const t = new Track(circuitById('spa')), i = (s: number) => t.idx(s);
  it('has the length, height and corners of the real place', () => {
    expect(t.length).toBeCloseTo(7004, 0);
    let lo = 1e9, hi = -1e9; for (const y of t.y) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    expect(hi - lo).toBeGreaterThan(98); expect(hi - lo).toBeLessThan(106); // 102 m between Stavelot and Les Combes
    expect(t.corners.length).toBe(19);
    // the first corner turns the car almost all the way round, to the right
    let turn = 0; for (let k = i(200); k < i(330); k++) turn += t.kappa[k] * t.ds; expect(Math.abs(turn)).toBeGreaterThan(2.4);
    // down from the hairpin, a hollow, a wall of 15 percent, and the straight goes on climbing
    expect(t.y[i(330)] - t.y[i(930)]).toBeGreaterThan(20); expect(Math.max(...t.slope.subarray(i(940), i(1120)))).toBeGreaterThan(0.14); expect(t.y[i(1200)] - t.y[i(930)]).toBeGreaterThan(24); expect(t.y[i(2240)]).toBeGreaterThan(t.y[i(1200)] + 25);
  });
  it('is taken flat over the kerbs through the hollow and up the wall: heavy below, light above', () => {
    const r = lap(t, 'spa', 'dry');
    expect(r.off).toBeLessThan(0.2); expect(r.time).toBeLessThan(118);
    expect(r.over(r.gas, 700, 1500, Math.min)).toBeGreaterThan(0.95); expect(r.over(r.v, 900, 1200, Math.min)).toBeGreaterThan(280); expect(r.kerb).toBeGreaterThan(0.3);
    expect(r.over(r.press, 920, 1010, Math.max)).toBeGreaterThan(1.35); expect(r.over(r.press, 1060, 1130, Math.min)).toBeLessThan(0.86);
  }, 60_000);
  it('asks for respect in the rain', () => { const r = [7, 8, 9].map((seed) => lap(t, 'spa', 'rain', seed)); expect(r.reduce((a, q) => a + q.off, 0) / 3).toBeLessThan(1); const home = r.filter((q) => !q.out); expect(home.length).toBeGreaterThan(1); for (const q of home) expect(q.time).toBeGreaterThan(122); }, 60_000);
});

it('only roads with hills press and lift the car', () => {
  for (const c of [...CIRCUITS, YARD]) { const t = new Track(c), hilly = ['eisental', 'spa', 'silverstone', 'monza', 'suzuka', 'interlagos', 'yard'].includes(c.id); expect(t.relief).toBe(hilly); expect(t.rise.some((x) => x !== 0)).toBe(hilly); }
}, 30000);
