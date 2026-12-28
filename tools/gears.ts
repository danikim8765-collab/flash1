/**
 * Is changing gear yourself worth learning? Same line and pedals, three ways to shift:
 * automatic, by hand with a good ear, by hand but careless, and by hand but only up: the way down comes by itself. `npx tsx tools/gears.ts`
 */
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { TEAMS } from '../src/data/teams';
import { PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from '../src/sim/vehicle';
import { pedalToward, steerToward } from '../src/sim/follow';
import { CAR } from '../src/sim/spec';

export type Hands = 'auto' | 'good' | 'human' | 'careless' | 'uponly' | 'never';
/** how late each kind of driver reacts to the shift lamps, s: mean and spread, and how far the revs may drop before a downshift */
const HANDS = { good: [0.02, 0.01, 0.9], human: [0.1, 0.07, 0.78], careless: [0.45, 0.25, 0.5], uponly: [0.1, 0.07, 0], never: [99, 0, 0] } as const;

export function gearLap(t: Track, how: Hands, pace = 0.97) {
  const v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, 'M'), { ...PLAYER_ASSISTS, autoGear: how === 'auto' });
  const env: StepEnv = { track: t, wet: 0, wetLine: 0, tyreWear: 0, damage: false };
  v.st.temp.fill(98); v.place(t, t.length - 200, t.line[t.idx(t.length - 200)], 60);
  const prof = new Float32Array(t.n); t.speedProfile(t.line, (v.maxLat(50, 0) / (1.78 * (9.81 + (2.4 * 2500) / 790))) * pace, prof);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const dt = 1 / 120, laps: number[] = [], c = v.st; let tm = 0, last = c.s, wait = -1, ups = 0, clean = 0, off = 0;
  while (laps.length < 3 && tm < 400) {
    v.ctl.steer = steerToward(v, t, (k) => t.line[k], 0);
    const ped = pedalToward(v, prof[t.idx(c.s + c.u * 0.06)]); v.ctl.throttle = Math.max(0, ped); v.ctl.brake = Math.max(0, -ped);
    if (how !== 'auto') {
      const h = HANDS[how], x = c.rpm / CAR.redline;
      if (wait < 0 && x > 0.95 && c.throttle > 0.5 && c.gear < 8) wait = Math.max(0, h[0] + rnd() * h[1]);
      if (wait >= 0 && (wait -= dt) < 0) v.ctl.shift = 1;
      if (c.gear > 1 && v.gearRatio(c.gear - 1) < h[2] && c.shiftT > 0.1) { v.ctl.shift = -1; wait = -1; }
    }
    const g0 = c.gear; v.step(dt, env); tm += dt;
    if (c.gear > g0) { ups++; if (c.shiftGrade === 'clean') clean++; }
    if (c.offTrack) off += dt;
    if (c.s < 60 && last > t.length - 60) laps.push(tm); last = c.s;
  }
  return { lap: laps.length > 2 ? laps[2] - laps[1] : NaN, ups, clean, off };
}
if (process.argv[1]?.endsWith('gears.ts')) for (const d of CIRCUITS) {
  const t = new Track(d), a = gearLap(t, 'auto');
  console.log(d.id.padEnd(9), 'auto', a.lap.toFixed(2), ...(['good', 'human', 'careless', 'uponly'] as const).map((h) => { const r = gearLap(t, h); return `| ${h} ${(r.lap - a.lap).toFixed(2).replace(/^(?!-)/, '+')} (${r.clean}/${r.ups} clean, off ${r.off.toFixed(1)})`; }));
}
