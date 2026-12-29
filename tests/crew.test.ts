import { describe, expect, it } from 'vitest';
import { CREW, cleanStop, crewLevel, meanStop, toolsFor, toolsOf } from '../src/data/crew';
import type { GameMode, PitPhase } from '../src/core/types';
import { levelsOf } from '../src/data/potential';
import { TEAMS } from '../src/data/teams';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('beodeul'));
const race = (mode: GameMode, crew: (number | undefined)[]) => new RaceSession(track, makeRaceConfig({ mode, circuitId: 'beodeul', cars: 4, laps: 5, seed: 7, weather: 'dry',
  players: crew.map((k, i) => ({ ...defaultPlayer(i as 0 | 1), crew: k })) }));
/** seconds this player's car will stand: put at walking pace just before its own box */
function stop(s: RaceSession, slot: number): number {
  const v = s.playerCar(slot)!, c = v.st, p = track.pit; s.beginStart(); for (let i = 0; i < 2400 && s.phase !== 'race'; i++) s.step(1 / 120);
  v.place(track, p.boxS[TEAMS.findIndex((t) => t.id === c.team.id)] - 0.2, p.side * p.boxD, 1); c.pit.phase = 'lane'; v.hold = false;
  for (let i = 0; i < 60; i++) { s.step(1 / 120); if ((c.pit.phase as PitPhase) === 'box') return c.pit.total; }
  return NaN;
}

describe('the pit crew of a season', () => {
  it('grows with every result, faster with better ones, and never past four levels', () => {
    expect(toolsFor(1)).toBeGreaterThan(toolsFor(3)); expect(toolsFor(3)).toBeGreaterThan(toolsFor(10)); expect(toolsFor(20)).toBe(1);
    const season = (pos: number, n: number) => Array.from({ length: n }, () => ({ order: Array.from({ length: 20 }, (_, i) => (i === pos - 1 ? 'player0' : 'x' + i)) }));
    expect(crewLevel(toolsOf([]))).toBe(0); expect(crewLevel(toolsOf(season(1, 1)))).toBe(1); expect(crewLevel(toolsOf(season(1, 3)))).toBe(4); expect(crewLevel(toolsOf(season(1, 9)))).toBe(4);
    // last in every race still brings something before the season is over, but not much
    expect(crewLevel(toolsOf(season(20, 4)))).toBe(1);
  });
  it('saves little enough that a stop still costs a stop', () => {
    expect(meanStop(0) - meanStop(4)).toBeCloseTo(0.6, 5); expect(cleanStop(CREW.stop[0], 4)).toBe(CREW.floor);
    // the lane alone, at its limit, costs far more than the crew can ever win back
    const p = track.pit, lane = ((p.s3 - p.s0 + track.length) % track.length) / (80 / 3.6);
    expect(lane).toBeGreaterThan(10); expect(meanStop(0) - meanStop(4)).toBeLessThan(lane * 0.1);
  });
  it('applies the new pit crew and wing service separately on the same stop', () => {
    const time = (crew: number, wing: number, broken: boolean) => {
      const s = new RaceSession(track, makeRaceConfig({ mode:'season', circuitId:'beodeul', cars:4, laps:5, seed:7, weather:'dry',
        players:[{ ...defaultPlayer(), potential:levelsOf({crew, wing}) }] }));
      if (broken) s.playerCar(0)!.st.wingDamage = .5;
      return stop(s, 0);
    };
    const base = time(0,0,false), repair = time(0,0,true) - base;
    expect(repair).toBeGreaterThan(0);
    expect(time(9,9,false)).toBeCloseTo(base - .63);
    expect(time(9,9,true)).toBeCloseTo(base - .63 + repair * .55);
  });
  it('works wherever one races alone: two friends always have the same crew', () => {
    const at = (mode: GameMode, crew: (number | undefined)[], slot = 0) => stop(race(mode, crew), slot);
    const plain = at('season', [0]); expect(plain).toBeGreaterThan(1.9);
    expect(at('season', [4])).toBeCloseTo(Math.max(CREW.floor, plain - 0.6), 5);
    expect(at("mission",[4])).toBeCloseTo(at("season",[4]),5);
    expect(at('gp', [4])).toBeCloseTo(at('season', [4]), 5); expect(at('gp', [4, 0], 0)).toBeCloseTo(at('gp', [0, 4], 0), 5);
    expect(at('duel', [4, 0], 0)).toBeCloseTo(at('duel', [0, 4], 0), 5); expect(at('duel', [4, 0], 1)).toBeCloseTo(at('duel', [0, 4], 1), 5);
  });
});
