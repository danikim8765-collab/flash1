/** Lesson markings: where to brake, where to accelerate, the gates of the racing line and the end of the lesson. Painted on the road, with light posts so that they are seen from far away. */
import * as THREE from 'three';
import { clamp } from '../core/math';
import type { Gate, LessonRun } from '../sim/school';
import { blankSample, type Track } from '../track/track';

type RGB = [number, number, number];
const AMBER: RGB = [1, 0.3, 0.03], GREEN: RGB = [0.1, 0.85, 0.36], WHITE: RGB = [0.95, 0.93, 0.88], RED: RGB = [0.9, 0.07, 0.03];
const ACROSS = 8;

export class LessonMarks {
  readonly mesh: THREE.Mesh;
  private pos: number[] = []; private col: number[] = []; private idx: number[] = []; private smp = blankSample();
  /** first and last vertex of every gate, so that it can change colour when it has been passed */
  private range: [number, number][] = []; private seen: Gate['state'][] = [];
  constructor(private track: Track, scene: THREE.Scene, private run: LessonRun) {
    for (const m of run.marks) {
      const c = m.kind === 'brake' ? AMBER : m.kind === 'gas' ? GREEN : WHITE, end = m.kind === 'end', hw = this.half(m.p) - 0.25;
      this.band(m.p, m.p + (end ? 1.2 : 2.6), -hw, hw, c, () => 0.85);
      // a run-up that grows brighter, or fades away after the line for "from here on"
      if (m.kind === 'brake') this.band(m.p - 48, m.p, -hw, hw, c, (f) => 0.34 * f * f, 12);
      if (m.kind === 'gas') this.band(m.p + 2.6, m.p + 56, -hw, hw, c, (f) => 0.3 * (1 - f) * (1 - f), 12);
      for (const side of [-1, 1]) this.post(m.p, side * (hw + 0.1), end ? 2.2 : 3.4, 0.09, c);
    }
    run.gates.forEach((g) => {
      const a = this.pos.length / 3;
      this.band(g.p - 1, g.p + 2.4, g.d - g.half, g.d + g.half, WHITE, () => 0.5);
      for (const side of [-1, 1]) this.post(g.p, clamp(g.d + side * (g.half + 0.12), -this.half(g.p) - 0.5, this.half(g.p) + 0.5), 1.9, 0.07, WHITE);
      this.range.push([a, this.pos.length / 3]); this.seen.push('open');
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4)); g.setIndex(this.idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: true, toneMapped: false }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh);
  }
  private half(p: number) { return this.track.hw[this.track.idx(this.run.at(p))]; }
  private vert(p: number, d: number, up: number, c: RGB, a: number, glow = 1) {
    const q = this.track.at(this.run.at(p), d, this.smp); this.pos.push(q.x, q.y + up, q.z); this.col.push(c[0] * glow, c[1] * glow, c[2] * glow, a); return this.pos.length / 3 - 1;
  }
  /** a strip across the road that follows its camber */
  private band(p0: number, p1: number, d0: number, d1: number, c: RGB, alpha: (f: number) => number, steps = 1) {
    const w = ACROSS + 1, base = this.pos.length / 3;
    for (let i = 0; i <= steps; i++) for (let k = 0; k <= ACROSS; k++) { const f = i / steps; this.vert(p0 + (p1 - p0) * f, d0 + ((d1 - d0) * k) / ACROSS, 0.03, c, alpha(f)); }
    for (let i = 0; i < steps; i++) for (let k = 0; k < ACROSS; k++) { const a = base + i * w + k; this.idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  }
  /** a light stick; two crossed blades, so it has a width from everywhere */
  private post(p: number, d: number, h: number, r: number, c: RGB) {
    for (const flip of [0, 1]) {
      const a = this.vert(p - (flip ? r : 0), d - (flip ? 0 : r), 0, c, 0.95, 1.7), b = this.vert(p + (flip ? r : 0), d + (flip ? 0 : r), 0, c, 0.95, 1.7), e = this.vert(p - (flip ? r : 0), d - (flip ? 0 : r), h, c, 0.95, 1.7), f = this.vert(p + (flip ? r : 0), d + (flip ? 0 : r), h, c, 0.95, 1.7);
      this.idx.push(a, b, e, b, f, e);
    }
  }
  update() {
    const col = this.mesh.geometry.attributes.color as THREE.BufferAttribute;
    this.run.gates.forEach((g, i) => {
      if (g.state === this.seen[i]) return; this.seen[i] = g.state;
      const c = g.state === 'hit' ? GREEN : g.state === 'miss' ? RED : WHITE, [a, b] = this.range[i];
      for (let k = a; k < b; k++) { const s = col.getW(k) > 0.9 ? 1.7 : 1; col.setXYZ(k, c[0] * s, c[1] * s, c[2] * s); } col.needsUpdate = true;
    });
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
