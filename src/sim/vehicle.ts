import { factor, levelsOf } from '../data/potential';
import { downOf, noBuild, type Build } from '../data/parts';
import { approach, clamp, clamp01, damp, lerp, loopDelta, smoothstep, wrapAngle } from '../core/math';
import { emptyControls, type Assists, type CarState, type Compound, type Controls, type DriverDef, type TeamDef } from '../core/types';
import { Surface, blankSample, type Track } from '../track/track';
import { makeDamage } from './damage';
import { tyreState, type Ground } from './ground';
import { CAR, G } from './spec';
import { TYRES, compoundGrip, gapGrip, gapWear, tempGrip, wearCondition, wearGrip } from './tyres';

/** slip angle (rad) at which each axle peaks */
export const PEAK_F = 0.118;
export const PEAK_R = 0.105;

const SURF_MU = [1, 0.97, 0.94, 0.56, 0.6, 1];
/** rolling drag in units of g, applied per axle fraction */
const SURF_DRAG = [0, 0.004, 0.012, 0.1, 0.42, 0];
/** km/h at redline for each gear */
/**
 * The manual gearbox. The automatic plays safe: it changes a little early and the drive breaks for a moment.
 * A shift made by hand while the lamps are full keeps the turbo on song, a lazy one drops out of the power band.
 */
export const SHIFT = {
  /** revs (1 = redline) from which an upshift is clean, and just acceptable */
  clean: 0.945, ok: 0.89,
  /** how long the engine may hang on the limiter before the shift counts as late, s */
  limit: 0.13,
  /** a downshift goes in once the engine survives it; asked for up to `wait` seconds early it is kept, earlier than that refused */
  max: 1.04, wait: 0.2,
  /** nobody has to change down: it happens by itself once the lower gear would turn no faster than this. Late, so that hands which are quicker still fill the battery better */
  drop: 0.72,
  /** extra power right after a clean shift, and how fast it fades (1/s) */
  bonus: 0.12, fade: 0.8,
};
/** an engine is strong below the one speed or above the other, m/s: between 200 and 290 km/h it goes over */
export const LOW = 55, HIGH = 80;
const GEAR_TOP = [0, 98, 138, 176, 212, 247, 281, 314, 352].map((v) => v / 3.6);

/** the battery counts as empty below this much of a full one; `again` = what a held key waits for afterwards, a good second of push */
export const BATTERY = { empty: 0.002, again: 0.05 };

/** automatic DRS: seconds off the brake before it opens again, and how many seconds of zone must be left to make it worth it */
const DRS_REST = 2.5, DRS_WORTH = 1.2;
export const PLAYER_ASSISTS: Assists = { steer: 1, abs: true, tc: 2, stability: 0.75, autoGear: true, guide: 0, autoGas: false, autoBrake: false, autoDrs: true };
export const AI_ASSISTS: Assists = { steer: 1, abs: true, tc: 2, stability: 0.9, autoGear: true, guide: 0, autoGas: false, autoBrake: false, autoDrs: false };

/** normalised lateral force for normalised slip x = alpha/peak */
export function tyreShape(x: number): number {
  const a = Math.abs(x), s = x < 0 ? -1 : 1;
  if (a <= 1) return s * a * (1.5 - 0.5 * a * a);
  return s * (1 - 0.15 * (1 - Math.exp(-(a - 1) * 0.85)));
}
/** inverse of the rising part of tyreShape: slip needed for a force fraction 0..1 */
export function tyreShapeInv(y: number): number {
  const s = y < 0 ? -1 : 1, a = Math.min(1, Math.abs(y));
  // solve 1.5x - 0.5x^3 = a
  let x = a / 1.5;
  for (let i = 0; i < 5; i++) { const f = 1.5 * x - 0.5 * x * x * x - a, d = 1.5 - 1.5 * x * x; x -= f / Math.max(d, 0.08); x = clamp(x, 0, 1); }
  return s * x;
}

export interface StepEnv {
  track: Track;
  /** surface water off / on the racing line */
  wet: number; wetLine: number;
  /** tyre wear multiplier */
  tyreWear: number;
  light?: boolean;
  damage: boolean;
  /** what lies on the road and what the verge has been through; without it every surface is as new */
  ground?: Ground;
  onWall?: (car: Vehicle, force: number) => void;
  /** every moment a car presses against a barrier: its normal (towards the road), closing and sliding speed. Returns whether the front wing pays */
  onTouch?: (car: Vehicle, nx: number, nz: number, force: number, slide: number) => boolean;
  onLockup?: (car: Vehicle) => void;
}

export function makeCarState(id: number, driver: DriverDef, team: TeamDef, player: number, compound: Compound): CarState {
  return {
    id, driver, team, player,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, heave: 0, roadPitch: 0, roadRoll: 0, press: [1, 1], air: [0, 0],
    u: 0, v: 0, r: 0, speed: 0, ax: 0, ay: 0,
    steerAngle: 0, wheelAngle: [0, 0, 0, 0], slip: [0, 0, 0, 0], lock: [0, 0], spin: 0, surf: [0, 0, 0, 0],
    gear: 1, rpm: CAR.idle, shiftT: 9, shiftDir: 1, shiftGrade: '', denyT: 9, throttle: 0, brake: 0, boosting: false, battery: 1,
    drsOpen: false, drsAllowed: false, drsLeft: 0, tow: 0, dirty: 0,
    compound, wear: [0, 0, 0, 0], temp: [88, 88, 88, 88], tyreLaps: 0, dirt: [0, 0, 0, 0], pick: [0, 0, 0, 0], flat: [0, 0, 0, 0], crumbs: [0, 0, 0, 0], pool: [0, 0, 0, 0], grip: 1, wingDamage: 0, dmg: makeDamage(),
    ti: -1, s: 0, d: 0, lap: -1, dist: 0, offTrack: false, relYaw: 0,
    pit: { phase: 'none', next: 'M', t: 0, total: 0, stops: 0, history: [] },
    retired: false, finished: false, hit: 0, hitT: 99,
  };
}

const loose = (k: number, wet: number) => (k < 0.8 ? k * wet : k);

/**
 * How the car rides over hills (only on circuits with `relief`). Each axle carries its share of the car on a spring: the road rising under
 * it squeezes the spring and the tyre is pushed into the ground, the road falling away lets go of it. A tyre can push but never pull: when
 * nothing is left the wheel hangs in the air and the car flies until gravity and downforce bring it back.
 */
export const RIDE = {
  /** spring rate per kilogram (natural frequency squared, 1/s²) and damping, 1/s */
  k: 480, c: 30,
  /** travel until the floor and the bump stops meet the road, m, and how much harder they are than the spring */
  stop: 0.052, hard: 3.2,
} as const;

export class Vehicle {
  readonly st: CarState;
  readonly ctl: Controls = emptyControls();
  assists: Assists;
  /** performance multipliers: engine power, downforce, tyre friction */
  wearRate = 1;
  potential = levelsOf();
  launchSpin = 1;
  private sliding = false;
  get protection() { return factor('strength', this.potential.strength); }
  /** how far apart the slicks are in grip (RaceConfig.tyreGap) */
  tyreGap = 1;
  enginePowerAt(speed: number) { const b = this.build; return b.low === 0 && b.high === 0 ? this.perf.power : this.perf.power * (1 + lerp(b.low, b.high, smoothstep(LOW, HIGH, speed))); }
  perf = { power: 1, aero: 1, grip: 1 };
  /** the parts on this car: shares added to the standard one. All nought where everybody drives the same car */
  build: Build = noBuild();
  /** what they do to the tyres' grip at a speed */
  springs(u: number) { const b = this.build; return b.slow === 0 && b.fast === 0 ? 1 : 1 + lerp(b.slow, b.fast, smoothstep(34, 60, u)); }
  /** how much more grip this car has in a corner taken at speed u than the standard one: team, wings and springs */
  cornering(u: number) { const k = (CAR.kDown * u * u) / CAR.mass; return this.springs(u) * (1 + ((this.perf.aero * (1 + downOf(this.build)) - 1) * k) / (G + k)); }
  /** multiplies rear traction during the launch phase, set by the session */
  launch = 1;
  /** hard speed cap (pit limiter), m/s; Infinity = off */
  limiter = Infinity;
  /** how much of what it can do a computer driver asks of this car, and the speed they are content with */
  pace = 1; cap = Infinity;
  /** true while the car is held (grid, pit box) */
  hold = false;
  /** Heading of the automatic pit guide, only during the approach and docking manoeuvre. */
  pitHeading: number | null = null;
  private wingRest = 0;
  /** the battery has run dry under a key that is still held */
  private dry = false;
  /** collision impulse share, lets the session protect cars briefly after a respawn */
  ghost = 0;
  /** put back on the road at a standstill: for so long (s) the ghost waits for the car to get going */
  parked = 0;

  /** manual gearbox: time on the limiter in this gear, a downshift waiting for the revs to fall, and turbo pressure kept by clean shifts */
  private limT = 0; private downT = 0; private song = 0;
  /** the speed of the last change up: until the car is slower than that nothing undoes it */
  private upU = 99;
  private tyreFx = [0, 0];
  private pitchV = 0; private rollV = 0;
  /** how far each axle's body stands above (+) or below its rest height over the road, how fast it moves, and what that does to the load, N */
  private readonly ext = [0, 0]; private readonly extV = [0, 0]; private readonly dyn = [0, 0];
  /** the car is on a circuit with hills; what they add to the picture of the body: pitch and height */
  private rides = false; private nod = 0; private rise = 0;
  private lastLock = 0;
  /** share of each axle's grip left for cornering in the previous step */
  private keepF = 1; private keepR = 1;
  /** where each wheel stands in track space, the grip of what is under it, and the water film the four of them see */
  private readonly ws = new Float64Array(4); private readonly wd = new Float64Array(4);
  private readonly mu = new Float64Array(4).fill(1); private film = -1; private bite = 1;
  private smp = blankSample();
  private cor: [number, number] = [0, 0];

  constructor(st: CarState, assists: Assists = AI_ASSISTS) {
    this.st = st;
    this.assists = assists;
  }

  /** Put the car on the track facing along it. */
  place(track: Track, s: number, d: number, speed = 0, yaw?: number) {
    const c = this.st, p = track.at(s, d, this.smp);
    c.x = p.x; c.z = p.z; c.y = p.y;
    c.yaw = yaw ?? Math.atan2(p.tx, p.tz);
    c.u = speed; c.v = 0; c.r = yaw === undefined ? speed * p.kappa : 0; c.speed = speed;
    c.ti = p.i; c.s = p.s; c.d = d; c.relYaw = 0;
    c.ax = c.ay = 0; c.steerAngle = 0; c.lock[0] = c.lock[1] = 0; c.spin = 0;
    c.gear = this.autoGearFor(speed); c.rpm = CAR.idle;
    this.upU = 99; this.settle();
    this.locate(track);
  }

  /** the same anywhere in the world, looking anywhere */
  pose(track: Track, x: number, z: number, yaw: number, speed: number) {
    const p = track.project(x, z, -1, this.smp); this.place(track, p.s, p.d, speed); const c = this.st; c.x = x; c.z = z; c.yaw = yaw; c.r = 0; this.locate(track);
  }

  /** grip of each axle right now (without load), exposed for AI and UI */
  axleMu(front: boolean, wetHere: number): number {
    const c = this.st, a = front ? 0 : 2;
    // outside tyre does the work
    const w = Math.max(c.wear[a], c.wear[a + 1]) * 0.65 + Math.min(c.wear[a], c.wear[a + 1]) * 0.35;
    const t = (tempGrip(c.temp[a]) + tempGrip(c.temp[a + 1])) / 2;
    // the dirtier of the two decides less than the one that carries the load, and nobody knows which that will be: the middle
    const q = this.bite * (1 - (tyreState(c.dirt[a], c.pick[a], c.flat[a]) + tyreState(c.dirt[a + 1], c.pick[a + 1], c.flat[a + 1])) / 2);
    return CAR.mu * this.perf.grip * this.springs(c.u) * compoundGrip(c.compound, wetHere) * gapGrip(c.compound, this.tyreGap) * wearGrip(w) * t * (1 - q) * factor('rain', this.potential.rain * smoothstep(0, .6, wetHere));
  }
  wetHere(env: StepEnv): number {
    if (env.ground && this.film >= 0) return this.film;
    const c = this.st, off = Math.abs(c.d - env.track.line[c.ti < 0 ? 0 : c.ti]);
    return lerp(env.wetLine, env.wet, smoothstep(1.3, 3.6, off));
  }
  /** approximate maximum lateral acceleration at a speed, m/s² */
  maxLat(u: number, wetHere: number): number {
    const mu = Math.min(this.axleMu(true, wetHere), this.axleMu(false, wetHere) * 1.05);
    const hill = this.rides ? clamp(Math.min(this.st.press[0], this.st.press[1]), 0.25, 1.5) : 1;
    return mu * (G + (CAR.kDown * this.perf.aero * (1 + downOf(this.build)) * (1 - 0.22 * this.st.wingDamage) * u * u) / CAR.mass) * hill;
  }

  /** revs this speed would mean in a gear, 1 = redline */
  gearRatio(gear: number) { return this.st.u / GEAR_TOP[gear]; }
  autoGearFor(u: number) {
    for (let g = 1; g < 8; g++) if (u < GEAR_TOP[g] * 0.95) return g;
    return 8;
  }

  step(dt: number, env: StepEnv) {
    const n = 2, h = dt / n;
    this.controls(dt);
    this.feel(dt, env);
    for (let i = 0; i < n; i++) this.integrate(h, env);
    this.locate(env.track);
    this.walls(env);
    this.thermals(dt, env);
    this.attitude(dt);
    const c = this.st;
    c.hitT += dt; c.shiftT += dt;
    const w = (c.u / CAR.wheelRadiusF) * dt;
    c.wheelAngle[0] += w * (1 - c.lock[0]); c.wheelAngle[1] += w * (1 - c.lock[0]);
    const wr = w * (1 - c.lock[1]) + c.spin * 40 * dt;
    c.wheelAngle[2] += wr; c.wheelAngle[3] += wr;
  }

  /**
   * The ground under each wheel, and what the wheel does to it. Grip arrives over a tenth of a second and half a car's width, so a
   * patch of crumbs is something one drives onto, never a trapdoor.
   */
  feel(dt: number, env: StepEnv) {
    const g = env.ground, c = this.st; if (!g) { this.film = -1; this.mu.fill(1); return; }
    // whoever drives with help gets the milder half of it; nothing at all changes in the driving school
    const a = this.assists; this.bite = g.bite * (this.st.player < 0 ? 1 : a.autoBrake ? 0.4 : a.stability >= 0.7 ? 0.65 : 1); const L = env.track.line; let film = 0;
    for (let j = 0; j < 4; j++) {
      const o = g.cellAt(this.ws[j], this.wd[j]), x = this.wd[j] - L[env.track.idx(this.ws[j])], sf = c.surf[j], f = g.filmAt(o, x), p = g.poolAt(o); film += f / 4;
      const loose = sf === Surface.Grass || sf === Surface.Gravel;
      // wet paint: kerbs and run-off
      const paint = sf === Surface.Kerb || sf === Surface.Runoff ? 1 - 0.13 * this.bite * smoothstep(0.05, 0.3, f) : 1;
      const m = loose ? g.looseAt(o, sf, c.compound, SURF_MU[sf] * (1 - 0.3 * env.wet), this.bite) : SURF_MU[sf] * paint * (sf === Surface.Pit ? 1 : g.hardAt(o, x, f, this.bite));
      this.mu[j] = damp(this.mu[j], m, m < this.mu[j] ? 11 : 16, dt);
      c.pool[j] = p; c.crumbs[j] = loose ? 0 : g.soft[o] ? 0 : g.crumb[o];
      if (!this.hold && this.ghost <= 0 && sf !== Surface.Pit) g.roll(c, j, this.ws[j], this.wd[j], this.tyreFx[j > 1 ? 1 : 0], dt);
    }
    this.film = this.bite > 0 ? film : -1;
  }

  /** what the ground under it and the dirt on its tyres leave of this car's grip, for whoever helps the driver: 1 = all of it */
  footing(ahead: number): number {
    const c = this.st, q = Math.min(tyreState(c.dirt[0], c.pick[0], c.flat[0]) + tyreState(c.dirt[1], c.pick[1], c.flat[1]), tyreState(c.dirt[2], c.pick[2], c.flat[2]) + tyreState(c.dirt[3], c.pick[3], c.flat[3])) / 2;
    return ahead * (1 - this.bite * (1 - q));
  }
  private under(j: number, own: number): number { const k = this.mu[j], s = this.st.surf[j]; return s === Surface.Grass || s === Surface.Gravel ? lerp(k, k / own, this.bite) : k; }

  private controls(dt: number) {
    const c = this.st, q = this.ctl, as = this.assists;
    c.throttle = approach(c.throttle, clamp01(q.throttle), dt * 9);
    c.brake = approach(c.brake, clamp01(q.brake), dt * (q.brake > c.brake ? 11 : 16));
    if (this.hold) { c.throttle = clamp01(q.throttle); c.brake = 1; }
    // run dry with the key held: off, and off it stays until the key has been up or there is a push worth having in it again
    this.dry = q.boost && c.battery < (this.dry ? BATTERY.again : BATTERY.empty);
    c.boosting = q.boost && !this.dry && c.throttle > 0.5 && c.u > 15 && !this.hold;
    // one zone, one opening. The automatic brake dabs to hold a speed, and the wing used to flap along with it: a dab does not count, and after real braking the wing rests
    const braking = c.brake >= (as.autoBrake ? 0.3 : 0.05); this.wingRest = !c.drsAllowed ? 0 : braking ? DRS_REST : Math.max(0, this.wingRest - dt);
    c.drsOpen = c.drsAllowed && !braking && (q.drs || c.drsOpen || (as.autoDrs && this.wingRest <= 0 && c.u > 14 && c.drsLeft > c.u * DRS_WORTH));
    // gearbox
    if (as.autoGear) {
      const ratio = c.u / GEAR_TOP[c.gear];
      if (ratio > 0.965 && c.gear < 8 && c.shiftT > 0.13) this.shift(1);
      else if (c.gear > 1 && c.u / GEAR_TOP[c.gear - 1] < (c.throttle > 0.5 ? 0.8 : 0.88) && c.shiftT > (c.brake > 0.3 ? 0.085 : 0.16)) this.shift(-1);
    } else this.manual(dt);
    const slipRpm = this.hold || (c.u < GEAR_TOP[1] * 0.75 && (as.autoGear || c.gear < 3));
    let rpm = (c.u / GEAR_TOP[c.gear]) * CAR.redline;
    if (slipRpm) rpm = Math.max(rpm, lerp(CAR.idle, this.hold ? 11400 : 9800, c.throttle));
    rpm += c.spin * 2600;
    rpm = clamp(rpm, CAR.idle, CAR.redline * 1.01);
    c.rpm = damp(c.rpm, rpm, this.hold ? 9 : 45, dt);
  }
  private shift(dir: number) {
    this.st.gear += dir; this.st.shiftT = 0; this.st.shiftDir = dir; this.st.shiftGrade = '';
  }
  /** gears by hand: up whenever asked, down as soon as the engine can take it, and by itself once the revs have fallen */
  private manual(dt: number) {
    const c = this.st, q = this.ctl, x = this.gearRatio(c.gear);
    this.limT = x > 0.995 && c.throttle > 0.4 ? this.limT + dt : 0;
    this.song = c.throttle < 0.3 ? 0 : this.song * Math.exp(-SHIFT.fade * dt);
    c.denyT += dt;
    if (q.shift > 0 && c.shiftT > 0.05) {
      q.shift = 0; this.downT = 0;
      if (c.gear < 8) {
        // out of the pits, off the grid or off the throttle nobody is judging
        const grade = c.throttle < 0.5 || this.hold ? '' : this.limT > SHIFT.limit ? 'late' : x >= SHIFT.clean ? 'clean' : x >= SHIFT.ok ? 'ok' : 'early';
        this.shift(1); this.upU = c.u; c.shiftGrade = grade; if (grade === 'clean') this.song = 1; this.limT = 0;
      }
    } else if (q.shift < 0) { q.shift = 0; if (c.gear > 1) this.downT = SHIFT.wait; }
    if (this.downT > 0) {
      if (c.gear > 1 && this.gearRatio(c.gear - 1) < SHIFT.max) { if (c.shiftT > 0.05) { this.shift(-1); this.downT = 0; } }
      else if ((this.downT -= dt) <= 0) { this.downT = 0; c.denyT = 0; }
    }
    if (this.assists.autoDown !== false && c.gear > 1 && !this.hold && c.shiftT > 0.1 && c.u < this.upU - 1.5 && this.gearRatio(c.gear - 1) < SHIFT.drop) { this.shift(-1); this.downT = 0; }
    // anti-stall: at walking pace the clutch opens and first goes in by itself
    if (c.u < 6 && c.gear > 1 && !this.hold && c.throttle > 0.1) this.shift(-1);
  }

  private integrate(dt: number, env: StepEnv) {
    const c = this.st, as = this.assists, m = CAR.mass, track = env.track;
    if (this.hold) {
      if (this.rides) this.settle();
      c.u = c.v = c.r = 0; c.ax = damp(c.ax, 0, 10, dt); c.ay = damp(c.ay, 0, 10, dt); c.speed = 0;
      c.spin = 0; c.lock[0] = c.lock[1] = 0; c.slip.fill(0);
      return;
    }
    const u = c.u, uu = Math.max(Math.abs(u), 3.5), wet = this.wetHere(env);

    // ── loads
    const q = u * u;
    const b = this.build, down = CAR.kDown * this.perf.aero * (1 + downOf(b)) * q * (1 - 0.13 * c.dirty) * (c.drsOpen ? 0.84 : 1);
    // a stronger wing at one end moves the balance there: felt in the hands, too little to throw the car off
    const mid = CAR.aeroFront + 0.11 * (b.front - b.rear), af = mid * (1 - 0.42 * c.wingDamage);
    const trans = clamp((m * c.ax * CAR.cgH) / CAR.wheelbase, -5200, 4200);
    let Fzf = Math.max(300, (m * G * CAR.b) / CAR.wheelbase + down * af - trans);
    let Fzr = Math.max(300, (m * G * CAR.a) / CAR.wheelbase + down * (1 - mid) + trans);
    if (track.relief) { this.rides = true; this.ride(dt, track, u, Fzf, Fzr); Fzf = Math.max(120, Fzf + this.dyn[0]); Fzr = Math.max(120, Fzr + this.dyn[1]); }

    // ── surface under each axle
    const s0 = SURF_MU[c.surf[0]], s1 = SURF_MU[c.surf[1]], s2 = SURF_MU[c.surf[2]], s3 = SURF_MU[c.surf[3]];
    const wetLoose = 1 - 0.3 * env.wet;
    // on loose ground the tread and the soil settle it between them: what the compound does with water does not come on top
    const live = env.ground !== undefined && this.bite > 0, own = live ? Math.max(0.3, compoundGrip(c.compound, wet)) / TYRES[c.compound].base : 1;
    const sf = live ? (this.under(0, own) + this.under(1, own)) / 2 : (loose(s0, wetLoose) + loose(s1, wetLoose)) / 2, sr = live ? (this.under(2, own) + this.under(3, own)) / 2 : (loose(s2, wetLoose) + loose(s3, wetLoose)) / 2;
    const swim = c.compound === 'W' ? 0.25 : c.compound === 'I' ? 0.7 : 1, bite = live ? this.bite : 0;
    const aqua = 1 - 0.18 * smoothstep(0.55, 1, wet) * smoothstep(55, 85, u) * swim;
    // standing water lifts a tyre off the road, the faster the higher
    const swimF = 1 - bite * swim * (0.06 + 0.3 * smoothstep(18, 62, u)) * (c.pool[0] + c.pool[1]) / 2, swimR = 1 - bite * swim * (0.06 + 0.3 * smoothstep(18, 62, u)) * (c.pool[2] + c.pool[3]) / 2;
    const capF = this.axleMu(true, wet) * Fzf * sf * aqua * swimF;
    // rear carries a touch more friction than the front so the limit is a gentle push, not a snap
    const capR = this.axleMu(false, wet) * 1.07 * Fzr * sr * aqua * swimR;

    // ── steering
    const betaF = Math.atan2(c.v + CAR.a * c.r, uu);
    const steer = clamp(this.ctl.steer, -1, 1);
    const kMax = Math.min(0.105, ((capF + capR) / m) / Math.max(q, 60));
    const direct = steer * Math.min(0.4, CAR.wheelbase * kMax + PEAK_F * 1.25);
    // never ask the front for more yaw than the rear can hold right now (driving, braking, worn, on grass)
    const hold = (CAR.b * capR * this.keepR) / Math.max(1, CAR.a * capF * this.keepF);
    const room = hold >= 1.02 ? 1.02 : tyreShapeInv(clamp(hold * 0.975, 0.12, 1));
    const slipAware = betaF + clamp(steer * 1.02, -room, room) * PEAK_F;
    let target = lerp(direct, slipAware, as.steer * smoothstep(5, 14, u));
    target = clamp(target, -0.44, 0.44);
    c.steerAngle = approach(c.steerAngle, target, dt * 5.5);

    // ── slip angles and demanded lateral fractions
    const alF = c.steerAngle - betaF;
    const alR = -Math.atan2(c.v - CAR.b * c.r, uu);
    const xf = alF / PEAK_F, xr = alR / PEAK_R;
    let yf = tyreShape(xf), yr = tyreShape(xr);

    // ── longitudinal
    const hand = as.autoGear ? 1 : lug(c.rpm) * (1 + SHIFT.bonus * this.song);
    const power = CAR.power * this.enginePowerAt(u) * powerCurve(c.rpm) * hand + (c.boosting ? CAR.boostPower * (1 + b.push) : 0);
    const cut = c.shiftT < 0.045 && c.shiftDir > 0 && c.shiftGrade !== 'clean' ? 0.25 : 1;
    let drive = u >= this.limiter ? 0 : (c.throttle * power * cut) / Math.max(u, 9);
    if (u > this.limiter - 1.5 && this.limiter < 1e3) drive *= clamp01((this.limiter - u) / 1.5);
    const engBrake = u > 1 ? (1 - c.throttle) * m * (1.4 + 1.6 * (c.rpm / CAR.redline)) : 0;
    // better brakes: more of the tyre goes into stopping
    const stop = 1 + b.stop, brakeMax = m * CAR.maxBrakeDecel * stop;
    let brF = c.brake * brakeMax * 0.56, brR = c.brake * brakeMax * 0.44 + engBrake;
    if (u > this.limiter + 0.5) { brF += m * 16; brR += m * 12; }

    let fxF: number, fxR: number;
    let lockF = 0, lockR = 0, spin = 0;
    if (as.abs) {
      const lim = capF * stop * 0.955 * Math.sqrt(1 - sqr(0.76 * Math.min(1, Math.abs(yf))));
      if (brF > lim) { lockF = clamp01((brF / lim - 1) * 0.1) * 0.35; brF = lim; }
      const limR = capR * stop * 0.9 * Math.sqrt(1 - sqr(0.95 * Math.min(1, Math.max(Math.abs(yr), Math.abs(yf) * 0.92))));
      brR = Math.min(brR, limR);
    } else {
      if (brF > capF) { lockF = clamp01((brF / capF - 1) * 1.6 + 0.25); brF = capF * lerp(1, 0.8, lockF); }
      if (brR > capR) { lockR = clamp01((brR / capR - 1) * 1.4 + 0.2); brR = capR * lerp(1, 0.8, lockR); }
    }
    if (drive > 0) {
      const L = this.launch;
      if (as.tc === 2) {
        const lim = capR * L * 0.97 * Math.sqrt(1 - sqr(0.965 * Math.min(1, Math.max(Math.abs(yr), Math.abs(yf) * 0.94))));
        if (drive > lim) { spin = L < 1 ? (1 - L) * 2.4 : clamp01((drive / lim - 1) * 0.12) * 0.25; drive = lim; }
      } else {
        const keep = as.tc === 1 ? 0.8 : 0.45;
        const lim = capR * L * Math.sqrt(1 - sqr(keep * Math.min(1, Math.abs(yr))));
        if (drive > lim) { spin = clamp01((drive / lim - 1) * (as.tc === 1 ? 0.45 : 1.1)) + (1 - L); drive = lim * lerp(1, 0.86, clamp01(spin) * this.launchSpin); }
      }
    }
    c.lock[0] = damp(c.lock[0], lockF, 18, dt); c.lock[1] = damp(c.lock[1], lockR, 18, dt);
    c.spin = damp(c.spin, clamp01(spin) * this.launchSpin, 12, dt);
    const dir = u > 0.3 ? 1 : u < -0.3 ? -1 : u / 0.3;
    fxF = -brF * dir;
    fxR = drive - brR * dir;
    // reverse gear: brake at standstill rolls backwards slowly
    if (u < 1.5 && this.ctl.brake > 0.5 && this.ctl.throttle < 0.1 && (c.pit.phase === 'none' || c.pit.phase === 'requested')) {
      fxF = 0; fxR = u > -7 ? -m * 4.5 : 0;
    }

    // ── friction ellipse on what is left for cornering
    const lf = Math.sqrt(Math.max(0.03, 1 - sqr(Math.min(1, fxF / (capF * (fxF < 0 ? stop : 1)))))) * (1 - 0.72 * c.lock[0]);
    const lr = Math.sqrt(Math.max(0.03, 1 - sqr(Math.min(1, fxR / (capR * (fxR < 0 ? stop : 1)))))) * (1 - 0.6 * c.lock[1]) * (1 - 0.42 * c.spin);
    this.keepF = damp(this.keepF, lf, 30, dt); this.keepR = damp(this.keepR, lr, 30, dt);
    const fyF = capF * yf * lf, fyR = capR * yr * lr;

    // ── resistances
    const drag = CAR.kDrag * (1 + b.drag) * q * (1 - 0.3 * c.tow) * (c.drsOpen ? 0.8 - b.drs : 1) * (1 + 0.08 * c.wingDamage);
    const sd = (SURF_DRAG[c.surf[0]] + SURF_DRAG[c.surf[1]] + SURF_DRAG[c.surf[2]] + SURF_DRAG[c.surf[3]]) / 4;
    const roll = m * G * (0.011 + sd + 0.02 * wet * Math.min(1, u / 50));
    const res = drag * Math.sign(u) + roll * dir;

    const cs = Math.cos(c.steerAngle), sn = Math.sin(c.steerAngle);
    let ax = (fxF * cs - fyF * sn * 0.6 + fxR - res) / m - G * Math.sin(c.roadPitch);
    let ay = (fyF * cs + fyR + fxF * sn) / m + G * Math.sin(c.roadRoll);
    let mz = CAR.a * (fyF * cs + fxF * sn) - CAR.b * fyR;

    // ── stability assist: damps yaw only when the tail is really going
    const beta = Math.atan2(c.v, uu);
    const wantR = clamp(Math.abs(this.ctl.steer) > 0.02 ? ay / uu : 0, -3, 3);
    const over = smoothstep(0.055, 0.2, Math.abs(beta));
    mz -= as.stability * CAR.izz * (over * 7 * (c.r - wantR) - over * 9 * beta * Math.min(1, u / 20)) + CAR.izz * 0.9 * (c.r - wantR) * as.stability;

    // Latch only after a real slide in the loose stuff. Never change initial grip,
    // surface drag or steering. Help the tail settle as the driver regains control.
    if (this.potential.rescue) {
      const slip = Math.abs(beta);
      if (this.sliding) {
        if (slip < .045 || u < 4) this.sliding = false;
        else {
          const settle = (factor('rescue', this.potential.rescue) - 1) * dt;
          c.v *= 1 - settle;
          c.r += (wantR - c.r) * settle;
        }
      } else if (u > 4 && slip > .16 && (c.surf.includes(Surface.Grass) || c.surf.includes(Surface.Gravel))) this.sliding = true;
    }

    // integrate in the rotating frame
    const du = ax + c.v * c.r, dv = ay - c.u * c.r;
    c.u += du * dt; c.v += dv * dt; c.r += (mz / CAR.izz) * dt;
    if (Math.abs(c.u) < 5) {
      // low speed: roll like a trolley so it can never jitter or spin on the spot
      const k = 1 - smoothstep(1.5, 5, Math.abs(c.u));
      const rk = (c.u * Math.tan(c.steerAngle)) / CAR.wheelbase;
      c.r = lerp(c.r, rk, k * Math.min(1, dt * 30));
      c.v = lerp(c.v, rk * CAR.b, k * Math.min(1, dt * 30));
      if (c.throttle < 0.02 && this.ctl.brake < 0.5 && Math.abs(c.u) < 0.25) c.u = 0;
    }
    // Retain tyre traction, braking, limiter and wheel rotation. Follow the
    // guide with bounded yaw, never reposition the chassis at the stop.
    if (this.pitHeading !== null) {
      c.r = clamp(wrapAngle(this.pitHeading - c.yaw) / dt, -1.65, 1.65);
      c.v = 0;
    }
    c.r = clamp(c.r, -4.5, 4.5);
    c.yaw = wrapAngle(c.yaw + c.r * dt);
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    c.x += (c.u * sy + c.v * cy) * dt;
    c.z += (c.u * cy - c.v * sy) * dt;
    c.speed = Math.hypot(c.u, c.v);
    c.ax = damp(c.ax, ax, 26, dt); c.ay = damp(c.ay, ay, 26, dt);

    // battery
    if (c.boosting) c.battery = Math.max(0, c.battery - (CAR.boostPower * (1 + b.push) * dt) / (CAR.boostEnergy * (1 + b.hold)));
    else if (c.u > 14) {
      // high revs under braking feed the battery: the reason to bring the gears down in time
      const revs = as.autoGear ? 1 : lerp(0.8, 1.35, smoothstep(0.55, 0.92, c.rpm / CAR.redline));
      const harvest = c.brake > 0.1 ? 150e3 * c.brake * revs : c.throttle < 0.2 ? 45e3 : 9e3;
      c.battery = Math.min(1, c.battery + (harvest * (1 + b.fill) * dt) / (CAR.boostEnergy * (1 + b.hold)));
    }

    // tyre work bookkeeping
    const useF = Math.hypot(fxF / (capF * (fxF < 0 ? stop : 1)), yf * lf), useR = Math.hypot(fxR / (capR * (fxR < 0 ? stop : 1)), yr * lr);
    this.tyreFx[0] = damp(this.tyreFx[0], useF, 12, dt); this.tyreFx[1] = damp(this.tyreFx[1], useR, 12, dt);
    const moving = smoothstep(3, 12, c.speed);
    const slF = (clamp01((Math.abs(xf) - 1.04) * 0.9) + c.lock[0] * 1.2) * moving;
    const slR = (clamp01((Math.abs(xr) - 0.98) * 0.9) + c.lock[1]) * moving + c.spin;
    const side = clamp(c.ay / 30, -1, 1) * 0.3; // outer tyre slides more
    c.slip[0] = clamp01(slF * (1 - side)); c.slip[1] = clamp01(slF * (1 + side));
    c.slip[2] = clamp01(slR * (1 - side)); c.slip[3] = clamp01(slR * (1 + side));
    c.grip = clamp01(((capF / Fzf + capR / Fzr) / 2) / CAR.mu);
    if (c.lock[0] > 0.45 && env.onLockup && c.speed > 20) {
      if (this.lastLock <= 0) env.onLockup(this);
      this.lastLock = 2.5;
    }
    this.lastLock -= dt;
  }

  /** the road's rise and fall under both axles: `dyn` is what it adds to the load each of them carries */
  private ride(dt: number, track: Track, u: number, f: number, r: number) {
    const c = this.st, cr = Math.cos(c.relYaw), E = this.ext, V = this.extV;
    for (let q = 0; q < 2; q++) {
      const m = (CAR.mass * (q ? CAR.a : CAR.b)) / CAR.wheelbase, rest = q ? r : f, x = E[q];
      const spring = RIDE.k * x + (x < -RIDE.stop ? RIDE.k * RIDE.hard * (x + RIDE.stop) : 0) + RIDE.c * V[q] * (V[q] > 0 ? 0.8 : 1);
      const d = Math.max(-rest, -m * spring); this.dyn[q] = d;
      V[q] += (d / m - u * u * cr * cr * track.riseAt(c.s + (q ? -CAR.b : CAR.a) * cr, c.d)) * dt; E[q] = clamp(x + V[q] * dt, -0.12, 1.2);
      c.press[q] = damp(c.press[q], (rest + d) / rest, 60, dt);
      // the wheel reaches down until the spring is slack, then it leaves the road with the car
      c.air[q] = Math.max(0, E[q] - rest / (m * RIDE.k));
    }
  }
  /** the car stands quietly on its springs */
  private settle() {
    const c = this.st; if (this.rides) { c.pitch -= this.nod; c.heave -= this.rise; } this.nod = this.rise = 0;
    this.ext.fill(0); this.extV.fill(0); this.dyn.fill(0); c.press.fill(1); c.air.fill(0);
  }
  /** the body floats up on its springs over a crest and is pressed onto them in a dip */
  private float() { const e = (this.ext[0] * CAR.b + this.ext[1] * CAR.a) / CAR.wheelbase; this.rise = e < 0 ? 0.03 * Math.tanh(e / 0.03) : e; this.st.heave += this.rise; }
  /** a car that is being played back rides over the same hills (its pitch is on the tape) */
  replay(dt: number, track: Track) {
    if (!track.relief) return; const c = this.st, u = c.u, down = CAR.kDown * u * u, n = Math.max(1, Math.ceil(dt * 200));
    this.rides = true; c.heave = 0; this.rise = this.nod = 0;
    for (let i = 0; i < n; i++) this.ride(Math.min(dt, 0.1) / n, track, u, (CAR.mass * G * CAR.b) / CAR.wheelbase + down * CAR.aeroFront, (CAR.mass * G * CAR.a) / CAR.wheelbase + down * (1 - CAR.aeroFront));
    c.heave = -0.022 * Math.min(1, sqr(c.speed / 80)); this.float();
  }

  /** refresh track-space coordinates, road attitude, wheel surfaces */
  locate(track: Track) {
    const c = this.st, p = track.project(c.x, c.z, c.ti, this.smp);
    c.ti = p.i; c.s = p.s; c.d = p.d; c.y = p.y;
    const ty = Math.atan2(p.tx, p.tz), rel = wrapAngle(c.yaw - ty);
    c.relYaw = rel;
    const cr = Math.cos(rel), sr = Math.sin(rel), sb = Math.sin(p.bank);
    c.roadPitch = Math.atan(p.slope * cr - sb * sr);
    c.roadRoll = Math.atan(sb * cr + p.slope * sr);
    let off = 0;
    for (let i = 0; i < 4; i++) {
      const fx = i < 2 ? CAR.a : -CAR.b, ly = (i % 2 === 0 ? 1 : -1) * 0.78;
      const ds = fx * cr - ly * sr, dd = fx * sr + ly * cr;
      const srf = track.surfaceAt((this.ws[i] = p.s + ds), (this.wd[i] = p.d + dd));
      c.surf[i] = srf;
      if (srf !== Surface.Asphalt && srf !== Surface.Pit) off++;
    }
    c.offTrack = off === 4;
  }

  private walls(env: StepEnv) {
    const c = this.st, t = env.track;
    const cr = Math.abs(Math.cos(c.relYaw)), sr = Math.abs(Math.sin(c.relYaw));
    const ext = cr * CAR.halfWidth + sr * CAR.noseX * 0.95;
    const lim = t.corridor(c.s, c.d, this.cor);
    let pen = 0, side = 0;
    if (c.d + ext > lim[1]) { pen = c.d + ext - lim[1]; side = 1; }
    else if (c.d - ext < lim[0]) { pen = lim[0] - (c.d - ext); side = -1; }
    if (!side) return;
    const i = c.ti;
    // barrier normal pointing back to the road, corrected for barriers that run at an angle
    const arr = side > 0 ? t.wallL : t.wallR, j = (i + 2) % t.n, h = (i + t.n - 2) % t.n;
    const beside = t.exit ? t.exitFlare(c.s, c.d, side, this.cor) : null, flare = beside ?? (t.pitWallAt(c.s) ? 0 : clamp((arr[j] - arr[h]) / (4 * t.ds), -0.6, 0.6));
    let nx = -t.lx[i] * side + t.tx[i] * flare, nz = -t.lz[i] * side + t.tz[i] * flare;
    if ((t.cut && t.onCut(c.s, c.d)) || t.onWay(c.s, c.d)) { nx = -this.smp.lx * side; nz = -this.smp.lz * side; }
    const nl = Math.hypot(nx, nz); nx /= nl; nz /= nl;
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    let vx = c.u * sy + c.v * cy, vz = c.u * cy - c.v * sy;
    const vn = vx * nx + vz * nz;
    // (where rails begin and end a car may find itself well inside one: it is eased out, never thrown)
    pen = Math.min(pen, beside === null ? 3 : 0.12 + Math.max(0, -vn) / 100);
    c.x += nx * pen; c.z += nz * pen;
    if (vn < 0) {
      const tx = -nz, tz = nx, vt = vx * tx + vz * tz;
      const imp = -vn;
      const vt2 = vt * (1 - clamp01(0.012 + imp * 0.013)) - Math.sign(vt) * Math.min(Math.abs(vt), 0.05 * imp);
      const vn2 = imp * (imp > 14 ? 0.12 : 0.22);
      vx = tx * vt2 + nx * vn2; vz = tz * vt2 + nz * vn2;
      c.u = vx * sy + vz * cy; c.v = vx * cy - vz * sy;
      // the nose is levered along the barrier: scrapes straighten the car instead of spinning it
      const along = wrapAngle(Math.atan2(tx * Math.sign(vt || 1), tz * Math.sign(vt || 1)) - c.yaw);
      if (Math.abs(along) < 1.3) c.r = lerp(c.r, clamp(along * 5, -2.4, 2.4), 0.55);
      else c.r *= 0.5;
      const nose = env.onTouch?.(this, nx, nz, imp, Math.abs(vt)) ?? true;
      if (imp > 1.2 && c.hitT > 0.12) {
        c.hit = imp; c.hitT = 0;
        env.onWall?.(this, imp);
        if (env.damage && nose && imp > 7) c.wingDamage = clamp01(c.wingDamage + (imp - 7) * 0.035 * this.protection);
      }
    }
    this.locate(t);
  }

  private thermals(dt: number, env: StepEnv) {
    const c = this.st;
    if (this.hold) return;
    const sp = TYRES[c.compound], wet = this.wetHere(env), v = c.speed / 60;
    const cond = wearCondition(c.compound, wet, env.light);
    for (let i = 0; i < 4; i++) {
      const ax = i < 2 ? 0 : 1, use = this.tyreFx[ax], outer = (i % 2 === 0 ? -1 : 1) * clamp(c.ay / 32, -1, 1);
      const work = use * use * (1 + 0.55 * outer) * v + c.slip[i] * 1.5 * Math.min(1, v * 1.4);
      const eq = 78 + 40 * Math.min(1.7, work * 1.25) + c.slip[i] * 45 - 26 * wet - (c.surf[i] >= Surface.Grass ? 12 : 0);
      const rate = (eq > c.temp[i] ? 0.17 * sp.warm * (c.tyreLaps === 0 && c.temp[i] < 95 ? factor('warm', this.potential.warm) : 1) : 0.075) * (0.35 + Math.min(1, v * 1.4));
      c.temp[i] = damp(c.temp[i], eq, rate, dt);
      const hot = 1 + 1.6 * smoothstep(112, 145, c.temp[i]);
      c.wear[i] = Math.min(1, c.wear[i] + dt * env.tyreWear * this.wearRate * (1 + this.build.wear) * gapWear(c.compound, this.tyreGap) * cond * hot * work * 0.0021);
      // a locked wheel grinds one spot flat, on a dry road within a second
      const stuck = c.lock[ax] - 0.35; if (stuck > 0 && c.surf[i] < Surface.Grass) c.flat[i] = Math.min(1, c.flat[i] + dt * stuck * Math.min(1.2, v) * 0.85 * (1 - 0.85 * smoothstep(0.05, 0.35, wet)));
    }
  }

  private attitude(dt: number) {
    const c = this.st;
    const bump = c.surf[0] !== 0 || c.surf[1] !== 0 || c.surf[2] !== 0 || c.surf[3] !== 0 ? 1 : 0;
    const k = 190, d = 17;
    // out of round: the nose nods once per turn of the wheel. Above ~20 turns a second only a buzz is left of it
    const flat = Math.max(c.flat[0], c.flat[1]), tail = Math.max(c.flat[2], c.flat[3]), turn = Math.min(1, c.speed / 14) * (1 - 0.45 * smoothstep(40, 80, c.speed));
    const thump = this.bite > 0 && flat + tail > 0.02 ? turn * (flat * Math.max(0, Math.cos(c.wheelAngle[0])) ** 6 - tail * Math.max(0, Math.cos(c.wheelAngle[2])) ** 6) : 0;
    const tp = clamp(-c.ax * 0.00042, -0.02, 0.026), tr = clamp(-c.ay * 0.00055, -0.03, 0.03);
    const jit = bump * Math.min(1, c.speed / 40) * 0.9 * Math.sin(c.dist * 3.1 + c.id);
    if (this.rides) { c.pitch -= this.nod; c.heave -= this.rise; }
    this.pitchV += ((tp - c.pitch) * k - this.pitchV * d) * dt + (jit * 0.6 + thump * 2.6) * dt;
    this.rollV += ((tr - c.roll) * k - this.rollV * d) * dt + jit * dt * 0.8;
    c.pitch += this.pitchV * dt; c.roll += this.rollV * dt;
    c.heave = damp(c.heave, -0.022 * Math.min(1, sqr(c.speed / 80)), 8, dt);
    if (this.rides) { this.nod = (this.ext[1] - this.ext[0]) / CAR.wheelbase; c.pitch += this.nod; this.float(); }
  }

  /** fresh rubber (and a new nose when damaged) */
  fitTyres(cmp: Compound, repair = true) {
    const c = this.st;
    c.compound = cmp; c.wear.fill(0); c.temp.fill(82); c.tyreLaps = 0; c.dirt.fill(0); c.pick.fill(0); c.flat.fill(0);
    if (repair) c.wingDamage = 0;
  }
}

const sqr = (v: number) => v * v;
/** below the power band an engine in too high a gear just groans; the automatic never lets it get there */
/** revs in the gear that is in, 1 = redline; wheelspin does not count. What the shift lamps of a manual driver show */
export const revsOf = (c: CarState) => c.u / GEAR_TOP[Math.max(1, c.gear)];
const lug = (rpm: number) => lerp(0.4, 1, smoothstep(0.36, 0.76, rpm / CAR.redline));
function powerCurve(rpm: number) {
  const x = rpm / CAR.redline;
  return x > 1.002 ? 0.2 : 0.72 + 0.28 * smoothstep(0.3, 0.86, x);
}

/**
 * Turns on/off keys into a smooth steering command. This is where "easy to drive on a keyboard" lives.
 * A key says only yes or no, so the time it is held is the amount: a tap nudges the car within its lane, holding on takes the corner.
 * The wheel starts slowly and gathers pace; how slowly depends on the speed. `tools/twitch.ts` measures it.
 */
export class KeySteer {
  /** steering command -1..1 (left positive) */
  value = 0;
  /** hands on the wheel: its position before the curve, and how far they have got going (0..1) */
  private pos = 0; private go = 0;
  /** `quick`: the player's own taste, 1 = as designed */
  update(left: boolean, right: boolean, speed: number, dt: number, quick = 1): number {
    const target = (left ? 1 : 0) - (right ? 1 : 0), hi = smoothstep(12, 80, speed), against = target !== 0 && this.pos !== 0 && Math.sign(target) !== Math.sign(this.pos);
    if (target === 0 || against) {
      // letting go straightens the wheel in one easy movement, the other key does it faster
      this.pos = approach(this.pos, 0, lerp(7, 3, hi) * (against ? 2 : 1) * dt);
      this.go = against ? 0.35 : approach(this.go, 0, dt * 5);
    } else {
      this.go = approach(this.go, 1, (dt * quick) / lerp(0.13, 0.42, hi));
      const rate = lerp(lerp(2.4, 1, hi), lerp(5.5, 2.2, hi), this.go), room = 1 - Math.abs(this.pos);
      this.pos = approach(this.pos, target, rate * quick * (0.2 + 0.8 * Math.min(1, room * 1.6)) * dt);
    }
    // tyres answer strongest to the first bit of lock: the curve evens that out
    const a = Math.abs(this.pos);
    this.value = this.pos * (0.8 + 0.2 * a * a);
    return this.value;
  }
  reset() { this.value = this.pos = this.go = 0; }
}
