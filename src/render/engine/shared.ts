/**
 * SHARED UNIFORMS + FOG (read this if you write materials for the world scene)
 *
 * Fog. `scene.fog` is a THREE.FogExp2, but importing this module patches three's `fog_*` shader chunks so that
 * EVERY fogged material (MeshStandard, Lambert, Basic, Points, Sprite …) uses the same model as the sky dome:
 *   - exponential distance fog with an analytic height falloff (mist sits in valleys),
 *   - colour depends on the view direction: warm toward the sun, cool away from it, identical to the horizon of the sky,
 *     so distant objects melt into the sky without a visible edge.
 * Built-in materials need nothing: leave `fog: true`. Custom ShaderMaterials:
 *   - uniforms: `{ ...fogUniforms(), … }`, `fog: true`, and the usual includes
 *     (vertex: <fog_pars_vertex>, <fog_vertex> with a view-space `vec4 mvPosition` in scope;
 *      fragment: <fog_pars_fragment>, <fog_fragment> after <colorspace_fragment>).
 *   - additive materials should fade to black instead: `gl_FragColor.rgb *= 1.0 - flashFogAmount(vFogRay);`
 *   - `vFogRay` (world-space vector camera → fragment) replaces three's `vFogDepth`.
 *   - `flashHaze(dir)` returns the horizon colour in a direction, handy for soft particles / spray tinting.
 *
 * Shadows: `getShadow` fades out near the border of the sun's shadow frustum, no hard pop line.
 */
import * as THREE from 'three';

export interface U<T> { value: T }

/** Every member is a live `{ value }` object: put the object itself into your material's `uniforms`. */
export interface WorldUniforms {
  /** seconds, wraps every 3600 s */
  uTime: U<number>;
  /** 0..1 water away from / on the racing line */
  uWet: U<number>;
  uWetLine: U<number>;
  /** 0..1 rainfall, cloud cover */
  uRain: U<number>;
  uCloud: U<number>;
  /** 1 at night (hanbit), ~0.5 at dusk (sarab), 0 by day */
  uNight: U<number>;
  /** unit vector pointing TO the key light (sun, or floodlights at night), and its radiant colour (colour × intensity) */
  uSunDir: U<THREE.Vector3>;
  uSunColor: U<THREE.Color>;
  /** fog colour looking away from the sun; colour looking toward it; density per metre */
  uFogColor: U<THREE.Color>;
  uFogSun: U<THREE.Color>;
  uFogDensity: U<number>;
  /** irradiance/π arriving at an upward and a downward facing white surface: cheap ambient for unlit-ish materials */
  uAmbSky: U<THREE.Color>;
  uAmbGround: U<THREE.Color>;
  /** same objects as uAmbSky / uAmbGround, second name */
  uSkyColor: U<THREE.Color>;
  uGroundColor: U<THREE.Color>;
  /** wind, m/s */
  uWind: U<THREE.Vector2>;
  /** the scene's exposure (already applied by post); multiply emissives by 1/uExposure for constant on-screen brightness */
  uExposure: U<number>;
  /** prefiltered sky cube (three PMREM cube layout); null until the first frame */
  uEnv: U<THREE.Texture | null>;
  uEnvMaxLod: U<number>;
  /** light of the street seen from above (lightmaps.ts); rect = min x, min z, 1 / width, 1 / depth */
  uAirMap: U<THREE.Texture | null>;
  uAirRect: U<THREE.Vector4>;
}

/** [0] rgb haze away from the sun, density · [1] rgb haze toward the sun, height falloff 1/m · [2] sun direction, base height */
export const FOG = new Float32Array(12);
const FOG_U = { value: FOG };

const fogParsVertex = /* glsl */ `
#ifdef USE_FOG
	varying vec3 vFogRay;
#endif
`;
const fogVertex = /* glsl */ `
#ifdef USE_FOG
	vFogRay = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif
`;
/** GLSL: vec3 flashHaze(vec3 dir), float flashFogAmount(vec3 ray) */
export const HAZE_GLSL = /* glsl */ `
#ifndef FLASH_HAZE
#define FLASH_HAZE
uniform vec4 uFogP[ 3 ];
vec3 flashHaze( vec3 dir ) {
	vec3 h = normalize( vec3( dir.x, dir.y * 0.35 + 1e-4, dir.z ) );
	float m = clamp( dot( h, uFogP[ 2 ].xyz ) * 0.5 + 0.5, 0.0, 1.0 );
	m *= m; m *= m;
	return mix( uFogP[ 0 ].rgb, uFogP[ 1 ].rgb, m );
}
float flashFogAmount( vec3 ray ) {
	float k = uFogP[ 1 ].w;
	float t = clamp( ray.y * k, -30.0, 30.0 );
	float a = exp( - clamp( ( cameraPosition.y - uFogP[ 2 ].w ) * k, -1.6, 30.0 ) );
	float h = abs( t ) > 1e-3 ? ( 1.0 - exp( - t ) ) / t : 1.0;
	return 1.0 - exp( - uFogP[ 0 ].w * length( ray ) * min( a * h, 5.0 ) );
}
#endif
`;
const fogParsFragment = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying vec3 vFogRay;
	${HAZE_GLSL}
#endif
`;
const fogFragment = /* glsl */ `
#ifdef USE_FOG
	{
		vec3 hazeC = flashHaze( vFogRay );
		#ifdef TONE_MAPPING
			hazeC = toneMapping( hazeC );
			hazeC = linearToOutputTexel( vec4( hazeC, 1.0 ) ).rgb;
		#endif
		gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeC, flashFogAmount( vFogRay ) );
	}
	#if defined( OPAQUE ) && ! defined( TONE_MAPPING )
		// HDR alpha = distance / 16 m: the speed blur leaves the player's own car alone (see post.ts)
		gl_FragColor.a = min( length( vFogRay ) * 0.0625, 1.0 );
	#endif
#endif
`;

/** Filmic curve shared by the composite pass and by the direct-to-canvas 'low' path. */
export const FILMIC_GLSL = /* glsl */ `
// Linear mid section, soft toe and shoulder (piecewise curve after H. Uchimura, CEDEC 2017).
vec3 flashCurve( vec3 x ) {
	const float P = 1.0, a = 1.06, m = 0.22, l = 0.36, c = 1.28;
	const float l0 = ( P - m ) * l / a;
	const float S0 = m + l0, S1 = m + a * l0, C2 = a * P / ( P - S1 ), CP = - C2 / P;
	vec3 w0 = 1.0 - smoothstep( vec3( 0.0 ), vec3( m ), x );
	vec3 w2 = step( vec3( m + l0 ), x );
	vec3 w1 = 1.0 - w0 - w2;
	vec3 T = m * pow( max( x, 0.0 ) / m, vec3( c ) );
	vec3 S = P - ( P - S1 ) * exp( CP * ( x - S0 ) );
	vec3 L = m + a * ( x - m );
	return T * w0 + L * w1 + S * w2;
}
vec3 flashFilmic( vec3 c ) {
	// a little cross-talk so very bright colours roll off to white instead of clipping to a primary
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = mix( c, vec3( l ), clamp( l * 0.10 - 0.05, 0.0, 0.55 ) );
	return clamp( flashCurve( c ), 0.0, 1.0 );
}
`;

let patched = false;
export function patchThreeChunks(): void {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = fogParsVertex;
  C.fog_vertex = fogVertex;
  C.fog_pars_fragment = fogParsFragment;
  C.fog_fragment = fogFragment;
  // soft border of the shadow frustum (2D shadow maps only: everything before the first other helper)
  const sh = C.shadowmap_pars_fragment, cut = sh.indexOf('getSunShadow');
  const head = cut > 0 ? sh.slice(0, cut) : sh, tail = cut > 0 ? sh.slice(cut) : '';
  C.shadowmap_pars_fragment = head.replaceAll(
    'return mix( 1.0, shadow, shadowIntensity );',
    `vec2 sfE = abs( shadowCoord.xy * 2.0 - 1.0 );
			return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.82, 0.99, max( sfE.x, sfE.y ) ) ) );`,
  ) + tail;
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `${FILMIC_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return flashFilmic( color * toneMappingExposure ); }`,
  );
  const lib = THREE.UniformsLib as unknown as Record<string, Record<string, unknown>>;
  lib.fog.uFogP = FOG_U;
  for (const s of Object.values(THREE.ShaderLib)) if ('fogColor' in s.uniforms) (s.uniforms as Record<string, unknown>).uFogP = FOG_U;
}
patchThreeChunks();

/** Uniforms a custom `fog: true` ShaderMaterial needs. */
export function fogUniforms(): Record<string, THREE.IUniform> {
  return {
    fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2000 },
    uFogP: FOG_U,
  };
}

export function createWorldUniforms(): WorldUniforms {
  const uAmbSky = { value: new THREE.Color(0.4, 0.45, 0.5) }, uAmbGround = { value: new THREE.Color(0.15, 0.15, 0.14) };
  return {
    uTime: { value: 0 }, uWet: { value: 0 }, uWetLine: { value: 0 }, uRain: { value: 0 }, uCloud: { value: 0.2 }, uNight: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(3, 3, 3) },
    uFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogSun: { value: new THREE.Color(0.9, 0.8, 0.6) }, uFogDensity: { value: 0.0004 },
    uAmbSky, uAmbGround, uSkyColor: uAmbSky, uGroundColor: uAmbGround,
    uWind: { value: new THREE.Vector2(2, 1) }, uExposure: { value: 1 },
    uEnv: { value: null }, uEnvMaxLod: { value: 5 }, uAirMap: { value: null }, uAirRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
}
