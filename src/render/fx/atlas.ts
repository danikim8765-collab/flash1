import * as THREE from 'three';
import { Rng, clamp01, smoothstep } from '../../core/math';

/**
 * Procedural sprite atlas, 4 x 2 cells.
 *  R = density, G/B = surface normal xy (0.5 = flat), A = fine detail used to erode the sprite as it ages.
 *  row 0: puff A, puff B, puff C, soft wisp    row 1: water filaments, clods, grass blades, flame
 */
export const CELL = { puffA: 0, puffB: 1, puffC: 2, wisp: 3, spray: 4, clods: 5, grass: 6, flame: 7 } as const;
export const ATLAS_COLS = 4, ATLAS_ROWS = 2;

/** tileable value noise lattice, so every octave is a cheap table lookup */
class Lattice {
  private t: Float32Array;
  constructor(seed: number, readonly n = 64) {
    const r = new Rng(seed); this.t = new Float32Array(n * n);
    for (let i = 0; i < this.t.length; i++) this.t[i] = r.next();
  }
  at(x: number, y: number): number {
    const n = this.n, m = n - 1, xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = xi & m, x1 = (xi + 1) & m, y0 = (yi & m) * n, y1 = ((yi + 1) & m) * n, t = this.t;
    const a = t[y0 + x0] + (t[y0 + x1] - t[y0 + x0]) * fx, b = t[y1 + x0] + (t[y1 + x1] - t[y1 + x0]) * fx;
    return a + (b - a) * fy;
  }
  /** billowy fbm, 0..1 */
  billow(x: number, y: number, oct: number): number {
    let a = 0.5, s = 0, w = 0;
    for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(this.at(x, y) * 2 - 1)); w += a; a *= 0.52; x = x * 2.03 + 11.7; y = y * 2.03 + 5.3; }
    return s / w;
  }
  fbm(x: number, y: number, oct: number): number {
    let a = 0.5, s = 0, w = 0;
    for (let i = 0; i < oct; i++) { s += a * this.at(x, y); w += a; a *= 0.5; x = x * 2.03 + 3.1; y = y * 2.03 + 7.9; }
    return s / w;
  }
}

/** cauliflower puff: a union of soft lobes, roughened with billow noise */
function puff(h: Float32Array, det: Float32Array, N: number, seed: number) {
  const r = new Rng(seed), L = new Lattice(seed * 7 + 1), lobes: number[][] = [];
  lobes.push([0, 0, 0.5, 1]);
  for (let i = 0; i < 11; i++) {
    const a = r.range(0, 6.283), q = r.range(0.18, 0.5), rad = r.range(0.16, 0.34) * (1.15 - q * 0.6);
    lobes.push([Math.cos(a) * q, Math.sin(a) * q, rad, r.range(0.6, 1)]);
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = ((x + 0.5) / N) * 2 - 1, v = ((y + 0.5) / N) * 2 - 1;
    const wx = (L.fbm(u * 2.2 + 9, v * 2.2 + 4, 3) - 0.5) * 0.34, wy = (L.fbm(u * 2.2 + 31, v * 2.2 + 17, 3) - 0.5) * 0.34;
    let s = 0;
    for (const l of lobes) {
      const dx = u + wx - l[0], dy = v + wy - l[1], q = 1 - (dx * dx + dy * dy) / (l[2] * l[2]);
      if (q > 0) { const z = Math.sqrt(q) * l[2] * l[3] * 1.7; s = s > z ? s + z * 0.13 : z + s * 0.13; }
    }
    const b = L.billow(u * 3.1 + 20, v * 3.1 + 20, 5), rr = Math.hypot(u, v);
    const edge = 1 - smoothstep(0.62, 0.97, rr + (b - 0.5) * 0.14);
    h[y * N + x] = (1 - Math.exp(-1.55 * s * (0.62 + 0.62 * b))) * edge; // soft knee: no flat plateau in the middle
    det[y * N + x] = clamp01(0.25 + (b - 0.35) * 1.25 + (L.fbm(u * 9 + 3, v * 9 + 8, 3) - 0.5) * 0.55);
  }
}
/** long torn veil for spray that hangs behind a car */
function wisp(h: Float32Array, det: Float32Array, N: number) {
  const L = new Lattice(77);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = ((x + 0.5) / N) * 2 - 1, v = ((y + 0.5) / N) * 2 - 1, rr = Math.hypot(u, v);
    const wv = v + (L.fbm(u * 1.7 + 2, v * 1.7 + 6, 3) - 0.5) * 0.7;
    const f = L.fbm(u * 1.9 + 7, wv * 4.2 + 3, 5), g = L.fbm(u * 1.1 + 40, v * 1.1 + 12, 2);
    const body = Math.pow(Math.max(0, 1 - rr), 0.85);
    h[y * N + x] = (1 - Math.exp(-2 * body * (0.2 + 1.45 * f * f + 0.35 * g))) * (1 - smoothstep(0.8, 0.98, rr));
    det[y * N + x] = clamp01(0.5 + (f - 0.5) * 1.9);
  }
}
/** jets of drops torn off a tyre: runs along +u, tight at the left end, broken at the right */
function spray(h: Float32Array, det: Float32Array, N: number) {
  const L = new Lattice(5), r = new Rng(19);
  h.fill(0); det.fill(0.5);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = ((y + 0.5) / N) * 2 - 1, w = 0.24 + 0.62 * u;
    const q = Math.abs(v + (L.fbm(u * 3, 9, 3) - 0.5) * 0.25) / w;
    const fan = Math.max(0, 1 - q * q);
    const fil = L.fbm(u * 3.2 + 3, (v / w) * 5 + 9, 5);
    const veil = 0.3 * fan * (0.6 + 0.8 * L.fbm(u * 5 + 30, v * 4, 3));
    h[y * N + x] = clamp01(veil + fan * Math.max(0, fil * 2.1 - 0.72) * 0.6) * smoothstep(0, 0.1, u) * (1 - smoothstep(0.55, 0.98, u));
    det[y * N + x] = clamp01(L.fbm(u * 7, v * 9, 4) * 1.2 - 0.1);
  }
  for (let k = 0; k < 260; k++) {
    const u = 0.1 + 0.84 * Math.pow(r.next(), 0.75), w = 0.2 + 0.64 * u, v = r.range(-1, 1) * w * 0.92;
    blob(h, N, u, v * 0.5 + 0.5, r.range(0.004, 0.016), r.range(0.002, 0.0055), 0, r.range(0.35, 1));
  }
}
function blob(h: Float32Array, N: number, u: number, v: number, rx: number, ry: number, rot: number, amp: number) {
  const R = Math.ceil(Math.max(rx, ry) * N) + 1, cx = u * N, cy = v * N, c = Math.cos(rot), s = Math.sin(rot);
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(N - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(N - 1, cx + R); x++) {
    const dx = (x + 0.5 - cx) / N, dy = (y + 0.5 - cy) / N, a = (dx * c + dy * s) / rx, b = (dy * c - dx * s) / ry, q = 1 - a * a - b * b;
    if (q > 0) h[y * N + x] = Math.max(h[y * N + x], amp * Math.min(1, q * 2.2));
  }
}
function clods(h: Float32Array, det: Float32Array, N: number) {
  const r = new Rng(3); h.fill(0); det.fill(0.6);
  for (let k = 0; k < 90; k++) {
    const a = r.range(0, 6.283), q = Math.pow(r.next(), 0.6) * 0.45, sz = r.range(0.004, 0.0145) * (1.15 - q);
    blob(h, N, 0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q, sz * r.range(0.8, 1.5), sz, r.range(0, 3.1), r.range(0.6, 1));
  }
}
function grass(h: Float32Array, det: Float32Array, N: number) {
  const r = new Rng(8); h.fill(0); det.fill(0.6);
  for (let k = 0; k < 64; k++) {
    const a = r.range(0, 6.283), q = Math.pow(r.next(), 0.6) * 0.44;
    blob(h, N, 0.5 + Math.cos(a) * q, 0.5 + Math.sin(a) * q, r.range(0.012, 0.036), r.range(0.0035, 0.007), r.range(0, 3.1), r.range(0.55, 1));
  }
}
function flame(h: Float32Array, det: Float32Array, N: number) {
  const L = new Lattice(41);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = ((y + 0.5) / N) * 2 - 1;
    const wob = (L.fbm(u * 4, v * 2 + 8, 3) - 0.5) * 0.9 * u;
    const w = 0.13 + 0.5 * Math.sin(Math.min(1, u * 1.15) * 2.7) * (1 - u * 0.35), q = Math.abs(v + wob) / w;
    h[y * N + x] = clamp01(Math.max(0, 1 - q * q) * smoothstep(0, 0.06, u) * (1 - smoothstep(0.5, 0.97, u + (L.fbm(u * 6, v * 6, 3) - 0.5) * 0.4)) * 1.3);
    det[y * N + x] = L.fbm(u * 5, v * 5, 4);
  }
}

export function buildAtlas(cell: number): THREE.DataTexture {
  const W = cell * ATLAS_COLS, H = cell * ATLAS_ROWS, px = new Uint8Array(W * H * 4), N = cell;
  const h = new Float32Array(N * N), det = new Float32Array(N * N);
  for (let c = 0; c < ATLAS_COLS * ATLAS_ROWS; c++) {
    if (c < 3) puff(h, det, N, 11 + c * 23);
    else if (c === CELL.wisp) wisp(h, det, N);
    else if (c === CELL.spray) spray(h, det, N);
    else if (c === CELL.clods) clods(h, det, N);
    else if (c === CELL.grass) grass(h, det, N);
    else flame(h, det, N);
    const ox = (c % ATLAS_COLS) * N, oy = Math.floor(c / ATLAS_COLS) * N, k = c < 4 ? N * 0.055 : N * 0.012;
    const g = (x: number, y: number) => h[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      // wide central difference keeps the shading soft; dome term makes the whole sprite read as a volume
      const u = ((x + 0.5) / N) * 2 - 1, v = ((y + 0.5) / N) * 2 - 1, dome = c < 4 ? 0.62 : 0;
      let nx = (g(x - 2, y) - g(x + 2, y)) * k * 0.55 + (g(x - 6, y) - g(x + 6, y)) * k * 0.2 + u * dome;
      let ny = (g(x, y - 2) - g(x, y + 2)) * k * 0.55 + (g(x, y - 6) - g(x, y + 6)) * k * 0.2 + v * dome;
      const l = Math.hypot(nx, ny, 0.75); nx /= l; ny /= l;
      const o = ((oy + y) * W + ox + x) * 4, i = y * N + x;
      px[o] = h[i] * 255; px[o + 1] = (nx * 0.5 + 0.5) * 255; px[o + 2] = (ny * 0.5 + 0.5) * 255; px[o + 3] = det[i] * 255;
    }
  }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
