/** Weather, crowd, race control tones, team radio, interface sounds and the shared reverb. */
import { Rng } from '../../core/math';
import { Biquad, SR, White, buf, decay, edges, level, noise, peakTo, pink, seamless, secs, sinT, softClip, wander, type Sample } from './dsp';

const N = (semi: number) => 293.665 * Math.pow(2, semi / 12); // D4 = 0; the whole game is tuned around D minor

// ───────────── weather
/** steady rain: distant wash + thousands of drops; `inside` = drops hitting helmet and bodywork */
export function rain(inside: boolean): Sample {
  const n = secs(3), f = secs(0.25), ch = [0, 1].map((c) => {
    const x = noise(n + f, 500 + c + (inside ? 10 : 0)), rng = new Rng(510 + c), am = wander(n + f, 5, rng), hp = new Biquad('hp', inside ? 500 : 900, 0.6), lp = new Biquad('lp', inside ? 4200 : 9000, 0.6);
    for (let i = 0; i < x.length; i++) x[i] = lp.run(hp.run(x[i])) * (inside ? 0.16 : 0.3) * (1 + 0.15 * am[i]);
    const y = seamless(x, f), nz = new White(520 + c), drops = inside ? 420 : 900;
    for (let k = 0; k < drops; k++) {
      const at = rng.int(0, n - 1), a = Math.pow(rng.next(), 3) * (inside ? 1.5 : 0.8) + 0.05, fr = inside ? rng.range(420, 2100) : rng.range(1800, 7000), tau = inside ? rng.range(0.002, 0.006) : rng.range(0.0008, 0.0025), len = secs(tau * 5), ph = rng.next();
      for (let i = 0; i < len; i++) { const e = Math.exp(-i / (tau * SR)); y[(at + i) % n] += a * e * (0.7 * sinT((fr * i) / SR + ph) + 0.5 * nz.next() * e); }
    }
    return level(y, 0.14);
  });
  return { name: inside ? 'rainIn' : 'rainOut', rate: SR, data: ch };
}
/** thunder several kilometres away: a few dull cracks smeared into a long roll */
export function thunder(i: number): Sample {
  const rate = 16000, n = secs(6.5, rate), rng = new Rng(540 + i), strokes = Array.from({ length: 7 }, (_, k) => ({ t: k === 0 ? 0.05 : rng.range(0.1, 2.6), a: k === 0 ? 1 : rng.range(0.3, 0.85), d: rng.range(0.25, 0.9) })), am = wander(n, 7, rng, rate);
  const ch = [0, 1].map((c) => {
    const x = pink(n, 550 + i * 4 + c), lp = new Biquad('lp', 210 + 60 * i, 0.6, 0, rate), hp = new Biquad('hp', 28, 0.7, 0, rate), lp2 = new Biquad('lp', 1100, 0.6, 0, rate);
    for (let k = 0; k < n; k++) {
      const t = k / rate; let e = 0, cr = 0;
      for (const s of strokes) { const q = t - s.t - c * 0.012; if (q > 0) { e += s.a * Math.min(1, q / 0.05) * Math.exp(-q / s.d); cr += s.a * Math.exp(-q * 16) * Math.min(1, q / 0.01); } }
      const v = x[k];
      x[k] = hp.run(lp.run(v)) * (e + 0.35 * Math.exp(-t / 2.2) * Math.min(1, t * 2)) * (0.75 + 0.4 * am[k]) * 3 + lp2.run(v) * (cr * 1.1 + e * 0.12);
    }
    return edges(x, 0.01, 1.2, rate);
  });
  return { name: `thunder${i}`, rate, data: peakTo(ch, 0.8) };
}

// ───────────── crowd
/** Grandstand bed: breath noise in vowel bands plus a few dozen sung/shouted voices, wide stereo. */
export function crowd(): Sample {
  const rate = 24000, n = secs(4.5, rate), f = secs(0.5, rate), M = n + f, ch = [new Float32Array(M), new Float32Array(M)], rng = new Rng(560);
  for (let c = 0; c < 2; c++) {
    const src = pink(M, 561 + c);
    for (const [fr, q, g] of [[480, 1, 1.4], [820, 1.2, 1.3], [1250, 1.4, 1], [2500, 1.2, 0.55]] as const) {
      const bp = new Biquad('bp', fr, q, 0, rate), am = wander(M, rng.range(2, 6), rng, rate), am2 = wander(M, 0.6, rng, rate);
      for (let i = 0; i < M; i++) ch[c][i] += bp.run(src[i]) * g * (0.75 + 0.28 * am[i] + 0.25 * am2[i]);
    }
  }
  for (let v = 0; v < 26; v++) {
    const f0 = rng.range(150, 420), len = secs(rng.range(0.5, 1.8), rate), at = rng.int(0, M - len - 1), p = rng.next(), gl = Math.cos((p * Math.PI) / 2), gr = Math.sin((p * Math.PI) / 2), a = rng.range(0.02, 0.055), vib = rng.range(4.5, 6.5), bend = rng.range(-0.12, 0.2), form = rng.range(600, 1100); let ph = rng.next();
    const h1 = Math.max(1, Math.round(form / f0)), h2 = Math.max(h1 + 1, Math.round((form * 1.9) / f0));
    for (let i = 0; i < len; i++) {
      const u = i / len, t = i / rate; ph += (f0 * (1 + bend * u + 0.012 * sinT(vib * t))) / rate;
      const s = (0.5 * sinT(ph) + sinT(ph * h1) + 0.45 * sinT(ph * h2)) * a * Math.sin(Math.PI * u);
      ch[0][at + i] += s * gl; ch[1][at + i] += s * gr;
    }
  }
  return { name: 'crowd', rate, data: ch.map((c) => level(seamless(c, f), 0.15)) };
}

// ───────────── race control
/** one of the five red lights: relay click, warm short tone, small room */
export function lightBeep(): Sample {
  const x = buf(0.42), nz = new White(580), b = new Biquad('bp', 2400, 1.5), f = N(0);
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, e = Math.min(1, t / 0.004) * (t < 0.13 ? 1 : Math.exp(-(t - 0.13) * 22));
    x[i] = b.run(nz.next()) * 1.4 * Math.exp(-t * 420) + 0.5 * sinT(110 * t * (1 + 0.6 * Math.exp(-t * 90))) * Math.exp(-t * 42) + e * (0.36 * sinT(f * 2 * t) + 0.12 * sinT(f * 4 * t) * Math.exp(-t * 12) + 0.14 * sinT(f * t) + 0.05 * sinT(f * 6 * t) * Math.exp(-t * 25));
  }
  return { name: 'light', rate: SR, data: peakTo([edges(x, 0.0004, 0.05)], 0.7) };
}
/** all lights out: the drop. Sub hit, metallic front, long tail */
export function lightsOutHit(): Sample {
  const ch = [0, 1].map((c) => {
    const x = buf(2), nz = new White(590 + c), lp = new Biquad('lp', 1800, 0.6), hp = new Biquad('hp', 2500, 0.6);
    for (let i = 0; i < x.length; i++) {
      const t = i / SR, w = nz.next();
      let y = 0.62 * sinT(50 * t + 4.6 * (1 - Math.exp(-t * 30))) * Math.exp(-t * 3.4) + lp.run(w) * 1.7 * Math.exp(-t * 8) + hp.run(w) * 0.45 * Math.exp(-t * 22);
      for (let k = 0; k < 4; k++) y += (0.26 / (1 + k * 0.35)) * sinT(N([0, 7, 12, 19][k]) * (1 + (c ? 0.0016 : -0.0016)) * t) * Math.exp(-t * (3 + k)) * Math.min(1, t / 0.01);
      x[i] = softClip(y * 1.3);
    }
    return edges(x, 0.0004, 0.3);
  });
  return { name: 'lightsOut', rate: SR, data: peakTo(ch, 0.85) };
}
/** team-radio key-up / key-down: narrow-band squelch with the characteristic double tone */
export function radio(open: boolean): Sample {
  const x = buf(open ? 0.3 : 0.24), nz = new White(600 + +open), bp = new Biquad('bp', 1700, 0.9), hp = new Biquad('hp', 550, 0.7), lp = new Biquad('lp', 3200, 0.7), f = open ? [1174.66, 1567.98] : [1174.66, 880];
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, k = t < 0.07 ? 0 : 1, q = t - k * 0.07, tone = t < 0.15 ? sinT(f[k] * t) * Math.min(1, q / 0.003) * Math.min(1, (k ? 0.15 - t : 0.07 - t) / 0.006) : 0;
    const st = open ? Math.exp(-t * 9) : Math.exp(-Math.max(0, t - 0.1) * 26);
    x[i] = lp.run(hp.run(softClip((tone * 0.5 + bp.run(nz.next()) * 0.75 * st) * 1.8)));
  }
  return { name: open ? 'radioOn' : 'radioOff', rate: SR, data: peakTo([edges(x, 0.001, 0.04)], 0.6) };
}
/** bell-like race-control notes */
function chime(name: string, notes: number[], gap: number, len: number, muted: boolean): Sample {
  const x = buf(len);
  notes.forEach((s, k) => {
    const f = N(s), at = secs(k * gap);
    for (let i = at; i < x.length; i++) { const t = (i - at) / SR, d = muted ? 11 : 5.5; x[i] += Math.min(1, t / 0.003) * (0.5 * sinT(f * t) * Math.exp(-t * d) + 0.2 * sinT(f * 2.003 * t) * Math.exp(-t * d * 1.6) + (muted ? 0 : 0.1) * sinT(f * 3.98 * t) * Math.exp(-t * d * 3) + 0.25 * sinT(f * 0.5 * t) * Math.exp(-t * d * 1.4)); }
  });
  return { name, rate: SR, data: peakTo([edges(x, 0.0005, 0.08)], 0.7) };
}
export const chimeGood = () => chime('good', [12, 19], 0.085, 0.8, false);
export const chimeWarn = () => chime('warn', [3, -4], 0.12, 0.6, true);
export const chimeInfo = () => chime('info', [12], 0, 0.5, false);
export const chimePurple = () => chime('purple', [12, 15, 22], 0.07, 1, false);

// ───────────── interface: one family = soft wooden body + tiny filtered click + a glassy partial on the D minor scale
interface UiSpec { len: number; hits: { at: number; body: number; click: number; note: number; glass: number; soft?: number }[]; air?: number }
function uiSound(name: string, s: UiSpec): Sample {
  const x = buf(s.len);
  s.hits.forEach((h, k) => {
    const at = secs(h.at), nz = new White(620 + k), bp = new Biquad('bp', 2700, 1.1), f = N(h.note);
    for (let i = at; i < x.length; i++) {
      const t = (i - at) / SR, atk = Math.min(1, t / (h.soft ?? 0.0008));
      x[i] += atk * (h.body * sinT(148 * t * (1 + 0.75 * Math.exp(-t * 130))) * Math.exp(-t * 52) + h.click * bp.run(nz.next()) * 3 * Math.exp(-t * 520) + h.glass * (sinT(f * 2 * t) * Math.exp(-t * 26) + 0.35 * sinT(f * 4.01 * t) * Math.exp(-t * 46) + 0.4 * sinT(f * t) * Math.exp(-t * 20)));
    }
  });
  if (s.air) { const nz = new White(640), bp = new Biquad('bp', 4200, 0.7); for (let i = 0; i < x.length; i++) { const t = i / SR; x[i] += bp.run(nz.next()) * s.air * Math.min(1, t / 0.12) * Math.exp(-t * 5); } }
  return { name, rate: SR, data: [edges(x, 0.0004, 0.03)] };
}
/** air torn past the ear: a band of noise that climbs or falls, optionally with a thump under its peak and glass on top. Moves with a camera or a graphic */
function sweep(name: string, len: number, f0: number, f1: number, rise: number, peak: number, thump = 0, notes: number[] = []): Sample {
  const ch = [0, 1].map((c) => {
    const x = buf(len), nz = new White(660 + c), a = new Biquad('bp', f0, 0.8);
    for (let i = 0; i < x.length; i++) {
      const t = i / SR, k = t / len; if (i % 32 === 0) a.set('bp', f0 * (f1 / f0) ** Math.min(1, k * 1.5), 0.8);
      const env = t < rise ? (t / rise) ** 2 : Math.exp(-(t - rise) * (4.2 / (len - rise))), h = t - rise * 0.7; let y = a.run(nz.next()) * env * 0.9;
      if (thump && h > 0) y += thump * Math.min(1, h / 0.0015) * sinT(62 * h + 26 * (1 - Math.exp(-h * 38)) / 38 * 6) * Math.exp(-h * 13) * 0.95;
      notes.forEach((n, j) => { const q = h - j * 0.05; if (q > 0) y += 0.2 * Math.min(1, q / 0.002) * (sinT(N(n) * 2 * q) * Math.exp(-q * 16) + 0.4 * sinT(N(n) * 4.01 * q) * Math.exp(-q * 30)); });
      x[i] = softClip(y);
    }
    return edges(x, 0.0006, 0.05);
  });
  return { name, rate: SR, data: peakTo(ch, peak) };
}
/** a heavy piece of metal set down hard: the blow, then the ring of a thick plate. Partials of a disc, not of a string */
function strike(): Sample {
  const parts = [[1, 0.5, 2.6], [1.594, 0.42, 3.2], [2.136, 0.36, 3.6], [2.653, 0.3, 4.4], [3.155, 0.26, 5.2], [4.06, 0.2, 7], [5.41, 0.16, 9.5], [7.13, 0.12, 14]], ch = [0, 1].map((c) => {
    const x = buf(1.7), nz = new White(680 + c), bp = new Biquad('bp', 3400, 0.8);
    for (let i = 0; i < x.length; i++) {
      const t = i / SR; let y = 1.15 * sinT(46 * t + 2.6 * (1 - Math.exp(-t * 34))) * Math.exp(-t * 11) + bp.run(nz.next()) * 1.9 * Math.exp(-t * 120);
      for (const [r, a, d] of parts) y += a * 0.42 * sinT(523 * r * (1 + (c ? 0.0011 : -0.0011)) * t) * Math.exp(-t * d) * Math.min(1, t / 0.0007);
      x[i] = softClip(y * 1.25);
    }
    return edges(x, 0.0003, 0.3);
  });
  return { name: 'ui:medal', rate: SR, data: peakTo(ch, 0.88) };
}
/** a coin landing on coins */
function coin(): Sample {
  const x = buf(0.16); [0, 0.021].forEach((at, k) => { const s = secs(at); for (let i = s; i < x.length; i++) { const t = (i - s) / SR; x[i] += Math.min(1, t / 0.0005) * (0.5 * sinT(2960 * (1 + k * 0.12) * t) * Math.exp(-t * 46) + 0.34 * sinT(4710 * (1 + k * 0.12) * t) * Math.exp(-t * 60) + 0.2 * sinT(7350 * t) * Math.exp(-t * 90)); } });
  return { name: 'ui:coin', rate: SR, data: [edges(peakTo([x], 0.3)[0], 0.0003, 0.03)] };
}
/** peaks set one by one so the whole family sits at one perceived loudness, 'move' clearly the smallest */
export function uiSounds(): Sample[] {
  const set: [string, number, UiSpec][] = [
    ['ui:move', 0.42, { len: 0.09, hits: [{ at: 0, body: 0.3, click: 0.55, note: 12, glass: 0.1 }] }],
    ['ui:select', 0.6, { len: 0.34, hits: [{ at: 0, body: 0.8, click: 0.5, note: 12, glass: 0.16 }, { at: 0.055, body: 0, click: 0.12, note: 19, glass: 0.26, soft: 0.002 }] }],
    ['ui:back', 0.5, { len: 0.26, hits: [{ at: 0, body: 0.7, click: 0.4, note: 7, glass: 0.16 }, { at: 0.05, body: 0.12, click: 0.05, note: 0, glass: 0.2, soft: 0.002 }] }],
    ['ui:count', 0.2, { len: 0.05, hits: [{ at: 0, body: 0.1, click: 0.6, note: 19, glass: 0.08 }] }],
    ['ui:toggle', 0.42, { len: 0.16, hits: [{ at: 0, body: 0.35, click: 0.6, note: 15, glass: 0.06 }, { at: 0.038, body: 0.3, click: 0.4, note: 19, glass: 0.14 }] }],
    ['ui:error', 0.55, { len: 0.34, hits: [{ at: 0, body: 0.9, click: 0.15, note: -9, glass: 0.24, soft: 0.002 }, { at: 0.1, body: 0.9, click: 0.15, note: -10, glass: 0.26, soft: 0.002 }] }],
    ['ui:start', 0.8, { len: 1.3, air: 0.22, hits: [{ at: 0, body: 1.3, click: 0.5, note: 0, glass: 0.24 }, { at: 0.07, body: 0.4, click: 0.1, note: 7, glass: 0.24, soft: 0.003 }, { at: 0.14, body: 0.2, click: 0.1, note: 12, glass: 0.26, soft: 0.003 }, { at: 0.21, body: 0, click: 0.05, note: 19, glass: 0.24, soft: 0.004 }] }],
  ];
  const out = set.map(([name, pk, spec]) => { const s = uiSound(name, spec); peakTo(s.data, pk); return s; });
  out.push(sweep('ui:sweep', 0.36, 700, 3000, 0.12, 0.26), sweep('ui:slam', 0.42, 2600, 500, 0.02, 0.8, 1), sweep('ui:gain', 0.5, 700, 4200, 0.09, 0.62, 0.75, [7, 14]), sweep('ui:loss', 0.42, 1500, 420, 0.02, 0.5, 0.6, [3]), strike(), coin());
  return out;
}

/** Stereo impulse response of an open-air circuit: hard early slaps from walls and stands, short diffuse tail */
export function openAirIr(): Sample {
  const n = secs(0.85), rng = new Rng(660), ch = [0, 1].map((c) => {
    const x = new Float32Array(n), nz = new White(661 + c), lp = new Biquad('lp', 3600, 0.6);
    for (let i = 0; i < n; i++) { const t = i / SR; x[i] = lp.run(nz.next()) * 0.35 * Math.min(1, t / 0.03) * Math.exp(-t * 8.5); }
    for (let k = 0; k < 9; k++) { const at = secs(rng.range(0.011, 0.12)), a = rng.range(0.5, 1) * Math.exp(-at / SR / 0.07) * (k % 2 ? 1 : -1); for (let i = 0; i < 40; i++) x[at + i] += a * nz.next() * decay(i, 0.0003) * 1.4; }
    return edges(x, 0.0005, 0.1);
  });
  return { name: 'ir', rate: SR, data: ch };
}
