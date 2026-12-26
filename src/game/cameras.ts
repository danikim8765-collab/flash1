import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, loopDelta, mod, noise2, smoothstep, wrapAngle } from '../core/math';
import type { CameraMode, CarState, Settings } from '../core/types';
import { blankSample, type Track } from '../track/track';

export interface AnchorSource { anchor(id: number, which: 'eye' | 'tcam' | 'nose', p: THREE.Vector3, q: THREE.Quaternion): void }

const P = new THREE.Vector3(), T = new THREE.Vector3(), UP = new THREE.Vector3(), Q = new THREE.Quaternion(), FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const smp = blankSample(), smp2 = blankSample(), sight = blankSample();

/** One player's camera: chase and onboard views with springs, speed-dependent lens and restrained shake. */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(65, 16 / 9, 0.12, 6000);
  mode: CameraMode = 'chase';
  private lx = 0; private lz = 0; private lyaw = 0;
  private yaw = 0; private yawV = 0; private dist = 6; private height = 2; private side = 0; private roll = 0; private fov = 65; private yoff = 0;
  private shake = 0; private t = 0; private init = false; private look = 0;
  constructor(private track: Track, private settings: () => Settings) {}

  kick(force: number) { this.shake = Math.min(1.6, this.shake + force); }
  cycle(): CameraMode {
    const order: CameraMode[] = ['chase', 'far', 'tcam', 'cockpit', 'nose'];
    this.mode = order[(order.indexOf(this.mode) + 1) % order.length] ?? 'chase';
    this.init = false;
    return this.mode;
  }
  reset() { this.init = false; this.shake = 0; }

  update(c: CarState, dt: number, src: AnchorSource, lookBack: boolean, narrow = false) {
    const s = this.settings(), cam = this.cam, sp = c.speed, k = s.cameraShake;
    // put back on the track (or any other jump): cut, do not swing round after it
    if (Math.hypot(c.x - this.lx, c.z - this.lz) > sp * dt + 6 || Math.abs(wrapAngle(c.yaw - this.lyaw)) > 0.6) this.init = false;
    this.lx = c.x; this.lz = c.z; this.lyaw = c.yaw;
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt * 3.2 * (0.4 + this.shake));
    const kerb = (c.surf[0] === 1 || c.surf[1] === 1 || c.surf[2] === 1 || c.surf[3] === 1 ? 0.5 : 0) + (c.surf[2] >= 3 && c.surf[2] <= 4 ? 0.9 : 0);
    const buzz = (smoothstep(45, 92, sp) * 0.22 + kerb * smoothstep(5, 40, sp) + this.shake * 1.4) * k;
    const n1 = noise2(this.t * 23, 1.7), n2 = noise2(this.t * 27, 9.1), n3 = noise2(this.t * 19, 4.4);
    const wide = (narrow ? 6 : 0) + (s.fov - 72);
    const onboard = this.mode === 'tcam' || this.mode === 'cockpit' || this.mode === 'nose';
    if (onboard) {
      src.anchor(c.id, this.mode === 'tcam' ? 'tcam' : this.mode === 'nose' ? 'nose' : 'eye', P, Q);
      cam.position.copy(P);
      cam.quaternion.copy(Q).multiply(FLIP); // anchors look along +Z, cameras along -Z
      if (this.mode === 'cockpit' && !lookBack) {
        // the driver looks into the corner
        const ahead = this.track.at(c.s + 12 + sp * 0.35, this.track.line[c.ti], smp);
        const want = clamp(wrapAngle(Math.atan2(ahead.x - c.x, ahead.z - c.z) - c.yaw), -0.32, 0.32) * 0.55;
        this.look = damp(this.look, want, 4, dt);
        cam.rotateY(this.look);
      }
      if (lookBack) cam.rotateY(Math.PI);
      cam.position.y += n1 * 0.006 * buzz; cam.rotateX(n2 * 0.0045 * buzz); cam.rotateZ(n3 * 0.004 * buzz);
      const f = (this.mode === 'cockpit' ? 66 : this.mode === 'nose' ? 74 : 68) + wide + 9 * smoothstep(30, 92, sp);
      this.fov = this.init ? damp(this.fov, f, 4, dt) : f;
      cam.near = 0.05;
    } else {
      const far = this.mode === 'far';
      // follow where the car is going more than where it points: slides stay visible, the horizon stays calm
      const vel = sp > 6 ? c.yaw + Math.atan2(c.v, Math.max(c.u, 3)) * 0.65 : c.yaw;
      const wantYaw = vel;
      if (!this.init) { this.yaw = wantYaw; this.yawV = c.r; this.dist = far ? 8.4 : 6.1; this.height = far ? 3.1 : 2.15; this.side = 0; this.roll = 0; this.yoff = c.y; }
      // a spring, not a leash: the car turns first and shows it, then the world swings round without a jerk
      const w = lerp(6.5, 8.5, smoothstep(5, 60, sp)), steps = Math.max(1, Math.ceil(dt * 120)), h = Math.min(dt, 0.1) / steps;
      for (let i = 0; i < steps; i++) { this.yawV += (w * w * wrapAngle(wantYaw - this.yaw) - 2 * w * (this.yawV - 0.55 * clamp(c.r, -1.5, 1.5))) * h; this.yaw = wrapAngle(this.yaw + this.yawV * h); }
      const pull = clamp(c.ax * 0.014, -0.75, 0.32) + (c.boosting ? 0.22 : 0) + smoothstep(20, 90, sp) * 0.35;
      this.dist = damp(this.dist, (far ? 8.4 : 5.75) + pull, 5.5, dt);
      this.height = damp(this.height, (far ? 3.1 : 2.15) - smoothstep(30, 90, sp) * 0.32, 3, dt);
      this.side = damp(this.side, clamp(-c.ay * 0.0085, -0.4, 0.4), 4, dt);
      this.roll = damp(this.roll, clamp(c.ay * 0.00075, -0.034, 0.034) + c.roadRoll * -0.55, 5, dt);
      const y = lookBack ? this.yaw + Math.PI : this.yaw, sy = Math.sin(y), cy = Math.cos(y);
      const rise = Math.tan(c.roadPitch) * (lookBack ? -1 : 1);
      this.yoff = damp(this.yoff, c.y, 26, dt);
      P.set(c.x - sy * this.dist + cy * this.side, this.yoff + this.height - rise * this.dist * 0.72, c.z - cy * this.dist - sy * this.side);
      const g = this.track.project(P.x, P.z, c.ti, smp2).y + 0.55;
      if (P.y < g) P.y = g;
      const la = 7.5;
      T.set(c.x + sy * la, this.yoff + 1.12 + rise * la * 0.85, c.z + cy * la);
      P.x += n1 * 0.02 * buzz; P.y += n2 * 0.018 * buzz; T.y += n3 * 0.028 * buzz; T.x += n2 * 0.02 * buzz;
      cam.position.copy(P);
      UP.set(-cy * Math.sin(this.roll), Math.cos(this.roll), sy * Math.sin(this.roll));
      cam.up.copy(UP); cam.lookAt(T);
      const f = 60 + wide + 20 * smoothstep(18, 95, sp) + (c.boosting ? 3 : 0) + (c.drsOpen ? 1.5 : 0) - clamp01(-c.ax / 50) * 4;
      this.fov = this.init ? damp(this.fov, f, 3.2, dt) : f;
      cam.near = 0.15;
    }
    this.init = true;
    cam.fov = clamp(this.fov, 40, 108);
    cam.updateProjectionMatrix();
  }
}

/** Trackside broadcast cameras: long-lens pans, a crane at the first corner, a helicopter. */
export class TvDirector {
  readonly cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.3, 8000);
  private spots: { s: number; x: number; y: number; z: number; kind: number }[] = [];
  private cur = -1; private hold = 0; private aim = new THREE.Vector3(); private zoom = 30; private t = 0;
  style: 'auto' | 'heli' | 'onboard' = 'auto';
  /** where the car sits across the frame: -1 left edge, 0 centre, 1 right edge (results pages cover one side) */
  shift = 0;
  constructor(private track: Track) {
    const L = track.length;
    // before every corner on the outside, plus fill-ins on long straights
    const marks: { s: number; side: number; kind: number }[] = [];
    for (const c of track.corners) marks.push({ s: mod(c.apex + 18, L), side: -c.dir, kind: c.radius < 60 ? 1 : 0 });
    marks.sort((a, b) => a.s - b.s);
    const all: typeof marks = [];
    marks.forEach((m, i) => {
      const nx = marks[(i + 1) % marks.length], gap = mod(nx.s - m.s, L) || L;
      if (all.length && mod(m.s - all[all.length - 1].s, L) < 90) return;
      all.push(m);
      for (let q = 1; q * 260 < gap - 130; q++) all.push({ s: mod(m.s + q * 260, L), side: q % 2 ? 1 : -1, kind: q % 2 ? 0 : 2 });
    });
    for (const m of all) {
      const i = track.idx(m.s), inPit = track.inPitRange(m.s, track.pit.s0 - 30, track.pit.s3 + 30);
      const side = inPit ? -track.pit.side : m.side;
      const wall = side > 0 ? track.wallL[i] : track.wallR[i], d = side * (wall - 0.9);
      const p = track.at(m.s, d, smp);
      this.spots.push({ s: m.s, x: p.x, y: p.y + (m.kind === 1 ? 6.2 : m.kind === 2 ? 1.1 : 3.1), z: p.z, kind: m.kind });
    }
  }
  cut() { this.cur = -1; this.blind = 0; }
  private look = 0; private blind = 0;
  /** is the line of sight inside the walls? Everything that can block a view (trees, houses, stands) stands behind them. */
  private sees(q: { x: number; z: number }, p: THREE.Vector3): boolean {
    const t = this.track;
    for (let k = 1; k < 12; k++) {
      const f = k / 12, r = t.project(q.x + (p.x - q.x) * f, q.z + (p.z - q.z) * f, -1, sight);
      if ((r.d > t.wallL[r.i] + 0.8 || r.d < -t.wallR[r.i] - 0.8) && !t.inPitLane(r.s, r.d)) return false;
    }
    return true;
  }
  update(c: CarState, dt: number) {
    const cam = this.cam, L = this.track.length;
    this.t += dt; this.hold += dt;
    const lead = 0.12;
    P.set(c.x + Math.sin(c.yaw) * c.u * lead, c.y + 0.6, c.z + Math.cos(c.yaw) * c.u * lead);
    if (this.style === 'heli') {
      const a = c.yaw + 2.5 + Math.sin(this.t * 0.12) * 0.5;
      cam.position.set(c.x + Math.sin(a) * 34, c.y + 22, c.z + Math.cos(a) * 34);
      if (this.cur !== -2) { this.aim.copy(P); this.cur = -2; }
      this.aim.lerp(P, 1 - Math.exp(-6 * dt)); cam.up.set(0, 1, 0); cam.lookAt(this.aim); cam.fov = 34; this.project(); return;
    }
    // pick the camera the car is approaching or has just passed, among those that really see it
    this.look -= dt;
    if (this.cur === -1 || this.look <= 0) {
      this.look = 0.2;
      const lost = this.cur >= 0 && !this.sees(this.spots[this.cur], P);
      this.blind = lost ? this.blind + 0.2 : 0;
      let best = -3, bd = 260;
      this.spots.forEach((q, i) => { const g = loopDelta(q.s, c.s, L), w = g >= 0 ? g : -g * 2.1 + 10; if (w < bd && this.sees(q, P)) { bd = w; best = i; } });
      // hold a shot for a moment, unless something stands in the way; -3 = a camera car running ahead of the action
      if (this.cur === -1 || (best !== this.cur && (this.hold > (this.cur === -3 ? 2 : 1.1) || this.blind > 0.3))) { this.cur = best; this.hold = 0; this.blind = 0; this.aim.copy(P); this.zoom = 0; }
    }
    if (this.cur === -3) {
      const q = this.track.at(mod(c.s + 15 + c.u * 0.05, L), clamp(c.d * 0.5, -4, 4), smp);
      cam.position.set(q.x, q.y + 1.9, q.z);
    } else { const sp = this.spots[this.cur]; cam.position.set(sp.x, sp.y, sp.z); }
    this.aim.lerp(P, 1 - Math.exp(-14 * dt));
    const dist = cam.position.distanceTo(this.aim);
    const want = clamp((2 * Math.atan(6.2 / Math.max(6, dist)) * 180) / Math.PI, 7, 62);
    this.zoom = this.zoom ? damp(this.zoom, want, 3.5, dt) : want;
    cam.fov = this.zoom + noise2(this.t * 1.3, 2) * 0.25;
    cam.up.set(0, 1, 0); cam.lookAt(this.aim);
    cam.rotateX(noise2(this.t * 2.1, 5) * 0.0016); cam.rotateY(noise2(this.t * 1.9, 8) * 0.0016);
    this.project();
  }
  private project() {
    const cam = this.cam;
    cam.filmOffset = -this.shift * Math.tan((cam.fov * Math.PI) / 360) * cam.aspect * cam.getFilmWidth();
    cam.updateProjectionMatrix();
  }
}

/** Pre-race fly-by: helicopter over the circuit, a low run down the grid, then settle behind the player. */
export class IntroCamera {
  readonly cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.3, 9000);
  t = 0;
  readonly length = 13.5;
  constructor(private track: Track, private focus: CarState) {}
  update(dt: number): boolean {
    this.t += dt;
    const t = this.t, tr = this.track, cam = this.cam, L = tr.length;
    cam.up.set(0, 1, 0);
    if (t < 4.6) {
      // sweep over a signature corner
      const k = t / 4.6, c = tr.corners[Math.floor(tr.corners.length * 0.35)] ?? { apex: L * 0.4, dir: 1 };
      const a = tr.at(c.apex - 260 + k * 190, 0, smp), side = (c as any).dir * 46;
      P.set(a.x + a.lx * side, a.y + 44 - k * 15, a.z + a.lz * side);
      const b = tr.at(c.apex - 60 + k * 190, 0, smp2);
      T.set(b.x, b.y, b.z); cam.fov = 52;
    } else if (t < 8.6) {
      // crane along the start straight
      const k = (t - 4.6) / 4, e = k * k * (3 - 2 * k);
      const a = tr.at(60 - e * 30, -tr.pit.side * (tr.def.halfWidth + 1.2), smp);
      P.set(a.x, a.y + 9.5 - e * 7.4, a.z);
      const b = tr.at(-26 - e * 46, 0, smp2);
      T.set(b.x, b.y + 0.7, b.z); cam.fov = 46 - e * 8;
    } else {
      // low glide past the grid to the player's car
      const k = clamp01((t - 8.6) / (this.length - 8.6)), e = k * k * (3 - 2 * k), f = this.focus;
      const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw), a = 0.55 - e * 0.62 + Math.PI * (1 - e) * 0.92, r = lerp(7.2, 6.1, e);
      const an = Math.atan2(sy, cy) + Math.PI + a;
      P.set(f.x + Math.sin(an) * r, f.y + lerp(0.75, 2.15, e), f.z + Math.cos(an) * r);
      T.set(f.x + sy * lerp(0.4, 7.5, e), f.y + lerp(0.5, 1.12, e), f.z + cy * lerp(0.4, 7.5, e)); cam.fov = lerp(38, 60, e);
    }
    cam.position.copy(P); cam.lookAt(T); cam.updateProjectionMatrix();
    return t >= this.length;
  }
}
