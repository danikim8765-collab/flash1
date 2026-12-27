import { approach, clamp, lerp, smoothstep } from '../core/math';

/**
 * The steering wheel in the player's hand. It is turned by how far the mouse moves, not by where it lies, and at full lock
 * it is at its end stop: pushing on does nothing, and the first movement back already turns it back.
 * Every pixel of hand is the same bit of wheel, from the middle to the stop.
 */
export class MouseWheel {
  /** steering command -1..1 (left positive), what the car gets */
  value = 0;
  /** px from straight ahead, and how long the hand has been still */
  private x = 0; private idle = 0; private range = 340;
  /** the hand moved by dx px, right positive, in a window this wide */
  move(dx: number, width: number) { this.range = Math.min(width * 0.26, 380); this.x += dx; if (dx) this.idle = 0; }
  /** straight ahead is here */
  center() { this.x = this.value = 0; }
  /** `quick`: the player's own taste, 1 = as designed, more = less travel to full lock */
  update(dt: number, speed: number, quick = 1): number {
    const stop = this.range / quick; this.x = clamp(this.x, -stop, stop);
    // nobody can feel a wheel that is two pixels off: left alone, almost straight becomes straight
    this.idle += dt; if (this.idle > 0.2 && Math.abs(this.x) < stop * 0.04) this.x = approach(this.x, 0, stop * 0.08 * dt);
    // hands take a moment to turn a real wheel, more so at speed
    this.value = approach(this.value, -this.x / stop, dt * lerp(10, 6, smoothstep(15, 85, speed)));
    return this.value;
  }
}
