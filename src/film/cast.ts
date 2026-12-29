/**
 * The people in the garage of the loading film. Everybody has a job that follows the plot: the starter behind the car, four at the wheels who
 * get up and step back when the engine runs, one at the door who holds the car and waves it out, engineers at the screens. The bodies and the
 * sums that move them are those of the pit crew (render/car/person.ts). All places are in the garage's own space; `b` is the bay of our car (±1).
 */
import { clamp01, lerp, smoothstep } from '../core/math';
import { B, Poser, TW } from '../render/car/person';
import { CATCH, HALL } from './plot';

export interface Scene { t: number; fire: number; go: number; /** turns of the engine 0..1 */ rpm: number; /** the second car, seconds since it was waved out */ go2: number }
type P = readonly [number, number];
type H = readonly [number, number, number];
/** where hands are, from the body: left, up, forward */
const HANG: [H, H] = [[.25, .84, .08], [-.25, .84, .08]], CROSS: [H, H] = [[-.12, 1.20, .25], [.12, 1.17, .27]], TYPE: [H, H] = [[.17, 1.05, .43], [-.15, 1.05, .45]], PAD: [H, H] = [[.12, 1.12, .33], [-.10, 1.10, .30]], EAR: [H, H] = [[-.10, 1.16, .26], [-.16, 1.58, .05]], GUN: [H, H] = [[.10, .98, .30], [-.16, .92, .30]];
const mix = (a: H, c: H, k: number): H => [lerp(a[0], c[0], k), lerp(a[1], c[1], k), lerp(a[2], c[2], k)], ease = smoothstep, TAU = Math.PI * 2;

export interface Actor { /** cap and headset instead of a helmet */ bare: boolean; /** wears the colours of the second car's team */ other: boolean; /** 0..1 */ skin: number; play: (row: number, s: Scene) => void }
export class Cast {
  readonly data: Float32Array; readonly actors: Actor[] = []; private pose: Poser; private x: number; private o: number;
  constructor(private b: 1 | -1, low: boolean, duel: boolean) {
    this.x = b * HALL.bay; this.o = -this.x; const add = (bare: boolean, skin: number, play: Actor['play'], other = false) => { this.actors.push({ bare, skin, play, other: other && duel }); };
    add(false, .3, (r, s) => this.starter(r, s)); add(false, .6, (r, s) => this.doorman(r, s)); for (let w = 0; w < (low ? 2 : 4); w++) add(false, [.2, .8, .5, .1][w], (r, s) => this.wheelman(r, s, w));
    add(true, .4, (r, s) => this.engineer(r, s)); add(true, .9, (r, s) => this.listener(r, s)); if (!low) { add(true, .15, (r, s) => this.still(r, s, -b * 1.12, -10.0, b, TYPE, .14, 2)); add(true, .55, (r, s) => this.boss(r, s)); }
    add(false, .7, (r, s) => this.belts(r, s), true); if (!low) { add(false, .35, (r, s) => this.kneeler(r, s), true); add(true, .75, (r, s) => this.runner(r, s), true); add(true, .25, (r, s) => this.still(r, s, this.o + b * 1.95, -2.2, 0, PAD, .1, 5, Math.PI * .8 * b), true); }
    this.data = new Float32Array(TW * 4 * this.actors.length); this.pose = new Poser(this.data);
  }
  update(s: Scene) { this.actors.forEach((a, r) => a.play(r, s)); }
  /** where the feet of everybody stand: x, z */
  shoes(f: (row: number, x: number, z: number) => void) { for (let r = 0; r < this.actors.length; r++) for (const q of [B.ftL, B.ftR]) { const o = (r * TW + q * 3) * 4; f(r, this.data[o + 3], this.data[o + 11]); } }

  /** somebody on their feet: hands from the body, the weight going from one leg to the other */
  private up(r: number, x: number, z: number, yaw: number, hands: readonly [H, H], lean = .04, seed = 0, t = 0, look = 0, apart = .13) {
    const c = Math.cos(yaw), n = Math.sin(yaw), sway = Math.sin(t * .7 + seed * 2.1), dx = sway * .022, bob = Math.sin(t * 1.9 + seed) * .004, w = (h: H): [number, number, number] => [x + dx * c + h[0] * c + h[2] * n, h[1] + bob, z - dx * n - h[0] * n + h[2] * c], L = w(hands[0]), R = w(hands[1]);
    this.pose.person(r, x + dx * c, z - dx * n, yaw, .915 + bob, lean, apart - dx, .03, 0, -apart - dx, -.05, 0, L[0], L[1], L[2], R[0], R[1], R[2], look);
  }
  /** along a line of places, `m` metres from its start; still at both ends */
  private walk(r: number, way: P[], m: number, hands: readonly [H, H] | null, stop: () => void, end: () => void) {
    if (m <= 0) { stop(); return; } let i = 0, l = 0; for (; i < way.length - 1; i++) { l = Math.hypot(way[i + 1][0] - way[i][0], way[i + 1][1] - way[i][1]); if (m < l) break; m -= l; } if (i >= way.length - 1) { end(); return; }
    const k = m / l, x = lerp(way[i][0], way[i + 1][0], k), z = lerp(way[i][1], way[i + 1][1], k), yaw = Math.atan2(way[i + 1][0] - way[i][0], way[i + 1][1] - way[i][1]), f = (m / 1.36) * TAU, a = Math.sin(f), c = Math.cos(yaw), n = Math.sin(yaw), h = hands ?? [[.24, .90 + Math.max(0, -a) * .12, .05 - a * .24], [-.24, .90 + Math.max(0, a) * .12, .05 + a * .24]] as [H, H], w = (q: H): [number, number, number] => [x + q[0] * c + q[2] * n, q[1], z - q[0] * n + q[2] * c], L = w(h[0]), R = w(h[1]);
    this.pose.person(r, x, z, yaw, .90 + .02 * Math.cos(2 * f), .07, .09, a * .33, Math.max(0, Math.cos(f)) * .11, -.09, -a * .33, Math.max(0, -Math.cos(f)) * .11, L[0], L[1], L[2], R[0], R[1], R[2], 0);
  }
  /** on one knee, or half up from it (`k`), both hands at a point in the garage */
  private kneel(r: number, x: number, z: number, yaw: number, k: number, L: H, R: H, lean = .34) { this.pose.person(r, x, z, yaw, lerp(.50, .915, k), lerp(lean, .06, k), .15, lerp(.30, .04, k), 0, -.12, lerp(-.34, -.06, k), .06 * (1 - k), L[0], L[1], L[2], R[0], R[1], R[2], .1 * (1 - k)); }

  // ───────── our car
  /** crouches at the tail with the starter in the gearbox; when the engine has caught he pulls it out and gets out of the way */
  private starter(r: number, s: Scene) {
    const b = this.b, z0 = HALL.park - 3.18, f = s.fire - CATCH, pull = ease(.25, .7, f), x = this.x + b * .62, gx = this.x + b * (.02 + pull * .30), gz = z0 + .62 - pull * .42, shake = s.fire > 0 && f < .2 ? Math.sin(s.t * 90) * .004 : 0, yaw = -b * .55;
    if (f < 1.3) { const k = ease(.6, 1.3, f), gy = lerp(.34, .92, k); this.kneel(r, x + b * k * .2, z0 - .06, yaw * (1 - k * .5), k, [gx + b * .10, gy + .07 + shake, gz - .06], [gx - b * .06, gy + .03 + shake, gz - .20]); this.pose.bone(r, B.gun, gx, gy + shake, gz - .10, gx, gy, gz + .5, 0, 1, 0); return; }
    const way: P[] = [[x + b * .2, z0 - .06], [this.x + b * 1.9, z0 - .5], [this.x + b * 2.25, z0 - 1.5]], hold = (px: number, pz: number, y: number) => { const c = Math.cos(y), n = Math.sin(y); this.pose.bone(r, B.gun, px + n * .30, .95, pz + c * .30, px + n * .3, .3, pz + c * .3, n, 0, c); }, last = way[2];
    this.walk(r, way, (f - 1.3) * 1.25, GUN, () => this.up(r, way[0][0], way[0][1], yaw * .5, GUN, .1, 1, s.t), () => { const y = lerp(Math.PI, -b * .7, ease(3.4, 4.3, f)); this.up(r, last[0], last[1], y, GUN, .05, 1, s.t); hold(last[0], last[1], y); });
    if (f < 3.4) hold(lerp(way[0][0], last[0], clamp01((f - 1.3) / 2)), lerp(way[0][1], last[1], clamp01((f - 1.3) / 2)), 2.6 * b);
  }
  /** at the door, on the side the car does not turn to: the palm up as long as the lane is not free, then round with the arm */
  private doorman(r: number, s: Scene) {
    const b = this.b, back = ease(.5, 1.6, s.go), look = s.go < 0 ? ease(.35, .65, Math.sin(s.t * .8 + .6) * .5 + .5) : 0, x = this.x + b * (2.05 + back * .35), z = .55 + back * .2, inner = (h: H): H => [-b * h[0], h[1], h[2]];
    // while he waits he looks up the lane now and then, where the others come from
    const yaw = b * (3.46 - 1.2 * look + .5 * ease(0, .5, s.go) * (1 - ease(2.4, 3.4, s.go))), order = (near: H, far: H): [H, H] => (b > 0 ? [far, near] : [near, far]); // near: the hand on the side of the car
    if (s.go < 0) { this.up(r, x, z, yaw, order(inner([-.25, .86, .10]), inner([.30, 1.74 + Math.sin(s.t * 1.3) * .012, .30])), .03, 3, s.t); return; }
    // both arms swing out of the door and along the lane, three times, then a last nod
    const q = Math.sin(clamp01(s.go / 2.4) * Math.PI * 3), k = ease(0, .35, s.go) * (1 - ease(2.4, 3.0, s.go)); this.up(r, x, z, yaw, order(mix(inner([-.25, .86, .10]), inner([-.12 + .30 * q, 1.22 + .08 * q, .42]), k), mix(inner([.25, .86, .10]), inner([.10 + .42 * q, 1.34 + .10 * q, .46 - .12 * Math.abs(q)]), k)), .03 + .06 * k, 3, s.t);
  }
  /** one at each wheel: a last turn of the nut, then up and back to the wall */
  private wheelman(r: number, s: Scene, w: number) {
    const front = w < 2, g = (w % 2 ? -1 : 1) as 1 | -1, hz = HALL.park + (front ? 1.95 : -1.55), hx = this.x + g * .98, off = s.fire - CATCH * .4 - w * .13, k = ease(.1, .75, off), step = ease(.45, 1.5, off), wall = g === this.b, x = this.x + g * (1.58 + step * (wall ? .72 : .52)), z = hz - .10 + (front ? 0 : -.1) * step, yaw = -g * Math.PI / 2, idle = Math.sin(s.t * 2.2 + w) * .006, on = 1 - ease(0, .35, off), work = off < 0 ? Math.max(0, Math.sin(s.t * 1.6 + w * 1.9)) : 0;
    const nod = ease(.1, .5, s.go - .15 * w) * (1 - ease(1.8, 2.4, s.go)), y2 = yaw + g * .75 * step * (front ? 1 : -1) * (1 - nod * .4) + (s.go > 0 ? g * .5 * ease(1.2, 2.6, s.go) : 0), gx = hx + g * (.22 + (1 - on) * .3 + (1 - work) * .05 * on), gy = lerp(.95, .356, on * (1 - k)) + idle, c = Math.cos(y2), n = Math.sin(y2);
    if (step < 1 || k < 1) { this.kneel(r, x, z, lerp(yaw, y2, step), k, [gx + g * .12, gy + .02, z + .10], [gx + g * .04, gy - .08, z - .06 * g], .40); this.pose.bone(r, B.gun, gx, gy, lerp(hz, z, k), gx - g * (1 - k), gy - k, lerp(hz, z, k), 0, 1, 0); return; }
    const up: H = [-.24, 1.46, .34], h: [H, H] = [mix(GUN[0], HANG[0], .3), mix(GUN[1], up, nod)]; this.up(r, x, z, y2, h, .04, w, s.t); this.pose.bone(r, B.gun, x + n * .28 + c * .06, .92, z + c * .28 - n * .06, x + n * .28 + c * .06, .2, z + c * .28 - n * .06, n, 0, c);
  }
  /** with their back to the car at the screens of the island */
  private engineer(r: number, s: Scene) { const b = this.b, k = Math.sin(s.t * 6.1) * .012, q = Math.sin(s.t * 4.7) * .012; this.up(r, b * 1.10, -11.5, -b * Math.PI / 2, [[.17, 1.05 + k, .43], [-.15, 1.05 + q, .45]], .16, 1.4, s.t, .1); }
  /** turned to the car, a hand at the headset */
  private listener(r: number, s: Scene) { const b = this.b, k = ease(0, 1.5, s.go), e = ease(.2, .8, Math.sin(s.t * .5) * .5 + .5); this.up(r, b * 1.16, -9.35, b * lerp(1.15, .45, k), [EAR[0], mix(EAR[1], CROSS[1], e)], .03, 4, s.t); }
  private boss(r: number, s: Scene) { const b = this.b, k = ease(.6, 2.6, s.go), y = b * lerp(-2.3, -.9, k); this.up(r, this.x + b * 2.42, -1.75, y, CROSS, -.02, 6, s.t); }
  private still(r: number, s: Scene, x: number, z: number, side: number, h: [H, H], lean: number, seed: number, yaw = side * Math.PI / 2) { this.up(r, x, z, yaw, h, lean, seed, s.t); }

  // ───────── the other bay
  /** helps the driver of the other car with the belts, and steps away before that one leaves */
  private belts(r: number, s: Scene) {
    const g = -this.b, x0 = this.o - g * 1.12, z = HALL.park + .15, off = ease(-1.6, -.4, s.go2), yaw = g * Math.PI / 2, a = Math.sin(s.t * 2.6) * .05, x = x0 - g * off * .85;
    if (off < 1) { this.pose.person(r, x, z, yaw, .87, lerp(.62, .05, off), .16, .05, 0, -.16, -.14, 0, this.o - g * lerp(.10, 1.4, off), lerp(.78, .95, off), z + .14 + a * (1 - off), this.o - g * lerp(.16, 1.45, off), lerp(.80, .95, off), z - .10 - a * (1 - off), .3 * (1 - off)); return; }
    this.up(r, x, z, yaw * .6, HANG, .04, 7, s.t);
  }
  private kneeler(r: number, s: Scene) {
    const g = this.b, off = ease(-2, -.9, s.go2), x = this.o - g * (1.55 + off * .7), hz = HALL.park + 1.95, gx = this.o - g * (1.20 + off * .5), wk = Math.max(0, Math.sin(s.t * 1.1)) * .06, gy = lerp(.36, .95, off); this.kneel(r, x, hz - .1, g * Math.PI / 2, off, [gx - g * .12 + g * wk, gy + .03, hz + .08], [gx - g * .02 + g * wk, gy - .08, hz - .04], .40); this.pose.bone(r, B.gun, gx + g * wk, gy, hz, gx + g * wk + g * (1 - off), gy - off, hz, 0, 1, 0);
  }
  /** something always has to be fetched: back and forth behind the island */
  private runner(r: number, s: Scene) {
    const b = this.b, A: P = [this.o - b * 1.9, -8.2], C: P = [this.o - b * 1.9, -12.9], D: P = [this.o + b * 1.6, -13.7], len = 4.7 + Math.hypot(3.5, .8), T = 17, q = s.t % (2 * T), there = q < T, m = (there ? q : q - T) * 1.2 - 2.4, way: P[] = there ? [A, C, D] : [D, C, A], a = way[0], e = way[2];
    this.walk(r, way, Math.min(m, len + .1), PAD, () => this.up(r, a[0], a[1], there ? 0 : Math.PI, PAD, .06, 8, s.t), () => this.up(r, e[0], e[1], there ? Math.PI : 0, PAD, .06, 8, s.t));
  }
}
