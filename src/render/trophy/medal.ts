/**
 * The medal in front of the running race. It is drawn into a small anti-aliased picture of its own and laid over the finished frame,
 * so nothing about the race view changes and no quality tier needs another path. The metal mirrors what is on the screen right now:
 * the frame just drawn is shrunk and wrapped round the medal like a mirror ball, so lamps, kerbs and sky really run across it.
 */
import * as THREE from 'three';
import type { FinishedFrame } from '../engine/engine';
import { FILMIC_GLSL } from '../engine/filmic';
import { FullScreen } from '../engine/post';
import { Spring } from '../../core/spring';
import { LAMPS, medalShape, type Tier } from './shape';
import { engrave } from './stamp';

export type { Tier } from './shape';
/** half the side of the medal's picture, in medal radii */
const EXT = 1.6, FAR = 9, HALO = 3.4;
const LOOK: Record<Tier, { metal: [number, number, number]; pit: [number, number, number]; enamel: [number, number, number, number]; glow: [number, number, number]; sparks: number; ray: number }> = {
  gold: { metal: [1, 0.62, 0.19], pit: [0.42, 0.13, 0.015], enamel: [0.66, 0.02, 0.004, 1], glow: [1, 0.62, 0.2], sparks: 120, ray: 1 },
  silver: { metal: [0.86, 0.9, 0.95], pit: [0.16, 0.19, 0.25], enamel: [0.006, 0.008, 0.012, 1], glow: [0.72, 0.84, 1], sparks: 60, ray: 0.34 },
  bronze: { metal: [0.78, 0.36, 0.17], pit: [0.2, 0.055, 0.018], enamel: [0, 0, 0, 0], glow: [1, 0.5, 0.24], sparks: 26, ray: 0 },
};

const VERT = /* glsl */ `
attribute float aK; attribute vec4 aP;
uniform float uOpen; uniform float uLit[5];
varying vec3 vP, vN, vL, vLn; varying float vK, vLamp, vTop;
mat2 rot( float a ) { float c = cos( a ), s = sin( a ); return mat2( c, s, -s, c ); }
void main() {
	vec3 p = position, n = normal; vK = aK; vLamp = 0.0; vTop = aK < 0.5 ? aP.w : 0.0;
	if ( aK > 3.5 && aK < 4.5 ) {
		// folded against the twig, each leaf a little later than the one below it; swings past and comes back
		float t = clamp( uOpen * 2.4 - aP.z * 1.3, 0.0, 1.0 ), q = 1.0 - pow( 1.0 - t, 3.0 ), over = sin( t * 9.0 ) * ( 1.0 - t ) * 0.35;
		mat2 r = rot( aP.w * ( ( 1.0 - q ) * 1.5 + over ) ); p.xy = aP.xy + r * ( p.xy - aP.xy ) * max( q, 0.001 ); n.xy = r * n.xy;
	} else if ( aK > 2.5 && aK < 3.5 ) vLamp = uLit[ int( aP.x + 0.5 ) ];
	vL = p; vLn = n; vN = normalMatrix * n;
	vec4 mv = modelViewMatrix * vec4( p, 1.0 ); vP = mv.xyz;
	gl_Position = projectionMatrix * mv;
}`;
/** the light the metal sees */
const STAGE = /* glsl */ `
uniform sampler2D tLive; uniform float uLive, uExposure, uRun, uNight, uFlash;
float slab( vec2 m, vec2 c, vec2 h, float soft ) { vec2 d = smoothstep( h + soft, max( h - soft, 0.0 ), abs( m - c ) ); return d.x * d.y; }
vec3 stage( vec3 R, vec2 at, float rough ) {
	vec2 m = R.xy / sqrt( 2.0 + 2.0 * max( R.z, -0.985 ) ) + at * 0.13;        // mirror ball: 0 = the camera itself, 0.71 = straight up or sideways
	float s = 0.02 + rough * 0.36;
	// what is on the screen, the way a polished surface would throw it back
	vec2 uv = vec2( 0.5 ) + vec2( m.x * 0.62 - 0.12, m.y * 0.62 );
	vec3 live = textureLod( tLive, clamp( uv, 0.02, 0.98 ), 0.6 + rough * 5.0 ).rgb * uExposure;
	vec3 sky = mix( vec3( 0.62, 0.74, 0.92 ), vec3( 0.05, 0.06, 0.10 ), uNight ), low = mix( vec3( 0.07, 0.065, 0.06 ), vec3( 0.012 ), uNight );
	vec3 plain = mix( low, sky, smoothstep( -0.10 - s, 0.16 + s, m.y ) );
	vec3 c = mix( plain, plain * 0.35 + live * 1.15, uLive );
	// a dark band at eye level keeps the metal hard
	c *= 1.0 - 0.72 * exp( - pow( ( m.y + 0.10 ) / ( 0.13 + s * 0.6 ), 2.0 ) );
	// two soft boxes that belong to the medal, so that it shines the same at noon and at midnight
	c += vec3( 1.0, 0.985, 0.95 ) * ( 3.4 * slab( m, vec2( -0.34, 0.46 ), vec2( 0.34, 0.10 ), s ) + 1.5 * slab( m, vec2( 0.60, 0.10 ), vec2( 0.045, 0.42 ), s ) + 0.55 * slab( m, vec2( 0.10, -0.58 ), vec2( 0.5, 0.05 ), s ) );
	// lamps along the track going by overhead
	float q = m.x * 1.05 + m.y * 0.35 - uRun, f = abs( fract( q ) - 0.5 );
	c += mix( vec3( 1.0, 0.97, 0.9 ), vec3( 1.0, 0.86, 0.62 ), uNight ) * ( 1.5 + uNight * 1.4 ) * smoothstep( 0.075 + s * 0.5, 0.02, f ) * smoothstep( -0.05 - s, 0.12, m.y ) * smoothstep( 0.8, 0.4, m.y );
	return c * ( 1.0 + uFlash * 1.7 );
}`;
const FRAG = /* glsl */ `
varying vec3 vP, vN, vL, vLn; varying float vK, vLamp, vTop;
uniform sampler2D tMap; uniform vec3 uMetal, uPit; uniform vec4 uEnamel; uniform mat3 normalMatrix; uniform float uGlow, uLit[5];
${STAGE}
float hash( float x ) { return fract( sin( x * 127.1 ) * 43758.5453 ); }
void main() {
	vec3 V = normalize( - vP ), n = normalize( vLn ), nt = vec3( 0.0 ); float rough = 0.06, raised = vTop, cavity = 1.0, enamel = 0.0, bright = 1.0, r = length( vL.xy ), brushed = 0.0; vec3 alb = uMetal;
	int k = int( vK + 0.5 );
	if ( k == 1 ) {
		vec4 t = texture2D( tMap, vL.xy * 0.5 + 0.5 ); float ring = smoothstep( 0.676, 0.684, r );
		// lettering stands up out of the ring; the field in the middle is brushed outwards from the centre
		n = normalize( vec3( ( t.rg - 0.502 ) * 2.6 * ring, 1.0 ) ); cavity = mix( 1.0, t.a, ring );
		enamel = ring * ( 1.0 - smoothstep( 0.25, 0.6, t.b ) ); raised = ring * smoothstep( 0.4, 0.8, t.b ); brushed = 1.0 - ring; rough = mix( 0.16, 0.07, ring );
		if ( uEnamel.a < 0.5 ) { rough = mix( rough, 0.42, enamel ); alb = mix( alb, uPit * 1.6, enamel * 0.55 ); enamel = 0.0; }
		cavity *= mix( 1.0, 0.62 + 0.38 * smoothstep( 0.66, 0.55, r ), 1.0 - ring );
	} else if ( k == 2 ) {
		// struck back: a chequered field
		vec2 c = floor( vL.xy * 7.0 ); float sq = mod( c.x + c.y, 2.0 ), in_ = smoothstep( 0.70, 0.69, r ); rough = mix( 0.09, mix( 0.1, 0.5, sq ), in_ ); alb = mix( alb, mix( alb, uPit * 1.4, sq * 0.7 ), in_ );
	} else if ( k == 3 ) { rough = 0.04; }
	else if ( k == 4 ) { rough = 0.13; bright = 1.08; }
	else if ( k == 5 ) { rough = 0.3; alb = uPit * 0.5; }
	else if ( k == 6 ) { float a = atan( vL.y, vL.x ); vec2 e = vec2( - sin( a ), cos( a ) ) * sin( a * 150.0 ) * 0.75; n = normalize( vec3( cos( a ) + e.x, sin( a ) + e.y, 0.0 ) ); rough = 0.16; }
	vec3 N = normalize( normalMatrix * n ); if ( dot( N, V ) < 0.0 ) N = normalize( N - V * dot( N, V ) * 1.02 );
	vec3 R = reflect( - V, N ); float fres = pow( 1.0 - max( dot( N, V ), 0.0 ), 5.0 );
	vec3 light;
	if ( brushed > 0.5 ) {
		// fine lines from the centre spread the light sideways: two bright fans that turn when the medal tilts
		float a = atan( vL.y, vL.x ), g = hash( floor( a * 190.0 ) ) - 0.5; vec3 side = normalize( normalMatrix * vec3( - sin( a ), cos( a ), 0.0 ) );
		light = vec3( 0.0 ); for ( int i = 0; i < 5; i ++ ) { float o = ( float( i ) - 2.0 ) * 0.19 + g * 0.1; light += stage( reflect( - V, normalize( N + side * o ) ), vL.xy, 0.14 ); }
		light *= 0.29 * ( 0.86 + 0.28 * hash( floor( a * 260.0 ) + 3.0 ) );
	} else light = stage( R, vL.xy, rough );
	vec3 F = alb + ( vec3( 1.0 ) - alb ) * fres, col = light * F * cavity * bright;
	// gold is warm in its shadows because it mirrors itself
	col = mix( col, col * alb * 1.5 + uPit * 0.22 * uExposureFill, 0.32 * ( 1.0 - fres ) );
	// what stands out is polished last and never drowns, however dark the road behind the camera is
	col += alb * raised * ( 0.20 + 0.16 * vL.y + 0.10 * light );
	if ( enamel > 0.0 ) {
		float d = 0.35 + 0.65 * max( dot( N, normalize( vec3( -0.5, 0.75, 0.7 ) ) ), 0.0 );
		vec3 glass = uEnamel.rgb * d * 1.35 + stage( R, vL.xy, 0.03 ) * ( 0.045 + 0.9 * fres );
		col = mix( col, glass * cavity, enamel );
	}
	if ( k == 3 ) {
		float f = max( dot( N, V ), 0.0 ); vec3 off = vec3( 0.10, 0.006, 0.004 ), on = vec3( 2.1, 0.055, 0.012 ) * ( 0.3 + 0.9 * f * f );
		col = mix( off, on, vLamp ) + stage( R, vL.xy, 0.03 ) * ( 0.05 + 0.9 * fres );
	}
	// the lit lamps on the metal round them
	if ( uGlow > 0.0 && k != 3 ) { float w = 0.0; for ( int i = 0; i < 5; i ++ ) { vec2 d = vL.xy - LAMP[ i ]; w += uLit[ i ] * exp( - dot( d, d ) * 26.0 ); } col += vec3( 0.42, 0.016, 0.004 ) * w * alb.r * uGlow; }
	gl_FragColor = vec4( max( col, vec3( 0.0 ) ), 1.0 );
}`.replace('uExposureFill', '1.0').replace('void main', `const vec2 LAMP[5] = vec2[5]( ${LAMPS.map((l) => `vec2( ${l.x.toFixed(4)}, ${l.y.toFixed(4)} )`).join(', ')} );\nvoid main`);

const FS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
/** the frame made small: what the metal mirrors */
const SHRINK = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uUv;
void main() { vec3 c = vec3( 0.0 ); for ( int i = 0; i < 9; i ++ ) c += min( texture2D( tSrc, ( vUv + ( vec2( float( i % 3 ), float( i / 3 ) ) - 1.0 ) * vec2( 0.0052, 0.0104 ) ) * uUv ).rgb, vec3( 12.0 ) ); gl_FragColor = vec4( c / 9.0, 1.0 ); }`;
const HOT = /* glsl */ `varying vec2 vUv; uniform sampler2D tSrc; void main() { vec4 c = texture2D( tSrc, vUv ); gl_FragColor = vec4( min( max( c.rgb - 0.85, vec3( 0.0 ) ), vec3( 6.0 ) ), 1.0 ); }`;

const QUAD_VERT = /* glsl */ `varying vec2 vQ; uniform vec4 uBox; void main() { vQ = position.xy; gl_Position = vec4( uBox.xy + position.xy * uBox.zw, 0.0, 1.0 ); }`;
/** the medal, its glow, and what the blow leaves in the air: a ring, a flare, and for gold a fan of light */
const QUAD_FRAG = /* glsl */ `
varying vec2 vQ; uniform sampler2D tMedal, tHot; uniform float uHit, uShade, uRay, uSpin, uFade, uFlash2, uShow; uniform vec3 uTint; const float EXT = ${EXT.toFixed(2)}, HALO = ${HALO.toFixed(2)};
${FILMIC_GLSL}
float n1( float x ) { float i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( fract( sin( i * 91.7 ) * 437.5 ), fract( sin( ( i + 1.0 ) * 91.7 ) * 437.5 ), f ); }
void main() {
	vec2 p = vQ * HALO; float r = length( p ), a = atan( p.y, p.x ), edge = smoothstep( HALO, HALO * 0.62, r );
	vec3 add = vec3( 0.0 ); float dark = uShade * 0.62 * exp( - pow( r / 1.75, 4.0 ) );
	if ( uRay > 0.0 ) {
		float w = a / 6.2831853 + 0.5, f = n1( w * 22.0 + uSpin ) * n1( w * 37.0 - uSpin * 1.7 + 9.0 ) + 0.5 * n1( w * 61.0 + uSpin * 0.6 ) * n1( w * 13.0 - uSpin );
		add += uTint * uRay * f * f * 1.15 * smoothstep( 0.7, 1.25, r ) * exp( - ( r - 1.0 ) * 0.95 ) * edge;
	}
	if ( uHit >= 0.0 ) {
		float t = uHit, q = 1.0 - pow( 1.0 - clamp( t / 0.62, 0.0, 1.0 ), 3.0 ), R = 0.9 + 2.6 * q, d = abs( r - R ), th = mix( 0.02, 0.11, q );
		add += mix( vec3( 1.0 ), uTint, q ) * smoothstep( th, 0.0, d ) * pow( 1.0 - clamp( t / 0.62, 0.0, 1.0 ), 1.6 ) * 1.5 * edge;
		add += vec3( 1.0, 0.98, 0.94 ) * uFlash2 * ( 1.4 * exp( - r * r * 0.5 ) + 1.8 * exp( - abs( p.y ) * 26.0 - abs( p.x ) * 0.75 ) ) * edge;
	}
	vec4 m = vec4( 0.0 ); vec3 hot = vec3( 0.0 );
	vec2 uv = p / EXT * 0.5 + 0.5;
	if ( uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0 ) m = texture2D( tMedal, uv );
	// glow: three widths, each averaged over a small circle so that no block of the small picture shows
	vec2 w = 1.0 - smoothstep( vec2( 0.34 ), vec2( 0.56 ), abs( uv - 0.5 ) ); float in_ = w.x * w.y;
	if ( in_ > 0.0 ) for ( int i = 0; i < 8; i ++ ) {
		float o = float( i ) * 2.39996 + 0.4; vec2 d = vec2( cos( o ), sin( o ) ) * sqrt( ( float( i ) + 0.5 ) / 8.0 );
		hot += ( textureLod( tHot, uv + d * 0.012, 0.0 ).rgb * 0.30 + textureLod( tHot, uv + d * 0.045, 1.5 ).rgb * 0.36 + textureLod( tHot, uv + d * 0.12, 2.6 ).rgb * 0.46 ) * 0.125;
	}
	hot *= in_;
	vec3 col = flashFilmic( m.rgb / max( m.a, 1e-3 ) + hot * 0.45 ); col = mix( col * 12.92, 1.055 * pow( max( col, vec3( 1e-5 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), col ) );
	vec3 air = 1.0 - exp( - ( add + hot * 0.55 ) * 1.25 ); air = pow( air, vec3( 1.0 / 1.9 ) ) * step( 1e-4, air );
	float A = m.a + ( 1.0 - m.a ) * dark;
	gl_FragColor = vec4( ( col * m.a + air * ( 1.0 - m.a ) ) * uFade, A * uFade );
}`;
/** the side the figures come in on goes dark, behind the medal */
const SHADE_FRAG = /* glsl */ `varying vec2 vUv; uniform float uDark, uAspect; void main() { float x = vUv.x + ( vUv.y - 0.5 ) * 0.12 / uAspect * 1.78, a = smoothstep( 0.40, 0.70, x ) * 0.62 + smoothstep( 0.6, 1.0, x ) * 0.16; gl_FragColor = vec4( vec3( 0.043, 0.051, 0.067 ) * a * uDark, a * uDark ); }`;
const SPARK_VERT = /* glsl */ `
attribute vec4 aS; uniform vec4 uBox; uniform float uT, uBig; varying vec2 vQ; varying float vA;
void main() {
	// thrown out by the blow, braked by the air, pulled down
	float life = 0.45 + aS.z * 0.85, t = clamp( uT / life, 0.0, 1.0 ), v = aS.y, k = ( 1.0 - exp( - uT * 3.2 ) ) / 3.2;
	vec2 dir = vec2( cos( aS.x ), sin( aS.x ) ), p = dir * ( 0.85 + v * k * 5.2 ) - vec2( 0.0, 1.5 * uT * uT ), vel = dir * v * 5.2 * exp( - uT * 3.2 ) - vec2( 0.0, 3.0 * uT );
	vec2 d = normalize( vel + 1e-4 ), s = vec2( - d.y, d.x ); float len = min( 0.055 + length( vel ) * 0.045, 0.5 );
	p += d * position.x * len + s * position.y * ( 0.006 + aS.w * 0.012 ) * uBig; vQ = position.xy; vA = ( 1.0 - t ) * step( uT, life ) * smoothstep( 0.0, 0.02, uT );
	gl_Position = vec4( uBox.xy + p / ${HALO.toFixed(2)} * uBox.zw, 0.0, 1.0 );
}`;
const SPARK_FRAG = /* glsl */ `varying vec2 vQ; varying float vA; uniform vec3 uTint; void main() { float b = ( 1.0 - abs( vQ.y ) ) * smoothstep( -1.0, 0.8, vQ.x ) * smoothstep( 1.0, 0.86, vQ.x ); gl_FragColor = vec4( mix( uTint, vec3( 1.0 ), b * 0.8 ) * b * vA, 1.0 ); }`;

export class Trophy {
  /** where it is and how big: centre in view units (-1..1, y up), radius as a part of the picture's height */
  readonly x = new Spring(0.46, 9); readonly y = new Spring(0.1, 9); readonly size = new Spring(0.2, 9);
  goal = { x: 0.46, y: 0.1, size: 0.2 };
  tier: Tier | null = null;
  /** seconds since it hit, negative while it is on its way */
  t = 0;
  /** seconds from the edge of the picture to the blow */
  static readonly FLIGHT = 0.46;
  private shapes: Partial<Record<Tier, THREE.BufferGeometry>> = {}; private map: THREE.DataTexture | null = null;
  private readonly metal: THREE.ShaderMaterial; private readonly quad: THREE.ShaderMaterial; private readonly spark: THREE.ShaderMaterial; private readonly shrink: THREE.ShaderMaterial; private readonly hot: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.PerspectiveCamera(2 * Math.atan(EXT / FAR) * 57.29578, 1, FAR - 3, FAR + 3);
  private readonly flatScene = new THREE.Scene(); private readonly flatCam = new THREE.Camera(); private readonly shade: THREE.ShaderMaterial; private readonly quadMesh: THREE.Mesh; private readonly sparks: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget | null = null; private rtHot: THREE.WebGLRenderTarget | null = null; private readonly live = new THREE.WebGLRenderTarget(192, 96, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private readonly fs = new FullScreen();
  private readonly yaw = new Spring(0, 9, 0.42); private readonly pitch = new Spring(0, 10, 0.4); private readonly zoom = new Spring(1, 17, 0.42);
  private lit = [0, 0, 0, 0, 0]; private open = 0; private flash = 0; private fade = 1; private out = false; private time = 0; private lampAt = Infinity; private openAt = Infinity;
  night = 0; calm = false;
  /** the moments the sound and the lettering wait for */
  onLamp: (n: number) => void = () => {}; onOpen: () => void = () => {};

  constructor() {
    this.metal = new THREE.ShaderMaterial({ toneMapped: false, name: 'flash-medal', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { tMap: { value: null }, tLive: { value: this.live.texture }, uLive: { value: 0 }, uExposure: { value: 1 }, uRun: { value: 0 }, uNight: { value: 0 }, uFlash: { value: 0 }, uOpen: { value: 0 }, uLit: { value: this.lit }, uGlow: { value: 0 }, uMetal: { value: new THREE.Color() }, uPit: { value: new THREE.Color() }, uEnamel: { value: new THREE.Vector4() } } });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.metal); this.mesh.frustumCulled = false; this.scene.add(this.mesh); this.cam.position.z = FAR; this.cam.updateMatrixWorld();
    const box = { value: new THREE.Vector4() }, tint = { value: new THREE.Color() };
    this.quad = new THREE.ShaderMaterial({ toneMapped: false, name: 'flash-medal-air', vertexShader: QUAD_VERT, fragmentShader: QUAD_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uBox: box, uTint: tint, tMedal: { value: null }, tHot: { value: null }, uHit: { value: -1 }, uShade: { value: 0 }, uRay: { value: 0 }, uSpin: { value: 0 }, uFade: { value: 1 }, uFlash2: { value: 0 }, uShow: { value: 1 } } });
    this.spark = new THREE.ShaderMaterial({ toneMapped: false, name: 'flash-medal-sparks', vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uBox: box, uTint: tint, uT: { value: 0 }, uBig: { value: 1 } } });
    this.shrink = new THREE.ShaderMaterial({ toneMapped: false, name: 'flash-medal-live', vertexShader: FS, fragmentShader: SHRINK, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, uUv: { value: new THREE.Vector2(1, 1) } } });
    this.hot = new THREE.ShaderMaterial({ toneMapped: false, name: 'flash-medal-hot', vertexShader: FS, fragmentShader: HOT, depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null } } });
    this.shade = new THREE.ShaderMaterial({ toneMapped: false, name: 'flash-medal-shade', vertexShader: FS, fragmentShader: SHADE_FRAG, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uDark: { value: 0 }, uAspect: { value: 1.78 } } });
    const q = new THREE.PlaneGeometry(2, 2); this.quadMesh = new THREE.Mesh(q, this.quad); this.quadMesh.frustumCulled = false;
    const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.getAttribute('position')); const n = 120, a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const r = (k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); }; a.set([r(1) * Math.PI * 2, 0.35 + r(2) ** 1.6 * 1.15, r(3), r(4)], i * 4); }
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); this.sparks = new THREE.Mesh(g, this.spark); this.sparks.frustumCulled = false; this.quadMesh.renderOrder = 0; this.sparks.renderOrder = 1; const dark = new THREE.Mesh(q, this.shade); dark.frustumCulled = false; dark.renderOrder = -1; this.flatScene.add(dark, this.quadMesh, this.sparks);
  }

  /** done while the race is loading: shapes, engraving and shaders, so that nothing is built at the line */
  prepare(r: THREE.WebGLRenderer, road: [number, number][], closed: boolean, top: string, bottom: string, size: number) {
    this.clear(); this.map = engrave(top, bottom, size); this.metal.uniforms.tMap.value = this.map;
    for (const t of ['gold', 'silver', 'bronze'] as const) this.shapes[t] = medalShape(t, road, closed);
    const was = r.getRenderTarget(); this.strike('gold'); this.t = 0.05;
    for (const t of ['bronze', 'silver', 'gold'] as const) { this.mesh.geometry = this.shapes[t]!; this.targets(64); this.draw(r); }
    // the last pass goes to a scrap of paper instead of the canvas
    const scrap = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), auto = r.autoClear; r.autoClear = false; r.setRenderTarget(scrap); this.bind(4, 4); r.render(this.flatScene, this.flatCam); r.autoClear = auto; r.setRenderTarget(was); scrap.dispose(); this.hide();
  }
  get ready() { return !!this.map; }
  private clear() { for (const g of Object.values(this.shapes)) g.dispose(); this.shapes = {}; this.map?.dispose(); this.map = null; }
  dispose() { this.clear(); this.hide(); this.rt?.dispose(); this.rtHot?.dispose(); this.live.dispose(); this.fs.dispose(); for (const m of [this.metal, this.quad, this.spark, this.shrink, this.hot, this.shade]) m.dispose(); this.quadMesh.geometry.dispose(); this.sparks.geometry.dispose(); }

  /** let it fly in. It hits FLIGHT seconds from now */
  strike(tier: Tier) {
    this.tier = tier; const L = LOOK[tier], m = this.metal.uniforms, g = this.shapes[tier]; if (g) this.mesh.geometry = g;
    (m.uMetal.value as THREE.Color).setRGB(...L.metal); (m.uPit.value as THREE.Color).setRGB(...L.pit); (m.uEnamel.value as THREE.Vector4).set(...L.enamel); (this.quad.uniforms.uTint.value as THREE.Color).setRGB(...L.glow);
    this.t = -Trophy.FLIGHT; this.lit.fill(0); this.open = 0; this.flash = 0; this.fade = 1; this.out = false; this.hits = false; this.lampAt = tier === 'gold' ? 0.42 : Infinity; this.openAt = tier === 'gold' ? 0.42 + 5 * 0.17 + 0.3 : Infinity; this.lamps = 0; this.opened = false;
    this.x.set(this.goal.x); this.y.set(this.goal.y); this.size.set(this.goal.size); this.yaw.set(0); this.pitch.set(0); this.zoom.set(1);
    (this.sparks.geometry as THREE.InstancedBufferGeometry).instanceCount = L.sparks;
  }
  private hits = false; private lamps = 0; private opened = false;
  /** seconds from the blow to the moment everything has happened */
  get full() { return this.tier === 'gold' ? 0.42 + 5 * 0.17 + 0.3 + 0.75 : 0.5; }
  /** the player does not want to wait */
  finish() { if (!this.tier) return; if (this.t < this.full) { this.t = Math.max(this.t, this.full); this.lamps = 5; this.opened = true; if (this.tier === 'gold') { this.lit.fill(1); this.open = 1; } this.hits = true; this.yaw.set(0); this.pitch.set(0); this.zoom.set(1); this.flash = 0; } this.x.set(this.goal.x); this.y.set(this.goal.y); this.size.set(this.goal.size); }
  leave() { this.out = true; }
  hide() { this.tier = null; }
  get on() { return !!this.tier; }

  /** `run`: metres the car has gone since the last frame */
  update(dt: number, run: number) {
    if (!this.tier) return; const m = this.metal.uniforms, gold = this.tier === 'gold';
    this.t += dt; this.time += dt; m.uRun.value = (m.uRun.value + run * 0.012) % 1;
    if (this.out) { this.fade -= dt * 6; if (this.fade <= 0) { this.hide(); return; } }
    if (this.t >= 0 && !this.hits) { this.hits = true; this.flash = 1; if (!this.calm) { this.yaw.v = gold ? 5.4 : 3.6; this.pitch.v = -4.6; this.zoom.set(0.9); this.zoom.v = gold ? 3.4 : 2; } }
    if (this.t >= 0) { this.yaw.step(0, dt); this.pitch.step(0, dt); this.zoom.step(1, dt); }
    this.x.step(this.goal.x, dt); this.y.step(this.goal.y, dt); this.size.step(this.goal.size, dt); this.flash *= Math.exp(-dt * 7);
    if (gold) {
      // five lamps come on one by one, all go out, and the laurel springs open: a start sequence
      const n = Math.max(0, Math.min(5, Math.floor((this.t - this.lampAt) / 0.17) + 1)); if (n > this.lamps && !this.opened) { this.lamps = n; this.onLamp(n); }
      if (this.t >= this.openAt && !this.opened) { this.opened = true; this.flash = 0.75; this.zoom.v = 2.6; this.onOpen(); }
      const back = this.opened ? Math.min(1, Math.max(0, (this.t - this.openAt - 0.35) * 2)) : 0;
      for (let i = 0; i < 5; i++) { const to = this.opened ? back : i < this.lamps ? 1 : 0; this.lit[i] += (to - this.lit[i]) * (1 - Math.exp(-dt * (to < this.lit[i] ? 60 : 34))); }
      if (this.opened) this.open = Math.min(1, this.open + dt * 1.25);
    }
  }

  private targets(px: number) {
    px = Math.max(64, Math.min(1400, Math.ceil(px / 32) * 32)); if (this.rt?.width === px) return; this.rt?.dispose(); this.rtHot?.dispose();
    this.rt = new THREE.WebGLRenderTarget(px, px, { type: THREE.HalfFloatType, samples: 4, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.rt.texture.name = 'flash-medal';
    const s = Math.max(16, px >> 2); this.rtHot = new THREE.WebGLRenderTarget(s, s, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  }
  private draw(r: THREE.WebGLRenderer) {
    const u = this.metal.uniforms, q = this.quad.uniforms, col = r.getClearColor(C0), al = r.getClearAlpha(); u.uFlash.value = this.flash; u.uOpen.value = this.open; u.uGlow.value = this.tier === 'gold' ? 1 : 0; u.uNight.value = this.night;
    r.setClearColor(0, 0); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setClearColor(col, al);
    this.hot.uniforms.tSrc.value = this.rt!.texture; r.setRenderTarget(this.rtHot); this.fs.draw(r, this.hot); q.tMedal.value = this.rt!.texture; q.tHot.value = this.rtHot!.texture;
  }
  private bind(w: number, h: number) {
    this.shade.uniforms.uDark.value = Math.min(1, Math.max(0, this.t * 1.6 + 0.3)) * this.fade; this.shade.uniforms.uAspect.value = w / h;
    const q = this.quad.uniforms, L = LOOK[this.tier!], t = this.t, fly = this.calm ? 0 : Math.max(0, -t / Trophy.FLIGHT), half = this.size.x * HALO * 2 * this.zoom.x * (1 + 3.2 * fly ** 1.7);
    (q.uBox.value as THREE.Vector4).set(this.x.x + fly * fly * 0.75, this.y.x + fly * fly * 0.55, (half * h) / w, half);
    q.uHit.value = t >= 0 && t < 0.62 && !this.calm ? t : -1; q.uFlash2.value = this.calm ? 0 : this.flash; q.uFade.value = this.fade; q.uShade.value = Math.min(1, Math.max(0, t * 3 + 1)); q.uSpin.value = this.time * 0.35;
    q.uRay.value = t < 0 ? 0 : L.ray * (0.5 + 0.5 * Math.min(1, this.open * 2)) * Math.min(1, t * 6) * (1 + this.flash * 1.6) * (1 - 0.62 * Math.min(1, Math.max(0, (t - this.full) * 0.7)));
    this.spark.uniforms.uT.value = Math.max(0, t); this.sparks.visible = t >= 0 && t < 1.4 && !this.calm; this.spark.uniforms.uBig.value = 720 / Math.max(480, h) + 0.25;
  }
  render(f: FinishedFrame) {
    if (!this.tier || !this.map || this.t < -Trophy.FLIGHT) return; const r = f.renderer, u = this.metal.uniforms, was = r.getRenderTarget(), auto = r.autoClear;
    this.targets(this.size.x * 2 * EXT * f.h * f.dpr * 1.08); r.setScissorTest(false); r.autoClear = true;
    if (f.hdr) { this.shrink.uniforms.tSrc.value = f.hdr; (this.shrink.uniforms.uUv.value as THREE.Vector2).set(f.u, f.v); r.setRenderTarget(this.live); this.fs.draw(r, this.shrink); }
    u.uLive.value = f.hdr ? 1 : 0; u.uExposure.value = f.exposure;
    const fly = this.calm ? 0 : Math.max(0, -this.t / Trophy.FLIGHT), k = Math.min(1, Math.max(0, this.t - 0.4) * 0.8), s = this.time;
    this.mesh.rotation.set(0.1 + this.pitch.x * 0.5 + 0.1 * k * Math.sin(s * 0.83) + fly * 0.9, -0.3 + this.yaw.x * 0.5 + 0.3 * k * Math.sin(s * 0.62 + 0.8) - fly ** 1.2 * Math.PI * 2.5, fly * 0.5, 'YXZ');
    this.draw(r); r.setRenderTarget(null); r.setViewport(0, 0, f.w, f.h); this.bind(f.w, f.h); r.autoClear = false; r.render(this.flatScene, this.flatCam); r.autoClear = auto; r.setRenderTarget(was);
  }
}
const C0 = new THREE.Color();
