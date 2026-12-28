/** Time attack: every lap begins with a full battery, whatever the one before did with it. Nowhere else does the line fill it. */
import { describe, expect, it } from 'vitest';
import type { GameMode } from '../src/core/types';
import { raceLines } from '../src/sim/ai/lines';
import { pedalToward, steerToward } from '../src/sim/follow';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('beodeul')), DT = 1 / 120, lines = raceLines(track);
/** drives with the boost key held on every straight; `spoil` = the lap that is made invalid halfway round. The charge right after each line, the best lap, and which laps counted */
function run(mode: GameMode, laps: number, spoil = -1) {
  const n = mode === 'duel' ? 2 : 1, s = new RaceSession(track, makeRaceConfig({ mode, circuitId: 'beodeul', cars: n, grid: 1, laps: 99, weather: 'dry', seed: 7, tyreWear: 0, players: Array.from({ length: n }, (_, i) => defaultPlayer(i)) }));
  const charge: number[][] = s.cars.map(() => []), before: number[][] = s.cars.map(() => []), at = s.cars.map(() => -1), times: number[] = [], valid: boolean[] = [];
  s.events.on('lap', (e) => { if (e.car === s.playerCar(0)!.st.id) { times.push(e.time); valid.push(e.valid); } }); s.beginStart();
  for (let i = 0; i < 120 * 90 * laps && s.cars.some((c) => c.lap < laps); i++) {
    for (let k = 0; k < n; k++) {
      const v = s.playerCar(k)!, p = s.phase === 'race' ? pedalToward(v, lines.speed(track.idx(v.st.s + v.st.u * 0.06), 0, 0.85)) : 0;
      s.setControls(k, { steer: steerToward(v, track, (q) => track.line[q] + (n > 1 ? k * 3 - 1.5 : 0), 0), throttle: Math.max(0, p), brake: Math.max(0, -p), boost: p > 0.9, drs: false, shift: 0 });
    }
    const me = s.playerCar(0)!.st; if (me.lap === spoil && me.s > track.length / 2) s.laps[me.id].valid = false;
    const was = s.cars.map((c) => c.battery); s.step(DT);
    s.cars.forEach((c, k) => { if (c.lap !== at[k]) { at[k] = c.lap; charge[k].push(c.battery); before[k].push(was[k]); } });
  }
  expect(s.cars.every((c) => c.lap >= laps)).toBe(true); return { charge, before, times, valid };
}

describe('time attack', () => {
  it('fills the battery at the start of every lap, the first and those after an invalid one too', () => {
    const { charge, before, valid } = run('timetrial', 3, 1);
    expect(before[0].slice(1).every((q) => q < 0.5)).toBe(true); // it had been used
    expect(valid).toEqual([true, false, true]); expect(charge[0]).toEqual([1, 1, 1, 1]);
  }, 60000);
  it('costs a later lap nothing', () => {
    const { times } = run('timetrial', 3); expect(Math.abs(times[2] - times[1])).toBeLessThan(0.05);
    // (the run-up to the first one is a little slower than a lap that comes out of the last corner)
    expect(times[1]).toBeLessThanOrEqual(times[0]);
  }, 60000);
});

it.each(['gp', 'season', 'duel', 'practice', 'mission'] as const)('%s: the line gives nothing', (mode) => {
  const { charge, before } = run(mode, 2);
  charge.forEach((q, k) => { expect(before[k].at(-1)).toBeLessThan(0.5); q.slice(1).forEach((x, i) => expect(Math.abs(x - before[k][i + 1])).toBeLessThan(0.01)); });
}, 60000);
