import * as THREE from 'three';
import type { WeatherState } from '../../core/types';
import { fenceTexture, grungeTexture, type Atlas } from './atlas';
import { surfaceTexture } from './surface';
import type { TierSpec, WorldLike } from './types';

interface U<T> { value: T }
export interface SharedU {
  uTime: U<number>; uWet: U<number>; uNight: U<number>; uLit: U<number>; uFogD: U<number>;
  uNear: U<number>; uFlag: U<number>; uLights: U<number>; uWind: U<number>; uGrunge: U<THREE.Texture | null>; uExcite: U<number>;
  uSurf: U<THREE.Texture | null>; uAirMap: U<THREE.Texture | null>; uAirRect: U<THREE.Vector4>;
}
/** with multisampling the leaf edge becomes coverage, centred on the test value; without it a plain cut */
const ALPHA = (keep: string) => /* glsl */ `
#ifdef ALPHA_TO_COVERAGE
  diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 0.02) + 0.5, 0.0, 1.0) * ${keep};
  if (diffuseColor.a < 0.02) discard;
#else
  if (diffuseColor.a < alphaTest || ${keep} < 0.5) discard;
#endif
`;
const sRGB = /* glsl */ `vec3 sDec(vec3 c){ return c*(c*(c*0.305306011+0.682171111)+0.012522878); }`;

/** three compiles by source text; a distinct key per hook keeps programs shared but never mixed up */
function hook(m: THREE.Material, key: string, fn: (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void) {
  m.onBeforeCompile = fn as unknown as THREE.Material['onBeforeCompile'];
  m.customProgramCacheKey = () => 'scn-' + key;
}

/** All scenery materials. One instance per built circuit. */
export class Mats {
  readonly u: SharedU = {
    uTime: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 }, uLit: { value: 1 }, uFogD: { value: 0.0006 },
    uNear: { value: 110 }, uFlag: { value: 0 }, uLights: { value: 0 }, uWind: { value: 0.3 }, uGrunge: { value: null }, uExcite: { value: 0.35 },
    uSurf: { value: null }, uAirMap: { value: null }, uAirRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  readonly solid: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  readonly fence: THREE.MeshBasicMaterial;
  readonly led: THREE.MeshBasicMaterial;
  readonly glow: THREE.ShaderMaterial;
  private bag: { dispose(): void }[] = [];
  private fenceBase: THREE.Color;
  private ambSky?: THREE.Color; private sunCol?: THREE.Color; private wetU?: U<number>; private fogU?: U<number>; private nightU?: U<number>;

  constructor(readonly spec: TierSpec, atlas: Atlas, world: WorldLike, night: number, fenceHex: string) {
    const u = this.u;
    u.uNight.value = night; u.uNear.value = spec.treeNear;
    const W = (world.uniforms ?? {}) as Record<string, U<unknown> | undefined>;
    if (W.uAmbSky?.value instanceof THREE.Color) this.ambSky = W.uAmbSky.value;
    if (W.uSunColor?.value instanceof THREE.Color) this.sunCol = W.uSunColor.value;
    if (typeof W.uWet?.value === 'number') this.wetU = W.uWet as U<number>;
    if (typeof W.uFogDensity?.value === 'number') this.fogU = W.uFogDensity as U<number>;
    if (typeof W.uNight?.value === 'number') this.nightU = W.uNight as U<number>;

    if (W.uAirMap && W.uAirRect) { u.uAirMap = W.uAirMap as U<THREE.Texture | null>; u.uAirRect = W.uAirRect as U<THREE.Vector4>; }
    if (spec.pbr) u.uSurf.value = surfaceTexture(spec.tier === 'medium' ? 256 : 512);

    const grunge = grungeTexture(); u.uGrunge.value = grunge;
    const ftex = fenceTexture(spec.tier === 'low' ? 128 : 256);
    this.bag.push(atlas.texture, grunge, ftex);

    // ── everything opaque and static ──
    const solid = spec.pbr ? new THREE.MeshStandardMaterial({ map: atlas.texture }) : new THREE.MeshLambertMaterial({ map: atlas.texture });
    hook(solid, 'solid' + (spec.pbr ? 'P' : 'L'), (s) => {
      Object.assign(s.uniforms, { uTime: u.uTime, uWet: u.uWet, uLit: u.uLit, uGrunge: u.uGrunge, uSurf: u.uSurf, uAirMap: u.uAirMap, uAirRect: u.uAirRect });
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aCol, aAux; attribute vec4 aLit; uniform float uTime;
        #ifdef USE_INSTANCING
        uniform sampler2D uAirMap; uniform vec4 uAirRect;
        #endif
        varying vec4 vTint, vAux; varying vec3 vLitC; varying vec2 vGr; ${sRGB}`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vTint = vec4(sDec(aCol.rgb), aCol.a); vAux = vec4(aAux.x * aAux.x * 16.0, aAux.yzw); vLitC = aLit.rgb * aLit.rgb * 6.0;
        #ifdef USE_INSTANCING
        { // copies carry no baked light: the lamp map says what reaches them
          vec4 wq = instanceMatrix * vec4(position + normal * 1.5, 1.0); vec3 nI = normalize(mat3(instanceMatrix) * normal);
          vLitC += textureLod(uAirMap, (wq.xz - uAirRect.xy) * uAirRect.zw, 2.6).rgb * 9.0 * exp(-max(wq.y - 14.0, 0.0) * 0.1) * (0.75 - 0.35 * nI.y);
        }
        #endif
        vGr = abs(normal.y) > 0.72 ? position.xz : vec2(dot(position.xz, vec2(-normal.z, normal.x)), position.y);
        if (aAux.w > 0.01) { // floating things bob and rock with the swell
          float ph = uTime * 0.9 + position.x * 0.012 + position.z * 0.017;
          transformed.y += sin(ph) * 0.16 * aAux.w; float h = max(position.y, 0.0) * aAux.w;
          transformed.x += sin(ph * 0.83 + 1.0) * h * 0.022; transformed.z += cos(ph * 0.71) * h * 0.016;
        }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
        varying vec4 vTint, vAux; varying vec3 vLitC; varying vec2 vGr; uniform float uWet, uLit; uniform sampler2D uGrunge; ${spec.pbr ? 'uniform highp sampler2DArray uSurf;' : ''}`)
        .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        diffuseColor.rgb *= vTint.rgb;
        vec2 gr = texture2D(uGrunge, vGr * 0.21).rg;
        float grK = (gr.x * 0.55 + gr.y * 0.75 - 0.62) * vTint.a;
        diffuseColor.rgb *= 1.0 + grK * 0.7;
        diffuseColor.rgb *= 1.0 - 0.32 * uWet * vTint.a;`)
        .replace('#include <roughnessmap_fragment>', /* glsl */ `
        // the same patch of concrete or sheet metal gives colour, roughness and relief
        float worn = min(vTint.a * 1.4, 1.0) * (1.0 - smoothstep(0.02, 0.2, vAux.x)); vec4 srf = texture(uSurf, vec3(vGr * 0.5, vAux.z > 0.25 ? 2.0 : 1.0));
        diffuseColor.rgb *= mix(1.0, srf.b * 2.0, worn * 0.85);
        float roughnessFactor = clamp((vAux.y + grK * 0.35) * mix(1.0, srf.a * 2.0, worn), 0.03, 1.0) * (1.0 - 0.55 * uWet * vTint.a);`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAux.z;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * (vLitC * uLit + vAux.x);');
      if (spec.pbr) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        if (worn > 0.02) {
          vec3 nW = inverseTransformDirection(normal, viewMatrix); bool flat_ = abs(nW.y) > 0.72; vec2 sn = (srf.rg * 2.0 - 1.0) * worn;
          vec3 tW = flat_ ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-nW.z, 0.0, nW.x) + vec3(1e-5, 0.0, 0.0)), bW = flat_ ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
          normal = normalize(normal + (viewMatrix * vec4(tW * sn.x + bW * sn.y, 0.0)).xyz);
        }`);
    });
    this.solid = solid;

    // ── debris fence: blended so mip-mapping turns it into an even haze instead of moiré ──
    this.fenceBase = new THREE.Color(fenceHex);
    this.fence = new THREE.MeshBasicMaterial({ color: this.fenceBase, alphaMap: ftex, transparent: true, depthWrite: false, side: THREE.DoubleSide });

    // ── LED walls, flag panels, start lights ──
    const led = new THREE.MeshBasicMaterial({ map: atlas.texture });
    hook(led, 'led', (s) => {
      Object.assign(s.uniforms, { uTime: u.uTime, uFlag: u.uFlag, uLights: u.uLights });
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aCol, aRect, aPar; varying vec4 vTint, vRect, vPar; varying vec2 vP; ${sRGB}`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vTint = vec4(sDec(aCol.rgb), aCol.a); vRect = aRect; vPar = aPar; vP = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', /* glsl */ `#include <map_pars_fragment>
        varying vec4 vTint, vRect, vPar; varying vec2 vP; uniform float uTime, uFlag, uLights;
        vec3 ledTile(vec2 p){ vec2 q = clamp(p, 0.0, 1.0); vec2 dx = dFdx(vP), dy = dFdy(vP), r = vRect.zw - vRect.xy;
          return textureGrad(map, vRect.xy + q * r, dx * r, dy * r).rgb; }
        float dots(vec2 p, vec2 n){ vec2 q = p * n, f = fract(q) - 0.5, w = fwidth(q); float k = 1.0 - smoothstep(0.16, 0.5, max(w.x, w.y));
          return mix(0.62, (1.0 - smoothstep(0.30, 0.52, length(f))) * 1.35, k); }`)
        .replace('#include <map_fragment>', /* glsl */ `
        float ty = vPar.x, pr = vPar.y, asp = vPar.z, gain = vPar.w, t = uTime; vec3 c = vTint.rgb; vec2 p = vP;
        if (ty < 0.5) { c = ledTile(p) * dots(p, vec2(48.0 * asp, 48.0)); }                       // still picture
        else if (ty < 1.5) {                                                                        // marshal flag panel
          float d = dots(p, vec2(16.0 * asp, 16.0));
          vec3 off = vec3(0.012, 0.016, 0.014);
          vec3 yel = vec3(1.0, 0.72, 0.02) * step(0.5, fract(t * 1.6 + pr));
          vec2 ck = floor(p * vec2(4.0 * asp, 4.0)); vec3 che = vec3(mod(ck.x + ck.y, 2.0)) * 0.9;
          c = (uFlag < 0.5 ? mix(off, vec3(0.02, 0.5, 0.12), step(abs(p.y - 0.5), 0.04) * 0.5) : uFlag < 1.5 ? yel : che) * d * 1.3;
        }
        else if (ty < 2.5) {                                                                        // start light: pr = column 1..5
          float r = length(p - 0.5), on = step(pr - 0.5, uLights);
          c = mix(vec3(0.030, 0.006, 0.005), vec3(1.0, 0.045, 0.02) * (1.0 + 1.2 * (1.0 - smoothstep(0.0, 0.5, r))), on) * (1.0 - smoothstep(0.44, 0.5, r)) + vec3(0.004);
        }
        else if (ty < 3.5) {                                                                        // slow colour waves
          float a = sin(p.x * 3.0 * asp + t * 0.35 + pr * 6.0) + sin(p.y * 5.0 - t * 0.5 + pr * 11.0) + sin((p.x * asp + p.y) * 4.0 + t * 0.27);
          vec3 c2 = mix(c, vec3(0.9, 0.62, 0.34), 0.55) * vec3(0.55, 0.62, 0.8);
          c = 0.7 * mix(c, c2, smoothstep(-1.6, 1.6, a)) * (0.35 + 0.65 * smoothstep(-0.6, 1.4, sin(a * 2.2 + t * 0.4)));
          c *= dots(p, vec2(40.0 * asp, 40.0));
        }
        else if (ty < 4.5) { float x = fract(p.x * asp / 8.0 * pr + t * 0.045);                      // running text band
          c = ledTile(vec2(x, p.y)) * dots(p, vec2(30.0 * asp, 30.0)); }
        else if (ty < 5.5) {                                                                        // equaliser
          float n = 14.0, i = floor(p.x * n), h = 0.25 + 0.6 * abs(sin(t * (0.6 + fract(sin(i * 12.9 + pr) * 43.7)) + i));
          c = mix(c, vec3(1.0, 0.25, 0.6), p.y) * step(p.y, h) * step(0.18, fract(p.x * n)) * step(0.25, fract(p.y * 22.0));
        }
        else if (ty < 6.5) { float k = fract(p.y * pr - t * 0.12); c *= 0.25 + 1.4 * smoothstep(0.75, 1.0, k); }   // rising light
        else if (ty < 7.5) { c *= step(0.55, fract(t * 0.55 + pr)); }                                  // beacon
        else { float s = floor(mod(t * 0.125 + pr, 3.0)); float k = smoothstep(0.0, 0.08, fract(t * 0.125 + pr)); // slideshow over three stacked tiles
          c = ledTile(vec2(p.x, p.y)) * (s < 0.5 ? vec3(1.0) : s < 1.5 ? vec3(0.9, 0.95, 1.15) : vec3(1.15, 0.95, 0.85)) * k * dots(p, vec2(48.0 * asp, 48.0)); }
        diffuseColor.rgb = c * gain;`);
    });
    this.led = led;

    // ── lamp halos and light cones, additive, one draw call for the circuit ──
    this.glow = new THREE.ShaderMaterial({
      uniforms: { uFogD: u.uFogD, uGlow: { value: 1 }, uWet: u.uWet, uTime: u.uTime },
      vertexShader: /* glsl */ `
        attribute vec4 aPos, aColor, aMove; attribute vec3 aCone; uniform float uTime; varying vec2 vQ; varying vec3 vC; varying float vK; uniform float uFogD, uWet;
        void main(){ // aPos.w = radius (sprite) or -length (cone), aCone = (top half width, bottom half width, -)
          float mv = length(aMove.xyz); vec3 org = aPos.xyz + aMove.xyz * fract(aMove.w + uTime * 19.0 / max(mv, 1.0));
          vec3 to = cameraPosition - org + vec3(1e-3, 0.0, 1e-3); float dist = max(length(to), 1e-2); vec3 wp; vQ = position.xy; vK = 0.0;
          if (aPos.w > 0.0) {
            float r = max(aPos.w * (1.0 + uWet * 0.35), dist * 0.0035);
            vec3 f = to / dist, rt = normalize(cross(vec3(0.0,1.0,0.0), f)), up = cross(f, rt);
            wp = org + f * min(0.6, dist * 0.2) + (rt * position.x + up * position.y) * r;
          } else {
            vK = 1.0; float q = position.y * 0.5 + 0.5; vec3 rt = normalize(cross(vec3(0.0,1.0,0.0), to));
            wp = org + vec3(0.0, aPos.w * (1.0 - q), 0.0) + rt * position.x * mix(aCone.y, aCone.x, q);
          }
          vC = aColor.rgb * aColor.a * exp(-uFogD * dist * 1.1) * (vK > 0.5 ? smoothstep(2.0, 18.0, dist) : smoothstep(1.0, 5.0, dist));
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec3 vC; varying float vK; uniform float uGlow;
        #include <common>
        void main(){ float a;
          if (vK < 0.5) { float r = length(vQ); if (r > 1.0) discard; float g1 = max(0.0, 1.0 - r), g2 = max(0.0, 1.0 - r * 3.2); a = g1 * g1 * g1 * 0.55 + g2 * g2 * 1.4; }
          else { float q = vQ.y * 0.5 + 0.5; a = (1.0 - vQ.x * vQ.x) * (1.0 - vQ.x * vQ.x) * q * q * 0.16; }
          gl_FragColor = vec4(vC * a * uGlow, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.bag.push(solid, this.fence, led, this.glow);
  }
  own<T extends { dispose(): void }>(x: T): T { this.bag.push(x); return x; }

  /** full-geometry plants: visible up to uNear, dithered hand-over to the far cards */
  foliage(tex: THREE.Texture, far?: number): THREE.MeshLambertMaterial {
    const u = this.u, uNear = far === undefined ? u.uNear : { value: far }, m = this.own(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }));
    hook(m, 'foliage', (s) => {
      Object.assign(s.uniforms, { uTime: u.uTime, uNear, uWind: u.uWind, uWet: u.uWet, uLit: u.uLit });
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aCol; attribute vec4 aAux; varying vec4 vTint; varying float vFd; varying float vGlow; uniform float uTime, uNear, uWind; ${sRGB}`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vec3 ip = instanceMatrix[3].xyz; float id = distance(ip.xz, cameraPosition.xz);
        vTint = vec4(sDec(aCol.rgb) * instanceColor.rgb, 1.0); vGlow = aAux.x * aAux.x * 16.0;
        vFd = smoothstep(uNear * 0.965, uNear, id);
        if (vFd > 0.98) transformed = vec3(0.0);
        else { float sw = max(position.y - 1.0, 0.0) * 0.012 * uWind; transformed.x += sin(uTime * 1.3 + ip.x * 0.35 + position.y * 0.4) * sw; transformed.z += sin(uTime * 1.05 + ip.z * 0.3 + position.x) * sw; }`);
      s.vertexShader = s.vertexShader.replace('#include <color_vertex>', '');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec4 vTint; varying float vFd; varying float vGlow; uniform float uWet, uLit;')
        .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        diffuseColor.rgb *= vTint.rgb * (1.0 - 0.25 * uWet);`)
        .replace('#include <color_fragment>', '')
        .replace('#include <alphatest_fragment>', ALPHA('(1.0 - vFd)'))
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vGlow;');
    });
    return m;
  }
  /**
   * camera-facing cards. mode 'tree': far stand-ins that fade in beyond uNear. mode 'crowd': two-frame people who wave.
   * Instance data: aPos = xyz + height, aSpr = uv origin of the sprite + width/height ratio + phase, aTin = rgb + self light.
   */
  cards(tex: THREE.Texture, mode: 'tree' | 'crowd', frame: THREE.Vector4): THREE.MeshLambertMaterial {
    const u = this.u, crowd = mode === 'crowd', m = this.own(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }));
    hook(m, 'cards' + mode, (s) => {
      Object.assign(s.uniforms, { uTime: u.uTime, uNear: u.uNear, uWet: u.uWet, uFrame: { value: frame }, uExcite: u.uExcite });
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aPos, aSpr, aTin; varying vec4 vTint; varying float vFd; uniform float uTime, uNear, uExcite; uniform vec4 uFrame;`)
        .replace('#include <uv_vertex>', /* glsl */ `
        vec2 cuv = vec2(position.x + 0.5, position.y); float jump = 0.0, arms = 0.0;
        ${crowd ? `{ float ph = aSpr.w * 6.2831, w = sin(uTime * 0.55 + aPos.x * 0.045 + aPos.z * 0.045); float act = smoothstep(0.72 - uExcite, 1.05 - uExcite * 0.5, w * 0.6 + fract(aSpr.w * 7.3) * 0.6);
          float beat = sin(uTime * (4.0 + 2.5 * fract(aSpr.w * 13.7)) + ph); arms = step(0.25, act * (0.6 + 0.4 * beat)); jump = act * max(0.0, beat) * 0.09; }` : ''}
        vMapUv = aSpr.xy + vec2(cuv.x * ${crowd ? 'uFrame.x' : 'aSpr.w'}, cuv.y * uFrame.y + arms * uFrame.w);`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec3 toC = cameraPosition - aPos.xyz; float cd = length(toC.xz); vec3 fw = vec3(toC.x, 0.0, toC.z) / max(cd, 0.01), rt = vec3(fw.z, 0.0, -fw.x);
        vec3 objectNormal = normalize(${crowd ? 'fw * 0.8 + vec3(0.0, 0.6, 0.0)' : 'fw * 0.45 + vec3(0.0, 0.25 + position.y * 0.75, 0.0) + rt * position.x * 1.5'});`)
        .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = aPos.xyz + rt * position.x * aPos.w * aSpr.z + vec3(0.0, position.y * aPos.w + jump, 0.0);
        vTint = aTin; vFd = ${crowd ? '0.0' : '1.0 - smoothstep(uNear * 0.92, uNear * 0.955, cd)'};
        if (vFd > 0.999) transformed = aPos.xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec4 vTint; varying float vFd; uniform float uWet;')
        .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        diffuseColor.rgb *= vTint.rgb * 2.0 * (1.0 - 0.2 * uWet);`)
        .replace('#include <alphatest_fragment>', ALPHA(crowd ? '1.0' : '(1.0 - vFd)'))
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vTint.a;');
    });
    return m;
  }

  update(time: number, w: WeatherState) {
    const u = this.u;
    u.uTime.value = time % 3600;
    u.uWet.value = this.wetU ? this.wetU.value : w.wet;
    u.uWind.value = 0.35 + Math.min(1.6, Math.hypot(w.windX, w.windZ) * 0.12) + w.rain * 0.4;
    if (this.fogU) u.uFogD.value = this.fogU.value;
    if (this.nightU) u.uNight.value = this.nightU.value;
    if (this.ambSky && this.sunCol) {
      const c = this.fence.color, a = this.ambSky, s = this.sunCol, b = this.fenceBase;
      c.setRGB(b.r * (a.r + s.r * 0.14), b.g * (a.g + s.g * 0.14), b.b * (a.b + s.b * 0.14));
    }
  }
  dispose() { for (const b of this.bag) b.dispose(); this.bag.length = 0; }
}
