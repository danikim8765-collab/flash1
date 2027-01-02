/**
 * The front wings of the garage. One entry is one wing; its number is the number of the part (data/parts.ts, `front0` …), and both the
 * race car (body.ts) and the close-up model (hero/front-wing.ts) are built from it. To add a wing: an entry here, a part there. Nothing
 * else counts them; there is room for 32 (KIT_BITS in data/parts.ts).
 */
import type { Swatch } from './layout';
import { curve } from './mesh';
import type { Section } from './shape';

/** one plane of the wing, along the span (x in m from the middle): chord, angle in degrees */
export type Plane = { c: [number, number][]; a: [number, number][]; tint?: Swatch };
const MAIN: Plane = { c: [[0, .15], [.2, .16], [.938, .135]], a: [[0, 0], [.3, 6], [.938, 8]] };
const FLAPS: Plane[] = [
  { c: [[.1, .085], [.4, .108], [.938, .095]], a: [[.1, 5], [.45, 16], [.938, 18]] },
  { c: [[.1, .068], [.4, .098], [.938, .085]], a: [[.1, 7], [.45, 27], [.938, 28]] },
  { c: [[.1, .05], [.45, .086], [.938, .075]], a: [[.1, 8], [.5, 37], [.938, 38]] },
];
/** most planes and winglets a wing can have */
export const PLANES = 5, CANARDS = 2;
/**
 * Planes from the main one to the last flap, what the far model shows instead of the flaps, height of the main plane and of the endplate
 * (z, y), how far that washes outwards, winglets on it.
 */
export interface FrontWing { el: Plane[]; far: Plane; y?: [number, number][]; end?: [number, number][]; flare?: number; canards?: number }
const five: Plane[] = [
  { c: [[0, .145], [.2, .15], [.938, .125]], a: [[0, 0], [.3, 7], [.938, 9]] },
  { c: [[.1, .078], [.4, .095], [.938, .084]], a: [[.1, 6], [.45, 20], [.938, 21]] },
  { c: [[.1, .062], [.4, .086], [.938, .074]], a: [[.1, 9], [.45, 33], [.938, 33]] },
  { c: [[.1, .046], [.45, .077], [.938, .066]], a: [[.1, 11], [.5, 45], [.938, 45]] },
  { c: [[.1, .034], [.45, .064], [.938, .056]], a: [[.1, 12], [.5, 57], [.938, 56]], tint: 'accent' },
];
export const FRONT_WINGS: FrontWing[] = [
  { el: [MAIN, ...FLAPS], far: { c: [[.1, .17], [.938, .24]], a: [[.1, 8], [.5, 26], [.938, 26]] } },
  // two planes, nearly flat, low endplates
  { el: [{ c: [[0, .15], [.2, .165], [.938, .14]], a: [[0, 0], [.3, 3], [.938, 4]] }, { c: [[.1, .09], [.4, .115], [.938, .10]], a: [[.1, 3], [.45, 9], [.938, 10]], tint: 'accent' }],
    far: { c: [[.1, .09], [.938, .11]], a: [[.1, 3], [.938, 10]] }, end: [[2.372, .175], [2.5, .178], [2.62, .170], [2.74, .140], [2.83, .098], [2.862, .072]] },
  // five planes, steep
  { el: five, far: { c: [[.1, .18], [.938, .27]], a: [[.1, 10], [.5, 38], [.938, 38]] }, end: [[2.372, .372], [2.5, .362], [2.62, .315], [2.74, .215], [2.83, .122], [2.862, .072]], canards: 1 },
  // loaded next to the nose, thin and low at the ends, which turn outwards
  { el: [{ c: [[0, .15], [.25, .168], [.938, .115]], a: [[0, 0], [.3, 8], [.938, 3]] }, { c: [[.1, .085], [.32, .118], [.938, .070]], a: [[.1, 6], [.32, 22], [.938, 7]] }, { c: [[.1, .068], [.32, .106], [.938, .052]], a: [[.1, 8], [.32, 35], [.938, 9]] }, { c: [[.1, .05], [.32, .092], [.938, .034]], a: [[.1, 9], [.32, 47], [.938, 11]], tint: 'accent' }],
    far: { c: [[.1, .18], [.3, .26], [.938, .15]], a: [[.1, 8], [.3, 34], [.938, 9]] }, end: [[2.372, .150], [2.5, .176], [2.62, .186], [2.74, .160], [2.83, .108], [2.862, .072]], flare: .062 },
  // an arched main plane, the flaps in a long wave, winglets on the endplates
  { el: [{ c: [[0, .15], [.3, .172], [.938, .13]], a: [[0, 0], [.3, 9], [.6, 5], [.938, 9]] }, { c: [[.1, .085], [.3, .100], [.62, .118], [.938, .088]], a: [[.1, 6], [.32, 15], [.62, 23], [.938, 15]] }, { c: [[.1, .066], [.3, .085], [.62, .108], [.938, .076]], a: [[.1, 8], [.32, 24], [.62, 37], [.938, 23]] }, { c: [[.1, .05], [.3, .070], [.62, .096], [.938, .064]], a: [[.1, 9], [.32, 32], [.62, 49], [.938, 30]], tint: 'accent' }],
    far: { c: [[.1, .17], [.6, .28], [.938, .22]], a: [[.1, 8], [.6, 34], [.938, 22]] }, y: [[0, .128], [.1, .128], [.24, .112], [.42, .064], [.62, .058], [.8, .078], [.93, .100]], flare: .034, canards: 2 },
];
/** every plane and winglet there can be: decides how the vertices of the race car hang together, nobody drives it */
export const EVERY_PLANE: FrontWing = { el: five, far: { c: [[.1, .17], [.938, .24]], a: [[.1, 8], [.5, 26], [.938, 26]] }, canards: CANARDS };
/** height of the endplate, of the main plane, and its front edge, where a wing does not say */
export const END: [number, number][] = [[2.372, .300], [2.5, .292], [2.62, .262], [2.74, .19], [2.83, .115], [2.862, .072]];
export const LOW: [number, number][] = [[0, .128], [.1, .126], [.28, .082], [.5, .070], [.75, .076], [.93, .092]];
export const EDGE: [number, number][] = [[0, 2.888], [.2, 2.888], [.5, 2.872], [.93, 2.782]];
/** outer face of the endplate: x at z, v = 0 (foot) … 1 (top) */
export const endX = (w: FrontWing, z: number, v: number) => .934 + (w.flare ?? .03) * Math.pow(Math.max(0, (2.72 - z) / .35), 1.6) * (1 - .3 * v) - .016 * (1 - Math.min(1, v * 6));

/** the planes of a wing, one after the other, each hung behind the one before: their sections at the places `xs` along the span (null = not on this wing) */
export function stack(w: FrontWing, els: (Plane | undefined)[], xs: number[]): { on: boolean; plane: Plane | undefined; sec: Section[] }[] {
  const lex = curve(EDGE), ley = curve(w.y ?? LOW); let z = xs.map(lex), y = xs.map(ley);
  return els.map((e, k) => {
    const on = !!e?.c.length, cc = curve(on ? e!.c : [[0, .002], [1, .002]]), aa = curve(on ? e!.a : [[0, 0], [1, 0]]), x0 = k ? .1 : 0, nz = [...z], ny = [...y];
    const sec = xs.map((x, i): Section => {
      const xx = Math.max(x, x0), a = (aa(xx) * Math.PI) / 180, c = cc(xx), l: Section['le'] = [xx, y[i] + (k && on ? .010 : 0), z[i] + (k ? (on ? .012 : .004) : 0)], t: Section['te'] = [xx, l[1] + Math.sin(a) * c, l[2] - Math.cos(a) * c];
      if (on) { ny[i] = t[1]; nz[i] = t[2]; } return { x: xx, le: l, te: t };
    });
    z = nz; y = ny; return { on, plane: e, sec };
  });
}
