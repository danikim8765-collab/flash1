import { CAR, G } from '../spec';
import { clamp, lerp } from '../../core/math';
import { gaussLoop, pathCurvature, type Track } from '../../track/track';

/** professionals count on more of the grip a dip gives than the speeds the player is shown do */
const lean = (rise: number) => (rise > 0 ? rise * 2 : rise);

/**
 * What every computer driver knows about a circuit before the race starts: three ways round it
 * and how fast each of them can be driven for any amount of grip.
 *
 *  - IDEAL: the normal racing line (track.line)
 *  - LEFT / RIGHT: the quickest way round while keeping to one half of the road. Two cars on
 *    LEFT and RIGHT can run side by side through every corner without touching.
 *
 * A driver's path is a blend of these (`w`: -1 = RIGHT … 0 = IDEAL … +1 = LEFT). Everything is computed
 * once per track and shared by all cars, so nothing is allocated or solved during the race.
 */
export class RaceLines {
  readonly n: number;
  readonly left: Float32Array;
  readonly right: Float32Array;
  /** curvature of [ideal, left, right] */
  readonly k: [Float32Array, Float32Array, Float32Array];
  /** speed tables [ideal, left, right][grip level * n + i] */
  readonly v: [Float32Array, Float32Array, Float32Array];
  /** largest usable |d| of a car's centre on each side */
  readonly edgeL: Float32Array;
  readonly edgeR: Float32Array;
  /** metres from each sample to the start of the next braking zone, and which zone that is */
  readonly toBrake: Float32Array;
  readonly zone: Int16Array;
  /** for each braking zone: corner direction (+1 left), index of the braking point, of the turn-in and of the apex */
  readonly zones: { dir: 1 | -1; brake: number; apexS: number; brakeS: number; vIn: number; vOut: number; corner: number }[] = [];

  constructor(readonly track: Track) {
    const n = (this.n = track.n), f = () => new Float32Array(n);
    this.edgeL = f(); this.edgeR = f();
    const loL = f(), hiL = f(), loR = f(), hiR = f();
    for (let i = 0; i < n; i++) {
      const a = (this.edgeL[i] = track.hw[i] - 1.12 + Math.min(0.5, track.kerbL[i] * 0.4) + (track.survey ? track.rideL[i] : 0));
      const b = (this.edgeR[i] = track.hw[i] - 1.12 + Math.min(0.5, track.kerbR[i] * 0.4) + (track.survey ? track.rideR[i] : 0));
      loL[i] = HALF_GAP; hiL[i] = a; loR[i] = -b; hiR[i] = -HALF_GAP;
    }
    this.left = solveLane(track, loL, hiL);
    this.right = solveLane(track, loR, hiR);
    const paths = [track.line, this.left, this.right] as const;
    this.k = [f(), f(), f()];
    const mk = () => new Float32Array(n * GRIPS);
    this.v = [mk(), mk(), mk()];
    const step = f();
    for (let q = 0; q < 3; q++) {
      pathCurvature(track, paths[q], this.k[q], step);
      for (let g = 0; g < GRIPS; g++) solveSpeed(track, this.k[q], step, gripAt(g), this.v[q].subarray(g * n, (g + 1) * n));
    }
    // braking zones with the side of the road that is the inside at turn-in
    this.toBrake = f(); this.zone = new Int16Array(n);
    for (const z of track.brakeZones) {
      const c = track.corners[z.corner];
      this.zones.push({ dir: c.dir, brake: track.idx(z.s), brakeS: z.s, apexS: c.apex, vIn: z.vIn, vOut: z.vOut, corner: z.corner });
    }
    if (this.zones.length) {
      let next = this.zones.length - 1;
      for (let q = 2 * n - 1; q >= 0; q--) {
        const i = q % n;
        for (let j = 0; j < this.zones.length; j++) if (this.zones[j].brake === i) next = j;
        if (q < n) {
          let d = this.zones[next].brakeS - i * track.ds;
          if (d < -1e-3) d += track.length;
          this.toBrake[i] = d; this.zone[i] = next;
        }
      }
    }
  }

  /** lateral position of the blended path at sample i */
  d(i: number, w: number): number {
    const c = this.track.line[i];
    if (w > 0) return c + (this.left[i] - c) * w;
    return c + (this.right[i] - c) * -w;
  }
  /** curvature of the blended path at sample i, + = left */
  curv(i: number, w: number): number {
    const a = this.k[0][i];
    return w > 0 ? a + (this.k[1][i] - a) * w : a + (this.k[2][i] - a) * -w;
  }
  /** target speed of the blended path at sample i for a grip factor (1 = fresh medium, dry) */
  speed(i: number, w: number, grip: number): number {
    let x = (grip - G0) / GSTEP;
    x = x < 0 ? 0 : x > GRIPS - 1.001 ? GRIPS - 1.001 : x;
    const g = x | 0, t = x - g, a = g * this.n + i, b = a + this.n;
    const T = this.v[0], v0 = T[a] + (T[b] - T[a]) * t;
    const aw = w < 0 ? -w : w;
    if (aw < 0.02) return v0;
    const S = this.v[w > 0 ? 1 : 2], v1 = S[a] + (S[b] - S[a]) * t;
    if (aw >= 1) return v1;
    // corner speed goes with 1/sqrt(curvature) and curvature blends linearly
    const p = 1 / (v0 * v0), q = 1 / (v1 * v1);
    return 1 / Math.sqrt(p + (q - p) * aw);
  }
}

/** half the distance between the centres of two cars running side by side on LEFT and RIGHT */
const HALF_GAP = 1.36;
const GRIPS = 10, G0 = 0.3, GSTEP = 0.09;
const gripAt = (g: number) => G0 + g * GSTEP;

const cache = new WeakMap<Track, RaceLines>();
export function raceLines(track: Track): RaceLines {
  let l = cache.get(track);
  if (!l) cache.set(track, (l = new RaceLines(track)));
  return l;
}

/** same model as Track.speedProfile, but reusing buffers and with a safety margin on long braking */
function solveSpeed(t: Track, k: Float32Array, step: Float32Array, grip: number, v: Float32Array) {
  const n = t.n, m = CAR.mass, mu = CAR.mu * grip * 0.97, kd = CAR.kDown;
  const vTop = Math.cbrt((CAR.power * 1.35) / CAR.kDrag);
  for (let i = 0; i < n; i++) {
    const ak = Math.abs(k[i]), bank = t.bank[i] * Math.sign(k[i] || 1);
    const num = mu * G + G * Math.sin(bank), den = ak - (mu * kd) / m - mu * lean(t.trust[i]);
    const vv = den <= 1e-5 ? vTop * vTop : num / den;
    v[i] = Math.min(vTop, Math.sqrt(Math.max(vv, 25)));
  }
  for (let q = 2 * n - 1; q >= 0; q--) {
    const i = q % n, j = (i + 1) % n, vj = v[j], cap = Math.max(0, mu * (G + (kd * vj * vj) / m + vj * vj * lean(t.trust[j]))), lat = vj * vj * Math.abs(k[j]);
    const lon = Math.sqrt(Math.max(0, cap * cap - lat * lat)) * 0.92;
    const dec = Math.min(lon, CAR.maxBrakeDecel) + (CAR.kDrag * vj * vj) / m + G * t.slope[j];
    v[i] = Math.min(v[i], Math.sqrt(vj * vj + 2 * Math.max(dec, 2) * step[i]));
  }
}

/** Minimum-curvature path between two lateral limits (K1999, coarse to fine). */
function solveLane(t: Track, lo: Float32Array, hi: Float32Array): Float32Array {
  const n = t.n, off = new Float32Array(n), X = new Float64Array(n), Z = new Float64Array(n);
  const upd = (i: number) => { X[i] = t.x[i] + t.lx[i] * off[i]; Z[i] = t.z[i] + t.lz[i] * off[i]; };
  for (let i = 0; i < n; i++) { off[i] = (lo[i] + hi[i]) / 2; upd(i); }
  const rinv = (a: number, i: number, b: number) => {
    const bx = X[i] - X[a], bz = Z[i] - Z[a], cx = X[b] - X[a], cz = Z[b] - Z[a], ex = X[b] - X[i], ez = Z[b] - Z[i];
    const p = Math.sqrt((bx * bx + bz * bz) * (cx * cx + cz * cz) * (ex * ex + ez * ez));
    return p < 1e-9 ? 0 : (-2 * (bx * cz - bz * cx)) / p;
  };
  const adjust = (prev: number, i: number, next: number, target: number) => {
    const old = off[i], x1 = X[prev], z1 = Z[prev], dx = X[next] - x1, dz = Z[next] - z1;
    const den = t.lx[i] * dz - t.lz[i] * dx;
    if (Math.abs(den) < 1e-6) return;
    const d0 = clamp(((x1 - t.x[i]) * dz - (z1 - t.z[i]) * dx) / den, -40, 40);
    off[i] = d0; upd(i);
    const r0 = rinv(prev, i, next);
    off[i] = d0 + 0.02; upd(i);
    const dr = (rinv(prev, i, next) - r0) / 0.02;
    off[i] = Math.abs(dr) > 1e-9 ? clamp(d0 + (target - r0) / dr, lo[i], hi[i]) : old;
    upd(i);
  };
  for (let step = 64; step >= 1; step >>= 1) {
    const iters = step === 1 ? 24 : Math.round(34 * Math.sqrt(step));
    const last = Math.floor((n - step) / step) * step;
    for (let q = 0; q < iters; q++) {
      let prev = last, pp = last - step, next = step, nn = step * 2;
      for (let i = 0; i <= last; i += step) {
        const r0 = rinv(pp, prev, i), r1 = rinv(i, next, nn);
        const lp = Math.hypot(X[i] - X[prev], Z[i] - Z[prev]), ln = Math.hypot(X[i] - X[next], Z[i] - Z[next]);
        adjust(prev, i, next, (ln * r0 + lp * r1) / (ln + lp));
        pp = prev; prev = i; next = nn; nn = next + step;
        if (nn > last) nn = 0;
        if (next > last) next = 0;
      }
    }
    if (step > 1) for (let i = 0; i <= last; i += step) {
      const b = i + step > last ? 0 : i + step, pr = i === 0 ? last : i - step, nx = b + step > last ? 0 : b + step;
      const r0 = rinv(pr, i, b), r1 = rinv(i, b, nx), end = b === 0 ? n : b;
      for (let k = i + 1; k < end; k++) adjust(i, k, b, lerp(r0, r1, (k - i) / (end - i)));
    }
  }
  gaussLoop(off, 4);
  for (let i = 0; i < n; i++) off[i] = clamp(off[i], lo[i], hi[i]);
  return off;
}
