/** What closes the back of the car: air intake with the camera on it, engine cover with its fin, the two sidepods. */
import { ISL, sw, uvIn } from '../layout';
import { Fx, Kind, Part, add, curve, mix3, mul, norm, range, type V3 } from '../mesh';
import { CHARGE, COVER, PIPE, POD, finTop, smooth } from '../shape';
import { H, Hero, SKIN, flat, steps } from './builder';
import { coverEnd, podLow, podTop } from './cuts';
import { ST } from './stickers';

const K = SKIN.cover, Q = SKIN.pod, TAU = Math.PI * 2;
/** the cover begins here, a little further back low down */
const SPLIT = -.20, LEAN = .07;
const ACROSS = [0, .25, .5, .66, .78, .88, .96, 1.04, 1.14, 1.28, 1.45, 1.6, 1.85, 2.1, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.2, 4.5, 4.75, 5];
const round = (z: number, v: number) => (v <= 1.6 ? v : 1.6 + ((coverEnd(z) - 1.6) * (v - 1.6)) / 3.4), lean = (v: number) => LEAN * (v / 5) ** 2;
/** metres from the centre line to the lower edge of the cover */
const low = (z: number) => COVER.girth(z, coverEnd(z));
const into = { off: .007, surf: H.matt, swatch: 'carbon' } as const;

/** intake above the driver's head; stays on the survival cell */
export function airbox(b: Hero) {
  const zs = [0, -.012, -.03, -.05, -.075, -.10, -.13, -.16, -.185, SPLIT], at = (z: number, v: number): V3 => { const q = z - (lean(v) * z) / SPLIT; return COVER.at(q, round(q, v)); };
  const cy = .867, hw = .088, hh = .065, n = 44, mouth = (a: number, k: number, z: number): V3 => { const s = Math.sin(a), c = Math.cos(a), y = Math.sign(s) * Math.pow(Math.abs(s), .8), t = (1 - y) / 2; return [Math.sign(c) * Math.pow(Math.abs(c), .75) * hw * (1 - .22 * t) * k, cy + y * hh * k, z]; };
  b.both((L) => {
    const I = L ? ISL.coverL : ISL.coverR; b.set(H.paint, 'primary'); const uv = (z: number, v: number) => { const q = z - (lean(v) * z) / SPLIT; return uvIn(I, q, COVER.girth(q, round(q, v))); };
    b.skin(at, zs, ACROSS, { from: [0, .7, -.1], group: 'air', edges: [false, true, false, true], r: .0035, gap: .0035, deep: .012, uv, inner: into });
    // the front of it, drawn into the mouth over a soft lip
    const half = range(Math.PI / 2, -Math.PI / 2, ACROSS.length - 1), F = (i: number, j: number): V3 => { const q = at(0, ACROSS[j]), r = mouth(half[j], 1, 0), k = [0, .12, .3, .5, .7, .86, .95, 1, .985, .95, .93][i], z = [0, .004, .008, .011, .013, .0125, .0105, .006, .001, -.006, -.02][i], open = 1 - Math.max(0, Math.min(1, (ACROSS[j] - 2.2) / 1.6)); return i < 8 ? add(mix3(q, r, k), [0, 0, z * (.35 + .65 * open)]) : mouth(half[j], k, z); };
    b.grid(11, ACROSS.length, F, { dir: [0, 0, 1], group: 'air', crease: 80, uv: (_i, j) => uvIn(I, 0, COVER.girth(0, round(0, ACROSS[j]))) });
    // ── panel behind the helmet
    b.set(H.matt, 'carbon'); b.grid(2, 9, (i, j) => { const q = at(0, 3 + (2 * j) / 8); return i ? [0, q[1] - .006, -.006] : add(q, [0, 0, -.002]); }, { dir: [0, 0, 1] });
    b.screws(K, [[-.168, .05], [-.172, .18], [-.178, .30]], .005, Fx.Turn); b.screws(K, [[-.045, .115], [-.10, .115]], .0042);
  });
  // the duct, and the leg of the roll hoop that parts the air
  b.set(H.matt, 'carbon'); b.grid(7, n + 1, (i, j) => { const k = [.93, .92, .90, .87, .82, .76, .70][i], z = [-.02, -.05, -.09, -.13, -.17, -.21, -.255][i], p = mouth((j / n) * TAU, k, z); return [p[0], p[1] - [0, 0, .002, .006, .014, .026, .04][i], p[2]]; }, { crease: 60, flip: true });
  b.set(H.hole, 'black'); b.fan(range(0, TAU, n).slice(0, n).map((a) => add(mouth(a, .705, -.25), [0, -.039, 0])), { dir: [0, 0, 1] });
  b.set(H.carbon, 'carbon'); b.plate((z, v) => [0, cy - .058 + .116 * v, z], [-.022, -.05, -.10, -.16], [0, .3, .7, 1], .010, [1, 0, 0], flat, flat, { edges: [true, false, false, false] });

  // switches the marshals look for
  for (const s of [1, -1] as const) for (const [g, r, round] of [[.222, ST.fire, true], [.268, ST.spark, false]] as const) { const p = K.at(-.115, g), m = K.n(-.115, g); b.sticker([p[0] * s, p[1], p[2]], [m[0] * s, m[1], m[2]], [0, 1, 0], .032, .032, r, round); }

  // ── camera on top, and the small ones in its sides
  const body = [-1, -.99, -.95, -.86, -.70, -.45, -.2, 0, .2, .45, .70, .86, .95, .99, 1]; b.set(H.satin, 'camA'); const cam = { uv: () => sw('camA'), uv1: () => sw('camB') };
  b.grid(body.length, 23, (i, j) => { const u = body[i], e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 6)), .4), a = (j / 22) * TAU, c = Math.cos(a), s = Math.sin(a); return [u * .088, 1.0 - .003 * u * u + s * .0135 * (.25 + .75 * e), -.10 + (c > 0 ? c * .034 : c * .046) * (.35 + .65 * e)]; }, { from: [0, 1, -.10], crease: 60, ...cam });
  b.sweep([[0, .948, -.10], [0, .965, -.10], [0, .982, -.10], [0, .992, -.10]], 20, (k, a) => { const c = Math.cos(a), s = Math.sin(a), f = 1 + .5 * (1 - k) ** 3; return [c * (c > 0 ? .044 : .066) * f, s * .0125 * f]; }, [0, 0, 1], { crease: 70, ...cam });
  for (const x of [-.060, .060]) { b.set(H.gloss, 'black'); b.lathe([x, 1.0, -.072], [0, 0, 1], [[0, .0115], [.008, .0115], [.010, .0100], [.010, .0078], [.006, .0070]], 18); b.set(H.glass, 'visor'); b.screw([x, 1.0, -.0655], [0, 0, 1], .0066, Fx.None); }
  b.set(H.rubber, 'black'); b.leg([0, 1.012, -.118], [0, 1.050, -.124], .007, .0016, 3); b.set(H.satin, 'black'); for (const x of [-.03, .03]) b.screw([x, 1.0136, -.103], [0, 1, 0], .0036);
}

/** cover with fin and, by battery and engine, charge lights and ears */
export function cover(b: Hero, engine: number, battery: number) {
  const zs = steps([SPLIT, -.5, -1.3, -2.0], .042), soft = (z: number) => Math.max(0, Math.min(1, (z + .62) / (SPLIT + .62))), at = (z: number, v: number): V3 => { const q = z - lean(v) * soft(z); return COVER.at(q, round(q, v)); };
  b.both((L) => {
    const I = L ? ISL.coverL : ISL.coverR, uv = (z: number, v: number) => { const q = z - lean(v) * soft(z); return uvIn(I, q, COVER.girth(q, round(q, v))); };
    b.set(H.paint, 'primary'); b.skin(at, zs, ACROSS, { from: [0, .4, -.9], group: 'cover', edges: [true, true, false, true], r: .0035, gap: .0035, deep: .010, uv, inner: into });
    // ── fasteners along the edges, louvres where the heat comes out
    b.screws(K, [[-.232, .05], [-.238, .17], [-.248, .29]], .005, Fx.Turn); b.screws(K, range(-.36, -1.42, 8).map((z) => [z, low(z) - .022]), .005, Fx.Turn); b.screws(K, [[-1.58, .20], [-1.58, .27], [-1.80, .18], [-1.80, .25], [-1.965, .05], [-1.965, .13], [-1.965, .20]], .0042);
    b.seam(K, [[-1.70, 0], [-1.70, .30]], .0065);
    b.set(H.paint, 'primary'); for (let i = 0; i < 9; i++) { const z = -.64 - i * .064, g = Math.min(low(z) - .045, .40 - i * .012); b.gill(K, z, g, z + .030, g - .098, .0105, .036); }

    // ── fin
    const N0 = -1.12, N1 = -1.66, cols: [number, number][] = [[-.36, -.36], [-.42, -.42], [-.50, -.50], [-.6, -.6], [-.72, -.72], [-.86, -.86], [-1, -1], [N0, N0], [-1.26, -1.26], [-1.39, -1.39], [-1.53, -1.53], [N1, N1], [-1.78, -1.71], [-1.86, -1.752], [-1.885, -1.765]], vs = [0, .02, .05, .12, .3, .55, .8, .93, .98, 1], X = [.030, .0185, .0135, .0112, .0100, .0085, .0068, .0055, .0042, .0006];
    const f = (c: [number, number], j: number): V3 => { const v = vs[j], z = c[0] + (c[1] - c[0]) * v, y0 = COVER.at(c[0], 0)[1] - .0025, y1 = Math.max(finTop(z), y0 + .001), h = y1 - y0, e = c === cols[cols.length - 1] ? .22 : c === cols[cols.length - 2] ? .75 : 1, x = X[j] * e; return [Math.min(x, .004 + h * .6), y0 + h * v + (j === 0 ? -Math.min(.003, h) : 0), z]; };
    const strip = (from: number, to: number, num: boolean) => b.grid(to - from + 1, vs.length, (i, j) => f(cols[from + i], j), { dir: [1, 0, 0], group: 'fin', crease: 60, uv: (i, j, p) => { const d = f(cols[from + i], 0)[1] - f(cols[from + i], j)[1]; return uvIn(num ? (L ? ISL.finL0 : ISL.finR0) : I, p[2], d); }, uv1: num ? (i, j, p) => uvIn(L ? ISL.finL1 : ISL.finR1, p[2], f(cols[from + i], 0)[1] - f(cols[from + i], j)[1]) : undefined });
    b.set(H.paint, 'primary'); strip(0, 7, false); strip(7, 11, true); strip(11, cols.length - 1, false); b.set(H.carbon, 'carbon'); b.grid(2, vs.length, (i, j) => { const p = f(cols[cols.length - 1], j); return i ? [0, p[1], p[2] - .0008] : p; }, { dir: [0, 0, -1] });
    for (const z of [-.72, -.95, -1.74]) { const y = COVER.at(z, 0)[1] + .020; b.screw([.0124, y, z], [1, .1, 0], .0036, Fx.Torx, uvIn(I, z, -.02)); }

    // ── charge lights: a strip under glass
    const [len, tall] = CHARGE[battery] ?? CHARGE[0]; if (len > 0) {
      const m = Math.max(10, Math.round(len / .03)), z0 = -.245, G = (z: number, q: number, h: number): V3 => { const g = COVER.girth(z, 1.46) + (q - .5) * tall * .16; return add(K.at(z, g), mul(K.n(z, g), h)); };
      b.set(H.gloss, 'black'); b.grid(m + 1, 5, (i, j) => G(z0 + .006 - ((len + .012) * i) / m, -.14 + (1.28 * j) / 4, [.0004, .0026, .0030, .0026, .0004][j]), { dir: [1, .7, 0], crease: 40 });
      b.set({ rough: .2, metal: 0, kind: Kind.Charge + Math.max(0, battery - 1) }, 'black'); b.grid(m + 1, 3, (i, j) => { const p = G(z0 - (len * i) / m, j / 2, .0036); return p; }, { dir: [1, .7, 0], crease: 80 });
    }
    // ── ears for the big turbo
    if (PIPE[engine]?.ears) {
      const path = smooth([[.158, .868, .030], [.166, .866, -.05], [.160, .860, -.16], [.143, .852, -.30], [.118, .842, -.46]], 5), w = curve([[0, .042], [.35, .044], [.7, .033], [1, .006]]), h = curve([[0, .052], [.35, .053], [.7, .040], [1, .008]]);
      b.set(H.paint, 'primary'); b.sweep(path, 26, (k, a) => [Math.cos(a) * w(k), Math.sin(a) * h(k)], [1, 0, 0], { crease: 70 });
      b.set(H.carbon, 'carbon'); const R = (k: number, z: number) => (a: number): V3 => [.158 + Math.cos(a) * .042 * k, .868 + Math.sin(a) * .052 * k, .030 + z], lips = [R(1, 0), R(1.03, .004), R(1, .009), R(.94, .008), R(.89, 0), R(.84, -.05), R(.7, -.12)]; b.grid(lips.length, 27, (i, j) => lips[i]((j / 26) * TAU), { dir: [0, 0, 1], crease: 60 }); b.set(H.hole, 'black'); b.fan(range(0, TAU, 20).slice(0, 20).map(R(.71, -.118)), { dir: [0, 0, 1] });
    }
  });
  // antennas, and the dark of the engine bay behind the rear edge
  b.set(H.rubber, 'black'); b.leg([0, .944, -.30], [0, .990, -.312], .010, .0022, 3);
  b.set(H.hole, 'black'); const e = ACROSS.map((v) => at(-1.90, v)); b.fan([...e, ...e.slice(1).reverse().map((p): V3 => [-p[0], p[1], p[2]])].map((p) => [p[0] * .96, .38 + (p[1] - .38) * .96, -1.905]), { dir: [0, 0, -1] });
  b.sticker(add(K.at(-.33, .10), mul(K.n(-.33, .10), .0004)), K.n(-.33, .10), [0, 0, 1], .05, .0094, ST.serial2);
}

const ROUND = [0, .3, .6, .9, 1.2, 1.45, 1.65, 1.8, 1.95, 2.1, 2.25, 2.4, 2.6, 2.8, 2.95, 3.1, 3.25, 3.4, 3.6, 3.8, 4, 4.3, 4.65, 5, 5.3, 5.6, 5.8, 6];
const turn = (z: number, v: number) => (v < 2 ? podTop(z) + ((2 - podTop(z)) * v) / 2 : v <= 4 ? v : 4 + ((podLow(z) - 4) * (v - 4)) / 2);
/** sidepod of the side that is set */
export function pod(b: Hero) {
  const L = b.side > 0, I = L ? ISL.podL : ISL.podR, zs = [.62, .61, .595, .575, .55, .52, ...steps([.48, 0, -.8, -1.45], .05)], S = (z: number, v: number) => POD.at(z, turn(z, v)), uv = (z: number, v: number) => uvIn(I, z, POD.girth(z, turn(z, v)));
  b.set(H.paint, 'primary'); b.skin(S, zs, ROUND, { from: [.4, .3, -.3], group: 'pod', edges: [false, false, true, true], r: .0035, gap: .0035, deep: .010, uv, inner: into });
  // ── mouth: a round lip, walls that follow the skin back to the radiator
  const mid = (z: number): V3 => { const p = POD.at(z, 1.4), q = POD.at(z, 4.4); return [.52, (p[1] + q[1]) / 2, 0]; }, R = (z: number, v: number, k: number, dz: number): V3 => { const p = S(z, v), c = mid(z); return [c[0] + (p[0] - c[0]) * (1 - (1 - k) * .55), c[1] + (p[1] - c[1]) * k, p[2] + dz]; };
  const lip: [number, number][] = [[1, 0], [.994, .0055], [.975, .0095], [.950, .0105], [.925, .0085], [.908, .003], [.90, -.006]]; b.grid(lip.length, ROUND.length, (i, j) => R(.62, ROUND[j], ...lip[i]), { dir: [0, 0, 1], group: 'pod', crease: 80, uv: (_i, j) => uvIn(I, .66, POD.girth(.62, turn(.62, ROUND[j]))) });
  b.set(H.matt, 'carbon'); const back = [.614, .58, .53, .47, .40, .32, .24, .16, .08, .02]; b.grid(back.length, ROUND.length, (i, j) => R(back[i], ROUND[j], i ? .88 : .90, 0), { dir: [0, 0, 1], crease: 70, flip: undefined });
  // vanes that hold the lip and turn the air
  b.set(H.carbon, 'carbon'); b.plate((u, v) => { const z = .600 - u * .22; const lo = R(.60, 4.2, .90, 0)[1] - u * .05, hi = R(.60, 1.5, .90, 0)[1]; return [.565 + .012 * Math.sin(u * 2), lo + (hi - lo) * v, z]; }, [0, .15, .4, .7, 1], [0, .3, .7, 1], .007, [1, 0, 0], flat, flat, { edges: [true, true, false, false] });
  b.plate((u, v) => [.325 + v * .435, .534 - .012 * u, .575 - u * .16 - .035 * v], [0, .2, .6, 1], range(0, 1, 6), .006, [0, 1, 0], flat, flat, { edges: [true, true, false, false] });
  // ── what opens, and with what
  const g0 = (z: number) => POD.girth(z, podTop(z)), g1 = (z: number) => POD.girth(z, podLow(z)); b.seam(Q, [[.47, g0(.47) + .004], [.47, .47], [.43, .74], [.43, g1(.43) - .01]], .007); b.seam(Q, [[-.78, g0(-.78) + .004], [-.80, g1(-.80) - .01]], .007);
  b.screws(Q, range(.36, -1.30, 11).map((z) => [z, g0(z) + .020]), .005, Fx.Turn); b.screws(Q, range(.30, -1.25, 10).map((z) => [z, g1(z) - .022]), .0045, Fx.Turn); for (const z of [.445, .495]) b.screws(Q, [[z, .20], [z, .33]], .0045); for (const z of [-.755, -.81]) b.screws(Q, [[z, g0(z) + .10], [z, g0(z) + .22], [z, g0(z) + .34]], .0045);
  // louvres on the slope to the rear
  b.set(H.paint, 'primary'); for (let i = 0; i < 6; i++) { const z = -.86 - i * .058, g = g0(z) + .035; b.gill(Q, z, g, z + .018, g + .105 - i * .006, .009, .034); }
  const p = Q.at(.20, g0(.20) + .05), n = Q.n(.20, g0(.20) + .05); b.sticker(p, n, [0, 0, 1], .05, .0125, ST.step); { const z = .05, g = g1(z) - .06; b.sticker(Q.at(z, g), Q.n(z, g), [0, 1, 0], .032, .032, ST.lift); }
  // seal in the joint to the car
  b.set(H.rubber, 'black'); b.pipe(steps([.50, 0, -.8, -1.42], .05).map((z) => add(POD.at(z, podTop(z)), [-.001, -.0035, 0])), .0048, 6);
  // tube that stays the body against the floor
  b.part = Part.Body; const a = Q.at(-.52, .62), c: V3 = [.772, .050, -.56]; b.set(H.titan, 'titan'); b.pipe([a, mix3(a, c, .5), c], .0036, 8); b.nut(c, [0, 1, 0], .007, .007); b.nut(add(a, [-.002, 0, 0]), norm([1, -.2, 0]), .0065, .006);
}
