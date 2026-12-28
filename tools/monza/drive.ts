import { circuitById } from '../../src/track/circuits';
import { Track, Surface } from '../../src/track/track';
import { RaceSession } from '../../src/sim/session';
import { makeRaceConfig } from '../../src/sim/setup';

const circuitId = 'monza', t = new Track(circuitById(circuitId));
for (const seed of [7, 8, 9]) {
  const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 20, players: [], difficulty: 3, laps: 3, weather: 'dry', seed }));
  let hit = 0, wall = 0, count = 0;
  race.events.on('collision', e => { hit = Math.max(hit, e.force); count++; });
  race.events.on('wall', e => { wall = Math.max(wall, e.force); });
  race.beginStart();
  for (let i = 0; i < 45 * 120 && race.cars.some(c => c.dist < 760); i++) race.step(1/120);
  console.log({seed, passed: race.cars.filter(c => c.dist >= 760 && !c.retired).length, count, hit, wall, time: race.time});
}
const race = new RaceSession(t, makeRaceConfig({ circuitId, mode: 'timetrial', cars: 1, players: [], difficulty: 3, laps: 4, weather: 'dry', seed: 7 }));
race.beginStart();
const c = race.cars[0];
let drs = 0, start = 0, air = 0, gravel = 0, off = 0;
const windows = [[0,550],[550,690],[900,1400],[1400,1750],[1750,1910],[2130,2330],[2490,2650],[2700,3540],[3540,3890],[3890,4750],[4750,5120]];
const readings = windows.map(() => ({min: Infinity, max: 0}));
for (let i = 0; i < 360*120 && c.lap < 2; i++) {
  race.step(1/120);
  if (c.lap < 1) continue;
  if (!start) start = race.time;
  if (c.drsOpen) drs++;
  if (c.offTrack) off++;
  if (c.surf.includes(Surface.Gravel)) gravel++;
  air = Math.max(air, ...c.air);
  windows.forEach(([a,b],j) => {
    if (c.s < a || c.s >= b) return;
    const r = readings[j];
    r.min = Math.min(r.min, c.speed * 3.6);
    r.max = Math.max(r.max, c.speed * 3.6);
  });
}
if (c.lap !== 2) throw Error('lap incomplete');
console.table(readings);
console.log({lap: race.time-start, air, gravel, off, driver: c.driver.code, drs, compound: c.compound, timed: race.laps[0].last});
