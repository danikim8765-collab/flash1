import { approach, clamp, clamp01, lerp, smoothstep } from '../core/math';

/**
 * The steering wheel in the player's hand: where the mouse is, is where the wheel is.
 * The middle of the window is straight ahead. After a break the mouse lies anywhere, so wherever it lies counts as straight
 * at first; every movement then uses up a part of that error, until the middle is the middle again.
 */
export class MouseWheel {
  /** steering command -1..1 (left positive), what the car gets */
  value = 0;
  private x = 0; private off = 0; private known = false; private range = 340;
  /** cursor position and window width, px */
  move(x: number, width: number) {
    const at = x - width / 2; this.range = Math.min(width * 0.26, 380);
    if (!this.known) { this.known = true; this.x = this.off = at; return; }
    this.off = approach(this.off, 0, Math.abs(at - this.x) * 0.5); this.x = at;
  }
  /** straight ahead is here */
  center() { this.off = this.x; this.value = 0; }
  /** `quick`: the player's own taste, 1 = as designed, more = less travel to full lock */
  update(dt: number, speed: number, quick = 1): number {
    const p = clamp((this.x - this.off) / (this.range / quick), -1, 1), a = clamp01((Math.abs(p) - 0.025) / 0.975);
    // fine near the middle, where the car spends its time; hands take a moment to turn a real wheel, more so at speed
    this.value = approach(this.value, -Math.sign(p) * Math.pow(a, 1.4), dt * lerp(10, 6, smoothstep(15, 85, speed)));
    return this.value;
  }
}
