import { clamp01, lerp, mod, smoothstep } from '../core/math';
import { downOf, type Build } from '../data/parts';
import type { Track } from '../track/track';
import { CAR, G } from './spec';
import { HIGH, LOW } from './vehicle';

/**
 * What a car is good for on a circuit, worked out on paper: along the racing line as fast as the tyres hold in the corners, as the
 * brakes stop and as the engine pushes. It knows nothing of traffic or nerves, but the difference between two cars comes out right,
 * and always the same: that is what the garage shows.
 */
export function lapOnPaper(t: Track, b: Build, o: { power?: number; aero?: number; grip?: number } = {}): { time: number; top: number; energy: number } {
  const n = t.n, m = CAR.mass, ds = t.ds, k = curvature(t), power = o.power ?? 1, mu0 = CAR.mu * (o.grip ?? 0.985), kd = CAR.kDown * (o.aero ?? 1) * (1 + downOf(b)), v = new Float64Array(n), drs = new Uint8Array(n);
  const mu = (u: number) => mu0 * (1 + lerp(b.slow, b.fast, smoothstep(34, 60, u))), holds = (i: number, u: number, down = 1) => Math.max(0, mu(u) * (G + (kd * down * u * u) / m + u * u * t.trust[i]));
  for (const z of t.drs) for (let s = z.s0, L = mod(z.s1 - z.s0, t.length), x = 0; x < L; x += ds) drs[t.idx(s + x)] = 1;
  const drag = (i: number, u: number, open: boolean) => (CAR.kDrag * (1 + b.drag) * (open && drs[i] ? 0.8 - b.drs : 1) * u * u) / m + G * 0.011;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(k[i]), lean = G * Math.sin(t.bank[i] * Math.sign(k[i] || 1)); let u = 97.8;
    // the grip depends on the speed it is to allow: a few rounds and it has settled
    if (a * u * u > holds(i, u) + lean) { let lo = 5, hi = u; for (let q = 0; q < 22; q++) { u = (lo + hi) / 2; if (a * u * u > holds(i, u) + lean) hi = u; else lo = u; } }
    v[i] = u;
  }
  const spare = (i: number, u: number) => { const c = holds(i, u), l = u * u * Math.abs(k[i]); return Math.sqrt(Math.max(0, c * c - l * l)); };
  for (let q = 2 * n - 1; q >= 0; q--) {
    const i = q % n, j = (i + 1) % n, u = v[j], dec = Math.min(spare(j, u) * 0.93 * (1 + b.stop), CAR.maxBrakeDecel * (1 + b.stop)) + drag(j, u, false) + G * t.slope[j];
    v[i] = Math.min(v[i], Math.sqrt(u * u + 2 * Math.max(dec, 2) * ds));
  }
  // the battery: filled under braking, spent on the way out of the next corner wherever there is road enough to make it worth while
  const top = v.slice(), ahead = new Float64Array(n);
  for (let q = 2 * n - 1; q >= 0; q--) { const i = q % n, j = (i + 1) % n; ahead[i] = top[j] < top[i] - 0.05 ? 0 : Math.min(2000, ahead[j] + ds); }
  const u = top.slice(); let share = 0.8, won = 0, spent = 0, vm = 0;
  // (a third of the brakes' power: nobody brakes flat out all the way, nor spends every joule where it is worth most)
  // over a lap no more goes out than comes in: the push is thinned until the account is even
  for (let q = 0; q < 7 * n; q++) {
    const i = q % n, j = (i + 1) % n, x = u[i]; if (i === 0) { if (q) share = lerp(share, Math.min(1, (share * won) / Math.max(1, spent)), 0.7); won = spent = vm = 0; }
    const own = 1 + lerp(b.low, b.high, smoothstep(LOW, HIGH, x));
    const push = x > 15 && ahead[i] > 90 && top[j] > x + 0.5 ? share * CAR.boostPower * (1 + b.push) : 0;
    const acc = Math.min((CAR.power * power * own * 0.95 + push) / (m * Math.max(x, 12)), spare(i, x) * 0.62) - drag(i, x, true) - G * t.slope[i], y = Math.min(top[j], Math.sqrt(Math.max(16, x * x + 2 * acc * ds)));
    const dt = (2 * ds) / (x + y); if (push && y > x) spent += push * dt; else won += (y < x - 0.05 ? 55e3 * clamp01((x - y) / dt / 14) : 9e3) * (1 + b.fill) * dt;
    u[j] = y; vm = Math.max(vm, y);
  }
  let time = 0; for (let i = 0; i < n; i++) time += (2 * ds) / (u[i] + u[(i + 1) % n]);
  return { time, top: vm, energy: won };
}
const bends = new WeakMap<Track, Float32Array>();
function curvature(t: Track): Float32Array {
  let k = bends.get(t); if (!k) { k = new Float32Array(t.n); t.speedProfile(t.line, 1, new Float32Array(t.n), k); bends.set(t, k); }
  return k;
}
