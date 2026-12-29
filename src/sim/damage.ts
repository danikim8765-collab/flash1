/**
 * What crashes do to the cars: dents, scratches, parts that hang loose, and parts that come off and tumble over the road.
 *
 * Everything here follows from one list of events (`log`) and the clock: the race adds to the list, a replay runs through it
 * again and gets the same dents and the same tumbling wings. It is all for the eye and the ear. The only damage a driver
 * feels is `CarState.wingDamage`, and that belongs to the session.
 */
import type { Emitter } from '../core/events';
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import { MARKS, PART, PARTS, type CarDamage, type CarState, type Crash, type Piece, type RaceEvents, type Touch } from '../core/types';
import { blankSample, type Track } from '../track/track';
import { CAR } from './spec';

/** Every number that decides how hard is hard. Speeds in m/s of closing speed. */
export const HURT = {
  /** below this only the paint suffers */
  dent: 3.5,
  /** depth of a dent: up to `deep` metres, two thirds of it after `per` m/s more */
  deep: 0.36, per: 13,
  /** what a side of the front wing has taken when the endplate goes, and when the outer half follows (the same numbers since the wing could first break) */
  end: 0.35, wing: 0.7,
  /** rear wing and mirrors: from which speed, and how much per m/s */
  rearFrom: 4, rear: 0.065, mirrorFrom: 3, mirror: 0.09, shakeFrom: 10, shake: 0.035,
  wheelFrom: 9, wheel: 0.007, wheelMax: 0.13,
  /** loose parts on the road at once, and how often one is run over before it is in splinters */
  pieces: 24, kicks: 4,
};
const HW = CAR.halfWidth, NOSE = CAR.noseX, TAIL = -CAR.tailX;
/** the widest the bodywork gets along the car: [forward, half width]. A dent has to start at the skin, not at the collision box */
const SKIN: [number, number][] = [[2.95, 0.08], [2.9, 0.5], [2.84, 0.95], [2.4, 0.964], [2.3, 0.3], [1.2, 0.3], [0.92, 0.34], [0.62, 0.76], [0.3, 0.81], [-0.4, 0.8], [-0.8, 0.71], [-1.15, 0.58], [-1.6, 0.54], [-1.85, 0.515], [-2.33, 0.51]];
/** what the parts weigh in at: half sizes and middle, for the left side */
const BOX: { h: [number, number, number]; c: [number, number, number] }[] = [];
BOX[PART.EndL] = { h: [0.05, 0.125, 0.245], c: [0.945, 0.17, 2.62] };
BOX[PART.WingL] = { h: [0.33, 0.12, 0.245], c: [0.64, 0.165, 2.62] };
BOX[PART.Rear] = { h: [0.5, 0.34, 0.24], c: [0, 0.625, -2.09] };
BOX[PART.MirrorL] = { h: [0.12, 0.05, 0.045], c: [0.5, 0.73, 0.66] };
/** the outermost points of each part (car space, left side): what touches the road when it lies there */
const FEET: [number, number, number][][] = [];
FEET[PART.EndL] = [[0.86, 0.045, 2.37], [0.95, 0.045, 2.37], [0.9, 0.05, 2.86], [0.955, 0.05, 2.8], [0.95, 0.3, 2.36], [0.93, 0.17, 2.75]];
FEET[PART.WingL] = [[0.32, 0.08, 2.88], [0.32, 0.065, 2.78], [0.32, 0.22, 2.5], [0.94, 0.26, 2.46], [0.94, 0.09, 2.8], [0.94, 0.15, 2.57], [0.6, 0.1, 2.84]];
FEET[PART.Rear] = [0.52, -0.52].flatMap((x): [number, number, number][] => [[x, 0.285, -2.14], [x, 0.285, -1.84], [x * 0.85, 0.968, -2.33], [x * 0.85, 0.968, -1.94], [x * 0.94, 0.85, -2.34]]);
FEET[PART.MirrorL] = [[0.63, 0.75, 0.65], [0.62, 0.7, 0.66], [0.3, 0.652, 0.7], [0.3, 0.652, 0.66], [0.46, 0.785, 0.62], [0.62, 0.78, 0.62], [0.6, 0.78, 0.69]];
FEET[PART.EndR] = FEET[PART.EndL]; FEET[PART.WingR] = FEET[PART.WingL]; FEET[PART.MirrorR] = FEET[PART.MirrorL];
BOX[PART.EndR] = BOX[PART.EndL]; BOX[PART.WingR] = BOX[PART.WingL]; BOX[PART.MirrorR] = BOX[PART.MirrorL];

export const makeDamage = (): CarDamage => ({
  rev: 0, dents: new Float32Array(MARKS * 8), nDents: 0, scuffs: new Float32Array(MARKS * 8), runs: new Float32Array(MARKS), nScuffs: 0,
  part: new Float32Array(PARTS), wheel: new Float32Array(4), jolt: 0, joltT: -99, joltSide: 0, rub: 0, rubX: 0, rubZ: 0,
});
const mend = (m: CarDamage) => { m.rev++; m.nDents = m.nScuffs = 0; m.part.fill(0); m.wheel.fill(0); m.jolt = 0; m.joltT = -99; m.rub = 0; };
const copy = (m: CarDamage, from: CarDamage) => {
  const rev = m.rev + 1; m.dents.set(from.dents); m.scuffs.set(from.scuffs); m.runs.set(from.runs); m.part.set(from.part); m.wheel.set(from.wheel);
  Object.assign(m, { ...from, rev, dents: m.dents, scuffs: m.scuffs, runs: m.runs, part: m.part, wheel: m.wheel });
};
/** 0..1 how much there is to rattle on this car */
export function looseness(m: CarDamage): number {
  let a = 0; for (let i = 0; i < PARTS; i++) { const p = m.part[i]; if (p > LOOSE && p < 1) a = Math.max(a, (0.35 + 0.65 * p) * (i === PART.Rear ? 1 : i >= PART.MirrorL ? 0.45 : 0.8)); }
  return a;
}
/** from here on a part moves */
export const LOOSE = 0.1;
export const isWhole = (m: CarDamage) => !m.nDents && !m.nScuffs && m.part.every((p) => p === 0) && m.wheel.every((p) => p === 0);

type Entry = { t: number } & ({ k: 'hit'; e: Crash } | { k: 'fix'; car: number } | { k: 'kick'; id: number; v: [number, number, number]; w: [number, number, number] } | { k: 'gone'; id: number });
/** repeatable dice */
const dice = (seed: number) => { let x = (Math.imul(seed + 1, 2654435761) ^ 0x5bd1e995) >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };

/** half width of the bodywork at a place along the car */
function skinAt(z: number): number {
  if (z >= SKIN[0][0]) return SKIN[0][1];
  for (let i = 1; i < SKIN.length; i++) if (z >= SKIN[i][0]) { const a = SKIN[i - 1], b = SKIN[i]; return lerp(b[1], a[1], (z - b[0]) / (a[0] - b[0])); }
  return SKIN[SKIN.length - 1][1];
}

/** which part of a car meets a flat wall whose normal (world, pointing at the car) is (nx, nz) */
export function wallTouch(c: CarState, nx: number, nz: number, wing: number): Touch {
  const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), f = nx * sy + nz * cy, l = nx * cy - nz * sy, W = 0.2, af = Math.abs(f), al = Math.abs(l);
  const end = f < 0 ? NOSE : TAIL, px = -clamp(l / W, -1, 1) * HW, pz = af > W ? end : end * (af / W);
  return { car: c.id, px, pz, nx: l, nz: f, flat: 1 - smoothstep(0.04, 0.3, Math.min(af, al)), wing, ...poseOf(c) };
}
/** a point on the road (world), and the push (world) this car got there */
export function carTouch(c: CarState, x: number, z: number, nx: number, nz: number, flat: number, wing: number): Touch {
  const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), dx = x - c.x, dz = z - c.z, f = nx * sy + nz * cy, l = nx * cy - nz * sy;
  let px = clamp(dx * cy - dz * sy, -HW, HW), pz = clamp(dx * sy + dz * cy, TAIL, NOSE);
  if (Math.abs(f) > Math.abs(l)) pz = f < 0 ? NOSE : TAIL; else px = l < 0 ? HW : -HW;
  return { car: c.id, px, pz, nx: l, nz: f, flat, wing, ...poseOf(c) };
}
const poseOf = (c: CarState) => { const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw); return { x: c.x, y: c.y, z: c.z, yaw: c.yaw, vx: c.u * sy + c.v * cy, vz: c.u * cy - c.v * sy }; };
/** where a touch is in the world, at the height of the bodywork */
export const spotOf = (t: Touch) => { const sy = Math.sin(t.yaw), cy = Math.cos(t.yaw); return { x: t.x + cy * t.px + sy * t.pz, y: t.y + 0.35, z: t.z + cy * t.pz - sy * t.px }; };
/** did this car hit with its front? Only then does the front wing pay */
export const noseFirst = (t: Touch) => t.pz > -0.6 && (t.nz < -0.5 || t.pz > 1.7 || t.flat > 0.5);

export class DamageModel {
  readonly pieces: Piece[] = [];
  private log: Entry[] = []; private next = 0;
  /** what had happened before the log begins (a race picked up in the middle), and how many entries that took: they are the seed of the dice */
  private base: { t: number; ids: number; dmg: CarDamage[]; pieces: Piece[] } | null = null; private past = 0;
  private t = 0; private quiet = false; private ids = 0;
  private lastPair = new Map<number, { t: number; force: number }>();
  private smp = blankSample(); private cor: [number, number] = [0, 0];
  constructor(private track: Track, private cars: CarState[], private events: Emitter<RaceEvents>) {}

  // ───────────────────────── what the race reports
  /**
   * A contact at time t. Contacts last for many steps: one that goes on is a single blow, unless it suddenly gets worse.
   * `make` is only called for contacts that count.
   */
  contact(t: number, a: number, b: number, force: number, slide: number, make: () => Crash) {
    const key = (a + 1) * 64 + b + 1, was = this.lastPair.get(key), rub = force < 1.2;
    if (rub && slide < 6) return;
    if (was && t >= was.t && t - was.t < (rub ? 0.2 : 0.14) && (rub || force < was.force * 1.25)) return;
    if (this.log.length > 9000 && force < HURT.dent) return; // a very long race: the paint is gone anyway
    this.lastPair.set(key, { t, force: rub ? 0 : force });
    const e = make(); e.rub = rub; this.log.push({ t, k: 'hit', e });
  }
  /** new parts, fresh paint */
  fix(car: number, t: number) { if (!isWhole(this.cars[car].dmg) || this.cars[car].dmg.rub) this.log.push({ t, k: 'fix', car }); }
  /** nothing ever happened */
  reset() { this.ids = 0; this.log.length = 0; this.base = null; this.past = 0; this.next = 0; this.pieces.length = 0; this.lastPair.clear(); this.t = 0; for (const c of this.cars) mend(c.dmg); }
  /** the driver goes back to time `to`: what happened since has not happened. `now` = the race clock, which runs on */
  rewind(to: number, now: number) { this.log = this.log.filter((e) => e.t <= to); this.lastPair.clear(); this.seek(now); }

  /** cars running over parts that lie on the road */
  sweep(t: number) {
    for (const p of this.pieces) {
      if (t - p.kickT < 0.7 || t - p.t0 < 0.8) continue;
      for (const c of this.cars) {
        const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 9.5 || c.speed < 4 || c.retired) continue;
        const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), l = dx * cy - dz * sy, f = dx * sy + dz * cy;
        if (Math.abs(l) > HW + p.h[0] * 0.5 || f > NOSE || f < TAIL || p.y - c.y > 0.7 || p.y - c.y < -3) continue; // (far below: it lies on the road under a bridge)
        const r = dice((this.past + this.log.length) * 31 + p.id), vx = c.u * sy + c.v * cy, vz = c.u * cy - c.v * sy, k = 0.35 + 0.5 * r(), side = (l > 0 ? 1 : -1) * (1 + 0.09 * c.speed) * (0.4 + r());
        const up = (1.2 + 0.05 * c.speed) * (0.5 + r()), w = 3 + c.speed * 0.22;
        if (p.kicks + 1 >= HURT.kicks) this.log.push({ t, k: 'gone', id: p.id });
        else this.log.push({ t, k: 'kick', id: p.id, v: [vx * k + cy * side, up, vz * k - sy * side], w: [(r() - 0.5) * 2 * w, (r() - 0.5) * 2 * w, (r() - 0.5) * 2 * w] });
        p.kickT = t; break;
      }
    }
  }

  // ───────────────────────── time
  /** the clock everything here has been worked out for */
  get now() { return this.t; }
  /** run on to time t, telling everybody what happens on the way */
  advance(t: number) {
    const L = this.log;
    while (this.next < L.length && L[this.next].t <= t) { const e = L[this.next++]; this.roll(e.t); this.apply(e, this.past + this.next); }
    this.roll(t); this.t = t;
    for (const c of this.cars) { const m = c.dmg; if (m.rub > 0) m.rub = t - m.joltT < 0.24 ? m.rub : 0; }
  }
  /** jump to time t without a sound */
  seek(t: number) {
    this.quiet = true; this.next = 0; this.pieces.length = 0; this.ids = 0;
    const b = this.base; this.t = b ? b.t : 0;
    if (b) { this.cars.forEach((c, i) => copy(c.dmg, b.dmg[i])); this.ids = b.ids; this.pieces.push(...b.pieces.map((p) => structuredClone(p))); } else for (const c of this.cars) mend(c.dmg);
    this.advance(t); this.quiet = false;
  }
  /** everything up to now is history: later jumps in time start from here, not from an empty road */
  settle() {
    this.past += this.log.length; this.log.length = 0; this.next = 0;
    this.base = { t: this.t, ids: this.ids, dmg: this.cars.map((c) => structuredClone(c.dmg)), pieces: this.pieces.map((p) => structuredClone(p)) };
    for (const c of this.cars) c.dmg.rev++;
  }
  /** a replay's clock: runs on as long as it runs on, otherwise jumps */
  play(t: number) { if (t < this.t || t - this.t > 0.5) this.seek(t); else this.advance(t); }

  private apply(e: Entry, seed: number) {
    if (e.k === 'fix') { mend(this.cars[e.car].dmg); return; }
    if (e.k === 'hit') {
      const off = [this.bruise(e.e.a, e.e, e.t, seed * 2), e.e.b ? this.bruise(e.e.b, e.e, e.t, seed * 2 + 1) : 0];
      if (!this.quiet) this.events.emit('crash', e.e);
      off.forEach((mask, i) => { if (mask) this.tearOff(mask, i ? e.e.b! : e.e.a, i ? e.e.a : e.e.b, e.e.force, e.t, seed * 2 + i); });
      return;
    }
    const i = this.pieces.findIndex((p) => p.id === e.id), p = this.pieces[i]; if (!p) return;
    p.kickT = e.t; p.kicks++; p.rest = false; p.was[0] = 1e9;
    if (e.k === 'kick') { p.vx = e.v[0]; p.vy = e.v[1]; p.vz = e.v[2]; p.wx = e.w[0]; p.wy = e.w[1]; p.wz = e.w[2]; p.y += 0.03; }
    else this.pieces.splice(i, 1);
    if (!this.quiet) this.events.emit('clatter', { piece: p, speed: 9, broken: e.k === 'gone' });
  }

  // ───────────────────────── bodywork
  /** marks one car; returns the parts that this blow takes off (bit per PART) */
  private bruise(t: Touch, e: Crash, now: number, seed: number): number {
    const m = this.cars[t.car].dmg, f = e.force * (t.protection ?? 1), left = t.px >= 0, side = left ? 1 : -1, across = Math.abs(t.nx) > 0.6, P = m.part;
    m.rev++; m.joltT = now;
    if (e.rub) { m.jolt=0; m.rub = clamp01(e.slide / 45); m.rubX = side * HW; m.rubZ = t.pz; }
    else { m.jolt = f; m.joltSide = Math.abs(t.px) < 0.3 ? 0 : side; if (e.slide > 8 && t.flat > 0.4) { m.rub = clamp01(e.slide / 60) * 0.7; m.rubX = side * HW; m.rubZ = t.pz; } }

    // where the marks go: a whole flank against a wall touches at the front wing, the sidepod and the rear wing
    const zs = across && t.flat > 0.35 ? (t.pz > 0.9 ? [2.62, 0.05] : t.pz < -0.8 ? [-2.1, 0.0] : [2.62, 0.05, -2.1]) : [t.pz], share = zs.length > 1 ? 0.8 : 1;
    const depth = f > HURT.dent ? HURT.deep * (1 - Math.exp(-(f - HURT.dent) / HURT.per)) : 0;
    for (const z0 of zs) {
      let x = t.px, z = z0, y = 0.3, give = 1, most = 0.38, r = 0.34 + 0.008 * f, span = 0;
      if (across) {
        z = clamp(z, -2.2, 2.7); x = side * skinAt(z); y = z > 2.2 ? 0.17 : z > -1.1 ? 0.42 : 0.5;
        if (z > 2.2) { give = 0.75; most = 0.24; } else if (z > 0.85) { give = 0.4; most = 0.1; } else if (z > -1.1) { give = 1; most = 0.25; } else { give = 0.7; most = 0.18; }
        span = 0.25 + 0.75 * t.flat * (z > 0.85 || z < -1.1 ? 0.3 : 1);
      } else if (z > 0) {
        // a corner of the nose, or all of it
        x = Math.abs(t.nx) > 0.25 ? side * 0.9 : t.px * 0.8; z = 2.95 - 0.13 * Math.abs(x); y = 0.22; give = 1.15; span = 0.2 + 0.75 * t.flat;
      } else { z = -2.34; x = clamp(t.px, -0.45, 0.45); y = 0.5; give = 0.8; most = 0.28; span = 0.2 + 0.5 * t.flat; r += 0.08; }
      if (depth) this.dent(m, x, y, z, r, t.nx, t.nz, Math.min(most, depth * give * share), span, most);
      const run = clamp01(e.slide / (e.slide + 2.2 * f + 4)), amount = e.rub ? 0.16 + 0.16 * clamp01(e.slide / 50) : clamp01(0.2 + 0.019 * f + 0.004 * e.slide);
      this.scuff(m, x, y, z, 0.24 + 0.012 * Math.min(f, 22) + (e.rub ? 0.02 : 0), -t.nx, -t.nz, amount * share, span + run * 0.35, run);
    }

    // ── parts
    const was = P.slice(); let off = 0;
    const front = t.pz > 1.2 || (!across && t.nz < 0) || (across && t.flat > 0.35 && t.pz > -0.6), rear = !front && (t.pz < -1.6 || t.nz > 0.5) || (across && t.flat > 0.35 && t.pz < 0.6);
    if (front && !e.rub) {
      const cost = t.wing + 0.012 * Math.max(0, f - 4), reach = t.flat * HW, L = across ? +left : smoothstep(0.05, 0.6, reach + t.px), R = across ? +!left : smoothstep(0.05, 0.6, reach - t.px);
      P[PART.EndL] += (cost * L) / HURT.end; P[PART.WingL] += (cost * L) / HURT.wing; P[PART.EndR] += (cost * R) / HURT.end; P[PART.WingR] += (cost * R) / HURT.wing;
    }
    if (rear) P[PART.Rear] += Math.max(0, f - HURT.rearFrom) * HURT.rear * (across ? 0.6 : 1);
    if (!e.rub) for (const [i, s] of [[PART.MirrorL, 1], [PART.MirrorR, -1]] as const) {
      const near = across && s === side ? 1 - smoothstep(0.7, 2, Math.abs((t.flat > 0.35 ? 0.65 : t.pz) - 0.65)) : 0;
      P[i] += Math.max(0, f - HURT.mirrorFrom) * HURT.mirror * near + Math.max(0, f - HURT.shakeFrom) * HURT.shake * (0.6 + 0.8 * dice(seed * 7 + i)());
    }
    if (across || Math.abs(t.nx) > 0.35) for (const w of [left ? 0 : 1, left ? 2 : 3]) {
      const near = t.flat > 0.35 && across ? 0.7 : 1 - smoothstep(0.5, 1.8, Math.abs(t.pz - (w < 2 ? CAR.a : -CAR.b)));
      m.wheel[w] = Math.min(HURT.wheelMax, m.wheel[w] + Math.max(0, f - HURT.wheelFrom) * HURT.wheel * near);
    }
    for (let i = 0; i < PARTS; i++) if ((P[i] = Math.min(1, P[i])) >= 1 && was[i] < 1) off |= 1 << i;
    // the endplate hangs on the wing: when that goes, so does whatever is still on it
    for (const [w, n] of [[PART.WingL, PART.EndL], [PART.WingR, PART.EndR]] as const) if (P[w] >= 1 && was[w] < 1 && was[n] < 1) { P[n] = 1; off |= 1 << n; }
    return off;
  }
  /** a dent next to an old one makes that one worse */
  private dent(m: CarDamage, x: number, y: number, z: number, r: number, nx: number, nz: number, deep: number, span: number, most: number) {
    const D = m.dents; let at = -1, bd = 0.55;
    for (let i = 0; i < m.nDents; i++) { const o = i * 8, d = Math.hypot(D[o] - x, D[o + 2] - z), same = D[o + 4] * nx + D[o + 5] * nz; if (same > 0.75 && d < bd) { bd = d; at = o; } }
    if (at < 0 && m.nDents === MARKS) for (let i = 0, b = 9; i < MARKS; i++) if (D[i * 8 + 6] < b) { b = D[i * 8 + 6]; at = i * 8; if (b > deep) at = -2; }
    if (at === -2) return;
    if (at >= 0) {
      const old = D[at + 6], k = deep / (deep + old + 1e-6);
      D[at] = lerp(D[at], x, k); D[at + 2] = lerp(D[at + 2], z, k); D[at + 3] = Math.max(D[at + 3], r); D[at + 6] = Math.min(most, Math.hypot(old, deep) + 0.25 * Math.min(old, deep)); D[at + 7] = Math.max(D[at + 7], span);
      const a = lerp(D[at + 4], nx, k), b = lerp(D[at + 5], nz, k), l = Math.hypot(a, b) || 1; D[at + 4] = a / l; D[at + 5] = b / l; return;
    }
    D.set([x, y, z, r, nx, nz, deep, span], m.nDents++ * 8);
  }
  private scuff(m: CarDamage, x: number, y: number, z: number, r: number, ox: number, oz: number, amount: number, span: number, run: number) {
    const D = m.scuffs; let at = -1, bd = 0.5;
    for (let i = 0; i < m.nScuffs; i++) { const o = i * 8, d = Math.hypot(D[o] - x, D[o + 2] - z); if (D[o + 4] * ox + D[o + 5] * oz > 0.7 && d < bd) { bd = d; at = i; } }
    if (at < 0 && m.nScuffs === MARKS) { let b = 9; for (let i = 0; i < MARKS; i++) if (D[i * 8 + 6] < b) { b = D[i * 8 + 6]; at = i; } }
    if (at >= 0) { const o = at * 8, k = amount / (amount + D[o + 6]); D[o + 3] = Math.max(D[o + 3], r); D[o + 6] = Math.min(0.95, D[o + 6] + amount * 0.45); D[o + 7] = Math.max(D[o + 7], span); m.runs[at] = lerp(m.runs[at], run, k); return; }
    m.runs[m.nScuffs] = run; D.set([x, y, z, r, ox, oz, amount, span], m.nScuffs++ * 8);
  }

  /** where the dents push a point of a wing: the same sum the car shader does (render/car/wreck.ts), without the folds */
  private bent(m: CarDamage, p: [number, number, number]) {
    const D = m.dents, [ox, oy, oz] = p;
    for (let i = 0; i < m.nDents; i++) {
      const o = i * 8, nx = D[o + 4], nz = D[o + 5], qx = ox - D[o], qy = oy - D[o + 1], qz = oz - D[o + 2], a = qx * nx + qz * nz, b = qz * nx - qx * nz; let deep = D[o + 6], L = 2.4 * deep + 0.16;
      if (nz < -0.6 && D[o + 2] > 2) { const out = smoothstep(0.26, 0.5, Math.abs(ox)); L = lerp(L, Math.min(L, 0.5), out); deep = Math.min(deep, lerp(deep, 0.24, out)); }
      if (a > L) continue; const bb = Math.max(Math.abs(b) - D[o + 7], 0), k = deep * Math.exp(-(bb * bb + 0.6 * qy * qy) / (D[o + 3] * D[o + 3])) * (a < 0 ? 1 : 1 - a / L) * 0.85; p[0] += nx * k; p[2] += nz * k;
    }
  }

  // ───────────────────────── parts on their own
  private tearOff(mask: number, t: Touch, by: Touch | null, force: number, now: number, seed: number) {
    const m = this.cars[t.car].dmg, r = dice(seed * 13 + 5), sy = Math.sin(t.yaw), cy = Math.cos(t.yaw);
    for (const group of [[PART.WingL, PART.EndL], [PART.WingR, PART.EndR], [PART.Rear], [PART.MirrorL], [PART.MirrorR]]) {
      const main = group.find((i) => mask & (1 << i)); if (main === undefined) continue;
      let bits = 0; for (const i of group) if (mask & (1 << i)) bits |= 1 << i;
      const b = BOX[main], right = main === PART.WingR || main === PART.EndR || main === PART.MirrorR, cx = right ? -b.c[0] : b.c[0], big = main === PART.Rear ? 0.6 : 1;
      // squeezed out sideways between the car and whatever it hit, and up; never through the car
      const keep = 0.55 + 0.35 * r(), push = force * (0.1 * r() - 0.03) * big, away = -t.nz * cx + t.nx * b.c[2], side = Math.abs(away) > 0.2 ? Math.sign(away) : r() < 0.5 ? -1 : 1, out = side * (0.9 + force * (0.08 + 0.13 * r())) * big;
      const px = t.nx * push - t.nz * out, pz = t.nz * push + t.nx * out, up = (1.4 + 0.13 * force * r()) * big + 0.8, w = (3 + 0.45 * force) * big;
      const feet: number[] = []; for (const i of group) if (bits & (1 << i)) for (const [x, y, z] of FEET[i]) { const q: [number, number, number] = [right ? -x : x, y, z]; this.bent(m, q); feet.push(...q); }
      // a crushed part is smaller, and its middle is somewhere else
      const mid = [0, 0, 0] as [number, number, number], half = [0, 0, 0] as [number, number, number];
      for (let k = 0; k < 3; k++) { let lo = 9, hi = -9; for (let i = k; i < feet.length; i += 3) { lo = Math.min(lo, feet[i]); hi = Math.max(hi, feet[i]); } mid[k] = (lo + hi) / 2; half[k] = Math.max(0.03, (hi - lo) / 2); }
      for (let i = 0; i < feet.length; i++) feet[i] -= mid[i % 3];
      // a rear wing knocked off by the car behind is not left hanging in the air for that car to drive through: it is thrown along, up and out
      const thrown = by && main === PART.Rear, from = thrown && Math.hypot(by.vx, by.vz) > Math.hypot(t.vx, t.vz) ? by : t, stay = thrown ? 1 : keep, sx = px + (thrown ? side * 3.2 : 0);
      const p: Piece = {
        id: this.ids++, car: t.car, mask: bits, h: half, c: mid, feet: new Float32Array(feet), x: t.x + sy * mid[2] + cy * mid[0], y: t.y + mid[1], z: t.z + cy * mid[2] - sy * mid[0],
        vx: from.vx * stay + cy * sx + sy * pz, vy: up + (thrown ? 2.6 : 0), vz: from.vz * stay - sy * sx + cy * pz, q: [0, Math.sin(t.yaw / 2), 0, Math.cos(t.yaw / 2)], wx: (r() - 0.5) * 2 * w, wy: (r() - 0.5) * 2 * w, wz: (r() - 0.5) * 2 * w,
        t0: now, steps: 0, rest: false, was: new Float64Array(7).fill(1e9), ti: -1, s: 0, d: 0, kicks: 0, kickT: -9, soundT: -9, marks: { dents: m.dents.slice(0, m.nDents * 8), scuffs: m.scuffs.slice(0, m.nScuffs * 8), runs: m.runs.slice(0, m.nScuffs) },
      };
      if (this.pieces.length >= HURT.pieces) this.pieces.shift();
      this.pieces.push(p); if (!this.quiet) this.events.emit('partOff', { piece: p, force });
    }
  }
  /** every part lives on its own fixed clock, so it lands in the same place however fast the pictures come */
  private roll(t: number) {
    for (const p of this.pieces) { const goal = Math.floor((t - p.t0) * HZ + 1e-6); if (p.rest) { p.steps = Math.max(p.steps, goal); continue; } while (p.steps < goal && !p.rest) { p.steps++; this.tumble(p, 1 / HZ); } p.steps = Math.max(p.steps, goal); }
  }
  /** one step of a part on the road: gravity, air, and an impulse at every point that digs in */
  private tumble(p: Piece, dt: number) {
    const g = this.track.project(p.x, p.z, p.ti, this.smp, p.y), h = p.h, q = p.q; p.ti = g.i; p.s = g.s; p.d = g.d;
    const sb = Math.sin(g.bank), gx = g.tx * g.slope - g.lx * sb, gz = g.tz * g.slope - g.lz * sb, nl = 1 / Math.sqrt(1 + gx * gx + gz * gz), nx = -gx * nl, ny = nl, nz = -gz * nl;
    p.vy -= 9.81 * dt; const air = 1 - Math.min(0.5, (0.12 + 0.012 * Math.hypot(p.vx, p.vy, p.vz)) * dt); p.vx *= air; p.vy *= air; p.vz *= air; const spin = 1 - 0.5 * dt; p.wx *= spin; p.wy *= spin; p.wz *= spin;
    // axes of the box in the world
    const [x, y, z, w] = q, X0 = 1 - 2 * (y * y + z * z), X1 = 2 * (x * y + w * z), X2 = 2 * (x * z - w * y), Y0 = 2 * (x * y - w * z), Y1 = 1 - 2 * (x * x + z * z), Y2 = 2 * (y * z + w * x), Z0 = 2 * (x * z + w * y), Z1 = 2 * (y * z - w * x), Z2 = 1 - 2 * (x * x + y * y);
    // 1 / inertia about its own axes, for a mass of 1; thin plates get a little extra or they spin like coins for ever
    const e = 0.004, ix = 3 / (h[1] * h[1] + h[2] * h[2] + e), iy = 3 / (h[0] * h[0] + h[2] * h[2] + e), iz = 3 / (h[0] * h[0] + h[1] * h[1] + e);
    let deep = 0, touch = 0, bang = 0;
    for (let k = 0, F = p.feet; k < F.length; k += 3) {
      const a = F[k], b = F[k + 1], c = F[k + 2], rx = X0 * a + Y0 * b + Z0 * c, ry = X1 * a + Y1 * b + Z1 * c, rz = X2 * a + Y2 * b + Z2 * c;
      const gap = (p.x + rx - g.x) * nx + (p.y + ry - g.y) * ny + (p.z + rz - g.z) * nz; if (gap > 0) continue;
      touch++; if (-gap > deep) deep = -gap;
      let ux = p.vx + p.wy * rz - p.wz * ry, uy = p.vy + p.wz * rx - p.wx * rz, uz = p.vz + p.wx * ry - p.wy * rx; const un = ux * nx + uy * ny + uz * nz; if (un >= 0) continue;
      if (-un > bang) bang = -un;
      ux -= un * nx; uy -= un * ny; uz -= un * nz; const ut = Math.hypot(ux, uy, uz);
      const push = (dx: number, dy: number, dz: number, want: number, most: number) => {
        // how easily this corner moves along (dx, dy, dz)
        const tx = ry * dz - rz * dy, ty = rz * dx - rx * dz, tz = rx * dy - ry * dx, bx = tx * X0 + ty * X1 + tz * X2, by = tx * Y0 + ty * Y1 + tz * Y2, bz = tx * Z0 + ty * Z1 + tz * Z2;
        const j = Math.min(most, want / (1 + bx * bx * ix + by * by * iy + bz * bz * iz)), sx = bx * ix * j, s1 = by * iy * j, s2 = bz * iz * j;
        p.vx += dx * j; p.vy += dy * j; p.vz += dz * j; p.wx += X0 * sx + Y0 * s1 + Z0 * s2; p.wy += X1 * sx + Y1 * s1 + Z1 * s2; p.wz += X2 * sx + Y2 * s1 + Z2 * s2; return j;
      };
      const j = push(nx, ny, nz, -un * (un < -0.8 ? 1.34 : 1), 1e9); if (ut > 0.02) push(-ux / ut, -uy / ut, -uz / ut, ut, j * 0.42);
    }
    const sp = Math.hypot(p.vx, p.vy, p.vz), top = 26, ws = Math.hypot(p.wx, p.wy, p.wz); if (ws > top) { p.wx *= top / ws; p.wy *= top / ws; p.wz *= top / ws; }
    if (touch) { const lift = Math.max(0, deep - 0.004) * 0.6; p.x += nx * lift; p.y += ny * lift; p.z += nz * lift; if (sp < 1.5 && (touch > 1 || sp < 0.2)) { const k = 1 - 6 * dt; p.vx *= k; p.vz *= k; p.wx *= k; p.wy *= k; p.wz *= k; } }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const n0 = x + 0.5 * dt * (p.wx * w + p.wy * z - p.wz * y), n1 = y + 0.5 * dt * (p.wy * w + p.wz * x - p.wx * z), n2 = z + 0.5 * dt * (p.wz * w + p.wx * y - p.wy * x), n3 = w - 0.5 * dt * (p.wx * x + p.wy * y + p.wz * z), ql = 1 / Math.hypot(n0, n1, n2, n3);
    q[0] = n0 * ql; q[1] = n1 * ql; q[2] = n2 * ql; q[3] = n3 * ql;
    // barriers throw it back
    const lim = this.track.corridor(p.s, p.d, this.cor), over = p.d > lim[1] - 0.12 ? p.d - lim[1] + 0.12 : p.d < lim[0] + 0.12 ? p.d - lim[0] - 0.12 : 0;
    if (over) { p.x -= g.lx * over; p.z -= g.lz * over; const vl = p.vx * g.lx + p.vz * g.lz; if (vl * over > 0) { p.vx -= g.lx * vl * 1.35; p.vz -= g.lz * vl * 1.35; bang = Math.max(bang, Math.abs(vl)); } }
    const now = p.t0 + p.steps / HZ;
    if (bang > 0.9 && now - p.soundT > 0.09) { p.soundT = now; if (!this.quiet) this.events.emit('clatter', { piece: p, speed: bang + 0.12 * sp, broken: false }); }
    let calm = false;
    if (p.steps % 60 === 0) { const o = p.was; calm = touch > 0 && Math.hypot(p.x - o[0], p.y - o[1], p.z - o[2]) < 0.025 && Math.abs(q[0] * o[3] + q[1] * o[4] + q[2] * o[5] + q[3] * o[6]) > 0.9994; o[0] = p.x; o[1] = p.y; o[2] = p.z; for (let k = 0; k < 4; k++) o[3 + k] = q[k]; }
    if (calm || now - Math.max(p.t0, p.kickT) > 20) { p.rest = true; p.vx = p.vy = p.vz = p.wx = p.wy = p.wz = 0; }
  }
  /** for tools and tests: one car in a line */
  brief(car: number) {
    const m = this.cars[car].dmg, r = (v: number) => +v.toFixed(2);
    return { dents: Array.from({ length: m.nDents }, (_, i) => [...m.dents.slice(i * 8, i * 8 + 8)].map(r)), scuffs: Array.from({ length: m.nScuffs }, (_, i) => [m.scuffs[i * 8], m.scuffs[i * 8 + 2], m.scuffs[i * 8 + 6], m.runs[i]].map(r)), part: [...m.part].map(r), wheel: [...m.wheel].map(r), pieces: this.pieces.filter((p) => p.car === car).map((p) => ({ mask: p.mask, x: r(p.x), y: r(p.y), z: r(p.z), rest: p.rest, steps: p.steps })) };
  }
}
const HZ = 120;
