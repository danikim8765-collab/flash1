import { CAPE, capeLand } from './cape';
import { LIGHT_PIT_SPEED } from '../data/lengths';
import { CAR, G } from '../sim/spec';
import { clamp, fbm2, lerp, loopDelta, mod, smoothstep } from '../core/math';
import type { CircuitDef } from './circuits';
import { loopLinear, loopSpline, surveyOf, type Survey } from './survey';

/**
 * TRACK SPACE
 *  s : metres along the centre line from the start line, 0..length, wraps.
 *  d : metres sideways, POSITIVE = LEFT of the driving direction.
 * All left/right things in the whole code base are LEFT-POSITIVE (ISO 8855):
 *  steering > 0 turns left, yawRate > 0 turns left, curvature > 0 is a left-hander.
 * World: Y up, forward(yaw) = (sin yaw, 0, cos yaw), left(yaw) = (cos yaw, 0, -sin yaw).
 */
export const enum Surface {
  Asphalt = 0,
  Kerb = 1,
  Runoff = 2, // painted asphalt run-off
  Grass = 3,
  Gravel = 4,
  Pit = 5,
}

export interface Corner {
  index: number;
  number: number;
  name: string;
  s0: number;
  apex: number;
  s1: number;
  /** +1 left, -1 right */
  dir: 1 | -1;
  radius: number;
  /** racing-line speed at the apex, m/s */
  speed: number;
}

export interface PitLane {
  side: 1 | -1;
  /** distance before the fork to start aligning for entry */
  approach: number;
  /** leaves the track */
  s0: number;
  /** speed-limit line, lane fully separated */
  s1: number;
  /** end of speed limit */
  s2: number;
  /** merged with the track again */
  s3: number;
  /** |d| of the pit wall centre, of the fast lane, of the box lane, of the garage front */
  wallD: number;
  laneD: number;
  boxD: number;
  garageD: number;
  /** s where the front axle stops, one per team index 0..9 */
  boxS: number[];
  /** the pit wall exists for s in [wall0, wall1] */
  wall0: number;
  wall1: number;
  speedLimit: number;
}

export interface TrackSample {
  i: number;
  s: number;
  d: number;
  x: number; y: number; z: number;
  tx: number; tz: number;
  lx: number; lz: number;
  slope: number;
  kappa: number;
  bank: number;
}

const DS = 2;
/** a pit entry that leaves the lap altogether (Survey.entry): it gets the distances s0..s1 of the lap it cuts off, and |d| near FAR, where the lap itself has nothing. Its own geometry, x y z every `step` m */
export interface Shortcut { s0: number; s1: number; d0: number; d1: number; n: number; step: number; x: Float32Array; y: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; /** half its width; how much it leans, m per m to the left */ half: number; lean?: Float32Array }
const FAR = 55, CUT_HALF = 7.5;
/**
 * The pit exit of Valfagne leaves the side of the road, turns inside the hairpin and comes back beyond it, so no distance along the lap says where on it a car is. All of it, where its rails stand and where they are open:
 * `way` the part inside the hairpin, a road of its own like the pit entry above (`open`: from this node on it has no left rail any more, it has come out onto the run-off), `gate0`..`gate1` the mouth in the barrier of the road through which it comes out,
 * `run0`..`run1` where its outer rail stands instead of that barrier, `wall0`..`wall1` where the barrier stands between road and lane.
 */
export interface PitExit { way: Shortcut; open: number; /** … and from this one its outer rail is the barrier of the road */ shut: number; /** from the middle of the way to the rail on its outer side, node by node */ rim: Float32Array; gate0: number; gate1: number; run0: number; run1: number; wall0: number; wall1: number }
/** centre of the exit lane to its rails; how thick the rail is that has the road on its other side; over how many metres before its end a car is led past it, and how far */
const RAIL = 4.7, THICK = 0.35, LEAD = 14, SIDE = 2.8;
/** width of the slope from a hill in the practice ground down to the level yard, m */
export const BERM = 62;

/** how far ahead (samples) a driver respects a crest, and how much of a dip's help and a crest's loss is planned with */
export const TRUST = { reach: 5, dip: 0.3, crest: 1.3 };

export class Track {
  readonly def: CircuitDef;
  /** a measured circuit: widths, ground, run-off and pit lane are the real ones */
  readonly survey: Survey | null;
  readonly n: number;
  readonly ds: number;
  readonly length: number;
  /** centre-line position */
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  /** horizontal unit tangent and unit left normal */
  readonly tx: Float32Array; readonly tz: Float32Array;
  readonly lx: Float32Array; readonly lz: Float32Array;
  /** dy/ds */
  readonly slope: Float32Array;
  /** real hills: `rise` is how the slope changes per metre (+ = a dip that presses the car down, - = a crest that lifts it), 1/m. All zero where nobody should feel it */
  readonly relief: boolean;
  readonly rise: Float32Array;
  /** the part of `rise` a driver plans the speed with: all of what a crest takes away and from a little before it, but not all of what a dip gives */
  readonly trust: Float32Array;
  readonly kappa: Float32Array;
  /** bank angle (rad); positive lowers the LEFT side */
  readonly bank: Float32Array;
  /** half width of the road to the white line (same both sides) */
  readonly hw: Float32Array;
  /** kerb width beyond the white line (0 = none) */
  readonly kerbL: Float32Array; readonly kerbR: Float32Array;
  /** surface beyond the kerb */
  readonly runL: Uint8Array; readonly runR: Uint8Array;
  /** measured circuits only: metres of tarmac from the white line to where the run-off surface begins, how strongly it is painted, how much further over the kerb the line may go, |d| of the pit lane and of its wall (0 = none) */
  readonly apronL: Float32Array; readonly apronR: Float32Array;
  /** where a service road along the barrier begins (|d|); the barrier itself where there is none */
  readonly laneL: Float32Array; readonly laneR: Float32Array;
  readonly paintL: Float32Array; readonly paintR: Float32Array;
  readonly rideL: Float32Array; readonly rideR: Float32Array;
  readonly pitD: Float32Array; readonly pitW: Float32Array;
  readonly cut: Shortcut | null;
  readonly exit: PitExit | null = null;
  /** … and height of the ground beside the road above the road's own plane, at survey.offs metres past the white line */
  private readonly sideL: Float32Array; private readonly sideR: Float32Array;
  /** distance (positive number) from centre line to the barrier face on each side. On the pit side this is the outer garage/fence line. */
  readonly wallL: Float32Array; readonly wallR: Float32Array;
  /** racing line lateral offset, its curvature and dry reference speed */
  readonly line: Float32Array;
  readonly lineK: Float32Array;
  readonly vRef: Float32Array;
  /** the same for a car that stays in the middle of the road, where every corner is tighter */
  readonly vMid: Float32Array;
  readonly corners: Corner[] = [];
  readonly pit: PitLane;
  /** Barrier opening along the garage frontage, relative to the finish line. */
  readonly garageOpening: { from: number; to: number };
  /** three equal-ish sectors: start s of S1,S2,S3 */
  readonly sectors: [number, number, number];
  /** drag-reduction zones [detection s, start s, end s] */
  readonly drs: { detect: number; s0: number; s1: number }[] = [];
  /** distance markers etc. need the braking point of each heavy stop */
  readonly brakeZones: { s: number; corner: number; vIn: number; vOut: number }[] = [];
  /** reference lap time of the ideal line on dry medium tyres */
  readonly refLap: number;
  /** the sides of the road that end at a barrier: both, but only the outside round an open yard */
  readonly sides: readonly (1 | -1)[];
  /** which side the yard is on, 0 when there is none, and the outline of its barrier: every point `r` away from the segment a-b */
  readonly inner: 1 | -1 | 0 = 0;
  readonly yard: { ax: number; az: number; bx: number; bz: number; r: number } | null = null;
  /** a lap that runs over itself: the bridge between its abutments (metres and samples), where the two roads cross, and the middle of it in the world */
  readonly deck: { s0: number; s1: number; i0: number; i1: number; below: number; above: number; x: number; z: number } | null = null;
  /** measured circuits: metres past the white line where the gravel begins behind a strip of lawn, 0 = no such strip */
  readonly stripL: Float32Array; readonly stripR: Float32Array;
  /** the land round the crossing in a finer mesh */
  private patch: Heights | null = null;
  /** centre lines of the canals, smooth, in pieces of about 10 m */
  readonly canals: [x: number, z: number][][] = [];
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };

  // spatial hash for projection
  private readonly cell = 40;
  private readonly gw: number; private readonly gh: number;
  private readonly gx0: number; private readonly gz0: number;
  private readonly grid: Int32Array;
  /** a lap that folds back on itself: the nearest places on two further parts of it, per cell of the grid (-1 = none near) */
  private readonly folds: Int32Array | null = null;
  // terrain height field
  readonly terrain: { x0: number; z0: number; cell: number; w: number; h: number; height: Float32Array };

  constructor(def: CircuitDef, readonly lightRace = false) {
    this.def = def;
    const sv = (this.survey = def.survey ? surveyOf(def.survey) : null);
    const raw = sv ? measured(sv) : buildCentreLine(def);
    const n = (this.n = raw.n);
    this.length = raw.length;
    const ds = (this.ds = raw.length / n);
    const f = () => new Float32Array(n);
    this.x = raw.x; this.z = raw.z;
    this.y = f(); this.tx = f(); this.tz = f(); this.lx = f(); this.lz = f();
    this.slope = f(); this.kappa = f(); this.bank = f(); this.hw = f();
    this.kerbL = f(); this.kerbR = f(); this.wallL = f(); this.wallR = f();
    this.runL = new Uint8Array(n); this.runR = new Uint8Array(n);
    this.line = f(); this.lineK = f(); this.vRef = f(); this.vMid = f(); this.rise = f(); this.trust = f(); this.relief = !!def.relief;
    const g = () => new Float32Array(sv ? n : 0), K = sv ? sv.offs.length : 0;
    this.apronL = g(); this.apronR = g(); this.laneL = g(); this.laneR = g(); this.paintL = g(); this.paintR = g(); this.rideL = g(); this.rideR = g(); this.pitD = g(); this.pitW = g(); this.sideL = new Float32Array(n * K); this.sideR = new Float32Array(n * K); this.stripL = g(); this.stripR = g();
    if (sv) for (const [a, v] of [[this.apronL, sv.apron[0]], [this.apronR, sv.apron[1]], [this.pitW, sv.pitWall], [this.pitD, sv.pitD]] as const) {
      const at = loopLinear(v, sv.n), whole = v === sv.pitWall || v === sv.pitD;
      // where the pit lane or its wall ends it ends: no sloping down to nothing
      for (let i = 0; i < n; i++) { const u = (i / n) * sv.n, p = Math.floor(u) % sv.n, q = (p + 1) % sv.n; a[i] = whole && !(v[p] && v[q]) ? (u - Math.floor(u) < 0.5 ? v[p] : v[q]) : at(u); }
    }
    if (sv) for (const [a, v] of [[this.sideL, sv.side[0]], [this.sideR, sv.side[1]]] as const) for (let k = 0; k < K; k++) { const at = loopLinear(v, sv.n, K, k); for (let i = 0; i < n; i++) a[i * K + k] = at((i / n) * sv.n); }
    const wide = sv ? loopSpline(sv.hw) : null;

    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, q = (i + 1) % n;
      let tx = this.x[q] - this.x[p], tz = this.z[q] - this.z[p];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l; tz /= l;
      this.tx[i] = tx; this.tz[i] = tz;
      this.lx[i] = tz; this.lz[i] = -tx;
      this.hw[i] = wide ? wide((i / n) * sv!.n) : def.halfWidth;
    }
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n, q = (i + 1) % n;
      // yaw rate per metre; yaw = atan2(tx, tz) grows to the left
      const cr = this.tz[p] * this.tx[q] - this.tx[p] * this.tz[q];
      this.kappa[i] = Math.asin(clamp(cr, -1, 1)) / (2 * ds);
    }
    gaussLoop(this.kappa, 3);

    // elevation
    const heights = sv ? loopSpline(sv.y) : null, hills = heights ? (t: number) => heights(t * sv!.n) : def.relief ? ridge(def.elevation) : null;
    for (let i = 0; i < n; i++) this.y[i] = hills ? hills(i / n) : periodicInterp(def.elevation, i / n);
    gaussLoop(this.y, def.relief ?? 28);
    for (let i = 0; i < n; i++) this.slope[i] = (this.y[(i + 1) % n] - this.y[(i + n - 1) % n]) / (2 * ds);
    if (this.relief) { for (let i = 0; i < n; i++) this.rise[i] = (this.slope[(i + 1) % n] - this.slope[(i + n - 1) % n]) / (2 * ds); gaussLoop(this.rise, 2); for (let i = 0; i < n; i++) { let a = 1; for (let k = -TRUST.reach; k <= TRUST.reach; k++) a = Math.min(a, this.rise[(i + k + n) % n]); this.trust[i] = a > 0 ? a * TRUST.dip : a * TRUST.crest; } }
    // banking follows curvature
    for (let i = 0; i < n; i++) {
      const k = this.kappa[i];
      let b = clamp(k * 260, -4.2, 4.2) * (def.street ? 0.35 : 1);
      if (def.open) b = 0;
      if (def.bankOverrides) for (const [a, c, deg] of def.bankOverrides) if (i / n >= a && i / n <= c) b = deg * Math.sign(k || 1);
      this.bank[i] = (b * Math.PI) / 180;
    }
    if (sv) { const at = loopLinear(sv.cross, sv.n); for (let i = 0; i < n; i++) this.bank[i] = -Math.atan(at((i / n) * sv.n)); }
    gaussLoop(this.bank, sv ? 2 : 10);

    // bounds + projection grid
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let i = 0; i < n; i++) {
      minX = Math.min(minX, this.x[i]); maxX = Math.max(maxX, this.x[i]);
      minZ = Math.min(minZ, this.z[i]); maxZ = Math.max(maxZ, this.z[i]);
    }
    this.bounds = { minX, maxX, minZ, maxZ };
    if (sv?.over) { const o = sv.over, b = this.idx(o.below); this.deck = { s0: o.from, s1: o.to, i0: Math.ceil(o.from / ds), i1: Math.floor(o.to / ds), below: o.below, above: o.above, x: this.x[b], z: this.z[b] }; }
    this.cut = sv?.entry ? this.shortcut(sv, sv.entry) : null;
    const pad = 480;
    this.gx0 = minX - pad; this.gz0 = minZ - pad;
    this.gw = Math.ceil((maxX - minX + pad * 2) / this.cell);
    this.gh = Math.ceil((maxZ - minZ + pad * 2) / this.cell);
    this.grid = new Int32Array(this.gw * this.gh);
    for (let gz = 0; gz < this.gh; gz++)
      for (let gx = 0; gx < this.gw; gx++) {
        const cx = this.gx0 + (gx + 0.5) * this.cell, cz = this.gz0 + (gz + 0.5) * this.cell;
        let best = 0, bd = 1e18;
        for (let i = 0; i < n; i += 4) {
          if (this.onDeck(i)) continue;
          const dx = this.x[i] - cx, dz = this.z[i] - cz, q = dx * dx + dz * dz;
          if (q < bd) { bd = q; best = i; }
        }
        this.grid[gz * this.gw + gx] = best;
      }
    if (this.deck) this.folds = this.foldGrid();

    // pit lane geometry
    const L = this.length, hw = def.halfWidth;
    const wallD = hw + (def.street ? 2.2 : 3.2);
    const pit: PitLane = {
      side: def.pitSide, approach: sv ? (sv.id === 'monza' || sv.id === 'interlagos' ? 240 : 40) : 70,
      s0: L - def.pitEntry, s1: L - def.pitEntry + 85, s2: def.pitExit - 105, s3: def.pitExit,
      wallD, laneD: wallD + 3.2, boxD: wallD + 7.2, garageD: wallD + 10.4,
      boxS: [], wall0: L - def.pitEntry + 62, wall1: def.pitExit - 72, speedLimit: 80 / 3.6,
    };
    const boxStart = -(def.pitEntry - 85) + 34, boxEnd = def.pitExit - 105 - 22;
    const lastBox = sv ? (sv.pit.box1 > L / 2 ? sv.pit.box1 - L : sv.pit.box1) : 0; // the garages may end before the line
    for (let t = 0; t < 10; t++) pit.boxS.push(mod(sv ? lerp(loopDelta(sv.pit.box0, 0, L), lastBox, t / 9) : lerp(boxStart, boxEnd, t / 9), L));
    if (sv) { const { s0, s1, s2, s3, wall0, wall1, wallD, laneD, boxD, garageD } = sv.pit; Object.assign(pit, { s0, s1, s2, s3, wall0, wall1, wallD, laneD, boxD, garageD }); }
    this.pit = pit;
    const boxes = pit.boxS, halfBay = mod(boxes[1] - boxes[0], L) / 2;
    this.garageOpening = {
      from: Math.max(this.rel(mod(boxes[0] - halfBay, L)), this.rel(pit.s1 + 6)),
      to: Math.min(this.rel(mod(boxes[boxes.length - 1] + halfBay, L)), this.rel(pit.s2 - 4)),
    };

    for (const v of def.water?.lines ?? []) {
      const at = (i: number) => v[clamp(i, 0, v.length - 1)], l: [number, number][] = [];
      for (let i = 0; i + 1 < v.length; i++) {
        const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), m = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 10));
        for (let q = 0; q < m; q++) { const t = q / m, f = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); l.push([f(0), f(1)]); }
      }
      l.push(at(v.length - 1)); this.canals.push(l);
    }
    this.solveCorners();
    if (def.open) this.inner = this.corners[0].dir;
    this.sides = this.inner ? [-this.inner as 1 | -1] : [1, -1];
    this.layoutSides();
    if (this.inner) this.yard = this.outlineYard();
    if (sv && sv.line.length === n) this.line.set(sv.line); else solveRacingLine(this);
    this.refLap = this.speedProfile(this.line, 1, this.vRef, this.lineK);
    this.speedProfile(new Float32Array(n), 1, this.vMid);
    for (const c of this.corners) {
      const i0 = this.idx(c.s0), cnt = Math.max(1, Math.round(loopDelta(c.s1, c.s0, L) / ds));
      let best = 1e9;
      for (let k = 0; k <= cnt; k++) {
        const i = (i0 + k) % n;
        if (this.vRef[i] < best) { best = this.vRef[i]; c.apex = i * ds; }
      }
      c.speed = best;
    }
    // braking zones
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, p = (i + n - 1) % n;
      if (this.vRef[j] < this.vRef[i] - 0.05 && this.vRef[p] <= this.vRef[i] + 1e-4) {
        let k = i, guard = 0;
        while (this.vRef[(k + 1) % n] < this.vRef[k] && guard++ < 400) k = (k + 1) % n;
        const vIn = this.vRef[i], vOut = this.vRef[k];
        if (vIn - vOut > 9) this.brakeZones.push({ s: i * ds, corner: this.nextCorner(i * ds)?.index ?? 0, vIn, vOut });
      }
    }
    // sectors & DRS on the longest full-throttle stretches
    this.sectors = sv ? sv.plan.sectors : [0, L / 3, (2 * L) / 3];
    this.layoutDrs();
    this.terrain = this.buildTerrain();
    if (sv) this.buildPitRoad(sv);
    if (sv?.exit.x.length) this.exit = this.buildExit(sv);
  }

  idx(s: number) { return Math.floor(mod(s, this.length) / this.ds) % this.n; }
  /** does sample i lie on the bridge that carries the lap over itself? */
  onDeck(i: number) { const k = this.deck; return k !== null && i >= k.i0 && i <= k.i1; }
  /** 1 where the two roads of the crossing lie close to each other, 0 from 100 m away: there the verge ends right behind the barrier */
  snug(i: number) { const k = this.deck; if (!k) return 0; const s = i * this.ds; return 1 - smoothstep(55, 100, Math.min(Math.abs(loopDelta(s, k.below, this.length)), Math.abs(loopDelta(s, k.above, this.length)))); }
  private foldGrid(): Int32Array {
    const { n, ds, length: L } = this, out = new Int32Array(this.gw * this.gh * 2).fill(-1);
    for (let gz = 0; gz < this.gh; gz++) for (let gx = 0; gx < this.gw; gx++) {
      const cx = this.gx0 + (gx + 0.5) * this.cell, cz = this.gz0 + (gz + 0.5) * this.cell, c = gz * this.gw + gx, taken = [this.grid[c]], reach = Math.sqrt(sq(this.x[taken[0]] - cx) + sq(this.z[taken[0]] - cz)) + this.cell * 1.45;
      if (reach > 420) continue;
      for (let f = 0; f < 2; f++) {
        let best = -1, bd = reach * reach;
        for (let i = 0; i < n; i += 4) { const q = sq(this.x[i] - cx) + sq(this.z[i] - cz); if (q < bd && !this.onDeck(i) && taken.every((t) => Math.abs(loopDelta(t * ds, i * ds, L)) > 100)) { bd = q; best = i; } }
        if (best < 0) break; out[c * 2 + f] = best; taken.push(best);
      }
    }
    return out;
  }
  /** samples i and j lie on the two roads of the crossing: next to each other on the map, but one above the other */
  apart(i: number, j: number) {
    const k = this.deck; if (!k) return false; const L = this.length, near = (q: number, s: number) => Math.abs(loopDelta(q * this.ds, s, L)) < 110;
    return (near(i, k.below) && near(j, k.above)) || (near(i, k.above) && near(j, k.below));
  }
  /**
   * The sample a point near the crossing belongs to. What stands on the ground belongs to the road on the ground:
   * the bridge only counts for a point at its height (`y`).
   */
  private level(x: number, z: number, y: number, seed: number): number {
    const k = this.deck!, { n, ds } = this, m = Math.round(150 / ds); let best = seed, bd = this.onDeck(seed) ? 1e18 : sq(this.x[seed] - x) + sq(this.z[seed] - z), up = -1, ud = 1e18;
    for (const c of [this.idx(k.below), this.idx(k.above)]) for (let q = -m; q <= m; q++) {
      const j = (c + q + n) % n, e = sq(this.x[j] - x) + sq(this.z[j] - z);
      if (this.onDeck(j)) { if (e < ud) { ud = e; up = j; } } else if (e < bd) { bd = e; best = j; }
    }
    // up there only the bridge itself and the road that leads onto it are in question, however near the middle of the lower one is
    const under = Math.abs(loopDelta(best * ds, k.below, this.length)) < 150;
    return up >= 0 && y > this.y[up] - 1.8 && ud < sq(Math.max(this.wallL[up], this.wallR[up]) + 4) && (ud < bd || under) ? up : best;
  }

  /** Interpolated frame at track-space (s,d). y includes banking. */
  at(s: number, d: number, out: TrackSample = blankSample()): TrackSample {
    if (this.cut && this.onCut(s, d)) return this.cutAt(s, d, out);
    const f = mod(s, this.length) / this.ds;
    const i = Math.floor(f) % this.n, j = (i + 1) % this.n, t = f - Math.floor(f);
    out.i = i; out.s = mod(s, this.length); out.d = d;
    let tx = lerp(this.tx[i], this.tx[j], t), tz = lerp(this.tz[i], this.tz[j], t);
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    out.tx = tx; out.tz = tz; out.lx = tz; out.lz = -tx;
    out.x = lerp(this.x[i], this.x[j], t) + out.lx * d;
    out.z = lerp(this.z[i], this.z[j], t) + out.lz * d;
    out.bank = lerp(this.bank[i], this.bank[j], t);
    out.slope = lerp(this.slope[i], this.slope[j], t);
    out.kappa = lerp(this.kappa[i], this.kappa[j], t);
    out.y = lerp(this.y[i], this.y[j], t) + this.bankOffset(out.bank, d, i);
    if (this.inner && this.relief) this.lean(out, d);
    if (this.survey) this.beside(out, i, j, t, d);
    return out;
  }
  /** the entry as a line of its own, in even steps */
  private shortcut(sv: Survey, e: NonNullable<Survey['entry']>): Shortcut {
    const L = this.length, m = e.x.length, len = [0]; for (let q = 1; q < m; q++) len.push(len[q - 1] + Math.hypot(e.x[q] - e.x[q - 1], e.z[q] - e.z[q - 1]));
    const all = len[m - 1], n = Math.round(all / DS) + 1, step = all / (n - 1), f = () => new Float32Array(n), x = f(), y = f(), z = f(), tx = f(), tz = f();
    for (let i = 0, k = 0; i < n; i++) { while (k < m - 2 && len[k + 1] < i * step) k++; const t = clamp((i * step - len[k]) / (len[k + 1] - len[k]), 0, 1); x[i] = lerp(e.x[k], e.x[k + 1], t); y[i] = lerp(e.y[k], e.y[k + 1], t); z[i] = lerp(e.z[k], e.z[k + 1], t); }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1; tx[i] = dx / l; tz[i] = dz / l; }
    return { s0: (e.a / sv.n) * L, s1: (e.b / sv.n) * L, d0: sv.pitD[e.a], d1: sv.pitD[e.b], n, step, x, y, z, tx, tz, half: CUT_HALF };
  }
  /** where the pit exit of Valfagne runs, worked out from its measured middle and the measured barrier of the road */
  private buildExit(sv: Survey): PitExit {
    const X = sv.exit.x, Z = sv.exit.z, m = X.length, side = this.pit.side, p = blankSample(), q = blankSample();
    const out = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1; return [(Z[b] - Z[a]) / l, -(X[b] - X[a]) / l]; };
    // the mouth: where its two rails meet the barrier of the road beyond the corner, in nodes of the lane and metres of the lap
    const edge = (i: number) => { const w = side * this.wallAt(i, side); return [this.x[i] + this.lx[i] * w, this.z[i] + this.lz[i] * w]; };
    const meet = (off: number) => {
      for (let k = 45; k < 70; k++) for (let i = this.idx(250); i < this.idx(340); i++) {
        const [ax, az] = out(k), [bx, bz] = out(k + 1), px = X[k] + ax * off, pz = Z[k] + az * off, rx = X[k + 1] + bx * off - px, rz = Z[k + 1] + bz * off - pz, [ex, ez] = edge(i), [fx, fz] = edge(i + 1), ux = fx - ex, uz = fz - ez, det = rx * uz - rz * ux;
        const u = ((ex - px) * uz - (ez - pz) * ux) / det, v = ((ex - px) * rz - (ez - pz) * rx) / det; if (u >= 0 && u < 1 && v >= 0 && v < 1) return [k + u, (i + v) * this.ds];
      }
      return [52, 306];
    };
    const [open, gate0] = meet(-side * RAIL), [shut, gate1] = meet(side * RAIL), a = 33, b = Math.ceil(open) + 4, n = b - a + 1, f = () => new Float32Array(n);
    // the lane as a road of its own from node a to b: heights and lean from the ground there, evened out in between, the same at both ends
    const w: Shortcut = { s0: 0, s1: 0, d0: 0, d1: 0, n, step: 0, x: f(), y: f(), z: f(), tx: f(), tz: f(), half: RAIL - 0.4, lean: f() }; let last = -1, len = 0;
    for (let i = 0; i < n; i++) {
      const k = a + i, [lx, lz] = out(k); w.x[i] = X[k]; w.z[i] = Z[k]; w.tx[i] = -lz; w.tz[i] = lx; if (i) len += Math.hypot(X[k] - X[k - 1], Z[k] - Z[k - 1]);
      this.project(X[k], Z[k], last, p); last = p.i; w.y[i] = p.y; if (i === 0) { w.s0 = p.s; w.d0 = p.d * side; } else if (i === n - 1) { w.s1 = p.s; w.d1 = p.d * side; }
      const L = this.project(X[k] + lx * 1.5, Z[k] + lz * 1.5, last, q).y; w.lean![i] = (L - this.project(X[k] - lx * 1.5, Z[k] - lz * 1.5, last, q).y) / 3;
    }
    w.step = len / (n - 1);
    // once the outer rail has met the barrier of the road, that is what lies beyond
    const rim = f().fill(RAIL);
    for (let i = Math.ceil(shut - a); i < n; i++) { const [lx, lz] = out(a + i); let best = 12; for (let k = this.idx(gate1); k < this.idx(gate1) + 12; k++) { const [ex, ez] = edge(k), [fx, fz] = edge(k + 1), ux = fx - ex, uz = fz - ez, det = side * (lx * uz - lz * ux), h = ((ex - w.x[i]) * uz - (ez - w.z[i]) * ux) / det, v = side * ((ex - w.x[i]) * lz - (ez - w.z[i]) * lx) / det; if (h > 2 && v >= 0 && v <= 1) best = Math.min(best, h); } rim[i] = best < 12 ? best : rim[i - 1]; }
    for (const v of [w.y, w.lean!]) for (let pass = 0; pass < 4; pass++) for (let i = 1; i < n - 1; i++) v[i] = (v[i - 1] + v[i] * 2 + v[i + 1]) / 4;
    // beyond the corner the barrier of the road swings across the lane, and back again where the lane has come to the road's side: between the two it is what divides them
    const near = (s: number) => this.wallAt(this.idx(s), side) < this.pitD[this.idx(s)] - 2; let wall0 = gate1, wall1 = this.pit.s3; while (!near(wall0)) wall0 += this.ds; while (!near(wall1)) wall1 -= this.ds;
    let run0 = wall0; while (this.wallAt(this.idx(run0), side) < this.pitD[this.idx(run0)] + RAIL - 0.5) run0 -= this.ds;
    return { way: w, rim, open: open - a, shut: shut - a, gate0, gate1, run0, run1: wall1 + 24, wall0: wall0 + 2, wall1: wall1 - 2 };
  }
  private wallBy(s: number) { const f = mod(s, this.length) / this.ds, i = Math.floor(f) % this.n; return lerp(this.wallAt(i, this.pit.side), this.wallAt((i + 1) % this.n, this.pit.side), f - Math.floor(f)); }
  private laneBy(s: number) { const f = mod(s, this.length) / this.ds, i = Math.floor(f) % this.n, a = this.pitD[i], b = this.pitD[(i + 1) % this.n]; return a && b ? lerp(a, b, f - Math.floor(f)) : a; }
  /** |d| of the outer rail of the pit exit where it runs beside the lap. Between two rails a car that has spun needs room to turn round */
  exitRail(s: number): number {
    const w = this.wallBy(s), mid = this.laneBy(s), e = this.exit!; if (!mid) return w;
    const lane = mid + RAIL - 0.5, room = this.wallBy(clamp(s, e.wall0, e.wall1)) + THICK + 6.7;
    return Math.max(w, lerp(lerp(lane, Math.max(lane, room), smoothstep(e.run0, e.wall0, s)), w, smoothstep(e.run1 - 20, e.run1, s)));
  }
  /** the corridor beside and inside the pit exit of Valfagne: false where it has no say. Every limit in it moves gently, so that a wall never comes at a car from the side */
  private exitCorridor(s: number, d: number, out: [number, number]): boolean {
    const e = this.exit!, side = this.pit.side, a = d * side; s = mod(s, this.length); if (s < 120 || s > this.pit.s3 + 20) return false;
    let lo = -1e9, hi: number;
    if (this.onWay(s, d)) {
      const c = e.way, m = this.cutD(s, c), k = ((s - c.s0) / (c.s1 - c.s0)) * (c.n - 1);
      lo = m - RAIL - Math.max(0, k - e.open) * 2.5; hi = m + this.rimAt(s);
    } else if (s < e.way.s0 + 12) {
      // out of the pits, behind their wall and then behind the barrier of the road
      const own = this.laneBy(s) - RAIL, w = this.pitWallAt(s) ? this.pitWallD(s) : Math.min(this.wallBy(s), own - 0.6); if (a <= w) return false;
      lo = this.pitWallAt(s) ? Math.max(w + 0.3, Math.min(own, this.pit.wallD + 0.3)) : own; hi = Math.max(this.wallBy(s), own + 2 * RAIL);
      if (s < this.pit.s2) return false;
    } else if (s < e.gate0 - 12) return false;
    else if (s < e.gate0) hi = this.wallBy(s);
    else {
      hi = s < e.gate1 ? this.wallBy(s) + 3 : this.exitRail(s); // (in the mouth nothing stands in the way of a car that comes from the road)
      const at = clamp(s, e.wall0, e.wall1), off = Math.abs(s - at);
      if (off < LEAD + 3) { const w = this.wallBy(at), g = SIDE * smoothstep(3, LEAD + 3, off); if (a > w) lo = w + THICK * (1 - g / SIDE) - g; else hi = w + g; }
    }
    if (side > 0) { out[1] = hi; if (lo > -1e8) out[0] = lo; } else { out[0] = -hi; if (lo > -1e8) out[1] = -lo; }
    return true;
  }
  /** how fast the wall on this side (1 left) comes closer or falls back along the road there, m per m outward */
  exitFlare(s: number, d: number, wall: number, tmp: [number, number]): number | null {
    if (!this.exit || !this.exitCorridor(s, d, tmp)) return null; if (this.onWay(s, d)) return 0;
    const q = wall > 0 ? 1 : 0, at = (x: number) => { tmp[0] = -this.wallR[this.idx(x)]; tmp[1] = this.wallL[this.idx(x)]; this.exitCorridor(x, d, tmp); return tmp[q]; };
    return clamp(((at(s + 2) - at(s - 2)) * wall) / 4, -0.6, 0.6);
  }
  /** |d| of the middle of the entry that is a road of its own */
  private cutD(s: number, c = this.cut!) { const u = (s - c.s0) / (c.s1 - c.s0), d = lerp(c.d0, c.d1, u); return d + (FAR - d) * Math.min(smoothstep(0, 0.12, u), 1 - smoothstep(0.88, 1, u)); }
  /** does (s, d) lie on the pit entry that is a road of its own? */
  onCut(s: number, d: number, c = this.cut): boolean { if (!c) return false; s = mod(s, this.length); return s > c.s0 && s < c.s1 && this.within(d * this.def.pitSide - this.cutD(s, c), s, c); }
  /** … off = metres from its middle, away from the lap */
  private within(off: number, s: number, c: Shortcut) { const e = this.exit; return Math.abs(off) < c.half || (!!e && c === e.way && off > 0 && off < this.rimAt(s) - 0.4); }
  private rimAt(s: number) { const e = this.exit!, c = e.way, f = clamp(((s - c.s0) / (c.s1 - c.s0)) * (c.n - 1), 0, c.n - 1.001), i = Math.floor(f); return lerp(e.rim[i], e.rim[i + 1], f - i); }
  /** … or on the part of the pit exit that is one? */
  onWay(s: number, d: number): boolean { return !!this.exit && this.onCut(s, d, this.exit.way); }
  private cutAt(s: number, d: number, out: TrackSample, c = this.cut!): TrackSample {
    s = mod(s, this.length); const f = ((s - c.s0) / (c.s1 - c.s0)) * (c.n - 1), i = Math.min(c.n - 2, Math.floor(f)), t = f - i, lat = d - this.cutD(s, c) * this.def.pitSide;
    let tx = lerp(c.tx[i], c.tx[i + 1], t), tz = lerp(c.tz[i], c.tz[i + 1], t); const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    out.i = this.idx(s); out.s = s; out.d = d; out.tx = tx; out.tz = tz; out.lx = tz; out.lz = -tx;
    out.x = lerp(c.x[i], c.x[i + 1], t) + out.lx * lat; out.z = lerp(c.z[i], c.z[i + 1], t) + out.lz * lat; out.y = lerp(c.y[i], c.y[i + 1], t);
    out.slope = (c.y[i + 1] - c.y[i]) / c.step; out.bank = 0; if (c.lean) { const k = lerp(c.lean[i], c.lean[i + 1], t); out.y += k * lat; out.bank = -Math.atan(k); } out.kappa = Math.asin(clamp(c.tz[i] * c.tx[i + 1] - c.tx[i] * c.tz[i + 1], -1, 1)) / c.step;
    return out;
  }
  /** the way back: false when the point is not on it */
  private cutProject(x: number, z: number, out: TrackSample, c = this.cut!): boolean {
    let k = 0, bd = 1e18; for (let i = 0; i < c.n; i++) { const e = sq(c.x[i] - x) + sq(c.z[i] - z); if (e < bd) { bd = e; k = i; } }
    if (bd > sq(c.half + (c.lean ? 5 : 1))) return false;
    const a = Math.max(0, k - 1), b = Math.min(c.n - 1, k + 1), dx = x - c.x[k], dz = z - c.z[k], lat = dx * c.tz[k] - dz * c.tx[k], bend = Math.asin(clamp(c.tz[a] * c.tx[b] - c.tx[a] * c.tz[b], -1, 1)) / ((b - a) * c.step);
    const f = k + clamp((dx * c.tx[k] + dz * c.tz[k]) / clamp(1 - bend * lat, 0.25, 4) / c.step, -1, 1); if (f <= 0 || f >= c.n - 1) return false;
    const s = lerp(c.s0, c.s1, f / (c.n - 1)), mid = this.cutD(s, c) * this.def.pitSide; this.cutAt(s, mid, out, c);
    const off = (x - out.x) * out.lx + (z - out.z) * out.lz; if (!this.within(off * this.def.pitSide, s, c)) return false;
    if (c.lean) this.cutAt(s, mid + off, out, c);
    out.d = mid + off; out.x = x; out.z = z; return true;
  }
  /** between the lap and the pit lane lies grass here, not the tarmac of the pits */
  isle(i: number): boolean { return !!this.cut && this.pitD[i] > 0 && (!this.inPitRange(i * this.ds, this.cut.s1 - 1, this.pit.s2) || (this.def.pitSide > 0 ? this.runL[i] : this.runR[i]) === Surface.Grass); }
  /** half the width of the road at sample i */
  half(i: number) { return this.survey ? this.hw[i] : this.def.halfWidth; }
  /** measured ground: how far it lies above the plane of the road, ad metres from the centre line */
  private verge(i: number, ad: number, left: boolean): number {
    const e = ad - this.hw[i]; if (e <= 0) return 0;
    const o = this.survey!.offs, K = o.length, a = left ? this.sideL : this.sideR; let k = 0; while (k < K - 1 && o[k] < e) k++;
    const x0 = k ? o[k - 1] : 0, y0 = k ? a[i * K + k - 1] : 0; return y0 + (a[i * K + k] - y0) * Math.min(1, (e - x0) / (o[k] - x0));
  }
  /** past the white line of a measured road the sample follows the real ground */
  private beside(out: TrackSample, i: number, j: number, t: number, d: number) {
    const ad = Math.abs(d); if (ad <= this.hw[i]) return;
    const left = d > 0, a = this.verge(i, ad, left), b = this.verge(j, ad, left), h = lerp(a, b, t); out.y += h;
    const tilt = (lerp(this.verge(i, ad + 0.6, left), this.verge(j, ad + 0.6, left), t) - lerp(this.verge(i, ad - 0.6, left), this.verge(j, ad - 0.6, left), t)) / 1.2;
    out.bank = -Math.atan(tilt * (left ? 1 : -1)); out.slope += (b - a) / this.ds;
  }
  /** does the road of a practice ground run over a hill (or through a hole) here? */
  knoll(i: number) { return this.relief && !this.survey && Math.abs(this.y[i] - this.def.elevation[0][1]) > 0.3; }
  /** height of the ground at sample i, d metres beside the road, before kerbs */
  topAt(i: number, d: number): number {
    const y = this.y[i] + this.bankOffset(this.bank[i], d, i), floor = this.def.elevation[0][1];
    if (this.survey) return y + this.verge(i, Math.abs(d), d > 0);
    return this.inner && this.relief ? floor + (y - floor) * this.berm(d) : y;
  }
  /** beside a hill in the practice ground: height, slope and lean of the bank that runs down to the yard */
  private lean(out: TrackSample, d: number) {
    const k = this.berm(d), floor = this.def.elevation[0][1], h = out.y - floor; if (k === 1 || Math.abs(h) < 1e-3) return;
    out.y = floor + h * k; out.slope *= k;
    out.bank = -Math.atan((h * (this.berm(d + 0.5) - this.berm(d - 0.5))));
  }

  /** how hard the road curves upward under a wheel at (s,d), 1/m */
  riseAt(s: number, d: number): number {
    if ((this.cut && this.onCut(s, d)) || this.onWay(s, d)) return 0;
    const f = mod(s, this.length) / this.ds, i = Math.floor(f) % this.n, j = (i + 1) % this.n;
    return lerp(this.rise[i], this.rise[j], f - Math.floor(f)) * (this.inner ? this.berm(d) : 1);
  }
  /** a hill the road of a practice ground climbs runs out into the level yard: 1 on the road, 0 where the yard is flat again */
  private berm(d: number) { return 1 - smoothstep(this.def.halfWidth + 2, this.def.halfWidth + BERM, d * this.inner); }

  /** Height offset caused by banking; flattens out beyond the verge. */
  bankOffset(bank: number, d: number, i = 0) {
    const lim = this.survey ? this.hw[i] : this.def.halfWidth + 4;
    return -Math.sin(bank) * clamp(d, -lim, lim);
  }

  /**
   * World → track space. Pass the previous index as `hint` for moving objects (fast local search);
   * pass -1 for a global lookup. Where the lap crosses over itself that finds the road on the ground, unless `y` says that the point is up on the bridge.
   */
  project(x: number, z: number, hint = -1, out: TrackSample = blankSample(), y = -1e9): TrackSample {
    const n = this.n;
    // the middle of a yard belongs to both straights: the last place says nothing about the nearest road
    let i = this.inner ? -1 : hint;
    if (i < 0) {
      const gx = clamp(Math.floor((x - this.gx0) / this.cell), 0, this.gw - 1);
      const gz = clamp(Math.floor((z - this.gz0) / this.cell), 0, this.gh - 1);
      i = this.grid[gz * this.gw + gx];
      // widen: descend from several offsets around the seed
      let bd = 1e18, bi = i;
      for (let k = -30; k <= 30; k++) {
        const j = mod(i + k, n), dx = this.x[j] - x, dz = this.z[j] - z, q = dx * dx + dz * dz;
        if (q < bd) { bd = q; bi = j; }
      }
      if (this.folds) for (let f = 0; f < 2; f++) { const g = this.folds[(gz * this.gw + gx) * 2 + f]; if (g >= 0) for (let k = -30; k <= 30; k++) { const j = mod(g + k, n), q = sq(this.x[j] - x) + sq(this.z[j] - z); if (q < bd && !this.onDeck(j)) { bd = q; bi = j; } } }
      i = this.deck && sq(this.deck.x - x) + sq(this.deck.z - z) < 130 * 130 ? this.level(x, z, y, bi) : bi;
    } else i = ((i % n) + n) % n;
    const lp = this.survey?.loop, c = this.cut, home = i * this.ds;
    if (hint >= 0 || this.inner) {
      let bd = sq(this.x[i] - x) + sq(this.z[i] - z);
      for (let guard = this.inner ? -400 : 0; guard < 80; guard++) {
        const a = (i + 1) % n, b = (i + n - 1) % n;
        const da = sq(this.x[a] - x) + sq(this.z[a] - z), db = sq(this.x[b] - x) + sq(this.z[b] - z);
        if (da < bd && da <= db) { i = a; bd = da; } else if (db < bd) { i = b; bd = db; } else break;
      }
    }
    // the part of the pit exit that is a road of its own
    const e = this.exit; if (e && hint >= 0 && ((home > e.way.s0 - 30 && home < e.way.s1 + 30) || (i * this.ds > e.way.s0 - 30 && i * this.ds < e.way.s1 + 30)) && this.cutProject(x, z, out, e.way)) return out;
    // the pit exit turns inside the hairpin: past its tip the road next to it is the one beyond the corner
    if (lp && hint >= 0) {
      const a = Math.round((lp[0] / this.survey!.n) * n), b = Math.round((lp[1] / this.survey!.n) * n), side = this.pit.side;
      if (i >= a && i < b && ((x - this.x[i]) * this.lx[i] + (z - this.z[i]) * this.lz[i]) * side > this.wallAt(i, side) + 0.4) {
        let bd = 1e18; for (let j = b; j < b + 60; j++) { const e = sq(this.x[j] - x) + sq(this.z[j] - z); if (e < bd) { bd = e; i = j; } }
      }
    }
    // the pit entry that is a road of its own
    if (c && ((home > c.s0 - 8 && home < c.s1 + 8) || (i * this.ds > c.s0 - 60 && i * this.ds < c.s1 + 60)) && this.cutProject(x, z, out)) return out;
    // refine along tangent
    const along = (x - this.x[i]) * this.tx[i] + (z - this.z[i]) * this.tz[i];
    const k = this.kappa[i];
    const lat0 = (x - this.x[i]) * this.lx[i] + (z - this.z[i]) * this.lz[i];
    const scale = clamp(1 - k * lat0, 0.25, 4);
    const s = mod(i * this.ds + clamp(along / scale, -this.ds, this.ds), this.length);
    this.at(s, 0, out);
    const d = (x - out.x) * out.lx + (z - out.z) * out.lz;
    if (this.survey) { this.at(s, d, out); out.x = x; out.z = z; return out; }
    out.d = d;
    out.x = x; out.z = z;
    out.y += this.bankOffset(out.bank, d);
    if (this.inner && this.relief) this.lean(out, d);
    return out;
  }

  /** What a wheel at (s,d) stands on. */
  surfaceAt(s: number, d: number): Surface {
    const i = this.idx(s), ad = Math.abs(d), hw = this.hw[i];
    if (ad <= hw) return Surface.Asphalt;
    if (this.inPitLane(s, d)) return Surface.Pit;
    const left = d > 0;
    if (this.inner && this.relief && d * this.inner > 0) return ad < hw + BERM * 0.8 && this.knoll(i) ? Surface.Grass : Surface.Asphalt;
    if (ad <= hw + (left ? this.kerbL[i] : this.kerbR[i])) return Surface.Kerb;
    if (this.survey && (ad <= hw + (left ? this.apronL[i] : this.apronR[i]) || ad >= (left ? this.laneL[i] : this.laneR[i]))) return Surface.Runoff;
    const run = (left ? this.runL[i] : this.runR[i]) as Surface;
    return run === Surface.Gravel && this.survey && ad < hw + (left ? this.stripL[i] : this.stripR[i]) ? Surface.Grass : run;
  }

  /** signed s relative to the start line in [-L/2, L/2) */
  rel(s: number) { return loopDelta(s, 0, this.length); }

  inPitRange(s: number, a = this.pit.s0, b = this.pit.s3) {
    const L = this.length;
    return mod(s - a, L) <= mod(b - a, L);
  }
  get pitLimitKmh() { return Math.round(3.6 * (this.lightRace ? LIGHT_PIT_SPEED : this.pit.speedLimit)); }
  /** |d| of the pit path centre at s (merging in and out of the road edge). */
  pitPathD(s: number): number {
    if (this.survey) { const i = this.idx(s), c = this.cut; if (c && mod(s, this.length) > c.s0 && mod(s, this.length) < c.s1) return this.cutD(mod(s, this.length)); return this.pitD[i] || this.hw[i] - 1.6; }
    const p = this.pit, L = this.length, hw = this.def.halfWidth;
    const edge = hw - 1.6;
    const into = mod(s - p.s0, L), len0 = mod(p.s1 - p.s0, L);
    // Stay parallel for the first 14 m past the limit line to clear the divider.
    const total = mod(p.s3 - p.s0, L), out = total - into, len1 = mod(p.s3 - p.s2, L) - 14;
    if (into <= len0) return lerp(edge, p.laneD, smoothstep(0, 1, into / len0));
    if (out <= len1) return lerp(edge, p.laneD, smoothstep(0, 1, out / len1));
    return p.laneD;
  }
  inPitLane(s: number, d: number): boolean {
    if (!this.inPitRange(s)) return false;
    const a = d * this.pit.side;
    if (this.cut && this.onCut(s, d)) return Math.abs(a - this.cutD(mod(s, this.length))) < 5;
    if (this.onWay(s, d)) return true;
    if (a <= this.hw[this.idx(s)]) return false;
    if (this.survey) { const i = this.idx(s), c = this.pitD[i], w = this.pitW[i]; return c > 0 && (Math.abs(a - c) < 3.4 || (w > 0 && a > w && a < this.wallAt(i, this.pit.side))); }
    if (this.inPitRange(s, this.pit.s1, this.pit.s2)) return a > this.pit.wallD && a < this.pit.garageD;
    const c = this.pitPathD(s);
    return a > c - 3 && a < c + 3.4;
  }
  private wallAt(i: number, side: number) { return side > 0 ? this.wallL[i] : this.wallR[i]; }
  /** |d| of the wall between the road and the pit lane */
  pitWallD(s: number): number { return (this.survey && this.pitW[this.idx(s)]) || this.pit.wallD; }
  pitWallAt(s: number) { return this.inPitRange(s, this.pit.wall0, this.pit.wall1); }

  /** Driving line only. Keep the surveyed pavement, markings and walls in place. */
  pitDriveD(s: number) {
    const d = this.pitPathD(s);
    if (this.def.id !== 'interlagos') return d;
    // Centre-to-centre: 2.74 m for the crew at full reach, 1 m for the
    // passing car and room for steering error. Blend outside the end bays.
    const u = this.rel(s), { from, to } = this.garageOpening;
    return d - .85 * smoothstep(-50, 0, Math.min(u - from, to - u));
  }

  /** the way through the pits of a measured circuit as points in the world, 2 m apart, with the speed each can be driven at: its exit leaves the road's side for a while, so a distance along the road does not say where on it a car is */
  pitRoad: { x: Float32Array; z: Float32Array; v: Float32Array; light: Float32Array; s1: number; s2: number; n: number } | null = null;
  private buildPitRoad(sv: Survey) {
    const X: number[] = [], Z: number[] = [], P = this.pit, L = this.length, p = blankSample(), a = P.s0 - P.approach - 20, end = L + (sv.entry || !sv.exit.x.length ? P.s3 : 100);
    const put = (x: number, z: number) => { const n = X.length; if (n && Math.hypot(x - X[n - 1], z - Z[n - 1]) < 1.2) return; X.push(x); Z.push(z); };
    for (let s = a; s < end; s += this.ds) { const i = this.idx(s), to = P.side * this.pitDriveD(s); this.at(s, lerp(this.line[i], to, smoothstep(P.s0 - Math.min(P.approach, 110) - 5, P.s0, s)), p); put(p.x, p.z); }
    for (let q = 0; q < sv.exit.x.length; q++) if (q > 4 || Math.hypot(sv.exit.x[q] - X[X.length - 1], sv.exit.z[q] - Z[Z.length - 1]) < 2) put(sv.exit.x[q], sv.exit.z[q]);
    for (let s = P.s3; s < P.s3 + 160; s += this.ds) { this.at(s, lerp(P.side * this.pitPathD(s), this.line[this.idx(s)], smoothstep(P.s3, P.s3 + 140, s)), p); put(p.x, p.z); }
    // even steps, then how fast: 0.7 g round its bends, brakes used gently, the limit between the lines
    const len = [0]; for (let q = 1; q < X.length; q++) len.push(len[q - 1] + Math.hypot(X[q] - X[q - 1], Z[q] - Z[q - 1]));
    const n = Math.floor(len[len.length - 1] / 2), x = new Float32Array(n), z = new Float32Array(n), v = new Float32Array(n); let s1 = 0, s2 = 0;
    for (let q = 0, k = 0; q < n; q++) { while (len[k + 1] < q * 2) k++; const f = (q * 2 - len[k]) / (len[k + 1] - len[k]); x[q] = lerp(X[k], X[k + 1], f); z[q] = lerp(Z[k], Z[k + 1], f); }
    for (let pass = 0; pass < 6; pass++) for (let q = 1; q < n - 1; q++) { x[q] += ((x[q - 1] + x[q + 1]) / 2 - x[q]) * 0.5; z[q] += ((z[q - 1] + z[q + 1]) / 2 - z[q]) * 0.5; }
    for (let q = 0; q < n; q++) {
      const b = clamp(q, 3, n - 4), ax = x[b] - x[b - 3], az = z[b] - z[b - 3], cx = x[b + 3] - x[b], cz = z[b + 3] - z[b], k = Math.abs(Math.asin(clamp((ax * cz - az * cx) / (Math.hypot(ax, az) * Math.hypot(cx, cz)), -1, 1))) / 6;
      v[q] = Math.min(90, Math.sqrt(7 / Math.max(k, 1e-4)));
    }
    const near = (s: number) => { this.at(s, P.side * this.pitPathD(s), p); let b = 0, bd = 1e18; for (let q = 0; q < n; q++) { const e = sq(x[q] - p.x) + sq(z[q] - p.z); if (e < bd) { bd = e; b = q; } } return b; };
    s1 = near(P.s1); s2 = near(P.s2);
    const light = v.slice();
    for (const [speeds, limit] of [[v, P.speedLimit], [light, LIGHT_PIT_SPEED]] as const) {
      for (let q = s1 - 2; q <= s2; q++) speeds[q] = Math.min(speeds[q], limit - 0.4);
      for (let q = n - 2; q >= 0; q--) speeds[q] = Math.min(speeds[q], Math.sqrt(speeds[q + 1] ** 2 + 2 * 22 * 2));
    }
    this.pitRoad = { x, z, v, light, s1, s2, n };
  }

  /** Allowed lateral corridor for a car centre at (s,d): [min,max] of d. Handles the pit wall. */
  corridor(s: number, d: number, out: [number, number] = [0, 0]): [number, number] {
    const i = this.idx(s);
    out[0] = -this.wallR[i]; out[1] = this.wallL[i];
    if (this.inner) out[this.inner > 0 ? 1 : 0] = this.inner * 1e6;
    if (this.cut && this.onCut(s, d)) { const m = this.cutD(mod(s, this.length)) * this.pit.side; out[0] = m - 4.8; out[1] = m + 4.8; return out; }
    if (this.exit && this.exitCorridor(s, d, out)) return out;
    if (this.pitWallAt(s)) {
      const p = this.pit, w = this.pitWallD(s), inPit = d * p.side > w;
      if (p.side > 0) { if (inPit) { out[0] = w + 0.3; } else out[1] = w - 0.3; }
      else { if (inPit) { out[1] = -w - 0.3; } else out[0] = -w + 0.3; }
      // The surveyed approach narrows across the first Valfagne box. Where
      // the rendered barrier ends, the garage face is the actual outer limit.
      if (inPit && this.survey && this.wallAt(i, p.side) < p.garageD) {
        const u = this.rel(s);
        if (u >= this.garageOpening.from && u <= this.garageOpening.to) {
          if (p.side > 0) out[1] = p.garageD; else out[0] = -p.garageD;
        }
      }
      // At a detached exit the main road barrier turns in before the pit wall ends.
      if (inPit && this.survey?.exit.x.length && this.inPitRange(s, p.s2, p.wall1)) {
        const outer = Math.max(this.wallAt(i, p.side), this.pitD[i] + 3.7);
        if (p.side > 0) out[1] = outer; else out[0] = -outer;
      }
    } else if (this.survey && this.pitD[i] > 0 && d * this.pit.side > this.wallAt(i, this.pit.side)) {
      // the exit lane on its own, behind the barrier of the road
      const a = this.pitD[i] * this.pit.side, w = 3.7 + 2.5 * Math.abs(this.pitD[i] - (this.pitD[i - 2] || this.pitD[i])); out[0] = a - w; out[1] = a + w;
    }
    return out;
  }

  nextCorner(s: number): Corner | null {
    let best: Corner | null = null, bd = 1e9;
    for (const c of this.corners) {
      const d = mod(c.apex - s, this.length);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /**
   * Speed profile for any lateral path. grip scales tyre friction, power scales the engine.
   * Writes into v (and k if given) and returns the lap time.
   */
  speedProfile(path: Float32Array, grip: number, v: Float32Array, kOut?: Float32Array, power = 1, downforce = 1): number {
    const n = this.n, k = kOut ?? new Float32Array(n);
    const step = new Float32Array(n);
    pathCurvature(this, path, k, step);
    const m = CAR.mass, mu = CAR.mu * grip * 0.97, kd = CAR.kDown * downforce;
    const vTop = Math.cbrt((CAR.power * power) / CAR.kDrag);
    for (let i = 0; i < n; i++) {
      const ak = Math.abs(k[i]);
      // m v² k = mu (m g cosb + kd v²) + m g sinb
      const bank = this.bank[i] * Math.sign(k[i] || 1);
      const num = mu * G + G * Math.sin(bank), den = ak - (mu * kd) / m - mu * this.trust[i];
      const vv = den <= 1e-5 ? vTop * vTop : num / den;
      v[i] = Math.min(vTop, Math.sqrt(Math.max(vv, 25)));
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let q = n - 1; q >= 0; q--) {
        const i = q, j = (q + 1) % n;
        const vj = v[j], cap = Math.max(0, mu * (G + (kd * vj * vj) / m + vj * vj * this.trust[j]));
        const lat = vj * vj * Math.abs(k[j]);
        const lon = Math.sqrt(Math.max(0, cap * cap - lat * lat)) * 0.92;
        const dec = Math.min(lon, CAR.maxBrakeDecel) + (CAR.kDrag * vj * vj) / m + G * this.slope[j];
        v[i] = Math.min(v[i], Math.sqrt(vj * vj + 2 * Math.max(dec, 2) * step[i]));
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, vi = v[i];
        const cap = Math.max(0, mu * (G + (kd * vi * vi) / m + vi * vi * this.trust[i])), lat = vi * vi * Math.abs(k[i]);
        const lon = Math.sqrt(Math.max(0, cap * cap - lat * lat)) * 0.62;
        const acc = Math.min((CAR.power * power) / (m * Math.max(vi, 12)), lon) - (CAR.kDrag * vi * vi) / m - G * this.slope[i];
        v[j] = Math.min(v[j], Math.sqrt(Math.max(vi * vi + 2 * acc * step[i], 16)));
      }
    }
    let t = 0;
    for (let i = 0; i < n; i++) t += (2 * step[i]) / (v[i] + v[(i + 1) % n]);
    return t;
  }

  /** World height of the ground anywhere (road surface near the track, hills beyond). */
  groundHeight(x: number, z: number): number {
    const e = this.patchDepth(x, z); if (e <= 0) return heightAt(this.terrain, x, z);
    const h = heightAt(this.patch!, x, z); return e < 14 ? lerp(heightAt(this.terrain, x, z), h, smoothstep(0, 14, e)) : h;
  }
  /** metres inside the fine mesh round the crossing (negative = outside) */
  patchDepth(x: number, z: number): number {
    const p = this.patch; if (!p) return -1e9;
    return Math.min(x - p.x0, z - p.z0, p.x0 + (p.w - 1) * p.cell - x, p.z0 + (p.h - 1) * p.cell - z);
  }
  /** its extent, for whoever draws it */
  get crossingLand(): { x0: number; z0: number; cell: number; w: number; h: number } | null { return this.patch; }

  // ---------------------------------------------------------------- internals

  private solveCorners() {
    const n = this.n, ds = this.ds, k = this.kappa;
    if (this.survey) {
      this.survey.plan.corners.forEach((c, q) => { let peak = 1e-4; for (let s = c.s0; s <= c.s1; s += ds) peak = Math.max(peak, k[this.idx(s)] * c.dir); this.corners.push({ index: q, number: q + 1, name: c.name, s0: c.s0, apex: c.apex, s1: c.s1, dir: c.dir, radius: 1 / peak, speed: 0 }); });
      return;
    }
    const thr = 1 / 420;
    // rotate so we begin on a straight
    let start = 0;
    while (Math.abs(k[start]) > thr && start < n) start++;
    let i = 0;
    const found: Corner[] = [];
    while (i < n) {
      const a = (start + i) % n;
      if (Math.abs(k[a]) > thr) {
        const dir = Math.sign(k[a]) as 1 | -1;
        let j = i, peak = 0, apex = i, turn = 0;
        while (j < n && Math.abs(k[(start + j) % n]) > thr && Math.sign(k[(start + j) % n]) === dir) {
          const kk = Math.abs(k[(start + j) % n]);
          turn += kk * ds;
          if (kk > peak) { peak = kk; apex = j; }
          j++;
        }
        if (turn > 0.2) {
          found.push({
            index: 0, number: 0, name: '', dir, radius: 1 / peak, speed: 0,
            s0: ((start + i) % n) * ds, apex: ((start + apex) % n) * ds, s1: ((start + j) % n) * ds,
          });
        }
        i = j;
      } else i++;
    }
    found.sort((a, b) => a.s0 - b.s0);
    found.forEach((c, q) => {
      c.index = q; c.number = q + 1; c.name = this.def.cornerNames[q] ?? `T${q + 1}`;
      this.corners.push(c);
    });
  }

  private layoutSides() {
    const { n, ds, def, length: L } = this;
    const street = def.street;
    if (this.survey) { this.layMeasured(this.survey); return; }
    // base verge
    const baseWall = def.halfWidth + (street ? 2.4 : def.open ? 24 : def.easy ? 8 : 13);
    this.wallL.fill(baseWall); this.wallR.fill(baseWall);
    const verge = street ? Surface.Runoff : Surface.Grass;
    this.runL.fill(verge); this.runR.fill(verge);
    if (this.inner) (this.inner > 0 ? this.runL : this.runR).fill(Surface.Asphalt);

    for (const c of this.corners) {
      const len = loopDelta(c.s1, c.s0, L) || 1;
      const tight = c.radius < 130;
      const inside = c.dir > 0 ? { k: this.kerbL } : { k: this.kerbR };
      const outside = c.dir > 0 ? { k: this.kerbR, w: this.wallR, r: this.runR } : { k: this.kerbL, w: this.wallL, r: this.runL };
      // inside kerb around the apex, exit kerb outside after it, entry kerb outside before it
      this.paint(inside.k, c.apex - Math.min(26, len * 0.42), c.apex + Math.min(26, len * 0.42), street ? 0.9 : 1.5);
      this.paint(outside.k, c.s1 - Math.min(30, len * 0.35), c.s1 + (tight ? 42 : 60), street ? 0.9 : 1.7);
      this.paint(outside.k, c.s0 - 34, c.s0 + 8, street ? 0.7 : 1.2);
      // run-off on the outside, sized by how hard it is to stop
      if (!street) {
        const big = c.radius < 70 ? 34 : c.radius < 130 ? 26 : 20;
        const from = c.s0 - 55, to = c.s1 + 45;
        const cnt = Math.round((to - from) / ds);
        for (let q = 0; q <= cnt; q++) {
          const i = this.idx(from + q * ds), e = Math.min(1, q / 26, (cnt - q) / 22);
          outside.w[i] = Math.max(outside.w[i], lerp(baseWall, def.halfWidth + big, smoothstep(0, 1, e)));
          if (e > 0.25) outside.r[i] = def.easy ? Surface.Runoff : c.radius < 95 && def.theme !== 'desert' ? Surface.Gravel : Surface.Runoff;
        }
        // on a beginner's circuit cutting a corner costs nothing but time either
        if (def.easy && !def.open) for (let q = 0; q <= cnt; q++) if (Math.min(q / 26, (cnt - q) / 22) > 0.25) (c.dir > 0 ? this.runL : this.runR)[this.idx(from + q * ds)] = Surface.Runoff;
      } else if (c.radius < 45) {
        const from = c.s0 - 30, to = c.s0 + len * 0.55, cnt = Math.round((to - from) / ds);
        for (let q = 0; q <= cnt; q++) {
          const i = this.idx(from + q * ds), e = Math.min(1, q / 14, (cnt - q) / 10);
          outside.w[i] = Math.max(outside.w[i], lerp(baseWall, def.halfWidth + 9, smoothstep(0, 1, e)));
        }
      }
    }
    // pit side: road-side surface is painted asphalt, outer wall is the garage line
    const p = this.pit, wall = p.side > 0 ? this.wallL : this.wallR, run = p.side > 0 ? this.runL : this.runR, kerb = p.side > 0 ? this.kerbL : this.kerbR;
    for (let i = 0; i < n; i++) {
      const s = i * ds;
      if (this.inPitRange(s, p.s0 - 20, p.s3 + 20)) {
        run[i] = Surface.Runoff;
        kerb[i] = 0;
        const c = this.inPitRange(s) ? this.pitPathD(s) : def.halfWidth;
        wall[i] = Math.max(baseWall * (street ? 1 : 0.8), c + (this.inPitRange(s, p.s1, p.s2) ? p.garageD - p.laneD : 4.2));
      }
    }
    // never let a barrier cross another piece of track or fold over the inside of a hairpin
    for (const [arr, side] of [[this.wallL, 1], [this.wallR, -1]] as const) {
      for (let i = 0; i < n; i++) {
        let free = 1e9;
        const nx = this.lx[i] * side, nz = this.lz[i] * side;
        for (let j = 0; j < n; j += 2) {
          if (Math.abs(loopDelta(j * ds, i * ds, L)) < 70) continue;
          const rx = this.x[j] - this.x[i], rz = this.z[j] - this.z[i];
          const lat = rx * nx + rz * nz;
          if (lat <= 0 || lat > 130) continue;
          const lon = Math.abs(rx * this.tx[i] + rz * this.tz[i]);
          if (lon > 14) continue;
          free = Math.min(free, lat / 2 - 1.2);
        }
        const k = this.kappa[i] * side;
        if (k > 1e-4) free = Math.min(free, 0.82 / k);
        arr[i] = Math.max(def.halfWidth + 1.4, Math.min(arr[i], free));
      }
      // rate-limit so barriers never jump sideways (keep the minimum)
      const maxStep = 0.5 * ds;
      for (let pass = 0; pass < 2; pass++) {
        for (let q = 0; q < n * 2; q++) { const i = q % n, j = (i + 1) % n; if (arr[j] > arr[i] + maxStep) arr[j] = arr[i] + maxStep; }
        for (let q = n * 2; q > 0; q--) { const i = q % n, j = (i + n - 1) % n; if (arr[j] > arr[i] + maxStep) arr[j] = arr[i] + maxStep; }
      }
      gaussLoop(arr as Float32Array, 3);
    }
    // the yard reaches to the line halfway to the road on its far side
    if (this.inner) {
      const arr = this.inner > 0 ? this.wallL : this.wallR; let mid = 1e9;
      for (let i = 0; i < n; i++) mid = Math.min(mid, 1 / Math.max(1e-6, Math.abs(this.kappa[i])));
      for (let i = 0; i < n; i++) {
        let free = 1e9; const nx = this.lx[i] * this.inner, nz = this.lz[i] * this.inner;
        // the circle that touches the road here and goes through another point of the road
        for (let j = 0; j < n; j += 2) { const rx = this.x[j] - this.x[i], rz = this.z[j] - this.z[i], lat = rx * nx + rz * nz; if (lat > 1) free = Math.min(free, (rx * rx + rz * rz) / (2 * lat)); }
        arr[i] = free + 0.4;
      }
    }
    gaussLoop(this.kerbL, 2); gaussLoop(this.kerbR, 2);
  }

  /** run-off, barriers and kerbs as they were measured */
  private layMeasured(sv: Survey) {
    const { n, ds, length: L } = this, S = [Surface.Runoff, Surface.Grass, Surface.Gravel];
    [this.wallL, this.wallR].forEach((w, q) => {
      const at = loopLinear(sv.wall[q], sv.n), run = q ? this.runR : this.runL, side = q ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const u = (i / n) * sv.n; run[i] = S[sv.run[q][Math.round(u) % sv.n]]; let free = 1e9;
        const nx = this.lx[i] * side, nz = this.lz[i] * side, k = this.kappa[i] * side;
        for (let j = 0; j < n; j += 2) {
          if (Math.abs(loopDelta(j * ds, i * ds, L)) < 90 || this.apart(i, j)) continue;
          const rx = this.x[j] - this.x[i], rz = this.z[j] - this.z[i], lat = rx * nx + rz * nz; if (lat <= 0 || lat > 130 || Math.abs(rx * this.tx[i] + rz * this.tz[i]) > 14) continue;
          free = Math.min(free, lat / 2 - 1.2);
        }
        if (k > 1e-4) free = Math.min(free, 0.86 / k);
        w[i] = this.hw[i] + Math.max(1.4, Math.min(at(u), free - this.hw[i]));
      }
      for (let pass = 0; pass < 2; pass++) {
        for (let q = 0; q < n * 2; q++) { const i = q % n, j = (i + 1) % n; if (w[j] > w[i] + 0.9 * ds) w[j] = w[i] + 0.9 * ds; }
        for (let q = n * 2; q > 0; q--) { const i = q % n, j = (i + n - 1) % n; if (w[j] > w[i] + 0.9 * ds) w[j] = w[i] + 0.9 * ds; }
      }
      gaussLoop(w, 1.2);
    });
    if (sv.strip) [this.stripL, this.stripR].forEach((a, q) => {
      const v = sv.strip![q], run = q ? this.runR : this.runL, apron = q ? this.apronR : this.apronL;
      for (let i = 0; i < n; i++) if (run[i] === Surface.Gravel) a[i] = Math.max(v[Math.round((i / n) * sv.n) % sv.n], apron[i]);
      // the edge runs on straight for a few metres past the ends of the bed, so that it does not taper off there
      for (let q = 0; q < 6; q++) { const o = a.slice(); for (let i = 0; i < n; i++) if (!o[i]) a[i] = o[(i + 1) % n] || o[(i + n - 1) % n]; }
    });
    this.laneL.set(this.wallL); this.laneR.set(this.wallR);
    for (const [side, a, b, w] of sv.plan.lanes ?? []) { const lane = side > 0 ? this.laneL : this.laneR; for (let s = a; s <= b; s += ds) { const i = this.idx(s); if (lane[i] - w > this.hw[i] + 1.5) lane[i] -= w; } }
    const on = (a: Float32Array, s0: number, s1: number, v: number) => { for (let s = s0; s <= s1; s += ds) { const i = this.idx(s); a[i] = Math.max(a[i], v); } };
    for (const [side, a, b, w, ride] of sv.plan.kerbs) { on(side > 0 ? this.kerbL : this.kerbR, a, b, w); if (ride) on(side > 0 ? this.rideL : this.rideR, a + 8, b - 8, ride); }
    for (const [side, a, b] of sv.plan.paint) on(side > 0 ? this.paintL : this.paintR, a, b, 1);
    gaussLoop(this.kerbL, 2); gaussLoop(this.kerbR, 2); for (const a of [this.rideL, this.rideR, this.paintL, this.paintR]) gaussLoop(a, 6);
    for (let i = 0; i < n; i++) { this.kerbL[i] = Math.min(this.kerbL[i], this.wallL[i] - this.hw[i] - 0.3); this.kerbR[i] = Math.min(this.kerbR[i], this.wallR[i] - this.hw[i] - 0.3, this.pitW[i] ? this.pitW[i] - this.hw[i] - 0.5 : 9); }
  }

  /** the barrier round the yard as a capsule, for whoever wants to know how much room is left ahead */
  private outlineYard() {
    const { minX, maxX, minZ, maxZ } = this.bounds, long = maxX - minX > maxZ - minZ, half = (long ? maxZ - minZ : maxX - minX) / 2, cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, e = (long ? maxX - minX : maxZ - minZ) / 2 - half;
    let out = 1e9; for (let i = 0; i < this.n; i++) out = Math.min(out, this.inner > 0 ? this.wallR[i] : this.wallL[i]);
    return { ax: cx - (long ? e : 0), az: cz - (long ? 0 : e), bx: cx + (long ? e : 0), bz: cz + (long ? 0 : e), r: half + out };
  }
  /** metres to the barrier of the yard from x,z in the direction dx,dz (unit) */
  room(x: number, z: number, dx: number, dz: number): number {
    const y = this.yard; if (!y) return 1e9;
    const ux = y.bx - y.ax, uz = y.bz - y.az, l = ux * ux + uz * uz; let at = 0;
    for (let k = 0; k < 14; k++) {
      const px = x + dx * at, pz = z + dz * at, t = clamp(((px - y.ax) * ux + (pz - y.az) * uz) / l, 0, 1), step = y.r - Math.hypot(px - y.ax - ux * t, pz - y.az - uz * t);
      if (step < 0.5) break; at += step;
    }
    return at;
  }

  private paint(arr: Float32Array, a: number, b: number, v: number) {
    for (let s = a; s <= b; s += this.ds) { const i = this.idx(s); arr[i] = Math.max(arr[i], v); }
  }

  private layoutDrs() {
    if (this.survey) { for (const [detect, s0, s1] of this.survey.plan.drs) this.drs.push({ detect, s0, s1 }); this.drs.sort((p, q) => p.s0 - q.s0); return; }
    // longest stretches where the reference line is gaining speed
    const { n, ds, vRef, length: L } = this;
    const runs: { a: number; len: number }[] = [];
    let start = this.idx(this.brakeZones[0]?.s ?? 0);
    let cur = 0, a = 0;
    for (let q = 0; q <= n; q++) {
      const i = (start + q) % n;
      const straight = Math.abs(this.lineK[i]) < 1 / 500 && vRef[(i + 1) % n] >= vRef[i] - 0.02;
      if (straight && q < n) { if (!cur) a = i; cur++; } else { if (cur * ds > 260) runs.push({ a, len: cur * ds }); cur = 0; }
    }
    runs.sort((p, q) => q.len - p.len);
    for (const r of runs.slice(0, 2)) {
      const s0 = mod(r.a * ds + 60, L);
      this.drs.push({ detect: mod(s0 - 150, L), s0, s1: mod(r.a * ds + r.len, L) });
    }
    this.drs.sort((p, q) => p.s0 - q.s0);
  }

  /** metres to the centre line of the nearest canal */
  waterAt(x: number, z: number): number {
    let best = 1e18;
    for (const l of this.canals) for (let i = 0; i + 1 < l.length; i++) {
      const [ax, az] = l[i], ux = l[i + 1][0] - ax, uz = l[i + 1][1] - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1);
      best = Math.min(best, sq(ax + ux * t - x) + sq(az + uz * t - z));
    }
    return Math.sqrt(best);
  }

  /** the measured land, pressed down where road and run-off lie on it */
  private measuredLand(sv: Survey) {
    const { x0, z0, cell, w, h, y } = sv.land, height = Float32Array.from(y), smp = blankSample(), last = sv.offs[sv.offs.length - 1];
    for (let iz = 0; iz < h; iz++) for (let ix = 0; ix < w; ix++) {
      const x = x0 + ix * cell, z = z0 + iz * cell, k = iz * w + ix, g = this.grid[clamp(Math.floor((z - this.gz0) / this.cell), 0, this.gh - 1) * this.gw + clamp(Math.floor((x - this.gx0) / this.cell), 0, this.gw - 1)];
      if (sq(this.x[g] - x) + sq(this.z[g] - z) > 160 * 160) continue;
      this.project(x, z, -1, smp); const wall = smp.d > 0 ? this.wallL[smp.i] : this.wallR[smp.i], ad = Math.hypot(x - this.x[smp.i], z - this.z[smp.i]); if (ad > this.hw[smp.i] + last) continue;
      const out = ad - wall, steep = Math.abs(smp.slope) + Math.abs(Math.tan(smp.bank));
      height[k] = lerp(Math.min(height[k], smp.y) - 0.35 - cell * 0.35 * steep, height[k], smoothstep(2, 22, out));
    }
    if (sv.patch && this.deck) this.layPatch(sv.patch, this.deck);
    return { x0, z0, cell, w, h, height };
  }

  /** the land round the crossing: under each of the two roads it keeps to the level of that road */
  private layPatch(p: NonNullable<Survey['patch']>, k: NonNullable<Track['deck']>) {
    const { x0, z0, cell, w, h } = p, height = Float32Array.from(p.y), { n, ds } = this, m = Math.round(130 / ds);
    for (let iz = 0; iz < h; iz++) for (let ix = 0; ix < w; ix++) {
      const x = x0 + ix * cell, z = z0 + iz * cell, q = iz * w + ix;
      for (const c of [this.idx(k.above), this.idx(k.below)]) {
        let i = -1, bd = 1e18; for (let g = -m; g <= m; g++) { const j = (c + g + n) % n, e = sq(this.x[j] - x) + sq(this.z[j] - z); if (!this.onDeck(j) && e < bd) { bd = e; i = j; } }
        // beside the abutment, under the bridge: not this road's ground
        if (Math.abs((x - this.x[i]) * this.tx[i] + (z - this.z[i]) * this.tz[i]) > ds * 1.6) continue;
        const d = (x - this.x[i]) * this.lx[i] + (z - this.z[i]) * this.lz[i], out = Math.abs(d) - (d > 0 ? this.wallL[i] : this.wallR[i]), top = this.topAt(i, d) - 0.22 - Math.abs(this.slope[i]) * cell * 0.5;
        height[q] = lerp(Math.min(height[q], top), height[q], smoothstep(1.2, 6, out));
      }
    }
    this.patch = { x0, z0, cell, w, h, height };
  }

  private buildTerrain() {
    if (this.survey) return this.measuredLand(this.survey);
    const cell = 12, pad = 460, b = this.bounds, def = this.def;
    const north = def.terrain.cape ? CAPE.beyond : pad, x0 = b.minX - pad, z0 = b.minZ - north;
    const w = Math.ceil((b.maxX - b.minX + 2 * pad) / cell) + 1, h = Math.ceil((b.maxZ - b.minZ + pad + north) / cell) + 1;
    if (def.terrain.cape) return { x0, z0, cell, w, h, height: capeLand(this, x0, z0, cell, w, h) };
    const height = new Float32Array(w * h), step = 5;
    const sea = def.terrain.seaAngle !== undefined, water = def.water;
    for (let iz = 0; iz < h; iz++) for (let ix = 0; ix < w; ix++) {
      const x = x0 + ix * cell, z = z0 + iz * cell;
      let sw = 0, sy = 0, best = 1e18, bi = 0;
      for (let i = 0; i < this.n; i += step) {
        const q = sq(this.x[i] - x) + sq(this.z[i] - z);
        if (q < best) { best = q; bi = i; }
        const wt = 1 / (q * q + 40);
        sw += wt; sy += wt * this.y[i];
      }
      const dist = Math.sqrt(best);
      let y = sy / sw;
      const lat = (x - this.x[bi]) * this.lx[bi] + (z - this.z[bi]) * this.lz[bi];
      const wall = lat > 0 ? this.wallL[bi] : this.wallR[bi];
      const out = Math.max(0, dist - wall - 4);
      const ramp = smoothstep(0, 170, out);
      y += (fbm2(x / def.terrain.scale, z / def.terrain.scale, 4, 7) * 0.9 + 0.35) * def.terrain.amp * 2 * ramp;
      if (sea) {
        // the sea lies toward +z beyond the southern edge of the lap
        const over = z - (b.maxZ + (def.terrain.seaDist ?? 60));
        const k = smoothstep(-20, 70, over);
        y = lerp(y, -6, k);
      }
      let bed = 0;
      if (water) {
        // level ground along the canals, then straight down behind the quay wall; the road crosses on bridges, so nothing is kept for it
        const c = this.waterAt(x, z) - water.half; bed = 1 - smoothstep(0, 10, c);
        y = lerp(y, water.bank, (1 - smoothstep(12, 70, c)) * smoothstep(0, 24, out));
      }
      if (bed > 0) { height[iz * w + ix] = lerp(y - 0.35, -5, bed); continue; }
      // keep the terrain skin just below the drivable corridor so it never pokes through
      height[iz * w + ix] = y - (out <= 0 ? 0.35 + (cell * 1.2) * Math.abs(this.slope[bi]) * 0.5 : lerp(0.35, 0, smoothstep(0, 20, out)));
    }
    return { x0, z0, cell, w, h, height };
  }
}

interface Heights { x0: number; z0: number; cell: number; w: number; h: number; height: Float32Array }
function heightAt(t: Heights, x: number, z: number): number {
  const fx = clamp((x - t.x0) / t.cell, 0, t.w - 1.001), fz = clamp((z - t.z0) / t.cell, 0, t.h - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, w = fz - iz, H = t.height, W = t.w;
  const a = H[iz * W + ix], b = H[iz * W + ix + 1], c = H[(iz + 1) * W + ix], d = H[(iz + 1) * W + ix + 1];
  return lerp(lerp(a, b, u), lerp(c, d, u), w);
}

export function blankSample(): TrackSample {
  return { i: 0, s: 0, d: 0, x: 0, y: 0, z: 0, tx: 0, tz: 1, lx: 1, lz: 0, slope: 0, kappa: 0, bank: 0 };
}
const sq = (v: number) => v * v;

function periodicInterp(keys: [number, number][], t: number) {
  const n = keys.length;
  for (let i = 0; i < n; i++) {
    const a = keys[i], b = keys[(i + 1) % n];
    const t0 = a[0], t1 = i === n - 1 ? b[0] + 1 : b[0];
    const tt = t < keys[0][0] ? t + 1 : t;
    if (tt >= t0 && tt <= t1) { const u = (tt - t0) / (t1 - t0 || 1); return lerp(a[1], b[1], u * u * (3 - 2 * u)); }
  }
  return keys[0][1];
}

/** a road over hills through the given heights: it only turns level where the keys do, so climbs run through (monotone cubic) */
function ridge(keys: [number, number][]): (t: number) => number {
  const n = keys.length, at = (i: number): [number, number] => { const q = mod(i, n); return [keys[q][0] + Math.floor(i / n), keys[q][1]]; };
  const rate = (i: number) => { const a = at(i), b = at(i + 1); return (b[1] - a[1]) / (b[0] - a[0]); };
  const tan = keys.map((_, i) => { const p = rate(i - 1), q = rate(i); return p * q <= 0 ? 0 : (2 * p * q) / (p + q); });
  return (t) => {
    let i = 0; while (i < n - 1 && keys[i + 1][0] <= t) i++;
    if (t < keys[0][0]) i = -1;
    const a = at(i), b = at(i + 1), h = b[0] - a[0], u = (t - a[0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * h * tan[mod(i, n)] + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * h * tan[mod(i + 1, n)];
  };
}

/** In-place gaussian smoothing on a loop; sigma in samples. */
export function gaussLoop(a: Float32Array, sigma: number) {
  const n = a.length, r = Math.ceil(sigma * 3), w: number[] = [];
  let sum = 0;
  for (let k = -r; k <= r; k++) { const v = Math.exp(-(k * k) / (2 * sigma * sigma)); w.push(v); sum += v; }
  const src = a.slice();
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = -r; k <= r; k++) v += w[k + r] * src[(((i + k) % n) + n) % n];
    a[i] = v / sum;
  }
}

function buildCentreLine(def: CircuitDef) {
  const V = def.mirror ? def.verts.map(([x, z, r]) => [-x, z, r] as [number, number, number]) : def.verts, m = V.length;
  type P = [number, number];
  const pts: P[] = [];
  let startMark = 0;
  const cut: { a: P; b: P; c: P; r: number; a0: number; da: number }[] = [];
  const tl: number[] = [];
  for (let i = 0; i < m; i++) {
    const p = V[(i + m - 1) % m], q = V[i], r = V[(i + 1) % m];
    let ux = q[0] - p[0], uz = q[1] - p[1], wx = r[0] - q[0], wz = r[1] - q[1];
    const lu = Math.hypot(ux, uz), lw = Math.hypot(wx, wz);
    ux /= lu; uz /= lu; wx /= lw; wz /= lw;
    const cross = ux * wz - uz * wx, dot = clamp(ux * wx + uz * wz, -1, 1), th = Math.acos(dot), R = q[2];
    const t = R > 0 ? R * Math.tan(th / 2) : 0;
    tl.push(t);
    const a: P = [q[0] - ux * t, q[1] - uz * t], b: P = [q[0] + wx * t, q[1] + wz * t];
    const sgn = Math.sign(cross) || 1;
    const c: P = [a[0] - uz * R * sgn, a[1] + ux * R * sgn];
    cut.push({ a, b, c, r: R, a0: Math.atan2(a[1] - c[1], a[0] - c[0]), da: th * sgn });
  }
  for (let i = 0; i < m; i++) {
    const q = V[i], r = V[(i + 1) % m], len = Math.hypot(r[0] - q[0], r[1] - q[1]);
    if (tl[i] + tl[(i + 1) % m] > len + 0.5)
      throw new Error(`${def.id}: corner radii too large on edge ${i} (${(tl[i] + tl[(i + 1) % m]).toFixed(0)} > ${len.toFixed(0)})`);
  }
  for (let i = 0; i < m; i++) {
    const c = cut[i];
    if (c.r > 0) {
      const cnt = Math.max(2, Math.ceil(Math.abs(c.da) * c.r));
      for (let k = 0; k <= cnt; k++) { const an = c.a0 + (c.da * k) / cnt; pts.push([c.c[0] + Math.cos(an) * c.r, c.c[1] + Math.sin(an) * c.r]); }
    } else pts.push([V[i][0], V[i][1]]);
    const from = c.b, to = cut[(i + 1) % m].a, len = Math.hypot(to[0] - from[0], to[1] - from[1]);
    if (i === def.startEdge) startMark = pts.length;
    const cnt = Math.max(1, Math.round(len));
    for (let k = 1; k < cnt; k++) {
      if (i === def.startEdge && k === Math.round(cnt * def.startFrac)) startMark = pts.length;
      pts.push([lerp(from[0], to[0], k / cnt), lerp(from[1], to[1], k / cnt)]);
    }
  }
  const rot = pts.slice(startMark).concat(pts.slice(0, startMark));
  const resample = (src: P[], step: number) => {
    const N = src.length, cum = [0];
    for (let i = 0; i < N; i++) cum.push(cum[i] + Math.hypot(src[(i + 1) % N][0] - src[i][0], src[(i + 1) % N][1] - src[i][1]));
    const L = cum[N], n = Math.round(L / step), X = new Float32Array(n), Z = new Float32Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = (i / n) * L;
      while (cum[j + 1] < s) j++;
      const u = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), a = src[j % N], b = src[(j + 1) % N];
      X[i] = lerp(a[0], b[0], u); Z[i] = lerp(a[1], b[1], u);
    }
    return { x: X, z: Z, n, length: L };
  };
  const r1 = resample(rot, 1);
  gaussLoop(r1.x, def.smooth ?? 9); gaussLoop(r1.z, def.smooth ?? 9);
  const pts2: P[] = [];
  for (let i = 0; i < r1.n; i++) pts2.push([r1.x[i], r1.z[i]]);
  return resample(pts2, DS);
}

/** the surveyed centre line every 2 m */
function measured(sv: Survey) {
  const X = loopSpline(sv.x), Z = loopSpline(sv.z), n = Math.round(sv.length / DS), x = new Float32Array(n), z = new Float32Array(n);
  for (let i = 0; i < n; i++) { const u = (i / n) * sv.n; x[i] = X(u); z[i] = Z(u); }
  return { x, z, n, length: sv.length };
}

/** curvature (left +) and arc step of the lateral path */
export function pathCurvature(t: Track, path: Float32Array, k: Float32Array, step: Float32Array) {
  const n = t.n;
  const px = new Float32Array(n), pz = new Float32Array(n);
  for (let i = 0; i < n; i++) { px[i] = t.x[i] + t.lx[i] * path[i]; pz[i] = t.z[i] + t.lz[i] * path[i]; }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 2) % n, b = (i + 2) % n, j = (i + 1) % n;
    k[i] = -menger(px[a], pz[a], px[i], pz[i], px[b], pz[b]);
    step[i] = Math.hypot(px[j] - px[i], pz[j] - pz[i]);
  }
  gaussLoop(k, 2);
}
function menger(ax: number, az: number, bx: number, bz: number, cx: number, cz: number) {
  const cr = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const p = Math.hypot(bx - ax, bz - az) * Math.hypot(cx - bx, cz - bz) * Math.hypot(cx - ax, cz - az);
  return p < 1e-9 ? 0 : (2 * cr) / p;
}

/** how far left and right of the centre line the middle of a car may go on the racing line */
export const lineRoom = (t: Track, i: number): [number, number] => [t.hw[i] - 1.15 + Math.min(0.55, t.kerbL[i] * 0.45) + (t.survey ? t.rideL[i] : 0), t.hw[i] - 1.15 + Math.min(0.55, t.kerbR[i] * 0.45) + (t.survey ? t.rideR[i] : 0)];

/** Remi Coulom's K1999 path optimiser. */
function solveRacingLine(t: Track) {
  const n = t.n, off = t.line;
  const X = new Float64Array(n), Z = new Float64Array(n);
  const lim = new Float32Array(n), limR = new Float32Array(n);
  for (let i = 0; i < n; i++) [lim[i], limR[i]] = lineRoom(t, i);
  const upd = (i: number) => { X[i] = t.x[i] + t.lx[i] * off[i]; Z[i] = t.z[i] + t.lz[i] * off[i]; };
  for (let i = 0; i < n; i++) upd(i);
  const rinv = (a: number, i: number, b: number) => -menger(X[a], Z[a], X[i], Z[i], X[b], Z[b]);
  const adjust = (prev: number, i: number, next: number, target: number, security: number) => {
    const old = off[i];
    // put the point on the chord first
    const x1 = X[prev], z1 = Z[prev], x2 = X[next], z2 = Z[next];
    const dx = x2 - x1, dz = z2 - z1;
    const den = t.lx[i] * dz - t.lz[i] * dx;
    if (Math.abs(den) < 1e-6) return;
    let d0 = ((x1 - t.x[i]) * dz - (z1 - t.z[i]) * dx) / den;
    d0 = clamp(d0, -40, 40);
    off[i] = d0; upd(i);
    const r0 = rinv(prev, i, next);
    off[i] = d0 + 0.02; upd(i);
    const dr = (rinv(prev, i, next) - r0) / 0.02;
    if (Math.abs(dr) > 1e-9) {
      let nd = d0 + (target - r0) / dr;
      const hiL = lim[i] - security, loR = -(limR[i] - security);
      nd = clamp(nd, Math.min(loR, hiL), Math.max(loR, hiL));
      off[i] = nd; upd(i);
    } else { off[i] = old; upd(i); }
  };
  let step = 128;
  while (step >= 1) {
    const iters = Math.round(60 * Math.sqrt(step));
    for (let q = 0; q < iters; q++) {
      let prev = (Math.floor((n - step) / step) * step) % n, prevprev = (prev - step + n) % n;
      let next = step, nextnext = step * 2;
      for (let i = 0; i <= n - step; i += step) {
        const r0 = rinv(prevprev, prev, i), r1 = rinv(i, next % n, nextnext % n);
        const lp = Math.hypot(X[i] - X[prev], Z[i] - Z[prev]), ln = Math.hypot(X[i] - X[next % n], Z[i] - Z[next % n]);
        const target = (ln * r0 + lp * r1) / (ln + lp);
        adjust(prev, i, next % n, target, (lp * ln) / (8 * 100) > 1 ? 0.4 : 0);
        prevprev = prev; prev = i; next = nextnext; nextnext = next + step;
        if (nextnext > n - step) nextnext = 0;
        if (next > n - step) next = 0;
      }
    }
    if (step > 1) {
      // interpolate intermediate points with linearly varying curvature
      const half = step;
      for (let i = 0; i < n; i += half) {
        const a = i, b = i + half >= n ? 0 : i + half, pr = (a - half + n) % n, nx = (b + half) % n;
        const r0 = rinv(pr, a, b), r1 = rinv(a, b, nx);
        const end = b === 0 ? n : b;
        for (let k = a + 1; k < end; k++) { const u = (k - a) / (end - a); adjust(a, k, b, lerp(r0, r1, u), 0); }
      }
    }
    step = step >> 1;
  }
  gaussLoop(off, 4);
  for (let i = 0; i < n; i++) off[i] = clamp(off[i], -limR[i], lim[i]);
}
