/**
 * Building blocks of the workshop: boxes with real chamfers, tubes, lathed parts, all in one soup with a colour and a surface per corner.
 * The chamfers are the point: they catch the lamps, and that is what tells a cabinet from a cardboard box.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];
/** what a surface does: its own colour, the team's two colours, a light of its own, something printed, a screen, a ceiling lamp (uv.x = which), metal that glows with the heat */
export const S = { plain: 0, team: 1, accent: 2, glow: 3, print: 4, screen: 5, lamp: 6, heat: 7 } as const;
/** corners of a picture in the atlas: left, top, right, bottom in 0..1 */
export type Rect = readonly [number, number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const C = new THREE.Color(), TAU = Math.PI * 2;

export class Kit {
  /** everything about a corner in a row: place, normal, colour, surface, picture, step */
  private d: Float32Array<ArrayBuffer>; private count = 0;
  constructor(vertices = 24000) { this.d = new Float32Array(ROW * vertices); }
  private rgb: V3 = [1, 1, 1]; private rough = .5; private metal = 0; private kind: number = S.plain; private mat = new THREE.Matrix4(); private nm = new THREE.Matrix3(); private flip = false;
  /** which move of the fitting this part belongs to, and how much light its lower end gets */
  step = 0; /** the boxes that follow have no back: from behind you look through them */
  wall = false; private dim: [number, number, number] = [0, 0, 1];
  /** colour and surface of everything from here on */
  use(color: string, rough = .5, metal = 0, kind: number = S.plain, gain = 1): this { C.set(color); this.rgb = [C.r * gain, C.g * gain, C.b * gain]; this.rough = rough; this.metal = metal; this.kind = kind; return this; }
  /** place what follows: moved, turned (x, y, z), scaled */
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): this {
    this.mat.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)); this.nm.getNormalMatrix(this.mat); this.flip = this.mat.determinant() < 0; return this;
  }
  /** darker from y1 down to y0, where it stands on the floor or behind something */
  shade(y0: number, y1: number, low: number): this { this.dim = [y0, y1, low]; return this; }
  private put(p: V3, n: V3, u: number, v: number) {
    if ((this.count + 1) * ROW > this.d.length) { const q = new Float32Array(this.d.length * 2); q.set(this.d); this.d = q; }
    const d = this.d, o = this.count++ * ROW, e = this.mat.elements, N = this.nm.elements, [x, y, z] = p, [a, b, c] = n, k = this.dim, h = e[1] * x + e[5] * y + e[9] * z + e[13];
    d[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; d[o + 1] = h; d[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const nx = N[0] * a + N[3] * b + N[6] * c, ny = N[1] * a + N[4] * b + N[7] * c, nz = N[2] * a + N[5] * b + N[8] * c, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; d[o + 3] = nx / l; d[o + 4] = ny / l; d[o + 5] = nz / l;
    d[o + 6] = this.rgb[0]; d[o + 7] = this.rgb[1]; d[o + 8] = this.rgb[2]; d[o + 9] = this.rough; d[o + 10] = this.metal; d[o + 11] = this.kind; d[o + 12] = k[1] > k[0] ? k[2] + (1 - k[2]) * Math.min(1, Math.max(0, (h - k[0]) / (k[1] - k[0]))) : 1; d[o + 13] = u; d[o + 14] = v; d[o + 15] = this.step;
  }
  tri(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, ta: readonly number[] = O2, tb: readonly number[] = O2, tc: readonly number[] = O2) {
    this.put(a, na, ta[0], ta[1]); if (this.flip) { this.put(c, nc, tc[0], tc[1]); this.put(b, nb, tb[0], tb[1]); } else { this.put(b, nb, tb[0], tb[1]); this.put(c, nc, tc[0], tc[1]); }
  }
  /** counter-clockwise seen from outside, starting bottom left */
  quad(a: V3, b: V3, c: V3, d: V3, r: Rect = FULL, n?: V3) {
    const k = n ?? norm(cross(sub(c, a), sub(d, b))); this.tri(a, b, c, k, k, k, [r[0], r[3]], [r[2], r[3]], [r[2], r[1]]); this.tri(a, c, d, k, k, k, [r[0], r[3]], [r[2], r[1]], [r[0], r[1]]);
  }
  /** centre, size, chamfer. `front` prints a picture on the +z face */
  box(x: number, y: number, z: number, w: number, h: number, d: number, b = Math.min(w, h, d) * .12, front?: Rect): this {
    const X = w / 2, Y = h / 2, Z = d / 2; b = Math.min(b, X, Y, Z);
    const P = (sx: number, sy: number, sz: number, k: 0 | 1 | 2): V3 => [x + sx * (k === 0 ? X : X - b), y + sy * (k === 1 ? Y : Y - b), z + sz * (k === 2 ? Z : Z - b)];
    const o = this.kind, face = (a: V3, c: V3, e: V3, g: V3, r?: Rect) => this.quad(a, c, e, g, r);
    face(P(-1, -1, 1, 2), P(1, -1, 1, 2), P(1, 1, 1, 2), P(-1, 1, 1, 2), front); if (front) this.kind = S.plain;
    if (!this.wall) face(P(1, -1, -1, 2), P(-1, -1, -1, 2), P(-1, 1, -1, 2), P(1, 1, -1, 2));
    face(P(1, -1, 1, 0), P(1, -1, -1, 0), P(1, 1, -1, 0), P(1, 1, 1, 0)); face(P(-1, -1, -1, 0), P(-1, -1, 1, 0), P(-1, 1, 1, 0), P(-1, 1, -1, 0));
    face(P(-1, 1, 1, 1), P(1, 1, 1, 1), P(1, 1, -1, 1), P(-1, 1, -1, 1)); face(P(-1, -1, -1, 1), P(1, -1, -1, 1), P(1, -1, 1, 1), P(-1, -1, 1, 1));
    if (b > 1e-4) {
      for (const s of SIGNS) for (const t of SIGNS) { // edges along x, y, z
        const e = (a: V3, c: V3, f: V3, g: V3, up: V3) => { const k = norm(cross(sub(f, a), sub(g, c))); if (k[0] * up[0] + k[1] * up[1] + k[2] * up[2] > 0) this.quad(a, c, f, g, FULL, k); else this.quad(g, f, c, a, FULL, [-k[0], -k[1], -k[2]]); };
        e(P(-1, s, t, 1), P(1, s, t, 1), P(1, s, t, 2), P(-1, s, t, 2), [0, s, t]); e(P(s, -1, t, 0), P(s, 1, t, 0), P(s, 1, t, 2), P(s, -1, t, 2), [s, 0, t]); e(P(s, t, -1, 0), P(s, t, 1, 0), P(s, t, 1, 1), P(s, t, -1, 1), [s, t, 0]);
      }
      for (const s of SIGNS) for (const t of SIGNS) for (const r of SIGNS) { const a = P(s, t, r, 0), c = P(s, t, r, 1), e = P(s, t, r, 2), k = norm([s, t, r]); if (s * t * r > 0) this.tri(a, c, e, k, k, k); else this.tri(a, e, c, k, k, k); }
    }
    this.kind = o; return this;
  }
  /** a pipe along points, round, with closed ends if wanted. `r` may change on the way */
  pipe(path: V3[], r: number | ((k: number) => number), n = 8, caps = true): this {
    const R = typeof r === 'number' ? () => r : r, L = path.length - 1, ring: { p: V3; n: V3 }[][] = []; let up: V3 = [0, 1, 0];
    for (let i = 0; i <= L; i++) {
      const d = norm(sub(path[Math.min(L, i + 1)], path[Math.max(0, i - 1)])); if (i === 0 && Math.abs(d[1]) > .9) up = [1, 0, 0];
      const x = norm(cross(up, d)), y = cross(d, x); up = y; const k = R(i / L);
      ring.push(Array.from({ length: n + 1 }, (_, j) => { const a = (j / n) * TAU, c = Math.cos(a), s = Math.sin(a), q: V3 = [x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s]; return { p: [path[i][0] + q[0] * k, path[i][1] + q[1] * k, path[i][2] + q[2] * k] as V3, n: q }; }));
    }
    for (let i = 0; i < L; i++) for (let j = 0; j < n; j++) { const a = ring[i][j], b = ring[i][j + 1], c = ring[i + 1][j + 1], d = ring[i + 1][j]; this.tri(a.p, b.p, c.p, a.n, b.n, c.n); this.tri(a.p, c.p, d.p, a.n, c.n, d.n); }
    if (caps) for (const e of [0, L]) { const k = norm(sub(path[e], path[e ? L - 1 : 1])), o = path[e]; for (let j = 0; j < n; j++) { const a = ring[e][j].p, b = ring[e][j + 1].p; if (e) this.tri(o, a, b, k, k, k); else this.tri(o, b, a, k, k, k); } }
    return this;
  }
  /** turned round the y axis: [radius, height] from bottom to top, hard edges between the steps unless `soft` */
  lathe(prof: [number, number][], n = 16, soft = false): this {
    const nr = prof.map((_, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)]; return norm([b[1] - a[1], -(b[0] - a[0]), 0]); });
    for (let i = 1; i < prof.length; i++) {
      const [r0, y0] = prof[i - 1], [r1, y1] = prof[i], f = norm([y1 - y0, -(r1 - r0), 0]), a = soft ? nr[i - 1] : f, b = soft ? nr[i] : f;
      for (let j = 0; j < n; j++) {
        const q = (k: number, r: number, y: number): V3 => [Math.sin((k / n) * TAU) * r, y, Math.cos((k / n) * TAU) * r], w = (k: number, v: V3): V3 => [Math.sin((k / n) * TAU) * v[0], v[1], Math.cos((k / n) * TAU) * v[0]];
        if (r0 > 1e-5) this.tri(q(j, r0, y0), q(j + 1, r0, y0), q(j + 1, r1, y1), w(j, a), w(j + 1, a), w(j + 1, b)); if (r1 > 1e-5) this.tri(q(j, r0, y0), q(j + 1, r1, y1), q(j, r1, y1), w(j, a), w(j + 1, b), w(j, b));
      }
    }
    return this;
  }
  get tris() { return this.count / 3; }
  /** all corners in a row, sixteen numbers each: what a worker can hand over */
  rows(): Float32Array<ArrayBuffer> { return this.d.slice(0, this.count * ROW); }
  build(): THREE.BufferGeometry { const g = fromRows(this.rows()); g.computeBoundingSphere(); return g; }
}
export function fromRows(d: Float32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), all = new THREE.InterleavedBuffer(d, ROW), a = (k: string, at: number, s: number) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(all, s, at));
  a('position', 0, 3); a('normal', 3, 3); a('aC', 6, 3); a('aM', 9, 4); a('aT', 13, 2); a('aF', 15, 1); return g;
}
const ROW = 16;
const O2 = [0, 0] as const, FULL: Rect = [0, 0, 1, 1], SIGNS = [-1, 1] as const;
/** a smooth line through a few points */
export function bend(p: V3[], k = 6): V3[] { return new THREE.CatmullRomCurve3(p.map((q) => new THREE.Vector3(...q)), false, 'centripetal').getPoints((p.length - 1) * k).map((q) => [q.x, q.y, q.z]); }
