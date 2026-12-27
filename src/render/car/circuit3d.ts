/** The circuit as a line of light hanging in the garage: drawn on from the start line, hills and all, with a spark running the lap. One draw call. */
import * as THREE from 'three';
import { clamp01 } from '../../core/math';
import { ease } from '../../core/spring';

export interface CircuitShape { id: string; /** flat x, z in metres, closed */ p: number[]; h: number[]; drs: [number, number][]; box: [number, number, number, number]; color: string }

const W = 6.7, H = 3.3, HALF = 0.042, LIFT = 2.6;

export class CircuitLight {
  readonly group = new THREE.Group();
  /** colour of the place, for the wall behind it */
  readonly color = new THREE.Color('#ffffff');
  private u = { uDraw: { value: 0 }, uFade: { value: 0 }, uRun: { value: 0 }, uT: { value: 0 }, uAcc: { value: new THREE.Color() } };
  private mat = new THREE.ShaderMaterial({
    name: 'circuit-light', uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec3 aK; varying vec3 k; void main(){ k = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // k.x = share of the lap, k.y = 2 on the ribbon, 0..1 on the curtain under it, k.z = open-wing zone / 2 on the start mark
    fragmentShader: `uniform float uDraw, uFade, uRun; uniform vec3 uAcc; varying vec3 k;
    void main(){
      if (k.x > uDraw) discard;
      float tip = exp(-(uDraw - k.x) * 60.0) * step(uDraw, 0.9999), back = fract(uRun - k.x), tail = exp(-back * 26.0);
      vec3 c; float solid = 0.0;
      if (k.y > 1.5) {
        solid = uFade;
        c = k.z > 1.5 ? vec3(3.0, 0.16, 0.02) : mix(vec3(0.92, 0.94, 0.98), uAcc * 1.7, step(0.5, k.z));
        if (k.z < 1.5) c += vec3(2.6, 2.7, 3.0) * (tail + tip * 1.6);
      } else { float v = k.y * k.y; c = uAcc * v * (0.10 + 0.5 * tail + 0.8 * tip) * (0.75 + 0.25 * smoothstep(0.0, 0.2, fract(k.y * 6.0))); }
      gl_FragColor = vec4(c * uFade, solid);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  private mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
  private shape: CircuitShape | null = null; private want: CircuitShape | null = null; private t = 0; private k = 0;
  constructor() { this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.group.add(this.mesh); this.group.visible = false; }

  show(s: CircuitShape | null) { this.want = s; if (s && s.id === this.shape?.id) this.shape = s; }
  /** 0 = gone, 1 = fully there; the tubes behind step back for it */
  get level() { return this.k; }

  update(dt: number) {
    this.t += dt;
    const right = this.want && this.want.id === this.shape?.id;
    this.k = clamp01(this.k + (right ? dt * 6 : -dt * 9));
    if (this.want && !right && this.k <= 0) { this.build(this.want); this.shape = this.want; this.u.uDraw.value = 0; this.t = 0; }
    if (!this.want && this.k <= 0) { this.shape = null; this.group.visible = false; return; }
    this.group.visible = !!this.shape;
    this.u.uFade.value = this.k; this.u.uDraw.value = Math.max(this.u.uDraw.value, ease(clamp01((this.t - 0.05) / 0.85)));
    this.u.uRun.value = (this.t * 0.11) % 1;
    this.group.rotation.set(0.98, 0.10 * Math.sin(this.t * 0.31), 0, 'YXZ');
  }

  private build(s: CircuitShape) {
    const n = s.p.length / 2, [x0, z0, x1, z1] = s.box, k = Math.min(W / (x1 - x0), H / (z1 - z0)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, lo = Math.min(...s.h);
    const X = (i: number) => (s.p[(i % n) * 2] - cx) * k, Z = (i: number) => (s.p[(i % n) * 2 + 1] - cz) * k, Y = (i: number) => (s.h[i % n] - lo) * k * LIFT;
    const drs = new Uint8Array(n + 1); for (const [a, b] of s.drs) for (let i = a, c = 0; c <= n; i = (i + 1) % n, c++) { drs[i] = 1; if (i === b) break; }
    drs[n] = drs[0];
    const pos: number[] = [], ak: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const dx = X(i + 1) - X(i + n - 1), dz = Z(i + 1) - Z(i + n - 1), l = Math.hypot(dx, dz) || 1, nx = (-dz / l) * HALF, nz = (dx / l) * HALF, x = X(i), y = Y(i), z = Z(i), t = i / n;
      pos.push(x - nx, y, z - nz, x + nx, y, z + nz, x, y, z, x, -0.34, z);
      ak.push(t, 2, drs[i], t, 2, drs[i], t, 1, 0, t, 0, 0);
      if (i < n) { const a = i * 4, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 2, a + 3, b + 2, a + 3, b + 3, b + 2); }
    }
    // the start line, a short red bar across
    const dx = X(1) - X(n - 1), dz = Z(1) - Z(n - 1), l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, q = pos.length / 3, y = Y(0) + 0.01;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(X(0) - uz * 0.2 * a + ux * 0.045 * b, y, Z(0) + ux * 0.2 * a + uz * 0.045 * b); ak.push(0, 2, 2); }
    idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(ak, 3)); g.setIndex(idx);
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.color.set(s.color); this.u.uAcc.value.copy(this.color);
  }
  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
