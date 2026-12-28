import { Rng, approach, clamp, clamp01, damp, lerp, loopDelta, smoothstep } from '../../core/math';
import type { CarState } from '../../core/types';
import { Surface } from '../../track/track';
import { pedalToward, steerToward } from '../follow';
import { RACE_KM, isLong } from '../../data/lengths';
import type { RaceSession } from '../session';
import { CAR, G } from '../spec';
import { compoundGrip } from '../tyres';
import { HIGH, LOW, type Vehicle } from '../vehicle';
import { CAR_LEN, CAR_WID, STEPS, STEP_T, aiField, type AiField } from './field';
import type { RaceLines } from './lines';
import { PitWall } from './strategy';
import { LEVELS, makeStyle, type Level, type Style } from './style';

/** What the session needs from a computer driver. */
export interface AiDriver {
  /** seconds between lights-out and throttle, and traction multiplier of the launch */
  launch(): { reaction: number; grip: number };
  /** called every fixed step; must write veh.ctl. dt ≈ 1/120 */
  update(dt: number): void;
  /** tyre choice when a stop happens */
  onPitStop?(): void;
}

/** readable state for commentary, the race engineer, and the test tools */
export type Mood = 'cruise' | 'chase' | 'attack' | 'defend' | 'beside' | 'yield' | 'recover' | 'limp';

const NB = 8;
/** lanes the planner may choose from; beyond ±1 the path is pushed to the edge of the road */
const LANES = [0, 0.5, -0.5, 1, -1, 1.7, -1.7];
/** how late a pull-out may be delayed to stay in the tow */
const LATE = 1.05;

/**
 * Race-craft brain.
 *
 *  think()   ~12× a second: simulate a handful of lanes 3.5 s into the future against the published plans of the
 *            cars around, score them by progress, positions, risk and temperament, and publish the winner.
 *  control() every step: follow the chosen lane smoothly, keep a car's width from anybody alongside,
 *            never run into the car ahead, work the pedals.
 *
 * No rubber-banding: the driver only ever uses the grip the tyre model gives this car.
 */
export class RaceDriver implements AiDriver {
  readonly style: Style;
  readonly level: Level;
  mood: Mood = 'cruise';
  /** 0..1 how hard somebody is breathing down this driver's neck */
  pressure = 0;
  /** id of the car being attacked / defended against, -1 none */
  target = -1; threat = -1;
  private readonly rng: Rng;
  private readonly f: AiField;
  private readonly L: RaceLines;
  private readonly wall: PitWall;
  private readonly id: number;

  // lane state: path(s) = lane(w) + e (what is left of the last lane change) + shift (keeping clear of others)
  private w = 0; private wS = 0;
  private e = 0; private ev = 0;
  private shift = 0;
  private aimD = 0;
  private giveT = 0;
  /** what a fight does to this driver's pace, as a share of grip */
  private fire = 0;
  private peek = 0; private peekTo = 0; private peekT = 0;
  private readonly aim = () => this.aimD;

  // neighbours, nearest first
  private readonly nb = new Int16Array(NB);
  private nbN = 0;
  /** distance of each neighbour at the moment of thinking; side of them I pass on in the simulation */
  private readonly rel = new Float32Array(NB);
  private readonly side = new Int8Array(NB);
  private laneT = 9;
  /** somebody worth attacking is within striking distance */
  private near45 = false;
  /** I have been losing time behind them: worth a risk */
  private quicker = false; private heldT = 0;

  // planner scratch
  private simX = new Float32Array(STEPS + 1); private simD = new Float32Array(STEPS + 1);
  private bestX = new Float32Array(STEPS + 1); private bestD = new Float32Array(STEPS + 1);

  private thinkT: number;
  private grip = 1; private offGrip = 1;
  private zoneNow = -1; private zoneGrip = 1; private zoneLate = 0; private lateNow = 0;
  private coverZone = -1; private coverOn = false; // the decision to defend this corner is taken once
  private covered = -1; // zone index for which the one defensive move has been used
  private slowAhead = 1e9;
  private boost = false;
  private lapPush = 1;
  /** a race with stops: how this set of tyres suits the car, and how hard it is driven just now, both as a share of grip */
  private readonly long: boolean; private stint = 0; private tempo = 0;
  /** the car behind is a lap ahead: let it by */
  private blue = false;
  private lapSeen = -2;

  // mistakes
  private slip: 'none' | 'lockup' | 'wide' | 'snap' = 'none';
  private slipT = 0; private slipAmt = 0; private slipOn = false; private slipSide = 1;
  private settle = 0;
  // recovery
  private revT = 0; private lostT = 0; private waitT = 0;
  // mechanical failure
  private failAt = Infinity; private limping = false; private limpSide = 1;

  constructor(private readonly session: RaceSession, private readonly veh: Vehicle) {
    const cfg = session.config, c = veh.st;
    this.id = c.id;
    this.rng = new Rng((cfg.seed * 7919 + 104729 * (c.driver.number + 1)) >>> 0);
    this.level = LEVELS[cfg.difficulty];
    this.style = makeStyle(c.driver, this.level, this.rng);
    this.f = aiField(session); this.L = this.f.lines;
    this.f.shut[this.id] = this.style.shut;
    this.wall = new PitWall(session, veh, new Rng(cfg.seed * 613 + c.id * 37));
    this.thinkT = (c.id % 10) * 0.008;
    // leave the grid on the side of the road the box is on
    const side = RaceDriver.gridSide(c.id);
    this.w = this.wS = session.racing ? side : 0;
    // rare mechanical failure, a little less rare for drivers who are hard on the car
    this.long = isLong(cfg.laps, session.track.length);
    const p = (0.013 + 0.012 * (1 - c.driver.traits.consistency)) * (this.long ? 1 + (1.6 * cfg.laps * session.track.length) / (RACE_KM * 1000) : 1);
    if (session.racing && cfg.mode !== 'mission' && this.rng.chance(p)) this.failAt = cfg.laps * session.track.length * this.rng.range(0.25, 0.95);
  }

  private static gridSide(i: number) { return i % 2 === 0 ? 1 : -1; }

  launch() {
    // the lane reference moves with the car: start from where it stands
    const c = this.veh.st;
    this.e = c.d - this.lane(c.ti, this.w); this.ev = 0;
    const t = this.veh.st.driver.traits, r = this.rng;
    const nerves = r.chance(0.06 * (1.3 - t.consistency)) ? r.range(0.12, 0.3) : 0;
    return {
      reaction: clamp(lerp(0.4, 0.19, t.start) + this.level.react + r.gauss() * 0.045 + nerves, 0.16, 0.9),
      grip: clamp(lerp(0.9, 1.05, t.start) + r.gauss() * 0.025 - nerves * 0.2, 0.84, 1.08),
    };
  }
  onPitStop() { this.stint = this.rng.gauss() * 0.007 * this.level.vary; this.wall.onStop(); this.w = 0; this.e = this.ev = this.shift = 0; }

  update(dt: number) {
    const c = this.veh.st;
    this.f.tick();
    if (this.veh.hold) { this.veh.ctl.throttle = 1; this.veh.ctl.brake = 0; this.veh.ctl.steer = 0; return; }
    this.thinkT -= dt;
    if (this.thinkT <= 0) {
      // closer fights get more attention
      this.thinkT += this.nbN > 0 && Math.abs(loopDelta(this.session.cars[this.nb[0]].s, c.s, this.session.track.length)) < 14 ? 1 / 15 : 1 / 10;
      if (this.thinkT < 0) this.thinkT = 0.05;
      this.think();
    }
    if (this.recovering(dt)) return;
    this.control(dt);
  }

  // ───────────────────────────────────────────────────────────── thinking
  private senseGrip() {
    const v = this.veh, c = v.st, wx = this.session.weather, wl = wx.wetLine;
    const mu = Math.min(v.axleMu(true, wl), v.axleMu(false, wl) * 1.05) / CAR.mu / v.springs(c.u);
    // over a long distance the quick and the slow lie closer together, or the last hour is a procession
    let g = mu * this.level.grip * (this.long ? 1 + (this.style.pace - 1) * 0.72 + this.stint + this.tempo : this.style.pace) * v.pace;
    if (wl > 0.03) g *= lerp(1, this.style.wet, smoothstep(0.03, 0.25, wl)) * (1 - 0.03 * smoothstep(0.5, 0.9, wl));
    if (this.level.wait > 0) g *= 1 - this.level.wait * this.runaway();
    this.grip = g;
    this.offGrip = compoundGrip(c.compound, wx.wet) / compoundGrip(c.compound, wl);
  }

  /** grip d metres from the middle against what `grip` was worked out for (the racing line): its water, its rubber, what lies on it */
  private roadAt(i: number, d: number, off: number): number {
    const k = this.session.ground.ahead(i, d) * (off > 1.3 ? lerp(1, this.offGrip, smoothstep(1.3, 3.6, off)) : 1);
    return k;
  }
  /** the same x metres ahead on the way this car means to take */
  private roadOn(x: number): number { const t = this.session.track, c = this.veh.st, i = t.idx(c.s + x), w = this.aimD - t.line[t.idx(c.s + 4.5 + 0.24 * c.u)]; return this.roadAt(i, clamp(t.line[i] + w, -t.hw[i], t.hw[i]), Math.abs(w)); }
  private road = 1;
  /** 0..1 how much this car waits for the best-placed player: the further ahead of them, and the further back they are, the more */
  private runaway() {
    const s = this.session; if (!s.racing || s.time < 12) return 0;
    let best = -1e9, behind = 0; for (const o of s.cars) if (o.player >= 0 && !o.retired && !o.finished) best = Math.max(best, o.dist);
    const ahead = this.veh.st.dist - best; if (best < -1e8 || ahead <= 0) return 0;
    for (const o of s.cars) if (o.player < 0 && o.dist > best) behind++;
    const low = 0.75 * smoothstep(0.35, 0.95, behind / Math.max(1, s.cars.length - 1));
    return lerp(low * smoothstep(0, 25, ahead), 1, smoothstep(60, 600, ahead));
  }

  /**
   * How a long race is driven, by everybody and whoever is around: with nobody near there is nothing to win, so the tyres are spared;
   * with a car to catch, or fresh rubber under it, the car is pushed. It is what brings a field together again after every round of stops.
   */
  private pacing() {
    const s = this.session, st = s.standings, i = st.findIndex((q) => q.car === this.id), c = this.veh.st; if (i < 0 || s.time < 60) return;
    const a = i > 0 ? st[i].gapAhead : 99, b = i < st.length - 1 && !s.cars[st[i + 1].car].retired ? st[i + 1].gapAhead : 99;
    // in the last tenth nobody saves anything any more
    const left = 1 - Math.max(0, c.lap) / s.config.laps, end = 1 - smoothstep(0.04, 0.12, left);
    const free = smoothstep(1.6, 6, b) * smoothstep(1.4, 3.5, a), chase = smoothstep(0.8, 2, a) * (1 - smoothstep(24, 40, a));
    let to = 0.018 * chase - 0.032 * free * (1 - 0.6 * chase) * (1 - end) + 0.008 * end;
    // whoever is racing a person has somebody to beat: the few behind go after them, the few in front drive to the gap and no quicker
    for (let q = 0; q < st.length; q++) {
      const h = s.cars[st[q].car]; if (h.player < 0 || h.retired) continue;
      const far = Math.abs(q - i); if (far > 5) continue;
      const near = 1 - far / 6, sec = Math.abs(st[q].gapLeader - st[i].gapLeader), apart = smoothstep(1.5, 5, sec);
      if (st[q].lapsDown !== st[i].lapsDown && sec > 40) continue;
      to += q < i ? 0.024 * near * apart : -0.024 * near * apart * (1 - 0.6 * end);
    }
    this.tempo = damp(this.tempo, clamp(to, -0.045, 0.045), 0.12, 0.09);
  }

  private think() {
    const { session, veh, L, f, style: st } = this, c = veh.st, track = session.track, len = track.length, cars = session.cars;
    this.senseGrip();
    // ── who is around
    this.nbN = 0; this.slowAhead = 1e9;
    let ahead = -1, aheadG = 1e9, behind = -1, behindG = 1e9;
    for (let j = 0; j < cars.length; j++) {
      if (j === this.id || f.absent[j]) continue;
      const o = cars[j], rel = loopDelta(o.s, c.s, len);
      const slow = o.u < 18 && o.u < c.u * 0.6;
      if (rel > (slow ? 260 : 120) || rel < -45) continue;
      if (slow && rel > 3) this.slowAhead = Math.min(this.slowAhead, rel);
      this.insert(j, rel);
      if (rel > 0 && rel < aheadG) { aheadG = rel; ahead = j; }
      if (rel <= 0 && -rel < behindG) { behindG = -rel; behind = j; }
    }
    for (let q = 0; q < this.nbN; q++) this.rel[q] = loopDelta(cars[this.nb[q]].s, c.s, len);
    const u = Math.max(c.u, 8), i0 = c.ti;
    this.threat = behind >= 0 && behindG / u < 0.9 ? behind : -1;
    const push = this.threat >= 0 ? 0.16 + 0.1 * cars[this.threat].driver.traits.attack : -0.12;
    this.pressure = clamp01(this.pressure + push * 0.09);

    // lap to lap: pushing in a fight, breathing when alone
    if (this.lapSeen !== c.lap) { this.lapSeen = c.lap; this.lapPush = 1 + this.rng.gauss() * 0.013 * this.level.vary * (1.6 - c.driver.traits.consistency); }

    this.wall.think(); if (this.long) this.pacing();
    this.blue = this.threat >= 0 && cars[this.threat].dist - c.dist > len * 0.5;
    if (this.limping) { this.setLane(this.limpSide * 1.7); this.publishStraight(); return; }

    // ── candidate lanes
    const zone = L.zone[i0], toBrake = L.toBrake[i0], inside = L.zones.length ? L.zones[zone].dir : 1;
    const straight = Math.abs(L.curv(i0, 0)) * u * u < 6;
    const covering = this.threat >= 0 && straight && toBrake > 25 && toBrake < u * 5.5 && this.covered !== zone && st.cover > 0.05
      && behindG < 7 + u * (0.3 + 0.12 * st.cover) && cars[behind].u > c.u - 1.5 && c.lap >= 0 && !this.blue;
    if (covering && this.coverZone !== zone) { this.coverZone = zone; this.coverOn = this.rng.chance(st.cover * 1.08 - 0.04); }
    if (this.coverZone !== zone) this.coverOn = false;
    // easy-going drivers with nobody to chase keep to their line and leave the door open
    const open = this.threat >= 0 && straight && (this.blue || (st.cover < 0.12 && !(ahead >= 0 && aheadG < u * 0.9)));
    let best = -1e9, bestW = this.w, bestLate = false;
    const pitSoon = this.pitSide();
    // side by side into a corner: everybody keeps to their own half of the road
    let besideL = false, besideR = false;
    for (let q = 0; q < this.nbN; q++) if (Math.abs(this.rel[q]) < CAR_LEN + 0.6) { if (cars[this.nb[q]].d > c.d) besideL = true; else besideR = true; }
    const corner = toBrake < u * 2.2 || !straight;
    const tow = ahead >= 0 && aheadG > CAR_LEN && aheadG < 60 && straight;
    this.near45 = ahead >= 0 && aheadG < 45;
    // patience: after a few seconds in somebody's exhaust the next gap looks bigger
    this.heldT = ahead >= 0 && aheadG < 8 + u * 0.4 ? Math.min(12, this.heldT + 0.09) : Math.max(0, this.heldT - 0.3);
    this.quicker = this.heldT > st.patience;
    for (let q = 0; q < LANES.length + 1; q++) {
      const w = q < LANES.length ? (q === 0 ? st.bias : LANES[q]) : this.w;
      if (q === LANES.length && Math.abs(w) <= 1.7 && (LANES.includes(w) || w === st.bias)) continue;
      for (let late = 0; late < (tow && Math.abs(w) >= 1 && w !== this.w ? 2 : 1); late++) {
        let s = this.simulate(w, late ? LATE : 0);
        // changing one's mind costs a little; changing lanes in the middle of a corner costs a lot
        s -= Math.abs(w - this.w) * (straight ? 0.9 : 2.6) * (session.time < 9 ? 4 - session.time / 3 : 1) * (this.laneT < 1 ? 2.2 : 1);
        s -= Math.abs(w) * 0.5;
        if (covering && this.coverOn && w * inside > 0.4 && !late) s += 44 - 16 * Math.abs(Math.abs(w) - 1);
        // careful drivers wait until they have been held up for a while; the bold need no invitation
        if (this.near45 && aheadG < 9 + u * 0.7 && !this.quicker && Math.abs(w) >= 0.5 && w !== this.w && !besideL && !besideR && this.slowAhead > 200) s -= 36 * (1 - st.bold);
        if (open && w * inside > 0.4) s -= this.blue ? 30 : 5;
        // one move only: having covered, the line is held until the corner
        if (this.covered === zone && (straight || toBrake < 60)) s -= Math.abs(w - this.w) * 30;
        if (besideL && corner && w > -0.6) s -= 8 + 5 * w;
        if (besideR && corner && w < 0.6) s -= 8 - 5 * w;
        if (pitSoon) s -= Math.abs(w - pitSoon) * 8;
        if (s > best) { best = s; bestW = w; bestLate = late > 0; const x = this.simX, d = this.simD; this.simX = this.bestX; this.simD = this.bestD; this.bestX = x; this.bestD = d; }
      }
    }
    if (covering && !bestLate && bestW * inside > 0.4 && Math.abs(bestW - this.w) > 0.3) this.covered = zone;
    if (!bestLate) this.setLane(bestW);

    // ── publish and describe
    const o = this.id * (STEPS + 1);
    f.planT[this.id] = session.time;
    for (let k = 0; k <= STEPS; k++) { f.planX[o + k] = this.bestX[k]; f.planD[o + k] = this.bestD[k]; }
    this.target = ahead >= 0 && aheadG / u < 1.4 ? ahead : -1;
    const near = Math.min(aheadG, behindG);
    this.mood = near < CAR_LEN ? 'beside' : this.target >= 0 && Math.abs(this.w) > 0.6 ? 'attack' : this.covered === zone && this.threat >= 0 ? 'defend' : this.target >= 0 ? 'chase' : 'cruise';
  }

  private insert(j: number, rel: number) {
    const cars = this.session.cars, len = this.session.track.length, a = Math.abs(rel), s = this.veh.st.s;
    let k = this.nbN;
    if (k === NB) { if (Math.abs(loopDelta(cars[this.nb[NB - 1]].s, s, len)) <= a) return; k = NB - 1; } else this.nbN++;
    while (k > 0 && Math.abs(loopDelta(cars[this.nb[k - 1]].s, s, len)) > a) { this.nb[k] = this.nb[k - 1]; k--; }
    this.nb[k] = j;
  }

  /** follow lane w (after `delay` seconds) for 3.5 s in the imagination; returns its worth in metres */
  private simulate(w: number, delay: number): number {
    const { session, veh, L, f, style: st } = this, c = veh.st, track = session.track, len = track.length, cars = session.cars;
    const b = veh.build, K = STEPS + 1, X = this.simX, D = this.simD, m = CAR.mass, power = CAR.power * veh.perf.power * this.level.power;
    let x = 0, u = Math.max(c.u, 1), d = c.d, i = c.ti, cost = 0, tw = c.tow;
    // a pass is worth the battery and a later braking point; following is not
    const inside = L.zones.length ? L.zones[L.zone[i]].dir : 0, dive = this.near45 && w * inside >= 0.95 ? st.lateBrake : 0;
    const boost = this.near45 && c.battery > 0.1 ? CAR.boostPower * (1 + b.push) * this.level.boost : 0, wing = c.drsAllowed ? 0.8 - b.drs : 1;
    const zd = L.zones.length ? L.zones[L.zone[i]] : null;
    let wT = delay > 0 ? this.w : w, back = false, passed = false, level = false;
    const started = this.near45;
    let base = this.lane(i, wT);
    X[0] = 0; D[0] = d;
    const side = this.side;
    for (let q = 0; q < this.nbN; q++) side[q] = Math.abs(this.rel[q]) < CAR_LEN + 0.7 ? (c.d >= cars[this.nb[q]].d ? 1 : -1) : 0;
    for (let k = 1; k <= STEPS; k++) {
      const t = k * STEP_T;
      if (delay > 0 && !back && t > delay && wT !== w) { wT = w; base = this.lane(i, wT); }
      // pass completed (nobody alongside any more): the whole road is mine again
      if (!back && wT !== 0 && started && k > 1 && passed && !level) { back = true; wT = 0; base = this.lane(i, 0); }
      passed = false; level = false;
      i = track.idx(c.s + x + u * STEP_T);
      const next = this.lane(i, wT);
      let rest = d - base;
      const vl = Math.min(4.8, 0.4 + 0.1 * u) * STEP_T;
      rest = rest > vl ? rest - vl : rest < -vl ? rest + vl : 0;
      base = next; d = next + rest;
      // tow from whoever is in front of me right now
      let tow = 0;
      for (let q = 0; q < this.nbN; q++) {
        const j = this.nb[q], o = cars[j], g = loopDelta(o.s, c.s, len) + f.planX[j * K + k] - x;
        if (g > 5 && g < 60) { const lat = Math.abs(f.planD[j * K + k] - d); if (lat < 2.6) tow = Math.max(tow, (1 - lat / 2.8) * (1.3 - g / 70)); }
      }
      tw = tow > tw ? tow : Math.max(tow, tw * 0.73);
      const off = Math.abs(d - track.line[i]);
      const vP = L.speed(dive && zd ? track.idx(c.s + x + u * STEP_T - dive * clamp01((u - zd.vOut) / (0.5 * (zd.vIn - zd.vOut) + 1))) : i, wT, this.grip * this.roadAt(i, d, off));
      const acc = Math.min((power * (b.low === 0 && b.high === 0 ? 1 : 1 + lerp(b.low, b.high, smoothstep(LOW, HIGH, u))) + (u < 90 ? boost : 0)) / (m * Math.max(u, 12)), 13) - (CAR.kDrag * (1 + b.drag) * wing * (1 - 0.3 * tw) * u * u) / m - G * track.slope[i];
      let un = u + acc * STEP_T;
      if (un > vP) un = Math.max(vP, u - 46 * STEP_T);
      // the inside of a corner is shorter
      let nx = x + (((u + un) / 2) * STEP_T) / Math.max(0.6, 1 - track.kappa[i] * d);

      for (let q = 0; q < this.nbN; q++) {
        const j = this.nb[q], o = cars[j], p = j * K + k, r0 = this.rel[q];
        const ds = r0 + f.planX[p] - nx;
        if (r0 > 0 && ds < -CAR_LEN - 1) passed = true; else if (ds < CAR_LEN + 1 && ds > -CAR_LEN - 1) level = true;
        if (ds > CAR_LEN + 0.7) { side[q] = 0; continue; }
        // their path where I am now (both may be crossing the road at an angle)
        const od = f.planD[p] - clamp(ds, -7, 7) * clamp((f.planD[p] - f.planD[p - 1]) / Math.max(2, f.planX[p] - f.planX[p - 1]), -0.5, 0.5), human = o.player >= 0;
        const need = CAR_WID + st.gap + (human ? 0.3 : 0) + (o.u < 15 ? 0.6 : 0);
        if (ds < -CAR_LEN - 0.3) {
          side[q] = 0;
          if (ds > -CAR_LEN - 2 - 0.14 * u) {
            // moving across the nose of a faster car
            const ou = (f.planX[p] - f.planX[p - 1]) / STEP_T;
            if (ou > un + 1 && Math.abs(d - od) < need && Math.abs(od - c.d) > CAR_WID) cost += (human ? 5 : 2.2) * (1 - Math.abs(d - od) / need);
          }
          continue;
        }
        const wasAhead = r0 + f.planX[p - 1] - x > CAR_LEN, dl = d - od;
        // which side of them am I on? Decided when we draw alongside; nobody drives through anybody.
        if (side[q] === 0) { const pref = Math.abs(dl) > 0.35 ? dl : next - od; side[q] = pref >= 0 ? 1 : -1; if (wasAhead && Math.abs(pref) < 0.5) { nx = this.behindOf(r0 + f.planX[p], x, u); un = Math.min(un, (f.planX[p] - f.planX[p - 1]) / STEP_T); side[q] = 0; continue; } }
        const sd = side[q], miss = need - dl * sd;
        if (miss <= 0) continue;
        const d2 = od + sd * need, room = sd > 0 ? d2 < L.edgeL[i] + 0.35 : d2 > -L.edgeR[i] - 0.35;
        if (room && (miss < vl * 1.3 || !wasAhead)) { cost += 0.1 * miss; d = d2; continue; }
        // reputations travel fast: everybody tries the inside of a soft driver, hardly anybody that of a hard one
        const soft = clamp01((f.shut[j] - 2.8) / 3), dare = (st.dive + 2.4 * soft - 1 * (1 - soft)) * (human ? 0.4 : 1);
        const lead = -ds, ou = (f.planX[p] - f.planX[p - 1]) / STEP_T;
        if (wasAhead && lead < -dare) { nx = this.behindOf(r0 + f.planX[p], x, u); un = Math.min(un, ou); side[q] = 0; continue; }
        const early = 1.35 - t / (STEPS * STEP_T);
        if (lead > st.shut + (human ? 2 : 0)) cost += 0.6; // they will have to lift
        else if (lead > -dare && -lead < f.shut[j]) {
          // shared corner: fine if I am keeping to my half of the road, a crash if I turn across
          const mine = wT * sd >= 0.95;
          cost += (mine ? 0.6 + 2.4 * (1 - soft) + (human ? 1.6 : 0) + 1.2 * clamp01(-lead / 4) : 10) * early;
        } else {
          cost += 2.2 * early;
          nx = Math.min(nx, this.behindOf(r0 + f.planX[p], x, u)); un = Math.min(un, u - 4);
        }
      }
      x = nx; u = Math.max(0.5, un);
      X[k] = x; D[k] = d;
    }
    // places gained and lost inside the horizon
    let gain = 0;
    for (let q = 0; q < this.nbN; q++) {
      const j = this.nb[q], r0 = this.rel[q], r1 = r0 + f.planX[j * K + STEPS] - x;
      if (r0 > 0.5 && r1 < 3) gain += st.hunger * (this.quicker ? 1.6 : 1) * (0.75 + 0.5 * clamp01((f.shut[j] - 2.8) / 3)) * clamp01((3 - r1) / 6);
      else if (r0 < -0.5 && r1 > -3) gain -= st.pride * clamp01((r1 + 3) / 6);
    }
    return x + u * 0.28 + gain - cost;
  }

  /** where I end up when I cannot get past a car that will be at `ahead` */
  private behindOf(ahead: number, x: number, u: number) { return Math.max(x, ahead - CAR_LEN - 0.5 - 0.012 * u); }

  /** lane centre at a sample, held inside the usable road */
  private lane(i: number, w: number): number {
    const d = this.L.d(i, w), a = this.L.edgeL[i], b = -this.L.edgeR[i];
    return d > a ? a : d < b ? b : d;
  }
  private setLane(w: number) {
    if (w === this.w) return;
    const c = this.veh.st, i = this.session.track.idx(c.s + 4.5 + 0.24 * Math.max(c.u, 4));
    this.e += this.lane(i, this.w) - this.lane(i, w);
    if (Math.abs(w - this.w) > 0.6) this.laneT = 0;
    this.w = w;
  }
  private publishStraight() {
    const c = this.veh.st, o = this.id * (STEPS + 1);
    this.f.planT[this.id] = this.session.time;
    for (let k = 0; k <= STEPS; k++) { this.f.planX[o + k] = c.u * k * STEP_T; this.f.planD[o + k] = c.d; }
  }
  /** lane that prepares a pit stop, 0 = not now */
  private pitSide(): number {
    const c = this.veh.st, t = this.session.track;
    if (c.pit.phase !== 'requested') return 0;
    const to = loopDelta(t.pit.s0, c.s, t.length);
    return to > 0 && to < 330 ? t.pit.side * 1.2 : 0;
  }

  // ───────────────────────────────────────────────────────────── driving
  private control(dt: number) {
    this.laneT += dt;
    const { session, veh, L, f, style: st } = this, c = veh.st, track = session.track, len = track.length, cars = session.cars, wx = session.weather;
    const u = Math.max(c.u, 0), ctl = veh.ctl, i0 = c.ti;
    const share = (CAR.kDown * u * u) / CAR.mass / (G + (CAR.kDown * u * u) / CAR.mass);

    // ── new braking zone: how well will this one go?
    const zone = L.zone[i0], toBrake = L.toBrake[i0];
    if (zone !== this.zoneNow && toBrake < 90 + u) { this.zoneNow = zone; this.rollZone(zone); }

    // ── lateral
    const La = 4.5 + 0.24 * Math.max(u, 4), iL = track.idx(c.s + La), tL = Math.min(0.6, La / Math.max(u, 8));
    const load = Math.min(1, Math.abs(c.ay) / Math.max(8, this.grip * CAR.mu * (G + (CAR.kDown * u * u) / CAR.mass)));
    const aMax = lerp(9, 3.2, load) * Math.min(1, this.grip), W = 2.6;
    this.ev += clamp(-W * W * this.e - 2 * W * this.ev, -aMax, aMax) * dt;
    const vl = Math.min(5.4, 0.4 + 0.11 * u);
    this.ev = clamp(this.ev, -vl, vl);
    this.e += this.ev * dt;
    this.wS = damp(this.wS, this.w, 2.4, dt);
    // stuck behind somebody: look out of the queue, show a nose, get clean air on the wings; never sit in line like a wagon
    this.peekT -= dt;
    if (this.peekT <= 0) {
      this.peekT = this.rng.range(1.6, 4.2);
      const toIn = this.rng.chance(0.72) ? L.zones[zone].dir : -L.zones[zone].dir;
      this.peekTo = this.mood === 'chase' && this.target >= 0 ? toIn * lerp(0.35, 1.5, st.bold) : 0;
    }
    if (this.mood !== 'chase') this.peekTo = 0;
    this.peek = approach(this.peek, this.peekTo * (load > 0.3 || toBrake < u * 0.6 ? 0.4 : 1), 2.2 * dt); // only on the straights: off the line a corner is slow
    let D = this.lane(iL, this.w) + this.e + this.peek;
    let slipOff = 0;
    if (this.slip === 'wide' && this.slipOn) slipOff = this.slipSide * this.slipAmt * Math.sin(Math.PI * clamp01(1 - this.slipT / 1.7));
    D += slipOff;
    let lo = -L.edgeR[iL] - 0.2, hi = L.edgeL[iL] + 0.2;
    if (slipOff > 0) hi += 3; else if (slipOff < 0) lo -= 3;
    let cap = 1e9; // speed cap from traffic
    // giving room by lifting is only ever for cars beside or in front of me, and never for longer than a moment
    let give = 1e9, pinched = false;
    let close = 3; // bumper distance to whoever I am tucked up behind, m
    let beaten = false;
    let half = 0; // the half of the road that is mine while somebody is alongside (+1 left, -1 right)
    const early = session.time < 22 && c.lap < 0 || session.time < 14;
    for (let q = 0; q < this.nbN; q++) {
      const j = this.nb[q], o = cars[j];
      if (f.absent[j]) continue;
      const raw = loopDelta(o.s, c.s, len), human = o.player >= 0, od = o.d, odv = f.dv[j];
      // both cars may be crossing the road at an angle: compare their path where I am now
      const slope = clamp(odv / Math.max(8, o.u), -0.6, 0.6), ds = raw * Math.max(0.6, 1 - track.kappa[i0] * (c.d + od) * 0.5) * Math.sqrt(1 + slope * slope);
      if (ds < -CAR_LEN - 0.6) {
        // mirrors: somebody is arriving much faster. I keep my speed, but I do not wander across the road in front of them
        const fast = o.u - u;
        // (and I do not cut back in across a player's nose)
        if (((fast > 6 && -ds - CAR_LEN < fast * 1.3 + 3) || (human && -ds < CAR_LEN + lerp(2.5, 1, st.cover))) && Math.abs(c.d - od) > CAR_WID * 0.8) { const sd = Math.sign(c.d - od), e = f.dAt(j, clamp((-ds - CAR_LEN) / Math.max(1, fast), 0.1, 1.2)) + sd * (CAR_WID + 0.5); if (sd > 0) lo = Math.max(lo, Math.min(e, c.d)); else hi = Math.min(hi, Math.max(e, c.d)); }
        continue;
      }
      const dl = c.d - (od - clamp(raw, -9, 9) * slope), gap = Math.abs(dl) - CAR_WID;
      const slow = o.u < u * 0.6;
      if (ds < CAR_LEN + 0.5 && !(ds > 3.9 && gap < 0.12)) {
        // alongside: hold a car's width, more when the cars are at an angle to each other
        const need = CAR_WID + (raw < -3 ? (human ? lerp(0.75, 0.2, st.cover) : 0.15) : human ? 0.7 : st.gap * 0.75) + 0.3 * load + (o.u < 15 ? 0.3 : 0) + 2.8 * Math.min(0.4, Math.abs(Math.sin(c.relYaw - o.relYaw)));
        // and the faster we drift toward each other, the earlier it has to stop
        const side = dl === 0 ? (this.id > j ? 1 : -1) : Math.sign(dl), drift = clamp(-side * (f.dv[this.id] - odv), 0, 8) * 0.5, pred = f.dAt(j, tL - raw / Math.max(12, o.u));
        // overlap is a fact, their plan only a hope: room is left where they are now, not where they might tuck in later
        const edge = (raw > lerp(-5.8, -4.6, st.cover) ? (side > 0 ? Math.max(pred, od) : Math.min(pred, od)) : pred) + side * (need + drift);
        if (side > 0) lo = Math.max(lo, edge); else hi = Math.min(hi, edge);
        if (raw > -4.4 && ds < CAR_LEN) half = side;
        if (raw > (st.cover < 0.3 ? -3.5 : -2.2) && ds < CAR_LEN) beaten = true;
        if (ds > 0) pinched = true;
        // only a nose at their rear wheel is no claim to the corner: tuck in rather than touch
        if (load > 0.35 && ds > 3 && gap < 0.6) give = Math.min(give, o.u + 0.8 - (0.6 - gap) * 2.6);
        // squeezed: whoever is behind lifts
        const closing = side * (f.dv[this.id] - odv) < -0.4;
        if (gap < 0.35 && ds > (human ? -1 : 0.4) && (closing || gap < 0.1)) give = Math.min(give, o.u - Math.min(3.5, 0.6 + (0.35 - gap) * 5));
        continue;
      }
      if (ds > 40 + (slow ? 220 : 0)) continue;
      const need = CAR_WID + (human ? 0.5 : st.gap * 0.75) + (o.u < 15 ? 0.5 : 0);
      // ahead: can I go past on the side my lane takes me?
      const gb = ds - CAR_LEN, tt = clamp(gb / Math.max(1.5, u - o.u), 0.12, slow ? 3 : 1.3);
      const iO = track.idx(o.s), mineThere = this.lane(iO, this.w) + (slipOff ? 0 : this.e * Math.exp(-2 * tt)), odThen = od + (slow ? odv * Math.min(tt, 0.45) : 0);
      const pref = mineThere - odThen, side = Math.sign(pref);
      if (Math.abs(pref) > 0.7 && (gb < u * 0.5 || slow)) {
        const edge = f.dAt(j, tL - raw / Math.max(12, o.u)) + side * need, room = side > 0 ? edge < L.edgeL[iL] + 0.5 : edge > -L.edgeR[iL] - 0.5;
        if (room) { pinched = true; if (side > 0) lo = Math.max(lo, edge); else hi = Math.min(hi, edge); }
      }
      const goal = clamp(D, lo, hi), reach = 5.2 * Math.max(0, tt - 0.2); // a car does not step sideways at once
      const dMe = c.d + clamp(goal + (mineThere - this.lane(iL, this.w)) - c.d, -reach, reach);
      // are they about to turn across my nose? Judged by how they move now and by where they are going to be in half a second
      const meT = c.d + f.dv[this.id] * 0.5, tp = clamp(tt, 0.25, 0.6),
        across = Math.abs(dl) > 0.8 && ((gb < 1.5 + u * 0.09 && Math.abs(meT - f.dAt(j, 0.5)) < CAR_WID + 0.45) || (tt < 0.7 && u - o.u > 4 && Math.abs(c.d + f.dv[this.id] * tp - f.dAt(j, tp)) < CAR_WID + 0.5));
      const sweep = across || (gb < u * 0.16 && Math.sign(dl) === Math.sign(odv - f.dv[this.id]) && Math.abs(dl) > 0.8);
      const angle = 2.4 * Math.min(0.4, Math.abs(Math.sin(c.relYaw - o.relYaw)));
      if (Math.abs(dMe - odThen) < CAR_WID + 0.14 + 0.3 * load + angle + clamp((u - o.u) * 0.05, 0, 0.7) + (human ? 0.15 : 0) || (gb < 2 && gap < 0.12 + 0.3 * load)
        // they are sweeping across my nose toward the apex: that corner is gone, back out now
        || (gb < u * 0.16 + Math.max(0, u - o.u) * 0.4 && Math.abs(dl + (f.dv[this.id] - odv) * 0.45) < CAR_WID + 0.5 + angle) || across) {
        // follow: the car ahead will brake for its corner a moment before I do
        // (every margin here is bounded: ten cars each a little slower than the next would add up to a traffic jam)
        const m0 = 0.9 * st.tuck + (early ? 1.5 * clamp01(u / 45) : 0) + 0.035 * u * (human ? 1.25 : 1) * lerp(0.35 * st.tuck, 0.95, load);
        // both cars can brake equally hard, so in a braking zone the gap may shrink with the speed: no artificial distance there
        // flat out on a straight the tow may pull me right up to their gearbox: that is what the slingshot is made of
        const run = load < 0.3 && toBrake > u, stopping = o.ax < -9, vo = Math.max(0, o.u + Math.min(0, o.ax) * (stopping ? 0.18 : 0.1)), room = gb - m0 - (sweep ? 2 : 0);
        // they are braking about as hard as I can: a big closing speed can not be shed any more once I am close
        const lim = stopping && room > 0 ? vo + Math.sqrt(9 * room) : 1e9;
        const v = room > 0 ? Math.min(lim, Math.sqrt(vo * vo + 2 * (slow ? 24 : stopping ? lerp(early ? 18 : 32, 16, load * load) : early ? 12 : run ? 42 : 18) * room)) : vo + Math.max(room * 1.2, across || gb < 0.25 ? -3 : -1.2);
        cap = Math.min(cap, Math.max(v, 0));
        if (gb < 3) close = Math.min(close, gb);
      }
    }
    // nobody drives through a wall of cars
    if (lo > hi) { const mid = (lo + hi) / 2; lo = hi = clamp(mid, -L.edgeR[iL] - 0.4, L.edgeL[iL] + 0.4); if (pinched) give = Math.min(give, Math.max(u - 2, 14)); }
    // make room, but not by driving on the grass
    lo = Math.min(lo, L.edgeL[iL] + 0.1); hi = Math.max(hi, -L.edgeR[iL] - 0.1);
    // the patience for it runs out after 0.6 s and takes a second to come back
    if (give < u + 0.3 && this.giveT < 0.6) { this.giveT += dt; cap = Math.min(cap, give); if (this.giveT >= 0.6) this.giveT = 1.6; }
    else this.giveT = this.giveT > 0.6 ? (this.giveT - dt <= 0.6 ? 0 : this.giveT - dt) : Math.max(0, this.giveT - dt);
    const want = clamp(D, lo, hi) - D;
    this.shift = approach(this.shift, want, (Math.abs(want) > Math.abs(this.shift) ? 9 : 4.5) * dt);
    this.aimD = D + this.shift;
    if (this.limping) this.aimD = this.limpTarget(iL);
    ctl.steer = steerToward(veh, track, this.aim, wx.wetLine);

    // ── speed
    let g = this.grip * this.zoneGrip * this.lapPush * (1 - 0.12 * c.dirty * share) * (1 - 0.36 * c.wingDamage * share);
    // temperament: the bold find a little extra when there is somebody to catch, the stubborn when somebody is on their tail
    // (it is paid for in mistakes, see rollZone); the gentle ease off instead. Never beyond what the level allows.
    const hunt = !early && this.near45 && this.target >= 0 ? lerp(-0.03, 0.045, st.bold) : 0, hold = !early && this.threat >= 0 && !this.blue ? 0.04 * st.cover : 0;
    // (nobody slows down for a car that is merely behind: giving up starts when there is a nose alongside)
    this.fire = damp(this.fire, Math.max(hunt, hold), 1.5, dt);
    g = Math.min(g * (1 + this.fire), this.level.max * this.grip / Math.max(0.01, this.level.grip * st.pace));
    if (early) g *= lerp(0.895, 0.96, clamp01(c.driver.traits.attack * 1.3 - 0.4));
    const off = Math.abs(c.d - track.line[i0]);
    // the road where the car will be in a moment, not where it is: crumbs and puddles are seen before they are felt
    const see = Math.min(this.roadAt(i0, c.d, off), this.roadOn(u * 0.35), this.roadOn(u * 0.8), this.roadOn(u * 1.4)); this.road = damp(this.road, see, see < this.road ? 12 : 4, dt); g *= this.road;
    const diving = this.near45 && this.w * L.zones[zone].dir >= 0.95 && (this.mood === 'attack' || this.mood === 'beside') ? st.lateBrake * (early ? 0.2 : 1)
      // having shut the door, a hard defender also brakes a little later than is comfortable
      : this.covered === zone && this.w * L.zones[zone].dir > 0.4 ? 2 * st.cover : 0;
    // later on the brakes, then harder: the extra metres are gone again by the apex
    const zn = L.zones[zone], spare = clamp01((u - zn.vOut) / (0.5 * (zn.vIn - zn.vOut) + 1));
    this.lateNow = approach(this.lateNow, diving * spare, (diving * spare < this.lateNow ? 40 : 14) * dt);
    const iv = track.idx(c.s + u * 0.06 - this.zoneLate - this.lateNow);
    let v = L.speed(iv, this.wS, g);
    // the table is for the standard car: what this one holds more or less at that speed, wings and springs
    const own = veh.cornering(v) * (1 + 0.4 * veh.build.stop * clamp01((u - v) / 12)); if (own !== 1) v = L.speed(iv, this.wS, g * own);
    // somebody has the inside and I am not the fighting kind: let them have it
    if (half !== 0 && beaten && st.cover < 0.3 && toBrake < u * 1.8) v *= lerp(half === L.zones[zone].dir ? 0.95 : 0.91, 1, st.cover / 0.3);
    // two abreast: the corner is tighter on my half of the road than on the line I was going to take
    if (half !== 0 && this.wS * half < 0.9) v = Math.min(v, lerp(v, L.speed(iv, half, g), beaten ? lerp(0.95, 0.7, st.cover) : 0.85));
    // running wide of the intended path: back out of it a little
    const kNow = L.curv(iv, 0), out = (this.lane(i0, this.w) + this.e + this.shift + this.peek - c.d) * Math.sign(kNow);
    if (Math.abs(kNow) > 0.002 && out > 0.5 && this.slip === 'none') v *= 1 - Math.min(0.16, (out - 0.5) * 0.045);
    if (this.slip === 'wide' && this.slipOn) v *= 1.05;
    if (this.slowAhead < 230 && u > 30) v = Math.min(v, Math.max(34, track.vRef[iv] * 0.86));
    const loose = c.surf[0] >= Surface.Grass || c.surf[1] >= Surface.Grass || c.surf[2] >= Surface.Grass;
    // two wheels in the grass on a straight: breathe and steer back, no panic braking
    let ped0 = 1;
    if (loose) { v = Math.min(v, toBrake > u * 1.5 && Math.abs(c.relYaw) < 0.2 ? Math.max(46, u - 0.9) : 46); this.settle = Math.abs(kNow) < 0.002 ? 0.3 : 1.2; }
    if (this.settle > 0) { this.settle -= dt; v = Math.min(v, L.speed(iv, 0, g * 0.9)); }
    if (this.pitSide()) v = Math.min(v, 76);
    if (this.blue && toBrake > u) ped0 = 0.82;
    if (this.limping) v = Math.min(v, this.limpStop ? 0 : 27);
    if (veh.cap < v) v = veh.cap;
    let ped = Math.min(ped0, pedalToward(veh, v));
    if (cap < v) {
      // traffic: breathe off the throttle first, brake only when that is not enough
      const x = cap - u;
      ped = Math.min(ped, x > 0 ? 0.3 + x * 0.7 : x > -1.8 ? 0 : -clamp((-x - 1.6) * 0.3, 0.06, 1));
      if (close < 2 && x < -0.5) ped = Math.min(ped, -clamp(-x * (0.65 - 0.2 * close), 0, 0.9));
    }
    // the easy-going do not drag-race a car that is already alongside
    if (beaten && half !== 0 && !early && st.cover < 0.3) ped = Math.min(ped, lerp(0.72, 1, st.cover / 0.3));
    ctl.throttle = Math.min(this.level.power, Math.max(0, ped)); ctl.brake = Math.max(0, -ped); ctl.shift = 0;
    if (loose) ctl.throttle = Math.min(ctl.throttle, 0.55);
    this.runMistake(dt, u, ped, load);

    // ── wing and battery
    ctl.drs = c.drsAllowed && ctl.throttle > 0.8 && Math.abs(kNow) * u * u < 9 && toBrake > u * 0.35;
    this.battery(u, toBrake, load);
  }

  private battery(u: number, toBrake: number, load: number) {
    const c = this.veh.st, ctl = this.veh.ctl, lv = this.level.boost, ses = this.session;
    if (ctl.throttle < 0.92 || u < 18 || load > 0.75 || toBrake < u * 0.9 || this.limping) { this.boost = false; ctl.boost = false; return; }
    const lastLap = c.lap >= ses.config.laps - 1;
    const fight = this.mood === 'attack' || this.mood === 'defend' || this.mood === 'beside' || (this.threat >= 0 && this.pressure > 0.4)
      || (this.near45 && this.target >= 0 && toBrake > 180);
    // bold drivers empty the battery to get past, stubborn ones to stay ahead, the others save it for clean air
    const will = Math.max(this.target >= 0 ? this.style.bold : 0, this.threat >= 0 ? this.style.cover : 0);
    let floor = lastLap ? 0.02 : fight ? lerp(0.62, 0.02, will) : 0.38;
    if (!fight && u > 68) floor += 0.25; // worth more while the car is still slow
    floor = lerp(fight ? 0.25 + 0.5 * (1 - will) : 0.8, floor, lv);
    if (this.boost) floor -= 0.12;
    this.boost = c.battery > Math.max(0.01, floor) && toBrake > (this.boost ? 0 : 90);
    ctl.boost = this.boost;
  }

  // ───────────────────────────────────────────────────────────── mistakes
  /** dice for the coming corner: how precisely it is hit, and whether it goes wrong */
  private rollZone(zone: number) {
    const st = this.style, c = this.veh.st, r = this.rng, wx = this.session.weather, L = this.L;
    const wear = Math.max(c.wear[0], c.wear[1], c.wear[2], c.wear[3]);
    const wrongTyre = c.compound !== 'I' && c.compound !== 'W' ? smoothstep(0.12, 0.35, wx.wetLine) : c.compound === 'I' ? smoothstep(0.75, 0.95, wx.wetLine) * 0.5 : 0;
    this.zoneGrip = clamp(1 + r.gauss() * st.scatter, 1 - 3 * st.scatter, 1 + 1.4 * st.scatter);
    const attacking = this.mood === 'attack' || this.mood === 'beside';
    this.zoneLate = 0;
    if (this.slip !== 'none' || this.limping || this.session.time < 12) return;
    let p = st.error * (1 + (2.2 - 1.7 * st.cover) * this.pressure) * (1 + 1.1 * smoothstep(0.6, 1, wear)) * (1 + 2.2 * wrongTyre) * (attacking ? 1.1 + 0.4 * st.bold : 1);
    if (wx.rain > 0.03 && wx.wetLine < 0.4) p *= 1.6; // changing conditions
    if (c.lap < 0) p *= 0.5;
    const human = this.humanClose();
    if (human) p *= 0.6;
    if (!r.chance(Math.min(0.2, p))) return;
    const q = r.next();
    this.slip = q < 0.56 ? 'lockup' : q < 0.86 ? 'wide' : 'snap';
    this.slipOn = false; this.slipSide = -L.zones[zone].dir;
    this.slipT = 9;
    this.slipAmt = this.slip === 'lockup' ? r.range(5, 13) : r.range(2.2, 4.6);
    if (this.slip === 'lockup') this.zoneLate += this.slipAmt;
  }
  private humanClose() {
    const { cars, track } = this.session;
    for (let q = 0; q < this.nbN; q++) { const o = cars[this.nb[q]]; if (o.player >= 0) { const g = loopDelta(o.s, this.veh.st.s, track.length); if (g > -14 && g < 16) return true; } }
    return false;
  }
  private runMistake(dt: number, u: number, ped: number, load: number) {
    if (this.slip === 'none') return;
    const c = this.veh.st, veh = this.veh, ctl = veh.ctl, L = this.L, ses = this.session;
    this.slipT -= dt;
    if (!this.slipOn) {
      if (this.slipT <= 0) { this.slip = 'none'; this.zoneLate = 0; return; }
      const z = L.zones[this.zoneNow], toApex = loopDelta(z.apexS, c.s, ses.track.length);
      const go = this.slip === 'lockup' ? ped < -0.55 && u > 24 : this.slip === 'wide' ? toApex < 4 && toApex > -30 : toApex < -6 && toApex > -60 && u < 62 && load > 0.35 && ped > 0.4;
      if (!go) return;
      this.slipOn = true;
      this.slipT = this.slip === 'lockup' ? 0.28 + this.slipAmt * 0.035 : this.slip === 'wide' ? 1.7 : 0.3 + this.slipAmt * 0.07;
      if (this.slip !== 'snap') ses.events.emit('mistake', { car: this.id, kind: this.slip });
    }
    if (this.slip === 'lockup') { veh.assists.abs = false; ctl.brake = 1; ctl.throttle = 0; }
    if (this.slip === 'snap') {
      // too much right foot, too early
      veh.assists.tc = 0; veh.assists.stability = 0.15; ctl.throttle = 1; ctl.brake = 0; ctl.steer = clamp(ctl.steer * 1.35, -1, 1);
    }
    if (this.slipT <= 0) {
      if (this.slip === 'snap' && Math.abs(c.relYaw) > 0.5) ses.events.emit('mistake', { car: this.id, kind: 'spin' });
      veh.assists.abs = true; veh.assists.tc = 2; veh.assists.stability = 0.9;
      this.slip = 'none'; this.slipOn = false; this.zoneLate = 0; this.settle = 0.8;
    }
  }

  // ───────────────────────────────────────────────────────────── trouble
  /** facing the wrong way or beached: sort it out like a driver would. Returns true while in charge. */
  private recovering(dt: number): boolean {
    const c = this.veh.st, ctl = this.veh.ctl, ses = this.session, t = ses.track, rel = c.relYaw, a = Math.abs(rel);
    if (c.dist > this.failAt && !this.limping) { this.limping = true; this.limpSide = t.wallL[c.ti] > t.wallR[c.ti] ? 1 : -1; this.mood = 'limp'; }
    if (this.limping && c.speed < 1.2) { ses.retire(this.id); return true; }
    const lost = a > 1.05 || (this.lostT > 0 && (a > 0.5 || c.u < 0.5));
    if (!lost || ses.time < 5) { this.lostT = 0; this.revT = 0; this.waitT = 0; return false; }
    this.lostT += dt; this.mood = 'recover';
    this.w = this.style.bias; this.e = this.ev = this.shift = 0;
    this.veh.assists.abs = true; this.veh.assists.tc = 2; this.veh.assists.stability = 0.9; this.slip = 'none';
    ctl.boost = ctl.drs = false; ctl.shift = 0;
    if (c.speed > 8 && c.u > -1) { ctl.brake = 0.75; ctl.throttle = 0; ctl.steer = clamp(-rel * 0.8, -1, 1) * (c.u > 0 ? 1 : 0); return true; }
    // room in front of the nose?
    const sn = Math.sin(rel), ahead = sn > 0 ? (t.wallL[c.ti] - c.d) / Math.max(0.1, sn) : (t.wallR[c.ti] + c.d) / Math.max(0.1, -sn);
    if (this.revT <= 0 && ahead < 5.5 && a > 0.7) this.revT = 1.5;
    if (this.revT > 0) {
      this.revT -= dt;
      ctl.throttle = 0; ctl.brake = 1; ctl.steer = Math.sign(rel);
      if (a < 0.45) this.revT = 0;
    } else { ctl.brake = 0; ctl.throttle = c.u < 7 ? 0.5 : 0.1; ctl.steer = -Math.sign(rel); }
    return true;
  }
  /** pulling off the road with a dying car */
  private limpTarget(i: number): number {
    const t = this.session.track, c = this.veh.st;
    const lim = (this.limpSide > 0 ? t.wallL[i] : t.wallR[i]) - 1.5;
    if (Math.abs(c.d) > Math.min(t.hw[i] + 1.4, lim - 0.4) && c.u < 30) this.limpStop = true;
    return this.limpSide * Math.min(lim, t.hw[i] + 3.2);
  }
  private limpStop = false;
}

export function createAiDriver(session: RaceSession, veh: Vehicle): AiDriver {
  return new RaceDriver(session, veh);
}
export type { CarState };
