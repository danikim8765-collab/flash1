import { clamp, loopDelta, smoothstep } from '../../core/math';
import type { CarState } from '../../core/types';
import type { RaceSession } from '../session';
import { raceLines, type RaceLines } from './lines';

/** planning horizon: STEPS samples, STEP_T apart */
export const STEPS = 10;
export const STEP_T = 0.35;
/** centre distance at which two cars are nose to tail */
export const CAR_LEN = 5.3;
export const CAR_WID = 1.96;

/**
 * Shared picture of the race: what each car is about to do. Computer drivers publish the plan they are
 * driving; for humans and cars on autopilot the field extrapolates. One instance per session.
 */
export class AiField {
  readonly lines: RaceLines;
  /** per car: metres travelled from now and lateral position at each step of the horizon, [car * (STEPS+1) + k] */
  readonly planX: Float32Array;
  readonly planD: Float32Array;
  /** sideways speed in track space, m/s, + = left */
  readonly dv: Float32Array;
  /** car is in the pit system or gone: nobody has to race it */
  readonly absent: Uint8Array;
  /** lead (m) at which the driver closes the door; how confident a rival may be that they will give room */
  readonly shut: Float32Array;
  /** race time at which each plan was published */
  readonly planT: Float64Array;
  private stamp = -1;
  private turn = 0;
  constructor(readonly session: RaceSession) {
    this.lines = raceLines(session.track);
    const n = 20, k = STEPS + 1;
    this.planX = new Float32Array(n * k); this.planD = new Float32Array(n * k);
    this.planT = new Float64Array(n);
    this.dv = new Float32Array(n); this.absent = new Uint8Array(n); this.shut = new Float32Array(n).fill(4.6);
  }

  /** refresh the cheap per-step facts; safe to call from every driver, runs once per step */
  tick() {
    const s = this.session;
    if (s.time === this.stamp) return;
    this.stamp = s.time;
    const cars = s.cars;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], p = c.pit.phase;
      this.dv[i] = c.u * Math.sin(c.relYaw) + c.v * Math.cos(c.relYaw);
      this.absent[i] = (c.retired && c.speed < 1) || (p !== 'none' && p !== 'requested') ? 1 : 0;
    }
    // one extrapolated car per step is plenty (≥ 6 refreshes a second for each)
    for (let q = 0; q < 2; q++) {
      this.turn = (this.turn + 1) % cars.length;
      const c = cars[this.turn];
      if (c.player >= 0 || c.finished || c.pit.phase !== 'none' || c.retired) this.predict(c);
    }
  }

  /** where car j is expected to be sideways `t` seconds from now: its plan, corrected by how well it is following it */
  dAt(j: number, t: number): number {
    if (t < 0) return this.session.cars[j].d + this.dv[j] * t;
    const c = this.session.cars[j], o = j * (STEPS + 1), a = Math.max(0, (this.session.time - this.planT[j]) / STEP_T), b = Math.min(STEPS - 0.001, a + t / STEP_T);
    if (a >= STEPS - 0.5) return c.d + this.dv[j] * Math.min(t, 0.4);
    const i = Math.floor(a), k = Math.floor(b), P = this.planD;
    const now = P[o + i] + (P[o + i + 1] - P[o + i]) * (a - i), then = P[o + k] + (P[o + k + 1] - P[o + k]) * (b - k);
    const plan = c.d + then - now, drift = c.d + this.dv[j] * t;
    return plan * 0.65 + drift * 0.35;
  }

  /** simple forecast for a car whose intentions are unknown */
  predict(c: CarState) {
    const L = this.lines, t = this.session.track, o = c.id * (STEPS + 1);
    const v0 = Math.max(8, t.vRef[t.idx(c.s)]), ratio = clamp(c.u / v0, 0, 1.15);
    const slow = c.u < 16, off0 = c.d - t.line[t.idx(c.s)], drift = this.dv[c.id] - lineSlope(L, t.idx(c.s)) * c.u;
    let x = 0, u = Math.max(0, c.u);
    this.planT[c.id] = this.session.time;
    this.planX[o] = 0; this.planD[o] = c.d;
    for (let k = 1; k <= STEPS; k++) {
      const i = t.idx(c.s + x + u * STEP_T), tm = k * STEP_T;
      const un = slow ? u : Math.min(u + 9 * STEP_T, Math.max(ratio, 0.75) * t.vRef[i] * 1.02);
      x += ((u + un) / 2) * STEP_T; u = un;
      this.planX[o + k] = x;
      // keeps drifting for a moment, then heads back to the racing line over a couple of seconds
      const e = off0 + drift * Math.min(tm, 0.5);
      const back = slow ? 0 : smoothstep(0.7, 3, tm);
      this.planD[o + k] = slow ? c.d + this.dv[c.id] * Math.min(tm, 0.4) : clamp(t.line[i] + e * (1 - back), -L.edgeR[i] - 1, L.edgeL[i] + 1);
    }
  }
}

const lineSlope = (l: RaceLines, i: number) => { const t = l.track, j = (i + 2) % t.n; return (t.line[j] - t.line[i]) / (2 * t.ds); };

const fields = new WeakMap<RaceSession, AiField>();
export function aiField(session: RaceSession): AiField {
  let f = fields.get(session);
  if (!f) fields.set(session, (f = new AiField(session)));
  return f;
}
export const relS = (a: CarState, b: CarState, L: number) => loopDelta(a.s, b.s, L);
