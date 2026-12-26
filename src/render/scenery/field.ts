import * as THREE from 'three';

const MOVE = 5, MARGIN = 0.25; // metres / radians the camera may drift before a list is rebuilt
interface Slot { im: THREE.InstancedMesh; cap: number; all: number; near: number; x: number; z: number; fx: number; fz: number; k: number; n: number; far: number; rm: { start: number; count: number }; rc: { start: number; count: number } }

/**
 * Thousands of copies of one plant of which only the few around the camera are drawn as geometry: a compact instance list per view,
 * refreshed when that view has moved a few metres. One draw call per kind and view, nothing behind the camera, and the shadow
 * pass gets only the plants close enough to throw a shadow into it.
 */
export class Field {
  /** how many of the copies take part (they are in random order, so a prefix is an even thinning) */
  n: number;
  far: number;
  shadowR = 80;
  readonly slots: Slot[] = [];
  private px: Float32Array; private pz: Float32Array;
  constructor(private geo: THREE.BufferGeometry, private mat: THREE.Material, private m: Float32Array, private c: Float32Array, far: number, private cast: boolean, readonly name: string) {
    this.n = m.length / 16; this.far = far; this.px = new Float32Array(this.n); this.pz = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.px[i] = m[i * 16 + 12]; this.pz[i] = m[i * 16 + 14]; }
  }
  private make(cap: number): Slot {
    const im = new THREE.InstancedMesh(this.geo, this.mat, 0);
    im.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    im.frustumCulled = false; im.matrixAutoUpdate = false; im.castShadow = this.cast; im.receiveShadow = false; im.name = this.name; im.visible = false;
    const s: Slot = { im, cap, all: 0, near: 0, x: 1e9, z: 1e9, fx: 0, fz: 0, k: 0, n: 0, far: 0, rm: { start: 0, count: 0 }, rc: { start: 0, count: 0 } };
    im.onBeforeShadow = () => { im.count = s.near; }; im.onAfterShadow = () => { im.count = s.all; };
    return s;
  }
  /** view = index of the camera; host receives the mesh the first time a view is seen */
  update(view: number, host: THREE.Object3D, x: number, z: number, fx: number, fz: number, tanH: number) {
    for (let i = 0; i < this.slots.length; i++) if (i !== view) this.slots[i].im.visible = false;
    let s = this.slots[view];
    if (!s) { while (this.slots.length <= view) { const q = this.make(Math.min(64, this.m.length / 16)); this.slots.push(q); host.add(q.im); } s = this.slots[view]; }
    const mx = x - s.x, mz = z - s.z;
    if (mx * mx + mz * mz > MOVE * MOVE || fx * s.fx + fz * s.fz < 0.985 || Math.abs(tanH - s.k) > 0.05 * s.k || s.n !== this.n || s.far !== this.far) this.fill(s, x, z, fx, fz, tanH);
    s.im.visible = s.all > 0;
  }
  private fill(s: Slot, x: number, z: number, fx: number, fz: number, tanH: number) {
    s.x = x; s.z = z; s.fx = fx; s.fz = fz; s.k = tanH; s.n = this.n; s.far = this.far;
    const R = this.far + MOVE, R2 = R * R, near = Math.min(R, this.cast ? 48 : 14), N2 = near * near, S = Math.min(R, this.shadowR), S2 = S * S, cos = Math.cos(Math.min(3.1, Math.atan(tanH) + MARGIN)), { px, pz, n } = this;
    // shadow throwers first, then the rest
    for (let again = true; again;) {
      again = false; let k = 0; s.near = 0;
      const A = s.im.instanceMatrix.array as Float32Array, C = s.im.instanceColor!.array as Float32Array;
      for (let pass = this.cast ? 0 : 1; pass < 2 && !again; pass++) {
        for (let i = 0; i < n; i++) {
          const dx = px[i] - x, dz = pz[i] - z, d2 = dx * dx + dz * dz; if (d2 > R2) continue;
          if (this.cast && (d2 < S2) !== (pass === 0)) continue;
          if (d2 > N2 && dx * fx + dz * fz < cos * Math.sqrt(d2)) continue;
          if (k === s.cap) { again = true; break; }
          for (let q = 0, a = k * 16, b = i * 16; q < 16; q++) A[a + q] = this.m[b + q];
          C[k * 3] = this.c[i * 3]; C[k * 3 + 1] = this.c[i * 3 + 1]; C[k * 3 + 2] = this.c[i * 3 + 2]; k++;
        }
        if (pass === 0) s.near = k;
      }
      if (again) { // rare: a denser place than any before, take a larger list
        const o = s.im, big = this.make(Math.min(this.m.length / 16, s.cap * 2)), h = o.parent!; h.remove(o); h.add(big.im); o.dispose();
        s.im = big.im; s.cap = big.cap; const im = s.im; im.onBeforeShadow = () => { im.count = s.near; }; im.onAfterShadow = () => { im.count = s.all; };
      } else s.all = k;
    }
    s.im.count = s.all; const a = s.im.instanceMatrix, c = s.im.instanceColor!;
    s.rm.start = 0; s.rm.count = s.all * 16; s.rc.start = 0; s.rc.count = s.all * 3; a.clearUpdateRanges(); c.clearUpdateRanges();
    if (s.all) { a.updateRanges.push(s.rm); c.updateRanges.push(s.rc); a.needsUpdate = true; c.needsUpdate = true; }
  }
  dispose() { for (const s of this.slots) s.im.dispose(); this.slots.length = 0; }
}

/** the same random order for several arrays with `w` numbers per item */
export function order(n: number, seed: number): Uint32Array {
  const o = new Uint32Array(n); for (let i = 0; i < n; i++) o[i] = i;
  let s = seed >>> 0 || 1; for (let i = n - 1; i > 0; i--) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; const j = Math.floor((s / 4294967296) * (i + 1)), t = o[i]; o[i] = o[j]; o[j] = t; }
  return o;
}
export function sorted(a: ArrayLike<number>, w: number, o: Uint32Array): Float32Array { const r = new Float32Array(o.length * w); for (let i = 0; i < o.length; i++) for (let k = 0; k < w; k++) r[i * w + k] = a[o[i] * w + k]; return r; }
