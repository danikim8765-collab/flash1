/** Headless handling lab: laps with an analogue bot and with a bot that only has on/off keys. */
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { TEAMS } from '../src/data/teams';
import { KeySteer, PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from '../src/sim/vehicle';
import { pedalToward, steerToward } from '../src/sim/follow';
import { clamp, loopDelta, mod } from '../src/core/math';
import type { Compound } from '../src/core/types';

export function lapBot(t: Track, o: { keys?: boolean; wet?: number; cmp?: Compound; wear?: number; pace?: number; laps?: number; quiet?: boolean; tyreWear?: number; assists?: any } = {}) {
  const v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, o.cmp ?? 'M'), { ...PLAYER_ASSISTS, ...o.assists });
  const wet = o.wet ?? 0;
  const env: StepEnv = { track: t, wet, wetLine: wet, tyreWear: o.tyreWear ?? 0, damage: false, onWall: () => { hits++; } };
  if (o.wear) v.st.wear.fill(o.wear);
  v.st.temp.fill(98);
  let hits = 0;
  v.place(t, t.length - 200, t.line[t.idx(t.length - 200)], 60);
  const dt = 1 / 120, prof = new Float32Array(t.n);
  const laps: number[] = [];
  let tm = 0, prev = v.st.s, off = 0, maxBeta = 0, maxAy = 0, maxBr = 0, top = 0, steerFlips = 0, lastS = 0, wearLap: number[] = [], errSum = 0, errN = 0, batt = 0;
  const ks = new KeySteer();
  let keyL = false, keyR = false, keyT = true, keyB = false;
  let refresh = 0;
  while (laps.length < (o.laps ?? 2) && tm < 700) {
    if (refresh-- <= 0) { const g = v.maxLat(50, wet) / (1.78 * (9.81 + (2.4 * 2500) / 790)); t.speedProfile(t.line, g * (o.pace ?? 0.97), prof); refresh = 1200; }
    const c = v.st;
    let want = 1e9;
    // look a hair ahead for the braking reaction
    const i = t.idx(c.s + c.u * 0.06);
    want = prof[i];
    const st = steerToward(v, t, (k) => t.line[k], wet);
    const ped = pedalToward(v, want);
    if (o.keys) {
      // human-like: decisions 15x a second, on/off only
      if (Math.floor(tm * 15) !== Math.floor((tm - dt) * 15)) {
        const e = st - ks.value;
        keyL = st > 0.12 && e > -0.06; keyR = st < -0.12 && e < 0.06;
        keyT = ped > 0.05; keyB = ped < -0.12;
      }
      v.ctl.steer = ks.update(keyL, keyR, c.u, dt);
      v.ctl.throttle = keyT ? 1 : 0; v.ctl.brake = keyB ? 1 : 0;
    } else { v.ctl.steer = st; v.ctl.throttle = Math.max(0, ped); v.ctl.brake = Math.max(0, -ped); }
    v.ctl.boost = false;
    v.step(dt, env);
    tm += dt;
    const ds = loopDelta(c.s, prev, t.length); prev = c.s; c.dist += ds;
    if (c.s < 50 && lastS > t.length - 50) { if (laps.length || tm > 20) laps.push(tm); else laps.push(tm); wearLap.push(Math.max(...c.wear)); }
    lastS = c.s;
    if (c.offTrack) off += dt;
    if (c.u > 20) maxBeta = Math.max(maxBeta, Math.abs(Math.atan2(c.v, c.u)));
    maxAy = Math.max(maxAy, Math.abs(c.ay)); maxBr = Math.max(maxBr, -c.ax); top = Math.max(top, c.u);
    errSum += Math.abs(c.d - t.line[c.ti]); errN++;
  }
  const lt = laps.slice(1).map((a, i) => a - laps[i]);
  return { lap: lt, off, hits, beta: (maxBeta * 180) / Math.PI, ay: maxAy / 9.81, br: maxBr / 9.81, top: top * 3.6, wear: wearLap, temp: v.st.temp.map((x) => Math.round(x)), err: errSum / errN };
}
const f = (r: ReturnType<typeof lapBot>) => `laps ${r.lap.map((x) => x.toFixed(2)).join(' ')} off ${r.off.toFixed(1)}s hits ${r.hits} beta ${r.beta.toFixed(1)}° lat ${r.ay.toFixed(1)}g brk ${r.br.toFixed(1)}g top ${r.top.toFixed(0)} err ${r.err.toFixed(2)}m temp ${r.temp} wear ${r.wear.map((x) => x.toFixed(2))}`;
if (process.argv[1]?.endsWith('handling.ts')) {
  for (const c of CIRCUITS) {
    const t = new Track(c);
    console.log(`\n${c.id} L=${t.length.toFixed(0)} ref ${t.refLap.toFixed(2)}`);
    console.log(' analog  ', f(lapBot(t, { laps: 3, tyreWear: 1 })));
    console.log(' keys .97', f(lapBot(t, { keys: true, laps: 3 })));
    console.log(' keys .90', f(lapBot(t, { keys: true, laps: 3, pace: 0.9 })));
    console.log(' keys .80', f(lapBot(t, { keys: true, laps: 3, pace: 0.8 })));
    console.log(' worn    ', f(lapBot(t, { keys: true, laps: 3, wear: 0.95 })));
    console.log(' wet.6 M ', f(lapBot(t, { keys: true, laps: 3, wet: 0.6, pace: 0.93 })));
    console.log(' wet.6 I ', f(lapBot(t, { keys: true, laps: 3, wet: 0.6, cmp: 'I', pace: 0.93 })));
    if (process.argv[2]) break;
  }
}
