/**
 * What hangs between the lens and the world, worked out from the depth buffer at reduced resolution:
 *   ao     half size: contact shade. Pairs of opposite probes compare 1/z, which is linear across any flat surface, so a road
 *          seen edge-on never shades itself and no normals are needed
 *   lamps  quarter size, night circuits: a walk along the view ray through the air map (lightmaps.ts). Its mip level rises from
 *          the lamp head down to the road, which is a cone of light for the price of one texture read
 *   shafts quarter size, by day: open sky dragged away from the sun
 */
import * as THREE from 'three';

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
const COMMON = /* glsl */ `
varying vec2 vUv;
uniform highp sampler2D tDepth; uniform vec2 uUv; uniform vec4 uProj; // near, far, tan(half fov) x, y
float viewZ( vec2 uv ) { float d = textureLod( tDepth, clamp( uv, vec2( 0.001 ), vec2( 0.999 ) ) * uUv, 0.0 ).r; return uProj.x * uProj.y / ( uProj.y - d * ( uProj.y - uProj.x ) ); }
// 4×4 ordered pattern: the composite's 4×4 filter averages it away completely
float cell16( vec2 p ) { ivec2 q = ivec2( p ) & 3; int v = ( ( q.x ^ q.y ) & 1 ) * 8 + ( q.y & 1 ) * 4 + ( ( ( q.x ^ q.y ) >> 1 ) & 1 ) * 2 + ( ( q.y >> 1 ) & 1 ); return ( float( v ) + 0.5 ) / 16.0; }
`;
const AO = /* glsl */ `
${COMMON}
uniform float uAspect;
void main() {
	float z = viewZ( vUv );
	if ( z > 260.0 ) { gl_FragColor = vec4( 1.0, 1.0, 0.0, 1.0 ); return; }
	float n = cell16( gl_FragCoord.xy ), iz = 1.0 / z, occ = 0.0;
	// the probe covers about a metre up close and grows with distance, so far facades keep their depth too
	float r = 0.55 + z * 0.022, px = r / ( z * uProj.w * 2.0 );
	px = min( px, 0.16 );
	r = px * z * uProj.w * 2.0;
	for ( int i = 0; i < PAIRS; i ++ ) {
		float a = ( float( i ) + n ) * 3.14159265 / float( PAIRS ), l = ( 0.22 + 0.78 * fract( float( i ) * 0.618 + n * 2.0 ) );
		vec2 o = vec2( cos( a ) / uAspect, sin( a ) ) * px * l;
		float za = viewZ( vUv + o ), zb = viewZ( vUv - o ), R = r * l;
		// metres by which the surroundings stand in front of the plane through this point
		float c = z * z * ( 0.5 * ( 1.0 / za + 1.0 / zb ) - iz ), keep = step( z - R * 3.0, min( za, zb ) );
		occ += smoothstep( 0.03, 0.75, c / R ) * keep;
	}
	occ /= float( PAIRS );
	float ao = 1.0 - min( occ * 1.35, 0.85 );
	gl_FragColor = vec4( mix( ao, 1.0, smoothstep( 140.0, 260.0, z ) ), log2( z + 1.0 ) / 9.0, 0.0, 1.0 );
}`;
/** exact mean over the 4×4 pattern: four taps between the texels. For shade the depth in g keeps edges apart */
const BLUR = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
void main() {
	vec2 c = vUv + 0.5 * uTexel; vec4 a = texture2D( tSrc, c + vec2( -1.0, -1.0 ) * uTexel ), b = texture2D( tSrc, c + vec2( 1.0, -1.0 ) * uTexel ), d = texture2D( tSrc, c + vec2( -1.0, 1.0 ) * uTexel ), e = texture2D( tSrc, c + uTexel );
	#ifdef DEPTH
		float own = texture2D( tSrc, vUv ).g; vec4 w = max( 1.0 - abs( vec4( a.g, b.g, d.g, e.g ) - own ) * 32.0, 0.02 );
		gl_FragColor = vec4( dot( vec4( a.r, b.r, d.r, e.r ), w ) / dot( w, vec4( 1.0 ) ), own, 0.0, 1.0 );
	#else
		gl_FragColor = ( a + b + d + e ) * 0.25;
	#endif
}`;
const LAMPS = /* glsl */ `
${COMMON}
uniform sampler2D uAir, uNoise; uniform vec4 uAirRect; uniform mat3 uBasis; uniform vec3 uEye; uniform float uGroundY, uLampH, uDensity, uTime, uRain;
void main() {
	vec2 nd = vUv * 2.0 - 1.0;
	vec3 ray = uBasis * vec3( nd * uProj.zw, -1.0 );        // one metre of view depth per unit
	float len = length( ray ), end = min( viewZ( vUv ) * len, 230.0 ), n = cell16( gl_FragCoord.xy );
	ray /= len;
	vec3 sum = vec3( 0.0 ); float T = 1.0, last = 0.0;
	for ( int i = 0; i < STEPS; i ++ ) {
		// short steps near the lens, long ones far away
		float f = ( float( i ) + n ) / float( STEPS ), t = end * f * f, dt = t - last; last = t;
		if ( i == 0 ) dt = t;
		vec3 p = uEye + ray * t; float h = p.y - uGroundY, below = clamp( ( uLampH - h ) / uLampH, 0.0, 1.0 );
		if ( h > uLampH + 18.0 ) continue;
		vec2 uv = ( p.xz - uAirRect.xy ) * uAirRect.zw;
		// far away one step spans several lamps: read a wider average instead of hitting or missing them
		float lod = max( 0.4 + 3.1 * sqrt( below ), log2( max( dt * 0.35, 1.0 ) ) );
		vec3 L = textureLod( uAir, uv, lod ).rgb * ( 1.0 + 1.6 * below );      // the eye wants the beam to reach the road
		float over = exp( - max( h - uLampH, 0.0 ) * 0.32 ), mist = 0.55 + 0.9 * textureLod( uNoise, p.xz * 0.021 + vec2( uTime * 0.011, h * 0.05 ), 1.0 ).g;
		float d = uDensity * mist * over * ( 0.65 + 0.35 * below ) * smoothstep( 5.0, 34.0, t );      // never a veil on the lens itself
		sum += L * d * dt * T; T *= exp( - uDensity * 0.022 * dt );
	}
	// the row of lamps down the street adds up without burning out
	sum = mix( sum, vec3( dot( sum, vec3( 0.3, 0.6, 0.1 ) ) ), 0.12 );
	gl_FragColor = vec4( sum / ( 1.0 + 1.25 * dot( sum, vec3( 0.3, 0.6, 0.1 ) ) ), 1.0 );
}`;
const SHAFTS = /* glsl */ `
${COMMON}
uniform vec2 uSunPos; uniform vec3 uTint; uniform float uAspect;
void main() {
	vec2 d = uSunPos - vUv; float n = cell16( gl_FragCoord.xy ), open = 0.0, w = 0.0;
	vec2 stepV = d * min( 1.0, 0.55 / max( length( d * vec2( uAspect, 1.0 ) ), 1e-3 ) ) / float( STEPS );
	for ( int i = 0; i < STEPS; i ++ ) {
		vec2 p = vUv + stepV * ( float( i ) + n ); float k = 1.0 - float( i ) / float( STEPS ) * 0.55;
		float in01 = step( 0.0, p.x ) * step( p.x, 1.0 ) * step( 0.0, p.y ) * step( p.y, 1.0 );
		open += step( 1500.0, viewZ( p ) ) * k * in01; w += k;
	}
	float r = length( d * vec2( uAspect, 1.0 ) );
	float own = step( 1500.0, viewZ( vUv ) );       // the sky itself is bright enough already
	gl_FragColor = vec4( uTint * pow( open / w, 1.5 ) * ( 1.0 - 0.85 * own ) * ( exp( - r * 2.1 ) + 0.10 * exp( - r * 0.7 ) ), 1.0 );
}`;

const base = { vertexShader: VERT, depthTest: false, depthWrite: false } as const;
export class AirPasses {
  readonly ao: THREE.ShaderMaterial; readonly lamps: THREE.ShaderMaterial; readonly shafts: THREE.ShaderMaterial; readonly blurAir: THREE.ShaderMaterial; readonly blurAo: THREE.ShaderMaterial;
  constructor(pairs: number, steps: number) {
    const common = () => ({ tDepth: { value: null }, uUv: { value: new THREE.Vector2(1, 1) }, uProj: { value: new THREE.Vector4() }, uAspect: { value: 1.78 } });
    this.ao = new THREE.ShaderMaterial({ ...base, name: 'flash-ao', fragmentShader: AO, defines: { PAIRS: Math.max(1, pairs) }, uniforms: common() });
    this.lamps = new THREE.ShaderMaterial({ ...base, name: 'flash-lamps', fragmentShader: LAMPS, defines: { STEPS: Math.max(1, steps) }, uniforms: { ...common(), uAir: { value: null }, uNoise: { value: null }, uAirRect: { value: new THREE.Vector4() }, uBasis: { value: new THREE.Matrix3() }, uEye: { value: new THREE.Vector3() }, uGroundY: { value: 0 }, uLampH: { value: 9.5 }, uDensity: { value: 0 }, uTime: { value: 0 }, uRain: { value: 0 } } });
    const blur = (d: Record<string, string>) => new THREE.ShaderMaterial({ ...base, name: 'flash-air-blur', fragmentShader: BLUR, defines: d, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } } });
    this.blurAir = blur({}); this.blurAo = blur({ DEPTH: '' });
    this.shafts = new THREE.ShaderMaterial({ ...base, name: 'flash-shafts', fragmentShader: SHAFTS, defines: { STEPS: Math.max(1, steps) }, uniforms: { ...common(), uSunPos: { value: new THREE.Vector2() }, uTint: { value: new THREE.Color() } } });
  }
  setup(m: THREE.ShaderMaterial, depth: THREE.Texture, cam: THREE.PerspectiveCamera, uvx: number, uvy: number): void {
    const u = m.uniforms, ty = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2);
    u.tDepth.value = depth; (u.uUv.value as THREE.Vector2).set(uvx, uvy); (u.uProj.value as THREE.Vector4).set(cam.near, cam.far, ty * cam.aspect, ty); u.uAspect.value = cam.aspect;
  }
  dispose(): void { this.ao.dispose(); this.lamps.dispose(); this.shafts.dispose(); this.blurAir.dispose(); this.blurAo.dispose(); }
}
