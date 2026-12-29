import { describe, expect, it } from 'vitest';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('marea'), true);
/** a five lap race under a changing sky: who came in for other tyres, and how both halves finished */
function sprint(seed: number) {
  const s = new RaceSession(track, makeRaceConfig({ circuitId: 'marea', laps: 5, weather: 'dynamic', difficulty: 1, seed, players: [], ...tyresFor(5, track) }));
  s.beginStart(); for (let k = 0; k < 120 * 900 && !s.over; k++) s.step(1 / 120);
  const cars = s.standings.filter((q) => !s.cars[q.car].retired).map((q) => ({ pos: q.pos, stops: s.cars[q.car].pit.stops })), mean = (l: { pos: number }[]) => l.reduce((a, q) => a + q.pos, 0) / Math.max(1, l.length);
  const swapped = cars.filter((q) => q.stops > 0), stayed = cars.filter((q) => q.stops === 0);
  return { wet: Math.max(...(s.weather as unknown as { keys: { rain: number }[] }).keys.map((k) => k.rain)), swapped: swapped.length, stayed: stayed.length, swappedAt: mean(swapped), stayedAt: mean(stayed) };
}

describe('rain in a short race', () => {
  it('a shower that passes is sat out', () => { const r = sprint(46); expect(r.wet).toBeGreaterThan(0.3); expect(r.swapped).toBeLessThanOrEqual(3); }, 60000);
  it('rain that stays is answered with rain tyres', () => { const r = sprint(10); expect(r.swapped).toBeGreaterThanOrEqual(15); }, 60000);
  it('with not much in it the field splits instead of following each other in', () => { const r = sprint(1); expect(r.swapped).toBeLessThanOrEqual(13); expect(r.stayed).toBeGreaterThanOrEqual(5); }, 60000);
});
