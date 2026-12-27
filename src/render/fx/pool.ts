import * as THREE from 'three';

/**
 * Ring buffer of instances. The CPU only writes when something is born; the shader does the rest.
 * Touched slots are uploaded as at most two ranges per frame.
 */
export class InstancePool {
  readonly geo: THREE.InstancedBufferGeometry;
  readonly data: Float32Array;
  readonly buf: THREE.InstancedInterleavedBuffer;
  /** time at which each slot becomes free */
  readonly dies: Float32Array;
  head = 0;
  /** highest slot ever used, so an empty pool costs nothing */
  used = 0;
  /** births that had to overwrite a living instance since the last flush */
  clobbered = 0;
  born = 0;
  private from = 0; private pending = 0;
  /** something was queued that the graphics card has not fetched yet */
  private unsent = true;
  private readonly r0 = { start: 0, count: 0 }; private readonly r1 = { start: 0, count: 0 };

  constructor(readonly cap: number, readonly stride: number, layout: [name: string, size: number][], corners: Float32Array) {
    this.data = new Float32Array(cap * stride); this.dies = new Float32Array(cap);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, stride, 1);
    this.buf.setUsage(THREE.DynamicDrawUsage); this.buf.onUpload(() => { this.unsent = false; });
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(corners, 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    let o = 0;
    for (const [name, size] of layout) { g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buf, size, o)); o += size; }
    if (o !== stride) throw new Error('fx pool: layout does not match stride');
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  }
  /** reserve a slot; returns the float offset to write at */
  take(now: number, life: number): number {
    const i = this.head;
    if (this.dies[i] > now) this.clobbered++;
    this.dies[i] = now + life; this.born++;
    this.head = i + 1 === this.cap ? 0 : i + 1;
    if (i + 1 > this.used) this.used = i + 1;
    if (this.pending < this.cap) this.pending++;
    return i * this.stride;
  }
  /** queue the touched slots for upload */
  flush() {
    const n = this.pending;
    if (!n) return;
    const st = this.stride, b = this.buf, u = b.updateRanges as { start: number; count: number }[];
    if (this.unsent) u.length = 0; // an earlier upload never happened: send all, until one does
    else if (n < this.cap) {
      const a = this.from, end = a + n;
      this.r0.start = a * st; this.r0.count = Math.min(n, this.cap - a) * st; u.push(this.r0);
      if (end > this.cap) { this.r1.start = 0; this.r1.count = (end - this.cap) * st; u.push(this.r1); }
    }
    b.needsUpdate = this.unsent = true; this.from = this.head; this.pending = 0; this.geo.instanceCount = this.used;
  }
  clear() {
    this.dies.fill(0); this.data.fill(0); this.head = this.used = this.from = this.pending = 0; this.clobbered = 0; this.geo.instanceCount = 0;
    this.buf.updateRanges.length = 0; this.buf.needsUpdate = this.unsent = true;
  }
  dispose() { this.geo.dispose(); }
}
export const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]);
