/**
 * Offline model of the FLASH ONE power unit: a 1.6 litre 90° V6 with one turbocharger.
 * Exhaust blow-down pulses per cylinder → two primary pipes (one per bank) → turbine → tail pipe → open-air radiation,
 * plus turbulence noise that is gated by the pulses, an intake path and gear-train orders. Everything is locked to the crank,
 * so a loop holds a whole number of engine cycles and repeats without a seam.
 */
import { Rng } from '../../core/math';
import { Biquad, SR, White, level, rms, scale, sinT, type Sample } from './dsp';

/** Crank speeds the loops are "recorded" at. Neighbours are cross-faded by the player. */
export const ENGINE_RPM = [4200, 5700, 7400, 9000, 10500, 12200];
/** how far the second bank fires from an even 120° split: a slightly odd-fire V6 growls at 1.5 order */
const ODD = 20;
const ANGLES = [0, 120 + ODD, 240, 360 + ODD, 480, 600 + ODD];
/** fixed small differences between the six cylinders */
const CYL_GAIN = [1.0, 0.93, 1.06, 0.96, 1.03, 0.9];
const CYL_DEG = [0, 0.8, -0.6, -0.9, 0.5, 0.3];

const TAB_DEG = 300, TAB_RES = 4;
/** blow-down pressure against crank degrees: steep front, two-stage decay, suction wave */
function pulseTable(rise: number, fast: number, slow: number, dip: number): Float32Array {
  const n = TAB_DEG * TAB_RES + 2, t = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = i / TAB_RES;
    let v = d < rise ? 0.5 - 0.5 * Math.cos((Math.PI * d) / rise) : 0.7 * Math.exp(-(d - rise) / fast) + 0.3 * Math.exp(-(d - rise) / slow);
    if (d > 95 && d < 235) v -= dip * Math.sin((Math.PI * (d - 95)) / 140);
    if (d > TAB_DEG - 50) v *= (TAB_DEG - d) / 50;
    t[i] = v;
  }
  return t;
}

/** pressure wave bouncing in a pipe with an open end; hot gas, lossy reflections */
class Pipe {
  private d: Float32Array; private p = 0; private lp = 0;
  constructor(delay: number, private refl: number, private damp: number) { this.d = new Float32Array(Math.max(2, Math.round(delay))); }
  run(x: number): number {
    const o = this.d[this.p];
    this.lp += (o - this.lp) * this.damp;
    const y = x - this.refl * this.lp;
    this.d[this.p] = y;
    if (++this.p >= this.d.length) this.p = 0;
    return y;
  }
}

export interface LoopSpec { rpm: number; load: number; seconds: number; seed: number }

export function engineLoop(spec: LoopSpec): { x: Float32Array; rpm: number } {
  const { load } = spec, rng = new Rng(spec.seed), white = new White(spec.seed * 7 + 3);
  const cycles = Math.max(4, Math.round((spec.seconds * spec.rpm) / 120));
  const n = Math.round((cycles * 120 * SR) / spec.rpm), rpm = (cycles * 120 * SR) / n;
  const cl = n / cycles; // samples per 720°
  const hi = Math.min(1, Math.max(0, (rpm - 4200) / 8000));

  // ── excitation written around the loop
  const exA = new Float32Array(n), exB = new Float32Array(n), env = new Float32Array(n);
  // the shock front is a matter of time more than of crank angle
  const rise = 3.2 + 3.6 * hi + (1 - load) * 6;
  const press = pulseTable(rise, 20 + 6 * load, 80, 0.2 + 0.1 * load), gate = pulseTable(4, 22 + 16 * load, 90, 0);
  const jitA = load > 0.5 ? 0.055 : 0.2, jitT = load > 0.5 ? 0.5 : 1.3;
  const degPer = 720 / cl;
  let drift = 0;
  for (let c = 0; c < cycles; c++) {
    drift = drift * 0.7 + rng.gauss() * jitA * 0.35;
    for (let k = 0; k < 6; k++) {
      let a = CYL_GAIN[k] * (1 + drift * Math.sin((c / cycles) * Math.PI) + rng.gauss() * jitA);
      // off the throttle some cylinders barely fire, a few light up late in the pipe
      if (load < 0.5) { const q = rng.next(); if (q < 0.1) a *= 0.35; else if (q > 0.93) a *= 1.7; }
      const p0 = ((c * 720 + ANGLES[k] + CYL_DEG[k] + rng.gauss() * jitT) / 720) * cl;
      const dst = k % 2 === 0 ? exA : exB, i0 = Math.ceil(p0), i1 = Math.floor(p0 + TAB_DEG / degPer), ga = a * (0.8 + 0.4 * rng.next());
      for (let i = i0; i <= i1; i++) {
        const d = (i - p0) * degPer * TAB_RES, j = d | 0, f = d - j, w = ((i % n) + n) % n;
        if (j + 1 >= press.length) break;
        dst[w] += a * (press[j] + (press[j + 1] - press[j]) * f);
        env[w] += ga * (gate[j] + (gate[j + 1] - gate[j]) * f);
      }
    }
  }
  const wn = new Float32Array(n);
  for (let i = 0; i < n; i++) wn[i] = white.next();

  // ── acoustics (fixed in Hz: this is what makes the engine climb through its own resonances)
  const primA = new Pipe(SR * 0.00152, 0.4 + 0.12 * (1 - load), 0.62), primB = new Pipe(SR * 0.00131, 0.4 + 0.12 * (1 - load), 0.62);
  const tail = new Pipe(SR * 0.00315, 0.34, 0.45);
  const n1 = new Biquad('bp', 1700 + 900 * load, 0.6), n2 = new Biquad('bp', 5200, 0.7);
  const in1 = new Biquad('bp', 430, 3.2), in2 = new Biquad('bp', 1080, 4), in3 = new Biquad('bp', 2350, 3);
  const f1 = new Biquad('peak', 760, 1.1, 4 * load + 1), f2 = new Biquad('peak', 2900, 0.8, 5 * load - 2), f3 = new Biquad('high', 7600, 0.7, load > 0.5 ? -2 : -8);
  const body = new Biquad('peak', 260, 0.6, 4.5), hp = new Biquad('hp', 46, 0.7);
  const drive = 0.5 + 1.25 * load, air = 0.03 + 0.1 * load, whoosh = 0.012 + 0.014 * load + 0.008 * hi;
  // gear train and valve gear: high engine orders, faint, crank locked
  const o1 = (23.5 * cycles) / n, o2 = (35 * cycles) / n, o3 = (47.5 * cycles) / n; // cycles are 2 revs → x2 below
  const mech = 0.012 + 0.012 * hi;

  const x = new Float32Array(n), pre = Math.min(n, 5000);
  let rad = 0, prev = 0, ac = 0;
  for (let i = -pre; i < n; i++) {
    const w = i < 0 ? i + n : i, nz = wn[w];
    const a = primA.run(exA[w]), b = primB.run(exB[w]);
    let s = a + b * 0.94;
    ac += (s - ac) * 0.0025; s -= ac; // the flow's steady part is inaudible but would bias the clipping
    const turb = (n1.run(nz) * 1.5 + n2.run(nz) * 0.9) * (whoosh + air * env[w]);
    s = (s + turb) * drive;
    s = s / (1 + Math.abs(s) * 0.55); // turbine throat + limiter-like flow choking
    const t = tail.run(s);
    // open pipe radiates highs better than lows
    rad += (t - rad) * 0.09;
    const out = 0.55 * rad + 1.15 * (t - rad) + 0.35 * (t - prev);
    prev = t;
    const ex = exA[w] + exB[w];
    const intake = (in1.run(ex) * 0.55 + in2.run(ex) * 0.5 + in3.run(ex + nz * 0.3 * env[w]) * 0.3) * (0.18 + 0.5 * load);
    const m = mech * (sinT(o1 * 2 * (i + pre)) + 0.7 * sinT(o2 * 2 * (i + pre)) + 0.5 * sinT(o3 * 2 * (i + pre))) * (0.7 + 0.5 * env[w]);
    const y = hp.run(body.run(f3.run(f2.run(f1.run(out + intake + m)))));
    if (i >= 0) x[i] = y;
  }
  return { x, rpm };
}

/** loudness of a loop: a real engine gets louder with revs and with load */
export function loopLevel(rpm: number, load: number): number {
  const k = Math.min(1, Math.max(0, (rpm - 4200) / 8000));
  return (0.125 + 0.085 * k) * (load > 0.5 ? 1 : 0.42 + 0.06 * k);
}

/** One rpm point: channel 0 = full load, channel 1 = overrun, same length and phase so they never drift apart. */
export function enginePoint(i: number): Sample {
  const rpm = ENGINE_RPM[i], sec = 1.05 + 0.13 * i;
  const on = engineLoop({ rpm, load: 1, seconds: sec, seed: 101 + i * 17 }), off = engineLoop({ rpm, load: 0, seconds: sec, seed: 577 + i * 23 });
  level(on.x, loopLevel(rpm, 1)); level(off.x, loopLevel(rpm, 0));
  return { name: `eng${i}`, rate: SR, data: [on.x, off.x], rpm: on.rpm };
}

/** Many cars at once, far away: detuned copies of one loop smeared together. Used for the pack nobody hears individually. */
export function packBed(point: Sample): Sample {
  const n = SR * 2, y = [new Float32Array(n), new Float32Array(n)], src = point.data[0], m = src.length, rng = new Rng(4242);
  for (let v = 0; v < 9; v++) {
    // whole number of source loops in the bed keeps the seam closed
    const turns = Math.max(1, Math.round((n * rng.range(0.8, 1.16)) / m)), step = (turns * m) / n, off = rng.next() * m, p = rng.next(), am = rng.range(0, 1);
    const gl = Math.cos((p * Math.PI) / 2), gr = Math.sin((p * Math.PI) / 2), wob = 1 + rng.int(0, 2);
    let pos = off;
    for (let i = 0; i < n; i++) {
      const j = pos | 0, f = pos - j, s = (src[j] + (src[j + 1 < m ? j + 1 : 0] - src[j]) * f) * (0.7 + 0.3 * sinT(am + (wob * i) / n));
      y[0][i] += s * gl; y[1][i] += s * gr;
      pos += step; if (pos >= m) pos -= m;
    }
  }
  for (const c of y) { new Biquad('lp', 2600, 0.6).applyLoop(c); new Biquad('low', 160, 0.7, 4).applyLoop(c); }
  const r = (rms(y[0]) + rms(y[1])) / 2;
  for (const c of y) scale(c, 0.16 / r);
  return { name: 'pack', rate: SR, data: y, rpm: point.rpm };
}
