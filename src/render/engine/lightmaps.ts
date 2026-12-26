/**
 * Trackside lights in track space. Two small textures replace hundreds of real lights:
 *   pool  s × d   light falling on the ground (coloured, soft)
 *   neon  s × height, one layer per side: what a wet road and the car bodies mirror
 * and one in world space:
 *   air   x × z seen from above: where lamps light the mist (its mip levels are the cones widening toward the ground)
 */
import * as THREE from 'three';
import { mod } from '../../core/math';
import type { Track } from '../../track/track';

/** Same shape as the scenery module's SceneryLight; `kind` is optional here. */
export interface ReflectedLight { x: number; y: number; z: number; color: readonly [number, number, number]; intensity: number; radius: number; kind?: string }

export const POOL_D = 96, NEON_H = 32;
const PW = 1024, PH = 48, NW = 2048, NH = 32, AW = 1024, AH = 512, AIR_MARGIN = 45;

/** factor that rolls a sum of many lights off toward 1 without shifting its hue */
const knee = (v: number) => (v <= 0.45 ? 1 : (0.45 + 0.55 * (1 - Math.exp(-(v - 0.45) / 0.55))) / v);

export class TrackLights {
  readonly pool: THREE.DataTexture;
  readonly neon: THREE.DataArrayTexture;
  readonly air: THREE.DataTexture;
  /** min x, min z, 1 / width, 1 / depth of the air map */
  readonly airRect = new THREE.Vector4();
  private readonly airF = new Float32Array(AW * AH * 3);
  private readonly poolF = new Float32Array(PW * PH * 3);
  private readonly neonF = new Float32Array(NW * NH * 2 * 3);
  constructor(private readonly track: Track) {
    this.pool = new THREE.DataTexture(new Uint8Array(PW * PH * 4), PW, PH, THREE.RGBAFormat, THREE.UnsignedByteType);
    this.neon = new THREE.DataArrayTexture(new Uint8Array(NW * NH * 2 * 4), NW, NH, 2);
    this.neon.format = THREE.RGBAFormat; this.neon.type = THREE.UnsignedByteType;
    for (const t of [this.pool, this.neon]) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; }
    // half float, not square-root bytes: only then is the mean of a mip level the true amount of light in it
    this.air = new THREE.DataTexture(new Uint16Array(AW * AH * 4), AW, AH, THREE.RGBAFormat, THREE.HalfFloatType);
    this.air.wrapS = this.air.wrapT = THREE.ClampToEdgeWrapping; this.air.magFilter = THREE.LinearFilter; this.air.minFilter = THREE.LinearMipmapLinearFilter; this.air.generateMipmaps = true;
    const b = track.bounds; this.airRect.set(b.minX - AIR_MARGIN, b.minZ - AIR_MARGIN, 1 / (b.maxX - b.minX + AIR_MARGIN * 2), 1 / (b.maxZ - b.minZ + AIR_MARGIN * 2));
    this.pool.minFilter = THREE.LinearFilter; this.pool.generateMipmaps = false;
    this.upload();
  }
  /** evenly spaced masts, alternating sides: the default until real light positions cover the lap */
  private masts: ReflectedLight[] = [];
  setMasts(spacing: number, height: number, intensity: number, color: readonly [number, number, number]): void {
    const L = this.track.length, n = Math.round(L / spacing), out: ReflectedLight[] = [];
    for (let i = 0; i < n; i++) {
      const s = (i * L) / n, sg = i % 2 ? 1 : -1, k = this.track.idx(s), wall = sg > 0 ? this.track.wallL[k] : this.track.wallR[k], p = this.track.at(s, sg * (wall + 1.5));
      out.push({ x: p.x, y: p.y + height, z: p.z, color, intensity, radius: 1 });
    }
    this.masts = out;
    this.set([]);
  }
  set(list: readonly ReflectedLight[]): void {
    // a mast stays unless a reported street lamp or floodlight stands within reach of it
    const lamps = list.filter((l) => l.kind === 'lamp' || l.kind === 'flood');
    const lights = [...list, ...this.masts.filter((m) => !lamps.some((l) => Math.hypot(l.x - m.x, l.z - m.z) < 34))];
    const { track, poolF: P, neonF: N } = this, L = track.length;
    P.fill(0); N.fill(0); this.mist(list);
    for (const l of lights) {
      const p = track.project(l.x, l.z), h = Math.max(1.5, l.y - p.y);
      if (Math.abs(p.d) > 70) continue;
      // garage lights stand shoulder to shoulder: each one counts for less or the pit straight burns out
      const inten = Math.min(l.intensity, 12) * (l.kind === 'pit' ? 0.3 : 1), [r, g, b] = l.color;
      // ---- pool: inverse square with a cosine, shaped by the lamp height
      // on the night circuit street lamps throw tight pools; hundreds of shop signs only tint the ground between them
      const night = track.def.night, beam = night && l.kind === 'lamp', soft = night && (l.kind === 'sign' || l.kind === 'screen' || l.kind === 'lantern') ? (l.kind === 'screen' ? 0.8 : 0.42) : 1;
      const reach = 14 + h * 2.2, c0 = Math.floor(((p.s - reach) / L) * PW), c1 = Math.ceil(((p.s + reach) / L) * PW), gain = 0.055 * inten * (beam ? 1.9 : soft);
      for (let c = c0; c <= c1; c++) {
        const ds = ((c + 0.5) / PW) * L - p.s, q = mod(c, PW);
        for (let y = 0; y < PH; y++) {
          const dd = ((y + 0.5) / PH - 0.5) * POOL_D - p.d, r2 = ds * ds + dd * dd + h * h, e = (gain * h * 62) / (r2 * Math.sqrt(r2)) * h * Math.max(0, 1 - Math.hypot(ds, dd) / reach) * (beam ? ((h * h) / r2) ** 1.6 : 1);
          const o = (y * PW + q) * 3; P[o] += e * r; P[o + 1] += e * g; P[o + 2] += e * b;
        }
      }
      // ---- neon wall
      const lay = p.d >= 0 ? 0 : 1, hw = Math.min(l.kind === 'pit' ? 1.5 : 3.5, Math.max(0.9, l.radius * 0.6)), n0 = Math.floor(((p.s - hw * 3) / L) * NW), n1 = Math.ceil(((p.s + hw * 3) / L) * NW), far = 1 / (1 + Math.max(0, Math.abs(p.d) - 14) * 0.06);
      for (let c = n0; c <= n1; c++) {
        const ds = (((c + 0.5) / NW) * L - p.s) / hw;
        for (let y = 0; y < NH; y++) {
          const dy = (((y + 0.5) / NH) * NEON_H - h) / Math.max(0.9, hw * 0.5), e = Math.exp(-ds * ds - dy * dy) * Math.sqrt(inten) * 0.55 * far;
          if (e < 0.004) continue;
          const o = ((lay * NH + y) * NW + mod(c, NW)) * 3; N[o] += e * r; N[o + 1] += e * g; N[o + 2] += e * b;
        }
      }
    }
    this.upload();
  }
  /** lamps throw round pools of lit mist; signs only stain the air right around them */
  private mist(list: readonly ReflectedLight[]): void {
    const A = this.airF, r = this.airRect, mx = 1 / (r.z * AW), mz = 1 / (r.w * AH);
    A.fill(0);
    for (const l of list) {
      const lamp = l.kind === 'lamp' || l.kind === 'flood', sign = l.kind === 'sign' || l.kind === 'screen' || l.kind === 'lantern';
      if (!lamp && !sign) continue;
      const g = lamp ? Math.min(l.intensity, 6) * 0.42 : Math.min(l.intensity, 3) * 0.045, w = lamp ? 1.5 : 3.2;
      const u = (l.x - r.x) / mx - 0.5, v = (l.z - r.y) / mz - 0.5, R = Math.ceil((w * 2.6) / Math.min(mx, mz));
      for (let j = Math.floor(v) - R; j <= v + R; j++) for (let i = Math.floor(u) - R; i <= u + R; i++) {
        if (i < 1 || j < 1 || i >= AW - 1 || j >= AH - 1) continue;
        const dx = ((i - u) * mx) / w, dz = ((j - v) * mz) / w, e = g * Math.exp(-dx * dx - dz * dz); if (e < 0.002) continue;
        const o = (j * AW + i) * 3; A[o] += e * l.color[0]; A[o + 1] += e * l.color[1]; A[o + 2] += e * l.color[2];
      }
    }
  }
  private upload(): void {
    const a = this.pool.image.data as Uint8Array, b = this.neon.image.data as Uint8Array;
    const { poolF: P, neonF: N } = this;
    for (let i = 0; i < PW * PH; i++) { const g = knee(Math.max(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) / 1.5) * 255; for (let k = 0; k < 3; k++) a[i * 4 + k] = (P[i * 3 + k] / 1.5) * g; a[i * 4 + 3] = 255; }
    // stored as a square root: more precision for faint light, the shader squares it
    for (let i = 0; i < NW * NH * 2; i++) { const g = knee(Math.max(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) / 1.6); for (let k = 0; k < 3; k++) b[i * 4 + k] = Math.sqrt((N[i * 3 + k] / 1.6) * g) * 255; b[i * 4 + 3] = 255; }
    const c = this.air.image.data as unknown as Uint16Array, A = this.airF, half = THREE.DataUtils.toHalfFloat;
    for (let i = 0; i < AW * AH * 3; i++) c[Math.floor(i / 3) * 4 + (i % 3)] = A[i] ? half(A[i]) : 0;
    this.pool.needsUpdate = true; this.neon.needsUpdate = true; this.air.needsUpdate = true;
  }
  dispose(): void { this.pool.dispose(); this.neon.dispose(); this.air.dispose(); }
}
