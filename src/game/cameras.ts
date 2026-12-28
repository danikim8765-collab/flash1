import * as THREE from 'three';
import { TAU, clamp, clamp01, damp, lerp, loopDelta, mod, noise2, smoothstep, wrapAngle } from '../core/math';
import { Spring, ease } from '../core/spring';
import type { CameraMode, CarState, Settings } from '../core/types';
import { ShotRig, blankShot, placeShot, readShot, shiftView, type Shot } from '../render/shot';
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
  /** hills: the weight the driver feels (+ pressed down, - floating) with a head that gives way to it, and the slope the chase camera has caught up with */
  private weight = new Spring(0, 11, 0.5); private incline = 0;
  /** short blows on springs of their own, on top of everything else: lens (degrees), sideways and up (metres) */
  private zoom = new Spring(0, 9, 0.62); private sway = new Spring(0, 15, 0.42); private bob = new Spring(0, 15, 0.42); private boosted = false; private gear = 0; private open = false;
  constructor(private track: Track, private settings: () => Settings) {}

  /** side: which way the blow goes, + = to the car's left */
  kick(force: number, side = 0) { this.shake = Math.min(1.6, this.shake + force); this.sway.v += side * Math.min(1, force) * 5; this.bob.v += Math.min(1, force) * 1.6; }
  /** where the lens rests, degrees off its normal: it creeps closer while the lights come on */
  hold = 0;
  /** degrees per second thrown at the lens; the spring brings it back within half a second. + opens it: the world rushes away */
  punch(v: number) { this.zoom.v += v; }
  cycle(): CameraMode {
    const order: CameraMode[] = ['chase', 'far', 'tcam', 'cockpit', 'nose'];
    this.mode = order[(order.indexOf(this.mode) + 1) % order.length] ?? 'chase';
    this.init = false;
    return this.mode;
  }
  /** 0..1: how much of a wall the road ahead is, seen from here. The picture narrows on it, so the hill grows while the car falls toward it, and opens again on the way up */
  private loom(c: CarState): number {
    const t = this.track, i = t.idx(c.s), D = 60 + c.speed * 1.6; let w = 0;
    for (let q = 2; q < 5; q++) { const l = (D * q) / 4; w = Math.max(w, (t.y[t.idx(c.s + l)] - t.y[i]) / l - t.slope[i]); }
    return smoothstep(0.035, 0.115, w) * smoothstep(25, 60, c.speed);
  }
  reset() { this.init = false; this.shake = 0; this.hold = 0; this.zoom.set(0); this.sway.set(0); this.bob.set(0); }

  update(c: CarState, dt: number, src: AnchorSource, lookBack: boolean, narrow = false) {
    const s = this.settings(), cam = this.cam, sp = c.speed, k = s.cameraShake;
    // put back on the track (or any other jump): cut, do not swing round after it
    if (Math.hypot(c.x - this.lx, c.z - this.lz) > sp * dt + 6 || Math.abs(wrapAngle(c.yaw - this.lyaw)) > 0.6) this.init = false;
    this.lx = c.x; this.lz = c.z; this.lyaw = c.yaw;
    this.t += dt;
    this.shake = Math.max(0, this.shake - dt * 3.2 * (0.4 + this.shake));
    const feel = Math.min(1.3, k / 0.6), h2 = Math.min(dt, 0.05);
    if (c.boosting && !this.boosted) this.punch(62); if (c.drsOpen && !this.open) this.punch(34); this.boosted = c.boosting; this.open = c.drsOpen;
    // the pause in the pull while a gear goes in: a hair closer, then away again
    if (c.gear > this.gear && this.gear > 0 && c.throttle > 0.5) { this.punch(-20); this.bob.v += 0.16; } this.gear = c.gear;
    const zoom = this.zoom.step(this.hold, h2) * feel, sway = this.sway.step(0, h2) * feel, bob = this.bob.step(0, h2) * feel;
    const kerb = (c.surf[0] === 1 || c.surf[1] === 1 || c.surf[2] === 1 || c.surf[3] === 1 ? 0.5 : 0) + (c.surf[2] >= 3 && c.surf[2] <= 4 ? 0.9 : 0);
    const buzz = (smoothstep(45, 92, sp) * 0.22 + kerb * smoothstep(5, 40, sp) + this.shake * this.shake * 1.1 + this.shake * 0.7) * k;
    const n1 = noise2(this.t * 23, 1.7), n2 = noise2(this.t * 27, 9.1), n3 = noise2(this.t * 19, 4.4);
    const wide = (narrow ? 6 : 0) + (s.fov - 72), hills = this.track.relief, weight = hills ? this.weight.step(clamp((c.press[0] + c.press[1]) / 2 - 1, -1, 1.1), h2) * Math.min(1.15, 0.55 + 0.45 * feel) : 0, wall = hills && !lookBack ? this.loom(c) : 0;
    if (!this.init) this.incline = Math.tan(c.roadPitch);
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
      // the head sinks into the belts in the dip and comes up over the crest, eyes staying with the road
      if (hills) { cam.position.y -= weight * (this.mode === 'cockpit' ? 0.03 : 0.05); cam.rotateX(-weight * 0.016); }
      if (lookBack) cam.rotateY(Math.PI);
      cam.position.y += n1 * 0.006 * buzz; cam.rotateX(n2 * 0.0045 * buzz - bob * 0.05); cam.rotateY(sway * 0.09); cam.rotateZ(n3 * 0.004 * buzz + sway * 0.05);
      const f = -weight * 3.4 - wall * 7 + (this.mode === 'cockpit' ? 66 : this.mode === 'nose' ? 74 : 68) + wide + 9 * smoothstep(30, 92, sp);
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
      // over hills the picture is late: the wall stands in front of the car first, and at the top there is sky before the road falls away
      this.incline = hills ? damp(this.incline, Math.tan(c.roadPitch), 7.5, dt) : Math.tan(c.roadPitch);
      const rise = this.incline * (lookBack ? -1 : 1);
      this.yoff = damp(this.yoff, c.y, 26, dt);
      P.set(c.x - sy * this.dist + cy * this.side, this.yoff + this.height - weight * 0.34 - rise * this.dist * 0.72, c.z - cy * this.dist - sy * this.side);
      const g = this.track.project(P.x, P.z, c.ti, smp2).y + 0.55;
      if (P.y < g) P.y = g;
      const la = 7.5;
      T.set(c.x + sy * la, this.yoff + 1.12 + rise * la * 0.85, c.z + cy * la);
      P.x += n1 * 0.02 * buzz + cy * sway; P.z -= sy * sway; P.y += n2 * 0.018 * buzz + bob * 0.6; T.y += n3 * 0.028 * buzz; T.x += n2 * 0.02 * buzz;
      cam.position.copy(P);
      UP.set(-cy * Math.sin(this.roll), Math.cos(this.roll), sy * Math.sin(this.roll));
      cam.up.copy(UP); cam.lookAt(T);
      const f = 60 + wide - weight * 5 - wall * 14 + 20 * smoothstep(18, 95, sp) + (c.boosting ? 3 : 0) + (c.drsOpen ? 1.5 : 0) - clamp01(-c.ax / 50) * 4;
      this.fov = this.init ? damp(this.fov, f, f < this.fov ? 4.6 : 3.2, dt) : f;
      cam.near = 0.15;
    }
    this.init = true;
    cam.fov = clamp(this.fov + zoom, 40, 112);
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
  private sees(q: { x: number; y: number; z: number }, p: THREE.Vector3): boolean {
    const t = this.track;
    for (let k = 1; k < 12; k++) {
      const f = k / 12, r = t.project(q.x + (p.x - q.x) * f, q.z + (p.z - q.z) * f, -1, sight, q.y + (p.y - q.y) * f);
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

/**
 * Pre-race fly-by in a single take. It begins on the picture the garage ended with, rises over the grid, dives under the lights,
 * turns round in front of the pole and runs back down the field until it hangs behind the player's car again.
 */
export class IntroCamera {
  readonly cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.15, 9000);
  t = 0;
  readonly length = 8.4;
  /** per key: time, s and d on the track, height, heading (0 = driving direction), pitch, lens, shift x, shift y */
  private k: number[][] = [];
  constructor(private track: Track, private focus: CarState, from: Shot | null) {
    const L = track.length, f = focus, cam = this.cam, here = loopDelta(f.s, 0, L), side = f.d >= 0 ? 1 : -1, edge = track.half(track.idx(f.s)) - 0.5;
    const key = (t: number, s: number, d: number, h: number, yaw: number, pitch: number, fov: number, x = 0, y = 0) => this.k.push([t, s, d, h, yaw, pitch, fov, x, y]);
    // where the last picture was taken from, in track terms
    const pose = (t: number, sh: Shot, turn: number) => {
      placeShot(cam, sh, f.x, f.y, f.z, f.yaw); const q = track.project(cam.position.x, cam.position.z, f.ti, smp); cam.getWorldDirection(T);
      key(t, loopDelta(q.s, 0, L), q.d, cam.position.y - q.y, wrapAngle(Math.atan2(T.x, T.z) - Math.atan2(q.tx, q.tz)) + turn, Math.asin(clamp(T.y, -1, 1)), sh.fov, sh.x, sh.y);
    };
    pose(0, from ?? CHASE, 0);
    key(1.5, here - 9, f.d * 0.4, 7.4, 0, -0.27, 52);
    key(3.05, lerp(here, -8, 0.62), side * 0.6, 5.2, 0, -0.16, 56);
    key(4.1, 12, side * 0.8, 2.7, 0.5 * side, -0.02, 58);
    key(4.85, 22, side * 3.4, 1.8, Math.PI * 0.94 * side, -0.03, 46);
    key(5.45, 13, side * edge, 1.4, (Math.PI + 0.10) * side, -0.02, 46);
    key(6.7, lerp(here, -8, 0.4), side * edge, 1.25, (Math.PI + 0.10) * side, -0.02, 52);
    key(7.6, here - 1.5, f.d + side * Math.min(3.2, edge + 1.2 - Math.abs(f.d)), 1.5, (Math.PI + 1.25) * side, -0.12, 56);
    pose(this.length, CHASE, TAU * side);
    cam.fov = 45;
  }
  update(dt: number): boolean {
    this.t += dt;
    const K = this.k, t = Math.min(this.t, this.length), cam = this.cam; let i = 0; while (i < K.length - 2 && t >= K[i + 1][0]) i++;
    // one smooth curve through all keys: speed carries over at every one of them
    const a = K[i], b = K[i + 1], h = b[0] - a[0], u = (t - a[0]) / h, u2 = u * u, u3 = u2 * u, p = K[i - 1], n = K[i + 2];
    const v = (c: number) => { const m0 = p ? (b[c] - p[c]) / (b[0] - p[0]) : 0, m1 = n ? (n[c] - a[c]) / (n[0] - a[0]) : 0; return (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * m1; };
    const tr = this.track, q = tr.at(mod(v(1), tr.length), v(2), smp), yaw = Math.atan2(q.tx, q.tz) + v(4), pitch = v(5), c = Math.cos(pitch);
    P.set(q.x, q.y + Math.max(0.5, v(3)), q.z); T.set(P.x + Math.sin(yaw) * c, P.y + Math.sin(pitch), P.z + Math.cos(yaw) * c);
    cam.position.copy(P); cam.up.set(0, 1, 0); cam.lookAt(T); cam.fov = v(6); shiftView(cam, v(7), v(8));
    return this.t >= this.length;
  }
}
/** the chase camera of a standing car, as a shot */
const CHASE: Shot = { ...blankShot(), az: Math.PI, el: Math.atan2(2.15 - 1.12, 13.6), r: Math.hypot(13.6, 2.15 - 1.12), fov: 60, ty: 1.12, tz: 7.5 };

/** A camera that walks round one car while it drives: after the flag, behind the results, wherever the car is the subject. */
export class OrbitView {
  readonly cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.15, 6000);
  readonly rig = new ShotRig();
  private yaw = 0; private t = 0; private y = 0; private side = 1; private tmp = blankShot();
  constructor(private track: Track) {}
  /** take over from another camera without moving the picture */
  take(from: THREE.PerspectiveCamera, c: CarState, right = false) {
    this.yaw = c.yaw; this.y = c.y; this.rig.cut(readShot(from, c.x, c.y, c.z, c.yaw, this.tmp));
    // `right`: stand on that side of the car, so that it runs from left to right through the picture; not inside a wall though
    this.side = right ? (this.track.wallR[this.track.idx(c.s)] + c.d > 3.4 ? -1 : 1) : c.d > 0 ? -1 : 1;
  }
  /** stand there at once */
  cut(s: Partial<Shot>, c: CarState) { this.yaw = c.yaw; this.y = c.y; this.side = this.track.wallR[this.track.idx(c.s)] + c.d > this.track.wallL[this.track.idx(c.s)] - c.d ? -1 : 1; const g = { ...blankShot(), ...s }; g.az *= this.side; this.rig.cut(g); }
  jolt = 0;
  /** az is given for the side with more room */
  to(s: Partial<Shot>, w: number) { const g = { ...blankShot(), ...s }; g.az *= this.side; this.rig.to(g, w); }
  update(c: CarState, dt: number) {
    this.t += dt; this.yaw = wrapAngle(this.yaw + wrapAngle(c.yaw - this.yaw) * (1 - Math.exp(-7 * dt))); this.y = damp(this.y, c.y, 20, dt);
    this.rig.step(dt, Math.sin(this.t * 0.21) * 0.34);
    const cam = this.cam, t = this.track, n = this.rig.now, x = n.x, y = n.y; this.jolt *= Math.exp(-dt * 9);
    if (this.jolt > 0.004) { n.x += Math.sin(this.t * 71) * this.jolt * 0.022; n.y += Math.sin(this.t * 97 + 1) * this.jolt * 0.034; }
    placeShot(cam, n, c.x, this.y, c.z, this.yaw); n.x = x; n.y = y;
    // stay inside the walls and above the road; keep the car where it was on the screen
    const q = t.project(cam.position.x, cam.position.z, c.ti, smp), lim = clamp(q.d, -t.wallR[q.i] + 0.9, t.wallL[q.i] - 0.9), low = q.y + 0.45;
    if ((lim !== q.d && !t.inPitLane(q.s, q.d)) || cam.position.y < low) {
      F.set(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(this.rig.now.r).add(cam.position);
      cam.position.x += q.lx * (lim - q.d); cam.position.z += q.lz * (lim - q.d); cam.position.y = Math.max(cam.position.y, low); cam.lookAt(F);
    }
  }
}
const F = new THREE.Vector3();

/** Glides from the last picture to the camera that has taken over, both seen from the moving car. */
export class CamBlend {
  private cam = new THREE.PerspectiveCamera(); private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private fov = 60; private t = 1; private len = 0.3; private yq = new THREE.Quaternion(); private sx = 0; private sy = 0;
  start(from: THREE.PerspectiveCamera, c: CarState, len: number) {
    this.p.copy(from.position).sub(P.set(c.x, c.y, c.z)); this.yq.setFromAxisAngle(Y, -c.yaw); this.p.applyQuaternion(this.yq); this.q.copy(from.quaternion).premultiply(this.yq);
    this.fov = from.fov; this.sx = from.view?.enabled ? from.view.offsetX : 0; this.sy = from.view?.enabled ? from.view.offsetY : 0; this.t = 0; this.len = len;
  }
  get on() { return this.t < this.len; }
  stop() { this.t = this.len; }
  apply(to: THREE.PerspectiveCamera, c: CarState, dt: number): THREE.PerspectiveCamera {
    if (!this.on) return to;
    this.t += dt; const k = ease(this.t / this.len), cam = this.cam; if (k >= 1) return to;
    this.yq.setFromAxisAngle(Y, c.yaw); P.copy(this.p); T.copy(to.position).sub(F.set(c.x, c.y, c.z)).applyQuaternion(Q.copy(this.yq).invert());
    // round the car, not through it
    const a0 = Math.atan2(P.x, P.z), a1 = a0 + wrapAngle(Math.atan2(T.x, T.z) - a0) * k, r = lerp(Math.hypot(P.x, P.z), Math.hypot(T.x, T.z), k);
    cam.position.set(Math.sin(a1) * r, lerp(P.y, T.y, k), Math.cos(a1) * r).applyQuaternion(this.yq).add(F);
    cam.quaternion.copy(this.q).premultiply(this.yq).slerp(to.quaternion, k); cam.fov = lerp(this.fov, to.fov, k); cam.near = Math.min(0.15, to.near); cam.far = to.far; cam.up.copy(to.up);
    shiftView(cam, -2 * this.sx * (1 - k), 2 * this.sy * (1 - k)); return cam;
  }
}
const Y = new THREE.Vector3(0, 1, 0);
