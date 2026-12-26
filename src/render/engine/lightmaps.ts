/**
 * Trackside lights in track space. Two small textures replace hundreds of real lights:
 *   pool  s × d   light falling on the ground (coloured, soft)
 *   neon  s × height, one layer per side: what a wet road mirrors
 */
import * as THREE from 'three';
import { mod } from '../../core/math';
import type { Track } from '../../track/track';

/** Same shape as the scenery module's SceneryLight; `kind` is optional here. */
export interface ReflectedLight { x: number; y: number; z: number; color: readonly [number, number, number]; intensity: number; radius: number; kind?: string }

export const POOL_D = 96, NEON_H = 32;
const PW = 1024, PH = 48, NW = 2048, NH = 32;

export class TrackLights {
  readonly pool: THREE.DataTexture;
  readonly neon: THREE.DataArrayTexture;
  private readonly poolF = new Float32Array(PW * PH * 3);
  private readonly neonF = new Float32Array(NW * NH * 2 * 3);
  constructor(private readonly track: Track) {
    this.pool = new THREE.DataTexture(new Uint8Array(PW * PH * 4), PW, PH, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.neon = new THREE.DataArrayTexture(new Uint8Array(NW * NH * 2 * 4), NW, NH, 2);
    this.neon.format = THREE.RGBAFormat; this.neon.type = THREE.UnsignedByteType;
    for (const t of [this.pool, this.neon]) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; }
    this.pool.minFilter = THREE.LinearFilter; this.pool.generateMipmaps = false;
    this.upload();
  }
  /** evenly spaced masts, alternating sides: the default until real light positions arrive */
  setMasts(spacing: number, height: number, intensity: number, color: readonly [number, number, number]): void {
    const L = this.track.length, n = Math.round(L / spacing), out: ReflectedLight[] = [];
    for (let i = 0; i < n; i++) {
      const s = (i * L) / n, sg = i % 2 ? 1 : -1, k = this.track.idx(s), wall = sg > 0 ? this.track.wallL[k] : this.track.wallR[k], p = this.track.at(s, sg * (wall + 1.5));
      out.push({ x: p.x, y: p.y + height, z: p.z, color, intensity, radius: 1 });
    }
    this.set(out);
  }
  set(lights: readonly ReflectedLight[]): void {
    const { track, poolF: P, neonF: N } = this, L = track.length;
    P.fill(0); N.fill(0);
    for (const l of lights) {
      const p = track.project(l.x, l.z), h = Math.max(1.5, l.y - p.y);
      if (Math.abs(p.d) > 70) continue;
      const inten = Math.min(l.intensity, 12), [r, g, b] = l.color;
      // ---- pool: inverse square with a cosine, shaped by the lamp height
      const reach = 14 + h * 2.2, c0 = Math.floor(((p.s - reach) / L) * PW), c1 = Math.ceil(((p.s + reach) / L) * PW), gain = 0.055 * inten;
      for (let c = c0; c <= c1; c++) {
        const ds = ((c + 0.5) / PW) * L - p.s, q = mod(c, PW);
        for (let y = 0; y < PH; y++) {
          const dd = ((y + 0.5) / PH - 0.5) * POOL_D - p.d, r2 = ds * ds + dd * dd + h * h, e = (gain * h * 62) / (r2 * Math.sqrt(r2)) * h * Math.max(0, 1 - Math.hypot(ds, dd) / reach);
          const o = (y * PW + q) * 3; P[o] += e * r; P[o + 1] += e * g; P[o + 2] += e * b;
        }
      }
      // ---- neon wall
      const lay = p.d >= 0 ? 0 : 1, hw = Math.max(0.9, l.radius * 0.6), n0 = Math.floor(((p.s - hw * 3) / L) * NW), n1 = Math.ceil(((p.s + hw * 3) / L) * NW), far = 1 / (1 + Math.max(0, Math.abs(p.d) - 14) * 0.06);
      for (let c = n0; c <= n1; c++) {
        const ds = (((c + 0.5) / NW) * L - p.s) / hw;
        for (let y = 0; y < NH; y++) {
          const dy = (((y + 0.5) / NH) * NEON_H - h) / Math.max(1.0, hw), e = Math.exp(-ds * ds - dy * dy) * Math.sqrt(inten) * 0.55 * far;
          if (e < 0.004) continue;
          const o = ((lay * NH + y) * NW + mod(c, NW)) * 3; N[o] += e * r; N[o + 1] += e * g; N[o + 2] += e * b;
        }
      }
    }
    this.upload();
  }
  private upload(): void {
    const a = this.pool.image.data as Uint8Array, b = this.neon.image.data as Uint8Array;
    for (let i = 0; i < PW * PH; i++) { for (let k = 0; k < 3; k++) a[i * 4 + k] = Math.min(255, this.poolF[i * 3 + k] * 170); a[i * 4 + 3] = 255; }
    // stored as a square root: more precision for faint light, the shader squares it
    for (let i = 0; i < NW * NH * 2; i++) { for (let k = 0; k < 3; k++) b[i * 4 + k] = Math.min(255, Math.sqrt(this.neonF[i * 3 + k]) * 200); b[i * 4 + 3] = 255; }
    this.pool.needsUpdate = true; this.neon.needsUpdate = true;
  }
  dispose(): void { this.pool.dispose(); this.neon.dispose(); }
}
