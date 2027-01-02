import { approach, clamp, clamp01, lerp, smoothstep } from '../core/math';
import type { Controls } from '../core/types';

/** A trackpad can add a fine pointer to iPadOS, including in desktop mode. */
export function touchDevice() {
  return (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)
    || (navigator.maxTouchPoints > 1 && /iPad|Mac/.test(navigator.platform));
}

/** Fractions of the control, measured from the left and from the bottom respectively. */
export function wheelAt(x: number) {
  const d = 1 - x * 2;
  return Math.sign(d) * Math.pow(clamp01((Math.abs(d) - .06) / .8), 1.45);
}
export function pedalAt(y: number) { return clamp01(y / .82); }

export class TouchInput {
  wheel = .5;
  throttle = 0;
  brake = 0;
  boost = false;
  overtake = false;
  drs = false;
  look = false;
  shift = 0;
  private steer = 0;

  clear() {
    this.wheel = .5;
    this.throttle = this.brake = this.steer = this.shift = 0;
    this.look = this.boost = this.overtake = this.drs = false;
  }

  read(o: Controls, dt: number, speed: number) {
    // Same lock-to-lock speed as the analogue stick, including at high speed.
    this.steer = approach(this.steer, wheelAt(this.wheel), dt * lerp(9, 5, smoothstep(15, 85, speed)));
    o.steer = clamp(this.steer, -1, 1);
    o.brake = this.brake;
    o.throttle = this.throttle;
    o.boost = this.boost || this.overtake;
    o.drs = this.drs;
    o.shift = this.shift;
    this.shift = 0;
  }
}

/** Grab anywhere on the rim without a jump. Crossing twelve o'clock or the
 * atan2 seam is continuous. Ignore changes of angle near the axle. */
export class ThumbWheel {
  private angle?: number;
  private turn = 0;
  reset() { this.angle = undefined; this.turn = 0; }
  move(x: number, y: number) {
    if (Math.hypot(x, y) < .22) this.angle = undefined;
    else {
      const angle = Math.atan2(y, x);
      if (this.angle !== undefined) {
        const delta = angle - this.angle;
        this.turn = clamp(this.turn + Math.atan2(Math.sin(delta), Math.cos(delta)), -Math.PI / 2, Math.PI / 2);
      }
      this.angle = angle;
    }
    return this.turn;
  }
}
