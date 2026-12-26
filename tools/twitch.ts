/** How jumpy is the car on keys? Short presses on a flat pad: npx tsx tools/twitch.ts */
import * as THREE from 'three';
import { TEAMS } from '../src/data/teams';
import { KeySteer, PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from '../src/sim/vehicle';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { CameraRig } from '../src/game/cameras';
import { DEFAULT_SETTINGS } from '../src/game/store';
const t = new Track(circuitById('marea')), pad = Object.create(t) as Track;
(pad as any).project = (x: number, z: number, _h: number, o: any) => Object.assign(o, { i: 0, s: 0, d: 0, x, z, y: 0, tx: 0, tz: 1, lx: 1, lz: 0, slope: 0, bank: 0, kappa: 0 });
(pad as any).surfaceAt = () => 0; (pad as any).corridor = (_s: number, _d: number, o: any) => { o[0] = -1e9; o[1] = 1e9; return o; }; (pad as any).pitWallAt = () => false;
const env: StepEnv = { track: pad, wet: 0, wetLine: 0, tyreWear: 0, damage: false }, dt = 1 / 120, D = 180 / Math.PI, dir = new THREE.Vector3();
export function press(kmh: number, hold: number, dur = 1.6, ks: { update(l: boolean, r: boolean, u: number, dt: number): number } = new KeySteer()) {
  const v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, 'M'), { ...PLAYER_ASSISTS }), c = v.st; c.temp.fill(98); c.u = c.speed = kmh / 3.6; c.gear = v.autoGearFor(c.u); c.ti = 0;
  const rig = new CameraRig(pad, () => ({ ...DEFAULT_SETTINGS, cameraShake: 0 })); let camYaw = 0, camRate = 0, camPeak = 0, camAcc = 0, ayPeak = 0, tPeak = 0, rPeak = 0, jerk = 0, was = 0, ay100 = 0, i = 0;
  for (let tm = 0; tm < dur; tm += dt, i++) {
    v.ctl.steer = ks.update(tm < hold, false, c.u, dt); v.ctl.throttle = c.u * 3.6 < kmh ? 0.7 : 0.15; v.ctl.brake = 0; v.step(dt, env);
    if (Math.abs(c.ay) > ayPeak) { ayPeak = Math.abs(c.ay); tPeak = tm; } rPeak = Math.max(rPeak, Math.abs(c.r)); jerk = Math.max(jerk, Math.abs(c.ay - was) / dt); was = c.ay; if (tm < 0.1) ay100 = Math.abs(c.ay);
    if (i % 2) { rig.update(c, dt * 2, null as any, false); rig.cam.getWorldDirection(dir); const y = Math.atan2(dir.x, dir.z), r = (y - camYaw) / (dt * 2); if (tm > 0.03) { camAcc = Math.max(camAcc, Math.abs(r - camRate) / (dt * 2)); camPeak = Math.max(camPeak, Math.abs(r)); } camRate = r; camYaw = y; }
  }
  return { turn: Math.abs(c.yaw) * D, shift: Math.abs(c.x), g: ayPeak / 9.81, tPeak, rate: rPeak * D, jerk: jerk / 9.81, g100: ay100 / 9.81, cam: camPeak * D, camAcc: camAcc * D };
}
if (process.argv[1]?.endsWith('twitch.ts')) for (const k of [80, 140, 200, 300]) for (const h of [0.05, 0.1, 0.2, 0.4, 1]) {
  const q = press(k, h); console.log(`${String(k).padStart(3)} km/h ${String(h * 1000).padStart(4)} ms | turned ${q.turn.toFixed(1).padStart(5)}°  moved ${q.shift.toFixed(1).padStart(5)} m | peak ${q.g.toFixed(2)} g at ${q.tPeak.toFixed(2)} s, ${q.g100.toFixed(2)} g after 0.1 s, ${q.jerk.toFixed(0).padStart(3)} g/s | car ${q.rate.toFixed(0).padStart(3)}°/s view ${q.cam.toFixed(0).padStart(3)}°/s, ${q.camAcc.toFixed(0)}°/s²`);
}
