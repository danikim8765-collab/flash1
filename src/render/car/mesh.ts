/**
 * Small modelling kernel for the car: a triangle-soup builder with smoothing groups + crease angles,
 * and a loft evaluated from rational quadratic splines (the way real bodywork is surfaced).
 * DOM-free so geometry can also be built (and AO baked) headless.
 */
export type V3 = [number, number, number];
export type UV = [number, number];

/** what the uber-shader does with a surface */
export const Kind = { Paint: 0, Carbon: 1, Plain: 2, Glass: 3, RainLight: 4, Display: 5, Led: 6, Hole: 7, Halo: 8, /** 9 … 12: charge lights of the four batteries of the garage */ Charge: 9,
  // only on the close-up model (hero/): a radiator core, a wire screen, a sticker, crumpled foil, woven belt, a lit lens
  Core: 13, Screen: 14, Sticker: 15, Foil: 16, Web: 17, Lens: 18 } as const;
/** what is drawn into a surface of the close-up model, in the local coordinates of `fx` (hero/surface.ts) */
export const Fx = { None: 0, Seam: 1, Torx: 2, Turn: 3, Rivet: 4, Weld: 5 } as const;
/** movable / hideable pieces, animated in the vertex shader */
export const Part = {
  Body: 0, Flap: 1, Steer: 2, Head: 3, EndplateL: 4, EndplateR: 5, WingL: 6, WingR: 7, Torso: 8, Rear: 9, MirrorL: 10, MirrorR: 11,
} as const;

export interface Surf { rough: number; metal: number; kind: number }

export interface Morph { slot: number; n: number; data: Float32Array }
/** a piece of the garage in all its shapes, [0] = as the car comes; its vertices in the builder start at `from` */
export interface Shaped { slot: number; from: number; alts: MeshBuilder[] }
export interface MeshData {
  position: Float32Array; normal: Int16Array; // xyz_ snorm16
  uv: Uint16Array; // uv, uv for the second driver, unorm16
  mat: Uint8Array; // rough, metal, kind, ao
  part: Uint8Array; // part, weight (or slot of the garage / 255), number among the vertices of its slot + 1 (low, high byte)
  index: Uint16Array | Uint32Array;
  /** other shapes of the pieces one can buy: per vertex of the slot and each of its `n` shapes MORPH numbers: a place, its shade, a normal and a surface (0 = as it is) */
  morph?: Morph[];
  /** close-up model only: place inside a detail (x, y), which detail (Fx), how much of the weather it gets; a colour of its own (a = 255) */
  fx?: Uint8Array; col?: Uint8Array;
}
/** numbers per vertex and shape */
export const MORPH = 8;
/** a flat colour, roughness, metalness and kind in one number */
const packSurf = (swatch: number, rough: number, metal: number, kind: number) => 1 + swatch + 32 * Math.round(rough * 31) + 1024 * Math.round(metal * 31) + 32768 * kind;

export interface GridOpt {
  /** interior point: faces are oriented away from it */
  from?: V3;
  /** or: a direction the surface faces on average */
  dir?: V3;
  /** neither: reverse the natural winding */
  flip?: boolean;
  crease?: number; // degrees
  /** share smoothing with other grids of the same group name */
  group?: string;
  uv?: (i: number, j: number, p: V3) => UV;
  uv1?: (i: number, j: number, p: V3) => UV;
  weight?: (i: number, j: number) => number;
  /** close-up model: place inside a detail, 0..1; a colour of its own, sRGB 0..1 */
  fx?: (i: number, j: number, p: V3) => UV;
  ink?: (i: number, j: number, p: V3) => V3;
}

export class MeshBuilder {
  private pos: number[] = []; private uvs: number[] = []; private mats: number[] = []; private parts: number[] = [];
  private tri: number[] = []; private sg: number[] = []; private cr: number[] = [];
  private groups = new Map<string, number>(); private nGroup = 0;
  surf: Surf = { rough: 0.4, metal: 0, kind: Kind.Plain };
  part = 0; swatch: UV = [0, 0];
  /** slot of the garage this piece belongs to (1 …), 0 = none; and where a piece is hidden while it is not fitted */
  slot = 0; warp: V3 | null = null; private slots: number[] = [];
  /** number of the flat colour in use, and of every vertex (-1 = it has a place in the painting) */
  tint = 0; private flat: number[] = [];
  /** mirror everything to the other side */
  side: 1 | -1 = 1;
  /** the close-up model carries more per vertex: which detail is drawn here, how much dust and how many chips it gets, how much light reaches it, a colour of its own */
  detail = 0; weather = 1; shade = 1; ink: V3 | null = null; private fxs: number[] = []; private inks: number[] = []; private shades: number[] = [];
  constructor(readonly rich = false) {}

  get triangles() { return this.tri.length / 3; }

  private v(p: V3, uv: UV, uv1: UV, w: number, fx?: UV, ink: V3 | null = this.ink): number {
    if (this.warp) p = this.warp; if (this.rich) { this.fxs.push(fx ? fx[0] : .5, fx ? fx[1] : .5, this.detail, this.weather); this.shades.push(this.shade); if (ink) this.inks.push(ink[0], ink[1], ink[2], 1); else this.inks.push(0, 0, 0, 0); }
    this.slots.push(this.slot); this.flat.push(uv === this.swatch ? this.tint : -1); if (this.slot) w = this.slot / 255;
    this.pos.push(p[0] * this.side, p[1], p[2]); this.uvs.push(uv[0], uv[1], uv1[0], uv1[1]);
    this.mats.push(this.surf.rough, this.surf.metal, this.surf.kind); this.parts.push(this.part, w);
    return this.pos.length / 3 - 1;
  }
  private group(name?: string): number {
    if (!name) return this.nGroup++;
    let g = this.groups.get(name);
    if (g === undefined) this.groups.set(name, (g = this.nGroup++));
    return g;
  }

  /** (nu × nv) vertex grid. */
  grid(nu: number, nv: number, f: (i: number, j: number) => V3, o: GridOpt = {}) {
    const base = this.pos.length / 3, sg = this.group(o.group), cos = Math.cos(((o.crease ?? 55) * Math.PI) / 180);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const p = f(i, j), uv = o.uv ? o.uv(i, j, p) : this.swatch;
      this.v(p, uv, o.uv1 ? o.uv1(i, j, p) : uv, o.weight ? o.weight(i, j) : 1, o.fx?.(i, j, p), o.ink?.(i, j, p));
    }
    const start = this.tri.length;
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
      const a = base + i * nv + j, b = a + nv, c = b + 1, d = a + 1;
      // split along the shorter diagonal: cleaner shading on twisted quads
      if (this.d2(a, c) <= this.d2(b, d)) this.tri.push(a, b, c, a, c, d);
      else this.tri.push(a, b, d, b, c, d);
    }
    this.finish(start, sg, cos, o);
  }

  /** polygon fan around its first vertex (convex, planar-ish) */
  fan(pts: V3[], o: GridOpt = {}) {
    const base = this.pos.length / 3, sg = this.group(o.group), cos = Math.cos(((o.crease ?? 30) * Math.PI) / 180);
    pts.forEach((p, i) => { const uv = o.uv ? o.uv(i, 0, p) : this.swatch; this.v(p, uv, o.uv1 ? o.uv1(i, 0, p) : uv, o.weight ? o.weight(i, 0) : 1, o.fx?.(i, 0, p), o.ink?.(i, 0, p)); });
    const start = this.tri.length;
    for (let i = 1; i < pts.length - 1; i++) this.tri.push(base, base + i, base + i + 1);
    this.finish(start, sg, cos, o);
  }

  private d2(a: number, b: number) {
    const p = this.pos; let s = 0;
    for (let k = 0; k < 3; k++) { const d = p[a * 3 + k] - p[b * 3 + k]; s += d * d; }
    return s;
  }
  private faceN(t: number, out: number[]) {
    const p = this.pos, a = this.tri[t] * 3, b = this.tri[t + 1] * 3, c = this.tri[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
  }
  private finish(start: number, sg: number, cos: number, o: GridOpt) {
    const n = [0, 0, 0], p = this.pos;
    let flip = !!o.flip;
    if (o.from || o.dir) {
      let s = 0;
      for (let t = start; t < this.tri.length; t += 3) {
        this.faceN(t, n);
        const a = this.tri[t] * 3, c = this.tri[t + 2] * 3;
        if (o.dir) s += n[0] * o.dir[0] * this.side + n[1] * o.dir[1] + n[2] * o.dir[2];
        else { const f = o.from!; s += n[0] * ((p[a] + p[c]) / 2 - f[0] * this.side) + n[1] * ((p[a + 1] + p[c + 1]) / 2 - f[1]) + n[2] * ((p[a + 2] + p[c + 2]) / 2 - f[2]); }
      }
      flip = s < 0;
    }
    for (let t = start; t < this.tri.length; t += 3) {
      if (flip) { const q = this.tri[t + 1]; this.tri[t + 1] = this.tri[t + 2]; this.tri[t + 2] = q; }
      this.sg.push(sg); this.cr.push(cos);
    }
  }

  // ── primitives ─────────────────────────────────────────────

  /** elliptical tube through points. `w` half-size along `ref`, `h` half-size across. */
  tube(path: V3[], n: number, w: number | ((k: number) => number), h: number | ((k: number) => number), ref: V3, o: GridOpt & { cap?: boolean } = {}) {
    const m = path.length, ring: V3[][] = [];
    for (let k = 0; k < m; k++) {
      const a = path[Math.max(0, k - 1)], b = path[Math.min(m - 1, k + 1)];
      const t = norm(sub(b, a)); let s = sub(ref, mul(t, dot(ref, t))); s = norm(s);
      const c = cross(t, s), tt = m > 1 ? k / (m - 1) : 0, ww = typeof w === 'function' ? w(tt) : w, hh = typeof h === 'function' ? h(tt) : h;
      const r: V3[] = [];
      for (let j = 0; j <= n; j++) { const an = (j / n) * Math.PI * 2, x = Math.cos(an) * ww, y = Math.sin(an) * hh; r.push([path[k][0] + s[0] * x + c[0] * y, path[k][1] + s[1] * x + c[1] * y, path[k][2] + s[2] * x + c[2] * y]); }
      ring.push(r);
    }
    // outward = away from the axis
    const f = (i: number, j: number) => ring[i][j];
    const start = this.tri.length;
    this.grid(m, n + 1, f, { crease: 70, ...o });
    this.orientAxis(start, path);
    if (o.cap) for (const e of [0, m - 1]) {
      const q = e ? sub(path[m - 1], path[m - 2]) : sub(path[0], path[1]);
      this.fan(ring[e].slice(0, n), { uv: o.uv ? () => o.uv!(e, 0, path[e]) : undefined, dir: q, weight: o.weight ? () => o.weight!(e, 0) : undefined });
    }
  }
  /** turns the faces made since `start` round if they score below zero on the whole */
  protected orient(start: number, score: (n: V3, p: V3) => number) {
    const n: V3 = [0, 0, 0], p = this.pos; let s = 0;
    for (let t = start; t < this.tri.length; t += 3) { this.faceN(t, n); const a = this.tri[t] * 3, b = this.tri[t + 1] * 3, c = this.tri[t + 2] * 3; s += score(n, [(p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3]); }
    if (s < 0) for (let t = start; t < this.tri.length; t += 3) { const q = this.tri[t + 1]; this.tri[t + 1] = this.tri[t + 2]; this.tri[t + 2] = q; }
  }
  private orientAxis(start: number, path: V3[]) {
    const n = [0, 0, 0], p = this.pos; let s = 0;
    for (let t = start; t < this.tri.length; t += 3) {
      this.faceN(t, n);
      const a = this.tri[t] * 3, b = this.tri[t + 1] * 3, c = this.tri[t + 2] * 3;
      const q: V3 = [((p[a] + p[b] + p[c]) / 3) * this.side, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3];
      let best = 1e9, bp: V3 = q;
      for (let k = 0; k < path.length - 1; k++) {
        const d = sub(path[k + 1], path[k]), tt = Math.max(0, Math.min(1, dot(sub(q, path[k]), d) / Math.max(1e-9, dot(d, d))));
        const e: V3 = [path[k][0] + d[0] * tt, path[k][1] + d[1] * tt, path[k][2] + d[2] * tt], dd = dot(sub(q, e), sub(q, e));
        if (dd < best) { best = dd; bp = e; }
      }
      s += n[0] * this.side * (q[0] - bp[0]) + n[1] * (q[1] - bp[1]) + n[2] * (q[2] - bp[2]);
    }
    if (s < 0) for (let t = start; t < this.tri.length; t += 3) { const q = this.tri[t + 1]; this.tri[t + 1] = this.tri[t + 2]; this.tri[t + 2] = q; }
  }

  /** box with bevelled (rounded-looking) edges; axes given as half vectors */
  box(c: V3, x: V3, y: V3, z: V3, o: GridOpt = {}) {
    const pt = (a: number, b: number, d: number): V3 => [c[0] + x[0] * a + y[0] * b + z[0] * d, c[1] + x[1] * a + y[1] * b + z[1] * d, c[2] + x[2] * a + y[2] * b + z[2] * d];
    const face = (f: (a: number, b: number) => V3) => this.grid(2, 2, (i, j) => f(i * 2 - 1, j * 2 - 1), { crease: 20, ...o, from: c });
    face((a, b) => pt(a, b, 1)); face((a, b) => pt(a, b, -1)); face((a, b) => pt(a, 1, b)); face((a, b) => pt(a, -1, b)); face((a, b) => pt(1, a, b)); face((a, b) => pt(-1, a, b));
  }

  /** superellipsoid blob: smooth when e = 1, boxier towards 0.4 */
  ellipsoid(c: V3, r: V3, nu: number, nv: number, o: GridOpt & { e?: number; range?: [number, number, number, number]; shape?: (p: V3, lat: number, lon: number) => V3 } = {}) {
    const e = o.e ?? 1, [la0, la1, lo0, lo1] = o.range ?? [-Math.PI / 2, Math.PI / 2, 0, Math.PI * 2];
    const sp = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
    this.grid(nu + 1, nv + 1, (i, j) => {
      const la = la0 + ((la1 - la0) * i) / nu, lo = lo0 + ((lo1 - lo0) * j) / nv;
      const cl = sp(Math.cos(la)); let p: V3 = [sp(Math.sin(lo)) * cl, sp(Math.sin(la)), sp(Math.cos(lo)) * cl];
      if (o.shape) p = o.shape(p, la, lo);
      return [c[0] + p[0] * r[0], c[1] + p[1] * r[1], c[2] + p[2] * r[2]];
    }, { crease: 80, ...o, from: c });
  }

  get count() { return this.pos.length / 3; }
  /**
   * `pieces`: what comes in several shapes, built once more in each of them. This builder holds them with everything fitted, which
   * decides how the vertices hang together.
   */
  build(pieces?: Shaped[]): MeshData {
    const nt = this.tri.length / 3, nvS = this.pos.length / 3, P = this.pos, T = this.tri;
    const fn = new Float32Array(nt * 3), n = [0, 0, 0], ok = new Uint8Array(nt), len = new Float32Array(nt);
    for (let t = 0; t < nt; t++) {
      this.faceN(t * 3, n); const l = Math.hypot(n[0], n[1], n[2]);
      if (l > 2e-9) { ok[t] = 1; len[t] = l; fn[t * 3] = n[0]; fn[t * 3 + 1] = n[1]; fn[t * 3 + 2] = n[2]; }
    }
    // corners in the same place are one point …
    const q = new Int32Array(nvS * 3); for (let i = 0; i < q.length; i++) q[i] = Math.round(P[i] * 5000);
    const vId = new Int32Array(nvS), pts = new Table(nvS);
    for (let i = 0; i < nvS; i++) { const o = i * 3; vId[i] = pts.find(Math.imul(q[o], 73856093) ^ Math.imul(q[o + 1], 19349663) ^ Math.imul(q[o + 2], 83492791), i, (k) => q[k * 3] === q[o] && q[k * 3 + 1] === q[o + 1] && q[k * 3 + 2] === q[o + 2]); }
    // … and the faces that meet there and belong to one smooth surface are one list
    const fan = new Int32Array(nt * 3).fill(-1), sg = this.sg, fans = new Table(nt * 3), many = new Int32Array(nt * 3 + 1);
    for (let t = 0; t < nt; t++) if (ok[t]) for (let c = 0; c < 3; c++) {
      const i = t * 3 + c, v = vId[T[i]], g = sg[t], id = (fan[i] = fans.find(Math.imul(v, 73856093) ^ Math.imul(g, 19349663), i, (k) => vId[T[k]] === v && sg[(k / 3) | 0] === g)); many[id + 1]++;
    }
    for (let i = 0; i < fans.size; i++) many[i + 1] += many[i];
    const at = many.slice(0, fans.size), list = new Int32Array(many[fans.size]); for (let t = 0; t < nt; t++) if (ok[t]) for (let c = 0; c < 3; c++) list[at[fan[t * 3 + c]]++] = t;
    const oP: number[] = [], oN: number[] = [], src: number[] = [], idx: number[] = [], last = new Int32Array(nvS).fill(-1), before: number[] = [], faces: number[][] = [];
    for (let t = 0; t < nt; t++) {
      if (!ok[t]) continue;
      for (let c = 0; c < 3; c++) {
        const vi = T[t * 3 + c], l0 = many[fan[t * 3 + c]], l1 = many[fan[t * 3 + c] + 1];
        let x = 0, y = 0, z = 0; const mine: number[] | null = pieces && this.slots[vi] ? [] : null, cs = this.cr[t] * len[t], ax = fn[t * 3], ay = fn[t * 3 + 1], az = fn[t * 3 + 2];
        for (let k = l0; k < l1; k++) { const f = list[k], u = f * 3; if (ax * fn[u] + ay * fn[u + 1] + az * fn[u + 2] >= cs * len[f] - 1e-12) { x += fn[u]; y += fn[u + 1]; z += fn[u + 2]; mine?.push(f); } }
        const L = Math.hypot(x, y, z) || 1; x /= L; y /= L; z /= L;
        let out = last[vi]; while (out >= 0 && oN[out * 3] * x + oN[out * 3 + 1] * y + oN[out * 3 + 2] * z <= 0.9998) out = before[out];
        if (out < 0) { out = src.length; src.push(vi); oN.push(x, y, z); oP.push(P[vi * 3], P[vi * 3 + 1], P[vi * 3 + 2]); before.push(last[vi]); last[vi] = out; if (mine) faces[out] = mine; }
        idx.push(out);
      }
    }
    const nv = src.length;
    const d: MeshData = { position: new Float32Array(oP), normal: new Int16Array(nv * 4), uv: new Uint16Array(nv * 4), mat: new Uint8Array(nv * 4), part: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
    for (let i = 0; i < nv; i++) {
      const s = src[i];
      for (let k = 0; k < 3; k++) d.normal[i * 4 + k] = Math.round(oN[i * 3 + k] * 32767);
      for (let k = 0; k < 4; k++) d.uv[i * 4 + k] = Math.round(Math.max(0, Math.min(1, this.uvs[s * 4 + k])) * 65535);
      d.mat[i * 4] = Math.round(this.mats[s * 3] * 255); d.mat[i * 4 + 1] = Math.round(this.mats[s * 3 + 1] * 255); d.mat[i * 4 + 2] = this.mats[s * 3 + 2]; d.mat[i * 4 + 3] = 255;
      d.part[i * 4] = this.parts[s * 2]; d.part[i * 4 + 1] = Math.round(this.parts[s * 2 + 1] * 255);
    }
    if (this.rich) {
      const fx = (d.fx = new Uint8Array(nv * 4)), col = (d.col = new Uint8Array(nv * 4)), u8 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255);
      for (let i = 0; i < nv; i++) { const o = src[i] * 4; fx[i * 4] = u8(this.fxs[o]); fx[i * 4 + 1] = u8(this.fxs[o + 1]); fx[i * 4 + 2] = this.fxs[o + 2]; fx[i * 4 + 3] = u8(this.fxs[o + 3]); d.mat[i * 4 + 3] = u8(this.shades[src[i]]); d.part[i * 4 + 2] = this.slots[src[i]] ? 1 : 0; for (let k = 0; k < 4; k++) col[i * 4 + k] = u8(this.inks[o + k]); }
    }
    if (pieces) d.morph = pieces.map((q) => this.shapes(d, q, src, faces));
    return d;
  }

  /** what every vertex of a piece one can buy looks like in each shape */
  private shapes(d: MeshData, { slot, from, alts }: Shaped, src: number[], faces: number[][]): Morph {
    const size = alts[0].count, N = alts.length - 1, own: number[] = [], T = this.tri, n = [0, 0, 0]; for (let i = 0; i < src.length; i++) if (faces[i] && src[i] >= from && src[i] < from + size) own.push(i);
    const out = new Float32Array(own.length * N * MORPH);
    alts.forEach((q, k) => {
      if (q.count !== size) throw new Error(`car: shape ${k} of slot ${slot} has ${q.count} vertices, not ${size}`);
      const P = q.pos, face = (t: number) => {
        const a = (T[t * 3] - from) * 3, b = (T[t * 3 + 1] - from) * 3, c = (T[t * 3 + 2] - from) * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        n[0] = uy * vz - uz * vy; n[1] = uz * vx - ux * vz; n[2] = ux * vy - uy * vx;
      };
      own.forEach((i, j) => {
        const v = src[i] - from; let x = 0, y = 0, z = 0; for (const t of faces[i]) { face(t); x += n[0]; y += n[1]; z += n[2]; }
        const L = Math.hypot(x, y, z); if (L > 1e-9) { x /= L; y /= L; z /= L; } else { x = d.normal[i * 4] / 32767; y = d.normal[i * 4 + 1] / 32767; z = d.normal[i * 4 + 2] / 32767; }
        const uv = [0, 1, 2, 3].map((c) => q.uvs[v * 4 + c]), m = [q.mats[v * 3], q.mats[v * 3 + 1], q.mats[v * 3 + 2]];
        if (k === 0) {
          d.position.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], i * 3); d.normal.set([x, y, z].map((c) => Math.round(c * 32767)), i * 4); d.uv.set(uv.map((c) => Math.round(Math.max(0, Math.min(1, c)) * 65535)), i * 4);
          d.mat.set([Math.round(m[0] * 255), Math.round(m[1] * 255), m[2]], i * 4); d.part[i * 4 + 2] = (j + 1) & 255; d.part[i * 4 + 3] = (j + 1) >> 8;
        } else {
          const o = (j * N + k - 1) * MORPH, w = alts[0], same = uv.every((c, e) => Math.abs(c - w.uvs[v * 4 + e]) < 1e-9) && m.every((c, e) => c === w.mats[v * 3 + e]);
          out.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], 1, x, y, z, same || q.flat[v] < 0 ? 0 : packSurf(q.flat[v], m[0], m[1], m[2])], o);
        }
      });
    });
    return { slot, n: N, data: out };
  }
}

/** numbers things in the order they first turn up, by a hash and a test for equality */
class Table {
  private slot: Int32Array; private of: Int32Array; private mask: number; size = 0;
  constructor(n: number) { const m = 1 << Math.ceil(Math.log2(Math.max(8, n * 2))); this.slot = new Int32Array(m).fill(-1); this.of = new Int32Array(m); this.mask = m - 1; }
  /** `who` stands for the thing, `same(k)` tells whether k, who came earlier, is the same */
  find(hash: number, who: number, same: (k: number) => boolean): number {
    let h = (hash ^ (hash >>> 15)) & this.mask; while (this.slot[h] >= 0 && !same(this.of[h])) h = (h + 1) & this.mask;
    if (this.slot[h] < 0) { this.slot[h] = this.size++; this.of[h] = who; } return this.slot[h];
  }
}

// ── vector helpers ───────────────────────────────────────────
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** monotone cubic (Fritsch-Carlson) interpolation through [x, y] keys, x ascending. Never overshoots. */
export function curve(keys: [number, number][]): (x: number) => number {
  const n = keys.length, m: number[] = [], d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]); else if (i === n - 1) m.push(d[n - 2]);
    else if (d[i - 1] * d[i] <= 0) m.push(0);
    else { const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i])); }
  }
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1]; if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

/** control point: x, y, [corner weight = 1], [dz sweep offset = 0] */
export type CP = [number, number, number?, number?];
export interface Station { z: number; p: CP[] }

/** Lofted half-shell: every section is a rational quadratic B-spline through its control polygon. */
export class Loft {
  readonly segs: number;
  private f: ((z: number) => number)[][] = [];
  private girthCache = new Map<number, Float32Array>();
  constructor(st: Station[]) {
    const s = [...st].sort((a, b) => a.z - b.z), k = s[0].p.length;
    this.segs = k - 2;
    for (let i = 0; i < k; i++) this.f.push([0, 1, 2, 3].map((c) => curve(s.map((q) => [q.z, q.p[i][c] ?? (c === 2 ? 1 : 0)] as [number, number]))));
  }
  /** t in [0, segs] */
  at(z: number, t: number): V3 {
    const n = this.segs, s = Math.min(n - 1, Math.max(0, Math.floor(t))), u = t - s;
    const g = (i: number, c: number) => this.f[i][c](z);
    const pt = (i: number): [number, number, number] => [g(i, 0), g(i, 1), g(i, 3)];
    const b = pt(s + 1), a = s === 0 ? pt(0) : avg(pt(s), b), c = s === n - 1 ? pt(n + 1) : avg(b, pt(s + 2)), w = g(s + 1, 2);
    const k0 = (1 - u) * (1 - u), k1 = 2 * u * (1 - u) * w, k2 = u * u, d = k0 + k1 + k2;
    return [(a[0] * k0 + b[0] * k1 + c[0] * k2) / d, (a[1] * k0 + b[1] * k1 + c[1] * k2) / d, z + (a[2] * k0 + b[2] * k1 + c[2] * k2) / d];
  }
  /** metres along the section from t = 0 */
  girth(z: number, t: number): number {
    const R = 10, key = Math.round(z * 1e4); let c = this.girthCache.get(key);
    if (!c) {
      c = new Float32Array(this.segs * R + 1); let p = this.at(z, 0);
      for (let i = 1; i < c.length; i++) { const q = this.at(z, i / R); c[i] = c[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
      this.girthCache.set(key, c);
    }
    const x = Math.max(0, Math.min(this.segs, t)) * R, i = Math.min(c.length - 2, Math.floor(x));
    return c[i] + (c[i + 1] - c[i]) * (x - i);
  }
  /** t where the section reaches |x| (searching from the top centre) */
  tAtX(z: number, x: number): number {
    let a = 0, b = 1; const n = this.segs;
    while (b < n && this.at(z, b)[0] < x) { a = b; b += 0.5; }
    for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (this.at(z, m)[0] < x) a = m; else b = m; }
    return (a + b) / 2;
  }
}
const avg = (a: [number, number, number], b: [number, number, number]): [number, number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
export const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
