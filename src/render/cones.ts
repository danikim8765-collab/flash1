/** The cones of the practice ground: they stand until a car takes them along, tumble, lie for a while and are put back where they were. */
import * as THREE from 'three';
import type { CarState } from '../core/types';
import type { RaceSession } from '../sim/session';
import { CAR } from '../sim/spec';
import { yardCones } from '../track/yard';

interface Cone { x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; q: THREE.Quaternion; ax: number; az: number; w: number; t: number; state: 0 | 1 | 2 | 3 }
const H = 0.88, R = 0.3, BACK = 6;
const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Quaternion(), A = new THREE.Vector3(), LIE = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

function geometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], o = new THREE.Color('#ff4a12'), w = new THREE.Color('#f4f2ec'), k = new THREE.Color('#1b1d20');
  // rings from the foot to the tip, doubled where the colour changes
  const rings: [number, number, THREE.Color][] = [[0.045, 0.285, o], [0.3, 0.205, o], [0.3, 0.205, w], [0.5, 0.142, w], [0.5, 0.142, o], [0.68, 0.085, o], [0.68, 0.085, w], [0.76, 0.06, w], [0.76, 0.06, o], [H, 0.028, o]], N = 12;
  for (const [y, r, c] of rings) for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; pos.push(Math.sin(a) * r, y, Math.cos(a) * r); col.push(c.r, c.g, c.b); }
  for (let q = 0; q + 1 < rings.length; q++) { if (rings[q][0] === rings[q + 1][0]) continue; for (let i = 0; i < N; i++) { const a = q * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
  const tip = pos.length / 3; pos.push(0, H, 0); col.push(o.r, o.g, o.b); for (let i = 0; i < N; i++) idx.push(tip - N - 1 + i, tip - N + i, tip);
  // square foot
  const f = 0.31, y1 = 0.05, box = (a: number[][]) => { const b = pos.length / 3; for (const p of a) { pos.push(p[0], p[1], p[2]); col.push(k.r, k.g, k.b); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  box([[-f, y1, f], [f, y1, f], [f, y1, -f], [-f, y1, -f]]); box([[-f, 0, -f], [f, 0, -f], [f, 0, f], [-f, 0, f]]);
  box([[-f, 0, f], [f, 0, f], [f, y1, f], [-f, y1, f]]); box([[f, 0, -f], [-f, 0, -f], [-f, y1, -f], [f, y1, -f]]); box([[f, 0, f], [f, 0, -f], [f, y1, -f], [f, y1, f]]); box([[-f, 0, -f], [-f, 0, f], [-f, y1, f], [-f, y1, -f]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export class Cones {
  readonly mesh: THREE.InstancedMesh; private all: Cone[];
  constructor(scene: THREE.Scene, private session: RaceSession, shadows: boolean) {
    this.all = yardCones(session.track).map((p) => ({ x: p.x, y: p.y, z: p.z, px: p.x, py: p.y, pz: p.z, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), ax: 0, az: 0, w: 0, t: 0, state: 0 }));
    this.mesh = new THREE.InstancedMesh(geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), this.all.length); this.mesh.name = 'cones';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.castShadow = shadows; this.mesh.receiveShadow = shadows; this.mesh.frustumCulled = false; this.all.forEach((_, i) => this.put(i, 1)); scene.add(this.mesh);
  }
  private put(i: number, size: number) { const c = this.all[i]; this.mesh.setMatrixAt(i, M.compose(P.set(c.px, c.py, c.pz), c.q, S.setScalar(size))); this.mesh.instanceMatrix.needsUpdate = true; }
  update(dt: number) {
    const cars = this.session.cars;
    for (let i = 0; i < this.all.length; i++) {
      const c = this.all[i];
      if (c.state < 2) for (const k of cars) if (k.speed > 0.4) this.touch(c, k);
      if (c.state === 0) continue;
      c.t += dt;
      if (c.state === 1) { this.fly(c, dt); this.put(i, 1); if (c.t > 1.2 && Math.abs(c.vx) + Math.abs(c.vz) < 0.15 && c.py <= c.y + 0.31) { c.state = 2; c.t = 0; } }
      else if (c.state === 2) {
        // back to its place when nobody is about to run into it
        if (c.t < BACK || cars.some((k) => (k.x - c.x) ** 2 + (k.z - c.z) ** 2 < 900)) continue;
        c.state = 3; c.t = 0; c.px = c.x; c.py = c.y; c.pz = c.z; c.q.identity(); c.vx = c.vy = c.vz = c.w = 0;
      } else { const f = Math.min(1, c.t / 0.35); this.put(i, 1 - (1 - f) ** 3 + 0.12 * Math.sin(f * Math.PI)); if (f === 1) { c.state = 0; this.put(i, 1); } }
    }
  }
  private touch(c: Cone, k: CarState) {
    const dx = c.px - k.x, dz = c.pz - k.z; if (dx * dx + dz * dz > 16 || c.py > c.y + 0.7) return;
    const sn = Math.sin(k.yaw), cs = Math.cos(k.yaw), f = dx * sn + dz * cs, l = dx * cs - dz * sn;
    if (f > CAR.noseX + R || f < -CAR.tailX - R || Math.abs(l) > CAR.halfWidth + R) return;
    const vx = k.u * sn + k.v * cs, vz = k.u * cs - k.v * sn, rel = Math.hypot(vx - c.vx, vz - c.vz); if (rel < 0.5) return;
    // thrown ahead of the nose and out to the side it was caught on
    const out = Math.sign(l || 1) * (0.1 + 0.22 * Math.random()) * rel, push = 1.02 + 0.16 * Math.random();
    c.vx = vx * push + cs * out; c.vz = vz * push - sn * out; c.vy = Math.min(6.5, 1 + rel * (0.05 + 0.07 * Math.random()));
    const s = Math.hypot(c.vx, c.vz) || 1; c.ax = c.vz / s; c.az = -c.vx / s; c.w = Math.min(22, rel * 0.6); c.state = 1; c.t = 0;
    this.session.events.emit('cone', { x: c.px, y: c.py, z: c.pz, car: k.id, speed: rel });
  }
  private fly(c: Cone, dt: number) {
    c.vy -= 9.8 * dt; c.px += c.vx * dt; c.py += c.vy * dt; c.pz += c.vz * dt;
    LIE.set(0, 1, 0).applyQuaternion(c.q); const low = c.y + R * 0.92 * (1 - Math.max(0, LIE.y));
    if (c.py <= low) {
      c.py = low; if (c.vy < -1.4) { c.vy *= -0.32; c.w *= 0.72; } else c.vy = 0;
      const drag = Math.exp(-(c.vy ? 1.2 : 2.6) * dt); c.vx *= drag; c.vz *= drag;
      const roll = Math.hypot(c.vx, c.vz) / R; c.w += (Math.min(c.w, roll) - c.w) * Math.min(1, 6 * dt); if (c.vy === 0 && roll < 1) c.w *= Math.exp(-8 * dt);
      // it comes to rest on its side
      if (c.vy === 0 && Math.abs(LIE.y) > 0.12 && roll < 3) { A.crossVectors(LIE, UP); if (A.lengthSq() < 1e-4) A.set(c.ax, 0, c.az); A.normalize(); D.setFromAxisAngle(A, -Math.sign(LIE.y) * Math.min(Math.abs(Math.asin(Math.min(1, Math.abs(LIE.y)))), 4 * dt)); c.q.premultiply(D); }
    }
    if (c.w > 0.05) c.q.premultiply(D.setFromAxisAngle(A.set(c.ax, 0, c.az), c.w * dt)).normalize();
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
