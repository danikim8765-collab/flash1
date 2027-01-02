import { clamp } from '../core/math';

// iOS requires the permission prompt to originate in a user gesture.
let granted = false;
export async function requestTilt() {
  const api = window.DeviceOrientationEvent as (typeof DeviceOrientationEvent & {
    requestPermission?: () => Promise<string>;
  }) | undefined;
  if (!api || !window.isSecureContext) return false;
  try {
    granted = !api.requestPermission || await api.requestPermission() === 'granted';
  } catch { granted = false; }
  return granted;
}

const rad = Math.PI / 180;
/** Gravity along screen-right, independent of portrait/landscape or compass heading. */
export function rollDegrees(beta: number, gamma: number, angle: number) {
  const b = beta * rad, a = angle * rad;
  const right = Math.cos(b) * Math.sin(gamma * rad) * Math.cos(a) + Math.sin(b) * Math.sin(a);
  return Math.asin(clamp(right, -1, 1)) / rad;
}

/** A stale sensor must never leave a car turning. Calibrate again on resume/rotation. */
export class Tilt {
  private neutral?: number;
  private angle?: number;
  private last = -Infinity;
  private position = .5;
  reset() { this.neutral = undefined; this.last = -Infinity; this.position = .5; }
  sample(beta: number, gamma: number, angle: number, now: number) {
    if (![beta, gamma, angle].every(Number.isFinite)) return;
    if (this.angle !== angle || now - this.last > 1000) this.reset();
    this.angle = angle;
    this.last = now;
    const roll = rollDegrees(beta, gamma, angle);
    this.neutral ??= roll;
    // Use the same centre dead zone, progressive response and stops as the thumb bar.
    this.position = clamp(.5 + (roll - this.neutral) / 60, 0, 1);
  }
  read(now: number) { return now - this.last > 1000 ? undefined : this.position; }
  private receive = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    this.sample(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0, performance.now());
  };
  start() {
    this.reset();
    if (granted || !(window.DeviceOrientationEvent && 'requestPermission' in window.DeviceOrientationEvent))
      window.addEventListener('deviceorientation', this.receive);
  }
  stop() {
    window.removeEventListener('deviceorientation', this.receive);
    this.reset();
  }
}
