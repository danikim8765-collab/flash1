/** npx tsx tools/potential.ts — same line-following driver, team, tyres and seed, with and without all 117 purchases. */
import { keys, levelsOf } from '../src/data/potential';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { emptyControls } from '../src/core/types';
import { clamp, loopDelta } from '../src/core/math';
import { raceLines } from '../src/sim/ai/lines';
import { pedalToward, steerToward } from '../src/sim/follow';
import { humanPlayers } from './ai-humans';

const dt = 1 / 120, laps = 3;
function run(track: Track, level: number, cars: number, seed: number) {
  const line = raceLines(track), ctl = emptyControls(), players = humanPlayers('f');
  const potential = levelsOf();
  for (const k of keys) potential[k] = level;
  players[0].potential = potential;
  const s = new RaceSession(track, makeRaceConfig({
    mode: 'season', circuitId: track.def.id, laps, players, cars, seed, grid: cars === 1 ? 1 : 10,
    weather: 'dry', difficulty: 1, ...tyresFor(laps, track),
  }));
  s.beginStart();
  const v = s.playerCar(0)!, c = v.st;
  for (let i = 0; i < 900 / dt && !c.finished && !c.retired && !s.over; i++) {
    if (s.phase === 'race' || s.phase === 'finished') {
      const grip = .89 * v.maxLat(50, s.weather.wetLine) / (1.78 * (9.81 + 6000 / 790));
      let want = line.speed(track.idx(c.s + c.u * .06), 0, grip);
      for (const other of s.cars) {
        const gap = loopDelta(other.s, c.s, track.length);
        if (gap > 3 && gap < 45 && !other.retired && Math.abs(other.d - c.d) < 2)
          want = Math.min(want, Math.sqrt(Math.max(0, other.u ** 2 + 24 * (gap - 7))));
      }
      const ped = pedalToward(v, want);
      ctl.steer = steerToward(v, track, j => track.line[j], s.weather.wetLine);
      ctl.throttle = clamp(ped, 0, 1);
      ctl.brake = clamp(-ped, 0, 1);
      ctl.drs = true;
      s.setControls(0, ctl);
    }
    s.step(dt);
  }
  const row = s.standings.find(q => q.car === c.id)!;
  if (!c.finished || c.retired) throw Error('DNF ' + track.def.id);
  return { time: row.finishTime || s.time, pos: row.pos };
}
for (const cars of [1, 20]) for (const id of ['beodeul', 'monza', 'spa', 'silverstone']) {
  const track = new Track(circuitById(id), true);
  for (const seed of cars === 1 ? [7] : [7, 17, 27]) {
    const a = run(track, 0, cars, seed), b = run(track, 9, cars, seed);
    console.log(id, cars, seed, a.time.toFixed(3), b.time.toFixed(3), (b.time - a.time).toFixed(3), a.pos, b.pos);
  }
}
