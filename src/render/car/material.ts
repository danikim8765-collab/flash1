/** One uber-material for every car body and one for every wheel, instanced across the fleet. */
import * as THREE from 'three';
import type { QualityTier } from '../../core/types';
import type { MeshData } from './mesh';
import { FLAP_PIVOT, HEAD, STEER_AXIS, STEER_PIVOT } from './body';

export type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };
const f = (v: number) => { const s = v.toFixed(5); return s.includes('.') ? s : s + '.0'; };
const v3 = (a: readonly number[]) => `vec3(${a.map(f).join(',')})`;

export function toGeometry(d: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
  const n = new THREE.InterleavedBuffer(d.normal, 4); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(n, 3, 0, true));
  g.setAttribute('aUv', new THREE.BufferAttribute(d.uv, 4, true));
  g.setAttribute('aMat', new THREE.BufferAttribute(d.mat, 4, true));
  g.setAttribute('aPart', new THREE.BufferAttribute(d.part, 4, true));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .4, .3), 3.2);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -2.5), new THREE.Vector3(1, 1.1, 3));
  return g;
}

/** Shared per-frame uniforms */
export interface CarUniforms { uLivery: { value: THREE.DataArrayTexture | null }; uFinish: { value: THREE.Vector4[] }; uDash: { value: THREE.Texture | null }; uTime: { value: number }; uDrops: { value: number } }

const BODY_VERT_HEAD = /* glsl */ `
attribute vec4 aUv; attribute vec4 aMat; attribute vec4 aPart;
attribute vec4 iA; // livery layer, seat, drs 0..1, steering wheel angle
attribute vec4 iB; // wing damage, hide mask (1 = head), wet, dirt
attribute vec4 iC; // rain light, rpm 0..1, gear, battery
uniform vec4 uFinish[10];
varying vec3 vL; varying vec4 vM; varying vec3 vO; varying vec4 vF; varying vec4 vS; varying vec4 vC; varying vec3 vON;
vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v*c + cross(k, v)*s + k*dot(k, v)*(1.0-c); }
`;
/** moves DRS flap, steering wheel + arms; collapses parts that are gone */
const PART_FN = /* glsl */ `
{
  float part = floor(aPart.x * 255.0 + 0.5);
  if (part == 1.0) { float a = iA.z * 0.62; vec2 q = PV.yz - vec2(${f(FLAP_PIVOT[0])}, ${f(FLAP_PIVOT[1])}); float c = cos(a), s = sin(a); PT(c, s) }
  else if (part == 2.0) { STEER }
  GONE
}`;
const bodyPos = PART_FN.replace('PV', 'transformed').replace('PT(c, s)', `transformed.yz = vec2(${f(FLAP_PIVOT[0])}, ${f(FLAP_PIVOT[1])}) + vec2(c*q.x + s*q.y, -s*q.x + c*q.y);`)
  .replace('STEER', `transformed = ${v3(STEER_PIVOT)} + rotAx(transformed - ${v3(STEER_PIVOT)}, ${v3(STEER_AXIS)}, iA.w * aPart.y);`)
  .replace('GONE', `if (part == 3.0 && iB.y > 0.5) transformed = ${v3(HEAD)};
  else if (iB.x > 0.35 && part >= 4.0 && part <= 7.0) {
    // which side breaks first depends on the car, so a damaged field does not look cloned
    float left = step(0.5, fract(iA.x * 0.5 + iA.y * 0.5 + 0.25));
    bool isL = part == 4.0 || part == 6.0; bool end = part < 5.5;
    if ((isL == (left > 0.5)) && (end || iB.x > 0.7)) transformed = vec3(isL ? 0.4 : -0.4, 0.1, 2.75);
  }`);
const bodyNor = /* glsl */ `
{
  float part = floor(aPart.x * 255.0 + 0.5);
  if (part == 1.0) { float a = iA.z * 0.62, c = cos(a), s = sin(a); objectNormal.yz = vec2(c*objectNormal.y + s*objectNormal.z, -s*objectNormal.y + c*objectNormal.z); }
  else if (part == 2.0) objectNormal = rotAx(objectNormal, ${v3(STEER_AXIS)}, iA.w * aPart.y);
}`;

const BODY_FRAG_HEAD = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uLivery; uniform sampler2D uDash; uniform float uTime; uniform float uDrops;
varying vec3 vL; varying vec4 vM; varying vec3 vO; varying vec4 vF; varying vec4 vS; varying vec4 vC; varying vec3 vON;
float cAO; vec3 cGlow; float cCoat;
float hash21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
vec2 carPlane(){ vec3 a = abs(vON); return a.y > a.x && a.y > a.z ? vO.xz : a.x > a.z ? vO.zy : vO.xy; }
`;
const BODY_MAP = /* glsl */ `
float kind = floor(vM.z * 255.0 + 0.5);
float cRough = vM.x, cMetal = vM.y; cAO = vM.w; cGlow = vec3(0.0); cCoat = 0.0;
float wet = vS.x, dirt = vS.y;
if (kind == 5.0) { // steering wheel display
  vec2 q = vL.xy; vec3 c = texture2D(uDash, vec2(q.x * 0.402, q.y * 0.5)).rgb;
  vec2 g = (q - vec2(0.36, 0.14)) / vec2(0.28, 0.62);
  if (g.x > 0.0 && g.x < 1.0 && g.y > 0.0 && g.y < 1.0) c += texture2D(uDash, vec2((clamp(vC.z, 0.0, 8.0) + g.x) * 0.109375, 0.5859 + g.y * 0.3125)).rgb;
  if (q.y > 0.86 && q.y < 0.95 && q.x > 0.06 && q.x < 0.06 + 0.88 * vC.w) c = vec3(0.1, 0.9, 0.45);
  diffuseColor.rgb = vec3(0.01); cGlow = c * 1.6;
} else if (kind == 6.0) { // shift lights
  float i = floor(vL.x * 15.0), on = step((i + 0.5) / 15.0, (vC.y - 0.62) / 0.36), d = length((fract(vec2(vL.x * 15.0, vL.y)) - 0.5) * vec2(1.0, 0.9));
  vec3 c = i < 5.0 ? vec3(0.05, 1.0, 0.25) : i < 10.0 ? vec3(1.0, 0.08, 0.05) : vec3(0.15, 0.25, 1.0);
  diffuseColor.rgb = vec3(0.02); cGlow = c * on * (1.0 - smoothstep(0.36, 0.5, d)) * 1.7;
} else {
  diffuseColor.rgb = texture(uLivery, vL).rgb;
  if (kind == 8.0) { // halo: painted outside, matte black where it faces the driver
    vec3 toHead = vec3(0.0, 0.79, 0.30) - vO; float inn = smoothstep(0.0, 0.35, dot(vON, toHead) / max(length(vON) * length(toHead), 1e-4));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.0062, 0.0068), inn); kind = inn > 0.5 ? 2.0 : 0.0; if (inn > 0.5) { cRough = 0.72; cMetal = 0.0; }
  }
  if (kind == 0.0) {
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)), bare = 1.0 - smoothstep(0.0048, 0.0070, lum);
    // helmets bring their own roughness through vM.x (≠ 0.30)
    float own = step(0.02, abs(vM.x - 0.30));
    cRough = mix(mix(vF.x, vM.x, own), 0.44, bare); cMetal = mix(vF.y * (1.0 - own), 0.0, bare); cCoat = vF.z * (1.0 - bare);
    if (bare > 0.5) kind = 1.0;
  }
  if (kind == 1.0) { // 2×2 twill, only where it can be resolved
    vec2 q = carPlane() * 230.0; float w = max(fwidth(q.x), fwidth(q.y)), fade = 1.0 - smoothstep(0.25, 0.8, w);
    if (fade > 0.0) { vec2 c = floor(q); float t = step(1.0, mod(c.x + c.y, 4.0) * 0.5); float s = t > 0.5 ? fract(q.x) : fract(q.y); float k = (t * 0.7 + 0.3) * (0.55 + 0.9 * s * (1.0 - s) * 2.0); diffuseColor.rgb *= mix(1.0, 0.55 + 1.1 * k, fade); cRough += (0.12 - 0.22 * t) * fade; }
  } else if (kind == 4.0) { vec2 q = abs(fract(vO.xy * vec2(110.0, 95.0)) - 0.5); float led = 1.0 - smoothstep(0.26, 0.42, length(q)); cGlow = vec3(1.0, 0.03, 0.02) * vC.x * (2.0 + 9.0 * led); diffuseColor.rgb = mix(vec3(0.012, 0.002, 0.002), vec3(0.10, 0.004, 0.004), led); }
  else if (kind == 7.0) { diffuseColor.rgb = vec3(0.004); cAO *= 0.25; }
  // road film: collects low and towards the rear
  float low = (1.0 - smoothstep(0.05, 0.62, vO.y)) * (1.0 - 0.35 * smoothstep(-2.0, 1.5, vO.z));
  if (dirt > 0.01 && kind != 4.0) { float n = 0.55 + 0.45 * hash21(floor(carPlane() * 90.0)); float k = dirt * low * n * 0.55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.040, 0.034), k); cRough = mix(cRough, 0.75, k); cCoat *= 1.0 - k; }
  if (wet > 0.01) { float porous = smoothstep(0.35, 0.8, cRough); diffuseColor.rgb *= 1.0 - wet * mix(0.12, 0.45, porous); cRough = mix(cRough, mix(0.12, 0.32, porous), wet * 0.8); }
}
`;
const DROPS = /* glsl */ `
#ifdef CAR_DROPS
if (uDrops > 0.02 && kind < 4.0) {
  vec2 q = carPlane() * 62.0; q.y += 0.0; float w = max(fwidth(q.x), fwidth(q.y)); float fade = 1.0 - smoothstep(0.35, 0.9, w);
  if (fade > 0.0) { vec2 c = floor(q), l = fract(q) - 0.5; float h = hash21(c); l += (vec2(hash21(c + 7.1), hash21(c + 3.7)) - 0.5) * 0.5; float r = 0.10 + 0.26 * h, d = length(l); 
    if (h < uDrops * 0.8 && d < r) { vec3 up = abs(normal.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), tx = normalize(cross(up, normal)), ty = cross(normal, tx); normal = normalize(normal + (tx * l.x + ty * l.y) * (d / r) * 1.6 * fade); cRough = mix(cRough, 0.05, fade); } }
}
#endif
`;

export function bodyMaterial(tier: QualityTier, u: CarUniforms, opts: { coat?: boolean } = {}): THREE.MeshStandardMaterial {
  const coat = opts.coat ?? (tier === 'high' || tier === 'ultra');
  const m = coat ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .05 }) : new THREE.MeshStandardMaterial();
  m.roughness = 1; m.metalness = 1; m.color.set(0xffffff); m.emissive.set(0xffffff);
  m.name = 'car-body';
  if (tier !== 'low') m.defines = { ...m.defines, CAR_DROPS: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + BODY_VERT_HEAD)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;' + bodyNor + '\nvON = objectNormal;')
      .replace('#include <begin_vertex>', `vec3 transformed = position;${bodyPos}
vO = transformed; vL = vec3(mix(aUv.xy, aUv.zw, iA.y), iA.x); vM = aMat; vF = uFinish[int(iA.x + 0.5)]; vS = vec4(iB.z, iB.w, 0.0, 0.0); vC = iC;`);
    s.fragmentShader = patchFrag(s.fragmentShader, BODY_FRAG_HEAD, BODY_MAP, DROPS)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = cCoat;\n#endif');
  };
  m.customProgramCacheKey = () => 'flash-car-body-' + coat + '-' + tier;
  return m;
}

function patchFrag(src: string, head: string, map: string, afterNormal: string) {
  return src.replace('#include <common>', '#include <common>\n' + head)
    .replace('#include <map_fragment>', map)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(cRough, 0.03, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + afterNormal + '\nroughnessFactor = clamp(cRough, 0.03, 1.0);')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = cGlow;')
    .replace('#include <aomap_fragment>', /* glsl */ `
      reflectedLight.indirectDiffuse *= cAO;
      { float ndv = saturate(dot(normal, normalize(vViewPosition))); float so = saturate(pow(max(ndv + cAO, 1e-3), exp2(-16.0 * roughnessFactor - 1.0)) - 1.0 + cAO); reflectedLight.indirectSpecular *= so;
        reflectedLight.directDiffuse *= mix(1.0, cAO, 0.35);
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect *= so;
      #endif
      }`);
}

const WHEEL_VERT_HEAD = /* glsl */ `
attribute vec4 aUv; attribute vec4 aMat; attribute vec4 aPart;
attribute vec4 iA; // spin angle, blur 0..1, disc glow, wear
attribute vec4 iB; // compound rgb, tread type 0 slick .5 inter 1 wet
attribute vec4 iC; // accent rgb, wet
varying vec4 vM; varying vec2 vT; varying vec3 vO; varying vec4 vA; varying vec4 vB; varying vec4 vC;
`;
const WHEEL_FRAG_HEAD = /* glsl */ `
uniform sampler2D uWheel; uniform sampler2D uWheelAvg;
varying vec4 vM; varying vec2 vT; varying vec3 vO; varying vec4 vA; varying vec4 vB; varying vec4 vC;
float cAO; vec3 cGlow; float cCoat;
`;
const WHEEL_MAP = /* glsl */ `
float kind = floor(vM.z * 255.0 + 0.5), cRough = vM.x, cMetal = vM.y; cAO = vM.w; cGlow = vec3(0.0); cCoat = 0.0;
float wet = vC.w, rad = length(vO.yz);
float hh = clamp(vA.z, 0.0, 1.25); vec3 hot = vec3(1.0, 0.11, 0.010) * hh * hh * 0.36 + vec3(1.0, 0.34, 0.05) * hh * hh * hh * hh * 0.20;
if (kind <= 2.0) {
  vec4 t = mix(texture2D(uWheel, vec2(vT.x * 2.0, vT.y)), texture2D(uWheelAvg, vec2(0.5, vT.y)), vA.y);
  vec3 base = pow(max(vec3(t.r), vec3(1e-4)), vec3(2.2));
  if (kind == 0.0) {
    float groove = t.b * step(0.25, vB.w) * mix(0.75, 1.0, vB.w);
    // scrubbed surface turns grey-brown and dull, fresh rubber keeps a sheen
    base = mix(base, vec3(0.030, 0.028, 0.026), 0.35 + 0.65 * vA.w); cRough = mix(0.62, 0.95, vA.w);
    base *= 1.0 - 0.85 * groove; cAO *= 1.0 - 0.6 * groove;
  } else if (kind == 1.0) {
    vec3 cc = vB.rgb; base = mix(base * 0.8, cc, t.g * 0.92); cRough = mix(0.82, 0.55, t.g);
  } else {
    base = mix(base, vC.rgb, t.a); cMetal = mix(cMetal, 0.1, t.a);
    float gap = t.b; base *= 1.0 - 0.93 * gap; cMetal *= 1.0 - gap; cRough = mix(cRough, 0.9, gap); cAO *= 1.0 - 0.7 * gap;
    cGlow = hot * gap * gap * smoothstep(0.06, 0.10, rad) * (1.0 - smoothstep(0.12, 0.20, rad)) * mix(0.75, 1.5, vA.y);
  }
  diffuseColor.rgb = base;
} else if (kind == 3.0) diffuseColor.rgb = vec3(0.011);
else if (kind == 4.0) { diffuseColor.rgb = vec3(0.03, 0.028, 0.027); cGlow = hot; }
else if (kind == 5.0) diffuseColor.rgb = vC.rgb * 0.9;
else if (kind == 6.0) { diffuseColor.rgb = vec3(0.07); cGlow = hot * 0.10 * (1.0 - smoothstep(-0.08, 0.02, vO.x)); }
else diffuseColor.rgb = vec3(0.002);
if (wet > 0.01 && kind != 4.0) { diffuseColor.rgb *= 1.0 - 0.4 * wet; cRough = mix(cRough, 0.26, wet * 0.8); }
`;
export interface WheelUniforms { uWheel: { value: THREE.Texture }; uWheelAvg: { value: THREE.Texture } }
export function wheelMaterial(u: WheelUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff }); m.name = 'car-wheel';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    const rot = 'float wc = cos(iA.x), ws = sin(iA.x);';
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WHEEL_VERT_HEAD)
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal; ${rot} float isSpin = step(0.5, aPart.x);
if (isSpin > 0.5) objectNormal.yz = vec2(wc*objectNormal.y - ws*objectNormal.z, ws*objectNormal.y + wc*objectNormal.z);`)
      .replace('#include <begin_vertex>', `vec3 transformed = position;
{ float pt = floor(aPart.x * 255.0 + 0.5); if (pt == 254.0) transformed.x -= 0.028 * smoothstep(0.35, 0.9, iA.y); }
vO = transformed;
if (isSpin > 0.5) transformed.yz = vec2(wc*transformed.y - ws*transformed.z, ws*transformed.y + wc*transformed.z);
vM = aMat; vT = aUv.xy; vA = iA; vB = iB; vC = iC;`);
    s.fragmentShader = patchFrag(s.fragmentShader, WHEEL_FRAG_HEAD, WHEEL_MAP, '');
  };
  m.customProgramCacheKey = () => 'flash-car-wheel';
  return m;
}
