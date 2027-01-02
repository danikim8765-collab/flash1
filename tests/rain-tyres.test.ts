import { describe, expect, it } from 'vitest';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

// Run all five laps at 120 Hz, including on slower shared runners.
const RACE_TIMEOUT = 180_000;
const track = new Track(circuitById('marea'), true);
/** a five lap race under a changing sky: who came in for other tyres, and how both halves finished */
function sprint(seed: number) {
  const s = new RaceSession(track, makeRaceConfig({ circuitId: 'marea', laps: 5, weather: 'dynamic', difficulty: 1, seed, players: [], ...tyresFor(5, track) }));
  s.beginStart(); for (let k = 0; k < 120 * 900 && !s.over; k++) s.step(1 / 120);
  expect(s.over).toBe(true);
  const cars = s.cars.filter(c => !c.retired);
  const wetStops = cars.filter(c => c.pit.history.some(h => h.compound === 'I' || h.compound === 'W')).length;
  const stayed = cars.filter(c => !c.pit.stops).length;
  return { wet: Math.max(...(s.weather as unknown as { keys: { rain: number }[] }).keys.map(k => k.rain)), swapped: cars.length - stayed, stayed, wetStops };
}

describe('rain in a short race', () => {
  it('a shower that passes is sat out', () => { const r = sprint(46); expect(r.wet).toBeGreaterThan(0.3); expect(r.swapped).toBeLessThanOrEqual(3); }, RACE_TIMEOUT);
  it('rain that stays is answered with rain tyres', () => { const r = sprint(10); expect(r.wetStops).toBeGreaterThanOrEqual(15); }, RACE_TIMEOUT);
  it('with not much in it the field splits instead of following each other in', () => { const r = sprint(1); expect(r.swapped).toBeLessThanOrEqual(13); expect(r.stayed).toBeGreaterThanOrEqual(5); }, RACE_TIMEOUT);
});
