/** Small offline DSP toolkit used to synthesise every sound of the game. Pure maths: runs in a worker, on the main thread or in node. */
import { Rng } from '../../core/math';

/** sample rate of (nearly) all generated buffers; the context resamples if the hardware differs */
export const SR = 48000;

/** One finished buffer: 1 or 2 channels plus the numbers the player needs. */
export interface Sample {
  name: string;
  rate: number;
  data: Float32Array[];
  /** engine loops: exact crank speed the loop was recorded at */
  rpm?: number;
}

// ───────────── tables
const SIN_N = 4096;
const SIN = new Float32Array(SIN_N + 1);
for (let i = 0; i <= SIN_N; i++) SIN[i] = Math.sin((i / SIN_N) * Math.PI * 2);
/** fast sine of a phase measured in turns; ph must be >= 0 */
export function sinT(ph: number): number {
  const x = (ph - Math.floor(ph)) * SIN_N, i = x | 0;
  return SIN[i] + (SIN[i + 1] - SIN[i]) * (x - i);
}

/** very fast white noise, -1..1 */
export class White {
  private s: number;
  constructor(seed: number) { this.s = (seed * 2654435761) >>> 0 || 1; }
  next(): number {
    let x = this.s;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.s = x >>> 0;
    return (x | 0) / 2147483648;
  }
}

// ───────────── filters
export type FilterKind = 'lp' | 'hp' | 'bp' | 'peak' | 'low' | 'high';
export class Biquad {
  b0 = 1; b1 = 0; b2 = 0; a1 = 0; a2 = 0;
  private z1 = 0; private z2 = 0;
  constructor(kind: FilterKind, f: number, q = 0.707, gainDb = 0, rate = SR) { this.set(kind, f, q, gainDb, rate); }
  set(kind: FilterKind, f: number, q = 0.707, gainDb = 0, rate = SR): this {
    const w = (2 * Math.PI * Math.min(f, rate * 0.48)) / rate, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = Math.pow(10, gainDb / 40);
    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
    if (kind === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (kind === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (kind === 'bp') { b0 = al; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (kind === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else {
      const k = 2 * Math.sqrt(A) * al, sg = kind === 'low' ? 1 : -1;
      b0 = A * (A + 1 - sg * (A - 1) * c + k); b1 = sg * 2 * A * (A - 1 - sg * (A + 1) * c); b2 = A * (A + 1 - sg * (A - 1) * c - k);
      a0 = A + 1 + sg * (A - 1) * c + k; a1 = -sg * 2 * (A - 1 + sg * (A + 1) * c); a2 = A + 1 + sg * (A - 1) * c - k;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  run(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
  /** filter a one-shot in place */
  apply(x: Float32Array): Float32Array {
    for (let i = 0; i < x.length; i++) x[i] = this.run(x[i]);
    return x;
  }
  /** filter a loop in place so that it stays seamless: the tail is played once beforehand to settle the state */
  applyLoop(x: Float32Array, pre = 4096): Float32Array {
    const n = x.length;
    for (let i = Math.max(0, n - pre); i < n; i++) this.run(x[i]);
    return this.apply(x);
  }
}

/** Topology-preserving state variable filter for sweeps. */
export class Svf {
  private a = 0; private b = 0;
  lp = 0; bp = 0; hp = 0;
  run(x: number, f: number, q: number, rate = SR) {
    const g = Math.tan((Math.PI * Math.min(f, rate * 0.45)) / rate), k = 1 / q, a1 = 1 / (1 + g * (g + k));
    const v1 = a1 * (this.a + g * (x - this.b)), v2 = this.b + g * v1;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b;
    this.bp = v1 * k; this.lp = v2; this.hp = x - k * v1 - v2;
  }
}

// ───────────── buffers
export const secs = (s: number, rate = SR) => Math.round(s * rate);
export const buf = (s: number, rate = SR) => new Float32Array(secs(s, rate));

export function noise(n: number, seed: number): Float32Array {
  const w = new White(seed), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = w.next();
  return x;
}
/** -3 dB/octave noise */
export function pink(n: number, seed: number): Float32Array {
  const w = new White(seed), x = new Float32Array(n);
  let a = 0, b = 0, c = 0;
  for (let i = -2000; i < n; i++) {
    const v = w.next();
    a = 0.99765 * a + v * 0.099046; b = 0.963 * b + v * 0.2965164; c = 0.57 * c + v * 1.0526913;
    if (i >= 0) x[i] = (a + b + c + v * 0.1848) * 0.28;
  }
  return x;
}
/** turn a recording of len+fade samples into a seamless loop of len (uncorrelated material → equal power) */
export function seamless(x: Float32Array, fade: number): Float32Array {
  const len = x.length - fade, y = x.slice(0, len);
  for (let i = 0; i < fade; i++) {
    const t = (i + 0.5) / fade;
    y[i] = x[i] * Math.sin((t * Math.PI) / 2) + x[len + i] * Math.cos((t * Math.PI) / 2);
  }
  return y;
}
/** smooth random curve in [-1,1] with roughly `hz` turns per second, periodic over the buffer */
export function wander(n: number, hz: number, rng: Rng, rate = SR): Float32Array {
  const k = Math.max(2, Math.round((n / rate) * hz)), p: number[] = [];
  for (let i = 0; i < k; i++) p.push(rng.next() * 2 - 1);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / n) * k, j = Math.floor(x), t = x - j, s = t * t * (3 - 2 * t);
    y[i] = p[j % k] + (p[(j + 1) % k] - p[j % k]) * s;
  }
  return y;
}
export function rms(x: Float32Array): number { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); }
export function peak(x: Float32Array): number { let m = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } return m; }
export function scale(x: Float32Array, g: number): Float32Array { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
export function mixIn(dst: Float32Array, src: Float32Array, gain = 1, at = 0): Float32Array {
  const n = Math.min(src.length, dst.length - at);
  for (let i = 0; i < n; i++) dst[at + i] += src[i] * gain;
  return dst;
}
/** remove DC, then scale to a loudness with a peak ceiling */
export function level(x: Float32Array, targetRms: number, maxPeak = 0.98): Float32Array {
  let m = 0;
  for (let i = 0; i < x.length; i++) m += x[i];
  m /= x.length;
  for (let i = 0; i < x.length; i++) x[i] -= m;
  const r = rms(x), p = peak(x);
  return scale(x, r > 0 ? Math.min(targetRms / r, maxPeak / p) : 0);
}
/** scale several channels by one common factor so the loudest peak hits p */
export function peakTo(ch: Float32Array[], p: number): Float32Array[] {
  let m = 1e-9;
  for (const c of ch) m = Math.max(m, peak(c));
  for (const c of ch) scale(c, p / m);
  return ch;
}
/** short fades so that a one-shot never starts or ends with a step */
export function edges(x: Float32Array, inS = 0.0004, outS = 0.01, rate = SR): Float32Array {
  const a = Math.max(1, secs(inS, rate)), b = Math.max(1, secs(outS, rate)), n = x.length;
  for (let i = 0; i < a && i < n; i++) x[i] *= i / a;
  for (let i = 0; i < b && i < n; i++) x[n - 1 - i] *= i / b;
  return x;
}
/** exp(-t/tau) helper working on sample indices */
export const decay = (i: number, tau: number, rate = SR) => Math.exp(-i / (tau * rate));
export const softClip = (x: number) => { const a = Math.abs(x); return a < 1.5 ? x - (x * x * x) / 6.75 : x < 0 ? -1 : 1; };
