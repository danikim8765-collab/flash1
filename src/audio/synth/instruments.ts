/** Instruments for the menu / results score and the baked race stings. All pitched samples are recorded at a D. */
import { Rng } from '../../core/math';
import { Biquad, SR, Svf, White, buf, edges, noise, peakTo, secs, seamless, sinT, softClip, type Sample } from './dsp';

/** menu score tempo; the riser lasts exactly one bar of it */
export const BPM = 112;
/** semitones relative to D4 → Hz */
export const hz = (semi: number) => 293.6648 * Math.pow(2, semi / 12);
/** note each instrument sample was recorded at (semitones from D4) */
export const ROOT = { bass: -24, pad: 0, pluck: 0, bell: 12, brass: -12 } as const;

/** band-limited-enough saw: naive ramp with a polynomial patch at the jump */
function saw(ph: number, dt: number): number {
  const p = ph - Math.floor(ph); let v = 2 * p - 1;
  if (p < dt) { const t = p / dt; v -= t + t - t * t - 1; } else if (p > 1 - dt) { const t = (p - 1) / dt; v -= t * t + t + t + 1; }
  return v;
}

export function kick(): Sample {
  const x = buf(0.42), nz = new White(700), b = new Biquad('bp', 3200, 0.8); let ph = 0;
  for (let i = 0; i < x.length; i++) { const t = i / SR; ph += (46 + 150 * Math.exp(-t * 38) + 420 * Math.exp(-t * 260)) / SR; x[i] = softClip((sinT(ph) * Math.exp(-t * 8.5) * Math.min(1, t / 0.0006) + b.run(nz.next()) * 0.9 * Math.exp(-t * 380)) * 1.35); }
  return { name: 'm:kick', rate: SR, data: peakTo([edges(x, 0.0002, 0.06)], 0.9) };
}
export function clap(): Sample {
  const ch = [0, 1].map((c) => {
    const x = buf(0.5), nz = new White(710 + c), b = new Biquad('bp', 1650, 0.9), h = new Biquad('bp', 4200, 0.8);
    for (let i = 0; i < x.length; i++) { const t = i / SR; let e = Math.exp(-t * 13) * 0.35; for (const o of [0, 0.011, 0.021, 0.031]) if (t >= o) e = Math.max(e, Math.exp(-(t - o) * (o > 0.03 ? 34 : 170))); const w = nz.next(); x[i] = (b.run(w) * 1.5 + h.run(w) * 0.7) * e + 0.35 * sinT(188 * t) * Math.exp(-t * 34); }
    return edges(x, 0.0003, 0.1);
  });
  return { name: 'm:clap', rate: SR, data: peakTo(ch, 0.75) };
}
export function hat(open: boolean): Sample {
  const x = buf(open ? 0.32 : 0.07), nz = new White(720), hp = new Biquad('hp', 7200, 0.8), lp = new Biquad('lp', 13500, 0.7), fr = [3217, 4173, 5411, 6203, 7927];
  for (let i = 0; i < x.length; i++) { const t = i / SR; let m = 0; for (const f of fr) m += sinT(f * t) > 0 ? 0.11 : -0.11; x[i] = lp.run(hp.run(nz.next() * 0.7 + m)) * Math.exp(-t * (open ? 11 : 62)); }
  return { name: open ? 'm:hatO' : 'm:hatC', rate: SR, data: peakTo([edges(x, 0.0005, 0.02)], 0.6) };
}
/** big cinematic drum in a hall */
export function boom(): Sample {
  const ch = [0, 1].map((c) => {
    const x = buf(2.2), nz = new White(730 + c), lp = new Biquad('lp', 520, 0.7), rm = new Biquad('lp', 1900, 0.6); let ph = 0;
    for (let i = 0; i < x.length; i++) { const t = i / SR, w = nz.next(); ph += (43 + 58 * Math.exp(-t * 17)) / SR; x[i] = softClip((sinT(ph) * Math.exp(-t * 3.4) + lp.run(w) * 1.3 * Math.exp(-t * 18) + rm.run(w) * 0.16 * Math.exp(-t * 3.2) * Math.min(1, t / 0.02)) * 1.25); }
    return edges(x, 0.0008, 0.4);
  });
  return { name: 'm:boom', rate: SR, data: peakTo(ch, 0.9) };
}
/** analogue-style bass note with its own filter bite; a bus filter shapes it further */
export function bass(): Sample {
  const x = buf(0.62), f = hz(ROOT.bass), sv = new Svf(), dt = f / SR;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, o = saw(f * t, dt) * 0.55 + saw(f * 1.004 * t + 0.3, dt) * 0.45 + 0.6 * sinT(f * t);
    sv.run(o, 180 + 3400 * Math.exp(-t * 15), 1.3);
    x[i] = softClip(sv.lp * 1.1) * Math.min(1, t / 0.002) * Math.exp(-t * 3.2);
  }
  return { name: 'm:bass', rate: SR, data: peakTo([edges(x, 0.0005, 0.12)], 0.85) };
}
/** wide string-like supersaw, seamless loop */
export function pad(): Sample {
  const n = secs(2.4), fd = secs(0.4), f = hz(ROOT.pad), det = [-0.0088, -0.0052, -0.002, 0.0011, 0.0046, 0.0093], rng = new Rng(740);
  const ch = [0, 1].map((c) => {
    const x = new Float32Array(n + fd), lp = new Biquad('lp', 6500, 0.6), hp = new Biquad('hp', 150, 0.7), nz = new White(741 + c), br = new Biquad('bp', 2600, 0.7);
    for (const d of det) { const k = f * (1 + d * (c ? 1 : -1) * 1.1), dt = k / SR; let ph = rng.next(); for (let i = 0; i < x.length; i++) { ph += dt; if (ph >= 1) ph -= 1; x[i] += saw(ph, dt) * 0.17; } }
    for (let i = 0; i < x.length; i++) x[i] = hp.run(lp.run(x[i])) + br.run(nz.next()) * 0.02;
    return seamless(x, fd);
  });
  return { name: 'm:pad', rate: SR, data: peakTo(ch, 0.7) };
}
/** short glassy-wooden arpeggio note */
export function pluck(): Sample {
  const x = buf(0.85), f = hz(ROOT.pluck), sv = new Svf(), dt = f / SR;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, o = saw(f * t, dt) * 0.5 + saw(f * 1.006 * t + 0.4, dt) * 0.4 + 0.35 * sinT(f * 2 * t + 0.3 * sinT(f * 3 * t) * Math.exp(-t * 18));
    sv.run(o, 320 + 4200 * Math.exp(-t * 21) + 500 * Math.exp(-t * 4), 1.6);
    x[i] = sv.lp * Math.min(1, t / 0.0015) * Math.exp(-t * 5.6);
  }
  return { name: 'm:pluck', rate: SR, data: peakTo([edges(x, 0.0004, 0.15)], 0.75) };
}
/** melody voice: soft FM bell with air */
export function bell(): Sample {
  const f = hz(ROOT.bell), ch = [0, 1].map((c) => {
    const x = buf(2.4), dt = c ? 1.0012 : 0.9988;
    for (let i = 0; i < x.length; i++) { const t = i / SR, m = sinT(f * 3.5 * t) * 0.32 * Math.exp(-t * 7); x[i] = Math.min(1, t / 0.006) * (0.7 * sinT(f * dt * t + m + 1) * Math.exp(-t * 2.1) + 0.25 * sinT(f * 2 * dt * t + 0.2) * Math.exp(-t * 3.4) + 0.2 * sinT(f * 0.5 * t) * Math.exp(-t * 1.9)); }
    return edges(x, 0.0005, 0.5);
  });
  return { name: 'm:bell', rate: SR, data: peakTo(ch, 0.7) };
}
/** low brass/synth swell for stings */
export function brass(): Sample {
  const f = hz(ROOT.brass), ch = [0, 1].map((c) => {
    const x = buf(2.6), sv = new Svf(), ds = [-0.006, 0.0015, 0.007].map((d) => f * (1 + (c ? d : -d)));
    for (let i = 0; i < x.length; i++) {
      const t = i / SR; let o = 0; for (const q of ds) o += saw(q * t + 0.21, q / SR) * 0.34;
      sv.run(o + 0.14 * sinT((f / 2) * t), 420 + 5200 * Math.min(1, t / 0.07) * Math.exp(-t * 1.5), 1);
      x[i] = softClip(sv.lp * 1.3) * Math.min(1, t / 0.02) * Math.exp(-Math.max(0, t - 0.5) * 1.9);
    }
    return edges(x, 0.001, 0.6);
  });
  return { name: 'm:brass', rate: SR, data: peakTo(ch, 0.75) };
}
/** noise + tone climbing for one bar at the menu tempo */
export function riser(sec: number): Sample {
  const ch = [0, 1].map((c) => {
    const x = noise(secs(sec), 760 + c), sv = new Svf(); let ph = 0;
    for (let i = 0; i < x.length; i++) { const u = i / x.length; sv.run(x[i], 400 + 6500 * u * u, 2.2); ph += (146.8 * Math.pow(2, u * 1.0) * (c ? 1.003 : 0.997)) / SR; x[i] = (sv.bp * 0.8 + 0.12 * saw(ph, 0.004)) * u * u * (u > 0.985 ? (1 - u) / 0.015 : 1); }
    return x;
  });
  return { name: 'm:riser', rate: SR, data: peakTo(ch, 0.6) };
}

// ───────────── baked stings
interface Note { s: Sample; root: number; note: number; at: number; g: number; pan?: number; len?: number }
function bake(name: string, sec: number, notes: Note[], tail: number, pk: number): Sample {
  const L = buf(sec), R = buf(sec);
  for (const n of notes) {
    const a = n.s.data[0], b = n.s.data[1] ?? a, step = Math.pow(2, (n.note - n.root) / 12), at = secs(n.at), pan = n.pan ?? 0, gl = n.g * Math.min(1, 1 - pan), gr = n.g * Math.min(1, 1 + pan), len = n.len ? secs(n.len) : 1e9;
    let p = 0;
    for (let i = at; i < L.length && i - at < len; i++) { const j = p | 0; if (j + 1 >= a.length) break; const f = p - j, e = n.len && i - at > len - 2400 ? (len - (i - at)) / 2400 : 1; L[i] += (a[j] + (a[j + 1] - a[j]) * f) * gl * e; R[i] += (b[j] + (b[j + 1] - b[j]) * f) * gr * e; p += step; }
  }
  // cheap hall: three cross-fed echoes
  for (const [d, g] of [[0.083, 0.24], [0.137, 0.18], [0.211, 0.13]] as const) { const k = secs(d); for (let i = L.length - 1; i >= k; i--) { L[i] += R[i - k] * g; R[i] += L[i - k] * g; } }
  for (const c of [L, R]) { for (let i = 0; i < c.length; i++) c[i] = softClip(c[i]); edges(c, 0.0005, tail); }
  return { name, rate: SR, data: peakTo([L, R], pk) };
}
export function stings(br: Sample, bl: Sample, bo: Sample): Sample[] {
  const B = (note: number, at: number, g: number, pan = 0, len?: number): Note => ({ s: br, root: ROOT.brass, note, at, g, pan, len });
  const G = (note: number, at: number, g: number, pan = 0): Note => ({ s: bl, root: ROOT.bell, note, at, g, pan });
  const H = (at: number, g: number, note = 0): Note => ({ s: bo, root: 0, note, at, g: g * 0.62 });
  return [
    // last lap: two urgent stabs, open fifth, nothing resolved
    bake('st:final', 2.6, [H(0, 0.8), B(-12, 0, 0.5, -0.2, 0.3), B(-5, 0, 0.4, 0.2, 0.3), B(-12, 0.27, 0.5, -0.2, 0.3), B(-5, 0.27, 0.4, 0.2, 0.3), H(0.54, 1), B(-16, 0.54, 0.5, -0.2), B(-9, 0.54, 0.45, 0.2), B(0, 0.54, 0.35), G(12, 0.54, 0.35, 0.3), G(19, 0.81, 0.35, -0.3)], 0.7, 0.8),
    // win: VI - VII - I in D major
    bake('st:win', 5.2, [H(0, 0.9), B(-16, 0, 0.5, -0.2, 0.62), B(-9, 0, 0.45, 0.2, 0.62), B(0, 0, 0.4, 0, 0.62), G(12, 0, 0.35), H(0.54, 0.7), B(-14, 0.54, 0.5, -0.2, 0.62), B(-7, 0.54, 0.45, 0.2, 0.62), B(2, 0.54, 0.4, 0, 0.62), G(14, 0.54, 0.35, 0.2), H(1.08, 1), B(-12, 1.08, 0.55, -0.25), B(-5, 1.08, 0.5, 0.25), B(4, 1.08, 0.42, 0.1), B(0, 1.08, 0.4, -0.1), G(16, 1.08, 0.4, -0.2), G(19, 1.35, 0.4, 0.2), G(24, 1.62, 0.45), H(2.16, 0.7), B(-12, 2.16, 0.35, -0.2), B(4, 2.16, 0.3, 0.2), G(28, 2.16, 0.3, 0.3), G(24, 2.7, 0.22, -0.3)], 1.6, 0.85),
    // finish: warm, brief, no fanfare
    bake('st:finish', 3.8, [H(0, 0.8), B(-16, 0, 0.45, -0.2, 0.62), B(-9, 0, 0.4, 0.2, 0.62), B(0, 0, 0.35, 0, 0.62), G(12, 0, 0.35), B(-12, 0.54, 0.5, -0.2), B(-5, 0.54, 0.42, 0.2), B(3, 0.54, 0.35), H(0.54, 0.6), G(15, 0.54, 0.35, 0.2), G(19, 0.81, 0.35, -0.2), G(14, 1.62, 0.22, 0.3)], 1.2, 0.8),
  ];
}
