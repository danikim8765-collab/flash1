/**
 * The player's hand on the car. Any screen that lets one walk round it has one: a shot says where the camera stands by itself
 * (shot.ts), this says how far the hand has turned it from there. Going round, over and nearer; what may be done is the screen's
 * `reach`. It knows nothing of pointers (ui/turn.ts) and nothing of three, so it can be tried without either.
 */
import { clamp, smoothstep } from '../core/math';
import { blankShot, type Shot } from './shot';

/** what a screen allows: up and down, and how near (metres of air left before the bodywork; 0 = it stays where it is) */
export interface Reach { over: boolean; air: number }
/** the menu is there: only round, so the car stays above the tiles */
export const MENU: Reach = { over: false, air: 0 };
/** nothing but the car */
export const LOOK: Reach = { over: true, air: 1 };

/** half the size of the car with its wheels, and its middle */
const HALF = [1, .53, 2.68] as const, MID = [0, .53, .3] as const;
/** how far to the sides one can look from the middle: to the front wing, the rear wing, the wheels */
const FOCUS = [[-.85, .85], [.15, .95], [-2.1, 2.7]] as const;
/** 1/s: how closely the car follows the finger. A little behind: it evens out fingers and frames that do not keep step, and gives it weight */
const FOLLOW = 28, NEARER = 18;
/** a flick dies away: with the speed (s), and by this much every second, so that it does come to rest. Top speed, rad/s */
const RUN = .36, DRAG = .5, TOP = 7.5;
/** rad for a finger that moves as far as the picture is high: once across a wide screen is once round */
const TURN = 3.5, TILT = 2;
const LOW = -.3, HIGH = 1.36, EYE = .16;

export class Turntable {
  reach: Reach = MENU;
  /** how far from the screen's own shot */
  yaw = 0; private tilt = 0; private zoom = 0; private f = [0, 0, 0];
  /** where the hand wants it */
  private to = { yaw: 0, tilt: 0, zoom: 0, f: [0, 0, 0] };
  /** still running after a flick, rad/s */
  private v = 0; private vt = 0;
  /** 0 = nobody holds it */
  private held = false;
  /** somebody had it in the hand since the screen was opened */
  touched = false;
  // the last picture: what a finger on it means
  private own: Shot = blankShot(); private now: Shot = blankShot(); private tan = .23; private aspect = 1.6; private far = 10; private gap = 10; private least = 1;

  get moving(): boolean { return this.held || !!this.v || !!this.vt; }
  grab(): void { this.held = this.touched = true; this.v = this.vt = 0; this.to.yaw = this.yaw; this.to.tilt = this.tilt; }
  /** moves are in picture heights, to the right and down */
  drag(dx: number, dy: number): void {
    const k = this.ease(); this.touched = true; this.to.yaw -= dx * TURN * k; if (!this.reach.over) return;
    this.to.tilt = clamp(this.to.tilt + dy * TILT * k, LOW - this.own.el, HIGH - this.own.el);
  }
  /** k times as large, round a place in the picture (-1..1 from the middle, up is +) */
  pinch(k: number, x: number, y: number): void {
    if (!this.reach.air || !(k > 0)) return; this.touched = true; const was = this.gapAt(this.to.zoom), steps = Math.log(Math.max(1.01, this.far / this.least));
    this.to.zoom = clamp(this.to.zoom + Math.log(k) / steps, 0, 1); const d = was - this.gapAt(this.to.zoom); this.aside((x - this.now.x) * this.aspect * this.tan * d, (y - this.now.y) * this.tan * d);
  }
  /** along the car, for two fingers that move together */
  slide(dx: number, dy: number): void { if (!this.reach.air) return; const d = 2 * this.tan * this.gapAt(this.to.zoom); this.aside(-dx * d, dy * d); }
  /** the hand lets go at this speed (picture heights a second), and the car runs on by its own weight. 0, 0 = it stays with the finger */
  release(vx: number, vy: number): void {
    if (!this.held) return; this.held = false; const k = this.ease(), v = clamp(-vx * TURN * k, -TOP, TOP), t = this.reach.over ? clamp(vy * TILT * k, -TOP / 3, TOP / 3) : 0;
    if (Math.abs(v) > .15) this.v = v; if (Math.abs(t) > .15) this.vt = t;
  }
  step(dt: number): void {
    const k = 1 - Math.exp(-FOLLOW * dt), n = 1 - Math.exp(-NEARER * dt), t = this.to, near = (a: number, b: number, q: number) => (Math.abs(b - a) < 1e-5 ? b : a + (b - a) * q);
    if (this.v) { const [x, v] = coast(this.v, dt); this.yaw += x; this.v = v; t.yaw = this.yaw; } else this.yaw = near(this.yaw, t.yaw, k);
    if (this.vt) { const [x, v] = coast(this.vt, dt), q = clamp(this.tilt + x, LOW - this.own.el, HIGH - this.own.el); this.vt = q === this.tilt + x ? v : 0; this.tilt = t.tilt = q; } else this.tilt = near(this.tilt, t.tilt, k);
    this.zoom = near(this.zoom, t.zoom, n); for (let i = 0; i < 3; i++) this.f[i] = near(this.f[i], t.f[i], n);
  }
  /** the shot as the hand has turned it. `tan` = half the height of the picture at one metre. The result is used again by the next call */
  view(s: Shot, tan: number, aspect: number): Shot {
    const o = this.now, T = [s.tx, s.ty, s.tz]; Object.assign(this.own, s); Object.assign(o, s); this.tan = tan; this.aspect = aspect; o.az = s.az + this.yaw;
    if (!this.reach.air && !this.reach.over && !this.zoom && !this.tilt) { this.gap = this.far = this.least = 1; return o; }
    o.el = clamp(s.el + this.tilt, Math.min(s.el, LOW), HIGH); this.bound(this.f, this.zoom); this.bound(this.to.f, this.to.zoom); for (let i = 0; i < 3; i++) T[i] += this.f[i]; o.tx = T[0]; o.ty = T[1]; o.tz = T[2];
    const skin = this.hull(T, o.az, o.el); this.far = Math.max(1, s.r - skin); this.least = Math.min(this.far, this.hull(T, o.az, o.el, this.reach.air) - skin); this.gap = this.gapAt(this.zoom); o.r = skin + this.gap;
    // the eye stays over the floor
    const low = (EYE - o.ty) / o.r; if (Math.sin(o.el) < low) o.el = Math.asin(Math.min(.9, low)); return o;
  }
  /** is there car at this place of the picture? */
  hits(x: number, y: number): boolean {
    const s = this.now, sa = Math.sin(s.az), ca = Math.cos(s.az), se = Math.sin(s.el), ce = Math.cos(s.el), r = (x - s.x) * this.aspect * this.tan, u = (y - s.y) * this.tan;
    const d = [-sa * ce + ca * r - sa * se * u, -se + ce * u, -ca * ce - sa * r - ca * se * u], e = [s.tx + sa * ce * s.r, s.ty + se * s.r, s.tz + ca * ce * s.r]; let a = 0, b = Infinity;
    for (let i = 0; i < 3; i++) { const q = 1 / (d[i] || 1e-9), m = (MID[i] - HALF[i] - e[i]) * q, n = (MID[i] + HALF[i] - e[i]) * q; a = Math.max(a, Math.min(m, n)); b = Math.min(b, Math.max(m, n)); } return a < b;
  }
  /** somebody else has the picture now (ShotRig.adopt): from here on the hand has turned nothing */
  rest(): void { this.yaw = this.tilt = this.zoom = this.v = this.vt = 0; this.f = [0, 0, 0]; this.to = { yaw: 0, tilt: 0, zoom: 0, f: [0, 0, 0] }; this.held = this.touched = false; }
  /** how fast it still runs, rad/s */
  get spin(): number { return this.v; }

  /** from near by the same finger moves a shorter way over the car */
  private ease(): number { return Math.pow(clamp(this.gap / this.far, 0, 1), .7); }
  private gapAt(z: number): number { return this.far * Math.pow(this.least / this.far, z); }
  private aside(r: number, u: number): void { const s = this.now, sa = Math.sin(s.az), ca = Math.cos(s.az), se = Math.sin(s.el), f = this.to.f; f[0] += ca * r - sa * se * u; f[1] += Math.cos(s.el) * u; f[2] += -sa * r - ca * se * u; this.bound(f, this.to.zoom); }
  /** the further away, the more the whole car is the subject */
  private bound(f: number[], zoom: number): void { const k = smoothstep(0, .3, zoom), T = [this.own.tx, this.own.ty, this.own.tz]; for (let i = 0; i < 3; i++) f[i] = clamp(f[i], Math.min(0, FOCUS[i][0] - T[i]) * k, Math.max(0, FOCUS[i][1] - T[i]) * k); }
  /** how far it is from a place in the car to its outside, toward the camera. A box with soft edges, so that one walks round its corners, not into them. Nobody looks out through the floor: from low down it ends at the sides. `air` = the box is so much bigger all round: nearer than that nobody gets, also along the side */
  private hull(T: number[], az: number, el: number, air = 0): number {
    const d = [Math.sin(az) * Math.cos(el), Math.max(0, Math.sin(el)), Math.cos(az) * Math.cos(el)]; let q = 0; for (let i = 0; i < 3; i++) q += Math.pow(Math.abs(d[i]) / Math.max(.05, HALF[i] + air - Math.sign(d[i]) * (T[i] - MID[i])), 8); return Math.pow(q, -1 / 8);
  }
}
/** a turn that runs out: speed v now, after dt. The exact solution, so every frame rate gives the same curve */
function coast(v: number, dt: number): [number, number] {
  const s = Math.sign(v), a = Math.abs(v), c = DRAG * RUN, end = RUN * Math.log((a + c) / c), t = Math.min(dt, end), e = Math.exp(-t / RUN);
  return [s * ((a + c) * RUN * (1 - e) - c * t), dt >= end ? 0 : s * ((a + c) * e - c)];
}
