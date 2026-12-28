/** What the hills of a circuit do to a car: a lone computer driver laps it and the ride of the car is written down.  npx tsx tools/hills.ts eisental [rain] [every m] */
import { Surface, Track } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
const id = process.argv[2] ?? 'eisental', rain = process.argv.includes('rain'), every = Number(process.argv[process.argv.length - 1]) || 0, t = new Track(circuitById(id));
const s = new RaceSession(t, makeRaceConfig({ circuitId: id, laps: 3, cars: 2, players: [], seed: 7, weather: rain ? 'rain' : 'dry', difficulty: 3 })); s.beginStart();
let last = -1, lap0 = 0, lo = 9, hi = 0, air = 0, airT = 0, off = 0, kerb = 0, vmax = 0; const spots: string[] = [];
for (let k = 0; k < 600 * 120 && s.cars[0].lap < 2; k++) {
  s.step(1 / 120); const c = s.cars[0]; if (c.lap < 1) continue; if (!lap0) lap0 = s.time;
  const p = (c.press[0] + c.press[1]) / 2, a = Math.max(c.air[0], c.air[1]); vmax = Math.max(vmax, c.speed);
  if (p < lo) { lo = p; spots[0] = `lightest ${p.toFixed(2)} at s ${c.s.toFixed(0)} (${(c.speed * 3.6).toFixed(0)} km/h)`; } if (p > hi) { hi = p; spots[1] = `heaviest ${p.toFixed(2)} at s ${c.s.toFixed(0)} (${(c.speed * 3.6).toFixed(0)} km/h)`; }
  if (a > air) { air = a; spots[2] = `highest ${(a * 100).toFixed(0)} cm at s ${c.s.toFixed(0)}`; } if (a > 0) airT += 1 / 120; if (c.offTrack) off += 1 / 120; if (c.surf.includes(Surface.Kerb)) kerb += 1 / 120;
  if (every && Math.floor(c.s / every) !== last) { last = Math.floor(c.s / every); console.log(c.s.toFixed(0).padStart(5), 'v', (c.speed * 3.6).toFixed(0).padStart(4), 'd', c.d.toFixed(1).padStart(5), 'line', t.line[c.ti].toFixed(1).padStart(5), 'slope', (t.slope[c.ti] * 100).toFixed(1).padStart(6), 'press', c.press.map((x) => x.toFixed(2)).join(' '), 'air', c.air.map((x) => (x * 100).toFixed(0)).join(' '), 'heave', (c.heave * 100).toFixed(1), 'ay', (c.ay / 9.81).toFixed(1), 'ax', (c.ax / 9.81).toFixed(1), 'beta', (Math.atan2(c.v, Math.max(3, c.u)) * 57.3).toFixed(1), 'thr', c.throttle.toFixed(1), 'br', c.brake.toFixed(1)); }
}
console.log(`${id}${rain ? ' rain' : ''}: lap ${(s.time - lap0).toFixed(2)} s (line ${t.refLap.toFixed(2)}), top ${(vmax * 3.6).toFixed(0)} km/h, ${spots.join(', ')}, in the air ${airT.toFixed(2)} s, off ${off.toFixed(2)} s, on kerbs ${kerb.toFixed(1)} s`);
