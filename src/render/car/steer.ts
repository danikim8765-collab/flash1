/**
 * How far the front wheels are seen to turn. What the tyres really do is too little to see: at speed they work within 7 degrees,
 * and once the car has begun to turn they point almost straight ahead again, however hard the driver is still turning.
 * So the picture adds more of what the driver asks for, on top of where the wheels really point. Nothing here is read by the physics.
 */
import { clamp, damp, lerp, smoothstep } from '../../core/math';
import type { CarState } from '../../core/types';
import { CAR } from '../../sim/spec';

/** the furthest a front wheel is drawn turned, rad: beyond it the tyre runs into the steering arm (tests/steer.test.ts) */
export const LOCK = 0.315;
/** up to here angles are shown as they are, from here on they approach the lock */
const KNEE = 0.2;
/** how much of the driver's demand is added: nothing at parking speed, where the real angle is large already */
const MORE = 2.5, SLOW = 4, FAST = 24;
/** most the driver ever asks of the tyres (rad of slip); a blow from the side can look like more */
const ASK = 0.15;
/** 1/s: quick enough to belong to the key, slow enough not to flicker with it */
const FOLLOW = 13;

const soft = (a: number) => { const m = Math.abs(a), k = LOCK - KNEE; return m <= KNEE ? a : Math.sign(a) * (KNEE + k * (1 - Math.exp((KNEE - m) / k))); };

/** where the front wheels should be seen to point, rad, + = left */
export function wantedLook(c: CarState): number {
  // the wheel is off, or about to be: the crew needs it straight
  if (c.pit.phase === 'box') return 0;
  // angle between the wheels and the way the front axle is going: this is what the driver holds with the steering wheel
  const ask = c.steerAngle - Math.atan2(c.v + CAR.a * c.r, Math.max(Math.abs(c.u), 3.5));
  return soft(c.steerAngle + clamp(ask, -ASK, ASK) * MORE * smoothstep(SLOW, FAST, c.u));
}
export const followLook = (now: number, c: CarState, dt: number) => damp(now, wantedLook(c), FOLLOW, dt);

/**
 * the steering wheel in the driver's hands for wheels seen at this angle: three quarters of a turn in a hairpin, a hand's breadth at speed.
 * + = left like everything lateral. The column axis (body.ts STEER_AXIS) points at the driver, so a positive angle about it is anticlockwise to their eyes: no sign to add anywhere.
 */
export const handsFor = (look: number, speed: number) => clamp(look * lerp(6.8, 2.8, smoothstep(SLOW, FAST, speed)), -2.1, 2.1);

/** yaw of front wheel `sgn` (1 left, -1 right) that a crash has bent by `bent` rad and that has rolled to `spin`: it still steers, but from where the blow left it */
export function wheelYaw(look: number, sgn: number, bent: number, spin: number): number {
  if (!bent) return look;
  const wobble = 0.25 * bent, room = LOCK - wobble;
  return clamp(look + sgn * bent * 0.8, -room, room) + sgn * wobble * Math.cos(spin);
}
