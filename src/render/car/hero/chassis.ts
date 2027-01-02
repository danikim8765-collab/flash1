/** The middle of the car up close: survival cell with halo and mirrors, and who sits in it. */
import { STEER_AXIS, wheelPoint } from '../arms';
import { driver as sit } from '../body';
import { ISL, SWATCHES, sw, uvIn } from '../layout';
import { Fx, Kind, Part, add, cross, curve, mix3, mul, norm, range, sub, type V3 } from '../mesh';
import { MONO, RIM, smooth } from '../shape';
import { H, Hero, SKIN, flat, steps } from './builder';
import { JOINT, NUM, ROUND, spot, tub } from './front';
import { ST } from './stickers';

const K = SKIN.mono, BACK = -.13, TIP = 1.01;
/** where the opening of the cockpit begins round the section at z */
const lip = (z: number) => { const x = RIM(z); return x > 1e-4 && z < TIP ? MONO.tAtX(z, x) : 0; };

/** where the arms of the front suspension go into the survival cell: place, towards the wheel */
export const PICKUP: [V3, V3][] = [[[.10, .438, 2.17], [.72, .488, 1.955]], [[.17, .505, 1.62], [.72, .488, 1.945]], [[.12, .245, 2.22], [.72, .222, 1.955]], [[.17, .245, 1.52], [.72, .222, 1.945]], [[.12, .515, 1.87], [.60, .235, 1.95]], [[.13, .375, 2.14], [.655, .405, 2.085]]];
/** the point where a line from inside leaves the survival cell */
export function exit(a: V3, c: V3): V3 {
  // half the width of the tub at this place, between two points of its outline: a rounded shoulder is much narrower a finger further up
  const inside = (p: V3) => { let w = -1, q = MONO.at(p[2], 0); for (let i = 1; i <= 160; i++) { const r = MONO.at(p[2], i / 40); if ((q[1] - p[1]) * (r[1] - p[1]) <= 0 && q[1] !== r[1]) w = Math.max(w, q[0] + (r[0] - q[0]) * (p[1] - q[1]) / (r[1] - q[1])); q = r; } return p[0] < w; };
  if (!inside(a)) return a; let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (inside(mix3(a, c, m))) lo = m; else hi = m; } return mix3(a, c, lo);
}

export function chassis(b: Hero) {
  const zs = steps([JOINT, NUM[0], 1.7, 1.4, 1.15, TIP], .05), open = [TIP, 1.006, 1.0, .992, .982, .97, .955, .935, .91, .88, .845, ...steps([.80, .4, 0, BACK], .05)];
  b.both((L) => {
    const I = L ? ISL.monoL : ISL.monoR; b.set(H.paint, 'primary'); tub(b, zs, { edges: [true, false, false, false], r: .003, gap: .0035, deep: .010 });
    const t = (z: number, v: number) => { const a = lip(z); return a + (v / 4) * (4 - a); };
    b.skin((z, v) => MONO.at(z, t(z, v)), open, ROUND, { from: [0, .35, .4], group: 'tub', crease: 50, edges: [false, true, true, false], r: .006, gap: 0, deep: .004, uv: (z, v) => uvIn(I, z, MONO.girth(z, t(z, v))) });
    // ── cockpit: liner, padding, seat
    const rim = (z: number) => MONO.at(z, lip(z)); b.set(H.matt, 'interior'); b.shade = .9;
    b.grid(open.length, 7, (i, j) => { const z = open[i], r = rim(z), x = Math.max(0, r[0] - .006); return ([[x, r[1] - .010, z], [x * .955, r[1] - .035, z], [x * .93, r[1] - .10, z], [x * .91, .50, z], [x * .88, .40, z], [x * .62, .32, z], [0, .30, z]] as V3[])[j]; }, { dir: [-1, .6, 0], crease: 60 }); b.shade = 1;
    // foam round the rim, and the one behind the head that comes out first
    b.set(H.rubber, 'headrest'); const pad = smooth([[.196, .660, .70], [.204, .684, .56], [.200, .712, .42], [.190, .745, .28], [.170, .768, .14], [.112, .778, .060], [0, .780, .045]], 5); b.sweep(pad, 16, (k, a) => { const w = .004 + .019 * Math.min(1, k * 3), h = .005 + .038 * Math.min(1, k * 1.9), c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), .72) * w, Math.sign(s) * Math.pow(Math.abs(s), .72) * h]; }, [1, 0, -.4], { crease: 70 });
    b.set(H.gloss, 'accent'); for (const k of [13, 24]) { const p = pad[k], n = norm(sub(p, [0, p[1] - .012, .35])); void n; b.block([p[0] - .002, p[1] + .030, p[2]], [.011, 0, 0], [0, .0022, .0012], [0, -.004, .017], .0015); }
    b.set(H.carbon, 'black'); b.plate((z, v) => { const x = .172 - .02 * smoothUp((z - .30) / .3); return [x - .012 * v, .40 + .19 * v - .10 * smoothUp((z - .05) / .5), z]; }, range(.05, .62, 9), [0, .4, .8, 1], .006, [-1, 0, 0], flat, flat, { crease: 60 });
    // ── what opens, and with what
    b.seam(K, [[1.70, 0], [1.70, .068], [1.672, .094], [1.28, .106], [1.25, .078], [1.25, 0]], .007); b.screws(K, [[1.682, .030], [1.655, .080], [1.53, .086], [1.40, .091], [1.298, .092], [1.268, .030]], .0046, Fx.Turn);
    b.screws(K, [[JOINT - .026, .05], [JOINT - .026, .15], [JOINT - .026, .25], [JOINT - .026, .345]], .0068);
    // ── sleeves where the suspension goes in
    for (const [a, c] of PICKUP) { const p = exit(a, c), d = norm(sub(c, a)), flatArm = c[1] > .3 || a[1] < .3; b.set(H.carbon, 'carbon'); b.sweep([add(p, mul(d, -.034)), add(p, mul(d, .0035)), add(p, mul(d, .006))], 20, (k, q) => { const r = k > .9 ? .86 : 1; return [Math.cos(q) * (flatArm ? .041 : .034) * r, Math.sin(q) * .0165 * r]; }, [0, 0, 1], { crease: 30 }); b.set(H.hole, 'black'); b.sweep([add(p, mul(d, .0061)), add(p, mul(d, .0064))], 20, (k, q) => { const r = k ? .02 : .84; return [Math.cos(q) * (flatArm ? .041 : .034) * r, Math.sin(q) * .0165 * r]; }, [0, 0, 1], { crease: 90 }); }
    // ── beams that take a hit from the side, under the sidepod; radiator mounts
    b.set(H.carbon, 'carbon'); for (const [y, z, x1] of [[.505, -.02, .66], [.30, .00, .56]] as const) { b.sweep([[.30, y, z], [.48, y - .01, z], [x1, y - .025, z]], 18, (k, q) => [Math.cos(q) * (.040 - .010 * k), Math.sin(q) * (.030 - .008 * k)], [0, 0, 1], { caps: true }); b.set(H.titan, 'titan'); for (const e of [-1, 1]) b.nut([.335, y + e * .03, z + e * .045], [1, 0, 0], .009, .008); b.set(H.carbon, 'carbon'); }
    // ── mirrors
    mirror(b, L ? Part.MirrorL : Part.MirrorR);
    // ── wires of the telemetry
    b.set(H.rubber, 'black'); const [an, nn] = [K.at(1.13, .075), K.n(1.13, .075)]; b.pipe([an, add(an, mul(nn, .010))], .006, 10, true); b.pipe([add(an, mul(nn, .008)), add(an, [.002, .078, .008])], (k) => .0022 - .0008 * k, 7, true);
  });
  // ── front face, where the nose goes on: pins, pedal cylinders, steering
  b.set(H.matt, 'carbon'); const ring = [...ROUND].map((t) => MONO.at(JOINT - .010, t)), all = [...ring, ...ring.slice(1, -1).reverse().map((p): V3 => [-p[0], p[1], p[2]])]; b.fan(all.map((p) => [p[0] * .985, .29 + (p[1] - .29) * .985, JOINT - .013]), { dir: [0, 0, 1] });
  b.both(() => { b.set(H.titan, 'titan'); for (const t of [.55, 1.5, 2.5, 3.3]) { const p = MONO.at(JOINT + .03, t), q: V3 = [p[0] * .86, p[1] + (.28 - p[1]) * .12, JOINT - .013]; b.lathe(q, [0, 0, 1], [[0, .014], [.004, .014], [.004, .010], [.004, .0095]], 14); b.set(H.hole, 'black'); b.screw(add(q, [0, 0, .0036]), [0, 0, 1], .0095, Fx.None); b.set(H.titan, 'titan'); } b.set(H.alu, 'steel'); b.pipe([[.042, .275, JOINT - .02], [.042, .275, JOINT + .045]], .0125, 14, true); b.set(H.rubber, 'black'); b.pipe([[.042, .275, JOINT + .045], [.050, .300, JOINT + .058], [.060, .325, JOINT - .01]], .0045, 8); });
  b.set(H.alu, 'steel'); b.block([0, .335, JOINT + .004], [.050, 0, 0], [0, .016, 0], [0, 0, .018], .004); b.set(H.gloss, 'black'); b.block([0, .232, JOINT + .006], [.034, 0, 0], [0, .014, 0], [0, 0, .016], .003); b.sticker([0, .232, JOINT + .0222], [0, 0, 1], [0, 1, 0], .040, .0075, ST.serial2);
  // ── rear face, and the hoop that holds if the car lands on it
  b.set(H.matt, 'carbon'); const rr = ROUND.map((v) => { const a = lip(BACK), p = MONO.at(BACK, a + (v / 4) * (4 - a)); return p; }); b.fan([...rr, ...rr.slice(0, -1).reverse().map((p): V3 => [-p[0], p[1], p[2]])].map((p) => [p[0] * .99, p[1] * .995, BACK - .004]), { dir: [0, 0, -1] });
  b.fan([...rr, ...rr.slice(0, -1).reverse().map((p): V3 => [-p[0], p[1], p[2]])].map((p) => [p[0] * .99, p[1] * .995, BACK + .004]), { dir: [0, 0, 1] });
  b.set(H.titan, 'titan'); b.sweep(smooth([[.112, .715, -.095], [.108, .800, -.085], [.092, .880, -.070], [.052, .930, -.062], [0, .940, -.060], [-.052, .930, -.062], [-.092, .880, -.070], [-.108, .800, -.085], [-.112, .715, -.095]], 4), 12, (_k, a) => [Math.cos(a) * .019, Math.sin(a) * .0105], [0, 0, 1], { crease: 60 });
  b.both(() => { b.pipe([[.098, .875, -.072], [.118, .80, -.19], [.128, .735, -.285]], .0105, 12); b.nut([.128, .735, -.285], [.3, .5, -.7], .012, .010); for (const y of [.30, .58]) b.nut([.24, y, BACK - .004], [0, 0, -1], .012, .012); });
  b.set(H.gloss, 'black'); b.block([0, .50, BACK - .012], [.085, 0, 0], [0, .055, 0], [0, 0, .010], .004); b.sticker([0, .50, BACK - .0222], [0, 0, -1], [0, 1, 0], .12, .060, ST.plate2);

  halo(b);
  // ── pitot tube
  b.set(H.carbon, 'carbon'); b.leg([0, .594, 1.565], [0, .660, 1.572], .009, .0028, 3); b.set(H.steel, 'steel'); b.pipe([[0, .664, 1.548], [0, .6645, 1.575], [0, .665, 1.628]], (k) => .0036 - .0012 * k, 10, true, [0, 1, 0]);
  // ── marks for the marshals
  for (const s of [1, -1] as const) { b.sticker(...spot(1.985, .33, s), [0, 1, 0], .060, .030, ST.plate2); b.sticker(...spot(1.60, .47, s), [0, 1, 0], .058, .0145, ST.step); b.sticker(...spot(1.90, .505, s), [0, 1, 0], .022, .022, ST.target, true); }
  b.sticker(...spot(1.09, .045), [0, 0, 1], .026, .026, ST.neutral, true); b.set(H.gloss, 'red'); { const [p, n] = spot(1.09, .045, -1); b.screw(p, n, .010, Fx.None); b.set(H.steel, 'steel'); b.nut(p, n, .006, .006); }
}
const smoothUp = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };

function halo(b: Hero) {
  const path = smooth([[-.008, .884, .800], [.014, .884, .7994], [.045, .885, .7928], [.088, .886, .772], [.170, .890, .668], [.218, .892, .50], [.245, .884, .30], [.260, .860, .13], [.268, .806, .0], [.275, .740, -.09]], 6), pil = smooth([[0, .598, 1.132], [0, .657, 1.074], [0, .735, .986], [0, .818, .882], [0, .8835, .800]], 6), I = ISL.halo, n = 22, look = { rough: .3, metal: 0, kind: Kind.Halo };
  b.both((L) => {
    // the writing reads from nose to tail on both sides, so on the right its stretch of the picture runs the other way
    const m = path.length, u = (i: number) => i / (m - 1), a0 = Math.round(.27 * (m - 1)), a1 = Math.round(.83 * (m - 1)), R = path.map((_, i) => [path[Math.max(0, i - 1)], path[i], path[Math.min(m - 1, i + 1)]]), S = (i: number, j: number): V3 => { const a = (j / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), t = norm(sub(R[i][2], R[i][0])), x = norm(sub([0, 1, 0], mul(t, t[1]))), y = cross(t, x); return add(path[i], add(mul(x, c * .0205 * (c > 0 ? 1 - .10 * s * s : 1)), mul(y, s * .0275 * (1 + .06 * s)))); };
    b.set(look, 'halo'); for (const [i0, i1, turned] of L ? [[0, m - 1, false] as const] : [[0, a0, false] as const, [a0, a1, true] as const, [a1, m - 1, false] as const]) b.grid(i1 - i0 + 1, n + 1, (i, j) => S(i0 + i, j), { from: path[(i0 + i1) >> 1], group: 'halo', crease: 80, uv: (i, j) => uvIn(I, turned ? u(a0) + u(a1) - u(i0 + i) : u(i0 + i), Math.abs(1 - (2 * j) / n)) });
    // joint of the fairing, feet
    for (const q of [.17, .80]) { const i = Math.round(q * (path.length - 1)); b.set(H.rubber, 'black'); b.sweep([mix3(path[i], path[i + 1], .1), mix3(path[i], path[i + 1], .32)], n, (_k, a) => [Math.cos(a) * .0208, Math.sin(a) * .0280], [0, 1, 0], { crease: 30 }); }
    b.set(H.titan, 'titan'); const e = path.length - 1; b.sweep([path[e - 3], path[e - 1], path[e]], n, (_k, a) => [Math.cos(a) * .0245, Math.sin(a) * .0315], [0, 0, 1], { crease: 30, caps: true }); for (const d of [-.030, .030]) b.nut([.302, .742, -.083 + d], [1, .1, 0], .0075, .006);
    const p = (k: number): V3 => { const i = Math.round(k * e); return path[i]; }; b.set(H.carbon, 'carbon'); for (const k of [.45, .55, .65]) b.screw(add(p(k), [0, .0207, 0]), [0, 1, 0], .0042);
  });
  b.set(look, 'halo'); b.sweep(pil, 20, (k, a) => { const c = Math.cos(a), s = Math.sin(a), w = k < .74 ? .040 + .010 * k : .0474 - .031 * Math.pow((k - .74) / .26, 1.4); return [c * w * (c > 0 ? .82 : 1.1), s * (.0135 + .012 * k * k) * (c < 0 ? 1 - .45 * c * c : 1)]; }, [0, .6, .7], { crease: 80, uv: () => uvIn(I, .98, .5) });
  b.set(H.titan, 'titan'); const f0 = pil[2], f1 = pil[8], foot = (t: number) => mix3(f0, f1, t); b.sweep([foot(0), foot(.8), foot(1), foot(1.03)], 20, (k, a) => { const r = k > .99 ? .62 : k > .6 ? .92 : 1, c = Math.cos(a); return [c * .054 * r, Math.sin(a) * .0235 * r * (c < 0 ? 1 - .4 * c * c : 1)]; }, [0, .6, .7], { crease: 30 }); // closed at the top, so that one cannot look into it b.both(() => b.nut([.0225, .676, 1.052], [1, .15, .15], .0062, .005));
}

/** housing open to the rear with the glass set back in it, held by two blades */
function mirror(b: Hero, part: number) {
  const C: V3 = [.540, .752, .655], W = .088, H2 = .0305, n = 15, xs = [-1, -.985, -.94, -.86, -.72, -.5, -.25, 0, .25, .5, .72, .86, .94, .985, 1], e = (u: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 5)), 1 / 3.2), at = (u: number, a: number, k = 1): V3 => { const q = Math.max(.10, e(u)), s = Math.sin(a), c = Math.cos(a); return [C[0] + u * W * k, C[1] + Math.sign(s) * Math.pow(Math.abs(s), .8) * H2 * q * k, C[2] - .034 + c * (.066 + .010 * (1 - u * u)) * Math.pow(q, .7) * (k > .99 ? 1 : .92)]; };
  const as = range(-Math.PI / 2, Math.PI / 2, n - 1), prim = sw('primary'); b.set(H.paint, 'primary', part);
  b.grid(xs.length, n, (i, j) => at(xs[i], as[j]), { from: C, crease: 60, uv: (_i, j) => (j < 4 ? sw('carbon') : prim) }); for (const s of [-1, 1]) b.fan(as.map((a) => at(s, a)), { dir: [s, 0, 0], uv: () => prim });
  // rim of the opening, rolled in
  const loop = [...xs.map((u) => at(u, Math.PI / 2)), ...[...xs].reverse().map((u) => at(u, -Math.PI / 2))], R = [[0, 1, 0], [-.0018, .992, 0], [-.0022, .975, 0], [-.0008, .955, 0], [.008, .945, 0]] as const; b.set(H.gloss, 'black', part); b.grid(R.length, loop.length + 1, (i, j) => { const p = loop[j % loop.length], [dz, k] = R[i]; return [C[0] + (p[0] - C[0]) * k, C[1] + (p[1] - C[1]) * (k - (1 - k) * 1.4), p[2] + dz]; }, { dir: [0, 0, -1], crease: 50 });
  b.set(H.glass, 'mirror', part); b.fan(loop.map((p): V3 => [C[0] + (p[0] - C[0]) * .95, C[1] + (p[1] - C[1]) * .90, C[2] - .0285 + Math.abs(p[0] - C[0]) * .03]), { dir: [0, 0, -1] });
  // blades
  b.set(H.carbon, 'carbon', part); const base = add(K.at(.70, .175), [.012, .002, 0]); b.leg([.478, .734, .662], base, .020, .0036, 7); b.leg([.598, .730, .650], [.602, .640, .600], .017, .0032, 5);
  b.set(H.titan, 'titan', part); b.screw(add([.540, .7525, .655], [0, .0315, .004]), [0, 1, .05], .0038); void SWATCHES;
}

/** helmet, shoulders, belts */
export function driver(b: Hero) { sit(b, (s, c, p) => b.set(s, c, p), 0, 2, 'person'); }

/** steering wheel with arms: turned by the vertex shader (arms.ts) */
export function cockpit(b: Hero) {
  sit(b, (s, c, p) => b.set(s, c, p), 0, 1, 'wheel');
  const S = wheelPoint, N = STEER_AXIS, out = mul(N, 1), P = Part.Steer, knob = (x: number, y: number, r: number, h: number, c: 'btn1' | 'btn2' | 'btn3' | 'accent' | 'white') => { b.set(H.satin, 'black', P); b.lathe(S(x, y, .012), out, [[0, r], [h, r * .94], [h, r * .2], [h, 0]], 14, { crease: 30 }); b.set(H.gloss, c, P); b.grid(2, 2, (i, j) => S(x + (i - .5) * r * .26, y + j * r * .84, .0123 + h), { dir: out }); };
  // rotary switches, edge of the front plate, shift paddles behind, plug of the cable
  for (const [x, y, c] of [[-.040, -.032, 'btn1'], [.040, -.032, 'btn3'], [0, -.026, 'white']] as const) knob(x, y, .0092, .007, c);
  b.set(H.carbon, 'carbon', P); const edge: [number, number][] = [[-.075, .062], [.075, .062], [.092, .040], [.092, -.030], [.070, -.062], [-.070, -.062], [-.092, -.030], [-.092, .040], [-.075, .062]]; b.pipe(edge.map(([x, y]) => S(x, y, .0105)), .0026, 6, false, N);
  b.set(H.satin, 'black', P); b.pipe([S(-.044, .0425, .013), S(.044, .0425, .013), S(.044, -.0145, .013), S(-.044, -.0145, .013), S(-.044, .0425, .013)], .0019, 6, false, N);
  b.both(() => { b.set(H.carbon, 'carbon', P); b.plate((u, v) => S(.050 + u * .046, .030 - v * .040 + u * .006, -.030 - u * .006), [0, .3, .6, .9, 1], [0, .2, .8, 1], .0034, mul(N, 1), flat, flat); b.set(H.titan, 'titan', P); b.pipe([S(.048, .012, -.014), S(.052, .012, -.030)], .0045, 8, true, N); });
  b.set(H.titan, 'titan', P); b.lathe(S(0, 0, -.016), mul(N, -1), [[0, .034], [.010, .034], [.012, .030], [.022, .030], [.024, .026]], 20); void curve; void Fx;
}
