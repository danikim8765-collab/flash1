import * as THREE from 'three';
import { Rng } from '../../core/math';
import { FOG_VERT, OUT_GLSL, type EnvUniforms } from './env';
import { QUAD } from './pool';

/**
 * Falling rain and its splashes in one draw call. Drops live in boxes wrapped around the camera (three depths for
 * parallax) and are drawn as the path they cover relative to the lens during the exposure, so they lean and lengthen
 * with camera speed exactly as they should.
 */
const VERT = /* glsl */ `
${FOG_VERT}
attribute vec4 iS; // three randoms + kind (0..1 streak depth layer, >1.5 splash)
uniform float uT, uRain, uNight, uExposure; uniform vec3 uCamVel, uFall, uGround; uniform vec2 uGrad; uniform vec2 uViewport; uniform vec3 uSunDir;
varying vec2 vQ; varying float vA, vKind, vF;
float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
#define GONE { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
void main(){
  vQ = position.xy; vA = vKind = vF = 0.0; vFog = vec4(0.0);
  if (iS.w > 1.5) { // splash crown on the road
    float per = 0.16 + 0.1 * iS.z, ph = uT / per + iS.x * 17.0, id = floor(ph), f = ph - id;
    if (h1(iS.z * 91.0 + id * 0.37) > uRain * 1.25) GONE
    vec2 r = vec2(h1(iS.x + id * 0.731), h1(iS.y + id * 0.517));
    float box = iS.w > 2.5 ? 46.0 : 17.0;
    // centre the patch ahead of the lens
    vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec2 cen = cameraPosition.xz + (fwd.xz / max(length(fwd.xz), 1e-4)) * box * 0.48;
    vec2 q = r * box; q += box * floor((cen - q) / box + 0.5);
    vec3 p = vec3(q.x, uGround.y + dot(q - uGround.xz, uGrad), q.y);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    if (mv.z > -0.6) GONE
    float s = 0.024 + 0.044 * iS.y * iS.y;
    vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    float pxs = -mv.z / (projectionMatrix[1][1] * uViewport.y * 0.5);
    float w = max(s, pxs * 0.9);
    mv.xyz += vec3(1.0, 0.0, 0.0) * position.x * w + up * (position.y * 0.5 + 0.28) * w * 1.5;
    float vDist = -mv.z; vKind = 1.0 + 0.98 * h1(iS.y * 53.0 + id * 0.213); vF = f; fxFogAt(mv.xyz);
    vA = (s / w) * (s / w) * (1.0 - smoothstep(box * 0.55, box * 0.95, vDist)) * 0.55;
    gl_Position = projectionMatrix * mv;
    return;
  }
  // which drops exist: more of them as it rains harder
  if (iS.w > uRain * 1.05 + 0.06) GONE
  float lay = fract(iS.w * 37.0);
  float box = lay < 0.26 ? 10.0 : lay < 0.64 ? 22.0 : 52.0;
  vec3 fall = uFall * (0.85 + 0.3 * iS.y);
  vec3 p = iS.xyz * box + fall * uT;
  p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5; // camera relative
  vec3 path = (fall - uCamVel) * uExposure;
  vec3 a = (viewMatrix * vec4(p, 0.0)).xyz, b = (viewMatrix * vec4(p - path, 0.0)).xyz;
  // keep the piece in front of the lens
  float zn = -0.35;
  if (a.z > zn && b.z > zn) GONE
  if (a.z > zn) a = mix(b, a, (zn - b.z) / (a.z - b.z));
  if (b.z > zn) b = mix(a, b, (zn - a.z) / (b.z - a.z));
  vec3 d = b - a; float l = max(length(d), 1e-4); vec3 dir = d / l;
  vec3 m = mix(a, b, position.x * 0.5 + 0.5);
  float dist = length(m);
  vec3 side = fxDir(cross(dir, m));
  float px = dist / (projectionMatrix[1][1] * uViewport.y * 0.5);
  float real = 0.0011 + 0.0006 * iS.x, w = max(real, px * 0.62);
  m += side * position.y * w;
  fxFogAt(m);
  // a longer streak spreads the same light thinner
  float edge = 1.0 - smoothstep(box * 0.3, box * 0.5, max(abs(p.x), max(abs(p.y), abs(p.z))));
  float cover = clamp(real / w * 2.6, 0.0, 1.0);
  vA = edge * cover * clamp(0.42 / (0.35 + l), 0.15, 0.7) * smoothstep(0.5, 3.4, dist);
  if (vA < 0.004) GONE
  gl_Position = projectionMatrix * vec4(m, 1.0);
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSky, uSunCol; uniform float uNight, uRainA;
varying vec2 vQ; varying float vA, vKind, vF;
${OUT_GLSL}
void main(){
  float a;
  if (vKind > 0.5) {
    // what a drop leaves for a tenth of a second: a thin ring spreading on the film, and a few beads thrown up out of it
    vec2 q = vec2(vQ.x, vQ.y * 0.75 + 0.42); float seed = fract(vKind) * 6.283;
    float R = 0.16 + 0.74 * sqrt(vF), d = length(vec2(q.x, (q.y - 0.17) * 4.6));
    a = (1.0 - smoothstep(0.0, 0.10 + 0.10 * vF, abs(d - R))) * (1.0 - vF) * 0.55;
    for (int i = 0; i < 4; i++) {
      float k = float(i), vx = sin(seed + k * 1.9) * 0.85, vy = 1.5 + 0.9 * sin(seed * 2.3 + k * 2.7);
      vec2 c = vec2(vx * vF, 0.17 + vy * vF - 2.0 * vF * vF); float rad = 0.085 - 0.035 * vF;
      a += (1.0 - smoothstep(rad * 0.35, rad, length(q - c))) * step(0.15, c.y) * (1.0 - 0.6 * vF);
    }
    a += (1.0 - smoothstep(0.03, 0.12, length(vec2(q.x, (q.y - 0.17 - 0.25 * vF) * 0.45)))) * (1.0 - smoothstep(0.1, 0.45, vF)) * 0.9;
  } else { vec2 q = min(vQ * vQ, 1.0); a = max(0.12, 1.0 - q.y) * (1.0 - q.x * q.x); } // clamped: MSAA extrapolates on thin quads
  vec3 col = uSky * mix(1.5, 2.1, uNight) + uSunCol * 0.25;
  fxOut(col, clamp(a * vA * uRainA, 0.0, 0.85), 0.3);
}`;

export class Rain {
  readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial; readonly geo: THREE.InstancedBufferGeometry;
  readonly count: number;
  constructor(drops: number, env: EnvUniforms) {
    const splashes = Math.round(drops * 0.4), n = (this.count = drops + splashes), r = new Rng(4242), a = new Float32Array(n * 4);
    // splashes first, streaks after them ordered by their threshold: light rain simply draws fewer instances
    for (let i = 0; i < n; i++) {
      a[i * 4] = r.next(); a[i * 4 + 1] = r.next(); a[i * 4 + 2] = r.next();
      a[i * 4 + 3] = i < splashes ? (i % 3 === 0 ? 3 : 2) : (i - splashes + 0.5) / drops;
    }
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    g.setAttribute('iS', new THREE.InstancedBufferAttribute(a, 4));
    g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.splashes = splashes; this.drops = drops;
    this.mat = new THREE.ShaderMaterial({
      name: 'fx-rain', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        ...env, uRain: { value: 0 }, uRainA: { value: 1 }, uExposure: { value: 1 / 55 }, uCamVel: { value: new THREE.Vector3() },
        uFall: { value: new THREE.Vector3(0, -9, 0) }, uGround: { value: new THREE.Vector3() }, uGrad: { value: new THREE.Vector2() },
      },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 24; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; this.mesh.name = 'fx-rain';
  }
  private readonly splashes: number; private readonly drops: number;
  setRain(rain: number) {
    this.mesh.visible = rain > 0.015;
    this.mat.uniforms.uRain.value = rain;
    this.geo.instanceCount = Math.min(this.count, this.splashes + Math.ceil(this.drops * (rain * 1.05 + 0.07)));
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
