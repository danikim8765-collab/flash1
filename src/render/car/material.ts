/** One uber-material for every car body and one for every wheel, instanced across the fleet. */
import * as THREE from 'three';
import type { QualityTier } from '../../core/types';
import type { MeshData } from './mesh';
import { shapes } from './assets';
import { CHARGE, CHARGE_Z, FLAP_TURN, HEAD } from './shape';
import { FITTED, SHAPE_AT } from './shapes';
import { STEERING_GLSL, STEER_PIVOT } from './arms';
import { SW } from './layout';
import { HERO_COLOR, HERO_FRAG, HERO_LIFT, HERO_MAP, HERO_NORMAL, HERO_VERT, type HeroUniforms } from './hero/surface';
import { HERO_WHEEL } from './hero/wheel';
import { WRECK_FRAG_HEAD, WRECK_MAP, WRECK_NORMAL, WRECK_VERT } from './wreck';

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
  if (d.fx) g.setAttribute('aFx', new THREE.BufferAttribute(d.fx, 4, true)); if (d.col) g.setAttribute('aCol', new THREE.BufferAttribute(d.col, 4, true));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .4, .3), 3.2);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-1, 0, -2.5), new THREE.Vector3(1, 1.1, 3));
  return g;
}

/** Shared per-frame uniforms */
export interface CarUniforms { uLivery: { value: THREE.DataArrayTexture | null }; uFinish: { value: THREE.Vector4[] }; uDash: { value: THREE.Texture | null }; uTime: { value: number }; uDrops: { value: number };
  /** light of the street (engine/lightmaps.ts): walls of signs, pools under the lamps, (lap length, distance of the walls, strength of the walls, of the pools) */
  uNeon: THREE.IUniform; uPool: THREE.IUniform; uStreet: { value: THREE.Vector4 };
  /** marks of the crashes (wreck.ts) */
  uDmg: { value: THREE.Texture | null };
  /** shapes of the parts of the garage (assets.ts) */
  uShape: { value: THREE.Texture | null } }
let dark: { neon: THREE.DataArrayTexture; pool: THREE.DataTexture } | null = null;
/** no street around the car: black textures of the right kind, strength 0 */
export function streetUniforms(): Pick<CarUniforms, 'uNeon' | 'uPool' | 'uStreet' | 'uDmg' | 'uShape'> {
  if (!dark) { dark = { neon: new THREE.DataArrayTexture(new Uint8Array(8), 1, 1, 2), pool: new THREE.DataTexture(new Uint8Array(4), 1, 1) }; dark.neon.needsUpdate = dark.pool.needsUpdate = true; }
  return { uNeon: { value: dark.neon }, uPool: { value: dark.pool }, uStreet: { value: new THREE.Vector4(1, 13, 0, 0) }, uDmg: { value: null }, uShape: { value: shapes().texture } };
}

/**
 * The parts of the garage: moves a vertex to its place on the part this car has on. iB.y = 1 if the head is hidden + 2 * the number of
 * the kit (data/parts.ts, kitCode).
 */
const HERO_SHAPE = /* glsl */ `${FITTED}
int fitted(int slot){ return kitPart(int(iB.y + 0.5) >> 1, slot); }
bool shape(inout vec3 p, inout vec3 n, out float shade, out float surf){ shade = 1.0; surf = 0.0; return false; }
`; // the close-up model is built with its parts on
const SHAPE_VERT = () => /* glsl */ `
uniform highp sampler2D uShape;${shapes().glsl}${SHAPE_AT}${FITTED}
int fitted(int slot){ return kitPart(int(iB.y + 0.5) >> 1, slot); }
bool shape(inout vec3 p, inout vec3 n, out float shade, out float surf){
  int k = int(aPart.z * 255.0 + 0.5) + 256 * int(aPart.w * 255.0 + 0.5); if (k == 0) return false;
  int slot = int(aPart.y * 255.0 + 0.5), v = fitted(slot); if (v == 0) return false;
  ivec2 at = shapeAt(slot, k, v); vec4 a = texelFetch(uShape, at, 0), b = texelFetch(uShape, at + ivec2(1, 0), 0);
  p = a.xyz; n = b.xyz; shade = a.w; surf = b.w; return true;
}
`;
const BODY_VERT_HEAD = /* glsl */ `
attribute vec4 aUv; attribute vec4 aMat; attribute vec4 aPart;
attribute vec4 iA; // livery layer, seat, drs 0..1, steering wheel angle
attribute vec4 iB; // row in the table of damage + 1 (0 = in one piece), hide mask (1 = head) + parts of the garage, wet, dirt
attribute vec4 iC; // rain light, rpm 0..1, gear + 16 * km/h + 8192 * lap, battery
attribute vec4 iD; // lap distance, offset from the centre line, direction of the road (x, z)
varying vec4 vD; varying float vH;
uniform vec4 uFinish[12];
varying vec3 vL; varying vec4 vM; varying vec3 vO; varying vec4 vF; varying vec4 vS; varying vec4 vC; varying vec3 vON; varying vec3 vWing;
vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v*c + cross(k, v)*s + k*dot(k, v)*(1.0-c); }
${STEERING_GLSL}
/** hinge of the flap (y, z) and how far it opens */
const vec3 HINGE[${FLAP_TURN.length}] = vec3[${FLAP_TURN.length}](${FLAP_TURN.map(v3).join(', ')});
`;
/** moves DRS flap, steering wheel + arms; hides the head */
const PART_FN = /* glsl */ `
{
  float part = floor(aPart.x * 255.0 + 0.5);
  if (part == 1.0) { vec3 hg = HINGE[fitted(3)]; float a = iA.z * hg.z; vec2 q = PV.yz - hg.xy; float c = cos(a), s = sin(a); PT(c, s) }
  GONE
}`;
const bodyPos = PART_FN.replace('PV', 'transformed').replace('PT(c, s)', `transformed.yz = hg.xy + vec2(c*q.x + s*q.y, -s*q.x + c*q.y);`)
  .replace('GONE', `if (part == 3.0 && mod(iB.y, 2.0) > 0.5) transformed = ${v3(HEAD)};`);
const bodyNor = /* glsl */ `
{
  float part = floor(aPart.x * 255.0 + 0.5);
  if (part == 1.0) { float a = iA.z * HINGE[fitted(3)].z, c = cos(a), s = sin(a); objectNormal.yz = vec2(c*objectNormal.y + s*objectNormal.z, -s*objectNormal.y + c*objectNormal.z); }
  else if (part == 2.0) steerDriver(kP, objectNormal, iA.w, aPart.y);
}`;

const BODY_FRAG_HEAD = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uNeon; uniform sampler2D uPool; uniform vec4 uStreet; varying vec4 vD; varying float vH;
const vec2 CHARGE[4] = vec2[4](${CHARGE.slice(1, 5).map((c) => `vec2(${c.map(f).join(',')})`).join(', ')});
uniform sampler2DArray uLivery; uniform sampler2D uDash; uniform float uTime; uniform float uDrops;
varying vec3 vL; varying vec4 vM; varying vec3 vO; varying vec4 vF; varying vec4 vS; varying vec4 vC; varying vec3 vON; varying vec3 vWing;
float cAO; vec3 cGlow; float cCoat;
float hash21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float dashIdx(float d){ return d < 0.5 ? 10.0 : d; }
vec3 dashDigit(vec2 q, vec2 o, vec2 s, float i, vec2 dx, vec2 dy){
  vec2 g = (q - o) / s; if (g.x < 0.0 || g.x > 1.0 || g.y < 0.0 || g.y > 1.0) return vec3(0.0);
  vec2 k = vec2(0.0703125, 0.375); return textureGrad(uDash, vec2((clamp(i, 0.0, 10.0) + g.x) * k.x, 0.5859 + g.y * k.y), dx / s * k, dy / s * k).rgb;
}
/** the walls of light along the street as area lights: what a ray in track space (left, up, along) meets */
vec3 wallLight(vec3 r, float h, float lod){
  float sg = r.x > 0.0 ? 1.0 : -1.0, k = min((uStreet.y - sg * vD.y) / max(abs(r.x), 0.03), 240.0), y = (h + r.y * k) / 32.0;
  vec3 q = textureLod(uNeon, vec3((vD.x + r.z * k) / uStreet.x, max(y, 0.02), sg > 0.0 ? 0.0 : 1.0), lod).rgb;
  return q * q * 30.0 * (1.0 - smoothstep(0.7, 1.0, y)) * smoothstep(-0.06, 0.02, y) * (1.0 - smoothstep(110.0, 240.0, k));
}
vec3 street(vec3 n, vec3 v, float rough, float metal, float coat, vec3 alb){
  vec3 T = vec3(vD.z, 0.0, vD.w), B = vec3(vD.w, 0.0, -vD.z), R = reflect(-v, n);
  vec3 nt = vec3(dot(n, B), n.y, dot(n, T)), rt = vec3(dot(R, B), R.y, dot(R, T)); float ndv = max(dot(n, v), 0.0), fr = pow(1.0 - ndv, 5.0);
  vec3 pool = texture2D(uPool, vec2(vD.x / uStreet.x, vD.y / 96.0 + 0.5)).rgb * uStreet.w;
  // whole wall, blurred, for the matt part; its picture for the lacquer
  vec3 dif = wallLight(normalize(nt + vec3(0.0, 0.12, 0.0)), vH, 5.5) * uStreet.z * 0.16 * (0.25 + 0.75 * abs(nt.x)) + pool * (0.22 + 0.58 * max(n.y, 0.0));
  float lodB = 1.5 + rough * 6.0; vec3 F0 = mix(vec3(0.04), alb, metal), F = F0 + (1.0 - F0) * fr * (1.0 - rough);
  vec3 spec = wallLight(rt, vH, lodB) * F * mix(1.0, 0.35, rough);
  if (coat > 0.01) spec += wallLight(rt, vH, 1.0) * (0.045 + 0.955 * fr) * coat;
  spec /= 1.0 + 0.35 * max(spec.r, max(spec.g, spec.b));
  return alb * (1.0 - metal) * dif + spec * uStreet.z * 0.8;
}
vec2 carPlane(){ vec3 a = abs(vON); return a.y > a.x && a.y > a.z ? vO.xz : a.x > a.z ? vO.zy : vO.xy; }
`;
const BODY_MAP = (/* glsl */ `
float kind = floor(vM.z * 255.0 + 0.5);
float cRough = vM.x, cMetal = vM.y; cAO = vM.w; cGlow = vec3(0.0); cCoat = 0.0;
float wet = vS.x, dirt = vS.y;
if (kind == 5.0) { // steering wheel display: iC.z packs gear + 16 * km/h + 8192 * lap
  vec2 q = vL.xy; float pk = floor(vC.z + 0.5), gear = mod(pk, 16.0), kmh = mod(floor(pk / 16.0), 512.0), lap = floor(pk / 8192.0), bat = floor(clamp(vC.w, 0.0, 0.99) * 100.0);
  vec2 dx = dFdx(q), dy = dFdy(q); vec3 c = textureGrad(uDash, vec2(q.x * 0.4023, q.y * 0.5), dx * vec2(0.4023, 0.5), dy * vec2(0.4023, 0.5)).rgb;
  c += dashDigit(q, vec2(0.375, 0.20), vec2(0.25, 0.62), gear, dx, dy);
  if (kmh > 99.5) c += dashDigit(q, vec2(0.030, 0.22), vec2(0.100, 0.40), dashIdx(floor(kmh / 100.0)), dx, dy);
  if (kmh > 9.5) c += dashDigit(q, vec2(0.130, 0.22), vec2(0.100, 0.40), dashIdx(mod(floor(kmh / 10.0), 10.0)), dx, dy);
  c += dashDigit(q, vec2(0.230, 0.22), vec2(0.100, 0.40), dashIdx(mod(kmh, 10.0)), dx, dy);
  if (lap > 9.5) c += dashDigit(q, vec2(0.80, 0.17), vec2(0.070, 0.26), dashIdx(mod(floor(lap / 10.0), 10.0)), dx, dy);
  c += dashDigit(q, vec2(0.87, 0.17), vec2(0.070, 0.26), dashIdx(mod(lap, 10.0)), dx, dy);
  vec3 bc = bat < 15.0 ? vec3(1.0, 0.25, 0.1) : vec3(0.35, 1.0, 0.6);
  if (bat > 9.5) c += bc * dashDigit(q, vec2(0.68, 0.48), vec2(0.085, 0.32), dashIdx(floor(bat / 10.0)), dx, dy);
  c += bc * dashDigit(q, vec2(0.765, 0.48), vec2(0.085, 0.32), dashIdx(mod(bat, 10.0)), dx, dy);
  if (q.y > 0.89 && q.y < 0.97 && q.x > 0.06 && q.x < 0.06 + 0.88 * vC.w) c = bc * 0.9;
  diffuseColor.rgb = vec3(0.01); cGlow = c * 1.6;
} else if (kind == 6.0) { // shift lights
  float i = floor(vL.x * 15.0), on = step((i + 0.5) / 15.0, (vC.y - 0.62) / 0.36), d = length((fract(vec2(vL.x * 15.0, vL.y)) - 0.5) * vec2(1.0, 0.9));
  vec3 c = i < 5.0 ? vec3(0.05, 1.0, 0.25) : i < 10.0 ? vec3(1.0, 0.08, 0.05) : vec3(0.15, 0.25, 1.0);
  diffuseColor.rgb = vec3(0.02); cGlow = c * on * (1.0 - smoothstep(0.36, 0.5, d)) * 1.7;
} else if (kind > 8.5 && kind < 12.5) { // charge of the battery: a row of cells that empties from the back
  int b = int(kind - 8.5); float len = CHARGE[b].x, u = (CHZ - vO.z) / len, cells = floor(len / 0.04 + 0.5), q = fract(u * cells), w = fwidth(u * cells);
  vec3 c = b == 0 ? vec3(0.45, 1.0, 0.06) : b == 1 ? vec3(0.04, 0.30, 1.0) : b == 2 ? vec3(1.0, 0.10, 0.75) : vec3(0.12, 0.85, 1.0);
  float cell = mix(smoothstep(0.08, 0.08 + w, q) * (1.0 - smoothstep(0.80, 0.80 + w, q)), 0.72, smoothstep(0.3, 1.0, w));
  diffuseColor.rgb = vec3(0.006); cGlow = c * cell * (vC.w >= floor(u * cells) / cells + 0.02 ? 1.15 : 0.03);
} else {
  diffuseColor.rgb = texture(uLivery, vL).rgb;
  HERO_COLOR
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
  HERO_MAP
  if (kind == 1.0 && !CAR_HERO) { // 2×2 twill, only where it can be resolved
    vec2 q = carPlane() * 230.0; float w = max(fwidth(q.x), fwidth(q.y)), fade = 1.0 - smoothstep(0.25, 0.8, w);
    if (fade > 0.0) { vec2 c = floor(q); float t = step(1.0, mod(c.x + c.y, 4.0) * 0.5); float s = t > 0.5 ? fract(q.x) : fract(q.y); float k = (t * 0.7 + 0.3) * (0.55 + 0.9 * s * (1.0 - s) * 2.0); diffuseColor.rgb *= mix(1.0, 0.55 + 1.1 * k, fade); cRough += (0.12 - 0.22 * t) * fade; }
  } else if (kind == 4.0) { vec2 q = abs(fract(vO.xy * vec2(110.0, 95.0)) - 0.5); float led = 1.0 - smoothstep(0.26, 0.42, length(q)); cGlow = vec3(1.0, 0.03, 0.02) * vC.x * (2.0 + 9.0 * led); diffuseColor.rgb = mix(vec3(0.012, 0.002, 0.002), vec3(0.10, 0.004, 0.004), led); }
  else if (kind == 7.0) { diffuseColor.rgb = vec3(0.004); cAO *= 0.25; }
  // the tub is dark, not a hole: light bounces down the opening
  if (kind == 2.0 && abs(vO.x) < 0.24 && vO.y > 0.28 && vO.y < 0.74 && vO.z > -0.14 && vO.z < 1.02) cAO = max(cAO, 0.42);
  // Rest-space weave stays attached to the moving fabric. Fade thread detail
  // before the spacing falls below a pixel, leaving only the gathered folds.
  if (vWing.z < -0.5) {
    vec2 q = vWing.xy;
    float seam = abs(q.x - 0.006);
    float width = max(fwidth(q.x), fwidth(q.y));
    float gather = 1.0 - smoothstep(0.0, 0.006, abs(q.y - 0.396));
    gather += 0.85 * (1.0 - smoothstep(0.0, 0.005, abs(q.y - 0.420)));
    vec2 thread = fract(vec2(q.x + q.y, q.x - q.y) * 345.0) - 0.5;
    float weave = 0.09 - 0.54 * dot(thread, thread);
    float stitch = smoothstep(0.0006,0.0012,seam) - smoothstep(0.0012,0.002,seam);
    float detail = (1.0 - smoothstep(0.00055,0.0016,width)) * (1.0 - smoothstep(0.42,0.438,q.y));
    diffuseColor.rgb *= 1.0 - gather*0.24 + detail * (weave + stitch*0.19);
  }
  // steering wheel and gloves: a little bounce light in the tub, and the display lights them at night
  if (vS.z > 0.5) { cAO = max(cAO, 0.6); vec3 dv = vO - STEERP; cGlow += (diffuseColor.rgb + 0.012) * vec3(0.55, 0.8, 1.0) * 0.5 * exp(-dot(dv, dv) * 55.0); }
  WRECK
  // a strip of light along the trailing edge of the flap, for as long as the wing is open
  if (vWing.z > 0.02) cGlow += vec3(0.10, 1.0, 0.36) * vWing.z * 6.0 * smoothstep(0.045, 0.02, distance(vWing.xy, vec2(0.006, -0.001)));
  // road film: collects low and towards the rear
  float low = (1.0 - smoothstep(0.05, 0.62, vO.y)) * (1.0 - 0.35 * smoothstep(-2.0, 1.5, vO.z));
  if (dirt > 0.01 && kind != 4.0) { float n = 0.55 + 0.45 * hash21(floor(carPlane() * 90.0)); float k = dirt * low * n * 0.55; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.040, 0.034), k); cRough = mix(cRough, 0.75, k); cCoat *= 1.0 - k; }
  if (wet > 0.01) { float porous = smoothstep(0.35, 0.8, cRough); diffuseColor.rgb *= 1.0 - wet * mix(0.12, 0.45, porous); cRough = mix(cRough, mix(0.12, 0.32, porous), wet * 0.8); }
}
`).replace('STEERP', v3(STEER_PIVOT)).replace('CHZ', f(CHARGE_Z)).replace('WRECK', () => WRECK_MAP);
const DROPS = /* glsl */ `
#ifdef CAR_DROPS
if (uDrops > 0.02 && kind < 4.0) {
  vec2 q = carPlane() * 62.0; q.y += 0.0; float w = max(fwidth(q.x), fwidth(q.y)); float fade = 1.0 - smoothstep(0.35, 0.9, w);
  if (fade > 0.0) { vec2 c = floor(q), l = fract(q) - 0.5; float h = hash21(c); l += (vec2(hash21(c + 7.1), hash21(c + 3.7)) - 0.5) * 0.5; float r = 0.10 + 0.26 * h, d = length(l); 
    if (h < uDrops * 0.8 && d < r) { vec3 up = abs(normal.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), tx = normalize(cross(up, normal)), ty = cross(normal, tx); normal = normalize(normal + (tx * l.x + ty * l.y) * (d / r) * 1.6 * fade); cRough = mix(cRough, 0.05, fade); } }
}
#endif
`;

/** `hero`: for the close-up model (hero/), whose meshes have `aFx` and `aCol` */
export function bodyMaterial(tier: QualityTier, u: CarUniforms, opts: { coat?: boolean; hero?: HeroUniforms } = {}): THREE.MeshStandardMaterial {
  const hero = opts.hero, coat = opts.coat ?? (tier === 'high' || tier === 'ultra');
  const m = coat ? new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .05 }) : new THREE.MeshStandardMaterial();
  m.roughness = 1; m.metalness = 1; m.color.set(0xffffff); m.emissive.set(0xffffff);
  m.name = 'car-body';
  if (tier !== 'low') m.defines = { ...m.defines, CAR_DROPS: '' };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, hero);
    if (hero) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n' + HERO_LIFT);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + BODY_VERT_HEAD + (hero ? HERO_VERT + HERO_SHAPE : SHAPE_VERT()) + WRECK_VERT)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, kP = position; float kShade = 1.0, kSurf = 0.0; bool kOn = shape(kP, objectNormal, kShade, kSurf);' + bodyNor + '\nvON = objectNormal; vec3 transformed = kP;' + bodyPos + '\nvO = transformed; float dentK = 0.0; if (iB.x > 0.5) crash(transformed, objectNormal, dentK);')
      .replace('#include <begin_vertex>', `vL = vec3(mix(aUv.xy, aUv.zw, iA.y), iA.x); vM = aMat; if (kOn) { vM.w = kShade; if (kSurf > 0.5) { int q = int(kSurf + 0.5) - 1; vM = vec4(float((q >> 5) & 31) / 31.0, float((q >> 10) & 31) / 31.0, float(q >> 15) / 255.0, kShade); q &= 31; vL.xy = (vec2(${f(SW.x)}, ${f(SW.y)}) + (vec2(float(q % ${SW.cols}), float(q / ${SW.cols})) + 0.5) * ${f(SW.size)}) / 1024.0; } } vF = uFinish[int(iA.x + 0.5)]; vS = vec4(iB.z, iB.w, floor(aPart.x * 255.0 + 0.5) == 2.0 ? 1.0 : -dentK, iB.x); vC = iC; vWing = vec3(kP.yz - HINGE[fitted(3)].xy, floor(aPart.x * 255.0 + 0.5) == 1.0 ? iA.z : 0.0); // Sleeves need no flap coordinates, reuse the varying for cloth.
        if (vS.z > 0.5 && aPart.y < 0.99) vWing = vec3(abs(position.x) - 0.126, aPart.y * 0.51, -1.0);
        ${hero ? 'vFx = aFx; vCol = aCol;' : ''} vD = iD; vH = transformed.y; { vec2 fw = normalize(vec2(instanceMatrix[2].x, instanceMatrix[2].z + 1e-4)); vec2 o = fw * transformed.z + vec2(fw.y, -fw.x) * transformed.x; vD.x += dot(o, iD.zw); vD.y += dot(o, vec2(iD.w, -iD.z)); }`);
    s.fragmentShader = patchFrag(s.fragmentShader, `#define CAR_HERO ${!!hero}\n` + BODY_FRAG_HEAD + WRECK_FRAG_HEAD + (hero ? HERO_FRAG : ''), BODY_MAP.replace('HERO_COLOR', hero ? HERO_COLOR : '').replace('HERO_MAP', hero ? HERO_MAP : ''), (hero ? HERO_NORMAL : '') + WRECK_NORMAL + DROPS)
      .replace('totalEmissiveRadiance = cGlow;', 'totalEmissiveRadiance = cGlow;\nif (uStreet.z + uStreet.w > 0.01) totalEmissiveRadiance += street(inverseTransformDirection(normal, viewMatrix), inverseTransformDirection(normalize(vViewPosition), viewMatrix), clamp(cRough, 0.05, 1.0), cMetal, cCoat, diffuseColor.rgb) * mix(0.25, 1.0, cAO);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = cCoat;\n#endif')
      .replace('#include <clearcoat_normal_fragment_maps>', hero ? '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = coatN;\n#endif' : '#include <clearcoat_normal_fragment_maps>');
  };
  m.customProgramCacheKey = () => 'flash-car-body-' + coat + '-' + tier + (hero ? '-hero' : '');
  return m;
}

/** shadows of bent cars are bent, and a wing that is gone throws none */
export function bodyDepth(u: Pick<CarUniforms, 'uDmg' | 'uShape'>): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial(); m.name = 'car-depth';
  m.onBeforeCompile = (s) => {
    s.uniforms.uDmg = u.uDmg; s.uniforms.uShape = u.uShape;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aMat; attribute vec4 aPart; attribute vec4 iB;' + SHAPE_VERT() + WRECK_VERT)
      .replace('#include <begin_vertex>', 'vec3 transformed = position, wn = vec3(0.0, 1.0, 0.0); float wk, kSurf; shape(transformed, wn, wk, kSurf); if (iB.x > 0.5) crash(transformed, wn, wk);');
  };
  m.customProgramCacheKey = () => 'flash-car-depth'; return m;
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
attribute vec4 iB; // compound rgb, tread type 0 slick .5 inter 1 wet + 2 * number of the brakes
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
float wet = vC.w, rad = length(vO.yz), bk = floor(vB.w * 0.5 + 0.05), tread = vB.w - 2.0 * bk;
float hh = clamp(vA.z, 0.0, 1.25); vec3 hot = vec3(1.0, 0.11, 0.010) * hh * hh * 0.36 + vec3(1.0, 0.34, 0.05) * hh * hh * hh * hh * 0.20;
if (bk == 3.0) hot = mix(hot, vec3(0.03, 0.95, 0.62) * hh * 0.42, 0.85); else if (bk == 4.0) hot *= 0.55;
if (kind <= 2.0) {
  vec4 t = mix(texture2D(uWheel, vec2(vT.x * 2.0, vT.y)), texture2D(uWheelAvg, vec2(0.5, vT.y)), vA.y);
  vec3 base = pow(max(vec3(t.r), vec3(1e-4)), vec3(2.2));
  if (kind == 0.0) {
    float groove = t.b * step(0.25, tread) * mix(0.75, 1.0, tread);
    // scrubbed surface turns grey-brown and dull, fresh rubber keeps a sheen
    base = mix(base, vec3(0.030, 0.028, 0.026), 0.35 + 0.65 * vA.w); cRough = mix(0.62, 0.95, vA.w);
    base *= 1.0 - 0.85 * groove; cAO *= 1.0 - 0.6 * groove;
  } else if (kind == 1.0) {
    vec3 cc = vB.rgb; base = mix(base * 0.8, cc, t.g * 0.92); cRough = mix(0.82, 0.55, t.g);
  } else {
    base = mix(base, vC.rgb, t.a); cMetal = mix(cMetal, 0.1, t.a);
    float gap = t.b; base *= 1.0 - 0.93 * gap; cMetal *= 1.0 - gap; cRough = mix(cRough, 0.9, gap); cAO *= 1.0 - 0.7 * gap;
    cGlow = hot * gap * gap * smoothstep(0.06, 0.10, rad) * (1.0 - smoothstep(0.12, 0.20, rad)) * mix(0.75, 1.5, vA.y);
    if (bk > 0.5 && gap > 0.0) { // discs and calipers from the garage, seen between the spokes
      float an = atan(vO.z, vO.y), px = fwidth(rad), ring = smoothstep(0.088, 0.088 + px, rad) * (1.0 - smoothstep(0.198 - px, 0.198, rad)), up = cos(an + vA.x);
      vec3 dc = bk == 1.0 ? vec3(0.30, 0.31, 0.33) : bk == 2.0 ? vec3(0.075) : bk == 3.0 ? vec3(0.10, 0.105, 0.11) : vec3(0.50, 0.47, 0.41);
      vec2 hq = vec2(an * 30.0 / 6.28318 + rad * 26.0, (rad - 0.09) / 0.027); float hw = max(fwidth(hq.x), fwidth(hq.y)), hole = (1.0 - smoothstep(0.24, 0.30, length(fract(hq) - 0.5))) * (1.0 - smoothstep(0.3, 0.8, hw)) * (1.0 - vA.y);
      if (bk == 1.0 || bk == 4.0) dc *= 1.0 - 0.92 * hole;
      vec3 cal = bk == 1.0 ? vec3(0.03, 0.20, 0.85) : bk == 2.0 ? vec3(0.80, 0.012, 0.012) : bk == 3.0 ? vec3(0.02, 0.62, 0.36) : vec3(0.90, 0.55, 0.05);
      float grip = smoothstep(0.60, 0.62, up) * smoothstep(0.098, 0.101, rad) * (1.0 - smoothstep(0.212, 0.215, rad)); dc = mix(dc, cal, grip);
      float k = gap * max(ring, grip); base = mix(base, dc, k); cAO = mix(cAO, 0.85, k); cRough = mix(cRough, grip > 0.5 ? 0.35 : 0.5, k); cMetal = mix(cMetal, grip > 0.5 ? 0.0 : 0.35, k); cGlow *= 1.0 - 0.8 * grip;
    }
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
/** `hero`: for the close-up wheel (hero/wheel.ts), whose mesh has `aFx` and `aCol` */
export function wheelMaterial(u: WheelUniforms, hero?: HeroUniforms & { uSide: THREE.IUniform<THREE.Texture> }): THREE.MeshStandardMaterial {
  // the surfaces are replaced, what comes before and after them (kinds, heat camera, rain) stays
  const map = hero ? WHEEL_MAP.slice(0, WHEEL_MAP.indexOf('if (kind <= 2.0) {')) + HERO_WHEEL + WHEEL_MAP.slice(WHEEL_MAP.indexOf('if (wet > 0.01')) : WHEEL_MAP;
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff }); m.name = 'car-wheel';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, hero);
    const rot = 'float wc = cos(iA.x), ws = sin(iA.x);';
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WHEEL_VERT_HEAD + (hero ? HERO_VERT : ''))
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = normal; ${rot} float isSpin = step(0.5, aPart.x);
if (isSpin > 0.5) objectNormal.yz = vec2(wc*objectNormal.y - ws*objectNormal.z, ws*objectNormal.y + wc*objectNormal.z);`)
      .replace('#include <begin_vertex>', `vec3 transformed = position;
{ float pt = floor(aPart.x * 255.0 + 0.5); if (pt == 254.0) transformed.x -= 0.028 * smoothstep(0.35, 0.9, iA.y);
  // the scoop that feeds air to the discs
  if (pt == 1.0) { float bk = floor(iB.w * 0.5 + 0.05), k = bk == 1.0 ? 1.55 : bk == 4.0 ? 1.3 : 1.0; transformed.yz = vec2(0.02, 0.05) + (transformed.yz - vec2(0.02, 0.05)) * k; transformed.x = -0.159 + (transformed.x + 0.159) * k; } }
vO = transformed;
if (isSpin > 0.5) transformed.yz = vec2(wc*transformed.y - ws*transformed.z, ws*transformed.y + wc*transformed.z);
vM = aMat; vT = aUv.xy; vA = iA; vB = iB; vC = iC; ${hero ? 'vFx = aFx; vCol = aCol;' : ''}`);
    s.fragmentShader = patchFrag(s.fragmentShader, WHEEL_FRAG_HEAD + (hero ? 'uniform sampler2D uSide;' + HERO_FRAG : ''), map, hero ? 'normal = raise(normal, hBase);' : '');
  };
  m.customProgramCacheKey = () => 'flash-car-wheel' + (hero ? '-hero' : '');
  return m;
}
