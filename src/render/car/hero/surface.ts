/**
 * What the close-up car looks like under the lamp: the weave of the carbon under its lacquer, seams and fasteners, dust, stone chips and
 * fine scratches of a car that has been driven. Plugs into the one shader all cars share (material.ts) and is only compiled for the
 * model in the menus; the field on the track does not pay for it.
 */
import * as THREE from 'three';
import { Fx, Kind } from '../mesh';

export interface HeroUniforms { uGrain: THREE.IUniform<THREE.Texture>; uSticker: THREE.IUniform<THREE.Texture>; /** dust, chips and scratches, grime low down */ uWorn: THREE.IUniform<THREE.Vector4> }

export const HERO_VERT = /* glsl */ `
attribute vec4 aFx; attribute vec4 aCol; varying vec4 vFx; varying vec4 vCol;
`;
/** what is printed or screwed on lies a hair above the panel, whatever its facets do */
export const HERO_LIFT = /* glsl */ `
if (aFx.z > 0.0 || floor(aMat.z * 255.0 + 0.5) == ${Kind.Sticker}.0) { vec4 up = projectionMatrix * (mvPosition + vec4(0.0, 0.0, 0.0025 - mvPosition.z * 0.0004, 0.0)); gl_Position.z = up.z / up.w * gl_Position.w; }
`;
export const HERO_FRAG = /* glsl */ `
uniform sampler2D uGrain, uSticker; uniform vec4 uWorn; varying vec4 vFx; varying vec4 vCol;
vec2 hBase, hCoat; // slope of the base and of the lacquer over it, per pixel
/** slope of a height (m) whose gradient in the plane q is g */
vec2 slope(vec2 g, vec2 dx, vec2 dy){ return vec2(dot(g, dx), dot(g, dy)); }
/** Mikkelsen: the normal of a surface with a height drawn on it */
vec3 raise(vec3 n, vec2 d){ vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a = cross(py, n), b = cross(n, px); float det = dot(px, a); return normalize(abs(det) * n - sign(det) * (d.x * a + d.y * b)); }
/** 2 x 2 twill: q in tows. xy = slope of the tow on top, z = its shade */
vec3 twill(vec2 q){
  vec2 c = floor(q), l = q - c; float k = mod(c.x + c.y, 4.0); bool warp = k < 2.0; float u = (warp ? k + l.y : k - 2.0 + l.x) * 0.5, w = (warp ? l.x : l.y) * 2.0 - 1.0;
  vec2 g = vec2(-0.62 * w, 0.50 * cos(3.1416 * u)); return vec3(warp ? g : g.yx, (1.0 - 0.55 * smoothstep(0.55, 1.0, abs(w))) * (0.55 + 0.45 * sin(3.1416 * u)) * (warp ? 1.18 : 0.86));
}
float hexGrid(vec2 p){ p = abs(p - vec2(1.0, 1.7320508) * floor(p / vec2(1.0, 1.7320508) + 0.5)); vec2 q = abs(p - vec2(0.5, 0.8660254)); float a = max(p.x, p.x * 0.5 + p.y * 0.8660254), b = max(q.x, q.x * 0.5 + q.y * 0.8660254); return 0.5 - min(a, b); }
`;
/** right after the colour of the livery is known; the kinds only this model has */
export const HERO_COLOR = /* glsl */ `
  hBase = hCoat = vec2(0.0); if (vCol.a > 0.5) diffuseColor.rgb = pow(vCol.rgb, vec3(2.2));
`;
export const HERO_MAP = /* glsl */ `
{
  float fx = floor(vFx.z * 255.0 + 0.5), id = floor(vM.z * 255.0 + 0.5); vec3 an = abs(vON), ox = dFdx(vO), oy = dFdy(vO); vec2 q, qx, qy;
  if (an.y > an.x && an.y > an.z) { q = vO.xz; qx = ox.xz; qy = oy.xz; } else if (an.x > an.z) { q = vO.zy; qx = ox.zy; qy = oy.zy; } else { q = vO.xy; qx = ox.xy; qy = oy.xy; }
  float px = max(length(qx), length(qy)); bool skin = id == 0.0 || id == 1.0 || id == 8.0; float weather = vFx.w;
  if (kind == 1.0) {
    vec2 w = q * 300.0; float fade = 1.0 - smoothstep(0.30, 0.95, px * 300.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.021, 0.0215, 0.023), 0.75);
    if (fade > 0.0) { vec3 t = twill(w); hBase += slope(t.xy * 0.55, qx, qy) * fade; diffuseColor.rgb *= mix(1.0, 0.45 + 1.05 * t.z, fade); }
    cMetal = 0.45; cRough = id == 0.0 ? 0.34 : cRough; cCoat = max(cCoat, id == 0.0 ? vF.z * 0.8 : clamp(1.25 - vM.x * 2.0, 0.0, 1.0) * 0.8);
  } else if (id == ${Kind.Core}.0) { // tubes with folded fins between them
    vec2 w = vec2(q.x * 620.0, q.y * 118.0); float f1 = 1.0 - smoothstep(0.25, 0.8, px * 620.0), f2 = 1.0 - smoothstep(0.3, 0.9, px * 118.0), y = fract(w.y), tube = smoothstep(0.30, 0.24, abs(y - 0.5)), zig = abs(fract(w.x + y * 2.0) - 0.5) * 2.0;
    diffuseColor.rgb = vec3(0.40, 0.41, 0.43) * mix(0.34, mix(1.0, mix(0.30, 0.15 + 0.55 * smoothstep(0.35, 0.75, zig), f1), tube), f2); cMetal = 0.85; cRough = 0.42; hBase += slope(vec2(0.0, (y - 0.5) * (1.0 - tube) * 1.4), qx, qy) * f2;
  } else if (id == ${Kind.Screen}.0) { vec2 w = q * 250.0; float e = hexGrid(w), f = 1.0 - smoothstep(0.4, 1.1, px * 250.0), wire = mix(0.42, 1.0 - smoothstep(0.10, 0.17, e), f); diffuseColor.rgb = vec3(0.20) * wire + 0.002; cMetal = 0.8 * wire; cAO *= 0.35 + 0.65 * wire; }
  else if (id == ${Kind.Sticker}.0) { diffuseColor.rgb = texture2D(uSticker, vL.xy).rgb; cCoat = 0.35; }
  else if (id == ${Kind.Foil}.0) { vec2 e = vec2(1.0 / 512.0, 0.0); vec2 w = q * 5.5; float h = texture2D(uGrain, w).b; hBase += slope(vec2(texture2D(uGrain, w + e.xy).b - h, texture2D(uGrain, w + e.yx).b - h) * 9.0, qx, qy); }
  else if (id == ${Kind.Web}.0) { vec2 w = vec2(q.x + q.y, q.x - q.y) * 420.0; float f = 1.0 - smoothstep(0.3, 0.9, px * 420.0); diffuseColor.rgb *= 1.0 - 0.35 * f * step(0.5, fract(w.x * 0.5 + 0.25 * step(0.5, fract(w.y * 0.5)))); }
  else if (id == ${Kind.Lens}.0) { cGlow = diffuseColor.rgb * 1.4; diffuseColor.rgb *= 0.2; }
  if (kind == 0.0 && id != 15.0) { // the lacquer is never quite flat: what lies under it prints through
    vec2 w = q * 3.1, e = vec2(1.0 / 512.0, 0.0); float h = texture2D(uGrain, w).b; vec2 g = vec2(texture2D(uGrain, w + e.xy).b - h, texture2D(uGrain, w + e.yx).b - h) * 0.030 * 512.0 / 3.1 * 0.03; hCoat += slope(g, qx, qy); hBase += hCoat;
  }
  if (fx == ${Fx.Seam}.0) {
    float x = vFx.x * 2.0 - 1.0, a = abs(x), w = max(fwidth(x), 0.01), gap = clamp((0.12 - a) / w + 0.5, 0.0, 1.0) * min(1.0, 0.34 / w), lip = smoothstep(0.09, 0.16, a) * (1.0 - smoothstep(0.16, 0.36, a)) * (1.0 - smoothstep(0.05, 0.16, w));
    diffuseColor.rgb *= mix(1.0 - 0.18 * lip, 0.05, gap); cRough = mix(cRough, 0.9, gap); cCoat *= 1.0 - gap; cMetal *= 1.0 - gap; cAO *= 1.0 - 0.8 * gap; vec2 d = vec2(dFdx(vFx.x), dFdy(vFx.x)) * sign(x) * lip * 0.0084; hBase += d; hCoat += d;
  } else if (fx >= ${Fx.Torx}.0 && fx <= ${Fx.Rivet}.0) {
    vec2 p = (vFx.xy * 2.0 - 1.0), px1 = dFdx(p), py1 = dFdy(p); float r = length(p), w = max(length(px1), length(py1)), a = atan(p.y, p.x), head = 1.0 - smoothstep(0.80 - w, 0.80 + w * 0.5, r), ring = smoothstep(0.78, 0.84, r) * (1.0 - smoothstep(0.94, 1.0, r));
    float sock = fx == ${Fx.Torx}.0 ? 1.0 - smoothstep(0.0, 0.05 + w, r - (0.36 + 0.055 * cos(a * 6.0))) : fx == ${Fx.Turn}.0 ? (1.0 - smoothstep(0.08, 0.10 + w, abs(p.y))) * (1.0 - smoothstep(0.55, 0.60 + w, abs(p.x))) : 0.0;
    vec3 m = fx == ${Fx.Torx}.0 ? vec3(0.20, 0.205, 0.215) : fx == ${Fx.Turn}.0 ? vec3(0.42, 0.42, 0.44) : vec3(0.48); diffuseColor.rgb = mix(diffuseColor.rgb, m, head); diffuseColor.rgb *= (1.0 - 0.88 * sock * head) * (1.0 - 0.8 * ring);
    cMetal = mix(cMetal, 0.95 * (1.0 - sock), head); cRough = mix(cRough, mix(0.34, 0.9, sock), head); cCoat *= 1.0 - max(head, ring); cAO *= 1.0 - 0.6 * max(sock * head, ring);
    vec2 g = p * (fx == ${Fx.Rivet}.0 ? -0.9 : -0.9 * smoothstep(0.62, 0.78, r)) * head; hBase += vec2(dot(g, px1), dot(g, py1)) * 0.005; skin = false;
  } else if (fx == ${Fx.Weld}.0) { float u = fract(vFx.y * 40.0) - 0.5; hBase += vec2(dFdx(vFx.y), dFdy(vFx.y)) * u * 0.10; }
  // ── what the road left on it
  vec4 g1 = texture2D(uGrain, q * 1.7), g2 = texture2D(uGrain, q * 7.3 + 0.37); float face = vON.z / max(length(vON), 1e-4), flat_ = vON.y / max(length(vON), 1e-4);
  if (weather > 0.02 && id != 4.0 && id != ${Kind.Lens}.0) {
    float cloth = id == 2.0 && cMetal < 0.5 ? 0.5 : 1.0, rest = smoothstep(0.1, 0.95, flat_), film = (0.10 + 0.90 * rest) * (0.55 + 0.45 * smoothstep(0.30, 0.80, g1.b * 0.65 + g1.r * 0.5)), low = 1.0 - smoothstep(0.03, 0.46, vO.y), run = texture2D(uGrain, vec2(vO.z * 0.55, vO.y * 2.6 + vO.x)).b;
    float dust = uWorn.x * weather * cloth * (film * 0.045 + 0.05 * g2.r * g2.r * rest), mud = uWorn.z * weather * cloth * low * smoothstep(0.32, 0.72, run * 0.7 + g2.r * 0.35) * (0.45 + 0.55 * smoothstep(1.6, 0.8, vO.z)) * 0.55;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.235, 0.215, 0.19), dust); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.040, 0.036, 0.031), mud); cRough = mix(cRough, 0.82, clamp(dust * 1.6 + mud, 0.0, 1.0)); cMetal *= 1.0 - 0.7 * dust - 0.8 * mud; cCoat *= 1.0 - clamp(dust * 2.0 + mud * 1.2, 0.0, 1.0);
    if (skin) {
      // hair lines in the lacquer; stone chips where the car meets the air first
      float hair = g1.g * smoothstep(0.35, 0.75, g1.b + 0.15) * uWorn.y * weather; cRough += 0.22 * hair; cCoat *= 1.0 - 0.55 * hair; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.8 + 0.035, 0.45 * hair);
      float hit = smoothstep(0.25, 0.9, face) + 0.35 * smoothstep(0.35, 0.02, vO.y) * step(0.0, face), chip = smoothstep(0.0, 0.05, g2.a - (1.0 - 0.34 * hit * uWorn.y * weather)) * step(0.01, hit); 
      if (chip > 0.0) { diffuseColor.rgb = mix(diffuseColor.rgb, id == 1.0 ? vec3(0.10) : mix(vec3(0.014), vec3(0.34), step(0.82, g1.r)), chip * 0.9); cCoat *= 1.0 - chip; cRough = mix(cRough, 0.75, chip); cMetal *= 1.0 - chip; }
    }
  }
}
`;
export const HERO_NORMAL = /* glsl */ `
vec3 coatN = raise(normal, hCoat); normal = raise(normal, hBase);
`;

/** the texture of wear, a tile that repeats: fine noise, hair lines, soft patches, specks */
let grain: THREE.DataTexture | null = null;
export function grainTexture(): THREE.DataTexture {
  if (grain) return grain;
  const N = 512, d = new Uint8Array(N * N * 4); let s = 20260107; const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  /** smooth noise that repeats after `cells` */
  const noise = (cells: number) => { const g = Float32Array.from({ length: cells * cells }, rnd), ease = (t: number) => t * t * (3 - 2 * t); return (x: number, y: number) => { const u = (x / N) * cells, v = (y / N) * cells, i = Math.floor(u), j = Math.floor(v), a = ease(u - i), b = ease(v - j), at = (p: number, q: number) => g[((q + cells) % cells) * cells + ((p + cells) % cells)]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const soft = [4, 9, 19, 40].map(noise), fine = [64, 128].map(noise), line = new Float32Array(N * N), speck = new Float32Array(N * N);
  const plot = (m: Float32Array, x: number, y: number, v: number) => { const o = (((Math.round(y) % N) + N) % N) * N + (((Math.round(x) % N) + N) % N); m[o] = Math.max(m[o], v); };
  for (let k = 0; k < 130; k++) { const long = 30 + rnd() * 190, a = (rnd() < .7 ? 0 : Math.PI / 2) + (rnd() - .5) * 1.1, bend = (rnd() - .5) * .004, x0 = rnd() * N, y0 = rnd() * N, v = .25 + rnd() * .75; for (let q = 0, x = x0, y = y0, t = a; q < long; q += .6, t += bend) { x += Math.cos(t) * .6; y += Math.sin(t) * .6; plot(line, x, y, v * Math.sin((q / long) * Math.PI)); } }
  for (let k = 0; k < 900; k++) { const x = rnd() * N, y = rnd() * N, r = .6 + 2.2 * rnd() ** 3, v = rnd(), e = 1 + rnd(); for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const q = Math.hypot(i * e, j) / r; if (q < 1.25) plot(speck, x + i, y + j, v * Math.min(1, (1.25 - q) * 4)); } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = y * N + x, b = soft[0](x, y) * .42 + soft[1](x, y) * .28 + soft[2](x, y) * .18 + soft[3](x, y) * .12; d[o * 4] = 255 * (fine[0](x, y) * .5 + fine[1](x, y) * .3 + rnd() * .2); d[o * 4 + 1] = 255 * line[o]; d[o * 4 + 2] = 255 * b; d[o * 4 + 3] = 255 * speck[o]; }
  grain = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.magFilter = THREE.LinearFilter; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 4; grain.needsUpdate = true; return grain;
}
