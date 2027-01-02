/**
 * Tools for the close-up model of the car: panels with rolled edges and a gap between them, seams and fasteners laid onto a curved
 * skin, louvres, faired arms, aerofoils with a real trailing edge. Everything ends up in the same kind of mesh the race car is made of
 * (mesh.ts), with a little more per vertex.
 */
import { ISL, SWATCHES, sw, uvIn, type Island, type Swatch } from '../layout';
import { Fx, Kind, Loft, MeshBuilder, Part, add, cross, dot, mix3, mul, norm, range, sub, type GridOpt, type Surf, type UV, type V3 } from '../mesh';
import { COVER, MONO, POD, foil, type Section } from '../shape';

/** surfaces of the close-up model, on top of the ones the race car has */
export const H = {
  paint: { rough: .3, metal: 0, kind: Kind.Paint }, carbon: { rough: .34, metal: .2, kind: Kind.Carbon }, matt: { rough: .62, metal: .1, kind: Kind.Carbon },
  rubber: { rough: .78, metal: 0, kind: Kind.Plain }, satin: { rough: .42, metal: 0, kind: Kind.Plain }, gloss: { rough: .2, metal: 0, kind: Kind.Plain },
  steel: { rough: .26, metal: 1, kind: Kind.Plain }, titan: { rough: .38, metal: .95, kind: Kind.Plain }, alu: { rough: .34, metal: 1, kind: Kind.Plain }, brushed: { rough: .44, metal: 1, kind: Kind.Plain },
  foil: { rough: .24, metal: 1, kind: Kind.Foil }, glass: { rough: .04, metal: .35, kind: Kind.Glass }, hole: { rough: 1, metal: 0, kind: Kind.Hole }, light: { rough: .25, metal: 0, kind: Kind.RainLight },
  core: { rough: .5, metal: .7, kind: Kind.Core }, screen: { rough: .4, metal: .8, kind: Kind.Screen }, web: { rough: .8, metal: 0, kind: Kind.Web }, sticker: { rough: .42, metal: 0, kind: Kind.Sticker }, lens: { rough: .1, metal: 0, kind: Kind.Lens },
} satisfies Record<string, Surf>;

export const hex = (c: string): V3 => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as V3;
const TAU = Math.PI * 2;

/** a bodywork skin one can put things on: a loft with the place on it given as (z, metres over the surface from the centre line), the way the liveries are drawn */
export class Sheet {
  private ts = new Map<number, number>();
  constructor(readonly loft: Loft, readonly left: Island, readonly right: Island, private mid: [number, number]) {}
  t(z: number, g: number): number {
    const k = Math.round(z * 2e3) * 1e4 + Math.round(g * 5e3), c = this.ts.get(k); if (c !== undefined) return c;
    const q = Math.round(z * 2e3) / 2e3; let a = 0, b = this.loft.segs; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (this.loft.girth(q, m) < g) a = m; else b = m; }
    this.ts.set(k, (a + b) / 2); return (a + b) / 2;
  }
  at(z: number, g: number): V3 { return this.loft.at(z, this.t(z, g)); }
  n(z: number, g: number): V3 {
    const e = .006, t = this.t(z, g), d = .04, a = sub(this.loft.at(z + e, t), this.loft.at(z - e, t)), b = sub(this.loft.at(z, Math.min(this.loft.segs, t + d)), this.loft.at(z, Math.max(0, t - d))), n = norm(cross(a, b)), p = this.loft.at(z, t);
    return n[0] * (p[0] - this.mid[0]) + n[1] * (p[1] - this.mid[1]) < 0 ? mul(n, -1) : n;
  }
  uv(z: number, g: number, side: 1 | -1): UV { return uvIn(side > 0 ? this.left : this.right, z, g); }
}

export interface SkinOpt extends Pick<GridOpt, 'from' | 'dir' | 'group' | 'crease'> {
  uv?: (u: number, v: number, p: V3) => UV; uv1?: (u: number, v: number, p: V3) => UV; ink?: (u: number, v: number, p: V3) => V3;
  /** which sides are free edges: first and last u, first and last v. They roll inwards and leave half a gap to the next panel */
  edges?: [boolean, boolean, boolean, boolean]; r?: number; gap?: number; deep?: number;
  /** how far over the surface given */
  off?: number;
  /** the other side of the panel: how thick it is, what it is made of, every how many points */
  inner?: { off: number; surf: Surf; swatch: Swatch; ink?: V3; step?: number };
}

export class Hero extends MeshBuilder {
  constructor() { super(true); }
  /** a colour of the livery, or one of its own (#rrggbb) */
  set(s: Surf, c: Swatch | `#${string}`, part: number = Part.Body): this {
    this.surf = s; this.part = part; this.detail = Fx.None; if (c[0] === '#') { this.ink = hex(c); this.swatch = sw('white'); this.tint = SWATCHES.indexOf('white'); } else { this.ink = null; this.swatch = sw(c as Swatch); this.tint = SWATCHES.indexOf(c as Swatch); } return this;
  }
  both(f: (left: boolean) => void) { for (const s of [1, -1] as const) { this.side = s; f(s === 1); } this.side = 1; }

  /** a panel: a surface over (us × vs) whose free edges are rolled over like a moulded part */
  skin(S: (u: number, v: number) => V3, us: readonly number[], vs: readonly number[], o: SkinOpt) {
    const nu = us.length, nv = vs.length, P = us.map((u) => vs.map((v) => S(u, v))), c = (i: number, n: number) => Math.max(0, Math.min(n - 1, i)), N: V3[][] = [];
    let s = 0;
    for (let i = 0; i < nu; i++) { N.push([]); for (let j = 0; j < nv; j++) { const a = sub(P[c(i + 1, nu)][j], P[c(i - 1, nu)][j]), b = sub(P[i][c(j + 1, nv)], P[i][c(j - 1, nv)]), n = cross(a, b), l = Math.hypot(...n), p = P[i][j]; N[i].push(l > 1e-12 ? mul(n, 1 / l) : [0, 0, 0]); s += o.dir ? dot(n, o.dir) : dot(n, sub(p, o.from ?? [0, 0, 0])); } }
    if (s < 0) for (const r of N) for (const n of r) { n[0] *= -1; n[1] *= -1; n[2] *= -1; }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) if (!N[i][j].some((k) => k)) N[i][j] = N[c(i + 1, nu)][c(j + 1, nv)];
    if (o.off) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) P[i][j] = add(P[i][j], mul(N[i][j], o.off));
    // round from 5.5 mm on, a bevel on what is thinner
    const r = o.r ?? .0025, turns = r < .0023 ? 2 : 3, e = (o.edges ?? [false, false, false, false]).map((k) => (k ? turns : 0)), half = (o.gap ?? .003) / 2, deep = o.deep ?? .006, back = -(r + half);
    const roll = (k: number): [number, number] => (turns === 2 ? (k === 0 ? [back, 0] : [-half, k === 1 ? -r : -r - deep]) : k === 0 ? [back, 0] : k === 1 ? [back + r * .7071, -r * .2929] : k === 2 ? [-half, -r] : [-half, -r - deep]);
    /** how far over the edge (0 = on it, -1 = nowhere near) and the way out of the panel there */
    const over = (i: number, n: number, a: number, b: number) => (a && i <= a ? a - i : b && i >= n - 1 + a ? i - (n - 1 + a) : -1), out = (i: number, j: number, di: number, dj: number): V3 => { const p = P[i][j], q = P[c(i + di, nu)][c(j + dj, nv)], n = N[i][j], d = sub(p, q); return norm(sub(d, mul(n, dot(d, n)))); };
    const at = (i: number, j: number): V3 => {
      const a = c(i - e[0], nu), b = c(j - e[2], nv), ku = over(i, nu, e[0], e[1]), kv = over(j, nv, e[2], e[3]); let p = P[a][b], dn = 0;
      if (ku >= 0) { const [t, n] = roll(ku); p = add(p, mul(out(a, b, a ? -1 : 1, 0), t)); dn = Math.min(dn, n); } if (kv >= 0) { const [t, n] = roll(kv); p = add(p, mul(out(a, b, 0, b ? -1 : 1), t)); dn = Math.min(dn, n); }
      return dn ? add(p, mul(N[a][b], dn)) : p;
    }, uv = (f: SkinOpt['uv']) => f && ((i: number, j: number) => { const a = c(i - e[0], nu), b = c(j - e[2], nv); return f(us[a], vs[b], P[a][b]); });
    // which way is out was settled above, on the surface itself
    this.grid(nu + e[0] + e[1], nv + e[2] + e[3], at, { group: o.group, crease: o.crease ?? 50, from: o.from, dir: o.dir, uv: uv(o.uv), uv1: uv(o.uv1), ink: o.ink && ((i, j) => { const a = c(i - e[0], nu), b = c(j - e[2], nv); return o.ink!(us[a], vs[b], P[a][b]); }) });
    if (o.inner) {
      const q = o.inner, step = q.step ?? 2, pick = (n: number) => Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0 || i === n - 1), I = pick(nu), J = pick(nv), keep = [this.surf, this.swatch, this.tint, this.ink, this.weather] as const;
      this.surf = q.surf; this.swatch = sw(q.swatch); this.tint = SWATCHES.indexOf(q.swatch); this.ink = q.ink ?? null; this.weather = .2; let d: V3 = [0, 0, 0]; for (const i of I) for (const j of J) d = sub(d, N[i][j]);
      const back = this.triangles; this.grid(I.length, J.length, (i, j) => add(P[I[i]][J[j]], mul(N[I[i]][J[j]], -q.off)), { crease: 60 }); this.face(back, (n, p) => { let best = 1e9, k: V3 = [0, 0, 0]; for (const i of [0, I.length >> 1, I.length - 1]) for (const j of [0, J.length >> 1, J.length - 1]) { const m = P[I[i]][J[j]], l = (m[0] * this.side - p[0]) ** 2 + (m[1] - p[1]) ** 2 + (m[2] - p[2]) ** 2; if (l < best) { best = l; k = N[I[i]][J[j]]; } } return -(n[0] * k[0] * this.side + n[1] * k[1] + n[2] * k[2]); });
      [this.surf, this.swatch, this.tint, this.ink, this.weather] = keep;
    }
  }

  /** a thin plate `T` thick round a surface, its edges rounded: `a` sets what the face along `dir` is made of, `b` the other one */
  plate(S: (u: number, v: number) => V3, us: readonly number[], vs: readonly number[], T: number, dir: V3, a: () => SkinOpt['uv'], b: () => SkinOpt['uv'], o: Pick<SkinOpt, 'crease' | 'group' | 'uv1'> & { edges?: SkinOpt['edges'] } = {}) {
    const q = { edges: o.edges ?? [true, true, true, true], r: T * .42, gap: 0, deep: T * .09, off: T / 2, crease: o.crease } satisfies SkinOpt;
    const ua = a(); this.skin(S, us, vs, { ...q, dir, uv: ua, uv1: o.uv1, group: o.group && o.group + 'a' }); const ub = b(); this.skin(S, us, vs, { ...q, dir: mul(dir, -1), uv: ub, group: o.group && o.group + 'b' });
  }
  /** a wing: sections along the span, `n` steps along the chord, thickness and camber as fractions of it. `top`, `under`: set the surface and return where its colour is */
  aerofoil(sec: readonly Section[], n: number, t: number, camber: number, top: () => ((p: V3, q: number) => UV) | undefined, under: () => ((p: V3, q: number) => UV) | undefined, o: { edge?: number; ends?: [boolean, boolean]; group?: string } = {}) {
    const qs = range(0, 1, n).map((v) => v * v * (3 - 2 * v) * .35 + v * v * .65), edge = o.edge ?? .0009, P = (i: number, j: number, s: number) => foil(sec[i], qs[j], s, t, camber, edge), m = sec.length;
    const u = under(); this.grid(m, n + 1, (i, j) => P(i, j, -1), { dir: [0, -1, -.2], group: o.group, crease: 70, uv: u && ((i, j, p) => u(p, qs[j])) });
    for (const e of [0, 1]) if (o.ends?.[e] !== false) { const i = e ? m - 1 : 0; this.grid(2, n + 1, (k, j) => P(i, j, k ? 1 : -1), { dir: [e ? 1 : -1, 0, 0], crease: 30 }); }
    this.grid(m, 2, (i, j) => P(i, n, j ? 1 : -1), { dir: [0, .3, -1], crease: 30 });
    const w = top(); this.grid(m, n + 1, (i, j) => P(i, j, 1), { dir: [0, 1, .2], group: o.group, crease: 70, uv: w && ((i, j, p) => w(p, qs[j])) });
  }
  /** a shut line along points (z, g) of a skin. The strip is twice as wide as what is drawn on it, so that it does not break up from afar */
  seam(k: Sheet, pts: [number, number][], w = .008, step = .03) {
    const line: [number, number][] = []; w *= 2; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let q = i > 1 ? 1 : 0; q <= n; q++) line.push([a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n]); }
    const keep = this.detail, dir = (i: number) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    const P = (i: number, j: number): [number, number] => { const d = dir(i), s = (j - .5) * w; return [line[i][0] + d[0] * s, Math.max(0, line[i][1] + d[1] * s)]; }, n0 = k.n(...line[line.length >> 1]);
    const was = this.surf; this.surf = H.paint; this.detail = Fx.Seam; this.grid(line.length, 2, (i, j) => { const [z, g] = P(i, j); return add(k.at(z, g), mul(k.n(z, g), .0006)); }, { dir: n0, crease: 180, uv: (i, j) => k.uv(...P(i, j), this.side), fx: (i, j) => [j, .5] }); this.detail = keep; this.surf = was;
  }
  /** a fastener flush with the skin */
  screw(p: V3, n: V3, r = .0055, what: number = Fx.Torx, uv?: UV, lift = .0007) {
    const keep = this.detail, was = this.surf, [x, y] = frame(n), c = add(p, mul(n, lift)), q = r * 1.09; this.detail = what; if (uv) this.surf = H.paint;
    const at = range(0, TAU, 8).slice(0, 8); this.fan(at.map((a) => add(c, add(mul(x, Math.cos(a) * q), mul(y, Math.sin(a) * q)))), { dir: n, uv: uv && (() => uv), fx: (i) => [.5 + .5 * 1.09 * Math.cos(at[i]), .5 + .5 * 1.09 * Math.sin(at[i])] }); this.detail = keep; this.surf = was;
  }
  screws(k: Sheet, pts: [number, number][], r?: number, what?: number) { for (const [z, g] of pts) this.screw(k.at(z, g), k.n(z, g), r, what, k.uv(z, g, this.side)); }
  /** a gill from (z0, g0) to (z1, g1): the skin lifts off towards the rear and leaves a slot */
  gill(k: Sheet, z0: number, g0: number, z1: number, g1: number, h = .011, len = .034) {
    const m = 7, L = (i: number): [number, number] => [z0 + ((z1 - z0) * i) / m, g0 + ((g1 - g0) * i) / m], up = (i: number) => Math.pow(Math.sin((i / m) * Math.PI), .6) * h, n0 = k.n(...L(3)), keep = [this.surf, this.swatch, this.tint, this.ink] as const;
    this.grid(m + 1, 4, (i, j) => { const [z, g] = L(i), u = j / 3, q = z + len * (1 - u); return add(k.at(q, g), mul(k.n(q, g), .0008 + up(i) * u * u * (1.6 - .6 * u))); }, { dir: n0, crease: 80, uv: (i, j) => { const [z, g] = L(i); return k.uv(z + len * (1 - j / 3), g, this.side); } });
    this.set(H.hole, 'black'); this.grid(m + 1, 2, (i, j) => { const [z, g] = L(i), q = k.n(z, g); return j ? add(k.at(z + .004, g), mul(q, .001)) : add(k.at(z + .0012, g), mul(q, .0006 + up(i) * .88)); }, { dir: [0, 0, -1] });
    [this.surf, this.swatch, this.tint, this.ink] = keep;
    this.grid(m + 1, 2, (i, j) => { const [z, g] = L(i), q = k.n(z, g); return add(k.at(z + (j ? .0012 : 0), g), mul(q, .0008 + up(i) * (j ? .88 : 1))); }, { dir: [0, 0, -1], uv: (i) => k.uv(...L(i), this.side) });
  }
  /** a label: a flat picture of the sticker sheet, w × h metres, its up along `up` */
  sticker(p: V3, n: V3, up: V3, w: number, h: number, rect: readonly [number, number, number, number], round = false) {
    const y = norm(sub(up, mul(n, dot(up, n)))), x0 = norm(cross(y, n)), x = mul(x0, this.side), c = add(p, mul(n, .0009)), k = [this.surf, this.ink] as const; this.surf = H.sticker; this.ink = null;
    const at = round ? range(0, TAU, 14).slice(0, 14).map((a): UV => [Math.cos(a) * .5, Math.sin(a) * .5]) : ([[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] as UV[]);
    this.fan(at.map(([a, b]) => add(c, add(mul(x, a * w), mul(y, b * h)))), { dir: n, uv: (i) => [rect[0] + (rect[2] - rect[0]) * (.5 + at[i][0]), rect[3] + (rect[1] - rect[3]) * (.5 + at[i][1])] }); [this.surf, this.ink] = k;
  }

  /** a closed section swept along a path: section(k, j) in metres along (`ref` side, across), path parameter k 0..1 */
  sweep(path: V3[], n: number, sec: (k: number, a: number) => [number, number], ref: V3, o: GridOpt & { caps?: boolean } = {}) {
    const m = path.length, R: V3[][] = path.map((p, k) => { const t = norm(sub(path[Math.min(m - 1, k + 1)], path[Math.max(0, k - 1)])), s = norm(sub(ref, mul(t, dot(ref, t)))), c = cross(t, s); return Array.from({ length: n + 1 }, (_, j) => { const [x, y] = sec(m > 1 ? k / (m - 1) : 0, (j / n) * TAU); return add(p, add(mul(s, x), mul(c, y))); }); });
    const from = this.triangles; this.grid(m, n + 1, (i, j) => R[i][j], { crease: 60, ...o }); this.face(from, (q, p) => { let b = 1e9, c = path[0]; for (const e of path) { const d = (e[0] * this.side - p[0]) ** 2 + (e[1] - p[1]) ** 2 + (e[2] - p[2]) ** 2; if (d < b) { b = d; c = e; } } return q[0] * (p[0] - c[0] * this.side) + q[1] * (p[1] - c[1]) + q[2] * (p[2] - c[2]); });
    if (o.caps) for (const e of [0, m - 1]) this.fan(R[e].slice(0, n), { dir: e ? sub(path[m - 1], path[m - 2]) : sub(path[0], path[1]), uv: o.uv && (() => o.uv!(e, 0, path[e])) });
  }
  /** a faired leg: blunt in front, thin behind, `w` along the car, `h` high */
  leg(a: V3, b: V3, w: number | ((k: number) => number), h: number, steps = 4, ref: V3 = [0, 0, 1]) {
    const W = typeof w === 'function' ? w : () => w;
    this.sweep(range(0, 1, steps).map((t) => mix3(a, b, t)), 14, (k, q) => { const c = Math.cos(q), s = Math.sin(q); return [W(k) * (c > 0 ? c * .8 : c * 1.2), h * s * (c > 0 ? 1 : Math.pow(1 - c * c, .35)) * (1 - .25 * Math.max(0, -c))]; }, ref, { crease: 70 });
  }
  pipe(path: V3[], r: number | ((k: number) => number), n = 10, caps = false, ref: V3 = [0, .97, .24]) { const R = typeof r === 'function' ? r : () => r; this.sweep(path, n, (k, a) => [Math.cos(a) * R(k), Math.sin(a) * R(k)], ref, { crease: 50, caps }); }
  /** turned about the line from `a` in direction `d`: [how far along, radius], from the middle of the back over the rim to the middle of the front. `inside`: seen from within */
  lathe(a: V3, d: V3, prof: [number, number][], n = 24, o: GridOpt & { inside?: boolean } = {}) {
    const t = norm(d), [x, y] = frame(t); this.grid(prof.length, n + 1, (i, j) => { const q = (j / n) * TAU, [l, r] = prof[i]; return add(a, add(mul(t, l), add(mul(x, Math.cos(q) * r), mul(y, Math.sin(q) * r)))); }, { crease: 35, ...o, from: undefined, dir: undefined, flip: (this.side > 0) !== !!o.inside });
  }
  /** a block with its edges taken off: centre, half sizes along three axes, size of the chamfer */
  block(c: V3, x: V3, y: V3, z: V3, b = .003, o: GridOpt = {}) {
    const L = [x, y, z].map((v) => Math.hypot(...v)), U = [x, y, z].map(norm), e = Math.min(b, ...L), P = (a: number, q: number, d: number, f: 0 | 1 | 2): V3 => { const s = [a, q, d].map((k, i) => k * (i === f ? L[i] : L[i] - e)); return add(c, add(mul(U[0], s[0]), add(mul(U[1], s[1]), mul(U[2], s[2])))); };
    const op: GridOpt = { crease: 20, ...o, from: c }, S = [-1, 1];
    for (const s of S) { this.grid(2, 2, (i, j) => P(s, S[i], S[j], 0), op); this.grid(2, 2, (i, j) => P(S[i], s, S[j], 1), op); this.grid(2, 2, (i, j) => P(S[i], S[j], s, 2), op); }
    if (e > 1e-5) { for (const s of S) for (const t of S) { this.grid(2, 2, (i, j) => P(S[i], s, t, j ? 1 : 2), op); this.grid(2, 2, (i, j) => P(s, S[i], t, j ? 0 : 2), op); this.grid(2, 2, (i, j) => P(s, t, S[i], j ? 0 : 1), op); } for (const a of S) for (const q of S) for (const d of S) this.fan([P(a, q, d, 0), P(a, q, d, 1), P(a, q, d, 2)], op); }
  }
  /** a nut or the head of a bolt: six sides, a little dome */
  nut(p: V3, n: V3, r: number, h: number) { const [x, y] = frame(n), ring = (k: number, l: number) => range(0, TAU, 6).map((a) => add(p, add(mul(n, l), add(mul(x, Math.cos(a) * k), mul(y, Math.sin(a) * k))))), R = [ring(r, -.001), ring(r, h * .75), ring(r * .8, h)]; this.grid(3, 7, (i, j) => R[i][j], { crease: 20, from: p }); this.fan(R[2].slice(0, 6), { dir: n }); }

  /** turns the triangles made since `from` so that most of them score above zero */
  private face(from: number, score: (n: V3, p: V3) => number) { this.orient(from * 3, score); }
}
/** two directions across n */
export function frame(n: V3): [V3, V3] { const x = norm(cross(Math.abs(n[1]) < .9 ? [0, 1, 0] : [0, 0, 1], n)); return [x, cross(n, x)]; }
export const along = (a: V3, b: V3, t: number) => mix3(a, b, t);
/** round numbers between the stations of a table, closer where asked */
export const steps = (keys: readonly number[], most: number): number[] => { const o = [keys[0]]; for (let i = 1; i < keys.length; i++) { const n = Math.max(1, Math.ceil(Math.abs(keys[i] - keys[i - 1]) / most - 1e-6)); for (let k = 1; k <= n; k++) o.push(keys[i - 1] + ((keys[i] - keys[i - 1]) * k) / n); } return o; };

/** the skins of the car with the livery on them */
export const SKIN = { mono: new Sheet(MONO, ISL.monoL, ISL.monoR, [0, .38]), cover: new Sheet(COVER, ISL.coverL, ISL.coverR, [0, .5]), pod: new Sheet(POD, ISL.podL, ISL.podR, [.5, .35]) };
/** what a colour of the livery needs to be found */
export const flat = () => undefined;
