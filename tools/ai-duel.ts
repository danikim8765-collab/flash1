/** How long does a scripted human need to get past one particular driver? Equal cars, the human a touch quicker, nobody else on the road.
 *  npx tsx tools/ai-duel.ts marea bressan,dragan,vandermeer,kereama,velloor,diallo,aasen,merriweather [starts] [difficulty] */
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { pedalToward, steerToward } from '../src/sim/follow';
import { raceLines } from '../src/sim/ai/lines';
import { approach, clamp, loopDelta } from '../src/core/math';
import { trackOf } from './ai-recorder';
const [, , cid = 'marea', who = 'bressan,dragan,vandermeer,kereama,velloor,diallo,aasen,merriweather', starts = '4', diff = '1'] = process.argv, track = trackOf(cid), L = track.length, rl = raceLines(track), MAX = 150;
export function duel(id: string, k: number) {
  const s = new RaceSession(track, makeRaceConfig({ circuitId: cid, cars: 20, laps: 8, seed: 100 + k, difficulty: +diff as any, weather: 'dry', players: [{ ...defaultPlayer(), teamId: 'valdren', seat: 0 }] }));
  s.beginStart(); while (s.phase !== 'race') s.step(1 / 120);
  for (let q = 0; q < 1800; q++) s.step(1 / 120); // the first-lap caution is over
  const me = s.playerCar(0)!, ai = s.vehicles.find((v) => v.st.driver.id === id)!, drv = s.drivers[ai.st.id] as any;
  for (const v of s.vehicles) if (v !== me && v !== ai) v.st.retired = true;
  drv.style.pace = 1; drv.failAt = Infinity; drv.slip = 'none'; drv.slipOn = false;
  for (const v of [me, ai]) { v.st.compound = 'M'; for (let w = 0; w < 4; w++) v.st.wear[w] = 0.2; v.st.battery = 0.6; v.st.wingDamage = 0; }
  const s0 = (track.drs[0].s0 + (k * L) / 5) % L, i0 = track.idx(s0), v0 = track.vRef[i0] * 0.8;
  ai.place(track, s0, track.line[i0], v0); drv.launch(); me.place(track, (s0 - 16 + L) % L, track.line[track.idx(s0 - 16 + L)], v0);
  let lane = 0, side = 1, held = 0, hits = 0, squeeze = 0; s.events.on('collision', (e) => { if (e.force > 2) hits++; });
  const t0 = s.time;
  while (s.time - t0 < MAX) {
    const c = me.st, o = ai.st, gap = loopDelta(o.s, c.s, L), i = track.idx(c.s + c.u * 0.24 + 4.5), z = rl.zones[rl.zone[c.ti]], tb = rl.toBrake[c.ti], beside = Math.abs(gap) < 6.5;
    // a decent club racer: follow, pull out for the gap that is really there (the inside if it is open), otherwise the other side; never into a closing door
    if (!beside) { if (gap > 0 && gap < 26 && Math.abs(rl.curv(c.ti, 0)) * c.u * c.u < 9) { const insideOpen = (o.d - z.dir * 2.6) * -z.dir > -(z.dir > 0 ? rl.edgeL[i] : rl.edgeR[i]) + 0; const room = (z.dir > 0 ? rl.edgeL[i] - o.d : o.d + rl.edgeR[i]); side = insideOpen && room > 2.5 ? z.dir : -z.dir; lane = 1; } else if (gap < -6.5 || gap > 30) lane = 0; }
    else { lane = 1; side = c.d > o.d ? 1 : -1; }
    const want = lane ? clamp(o.d + side * 2.7, -rl.edgeR[i], rl.edgeL[i]) : track.line[i];
    aim = approach(aim, want - track.line[i], 4.5 / 120);
    const g = (me.maxLat(50, 0) / (1.78 * (9.81 + (2.4 * 2500) / 790))) * 0.96 * ({ 0: 0.87, 1: 0.96, 2: 1.02, 3: 1.03 } as any)[+diff];
    let v = rl.speed(track.idx(c.s + c.u * 0.06), lane && Math.abs(aim) > 1 ? side : 0, g);
    if (gap > 3 && gap < 40 && Math.abs(o.d - c.d) < 2) v = Math.min(v, Math.sqrt(Math.max(0, o.u * o.u + 40 * (gap - 6.6))));
    const p = pedalToward(me, v);
    s.setControls(0, { steer: steerToward(me, track, (q) => clamp(track.line[q] + aim, -rl.edgeR[q], rl.edgeL[q]), 0), throttle: clamp(p, 0, 1), brake: clamp(-p, 0, 1), boost: c.battery > 0.3 && gap > 0 && gap < 40 && tb > 100, drs: true, shift: 0 });
    s.step(1 / 120);
    if (Math.abs(gap) < 3 && Math.abs(o.d - c.d) < 2.05) squeeze += 1 / 120;
    held = gap < -7 ? held + 1 / 120 : 0; if (held > 2.5) return { t: s.time - t0, hits, squeeze };
  }
  return { t: MAX, hits, squeeze };
}
let aim = 0;
for (const id of who.split(',')) {
  const r = Array.from({ length: +starts }, (_, k) => { aim = 0; return duel(id, k); });
  const ts = r.map((q) => q.t).sort((a, b) => a - b);
  console.log(id.padEnd(13), 'mean', (ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(0).padStart(4), 's  runs', r.map((q) => (q.t >= MAX ? '>' + MAX : q.t.toFixed(0))).join(' ').padEnd(28), 'hits', r.reduce((a, q) => a + q.hits, 0), 'touching s', r.reduce((a, q) => a + q.squeeze, 0).toFixed(1));
}
