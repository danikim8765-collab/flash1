/**
 * One lit ground shader, three variants (defines):
 *   RIBBON  road, kerbs, run-off, verge: works in track space (s, d)
 *   DECAL   paint on top of the ribbon: colour from a mask atlas, everything else (rubber, water, light) identical
 *   TERRAIN landscape beyond the verge: works in world space
 * MIRROR (medium and up): a wet road shows the real mirrored scene (mirror.ts); without it, or on a merely damp road, the
 * walls of light from lightmaps.ts stand in for it.
 * plus THEME_COAST | THEME_FOREST | THEME_DESERT | THEME_CITY, and RICH on high tiers, CHEAP on low.
 */
import { CAPE } from '../../track/cape';
import { HAZE_GLSL } from './shared';

export const GROUND_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
varying vec3 vWP; varying vec3 vNor; varying vec3 vAmb;
uniform samplerCube uEnv; uniform float uEnvMaxLod;
#ifdef TERRAIN
	attribute float aDist;
	varying float vDist;
#else
	attribute vec4 aSD, aSurf, aMisc;
	attribute vec4 aRef;     // pit path, wall, lap direction x z (length = 1 + 8 * curvature)
	varying vec4 vSD, vSurf, vRef, vMisc;
	#ifdef SURVEY
		attribute vec4 aWide; varying vec4 vWide;     // half width, tarmac beyond the white line, paint on it, start of a service road
	#endif
	#ifdef LAWN
		attribute float aStrip; varying float vStrip;  // metres past the white line to where the gravel begins behind a strip of grass
	#endif
#endif
#ifdef DECAL
	attribute vec4 aCol;
	varying vec4 vCol; varying vec2 vUvD;
#endif
void main() {
	vec3 transformedNormal = normalMatrix * normal;
	vec4 worldPosition = modelMatrix * vec4( position, 1.0 );
	vec4 mvPosition = viewMatrix * worldPosition;
	gl_Position = projectionMatrix * mvPosition;
	#ifdef TERRAIN
		gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99999 );
		vDist = aDist;
	#else
		vSD = aSD; vSurf = aSurf; vMisc = aMisc; vRef = aRef;
		#ifdef SURVEY
			vWide = aWide;
		#endif
		#ifdef LAWN
			vStrip = aStrip;
		#endif
	#endif
	#ifdef DECAL
		vCol = aCol; vUvD = uv;
	#endif
	vWP = worldPosition.xyz; vNor = normal;
	vAmb = textureLod( uEnv, normalize( normal ), uEnvMaxLod ).rgb;
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`;

export const GROUND_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
varying vec3 vWP; varying vec3 vNor; varying vec3 vAmb;
uniform sampler2D uNoise;
uniform highp sampler2DArray uDetail;
uniform samplerCube uEnv;
uniform float uEnvMaxLod, uTime, uWet, uWetLine, uRain, uFlood, uNight;
uniform vec3 uSunDir, uSunColor;
uniform vec3 uGrassA, uGrassB, uSoil, uRock, uGravelC, uBandA, uBandB, uKerbA, uKerbB, uTar;
#ifdef SURVEY
	uniform sampler2D uLand; uniform vec4 uLandMap;
	/** what the survey found on the ground beyond the barriers: woods stand on dark needles, lots and lanes are bare */
	vec3 surveyed( vec3 c, vec2 p, vec4 lo, vec4 mi, float keep, inout float layer, inout float bump ) {
		vec4 m = texture2D( uLand, ( p - uLandMap.xy ) * uLandMap.zw );
		float n = ( mi.r - 0.5 ), wood = smoothstep( 0.22, 0.46, m.b + n * 0.2 ) * keep;
		c = mix( c, mix( uSoil * 0.9, uSoil * vec3( 0.52, 0.55, 0.5 ), smoothstep( 0.6, 0.9, m.b ) ) * ( 0.55 + 0.75 * mi.g ), wood * 0.86 );
		float worn = smoothstep( 0.30, 0.62, m.r + n * 0.5 + ( lo.r - 0.5 ) * 0.3 ) * keep, hard = smoothstep( -0.55, 0.55, ( m.g - 0.5 ) * 12.0 + n * 1.5 ) * keep;
		vec3 pave = mix( vec3( 0.200, 0.190, 0.172 ), mix( uGravelC * 0.78, uSoil * 1.7, 0.4 ), m.a ) * ( 0.84 + 0.32 * mi.g ) * ( 0.92 + 0.16 * lo.b );
		#ifdef THEME_AIRFIELD
			// ripe corn and hay: straw in long rows, not bare ground
			float straw = smoothstep( 0.35, 0.8, m.a ) * smoothstep( 0.12, 0.30, m.r ) * ( 1.0 - max( worn, hard ) ) * ( 1.0 - wood ) * keep; c = mix( c, vec3( 0.300, 0.235, 0.098 ) * ( 0.72 + 0.56 * mi.g ) * ( 0.90 + 0.20 * lo.b ), straw * 0.8 );
			// where a summer of visitors walks, the lawn is thin and brown, not sand
			pave = mix( pave, vec3( 0.196, 0.178, 0.096 ) * ( 0.66 + 0.68 * mi.g ), smoothstep( 0.3, 0.7, m.a ) * ( 1.0 - hard ) ); worn *= 0.82;
		#endif
		float g = max( worn, hard ); c = mix( c, pave, g * 0.94 ); if ( g > 0.5 ) { layer = 0.0; bump = 0.5; }
		return c;
	}
#endif
#ifdef TERRAIN
	varying float vDist;
#else
	varying vec4 vSD, vSurf, vRef, vMisc;
	#ifdef SURVEY
		varying vec4 vWide;
		#ifdef LAWN
			varying float vStrip;
		#endif
		#define HALF vWide.x
	#else
		#define HALF uHalf
	#endif
	uniform float uHalf, uLen, uCanyon, uGlow;
	uniform vec4 uPit;       // s0, s1, s2, s3
	uniform vec4 uPitD;      // side, wall, lane, garage (|d|)
	uniform sampler2D uPool;
	uniform highp sampler2DArray uNeon;
	uniform vec4 uCarLight[ 8 ];
	uniform int uCarLights;
	uniform sampler2D uRoad; // the race's own traces (sim/ground.ts): rubber, crumbs | pressed grass, water, soil | torn ground
	uniform vec2 uRoadK;
#endif
#if defined( MIRROR ) && ! defined( TERRAIN )
	#define REAL_MIRROR
	uniform sampler2D uMirror, uAirTex; uniform mat4 uMirrorVP, uAirVP; uniform float uMirrorOn, uMirrorLod; uniform vec3 uAirUv;
	/** what the mirrored picture shows in a direction */
	vec3 mirrored( vec3 R, float lod ) {
		vec4 q = uMirrorVP * vec4( R, 0.0 );
		vec3 c = textureLod( uMirror, clamp( q.xy / max( q.w, 0.02 ) * 0.5 + 0.5, 0.004, 0.996 ), lod ).rgb;
		return c;
	}
#endif
#ifdef DECAL
	uniform sampler2D uAtlas;
	varying vec4 vCol; varying vec2 vUvD;
#endif

float sq( float x ) { return x * x; }
/** box-filtered square wave: 1 for fract(x) < duty, with w = pixel width in periods */
float stripes( float x, float duty, float w ) {
	w = max( w, 1e-4 );
	float a = x - 0.5 * w, b = x + 0.5 * w;
	return clamp( ( floor( b ) * duty + min( fract( b ), duty ) - floor( a ) * duty - min( fract( a ), duty ) ) / w, 0.0, 1.0 );
}
#ifdef RICH
	#define NEON_TAPS 6
	#define MIRROR_TAPS 5
#else
	#define MIRROR_TAPS 3
	#define NEON_TAPS 4
#endif
/** antialiased line of half width h around c */
float line( float x, float c, float h, float w ) {
	w = max( w, 1e-4 );
	return clamp( ( min( x + 0.5 * w, c + h ) - max( x - 0.5 * w, c - h ) ) / w, 0.0, 1.0 );
}
float hash11( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; p *= p + p; return fract( p ); }
vec2 envBRDF( float rough, float nv ) {
	vec4 r = rough * vec4( -1.0, -0.0275, -0.572, 0.022 ) + vec4( 1.0, 0.0425, 1.04, -0.04 );
	float a = min( r.x * r.x, exp2( -9.28 * nv ) ) * r.x + r.y;
	return vec2( -1.04, 1.04 ) * a + r.zw;
}
float ggx( float nh, float a ) { float a2 = a * a, d = nh * nh * ( a2 - 1.0 ) + 1.0; return a2 / ( PI * d * d ); }
float envLod( float r ) { return uEnvMaxLod * r * ( 2.0 - r ); }

#ifdef RICH
/** expanding rings of rain drops; returns a normal offset */
vec2 ripples( vec2 p, float t ) {
	vec2 o = vec2( 0.0 );
	for ( int k = 0; k < 2; k ++ ) {
		vec2 q = p * ( k == 0 ? 3.1 : 4.7 ) + float( k ) * 7.3, c = floor( q ), f = fract( q ) - 0.5;
		float h = hash11( dot( c, vec2( 127.1, 311.7 ) ) + float( k ) );
		float ph = fract( t * ( 0.9 + 0.5 * h ) + h * 13.0 );
		vec2 ctr = ( vec2( fract( h * 71.0 ), fract( h * 193.0 ) ) - 0.5 ) * 0.5;
		vec2 v = f - ctr; float r = length( v ) + 1e-4;
		o += v / r * sin( ( r - ph * 0.45 ) * 55.0 ) * ( 1.0 - smoothstep( 0.0, 0.07, abs( r - ph * 0.45 ) ) ) * ( 1.0 - ph );
	}
	return o;
}
#endif

/** dry blades among the green ones, rust-coloured pebbles among the grey */
#define WARM( a ) ( 1.0 + ( ( a ) - 0.5 ) * ( layer > 0.5 && layer < 1.5 ? vec3( 0.65, -0.25, 0.1 ) : vec3( 0.6, 0.0, -0.6 ) ) )
#define SEA ${CAPE.sea.toFixed(1)}
/** open country for a theme. mown = 1 beside the track, 0 in the landscape */
vec3 country( vec2 wp, float up, float height, vec4 lo, vec4 mi, float mown, out float layer, out float bump ) {
	#if defined( THEME_DESERT )
		layer = 4.0; bump = 0.75;
		vec3 c = mix( uGrassA, uGrassB, smoothstep( 0.3, 0.72, lo.r + ( mi.r - 0.5 ) * 0.25 ) );
		c = mix( c, uSoil, smoothstep( 0.62, 0.85, lo.g ) * 0.5 );
		return mix( c, uRock, ( 1.0 - smoothstep( 0.72, 0.86, up ) ) * 0.75 );
	#elif defined( THEME_CITY )
		layer = 3.0; bump = 0.55;
		vec3 c = mix( uGrassA, uGrassB, smoothstep( 0.35, 0.7, lo.r ) );
		return c * ( 0.86 + 0.28 * mi.g );
	#else
		layer = 1.0; bump = 0.9;
		vec3 c = mix( uGrassA, uGrassB, clamp( smoothstep( 0.2, 0.8, lo.r + ( mi.r - 0.5 ) * 0.35 ) * mix( 1.0, 0.45, mown ), 0.0, 1.0 ) );
		float bare = smoothstep( 0.58, 0.95, lo.g + ( mi.g - 0.5 ) * 0.3 ) * ( 1.0 - mown * 0.8 );
		#ifdef THEME_PAULISTA
			bare = smoothstep( 0.73, 0.84, lo.g + 0.27 * ( mi.g - 0.5 ) + 0.12 * ( lo.b - 0.5 ) );
			bump += bare * 0.35;
		#endif
		c = mix( c, uSoil, bare * 0.75 );
		#if defined( THEME_FOREST ) || defined( THEME_ARDENNES )
			#define ROCK_UP 0.13      // alpine meadows climb steeper before the rock shows
		#else
			#define ROCK_UP 0.0
		#endif
		float steep = ( 1.0 - smoothstep( 0.66 - ROCK_UP, 0.82 - ROCK_UP, up + ( lo.r - 0.5 ) * 0.10 + ( mi.r - 0.5 ) * 0.05 ) );
		c = mix( c, uRock * ( 0.8 + 0.4 * mi.g ), steep );
		// the same lawn seen from further off: clumps, thin places, dry ones
		vec4 far = texture( uDetail, vec3( wp.yx * 0.057 + 0.31, 1.0 ) );
		c *= ( 0.80 + 0.40 * mi.g ) * ( 0.88 + 0.24 * lo.b ) * ( 0.30 + 1.40 * far.b ) * ( 1.0 + ( far.a - 0.5 ) * vec3( 0.45, -0.1, 0.1 ) );
		if ( steep + bare > 0.7 ) layer = 2.0;
		#ifdef THEME_COAST
			// small fields between dry-stone walls: vines, stubble, turned red earth, pasture
			vec2 fq = mat2( 0.906, 0.423, -0.423, 0.906 ) * wp + ( mi.rg - 0.5 ) * 2.4, fc = vec2( 58.0, 41.0 ), fi = floor( fq / fc ), fa = fq - fi * fc;
			float fh = hash11( dot( fi, vec2( 17.13, 41.7 ) ) + 3.0 ), rim = min( min( fa.x, fc.x - fa.x ), min( fa.y, fc.y - fa.y ) ), land = ( 1.0 - mown ) * smoothstep( 0.90, 0.955, up ) * smoothstep( 3.0, 5.0, height - SEA );
			float furrow = stripes( fa.y / 2.6, 0.5, distance( cameraPosition.xz, wp ) * 0.0016 );
			vec3 crop = fh < 0.26 ? mix( vec3( 0.23, 0.155, 0.085 ), vec3( 0.062, 0.098, 0.022 ), furrow ) : fh < 0.46 ? vec3( 0.36, 0.265, 0.105 ) * ( 0.88 + 0.2 * furrow ) : fh < 0.60 ? vec3( 0.245, 0.125, 0.066 ) * ( 0.82 + 0.3 * furrow ) : fh < 0.78 ? vec3( 0.088, 0.128, 0.034 ) : c;
			c = mix( c, crop * ( 0.8 + 0.4 * mi.g ), land * smoothstep( 1.0, 1.8, rim ) * 0.86 );
			c = mix( c, vec3( 0.33, 0.29, 0.215 ) * ( 0.7 + 0.6 * mi.r ), land * ( 1.0 - smoothstep( 0.35, 0.95, rim ) ) * 0.75 );
			float beach = ( 1.0 - smoothstep( 1.0, 1.5, height - SEA + ( mi.r - 0.5 ) * 0.6 ) ) * ( 1.0 - mown );
			c = mix( c, vec3( 0.50, 0.41, 0.28 ), beach );
			if ( beach > 0.5 ) layer = 4.0;
		#endif
		return c;
	#endif
}

void main() {
	vec3 V = normalize( cameraPosition - vWP );
	vec3 N0 = normalize( vNor );
	vec3 alb; float rough = 0.9, bump = 0.5, layer = 0.0, water = 0.0, film = 0.0, alpha = 1.0, specOcc = 1.0;
	vec3 nAdd = vec3( 0.0 );
	float dist = distance( cameraPosition, vWP );

#ifdef TERRAIN
	vec3 T = vec3( 1.0, 0.0, 0.0 ), B = vec3( 0.0, 0.0, 1.0 );
	vec2 duv = vWP.xz * 0.5;
	vec4 lo = texture2D( uNoise, vWP.xz * 0.0063 ), mi = texture2D( uNoise, vWP.zx * 0.043 );
	alb = country( vWP.xz, N0.y, vWP.y, lo, mi, 0.0, layer, bump );
	#ifdef SURVEY
		alb = surveyed( alb, vWP.xz, lo, mi, 1.0, layer, bump );
	#elif defined( THEME_FOREST )
		// needle floor under the woods away from the lap
		alb = mix( alb, uSoil * ( 0.6 + 0.8 * mi.g ), smoothstep( 25.0, 90.0, vDist ) * smoothstep( 0.42, 0.62, lo.b * 0.5 + mi.r * 0.5 ) * 0.8 );
	#endif
	#ifdef THEME_DESERT
		// long dune ripples that survive at distance
		vec4 du = texture2D( uNoise, vWP.xz * vec2( 0.011, 0.034 ) );
		nAdd.xz += ( du.rb - 0.5 ) * 0.35;
	#endif
	vec4 det = texture( uDetail, vec3( duv, layer ) );
	alb *= det.b * 2.0 * WARM( det.a );
	#ifdef CANOPY
		// crowns side by side: light catches their tops, between them it is dark
		float spr = smoothstep( 0.62, 0.88, texture2D( uLand, ( vWP.xz - uLandMap.xy ) * uLandMap.zw ).b );
		float size = mix( 6.6, 3.7, spr ), F = 9.0; vec2 cp = vWP.xz / size + ( mi.rb - 0.5 ) * 0.5, ci = floor( cp ), cf = cp - ci, toC = vec2( 0.0 ); float tint = 0.5;
		for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) {
			vec2 o = vec2( float( i ), float( j ) ); vec3 h3 = fract( vec3( ci.xyx + o.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); h3 += dot( h3, h3.yzx + 33.33 ); vec3 r3 = fract( ( h3.xxy + h3.yzz ) * h3.zyx );
			vec2 v = o + 0.12 + 0.76 * r3.xy - cf; float q = dot( v, v ) * mix( 1.25, 0.8, r3.z ); if ( q < F ) { F = q; toC = v; tint = r3.z; }
		}
		float blur = smoothstep( 0.3, 1.1, max( fwidth( cp.x ), fwidth( cp.y ) ) ), dome = mix( sqrt( max( 0.0, 1.0 - F * 1.7 ) ), 0.62, blur ), leaf = clamp( ( texture( uDetail, vec3( vWP.zx * vec2( 0.083, 0.071 ) + vWP.y * 0.02, 1.0 ) ).b - 0.5 ) * 2.6 + 0.5, 0.0, 1.3 );
		alb = mix( mix( vec3( 0.046, 0.066, 0.021 ), vec3( 0.084, 0.100, 0.031 ), lo.r * 0.5 + tint * 0.5 ), mix( vec3( 0.021, 0.034, 0.016 ), vec3( 0.036, 0.053, 0.023 ), lo.r * 0.5 + tint * 0.5 ), spr ) * ( 0.16 + 1.18 * dome ) * ( 0.45 + 1.10 * leaf ) * mix( 0.40, 1.0, smoothstep( 0.1, 0.8, vDist ) );
		nAdd.xz += - toC * ( 1.0 - blur ) * mix( 1.7, 2.1, spr ); bump = 0.0; det.rg = vec2( 0.5 );
	#endif
	film = uWet * 0.55; specOcc = TURF;
	float key = mix( 1.0, 0.06 + 0.94 * exp( - vDist / 55.0 ), uNight );
#else
	float s = vSD.x, d = vSD.y, ad = abs( d ), hw = HALF, k = vSD.w, side = d > 0.0 ? 1.0 : -1.0;
	float fd = max( fwidth( d ), 1e-4 ), fs = max( fwidth( s ), 1e-4 );
	// T points left (+d), B along the lap (+s): smooth across triangles, so mirrored lights bend with the road
	vec2 lap = normalize( vRef.zw + vec2( 1e-6, 0.0 ) );
	vec3 B = vec3( lap.x, 0.0, lap.y ), T = vec3( lap.y, 0.0, - lap.x );

	// inside a yard the lap runs together in the middle: the tarmac there is laid square to the world
	float yard = step( 5e2, vRef.y ) * step( hw, ad );
	vec2 g2 = mix( vec2( d, s ), vWP.zx, yard );
	vec4 lo = texture2D( uNoise, vec2( g2.x * 0.031 + 0.17, g2.y * 0.0137 ) );
	vec4 mi = texture2D( uNoise, vec2( g2.x * 0.163 + g2.y * 0.021, g2.y * 0.121 - g2.x * 0.03 ) );
	vec4 st = texture2D( uNoise, vec2( g2.x * 0.205 + 0.3, g2.y * 0.0083 ) );   // tyre-wide streaks drawn out along the lap

	vec4 rd = texture2D( uRoad, vec2( d * uRoadK.x + 0.5, s * uRoadK.y ) );
	float stand = max( rd.b - 0.504, 0.0 ) * 2.02, swept = max( 0.5 - rd.b, 0.0 ) * 2.0;
	float px1 = max( fd, fs );     // how much road one pixel covers

	// ---- which surface
	float beyond = ad - hw;
	float isPit = vSurf.a;
	float kerbW = k > 0.12 ? k : 0.0;
	float onKerb = step( 0.0, beyond ) * step( beyond, kerbW + 0.02 ) * step( 0.12, k );
	float edge = beyond - kerbW;
	float lined = beyond - vMisc.w * 3.0;       // same, but gliding past the ends of a kerb: for painted lines
	float jag = ( mi.r - 0.5 ) * 0.5;
	#ifdef SURVEY
		float past = min( min( edge, beyond - vWide.y ), vWide.w - ad );      // the tarmac goes on beyond the white line for as far as it really does
		float grass = smoothstep( 0.42, 0.58, vSurf.r + jag * 0.7 ) * smoothstep( 0.02, 0.10, past + jag * 0.30 );
		float gravel = smoothstep( 0.42, 0.58, vSurf.g + jag * 0.7 ) * smoothstep( 0.02, 0.10, past + jag * 0.24 );
		#ifdef LAWN
			float lawn = gravel * smoothstep( 0.0, 0.12, vStrip + jag * 0.6 - beyond ); grass = max( grass, lawn ); gravel -= lawn;
		#endif
		#ifdef ISLE
			// where the pit lane runs through the grass beside the lap, only the lane itself is tarmac
			float isle = step( 0.25, isPit ) * step( isPit, 0.75 ), strip = line( ad, abs( vRef.x ), 3.9, fd ) * step( 0.5, abs( vRef.x ) ) * step( 0.0, beyond );
			isPit = mix( isPit, strip, isle ); grass *= 1.0 - strip * isle; gravel *= 1.0 - strip * isle;
			if ( isle * strip > 0.5 ) past = abs( ad - abs( vRef.x ) ) - 3.9; else if ( vSurf.a > 0.75 && beyond > 0.0 ) { grass = 0.0; past = - 5.0; }
		#endif
	#else
		float grass = smoothstep( 0.42, 0.58, vSurf.r + jag * 0.7 ) * smoothstep( 0.10, 0.16, edge + jag * 0.22 );
		float gravel = smoothstep( 0.42, 0.58, vSurf.g + jag * 0.7 ) * smoothstep( 0.9, 1.0, edge + jag * 0.5 );
	#endif
	#ifdef THEME_PAULISTA
		// Loose stone shoulders outside the painted apron. Visual only, leaving the surveyed surfaces intact.
		float trap = max( smoothstep( 1160.0, 1195.0, s ) - smoothstep( 1410.0, 1435.0, s ),
			smoothstep( 3010.0, 3045.0, s ) - smoothstep( 3200.0, 3225.0, s ) );
		gravel = max( gravel, step( d, 0.0 ) * smoothstep( 0.0, 0.35, beyond - 16.0 + 9.0 * trap + jag ) * trap );
	#endif
	float wild = max( grass, smoothstep( 0.15, 0.6, vMisc.z ) );      // beyond the barrier everything is landscape
	#ifdef THEME_CITY
		wild = smoothstep( 0.3, 0.5, vMisc.z );
	#endif
	float offroad = max( wild, gravel ) * ( 1.0 - onKerb ) * step( 0.0, beyond );
	float paint = 0.0;

	// ---- asphalt
	float tone = 1.0 + ( lo.r - 0.5 ) * 0.36 + ( mi.r - 0.5 ) * 0.34 + ( mi.b - 0.5 ) * 0.22;
	// paver lanes laid in runs, with a sealed seam between them and joints across
	float lw = 2.0 * hw / 3.0, lane = floor( ( d + hw ) / lw + 0.0001 ), run = floor( s / 187.0 + hash11( lane + 7.0 ) );
	tone *= 0.93 + 0.14 * hash11( lane * 17.0 + run * 3.1 );
	float wob = ( st.b - 0.5 ) * 0.10;
	float seam = line( mod( d + hw + wob + 0.5 * lw, lw ) - 0.5 * lw, 0.0, 0.014, fd ) * step( ad, hw - 0.4 ) * smoothstep( 0.30, 0.62, lo.b );
	float cell = floor( s / 31.0 ), js0 = ( 0.15 + 0.7 * hash11( cell + 0.5 ) ) * 31.0;
	float joint = line( s - cell * 31.0 + ( mi.b - 0.5 ) * 0.08, js0, 0.020, fs ) * step( 0.35, hash11( cell + 91.0 ) );
	// repair patches: rectangles of newer, darker asphalt with sealed borders
	float pc = floor( s / 23.0 ), ph = hash11( pc * 1.7 + lane * 9.0 + 3.0 );
	float px = s - pc * 23.0 - 11.5, pl = 2.0 + 7.0 * hash11( ph * 91.0 ), py = mod( d + hw, lw ) - lw * ( 0.35 + 0.3 * hash11( ph * 47.0 ) ), pw = lw * ( 0.16 + 0.2 * hash11( ph * 13.0 ) );
	float inP = line( px, 0.0, pl, fs ) * line( py, 0.0, pw, fd ) * step( PATCHY, ph );
	float rimP = inP * ( 1.0 - line( px, 0.0, pl - 0.05, fs ) * line( py, 0.0, pw - 0.05, fd ) );
	tone *= 1.0 - inP * 0.2;
	alb = uTar * tone;
	alb *= 1.0 - 0.52 * max( max( seam, joint * 0.8 ), rimP * 0.7 );
	// hairline cracks filled with bitumen
	float cr = abs( mi.g - 0.5 + ( st.r - 0.5 ) * 0.2 );
	alb *= 1.0 - CRACKS * ( 1.0 - smoothstep( 0.0, 0.022 + fd * 0.12, cr ) ) * smoothstep( 0.55, 0.75, lo.b ) * ( 1.0 - smoothstep( 0.05, 0.25, fd ) );
	rough = 0.86 - inP * 0.05;
	#ifndef CHEAP
		// the stones in the tar, each with its own grey: only where they are bigger than a pixel
		vec4 grit = texture( uDetail, vec3( g2 * 1.63 + 0.37, 0.0 ) );
		alb *= 1.0 + ( grit.b - 0.5 ) * 0.85 * ( 1.0 - smoothstep( 0.006, 0.05, px1 ) );
	#endif

	// rubber: broad groove on the racing line, two denser wheel tracks, skid marks where cars brake
	float x = d - vSD.z, br = vMisc.x, dr = vMisc.y;
	float work = 0.50 + 0.42 * br + 0.28 * dr;
	float groove = exp( - x * x / 3.0 );
	float tracks = exp( - sq( ( x - 0.8 ) / 0.36 ) ) + exp( - sq( ( x + 0.8 ) / 0.36 ) );
	float rub = ( groove * 0.66 + tracks * 0.26 ) * work * ( 0.80 + 0.40 * st.b ) * GROOVE;
	float skid = smoothstep( 0.58, 0.80, st.b + ( st.r - 0.5 ) * 0.5 ) * exp( - x * x / 12.0 ) * ( br * 0.62 + dr * 0.28 );
	skid += smoothstep( 0.72, 0.9, st.g ) * exp( - x * x / 30.0 ) * 0.16;
	rub = clamp( rub + skid * 0.6, 0.0, 0.92 ) * step( ad, hw + 2.5 );
	// what this race has added: the line grows darker and wider lap by lap
	rub = clamp( rub + rd.r * ( 0.30 + 0.34 * st.b + 0.14 * st.r ), 0.0, 0.95 );
	// dust gathers off line
	float off = smoothstep( 2.2, 4.8, abs( x ) ) * smoothstep( -0.2, 0.8, 1.0 - max( beyond, 0.0 ) );
	alb = mix( alb, uSoil * 0.62, off * DUST * ( 0.35 + 0.9 * mi.g ) );

	// ---- painted run-off, pit apron
	float paintKeep = 0.80 + 0.36 * ( mi.g - 0.5 ) + 0.2 * ( st.r - 0.5 );
	float band = smoothstep( 0.42, 0.58, vSurf.b ) * step( 0.0, edge ) * ( 1.0 - wild );
	#ifdef SURVEY
	{
		// run-off is newer, darker tarmac; where a corner is famous for it, broad bands follow the road: red, yellow, red, white
		float out1 = step( 0.0, beyond ) * ( 1.0 - wild ) * ( 1.0 - gravel ) * ( 1.0 - isPit );
		alb = mix( alb, uTar * 0.74 * tone, out1 * smoothstep( 0.0, 0.05, edge ) );
		float on = out1 * smoothstep( 0.42, 0.58, vWide.z ) * step( 0.0, edge ) * ( 1.0 - smoothstep( 24.0, 24.2, edge ) ), q = edge / 2.0, id = floor( q ), f = fract( q ), fq = fd / 2.0;
		float bar = line( f, 0.5, 0.42, fq );
		vec3 pc3 = mod( id, 4.0 ) < 0.5 ? uBandA : mod( id, 4.0 ) < 1.5 ? uBandB : mod( id, 4.0 ) < 2.5 ? uBandA : vec3( 0.60 );
		alb = mix( alb, pc3 * 0.92, on * bar * clamp( paintKeep, 0.0, 1.0 ) );
		rough = mix( rough, 0.58, on * bar ); paint = on * bar;
		float lane = step( vWide.w + 1.0, vRef.y ), le = max( line( ad, vWide.w + 0.24, 0.06, fd ), line( ad, vRef.y - 0.7, 0.06, fd ) ) * lane; alb = mix( alb, vec3( 0.60 ), le * paintKeep * ( 1.0 - wild ) );
	}
	#elif defined( THEME_CITY )
	{
		float w1 = line( lined, 0.55, 0.16, fd ) * ( 1.0 - onKerb );
		alb = mix( alb, vec3( 0.13, 0.128, 0.132 ) * tone, band );
		alb = mix( alb, uBandA, band * w1 * paintKeep );
		rough = mix( rough, 0.6, band * w1 );
	}
	#else
	{
		float a1 = line( edge, 1.75, 1.35, fd ), w1 = line( edge, 3.28, 0.08, fd ), b1 = line( edge, 4.35, 0.85, fd );
		float chev = stripes( ( s + edge * 1.6 ) / 9.0, 0.5, ( fs + fd * 1.6 ) / 9.0 );
		float far = smoothstep( 5.6, 5.7, edge ) * line( mod( edge - 5.6, 3.2 ), 1.6, 0.22, fd );
		vec3 pc3 = uBandA * ( 0.78 + 0.34 * chev ) * a1 + vec3( 0.62 ) * w1 + uBandB * b1 + uBandA * 0.8 * far;
		float pm = clamp( a1 + w1 + b1 + far, 0.0, 1.0 );
		alb = mix( alb, pc3 / max( pm, 1e-3 ), band * pm * clamp( paintKeep, 0.0, 1.0 ) );
		rough = mix( rough, 0.58, band * pm );
		paint = band * pm;
	}
	#endif
	if ( isPit > 0.01 ) {
		float a = ad, sg = uPitD.x;
		alb = mix( alb, vec3( 0.118, 0.118, 0.122 ) * ( 0.8 + 0.4 * tone * 0.5 + 0.2 * lo.g ), isPit * step( 0.0, beyond ) );
		float dw = abs( vRef.x );
		float inner = line( a, dw - 3.05, 0.07, fd ), outer = line( a, dw + 3.4, 0.07, fd );
		#ifdef SURVEY
			outer *= step( vRef.y - 15.0, dw );
		#endif
		float pathOn = step( 0.5, dw );
		float sep = pathOn * smoothstep( hw + 0.2, hw + 1.2, dw - 3.0 );
		float lines = max( inner * sep, outer * pathOn * step( hw, a ) );
		// gore between track and lane
		float gore = step( hw + 0.25, a ) * step( a, dw - 3.2 ) * stripes( ( s + a * 1.0 ) / 3.0, 0.28, ( fs + fd ) / 3.0 ) * sep * step( dw, uPitD.z - 0.05 );
		#ifndef SURVEY
			lines = max( lines, gore * 0.8 );
		#endif
		alb = mix( alb, vec3( 0.62 ), isPit * clamp( lines * paintKeep, 0.0, 1.0 ) );
		rub = max( rub, isPit * 0.45 * exp( - sq( ( a - dw ) / 1.1 ) ) * st.b );
	}

	// ---- white track limits
	float ws = line( ad, hw - 0.09, 0.09, fd );
	alb = mix( alb, vec3( 0.66, 0.66, 0.64 ), ws * clamp( paintKeep + 0.12, 0.0, 1.0 ) );
	rough = mix( rough, 0.55, ws );

	#ifdef DECAL
		float mask = texture2D( uAtlas, vUvD ).r;
		alpha = mask * vCol.a * clamp( paintKeep + 0.15, 0.0, 1.0 );
		if ( alpha < 0.004 ) discard;
		alb = vCol.rgb * vCol.rgb; rough = 0.55; paint = 1.0;
	#endif

	alb = mix( alb, vec3( 0.021, 0.021, 0.023 ), rub * ( 1.0 - 0.45 * max( ws, paint ) ) );
	rough = mix( rough, 0.62, rub );

	// ---- crumbs of rubber: single black bits close by, a dull speckled drift further off. Where they lie it is slippery
	float crumbs = rd.g * ( 1.0 - offroad );
	if ( crumbs > 0.015 ) {
		float drift = crumbs * smoothstep( 0.18, 0.72, mi.r * 0.55 + mi.a * 0.45 + crumbs * 0.32 );
		#ifdef CHEAP
			alb = mix( alb, vec3( 0.020, 0.019, 0.018 ), min( drift * 1.2, 0.7 ) );
		#else
			vec2 cq = g2 * vec2( 23.0, 17.0 ), ci = floor( cq ), cf = cq - ci - 0.5;
			float h = hash11( dot( ci, vec2( 0.731, 0.417 ) ) + 3.1 ), hr = 0.16 + 0.30 * fract( h * 37.0 );
			vec2 co = cf - ( vec2( fract( h * 71.0 ), fract( h * 193.0 ) ) - 0.5 ) * 0.5; co = vec2( co.x + co.y * ( h - 0.5 ), co.y * ( 0.55 + 0.5 * fract( h * 11.0 ) ) );
			float r2 = length( co ), bit = ( 1.0 - smoothstep( hr * 0.75, hr, r2 ) ) * step( fract( h * 5.7 ), drift * 1.9 );
			float seen = 1.0 - smoothstep( 0.012, 0.045, px1 );
			nAdd += ( T * co.x + B * co.y ) * bit * seen * 2.4;
			alb = mix( alb, vec3( 0.016, 0.015, 0.015 ), mix( min( drift * 1.35, 0.72 ), max( bit * 0.94, min( drift * 0.7, 0.42 ) ), seen ) );
		#endif
		rough = mix( rough, 0.95, min( drift * 1.5, 1.0 ) );
	}
	// soil and stones dragged onto the road
	float spill = rd.a * ( 1.0 - offroad );
	// the edge of the road is never clean: earth creeps over the paint where the verge begins
	#if ! defined( THEME_CITY )
		#ifdef SURVEY
			#define VERGE past
		#else
			#define VERGE beyond
		#endif
		spill = max( spill, ( 1.0 - smoothstep( 0.05, 0.85, - VERGE ) ) * step( k, 0.12 ) * smoothstep( 0.3, 0.7, vSurf.r + vSurf.g ) * 0.42 );
	#endif
	if ( spill > 0.01 ) {
		float sc = smoothstep( 0.30, 0.62, spill * 0.95 + ( mi.a - 0.5 ) * 0.75 + ( st.g - 0.5 ) * 0.35 );
		alb = mix( alb, mix( uSoil, uGravelC, smoothstep( 0.3, 0.7, vSurf.g ) ) * ( 0.55 + 0.6 * mi.g ), sc * 0.82 ); rough = mix( rough, 0.96, sc ); rub *= 1.0 - 0.7 * sc;
	}

	// ---- kerbs
	if ( onKerb > 0.5 ) {
		float u = beyond / k;
		float kst = stripes( s / 2.4, 0.5, fs / 2.4 );
		vec3 kc = mix( uKerbB, uKerbA, kst );
		#ifdef TRICOLOUR_KERBS
			float segment = mod( floor( s / 1.2 ), 3.0 );
			kc = segment < 1.0 ? vec3( 0.013, 0.26, 0.086 ) : segment < 2.0 ? vec3( 0.83, 0.58, 0.018 ) : vec3( 0.73 );
		#endif
		float ridge = fract( s / 0.4 );
		float near = 1.0 - smoothstep( 0.05, 0.2, fs );
		nAdd += B * ( ridge < 0.5 ? 0.24 : -0.24 ) * near * smoothstep( 0.1, 0.3, u );
		float dirt = 0.30 + 0.45 * ( 1.0 - u );
		kc = mix( kc, vec3( 0.03 ), clamp( dirt * ( 0.35 + 1.1 * st.b ) * ( 0.5 + work * 0.6 ), 0.0, 0.72 ) );
		// paint knocked off the teeth, black where tyres ride it, brown where they come back from the verge
		float chip = smoothstep( 0.60, 0.70, mi.a * 0.55 + st.g * 0.30 + 0.16 * ( 1.0 - u ) + 0.10 * ( ridge < 0.12 ? 1.0 : 0.0 ) );
		kc = mix( kc, uTar * 2.1, chip * 0.75 );
		kc = mix( kc, vec3( 0.024 ), clamp( rd.r * ( 0.55 + 0.7 * st.b ), 0.0, 0.85 ) );
		kc = mix( kc, uSoil * 0.7, smoothstep( 0.25, 0.7, rd.a + ( mi.a - 0.5 ) * 0.7 ) * 0.8 );
		alb = kc * ( 0.86 + 0.28 * mi.g ); rough = 0.5 + 0.3 * chip; paint = 1.0 - chip;
	}

	// ---- landscape inside the fence
	float cLayer = 1.0, cBump = 0.5, mud = 0.0;
	vec2 duv = g2 * 0.5;
	if ( offroad > 0.001 ) {
		vec4 lw4 = textureLod( uNoise, vWP.xz * 0.0063, 0.0 ), mw4 = mi;
		float mown = 1.0 - smoothstep( 0.2, 0.7, vMisc.z );
		vec3 gc = country( vWP.xz, N0.y, vWP.y, lw4, mw4, mown, cLayer, cBump );
		#ifdef SURVEY
			gc = surveyed( gc, vWP.xz, lw4, texture2D( uNoise, vWP.zx * 0.043 ), 1.0 - mown, cLayer, cBump );
		#endif
		#if defined( THEME_COAST ) || defined( THEME_FOREST ) || defined( THEME_RIVER ) || defined( THEME_ARDENNES ) || defined( THEME_AIRFIELD ) || defined( THEME_PAULISTA )
			#ifdef SURVEY
				#define EDGE past
			#else
				#define EDGE edge
			#endif
			gc *= 1.0 + mown * ( stripes( ( s + ad * 0.6 ) / 11.0, 0.5, ( fs + fd * 0.6 ) / 11.0 ) - 0.5 ) * 0.26;
			gc = mix( gc, uSoil * 0.8, mown * ( 1.0 - smoothstep( 0.0, 1.1, EDGE + jag ) ) * 0.7 );      // worn strip next to the asphalt
		#endif
		// where wheels have been: grass lies down and shows its pale side, or it is gone and the earth is open, rougher and darker
		float torn = smoothstep( 0.30, 0.52, rd.a * 1.02 + ( mi.a - 0.5 ) * 0.62 + ( mi.g - 0.5 ) * 0.30 ) * step( 0.004, rd.a );
		float lay = rd.g * ( 1.0 - torn );
		gc *= 1.0 + lay * ( 0.30 + 0.35 * ( st.b - 0.5 ) ); gc = mix( gc, uGrassB * 1.12, lay * 0.38 );
		gc = mix( gc, uSoil * ( 0.42 + 0.62 * mi.g ) * mix( 1.0, 0.72, uWet ), torn );
		cBump = mix( mix( cBump, 0.35, lay ), 0.9, torn ); if ( torn > 0.5 ) cLayer = 2.0;
		mud = torn * smoothstep( 0.08, 0.5, uWet );
		vec3 rc = uGravelC * ( 0.82 + 0.36 * mi.r ) * ( 0.88 + 0.24 * stripes( ( edge + ( st.r - 0.5 ) * 0.5 ) / 0.62, 0.5, fd / 0.62 ) * ( 1.0 - rd.a ) );
		// ploughed stones: the damp ones from below are darker
		rc *= 1.0 - 0.34 * smoothstep( 0.2, 0.7, rd.a + ( st.b - 0.5 ) * 0.8 ) * step( 0.004, rd.a );
		vec3 oc = mix( gc, rc, gravel * ( 1.0 - smoothstep( 0.3, 0.7, vMisc.z ) ) );
		#if defined( THEME_AIRFIELD ) || defined( THEME_PAULISTA )
			// the beds are raked: furrows stand up and take the light on one side
			nAdd += T * side * cos( ( edge + ( st.r - 0.5 ) * 0.5 ) / 0.62 * 6.2832 ) * 0.62 * gravel * ( 1.0 - rd.a ) * ( 1.0 - smoothstep( 0.05, 0.3, fd ) ) * ( 1.0 - smoothstep( 0.3, 0.7, vMisc.z ) );
		#endif
		if ( gravel > 0.5 && vMisc.z < 0.5 ) { cLayer = 2.0; cBump = 1.1; }
		alb = mix( alb, oc, offroad ); rough = mix( rough, 0.95, offroad );
		bump = mix( 0.45, cBump, offroad );
		if ( offroad > 0.5 ) { layer = cLayer; duv = vWP.xz * 0.5; }
	} else bump = 0.45;
	#ifdef CHEAP
		vec4 det = texture( uDetail, vec3( duv, layer ) );
	#else
		vec4 det = texture( uDetail, vec3( duv, layer ) );
		if ( onKerb > 0.5 ) det = mix( vec4( 0.5 ), det, 0.35 );
	#endif
	alb *= mix( vec3( 1.0 ), det.b * 2.0 * WARM( det.a ), 1.0 - 0.6 * paint );

	// ---- water. The racing line dries first and floods last
	float lineK = clamp( exp( - x * x / 2.6 ) + 0.35 * exp( - sq( ( abs( x ) - 0.85 ) / 0.5 ) ), 0.0, 1.0 ) * step( ad, hw + 1.0 );
	lineK = smoothstep( 0.18, 0.72, lineK + ( mi.r - 0.5 ) * 0.35 );
	float wetHere = max( mix( uWet, uWetLine, lineK ) * ( 1.0 - 0.5 * swept ) - 0.05 * swept, 0.0 );      // tyres carry it off: the paths most driven are dry first
	film = smoothstep( 0.0, 0.32, wetHere + ( lo.r - 0.5 ) * 0.10 * step( 0.01, wetHere ) );
	#ifdef THEME_CITY
		film = max( film, DAMP * max( 1.0 - 1.15 * lineK, 0.0 ) * ( 0.55 + 0.9 * lo.r ) * ( 1.0 - 0.8 * smoothstep( 0.0, 4.0, max( ad - vRef.y, 0.0 ) ) ) );      // night air on cool tarmac: neon shows even in the dry
	#endif
	// water stands where the road lies low (the same cells that lift a tyre), its rim drawn by the small hollows
	float hollow = ( lo.g - 0.5 ) * 0.35 + ( mi.g - 0.5 ) * 0.55 + ( st.g - 0.5 ) * 0.25;
	water = smoothstep( 0.36 - ( PUDDLE - 0.12 ) * 0.5, 0.46 + PUDDLE * 0.5, stand * 1.15 + hollow * step( 0.01, stand ) ) * ( 1.0 - onKerb * 0.7 );
	film = max( film, water );
	film *= 1.0 - offroad * mix( 0.55, 0.1, mud ); water *= 1.0 - offroad * mix( 0.75, 0.35, mud );
	specOcc = mix( SHEEN, TURF, offroad );
	float outside = max( ad - vRef.y, 0.0 );
	float key = mix( 1.0, 0.06 + 0.94 * exp( - outside / 55.0 ), uNight );
#endif

	// ---- normal
	float nk = bump * ( 1.0 - 0.75 * film ) * ( 1.0 - water );
	vec2 dn = ( det.rg * 2.0 - 1.0 ) * nk;
	vec3 N = normalize( N0 + T * dn.x + B * dn.y + nAdd * ( 1.0 - water ) );

	// ---- wet look: water fills the pores, the ground turns dark and saturated
	alb = mix( alb, pow( max( alb, 0.0 ), vec3( 1.12 ) ) * mix( 0.46, 0.25, uNight ), film );
	alb *= 1.0 - water * 0.28;
	#ifndef TERRAIN
		float oily = rub * film * ( 1.0 - offroad ) * ( 1.0 - water );       // rubber takes no water in: the dark line turns black and glassy, and that is the warning
		alb *= 1.0 - 0.45 * oily;
	#endif

	// ---- light
	float shadow = 1.0;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		DirectionalLightShadow ls = directionalLightShadows[ 0 ];
		shadow = getShadow( directionalShadowMap[ 0 ], ls.shadowMapSize, ls.shadowIntensity, ls.shadowBias, ls.shadowRadius, vDirectionalShadowCoord[ 0 ] );
	#endif
	float nl = max( dot( N, uSunDir ), 0.0 ), nv = max( dot( N, V ), 0.02 );
	vec3 sun = uSunColor * key * shadow;
	vec3 amb = vAmb * mix( 1.0, key, uNight * 0.6 );
	vec3 dif = sun * nl * RECIPROCAL_PI + amb;
	#ifndef TERRAIN
		vec3 pool = texture2D( uPool, vec2( s / uLen, d / 96.0 + 0.5 ) ).rgb;
		dif += pool * uFlood * 0.85 * ( 1.0 - smoothstep( 1.0, 15.0, outside ) );
		dif *= mix( 1.0, 0.72, ( 1.0 - smoothstep( 0.0, 1.3, vRef.y - ad ) ) * step( ad, vRef.y + 0.3 ) );   // contact shade at the barrier foot
	#endif
	vec3 col = alb * dif;

	// dry sheen: rough asphalt still brightens toward grazing angles and into the sun
	vec3 H = normalize( V + uSunDir + vec3( 0.0, 1e-4, 0.0 ) );
	float nh = max( dot( N, H ), 0.0 );
	vec3 envDry;
	{
		vec2 ab = envBRDF( rough, nv );
		vec3 R = reflect( - V, N ); R.y = abs( R.y );
		envDry = textureLod( uEnv, R, envLod( rough ) ).rgb;
		col += envDry * ( 0.04 * ab.x + ab.y ) * 0.8 * min( specOcc, 1.25 ) * ( 1.0 - film );
		float vis = 0.25 / max( mix( nl * nv, 0.5 * ( nl + nv ), rough ), 0.05 );
		col += sun * ggx( nh, rough * rough ) * vis * nl * specOcc * ( 0.04 + 0.96 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 ) ) * ( 1.0 - film );
	}

	// ---- water layer
	if ( film > ( uWet < 0.01 ? 0.03 : 0.004 ) ) {
		float wr = mix( mix( 0.44, 0.27, film ), 0.05, water );
		#ifndef TERRAIN
			wr *= 1.0 - 0.62 * oily;
		#endif
		vec2 rn = ( mi.rb - 0.5 ) * 0.035;
		#ifdef RICH
			float rf = uRain * ( 1.0 - smoothstep( 12.0, 42.0, dist ) );
			if ( rf > 0.01 ) rn += ripples( vWP.xz, uTime ) * 0.10 * rf * ( 0.35 + 0.65 * water );
		#endif
		if ( uRain * water > 0.001 ) rn += ( textureLod( uNoise, vWP.xz * 0.9 + uTime * vec2( 0.13, 0.31 ), 0.0 ).rb - 0.5 ) * 0.05 * uRain * water;
		vec3 Nw = normalize( N0 + T * ( rn.x + dn.x * 0.35 ) + B * ( rn.y + dn.y * 0.35 ) );
		float nvw = max( dot( Nw, V ), 0.02 );
		#ifdef REAL_MIRROR
			float F = ( 0.025 + 0.975 * pow( 1.0 - nvw, mix( 5.0, 3.7, uMirrorOn ) ) ) * mix( mix( 0.62, 0.84, uMirrorOn ), 1.0, water ) * film;
		#else
			float F = ( 0.02 + 0.98 * pow( 1.0 - nvw, 5.0 ) ) * mix( 0.62, 1.0, water ) * film;
		#endif
		#ifndef TERRAIN
			F = min( F * ( 1.0 + 0.75 * oily ), 1.0 );
		#endif
		F = max( F - 0.01, 0.0 );       // looking straight down there is nothing to see: skip the mirror
		vec3 refl = vec3( 0.0 );
		if ( F > 0.0 ) {
		#ifdef REAL_MIRROR
		if ( uMirrorOn > 0.0 ) {
			// the film follows the grain of the asphalt: every facet sees the lamp at another height, which draws the image out into a
			// broken column. Rain and wind keep the water moving.
			float stir = 0.35 + 0.65 * uRain;
			vec2 w1 = texture2D( uNoise, vWP.xz * vec2( 0.34, 0.41 ) + uTime * vec2( 0.021, 0.034 ) * stir ).rb - 0.5;
			// turned and bent by the slow waves, so the tile of the noise never lines up into rows down the road
			vec2 w2 = texture2D( uNoise, mat2( 0.82, 0.57, -0.57, 0.82 ) * vWP.xz * 0.71 + w1 * 0.55 - uTime * vec2( 0.05, 0.04 ) * stir ).rb - 0.5;
			vec2 wv = ( w1 * 0.050 + w2 * mix( 0.105, 0.050, water ) ) * ( 0.55 + 0.45 * uRain );
			vec3 fw = vec3( - V.x, 0.0, - V.z ) / max( length( V.xz ), 1e-3 ), sw = vec3( - fw.z, 0.0, fw.x );
			vec2 gr = dn * mix( 0.42, 0.06, water );
			vec3 Nm = Nw + fw * ( wv.x + gr.x ) + sw * ( wv.y + gr.y ) * 0.16;           // sideways an image hardly moves: distances are long, the camera is low
			float far = smoothstep( 6.0, 90.0, dist );
			float spread = mix( 0.050 + 0.045 * far, 0.010, water ), lod = uMirrorLod + mix( 1.5 + 0.6 * far, 0.5, water );
			float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			float gw = 0.0;
			for ( int i = 0; i < MIRROR_TAPS; i ++ ) {
				float e = ( float( i ) + jit ) / float( MIRROR_TAPS ) * 2.0 - 1.0, w = 1.0 - 0.7 * e * e;
				vec3 R = reflect( - V, normalize( Nm + fw * e * spread ) ); R.y = abs( R.y ) + 0.002;
				vec3 c = mirrored( R, lod );
				c /= 1.0 + 0.05 * max( c.r, max( c.g, c.b ) );
				refl += c * w; gw += w;
			}
			refl /= gw;
			if ( uAirUv.x > 0.5 ) {
				vec3 R = reflect( - V, normalize( Nw + fw * wv.x ) ); R.y = abs( R.y );
				vec4 q = uAirVP * vec4( R, 0.0 ); vec2 a = q.xy / max( q.w, 0.02 ) * 0.5 + 0.5;
				refl += texture2D( uAirTex, clamp( a, 0.0, 1.0 ) ).rgb * step( a.y, 1.0 ) * 0.8;
			}
		} else {
		#endif
		vec3 R = reflect( - V, Nw ); R.y = abs( R.y ) + 0.004;
		if ( uWet < 0.01 ) refl = envDry; else refl = textureLod( uEnv, normalize( R ), envLod( max( wr, 0.42 * uNight ) ) ).rgb;   // lamps come from uNeon, the env only adds their glow
		#if defined( THEME_COAST ) || defined( THEME_FOREST ) || defined( THEME_RIVER ) || defined( THEME_ARDENNES ) || defined( THEME_AIRFIELD ) || defined( THEME_PAULISTA )
		{
			// what stands around the circuit is mirrored too: a dark, uneven treeline under the sky
			#if defined( THEME_FOREST ) || defined( THEME_ARDENNES )
				const vec3 TREES = vec3( 0.30, 0.36, 0.31 );
			#else
				const vec3 TREES = vec3( 0.45, 0.50, 0.42 );
			#endif
			float top = 0.05 + 0.20 * texture2D( uNoise, R.xz * 0.45 ).r;
			refl *= mix( vec3( 1.0 ), TREES, 1.0 - smoothstep( top * 0.55, top * 1.35, R.y ) );
		}
		#endif
		#ifndef TERRAIN
		if ( uGlow > 0.0 ) {
			// the walls of light left and right of the street, looked up where the mirrored ray meets them
			vec3 Rn = normalize( R );
			// in a bend the street curves away under the ray: a t - c t^2 = distance to the wall
			float Rl = dot( Rn, T ), Rt = dot( Rn, B ), sg = Rl > 0.0 ? 1.0 : -1.0;
			float a = max( abs( Rl ), 0.012 ), c = sg * 0.0625 * ( length( vRef.zw ) - 1.0 ) * Rt * Rt, D = max( uCanyon - sg * d, 0.5 ), q4 = 4.0 * c * D, disc = a * a - q4;
			float seen = smoothstep( 0.0, 0.45, abs( disc ) / ( a * a + abs( q4 ) ) );                 // soft edge where it just misses the inner wall …
			if ( disc < 0.0 ) { sg = - sg; a = - a; D = max( uCanyon - sg * d, 0.5 ); disc = a * a + 4.0 * c * D; }  // … and reaches the outer one instead
			float kk = min( 2.0 * D / max( a + sqrt( disc ), 1e-3 ), 520.0 );
			float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
			float lod = log2( max( kk * wr * 0.10, 1.0 ) ) + 1.3 * water;   // still water would show the bare texels of a lamp
			vec3 g = vec3( 0.0 ); float gw = 0.0;
			bool damp = uWet < 0.01;
			int taps = damp ? 3 : NEON_TAPS;              // a merely damp road is dull: fewer, softer samples
			if ( damp ) lod += 1.5;
			for ( int i = 0; i < NEON_TAPS; i ++ ) {
				if ( i >= taps ) break;
				float e = ( ( float( i ) + jit ) / float( taps ) * 2.0 - 1.0 );
				float w = 1.0 - 0.75 * e * e, y = ( Rn.y + e * ( 0.05 + wr * 0.62 ) ) * kk / 32.0;
				vec3 q = textureLod( uNeon, vec3( ( s + Rt * kk ) / uLen, abs( y ), sg > 0.0 ? 0.0 : 1.0 ), lod ).rgb;
				g += q * q * w * step( abs( y ), 1.0 ); gw += w;
			}
			g *= 30.0 / gw; refl += g / ( 1.0 + ( 0.30 + 0.22 * water ) * max( g.r, max( g.g, g.b ) ) ) * uGlow * seen * ( 1.0 - smoothstep( 260.0, 520.0, kk ) );
		}
		#endif
			#ifdef REAL_MIRROR
		}
		#endif
		}
		#ifndef TERRAIN
		for ( int i = 0; i < 8; i ++ ) {
			if ( i >= uCarLights ) break;
			vec4 cl = uCarLight[ i ];
			#ifdef REAL_MIRROR
				if ( uMirrorOn > 0.0 ) { if ( i > 2 ) break; cl.w *= 0.35; }        // the lamps themselves are in the mirror, this is only their glow
			#endif
			vec3 lv = cl.xyz - vWP; float l2 = dot( lv, lv );
			if ( l2 > 1600.0 ) continue;
			lv *= inversesqrt( max( l2, 1e-3 ) );
			vec3 hv = normalize( lv + V );
			#ifdef STREAK
				// stretched toward the viewer: tan² of the half vector, relaxed along the line of sight
				vec2 e2 = hv.xz / max( hv.y, 0.05 ) - Nw.xz, fw = V.xz / max( length( V.xz ), 1e-3 );
				float along = dot( e2, fw ) / STREAK, across = dot( e2, vec2( fw.y, - fw.x ) );
				col += vec3( 1.0, 0.035, 0.02 ) * cl.w * ggx( inversesqrt( 1.0 + along * along + across * across ), 0.02 + wr * wr ) * film * 0.10 / ( 1.0 + l2 * 0.16 );
			#else
				col += vec3( 1.0, 0.035, 0.02 ) * cl.w * ggx( max( dot( Nw, hv ), 0.0 ), 0.02 + wr * wr ) * film * 0.12 / ( 1.0 + l2 * 0.35 );
			#endif
		}
		#endif
		col = mix( col, refl, F );
		float a = wr * wr + 0.004;
		float nhw = max( dot( Nw, H ), 0.0 );
		col += sun * min( ggx( nhw, a ), mix( 40.0, 1.6, uNight ) ) * 0.25   /* at night the key light is a whole row of masts, not a disc */ / max( 0.5 * ( nl + nvw ), 0.1 ) * nl * ( 0.02 + 0.98 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 ) ) * film;
	}

	gl_FragColor = vec4( col, alpha );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#ifdef DEBUG_VIEW
		gl_FragColor.rgb = DEBUG_VIEW;
	#endif
}`;
void HAZE_GLSL;
