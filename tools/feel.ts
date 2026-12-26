/** Open-loop feel probes on an endless flat pad. */
import { TEAMS } from '../src/data/teams';
import { KeySteer, PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from '../src/sim/vehicle';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import type { Assists } from '../src/core/types';
const t = new Track(circuitById('marea'));
// flat pad: neutralise the road
const pad = Object.create(t) as Track;
(pad as any).project = (x: number, z: number, _h: number, o: any) => Object.assign(o, { i: 0, s: 0, d: 0, x, z, y: 0, tx: 0, tz: 1, lx: 1, lz: 0, slope: 0, bank: 0, kappa: 0 });
let surf = 0; (pad as any).surfaceAt = () => surf; (pad as any).corridor = (_s: number, _d: number, o: any) => { o[0] = -1e9; o[1] = 1e9; return o; };
(pad as any).at = t.at.bind(t); (pad as any).pitWallAt = () => false;
const env: StepEnv = { track: pad, wet: 0, wetLine: 0, tyreWear: 0, damage: false };
const mk = (kmh: number, as: Partial<Assists> = {}) => { const v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, 'M'), { ...PLAYER_ASSISTS, ...as }); v.st.temp.fill(98); v.st.u = kmh / 3.6; v.st.speed = v.st.u; v.st.gear = v.autoGearFor(v.st.u); v.st.ti = 0; return v; };
const dt = 1 / 120;
type Prog = (tm: number, v: Vehicle) => { l?: boolean; r?: boolean; t?: number; b?: number };
function run(name: string, kmh: number, dur: number, prog: Prog, as: Partial<Assists> = {}) {
  const v = mk(kmh, as), ks = new KeySteer(); let tm = 0, t90 = 0, maxB = 0, maxR = 0, peakAy = 0; const trace: string[] = []; const ays: number[] = [];
  while (tm < dur) { const c = prog(tm, v); v.ctl.steer = ks.update(!!c.l, !!c.r, v.st.u, dt); v.ctl.throttle = c.t ?? 0; v.ctl.brake = c.b ?? 0; v.step(dt, env); tm += dt; ays.push(v.st.ay); peakAy = Math.max(peakAy, Math.abs(v.st.ay)); maxB = Math.max(maxB, Math.abs(Math.atan2(v.st.v, Math.max(v.st.u, 3)))); maxR = Math.max(maxR, Math.abs(v.st.r)); if (Math.round(tm / dt) % 30 === 0) trace.push(`${(v.st.u * 3.6).toFixed(0)}/${(v.st.ay / 9.81).toFixed(1)}/${((v.st.yaw * 180) / Math.PI).toFixed(0)}`); }
  const end = ays[ays.length - 1]; for (let i = 0; i < ays.length; i++) if (Math.abs(ays[i]) > 0.9 * Math.min(peakAy, Math.abs(end) || peakAy)) { t90 = i * dt; break; }
  console.log(name.padEnd(34), `t90 ${t90.toFixed(2)}s peak ${(peakAy / 9.81).toFixed(2)}g end ${(end / 9.81).toFixed(2)}g beta ${((maxB * 180) / Math.PI).toFixed(1)}° yaw ${maxR.toFixed(2)} x ${v.st.x.toFixed(1)} v ${(v.st.u * 3.6).toFixed(0)} | ${trace.slice(0, 9).join(' ')}`);
}
run('launch 0-?', 0, 6, () => ({ t: 1 }));
for (const k of [80, 140, 200, 280]) run(`hold left @${k} coast-hold`, k, 1.5, (_t, v) => ({ l: true, t: v.st.u * 3.6 < k ? 0.6 : 0.1 }));
for (const k of [120, 200, 280]) run(`tap 90ms @${k}`, k, 1.2, (tm) => ({ l: tm < 0.09, t: 0.4 }));
run('full throttle + full left @70', 70, 3, () => ({ l: true, t: 1 }));
run('  same, TC light', 70, 3, () => ({ l: true, t: 1 }), { tc: 1 });
run('  same, TC off, stab .2', 70, 3, () => ({ l: true, t: 1 }), { tc: 0, stability: 0.2 });
run('full brake + full left @250', 250, 2, () => ({ l: true, b: 1 }));
run('  no ABS', 250, 2, () => ({ l: true, b: 1 }), { abs: false });
run('lift mid-corner @200', 200, 2, (tm) => ({ l: true, t: tm < 0.8 ? 0.7 : 0 }));
run('slalom @220', 220, 3, (tm) => ({ l: tm % 1 < 0.5, r: tm % 1 >= 0.5, t: 0.7 }));
run('  slalom no assists', 220, 3, (tm) => ({ l: tm % 1 < 0.5, r: tm % 1 >= 0.5, t: 0.7 }), { steer: 0, tc: 0, stability: 0 });
run('brake 300→', 300, 3, () => ({ b: 1 }));
surf = 3; run('grass full left+gas @150', 150, 2.5, () => ({ l: true, t: 1 })); run('grass coast @200', 200, 3, () => ({}));
surf = 4; run('gravel coast @200', 200, 3, () => ({}));
