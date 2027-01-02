/** Suspension of one corner up close: faired arms on ball joints, push rod with what is fitted on it, track rod, drive shaft, brake line. */
import { Fx, add, mix3, mul, norm, range, sub, type V3 } from '../mesh';
import { Part } from '../mesh';
import { SUSP, type Look } from '../shape';
import { H, Hero } from './builder';
import { PICKUP, exit } from './chassis';

const surf = ([s, c]: Look) => [{ ...s, rough: s.metal > .5 ? s.rough : .34 }, c] as const;
/** an arm with its ends: a neck that runs into a ball joint at the wheel, a clevis with a bolt at the car */
function arm(b: Hero, look: Look, a: V3, c: V3, w: number, h: number) {
  const d = norm(sub(c, a)), L = Math.hypot(...sub(c, a)), e = (m: number) => m / L, neck = (k: number) => Math.min(1, .42 + k / e(.055)), n = 16;
  b.set(...surf(look)); b.sweep(range(0, 1, n).map((t) => mix3(a, c, t)), 20, (k, q) => { const cs = Math.cos(q), s = Math.sin(q), f = Math.min(neck(k), neck(1 - k)), W = w * (1.18 - .28 * k) * f, T = h * (1.06 - .1 * k) * (.72 + .28 * f) * (f < .7 ? 1.15 : 1); return [cs * W * (cs > 0 ? .82 : 1.18), s * T * (cs < 0 ? Math.pow(1 - cs * cs, .3) : 1)]; }, [0, 0, 1], { crease: 70, caps: true });
  b.set(H.titan, 'titan'); const j = add(c, mul(d, -.004)); b.lathe(add(j, [0, -.010, 0]), [0, 1, 0], [[0, .0], [0, .0115], [.003, .0135], [.017, .0135], [.020, .0115], [.020, 0]], 16); b.nut(add(j, [0, .0098, 0]), [0, 1, 0], .0075, .007);
  b.pipe([add(c, mul(d, -.050)), add(c, mul(d, -.010))], .0082, 10);
}
function rod(b: Hero, v: number, a: V3, c: V3) {
  const U = SUSP[v] ?? SUSP[0], r = .0125 * (U.rod[2] * .5 + .5), at = (t: number) => mix3(a, c, t), d = norm(sub(c, a)); b.set(...surf([U.rod[1], U.rod[0]]));
  if (U.r === 0) { b.leg(a, c, .0175 * U.rod[2], .0100 * U.rod[2], 5); } else b.pipe([a, at(.5), c], r, 14);
  b.set(H.titan, 'titan'); for (const [p, s] of [[a, 1], [c, -1]] as const) { b.lathe(add(p, [0, 0, -.011]), [0, 0, 1], [[0, 0], [0, .0125], [.022, .0125], [.022, 0]], 16); b.nut(add(p, mul(d, s * .024)), mul(d, s), .0115, .012); }
  if (!U.r) return;
  // damper: body, collars, and the spring round it
  const p0 = at(.22), p1 = at(.74), L = Math.hypot(...sub(p1, p0)), R = U.r; b.set(...surf([U.body[1], U.body[0]]));
  if (U.coil > 0) {
    const core = R * .66, turns = U.coil > .2 ? 7.5 : U.coil > .1 ? 9 : 0; b.set(H.steel, 'steel'); b.lathe(p0, d, [[0, 0], [0, core], [L * .55, core], [L * .55, core * .62], [L, core * .62], [L, 0]], 20);
    b.set(...surf([U.body[1], U.body[0]])); if (turns) { const u = norm([-d[1], d[0], 0] as V3), w: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], m = Math.round(turns * 14); b.pipe(range(0, 1, m).map((t) => { const q = t * turns * Math.PI * 2; return add(add(p0, mul(d, L * (.06 + .88 * t))), add(mul(u, Math.cos(q) * R), mul(w, Math.sin(q) * R))); }), .0046 + (.2 - Math.min(.2, U.coil)) * .012, 8, true, d); }
    else b.lathe(p0, d, [[L * .04, 0], [L * .04, R * .8], [L * .08, R], [L * .46, R], [L * .48, R * .86], [L * .52, R * .86], [L * .54, R], [L * .92, R], [L * .96, R * .8], [L * .96, 0]], 26);
  } else { b.lathe(p0, d, [[0, 0], [0, R * .86], [L * .03, R], [L * .60, R], [L * .63, R * .8], [L * .63, R * .5], [L, R * .5], [L, 0]], 26); b.set(H.gloss, 'black'); for (const t of [.12, .48]) b.lathe(add(p0, mul(d, L * t)), d, [[0, R], [0, R * 1.05], [L * .03, R * 1.05], [L * .03, R]], 26); }
  b.set(H.alu, 'steel'); for (const t of [0, .96]) b.lathe(add(p0, mul(d, L * t)), d, [[0, R * .5], [0, R * 1.14], [L * .04, R * 1.14], [L * .04, R * .5]], 26);
}
/** the front corner on the side that is set */
export function front(b: Hero, v: number) {
  const U = SUSP[v] ?? SUSP[0], [a0, a1, a2, a3, p, t] = PICKUP.map(([a, c]) => [exit(a, c), c] as const), k = U.arm; b.part = Part.Body;
  arm(b, U.arms, ...a0, .0255 * k, .0082); arm(b, U.arms, ...a1, .0255 * k, .0082); arm(b, U.arms, ...a2, .0275 * k, .0086); arm(b, U.arms, ...a3, .0275 * k, .0086); arm(b, U.arms, ...t, .0185 * k, .0075); rod(b, v, p[1], p[0]);
  // brake line, wheel tethers and the wire of the sensors, strapped to the arms
  b.set(H.rubber, 'black'); const q = (s: number, dy: number, dz: number): V3 => add(mix3(a1[0], a1[1], s), [0, dy, dz]); b.pipe([q(0, .0095, .008), q(.3, .0100, .008), q(.62, .0095, .007), q(.86, .016, .010), [.700, .470, 1.90]], .0035, 8); b.set(H.steel, 'btn1'); const l = (s: number): V3 => add(mix3(a3[0], a3[1], s), [0, .0102, .006]); b.pipe([l(0), l(.4), l(.8), [.70, .250, 1.90]], .0026, 7); b.set(H.satin, 'black'); for (const s of [.18, .5, .78]) { const m = q(s, .004, .004); b.block(m, [.0045, 0, 0], [0, .0105, 0], [0, 0, .0185 * k], .002); }
}
/** the rear corner: the arms take the torque as well, and there is the drive shaft */
export function rear(b: Hero, v: number) {
  const U = SUSP[v] ?? SUSP[0], k = U.arm; b.part = Part.Body;
  arm(b, U.arms, [.085, .475, -1.26], [.60, .505, -1.52], .0265 * k, .0084); arm(b, U.arms, [.075, .455, -1.80], [.60, .505, -1.575], .0265 * k, .0084); arm(b, U.arms, [.12, .245, -1.18], [.61, .20, -1.52], .0285 * k, .0088); arm(b, U.arms, [.085, .30, -1.90], [.61, .20, -1.58], .0285 * k, .0088); arm(b, U.arms, [.085, .36, -1.88], [.60, .31, -1.70], .0205 * k, .0078); rod(b, v, [.57, .235, -1.54], [.09, .52, -1.46]);
  // drive shaft: joint in its boot, carbon tube, joint
  const S = (x: number): V3 => [x, .36, -1.55]; b.set(H.titan, 'titan'); b.lathe(S(.085), [1, 0, 0], [[0, .052], [.030, .056], [.050, .056], [.054, .048]], 30); b.set(H.rubber, 'black'); b.lathe(S(.139), [1, 0, 0], [[0, .048], [.008, .050], [.016, .041], [.022, .044], [.030, .035], [.036, .038], [.044, .027]], 30, { crease: 60 }); b.set(H.carbon, 'carbon'); b.lathe(S(.183), [1, 0, 0], [[0, .0245], [.36, .0245]], 30); b.set(H.rubber, 'black'); b.lathe(S(.543), [1, 0, 0], [[0, .027], [.010, .038], [.016, .035], [.024, .044], [.032, .042], [.040, .050]], 30, { crease: 60 }); b.set(H.titan, 'titan'); b.lathe(S(.583), [1, 0, 0], [[0, .050], [.004, .056], [.045, .056], [.050, .040]], 30); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; b.nut(add(S(.0845), [.052, Math.cos(a) * .046, Math.sin(a) * .046]), [1, 0, 0], .0052, .006); }
  b.set(H.rubber, 'black'); const q = (s: number): V3 => add(mix3([.085, .475, -1.26], [.60, .505, -1.52], s), [0, .0100, .006]); b.pipe([q(.05), q(.4), q(.8), [.60, .485, -1.49]], .0035, 8); b.set(H.satin, 'black'); for (const s of [.25, .6]) b.block(add(q(s), [0, -.006, 0]), [.0045, 0, 0], [0, .0105, 0], [0, 0, .0185 * k], .002); void Fx;
}
