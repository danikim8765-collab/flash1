import * as THREE from 'three';
import { FOG_VERT, OUT_GLSL, type EnvUniforms } from './env';
import { InstancePool, QUAD } from './pool';

/** Glowing metal: ballistic with up to four bounces on the local road plane, drawn as motion streaks. */
const VERT = /* glsl */ `
${FOG_VERT}
attribute vec4 iA; // pos, birth
attribute vec4 iB; // vel, life
attribute vec4 iC; // height above road at birth, road gradient x, road gradient z, heat
attribute vec4 iD; // width, exposure, drag, restitution
uniform float uT; uniform vec3 uCamVel; uniform vec2 uViewport;
varying vec2 vQ; varying float vHeat, vA;
const float G = 9.81;
/** height above the plane at time t */
float hop(float h, float v, float t, float e){
  for (int i = 0; i < 4; i++) {
    float land = (v + sqrt(v * v + 2.0 * G * max(h, 0.0))) / G;
    if (t <= land) return max(0.0, h + v * t - 0.5 * G * t * t);
    t -= land; v = (G * land - v) * e; h = 0.0;
    if (v < 0.25) return 0.0;
  }
  return 0.0;
}
vec3 at(float t){
  float k = iD.z, e = (1.0 - exp(-k * t)) / k;
  vec3 p = iA.xyz; p.y -= iC.x;
  vec2 q = iB.xz * e; p.xz += q;
  p.y += dot(q, iC.yz) + 0.012 + hop(iC.x, iB.y, t, iD.w);
  return p;
}
void main(){
  float t = uT - iA.w, f = t / max(iB.w, 1e-6);
  vQ = vec2(0.0); vHeat = vA = 0.0; vFog = vec4(0.0);
  if (t < 0.0 || f >= 1.0 || iB.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float ex = iD.y;
  vec3 p1 = at(t), p0 = at(max(0.0, t - ex));
  // part of the blur comes from the camera itself
  p0 += uCamVel * min(ex, t) * 0.35;
  vec4 a = viewMatrix * vec4(p0, 1.0), b = viewMatrix * vec4(p1, 1.0);
  if (a.z > -0.3 || b.z > -0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 d = b.xyz - a.xyz; float l = length(d);
  vec3 m = mix(a.xyz, b.xyz, position.x * 0.5 + 0.5);
  vec3 dir = l > 1e-4 ? d / l : vec3(1.0, 0.0, 0.0);
  vec3 side = fxDir(cross(dir, m));
  float px = -m.z / (projectionMatrix[1][1] * uViewport.y * 0.5); // metres per pixel
  float w = max(iD.x, px * 0.75);
  vA = iD.x / w; vA = mix(vA, 1.0, 0.45);
  m += side * position.y * w + dir * position.x * w;
  fxFogAt(m); vQ = position.xy;
  float cool = 1.0 - f;
  vHeat = iC.w * cool * cool * (0.75 + 0.25 * sin(iA.w * 913.0 + t * 90.0));
  gl_Position = projectionMatrix * vec4(m, 1.0);
}`;
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vQ; varying float vHeat, vA;
${OUT_GLSL}
void main(){
  // MSAA evaluates thin quads outside their edges: anything unclamped here goes negative and burns dark holes
  float c = max(0.12, 1.0 - vQ.y * vQ.y), head = 0.25 + 0.75 * smoothstep(-1.0, 0.9, vQ.x);
  float ends = 1.0 - smoothstep(0.82, 1.0, abs(vQ.x));
  // white hot to orange to dull red
  float h = clamp(vHeat * head, 0.0, 8.0);
  vec3 col = vec3(1.0, 0.16, 0.02) * h + vec3(0.9, 0.62, 0.13) * h * h * 0.42 + vec3(0.6, 0.6, 0.7) * h * h * h * 0.03;
  fxOut(col, c * ends * vA, 1.0);
}`;

export class Sparks {
  readonly pool: InstancePool; readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial;
  constructor(cap: number, env: EnvUniforms) {
    this.pool = new InstancePool(cap, 16, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4]], QUAD);
    this.mat = new THREE.ShaderMaterial({
      name: 'fx-sparks', vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env, uCamVel: { value: new THREE.Vector3() } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(this.pool.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 22; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'fx-sparks';
  }
  add(now: number, age: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number,
    height: number, gx: number, gz: number, heat: number, width: number, exposure: number, drag: number, bounce: number) {
    const o = this.pool.take(now, life - age), q = this.pool.data;
    q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = now - age;
    q[o + 4] = vx; q[o + 5] = vy; q[o + 6] = vz; q[o + 7] = life;
    q[o + 8] = height; q[o + 9] = gx; q[o + 10] = gz; q[o + 11] = heat;
    q[o + 12] = width; q[o + 13] = exposure; q[o + 14] = drag; q[o + 15] = bounce;
  }
  dispose() { this.pool.dispose(); this.mat.dispose(); }
}
