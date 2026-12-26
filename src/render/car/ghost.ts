/** Time-trial ghost: one merged low-detail car, depth-primed so it reads as a single glass shell with a glowing rim. */
import * as THREE from 'three';
import { CAR } from '../../sim/spec';
import { bodyData, wheelData } from './assets';
import type { MeshData } from './mesh';
import { WHEEL_HW } from './wheel';
export interface GhostPose { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; steer: number; dist: number }

export class Ghost {
  private mesh: THREE.Mesh; private depth: THREE.Mesh; private g = new THREE.BufferGeometry(); private m: THREE.ShaderMaterial; private dm: THREE.MeshBasicMaterial; private t = 0;
  constructor(private parent: THREE.Group) {
    const parts: [MeshData, THREE.Matrix4][] = [[bodyData(1), new THREE.Matrix4()]];
    for (let w = 0; w < 4; w++) { const f = w < 2, s = w % 2 ? -1 : 1; parts.push([wheelData(1), new THREE.Matrix4().makeTranslation((s * (f ? CAR.trackF : CAR.trackR)) / 2, .36, f ? CAR.a : -CAR.b).multiply(new THREE.Matrix4().makeRotationY(s < 0 ? Math.PI : 0)).multiply(new THREE.Matrix4().makeScale((f ? .30 : .38) / (WHEEL_HW * 2), 1, 1))]); }
    let nv = 0, ni = 0; for (const [d] of parts) { nv += d.position.length / 3; ni += d.index.length; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni), v = new THREE.Vector3(), nm = new THREE.Matrix3(); let o = 0, q = 0;
    for (const [d, m] of parts) { nm.getNormalMatrix(m); const k = d.position.length / 3; for (let i = 0; i < k; i++) { v.fromArray(d.position, i * 3).applyMatrix4(m).toArray(pos, (o + i) * 3); v.set(d.normal[i * 4], d.normal[i * 4 + 1], d.normal[i * 4 + 2]).applyMatrix3(nm).normalize().toArray(nor, (o + i) * 3); } for (let i = 0; i < d.index.length; i++) idx[q++] = d.index[i] + o; o += k; }
    this.g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); this.g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.dm = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: { uT: { value: 0 }, uC: { value: new THREE.Color('#7fe3ff') } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vZ; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; vZ = position.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uT; uniform vec3 uC; varying vec3 vN; varying vec3 vV; varying float vZ; void main(){ float d = max(length(vV), 1e-3), f = pow(clamp(1.0 - abs(dot(normalize(vN), vV / d)), 1e-4, 1.0), 2.2); float scan = smoothstep(0.0, 0.25, fract(vZ * 0.16 - uT * 0.35)) * 0.12; float fade = smoothstep(3.0, 9.0, d) * 0.75 + 0.12; gl_FragColor = vec4(uC * (0.5 + f * 1.6 + scan), (0.10 + f * 0.75 + scan) * fade); }',
    });
    this.depth = new THREE.Mesh(this.g, this.dm); this.mesh = new THREE.Mesh(this.g, this.m); this.depth.renderOrder = 8; this.mesh.renderOrder = 9;
    // the depth primer must run after opaque geometry but before the shell
    this.dm.transparent = true; for (const m of [this.depth, this.mesh]) { m.rotation.order = 'YXZ'; m.frustumCulled = false; parent.add(m); }
  }
  set(p: GhostPose) { for (const m of [this.depth, this.mesh]) { m.visible = true; m.position.set(p.x, p.y, p.z); m.rotation.set(p.pitch, p.yaw, -p.roll); } }
  hide() { this.mesh.visible = this.depth.visible = false; }
  update(dt: number) { this.t += dt; this.m.uniforms.uT.value = this.t; }
  dispose() { this.parent.remove(this.mesh, this.depth); this.g.dispose(); this.m.dispose(); this.dm.dispose(); }
}
