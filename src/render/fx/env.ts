import * as THREE from 'three';
import { clamp01, lerp } from '../../core/math';
import type { WeatherState } from '../../core/types';
import { HAZE_GLSL, fogUniforms } from '../engine/shared';

/** structural subset of World / ViewSpec so the effects never depend on engine internals */
export interface FxWorld { readonly sun?: THREE.DirectionalLight; readonly uniforms?: unknown }
export interface FxView { focusCar: number; speed: number }

type U<T> = { value: T };
/** Lighting and fog shared by every effect material (same uniform objects, so one write updates all). */
export interface EnvUniforms {
  [k: string]: THREE.IUniform;
  uT: U<number>;
  /** unit vector to the key light, its radiance on a white surface (colour × intensity / π) */
  uSunDir: U<THREE.Vector3>; uSunCol: U<THREE.Color>;
  uSky: U<THREE.Color>; uGnd: U<THREE.Color>;
  uNight: U<number>; uWet: U<number>;
  uFocus: U<number>;
  uViewport: U<THREE.Vector2>;
  /** light of the street lamps and signs from above (engine/lightmaps.ts) */
  uAirMap: U<THREE.Texture | null>; uAirRect: U<THREE.Vector4>;
}
export function makeEnv(): EnvUniforms {
  const dark = new THREE.DataTexture(new Uint8Array(4), 1, 1); dark.needsUpdate = true;
  return {
    uT: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3).normalize() }, uSunCol: { value: new THREE.Color(1, 0.95, 0.88) },
    uSky: { value: new THREE.Color(0.5, 0.6, 0.72) }, uGnd: { value: new THREE.Color(0.24, 0.23, 0.21) },
    uNight: { value: 0 }, uWet: { value: 0 }, uFocus: { value: -1 }, uViewport: { value: new THREE.Vector2(1280, 720) },
    uAirMap: { value: dark }, uAirRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uFogP: fogUniforms().uFogP,
  };
}

const num = (u: unknown): number | undefined => (typeof u === 'number' && isFinite(u) ? u : undefined);

/** Reads whatever the world engine publishes; everything has a sane fallback. */
export class EnvReader {
  private readonly dir = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  constructor(private readonly env: EnvUniforms, private readonly world: FxWorld, private readonly nightTrack: boolean) {}
  private raw(k: string): unknown {
    const u = this.world.uniforms as Record<string, { value: unknown } | undefined> | undefined;
    return u?.[k]?.value;
  }
  update(w: WeatherState) {
    const e = this.env, sun = this.world.sun;
    const night = clamp01(num(this.raw('uNight')) ?? (this.nightTrack ? 1 : 0));
    e.uNight.value = night; e.uWet.value = w.wet;
    const sd = this.raw('uSunDir');
    if (sd instanceof THREE.Vector3 && sd.lengthSq() > 0.1) this.dir.copy(sd);
    else if (sun) { sun.getWorldPosition(this.dir); sun.target.getWorldPosition(this.target); this.dir.sub(this.target); }
    if (this.dir.lengthSq() > 1e-4) e.uSunDir.value.copy(this.dir).normalize();
    if (e.uSunDir.value.y < 0) e.uSunDir.value.y *= -1;

    const sc = this.raw('uSunColor');
    if (sc instanceof THREE.Color) e.uSunCol.value.copy(sc).multiplyScalar(1 / Math.PI);
    else if (sun) e.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);

    const air = this.raw('uAirMap'), rect = this.raw('uAirRect');
    if (air instanceof THREE.Texture && rect instanceof THREE.Vector4) { e.uAirMap.value = air; e.uAirRect.value.copy(rect); }
    const sky = this.raw('uAmbSky'), gnd = this.raw('uAmbGround');
    if (sky instanceof THREE.Color) e.uSky.value.copy(sky);
    else e.uSky.value.setRGB(lerp(0.5, 0.2, night), lerp(0.58, 0.215, night), lerp(0.68, 0.25, night));
    if (gnd instanceof THREE.Color) e.uGnd.value.copy(gnd);
    else e.uGnd.value.copy(e.uSky.value).multiplyScalar(0.42);
  }
}

/** vertex side of the world's fog: haze colour and amount are smooth enough to interpolate across a sprite */
export const FOG_VERT = /* glsl */ `
varying vec4 vFog;
${HAZE_GLSL}
// never NaN, even for degenerate quads
vec3 fxDir(vec3 v){ return v / max(length(v), 1e-6); }
void fxFogAt(vec3 viewPos){ vec3 r = (vec4(viewPos, 0.0) * viewMatrix).xyz; vFog = vec4(flashHaze(r), flashFogAmount(r)); }
`;
/** premultiplied output, correct both into an HDR target and straight to the canvas. add = 1 → purely additive */
export const OUT_GLSL = /* glsl */ `
varying vec4 vFog;
void fxOut(vec3 col, float a, float add){
  gl_FragColor = vec4(mix(col, vFog.rgb * (1.0 - add), vFog.a), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}
`;
