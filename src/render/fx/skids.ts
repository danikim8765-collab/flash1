import * as THREE from 'three';
import { FOG_VERT, OUT_GLSL, type EnvUniforms } from './env';
import { InstancePool } from './pool';

/** what a strip shows */
export const MARK = { rubber: 0, pressed: 1, gravel: 2, torn: 3, soil: 4, water: 5 } as const;
/** what the tyre was doing */
export const WAY = { roll: 0, lock: 1, side: 2, spin: 3 } as const;

/**
 * Everything a tyre leaves behind: one instanced strip piece per ~metre. A dry-weather tyre is a wide bald slick and its marks
 * have no pattern at all; only the rain tyres (tread 1 = I, 2 = W) print grooves.
 */
const VERT = /* glsl */ `
${FOG_VERT}
attribute vec4 iA; // start pos, start strength
attribute vec4 iB; // end pos, end strength
attribute vec4 iC; // left normal at start xz, at end xz
attribute vec4 iD; // birth, half width, mark * 64 + tread * 16 + way, seed / metres
uniform float uT, uWet;
varying vec3 vQ; varying vec4 vK; varying float vDist, vWay;
void main(){
  vQ = vec3(0.0); vK = vec4(0.0); vDist = vWay = 0.0; vFog = vec4(0.0);
  if (iD.y <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float e = position.y, age = uT - iD.x, mark = floor(iD.z / 64.0 + 0.001), rest = iD.z - mark * 64.0, tread = floor(rest / 16.0 + 0.001);
  vec3 p = mix(iA.xyz, iB.xyz, e);
  vec2 n = mix(iC.xy, iC.zw, e);
  p.xz += n * position.x * iD.y;
  float s = mix(iA.w, iB.w, e);
  // rubber pales in the first minute and then stays, torn ground stays as it is, grass gets up, water closes again
  float keep = mark < 0.5 ? (0.5 + 0.5 * exp(-age / 45.0)) * (1.0 - 0.6 * smoothstep(0.18, 0.5, uWet))
    : mark < 1.5 ? exp(-age / 10.0) : mark < 3.5 ? 0.65 + 0.35 * exp(-age / 90.0) : mark < 4.5 ? exp(-age / 70.0) : exp(-age / 3.2);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vDist = -mv.z; fxFogAt(mv.xyz);
  vK = vec4(s * keep * (1.0 - smoothstep(160.0, 320.0, vDist)), mark, iD.w + e * distance(iA.xz, iB.xz), tread); vWay = rest - tread * 16.0;
  if (vK.x < 0.006 && e < 0.5 && iB.w * keep < 0.006) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vQ = vec3(position.x, p.xz.x, p.xz.y);
  // pull toward the eye a little on top of polygonOffset: roads are long and depth is coarse far away
  mv.xyz *= 1.0 - 0.0012;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
precision highp float;
varying vec3 vQ; varying vec4 vK; varying float vDist, vWay;
uniform vec3 uSky, uSunCol, uSunDir, uSoilC, uBladeC, uStoneC; uniform float uWet;
${OUT_GLSL}
// no sin(): a lap is long, and far from the origin graphics cards run out of digits for it
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); i = mod(i, 1024.0);
  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
// 1 = rubber touches the ground, 0 = groove
float blocks(float x, float m){
  if (vK.w < 0.5) return 1.0;
  float v = abs(x) * 0.5, ax = abs(x);
  if (vK.w < 1.5) return smoothstep(0.10, 0.22, abs(fract(m * 5.0 + v * 1.6) - 0.5) * 2.0) * smoothstep(0.02, 0.07, abs(ax - 0.42));
  return smoothstep(0.24, 0.40, abs(fract(m * 3.6 + v * 2.2) - 0.5) * 2.0) * smoothstep(0.05, 0.10, abs(ax - 0.36)) * smoothstep(0.03, 0.08, ax);
}
void main(){
  float x = vQ.x, ax = abs(x), m = vK.z, near = 1.0 - smoothstep(14.0, 55.0, vDist), a = 0.0; vec3 alb = vec3(0.012, 0.012, 0.014);
  float g17 = n2(vQ.yz * 17.0), g5 = n2(vQ.yz * 5.0), tread = mix(1.0, blocks(x, m), near * 0.9 + (vK.w > 0.5 ? 0.0 : 0.1));
  if (vK.y < 0.5) {
    // the stones of the road stay a little lighter in the hollows; the smear itself is smooth
    float grain = mix(0.88, 0.72 + 0.4 * g17, near), edge = 1.0 - smoothstep(0.86, 1.0, ax);
    float body = 0.80 + 0.20 * smoothstep(0.3, 0.85, ax);                                                     // locked: one even black band
    if (vWay > 2.5) { body = 0.55 + 0.45 * smoothstep(0.35, 0.8, ax); body *= 0.72 + 0.5 * smoothstep(0.35, 0.7, n2(vec2(m * 2.3, x * 1.5))); }   // spinning: heavy shoulders, laid in clots
    else if (vWay > 1.5) { body = mix(0.42, 0.95, smoothstep(-0.9, 0.9, x)); body *= mix(1.0, 0.70 + 0.42 * n2(vec2(m * 15.0 + x * 2.5, x * 1.3)), near); edge = 1.0 - smoothstep(0.6, 1.0, ax); }   // sideways: scuffed across, one shoulder carries
    a = edge * body * grain * tread * vK.x;
  } else if (vK.y < 1.5) {
    // blades lying over: only their pale backs, broken up where the wheel merely brushed them
    float edge = 1.0 - smoothstep(0.55, 1.0, ax + (g5 - 0.5) * 0.4), blade = n2(vec2(x * 11.0, m * 2.2)) * 0.6 + g17 * 0.4;
    a = edge * smoothstep(0.95 - vK.x, 1.25 - vK.x, blade + 0.25) * vK.x * 0.55; alb = mix(uBladeC, vec3(0.19, 0.17, 0.085), 0.6) * mix(0.65 + 0.7 * blade, 1.0, 1.0 - near) * mix(1.0, 0.5, uWet) * mix(1.0, 0.75, tread < 0.5 ? 1.0 : 0.0);
  } else if (vK.y < 2.5) {
    // a furrow: dark damp bottom, stones heaped up on both sides; sideways a whole bow wave of them
    float wob = (g5 - 0.5) * 0.35, r = ax + wob, side = step(1.5, vWay) * step(vWay, 2.5);
    float floorK = 1.0 - smoothstep(0.35, 0.62, r), rim = smoothstep(0.45, 0.68, r) * (1.0 - smoothstep(0.78, 1.0, r));
    float ripple = side * smoothstep(0.42, 0.8, g5 * 0.65 + 0.35 * n2(vec2(m * 1.3 + x * 0.9, x * 2.1)));
    float heap = clamp(rim + ripple * 0.6, 0.0, 1.0);                     // thin enough for the stones of the ground to show through
    alb = uStoneC * mix(0.10, 0.92, heap) * mix(1.0, 0.62, uWet); a = mix(0.50 * floorK + side * 0.30 * (1.0 - smoothstep(0.7, 1.0, r)), 0.30, heap) * (0.75 + 0.5 * g17) * vK.x;
  } else if (vK.y < 3.5) {
    // torn open: crumbly earth with a ragged edge and tufts left standing in it
    float r = ax + (g5 - 0.5) * 0.75 + (g17 - 0.5) * 0.45, left = smoothstep(0.66, 0.74, n2(vQ.yz * 9.0 + 31.0));
    float clod = n2(vQ.yz * 24.0), crack = smoothstep(0.30, 0.52, clod), big = n2(vQ.yz * 8.0 + 7.0), lit = mix(0.80, 0.34 + 0.46 * crack + 0.34 * big * crack + 0.22 * g17, near);
    a = (1.0 - smoothstep(0.55, 0.90, r + (clod - 0.5) * 0.4 * near)) * (1.0 - 0.8 * left) * min(vK.x * 1.25, 1.0) * mix(1.0, 0.62 + 0.38 * crack, near); alb = uSoilC * lit * mix(1.0, 0.45, uWet);
  } else if (vK.y < 4.5) {
    // what the tyre carries out of the verge comes off on the road
    float w = vK.x * 0.72, patchy = smoothstep(0.90 - w, 1.22 - w * 0.75, n2(vec2(m * 1.4, x * 1.3)) * 0.45 + g17 * 0.35 + g5 * 0.20 + 0.10);
    a = (1.0 - smoothstep(0.8, 1.0, ax + (g17 - 0.5) * 0.35)) * mix(vK.x * 0.45, patchy, near) * tread * 0.8; alb = uSoilC * (0.40 + 0.40 * g17) * vec3(0.92, 1.0, 1.08) * mix(1.0, 0.45, uWet);
  } else {
    // wiped road: dull between two bright rims until the water runs back
    a = (1.0 - smoothstep(0.82, 1.0, ax)) * vK.x * (0.75 + 0.25 * g5) * (vWay > 0.5 ? 1.0 : mix(0.75, tread, near)); alb = vec3(0.030, 0.031, 0.034) * (0.8 + 0.4 * g17);
  }
  vec3 col = alb * (uSky + uSunCol * max(0.15, uSunDir.y));
  fxOut(col, clamp(a, 0.0, 1.0), 0.0);
}`;

export class Skids {
  readonly pool: InstancePool; readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial;
  constructor(cap: number, env: EnvUniforms, soil: number[], blade: number[], stone: number[]) {
    this.pool = new InstancePool(cap, 16, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4]], new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]));
    this.mat = new THREE.ShaderMaterial({
      name: 'fx-skids', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...env, uSoilC: { value: new THREE.Vector3(...soil) }, uBladeC: { value: new THREE.Vector3(...blade) }, uStoneC: { value: new THREE.Vector3(...stone) } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.mesh = new THREE.Mesh(this.pool.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'fx-skids';
  }
  add(now: number, ax: number, ay: number, az: number, a0: number, bx: number, by: number, bz: number, a1: number,
    n0x: number, n0z: number, n1x: number, n1z: number, half: number, code: number, run: number) {
    const o = this.pool.take(now, 1e9), q = this.pool.data;
    q[o] = ax; q[o + 1] = ay; q[o + 2] = az; q[o + 3] = a0;
    q[o + 4] = bx; q[o + 5] = by; q[o + 6] = bz; q[o + 7] = a1;
    q[o + 8] = n0x; q[o + 9] = n0z; q[o + 10] = n1x; q[o + 11] = n1z;
    q[o + 12] = now; q[o + 13] = half; q[o + 14] = code; q[o + 15] = run;
  }
  dispose() { this.pool.dispose(); this.mat.dispose(); }
}
