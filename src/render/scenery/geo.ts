import * as THREE from 'three';

/** Atlas rectangle, v axis pointing up. */
export interface Rect { u0: number; v0: number; u1: number; v1: number }

const HEX = new Map<string, [number, number, number]>();
export function rgb(hex: string): [number, number, number] {
  let c = HEX.get(hex);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    HEX.set(hex, c);
  }
  return c;
}
/** 0..16 linear emission → byte (square-root encoding, decoded in the shader) */
const glowByte = (g: number) => Math.round(Math.sqrt(Math.min(g, 16) / 16) * 255);

export const enum Face { L = 1, R = 2, F = 4, B = 8, T = 16, D = 32, Sides = 15, All = 63, NoBottom = 31 }

/**
 * Growable mesh builder. Everything static in the scenery is poured into a few of these.
 * Attributes: position f32x3, normal i8x4, uv u16x2, aCol u8x4 (sRGB + grunge), aAux u8x4 (glow, roughness, metal, spare), aLit u8x4 (baked light).
 * Local frame: +Z = facing/forward, +X = left of forward, +Y up (same as the cars).
 */
export class Geo {
  pos: Float32Array; nrm: Int8Array; uv: Uint16Array; col: Uint8Array; aux: Uint8Array; idx: Uint32Array;
  nv = 0; ni = 0;
  /** uv used for untextured faces */
  white: Rect = { u0: 0, v0: 0, u1: 0, v1: 0 };

  // current paint
  private r = 255; private g = 255; private b = 255; private gr = 200;
  /** 0..1: how much everything painted from now on bobs with the swell */
  buoy = 0;
  /** 0..1 how far this is from the pole of a flag; set per vertex by whoever builds one */
  flag = 0;
  private ax = 0; private ay = 200; private az = 0; private aw = 0;
  /** brightness of bottom / top vertices of quads and boxes: cheap ambient occlusion */
  lo = 1; hi = 1;

  // current frame
  ox = 0; oy = 0; oz = 0;
  private m = [1, 0, 0, 0, 1, 0, 0, 0, 1]; // columns X, Y, Z

  constructor(verts = 1024) {
    this.pos = new Float32Array(verts * 3); this.nrm = new Int8Array(verts * 4); this.uv = new Uint16Array(verts * 2);
    this.col = new Uint8Array(verts * 4); this.aux = new Uint8Array(verts * 4); this.idx = new Uint32Array(verts * 2);
  }
  get triangles() { return this.ni / 3; }

  private grow() {
    const n = (this.pos.length / 3) * 2;
    const f = <T extends Float32Array | Int8Array | Uint16Array | Uint8Array>(a: T, c: T): T => { c.set(a as never); return c; };
    this.pos = f(this.pos, new Float32Array(n * 3)); this.nrm = f(this.nrm, new Int8Array(n * 4)); this.uv = f(this.uv, new Uint16Array(n * 2));
    this.col = f(this.col, new Uint8Array(n * 4)); this.aux = f(this.aux, new Uint8Array(n * 4));
  }

  // ─── state ───
  paint(hex: string, rough = 0.8, metal = 0, glow = 0, grunge = 0.75): this {
    const c = rgb(hex);
    this.r = c[0]; this.g = c[1]; this.b = c[2]; this.gr = Math.round(grunge * 255);
    this.ax = glow > 0 ? glowByte(glow) : 0; this.ay = Math.round(rough * 255); this.az = Math.round(metal * 255); this.aw = Math.round(this.buoy * 255);
    return this;
  }
  /** multiply the current colour */
  tint(k: number): this {
    this.r = Math.min(255, this.r * k); this.g = Math.min(255, this.g * k); this.b = Math.min(255, this.b * k);
    return this;
  }
  ao(lo: number, hi = 1): this { this.lo = lo; this.hi = hi; return this; }
  /** height of the current frame's origin */
  originY(): number { return this.oy; }
  frame(x: number, y: number, z: number, yaw = 0, s = 1): this {
    this.ox = x; this.oy = y; this.oz = z;
    const c = Math.cos(yaw) * s, q = Math.sin(yaw) * s, m = this.m;
    m[0] = c; m[1] = 0; m[2] = -q; m[3] = 0; m[4] = s; m[5] = 0; m[6] = q; m[7] = 0; m[8] = c;
    return this;
  }
  /** frame with yaw, then pitch about local X (nose down positive) and roll about local Z */
  frameTilt(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, s = 1): this {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), m = this.m;
    this.ox = x; this.oy = y; this.oz = z;
    // R = Ry * Rx * Rz
    m[0] = (cy * cr + sy * sp * sr) * s; m[1] = cp * sr * s; m[2] = (-sy * cr + cy * sp * sr) * s;
    m[3] = (-cy * sr + sy * sp * cr) * s; m[4] = cp * cr * s; m[5] = (sy * sr + cy * sp * cr) * s;
    m[6] = sy * cp * s; m[7] = -sp * s; m[8] = cy * cp * s;
    return this;
  }
  /** nested frame: runs fn in a frame relative to the current one, then restores it */
  sub(x: number, y: number, z: number, yaw: number, fn: () => void, s = 1): this {
    const { ox, oy, oz } = this, m = this.m.slice();
    const wx = m[0] * x + m[3] * y + m[6] * z + ox, wy = m[1] * x + m[4] * y + m[7] * z + oy, wz = m[2] * x + m[5] * y + m[8] * z + oz;
    const c = Math.cos(yaw) * s, q = Math.sin(yaw) * s, n = this.m;
    for (let k = 0; k < 3; k++) {
      n[k] = m[k] * c - m[6 + k] * q;
      n[3 + k] = m[3 + k] * s;
      n[6 + k] = m[k] * q + m[6 + k] * c;
    }
    this.ox = wx; this.oy = wy; this.oz = wz;
    fn();
    this.ox = ox; this.oy = oy; this.oz = oz; this.m = m;
    return this;
  }

  // ─── primitives ───
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, k = 1): number {
    const i = this.nv++;
    if (i * 3 + 3 > this.pos.length) this.grow();
    const m = this.m, p = i * 3, q = i * 4;
    this.pos[p] = m[0] * x + m[3] * y + m[6] * z + this.ox;
    this.pos[p + 1] = m[1] * x + m[4] * y + m[7] * z + this.oy;
    this.pos[p + 2] = m[2] * x + m[5] * y + m[8] * z + this.oz;
    let wx = m[0] * nx + m[3] * ny + m[6] * nz, wy = m[1] * nx + m[4] * ny + m[7] * nz, wz = m[2] * nx + m[5] * ny + m[8] * nz;
    const l = 127 / (Math.hypot(wx, wy, wz) || 1);
    this.nrm[q] = wx * l; this.nrm[q + 1] = wy * l; this.nrm[q + 2] = wz * l;
    this.uv[i * 2] = u * 65535; this.uv[i * 2 + 1] = v * 65535;
    // the foot of things is not only darker, it is dirtier
    const e = k < 1 && this.gr > 60 ? (1 - k) * (this.gr / 255) : 0;
    this.col[q] = Math.min(255, this.r * k); this.col[q + 1] = Math.min(255, this.g * k * (1 - 0.16 * e)); this.col[q + 2] = Math.min(255, this.b * k * (1 - 0.42 * e)); this.col[q + 3] = this.gr;
    this.aux[q] = this.ax; this.aux[q + 1] = this.ay; this.aux[q + 2] = this.az; this.aux[q + 3] = this.flag > 0 ? 153 + 102 * this.flag : this.aw;
    return i;
  }
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  /** a,b,c,d counter-clockwise seen from the front; a,b = bottom edge (uses `lo`), c,d = top edge (`hi`) */
  quad(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number, t: Rect = this.white): this {
    const e1x = cx - ax, e1y = cy - ay, e1z = cz - az, e2x = dx - bx, e2y = dy - by, e2z = dz - bz;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const a = this.vert(ax, ay, az, nx, ny, nz, t.u0, t.v0, this.lo), b = this.vert(bx, by, bz, nx, ny, nz, t.u1, t.v0, this.lo);
    const c = this.vert(cx, cy, cz, nx, ny, nz, t.u1, t.v1, this.hi), d = this.vert(dx, dy, dz, nx, ny, nz, t.u0, t.v1, this.hi);
    this.tri(a, b, c); this.tri(a, c, d);
    return this;
  }
  tri3(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): this {
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, w = this.white;
    this.tri(this.vert(ax, ay, az, nx, ny, nz, w.u0, w.v0, this.lo), this.vert(bx, by, bz, nx, ny, nz, w.u0, w.v0, this.lo), this.vert(cx, cy, cz, nx, ny, nz, w.u0, w.v0, this.hi));
    return this;
  }
  /** upright rectangle facing +Z, centred on x, from y0 up */
  panel(x: number, y0: number, z: number, w: number, h: number, t?: Rect): this {
    const a = x - w / 2, b = x + w / 2;
    // seen from +Z the +X axis points right
    return this.quad(a, y0, z, b, y0, z, b, y0 + h, z, a, y0 + h, z, t);
  }
  /** axis-aligned box in the local frame; y0 is the bottom */
  box(x: number, y0: number, z: number, sx: number, sy: number, sz: number, faces: number = Face.NoBottom, t?: Rect): this {
    const a = x - sx / 2, b = x + sx / 2, c = z - sz / 2, d = z + sz / 2, y1 = y0 + sy;
    if (faces & Face.F) this.quad(a, y0, d, b, y0, d, b, y1, d, a, y1, d, t);
    if (faces & Face.B) this.quad(b, y0, c, a, y0, c, a, y1, c, b, y1, c, t);
    if (faces & Face.L) this.quad(b, y0, d, b, y0, c, b, y1, c, b, y1, d, t);
    if (faces & Face.R) this.quad(a, y0, c, a, y0, d, a, y1, d, a, y1, c, t);
    if (faces & (Face.T | Face.D)) {
      const lo = this.lo;
      this.lo = this.hi;
      if (faces & Face.T) this.quad(a, y1, d, b, y1, d, b, y1, c, a, y1, c, t);
      if (faces & Face.D) { const hi = this.hi; this.lo = this.hi = lo * 0.6; this.quad(a, y0, c, b, y0, c, b, y0, d, a, y0, d, t); this.hi = hi; }
      this.lo = lo;
    }
    return this;
  }
  /** vertical (tapered) cylinder with smooth sides */
  cyl(x: number, y0: number, z: number, r0: number, r1: number, h: number, seg = 8, cap = true, t: Rect = this.white): this {
    const s0 = this.nv, ny = (r0 - r1) / (h || 1);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.sin(a), d = Math.cos(a), u = t.u0 + ((t.u1 - t.u0) * i) / seg;
      this.vert(x + c * r0, y0, z + d * r0, c, ny, d, u, t.v0, this.lo);
      this.vert(x + c * r1, y0 + h, z + d * r1, c, ny, d, u, t.v1, this.hi);
    }
    for (let i = 0; i < seg; i++) { const q = s0 + i * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
    if (cap && r1 > 0.001) this.disc(x, y0 + h, z, r1, seg);
    return this;
  }
  disc(x: number, y: number, z: number, r: number, seg = 8): this {
    const w = this.white, c0 = this.vert(x, y, z, 0, 1, 0, w.u0, w.v0, this.hi), s0 = this.nv;
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vert(x + Math.sin(a) * r, y, z + Math.cos(a) * r, 0, 1, 0, w.u0, w.v0, this.hi); }
    for (let i = 0; i < seg; i++) this.tri(c0, s0 + i, s0 + i + 1);
    return this;
  }
  /** surface of revolution; profile = [radius, y] from bottom to top */
  lathe(x: number, y: number, z: number, profile: [number, number][], seg = 10, shade?: (i: number) => void): this {
    for (let k = 0; k + 1 < profile.length; k++) {
      shade?.(k);
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1], ny = r0 - r1, nh = y1 - y0, s0 = this.nv, w = this.white;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.sin(a), d = Math.cos(a);
        this.vert(x + c * r0, y + y0, z + d * r0, c * nh, ny, d * nh, w.u0, w.v0);
        this.vert(x + c * r1, y + y1, z + d * r1, c * nh, ny, d * nh, w.u0, w.v0);
      }
      for (let i = 0; i < seg; i++) { const q = s0 + i * 2; this.tri(q, q + 2, q + 3); this.tri(q, q + 3, q + 1); }
    }
    return this;
  }
  /** square beam between two points; w = width, h = height */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h = w): this {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    // side vector
    let sx = dz, sy = 0, sz = -dx, sl = Math.hypot(sx, sz);
    if (sl < 1e-4) { sx = 1; sz = 0; sl = 1; }
    sx = (sx / sl) * w * 0.5; sz = (sz / sl) * w * 0.5;
    // up = d × s (points up for level beams)
    let ux = dy * sz - dz * sy, uy = dz * sx - dx * sz, uz = dx * sy - dy * sx;
    const ul = Math.hypot(ux, uy, uz) || 1; ux = (ux / ul) * h * 0.5; uy = (uy / ul) * h * 0.5; uz = (uz / ul) * h * 0.5;
    const P = (e: 0 | 1, i: number, j: number): [number, number, number] => e
      ? [bx + sx * i + ux * j, by + sy * i + uy * j, bz + sz * i + uz * j]
      : [ax + sx * i + ux * j, ay + sy * i + uy * j, az + sz * i + uz * j];
    const ring: [number, number][] = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
    const lo = this.lo, hi = this.hi;
    this.lo = this.hi = Math.max(lo, hi);
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = ring[k], [i1, j1] = ring[(k + 1) % 4];
      const a = P(0, i0, j0), b = P(1, i0, j0), c = P(1, i1, j1), d = P(0, i1, j1);
      this.quad(a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    }
    this.lo = lo; this.hi = hi;
    return this;
  }
  /** gable roof over a rectangle: ridge along local X; o = overhang */
  gable(x: number, y: number, z: number, sx: number, sz: number, rise: number, o = 0.4, wallHex?: string): this {
    const a = x - sx / 2 - o, b = x + sx / 2 + o, c = z - sz / 2 - o, d = z + sz / 2 + o, k = rise * (1 + (2 * o) / sz), y0 = y - (rise * 2 * o) / sz;
    this.quad(a, y0, d, b, y0, d, b, y0 + k, z, a, y0 + k, z);
    this.quad(b, y0, c, a, y0, c, a, y0 + k, z, b, y0 + k, z);
    // underside lip
    this.box((a + b) / 2, y0 - 0.12, d - 0.06, b - a, 0.14, 0.12, Face.F | Face.D);
    this.box((a + b) / 2, y0 - 0.12, c + 0.06, b - a, 0.14, 0.12, Face.B | Face.D);
    if (wallHex) {
      this.paint(wallHex, 0.9);
      const e = x - sx / 2, f = x + sx / 2, g = z - sz / 2, h = z + sz / 2;
      this.tri3(f, y, h, f, y, g, f, y + rise, z);
      this.tri3(e, y, g, e, y, h, e, y + rise, z);
    }
    return this;
  }
  /** hipped roof */
  hip(x: number, y: number, z: number, sx: number, sz: number, rise: number, o = 0.4): this {
    const a = x - sx / 2 - o, b = x + sx / 2 + o, c = z - sz / 2 - o, d = z + sz / 2 + o, y1 = y + rise;
    const alongX = sx >= sz, r = Math.abs(sx - sz) / 2;
    const p0: [number, number] = alongX ? [x - r, z] : [x, z - r], p1: [number, number] = alongX ? [x + r, z] : [x, z + r];
    if (alongX) {
      this.quad(a, y, d, b, y, d, p1[0], y1, z, p0[0], y1, z);
      this.quad(b, y, c, a, y, c, p0[0], y1, z, p1[0], y1, z);
      this.tri3(b, y, d, b, y, c, p1[0], y1, z);
      this.tri3(a, y, c, a, y, d, p0[0], y1, z);
    } else {
      this.quad(b, y, d, b, y, c, x, y1, p0[1], x, y1, p1[1]);
      this.quad(a, y, c, a, y, d, x, y1, p1[1], x, y1, p0[1]);
      this.tri3(a, y, d, b, y, d, x, y1, p1[1]);
      this.tri3(b, y, c, a, y, c, x, y1, p0[1]);
    }
    this.box(x, y - 0.14, z, b - a, 0.14, d - c, Face.Sides | Face.D);
    return this;
  }
  /** half sphere / onion via lathe */
  dome(x: number, y: number, z: number, r: number, h: number, seg = 12, rings = 4): this {
    const p: [number, number][] = [];
    for (let i = 0; i <= rings; i++) { const a = (i / rings) * Math.PI * 0.5; p.push([Math.cos(a) * r, Math.sin(a) * h]); }
    p[rings][0] = 0.001;
    return this.lathe(x, y, z, p, seg);
  }

  append(o: Geo): this {
    const base = this.nv;
    while ((base + o.nv) * 3 > this.pos.length) this.grow();
    this.pos.set(o.pos.subarray(0, o.nv * 3), base * 3); this.nrm.set(o.nrm.subarray(0, o.nv * 4), base * 4); this.uv.set(o.uv.subarray(0, o.nv * 2), base * 2);
    this.col.set(o.col.subarray(0, o.nv * 4), base * 4); this.aux.set(o.aux.subarray(0, o.nv * 4), base * 4);
    this.nv += o.nv;
    for (let i = 0; i < o.ni; i += 3) this.tri(o.idx[i] + base, o.idx[i + 1] + base, o.idx[i + 2] + base);
    return this;
  }

  // ─── output ───
  build(opts: { aux?: boolean; lit?: Uint8Array | null } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.nv;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2, true));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col.slice(0, n * 4), 4, true));
    if (opts.aux !== false) g.setAttribute('aAux', new THREE.BufferAttribute(this.aux.slice(0, n * 4), 4, true));
    if (opts.lit) g.setAttribute('aLit', new THREE.BufferAttribute(opts.lit, 4, true));
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : this.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
