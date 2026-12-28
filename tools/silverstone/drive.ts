/**
 * Twenty cars through the first corners, then one car alone on a flying lap, corner by corner beside a real qualifying lap:
 *   npx tsx tools/silverstone/drive.ts [25_tel.json] [--c suzuka]        the telemetry files are named in the README.md of the circuit
 */
import { readFileSync } from 'node:fs';
import { circuitById } from '../../src/track/circuits';
import { Surface, Track } from '../../src/track/track';
import { RaceSession } from '../../src/sim/session';
import { makeRaceConfig } from '../../src/sim/setup';

/** `line`: metres from the clocks of the real circuit to the game's start line. Corner or straight, from, to (metres after the start line), slowest or fastest */
type Place = [string, number, number, 'min' | 'max'];
const PLACES: Record<string, { line: number; first: number; split: [number, number]; at: Place[] }> = {
  silverstone: { line: 134, first: 1200, split: [1705, 4155], at: [['into 1', 0, 240, 'max'], ['1 Abbey', 250, 330, 'min'], ['2 Farm', 430, 560, 'min'], ['3 Village', 700, 800, 'min'], ['4 Loop', 860, 980, 'min'], ['5 Aintree', 1020, 1130, 'min'], ['Wellington straight', 1180, 1800, 'max'], ['6 Brooklands', 1800, 1930, 'min'], ['7 Luffield', 1960, 2180, 'min'], ['8 Woodcote', 2300, 2480, 'min'], ['into 9', 2500, 2900, 'max'], ['9 Copse', 2890, 3060, 'min'], ['10 Maggotts', 3440, 3540, 'min'], ['11 Becketts 1', 3560, 3630, 'min'], ['12 Becketts 2', 3690, 3800, 'min'], ['13 Becketts 3', 3820, 3960, 'min'], ['14 Chapel', 4000, 4100, 'min'], ['Hangar straight', 4300, 4860, 'max'], ['15 Stowe', 4870, 5040, 'min'], ['16 Vale', 5340, 5430, 'min'], ['17-18 Club', 5430, 5560, 'min']] },
  suzuka: { line: 320, first: 1400, split: [1900, 4430], at: [['into 1', 100, 330, 'max'], ['1', 340, 440, 'min'], ['2', 470, 620, 'min'], ['3 S', 740, 844, 'min'], ['4 S', 852, 956, 'min'], ['5 S', 1004, 1136, 'min'], ['6 S', 1156, 1328, 'min'], ['7 Dunlop', 1372, 1700, 'min'], ['into 8', 1700, 1950, 'max'], ['8 Degner 1', 1950, 2020, 'min'], ['9 Degner 2', 2090, 2180, 'min'], ['into 11', 2200, 2480, 'max'], ['11 Hairpin', 2550, 2670, 'min'], ['into 13', 3000, 3440, 'max'], ['13 Spoon 1', 3440, 3560, 'min'], ['14 Spoon 2', 3580, 3790, 'min'], ['Back straight', 4000, 4600, 'max'], ['15 130R', 4610, 4800, 'min'], ['into 16', 4800, 5030, 'max'], ['16-17 Chicane', 5030, 5170, 'min'], ['18', 5180, 5280, 'min']] },
};
const args = process.argv.slice(2), ci = args.indexOf('--c'), circuitId = ci >= 0 ? args[ci + 1] : 'silverstone', file = args.find((a, i) => !a.startsWith('--') && (ci < 0 || i !== ci + 1)), { line: LINE, first: FIRST, split: SPLIT, at: W } = PLACES[circuitId], t = new Track(circuitById(circuitId)), L = t.length;
for (const seed of [7, 8, 9]) {
  const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 20, players: [], difficulty: 3, laps: 3, weather: 'dry', seed })); let hit = 0, wall = 0, count = 0;
  race.events.on('collision', (e) => { hit = Math.max(hit, e.force); count++; }); race.events.on('wall', (e) => { wall = Math.max(wall, e.force); }); race.beginStart();
  for (let i = 0; i < 60 * 120 && race.cars.some((c) => c.dist < FIRST); i++) race.step(1 / 120);
  console.log(`start, seed ${seed}: ${race.cars.filter((c) => c.dist >= FIRST && !c.retired).length} of 20 through the first corners after ${race.time.toFixed(1)} s, ${count} touches (hardest ${hit.toFixed(1)}), walls ${wall.toFixed(1)}`);
}
type Lap = { s: number[]; v: number[]; time: number[] };
const speed = (l: Lap, [, a, b, how]: Place) => { let m = how === 'min' ? 1e9 : 0; l.s.forEach((s, i) => { if (s >= a && s < b) m = how === 'min' ? Math.min(m, l.v[i]) : Math.max(m, l.v[i]); }); return m; };
/** seconds from one place to the next, by linear interpolation */
const pass = (q: Lap, at: number) => { const n = q.s.length - 1, T = q.time[n] - q.time[0], gap = (L - q.s[n] + q.s[0]) / (q.v[0] / 3.6), l = { s: [q.s[n] - L, ...q.s, q.s[0] + L], time: [q.time[0] - gap, ...q.time, q.time[0] + T + gap] }; for (let i = 1; i < l.s.length; i++) if (l.s[i - 1] <= at && l.s[i] > at) return l.time[i - 1] + ((l.time[i] - l.time[i - 1]) * (at - l.s[i - 1])) / (l.s[i] - l.s[i - 1]); return NaN; };

const race = new RaceSession(t, makeRaceConfig({ circuitId, mode: 'timetrial', cars: 1, players: [], difficulty: 3, laps: 4, weather: 'dry', seed: 7 })); race.beginStart();
const c = race.cars[0], game: Lap = { s: [], v: [], time: [] }; let off = 0, gravel = 0, air = 0, drs = 0;
for (let i = 0; i < 360 * 120 && c.lap < 2; i++) { race.step(1 / 120); if (c.lap !== 1) continue; game.s.push(c.s); game.v.push(c.speed * 3.6); game.time.push(race.time); if (c.offTrack) off++; if (c.drsOpen) drs++; if (c.surf.includes(Surface.Gravel)) gravel++; air = Math.max(air, ...c.air); }
if (c.lap !== 2) throw Error('lap incomplete'); const lap = race.laps[0].last;

/** the real lap laid on the road: a similarity transform, refined against the nearest road sample */
function real(file: string): Lap {
  const T = JSON.parse(readFileSync(file, 'utf8')).tel, n = T.x.length, all = T.distance[n - 1]; let to = Array.from({ length: n }, (_, i) => t.idx((((T.distance[i] / all) * L - LINE) % L + L) % L)), X: number[] = [], Z: number[] = [];
  for (let k = 0; k < 40; k++) {
    let ax = 0, az = 0, bx = 0, bz = 0; for (let i = 0; i < n; i++) { ax += T.x[i] / n; az += -T.y[i] / n; bx += t.x[to[i]] / n; bz += t.z[to[i]] / n; }
    let re = 0, im = 0, q = 0; for (let i = 0; i < n; i++) { const x = T.x[i] - ax, z = -T.y[i] - az, u = t.x[to[i]] - bx, w = t.z[to[i]] - bz; re += x * u + z * w; im += x * w - z * u; q += x * x + z * z; } re /= q; im /= q;
    X = T.x.map((x: number, i: number) => bx + re * (x - ax) - im * (-T.y[i] - az)); Z = T.x.map((x: number, i: number) => bz + im * (x - ax) + re * (-T.y[i] - az)); to = X.map((x, i) => t.project(x, Z[i], to[i]).i);
  }
  const s = X.map((x, i) => t.project(x, Z[i], to[i]).s), o = s.map((_, i) => i).sort((a, b) => s[a] - s[b]), end = T.time[n - 1]; const cut = o.filter((i) => T.time[i] > 0 && T.time[i] < end), t0 = s.findIndex((q, i) => i > 0 && q < s[i - 1] - 3000);
  return { s: cut.map((i) => s[i]), v: cut.map((i) => T.speed[i]), time: cut.map((i) => (i >= t0 ? T.time[i] : T.time[i] + end)) };
}
const R = file ? real(file) : null, cell = (q: number) => q.toFixed(0).padStart(5);
console.log(`\nflying lap ${lap.toFixed(3)} s (${c.driver.code}, ${c.compound}), reference ${t.refLap.toFixed(2)} s; wing open ${(drs / 120).toFixed(1)} s, off the road ${off}, gravel ${gravel}, air ${air.toFixed(2)}`);
for (const w of W) console.log(w[0].padEnd(21), w[3], cell(speed(game, w)), R ? cell(speed(R, w)) : '', R ? ((speed(game, w) / speed(R, w) - 1) * 100).toFixed(0).padStart(4) + ' %' : '');
for (const [n, a, b] of [['start to sector 2', 0, SPLIT[0]], ['sector 2', SPLIT[0], SPLIT[1]], ['sector 3 to the start', SPLIT[1], L]] as const) console.log(n.padEnd(25), (pass(game, b) - pass(game, a)).toFixed(2).padStart(6), R ? (pass(R, b) - pass(R, a)).toFixed(2).padStart(6) : '');
