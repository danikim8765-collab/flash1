import * as THREE from 'three';
import { FOG_VERT, OUT_GLSL, type EnvUniforms } from './env';
import { InstancePool } from './pool';

/** Rubber on asphalt and ruts on loose ground: one instanced strip piece per ~metre of sliding tyre. */
const VERT = /* glsl */ `
${FOG_VERT}
attribute vec4 iA; // start pos, start strength
attribute vec4 iB; // end pos, end strength
attribute vec4 iC; // left normal at start xz, at end xz
attribute vec4 iD; // birth, half width, kind (0 rubber, 1 grass rut, 2 gravel rut), seed / metres
uniform float uT, uWet;
varying vec3 vQ; varying vec3 vK; varying float vDist;
void main(){
  vQ = vK = vec3(0.0); vDist = 0.0; vFog = vec4(0.0);
  if (iD.y <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float e = position.y, age = uT - iD.x;
  vec3 p = mix(iA.xyz, iB.xyz, e);
  vec2 n = mix(iC.xy, iC.zw, e);
  p.xz += n * position.x * iD.y;
  float s = mix(iA.w, iB.w, e);
  float keep = iD.z > 0.5 ? exp(-age / 90.0) : (0.28 + 0.72 * exp(-age / 38.0)) * (1.0 - smoothstep(0.18, 0.5, uWet));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDist = -mv.z; fxFogAt(mv.xyz);
  vK = vec3(s * keep * (1.0 - smoothstep(160.0, 320.0, vDist)), iD.z, iD.w + e);
  if (vK.x < 0.006 && e < 0.5 && iB.w * keep < 0.006) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vQ = vec3(position.x, p.xz.x, p.xz.y);
  // pull toward the eye a little on top of polygonOffset: roads are long and depth is coarse far away
  mv.xyz *= 1.0 - 0.0012;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
precision highp float;
varying vec3 vQ; varying vec3 vK; varying float vDist;
uniform vec3 uSky, uSunCol, uSunDir;
${OUT_GLSL}
float h1(float x){ return fract(sin(x * 91.345) * 47453.5); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = dot(i, vec2(1.0, 57.0)); return mix(mix(h1(a), h1(a + 1.0), f.x), mix(h1(a + 57.0), h1(a + 58.0), f.x), f.y); }
void main(){
  float x = vQ.x, near = 1.0 - smoothstep(18.0, 60.0, vDist);
  float grain = mix(0.8, 0.45 + 0.75 * n2(vQ.yz * 17.0), near);
  float a; vec3 alb;
  if (vK.y < 0.5) {
    // the shoulders of a loaded tyre leave more rubber than its middle
    float edge = 1.0 - smoothstep(0.8, 1.0, abs(x));
    float band = 0.62 + 0.38 * smoothstep(0.25, 0.8, abs(x));
    float rib = mix(1.0, 0.78 + 0.22 * sin(x * 17.0), near);
    a = edge * band * rib * grain * vK.x; alb = vec3(0.012, 0.012, 0.014);
  } else {
    float edge = 1.0 - smoothstep(0.55, 1.0, abs(x) + (n2(vQ.yz * 6.0) - 0.5) * 0.5);
    a = edge * vK.x * (0.6 + 0.5 * grain);
    alb = vK.y < 1.5 ? vec3(0.085, 0.066, 0.034) : vec3(0.21, 0.175, 0.13);
  }
  vec3 col = alb * (uSky + uSunCol * max(0.15, uSunDir.y));
  fxOut(col, clamp(a, 0.0, 1.0), 0.0);
}`;

export class Skids {
  readonly pool: InstancePool; readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial;
  constructor(cap: number, env: EnvUniforms) {
    this.pool = new InstancePool(cap, 16, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4]], new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]));
    this.mat = new THREE.ShaderMaterial({
      name: 'fx-skids', vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...env },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(this.pool.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'fx-skids';
  }
  add(now: number, ax: number, ay: number, az: number, a0: number, bx: number, by: number, bz: number, a1: number,
    n0x: number, n0z: number, n1x: number, n1z: number, half: number, kind: number, run: number) {
    const o = this.pool.take(now, 1e9), q = this.pool.data;
    q[o] = ax; q[o + 1] = ay; q[o + 2] = az; q[o + 3] = a0;
    q[o + 4] = bx; q[o + 5] = by; q[o + 6] = bz; q[o + 7] = a1;
    q[o + 8] = n0x; q[o + 9] = n0z; q[o + 10] = n1x; q[o + 11] = n1z;
    q[o + 12] = now; q[o + 13] = half; q[o + 14] = kind; q[o + 15] = run;
  }
  dispose() { this.pool.dispose(); this.mat.dispose(); }
}
