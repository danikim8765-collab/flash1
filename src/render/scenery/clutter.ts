/**
 * Small things that make a wall a building: air conditioners, balconies, drainpipes, aerials, cables over the street.
 * Each is modelled once and repeated thousands of times (Stage.prop → Field: one instanced draw per kind, only near the camera).
 */
import type { Edge } from './barriers';
import { Face, type Geo } from './geo';
import type { Stage } from './stage';

export function clutterKinds(st: Stage): void {
  // local frame: +Z away from the wall, origin on it
  st.propKind('ac', 120, (g) => {
    g.paint('#9a9c98', 0.6, 0.3, 0, 0.9).ao(0.75, 1); g.box(0, 0.08, 0.34, 0.86, 0.62, 0.34, Face.All);
    g.paint('#26282b', 0.8, 0.2, 0, 0.4); g.sub(-0.14, 0.39, 0.515, 0, () => { g.panel(0, -0.25, 0, 0.5, 0.5); }); g.paint('#6c6e6c', 0.6, 0.3); g.panel(0.3, 0.16, 0.515, 0.16, 0.46);
    g.paint('#4a4c50', 0.7, 0.4).ao(0.8, 1); for (const x of [-0.33, 0.33]) { g.box(x, 0.02, 0.27, 0.05, 0.05, 0.54, Face.All); g.beam(x, -0.3, 0.02, x, 0.04, 0.46, 0.035); }
    g.paint('#b5b3aa', 0.7, 0, 0, 0.5); g.beam(0.43, 0.3, 0.3, 0.62, 0.3, 0.05, 0.05); g.beam(0.62, 0.3, 0.05, 0.62, -1.1, 0.05, 0.05);
  });
  st.propKind('balcony', 170, (g) => {
    g.paint('#77787a', 0.85, 0, 0, 1).ao(0.7, 1); g.box(0, 0, 0.55, 2.5, 0.14, 1.1, Face.All);
    g.paint('#34373c', 0.55, 0.5, 0, 0.5).ao(1, 1); g.box(0, 1.05, 1.06, 2.5, 0.06, 0.06, Face.All); for (const x of [-1.22, 1.22]) g.box(x, 1.05, 0.55, 0.06, 0.06, 1.1, Face.All);
    for (let i = 0; i <= 12; i++) g.box(-1.22 + i * 0.2033, 0.14, 1.06, 0.028, 0.92, 0.028, Face.F | Face.L | Face.R); for (const x of [-1.22, 1.22]) for (let i = 1; i < 5; i++) g.box(x, 0.14, i * 0.21, 0.028, 0.92, 0.028, Face.L | Face.R | Face.F);
    g.paint('#5b3d2a', 0.9); g.box(-0.8, 0.14, 0.75, 0.34, 0.3, 0.3); g.paint('#2f4a2a', 0.9); g.box(-0.8, 0.42, 0.75, 0.5, 0.36, 0.42); g.paint('#8b2f2a', 0.9); g.box(0.62, 0.95, 1.02, 0.5, 0.16, 0.2, Face.All); g.paint('#8d929a', 0.9); g.box(0.1, 0.62, 0.98, 0.55, 0.5, 0.03, Face.All);
  });
  st.propKind('pipe', 130, (g) => { g.paint('#6f7276', 0.6, 0.35, 0, 0.9).ao(0.8, 0.9); g.cyl(0, 0, 0.14, 0.07, 0.07, 3.2, 6, false); g.paint('#4a4c50', 0.7, 0.4); g.box(0, 1.5, 0.09, 0.22, 0.07, 0.2, Face.All); });
  st.propKind('aerial', 260, (g) => {
    g.paint('#3b3e44', 0.6, 0.5, 0, 0.3); g.cyl(0, 0, 0, 0.05, 0.03, 4.6, 5, false); for (let i = 0; i < 6; i++) g.box(0, 2.9 + i * 0.26, 0, 1.5 - i * 0.18, 0.035, 0.035, Face.All); g.beam(0, 2.6, 0, 1.1, 0, 0.5, 0.025); g.beam(0, 2.6, 0, -0.9, 0, 0.7, 0.025);
  });
  // unit span along X, sag 1: a loose bundle of three lines
  st.propKind('cable', 260, (g) => {
    g.paint('#0c0d10', 0.8, 0, 0, 0);
    for (const [dy, dz, k] of [[0, 0, 1], [0.22, 0.25, 0.8], [-0.12, 0.5, 1.25]]) for (let i = 0; i < 12; i++) { const a = i / 12 - 0.5, b = (i + 1) / 12 - 0.5; wire(g, a, (a * a * 4 - 1) * k + dy, dz, b, (b * b * 4 - 1) * k + dy, dz, 0.03); }
  });
}
/** two crossed ribbons: scaling the span along X keeps them as thin as they are */
function wire(g: Geo, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number) {
  g.quad(ax, ay - r, az, bx, by - r, bz, bx, by + r, bz, ax, ay + r, az); g.quad(bx, by - r, bz, ax, ay - r, az, ax, ay + r, az, bx, by + r, bz);
  g.quad(ax, ay, az + r, bx, by, bz + r, bx, by, bz - r, ax, ay, az - r); g.quad(ax, ay, az - r, bx, by, bz - r, bx, by, bz + r, ax, ay, az + r);
}

/** the street side of a building w wide whose storeys start at y0; W = local (x, z) to world */
export function dressFacade(st: Stage, W: (lx: number, lz: number) => [number, number], y: number, yaw: number, w: number, zf: number, y0: number, floors: number, flats: boolean, k: number): void {
  const rng = st.site.rng, n = Math.max(1, Math.floor(w / 2.9)), m = w / n, up = Math.min(floors, 9), balconies = flats && k % 3 === 1;
  const at = (name: string, lx: number, h: number, sy = 1, shade = 1) => { const [x, z] = W(lx, zf); st.prop(name, x, y + h, z, yaw, 1, sy, 1, shade); };
  for (let f = 0; f < up; f++) for (let c = 0; c < n; c++) {
    const X = -w / 2 + m * (c + 0.5), h = y0 + f * 3.2;
    if (balconies && (c + (k >> 1)) % 2 === 0 && f > 0) at('balcony', X, h + 0.12, 1, 0.75 + rng.next() * 0.4); else if (flats && rng.chance(0.3)) at('ac', X + rng.range(-0.25, 0.25), h + 0.14, 1, rng.range(0.55, 1));
  }
  for (const q of [0, Math.max(1, Math.floor(n / 2)), n]) if (rng.chance(0.6)) { const X = Math.max(-w / 2 + 0.2, Math.min(w / 2 - 0.2, -w / 2 + m * q)); for (let f = 0; f < up; f++) at('pipe', X, y0 + f * 3.2, 1, 0.8); }
}

/** cables from house to house over the street, denser in the old quarter */
export function overheadCables(st: Stage, edges: Record<1 | -1, Edge>): void {
  const { track, site } = st, rng = site.rng, a = edges[1], b = edges[-1];
  for (let s = 20; s < track.length; s += rng.range(17, 46)) {
    const i = track.idx(s), j = track.idx(s + rng.range(-7, 7)); if (!a.kind[i] || !b.kind[j] || site.pitSide(s, 1, 0) || site.pitSide(s, -1, 0) || Math.abs(track.kappa[i]) > 0.012) continue;
    const o = 8.6, ax = a.x[i] + a.ox[i] * o, az = a.z[i] + a.oz[i] * o, bx = b.x[j] + b.ox[j] * o, bz = b.z[j] + b.oz[j] * o, w = Math.hypot(bx - ax, bz - az), h = rng.range(12.2, 16.5);
    if (w > 58) continue;
    st.prop('cable', (ax + bx) / 2, (a.y[i] + b.y[j]) / 2 + h, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), w, rng.range(0.8, 1.9), 1);
  }
}
