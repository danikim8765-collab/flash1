/**
 * What covers the land round a surveyed circuit, as one picture seen from above, and the closed roof of the woods further off.
 * r bare ground 0..1 · g lanes and car parks as a distance to their edge (0.5 = edge, 12 m across the range) · b woods: 0.5 leafy, 1 spruce · a bare ground is sand-coloured
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, noise2 } from '../../core/math';
import type { Track } from '../../track/track';

const CELL = 3;
export function landMask(track: Track): { texture: THREE.DataTexture; rect: THREE.Vector4 } {
  const v = track.survey!, W = v.wood, w = Math.ceil((W.w * W.cell) / CELL), h = Math.ceil((W.h * W.cell) / CELL), d = new Uint8Array(w * h * 4), sdf = new Float32Array(w * h).fill(-6), dirt = new Uint8Array(w * h);
  // lanes: distance to the edge of the nearest one
  for (const r of v.roads) for (let i = 2; i + 3 < r.length; i += 2) {
    const ax = (r[i] / 10 - W.x0) / CELL - 0.5, az = (r[i + 1] / 10 - W.z0) / CELL - 0.5, bx = (r[i + 2] / 10 - W.x0) / CELL - 0.5, bz = (r[i + 3] / 10 - W.z0) / CELL - 0.5, half = r[0] / 20 + 0.6, R = (half + 6) / CELL, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    for (let z = Math.max(0, Math.floor(Math.min(az, bz) - R)); z <= Math.min(h - 1, Math.max(az, bz) + R); z++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - R)); x <= Math.min(w - 1, Math.max(ax, bx) + R); x++) {
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), q = half - Math.hypot(x - ax - dx * t, z - az - dz * t) * CELL, k = z * w + x; if (q > sdf[k]) { sdf[k] = q; dirt[k] = r[1]; }
    }
  }
  // car parks and paddocks
  for (const p of v.lots) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
    for (let z = Math.max(0, Math.floor((z0 / 10 - 6 - W.z0) / CELL)); z <= Math.min(h - 1, (z1 / 10 + 6 - W.z0) / CELL); z++) for (let x = Math.max(0, Math.floor((x0 / 10 - 6 - W.x0) / CELL)); x <= Math.min(w - 1, (x1 / 10 + 6 - W.x0) / CELL); x++) {
      const X = (W.x0 + (x + 0.5) * CELL) * 10, Z = (W.z0 + (z + 0.5) * CELL) * 10; let best = 1e9, inside = false;
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const ex = p[j] - p[i], ez = p[j + 1] - p[i + 1], t = clamp(((X - p[i]) * ex + (Z - p[i + 1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); best = Math.min(best, Math.hypot(X - p[i] - ex * t, Z - p[i + 1] - ez * t));
        if (p[i + 1] > Z !== p[j + 1] > Z && X < (ex * (Z - p[i + 1])) / ez + p[i]) inside = !inside;
      }
      const q = (inside ? best : -best) / 10, k = z * w + x; if (q > sdf[k]) { sdf[k] = q; dirt[k] = 0; }
    }
  }
  const at = (a: Uint8Array, x: number, z: number) => a[clamp(z, 0, W.h - 1) * W.w + clamp(x, 0, W.w - 1)];
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
    const fx = ((x + 0.5) * CELL) / W.cell - 0.5, fz = ((z + 0.5) * CELL) / W.cell - 0.5, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, t = fz - iz, k = z * w + x; let b = 0, tan = 0, tr = 0;
    for (const [ox, oz, f] of [[0, 0, (1 - u) * (1 - t)], [1, 0, u * (1 - t)], [0, 1, (1 - u) * t], [1, 1, u * t]]) { const c = at(v.cover, ix + ox, iz + oz), wd = at(W.tall, ix + ox, iz + oz); b += f * ((c + 1) >> 1) / 3; tan += f * (c && c % 2 === 0 ? 1 : 0); tr += f * (wd ? (at(W.spruce, ix + ox, iz + oz) ? 1 : 0.5) : 0); }
    d[k * 4] = b * 255; d[k * 4 + 1] = clamp(0.5 + sdf[k] / 12, 0, 1) * 255; d[k * 4 + 2] = tr * 255; d[k * 4 + 3] = (sdf[k] > -2 ? dirt[k] : clamp(tan * 1.4, 0, 1)) * 255;
  }
  const texture = new THREE.DataTexture(d, w, h); texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true;
  return { texture, rect: new THREE.Vector4(W.x0, W.z0, 1 / (w * CELL), 1 / (h * CELL)) };
}

/** neighbouring tiles in one piece: a big country is cut fine for its detail, but every piece costs a call */
export function joinTiles(tiles: THREE.BufferGeometry[], size: number): THREE.BufferGeometry[] {
  const m = new Map<string, THREE.BufferGeometry[]>(); for (const g of tiles) { const c = g.boundingSphere!.center, k = Math.floor(c.x / size) + ',' + Math.floor(c.z / size); (m.get(k) ?? m.set(k, []).get(k)!).push(g); }
  return [...m.values()].map((a) => { if (a.length < 2) return a[0]; const g = mergeGeometries(a)!; a.forEach((q) => q.dispose()); g.computeBoundingSphere(); return g; });
}

/** metres outside the barrier from which the woods are one closed roof instead of single trees */
export const ROOF_FROM = 38;
/** the tops of the trees as a surface: dark, lumpy, as high as the canopy was measured */
export function buildRoof(track: Track, near: number): THREE.BufferGeometry[] {
  const v = track.survey!, W = v.wood, C = W.cell, out: THREE.BufferGeometry[] = [], T = 24, dist = new Float32Array(W.w * W.h);
  const p = { ...track.at(0, 0) }; let hint = -1;
  for (let z = 0; z < W.h; z++) for (let x = 0; x < W.w; x++) { const X = W.x0 + (x + 0.5) * C, Z = W.z0 + (z + 0.5) * C; if (!W.tall[z * W.w + x]) { dist[z * W.w + x] = -1; continue; } track.project(X, Z, -1, p); hint = p.i; dist[z * W.w + x] = Math.hypot(X - track.x[hint], Z - track.z[hint]) - (p.d > 0 ? track.wallL[hint] : track.wallR[hint]); }
  const solid = (x: number, z: number) => { if (x < 1 || z < 1 || x >= W.w - 1 || z >= W.h - 1 || dist[z * W.w + x] < ROOF_FROM) return false; let c = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) c += W.tall[(z + a) * W.w + x + b] ? 1 : 0; return c >= 7; };
  // how far inside the roof a cell lies, in cells: the edge is low and dark, so that the trees standing before it are what one sees
  const deep = new Uint8Array(W.w * W.h); for (let z = 0; z < W.h; z++) for (let x = 0; x < W.w; x++) deep[z * W.w + x] = solid(x, z) ? 9 : 0;
  for (let q = 0; q < 4; q++) for (let z = 1; z < W.h - 1; z++) for (let x = 1; x < W.w - 1; x++) { const k = z * W.w + x; if (deep[k] === 9 && [k - 1, k + 1, k - W.w, k + W.w].some((e) => deep[e] === q)) deep[k] = q + 1; }
  for (let tz = 0; tz < W.h; tz += T) for (let tx = 0; tx < W.w; tx += T) {
    let md = 1e9; for (let z = tz; z < Math.min(W.h, tz + T); z += 2) for (let x = tx; x < Math.min(W.w, tx + T); x += 2) if (dist[z * W.w + x] >= 0) md = Math.min(md, dist[z * W.w + x]); if (md > 1e8) continue;
    const st = md < near ? 1 : 2, n = T / st + 1, pos = new Float32Array(n * n * 3), ok = new Uint8Array(n * n), ad = new Float32Array(n * n), idx: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = tx + i * st, z = tz + j * st, k = j * n + i, X = W.x0 + (x + 0.5) * C + 3.6 * noise2(x * 1.7, z * 1.3, 5), Z = W.z0 + (z + 0.5) * C + 3.6 * noise2(x * 1.3, z * 1.9, 6), s = solid(x, z), in_ = s ? Math.min(1, deep[z * W.w + x] / 5) : 0, h = W.tall[clamp(z, 0, W.h - 1) * W.w + clamp(x, 0, W.w - 1)] * 5;
      ok[k] = s ? 1 : 0; pos[k * 3] = X; pos[k * 3 + 2] = Z; pos[k * 3 + 1] = track.groundHeight(X, Z) + (s ? h * (0.3 + 0.46 * in_) + 2.6 * in_ * noise2(x * 0.83, z * 0.91, 7) : 0.3); ad[k] = in_;
    }
    for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n, e = c + 1; if (!ok[a] && !ok[b] && !ok[c] && !ok[e]) continue; if ((i + j) & 1) idx.push(a, c, b, b, c, e); else idx.push(a, c, e, a, e, b); }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aDist', new THREE.BufferAttribute(ad, 1)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); out.push(g);
  }
  return joinTiles(out, track.deck ? 1120 : 560); // a lap that crosses itself lies in a small place: nearly all of its woods are in view anyway
}
