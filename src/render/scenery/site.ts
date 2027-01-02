import { clamp, mod, Rng } from '../../core/math';
import { CAPE } from '../../track/cape';
import { blankSample, type Track, type TrackSample } from '../../track/track';

const CELL = 3;
export const enum Occ { Road = 1, Verge = 2, Built = 4, Clear = 8 }

/** Where things may stand: an occupancy raster of the corridor plus everything already placed. */
export class Site {
  readonly rng: Rng;
  readonly x0: number; readonly z0: number; readonly w: number; readonly h: number;
  private readonly occ: Uint8Array;
  private readonly smp: TrackSample = blankSample();
  constructor(readonly track: Track, seed: number, readonly terrainHeight?: (x: number, z: number) => number, private readonly surface?: (x: number, z: number) => number) {
    this.rng = new Rng(seed);
    const b = track.bounds, pad = 455, north = track.def.terrain.cape ? CAPE.beyond - 5 : pad;
    this.x0 = b.minX - pad; this.z0 = b.minZ - north;
    this.w = Math.ceil((b.maxX - b.minX + pad * 2) / CELL); this.h = Math.ceil((b.maxZ - b.minZ + pad + north) / CELL);
    this.occ = new Uint8Array(this.w * this.h);
    // canals and the paving along them
    const half = (track.def.water?.half ?? 0) + 13;
    for (const l of track.canals) for (let i = 0; i + 1 < l.length; i++) for (let q = 0; q < 1; q += 0.25) {
      const cx = l[i][0] + (l[i + 1][0] - l[i][0]) * q, cz = l[i][1] + (l[i + 1][1] - l[i][1]) * q;
      for (let a = -half; a <= half; a += 2) for (let b = -half; b <= half; b += 2) if (a * a + b * b < half * half) { const k = this.cell(cx + a, cz + b); if (k >= 0) this.occ[k] |= Occ.Built; }
    }
    // corridor + 2.6 m behind the barrier
    for (let i = 0; i < track.n; i++) {
      const a = -track.wallR[i], c = track.wallL[i];
      for (let d = a - 2.6; d <= c + 2.6; d += 1.6) {
        const k = this.cell(track.x[i] + track.lx[i] * d, track.z[i] + track.lz[i] * d);
        if (k >= 0) this.occ[k] |= d > a && d < c ? Occ.Road : Occ.Verge;
      }
    }
  }
  private cell(x: number, z: number) {
    const ix = Math.floor((x - this.x0) / CELL), iz = Math.floor((z - this.z0) / CELL);
    return ix < 0 || iz < 0 || ix >= this.w || iz >= this.h ? -1 : iz * this.w + ix;
  }
  ground(x: number, z: number) { return this.track.groundHeight(x, z); }
  /** the ground as it is drawn, which cuts corners and keeps level behind the barrier: for whoever stands on it and is seen to */
  drawn(x: number, z: number) { return this.surface?.(x, z) ?? this.ground(x, z); }
  /** lowest / highest ground under an oriented rectangle */
  footing(x: number, z: number, yaw: number, hw: number, hd: number): [number, number] {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let lo = 1e9, hi = -1e9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const q = this.ground(x + c * hw * i + s * hd * j, z - s * hw * i + c * hd * j);
      lo = Math.min(lo, q); hi = Math.max(hi, q);
    }
    return [lo, hi];
  }
  /** oriented box: half width along local X, half depth along local Z */
  freeBox(x: number, z: number, yaw: number, hw: number, hd: number, mask: number = Occ.Road | Occ.Verge | Occ.Built): boolean {
    const c = Math.cos(yaw), s = Math.sin(yaw), nx = Math.ceil((hw * 2) / CELL), nz = Math.ceil((hd * 2) / CELL);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const a = -hw + (2 * hw * i) / nx, b = -hd + (2 * hd * j) / nz;
      const k = this.cell(x + c * a + s * b, z - s * a + c * b);
      if (k < 0 || this.occ[k] & mask) return false;
    }
    return true;
  }
  claimBox(x: number, z: number, yaw: number, hw: number, hd: number, bit: number = Occ.Built) {
    const c = Math.cos(yaw), s = Math.sin(yaw), st = CELL * 0.6, nx = Math.max(1, Math.ceil((hw * 2) / st)), nz = Math.max(1, Math.ceil((hd * 2) / st));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const a = -hw + (2 * hw * i) / nx, b = -hd + (2 * hd * j) / nz, k = this.cell(x + c * a + s * b, z - s * a + c * b);
      if (k >= 0) this.occ[k] |= bit;
    }
  }
  free(x: number, z: number, r: number, mask: number = Occ.Road | Occ.Verge | Occ.Built): boolean {
    if (r <= CELL * 0.5) { const k = this.cell(x, z); return k >= 0 && !(this.occ[k] & mask); }
    const n = Math.ceil(r / CELL);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      if (i * i + j * j > (n + 0.4) * (n + 0.4)) continue;
      const k = this.cell(x + i * CELL, z + j * CELL);
      if (k < 0 || this.occ[k] & mask) return false;
    }
    return true;
  }
  claim(x: number, z: number, r: number, bit: number = Occ.Built) {
    const n = Math.floor(r / CELL);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const k = this.cell(x + i * CELL, z + j * CELL); if (k >= 0) this.occ[k] |= bit; }
  }
  /** metres behind the barrier (negative = inside the corridor) */
  behind(x: number, z: number): number {
    const p = this.track.project(x, z, -1, this.smp), t = this.track;
    return Math.abs(p.d) - (p.d > 0 ? t.wallL[p.i] : t.wallR[p.i]);
  }
  /** barrier distance on a side at s */
  wall(s: number, side: number) { const i = this.track.idx(s); return side > 0 ? this.track.wallL[i] : this.track.wallR[i]; }
  /** walk both sides of the lap */
  along(step: number, fn: (s: number, side: 1 | -1) => void, from = 0, to = this.track.length) {
    for (let s = from; s < to - step * 0.3; s += step) { fn(mod(s, this.track.length), 1); fn(mod(s, this.track.length), -1); }
  }
  /** is s in the zone where the pit lane replaces the barrier on this side */
  pitSide(s: number, side: number, pad = 0) { const p = this.track.pit; return side === p.side && this.track.inPitRange(s, p.s0 - pad, p.s3 + pad); }
  heading(p: TrackSample) { return Math.atan2(p.tx, p.tz); }
  clampX(x: number) { return clamp(x, this.x0 + 4, this.x0 + this.w * CELL - 4); }
}
