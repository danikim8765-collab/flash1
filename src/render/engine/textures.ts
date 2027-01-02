/** Procedural tiling textures shared by sky, road and ground. Built once on the CPU, survive context loss. */
import * as THREE from 'three';
import { Rng } from '../../core/math';
import { relief, type Relief } from '../photo';

/** Tiling gradient noise on an integer lattice with period `per`. Range ≈ [-1, 1]. */
function perlin(seed: number): (x: number, y: number, per: number) => number {
  const rng = new Rng(seed), perm = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  const order = rng.shuffle(Array.from({ length: 256 }, (_, i) => i));
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255];
  for (let i = 0; i < 256; i++) { const a = rng.next() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  return (x, y, per) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const a = perm[perm[x0] + y0], b = perm[perm[x1] + y0], c = perm[perm[x0] + y1], d = perm[perm[x1] + y1];
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const n00 = gx[a] * xf + gy[a] * yf, n10 = gx[b] * (xf - 1) + gy[b] * yf;
    const n01 = gx[c] * xf + gy[c] * (yf - 1), n11 = gx[d] * (xf - 1) + gy[d] * (yf - 1);
    const p = n00 + (n10 - n00) * u, q = n01 + (n11 - n01) * u;
    return (p + (q - p) * v) * 1.5;
  };
}

/** Tiling cellular noise: distance to the nearest feature point, 0..~1. */
function worley(seed: number, per: number): (x: number, y: number) => number {
  const rng = new Rng(seed), px = new Float32Array(per * per), py = new Float32Array(per * per);
  for (let i = 0; i < per * per; i++) { px[i] = rng.next(); py[i] = rng.next(); }
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let best = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j, k = (((cy % per) + per) % per) * per + (((cx % per) + per) % per);
      const dx = cx + px[k] - x, dy = cy + py[k] - y, d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
}

const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

/** Stretch a channel so it uses the whole 0..1 range with mean 0.5. */
function normalise(a: Float32Array): void {
  let m = 0;
  for (let i = 0; i < a.length; i++) m += a[i];
  m /= a.length;
  let v = 0;
  for (let i = 0; i < a.length; i++) v += (a[i] - m) * (a[i] - m);
  const k = 0.2 / (Math.sqrt(v / a.length) || 1);
  for (let i = 0; i < a.length; i++) a[i] = 0.5 + (a[i] - m) * k;
}

/**
 * 256² RGBA, tiling. Every channel has mean 0.5 and σ ≈ 0.2.
 * R soft fbm (lowest feature = 1/4 tile) · G billowy cellular fbm · B finer fbm (1/16 tile) · A per-texel grain
 */
export function makeNoiseTexture(): THREE.DataTexture {
  const n = 256, N = n * n, R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  const p1 = perlin(11), p2 = perlin(29), w1 = worley(3, 6), w2 = worley(5, 13), w3 = worley(7, 27), rng = new Rng(77);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const u = x / n, v = y / n;
    R[i] = p1(u * 4, v * 4, 4) * 0.5 + p1(u * 8 + 3, v * 8, 8) * 0.27 + p1(u * 16, v * 16 + 5, 16) * 0.15 + p1(u * 32, v * 32, 32) * 0.08 + p1(u * 64, v * 64, 64) * 0.045;
    G[i] = -(w1(u * 6, v * 6) * 0.6 + w2(u * 13, v * 13) * 0.28 + w3(u * 27, v * 27) * 0.14) + p2(u * 5, v * 5, 5) * 0.22;
    B[i] = p2(u * 16, v * 16, 16) * 0.5 + p2(u * 32, v * 32 + 9, 32) * 0.3 + p2(u * 64, v * 64, 64) * 0.2;
  }
  normalise(R); normalise(G); normalise(B);
  const d = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) { d[i * 4] = byte(R[i]); d[i * 4 + 1] = byte(G[i]); d[i * 4 + 2] = byte(B[i]); d[i * 4 + 3] = byte(0.5 + rng.gauss() * 0.16); }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  t.name = 'flash-noise';
  return t;
}

/** Layers of the detail array. One tile covers 2 m of ground. */
export const enum Detail { Asphalt = 0, Grass = 1, Gravel = 2, Paver = 3, Sand = 4 }
const LAYERS = 5;

/** RGBA per layer: RG normal xy · B albedo multiplier (0.5 = ×1) · A warmth (0.5 = the colour as it is, more = redder). Grass, gravel and sand are photographs when there are any. */
export function makeDetailArray(n: number, shot: Relief | null = null): THREE.DataArrayTexture {
  const N = n * n, data = new Uint8Array(N * 4 * LAYERS), k = n / 512;
  const h = new Float32Array(N), alb = new Float32Array(N), p = perlin(101);
  const put = (layer: number, strength: number, contrast: number) => {
    let mean = 0;
    for (let i = 0; i < N; i++) mean += alb[i];
    mean /= N;
    const o = layer * N * 4;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      const xl = h[y * n + ((x + n - 1) % n)], xr = h[y * n + ((x + 1) % n)], yu = h[((y + n - 1) % n) * n + x], yd = h[((y + 1) % n) * n + x];
      let nx = (xl - xr) * strength, ny = (yu - yd) * strength;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= l; ny *= l;
      data[o + i * 4] = byte(nx * 0.5 + 0.5); data[o + i * 4 + 1] = byte(ny * 0.5 + 0.5);
      data[o + i * 4 + 2] = byte(0.5 * (1 + (alb[i] / (mean || 1) - 1) * contrast)); data[o + i * 4 + 3] = 128;
    }
  };
  const fromPhoto = (layer: number, k0: number, strength: number) => {
    for (let i = 0; i < N; i++) { h[i] = shot!.height(k0, i) / 255; alb[i] = shot!.light(k0, i); } put(layer, strength, 1);
    for (let i = 0, o = layer * N * 4 + 3; i < N; i++, o += 4) data[o] = shot!.second(k0, i);
  };
  /** round grain with a domed height profile; keeps the taller of what is there */
  const stone = (cx: number, cy: number, r: number, squash: number, ang: number, top: number, tone: number) => {
    const R = Math.ceil(r + 1), c = Math.cos(ang), s = Math.sin(ang);
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
      const x = Math.floor(cx) + i, y = Math.floor(cy) + j, fx = x - cx, fy = y - cy;
      const a = (fx * c + fy * s) / r, b = (-fx * s + fy * c) / (r * squash), q = a * a + b * b;
      if (q >= 1) continue;
      const q2 = (((y % n) + n) % n) * n + (((x % n) + n) % n), v = top * (0.45 + 0.55 * Math.sqrt(1 - q));
      if (v > h[q2]) { h[q2] = v; alb[q2] = tone * (0.8 + 0.2 * Math.sqrt(1 - q)); }
    }
  };
  const area = N / (512 * 512);

  // asphalt: bitumen matrix with 6–18 mm aggregate
  let rng = new Rng(1);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { h[i] = 0.16 + 0.1 * p((x / n) * 64, (y / n) * 64, 64) + 0.06 * rng.next(); alb[i] = 0.6 + 0.12 * rng.next(); }
  for (let q = 0; q < 15000 * area / (k * k) * k * k; q++) stone(rng.next() * n, rng.next() * n, (1.1 + rng.next() * rng.next() * 3.6) * k + 0.35, rng.range(0.6, 1), rng.next() * 3.14, rng.range(0.35, 0.75), rng.chance(0.07) ? rng.range(1.45, 2.1) : rng.range(0.68, 1.2));
  put(Detail.Asphalt, 1.7 * k, 0.85);

  if (shot) { fromPhoto(Detail.Grass, 0, 1.5 * k); fromPhoto(Detail.Gravel, 1, 2.0 * k); fromPhoto(Detail.Sand, 2, 1.6 * k); }

  // grass: overlapping blades, dark at the root and light at the tip
  if (!shot) { rng = new Rng(2);
  h.fill(0.05); alb.fill(0.42);
  for (let q = 0; q < 24000; q++) {
    let x = rng.next() * n, y = rng.next() * n, a = rng.next() * 6.283;
    const len = rng.range(9, 26) * k, bend = rng.gauss() * 0.05 / k, tone = rng.range(0.7, 1.3), top = rng.range(0.45, 1), st = Math.ceil(len);
    for (let i = 0; i <= st; i++) {
      const t = i / st, ix = ((Math.floor(x) % n) + n) % n, iy = ((Math.floor(y) % n) + n) % n, id = iy * n + ix, v = top * (0.3 + 0.7 * t);
      if (v > h[id]) { h[id] = v; alb[id] = tone * (0.5 + 0.7 * t); }
      x += Math.cos(a); y += Math.sin(a); a += bend;
    }
  }
  put(Detail.Grass, 0.9 * k, 0.9); }

  // gravel trap: pebbles, two sizes
  if (!shot) { rng = new Rng(3);
  h.fill(0.05); alb.fill(0.45);
  for (let q = 0; q < 5200; q++) stone(rng.next() * n, rng.next() * n, rng.range(3.2, 8.5) * k, rng.range(0.6, 1), rng.next() * 3.14, rng.range(0.35, 1), rng.range(0.65, 1.3));
  put(Detail.Gravel, 2.2 * k, 0.95); }

  // city paving: 25 × 12.5 cm blocks in running bond
  rng = new Rng(4);
  const tones = Array.from({ length: 128 }, () => rng.range(0.82, 1.16));
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const row = Math.floor((y / n) * 16), fx = (x / n) * 8 + (row % 2) * 0.5, col = Math.floor(fx) % 8;
    const ex = Math.min(fx % 1, 1 - (fx % 1)) * 0.25, ey0 = ((y / n) * 16) % 1, ey = Math.min(ey0, 1 - ey0) * 0.125;
    const e = Math.min(1, Math.min(ex, ey) / 0.009);
    h[i] = 0.25 + 0.5 * e + 0.05 * rng.next(); alb[i] = (0.45 + 0.55 * e) * tones[(row * 8 + col) % 128] * (0.94 + 0.12 * rng.next());
  }
  put(Detail.Paver, 1.6 * k, 0.9);

  // sand: wind ripples + grain
  if (!shot) { rng = new Rng(5);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const u = x / n, v = y / n, w = p(u * 4, v * 4, 4) * 0.9 + p(u * 8 + 2, v * 8, 8) * 0.35;
    const f = (((v * 13 + w) % 1) + 1) % 1, r = f < 0.72 ? f / 0.72 : (1 - f) / 0.28;
    h[i] = 0.2 + 0.55 * r * r * (3 - 2 * r) + 0.05 * rng.next(); alb[i] = 0.9 + 0.12 * r + 0.1 * rng.next();
  }
  put(Detail.Sand, 2.6 * k, 0.9); }

  const t = new THREE.DataArrayTexture(data, n, n, LAYERS);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  t.name = 'flash-detail';
  return t;
}

export interface SharedTextures { noise: THREE.DataTexture; detail: THREE.DataArrayTexture }
let cache: (SharedTextures & { size: number }) | null = null;
/** Theme-independent, so it is kept between circuits. */
export async function sharedTextures(size: number, anisotropy: number): Promise<SharedTextures> {
  if (!cache || cache.size !== size) {
    const shot = await relief('ground', 3, size);
    cache?.detail.dispose();
    cache = { noise: cache?.noise ?? makeNoiseTexture(), detail: makeDetailArray(size, shot), size };
  }
  for (const t of [cache.noise, cache.detail]) if (t.anisotropy !== anisotropy) { t.anisotropy = anisotropy; t.needsUpdate = true; }
  return cache;
}
export function disposeSharedTextures(): void { cache?.noise.dispose(); cache?.detail.dispose(); cache = null; }
