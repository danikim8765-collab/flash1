/** The back of the car: wing with its hinged flap, crash structure with the light on it, exhaust. */
import { ISL, uvIn, type Island } from '../layout';
import { Fx, Part, add, curve, mix3, norm, range, type UV, type V3 } from '../mesh';
import { PIPE, REAR, foil, smooth, type Section } from '../shape';
import { H, Hero, flat } from './builder';
import { ST } from './stickers';

const TAU = Math.PI * 2;
export function rearWing(b: Hero, v: number) {
  const W = REAR[v] ?? REAR[0], xs = [0, .05, .1, .15, .2, .25, .3, .34, .38, .41, .44, .4685], y0 = curve([[0, .728], [.2, .735], [.36, .762], [.468, .788]]);
  const main: Section[] = xs.map((x) => ({ x, le: [x, W.flat ?? y0(x) + W.dip * (1 - (x / .468) ** 2) + W.up * (x / .468) ** 2, W.z0], te: [x, W.te[0], W.te[1]] })), flap: Section[] = xs.map((x) => ({ x, le: [x, W.fl[0], W.fl[1]], te: [x, W.ft[0], W.ft[1]] }));
  const on = (s: Section[], x: number, q: number, k: number, t: number, c: number): V3 => { const i = Math.max(1, xs.findIndex((e) => e >= x)), a = s[i - 1], d = s[i], u = (x - a.x) / (d.x - a.x); return foil({ x, le: mix3(a.le, d.le, u), te: mix3(a.te, d.te, u) }, q, k, t, c, .0008); };
  const vMain = (q: number) => .20 + q * .24, vFlap = (q: number) => q * .2, pic = (I: Island, f: (q: number) => number) => (p: V3, q: number): UV => uvIn(I, p[0] * b.side, f(1 - q));
  // endplate: outline and how far out it is at each height
  const xe = curve([[.285, .512], [.42, .488], [.6, .479], [.80, .482], [.89, .478], [.94, .463], [.965, .435]]), zf = curve([[.285, -1.84], [.45, -1.90], [.6, -1.905], [.8, -1.865], [.9, -1.875], [.965, -1.94]]), zr = curve([[.285, -2.14], [.42, -2.165], [.52, -2.235], [.66, -2.322], [.9, -2.335], [.965, -2.328]]), ys = [.285, .33, .38, .43, .48, .53, .58, .63, .68, .73, .78, .83, .87, .90, .925, .945, .957, .965], lift = (y: number) => (y > .76 ? .76 + (y - .76) * W.top : y);
  const E = (u: number, y: number): V3 => { const a = zf(y) + W.fore * (y > .6 ? 1 : 0), e = zr(y) + W.cut * (y < .7 && y > .4 ? 1 : 0); return [xe(y), lift(y), a + (e - a) * u]; };
  b.both((L) => {
    b.set(H.paint, 'primary', Part.Rear); b.aerofoil(main, 14, .11, .12, () => { b.set(H.paint, 'primary', Part.Rear); return pic(ISL.rwFront, vMain); }, () => { b.set(H.paint, 'primary', Part.Rear); return pic(ISL.rwBack, vMain); }, { edge: .0008, ends: [false, true], group: 'rwm' });
    const fc = W.tint ?? 'primary'; b.aerofoil(flap, 12, .09, .10, () => { b.set(H.paint, fc, Part.Flap); return W.tint ? undefined : pic(ISL.rwFront, vFlap); }, () => { b.set(H.paint, fc, Part.Flap); return W.tint ? undefined : pic(ISL.rwBack, vFlap); }, { edge: .0008, ends: [false, true], group: 'rwf' });
    // lip on the rear edge of the flap, end blocks it turns in, guides across the slot
    b.set(H.carbon, 'carbon', Part.Flap); const fx = range(0, .462, 10); b.grid(fx.length, 4, (i, j) => { const e = on(flap, fx[i], 1, 1, .09, .10), d = on(flap, fx[i], .96, 1, .09, .10), n = norm([0, d[2] - e[2], e[1] - d[1]]), h = [0, .010, .010, 0][j]; return add(add(e, [n[0] * h, n[1] * h, n[2] * h]), [0, 0, j < 2 ? .0002 : -.0016]); }, { dir: [0, 0, 1], crease: 30 });
    b.set(H.titan, 'titan', Part.Flap); { const p = mix3(flap[11].le, flap[11].te, .9); b.lathe([.4690, p[1], p[2]], [1, 0, 0], [[0, .0115], [.0045, .0115], [.0052, .0098]], 18); }
    for (const x of [.16, .32]) { const a = on(main, x, .93, 1, .11, .12), c = on(flap, x, .10, -1, .09, .10); b.set(H.alu, 'steel', Part.Rear); b.block([x, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2 + .004], [.0012, 0, 0], [0, Math.abs(c[1] - a[1]) / 2 + .006, 0], [0, 0, .012], .0006); }

    // ── endplate
    const I = L ? ISL.rwEndL : ISL.rwEndR, J = L ? ISL.rwEndR : ISL.rwEndL, us = [0, .03, .10, .2, .35, .5, .65, .8, .9, .97, 1]; b.plate(E, us, ys, .0095, [1, 0, 0], () => { b.set(H.paint, 'primary', Part.Rear); return (_u, _y, p) => uvIn(I, p[2], p[1]); }, () => { b.set(H.paint, 'primary', Part.Rear); return (_u, _y, p) => uvIn(J, p[2], p[1]); }, { crease: 45, group: 'rwe' });
    b.set(H.carbon, 'carbon', Part.Rear); { const t = (p: V3): UV => uvIn(I, p[2], p[1]); for (const q of [.15, .5, .85]) { const c = mix3(main[11].le, main[11].te, q); b.screw([xe(c[1]) + .0052, c[1] - .008, c[2]], [1, .03, 0], .0046, Fx.Torx, t([0, c[1], c[2]])); } const c = mix3(flap[11].le, flap[11].te, .9); b.screw([xe(c[1]) + .0055, c[1], c[2]], [1, .06, 0], .0066, Fx.Torx, t([0, c[1], c[2]])); for (const y of [.315, .36, .405]) b.screw([xe(y) + .0055, y, mix3(E(.25, y), E(.75, y), .1)[2]], [1, .2, 0], .0048, Fx.Torx, t([0, y, -1.95])); }
    // light in its rear edge: housing, bar, glass
    const ly = .765 - (1 - W.top) * .05, lh = .085 * W.top; b.set(H.gloss, 'black', Part.Rear); b.block([.4835, ly, -2.334], [.0098, 0, 0], [0, lh + .008, -.003], [0, 0, .0085], .003); b.set(H.light, 'light', Part.Rear); b.grid(13, 3, (i, j) => [.4835 + (j - 1) * .0062, ly - lh + (i / 12) * lh * 2, -2.3430 - (j === 1 ? .0022 : 0) + .003 * (1 - i / 6)], { dir: [0, 0, -1], crease: 60 });
    for (let k = 0; k < W.gills; k++) { const y = .52 + k * .055, z = -2.10 - k * .012; b.plate((u, q) => [xe(y) + .003 + q * .023, y + q * .004 - u * .020, z + .085 - u * .170], [0, .2, .5, .8, 1], [0, .5, 1], .0045, [0, 1, 0], () => { b.set(H.paint, 'accent', Part.Rear); return undefined; }, () => { b.set(H.carbon, 'carbon', Part.Rear); return undefined; }); }
    // ── small wing low down, only with the part that has it
    if (W.beam) { const bx = range(0, .497, 8), s = (le: [number, number], te: [number, number]): Section[] => bx.map((x) => ({ x, le: [x, le[0] + x * .05, le[1]], te: [x, te[0] + x * .05, te[1]] })), accent = () => { b.set(H.paint, 'accent'); return undefined; }, dark = () => { b.set(H.carbon, 'carbon'); return undefined; }; b.aerofoil(s([.440, -2.085], [.495, -2.165]), 9, .1, .1, dark, dark, { ends: [false, false] }); b.aerofoil(s([.515, -2.15], [.585, -2.215]), 9, .1, .1, accent, accent, { ends: [false, false] }); }
    // ── swan neck: up in front of the wing and onto it from above
    b.set(H.carbon, 'carbon', Part.Body); const topY = on(main, .055, .35, 1, .11, .12), neck = smooth([[.055, .405, -1.885], [.055, .52, -1.872], [.055, .65, -1.868], [.055, .755, -1.885], [.055, topY[1] + .062, -1.930], [.055, topY[1] + .050, -1.985], [.055, topY[1] + .008, topY[2] - .035]], 4);
    b.sweep(neck, 20, (k, a) => { const c = Math.cos(a), s = Math.sin(a), w = .034 - .006 * Math.sin(k * 3.1); return [c * w * (c > 0 ? 1.15 : .9), s * .0068 * (c < 0 ? Math.pow(1 - c * c, .3) : 1)]; }, [0, 0, 1], { crease: 70, caps: true });
    b.set(H.titan, 'titan', Part.Rear); b.block([.055, topY[1] + .0035, topY[2] - .035], [.016, 0, 0], [0, .0035, 0], [0, 0, .040], .002); for (const d of [-.022, .022]) for (const s of [-1, 1]) b.screw([.055 + s * .0115, topY[1] + .0070, topY[2] - .035 + d], [0, 1, 0], .0036);
  });
  // ── what opens the flap: a cylinder in a fairing, its rod, the lever on the flap
  const big = W.pod, cy = Math.max(.835, W.ft[0] - .115) + (big - 1) * .012 + (v === 1 ? .012 : 0), A: V3 = [0, cy, -2.095]; b.set(big > 1 ? H.gloss : H.carbon, big > 1 ? 'red' : 'carbon', Part.Rear);
  b.sweep(range(0, 1, 12).map((t): V3 => [0, cy - .004 * t, -2.02 - t * .150 * (big > 1 ? 1.2 : 1)]), 18, (k, a) => { const r = Math.pow(Math.sin(Math.PI * Math.min(1, .06 + k * .88)), .5); return [Math.cos(a) * .0165 * big * r, Math.sin(a) * .019 * big * r]; }, [1, 0, 0], { crease: 70, caps: true });
  b.set(H.carbon, 'carbon', Part.Rear); b.leg([0, cy - .010, -2.07], [0, on(main, 0, .55, 1, .11, .12)[1] - .002, -2.065], .026, .005, 3); b.set(H.steel, 'steel', Part.Rear); const end = on(flap, 0, .62, -1, .09, .10); b.pipe([add(A, [0, -.004, -.065 * (big > 1 ? 1.3 : 1)]), add(end, [0, .004, .012])], .0042, 10); b.set(H.titan, 'titan', Part.Flap); b.both(() => b.block(add(end, [.008, .008, .006]), [.0016, 0, 0], [0, .013, 0], [0, 0, .013], .0008)); b.set(H.titan, 'titan', Part.Flap); b.pipe([add(end, [-.013, .005, .010]), add(end, [.013, .005, .010])], .0035, 8, true, [0, 1, 0]);
  b.sticker(add(on(main, .25, .55, 1, .11, .12), [0, .0005, 0]), [0, 1, .1], [0, 0, 1], .05, .0094, ST.serial); b.part = Part.Body;
}

/** end of the gearbox, exhaust, light */
export function tail(b: Hero, engine: number) {
  const C = (k: number): V3 => [0, .345 + .006 * k, -1.84 - k * .418]; b.set(H.carbon, 'carbon');
  b.sweep(range(0, 1, 14).map(C), 30, (k, a) => { const c = Math.cos(a), s = Math.sin(a), e = (q: number) => Math.sign(q) * Math.pow(Math.abs(q), .78); return [e(c) * (.088 - .045 * k), e(s) * (.066 - .010 * k)]; }, [1, 0, 0], { crease: 60, caps: true });
  // joint and bolts of the crash structure, skid and hook for the lift
  b.set(H.titan, 'titan'); const ring = (k: number, over: number) => b.sweep([C(k), C(k + .022)], 30, (_t, a) => { const c = Math.cos(a), s = Math.sin(a), e = (q: number) => Math.sign(q) * Math.pow(Math.abs(q), .78); return [e(c) * (.088 - .045 * k + over), e(s) * (.066 - .010 * k + over)]; }, [1, 0, 0], { crease: 30, caps: true }); ring(.30, .004); b.both(() => { for (const y of [-.028, .028]) b.nut([.0785, .347 + y, -1.970], [1, 0, 0], .0068, .007); b.block([.0, .283, -2.145], [.028, 0, 0], [0, .0035, 0], [0, 0, .046], .002); });
  // the light: a housing with rows of diodes behind glass
  b.set(H.gloss, 'black'); b.block([0, .348, -2.262], [.0345, 0, 0], [0, .0505, 0], [0, 0, .010], .005); b.set(H.light, 'light'); for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++) b.block([-.019 + i * .019, .311 + j * .0148, -2.2715], [.0078, 0, 0], [0, .0058, 0], [0, 0, .0022], .0015);
  b.set(H.steel, 'steel'); for (const x of [-.029, .029]) for (const y of [-.044, .044]) b.screw([x, .348 + y, -2.2724], [0, 0, -1], .0034); b.both(() => b.sticker([.066, .352, -2.06], norm([1, 0, -.1]), [0, 1, 0], .056, .028, ST.plate2));
  b.set(H.titan, 'red'); b.sweep(range(0, TAU, 18).map((a): V3 => [Math.sin(a) * .0145, .276 - Math.cos(a) * .0155, -2.225]), 8, (_k, a) => [Math.cos(a) * .0032, Math.sin(a) * .0032], [0, 0, 1]);

  // ── exhaust: rolled end, weld where the pipe was joined, a clamp; everything a wall thick
  const X = PIPE[engine] ?? PIPE[0], y = (z: number) => .425 + (-1.93 - z) * .083, metal = { ...H.steel, rough: X.look[0].rough, metal: X.look[0].metal };
  const pipe = (x: number, dy: number, r0: number, r1: number, z1: number) => {
    const z0 = -1.80, P = (t: number): V3 => { const z = z0 + (z1 - z0) * t; return [x, y(z) + dy, z]; }, r = (t: number) => r0 + (r1 - r0) * Math.max(0, t) ** 2, w = Math.min(.0022, r1 * .05), dir = norm([0, .083, -1] as V3), n = r1 > .03 ? 40 : 24, L = Math.abs(z1 - z0);
    b.set(metal, X.look[1]); b.lathe(P(0), dir, [...range(0, 1, 9).map((t): [number, number] => [t * L, r(t)]), [L + .0012, r1 + w * .9], [L + .0030, r1 + w * .5], [L + .0034, r1 - w * .6], [L + .0022, r1 - w * 1.4]], n, { crease: 60 });
    b.set({ ...metal, rough: .7, metal: .4 }, 'hot'); b.shade = .7; b.lathe(P(0), dir, [[L + .0022, r1 - w * 1.4], [L * .8, r(.8) - w * 1.5], [L * .5, r(.5) - w * 1.5]], n); b.shade = 1; b.set(H.hole, 'black'); b.fan(range(0, TAU, 20).slice(0, 20).map((a): V3 => { const c = P(.52); return [c[0] + Math.cos(a) * r0 * .97, c[1] + Math.sin(a) * r0 * .97, c[2]]; }), { dir: [0, 0, -1] });
    b.set(metal, X.look[1]); b.detail = Fx.Weld; b.lathe(P(.62), dir, [[-.0035, r(.62)], [-.002, r(.62) + .0011], [.002, r(.62) + .0012], [.0035, r(.62)]], n, { crease: 70, fx: (_i, j) => [0, j / n] }); b.detail = Fx.None;
  };
  pipe(0, 0, X.r0, X.r1, X.z); if (X.twin) b.both(() => pipe(.074, .040, .021, .021, -2.085));
  b.set(H.titan, 'titan'); b.both(() => { const c: V3 = [0, y(-1.99), -1.99]; b.pipe([[X.r0 * .8, c[1] - X.r0 * .62, c[2]], [X.r0 * 1.02, c[1] - X.r0 * 1.02, c[2]], [.052, .405, -1.99]], .0032, 8); b.nut([.052, .4065, -1.99], [0, 1, 0], .006, .006); });
}
