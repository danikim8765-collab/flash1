/**
 * The story of the loading film in numbers, without a picture: the way of the car out of its garage (Route), and what happens when,
 * seen from where (Plot). Loading takes as long as it takes, so the plot has a middle that can be stretched: the engine is running, the
 * crew holds the car, the cameras change. Only when the end is near is the car waved out.
 */
import { clamp, clamp01, lerp, mod, smoothstep, wrapAngle } from '../core/math';
import { blankSample, type Track } from '../track/track';

/** the garage in its own space: y up, z out of the door to the lane, x along the lane, to the right for somebody who looks in (that is with the lap where the pits lie on its left, against it where they lie on its right). `bay`: how far from the middle a car stands */
export const HALL = { half: 6.8, door: 3.7, h: 4.3, depth: 15.6, bay: 3.4, park: -5.7, slab: 4.7, eave: 1.8 } as const;
/** the axle that does not steer, behind the middle of the car, and the distance between the axles */
const REAR = 1.55, BASE = 3.5;
/** pit lane at the limiter, m/s */
export const LIMIT = 80 / 3.6;

export interface Spot { x: number; y: number; z: number; tx: number; tz: number; slope: number; yaw: number; s: number; /** wheel angle */ steer: number; /** place in the garage's own space */ gx: number; gz: number; turn: number }
export const blankSpot = (): Spot => ({ x: 0, y: 0, z: 0, tx: 0, tz: 1, slope: 0, yaw: 0, s: 0, steer: 0, gx: 0, gz: 0, turn: 0 });

/** where the garage of a team stands, and which way out of it the race runs */
export interface Hall { s: number; d: number; x: number; y: number; z: number; /** outward, and along the lap */ ox: number; oz: number; lx: number; lz: number; slope: number; side: 1 | -1 }
export function hallOf(t: Track, team: number): Hall {
  const p = t.pit, s = p.boxS[team] ?? p.boxS[0], q = t.at(s, p.side * p.garageD), o = -p.side;
  return { s, d: p.garageD, x: q.x, y: q.y, z: q.z, ox: q.lx * o, oz: q.lz * o, lx: q.tx, lz: q.tz, slope: q.slope, side: p.side };
}

/** the part of the lap that is built for the film (build.ts); nobody drives further */
export const setEnd = (t: Track) => Math.min(1150, t.length - 620);
/** heights along a line of points, taken from the road next to it: where the lane leaves one side of the road for the other they must not jump */
export function heights(t: Track, X: ArrayLike<number>, Z: ArrayLike<number>): Float64Array {
  const n = X.length, Y = new Float64Array(n), q = blankSample(); let hint = -1; for (let i = 0; i < n; i++) { t.project(X[i], Z[i], hint, q); hint = q.i; Y[i] = q.y; }
  for (let k = 0; k < 4; k++) for (let i = 1, a = Y[0]; i < n - 1; i++) { const y = (a + Y[i] * 2 + Y[i + 1]) / 4; a = Y[i]; Y[i] = y; } return Y;
}

const STEP = 0.25;
/** the way out: straight through the door, round into the lane, down the lane, back on the lap. Everything by metres driven */
export class Route {
  /** metres driven when: the nose is through the door, the turn begins, the car is straight in the lane, the limit ends */
  readonly door: number; readonly bend: number; readonly lane: number; readonly free: number;
  /** offset along the lane, distance out of the door, heading (0 out, π/2 along the lap), wheel angle */
  private u: number[] = []; private w: number[] = []; private a: number[] = []; private k: number[] = [];
  private end: number; private smp = blankSample();
  /** `bay`: 1 = the bay the race runs away from (first out), -1 = the other */
  constructor(private track: Track, readonly hall: Hall, readonly bay: 1 | -1 = 1) {
    const p = track.pit, out = p.garageD - p.laneD, L = 3.4, R = clamp(out + 0.7 - L / 2, 6.2, 9.4), arc = (R * Math.PI) / 2 - L;
    // the rear axle draws the line; the turn is measured once and then put where it ends in the lane
    const turn: [number, number, number, number][] = []; let x = 0, z = 0, a = 0; const n = Math.ceil((arc + 2 * L) / STEP);
    for (let i = 0; i <= n; i++) { const q = (i * (arc + 2 * L)) / n, h = (arc + 2 * L) / n, c = Math.min(1, q / L, Math.max(0, (arc + 2 * L - q) / L)) / R; turn.push([x, z, a, c]); a += c * h; x += Math.sin(a) * h; z += Math.cos(a) * h; }
    const last = turn[turn.length - 1], fix = Math.PI / 2 / last[2], z0 = out - last[1], u0 = -bay * HALL.bay, from = HALL.park - REAR;
    for (let q = from; q < z0; q += STEP) { this.u.push(u0); this.w.push(q); this.a.push(0); this.k.push(0); }
    this.bend = this.u.length * STEP; this.door = -HALL.park - 2.9; for (const [tx, tz, ta, tk] of turn) { this.u.push(u0 + tx); this.w.push(z0 + tz); this.a.push(ta * fix); this.k.push(tk); }
    this.lane = (this.u.length - 1) * STEP; this.end = this.u.length - 1; this.free = this.lane + mod(p.s2 - (hall.s + this.u[this.end]), track.length); this.road(hall.s + this.u[this.end] + REAR);
  }
  /** from the end of the turn on: down the lane, back on the lap and round it, as points one step apart */
  private road(from: number) {
    const t = this.track, p = t.pit, L = t.length, q = this.smp, X: number[] = [], Z: number[] = [], put = (x: number, z: number) => { const n = X.length; if (!n || Math.hypot(x - X[n - 1], z - Z[n - 1]) > 1.2) { X.push(x); Z.push(z); } };
    const end = from + mod(p.s3 - from, L), pr = t.pitRoad; let s = from; for (; s < from + 6; s += 2) { t.at(mod(s, L), p.side * p.laneD, q); put(q.x, q.z); }
    if (pr) { const n = X.length - 1; let k = 0, best = 1e18; for (let i = 0; i < pr.n; i++) { const e = (pr.x[i] - X[n]) ** 2 + (pr.z[i] - Z[n]) ** 2; if (e < best) { best = e; k = i; } } for (let i = k + 1; i < pr.n; i++) put(pr.x[i], pr.z[i]); t.project(X[X.length - 1], Z[Z.length - 1], -1, q); s = end + mod(q.s - p.s3 + L / 2, L) - L / 2 + 3; }
    else for (; s < end; s += 2) { t.at(mod(s, L), p.side * t.pitPathD(mod(s, L)), q); put(q.x, q.z); }
    const d0 = t.project(X[X.length - 1], Z[Z.length - 1], -1, q).d, s0 = s, s1 = Math.min(s0 + 760, s0 + mod(setEnd(t) - 170 - s0, L)); for (; s < s1; s += 2) { t.at(mod(s, L), lerp(d0, t.line[t.idx(mod(s, L))], smoothstep(s0, s0 + 140, s)), q); put(q.x, q.z); }
    for (let k = 0; k < 8; k++) for (let i = 2; i < X.length - 1; i++) { X[i] += ((X[i - 1] + X[i + 1]) / 2 - X[i]) * 0.5; Z[i] += ((Z[i - 1] + Z[i + 1]) / 2 - Z[i]) * 0.5; }
    const Y = heights(t, X, Z); let run = 0, i = 0; const rows: number[] = []; let hint = -1;
    for (let m = 0; i < X.length - 2; m += STEP) { while (i < X.length - 2 && m > run + Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i])) { run += Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i]); i++; } const g = Math.min(1, (m - run) / (Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i]) || 1)), x = lerp(X[i], X[i + 1], g), z = lerp(Z[i], Z[i + 1], g); if (!(rows.length % 7)) { t.project(x, z, hint, q); hint = q.i; rows.push(x, z, lerp(Y[i], Y[i + 1], g), q.tx, q.tz, q.slope, q.s); } }
    this.lap = Float64Array.from(rows);
  }
  private lap = new Float64Array(0);
  /** negative metres run on straight behind the parked car: that is where the camera stands */
  at(m: number, o: Spot): Spot {
    const t = this.track, h = this.hall, L = t.length, q = this.smp; let u: number, w: number, a: number, k: number;
    if (m >= this.lane) {
      const R = this.lap, n = R.length / 7, f = clamp((m - this.lane) / STEP, 0, n - 10), i = Math.floor(f), g = f - i, v = (c: number, j = i) => R[j * 7 + c] + (R[j * 7 + 7 + c] - R[j * 7 + c]) * g, W = 8, dir = (j: number) => { const e = Math.min(n - 1, j + W), b = Math.max(0, j - W); return Math.atan2(R[e * 7] - R[b * 7], R[e * 7 + 1] - R[b * 7 + 1]); };
      const y0 = dir(i), y1 = y0 + wrapAngle(dir(i + 1) - y0), bow = wrapAngle(dir(Math.min(n - 1, i + 14)) - y0) / (14 * STEP), l = Math.hypot(v(3), v(4)) || 1;
      o.x = v(0); o.z = v(1); o.y = v(2); o.tx = v(3) / l; o.tz = v(4) / l; o.slope = v(5); o.s = R[i * 7 + 6]; o.yaw = lerp(y0, y1, g); o.steer = clamp(Math.atan(bow * BASE), -0.35, 0.35); const dx = o.x - h.x, dz = o.z - h.z; o.gx = (dx * h.lx + dz * h.lz) * h.side; o.gz = dx * h.ox + dz * h.oz; o.turn = Math.PI / 2; return o;
    }
    const f = m / STEP, i = clamp(Math.floor(f), 0, this.end - 1), g = m < 0 ? 0 : f - i; u = lerp(this.u[i], this.u[i + 1], g); w = lerp(this.w[i], this.w[i + 1], g) + Math.min(0, m); a = lerp(this.a[i], this.a[i + 1], g); k = lerp(this.k[i], this.k[i + 1], g);
    u += Math.sin(a) * REAR; w += Math.cos(a) * REAR; const p = t.at(mod(h.s + u, L), h.side * (h.d - w), q);
    // out of the door and along the lap, turned by how far round the car is
    const dx = h.ox * Math.cos(a) + h.lx * Math.sin(a), dz = h.oz * Math.cos(a) + h.lz * Math.sin(a);
    o.x = p.x; o.y = p.y; o.z = p.z; o.tx = p.tx; o.tz = p.tz; o.slope = p.slope; o.s = h.s + u; o.yaw = Math.atan2(dx, dz); o.steer = Math.atan(BASE * k) * h.side; o.gx = u * h.side; o.gz = w; o.turn = a; return o;
  }
  /** metres one can drive before the way ends */
  get length() { return this.lane + (this.lap.length / 7 - 12) * STEP; }
  /** how fast it goes here: at walking pace through the door, gently round, then up to the limiter, and flat out where the limit ends */
  pace(m: number): number { return m < this.bend ? 3.3 : m < this.lane - 3 ? 4.5 : m < this.free ? LIMIT : 62; }
  /** seconds from being waved out until the car runs straight in the lane */
  get out() { return 0.9 + this.bend / 3.1 + (this.lane - this.bend) / 4.4; }
}

/** let the clutch bite, roll, turn, then away. Whoever still waits after a whole kilometre sees the last part of it again: true when the car was put back */
export function drive(r: { m: number; v: number }, R: Route, dt: number, k = 1): boolean {
  const want = R.pace(r.m) * k, up = r.m < R.lane - 3 ? 2.3 : r.v < 9 ? 6.5 : 8.5; r.v += clamp(want - r.v, -7 * dt, up * dt); r.m += r.v * dt;
  if (r.m <= R.length - 12) return false; r.m -= Math.min(520, R.length - R.free - 60); return true;
}

/** launch: behind the parked car, where the menu left off · nose, side, tail, helmet, door: the broadcast in the garage · lane: from the pit wall as it comes out · trail: behind it */
export type View = 'launch' | 'nose' | 'side' | 'tail' | 'helmet' | 'door' | 'lane' | 'trail' | 'front';
const ROUND: View[] = ['nose', 'tail', 'side', 'door', 'helmet'], HOLD: Record<View, number> = { launch: 3.6, nose: 4.4, side: 4.0, tail: 3.8, helmet: 3.4, door: 4.2, lane: 3.5, trail: 1e9, front: 4.2 };

export class Plot {
  /** seconds: since the first picture, since the starter was pressed, since the car was waved out (below zero: not yet), since loading was done */
  t = 0; fire = -1; go = -1; over = -1;
  view: View = 'launch'; seen = 0; /** counts up with every cut */ cuts = 0;
  private x = 0; private last = 0; private next = 0;
  /** `hint`: how long loading took here last time, seconds. `quick`: hardly anything is left to load. `lead`: seconds that had passed before the first picture. `out`: seconds the car needs from its place into the lane */
  constructor(private o: { hint: number; quick: boolean; lead?: number; out: number }) { if (o.hint < 2.6) o.quick = true; if (o.quick) this.fire = 0.9; this.brisk = o.quick || o.hint < 9; }
  /** little time: the starter is on at once and nobody waits for long, so that one still sees the car go out of the door */
  private brisk: boolean;
  /** share of the loading time that is over, 0..1 */
  feed(x: number) { if (x > this.x) { this.x = x; this.last = this.t; } if (x >= 1 && this.over < 0) this.over = 0; }
  /** what this loading will have taken: at first what it took last time, more and more what it shows */
  get total(): number { const run = this.t + (this.o.lead ?? 0), seen = this.x > 0.02 ? (this.last + (this.o.lead ?? 0)) / this.x : 0, k = smoothstep(0.12, 0.6, this.x); return Math.max(seen ? lerp(this.o.hint, seen, k) : this.o.hint, run); }
  get left(): number { return this.over >= 0 ? 0 : Math.max(0, this.total - this.t - (this.o.lead ?? 0)); }
  /** how much of it is behind us, for the bar: never back, never quite there before it is true */
  get part(): number { if (this.over >= 0) return 1; const run = this.t + (this.o.lead ?? 0); return (this.most = Math.max(this.most, clamp01(Math.max(this.x, Math.min(run / this.total, this.x + 0.12) * 0.97)))); }
  private most = 0;
  step(dt: number) {
    this.t += dt; this.seen += dt; if (this.over >= 0) this.over += dt; if (this.fire >= 0) this.fire += dt; if (this.go >= 0) this.go += dt;
    if (this.fire < 0 && this.t > (this.brisk ? 0.2 : 0.55)) this.fire = 0;
    // enough time for the way out, not much more: then the car is in the lane when the race is ready
    const lead = this.o.out + 0.9; if (this.go < 0 && this.fire > (this.brisk ? 1.1 : 1.5) && (this.o.quick || this.over >= 0 || this.left <= lead)) this.released();
    if (this.go < 0) { const over = this.seen - HOLD[this.view]; if (over > 0 && (this.left - lead > 1.9 || over > 2)) this.cut(ROUND[this.next++ % ROUND.length]); return; }
    // no picture is shorter than one takes to look at it, whatever loading does
    if (this.view === 'launch' || this.view === 'trail' || this.seen < 1.1) return;
    if (this.waved) { this.waved = false; this.cut(this.left > 5.4 ? 'nose' : 'trail'); } else if (this.view === 'nose') { if (this.seen > 2.05 || this.left < 2.6) this.cut(this.left > 3.6 ? 'lane' : 'trail'); }
    else if (this.seen > HOLD[this.view] || this.left < 2.6) this.cut('trail');
  }
  /** the car was let go while a camera of the broadcast was on it */
  private waved = false;
  private released() { this.go = 0; this.waved = this.view !== 'launch'; }
  /** somebody waits so long that the car comes past here a second time: seen from ahead, one does not notice where it was put back */
  again() { this.cut('front'); }
  private cut(v: View) { this.view = v; this.seen = 0; this.cuts++; }
}

/** The engine by the seconds since the starter was pressed and since the car was waved out: turns 0..1 and what the starter motor does. The picture, the sound and the people all go by this. */
export const CATCH = 0.85;
export function engine(fire: number, go: number, kmh = 0): { rpm: number; crank: number; on: number } {
  if (fire < 0) return { rpm: 0, crank: 0, on: 0 }; const f = fire - CATCH, crank = f < 0 ? smoothstep(0, 0.25, fire) : 1 - smoothstep(0, 0.35, f); if (f < 0) return { rpm: 0.06 * smoothstep(0, 0.5, fire), crank, on: 0 };
  // it catches with a bark, falls to a hunting idle, and gets a blip now and then while it waits
  const bark = 0.5 * Math.exp(-f * 3.2) * smoothstep(0, 0.12, f), w = mod(f - 1.9, 4.3), blip = f > 1.9 && go < 0 ? 0.42 * smoothstep(0, 0.1, w) * Math.exp(-Math.max(0, w - 0.1) * 4.2) + 0.30 * smoothstep(0.45, 0.55, w) * Math.exp(-Math.max(0, w - 0.55) * 4.6) : 0;
  const roll = go < 0 ? 0 : 0.16 * smoothstep(0, 0.35, go) * (1 - smoothstep(0.9, 1.8, go)) + clamp01(kmh / 80) * 0.5;
  return { rpm: Math.min(1, 0.2 + 0.012 * Math.sin(f * 9) + bark + blip + roll), crank, on: smoothstep(0, 0.1, f) };
}
