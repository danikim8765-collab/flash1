/**
 * The shape of the car, as numbers: the skins every model of it is cut from (body.ts for the track, hero/ for close up) and what the
 * parts of the garage change. Car space: +Z nose, +X left, Y up, origin = CG projected on the road.
 */
import type { Swatch } from './layout';
import { Kind, Loft, curve, norm, type Surf, type V3 } from './mesh';

// ───────────────────────── surfaces (control polygons) ─────────────────────────

/** survival cell + nose: top centre → shoulder → flank → keel → bottom centre */
export const MONO = new Loft([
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
export const RIM = curve([[-.2, .15], [0.02, .185], [.2, .208], [.42, .216], [.62, .204], [.8, .17], [.92, .118], [.985, .06], [1.01, 0]]);

/** airbox + engine cover, down to where it dives into the sidepods */
export const COVER = new Loft([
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
/** upper edge of the shark fin */
export const finTop = curve([[-1.78, .842], [-1.45, .888], [-1.0, .926], [-.6, .948], [-.3, .962]]);

/** sidepod: inner top → shoulder → flank → lower lip → undercut → floor. 4th value sweeps the section in z. */
export const POD = new Loft([
  { z: .62, p: [[.24, .622, 1, .07], [.42, .646, 1.3, .055], [.70, .636, 1.7, -.02], [.775, .57, 1.3, -.055], [.757, .458, 1.4, -.085], [.60, .418, 1, -.065], [.42, .408, 1, -.03], [.24, .398, 1, 0]] },
  { z: .54, p: [[.25, .628, 1, .05], [.43, .652, 1.3, .04], [.712, .642, 1.6, -.015], [.79, .565, 1.2, -.04], [.77, .44, 1.3, -.06], [.60, .388, 1, -.045], [.42, .368, 1, -.02], [.26, .34, 1, 0]] },
  { z: .30, p: [[.27, .632], [.45, .652, 1.2], [.732, .640, 1.5], [.808, .54, 1.2], [.778, .385, 1.3], [.60, .285], [.46, .225], [.38, .06]] },
  { z: .00, p: [[.30, .620], [.46, .632], [.736, .612, 1.4], [.815, .505, 1.1], [.782, .335, 1.3], [.625, .225], [.535, .15], [.50, .05]] },
  { z: -.40, p: [[.315, .555], [.46, .540], [.716, .512, 1.3], [.80, .41, 1.1], [.772, .272, 1.3], [.66, .185], [.595, .12], [.58, .05]] },
  { z: -.80, p: [[.26, .455], [.41, .400], [.625, .362, 1.2], [.712, .29], [.695, .205, 1.2], [.638, .15], [.61, .10], [.60, .05]] },
  { z: -1.15, p: [[.19, .35], [.32, .275], [.455, .232], [.545, .185], [.553, .145], [.545, .11], [.53, .08], [.52, .05]] },
  { z: -1.45, p: [[.12, .25], [.22, .19], [.32, .155], [.40, .13], [.43, .115], [.44, .105], [.44, .09], [.44, .06]] },
]);

/** half width of the floor, height of its upper side */
export const floorEdge = curve([[-1.95, .545], [-1.32, .56], [-1.22, .585], [-1.12, .72], [-1.0, .79], [-.6, .805], [.1, .79], [.5, .73], [.8, .63], [.94, .52], [1.02, .36]]);
export const floorY = curve([[-1.97, .300], [-1.75, .235], [-1.5, .155], [-1.25, .085], [-1.0, .052], [-.4, .046], [.5, .05], [.72, .066], [.88, .10], [1.02, .15]]);

/** surfaces of the race car */
export const M = {
  paint: { rough: .3, metal: 0, kind: Kind.Paint }, carbon: { rough: .42, metal: .1, kind: Kind.Carbon },
  plain: { rough: .5, metal: 0, kind: Kind.Plain }, soft: { rough: .82, metal: 0, kind: Kind.Plain }, satin: { rough: .38, metal: 0, kind: Kind.Plain },
  steel: { rough: .28, metal: 1, kind: Kind.Plain }, titan: { rough: .4, metal: .9, kind: Kind.Plain },
  hole: { rough: 1, metal: 0, kind: Kind.Hole }, glass: { rough: .04, metal: .35, kind: Kind.Glass },
  light: { rough: .25, metal: 0, kind: Kind.RainLight }, gold: { rough: .3, metal: 1, kind: Kind.Plain }, gloss: { rough: .22, metal: 0, kind: Kind.Plain }, display: { rough: .2, metal: 0, kind: Kind.Display }, led: { rough: .3, metal: 0, kind: Kind.Led },
} satisfies Record<string, Surf>;

/** corners of the rear wing flap hinge, used by the DRS animation */
export const FLAP_PIVOT: [number, number] = [.946, -2.302]; // y, z
export const HEAD: V3 = [0, .716, .30];

/** Rear wings: main plane (dip in the middle, lift at the ends, or one flat height; front edge z; rear edge y, z), flap (front and rear edge), endplate, DRS motor */
export interface Rear { dip: number; up: number; flat?: number; z0: number; te: [number, number]; fl: [number, number]; ft: [number, number]; top: number; fore: number; cut: number; gills: number; beam: boolean; pod: number; tint?: Swatch }
export const R0: Rear = { dip: 0, up: 0, z0: -1.945, te: [.818, -2.182], fl: [.830, -2.172], ft: [.955, -2.306], top: 1, fore: 0, cut: 0, gills: 0, beam: false, pod: 1 };
/** by number of the part; the last one has everything on and only decides how the vertices of the race car hang together (the same below) */
export const REAR: Rear[] = [
  R0,
  { ...R0, flat: .812, z0: -2.01, te: [.838, -2.196], fl: [.848, -2.186], ft: [.896, -2.312], top: .68, fore: -.05, cut: .10, tint: 'accent' },
  { ...R0, dip: -.075, up: -.045, z0: -1.895, te: [.790, -2.150], fl: [.800, -2.132], ft: [.985, -2.296], top: 1.22, fore: .055, gills: 3 },
  { ...R0, dip: .012, up: .010, z0: -1.945, te: [.790, -2.082], fl: [.800, -2.066], ft: [.955, -2.306], pod: 1.9, tint: 'accent' },
  { ...R0, dip: -.080, up: .018, z0: -1.925, te: [.812, -2.176], fl: [.824, -2.164], ft: [.960, -2.306], top: 1.06, fore: .02, cut: .05, gills: 2, beam: true },
  { ...R0, gills: 3, beam: true, pod: 1.9 },
];
/** where the flap turns when DRS opens (y, z) and how far, per rear wing */
export const FLAP_TURN: [number, number, number][] = REAR.slice(0, -1).map((w, i) => (i ? [w.ft[0] - .009, w.ft[1] + .004, i === 1 ? .34 : i === 2 ? .72 : i === 3 ? .56 : .62] : [...FLAP_PIVOT, .62]));

export type Look = [Surf, Swatch];
/** Suspension: the arms, push rods (colour, surface, thickness) and the damper on them (colour, surface, radius, how deep the coils of its spring are) */
export interface Susp { arms: Look; arm: number; rod: [Swatch, Surf, number]; body: [Swatch, Surf]; r: number; coil: number }
export const SUSP: Susp[] = [
  { arms: [M.carbon, 'carbon'], arm: 1, rod: ['carbon', M.carbon, 1], body: ['steel', M.steel], r: 0, coil: 0 },
  { arms: [M.carbon, 'carbon'], arm: .92, rod: ['steel', M.steel, .8], body: ['btn3', M.gloss], r: .031, coil: .26 },
  { arms: [M.titan, 'titan'], arm: 1.12, rod: ['steel', M.steel, 1.35], body: ['btn1', M.gloss], r: .037, coil: .17 },
  { arms: [M.carbon, 'carbon'], arm: 1, rod: ['brass', M.gold, 1.05], body: ['brass', M.gold], r: .030, coil: 0 },
  { arms: [M.steel, 'steel'], arm: 1.05, rod: ['black', M.gloss, 1.2], body: ['accent', M.gloss], r: .036, coil: .06 },
  { arms: [M.carbon, 'carbon'], arm: 1, rod: ['steel', M.steel, 1], body: ['steel', M.steel], r: .034, coil: .2 },
];
/** Exhaust: radius at the front and at the end, how far it reaches, metal; small pipes of the turbo beside it; ears on the airbox */
export const PIPE: { r0: number; r1: number; z: number; look: Look; twin: boolean; ears: boolean }[] = [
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

/** a section of a wing: front and rear edge */
export interface Section { x: number; le: V3; te: V3 }
/** a point on an inverted aerofoil: q = 0 (front) … 1 (rear), s = 1 upper side, -1 lower side; thickness and camber as fractions of the chord */
export function foil({ le, te }: Section, q: number, s: number, t: number, camber: number, edge = .0012): V3 {
  const d: V3 = [te[0] - le[0], te[1] - le[1], te[2] - le[2]], c = Math.hypot(...d), u: V3 = [d[0] / c, d[1] / c, d[2] / c], prof = 2.6 * t * (1.05 * Math.sqrt(q) - .5 * q - .55 * q * q) * .55; // blunt nose, thin tail
  // up-normal inside the section plane
  const nx: V3 = Math.abs(u[0]) > .5 ? norm([-u[1], u[0], 0]) : norm([0, -u[2], u[1]]), up: V3 = nx[1] < 0 ? [-nx[0], -nx[1], -nx[2]] : nx;
  const h = (-camber * 4 * q * (1 - q) * .8 + s * Math.max(0, prof) + (q > .99 ? s * edge / c : 0)) * c;
  return [le[0] + d[0] * q + up[0] * h, le[1] + d[1] * q + up[1] * h, le[2] + d[2] * q + up[2] * h];
}
