/**
 * Building surfaces: four tiling layers of 2 × 2 m, brick, concrete and sheet metal from photographs (painted in code when there are none), stone slabs always painted. RG normal · B albedo (0.5 = ×1) · A roughness (0.5 = ×1).
 * Used by the towers (every storey) and by everything poured into the solid mesh (barriers, pit wall, kerbstones, poles).
 */
import * as THREE from 'three';
import { Rng } from '../../core/math';
import { relief } from '../photo';

export const enum Surf { Brick = 0, Concrete = 1, Metal = 2, Stone = 3 }
const LAYERS = 4;
const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

let cache: { size: number; tex: THREE.DataArrayTexture } | null = null;
/** theme-independent and needed for every circuit, so it is kept */
export async function surfaceTexture(n: number): Promise<THREE.DataArrayTexture> {
  if (cache?.size === n) return cache.tex;
  const shot = await relief('walls', 3, n);
  cache?.tex.dispose();
  const N = n * n, data = new Uint8Array(N * 4 * LAYERS), h = new Float32Array(N), alb = new Float32Array(N), rough = new Float32Array(N), px = n / 512;
  // value noise on a wrapped lattice, bilinear with smooth weights
  const lat = (seed: number, per: number, perY = per) => {
    const r = new Rng(seed), g = new Float32Array(per * perY); for (let i = 0; i < g.length; i++) g[i] = r.next();
    return (u: number, v: number) => {
      const x = u * per, y = v * perY, xi = Math.floor(x), yi = Math.floor(y); let a = x - xi, b = y - yi; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const x0 = xi % per, x1 = (xi + 1) % per, y0 = (yi % perY) * per, y1 = ((yi + 1) % perY) * per;
      return (g[y0 + x0] * (1 - a) + g[y0 + x1] * a) * (1 - b) + (g[y1 + x0] * (1 - a) + g[y1 + x1] * a) * b;
    };
  };
  const n4 = lat(1, 4), n9 = lat(2, 9), n23 = lat(3, 23), n61 = lat(4, 61), n150 = lat(5, 150), run = lat(6, 40, 3), fine = lat(7, 200, 4), scr = lat(8, 5, 170);
  const put = (layer: number, k: number) => {
    let mean = 0; for (let i = 0; i < N; i++) mean += alb[i]; mean /= N;
    const o = layer * N * 4;
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
      let nx = (h[y * n + ((x + n - 1) % n)] - h[y * n + ((x + 1) % n)]) * k, ny = (h[((y + n - 1) % n) * n + x] - h[((y + 1) % n) * n + x]) * k;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1); nx *= l; ny *= l;
      data[o + i * 4] = byte(nx * 0.5 + 0.5); data[o + i * 4 + 1] = byte(ny * 0.5 + 0.5); data[o + i * 4 + 2] = byte((0.5 * alb[i]) / mean); data[o + i * 4 + 3] = byte(0.5 * rough[i]);
    }
  };
  const each = (f: (i: number, u: number, v: number) => void) => { for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) f(i, x / n, y / n); };

  if (shot) for (const [layer, deep] of [[Surf.Brick, 3.0], [Surf.Concrete, 1.1], [Surf.Metal, 3.2]] as const) { for (let i = 0; i < N; i++) { h[i] = shot.height(layer, i) / 255; alb[i] = shot.light(layer, i) / 128; rough[i] = shot.second(layer, i) / 128; } put(layer, deep * px); }

  // brick: 25 × 8.3 cm courses in running bond, soft edges, a few burnt or chipped ones, mortar set back
  if (!shot) { const r = new Rng(31), tone = Array.from({ length: 24 * 8 }, () => (r.chance(0.12) ? r.range(0.45, 0.66) : r.range(0.8, 1.22))), lean = Array.from({ length: 24 * 8 }, () => r.range(-0.5, 0.5));
    each((i, u, v) => {
      const row = Math.floor(v * 24), fx = u * 8 + (row % 2) * 0.5, c = Math.floor(fx) % 8, id = row * 8 + c, a = fx - Math.floor(fx), b = v * 24 - row, w = (n61(u, v) - 0.5) * 0.02;
      const e = Math.min(Math.min(a, 1 - a) * 0.25, Math.min(b, 1 - b) * 0.0833) + w * 0.12, k = Math.min(1, Math.max(0, (e - 0.004) / 0.006)), pit = Math.max(0, n150(u, v) - 0.7);
      h[i] = k * (0.8 + lean[id] * (a - 0.5) * 0.35) + n61(u, v) * 0.14 - pit * 0.5; alb[i] = (k > 0.4 ? tone[id] : 0.82) * (0.82 + 0.36 * n61(u, v)) * (0.9 + 0.2 * n4(u, v)) * (1 - pit * 0.8); rough[i] = 1.02 - 0.12 * k + 0.1 * n23(u, v);
    }); put(Surf.Brick, 2.6 * px); }
  // cast concrete: cloudy, pitted, formwork joints every metre, runs of dirt
  if (!shot) { each((i, u, v) => {
    const pit = Math.max(0, n150(u, v) * 0.7 + n61(v, u) * 0.3 - 0.72) * 3, ju = Math.abs(((u * 2) % 1) - 0.5), jv = Math.abs(((v * 2) % 1) - 0.5), j = Math.max(0, 1 - Math.min(0.5 - ju, 0.5 - jv) * 60), cr = Math.max(0, 1 - Math.abs(n9(u, v) - 0.5 + (n61(u, v) - 0.5) * 0.09) * 70) * (n4(u, v) > 0.62 ? 1 : 0);
    h[i] = 0.5 + n23(u, v) * 0.18 + n61(u, v) * 0.1 - pit * 0.35 - j * 0.4 - cr * 0.3; const streak = run(u, v) * fine(u, v);
    alb[i] = (0.74 + 0.3 * n4(u, v) + 0.2 * n9(v, u) + 0.14 * n61(u, v)) * (1 - 0.42 * streak) * (1 - pit * 0.35) * (1 - j * 0.4) * (1 - cr * 0.45); rough[i] = 0.92 + 0.2 * n23(u, v) - 0.14 * streak;
  }); put(Surf.Concrete, 1.9 * px); }
  // folded sheet metal: ribs, long scratches, rust creeping from the seams
  if (!shot) { each((i, u, v) => {
    const q = (u * 10) % 1, rib = q < 0.18 ? q / 0.18 : q < 0.5 ? 1 : q < 0.68 ? 1 - (q - 0.5) / 0.18 : 0, sc = Math.max(0, scr(u, v) - 0.86) * 6 * (n23(u, v) > 0.5 ? 1 : 0.2), seam = Math.max(0, 1 - Math.abs(v - 0.5) * 120), rust = Math.max(0, n9(u, v) * 0.6 + n61(u, v) * 0.5 - 0.66 + seam * 0.2) * 2.4;
    h[i] = rib * 0.75 - sc * 0.12 - seam * 0.5 + rust * n150(u, v) * 0.25; alb[i] = (0.95 + 0.12 * n4(u, v) + sc * 0.35) * (1 - 0.5 * Math.min(1, rust)) * (1 - seam * 0.5) * (1 - 0.2 * run(u, v)); rough[i] = 0.78 + 0.5 * Math.min(1, rust) + 0.18 * sc + 0.14 * n23(u, v);
  }); put(Surf.Metal, 3 * px); }
  // stone slabs 100 × 50 cm, honed, each its own shade, dark open joints
  { const r = new Rng(57), tone = Array.from({ length: 8 }, () => r.range(0.8, 1.16)), tilt = Array.from({ length: 8 }, () => r.range(-0.3, 0.3));
    each((i, u, v) => {
      const row = Math.floor(v * 4), fx = u * 2 + (row % 2) * 0.5, c = Math.floor(fx) % 2, id = row * 2 + c, a = fx - Math.floor(fx), b = v * 4 - row, e = Math.min(Math.min(a, 1 - a), Math.min(b, 1 - b) * 0.5), k = Math.min(1, Math.max(0, (e - 0.004) / 0.006));
      h[i] = k * (0.9 + tilt[id] * (a - 0.5) * 0.5) + n61(u, v) * 0.07 + n150(u, v) * 0.05; alb[i] = (0.35 + 0.65 * k) * tone[id] * (0.84 + 0.22 * n9(u, v) + 0.14 * n61(u, v)) * (1 - 0.22 * run(u, v)); rough[i] = 0.72 + 0.24 * n9(v, u) + 0.2 * (1 - k);
    }); put(Surf.Stone, 2.2 * px); }

  const t = new THREE.DataArrayTexture(data, n, n, LAYERS);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; t.name = 'surface';
  cache = { size: n, tex: t };
  return t;
}
