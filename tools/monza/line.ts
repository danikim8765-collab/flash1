/**
 * The quickest way round a surveyed circuit for this game's own car, found by trying: push the line sideways somewhere, keep it if the lap gets shorter.
 *   npx tsx tools/monza/line.ts [tries]      writes src/track/monza.line.ts. Run it again after changing widths, kerbs or the car.
 */
import { writeFileSync } from 'node:fs';
import { circuitById } from '../../src/track/circuits';
import { gaussLoop, lineRoom, pathCurvature, Track } from '../../src/track/track';
import { pack, surveyOf } from '../../src/track/survey';
import { Rng, clamp } from '../../src/core/math';

// Always start from the game's solver, even when a baked line is already present.
surveyOf('monza').line = new Float64Array(0);
const t = new Track(circuitById('monza')), n = t.n, rng = new Rng(7), budget = Number(process.argv[2] ?? 99941);
const L = new Float32Array(n), R = new Float32Array(n); for (let i = 0; i < n; i++) { const [a, b] = lineRoom(t, i); L[i] = a; R[i] = b; }
let line = t.line.slice(); const v = new Float32Array(n), k = new Float32Array(n), st = new Float32Array(n);
/** how fast the sideways pull may change, m/s³: about a third of a second from full left to full right */
const SWING = 68;
/** lap time plus a little for every sudden change of direction: a line no hands could steer is worth nothing */
const cost = (p: Float32Array) => { const T = t.speedProfile(p, 1, v, k); let j = 0, h = 0; for (let i = 0; i < n; i++) { const d = (k[(i + 1) % n] - k[i]) * v[i] * v[i], q = Math.max(0, (Math.abs(d) * v[i]) / 2 - SWING); j += d * d; h += (q * q) / v[i]; } return T + j * 2.2e-5 + h * 7e-4; };
void pathCurvature; void st;
let best = cost(line), tries = 0, kept = 0; console.log('start', t.speedProfile(line, 1, v, k).toFixed(3));
const trial = new Float32Array(n);
while (tries < budget) {
  tries++; const c = rng.int(0, n - 1), half = Math.round(5 + 70 * rng.next() ** 2), amp = (rng.next() * 2 - 1) * 1.6 * rng.next() ** 1.5, skew = rng.range(-0.5, 0.5); trial.set(line);
  for (let q = -half; q <= half; q++) { const i = (c + q + n) % n, u = q / half, x = u + skew * (1 - u * u) * 0.6; trial[i] = clamp(line[i] + amp * 0.5 * (1 + Math.cos(Math.PI * clamp(x, -1, 1))), -R[i], L[i]); }
  const e = cost(trial); if (e < best) { best = e; line.set(trial); kept++; }
  if (tries % 4000 === 0) { const s = line.slice(); gaussLoop(s, 1.2); for (let i = 0; i < n; i++) s[i] = clamp(s[i], -R[i], L[i]); const q = cost(s); if (q < best) { best = q; line = s; } }
}
// Leave 1.5 metres for drift as the steering unwinds out of T2 (tools/gears.ts).
for (let i = 0; i < n; i++) {
  const x = (i * t.ds - 666) / 23;
  line[i] = Math.min(L[i], Math.round(line[i] * 100) / 100 + Math.exp(-x * x));
}
// A final half metre for keyboard steering, then the same smoothing as the optimiser.
for (let i = 0; i < n; i++) {
  const x = (i * t.ds - 666) / 23;
  line[i] = Math.round(Math.round(line[i] * 100) + 50 * Math.exp(-x * x)) / 100;
}
gaussLoop(line, 1.2);
const T = t.speedProfile(line, 1, v, k); console.log('end', T.toFixed(3), 'tries', tries, 'kept', kept);
writeFileSync(new URL('../../src/track/monza.line.ts', import.meta.url), `// Made by tools/monza/line.ts; do not edit.\nexport const MONZA_LINE = '${pack(line, 100)}';\n`);
