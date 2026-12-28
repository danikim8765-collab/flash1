/**
 * The medal as a solid. Radius of the coin = 1, +z is the front. Three medals, three builds:
 *  bronze  a struck coin: plain rounded rim, sandblasted ring
 *  silver  wider and cut: a faceted bezel, black enamel ring
 *  gold    a fluted bezel, red enamel ring, five lamps over the top and a laurel that stands free of the coin
 * On all of them the circuit that was just driven stands out of the field as a ridge.
 * One draw call per medal: `aK` says what a surface is made of, `aP` carries what the vertex shader needs to move it.
 */
import * as THREE from 'three';
import type { Medal } from '../../game/store';

export type Tier = NonNullable<Medal>;
/** what a surface is made of: polished metal, the engraved face, the struck back, a lamp glass, a leaf, dark backing metal, milled edge */
export const K = { metal: 0, face: 1, back: 2, lamp: 3, leaf: 4, dark: 5, edge: 6 } as const;

type V3 = [number, number, number];
class Solid {
  readonly p: number[] = []; readonly n: number[] = []; readonly k: number[] = []; readonly q: number[] = []; readonly i: number[] = [];
  v(p: V3, n: V3, k: number, q: readonly [number, number, number, number] = NONE): number {
    this.p.push(...p); this.n.push(...n); this.k.push(k); this.q.push(...q); return this.p.length / 3 - 1;
  }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d); }
  /** four corners, counter-clockwise from outside, one flat normal */
  flat(a: V3, b: V3, c: V3, d: V3, k: number, q = NONE) { const n = normal2(a, b, c, d); this.quad(this.v(a, n, k, q), this.v(b, n, k, q), this.v(c, n, k, q), this.v(d, n, k, q)); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 1)); g.setAttribute('aP', new THREE.Float32BufferAttribute(this.q, 4));
    g.setIndex(this.i); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2); return g;
  }
}
const NONE: readonly [number, number, number, number] = [0, 0, 0, 0];
function normal(a: V3, b: V3, c: V3): V3 {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}
/** from the diagonals: also right when two corners fall together */
const normal2 = (a: V3, b: V3, c: V3, d: V3): V3 => normal([0, 0, 0], [c[0] - a[0], c[1] - a[1], c[2] - a[2]], [d[0] - b[0], d[1] - b[1], d[2] - b[2]]);
const TAU = Math.PI * 2;

/** turned on a lathe: [r, z] from the middle of the front, over the rim, to the middle of the back. Hard edge between two steps, round along the way */
function lathe(s: Solid, prof: [number, number, number?][], seg: number, cx = 0, cy = 0) {
  for (let j = 1; j < prof.length; j++) {
    const [r0, z0] = prof[j - 1], [r1, z1, k = K.metal] = prof[j], l = Math.hypot(r1 - r0, z1 - z0), nr = -(z1 - z0) / l, nz = (r1 - r0) / l, at = s.p.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU, c = Math.cos(a), t = Math.sin(a), n: V3 = [nr * c, nr * t, nz];
      s.v([cx + r0 * c, cy + r0 * t, z0], n, k); s.v([cx + r1 * c, cy + r1 * t, z1], n, k);
    }
    for (let i = 0; i < seg; i++) { const b = at + i * 2; s.quad(b, b + 1, b + 3, b + 2); }
  }
}
/** a bezel of ridges and valleys. Every flank is a mirror of its own, so the light runs round it when the medal tilts */
function flutes(s: Solid, n: number, r0: number, z0: number, r1: number, z1: number, high: number, side: 1 | -1, out = 0) {
  const at = (r: number, a: number, z: number): V3 => [r * Math.cos(a), r * Math.sin(a), z];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, a1 = ((i + 0.5) / n) * TAU, a2 = ((i + 1) / n) * TAU, h = high * side;
    const v0i = at(r0, a0, z0), v0o = at(r1, a0, z1), ri = at(r0, a1, z0 + h * 0.55), ro = at(r1 + out, a1, z1 + h), v2i = at(r0, a2, z0), v2o = at(r1, a2, z1);
    if (side > 0) { s.flat(v0i, v0o, ro, ri, K.metal); s.flat(ri, ro, v2o, v2i, K.metal); }
    else { s.flat(v0i, ri, ro, v0o, K.metal); s.flat(ri, v2i, v2o, ro, K.metal); }
  }
}
/** the edge between two fluted faces */
function wall(s: Solid, n: number, r: number, z: number, high: number, out: number) {
  const at = (q: number, a: number, y: number): V3 => [q * Math.cos(a), q * Math.sin(a), y];
  for (let i = 0; i < n; i++) for (const h of [0, 1]) {
    const a0 = ((i + h * 0.5) / n) * TAU, a1 = ((i + 0.5 + h * 0.5) / n) * TAU, q0 = h ? out : 0, q1 = h ? 0 : out, y0 = z + (h ? high : 0), y1 = z + (h ? 0 : high);
    s.flat(at(r + q0, a0, y0), at(r + q0, a0, -y0), at(r + q1, a1, -y1), at(r + q1, a1, y1), K.metal);
  }
}

/** the circuit, closed, as a ridge with sloping flanks */
function ridge(s: Solid, pts: [number, number][], w: number, z0: number, z1: number, closed: boolean) {
  const n = pts.length, slope = w * 0.42, last = closed ? n : n - 1;
  const dir = (i: number): [number, number] => {
    const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const base = s.p.length / 3, N = Math.SQRT1_2;
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i], [nx, ny] = dir(i), at = (o: number, z: number): V3 => [x + nx * o, y + ny * o, z];
    s.v(at(w + slope, z0), [nx * N, ny * N, N], K.metal); s.v(at(w, z1), [nx * N, ny * N, N], K.metal);
    s.v(at(w, z1), [0, 0, 1], K.metal, [0, 0, 0, 1]); s.v(at(-w, z1), [0, 0, 1], K.metal, [0, 0, 0, 1]);
    s.v(at(-w, z1), [-nx * N, -ny * N, N], K.metal); s.v(at(-w - slope, z0), [-nx * N, -ny * N, N], K.metal);
  }
  for (let i = 0; i < last; i++) { const a = base + i * 6, b = base + ((i + 1) % n) * 6; for (const j of [0, 2, 4]) s.quad(a + j, b + j, b + j + 1, a + j + 1); }
}

/** a leaf with a raised rib. Pivot, order and side go along so that the shader can fold it out */
function leaf(s: Solid, x: number, y: number, a: number, len: number, wide: number, z: number, order: number, turn: number) {
  const steps = 7, ca = Math.cos(a), sa = Math.sin(a), q: [number, number, number, number] = [x, y, order, turn];
  const at = (t: number, o: number, h: number): V3 => { const bend = t * t * 0.1 * turn * len, u = t * len, v = o + bend; return [x + ca * u - sa * v, y + sa * u + ca * v, z + h]; };
  const half = (t: number) => wide * Math.sin(Math.PI * Math.min(1, t ** 0.72)) ** 0.9;
  const put = (front: boolean, A: V3, B: V3, C: V3, D: V3) => { if (normal2(A, B, C, D)[2] > 0 === front) s.flat(A, B, C, D, K.leaf, q); else s.flat(D, C, B, A, K.leaf, q); };
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps, w0 = half(t0), w1 = half(t1), rib = (t: number) => 0.05 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08));
    for (const b of [1, -1]) {
      put(true, at(t0, 0, rib(t0)), at(t0, w0 * b, 0), at(t1, w1 * b, 0), at(t1, 0, rib(t1)));
      put(false, at(t0, 0, -0.03), at(t0, w0 * b, 0), at(t1, w1 * b, 0), at(t1, 0, -0.03));
    }
  }
}
/** a strip along an arc with bevelled edges, front and back */
function arc(s: Solid, r0: number, r1: number, a0: number, a1: number, z: number, thick: number, seg: number, k: number = K.metal) {
  const at = (r: number, a: number, y: number): V3 => [r * Math.cos(a), r * Math.sin(a), y], b = Math.min(0.02, (r1 - r0) * 0.25);
  for (let i = 0; i < seg; i++) {
    const p = a0 + ((a1 - a0) * i) / seg, q = a0 + ((a1 - a0) * (i + 1)) / seg, f = z + thick / 2, g = z - thick / 2;
    s.flat(at(r0 + b, p, f), at(r1 - b, p, f), at(r1 - b, q, f), at(r0 + b, q, f), k);
    s.flat(at(r1 - b, p, f), at(r1, p, z), at(r1, q, z), at(r1 - b, q, f), k); s.flat(at(r0, p, z), at(r0 + b, p, f), at(r0 + b, q, f), at(r0, q, z), k);
    s.flat(at(r1 - b, p, g), at(r0 + b, p, g), at(r0 + b, q, g), at(r1 - b, q, g), k);
    s.flat(at(r1, p, z), at(r1 - b, p, g), at(r1 - b, q, g), at(r1, q, z), k); s.flat(at(r0 + b, p, g), at(r0, p, z), at(r0, q, z), at(r0 + b, q, g), k);
  }
}

/** where the lamps of the gold medal stand */
export const LAMPS = [0, 1, 2, 3, 4].map((i) => { const a = Math.PI / 2 + (2 - i) * 0.205; return { x: Math.cos(a) * 1.185, y: Math.sin(a) * 1.185 }; });

/** the outline of a circuit, or a stretch of road, evenly spaced and fitted into the field */
export function fit(flat: ArrayLike<number>, closed: boolean, radius = 0.555, n = 210): [number, number][] {
  const m = flat.length / 2; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < m; i++) { x0 = Math.min(x0, flat[i * 2]); x1 = Math.max(x1, flat[i * 2]); y0 = Math.min(y0, flat[i * 2 + 1]); y1 = Math.max(y1, flat[i * 2 + 1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; let far = 1; for (let i = 0; i < m; i++) far = Math.max(far, Math.hypot(flat[i * 2] - cx, flat[i * 2 + 1] - cy));
  const k = radius / far, len: number[] = [0], end = closed ? m : m - 1;
  for (let i = 0; i < end; i++) { const j = (i + 1) % m; len.push(len[i] + Math.hypot(flat[j * 2] - flat[i * 2], flat[j * 2 + 1] - flat[i * 2 + 1])); }
  const out: [number, number][] = []; let i = 0;
  for (let q = 0; q < n; q++) {
    const d = (len[end] * q) / (closed ? n : n - 1); while (i < end - 1 && len[i + 1] < d) i++;
    const j = (i + 1) % m, f = (d - len[i]) / Math.max(1e-6, len[i + 1] - len[i]);
    // maps grow downwards, medals do not
    out.push([(flat[i * 2] + (flat[j * 2] - flat[i * 2]) * f - cx) * k, -(flat[i * 2 + 1] + (flat[j * 2 + 1] - flat[i * 2 + 1]) * f - cy) * k]);
  }
  return out;
}

export function medalShape(tier: Tier, road: [number, number][], closed: boolean): THREE.BufferGeometry {
  const s = new Solid(), Z = tier === 'gold' ? 0.1 : tier === 'silver' ? 0.09 : 0.075, SEG = 96;
  // the engraved face, a hair lower in the middle, and the same on the back
  const face: [number, number, number?][] = [[0, Z - 0.03], [0.64, Z - 0.03, K.face], [0.655, Z - 0.012, K.metal], [0.67, Z - 0.012, K.metal], [0.682, Z - 0.03, K.metal], [0.838, Z - 0.03, K.face], [0.852, Z, K.metal]];
  const rear: [number, number, number?][] = [[0.852, -Z], [0.838, -Z + 0.03, K.metal], [0, -Z + 0.03, K.back]];
  if (tier === 'bronze') {
    const rim: [number, number, number?][] = [], R = 7; for (let i = 1; i <= R; i++) { const a = Math.PI / 2 - (i / R) * Math.PI * 0.42; rim.push([0.9 + Math.cos(a) * 0.1, Z - 0.02 + Math.sin(a) * 0.045, K.metal]); }
    const low = rim[R - 1];
    lathe(s, [...face, [0.875, Z + 0.02, K.metal], ...rim, [low[0], -low[1], K.edge], ...rim.slice(0, R - 1).reverse().map(([r, z]) => [r, -z, K.metal] as [number, number, number]), [0.875, -Z - 0.02, K.metal], [0.852, -Z, K.metal], ...rear.slice(1)], SEG);
  } else {
    lathe(s, face, SEG); lathe(s, rear, SEG);
    const n = tier === 'gold' ? 84 : 40, out = tier === 'gold' ? 0.012 : 0.03, high = tier === 'gold' ? 0.034 : 0.06, r = tier === 'gold' ? 1 : 1.035;
    flutes(s, n, 0.852, Z, r, Z - 0.045, high, 1, out); flutes(s, n, 0.852, -Z, r, -Z + 0.045, high, -1, out); wall(s, n, r, Z - 0.045, high, out);
  }
  ridge(s, road, closed ? 0.03 : 0.05, Z - 0.032, Z + 0.022, closed);
  if (!closed) {
    // a stretch of road has a direction: an arrow head at its end
    const [x, y] = road[road.length - 1], [px, py] = road[road.length - 5], a = Math.atan2(y - py, x - px), tip = (o: number): [number, number] => [x + Math.cos(a + o) * 0.2, y + Math.sin(a + o) * 0.2];
    ridge(s, [tip(2.35), [x + Math.cos(a) * 0.05, y + Math.sin(a) * 0.05], tip(-2.35)], 0.05, Z - 0.032, Z + 0.024, false);
  }
  if (tier === 'gold') {
    const right = 0.36, top = Math.PI / 2 - 0.62;
    // the bow the lamps sit on, and the twigs that run up to it
    arc(s, 1.07, 1.3, top + 0.09, Math.PI - top - 0.09, -0.02, 0.07, 22, K.dark); arc(s, 1.285, 1.32, top + 0.07, Math.PI - top - 0.07, 0, 0.1, 22); arc(s, 1.03, 1.075, -Math.PI / 2 + 0.05, top + 0.1, -0.05, 0.04, 40); arc(s, 1.03, 1.075, Math.PI - top - 0.1, Math.PI * 1.5 - 0.05, -0.05, 0.04, 40);
    LAMPS.forEach((l, i) => {
      lathe(s, [[0.058, 0.03], [0.062, 0.075], [0.083, 0.075], [0.092, 0.05], [0.092, 0]], 20, l.x, l.y);
      const at = s.p.length / 3; lathe(s, [[0, 0.085], [0.03, 0.078], [0.05, 0.06], [0.06, 0.035]].map(([r, z]) => [r, z, K.lamp] as [number, number, number]), 16, l.x, l.y);
      for (let v = at; v < s.p.length / 3; v++) s.q[v * 4] = i;
    });
    const NODES = 11;
    for (let i = 0; i < NODES; i++) {
      const t = i / (NODES - 1), a = -Math.PI / 2 + 0.13 + t * (top + 0.02 + Math.PI / 2 - 0.13), size = 0.44 - 0.12 * t;
      for (const m of [1, -1]) {
        const x = Math.cos(a) * 1.05 * m, y = Math.sin(a) * 1.05, along = m > 0 ? a + Math.PI / 2 : Math.PI / 2 - a;
        leaf(s, x, y, along - m * (0.78 - 0.2 * t), size, size * 0.19, -0.05, t, m); leaf(s, x, y, along - m * 0.3, size * 0.92, size * 0.17, 0.0, t + 0.05, m);
      }
    }
    // the knot: a cut stone where the twigs meet
    const c: V3 = [0, -1.09, 0.1], g = 8; for (let i = 0; i < g; i++) {
      const a = (i / g) * TAU, b = ((i + 1) / g) * TAU, R = 0.1, q = 0.055, o = (r: number, w: number, z: number): V3 => [c[0] + Math.cos(w) * r, c[1] + Math.sin(w) * r, z];
      s.flat(o(q, a, 0.085), o(R, a, 0), o(R, b, 0), o(q, b, 0.085), K.metal); s.flat(o(0, a, 0.085), o(q, a, 0.085), o(q, b, 0.085), o(0, b, 0.085), K.metal); s.flat(o(R, a, 0), o(0.02, a, -0.08), o(0.02, b, -0.08), o(R, b, 0), K.metal);
    }
  }
  return s.build();
}
