/**
 * Laps of a time attack next to the medal times, driven along the racing line with the battery spent wherever the gas is flat out.
 *   npx tsx tools/timeattack.ts [circuit,circuit] [pace,pace] [dry|rain]      pace 1 = all the car can do
 * One line per circuit and pace: every lap, * = not valid, the charge it began with, and the medal the best one is worth.
 */
import { medalFor, medalTimes } from '../src/game/store';
import { raceLines } from '../src/sim/ai/lines';
import { pedalToward, steerToward } from '../src/sim/follow';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { clamp } from '../src/core/math';
import { CIRCUITS } from '../src/track/circuits';
import { trackOf } from './ai-recorder';

const [, , ids = CIRCUITS.map((c) => c.id).join(','), paces = '0.88,0.96,1', sky = 'dry'] = process.argv, LAPS = 3;
for (const id of ids.split(',')) for (const pace of paces.split(',').map(Number)) {
  const t = trackOf(id), rl = raceLines(t), s = new RaceSession(t, makeRaceConfig({ mode: 'timetrial', circuitId: id, cars: 1, grid: 1, laps: 99, weather: sky as 'dry', seed: 7, tyreWear: 0, damage: false, players: [{ ...defaultPlayer(), compound: sky === 'rain' ? 'I' : 'S' }] }));
  const v = s.playerCar(0)!, c = v.st, laps: string[] = [], charge: number[] = []; let best = 0, lap = -1;
  s.events.on('lap', (e) => { laps.push(e.time.toFixed(2) + (e.valid ? '' : '*')); if (e.valid && (!best || e.time < best)) best = e.time; });
  s.beginStart();
  for (let i = 0; i < 120 * 700 && c.lap < LAPS; i++) {
    const g = (v.maxLat(50, s.weather.wetLine) / (1.78 * (9.81 + (2.4 * 2500) / 790))) * pace, p = pedalToward(v, rl.speed(t.idx(c.s + c.u * 0.06), 0, g));
    s.setControls(0, { steer: steerToward(v, t, (k) => t.line[k], s.weather.wetLine), throttle: clamp(p, 0, 1), brake: clamp(-p, 0, 1), boost: p > 0.9 && c.u > 20, drs: true, shift: 0 });
    s.step(1 / 120); if (c.lap !== lap) { lap = c.lap; charge.push(c.battery); }
  }
  const m = medalTimes(t.def, t.refLap);
  console.log(id.padEnd(12), pace.toFixed(2), laps.join(' ').padEnd(26), 'charge', charge.map((q) => q.toFixed(2)).join(' '), '| medals', m.join(' / '), '|', medalFor(best, m) ?? '-');
}
