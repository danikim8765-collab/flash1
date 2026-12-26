/** Races with a line-following human: reports every time the player is held far below pace with the throttle down. npx tsx tools/startcheck.ts <circuit> <seeds> [seconds] */
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { RaceSession } from '../src/sim/session';
import { steerToward, pedalToward } from '../src/sim/follow';
import { defaultPlayer } from '../src/sim/setup';
import { clamp } from '../src/core/math';
const [cid = 'hanbit', n = '6', secs = '30'] = process.argv.slice(2), track = new Track(circuitById(cid));
for (let seed = +(process.env.FROM ?? 1); seed <= +n; seed++) {
  const s: any = new RaceSession(track, { mode: 'gp', circuitId: cid, laps: 3, difficulty: 1, weather: 'dry', cars: 20, grid: 10, players: [defaultPlayer()], seed: seed * 7919, tyreWear: 1, damage: true } as any);
  const v = s.playerCar(0)!, c = v.st, out: any = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 }, ev: string[] = [], slow: string[] = [];
  s.events.on('collision', (e: any) => { if (e.a === c.id || e.b === c.id) ev.push(`${s.time.toFixed(1)}:${s.cars[e.a === c.id ? e.b : e.a].driver.code} f${e.force.toFixed(0)}`); });
  s.events.on('wall', (e: any) => { if (e.car === c.id) ev.push(`${s.time.toFixed(1)}:WALL f${e.force.toFixed(0)}`); });
  s.beginStart(); let next = 0;
  for (let k = 0; k < (+secs + 9) * 60; k++) {
    if (s.phase === 'race') {
      out.steer = s.time < +(process.env.HOLD ?? 2.5) ? 0 : steerToward(v, track, (i: number) => track.line[i], 0);
      const p = pedalToward(v, track.vRef[track.idx(c.s + c.u * 0.08)] * 0.95); out.throttle = clamp(p, 0, 1); out.brake = clamp(-p, 0, 1);
    } else out.throttle = out.brake = 0;
    s.setControls(0, out); s.update(1 / 60);
    if (s.phase === 'race' && s.time > next) { next = s.time + 0.5; const near = s.cars.filter((q: any) => q !== c && Math.hypot(q.x - c.x, q.z - c.z) < 7).map((q: any) => `${q.driver.code}(${Math.round(q.speed * 3.6)} g${q.gear} t${(q.throttle ?? 9).toFixed(1)} b${q.brake.toFixed(1)} yaw${(q.relYaw ?? 0).toFixed(2)} st${(q.steer ?? q.steerAngle ?? 0).toFixed(2)} d${q.d.toFixed(1)} w${(q.d > 0 ? track.wallL : track.wallR)[q.ti].toFixed(1)} dmg${JSON.stringify(q.damage)},${(q.s - c.s).toFixed(1)}/${(q.d - c.d).toFixed(1)})`).join(' '); if (s.time > 4 && c.throttle > 0.95 && c.speed < 40 && track.vRef[c.ti] > 55) slow.push(`t${s.time.toFixed(1)} ${Math.round(c.speed * 3.6)}km/h g${c.gear} s${Math.round(c.s)} d${c.d.toFixed(1)} yaw${c.relYaw.toFixed(2)} ${near}`); }
  }
  console.log(`seed ${seed} P10→P${s.standings.find((q: any) => q.car === c.id)!.pos}  hits ${ev.length}: ${ev.slice(0, 14).join(' ')}`); if (slow.length) console.log('   SLOW ' + slow.slice(0, 12).join('\n        '));
}
