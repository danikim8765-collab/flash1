import { expect, it } from 'vitest';
import { Track, Surface } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { mapOf } from '../src/ui/maps';

const circuitId = 'monza', t = new Track(circuitById(circuitId));

it('keeps the surveyed loop, both DRS straights and the menu in sync', () => {
  expect(t.length).toBe(5793);
  expect(mapOf(circuitId).length).toBe(5793);
  expect(t.corners.map(c => c.dir)).toEqual([-1,1,-1,1,-1,-1,-1,1,-1,1,-1]);
  expect(t.drs).toHaveLength(2);
  expect(t.drs[1].s1).toBeLessThan(t.drs[1].s0);
  expect(Math.max(...t.y) - Math.min(...t.y)).toBeCloseTo(12.4, 0);
  expect(Math.min(...t.hw)).toBeGreaterThan(5);
  expect(t.survey!.line.length).toBe(t.n);
});

it.each([592, 620, 1808, 1852, 3617, 3740, 3805])('limits at %i m allow the kerb and penalise a shortcut once', (s) => {
  const side = t.survey!.plan.corners.find(c => c.apex === s)!.dir, edge = t.hw[t.idx(s)];
  expect(t.surfaceAt(s, side * (edge + 0.6))).toBe(Surface.Kerb);
  const race = new RaceSession(t, makeRaceConfig({circuitId, cars: 1, seed: 4, weather: 'dry'}));
  race.roll([{id: 0, s, d: side * (edge + 2.3), speed: 23, dist: s}]);
  race.beginStart();
  for (let i = 0; i < 5; i++) race.step(1/120);
  expect(race.laps[0].valid).toBe(false);
  expect(race.standings[0].penalty).toBe(5);
});
