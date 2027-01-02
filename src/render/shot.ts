/**
 * A camera position described from the car: the one language spoken in the garage, on the grid and after the flag.
 * Because both worlds use it, the picture can go from one to the other without the car moving on the screen.
 */
import * as THREE from 'three';
import { clamp, wrapAngle } from '../core/math';
import { Spring } from '../core/spring';

export interface Shot {
  /** where the camera stands: 0 = in front of the nose, + = toward the car's left side, PI = behind */
  az: number;
  /** height of the eye over the target, radians */
  el: number;
  /** metres from the target */
  r: number;
  fov: number;
  /** what it looks at, in car space: x left, y up, z forward */
  tx: number; ty: number; tz: number;
  /** where that point sits on the screen, -1..1, x right, y up */
  x: number; y: number;
}
const KEYS = ['az', 'el', 'r', 'fov', 'tx', 'ty', 'tz', 'x', 'y'] as const;
const F = new THREE.Vector3(), D = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), CENTRE = 0.62;

export const mixShot = (a: Shot, b: Shot, k: number): Shot => {
  const o = {} as Shot; for (const q of KEYS) o[q] = q === 'az' ? a.az + wrapAngle(b.az - a.az) * k : a[q] + (b[q] - a[q]) * k;
  return o;
};

/** the same view as `cam` has now, seen from a car at x, y, z, yaw. Keeps the picture, only the roll is lost */
export function readShot(cam: THREE.PerspectiveCamera, x: number, y: number, z: number, yaw: number, o: Shot): Shot {
  F.set(0, 0, -1).applyQuaternion(cam.quaternion); D.set(x - cam.position.x, y + CENTRE - cam.position.y, z - cam.position.z);
  const t = Math.max(2, D.dot(F)), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const wx = cam.position.x + F.x * t - x, wz = cam.position.z + F.z * t - z;
  o.ty = cam.position.y + F.y * t - y; o.tx = wx * cy - wz * sy; o.tz = wx * sy + wz * cy;
  o.r = t; o.el = Math.asin(clamp(-F.y, -1, 1)); o.az = wrapAngle(Math.atan2(-F.x, -F.z) - yaw); o.fov = cam.fov; const v = cam.view?.enabled ? cam.view : null; o.x = v ? -2 * v.offsetX : 0; o.y = v ? 2 * v.offsetY : 0;
  return o;
}
export const blankShot = (): Shot => ({ az: 0, el: 0, r: 6, fov: 40, tx: 0, ty: CENTRE, tz: 0, x: 0, y: 0 });

/** Springs over a shot. `to` may be called at any moment, also in the middle of a move. */
export class ShotRig {
  readonly now = blankShot();
  readonly goal = blankShot();
  private s = KEYS.map(() => new Spring());
  /** 1/s, how eagerly it follows */
  w = 6.4;
  constructor() { this.s[0].z = 0.94; }
  cut(shot: Shot) { KEYS.forEach((k, i) => { this.goal[k] = this.now[k] = shot[k]; this.s[i].set(shot[k]); }); }
  to(shot: Shot, w = this.w) { this.w = w; for (const k of KEYS) this.goal[k] = shot[k]; }
  /** go on from another picture, as if it had been here all along (a hand has turned the car, turntable.ts) */
  adopt(shot: Shot, spin = 0) { KEYS.forEach((k, i) => { this.now[k] = this.s[i].x = shot[k]; }); this.s[0].v = spin; }
  /** stop going round, here */
  stay() { this.goal.az = this.now.az; this.s[0].v = 0; }
  /** turn at this moment, rad/s */
  get spin() { return this.s[0].v; }
  /** give it a shove: a swing that starts by itself and comes back */
  push(k: keyof Shot, v: number) { this.s[KEYS.indexOf(k)].v += v; }
  step(dt: number, wander = 0) {
    for (let i = 0; i < KEYS.length; i++) {
      const k = KEYS[i], s = this.s[i];
      if (i === 0) { const g = s.x + wrapAngle(this.goal.az + wander - s.x); this.now.az = s.step(g, dt, this.w); }
      else this.now[k] = s.step(this.goal[k], dt, i > 6 ? this.w * 1.15 : this.w);
    }
  }
}

/** puts a camera where the shot says, around a car standing at x, y, z, yaw. Shift moves the picture, not the perspective */
export function placeShot(cam: THREE.PerspectiveCamera, s: Shot, x: number, y: number, z: number, yaw: number) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), a = yaw + s.az, h = Math.cos(s.el) * s.r;
  const tx = x + s.tx * cy + s.tz * sy, ty = y + s.ty, tz = z - s.tx * sy + s.tz * cy;
  cam.position.set(tx + Math.sin(a) * h, ty + Math.sin(s.el) * s.r, tz + Math.cos(a) * h);
  cam.up.copy(UP); cam.lookAt(tx, ty, tz); cam.fov = s.fov; shiftView(cam, s.x, s.y);
}
export function shiftView(cam: THREE.PerspectiveCamera, x: number, y: number) {
  cam.filmOffset = 0; const v = (cam.view ??= { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 });
  v.enabled = true; v.fullWidth = v.fullHeight = v.width = v.height = 1; v.offsetX = -x / 2; v.offsetY = y / 2;
  cam.updateProjectionMatrix();
}
const FLIP = new THREE.Matrix4().makeScale(1, -1, 1);
/** the camera under a polished floor at y = 0: what it sees is the picture in the floor, upside down. Mirroring its own y too keeps the handedness (and the winding of the faces) */
export function mirrorCam(cam: THREE.PerspectiveCamera, out: THREE.PerspectiveCamera) {
  out.matrixAutoUpdate = false; out.matrixWorldAutoUpdate = false; out.matrixWorld.copy(cam.matrixWorld).premultiply(FLIP).multiply(FLIP); out.matrixWorldInverse.copy(out.matrixWorld).invert(); out.projectionMatrix.copy(cam.projectionMatrix);
  // a picture that has been moved up (shiftView) is moved down in the floor; otherwise part of the floor looks past the edge of it
  out.projectionMatrix.elements[9] *= -1;
}
