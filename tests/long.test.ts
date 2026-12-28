/** Races of an hour or two: how long they are, that tyres and weather keep asking questions, and that the field stays a race. */
import { describe, expect, it } from 'vitest';
import { StintMath } from '../src/sim/ai/strategy';
import { RaceEngineer } from '../src/sim/engineer';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig, tyresFor, wearForLaps } from '../src/sim/setup';
import { Weather } from '../src/sim/weather';
import { fullLaps, isLong, lapsFor, lengthOf } from '../src/data/lengths';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const beodeul = new Track(circuitById('beodeul')), marea = new Track(circuitById('marea'));
const race = (track: Track, laps: number, o: object = {}) => new RaceSession(track, makeRaceConfig({ circuitId: track.def.id, laps, weather: 'dry', seed: 5, players: [], ...tyresFor(laps, track), ...o }));

describe('the three lengths', () => {
  it('a Grand Prix is the first number of laps past 305 km, a half is half of it, a light one 3 or 5 laps', () => {
    for (const c of CIRCUITS) {
      const L = new Track(c).length, n = fullLaps(L);
      expect(n * L).toBeGreaterThanOrEqual(305e3); expect((n - 1) * L).toBeLessThan(305e3);
      expect(lapsFor('half', L)).toBe(Math.ceil(n / 2)); expect(lapsFor('light', L, 3)).toBe(3);
      for (const k of ['full', 'half', 'light'] as const) expect(lengthOf(lapsFor(k, L), L)).toBe(k);
      expect(isLong(lapsFor('half', L), L)).toBe(true); expect(isLong(5, L)).toBe(false);
    }
  }, 30000);
  it('missions keep the original wear scale; over a distance a set lasts the same number of kilometres everywhere', () => {
    for (const n of [3, 5, 8]) expect(wearForLaps(n, marea.length)).toBeCloseTo(wearForLaps(n), 6);
    expect(tyresFor(5, marea).tyreGap).toBe(1);
    expect(wearForLaps(59, marea.length) / wearForLaps(82, beodeul.length)).toBeCloseTo(marea.length / beodeul.length, 6);
  });
});

describe('pit strategy', () => {
  it('light races keep a dry set to the flag and shorten a repair without changing the shared track', () => {
    for (const laps of [3, 5]) {
      const s = race(marea, laps, { cars: 1, players: [defaultPlayer()] }), math = new StintMath(s);
      for (const c of ['S', 'M', 'H', 'I', 'W'] as const) expect(math.wearPerLap(c, 0) * laps).toBeLessThan(1);
      expect(math.wearPerLap('S', 0) * laps).toBeGreaterThan(0.75);
      expect(math.wearPerLap('H', 0) * laps).toBeLessThan(0.4);
      expect(s.pitPlan(0).stops).toBe(0);
      for (const other of [race(marea, laps, { mode: 'mission', cars: 1 }), race(marea, 30, { cars: 1 }), race(marea, 59, { cars: 1 })]) {
        expect(other.pitSpeed).toBe(80 / 3.6);
        expect(math.pitLoss + s.wingTime).toBeLessThan(new StintMath(other).pitLoss + other.wingTime - 5);
      }
    }
  });
  it('an hour asks for a stop, two hours for two or three, five laps for none', () => {
    const plan = (n: number) => { const s = race(marea, n, { players: [defaultPlayer()], cars: 4 }), v = s.playerCar(0)!; v.st.compound = 'M'; return { ...s.pitPlan(v.st.id) }; };
    expect(plan(5).stops).toBe(0);
    expect(plan(30).stops).toBeGreaterThanOrEqual(1); expect(plan(30).stops).toBeLessThanOrEqual(2);
    const o = plan(59); expect(o.stops).toBeGreaterThanOrEqual(2); expect(o.stops).toBeLessThanOrEqual(3);
    expect(o.plan).toBeGreaterThan(8); expect(o.stay).toBeLessThan(o.never - 20); expect(o.stay).toBeLessThanOrEqual(o.now);
  });
});

describe('weather over a distance', () => {
  const sky = (mode: 'dynamic' | 'rain', seed: number) => { const w = new Weather(mode, 0.4, 5000, seed * 7717); let n = 0, wet = w.wetLine > 0.12, top = 0; for (let t = 0; t < 5000; t++) { w.update(1, t); top = Math.max(top, w.wetLine); const now = wet ? w.wetLine > 0.05 : w.wetLine > 0.12; if (now !== wet) { n++; wet = now; } } return { n, top }; };
  it('some races stay dry, some change more than once, none all the time', () => {
    const a = Array.from({ length: 40 }, (_, i) => sky('dynamic', i + 1)), dry = a.filter((q) => !q.n && q.top < 0.12).length, many = a.filter((q) => q.n >= 2).length;
    expect(dry).toBeGreaterThan(8); expect(many).toBeGreaterThan(8); expect(Math.max(...a.map((q) => q.n))).toBeLessThanOrEqual(8);
  });
  it('a wet race never dries out for good and always has rain', () => { for (let i = 1; i < 12; i++) expect(sky('rain', i).top).toBeGreaterThan(0.3); });
});

it('a half Grand Prix is a race until the end: stops are made, places change hands late, nobody is left alone', () => {
  const s = race(beodeul, lapsFor('half', beodeul.length), { cars: 10, seed: 9 }), eng = new RaceEngineer(s, 0); void eng;
  let stops = 0, late = 0; s.events.on('pitStop', () => stops++); s.events.on('overtake', () => { if (s.leaderLap > s.config.laps * 0.5) late++; });
  s.beginStart(); for (let k = 0; !s.over && k < 120 * 4000; k++) s.step(1 / 120);
  const st = s.standings.filter((q) => !s.cars[q.car].retired);
  expect(s.over).toBe(true); expect(st.length).toBeGreaterThan(6); expect(stops).toBeGreaterThan(3); expect(late).toBeGreaterThan(5);
  expect(st[2].lapsDown).toBe(0); expect(st[2].gapLeader).toBeLessThan(45);
  // nobody comes home on rubber that has been gone for laps
  for (const q of st) { const w = s.cars[q.car].wear; expect(Math.max(w[0] + w[1], w[2] + w[3]) / 2).toBeLessThan(0.92); }
}, 120000);
