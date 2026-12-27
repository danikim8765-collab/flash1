/**
 * What crash damage (sim/damage.ts) looks like on the shared car model. Every car, and every piece lying on the road, owns one
 * row of a small float texture: its dents, its scratches and a matrix for each part that can work loose. The body shader reads
 * the row of the car it is drawing, so one car can be bent while nineteen others drawn in the same call stay as they were.
 */
import * as THREE from 'three';
import { clamp, clamp01, lerp } from '../../core/math';
import { MARKS, PART, PARTS, type CarState, type Piece } from '../../core/types';
import { HURT, LOOSE, isWhole } from '../../sim/damage';
import { CAR } from '../../sim/spec';
import { Part, type MeshData } from './mesh';

const W = 56, HEAD = MARKS * 4, FIRST = HEAD + 1;
const f = (v: number) => { const s = v.toFixed(4); return s.includes('.') ? s : s + '.0'; };
/** Part of the model → slot of CarDamage.part */
export const SLOT: Record<number, number> = { [Part.EndplateL]: PART.EndL, [Part.EndplateR]: PART.EndR, [Part.WingL]: PART.WingL, [Part.WingR]: PART.WingR, [Part.Rear]: PART.Rear, [Part.Flap]: PART.Rear, [Part.MirrorL]: PART.MirrorL, [Part.MirrorR]: PART.MirrorR };

/** crash(p, n, k): bends the vertex p and its normal n; k = how badly the surface is crumpled there */
export const WRECK_VERT = /* glsl */ `
uniform highp sampler2D uDmg;
void crash(inout vec3 p, inout vec3 n, out float k){
  int row = int(iB.x + 0.5) - 1; vec4 hd = texelFetch(uDmg, ivec2(${HEAD}, row), 0); int part = int(aPart.x * 255.0 + 0.5), kind = int(aMat.z * 255.0 + 0.5); k = 0.0;
  // the driver, the wheel and the halo hold; the suspension stays on its hubs
  if (part != ${Part.Steer} && part != ${Part.Head} && part != ${Part.Torso} && kind != 8) {
    vec3 o = p; float hub = part > 1 ? 1.0 : 1.0 - smoothstep(0.30, 0.52, abs(o.x)) * max(1.0 - smoothstep(0.22, 0.42, abs(o.z - ${f(CAR.a)})), 1.0 - smoothstep(0.22, 0.42, abs(o.z + ${f(CAR.b)})));
    for (int i = 0; i < int(hd.x); i++) {
      vec4 A = texelFetch(uDmg, ivec2(i * 2, row), 0), B = texelFetch(uDmg, ivec2(i * 2 + 1, row), 0); vec3 N = vec3(B.x, 0.0, B.y), T = vec3(-B.y, 0.0, B.x), q = o - A.xyz;
      float a = dot(q, N), b = dot(q, T), D = B.z * hub, L = 2.4 * B.z + 0.16;
      if (B.y < -0.6 && A.z > 2.0) { float out_ = smoothstep(0.26, 0.5, abs(o.x)); L = mix(L, min(L, 0.50), out_); D = min(D, mix(D, 0.24, out_)); } // not into the front tyres
      if (abs(B.x) > 0.7 && A.z < 1.0) L = min(L, 0.46); // not into the cockpit
      if (a > L) continue;
      float bb = max(abs(b) - B.w, 0.0) * sign(b), r2 = A.w * A.w, w = exp(-(bb * bb + 0.6 * q.y * q.y) / r2); if (w < 0.015) continue;
      float g = a < 0.0 ? 1.0 : 1.0 - a / L; vec3 dg = a < 0.0 ? vec3(0.0) : -N / L, dw = w * (-2.0 / r2) * (T * bb + vec3(0.0, 0.6 * q.y, 0.0));
      // folds, their own on every car
      vec3 k1 = vec3(13.0, 17.0, 9.0), k2 = vec3(-8.0, 11.0, 15.0); float u = dot(o, k1) + hd.w, v = dot(o, k2) + hd.w * 1.7, fo = 0.30 * sin(u) * sin(v); vec3 df = 0.30 * (cos(u) * sin(v) * k1 + sin(u) * cos(v) * k2);
      float phi = D * w * g * (0.85 + fo); vec3 d = D * ((dw * g + w * dg) * (0.85 + fo) + w * g * df);
      p += N * phi; p.y += D * w * g * (1.0 - g) * 0.9 * sin(b * 12.0 + hd.w);
      n -= d * (dot(n, N) / max(1.0 + dot(d, N), 0.25)); k = max(k, w * (0.35 + 0.65 * g) * min(1.0, 0.25 + B.z * 4.0) * hub);
    }
    n = normalize(n);
  }
  int s = part == ${Part.Flap} || part == ${Part.Rear} ? ${PART.Rear} : part >= ${Part.EndplateL} && part <= ${Part.WingR} ? part - ${Part.EndplateL} : part >= ${Part.MirrorL} ? part - ${Part.MirrorL} + ${PART.MirrorL} : -1;
  if (s >= 0) {
    int x = ${FIRST} + s * 3; vec4 X = texelFetch(uDmg, ivec2(x, row), 0), Y = texelFetch(uDmg, ivec2(x + 1, row), 0), Z = texelFetch(uDmg, ivec2(x + 2, row), 0), P = vec4(p, 1.0);
    p = vec3(dot(X, P), dot(Y, P), dot(Z, P)); n = vec3(dot(X.xyz, n), dot(Y.xyz, n), dot(Z.xyz, n));
  }
}`;

/** needs hash21, vO (place on the undamaged car), vON, vS.w = row + 1, vS.z = -crumple */
export const WRECK_FRAG_HEAD = /* glsl */ `
uniform highp sampler2D uDmg; float cDent;
/** noise with straight edges: folds have creases, not waves */
float crease(vec2 p){ vec2 c = floor(p), l = p - c; return mix(mix(hash21(c), hash21(c + vec2(1.0, 0.0)), l.x), mix(hash21(c + vec2(0.0, 1.0)), hash21(c + vec2(1.0, 1.0)), l.x), l.y); }
/** 0 on the lines along which a panel splits: straight runs that meet in corners */
float split(vec2 p){ vec2 c = floor(p), l = p - c; float a = 8.0, b = 8.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), e = g + vec2(hash21(c + g), hash21(c + g + 37.0)) - l; float d = length(e); if (d < a) { b = a; a = d; } else b = min(b, d); } return b - a; }
`;
export const WRECK_MAP = /* glsl */ `
cDent = 0.0;
if (vS.w > 0.5 && kind < 4.0) {
  int row = int(vS.w + 0.5) - 1, many = int(texelFetch(uDmg, ivec2(${HEAD}, row), 0).y); cDent = clamp(-vS.z, 0.0, 1.0);
  float worn = 0.0, run = 0.0; vec2 along = vec2(0.0, 1.0); vec3 on = normalize(vON);
  for (int i = 0; i < many; i++) {
    vec4 A = texelFetch(uDmg, ivec2(${MARKS * 2} + i * 2, row), 0), B = texelFetch(uDmg, ivec2(${MARKS * 2 + 1} + i * 2, row), 0); vec3 q = vO - A.xyz; vec2 t = vec2(-B.y, B.x);
    float bb = max(abs(dot(q.xz, t)) - B.w, 0.0), a = dot(q.xz, B.xy), much = fract(B.z), slid = floor(B.z) / 30.0;
    // a blow marks all around it, a wall sliding past only touches what sticks out furthest
    float w = much * exp(-(bb * bb + 1.3 * q.y * q.y) / (A.w * A.w)) * smoothstep(-0.45, 0.35, dot(on.xz, B.xy)) * smoothstep(mix(-0.7, -0.17, slid), mix(-0.3, -0.03, slid), a);
    if (w > worn) { worn = w; run = slid; along = t; }
  }
  if (worn > 0.02) {
    vec2 q = vec2(dot(vO.xz, along), vO.y + 0.7 * (1.0 - run) * dot(vO.xz, vec2(along.y, -along.x))), fw = fwidth(q); float px = max(fw.x, fw.y);
    float chips = 0.62 * crease(q * vec2(24.0, 31.0)) + 0.38 * crease(q * 83.0 + 5.0), lines = 0.6 * crease(q * vec2(2.3, 88.0)) + 0.4 * crease(q * vec2(5.0, 41.0) + 9.0);
    float pat = mix(mix(chips, lines, run), 0.5, smoothstep(0.005, 0.03, px)), at = 0.86 - 0.12 * run - 0.72 * worn, bare = smoothstep(at, at + 0.035 + px * 7.0, pat), deep = smoothstep(at + 0.03 + 0.12 * run, at + 0.07 + 0.16 * run + px * 7.0, pat);
    bool lacquer = kind == 0.0; vec3 under = lacquer ? mix(vec3(0.42, 0.42, 0.43), vec3(0.014, 0.014, 0.016), deep) : mix(vec3(0.10), vec3(0.03), deep);
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.3 * worn), under, bare * (lacquer ? 0.92 : 0.6)); cRough = mix(cRough, 0.78, max(bare, worn * 0.4)); cCoat *= 1.0 - max(bare, worn * 0.5); cMetal *= 1.0 - bare;
  }
  if (cDent > 0.03) {
    vec2 q = carPlane(); float px = max(fwidth(q.x), fwidth(q.y)), near = 1.0 - smoothstep(0.01, 0.04, px), line = 0.0;
    if (cDent > 0.2 && near > 0.0) line = (1.0 - smoothstep(0.012, 0.04 + px * 9.0, split(q * 9.0 + 0.35 * crease(q * 31.0)))) * smoothstep(0.2, 0.65, cDent) * smoothstep(0.42, 0.6, crease(q * 5.0 + 11.0)) * near;
    diffuseColor.rgb *= 1.0 - 0.85 * line; cRough = mix(cRough, 0.7, max(line, cDent * 0.35)); cCoat *= 1.0 - max(line, 0.6 * cDent); cAO *= 1.0 - 0.3 * cDent;
  }
}
`;
/** after the normal is known: every facet of a crumpled panel looks another way */
export const WRECK_NORMAL = /* glsl */ `
if (cDent > 0.03) { vec2 q = carPlane(); float far = 1.0 - smoothstep(0.01, 0.05, max(fwidth(q.x), fwidth(q.y))); vec3 c = vec3(crease(q * 9.0), crease(q * 9.0 + 17.0), crease(q * 9.0 + 41.0)) + 0.5 * vec3(crease(q * 23.0), crease(q * 23.0 + 17.0), crease(q * 23.0 + 41.0)) - 0.75; normal = normalize(normal + c * cDent * 1.1 * far); }
`;

/** the triangles of the parts that can come off, for the ones lying on the road */
export function looseParts(d: MeshData): MeshData {
  const at = new Int32Array(d.position.length / 3).fill(-1), from: number[] = [], index: number[] = [];
  for (let i = 0; i < d.index.length; i += 3) { if (SLOT[d.part[d.index[i] * 4]] === undefined) continue; for (let k = 0; k < 3; k++) { const v = d.index[i + k]; if (at[v] < 0) { at[v] = from.length; from.push(v); } index.push(at[v]); } }
  const pick = <T extends Float32Array | Int16Array | Uint16Array | Uint8Array>(a: T, out: T, n: number) => { from.forEach((v, i) => { for (let k = 0; k < n; k++) out[i * n + k] = a[v * n + k]; }); return out; }, m = from.length;
  return { position: pick(d.position, new Float32Array(m * 3), 3), normal: pick(d.normal, new Int16Array(m * 4), 4), uv: pick(d.uv, new Uint16Array(m * 4), 4), mat: pick(d.mat, new Uint8Array(m * 4), 4), part: pick(d.part, new Uint8Array(m * 4), 4), index: new Uint16Array(index) };
}

/** where each part is hinged (left side) */
const PIVOT: [number, number, number][] = [[0.945, 0.075, 2.62], [0.945, 0.075, 2.62], [0.33, 0.11, 2.6], [0.33, 0.11, 2.6], [0, 0.44, -1.93], [0.3, 0.655, 0.69], [0.3, 0.655, 0.69]];
const HZ = 120;

export class Wreck {
  readonly tex: THREE.DataTexture; private readonly px: Float32Array; private readonly n: number;
  private seen: Int32Array; private live: Uint8Array; private mount: Float32Array; private jolt: Float32Array;
  /** two angles and their speeds for each part */
  private q: Float32Array; private v: Float32Array; private ids: Int32Array; private t = 0; private left = 0;
  constructor(cars: CarState[]) {
    const n = (this.n = cars.length), rows = n + HURT.pieces; this.px = new Float32Array(W * rows * 4);
    this.tex = new THREE.DataTexture(this.px, W, rows, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    this.seen = new Int32Array(n).fill(-1); this.live = new Uint8Array(n); this.mount = new Float32Array(n); this.jolt = new Float32Array(n).fill(-99); this.q = new Float32Array(n * PARTS * 2); this.v = new Float32Array(n * PARTS * 2); this.ids = new Int32Array(HURT.pieces).fill(-1);
  }
  /** what the shader wants to know about car i: its row + 1, or 0 for a car in one piece */
  row(i: number) { return this.live[i] ? i + 1 : 0; }
  pieceRow(k: number) { return this.n + k + 1; }

  update(dt: number, cars: CarState[], pieces: readonly Piece[]) {
    this.t += dt; this.left = Math.min(this.left + dt, 0.1); const steps = Math.floor(this.left * HZ); this.left -= steps / HZ; let dirty = false;
    for (let i = 0; i < this.n; i++) {
      const c = cars[i], m = c.dmg, whole = isWhole(m);
      if (this.seen[i] !== m.rev) {
        this.seen[i] = m.rev; dirty = true;
        // the crew fits the new parts in front of everybody's eyes
        if (whole && this.live[i] && c.pit.phase === 'box') this.mount[i] = 1;
        this.live[i] = whole && !this.mount[i] ? 0 : 1; if (whole) { const o = i * PARTS * 2; this.q.fill(0, o, o + PARTS * 2); this.v.fill(0, o, o + PARTS * 2); }
        this.marks(i, m.dents, m.nDents, m.scuffs, m.runs, m.nScuffs, i * 2.39);
        if (whole && !this.mount[i]) continue;
        this.parts(i, c);
      }
      if (this.mount[i] > 0) { this.mount[i] = Math.max(0, this.mount[i] - dt / 0.7); if (this.mount[i] === 0 && whole) { this.live[i] = 0; continue; } this.parts(i, c); dirty = true; }
      else if (this.live[i] && this.swing(i, c, steps)) { this.parts(i, c); dirty = true; }
    }
    for (let k = 0; k < pieces.length; k++) {
      const p = pieces[k]; if (this.ids[k] === p.id && this.seenPiece[k] === p.t0) continue; this.ids[k] = p.id; this.seenPiece[k] = p.t0; dirty = true;
      const row = this.n + k, g = p.marks; this.marks(row, g.dents, g.dents.length / 8, g.scuffs, g.runs, g.runs.length, p.car * 2.39);
      for (let s = 0; s < PARTS; s++) if (p.mask & (1 << s)) this.mat(row, s, 0, 0, 0, 0, 0, 0); else this.gone(row, s);
    }
    if (dirty) this.tex.needsUpdate = true;
  }
  private seenPiece = new Float64Array(HURT.pieces).fill(-1);

  private marks(row: number, dents: Float32Array, nd: number, scuffs: Float32Array, runs: Float32Array, ns: number, seed: number) {
    const o = row * W * 4, d = this.px; for (let i = 0; i < nd * 8; i++) d[o + i] = dents[i];
    const s = o + MARKS * 8; for (let i = 0; i < ns * 8; i++) d[s + i] = scuffs[i];
    for (let i = 0; i < ns; i++) d[s + i * 8 + 6] = Math.floor(runs[i] * 30) + Math.min(0.98, scuffs[i * 8 + 6]);
    const h = o + HEAD * 4; d[h] = nd; d[h + 1] = ns; d[h + 2] = 0; d[h + 3] = seed;
  }
  private gone(row: number, s: number) { const o = (row * W + FIRST + s * 3) * 4, d = this.px; d.fill(0, o, o + 12); d[o + 7] = 0.3; }
  /** turned about its hinge by (x, y, z) in that order, then moved */
  private mat(row: number, s: number, x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    const o = (row * W + FIRST + s * 3) * 4, d = this.px, p = PIVOT[s], px = s === PART.EndR || s === PART.WingR || s === PART.MirrorR ? -p[0] : p[0], py = p[1], pz = p[2];
    const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), e = Math.sin(y), g = Math.cos(z), h = Math.sin(z);
    const m0 = g * c, m1 = g * e * b - h * a, m2 = g * e * a + h * b, m3 = h * c, m4 = h * e * b + g * a, m5 = h * e * a - g * b, m6 = -e, m7 = c * b, m8 = c * a;
    d[o] = m0; d[o + 1] = m1; d[o + 2] = m2; d[o + 3] = px + tx - (m0 * px + m1 * py + m2 * pz);
    d[o + 4] = m3; d[o + 5] = m4; d[o + 6] = m5; d[o + 7] = py + ty - (m3 * px + m4 * py + m5 * pz);
    d[o + 8] = m6; d[o + 9] = m7; d[o + 10] = m8; d[o + 11] = pz + tz - (m6 * px + m7 * py + m8 * pz);
  }
  /** row = car: the matrices of its parts from the angles they swing at */
  private parts(i: number, c: CarState) {
    const P = c.dmg.part, m = this.mount[i], e = m * m * (3 - 2 * m);
    for (let s = 0; s < PARTS; s++) {
      if (P[s] >= 1) { this.gone(i, s); continue; }
      const o = (i * PARTS + s) * 2, a = this.q[o], b = this.q[o + 1], L = s === PART.EndL || s === PART.WingL || s === PART.MirrorL, k = L ? -1 : 1;
      if (s <= PART.EndR) {
        // an endplate leans out on whatever is left of its foot, and goes wherever the wing goes
        this.mat(i, s, 0, b * k, a * k, 0, 0, e * 0.5); if (P[s + 2] > 0) this.follow(i, s, s + 2);
      } else if (s <= PART.WingR) this.mat(i, s, b, 0, a * k, 0, 0, e * 0.5);
      else if (s === PART.Rear) this.mat(i, s, -b, 0, a, 0, e * 0.35, -e * 0.25);
      else this.mat(i, s, 0, b * k, a * k, -k * e * 0.2, e * 0.05, 0);
    }
  }
  /** matrix of `s` = matrix of `w` after its own */
  private follow(row: number, s: number, w: number) {
    const o = (row * W + FIRST + s * 3) * 4, q = (row * W + FIRST + w * 3) * 4, d = this.px;
    // the wing's matrix is written after the endplates': work it out here
    const c = (row * PARTS + w) * 2, k = w === PART.WingL ? -1 : 1; this.mat(row, w, this.q[c + 1], 0, this.q[c] * k, 0, 0, 0);
    for (let j = 0; j < 4; j++) { const a = d[o + j], b = d[o + 4 + j], g = d[o + 8 + j], l = j === 3 ? 1 : 0; for (let r = 0; r < 3; r++) tmp[r * 4 + j] = d[q + r * 4] * a + d[q + r * 4 + 1] * b + d[q + r * 4 + 2] * g + d[q + r * 4 + 3] * l; }
    for (let j = 0; j < 12; j++) d[o + j] = tmp[j];
  }
  /** loose parts on their last bolt: they hang, flutter in the wind, jump over kerbs and lean in corners */
  private swing(i: number, c: CarState, steps: number): boolean {
    const m = c.dmg, P = m.part; let any = false; const hit = m.joltT !== this.jolt[i] && m.jolt > 0; this.jolt[i] = m.joltT;
    const u = clamp01(c.speed / 75), rough = Math.max(c.surf[0], c.surf[1]) > 0 ? clamp01(c.speed / 25) : 0, air = 0.95 * Math.pow(u, 0.85) + 0.8 * rough, side = m.joltSide || (i % 2 ? 1 : -1);
    for (let s = 0; s < PARTS; s++) {
      const l = P[s]; if (l <= LOOSE || l >= 1) continue; any = true;
      const o = (i * PARTS + s) * 2, k = clamp01((l - LOOSE) / (1 - LOOSE)), L = s === PART.EndL || s === PART.WingL || s === PART.MirrorL, out = L ? 1 : -1;
      // [hangs at, may go from, to] for both hinges, stiffness and how much the wind takes hold
      let r0 = 0, a0 = 0, a1 = 0, r1 = 0, b0 = 0, b1 = 0, w = 0, wind = 0, lean = 0;
      if (s <= PART.EndR) { r0 = 0.05 + 0.5 * k; a0 = -0.12; a1 = 0.95; r1 = 0.06 * k; b0 = -0.12; b1 = 0.3; w = lerp(52, 17, k); wind = 0.32; lean = -0.006 * c.ay * out; }
      else if (s <= PART.WingR) { r0 = 0.02 + 0.07 * k; a0 = -0.24; a1 = 0.095; r1 = 0.08 * k; b0 = -0.08; b1 = 0.24; w = lerp(56, 20, k); wind = 0.17; lean = 0.0012 * c.ax; }
      else if (s === PART.Rear) { r0 = -side * (0.02 + 0.13 * k); a0 = -0.34; a1 = 0.34; r1 = 0.03 + 0.2 * k * k; b0 = -0.06; b1 = 0.42; w = lerp(46, 15, k); wind = 0.17; lean = 0.0035 * c.ay; }
      else { r0 = 0.1 + 0.75 * k; a0 = 0; a1 = 1.15; r1 = 0.15 * k; b0 = -0.2; b1 = 0.7; w = lerp(60, 22, k); wind = 0.3; }
      if (hit) { const j = Math.min(m.jolt, 20) * (0.25 + 0.5 * k); this.v[o] += j * (s === PART.Rear ? -side : 1) * 0.7; this.v[o + 1] += j * 0.5; }
      const g = wind * (0.1 + 0.9 * k) * air, z = 0.11;
      for (let n = 0; n < steps; n++) {
        const t = this.t - (steps - n) / HZ + i * 1.7 + s * 2.9, A = g * (Math.sin(t * w * 0.83) + 0.7 * Math.sin(t * w * 1.37 + 1)), B = g * 0.7 * (Math.sin(t * w * 1.13 + 2) + 0.6 * Math.sin(t * w * 0.61));
        this.v[o] += (-w * w * (this.q[o] - r0 - lean - A * 0.35) - 2 * z * w * this.v[o]) / HZ; this.v[o + 1] += (-w * w * (this.q[o + 1] - r1 - B * 0.35 - 0.3 * u * k * r1) - 2 * z * w * this.v[o + 1]) / HZ;
        this.q[o] += this.v[o] / HZ; this.q[o + 1] += this.v[o + 1] / HZ;
        if (this.q[o] < a0 || this.q[o] > a1) { this.q[o] = clamp(this.q[o], a0, a1); this.v[o] *= -0.45; }
        if (this.q[o + 1] < b0 || this.q[o + 1] > b1) { this.q[o + 1] = clamp(this.q[o + 1], b0, b1); this.v[o + 1] *= -0.45; }
      }
    }
    return any;
  }
  dispose() { this.tex.dispose(); }
}
const tmp = new Float32Array(12);
