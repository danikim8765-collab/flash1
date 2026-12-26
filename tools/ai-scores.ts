/** Why did they not go? Prints what each lane was worth to a car. usage: npx tsx tools/ai-scores.ts marea 7 1 wrona 180 188 0.5 */
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { trackOf } from './ai-recorder';
const [, , cid, seed, diff, who, t0, t1, step = "0.5", at = ""] = process.argv;
const track = trackOf(cid), s = new RaceSession(track, makeRaceConfig({ circuitId: cid, weather: 'dry', seed: +seed, difficulty: +diff as any, players: [] }));
s.beginStart(); let next = +t0;
let id = who === 'auto' ? -1 : s.cars.find((c) => c.driver.id === who)!.id;
while (s.time < +t1 && !s.over) {
  s.step(1 / 120);
  if (id < 0 && s.time > +t0) { // first car that enters the first DRS zone close behind another
    for (const c of s.cars) { const st = s.standings.find((q) => q.car === c.id)!; if (st.gapAhead < 0.45 && st.pos > 5 && Math.abs(c.s - (at ? +at : track.drs[track.drs.length - 1].s0)) < 60) { id = c.id; next = s.time; break; } }
  }
  if (id >= 0 && s.time >= next) {
    next += +step;
    const c = s.cars[id], d = s.drivers[id] as any, i = s.standings.findIndex((q) => q.car === id), o = i > 0 ? s.cars[s.standings[i - 1].car] : c;
    const ds = o.dist - c.dist;
    console.log(s.time.toFixed(1), c.driver.code, 'P' + (i + 1), `s${c.s.toFixed(0)} d${c.d.toFixed(1)} u${c.u.toFixed(1)} th${c.throttle.toFixed(1)} bat${c.battery.toFixed(2)}${c.boosting ? 'B' : ''} tow${c.tow.toFixed(2)} | ${o.driver.code} +${ds.toFixed(1)}m d${o.d.toFixed(1)} u${o.u.toFixed(1)} w${(s.drivers[o.id] as any)?.w.toFixed(1)} ${o.drsOpen ? 'DRS' : ''} | w${d.w.toFixed(1)} ${d.mood} |`, [0, 0.5, -0.5, 1, -1, 1.7, -1.7].map((w) => `${w}:${d.simulate(w, 0).toFixed(0)}/${d.simulate(w, 1.05).toFixed(0)}`).join(' '));
  }
}
