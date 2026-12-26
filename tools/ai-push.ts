/** A human pushes an AI car down the straight: what does it do? usage: npx tsx tools/ai-push.ts marea 0.1 0 */
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { steerToward } from '../src/sim/follow';
import { trackOf } from './ai-recorder';
const [, , id = 'marea', o = '0.1', nb = '0'] = process.argv, off = +o, track = trackOf(id);
const s = new RaceSession(track, makeRaceConfig({ circuitId: id, cars: 4, laps: 3, seed: 11, weather: 'dry', players: [defaultPlayer()] }));
s.beginStart(); while (s.phase !== 'race') s.step(1 / 120);
for (let k = 0; k < 720; k++) s.step(1 / 120);
const me = s.playerCar(0)!, ai = s.vehicles.filter((v) => v !== me), s0 = track.drs[track.drs.length - 1].s0;
ai[0].place(track, s0, 0, 20); s.drivers[ai[0].st.id]!.launch(); me.place(track, s0 - 5.3, off, 21);
ai[1].place(track, +nb ? s0 - 3 : s0 + 1500, +nb ? -Math.sign(off) * 2.6 : 0, 20); ai[2].place(track, s0 + 1700, 0, 40); s.drivers[ai[1].st.id]!.launch(); // launch() takes the lane from where the car stands
let hit = 0; s.events.on('collision', (e) => { hit = Math.max(hit, e.force); });
for (let k = 0; k <= 480; k++) {
  s.setControls(0, { steer: steerToward(me, track, () => off, 0), throttle: 1, brake: 0, boost: false, drs: false, shift: 0 });
  s.step(1 / 120);
  if (k % 30 === 0) { const a = ai[0].st, d = s.drivers[a.id] as any; console.log((k / 120).toFixed(2), `AI u${a.u.toFixed(1)} v${a.v.toFixed(1)} yaw${a.relYaw.toFixed(2)} d${a.d.toFixed(1)} g${a.gear} th${ai[0].ctl.throttle.toFixed(2)}/${a.throttle.toFixed(2)} br${ai[0].ctl.brake.toFixed(2)} ${d.mood} w${d.w.toFixed(1)} give${d.giveT.toFixed(2)} loose${a.surf.join('')} ghost${ai[0].ghost.toFixed(1)} | me +${(me.st.s - a.s).toFixed(1)}/${(me.st.d - a.d).toFixed(1)} u${me.st.u.toFixed(1)} | hit ${hit.toFixed(1)}`, +nb ? `| nb ${(ai[1].st.s - a.s).toFixed(1)}/${(ai[1].st.d - a.d).toFixed(1)} u${ai[1].st.u.toFixed(1)}` : ''); hit = 0; }
}
