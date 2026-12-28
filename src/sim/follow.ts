import { clamp, wrapAngle } from '../core/math';
import { blankSample, type Track } from '../track/track';
import { tyreShapeInv, type Vehicle } from './vehicle';

const p = blankSample();
/**
 * Steering command (-1..1) that takes the car toward lateral offset `offAt(sAhead)`.
 * Pure pursuit on a speed-dependent look-ahead, converted to the tyre-force fraction the car needs.
 */
export function steerToward(veh: Vehicle, track: Track, offset: (sampleIndex: number) => number, wet: number, look = 1): number {
  const c = veh.st, u = Math.max(c.u, 4);
  const La = (4.5 + 0.24 * u) * look;
  const s = c.s + La, i = track.idx(s);
  track.at(s, offset(i), p);
  return steerAt(veh, p.x, p.z, wet);
}

/** the same toward a point in the world */
export function steerAt(veh: Vehicle, x: number, z: number, wet: number): number {
  const c = veh.st, u = Math.max(c.u, 4);
  const dx = x - c.x, dz = z - c.z, dist = Math.hypot(dx, dz) || 1;
  // aim relative to the velocity direction, so drift angle is already accounted for
  const vel = c.yaw + Math.atan2(c.v, u);
  const err = wrapAngle(Math.atan2(dx, dz) - vel);
  const k = (2 * Math.sin(clamp(err, -1.4, 1.4))) / dist;
  const ayWant = u * u * k;
  const cap = veh.maxLat(u, wet) * 0.985;
  return tyreShapeInv(clamp(ayWant / cap, -1, 1)) ;
}

/** Throttle/brake toward a target speed. Returns signed pedal: >0 throttle, <0 brake. */
export function pedalToward(veh: Vehicle, target: number, cruise = false): number {
  const e = target - veh.st.u;
  if (e > 0.3) return clamp(cruise ? e * 0.6 : 0.35 + e * 0.8, 0, 1);
  if (e > -0.4) return 0.22;
  if (e > -1.2) return 0;
  return -clamp((-e - 0.8) * 0.34, 0.08, 1);
}
