/** Springs that can change their mind: a new target keeps the speed, so a movement is never cut off, only redirected. */
export class Spring {
  v = 0;
  /** w = how fast (1/s; it has arrived after about 4.5 / w seconds), z = damping: 1 glides in, below 1 swings past once */
  constructor(public x = 0, public w = 7, public z = 1) {}
  set(x: number) { this.x = x; this.v = 0; return this; }
  /** exact solution, so any frame time gives the same curve */
  step(to: number, dt: number, w = this.w): number {
    const d = this.x - to, z = this.z;
    if (Math.abs(d) < 1e-6 && Math.abs(this.v) < 1e-6) { this.x = to; this.v = 0; return to; }
    if (z >= 1) {
      const e = Math.exp(-w * dt), t = (this.v + w * d) * dt;
      this.x = to + (d + t) * e; this.v = (this.v - w * t) * e;
    } else {
      const q = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(q * dt), s = Math.sin(q * dt);
      this.x = to + e * (d * c + ((this.v + z * w * d) / q) * s);
      this.v = e * (this.v * c - ((this.v * z * w + w * w * d) / q) * s);
    }
    return this.x;
  }
}
/** 0..1 with soft ends, for moves of a fixed length */
export const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * k * (k * (k * 6 - 15) + 10));
/** leaves at once, lands softly */
export const easeOut = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 - (1 - k) ** 4);
