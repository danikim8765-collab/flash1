import { expect, it } from 'vitest';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Surface, Track } from '../src/track/track';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { mapOf } from '../src/ui/maps';
import { humanHooks, humanPlayers } from '../tools/ai-humans';

const circuitId = 'silverstone', t = new Track(circuitById(circuitId));
/** the slowest the line allows between two places, km/h */
const slowest = (a: number, b: number) => { let m = 1e9; for (let s = a; s < b; s += 2) m = Math.min(m, t.vRef[t.idx(s)] * 3.6); return m; };

it('is the measured lap: length, eighteen corners, width and a gentle rise and fall', () => {
  expect(CIRCUITS.some((c) => c.id === circuitId)).toBe(true);
  expect(t.length).toBe(5891); expect(mapOf(circuitId).length).toBe(5891);
  expect(t.corners).toHaveLength(18);
  expect(t.corners.map((c) => (c.dir < 0 ? 'R' : 'L')).join('')).toBe('RLRLLLRRRLRLRLRLRR');
  expect(Math.max(...t.y) - Math.min(...t.y)).toBeGreaterThan(10); expect(Math.max(...t.y) - Math.min(...t.y)).toBeLessThan(15);
  expect(Math.min(...t.hw) * 2).toBeGreaterThan(10); expect(t.drs).toHaveLength(2);
  expect(t.survey!.line.length).toBe(t.n);
});

it('keeps its fast corners fast', () => {
  expect(slowest(2890, 3060)).toBeGreaterThan(280); // Copse
  expect(slowest(3440, 3540)).toBeGreaterThan(290); // Maggotts, and then slower and slower
  expect(slowest(3690, 3800)).toBeGreaterThan(slowest(3820, 3960)); expect(slowest(3820, 3960)).toBeGreaterThan(165);
  expect(slowest(4870, 5040)).toBeGreaterThan(180); // Stowe
  expect(slowest(860, 980)).toBeLessThan(100); expect(slowest(5340, 5430)).toBeLessThan(120);
});

it('has a paved way into the pits, through them and out again, wide enough for a car all along', () => {
  const R = t.pitRoad!, out: [number, number] = [0, 0]; let hint = -1, last = -1;
  for (let q = 20; q < R.n - 90; q++) {
    const p = t.project(R.x[q], R.z[q], hint); hint = p.i;
    const s = p.s, d = p.d, what = `${q * 2} m along the pit road, s ${s.toFixed(0)} d ${d.toFixed(1)}`;
    if (last >= 0) { const step = (((s - last) % t.length) + t.length) % t.length; expect(step, what).toBeLessThan(12); } last = s;
    for (const w of [-0.8, 0.8]) expect([Surface.Asphalt, Surface.Pit, Surface.Kerb], what).toContain(t.surfaceAt(s, d + w));
    t.corridor(s, d, out); expect(d - out[0], what).toBeGreaterThan(1.2); expect(out[1] - d, what).toBeGreaterThan(1.2);
  }
});

it.each([['dry', 0], ['rain', 0.9]] as const)('takes the player and the others in for tyres and out again (%s)', (weather, wet) => {
  const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 6, laps: 3, seed: 3, weather, difficulty: 1, players: humanPlayers('m'), ...tyresFor(3, t) }));
  const want = weather === 'dry' ? 'M' : 'W', hands = humanHooks('m'); let wall = 0, grass = 0; race.events.on('wall', (e) => { if (!['none', 'requested'].includes(race.cars[e.car].pit.phase)) wall = Math.max(wall, e.force); });
  race.roll(race.cars.map((c, i) => ({ id: c.id, s: 4700 - i * 24, d: 0, speed: 70, dist: 4700 - i * 24 }))); race.beginStart(); race.cars.forEach((c) => race.requestPit(c.id, true, want));
  for (let k = 0; k < 90 * 120 && race.cars.some((c) => c.pit.stops < 1 || c.pit.phase !== 'none'); k++) { if (wet) race.weather.wet = wet; hands.before?.(race, 1 / 120); race.step(1 / 120); for (const c of race.cars) if (c.pit.phase !== 'none' && c.pit.phase !== 'requested') grass += +c.surf.includes(Surface.Gravel); }
  for (const c of race.cars) { expect(c.pit.stops, c.driver.id).toBe(1); expect(c.compound).toBe(want); expect(c.pit.phase).toBe('none'); }
  expect(wall).toBeLessThan(6); expect(grass).toBe(0);
}, 60000);

it('does not let the way into the pits be a short cut', () => {
  const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 1, seed: 4, weather: 'dry' }));
  race.roll([{ id: 0, s: 5385, d: -55, speed: 30, dist: 5385 }]); race.beginStart();
  for (let i = 0; i < 5; i++) race.step(1 / 120);
  expect(race.laps[0].valid).toBe(false); expect(race.standings[0].penalty).toBe(5);
});
