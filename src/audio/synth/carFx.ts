/** Loops and one-shots around the car: whines, wind, tyres, surfaces, gearbox, impacts, pit crew. */
import { Rng } from '../../core/math';
import { Biquad, SR, White, buf, decay, edges, level, mixIn, noise, peakTo, pink, seamless, secs, sinT, softClip, wander, type Sample } from './dsp';

const mono = (name: string, x: Float32Array, rate = SR): Sample => ({ name, rate, data: [x] });

/** Reference frequencies/speeds the loops are recorded at; the mixer turns them into playback rates. */
export const REF = { turbo: 5200, mgu: 900, gear: 1000, kerb: 60, flat: 5, squeal: 1, wind: 1 } as const;

// ───────────── tonal machinery
/** compressor whistle: narrow noisy tone with blade-pass sidebands and breath around it */
export function turbo(): Sample {
  const n = secs(1.6), x = new Float32Array(n), rng = new Rng(31), w1 = wander(n, 7, rng), w2 = wander(n, 19, rng), bp = new Biquad('bp', REF.turbo, 9), bp2 = new Biquad('bp', REF.turbo * 0.5, 5);
  const loopNoise = seamless(noise(n + 4000, 6), 4000);
  const T = n / SR, f = (2 * Math.round((REF.turbo / 2) * T)) / T, side = Math.round(212 * T) / T;
  for (let i = -3000; i < n; i++) {
    const w = i < 0 ? i + n : i, t = (i + 3000) / SR, br = bp.run(loopNoise[w]) * 0.55 + bp2.run(loopNoise[w]) * 0.35;
    const a = 0.6 + 0.25 * w1[w] + 0.15 * w2[w], ph = w2[w] * 0.35 + w1[w] * 0.5;
    const y = a * (0.32 * sinT(f * t + ph + 8) + 0.1 * sinT((f + side) * t + 3 + ph) + 0.1 * sinT((f - side) * t + 5 + ph) + 0.09 * sinT(f * 0.5 * t + ph * 0.5 + 9) + 0.03 * sinT(f * 1.5 * t + 1 + ph)) + br;
    if (i >= 0) x[i] = y;
  }
  return mono('turbo', level(x, 0.16));
}
/** motor-generator: inverter-fed electric machine, harmonics with carrier sidebands, glassy rather than buzzy */
export function mgu(): Sample {
  const n = secs(1.2), T = n / SR, x = new Float32Array(n), rng = new Rng(77), w = wander(n, 5, rng), q = (f: number) => Math.round(f * T) / T;
  const f0 = q(REF.mgu), parts: [number, number][] = [[f0, 0.34], [q(f0 * 2), 0.16], [q(f0 * 3), 0.05], [q(f0 * 5), 0.055], [q(f0 * 6), 0.07], [q(f0 * 6) + q(f0 / 3), 0.035], [q(f0 * 6) - q(f0 / 3), 0.035], [q(f0 * 11), 0.02]];
  for (let i = 0; i < n; i++) {
    const t = i / SR; let y = 0;
    for (const p of parts) y += p[1] * sinT(p[0] * t);
    x[i] = y * (0.85 + 0.15 * w[i]);
  }
  return mono('mgu', level(x, 0.16));
}
/** straight-cut final drive: mesh tone, its harmonics and a wobble once per shaft turn */
export function gearWhine(): Sample {
  const n = secs(1.5), T = n / SR, x = new Float32Array(n), rng = new Rng(91), q = (f: number) => Math.round(f * T) / T, shaft = q(REF.gear / 27), f0 = q(REF.gear), am = wander(n, 9, rng), nz = seamless(noise(n + 3000, 12), 3000), bp = new Biquad('bp', REF.gear * 2.1, 2.5);
  for (let i = -3000; i < n; i++) {
    const k = i < 0 ? i + n : i, t = (i + 3000) / SR, r = sinT(shaft * t), a = 1 + 0.22 * r + 0.15 * am[k];
    const y = a * (0.3 * sinT(f0 * t + 0.03 * r + 1) + 0.17 * sinT(2 * f0 * t + 0.05 * r + 1.2) + 0.09 * sinT(3 * f0 * t + 1.4) + 0.045 * sinT(4 * f0 * t + 1.1)) + bp.run(nz[k]) * 0.16 * a;
    if (i >= 0) x[i] = y;
  }
  return mono('gear', level(x, 0.16));
}

// ───────────── air
export function wind(): Sample {
  const n = secs(3), f = secs(0.25), ch = [0, 1].map((c) => {
    const x = pink(n + f, 21 + c * 9), w = noise(n + f, 71 + c), rng = new Rng(5 + c), g = wander(n + f, 2.2, rng), g2 = wander(n + f, 7, rng), lo = new Biquad('hp', 70, 0.7), body = new Biquad('peak', 420, 0.7, 5), top = new Biquad('lp', 5200, 0.6), hiss = new Biquad('bp', 3400, 0.8);
    for (let i = 0; i < x.length; i++) x[i] = top.run(body.run(lo.run(x[i]))) * (1 + 0.22 * g[i] + 0.12 * g2[i]) + hiss.run(w[i]) * 0.07 * (1 + 0.4 * g2[i]);
    return seamless(x, f);
  });
  for (const c of ch) level(c, 0.16);
  return { name: 'wind', rate: SR, data: ch };
}
/** turbulence of the car ahead beating on helmet and wing */
export function buffet(): Sample {
  const rate = 16000, n = secs(2.4, rate), f = secs(0.2, rate), x = pink(n + f, 301), rng = new Rng(14), lp = new Biquad('lp', 190, 0.9, 0, rate), hp = new Biquad('hp', 32, 0.7, 0, rate), g = wander(n + f, 11, rng, rate), g2 = wander(n + f, 3, rng, rate), mid = new Biquad('bp', 520, 0.8, 0, rate), w = noise(n + f, 8);
  for (let i = 0; i < x.length; i++) { const a = Math.max(0, 0.45 + 0.75 * g[i] + 0.3 * g2[i]); x[i] = hp.run(lp.run(x[i])) * a * 1.8 + mid.run(w[i]) * a * a * 0.6; }
  return mono('buffet', level(seamless(x, f), 0.18), rate);
}

// ───────────── tyres
/** Tread blocks sticking and slipping: a cluster of wandering, slightly rough tones riding on friction noise. */
function squealLoop(name: string, seed: number, base: number[], fm: number, rough: number, noiseAmt: number, sec: number): Sample {
  const n = secs(sec), f = secs(0.18), N = n + f, x = new Float32Array(N), rng = new Rng(seed), nz = new White(seed + 1);
  base.forEach((b, k) => {
    const wob = wander(N, 6 + k * 2.3, rng), fast = wander(N, 55 + 20 * k, rng), am = wander(N, 9 + 3 * k, rng); let ph = rng.next();
    const g = 1 / (1 + k * 0.45);
    for (let i = 0; i < N; i++) {
      ph += (b * (1 + fm * wob[i] + fm * 0.35 * fast[i])) / SR; if (ph > 1) ph -= 1;
      // lopsided wave = stick (slow) then slip (fast)
      const s = sinT(ph) + 0.42 * sinT(2 * ph + 0.1) + 0.2 * sinT(3 * ph + 0.23) + 0.1 * sinT(4 * ph + 0.3);
      x[i] += s * g * Math.max(0, 0.62 + 0.38 * am[i] + rough * fast[i]);
    }
  });
  const b1 = new Biquad('bp', base[0] * 1.35, 1.4), b2 = new Biquad('bp', base[0] * 3.3, 1.2);
  for (let i = 0; i < N; i++) { const w = nz.next(); x[i] = softClip(x[i] * 0.45) + (b1.run(w) * 1.6 + b2.run(w)) * noiseAmt; }
  return mono(name, level(seamless(x, f), 0.17));
}
export const slideSqueal = () => squealLoop('squeal', 41, [610, 742, 905, 1270], 0.035, 0.25, 0.5, 1.7);
export const lockSqueal = () => squealLoop('lock', 57, [1180, 1333, 1790], 0.022, 0.55, 0.95, 1.3);
/** rubber being dragged across the road at the limit of grip: a dull tearing hiss, no tone */
export function scrub(): Sample {
  const n = secs(1.8), f = secs(0.2), N = n + f, x = pink(N, 63), rng = new Rng(17), am = wander(N, 42, rng), am2 = wander(N, 8, rng), a = new Biquad('bp', 640, 0.75), b = new Biquad('bp', 1500, 1.1), w = noise(N, 9);
  for (let i = 0; i < N; i++) x[i] = (a.run(x[i]) * 1.6 + b.run(w[i]) * 0.3) * (0.72 + 0.34 * am[i] + 0.16 * am2[i]);
  return mono('scrub', level(seamless(x, f), 0.17));
}
/** water thrown by four fat grooved tyres */
export function spray(): Sample {
  const n = secs(1.8), f = secs(0.2), N = n + f, x = noise(N, 97), rng = new Rng(23), am = wander(N, 30, rng), hp = new Biquad('hp', 1100, 0.6), pk = new Biquad('peak', 3600, 0.7, 5), lp = new Biquad('lp', 9500, 0.6), lo = new Biquad('bp', 330, 0.8), p = pink(N, 98);
  for (let i = 0; i < N; i++) x[i] = lp.run(pk.run(hp.run(x[i]))) * (0.85 + 0.2 * am[i]) + lo.run(p[i]) * 0.9;
  return mono('spray', level(seamless(x, f), 0.16));
}
/** stones: a dense hail of small ringing hits over a grinding bed */
export function gravel(): Sample {
  const n = secs(1.7), x = new Float32Array(n), rng = new Rng(29), nz = new White(30);
  for (let k = 0; k < 620; k++) {
    const at = rng.int(0, n - 1), f = rng.range(900, 5200), a = Math.pow(rng.next(), 2.2) * 0.9 + 0.06, len = secs(rng.range(0.004, 0.016)), tau = len / 4, bp = new Biquad('bp', f, 3);
    for (let i = 0; i < len; i++) x[(at + i) % n] += bp.run(nz.next()) * a * Math.exp(-i / tau) * 2;
  }
  const bed = seamless(pink(n + 6000, 33), 6000), lp = new Biquad('lp', 420, 0.8), hp = new Biquad('hp', 45, 0.7), am = wander(n, 26, rng);
  for (let i = 0; i < n; i++) bed[i] *= 1 + 0.6 * am[i];
  lp.applyLoop(bed); hp.applyLoop(bed); mixIn(x, bed, 0.9);
  return mono('gravel', level(x, 0.17));
}
/** turf: heavy, soft, irregular thumps with grass brushing the floor */
export function grass(): Sample {
  const n = secs(1.7), x = seamless(pink(n + 6000, 35), 6000), rng = new Rng(37), am = wander(n, 17, rng), lp = new Biquad('lp', 260, 1), hp = new Biquad('hp', 38, 0.7), b = seamless(noise(n + 6000, 36), 6000), bb = new Biquad('bp', 1800, 0.6), am2 = wander(n, 24, rng);
  lp.applyLoop(x); hp.applyLoop(x); bb.applyLoop(b);
  for (let i = 0; i < n; i++) x[i] = x[i] * (1 + 0.8 * am[i]) * 2 + b[i] * 0.42 * (1 + 0.6 * am2[i]);
  return mono('grass', level(x, 0.18));
}
/** blades of grass whipping the floor and the wheels at speed: quick bright strokes, no weight */
export function swish(): Sample {
  const n = secs(1.6), x = seamless(noise(n + 6000, 500), 6000), rng = new Rng(501), am = wander(n, 38, rng), am2 = wander(n, 11, rng), hp = new Biquad('hp', 1700, 0.7), pk = new Biquad('peak', 3900, 0.9, 6), lp = new Biquad('lp', 8200, 0.7);
  hp.applyLoop(x); pk.applyLoop(x); lp.applyLoop(x);
  for (let i = 0; i < n; i++) x[i] *= Math.max(0.05, 0.42 + 0.8 * am[i]) * (0.8 + 0.4 * am2[i]);
  return mono('swish', level(x, 0.15));
}
/** a sliding or spinning wheel ripping the ground open: roots tearing, clods hitting the floor */
export function tear(): Sample {
  const n = secs(1.9), x = new Float32Array(n), rng = new Rng(510), nz = new White(511);
  for (let k = 0; k < 210; k++) {
    const clod = k % 6 === 0, at = rng.int(0, n - 1), f = clod ? rng.range(95, 180) : rng.range(420, 1700), a = Math.pow(rng.next(), 1.6) * 0.85 + 0.12, len = secs(clod ? rng.range(0.05, 0.09) : rng.range(0.012, 0.05)), tau = len / 4, bp = new Biquad('bp', f, clod ? 1 : 1.6);
    for (let i = 0; i < len; i++) x[(at + i) % n] += clod ? sinT((f * i) / SR) * a * 1.5 * Math.exp(-i / tau) : bp.run(nz.next()) * a * Math.min(1, i / 60) * Math.exp(-i / tau) * 3;
  }
  const bed = seamless(pink(n + 6000, 512), 6000), lp = new Biquad('lp', 520, 0.8), am = wander(n, 22, rng);
  lp.applyLoop(bed); for (let i = 0; i < n; i++) bed[i] *= Math.max(0.1, 0.8 + 0.8 * am[i]);
  mixIn(x, bed, 0.8);
  return mono('tear', level(x, 0.18));
}
/** wet earth: fat smacks and a sucking hiss between them */
export function mud(): Sample {
  const n = secs(1.8), x = new Float32Array(n), rng = new Rng(520), nz = new White(521);
  for (let k = 0; k < 64; k++) {
    const at = rng.int(0, n - 1), a = rng.range(0.3, 1), len = secs(rng.range(0.05, 0.11)), tau = len / 4.5, f0 = rng.range(230, 420), bp = new Biquad('bp', rng.range(500, 1100), 1.4);
    for (let i = 0; i < len; i++) { const t = i / SR; x[(at + i) % n] += a * (0.7 * sinT(f0 * t * (1 - 2.6 * t)) + bp.run(nz.next()) * 2.2) * Math.min(1, i / 90) * Math.exp(-i / tau); }
  }
  const bed = seamless(noise(n + 6000, 522), 6000), bp = new Biquad('bp', 1500, 0.8), am = wander(n, 13, rng);
  bp.applyLoop(bed); for (let i = 0; i < n; i++) bed[i] *= Math.max(0, 0.5 + 0.9 * am[i]);
  mixIn(x, bed, 0.45);
  return mono('mud', level(x, 0.17));
}
/** crumbs of rubber and bits of earth pattering against the floor */
export function crumbs(): Sample {
  const n = secs(1.5), x = new Float32Array(n), rng = new Rng(530), nz = new White(531);
  for (let k = 0; k < 170; k++) {
    const at = rng.int(0, n - 1), f = rng.range(700, 2300), a = Math.pow(rng.next(), 1.8) * 0.9 + 0.08, len = secs(rng.range(0.006, 0.02)), tau = len / 4, bp = new Biquad('bp', f, 2.4);
    for (let i = 0; i < len; i++) x[(at + i) % n] += (bp.run(nz.next()) * 1.8 + 0.4 * sinT((f * 0.4 * i) / SR)) * a * Math.exp(-i / tau);
  }
  return mono('crumbs', level(x, 0.14));
}
/** a flat ground into a tyre: one soft knock per turn of the wheel, never two quite alike. Pitched by road speed */
export function flatSpot(): Sample {
  const turns = 8, n = secs(turns / REF.flat), x = new Float32Array(n), rng = new Rng(540), nz = new White(541);
  for (let k = 0; k < turns; k++) {
    const at = Math.round((k / turns) * n), a = rng.range(0.8, 1), len = secs(0.09), lp = new Biquad('lp', 620, 0.8), f = rng.range(66, 74);
    for (let i = 0; i < len; i++) { const t = i / SR; x[(at + i) % n] += a * (sinT(f * t * (1 + 0.6 * Math.exp(-t * 70))) * Math.exp(-t * 38) + lp.run(nz.next()) * 1.1 * Math.exp(-t * 85)) * Math.min(1, i / 40); }
  }
  return mono('flat', level(x, 0.2));
}
/** Kerb teeth struck by front and rear tyres: short hard slaps, uneven enough not to turn into a note. Pitched by road speed. */
export function kerb(): Sample {
  const teeth = 88, n = secs(1), x = new Float32Array(n), rng = new Rng(43), nz = new White(44), gap = n / teeth;
  for (let k = 0; k < teeth * 2; k++) {
    const rear = k >= teeth, at = Math.round(((k % teeth) + (rear ? 0.37 : 0) + rng.range(-0.13, 0.13)) * gap), a = rng.range(0.45, 1) * (rear ? 0.7 : 1), len = secs(0.026), bp = new Biquad('bp', rng.range(620, 1300), 0.9), f = rng.range(150, 215);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      x[(((at + i) % n) + n) % n] += a * (0.55 * sinT(t * f * (1 + 0.8 * Math.exp(-t * 120))) * Math.exp(-t * 170) + bp.run(nz.next()) * Math.exp(-t * 210) * 3);
    }
  }
  new Biquad('hp', 60, 0.7).applyLoop(x);
  return mono('kerb', level(x, 0.2));
}

// ───────────── gearbox & exhaust one-shots
/** upshift: 30 ms without fuel, then unburnt charge lights in the exhaust */
export function shiftCrack(i: number): Sample {
  const x = buf(0.17), rng = new Rng(200 + i), nz = new White(210 + i), b1 = new Biquad('bp', rng.range(850, 1150), 0.9), b2 = new Biquad('bp', rng.range(2600, 3400), 0.9), lead = secs(0.016), f0 = rng.range(150, 190);
  for (let k = 0; k < x.length; k++) {
    const w = nz.next(), t = (k - lead) / SR;
    let y = k < secs(0.004) ? w * 0.22 * (1 - k / secs(0.004)) : 0; // dog ring engaging
    if (t >= 0) y += b1.run(w) * 3.2 * Math.exp(-t * 62) + b2.run(w) * 2.4 * Math.exp(-t * 120) + 0.9 * sinT(f0 * t * (1 + 0.8 * Math.exp(-t * 70)) + 0.02) * Math.exp(-t * 48);
    x[k] = softClip(y * 1.5);
  }
  return { name: `crack${i}`, rate: SR, data: peakTo([edges(x, 0.0002, 0.03)], 0.85) };
}
/** overrun pop: a small detonation in the tail pipe with its reflection */
export function pop(i: number): Sample {
  const x = buf(0.13), rng = new Rng(230 + i), nz = new White(240 + i), b = new Biquad('bp', rng.range(420, 900), 1.1), h = new Biquad('hp', 1800, 0.7), f = rng.range(95, 150), echo = secs(rng.range(0.006, 0.011));
  for (let k = 0; k < x.length; k++) {
    const t = k / SR, w = nz.next();
    const y = b.run(w) * 3 * Math.exp(-t * 95) + h.run(w) * 0.55 * Math.exp(-t * 330) + 0.8 * sinT(f * t * (1 + 1.2 * Math.exp(-t * 110))) * Math.exp(-t * 62);
    x[k] = softClip(y * 1.4);
  }
  for (let k = x.length - 1; k >= echo; k--) x[k] += x[k - echo] * -0.38;
  return { name: `pop${i}`, rate: SR, data: peakTo([edges(x, 0.0003, 0.03)], 0.85) };
}
/** gearbox thud on every downshift, felt through the seat */
export function clunk(): Sample {
  const x = buf(0.09), nz = new White(260), b = new Biquad('bp', 1500, 1.2);
  for (let k = 0; k < x.length; k++) { const t = k / SR; x[k] = 0.8 * sinT(135 * t * (1 + Math.exp(-t * 140))) * Math.exp(-t * 75) + b.run(nz.next()) * 1.4 * Math.exp(-t * 210); }
  return { name: 'clunk', rate: SR, data: peakTo([edges(x, 0.0003, 0.02)], 0.8) };
}

// ───────────── impacts
/** body hit: low thump + panel resonances + debris, by weight 0 light … 2 heavy */
export function thud(w: number): Sample {
  const x = buf(0.28 + 0.25 * w), rng = new Rng(300 + w), nz = new White(310 + w), f = [112, 82, 58][w], b = new Biquad('bp', [1300, 900, 620][w], 0.8), modes = Array.from({ length: 7 }, () => ({ f: rng.range(180, 1500), a: rng.range(0.1, 0.34), t: rng.range(18, 60) / (1 + w * 0.4), p: rng.next() }));
  for (let k = 0; k < x.length; k++) {
    const t = k / SR; let y = 1.15 * sinT(f * t * (1 + 0.9 * Math.exp(-t * 45))) * Math.exp(-t * (26 - 7 * w)) + b.run(nz.next()) * (1.6 + 0.6 * w) * Math.exp(-t * (75 - 18 * w));
    for (const m of modes) y += m.a * sinT(m.f * t + m.p) * Math.exp(-t * m.t);
    x[k] = softClip(y * (1 + 0.5 * w));
  }
  return { name: `thud${w}`, rate: SR, data: peakTo([edges(x, 0.0003, 0.05)], 0.92) };
}
/** carbon fibre breaking: brittle snaps in quick succession, some pieces landing later */
export function crunch(i: number): Sample {
  const x = buf(0.75), rng = new Rng(330 + i), nz = new White(340 + i);
  for (let k = 0; k < 46; k++) {
    const u = Math.pow(rng.next(), 1.9), at = secs(u * 0.6), len = secs(rng.range(0.004, 0.022)), a = (1 - u * 0.75) * rng.range(0.25, 1), bp = new Biquad('bp', rng.range(1300, 6200), rng.range(1.5, 6)), tau = len / 4.5;
    for (let q = 0; q < len && at + q < x.length; q++) x[at + q] += bp.run(nz.next()) * a * 2.4 * Math.exp(-q / tau);
  }
  const bed = new Biquad('bp', 2100, 0.6);
  for (let k = 0; k < x.length; k++) x[k] = softClip(x[k] + bed.run(nz.next()) * 0.7 * decay(k, 0.055));
  return { name: `crunch${i}`, rate: SR, data: peakTo([edges(x, 0.0004, 0.08)], 0.85) };
}
/** titanium skid blocks on asphalt */
export function bottoming(): Sample {
  const x = buf(0.3), rng = new Rng(360), nz = new White(361), am = wander(x.length, 70, rng), a = new Biquad('bp', 2700, 2.4), b = new Biquad('bp', 5100, 3), c = new Biquad('bp', 170, 1);
  for (let k = 0; k < x.length; k++) { const w = nz.next(), t = k / SR, e = Math.min(1, t / 0.008) * Math.exp(-t * 15); x[k] = (a.run(w) * 1.7 + b.run(w) * 1.3) * Math.max(0, 0.6 + 0.7 * am[k]) * e + c.run(w) * 2.6 * Math.exp(-t * 24); }
  return { name: 'bottom', rate: SR, data: peakTo([edges(x, 0.001, 0.06)], 0.8) };
}

/** bodywork just touching: a dry knock on a hollow shell */
export function tap(i: number): Sample {
  const x = buf(0.13), rng = new Rng(410 + i), nz = new White(415 + i), f = [250, 330][i], b = new Biquad('bp', 1900, 0.9);
  for (let k = 0; k < x.length; k++) { const t = k / SR; x[k] = 0.8 * sinT(f * t * (1 + 0.25 * Math.exp(-t * 200))) * Math.exp(-t * 62) + 0.35 * sinT(f * 2.76 * t + rng.next() * 0.02) * Math.exp(-t * 90) + b.run(nz.next()) * 1.2 * Math.exp(-t * 170); }
  return { name: `tap${i}`, rate: SR, data: peakTo([edges(x, 0.0003, 0.02)], 0.8) };
}
/** the big one: the whole car stops, folds up, and rains down for a second */
export function wreck(): Sample {
  const x = buf(1.7), rng = new Rng(420), nz = new White(421), lp = new Biquad('lp', 240, 0.9), bp = new Biquad('bp', 780, 0.7), groan = Array.from({ length: 6 }, () => ({ f: rng.range(95, 520), a: rng.range(0.1, 0.26), t: rng.range(5, 13), p: rng.next(), b: rng.range(-0.35, -0.1) }));
  for (let k = 0; k < x.length; k++) {
    const t = k / SR, w = nz.next(); let y = 1.3 * sinT(44 * t * (1 + 1.1 * Math.exp(-t * 30))) * Math.exp(-t * 9) + lp.run(w) * 3.4 * Math.exp(-t * 13) + bp.run(w) * 2.6 * Math.exp(-t * 24);
    for (const m of groan) y += m.a * sinT(m.f * t * (1 + m.b * t) + m.p) * Math.exp(-t * m.t) * Math.min(1, t / 0.02);
    x[k] = y * 1.25;
  }
  for (let k = 0; k < 120; k++) {
    const u = Math.pow(rng.next(), 1.7), at = secs(0.01 + u * 1.45), len = secs(rng.range(0.005, 0.045)), a = (1 - u * 0.86) * rng.range(0.15, 0.75), q = new Biquad('bp', rng.range(700, 5200), rng.range(1.5, 7)), tau = len / 4.5;
    for (let i = 0; i < len && at + i < x.length; i++) x[at + i] += q.run(nz.next()) * a * 2.6 * Math.exp(-i / tau);
  }
  for (let k = 0; k < x.length; k++) x[k] = softClip(x[k]);
  return { name: 'wreck', rate: SR, data: peakTo([edges(x, 0.0003, 0.2)], 0.95) };
}
/** a mounting gives way: one hard crack, and the part rings as it lets go */
export function snap(): Sample {
  const x = buf(0.42), rng = new Rng(430), nz = new White(431), a = new Biquad('hp', 1500, 0.7), b = new Biquad('bp', 1050, 1.6), modes = [310, 742, 1190, 1935].map((f) => ({ f: f * rng.range(0.97, 1.03), t: rng.range(9, 21) })), again = secs(0.031);
  for (let k = 0; k < x.length; k++) {
    const t = k / SR, w = nz.next(), t2 = Math.max(0, (k - again) / SR); let y = a.run(w) * 1.5 * (Math.exp(-t * 420) + (k >= again ? 0.6 * Math.exp(-t2 * 330) : 0)) + b.run(w) * 2.4 * Math.exp(-t * 80);
    modes.forEach((m, i) => { y += (0.26 / (1 + i * 0.5)) * sinT(m.f * t * (1 - 0.06 * t)) * Math.exp(-t * m.t); }); x[k] = softClip(y * 1.5);
  }
  return { name: 'snap', rate: SR, data: peakTo([edges(x, 0.0002, 0.08)], 0.9) };
}
/** a carbon panel landing on asphalt: flat, hollow, bouncing once on its edge */
export function clatter(i: number): Sample {
  const x = buf(0.34), rng = new Rng(440 + i), nz = new White(450 + i), blows = [0, rng.range(0.045, 0.075), rng.range(0.11, 0.17)], f = [190, 265, 420][i], modes = Array.from({ length: 6 }, (_, k) => ({ f: f * [1, 1.83, 2.71, 3.9, 5.4, 7.7][k] * rng.range(0.96, 1.04), a: 0.5 / (1 + k * 0.55), t: rng.range(26, 60) + k * 9 }));
  blows.forEach((at, n) => { const b = new Biquad('bp', rng.range(2100, 3600), 1.1), a = [1, 0.62, 0.34][n]; for (let k = secs(at); k < x.length; k++) { const t = k / SR - at, w = nz.next(); let y = b.run(w) * 1.7 * Math.exp(-t * 190); for (const m of modes) y += m.a * sinT(m.f * t) * Math.exp(-t * m.t); x[k] += y * a; } });
  for (let k = 0; k < x.length; k++) x[k] = softClip(x[k]);
  return { name: `clat${i}`, rate: SR, data: peakTo([edges(x, 0.0003, 0.05)], 0.85) };
}
/** loose bodywork beating against its mountings: hollow knocks that bunch and thin out, never quite a rhythm. Pitched and driven by road speed */
export function rattle(): Sample {
  const n = secs(2.3), x = new Float32Array(n), rng = new Rng(460), nz = new White(461); let at = 0;
  for (let k = 0; at < n; k++) {
    const swell = 0.55 + 0.45 * Math.sin((at / n) * Math.PI * 6 + 1) * Math.sin((at / n) * Math.PI * 4), a = rng.range(0.25, 1) * swell, f = rng.range(270, 430) * (k % 3 ? 1 : 1.6), len = secs(0.075), b = new Biquad('bp', rng.range(1500, 3300), 1.4);
    for (let i = 0; i < len; i++) { const t = i / SR; x[(at + i) % n] += a * (0.75 * sinT(f * t) * Math.exp(-t * 75) + 0.34 * sinT(f * 2.63 * t) * Math.exp(-t * 120) + b.run(nz.next()) * 1.5 * Math.exp(-t * 260)); }
    at += secs(rng.range(0.022, 0.085) / (0.55 + swell * 0.6));
  }
  new Biquad('hp', 140, 0.7).applyLoop(x);
  return mono('rattle', level(x, 0.15));
}
/** a wing hanging down to the asphalt: a dry carbon rasp that catches and lets go */
export function drag(): Sample {
  const n = secs(1.9), x = seamless(noise(n + 6000, 470), 6000), lo = x.slice(), rng = new Rng(471), am = wander(n, 34, rng), am2 = wander(n, 9, rng), b = new Biquad('bp', 2050, 1.1), l = new Biquad('bp', 430, 1.3);
  b.applyLoop(x); l.applyLoop(lo);
  for (let i = 0; i < n; i++) x[i] = (x[i] * 1.3 + lo[i] * 1.5) * Math.max(0.04, 0.5 + 0.6 * am[i]) * Math.max(0.15, 0.75 + 0.6 * am2[i]);
  return mono('drag', level(x, 0.15));
}
/** a flank along a barrier: steel on carbon, with the posts going by */
export function grind(): Sample {
  const n = secs(1.8), x = seamless(noise(n + 6000, 480), 6000), hi = x.slice(), lo = x.slice(), rng = new Rng(481), am = wander(n, 46, rng), am2 = wander(n, 120, rng), a = new Biquad('bp', 1180, 2), b = new Biquad('bp', 3250, 2.6), c = new Biquad('lp', 300, 0.8), posts = 13;
  a.applyLoop(x); b.applyLoop(hi); c.applyLoop(lo);
  for (let i = 0; i < n; i++) x[i] = (x[i] * 2.1 + hi[i] * 1.5) * Math.max(0.08, 0.6 + 0.45 * am[i] + 0.3 * am2[i]) + lo[i] * 1.5;
  for (let k = 0; k < posts; k++) { const at = Math.round((k * n) / posts), f = rng.range(88, 120); for (let i = 0; i < secs(0.09); i++) { const t = i / SR; x[(at + i) % n] += 0.5 * sinT(f * t) * Math.exp(-t * 55); } }
  return mono('grind', level(x, 0.17));
}

// ───────────── pit crew
/** air-driven wheel gun: spin-up, hammering, stop. up = tightening (rises and bites), else loosening */
export function wheelGun(up: boolean): Sample {
  const x = buf(up ? 0.46 : 0.36), nz = new White(up ? 371 : 372), a = new Biquad('bp', 3300, 1.4), h = new Biquad('bp', 900, 2), T = x.length / SR; let ph = 0, hp = 0;
  for (let k = 0; k < x.length; k++) {
    const t = k / SR, u = t / T, run = Math.min(1, t / 0.03) * (u > 0.86 ? Math.max(0, (1 - u) / 0.14) : 1);
    const f = up ? 1050 - 430 * Math.max(0, u - 0.45) * 1.8 : 620 + 640 * Math.min(1, u * 2.2);
    ph += f / SR; const rate = up ? 46 - 14 * u : 30 + 20 * u; hp += rate / SR; const hit = Math.exp(-(hp % 1) * 9), w = nz.next();
    const tone = sinT(ph) * 0.34 + sinT(ph * 2 + 0.2) * 0.22 + sinT(ph * 3 + 0.4) * 0.12;
    x[k] = softClip((tone * (0.45 + 0.55 * hit) + a.run(w) * 0.9 * (0.5 + 0.5 * hit) + h.run(w) * 1.5 * hit) * run * 1.5);
  }
  return { name: up ? 'gunOn' : 'gunOff', rate: SR, data: peakTo([edges(x, 0.002, 0.02)], 0.8) };
}
export function jack(drop: boolean): Sample {
  const x = buf(drop ? 0.42 : 0.3), nz = new White(381 + +drop), a = new Biquad('bp', drop ? 1000 : 3600, drop ? 0.9 : 0.7), rng = new Rng(383), modes = [0, 1, 2, 3].map(() => [rng.range(260, 900), rng.next()]);
  for (let k = 0; k < x.length; k++) {
    const t = k / SR, w = nz.next();
    if (drop) { const t2 = t - 0.075; let y = 1.1 * sinT(74 * t * (1 + 0.7 * Math.exp(-t * 50))) * Math.exp(-t * 24) + a.run(w) * 1.8 * Math.exp(-t * 60); if (t2 > 0) y += 0.45 * sinT(92 * t2) * Math.exp(-t2 * 34); for (const m of modes) y += 0.16 * sinT(m[0] * t + m[1]) * Math.exp(-t * 32); x[k] = softClip(y * 1.3); }
    else x[k] = a.run(w) * 0.9 * Math.min(1, t / 0.02) * Math.exp(-t * 9) + 0.7 * sinT(120 * t) * Math.exp(-t * 40);
  }
  return { name: drop ? 'jackDrop' : 'jackUp', rate: SR, data: peakTo([edges(x, 0.0005, 0.05)], 0.85) };
}
/** tyre slapped on a hub */
export function tyreThump(): Sample {
  const x = buf(0.2), nz = new White(391), b = new Biquad('lp', 700, 0.8);
  for (let k = 0; k < x.length; k++) { const t = k / SR; x[k] = sinT(98 * t * (1 + 0.5 * Math.exp(-t * 60))) * Math.exp(-t * 32) + b.run(nz.next()) * 0.9 * Math.exp(-t * 65); }
  return { name: 'tyreThump', rate: SR, data: peakTo([edges(x, 0.0005, 0.04)], 0.8) };
}

/**
 * Control signals (not sounds): they are played into a GainNode's gain to cut the ignition many times a second.
 * Values -1..0 are added to a gain of 1. `rev` = hitting the rev limiter, `pit` = pit speed limiter burble.
 */
export function cutPattern(name: 'cutRev' | 'cutPit'): Sample {
  const pit = name === 'cutPit', hz = pit ? 17 : 27, rate = 8000, cycles = pit ? 34 : 54, n = Math.round((cycles / hz) * rate), x = new Float32Array(n), rng = new Rng(pit ? 401 : 402), gap = n / cycles;
  for (let c = 0; c < cycles; c++) {
    const a = Math.round((c + rng.range(-0.08, 0.08)) * gap), len = Math.round(gap * (pit ? rng.range(0.4, 0.62) : rng.range(0.38, 0.5))), depth = pit ? rng.range(0.6, 0.92) : rng.range(0.75, 0.95), ramp = 14;
    for (let i = 0; i < len; i++) x[(((a + i) % n) + n) % n] = -depth * Math.min(1, i / ramp, (len - i) / ramp);
  }
  return mono(name, x, rate);
}
