import type * as THREE from 'three';
import type { CameraMode, CarState } from '../core/types';
import { clamp, damp } from '../core/math';

export interface Listener {
  carId: number;
  mode: CameraMode;
  pos: THREE.Vector3;
  forward: THREE.Vector3;
  /** -1..1 for split screen */
  pan: number;
}

const SOUND = 343;
/** cars hang together: positions of voices are taken at the exhaust, a little above the road */
export interface Heard { dist: number; pan: number; doppler: number; /** 1 = straight behind the car's tail, -1 = in front of its nose */ tail: number }

/** One pair of ears with its own velocity, able to say how any car sounds from there. */
export class Ears {
  vx = 0; vz = 0; x = 0; y = 0; z = 0;
  private lx = 0; private lz = 0; // unit vector to the left
  private car = -2; private fresh = true;
  readonly out: Heard = { dist: 0, pan: 0, doppler: 1, tail: 0 };
  /** true for one update after the camera cut to somewhere else */
  cut = false;
  mode: CameraMode = 'chase';

  update(l: Listener, own: CarState | undefined, dt: number) {
    const p = l.pos, f = l.forward, h = Math.hypot(f.x, f.z) || 1;
    const dx = p.x - this.x, dz = p.z - this.z, step = Math.hypot(dx, dz);
    this.cut = this.fresh || this.car !== l.carId || this.mode !== l.mode || step > 12 + 130 * Math.max(dt, 0.016);
    this.fresh = false; this.car = l.carId; this.mode = l.mode;
    this.x = p.x; this.y = p.y; this.z = p.z;
    this.lx = f.z / h; this.lz = -f.x / h;
    if (l.mode !== 'tv' && own) {
      // riding along: the car's own velocity is far smoother than differentiating a shaking camera
      const s = Math.sin(own.yaw), c = Math.cos(own.yaw);
      this.vx = own.u * s + own.v * c; this.vz = own.u * c - own.v * s;
    } else if (this.cut) { this.vx = this.vz = 0; }
    else if (dt > 0.001) {
      this.vx = damp(this.vx, clamp(dx / dt, -90, 90), 6, dt); this.vz = damp(this.vz, clamp(dz / dt, -90, 90), 6, dt);
    }
  }
  /** result object is reused */
  hear(c: CarState): Heard {
    const o = this.out, s = Math.sin(c.yaw), k = Math.cos(c.yaw);
    const dx = c.x - s * 1.6 - this.x, dy = c.y + 0.5 - this.y, dz = c.z - k * 1.6 - this.z;
    const d = Math.max(0.5, Math.hypot(dx, dy, dz)), nx = dx / d, nz = dz / d;
    const vx = c.u * s + c.v * k, vz = c.u * k - c.v * s;
    const away = vx * nx + vz * nz, toward = this.vx * nx + this.vz * nz;
    o.dist = d;
    o.doppler = clamp((SOUND + toward) / (SOUND + away), 0.55, 1.8);
    o.pan = clamp(-(dx * this.lx + dz * this.lz) / d, -1, 1) * Math.min(1, d / 5);
    o.tail = nx * s + nz * k;
    return o;
  }
}

/** loudness against distance: full up to ~5 m, then falling a bit slower than free field so that rivals stay readable */
export const falloff = (d: number) => (d < 5 ? 1 : Math.pow(5 / d, 0.92));
/** air swallows treble with distance */
export const airCut = (d: number) => 900 + 15000 * Math.exp(-d / 95);
