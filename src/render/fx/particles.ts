import * as THREE from 'three';
import { ATLAS_COLS, ATLAS_ROWS } from './atlas';
import { FOG_VERT, OUT_GLSL, type EnvUniforms } from './env';
import { InstancePool, QUAD } from './pool';

/** sprite kinds; 0..7 are atlas cells (see CELL), the rest are shaped in the shader */
export const KIND = { confetti: 8, shard: 9, trail: 10 } as const;

const VERT = /* glsl */ `
${FOG_VERT}
attribute vec4 iA; // pos, birth
attribute vec4 iB; // vel, life
attribute vec4 iC; // size0, size1, rot, spin
attribute vec4 iD; // drag, gravity, ground height, kind (+0.25 = water mist, +0.12 = tyre smoke: shaded softer)
attribute vec4 iE; // colour, alpha
attribute vec4 iF; // stretch, owner car (+0.25 = smoke), emission, wind share
uniform float uT, uFocus, uOwn, uMaxSize, uCover;
uniform vec2 uWind;
uniform vec3 uSunDir; uniform sampler2D uAirMap; uniform vec4 uAirRect; varying vec3 vLamp;
varying vec2 vUv; varying vec4 vCol; varying vec3 vL, vUp; varying vec4 vP; // kind, erode, emission, forward scatter
varying float vH, vAo, vSoft;
#define GONE { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(0.0); vCol = vec4(0.0); vL = vUp = vec3(0.0); vP = vec4(0.0); vFog = vec4(0.0); vH = vAo = vSoft = 0.0; return; }
void main(){
  vLamp = vec3(0.0);
  float t = uT - iA.w, f = t / max(iB.w, 1e-6), kind = iD.w;
  if (t < 0.0 || f >= 1.0 || iB.w <= 0.0) GONE
  float k = iD.x, ex = exp(-k * t), e = k > 0.01 ? (1.0 - ex) / k : t;
  vec2 c = position.xy;
  vec3 upV = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
  vec3 sunV = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
  vCol = iE; vH = 1.0; vAo = 1.0; vSoft = clamp(fract(kind + 0.005) * 4.0, 0.0, 1.0);

  if (kind > 9.5) { // ribbon piece laid along a path: from iA to iA + iB
    vec3 a = (viewMatrix * vec4(iA.xyz, 1.0)).xyz, d = (viewMatrix * vec4(iB.xyz, 0.0)).xyz;
    float w = mix(iC.x, iC.y, sqrt(f));
    vec3 m = a + d * (c.x * 0.52 + 0.5); m += upV * iD.y * t;
    vec3 side = fxDir(cross(d, m));
    m += side * c.y * w;
    float md = -m.z; if (md < 0.3) GONE
    vCol.a *= (1.0 - f) * (1.0 - f) * smoothstep(2.0, 9.0, md); fxFogAt(m);
    vUv = c; vL = vUp = vec3(0.0, 0.0, 1.0); vP = vec4(kind, 0.0, 0.0, 0.0);
    gl_Position = projectionMatrix * vec4(m, 1.0);
    return;
  }

  vec3 wind = vec3(uWind.x, 0.0, uWind.y) * iF.w;
  vec3 p = iA.xyz + iB.xyz * e + wind * (t - e);
  p.y += iD.y * (k > 0.01 ? (t - e) / k : 0.5 * t * t);

  if (kind > 7.5) { // tumbling hard pieces
    float s = iC.x, a1 = iC.z + iC.w * t, a2 = iC.z * 3.7 + iC.w * 0.63 * t;
    float rest = iD.z + 0.015 + 0.01 * fract(iC.z * 7.0);
    float land = step(p.y, rest); p.y = max(p.y, rest);
    if (kind < 8.5) p.xz += vec2(sin(a2 * 0.5), cos(a2 * 0.41)) * 0.25 * (1.0 - land);
    vec3 X = vec3(cos(a1), 0.0, sin(a1)), N = vec3(-sin(a1) * sin(a2), cos(a2), cos(a1) * sin(a2));
    if (land > 0.5) N = vec3(0.0, 1.0, 0.0);
    vec3 Y = cross(N, X);
    vec3 wp = p + X * c.x * s + Y * c.y * s * iC.y;
    vec4 mv = viewMatrix * vec4(wp, 1.0);
    if (mv.z > -0.25) GONE
    fxFogAt(mv.xyz);
    float l = abs(dot(N, uSunDir));
    vAo = 0.25 + 0.75 * l; vUv = c; vL = vUp = vec3(0.0, 0.0, 1.0);
    vCol.a *= 1.0 - smoothstep(0.82, 1.0, f); vP = vec4(kind, fract(iC.z * 3.1), iF.z, 0.0);
    gl_Position = projectionMatrix * mv;
    return;
  }

  float grow = 1.0 - (1.0 - f) * (1.0 - f);
  float size = mix(iC.x, iC.y, grow);
  p.y = max(p.y, iD.z + size * 0.3);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = -mv.z;
  if (dist < 0.4 || dist > 1400.0) GONE

  // coverage control: nothing huge in front of the lens, nothing smaller than a pixel
  float lim = uMaxSize * dist / projectionMatrix[1][1];
  float near = smoothstep(0.7 + size * 0.2, 2.3 + size * 0.55, dist);
  size = min(size, lim);
  float alpha = iE.a * near;
  // expected screen area per sprite stays under uCover: big ones drop out one by one, the rest get denser
  float r2 = size * projectionMatrix[1][1] / dist; r2 *= r2;
  float mine = step(abs(iF.y - uFocus), 0.5);
  float keep = min(1.0, uCover * (1.0 + 4.5 * step(0.9, vSoft) + 2.0 * mine) / max(r2, 1e-6)), lot = 0.03 + 0.97 * fract(iC.z * 43.17 + iA.w * 7.31);
  alpha *= smoothstep(lot * 0.82, lot, keep) * mix(1.0, min(2.2, 1.0 / keep), 0.35 - 0.2 * vSoft);
  float h = p.y - iD.z;
  vLamp = textureLod(uAirMap, (p.xz - uAirRect.xy) * uAirRect.zw, 2.4).rgb;      // spray takes the colour of the lamp it drifts under
  // what the followed car itself throws up must not blind its driver: water strongly, smoke (owner + 0.25) a little
  if (abs(iF.y - uFocus) < 0.5) {
    float soft = step(0.1, fract(iF.y + 0.01));
    float keep = mix(uOwn * (1.0 - smoothstep(0.45, 1.5, h)), 0.75 * (1.0 - 0.6 * smoothstep(0.8, 2.2, h)), soft);
    alpha *= mix(keep, 1.0, smoothstep(9.0, 20.0, dist));
  }
  alpha *= smoothstep(0.0, 0.07, f) * (kind > 6.5 ? 1.0 - f * f : pow(1.0 - f, 1.25));
  if (alpha < 0.004) GONE

  // orientation: free rotation, or along the jet as seen from the car that threw it
  vec2 ax; float len = 1.0;
  if (iF.x > 0.0) {
    vec3 v = iB.xyz; v.xz *= -1.9; v.y += iD.y * t * 0.6;
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz; float q = length(vv.xy);
    ax = q > 0.001 ? vv.xy / q : vec2(1.0, 0.0);
    len = 1.0 + iF.x * q / max(length(vv), 0.001);
  } else { float r = iC.z + iC.w * t; ax = vec2(cos(r), sin(r)); }
  vec2 ay = vec2(-ax.y, ax.x);
  vec2 off = (ax * c.x * len + ay * c.y) * size;
  mv.xy += off;
  gl_Position = projectionMatrix * mv; fxFogAt(mv.xyz);

  float cell = floor(kind + 0.5);
  vec2 g = vec2(mod(cell, ${ATLAS_COLS}.0), floor(cell / ${ATLAS_COLS}.0));
  vUv = (g + 0.012 + (c * 0.5 + 0.5) * 0.976) / vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0);
  vL = vec3(dot(sunV.xy, ax), dot(sunV.xy, ay), sunV.z);
  vUp = vec3(dot(upV.xy, ax), dot(upV.xy, ay), upV.z);
  vH = (h + dot(off, upV.xy)) / max(0.12, size * 0.3);
  vAo = 0.6 + 0.4 * smoothstep(0.0, 2.2, h);
  vCol.a = min(alpha, 1.0);
  // light coming through the cloud toward the eye
  float fw = max(0.0, dot(normalize(mv.xyz), sunV)); 
  vP = vec4(cell, f * 0.95, iF.z * (cell > 6.5 ? 1.0 - f : exp(-t * 22.0)), pow(fw, 6.0));
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uAtlas;
uniform vec3 uSunCol, uSky, uGnd; varying vec3 vLamp;
varying vec2 vUv; varying vec4 vCol; varying vec3 vL, vUp; varying vec4 vP; varying float vH, vAo, vSoft;
${OUT_GLSL}
void main(){
  float kind = vP.x;
  if (kind > 9.5) { float q = max(0.0, 1.0 - vUv.y * vUv.y); fxOut(vCol.rgb * (uSunCol * 0.6 + uSky), vCol.a * q * q, 0.0); return; }
  if (kind > 7.5) {
    if (kind > 8.5 && (vUv.x * (0.6 + vP.y) + vUv.y > 0.55 || vUv.y < -0.9 + vP.y * vUv.x)) discard;
    fxOut(vCol.rgb * (uSunCol * vAo + uSky), vCol.a, 0.0); return;
  }
  vec4 s = texture2D(uAtlas, vUv, kind > 4.5 ? -0.5 : 0.6);
  float a = s.r * vCol.a * clamp(vH, 0.0, 1.0);
  if (vP.z > 0.0 && kind > 6.5) { // burning gas
    float core = s.r * s.r;
    fxOut(mix(vCol.rgb, vec3(1.0, 0.74, 0.4), core * 0.6) * vP.z * (0.35 + core), a, 1.0); return;
  }
  if (kind > 4.5) a = smoothstep(0.3, 0.55, s.r) * vCol.a * clamp(vH, 0.0, 1.0); // stones and turf are solid
  // the sprite is eaten away from its thin parts as it ages
  else a *= smoothstep(vP.y - 0.34 - 0.3 * vSoft, vP.y + 0.3, s.a * 0.72 + s.r * 0.5);
  a *= mix(1.0, smoothstep(0.02, 0.85, s.r), vSoft); // mist has no skin
  s.a = mix(s.a, 0.62, vSoft * 0.7);
  if (a < 0.003) discard;
  vec3 n = vec3((s.gb * 2.0 - 1.0) * (1.0 - 0.55 * vSoft), 0.0); n.z = sqrt(max(0.04, 1.0 - dot(n.xy, n.xy)));
  float d = dot(n, vL) * 0.5 + 0.5;
  vec3 sunC = mix(uSunCol, vec3(dot(uSunCol, vec3(0.2126, 0.7152, 0.0722))), 0.5); // light scattered many times inside loses its tint
  float sun = d * d * (0.55 + 0.6 * s.a) * vAo + vP.w * (1.35 - s.r) * 1.6;
  vec3 amb = mix(uGnd, uSky, dot(n, vUp) * 0.5 + 0.5) * (0.72 + 0.35 * s.a) * vAo;
  vec3 col = vCol.rgb * (sunC * sun + amb + vLamp * (0.9 + 0.8 * s.a) * (0.6 + 0.4 * vAo));
  col += vec3(1.0, 0.045, 0.03) * vP.z; // rear light inside the spray
  fxOut(col, min(a, 0.96), 0.0);
}`;

export class Particles {
  readonly pool: InstancePool; readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial;
  constructor(cap: number, env: EnvUniforms, atlas: THREE.Texture) {
    this.pool = new InstancePool(cap, 24, [['iA', 4], ['iB', 4], ['iC', 4], ['iD', 4], ['iE', 4], ['iF', 4]], QUAD);
    this.mat = new THREE.ShaderMaterial({
      name: 'fx-particles', vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...env, uAtlas: { value: atlas }, uWind: { value: new THREE.Vector2() }, uOwn: { value: 0.3 }, uMaxSize: { value: 0.7 }, uCover: { value: 0.05 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.pool.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'fx-particles';
  }
  /**
   * Spawn one sprite. `age` lets sub-frame births line up along the path of a fast car.
   */
  add(now: number, age: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number,
    s0: number, s1: number, rot: number, spin: number, drag: number, grav: number, ground: number, kind: number,
    r: number, g: number, b: number, a: number, stretch = 0, owner = -1, emission = 0, wind = 1) {
    const o = this.pool.take(now, life - age), q = this.pool.data;
    q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = now - age;
    q[o + 4] = vx; q[o + 5] = vy; q[o + 6] = vz; q[o + 7] = life;
    q[o + 8] = s0; q[o + 9] = s1; q[o + 10] = rot; q[o + 11] = spin;
    q[o + 12] = drag; q[o + 13] = grav; q[o + 14] = ground; q[o + 15] = kind;
    q[o + 16] = r; q[o + 17] = g; q[o + 18] = b; q[o + 19] = a;
    q[o + 20] = stretch; q[o + 21] = owner; q[o + 22] = emission; q[o + 23] = wind;
  }
  dispose() { this.pool.dispose(); this.mat.dispose(); }
}
