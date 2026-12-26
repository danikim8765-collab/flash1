/** Where and how cars touch. usage: npx tsx tools/ai-contacts.ts <circuits> <seeds> <weather> <difficulty> [minForce] [list] */
import { runRace } from './ai-recorder';
import { loopDelta } from '../src/core/math';
import type { RaceDriver } from '../src/sim/ai/driver';
import { raceLines } from '../src/sim/ai/lines';
const [, , cs = 'marea', seeds = '1,2', w = 'dry', diff = '1', min = '2', list = ''] = process.argv;
const cnt = new Map<string, number[]>();
for (const c of cs.split(',')) for (const seed of seeds.split(',')) runRace({ circuitId: c, weather: w as any, seed: +seed, difficulty: +diff as any, laps: 5 }, { setup: (s) => {
  const last = new Map<number, number>();
  s.events.on('collision', (e) => {
    const k = e.a * 20 + e.b, t = last.get(k) ?? -9; last.set(k, s.time);
    if (s.time - t < 0.7 || e.force < +min) return;
    const A = s.cars[e.a], B = s.cars[e.b], ds = loopDelta(A.s, B.s, s.track.length), dd = A.d - B.d, L = raceLines(s.track), i = A.ti;
    const kind = Math.abs(ds) > 4.4 ? 'rear' : 'side', tb = L.toBrake[i], z = L.zones[L.zone[(i + s.track.n - 5) % s.track.n]];
    const kk = Math.abs(s.track.lineK[i]) > 0.004 ? 'corner' : A.brake > 0.2 || B.brake > 0.2 ? 'brake' : 'straight';
    const lap = Math.max(A.lap, B.lap) < 1 ? (s.time < 12 ? 'start' : 'lap1') : 'race';
    const key = `${lap.padEnd(6)} ${kind} ${kk}`; const v = cnt.get(key) ?? [0, 0, 0]; v[0]++; if (e.force > 4) v[1]++; if (e.force > 8) v[2]++; cnt.set(key, v);
    if (list) { const da = s.drivers[e.a] as RaceDriver, db = s.drivers[e.b] as RaceDriver; console.log(c, seed, s.time.toFixed(1), key.padEnd(22), e.force.toFixed(1), `${A.driver.id}/${B.driver.id}`, `ds ${ds.toFixed(1)} dd ${dd.toFixed(1)} u ${A.u.toFixed(0)}/${B.u.toFixed(0)} rel ${(A.relYaw * 57).toFixed(0)}/${(B.relYaw * 57).toFixed(0)} ${da?.mood}/${db?.mood} w ${(da as any)?.w.toFixed(1)}/${(db as any)?.w.toFixed(1)}`, `T${z.corner + 1} brk ${tb.toFixed(0)}`); }
  });
} });
for (const [k, v] of [...cnt].sort((a, b) => b[1][0] - a[1][0])) console.log(k.padEnd(24), v.join('  '));
