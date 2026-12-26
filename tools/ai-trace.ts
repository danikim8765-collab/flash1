/** Numeric trace of a few cars. usage: npx tsx tools/ai-trace.ts marea dry 7 1 kang,vandermeer 3.5 6 0.1 [humans] */
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { trackOf } from './ai-recorder';
import { humanHooks, humanPlayers } from './ai-humans';
const [, , cid, w, seed, diff, who, t0, t1, step = '0.1', humans = ''] = process.argv;
const track = trackOf(cid), s = new RaceSession(track, makeRaceConfig({ circuitId: cid, weather: w as any, seed: +seed, difficulty: +diff as any, players: humanPlayers(humans) }));
const hooks = humanHooks(humans), cars = who.split(',').map((n) => s.cars.find((c) => c.driver.id === n)!);
s.events.on('collision', (e) => { if (s.time > +t0 && s.time < +t1 && (cars.includes(s.cars[e.a]) || cars.includes(s.cars[e.b]))) console.log('        HIT', s.cars[e.a].driver.id, s.cars[e.b].driver.id, e.force.toFixed(1)); });
s.events.on('mistake', (e) => { if (s.time > +t0 && s.time < +t1) console.log('        mistake', s.cars[e.car].driver.id, e.kind); });
s.beginStart();
let next = +t0;
while (s.time < +t1 && !s.over) {
  hooks.before?.(s, 1 / 120); s.step(1 / 120);
  if (s.phase === 'race' || s.phase === 'finished') if (s.time >= next) {
    next += +step;
    console.log(s.time.toFixed(2), cars.map((c) => { const d = s.drivers[c.id] as any; return `${c.driver.code} s${c.s.toFixed(1)} d${c.d.toFixed(2)} u${c.u.toFixed(1)} th${c.throttle.toFixed(1)} br${c.brake.toFixed(1)} ` + (d ? `w${d.w} e${d.e.toFixed(1)} sh${d.shift.toFixed(1)} aim${d.aimD.toFixed(1)} rel${(c.relYaw * 57.3).toFixed(0)} ${d.mood} bat${c.battery.toFixed(2)}${c.boosting ? 'B' : ''}` : ''); }).join(' | '));
  }
}
