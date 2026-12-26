import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep } from '../core/math';
import type { CarState, Settings } from '../core/types';
import { blankSample, type Track } from '../track/track';

const N = 72, STEP = 3.4;
/** Driving-line helper painted on the road ahead of one player: green = go, amber = lift, red = brake. */
export class GuideLine {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array; private col: Float32Array; private smp = blankSample();
  private vProfile: Float32Array; private vt = 0;
  constructor(private track: Track, scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 4 * 3); this.col = new Float32Array(N * 4 * 4);
    const idx: number[] = [];
    for (let i = 0; i < N; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true, toneMapped: false });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false;
    this.vProfile = track.vRef.slice();
    scene.add(this.mesh);
  }
  /** grip: ratio of current cornering grip to a dry medium tyre */
  update(c: CarState, grip: number, mode: Settings['racingLine'], dt: number) {
    if (mode === 'off') { this.mesh.visible = false; return; }
    this.mesh.visible = true;
    const t = this.track;
    this.vt -= dt;
    if (this.vt <= 0) { t.speedProfile(t.line, clamp(grip * 0.965, 0.35, 1.05), this.vProfile); this.vt = 2.5; }
    const s0 = Math.ceil((c.s + 9) / STEP) * STEP, v2 = c.u * c.u;
    for (let i = 0; i < N; i++) {
      const s = s0 + i * STEP, k = t.idx(s), off = t.line[k];
      // speed we would arrive with if we kept the throttle where it is
      const want = this.vProfile[k], dist = s - c.s;
      const need = (v2 - want * want) / (2 * Math.max(6, dist)); // m/s² of braking required
      const red = smoothstep(17, 33, need), amber = smoothstep(5, 15, need);
      const r = lerp(lerp(0.12, 1, amber), 1, red), g = lerp(lerp(0.86, 0.68, amber), 0.1, red), b = lerp(lerp(0.5, 0.05, amber), 0.06, red);
      let a = 0.6 * smoothstep(0, 5, i) * (1 - smoothstep(N * 0.55, N, i));
      if (mode === 'corners') a *= clamp01(smoothstep(0.0011, 0.004, Math.abs(t.lineK[k])) + amber);
      a *= lerp(0.55, 1, amber);
      const half = 0.17, len = 1.05;
      for (let q = 0; q < 4; q++) {
        const e = q < 2 ? -len : len, d = q % 2 ? half : -half;
        const p = t.at(s + e, off + d + (q >= 2 ? (t.line[t.idx(s + e)] - off) : (t.line[t.idx(s + e)] - off)), this.smp);
        const o = (i * 4 + q) * 3; this.pos[o] = p.x; this.pos[o + 1] = p.y + 0.035; this.pos[o + 2] = p.z;
        const w = (i * 4 + q) * 4; this.col[w] = r; this.col[w + 1] = g; this.col[w + 2] = b; this.col[w + 3] = a;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.color.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
