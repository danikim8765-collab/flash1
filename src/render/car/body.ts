/** The FLASH ONE single-seater, modelled in code. Car space: +Z nose, +X left, Y up, origin = CG projected on the road. */
import { ISL, SWATCHES, sw, uvIn, type Island, type Swatch } from './layout';
import { Kind, Loft, MeshBuilder, Part, add, curve, mix3, mul, norm, range, sub, type CP, type GridOpt, type MeshData, type Surf, type UV, type V3 } from './mesh';

export type Lod = 0 | 1 | 2;

// ───────────────────────── surfaces (control polygons) ─────────────────────────

/** survival cell + nose: top centre → shoulder → flank → keel → bottom centre */
const MONO = new Loft([
  { z: 2.955, p: [[0, .186], [.001, .186], [.002, .185], [.002, .183], [.001, .182], [0, .182]] },
  { z: 2.945, p: [[0, .212], [.055, .211], [.078, .19], [.07, .165], [.045, .160], [0, .160]] },
  { z: 2.90, p: [[0, .243], [.085, .241], [.112, .205], [.10, .160], [.065, .150], [0, .150]] },
  { z: 2.78, p: [[0, .290], [.093, .288, 1.3], [.128, .23], [.113, .172], [.08, .160], [0, .160]] },
  { z: 2.50, p: [[0, .374], [.104, .371, 1.6], [.146, .29], [.13, .205], [.09, .190], [0, .190]] },
  { z: 2.20, p: [[0, .458], [.118, .454, 1.8], [.168, .355], [.15, .235], [.10, .215], [0, .215]] },
  { z: 1.95, p: [[0, .523], [.133, .520, 1.9], [.19, .41], [.17, .25], [.12, .228], [0, .228]] },
  { z: 1.60, p: [[0, .592], [.155, .590, 1.9], [.226, .47], [.20, .25], [.14, .215], [0, .215]] },
  { z: 1.25, p: [[0, .640], [.180, .639, 1.9], [.263, .51], [.24, .23], [.17, .185], [0, .185]] },
  { z: 1.00, p: [[0, .660], [.205, .660, 1.8], [.29, .55], [.27, .20], [.20, .14], [0, .14]] },
  { z: 0.70, p: [[0, .672], [.236, .675, 1.6], [.325, .58], [.31, .18], [.25, .09], [0, .09]] },
  { z: 0.40, p: [[0, .690], [.250, .698, 1.5], [.338, .62], [.33, .20], [.28, .07], [0, .07]] },
  { z: 0.15, p: [[0, .728], [.245, .737, 1.4], [.338, .66], [.34, .20], [.30, .07], [0, .07]] },
  { z: -0.20, p: [[0, .745], [.21, .75, 1.3], [.33, .66], [.34, .20], [.30, .07], [0, .07]] },
]);
/** its skin at z, q = 0 (top) … 1 (bottom) */
export const MONO_AT = (z: number, q: number): V3 => MONO.at(z, q * MONO.segs);
/** half width of the cockpit opening */
const RIM = curve([[-.2, .15], [0.02, .185], [.2, .208], [.42, .216], [.62, .204], [.8, .17], [.92, .118], [.985, .06], [1.01, 0]]);

/** airbox + engine cover, down to where it dives into the sidepods */
const COVER = new Loft([
  { z: 0.00, p: [[0, .952], [.080, .952, 1.5], [.122, .905], [.142, .82], [.175, .757], [.24, .715], [.30, .62]] },
  { z: -.06, p: [[0, .962], [.084, .962, 1.5], [.128, .912], [.152, .82], [.19, .75], [.26, .70], [.32, .60]] },
  { z: -.14, p: [[0, .965], [.084, .965, 1.5], [.130, .91], [.162, .81], [.21, .735], [.285, .675], [.345, .58]] },
  { z: -.35, p: [[0, .955], [.074, .953, 1.4], [.128, .89], [.18, .775], [.245, .69], [.315, .63], [.36, .54]] },
  { z: -.70, p: [[0, .892], [.056, .887, 1.3], [.112, .825], [.165, .70], [.23, .60], [.30, .53], [.34, .42]] },
  { z: -1.05, p: [[0, .790], [.048, .786, 1.2], [.098, .725], [.14, .61], [.185, .50], [.24, .42], [.28, .30]] },
  { z: -1.40, p: [[0, .672], [.043, .668, 1.2], [.086, .615], [.12, .51], [.15, .41], [.19, .32], [.22, .20]] },
  { z: -1.75, p: [[0, .560], [.043, .556], [.078, .51], [.098, .43], [.115, .35], [.13, .27], [.14, .18]] },
  { z: -2.00, p: [[0, .500], [.043, .496], [.068, .46], [.078, .41], [.082, .35], [.08, .30], [.07, .25]] },
]);
const finTop = curve([[-1.78, .842], [-1.45, .888], [-1.0, .926], [-.6, .948], [-.3, .962]]);

/** sidepod: inner top → shoulder → flank → lower lip → undercut → floor. 4th value sweeps the section in z. */
const POD = new Loft([
  { z: .62, p: [[.24, .622, 1, .07], [.42, .646, 1.3, .055], [.70, .636, 1.7, -.02], [.775, .57, 1.3, -.055], [.757, .458, 1.4, -.085], [.60, .418, 1, -.065], [.42, .408, 1, -.03], [.24, .398, 1, 0]] },
  { z: .54, p: [[.25, .628, 1, .05], [.43, .652, 1.3, .04], [.712, .642, 1.6, -.015], [.79, .565, 1.2, -.04], [.77, .44, 1.3, -.06], [.60, .388, 1, -.045], [.42, .368, 1, -.02], [.26, .34, 1, 0]] },
  { z: .30, p: [[.27, .632], [.45, .652, 1.2], [.732, .640, 1.5], [.808, .54, 1.2], [.778, .385, 1.3], [.60, .285], [.46, .225], [.38, .06]] },
  { z: .00, p: [[.30, .620], [.46, .632], [.736, .612, 1.4], [.815, .505, 1.1], [.782, .335, 1.3], [.625, .225], [.535, .15], [.50, .05]] },
  { z: -.40, p: [[.315, .555], [.46, .540], [.716, .512, 1.3], [.80, .41, 1.1], [.772, .272, 1.3], [.66, .185], [.595, .12], [.58, .05]] },
  { z: -.80, p: [[.26, .455], [.41, .400], [.625, .362, 1.2], [.712, .29], [.695, .205, 1.2], [.638, .15], [.61, .10], [.60, .05]] },
  { z: -1.15, p: [[.19, .35], [.32, .275], [.455, .232], [.545, .185], [.553, .145], [.545, .11], [.53, .08], [.52, .05]] },
  { z: -1.45, p: [[.12, .25], [.22, .19], [.32, .155], [.40, .13], [.43, .115], [.44, .105], [.44, .09], [.44, .06]] },
]);

const floorEdge = curve([[-1.95, .545], [-1.32, .56], [-1.22, .585], [-1.12, .72], [-1.0, .79], [-.6, .805], [.1, .79], [.5, .73], [.8, .63], [.94, .52], [1.02, .36]]);
const floorY = curve([[-1.97, .300], [-1.75, .235], [-1.5, .155], [-1.25, .085], [-1.0, .052], [-.4, .046], [.5, .05], [.72, .066], [.88, .10], [1.02, .15]]);

// ───────────────────────── build ─────────────────────────

const M = {
  paint: { rough: .3, metal: 0, kind: Kind.Paint }, carbon: { rough: .42, metal: .1, kind: Kind.Carbon },
  plain: { rough: .5, metal: 0, kind: Kind.Plain }, soft: { rough: .82, metal: 0, kind: Kind.Plain }, satin: { rough: .38, metal: 0, kind: Kind.Plain },
  steel: { rough: .28, metal: 1, kind: Kind.Plain }, titan: { rough: .4, metal: .9, kind: Kind.Plain },
  hole: { rough: 1, metal: 0, kind: Kind.Hole }, glass: { rough: .04, metal: .35, kind: Kind.Glass },
  light: { rough: .25, metal: 0, kind: Kind.RainLight }, gold: { rough: .3, metal: 1, kind: Kind.Plain }, gloss: { rough: .22, metal: 0, kind: Kind.Plain }, display: { rough: .2, metal: 0, kind: Kind.Display }, led: { rough: .3, metal: 0, kind: Kind.Led },
} satisfies Record<string, Surf>;

/** corners of the rear wing flap hinge, used by the DRS animation */
export const FLAP_PIVOT: [number, number] = [.946, -2.302]; // y, z
export const STEER_PIVOT: V3 = [0, .600, .735];
/** steering column axis (points at the driver) */
export const STEER_AXIS: V3 = norm([0, .36, -1]);
export const HEAD: V3 = [0, .716, .30];

export function buildBody(lod: Lod): MeshData {
  const b = new MeshBuilder(); fixed(b, lod); const n = b.count; fitted(b, lod, FULL);
  return b.build([0, 1, 2, 3, 4].map((v) => { const q = new MeshBuilder(); fitted(q, lod, v); return q; }), n);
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

// ───────────────────────── the pieces of the garage ─────────────────────────

type El = { c: [number, number][]; a: [number, number][]; tint?: Swatch };
/** the other pieces of a slot are hidden in this shape; FULL has all of them and only decides how the vertices hang together */
const FULL = 5, OFF: El = { c: [], a: [] };
const MAIN: El = { c: [[0, .15], [.2, .16], [.938, .135]], a: [[0, 0], [.3, 6], [.938, 8]] };
const FLAPS: El[] = [
  { c: [[.1, .085], [.4, .108], [.938, .095]], a: [[.1, 5], [.45, 16], [.938, 18]] },
  { c: [[.1, .068], [.4, .098], [.938, .085]], a: [[.1, 7], [.45, 27], [.938, 28]] },
  { c: [[.1, .05], [.45, .086], [.938, .075]], a: [[.1, 8], [.5, 37], [.938, 38]] },
];
/**
 * Front wings, by number of the part: elements ([chord, angle°] along the span), what the far model shows instead of the flaps, height of
 * the main plane and of the endplate, how far that washes outwards, winglets on it.
 */
interface Front { el: El[]; far: El; y?: [number, number][]; end?: [number, number][]; flare?: number; canards?: number }
const five: El[] = [
  { c: [[0, .145], [.2, .15], [.938, .125]], a: [[0, 0], [.3, 7], [.938, 9]] },
  { c: [[.1, .078], [.4, .095], [.938, .084]], a: [[.1, 6], [.45, 20], [.938, 21]] },
  { c: [[.1, .062], [.4, .086], [.938, .074]], a: [[.1, 9], [.45, 33], [.938, 33]] },
  { c: [[.1, .046], [.45, .077], [.938, .066]], a: [[.1, 11], [.5, 45], [.938, 45]] },
  { c: [[.1, .034], [.45, .064], [.938, .056]], a: [[.1, 12], [.5, 57], [.938, 56]], tint: 'accent' },
];
const FRONT: Front[] = [
  { el: [MAIN, ...FLAPS, OFF], far: { c: [[.1, .17], [.938, .24]], a: [[.1, 8], [.5, 26], [.938, 26]] } },
  // two planes, nearly flat, low endplates
  { el: [{ c: [[0, .15], [.2, .165], [.938, .14]], a: [[0, 0], [.3, 3], [.938, 4]] }, { c: [[.1, .09], [.4, .115], [.938, .10]], a: [[.1, 3], [.45, 9], [.938, 10]], tint: 'accent' }, OFF, OFF, OFF],
    far: { c: [[.1, .09], [.938, .11]], a: [[.1, 3], [.938, 10]] }, end: [[2.372, .175], [2.5, .178], [2.62, .170], [2.74, .140], [2.83, .098], [2.862, .072]] },
  // five planes, steep
  { el: five, far: { c: [[.1, .18], [.938, .27]], a: [[.1, 10], [.5, 38], [.938, 38]] }, end: [[2.372, .372], [2.5, .362], [2.62, .315], [2.74, .215], [2.83, .122], [2.862, .072]], canards: 1 },
  // loaded next to the nose, thin and low at the ends, which turn outwards
  { el: [{ c: [[0, .15], [.25, .168], [.938, .115]], a: [[0, 0], [.3, 8], [.938, 3]] }, { c: [[.1, .085], [.32, .118], [.938, .070]], a: [[.1, 6], [.32, 22], [.938, 7]] }, { c: [[.1, .068], [.32, .106], [.938, .052]], a: [[.1, 8], [.32, 35], [.938, 9]] }, { c: [[.1, .05], [.32, .092], [.938, .034]], a: [[.1, 9], [.32, 47], [.938, 11]], tint: 'accent' }, OFF],
    far: { c: [[.1, .18], [.3, .26], [.938, .15]], a: [[.1, 8], [.3, 34], [.938, 9]] }, end: [[2.372, .150], [2.5, .176], [2.62, .186], [2.74, .160], [2.83, .108], [2.862, .072]], flare: .062 },
  // an arched main plane, the flaps in a long wave, winglets on the endplates
  { el: [{ c: [[0, .15], [.3, .172], [.938, .13]], a: [[0, 0], [.3, 9], [.6, 5], [.938, 9]] }, { c: [[.1, .085], [.3, .100], [.62, .118], [.938, .088]], a: [[.1, 6], [.32, 15], [.62, 23], [.938, 15]] }, { c: [[.1, .066], [.3, .085], [.62, .108], [.938, .076]], a: [[.1, 8], [.32, 24], [.62, 37], [.938, 23]] }, { c: [[.1, .05], [.3, .070], [.62, .096], [.938, .064]], a: [[.1, 9], [.32, 32], [.62, 49], [.938, 30]], tint: 'accent' }, OFF],
    far: { c: [[.1, .17], [.6, .28], [.938, .22]], a: [[.1, 8], [.6, 34], [.938, 22]] }, y: [[0, .128], [.1, .128], [.24, .112], [.42, .064], [.62, .058], [.8, .078], [.93, .100]], flare: .034, canards: 2 },
  { el: five, far: { c: [[.1, .17], [.938, .24]], a: [[.1, 8], [.5, 26], [.938, 26]] }, canards: 2 },
];
/** Rear wings: main plane (dip in the middle, lift at the ends, or one flat height; front edge z; rear edge y, z), flap (front and rear edge), endplate, DRS motor */
interface Rear { dip: number; up: number; flat?: number; z0: number; te: [number, number]; fl: [number, number]; ft: [number, number]; top: number; fore: number; cut: number; gills: number; beam: boolean; pod: number; tint?: Swatch }
const R0: Rear = { dip: 0, up: 0, z0: -1.945, te: [.818, -2.182], fl: [.830, -2.172], ft: [.955, -2.306], top: 1, fore: 0, cut: 0, gills: 0, beam: false, pod: 1 };
const REAR: Rear[] = [
  R0,
  { ...R0, flat: .812, z0: -2.01, te: [.838, -2.196], fl: [.848, -2.186], ft: [.896, -2.312], top: .68, fore: -.05, cut: .10, tint: 'accent' },
  { ...R0, dip: -.075, up: -.045, z0: -1.895, te: [.790, -2.150], fl: [.800, -2.132], ft: [.985, -2.296], top: 1.22, fore: .055, gills: 3 },
  { ...R0, dip: .012, up: .010, z0: -1.945, te: [.790, -2.082], fl: [.800, -2.066], ft: [.955, -2.306], pod: 1.9, tint: 'accent' },
  { ...R0, dip: -.080, up: .018, z0: -1.925, te: [.812, -2.176], fl: [.824, -2.164], ft: [.960, -2.306], top: 1.06, fore: .02, cut: .05, gills: 2, beam: true },
  { ...R0, gills: 3, beam: true, pod: 1.9 },
];
/** where the flap turns when DRS opens (y, z) and how far, per rear wing */
export const FLAP_TURN: [number, number, number][] = REAR.slice(0, 5).map((w, i) => (i ? [w.ft[0] - .009, w.ft[1] + .004, i === 1 ? .34 : i === 2 ? .72 : i === 3 ? .56 : .62] : [...FLAP_PIVOT, .62]));

type Look = [Surf, Swatch];
/** Suspension: the arms, push rods (colour, surface, thickness) and the damper on them (colour, surface, radius, how deep the coils of its spring are) */
interface Susp { arms: Look; arm: number; rod: [Swatch, Surf, number]; body: [Swatch, Surf]; r: number; coil: number }
const SUSP: Susp[] = [
  { arms: [M.carbon, 'carbon'], arm: 1, rod: ['carbon', M.carbon, 1], body: ['steel', M.steel], r: 0, coil: 0 },
  { arms: [M.carbon, 'carbon'], arm: .92, rod: ['steel', M.steel, .8], body: ['btn3', M.gloss], r: .031, coil: .26 },
  { arms: [M.titan, 'titan'], arm: 1.12, rod: ['steel', M.steel, 1.35], body: ['btn1', M.gloss], r: .037, coil: .17 },
  { arms: [M.carbon, 'carbon'], arm: 1, rod: ['brass', M.gold, 1.05], body: ['brass', M.gold], r: .030, coil: 0 },
  { arms: [M.steel, 'steel'], arm: 1.05, rod: ['black', M.gloss, 1.2], body: ['accent', M.gloss], r: .036, coil: .06 },
  { arms: [M.carbon, 'carbon'], arm: 1, rod: ['steel', M.steel, 1], body: ['steel', M.steel], r: .034, coil: .2 },
];
/** Exhaust: radius at the front and at the end, how far it reaches, metal; small pipes of the turbo beside it; ears on the airbox */
const PIPE: { r0: number; r1: number; z: number; look: Look; twin: boolean; ears: boolean }[] = [
  { r0: .052, r1: .052, z: -2.075, look: [M.titan, 'hot'], twin: false, ears: false },
  { r0: .044, r1: .042, z: -2.070, look: [M.titan, 'hot'], twin: true, ears: false },
  { r0: .050, r1: .070, z: -2.120, look: [M.steel, 'steel'], twin: false, ears: false },
  { r0: .046, r1: .046, z: -2.150, look: [M.gloss, 'white'], twin: false, ears: false },
  { r0: .054, r1: .062, z: -2.130, look: [M.gold, 'brass'], twin: true, ears: true },
  { r0: .052, r1: .052, z: -2.075, look: [M.titan, 'hot'], twin: true, ears: true },
];
/** Battery: the strip of light on the engine cover that shows its charge: how long, how tall */
export const CHARGE: [number, number][] = [[0, 0], [.32, .26], [.86, .26], [.36, .50], [.74, .50], [.86, .4]];
export const CHARGE_Z = -.17;

/** everything one can swap in the garage, in shape `v` */
function fitted(b: MeshBuilder, lod: Lod, v: number) {
  const hi = lod === 0, mid = lod === 1, lo = lod === 2, set = paintWith(b), both = mirrored(b);
  const extra = (on: boolean, hide: V3, f: () => void) => { b.warp = on ? null : hide; f(); b.warp = null; };

  // ── front wing ──
  {
    b.slot = 2; const F = FRONT[v];
    const lex = curve([[0, 2.888], [.2, 2.888], [.5, 2.872], [.93, 2.782]]), ley = curve(F.y ?? [[0, .128], [.1, .126], [.28, .082], [.5, .070], [.75, .076], [.93, .092]]);
    const xs = hi ? [0, .08, .15, .23, .32, .42, .53, .64, .75, .85, .938] : mid ? [0, .15, .32, .55, .78, .938] : [0, .3, .938];
    // cumulative elements: [chord, angle°] at inner and outer end
    const els = lo ? [F.el[0], F.far] : F.el;
    both((L) => {
      let z = xs.map(lex), y = xs.map(ley);
      els.forEach((e, k) => {
        const on = !!e.c.length, cc = curve(on ? e.c : [[0, .002], [1, .002]]), aa = curve(on ? e.a : [[0, 0], [1, 0]]), x0 = k ? .1 : 0, sec: { x: number; le: V3; te: V3 }[] = [];
        const nz = [...z], ny = [...y];
        xs.forEach((x, i) => {
          const xx = Math.max(x, x0), a = (aa(xx) * Math.PI) / 180, c = cc(xx);
          const l: V3 = [xx, y[i] + (k && on ? .010 : 0), z[i] + (k ? (on ? .012 : .004) : 0)], t: V3 = [xx, l[1] + Math.sin(a) * c, l[2] - Math.cos(a) * c];
          sec.push({ x: xx, le: l, te: t }); if (on) { ny[i] = t[1]; nz[i] = t[2]; }
        });
        z = nz; y = ny;
        // outer 45 % is one part, inner another, so damage can take them separately
        const parts: [number, number, number][] = lo ? [[0, xs.length - 1, L ? Part.WingL : Part.WingR]] : (() => { const m = hi ? 4 : 2; return [[0, m, Part.Body], [m, xs.length - 1, L ? Part.WingL : Part.WingR]]; })();
        for (const [i0, i1, part] of parts) {
          set(M.paint, e.tint ?? 'primary', part);
          wing(b, sec.slice(i0, i1 + 1), hi ? 5 : mid ? 3 : 1, k === 0 ? .1 : .075, .09, { group: 'fw' + k, top: (p) => (e.tint ? b.swatch : uvIn(ISL.fwing, p[0] * b.side, p[2])), bottom: () => sw('carbon'), bottomSurf: M.carbon, flat: lo });
        }
      });
      // endplate: rises towards the rear, washes outwards
      const EP = L ? Part.EndplateL : Part.EndplateR, I = L ? ISL.fwEndL : ISL.fwEndR;
      const ez = hi ? [2.862, 2.83, 2.76, 2.68, 2.6, 2.52, 2.44, 2.372] : mid ? [2.862, 2.76, 2.6, 2.372] : [2.85, 2.6, 2.372];
      const ht = curve(F.end ?? [[2.372, .300], [2.5, .292], [2.62, .262], [2.74, .19], [2.83, .115], [2.862, .072]]), ev = hi ? [0, .12, .4, .75, 1] : [0, .5, 1];
      const X = (z: number, v: number) => .934 + (F.flare ?? .03) * Math.pow(Math.max(0, (2.72 - z) / .35), 1.6) * (1 - .3 * v) - .016 * (1 - Math.min(1, v * 6));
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

  // ── rear wing ──
  {
    b.slot = 3; const W = REAR[v];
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
      set(W.pod > 1 ? M.gloss : M.carbon, W.pod > 1 ? 'red' : 'carbon', Part.Rear); b.ellipsoid([0, .835 + (W.pod - 1) * .012 + (v === 1 ? .012 : 0), -2.10], [.016 * W.pod, .02 * W.pod, .075 * (W.pod > 1 ? 1.35 : 1)], 4, 6, {}); b.slot = 0; b.part = Part.Body;
    }
  }

  // ── suspension ──
  if (!lo) both(() => {
    b.slot = 5; const U = SUSP[v];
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

  // ── exhaust, ears of the airbox ──
  if (!lo) {
    b.slot = 1; const X = PIPE[v], n = hi ? 14 : 8, y = (z: number) => .425 + (-1.93 - z) * .083;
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

  // ── charge lights ──
  if (!lo) both(() => {
    b.slot = 6; const [len, tall] = CHARGE[v], m = hi ? 14 : 4, on = len > 0, k = v > 0 && v < 5 ? v - 1 : 0; set({ rough: .3, metal: 0, kind: Kind.Charge + k }, 'black');
    extra(on, [.05, .84, -.4], () => b.grid(m + 1, 3, (i, j) => { const z = CHARGE_Z - (len * i) / m, q = COVER.at(z, 1.46 - tall / 2 + (tall * j) / 2), w = j === 1 ? .0055 : .0035; return [q[0] + w, q[1] + w * .7, q[2]]; }, { dir: [1, .7, 0], crease: 80 }));
  });
  b.slot = 0;
}

interface WingOpt { group?: string; top?: (p: V3, q: number) => UV; bottom?: (p: V3, q: number) => UV; bottomSurf?: Surf; flat?: boolean }
/** Inverted aerofoil swept across a span. `t` thickness and `camber` are fractions of the chord. */
function wing(b: MeshBuilder, sec: { x: number; le: V3; te: V3 }[], n: number, t: number, camber: number, o: WingOpt) {
  const prof = (q: number) => 2.6 * t * (1.05 * Math.sqrt(q) - .5 * q - .55 * q * q * (1.0)) * .55; // blunt nose, thin tail
  const qs = range(0, 1, n).map((v) => v * v * (3 - 2 * v) * .35 + v * v * .65);
  const pt = (i: number, q: number, s: number): V3 => {
    const e = sec[i], d = sub(e.te, e.le), c = Math.hypot(d[0], d[1], d[2]); const u = mul(d, 1 / c);
    // up-normal inside the section plane
    const nx: V3 = Math.abs(u[0]) > .5 ? norm([-u[1], u[0], 0]) : norm([0, -u[2], u[1]]); const up = nx[1] < 0 ? mul(nx, -1) : nx;
    const h = -camber * 4 * q * (1 - q) * .8 + s * Math.max(0, prof(q)) + (q > .99 ? s * .0012 / c : 0);
    return add(add(e.le, mul(d, q)), mul(up, h * c));
  };
  const surf = b.surf;
  b.grid(sec.length, qs.length, (i, j) => pt(i, qs[j], 1), { dir: [0, 1, .2], group: o.group, crease: 60, uv: o.top ? (i, j, p) => o.top!(p, qs[j]) : undefined });
  if (o.bottomSurf) b.surf = o.bottomSurf;
  b.grid(sec.length, qs.length, (i, j) => pt(i, qs[j], o.flat ? .98 : -1), { dir: [0, -1, -.2], group: o.group, crease: 60, uv: o.bottom ? (i, j, p) => o.bottom!(p, qs[j]) : undefined });
  b.surf = surf;
}

/** Catmull-Rom refinement of a polyline */
export function smooth(p: V3[], k: number): V3[] {
  const o: V3[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      o.push([0, 1, 2].map((q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)) as V3);
    }
  }
  o.push(p[p.length - 1]); return o;
}

function driver(b: MeshBuilder, set: (s: Surf, c: Swatch, part?: number) => void, lod: Lod) {
  const hi = lod === 0, lo = lod === 2;
  // helmet: egg with a pushed-out chin, visor as an inset band
  const R: V3 = [.123, .138, .150];
  const egg = (p: V3): V3 => { const [x, y, z] = p, chin = Math.max(0, -y - .1), f = Math.max(0, z); return [x * (1 - .16 * chin - .05 * Math.max(0, y) * y), y * (y < 0 ? .93 : 1), z * (1 + .10 * chin * f * 1.6) + (z < 0 ? -.03 * (1 - y * y) : 0) - .05 * chin]; };
  const nu = hi ? 13 : lo ? 5 : 7, nv = hi ? 22 : lo ? 8 : 12;
  set({ rough: .16, metal: 0, kind: Kind.Paint }, 'white', Part.Head);
  const HU = (I: Island) => (i: number, j: number): UV => uvIn(I, -Math.PI + (2 * Math.PI * j) / nv, -1.2 + (2.8 * i) / nu);
  b.ellipsoid(HEAD, R, nu, nv, { range: [-1.2, Math.PI / 2, -Math.PI, Math.PI], shape: egg, uv: HU(ISL.helmet0), uv1: HU(ISL.helmet1) });
  // visor
  set(M.glass, 'visor', Part.Head);
  const va = 1.22, n = hi ? 12 : lo ? 4 : 6, m = hi ? 4 : 2;
  b.ellipsoid(HEAD, [R[0] * 1.022, R[1] * 1.02, R[2] * 1.026], m, n, { range: [-.16, .44, -va, va], shape: (p, la, lo2) => { const e = Math.abs(lo2) / va, y = p[1] * (1 - .35 * e * e); return egg([p[0], y + .02, p[2]]); } });
  if (hi) {
    // visor frame shadow line + small rear spoiler
    set(M.soft, 'black', Part.Head);
    b.ellipsoid(HEAD, [R[0] * 1.012, R[1] * 1.012, R[2] * 1.014], 4, 12, { range: [-.22, .50, -1.3, 1.3], shape: (p, la, lo2) => { const e = Math.abs(lo2) / 1.3, y = p[1] * (1 - .3 * e * e); return egg([p[0], y + .02, p[2]]); } });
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
    set(M.soft, 'headrest'); b.tube(hi ? smooth([[.200, .672, .66], [.199, .700, .48], [.190, .742, .28], [.168, .765, .13], [.11, .775, .055], [0, .777, .04]], 2) : [[.196, .68, .6], [.19, .742, .28], [.12, .775, .06], [0, .777, .04]], hi ? 7 : 5, (t) => .006 + .017 * Math.min(1, t * 2.4), (t) => .006 + .036 * Math.min(1, t * 1.7), [1, 0, -.4]);

    // arms
    set(M.soft, 'suit', Part.Steer);
    const grip = GRIP, el: V3 = [.205, .49, .40];
    b.tube(hi ? [[.185, .51, .24], el, mix3(el, grip, .5), add(grip, [.012, -.018, -.045])] : [[.185, .51, .24], el, add(grip, [.012, -.018, -.045])], hi ? 9 : 5, (t) => .056 - .024 * t, (t) => .054 - .022 * t, [1, 0, 0], { weight: (i) => (hi ? [0, 0, .5, 1][i] : [0, 0, 1][i]) });
  }
  b.side = 1;

  // steering wheel, built in wheel space then tilted onto the column
  const N = STEER_AXIS, up = norm([0, 1, N[1] / -N[2]]) , U: V3 = norm([0, -N[2], N[1]]);
  void up;
  const S = (x: number, y: number, d: number): V3 => [STEER_PIVOT[0] + x, STEER_PIVOT[1] + U[1] * y + N[1] * d, STEER_PIVOT[2] + U[2] * y + N[2] * d];
  const ax = (x: number, y: number, d: number): V3 => [x, U[1] * y + N[1] * d, U[2] * y + N[2] * d];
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
    set(M.soft, 'glove', Part.Steer);
    if (hi) {
      b.ellipsoid(S(.128, .000, .012), [.024, .044, .034], 6, 9, { e: .8 });
      for (let k = 0; k < 4; k++) { const y = .030 - k * .0175; b.tube([S(.142, y, -.008), S(.128, y, -.026), S(.106, y - .001, -.022)], 5, .0088, .0085, [0, 1, 0], { cap: true }); }
      b.tube([S(.132, .020, .030), S(.112, .036, .028), S(.094, .040, .021)], 6, .0105, .010, [0, 1, 0], { cap: true });
      set(M.soft, 'accent', Part.Steer); b.tube([add(GRIP, [.010, -.016, -.028]), add(GRIP, [.026, -.040, -.110])], 8, .045, .043, [1, 0, 0]);
    } else b.ellipsoid(S(.125, 0, .008), [.03, .045, .036], 4, 6);
  }
  b.side = 1; b.part = Part.Body; void ax;
}
const GRIP: V3 = [.128, .600, .735];
