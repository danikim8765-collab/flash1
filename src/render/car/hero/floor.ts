/** Floor with its edge, the boards that turn the wake of the front wheels inwards, plank and diffuser. */
import { Fx, Part, add, curve, norm, range, type V3 } from '../mesh';
import { floorEdge, floorY } from '../shape';
import { H, Hero, flat, steps } from './builder';
import { ST } from './stickers';

const curl = curve([[-1.02, 0], [-.85, .020], [.3, .018], [.55, 0]]), T = .009;
const top = (z: number, k: number): V3 => { const x = floorEdge(z) * k, q = Math.max(0, (k - .88) / .12); return [x, floorY(z) + curl(z) * q * q - T / 2, z]; };

export function floor(b: Hero) {
  const zs = [1.015, 1.0, .975, .94, .90, .85, ...steps([.80, 0, -.98], .07), -1.02, -1.06, -1.10, -1.14, -1.18, -1.22, -1.27, ...steps([-1.33, -1.95], .06)], ks = [0, .15, .3, .45, .6, .72, .82, .88, .92, .955, .985, 1];
  b.both(() => {
    b.set(H.carbon, 'floor'); b.plate(top, zs, ks, T, [0, 1, 0], flat, () => { b.set(H.matt, 'floor'); return undefined; }, { crease: 50, group: 'floor', edges: [true, true, false, true] });
    // ── edge: a wing of its own beside it, on small feet; the slot between them feeds the seal
    const E = (z: number, v: number): V3 => { const e = floorEdge(z); return [e - .004 + .047 * v, floorY(z) + .020 + .012 * v - .030 * v * v, z]; }; b.set(H.carbon, 'carbon'); b.plate(E, steps([.34, -.60], .07), [0, .25, .5, .75, 1], .004, [0, 1, 0], flat, flat, { crease: 60 });
    b.set(H.gloss, 'accent'); b.grid(15, 2, (i, j) => { const z = .33 - (i / 14) * .92, e = E(z, .90 + j * .07); return [e[0], e[1] + .0024, z]; }, { dir: [0, 1, 0] });
    b.set(H.alu, 'steel'); for (const z of [.27, .05, -.17, -.39, -.56]) { const a = top(z, .965), c = E(z, .18); b.block([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 + .006, z], [(c[0] - a[0]) / 2 + .012, .001, 0], [0, .0042, 0], [0, 0, .0016], .001); b.screw(add(c, [.006, .0022, 0]), [0, 1, 0], .0036); }
    // slats cut into the edge ahead of the rear wheel
    for (let k = 0; k < 4; k++) { const z = -.70 - k * .075; b.set(H.hole, 'black'); b.grid(6, 2, (i, j) => { const u = i / 5, p = top(z - u * .035 - j * .010, .905 + .075 * u); return [p[0], p[1] + T / 2 + .0008, p[2]]; }, { dir: [0, 1, 0] }); b.set(H.carbon, 'carbon'); b.plate((u, v) => { const p = top(z + .004 - u * .035, .905 + .075 * u); return [p[0], p[1] + T / 2 + v * .020 * Math.sin(.3 + u * 2.2), p[2] - v * .008]; }, [0, .25, .5, .75, 1], [0, .5, 1], .0026, [0, 0, 1], flat, flat); }
    // ── boards ahead of the sidepod: three blades along the edge, each starting behind the end of the one before it, tied by slats
    const way = (t: number): [number, number] => [.405 + .275 * t - .035 * t * t, .985 - .375 * t], tall = (t: number) => .205 - .060 * t, lean_ = (v: number) => .030 * v * v;
    for (let k = 0; k < 3; k++) {
      const s0 = k * .315, S = (u: number, v: number): V3 => { const t = s0 + u * .36, [x, z] = way(t), out = .024 * u * u - .004, top_ = tall(t) * (1 - .30 * (1 - u) ** 4 - .05 * u); return [x + out - lean_(v) * .8, .052 + top_ * v, z + out * .7 - .030 * v * (1 - u * .4)]; }, us = [0, .03, .10, .25, .45, .65, .85, .96, 1];
      b.set(H.carbon, 'carbon'); b.plate(S, us, [0, .2, .45, .7, .86, .96, 1], .0050, [.8, 0, .6], flat, flat, { crease: 50 });
      b.set(H.paint, 'accent'); b.grid(us.length, 2, (i, j) => { const p = S(us[i], .895 + j * .075); return [p[0] + .0024, p[1], p[2] + .0018]; }, { dir: [.8, 0, .6] });
      b.set(H.carbon, 'carbon'); for (const u of [.22, .78]) { const p = S(u, 0); b.block([p[0] - .006, p[1] + .0025, p[2]], [.011, 0, 0], [0, .0030, 0], [0, 0, .014], .0015); b.screw([p[0] - .010, p[1] + .0056, p[2]], [0, 1, 0], .0034); }
    }
    for (const h of [.42, .78]) { b.set(H.carbon, 'carbon'); b.plate((t, v) => { const [x, z] = way(.06 + t * .88), y = .052 + tall(.06 + t * .88) * h; return [x + .004 + v * .036 - lean_(h) * .8, y + v * .010 - v * v * .016, z + v * .026 - .030 * h]; }, range(0, 1, 8), [0, .5, 1], .0030, [0, 1, 0], flat, flat); }
    // fences under the leading edge
    b.shade = .6; b.set(H.matt, 'carbon'); for (let k = 0; k < 4; k++) b.plate((u, v) => { const z = 1.0 - k * .02 - u * .34; return [.155 + k * .075 + u * u * .09, .030 + (1 - u) * .026 + (floorY(z) - T - .030 - (1 - u) * .026) * v, z]; }, range(0, 1, 5), [0, .5, 1], .004, [1, 0, 0], flat, flat, { edges: [true, true, true, false] });
    b.shade = 1;
    // ── fasteners and small print on the upper side
    b.set(H.carbon, 'floor'); for (const z of [.62, .42, .2, -.05, -.30, -.55, -.80, -1.02]) { const p = top(z, .90); b.screw([p[0] - .045, p[1] + T / 2, z], [0, 1, 0], .0048, Fx.Turn); }
    { const p = top(.47, .93); b.sticker([p[0] - .01, p[1] + T / 2 + .0006, .47], [0, 1, 0], [1, 0, 0], .075, .0188, ST.step); }

    // ── diffuser: side wall, strakes, the lip at its end
    const wall = (x0: number, z0: number, y0: number, k: number, thick: number) => b.plate((z, v) => { const y1 = floorY(z) - T, lo = Math.min(y1 - .004, y0 + Math.max(0, -1.3 - z) * k); return [x0 + (x0 > .5 ? (floorEdge(z) - .545) * .8 : 0), lo + (y1 - lo) * v, z]; }, steps([z0, -1.96], .07), [0, .15, .5, 1], thick, [1, 0, 0], flat, flat, { crease: 50, edges: [true, true, true, false] });
    b.shade = .45; b.set(H.matt, 'carbon'); wall(.546, -1.16, .046, .05, .006); wall(.40, -1.36, .060, .15, .004); wall(.265, -1.36, .060, .17, .004); wall(.13, -1.36, .060, .19, .004); b.shade = 1;
    b.plate((x, v) => [x, .2955 + .020 * v, -1.944 - .010 * v], [0, .1, .2, .3, .4, .5, .546], [0, .5, 1], .0032, [0, .2, -1], flat, flat, { edges: [false, true, false, true] }); b.set(H.titan, 'titan'); for (const x of [.13, .30, .47]) b.pipe([[x, .303, -1.94], [x * .55, .332, -1.86]], .0035, 8);
  });
  // ── plank under it all: wood the rules measure, with titanium skids that throw the sparks
  b.part = Part.Body; b.set(H.satin, '#2b2119'); b.block([0, .0315, -.14], [.140, 0, 0], [0, .0095, 0], [0, 0, .99], .004); b.set(H.titan, 'titan'); for (const z of [.72, -.22, -1.02]) for (const x of [-.075, .075]) b.block([x, .0228, z], [.040, 0, 0], [0, .0022, 0], [0, 0, .060], .002);
  // bib: the front tip of the floor under the driver's legs, on its stay
  b.set(H.carbon, 'carbon'); b.plate((z, x) => [x, .052 + Math.max(0, z - .96) * .28, z], [1.10, 1.085, 1.05, .98, .86], range(-.145, .145, 8), .010, [0, 1, 0], flat, flat); b.set(H.titan, 'titan'); b.both(() => { b.leg([.045, .058, 1.055], [.045, .185, 1.10], .010, .0035, 3); b.nut([.045, .061, 1.055], norm([0, 1, .2]), .008, .007); });
}
