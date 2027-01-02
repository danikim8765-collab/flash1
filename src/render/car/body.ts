/** The FLASH ONE single-seater, modelled in code. Car space: +Z nose, +X left, Y up, origin = CG projected on the road. */
import { glove, sleeve, STEER_AXIS, wheelPoint } from './arms';
export { STEER_AXIS, STEER_PIVOT } from './arms';
import { ISL, SWATCHES, sw, uvIn, type Island, type Swatch } from './layout';
import { Kind, MeshBuilder, Part, add, curve, mix3, mul, norm, range, sub, type GridOpt, type MeshData, type Surf, type UV, type V3 } from './mesh';
import { CHARGE, CHARGE_Z, COVER, HEAD, M, MONO, PIPE, POD, REAR, RIM, SUSP, finTop, floorEdge, floorY, foil, smooth } from './shape';
import { END, EVERY_PLANE, FRONT_WINGS, PLANES, endX, stack } from './front-wings';

export type Lod = 0 | 1 | 2;


/** the number that stands for everything fitted: decides how the vertices of a piece hang together */
const FULL = -1, pickOf = <T>(list: readonly T[], v: number): T => (v === FULL ? list[list.length - 1] : list[v]);
type Make = (b: MeshBuilder, lod: Lod, v: number) => void;
/** everything one can swap in the garage: its slot (1 + index in data/parts.ts, SLOTS), how many there are besides the one the car comes with */
export const PIECES: { slot: number; n: number; make: Make }[] = [
  { slot: 2, n: FRONT_WINGS.length - 1, make: frontWing }, { slot: 3, n: REAR.length - 2, make: rearWing }, { slot: 5, n: SUSP.length - 2, make: suspension },
  { slot: 1, n: PIPE.length - 2, make: exhaust }, { slot: 6, n: CHARGE.length - 2, make: charge },
];

export function buildBody(lod: Lod, pieces = PIECES): MeshData {
  const b = new MeshBuilder(); fixed(b, lod);
  return b.build(pieces.map(({ slot, n, make }) => {
    const shape = (q: MeshBuilder, v: number) => { q.slot = slot; make(q, lod, v); q.slot = 0; return q; }, from = b.count; shape(b, FULL);
    return { slot, from, alts: range(0, n, n).map((v) => shape(new MeshBuilder(), v)) };
  }));
}
/** colours by number, so that a piece can change its own */
const paintWith = (b: MeshBuilder) => (s: Surf, c: Swatch, part: number = Part.Body) => { b.surf = s; b.swatch = sw(c); b.tint = SWATCHES.indexOf(c); b.part = part; };
const mirrored = (b: MeshBuilder) => (f: (left: boolean) => void) => { for (const s of [1, -1] as const) { b.side = s; f(s === 1); } b.side = 1; };

/** everything that is the same on every car */
function fixed(b: MeshBuilder, lod: Lod) {
  const hi = lod === 0, mid = lod === 1, lo = lod === 2;
  const seg = hi ? 4 : mid ? 2 : 1;
  const ts = (n: number, k = seg) => range(0, n, n * k);
  const set = paintWith(b), both = mirrored(b);
  const pick = (zs: number[]) => (hi ? zs : zs.filter((_, i) => i % (lo ? 3 : 2) === 0 || i === zs.length - 1));

  // ── nose + survival cell ──
  const NZ0 = 2.02, NZ1 = 2.58, NX = .1; // number panel
  const monoZ = hi ? [2.955, 2.951, 2.945, 2.93, 2.90, 2.85, 2.78, 2.68, NZ1, 2.44, 2.3, 2.16, NZ0, 1.86, 1.7, 1.5, 1.3, 1.15, 1.06, 1.01, .985, .95, .90, .84, .77, .69, .58, .45, .3, .15, 0, -.12]
    : mid ? [2.955, 2.945, 2.90, 2.78, NZ1, 2.3, NZ0, 1.6, 1.25, 1.01, .93, .8, .58, .3, .0, -.1] : [2.955, 2.92, 2.75, 2.3, 1.5, 1.01, .75, .3, -.1];
  const mt = hi ? [0, .3, .5, .62, .74, .86, 1, 1.12, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.4, 4] : mid ? [0, .5, .75, 1, 1.4, 2, 2.6, 3.1, 4] : [0, .75, 1.4, 2.4, 4];
  const isNum = (z: number) => z <= NZ1 + 1e-6 && z >= NZ0 - 1e-6;
  both((L) => {
    const I = L ? ISL.monoL : ISL.monoR;
    const uv = (z: number, t: number) => uvIn(I, z, MONO.girth(z, t));
    set(M.paint, 'primary');
    const skin = (zs: number[], j0: number, num: boolean) => {
      const at = (i: number, j: number) => { const z = zs[i]; let t = mt[j + j0]; const x = RIM(z); if (x > 1e-4 && z < 1.01) t = Math.max(t, MONO.tAtX(z, x)); return [z, t] as const; };
      b.grid(zs.length, mt.length - j0, (i, j) => { const [z, t] = at(i, j); return MONO.at(z, t); },
        { group: 'mono', from: [0, .38, 1.2], crease: 50, uv: (i, j, p) => { const [z, t] = at(i, j); return num ? uvIn(ISL.num0, p[0] * b.side, z) : uv(z, t); }, uv1: num ? (i, j, p) => uvIn(ISL.num1, p[0] * b.side, at(i, j)[0]) : undefined });
    };
    if (lo) skin(monoZ, 0, false);
    else {
      // the top strip carrying the race number lives on its own island
      const k = hi ? 6 : 3; // index in mt where the panel ends (shoulder)
      const zA = monoZ.filter((z) => z >= NZ1), zN = monoZ.filter(isNum), zB = monoZ.filter((z) => z <= NZ0);
      skin(zA, 0, false); skin(zB, 0, false);
      skin(zN, k, false);
      const full = mt.splice(k + 1); skin(zN, 0, true); mt.push(...full);
    }
    if (!lo) {
      // cockpit tub: rolled lip, wall, floor
      const zs = monoZ.filter((z) => z <= 1.0 && z >= -.13);
      const rim = zs.map((z) => { const t = MONO.tAtX(z, Math.max(1e-3, RIM(z))); return MONO.at(z, t); });
      set(M.soft, 'interior');
      b.grid(zs.length, 5, (i, j) => { const r = rim[i], x = r[0], c: V3[] = [r, [x * .965, r[1] + .006, r[2]], [x * .92, r[1] - .004, r[2]], [x * .9, .42, r[2]], [0, .30, r[2]]]; return c[j]; }, { dir: [-1, .6, 0], crease: 60 });
      // front bulkhead behind the dash
      const r0 = rim[0], cap: V3[] = [r0, [r0[0] * .92, r0[1] - .004, r0[2]], [r0[0] * .9, .42, r0[2]], [r0[0] * .5, .30, r0[2]]];
      b.grid(cap.length, 2, (i, j) => (j ? [0, cap[i][1], r0[2]] : cap[i]), { dir: [0, 0, -1] });
    }
  });

  // ── airbox + engine cover ──
  const covZ = pick([0, -.03, -.07, -.14, -.24, -.35, -.48, -.62, -.78, -.95, -1.12, -1.3, -1.5, -1.7, -1.86, -2.0]);
  const ct = hi ? [0, .5, .75, .9, 1.02, 1.2, 1.5, 1.8, 2.1, 2.5, 2.9, 3.3, 3.7, 4.1, 4.5, 5] : mid ? [0, .75, 1.05, 1.6, 2.4, 3.2, 4, 5] : [0, 1, 2.5, 4];
  both((L) => {
    const I = L ? ISL.coverL : ISL.coverR; set(M.paint, 'primary');
    b.grid(covZ.length, ct.length, (i, j) => COVER.at(covZ[i], ct[j]), { group: 'cover', from: [0, .5, -.9], uv: (i, j) => uvIn(I, covZ[i], COVER.girth(covZ[i], ct[j])) });
    // front of the airbox: rolled lip, then the duct
    const Q = ct.map((t) => COVER.at(0, t)), n = Q.length;
    const inY0 = .802, inY1 = .932, R = (t: number, k: number): V3 => { const a = t * Math.PI, s = Math.sin(a), c = Math.cos(a), w = .088 * k * (1 - .22 * t); return [Math.pow(Math.abs(s), .75) * w, (inY0 + inY1) / 2 + Math.sign(c) * Math.pow(Math.abs(c), .8) * ((inY1 - inY0) / 2) * k, 0]; };
    if (!lo) {
      const inlet = (j: number, k: number, dz: number): V3 => { const r = R(j / (n - 1), k); r[2] = dz; return r; };
      const flare = ct.map((t) => 1 - Math.min(1, Math.max(0, (t - 2) / 2)));
      b.grid(4, n, (i, j) => { const q: V3 = [Q[j][0], Q[j][1], 0], r = inlet(j, 1, .012 * flare[j]); return i === 0 ? q : i === 1 ? add(mix3(q, r, .35), [0, 0, .012 * flare[j]]) : i === 2 ? add(mix3(q, r, .75), [0, 0, .016 * flare[j]]) : r; }, { dir: [0, 0, 1], group: 'coverlip', crease: 70, uv: (i, j) => uvIn(I, 0, COVER.girth(0, ct[j])) });
      set(M.hole, 'black');
      b.grid(3, n, (i, j) => (i === 0 ? inlet(j, 1, .012 * flare[j]) : i === 1 ? inlet(j, .9, -.03) : inlet(j, .02, -.10)), { dir: [0, 0, 1], crease: 70 });
      // headrest wall behind the helmet
      set(M.soft, 'interior');
      b.grid(2, 5, (i, j) => { const t = 3.2 + (1.8 * j) / 4, q = COVER.at(0, t); return i ? [0, q[1] - .02, -.004] : q; }, { dir: [0, 0, 1] });
    } else { set(M.hole, 'black'); b.fan(ct.map((t) => COVER.at(0, t)).concat([[0, .7, 0]]), { dir: [0, 0, 1] }); }
  });
  // tail: exhaust and gearbox end
  if (!lo) {
    set(M.hole, 'black');
    both(() => b.fan([[0, .37, -1.985], ...ct.map((t) => COVER.at(-2.0, t)), [0, .25, -2.0]], { dir: [0, 0, -1] }));
  }

  // ── shark fin ──
  {
    const N0 = -1.12, N1 = -1.66;
    const cols: [number, number][] = hi ? [[-.36, -.36], [-.6, -.6], [-.86, -.86], [N0, N0], [-1.39, -1.39], [N1, N1], [-1.78, -1.71], [-1.885, -1.765]] : [[-.36, -.36], [N0, N0], [N1, N1], [-1.885, -1.765]];
    const vs = hi ? [0, .5, .9, 1] : [0, 1];
    both((L) => {
      set(M.paint, 'primary');
      const F = (c: [number, number], v: number): V3 => { const z = c[0] + (c[1] - c[0]) * v, y0 = COVER.at(c[0], 0)[1] - .012, y1 = finTop(z); return [(v > .95 ? .0015 : .012 - .006 * v) + (v === 0 ? .01 : 0), y0 + (Math.max(y1, y0 + .002) - y0) * v, z]; };
      const strip = (cs: [number, number][], num: boolean) => {
        const h = (i: number, v: number) => -(F(cs[i], v)[1] - F(cs[i], 0)[1]);
        b.grid(cs.length, vs.length, (i, j) => F(cs[i], vs[j]), { dir: [1, 0, 0], group: 'fin', crease: 40,
          uv: (i, j, p) => uvIn(num ? (L ? ISL.finL0 : ISL.finR0) : L ? ISL.coverL : ISL.coverR, p[2], h(i, vs[j])), uv1: num ? (i, j, p) => uvIn(L ? ISL.finL1 : ISL.finR1, p[2], h(i, vs[j])) : undefined });
      };
      const a = cols.findIndex((c) => c[0] === N0), z = cols.findIndex((c) => c[0] === N1);
      strip(cols.slice(0, a + 1), false); strip(cols.slice(a, z + 1), true); strip(cols.slice(z), false);
    });
  }

  // ── T-cam ──
  if (!lo) {
    const cam: GridOpt = { uv: () => sw('camA'), uv1: () => sw('camB') };
    set(M.satin, 'camA');
    b.tube([[-.085, .996, -.10], [-.06, 1.0, -.10], [.06, 1.0, -.10], [.085, .996, -.10]], hi ? 8 : 5, .036, .013, [0, 0, 1], { ...cam, cap: true });
    b.ellipsoid([0, .985, -.10], [.026, .032, .062], hi ? 6 : 3, hi ? 8 : 5, { ...cam });
    set(M.glass, 'black'); if (hi) both(() => b.box([.068, 1.0, -.063], [.012, 0, 0], [0, .008, 0], [0, 0, .003]));
  }

  // ── sidepods ──
  const podZ = pick([.62, .58, .54, .47, .38, .28, .16, .02, -.13, -.28, -.43, -.58, -.73, -.88, -1.02, -1.16, -1.3, -1.45]);
  const pt = hi ? [0, .4, .7, 1, 1.2, 1.4, 1.55, 1.75, 2, 2.25, 2.55, 2.8, 3, 3.15, 3.35, 3.7, 4.1, 4.6, 5.2, 6] : mid ? [0, .8, 1.3, 1.6, 2, 2.6, 3, 3.4, 4.2, 6] : [0, 1.2, 1.7, 2.7, 3.3, 6];
  both((L) => {
    const I = L ? ISL.podL : ISL.podR; set(M.paint, 'primary');
    b.grid(podZ.length, pt.length, (i, j) => POD.at(podZ[i], pt[j]), { group: 'pod', from: [.4, .3, -.2], crease: 50, uv: (i, j) => uvIn(I, podZ[i], POD.girth(podZ[i], pt[j])) });
    // inlet: rolled lip and duct
    const c: V3 = [.5, .53, 0], Q = pt.map((t) => POD.at(.62, t));
    const ring = (k: number, dz: number) => Q.map((q): V3 => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * (k - (1 - k) * .9), q[2] + dz]);
    if (!lo) {
      const r1 = ring(.985, .009), r2 = ring(.965, .006);
      b.grid(3, Q.length, (i, j) => [Q, r1, r2][i][j], { dir: [0, 0, 1], group: 'podlip', crease: 70, uv: (i, j) => uvIn(I, .7, POD.girth(.62, pt[j])) });
      const r3 = ring(.93, -.05), r4 = ring(.7, -.34);
      set(M.hole, 'black'); b.grid(3, Q.length, (i, j) => [r2, r3, r4][i][j], { dir: [0, 0, 1], crease: 70 });
      b.fan(r4, { dir: [0, 0, 1] });
      // duct splitter
      if (hi) { set(M.carbon, 'carbon'); b.box([.52, .522, .53], [.004, 0, 0], [0, .085, 0], [0, 0, .07]); }
    } else { set(M.hole, 'black'); b.fan(ring(.97, 0), { dir: [0, 0, 1] }); }
  });

  // ── floor, edge wing, diffuser ──
  {
    const fz = hi ? [1.02, .97, .9, .8, .68, .5, .3, .05, -.25, -.55, -.85, -1.0, -1.08, -1.14, -1.2, -1.28, -1.42, -1.6, -1.78, -1.95] : mid ? [1.02, .9, .68, .3, -.4, -1.0, -1.14, -1.24, -1.6, -1.95] : [1.0, .6, -1.0, -1.2, -1.95];
    const fx = hi ? [0, .3, .6, .84, .9, .95, .985, 1] : mid ? [0, .6, .9, 1] : [0, 1];
    const curl = curve([[-1.02, 0], [-.85, .028], [.3, .026], [.55, 0]]);
    const top = (z: number, k: number): V3 => { const e = floorEdge(z), x = e * k, q = Math.max(0, (k - .88) / .12); return [x, floorY(z) + curl(z) * q * q, z]; };
    both(() => {
      set(M.carbon, 'floor');
      b.grid(fz.length, fx.length, (i, j) => top(fz[i], fx[j]), { dir: [0, 1, 0], group: 'floorTop' });
      if (!lo) b.grid(fz.length, 3, (i, j) => { const q = top(fz[i], 1); return j === 0 ? q : j === 1 ? [q[0] + .004, q[1] - .008, q[2]] : [q[0] - .002, q[1] - .018, q[2]]; }, { dir: [1, 0, 0], group: 'floorEdge', crease: 80, uv: hi ? () => sw('accent') : undefined });
      // underside with tunnel roof
      const uz = lo ? [1.0, -1.05, -1.95] : fz.filter((_, i) => i % 2 === 0 || i === fz.length - 1);
      b.grid(uz.length, 2, (i, j) => { const q = top(uz[i], j ? 1 : 0); return [q[0], q[1] - .018, q[2]]; }, { dir: [0, -1, 0] });
      // diffuser side wall and strakes
      const dz = hi ? [-1.2, -1.45, -1.7, -1.97] : [-1.2, -1.97];
      for (const [x, y0, z0] of lo ? [[.545, .07, -1.2]] : [[.548, .062, -1.2], [.37, .075, -1.42], [.2, .075, -1.42]]) {
        const zz = dz.map((z) => Math.min(z, z0));
        for (const s of [-1, 1]) b.grid(zz.length, 2, (i, j) => [x + s * .004 + (floorEdge(zz[i]) - .545) * (x > .5 ? 1 : 0), j ? floorY(zz[i]) - .004 : y0 + Math.max(0, -1.3 - zz[i]) * (x > .5 ? .05 : .17), zz[i]], { dir: [s, 0, 0] });
      }
      if (hi) {
        // trailing lip of the diffuser
        b.tube([[0, .305, -1.955], [.3, .303, -1.955], [.548, .298, -1.955]], 5, .012, .006, [0, 0, 1]);
        // turning vanes under the leading edge
        for (let k = 0; k < 4; k++) for (const s of [-1, 1]) b.grid(4, 2, (i, j) => { const u = i / 3, z = 1.0 - k * .02 - u * .34, x = .37 + k * .058 + u * u * .06; return [x + s * .003, j ? floorY(z) - .005 : .045 + (1 - u) * .018, z]; }, { dir: [s, 0, 0] });
        // floor-edge wing
        set(M.carbon, 'carbon');
        wing(b, [.0, .33, .67, 1].map((u) => ({ x: 0, le: [.835 - 0, .083, .32 - u * .9] as V3, te: [.775 + 0, .068, .32 - u * .9] as V3 })), 3, .004, .08, { });
      }
      // plank
      if (!lo) { set(M.soft, 'black'); b.box([.0, .036, -.15], [.14, 0, 0], [0, .012, 0], [0, 0, 1.0]); }
    });
  }

  // ── crash structure and rain light ──
  if (!lo) {
    set(M.carbon, 'carbon');
    b.tube([[0, .345, -1.90], [0, .345, -2.10], [0, .345, -2.262]], hi ? 10 : 6, (t) => .085 - .035 * t, (t) => .062 - .012 * t, [1, 0, 0], { cap: true });
    set(M.light, 'light'); b.box([0, .345, -2.267], [.027, 0, 0], [0, .043, 0], [0, 0, .008]);
  } else { set(M.light, 'light'); b.box([0, .345, -2.262], [.027, 0, 0], [0, .043, 0], [0, 0, .008]); set(M.carbon, 'carbon'); both(() => b.grid(2, 2, (i, j) => [i * .49, .40 + j * .09, -2.05 - j * .1], { dir: [0, .3, -1] })); }

  // ── halo ──
  {
    set({ ...M.paint, kind: Kind.Halo }, 'halo');
    const P: V3[] = [[-.008, .884, .800], [.014, .884, .7994], [.045, .885, .7928], [.088, .886, .772], [.170, .890, .668], [.218, .892, .50], [.245, .884, .30], [.260, .860, .13], [.268, .806, .0], [.275, .740, -.09]];
    const hp = hi ? smooth(P, 2) : lo ? [P[0], P[5], P[9]] : P;
    const n = hi ? 9 : mid ? 6 : 4, H = ISL.halo;
    both(() => b.tube(hp, n, .021, .028, [0, 1, 0], { group: 'halo', crease: 80, uv: (i, j) => uvIn(H, i / (hp.length - 1), Math.abs(1 - (2 * j) / n)) }));
    const pil: V3[] = [[0, .640, 1.045], [0, .730, .960], [0, .818, .874], [0, .888, .800]];
    b.tube(hi ? smooth(pil, 2) : pil, hi ? 8 : 5, (t) => .040 + .012 * Math.abs(t - .4), (t) => .013 + .012 * t * t, [0, .6, .7], { uv: (i, j) => uvIn(H, .98, .5) });
  }

  // ── mirrors ──
  if (!lo) both((L) => {
    const M_ = L ? Part.MirrorL : Part.MirrorR;
    set(M.paint, 'accent', M_);
    b.ellipsoid([.535, .752, .655], [.095, .034, .042], hi ? 6 : 4, hi ? 12 : 8, { e: .55, uv: () => sw('primary') });
    set(M.glass, 'mirror', M_); b.grid(2, 2, (i, j) => [.455 + i * .16, .728 + j * .048, .6165], { dir: [0, 0, -1] });
    set(M.carbon, 'carbon', M_); b.tube([[.50, .72, .655], [.43, .69, .665], [.30, .655, .69]], 5, .022, .005, [0, 0, 1]);
    if (hi) b.tube([[.575, .725, .655], [.59, .69, .64], [.60, .635, .60]], 5, .018, .004, [0, 0, 1]);
  });

  // ── drive shafts, and arms seen from far away ──
  if (!lo) both(() => {
    set(M.soft, 'black'); b.tube([[.08, .36, -1.55], [.2, .36, -1.55], [.21, .36, -1.55], [.62, .36, -1.55]], hi ? 8 : 5, (t) => (t < .5 ? .05 : .024), (t) => (t < .5 ? .05 : .024), [0, 1, 0]);
  }); else both(() => {
    set(M.carbon, 'carbon');
    for (const [z0, z1, x, y] of [[2.15, 1.97, .13, .47], [1.6, 1.93, .17, .5], [-1.3, -1.53, .09, .45], [-1.82, -1.57, .08, .45]]) b.grid(2, 2, (i, j) => [x + i * (.66 - x), y - j * .035, z0 + (z1 - z0) * i], { dir: [0, 0, z1 < z0 ? 1 : -1] });
  });

  // ── driver ──
  driver(b, set, lod);

  // ── small stuff that sells scale ──
  if (hi) {
    set(M.steel, 'steel'); // pitot tube and antennas
    b.tube([[0, .585, 1.56], [0, .665, 1.565], [0, .672, 1.60]], 5, .004, .004, [1, 0, 0]);
    set(M.soft, 'black'); b.tube([[0, .905, -.62], [0, .985, -.64]], 4, .003, .006, [1, 0, 0]);
    both(() => { set(M.soft, 'black'); b.tube([[.07, .626, 1.32], [.07, .70, 1.33]], 4, .0025, .0025, [1, 0, 0]); });
    // tow-hook strap / wheel tethers would go here; roll-hoop side struts
    both(() => { set(M.carbon, 'carbon'); b.tube([[.13, .80, .0], [.21, .745, .015], [.262, .725, .03]], 5, .012, .012, [0, 1, 0]); });
  }
}


const tools = (b: MeshBuilder, lod: Lod) => ({ hi: lod === 0, mid: lod === 1, lo: lod === 2, set: paintWith(b), both: mirrored(b), extra: (on: boolean, hide: V3, f: () => void) => { b.warp = on ? null : hide; f(); b.warp = null; } });

/** front wing */
function frontWing(b: MeshBuilder, lod: Lod, v: number) {
  const { hi, mid, lo, set, both, extra } = tools(b, lod);
  {
    const F = v === FULL ? EVERY_PLANE : FRONT_WINGS[v];
    const xs = hi ? [0, .08, .15, .23, .32, .42, .53, .64, .75, .85, .938] : mid ? [0, .15, .32, .55, .78, .938] : [0, .3, .938];
    const planes = stack(F, lo ? [F.el[0], F.far] : Array.from({ length: PLANES }, (_, k) => F.el[k]), xs);
    both((L) => {
      planes.forEach(({ plane: e, sec }, k) => {
        // outer 45 % is one part, inner another, so damage can take them separately
        const parts: [number, number, number][] = lo ? [[0, xs.length - 1, L ? Part.WingL : Part.WingR]] : (() => { const m = hi ? 4 : 2; return [[0, m, Part.Body], [m, xs.length - 1, L ? Part.WingL : Part.WingR]]; })();
        for (const [i0, i1, part] of parts) {
          set(M.paint, e?.tint ?? 'primary', part);
          wing(b, sec.slice(i0, i1 + 1), hi ? 5 : mid ? 3 : 1, k === 0 ? .1 : .075, .09, { group: 'fw' + k, top: (p) => (e?.tint ? b.swatch : uvIn(ISL.fwing, p[0] * b.side, p[2])), bottom: () => sw('carbon'), bottomSurf: M.carbon, flat: lo });
        }
      });
      // endplate: rises towards the rear, washes outwards
      const EP = L ? Part.EndplateL : Part.EndplateR, I = L ? ISL.fwEndL : ISL.fwEndR;
      const ez = hi ? [2.862, 2.83, 2.76, 2.68, 2.6, 2.52, 2.44, 2.372] : mid ? [2.862, 2.76, 2.6, 2.372] : [2.85, 2.6, 2.372];
      const ht = curve(F.end ?? END), ev = hi ? [0, .12, .4, .75, 1] : [0, .5, 1];
      const X = (z: number, v: number) => endX(F, z, v);
      const E = (z: number, v: number, s: number): V3 => [X(z, v) + s * .0045, .048 + (ht(z) - .048) * v, z - .012 * v];
      set(M.paint, 'primary', EP);
      b.grid(ez.length, ev.length, (i, j) => E(ez[i], ev[j], 1), { dir: [1, 0, 0], group: 'fwe', uv: (i, j, p) => uvIn(I, p[2], p[1]) });
      set(M.carbon, 'carbon', EP);
      b.grid(ez.length, ev.length, (i, j) => E(ez[i], ev[j], -1), { dir: [-1, 0, 0] });
      if (!lo) {
        b.grid(ez.length, 2, (i, j) => E(ez[i], 1, j ? 1 : -1), { dir: [0, 1, 0] });
        b.grid(ev.length, 2, (i, j) => E(ez[ez.length - 1], ev[i], j ? 1 : -1), { dir: [0, 0, -1] });
        // foot plate
        b.box([.905, .047, 2.60], [.045, 0, .0], [0, .004, 0], [.006, 0, .23]);
        // small wings on the outside of the endplate
        for (let k = 0; k < 2; k++) extra(k < (F.canards ?? 0), [.93, .10, 2.6], () => {
          set(M.paint, 'accent', EP); const y = .125 + k * .055, z = 2.70 - k * .07;
          b.grid(4, 3, (i, j) => { const u = i / 3, q = j / 2; return [X(z - u * .19, .5) + .004 + q * (.018 + .018 * u), y + u * u * .058 - q * .006, z - u * .19]; }, { dir: [0, 1, 0], crease: 80 });
          b.grid(4, 3, (i, j) => { const u = i / 3, q = j / 2; return [X(z - u * .19, .5) + .004 + q * (.018 + .018 * u), y + u * u * .058 - q * .006 - .004, z - u * .19]; }, { dir: [0, -1, 0], crease: 80 });
        });
      }
      if (hi) {
        // slot-gap brackets
        for (const x of [.36, .66]) extra(v !== 1, [x, .08, 2.80], () => { set(M.carbon, 'carbon', x < xs[4] ? Part.Body : L ? Part.WingL : Part.WingR); b.box([x, .125, 2.60], [.002, 0, 0], [0, .03, .012], [0, -.03, .10]); });
        set(M.carbon, 'carbon');
        // pylons nose → main plane
        b.box([.075, .137, 2.80], [.007, 0, 0], [0, .022, 0], [0, 0, .06]);
      }
    });
  }
}

/** rear wing */
function rearWing(b: MeshBuilder, lod: Lod, v: number) {
  const { hi, mid, lo, set, both, extra } = tools(b, lod);
  {
    const W = pickOf(REAR, v);
    const xs = hi ? [0, .1, .2, .3, .38, .43, .468] : mid ? [0, .2, .38, .468] : [0, .468];
    const y0 = curve([[0, .728], [.2, .735], [.36, .762], [.468, .788]]);
    const mainS = xs.map((x) => ({ x, le: [x, W.flat ?? y0(x) + W.dip * (1 - (x / .468) ** 2) + W.up * (x / .468) ** 2, W.z0] as V3, te: [x, W.te[0], W.te[1]] as V3 }));
    const flapS = xs.map((x) => ({ x, le: [x, W.fl[0], W.fl[1]] as V3, te: [x, W.ft[0], W.ft[1]] as V3 }));
    const vMain = (q: number) => .20 + q * .24, vFlap = (q: number) => q * .2;
    both((L) => {
      set(M.paint, 'primary', Part.Rear);
      const uvs = (I: Island, f: (q: number) => number) => (p: V3, q: number) => uvIn(I, p[0] * b.side, f(1 - q));
      wing(b, mainS, hi ? 6 : mid ? 3 : 1, .11, .12, { group: 'rwm', top: uvs(ISL.rwFront, vMain), bottom: uvs(ISL.rwBack, vMain), flat: lo });
      set(M.paint, W.tint ?? 'primary', Part.Flap); const flapUv = (g: ReturnType<typeof uvs>) => (W.tint ? () => b.swatch : g);
      wing(b, flapS, hi ? 5 : mid ? 3 : 1, .09, .10, { group: 'rwf', top: flapUv(uvs(ISL.rwFront, vFlap)), bottom: flapUv(uvs(ISL.rwBack, vFlap)), flat: lo });
      b.part = Part.Body;
      // endplate with a rolled shoulder
      const I = L ? ISL.rwEndL : ISL.rwEndR;
      const ys = hi ? [.285, .40, .52, .64, .76, .85, .91, .945, .965] : mid ? [.285, .52, .76, .90, .965] : [.285, .80, .960];
      const xe = curve([[.285, .512], [.42, .488], [.6, .479], [.80, .482], [.89, .478], [.94, .463], [.965, .435]]);
      const zf = curve([[.285, -1.84], [.45, -1.90], [.6, -1.905], [.8, -1.865], [.9, -1.875], [.965, -1.94]]), zr = curve([[.285, -2.14], [.42, -2.165], [.52, -2.235], [.66, -2.322], [.9, -2.335], [.965, -2.328]]);
      const nu = hi ? 6 : mid ? 3 : 2;
      const E = (i: number, j: number, s: number): V3 => { const y = ys[j], a = zf(y) + W.fore * (y > .6 ? 1 : 0), e = zr(y) + W.cut * (y < .7 && y > .4 ? 1 : 0), z = a + ((e - a) * i) / (nu - 1); return [xe(y) + s * .005, (y > .76 ? .76 + (y - .76) * W.top : y) + (y > .9 ? s * .003 : 0), z]; };
      set(M.paint, 'primary', Part.Rear);
      b.grid(nu, ys.length, (i, j) => E(i, j, 1), { dir: [1, .1, 0], group: 'rwe', uv: (i, j, p) => uvIn(I, p[2], p[1]) });
      b.grid(nu, ys.length, (i, j) => E(i, j, -1), { dir: [-1, -.1, 0], group: 'rwei', uv: (i, j, p) => uvIn(L ? ISL.rwEndR : ISL.rwEndL, p[2], p[1]) });
      if (!lo) {
        set(M.carbon, 'carbon', Part.Rear);
        b.grid(2, ys.length, (i, j) => E(0, j, i ? 1 : -1), { dir: [0, 0, 1] }); b.grid(2, ys.length, (i, j) => E(nu - 1, j, i ? 1 : -1), { dir: [0, 0, -1] });
        b.grid(nu, 2, (i, j) => E(i, ys.length - 1, j ? 1 : -1), { dir: [0, 1, 0] });
        // rear light strips on the endplates
        set(M.light, 'light', Part.Rear); b.box([.4865, .765 - (1 - W.top) * .05, -2.335], [.0065, 0, 0], [0, .085 * W.top, -.003], [0, 0, .004]);
        for (let k = 0; k < 3; k++) extra(k < W.gills, [.482, .70, -2.05], () => { set(M.paint, 'accent', Part.Rear); b.box([.494, .52 + k * .055, -2.10 - k * .012], [.012, .004, 0], [0, .0045, 0], [0, -.012, .085]); });
      }
      if (!lo) {
        // beam wing
        set(M.carbon, 'carbon');
        const bx = hi ? [0, .16, .32, .49] : [0, .49];
        wing(b, bx.map((x) => ({ x, le: [x, .395 + x * .05, -1.985] as V3, te: [x, .425 + x * .05, -2.095] as V3 })), hi ? 4 : 2, .1, .1, {});
        wing(b, bx.map((x) => ({ x, le: [x, .440 + x * .05, -2.085] as V3, te: [x, .495 + x * .05, -2.165] as V3 })), hi ? 4 : 2, .1, .1, {});
        extra(W.beam, [.2, .46, -2.09], () => { set(M.paint, 'accent'); wing(b, bx.map((x) => ({ x, le: [x, .515 + x * .05, -2.15] as V3, te: [x, .585 + x * .05, -2.215] as V3 })), hi ? 4 : 2, .1, .1, { top: () => b.swatch, bottom: () => b.swatch }); });
        // swan-neck pylon
        set(M.carbon, 'carbon');
        b.tube([[.055, .44, -1.88], [.055, .60, -1.875], [.055, .74, -1.905], [.055, .815, -1.965], [.055, .800, -2.05]], hi ? 8 : 5, .034, .0065, [0, 0, 1]);
      }
    });
    if (!lo) {
      // DRS actuator, crash structure and rain light
      set(W.pod > 1 ? M.gloss : M.carbon, W.pod > 1 ? 'red' : 'carbon', Part.Rear); b.ellipsoid([0, .835 + (W.pod - 1) * .012 + (v === 1 ? .012 : 0), -2.10], [.016 * W.pod, .02 * W.pod, .075 * (W.pod > 1 ? 1.35 : 1)], 4, 6, {}); b.part = Part.Body;
    }
  }
}

/** suspension */
function suspension(b: MeshBuilder, lod: Lod, v: number) {
  const { hi, mid, lo, set, both, extra } = tools(b, lod);
  if (!lo) both(() => {
    const U = pickOf(SUSP, v);
    const n = hi ? 7 : 4;
    const arm = (a: V3, c: V3, w = .024, h = .0075) => { b.tube([a, mix3(a, c, .5), c], n, (t) => w * (1.15 - .3 * t) * U.arm, h, [0, 0, 1], {}); };
    const rod = (a: V3, c: V3, w: number, h: number) => { set(U.rod[1], U.rod[0]); b.tube([a, mix3(a, c, .5), c], n, (t) => w * (1.15 - .3 * t) * U.rod[2], h * U.rod[2], [0, 0, 1], {}); set(...U.arms); };
    // a damper on the push rod, with a spring round it on the softer ones
    const damper = (a: V3, c: V3) => extra(U.r > 0, mix3(a, c, .5), () => {
      const rings = hi ? 17 : 5, at = (t: number) => mix3(a, c, .22 + .52 * t); set(U.body[1], U.body[0]);
      b.tube(range(0, 1, rings - 1).map(at), hi ? 8 : 5, (t) => U.r * (1 + U.coil * (Math.round(t * (rings - 1)) % 2 ? 1 : -1)), (t) => U.r * (1 + U.coil * (Math.round(t * (rings - 1)) % 2 ? 1 : -1)), [0, 0, 1], { cap: true, crease: 40 }); set(...U.arms);
    });
    set(...U.arms);
    // front: wishbones (they end inside the brake drum, so that they still reach it when the wheel is turned), push rod, track rod
    arm([.13, .462, 2.17], [.72, .488, 1.955], .025); arm([.17, .505, 1.62], [.72, .488, 1.945], .025);
    arm([.12, .245, 2.22], [.72, .222, 1.955], .027); arm([.17, .245, 1.52], [.72, .222, 1.945], .027);
    rod([.60, .235, 1.95], [.12, .515, 1.87], .017, .010); damper([.60, .235, 1.95], [.12, .515, 1.87]); arm([.13, .375, 2.14], [.655, .405, 2.085], .018);
    // rear
    arm([.085, .475, -1.26], [.60, .505, -1.52], .026); arm([.075, .455, -1.80], [.60, .505, -1.575], .026);
    arm([.12, .245, -1.18], [.61, .20, -1.52], .028); arm([.085, .30, -1.90], [.61, .20, -1.58], .028);
    rod([.09, .52, -1.46], [.57, .235, -1.54], .017, .011); damper([.57, .235, -1.54], [.09, .52, -1.46]); arm([.085, .36, -1.88], [.60, .31, -1.70], .02);
  });
}

/** exhaust, ears of the airbox */
function exhaust(b: MeshBuilder, lod: Lod, v: number) {
  const { hi, mid, lo, set, both, extra } = tools(b, lod);
  if (!lo) {
    const X = pickOf(PIPE, v), n = hi ? 14 : 8, y = (z: number) => .425 + (-1.93 - z) * .083;
    const pipe = (x: number, dy: number, r0: number, r1: number, z1: number) => {
      const m = (z1 - 1.93) / 2; set(...X.look); b.tube([[x, y(-1.93) + dy, -1.93], [x, y(m) + dy, m], [x, y(z1) + dy, z1]], n, (t) => r0 + (r1 - r0) * t * t, (t) => r0 + (r1 - r0) * t * t, [1, 0, 0]);
      set(M.hole, 'black'); b.tube([[x, y(z1) + dy, z1], [x, y(-1.96) + dy, -1.96]], n, (t) => (r1 + (r0 - r1) * t) * .885, (t) => (r1 + (r0 - r1) * t) * .885, [1, 0, 0]);
      const c = y(-1.99) + dy; b.fan(range(0, Math.PI * 2, 10).slice(0, 10).map((a) => [x + Math.cos(a) * r0 * .9, c + Math.sin(a) * r0 * .9, -1.99] as V3), { dir: [0, 0, -1] });
    };
    pipe(0, 0, X.r0, X.r1, X.z);
    both(() => {
      extra(X.twin, [.05, .44, -1.96], () => pipe(.074, .040, .021, .021, -2.085));
      extra(X.ears, [.07, .86, -.16], () => {
        set(M.paint, 'primary'); const path: V3[] = [[.158, .868, .045], [.166, .866, -.05], [.156, .858, -.22], [.118, .842, -.46]], w = curve([[0, .042], [.35, .044], [.7, .033], [1, .006]]), h = curve([[0, .052], [.35, .053], [.7, .040], [1, .008]]);
        b.tube(path, hi ? 12 : 7, w, h, [1, 0, 0]);
        set(M.hole, 'black'); b.fan(range(0, Math.PI * 2, 12).slice(0, 12).map((a) => [.158 + Math.cos(a) * .036, .868 + Math.sin(a) * .046, .040] as V3), { dir: [0, 0, 1] });
      });
    });
  }
}

/** charge lights */
function charge(b: MeshBuilder, lod: Lod, v: number) {
  const { hi, mid, lo, set, both, extra } = tools(b, lod);
  if (!lo) both(() => {
    const [len, tall] = pickOf(CHARGE, v), m = hi ? 14 : 4, on = len > 0, k = Math.max(0, v - 1); set({ rough: .3, metal: 0, kind: Kind.Charge + k }, 'black');
    extra(on, [.05, .84, -.4], () => b.grid(m + 1, 3, (i, j) => { const z = CHARGE_Z - (len * i) / m, q = COVER.at(z, 1.46 - tall / 2 + (tall * j) / 2), w = j === 1 ? .0055 : .0035; return [q[0] + w, q[1] + w * .7, q[2]]; }, { dir: [1, .7, 0], crease: 80 }));
  });
}

interface WingOpt { group?: string; top?: (p: V3, q: number) => UV; bottom?: (p: V3, q: number) => UV; bottomSurf?: Surf; flat?: boolean }
/** Inverted aerofoil swept across a span. `t` thickness and `camber` are fractions of the chord. */
function wing(b: MeshBuilder, sec: { x: number; le: V3; te: V3 }[], n: number, t: number, camber: number, o: WingOpt) {
  const qs = range(0, 1, n).map((v) => v * v * (3 - 2 * v) * .35 + v * v * .65);
  const pt = (i: number, q: number, s: number) => foil(sec[i], q, s, t, camber);
  const surf = b.surf;
  b.grid(sec.length, qs.length, (i, j) => pt(i, qs[j], 1), { dir: [0, 1, .2], group: o.group, crease: 60, uv: o.top ? (i, j, p) => o.top!(p, qs[j]) : undefined });
  if (o.bottomSurf) b.surf = o.bottomSurf;
  b.grid(sec.length, qs.length, (i, j) => pt(i, qs[j], o.flat ? .98 : -1), { dir: [0, -1, -.2], group: o.group, crease: 60, uv: o.bottom ? (i, j, p) => o.bottom!(p, qs[j]) : undefined });
  b.surf = surf;
}


/** who sits in it and what they hold. `fine` = 2: twice as many points round the helmet; `what`: only the person, only the wheel with the arms */
export function driver(b: MeshBuilder, set: (s: Surf, c: Swatch, part?: number) => void, lod: Lod, fine = 1, what: 'all' | 'person' | 'wheel' = 'all') {
  const hi = lod === 0, lo = lod === 2;
  if (what !== 'wheel') person(b, set, lod, fine, what === 'all'); if (lo || what === 'person') return;
  if (what === 'wheel') { for (const s of [1, -1] as const) { b.side = s; sleeve(b, set, hi); } b.side = 1; }
  steering(b, set, hi);
}
function person(b: MeshBuilder, set: (s: Surf, c: Swatch, part?: number) => void, lod: Lod, fine: number, rest: boolean) {
  const hi = lod === 0, lo = lod === 2;
  // helmet: egg with a pushed-out chin, visor as an inset band
  const R: V3 = [.123, .138, .150];
  const egg = (p: V3): V3 => { const [x, y, z] = p, chin = Math.max(0, -y - .1), f = Math.max(0, z); return [x * (1 - .16 * chin - .05 * Math.max(0, y) * y), y * (y < 0 ? .93 : 1), z * (1 + .10 * chin * f * 1.6) + (z < 0 ? -.03 * (1 - y * y) : 0) - .05 * chin]; };
  const nu = hi ? 13 * fine : lo ? 5 : 7, nv = hi ? 22 * fine : lo ? 8 : 12;
  set({ rough: .16, metal: 0, kind: Kind.Paint }, 'white', Part.Head);
  const HU = (I: Island) => (i: number, j: number): UV => uvIn(I, -Math.PI + (2 * Math.PI * j) / nv, -1.2 + (2.8 * i) / nu);
  b.ellipsoid(HEAD, R, nu, nv, { range: [-1.2, Math.PI / 2, -Math.PI, Math.PI], shape: egg, uv: HU(ISL.helmet0), uv1: HU(ISL.helmet1) });
  // visor
  set(M.glass, 'visor', Part.Head);
  const va = 1.22, n = hi ? 12 * fine : lo ? 4 : 6, m = hi ? 4 * fine : 2;
  b.ellipsoid(HEAD, [R[0] * 1.022, R[1] * 1.02, R[2] * 1.026], m, n, { range: [-.16, .44, -va, va], shape: (p, la, lo2) => { const e = Math.abs(lo2) / va, y = p[1] * (1 - .35 * e * e); return egg([p[0], y + .02, p[2]]); } });
  if (hi) {
    // visor frame shadow line + small rear spoiler
    set(M.soft, 'black', Part.Head);
    b.ellipsoid(HEAD, [R[0] * 1.012, R[1] * 1.012, R[2] * 1.014], 4 * fine, 12 * fine, { range: [-.22, .50, -1.3, 1.3], shape: (p, la, lo2) => { const e = Math.abs(lo2) / 1.3, y = p[1] * (1 - .3 * e * e); return egg([p[0], y + .02, p[2]]); } });
    set(M.carbon, 'carbon', Part.Head); b.box([0, .80, .165], [.05, 0, 0], [0, .004, 0], [0, .012, .035]);
  }
  if (lo) { set(M.soft, 'suit', Part.Torso); b.box([0, .53, .26], [.19, 0, 0], [0, .1, 0], [0, 0, .12]); return; }

  // neck, shoulders, HANS, belts
  set(M.soft, 'suit', Part.Head); b.tube([[0, .54, .25], [0, .62, .27]], hi ? 10 : 6, .065, .07, [1, 0, 0]);
  set(M.soft, 'suit', Part.Torso);
  b.ellipsoid([0, .475, .21], [.205, .135, .13], hi ? 8 : 5, hi ? 14 : 8, { e: .8 });
  for (const s of [1, -1] as const) {
    b.side = s;
    set(M.carbon, 'black', Part.Torso); if (hi) b.tube(smooth([[.0, .625, .155], [.07, .625, .175], [.10, .61, .25], [.085, .575, .33]], 2), 5, .024, .010, [0, 1, 0]);
    set(M.soft, 'belt', Part.Torso); if (hi) b.tube([[.085, .612, .20], [.075, .592, .29], [.06, .53, .352]], 4, .022, .003, [1, 0, 0]);
    // cockpit surround / headrest
    if (rest) { set(M.soft, 'headrest'); b.tube(hi ? smooth([[.200, .672, .66], [.199, .700, .48], [.190, .742, .28], [.168, .765, .13], [.11, .775, .055], [0, .777, .04]], 2) : [[.196, .68, .6], [.19, .742, .28], [.12, .775, .06], [0, .777, .04]], hi ? 7 : 5, (t) => .006 + .017 * Math.min(1, t * 2.4), (t) => .006 + .036 * Math.min(1, t * 1.7), [1, 0, -.4]);
      sleeve(b, set, hi); } // in this order: the baked light of the race car goes by vertex number
  }
  b.side = 1;
}

/** steering wheel, built in wheel space then tilted onto the column, and the hands on it */
function steering(b: MeshBuilder, set: (s: Surf, c: Swatch, part?: number) => void, hi: boolean) {
  const N = STEER_AXIS, S = wheelPoint;
  set(M.carbon, 'carbon', Part.Steer);
  const outline: [number, number][] = [[-.075, .062], [.075, .062], [.092, .040], [.092, -.030], [.070, -.062], [-.070, -.062], [-.092, -.030], [-.092, .040]];
  b.fan(outline.map(([x, y]) => S(x, y, .012)), { dir: N });
  b.fan(outline.map(([x, y]) => S(x, y, -.014)), { dir: mul(N, -1) });
  b.grid(2, outline.length + 1, (i, j) => { const o = outline[j % outline.length]; return S(o[0], o[1], i ? .012 : -.014); }, { from: S(0, 0, 0), crease: 30 });
  set(M.soft, 'black'); b.tube([S(0, 0, -.015), S(0, 0, -.16)], 6, .026, .026, [1, 0, 0]);
  if (hi) {
    set(M.display, 'black', Part.Steer);
    b.grid(2, 2, (i, j) => S(-.042 + i * .084, -.012 + j * .052, .0132), { dir: N, uv: (i, j) => [1 - i, 1 - j] });
    set(M.led, 'black', Part.Steer);
    b.grid(2, 2, (i, j) => S(-.055 + i * .11, .047 + j * .008, .0132), { dir: N, uv: (i, j) => [1 - i, 1 - j] });
    const btn: [number, number, Swatch][] = [[-.066, .034, 'btn1'], [.066, .034, 'btn2'], [-.066, .008, 'btn3'], [.066, .008, 'btn1'], [-.058, -.024, 'btn2'], [.058, -.024, 'btn3'], [-.02, -.038, 'accent'], [.02, -.038, 'white'], [0, -.046, 'btn2']];
    for (const [x, y, c] of btn) { set(M.satin, c, Part.Steer); b.tube([S(x, y, .011), S(x, y, .0185)], 6, .0062, .0062, [1, 0, 0], { cap: true }); }
  }
  for (const s of [1, -1] as const) {
    b.side = s;
    // grip + gloved hand
    set(M.soft, 'black', Part.Steer);
    b.tube(hi ? smooth([S(.094, .050, 0), S(.115, .030, 0), S(.118, -.018, 0), S(.100, -.052, 0)], 2) : [S(.1, .05, 0), S(.118, .0, 0), S(.1, -.05, 0)], hi ? 7 : 4, .017, .014, [1, 0, 0]);
    glove(b, set, hi);
  }
  b.side = 1; b.part = Part.Body;
}
