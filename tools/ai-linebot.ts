/** How do the AI treat a player who simply holds the racing line? Counts touches per lap and says who drove into whom.
 *  npx tsx tools/ai-linebot.ts eisental 5,22 [difficulty] [pace .96] [blind|looks] [laps] [list] */
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { pedalToward, steerToward } from '../src/sim/follow';
import { raceLines } from '../src/sim/ai/lines';
import { clamp, loopDelta } from '../src/core/math';
import { trackOf } from './ai-recorder';
const [, , cid = 'eisental', seeds = '5,22', diff = '1', pace = '0.96', mode = 'blind', laps = '2', list = ''] = process.argv, track = trackOf(cid), L = track.length, rl = raceLines(track);
for (const seed of seeds.split(',').map(Number)) {
  const s = new RaceSession(track, makeRaceConfig({ circuitId: cid, cars: 20, laps: +laps, seed, difficulty: +diff as any, weather: 'dry', players: [defaultPlayer()] }));
  const last = new Map<number, number>(), why: Record<string, number> = {}, perLap: number[] = [], hist: { t: number; d: Float64Array; s: Float64Array }[] = [];
  let hard = 0, touches = 0, total = 0;
  s.events.on('collision', (e) => {
    const me = s.playerCar(0)!.st, k = e.a === me.id ? e.b : e.b === me.id ? e.a : -1; if (k < 0) return;
    const fresh = s.time - (last.get(k) ?? -9) > 0.7; last.set(k, s.time); if (e.force >= 4) hard++; if (!fresh) return;
    const o = s.cars[k], ds = loopDelta(o.s, me.s, L), h = hist[0], rl_ = (d: number, x: number) => d - track.line[track.idx(x)];
    // sideways speed relative to the racing line over the last 0.4 s, + = towards the other car
    const dt = Math.max(0.05, s.time - (h?.t ?? s.time)), sg = Math.sign(o.d - me.d) || 1, vm = h ? (sg * (rl_(me.d, me.s) - rl_(h.d[me.id], h.s[me.id]))) / dt : 0, vo = h ? (-sg * (rl_(o.d, o.s) - rl_(h.d[k], h.s[k]))) / dt : 0;
    const kind = ds > 4 ? 'player ran into AI' : ds < -4 ? 'AI ran into player' : vo > vm ? 'beside: AI came over' : 'beside: player came over';
    why[kind] = (why[kind] ?? 0) + 1; total++; perLap[Math.max(0, me.lap)] = (perLap[Math.max(0, me.lap)] ?? 0) + 1;
    if (list) console.log(s.time.toFixed(1).padStart(6), 'lap', me.lap, o.driver.id.padEnd(12), 'f', e.force.toFixed(1), kind, 'ds', ds.toFixed(1), 'dd', (o.d - me.d).toFixed(1), 'u', me.u.toFixed(0), o.u.toFixed(0), 'toward', vm.toFixed(1), vo.toFixed(1), 'line', rl_(me.d, me.s).toFixed(1), (s.drivers[k] as any).mood, 'w', (s.drivers[k] as any).w.toFixed(1), track.kappa[me.ti] ? '' : '');
  });
  let touching = 0; s.beginStart();
  for (let q = 0; q < 120 * 400 && s.phase !== 'finished'; q++) {
    const v = s.playerCar(0)!, c = v.st;
    if (c.lap >= +laps) break;
    const g = (v.maxLat(50, s.weather.wetLine) / (1.78 * (9.81 + (2.4 * 2500) / 790))) * +pace;
    let want = rl.speed(track.idx(c.s + c.u * 0.06), 0, g);
    if (mode === 'looks') for (const o of s.cars) if (o !== c && !o.retired) { const ds = loopDelta(o.s, c.s, L); if (ds > 3 && ds < 45 && Math.abs(o.d - c.d) < 2) want = Math.min(want, Math.sqrt(Math.max(0, o.u * o.u + 24 * (ds - 7)))); }
    const p = pedalToward(v, want), go = s.phase === 'race';
    s.setControls(0, { steer: go ? steerToward(v, track, (i) => track.line[i], s.weather.wetLine) : 0, throttle: go ? clamp(p, 0, 1) : 0, brake: go ? clamp(-p, 0, 1) : 0, boost: false, drs: true } as any);
    s.step(1 / 120);
    if (q % 6 === 0) { hist.push({ t: s.time, d: Float64Array.from(s.cars, (o) => o.d), s: Float64Array.from(s.cars, (o) => o.s) }); if (hist.length > 9) hist.shift(); }
    if (go) for (const o of s.cars) if (o !== c && !o.retired && Math.abs(loopDelta(o.s, c.s, L)) < 5.4 && Math.abs(o.d - c.d) < 2.02) { touching += 1 / 120; break; }
  }
  const c = s.playerCar(0)!.st;
  console.log(cid, 'seed', seed, 'diff', diff, 'pace', pace, mode, '| touches', total, 'per lap', perLap.map((x) => x ?? 0).join('/'), 'hard frames', hard, 'touching', touching.toFixed(1), 's | P', (c as any).position ?? (c as any).place, '|', JSON.stringify(why));
}
