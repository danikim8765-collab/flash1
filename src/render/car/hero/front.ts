/** The front of the car up close: nose and front wing. */
import { ISL, uvIn } from '../layout';
import { Fx, Part, add, curve, mix3, mul, norm, range, type UV, type V3 } from '../mesh';
import { END, FRONT_WINGS, endX, stack, type FrontWing } from '../front-wings';
import { MONO, foil } from '../shape';
import { H, Hero, SKIN, flat, steps, type SkinOpt } from './builder';
import { ST } from './stickers';

/** the nose comes off here, just ahead of the front suspension; where the number panel is */
export const JOINT = 2.36, NUM: [number, number] = [2.02, 2.58];
const K = SKIN.mono, MID: V3 = [0, .30, 2.3];
/** places round the survival cell: where a section bends most there are more */
export const ROUND = [0, .2, .4, .55, .68, .8, .9, 1, 1.1, 1.22, 1.36, 1.55, 1.75, 1.95, 2.15, 2.35, 2.55, 2.75, 2.95, 3.15, 3.4, 3.7, 4];
/** a stretch of the skin of nose or survival cell on one side; the number panel on its back has an island of its own in the livery */
export function tub(b: Hero, zs: readonly number[], o: Pick<SkinOpt, 'edges' | 'r' | 'gap' | 'deep' | 'inner'> = {}) {
  const S = (z: number, t: number) => MONO.at(z, t), L = b.side > 0, q = { from: MID, group: 'tub', crease: 50, ...o, uv: (z: number, t: number) => uvIn(L ? ISL.monoL : ISL.monoR, z, MONO.girth(z, t)) }, E = 1e-6;
  for (const k of [0, 1, 2]) {
    const part = zs.filter((z) => (k === 0 ? z >= NUM[1] - E : k === 1 ? z <= NUM[1] + E && z >= NUM[0] - E : z <= NUM[0] + E)); if (part.length < 2) continue;
    const ends: SkinOpt['edges'] = [!!o.edges?.[0] && part[0] === zs[0], !!o.edges?.[1] && part[part.length - 1] === zs[zs.length - 1], false, false];
    if (k !== 1) { b.skin(S, part, ROUND, { ...q, edges: ends }); continue; }
    b.skin(S, part, ROUND.filter((t) => t >= 1), { ...q, edges: ends }); b.skin(S, part, ROUND.filter((t) => t <= 1), { ...q, edges: ends, uv: (z, _t, p) => uvIn(ISL.num0, p[0] * b.side, z), uv1: (z, _t, p) => uvIn(ISL.num1, p[0] * b.side, z) });
  }
}
/** a place on the survival cell on either side, and the way out of it */
export const spot = (z: number, g: number, s: 1 | -1 = 1): [V3, V3] => { const a = K.at(z, g), m = K.n(z, g); return [[a[0] * s, a[1], a[2]], [m[0] * s, m[1], m[2]]]; };

export function nose(b: Hero) {
  b.both(() => {
    b.set(H.paint, 'primary'); tub(b, [2.955, 2.9535, 2.951, 2.9475, 2.943, 2.936, 2.926, 2.912, 2.895, 2.87, 2.84, 2.80, ...steps([2.76, NUM[1], JOINT], .05)], { edges: [false, true, false, false], r: .003, gap: .0035, deep: .014, inner: { off: .012, surf: H.matt, swatch: 'carbon' } });
    // what holds it on, and the cap over the ballast
    b.screws(K, [[JOINT + .026, .05], [JOINT + .026, .15], [JOINT + .026, .25], [JOINT + .026, .345]], .0068);
    b.seam(K, [[2.662, 0], [2.662, .082], [2.69, .118], [2.80, .112], [2.832, .085], [2.84, 0]], .0062); b.screws(K, [[2.678, .05], [2.705, .102], [2.79, .099], [2.825, .045]], .0042, Fx.Turn);
    // camera housing low on the side
    b.set(H.carbon, 'carbon'); const q = K.at(2.47, .235), m = K.n(2.47, .235);
    b.sweep(range(0, 1, 8).map((t) => add(add(q, mul(m, .019)), [0, -.010 * t, .052 - .104 * t])), 14, (t, a) => { const r = Math.pow(Math.sin(Math.min(1, .12 + t * .95) * Math.PI * .62), .55); return [Math.cos(a) * .0125 * r, Math.sin(a) * .0145 * r]; }, [1, 0, 0], { caps: true });
    b.leg(add(q, mul(m, -.004)), add(q, mul(m, .014)), .020, .0045, 2); b.set(H.glass, 'black'); b.screw(add(add(q, mul(m, .019)), [0, .0, .0535]), [0, 0, 1], .0075, Fx.None, undefined, .001);
    // flange of the joint
    b.set(H.titan, 'titan'); for (const t of [.55, 1.5, 2.5, 3.3]) { const p = MONO.at(JOINT + .03, t); b.pipe([[p[0] * .86, p[1] + (.28 - p[1]) * .12, JOINT + .05], [p[0] * .86, p[1] + (.28 - p[1]) * .12, JOINT - .012]], .008, 10, true); }
  });
  // opening in the tip that cools the driver
  const hole = (r: number, a: number): V3 => { const x = Math.cos(a) * .0225 * r, y = .1865 + Math.sin(a) * .0098 * r; return [x, y, 2.9562 - x * x * 1.2 - Math.abs(y - .1865) * .15]; };
  b.set(H.hole, 'black'); b.fan(range(0, Math.PI * 2, 18).slice(0, 18).map((a) => hole(.95, a)), { dir: [0, 0, 1] }); b.set(H.carbon, 'carbon'); b.pipe(range(0, Math.PI * 2, 24).map((a) => hole(1, a)), .0016, 6, false, [0, 0, 1]);
  // small print
  for (const s of [1, -1] as const) { b.sticker(...spot(JOINT + .06, .27, s), [0, 1, 0], .056, .028, ST.plate); b.sticker(...spot(2.63, .262, s), [0, 1, 0], .022, .022, ST.tow); } b.sticker(...spot(JOINT + .15, .27), [0, 1, 0], .052, .0098, ST.serial); b.sticker(...spot(2.86, .175), [0, 1, 0], .019, .019, ST.code);
}

/** the wing with its endplates and the pylons it hangs on. `F`: any entry of the list, also one that is not in it yet */
export function frontWing(b: Hero, F: FrontWing) {
  const P = stack(F, F.el, steps([0, .1, .15, .23, .32, .42, .53, .64, .75, .85, .9315], .028)), T = .085, C = .09;
  const thick = (k: number) => (k ? .075 : .1), on = (k: number, x: number, q: number, s: number): V3 => { const sec = P[k].sec; let i = 0; while (i < sec.length - 2 && sec[i + 1].x < x) i++; const u = Math.max(0, Math.min(1, (x - sec[i].x) / Math.max(1e-6, sec[i + 1].x - sec[i].x))); return foil({ x, le: mix3(sec[i].le, sec[i + 1].le, u), te: mix3(sec[i].te, sec[i + 1].te, u) }, q, s, thick(k), C); };
  /** the flaps turn here: inboard of it they are fixed */
  const split = .262; void T;
  b.both((L) => {
    const W = L ? Part.WingL : Part.WingR, outer = (x: number) => (x > .315 ? W : Part.Body), I = ISL.fwing;
    P.forEach(({ plane, sec }, k) => {
      const s = k ? sec.filter((q, i) => q.x > .1001 || (sec[i + 1]?.x ?? 1) > .1001) : sec, cut = s.findIndex((q) => q.x >= .315), halves = [s.slice(0, cut + 1), s.slice(cut)];
      halves.forEach((h, e) => {
        const part = e ? W : Part.Body, tint = plane?.tint; b.part = part;
        b.aerofoil(h, 10, thick(k), C, () => { b.set(H.paint, tint ?? 'primary', part); return tint ? undefined : (p: V3): UV => uvIn(I, p[0] * b.side, p[2]); }, () => { b.set(H.carbon, 'carbon', part); return undefined; }, { group: 'w' + k, ends: [e === 0 && k > 0, e === 1] });
      });
      if (!k) return;
      // the line between the fixed and the moving part of a flap, and a lip on its rear edge
      const z = P[k].sec; b.set(H.hole, 'black', Part.Body); b.grid(9, 2, (i, j) => add(on(k, split + (j - .5) * .0032, .03 + (i / 8) * .96, 1), [0, .0005, 0]), { dir: [0, 1, .2], crease: 90 }); void z;
      const last = k === P.length - 1; if (last) for (const [x0, x1, part] of [[split + .006, .315, Part.Body], [.315, .925, W]] as const) { b.set(H.carbon, 'carbon', part); const xs = range(x0, x1, x1 > .5 ? 14 : 2); b.grid(xs.length, 4, (i, j) => { const e = on(k, xs[i], 1, 1), f = on(k, xs[i], .97, 1), u = norm([0, f[2] - e[2], e[1] - f[1]]), h = [0, .0075, .0075, 0][j]; return add(add(e, mul(u, h)), [0, 0, j < 2 ? 0 : -.0014]); }, { dir: [0, 0, 1], crease: 30 }); }
    });
    // brackets across the slots
    for (let k = 1; k < P.length; k++) for (const x of [.19, .385, .60, .80]) {
      const a = on(k - 1, x, .80, 1), c = on(k - 1, x, .985, 1), d = on(k, x, .05, -1), e = on(k, x, .24, -1); b.set(H.alu, 'steel', outer(x)); b.shade = .8;
      for (const s of [-1, 1]) b.fan([add(a, [s * .0011, -.001, 0]), add(c, [s * .0011, -.001, 0]), add(e, [s * .0011, .001, 0]), add(d, [s * .0011, .001, 0])], { dir: [s, 0, 0] });
      b.grid(2, 2, (i, j) => add(i ? d : a, [(j - .5) * .0022, 0, .0004]), { dir: [0, .5, 1] }); b.shade = 1;
      b.set(H.carbon, 'carbon', outer(x)); const f = on(k, x, .16, 1), g = on(k, x, .24, 1), n = norm([0, f[2] - g[2], g[1] - f[1]]); b.screw(f, n, .0036, Fx.Torx, undefined, .0005);
    }
    // the screw that sets the angle of the flaps
    if (P.length > 2) { const k = P.length - 1, a = on(k - 1, split + .022, .5, 1), c = on(k, split + .022, .55, 1); b.set(H.titan, 'titan'); b.pipe([add(a, [0, .002, 0]), add(mix3(a, c, .5), [0, .012, .004]), add(c, [0, .006, 0])], .0034, 8); b.nut(add(c, [0, .005, 0]), norm([0, .8, .6]), .0062, .006); b.nut(add(a, [0, .001, 0]), norm([0, 1, .1]), .006, .005); }

    // ── endplate
    const EP = L ? Part.EndplateL : Part.EndplateR, ht = curve(F.end ?? END), zs = [2.862, 2.852, 2.838, 2.818, 2.79, 2.755, 2.715, 2.67, 2.62, 2.565, 2.51, 2.455, 2.41, 2.372], vs = [0, .07, .16, .3, .45, .6, .74, .87, .95, 1], E = (z: number, v: number): V3 => [endX(F, z, v), .048 + (ht(z) - .048) * v, z - .012 * v];
    b.plate(E, zs, vs, .0085, [1, 0, 0], () => { b.set(H.paint, 'primary', EP); return (_z, _v, p) => uvIn(L ? ISL.fwEndL : ISL.fwEndR, p[2], p[1]); }, () => { b.set(H.carbon, 'carbon', EP); return undefined; }, { crease: 40 });
    // where the planes are screwed on
    P.forEach(({ sec }, k) => { const e = sec[sec.length - 1]; for (const q of k ? [.3, .72] : [.16, .5, .84]) { const c = mix3(e.le, e.te, q), y = c[1] - .004, v = (y - .048) / (ht(c[2]) - .048); if (v < .08 || v > .93) continue; b.set(H.paint, 'primary', EP); const p = E(c[2], v); b.screw([p[0] + .00425, p[1], p[2]], [1, .02, .03], .0045, Fx.Torx, uvIn(L ? ISL.fwEndL : ISL.fwEndR, p[2], p[1]), .0008); } });
    // foot of the endplate: a shallow tunnel outside, a rubbing strip under it
    b.set(H.carbon, 'carbon', EP); const X0 = (z: number) => endX(F, z, 0), wide = curve([[2.37, .030], [2.5, .034], [2.68, .030], [2.80, .014], [2.85, .002]]), fz = [2.85, 2.82, 2.78, 2.73, 2.67, 2.60, 2.53, 2.46, 2.40, 2.37];
    b.plate((z, v) => { const a = v * 2.1, w = wide(z); return [X0(z) - .012 + (w + .012) * v, .0475 + Math.sin(a) * w * .42 - v * v * .004, z]; }, fz, [0, .18, .36, .54, .7, .85, 1], .0035, [0, 1, 0], flat, flat, { crease: 50 });
    b.plate((z, v) => [X0(z) - .055 * v * Math.min(1, (2.86 - z) * 8), .0462, z], fz, [0, .5, 1], .0035, [0, 1, 0], flat, flat); b.set(H.titan, 'titan', EP); b.block([.915, .0415, 2.60], [.016, 0, 0], [0, .0025, 0], [0, 0, .17], .0015);
    // winglets on the outside
    for (let k = 0; k < (F.canards ?? 0); k++) { const y = .125 + k * .055, z0 = 2.70 - k * .07; b.plate((u, v) => { const z = z0 - u * .19; return [endX(F, z, .5) + .004 + v * (.018 + .018 * u), y + u * u * .058 - v * .006, z]; }, range(0, 1, 7), [0, .4, .8, 1], .0036, [0, 1, 0], () => { b.set(H.paint, 'accent', EP); return undefined; }, () => { b.set(H.carbon, 'carbon', EP); return undefined; }, { crease: 60 }); }
    // what the engineers look at afterwards: an infrared sensor for the tyre behind, lines for the camera
    b.set(H.gloss, 'black', EP); const ir = E(2.40, .93); b.block(add(ir, [-.011, -.004, 0]), [.0065, 0, 0], [0, .0085, 0], [0, 0, .013], .0025); b.set(H.glass, 'visor', EP); b.screw(add(ir, [-.011, -.004, -.0132]), [0, 0, -1], .0045, Fx.None);
    // pylons
    b.set(H.carbon, 'carbon'); const ny = (z: number) => MONO.at(z, MONO.segs - .55)[1]; b.plate((u, v) => { const z = 2.868 - u * .125 - v * .01, lo = on(0, .074, Math.min(.96, Math.max(.02, (2.888 - z) / .15)), 1)[1] - .003; return [.0735 + .004 * v, lo + (ny(z) + .012 - lo) * v, z]; }, range(0, 1, 8), [0, .5, 1], .0078, [1, 0, 0], flat, flat, { edges: [true, true, false, false] });
  });
  b.part = Part.Body; b.set(H.titan, 'titan'); for (const s of [1, -1] as const) for (const z of [2.84, 2.775]) b.nut([s * .0735 + s * .0045, .1475, z], [s, 0, 0], .0042, .003);
  const q = on(0, .36, .45, 1); b.sticker(add(q, [0, .0006, 0]), norm([0, 1, .12]), [0, 0, 1], .05, .0094, ST.serial); void FRONT_WINGS;
}
