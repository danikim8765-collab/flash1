/** Post chain: contact shade and lit mist from the depth buffer (air.ts), a small bloom pyramid, and one merged composite (lens rain, speed blur, edge AA, sharpen, shade, mist, bloom, glare, tone curve, grade, vignette, grain). */
import * as THREE from 'three';
import { AirPasses } from './air';
import { FILMIC_GLSL } from './filmic';

const FS_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

/** Full-screen triangle runner. */
export class FullScreen {
  private readonly geo = new THREE.BufferGeometry();
  private readonly mesh: THREE.Mesh;
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.mesh = new THREE.Mesh(this.geo); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
  }
  draw(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial): void { this.mesh.material = m; r.render(this.mesh, this.cam); }
  dispose(): void { this.geo.dispose(); }
}

const DOWN = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uTexel, uUv; uniform float uFirst;
vec3 tap( vec2 o ) { return texture2D( tSrc, min( vUv * uUv + o * uTexel, uUv - uTexel ) ).rgb; }
float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
void main() {
	vec3 a = tap( vec2( -1.0, -1.0 ) ), b = tap( vec2( 1.0, -1.0 ) ), c = tap( vec2( -1.0, 1.0 ) ), d = tap( vec2( 1.0, 1.0 ) );
	if ( uFirst > 0.0 ) {
		// weighted by brightness so single hot pixels do not flicker, then keep what is brighter than paper white
		float wa = 1.0 / ( 1.0 + lum( a ) ), wb = 1.0 / ( 1.0 + lum( b ) ), wc = 1.0 / ( 1.0 + lum( c ) ), wd = 1.0 / ( 1.0 + lum( d ) );
		vec3 m = ( a * wa + b * wb + c * wc + d * wd ) / ( wa + wb + wc + wd );
		float l = lum( m ) * uFirst, k = max( l - 0.75, 0.0 ) / max( l, 1e-4 );
		gl_FragColor = vec4( clamp( m * k, vec3( 0.0 ), vec3( 24.0 ) ), 1.0 );
	} else gl_FragColor = vec4( ( a + b + c + d ) * 0.25, 1.0 );
}`;
const UP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSrc; uniform vec2 uTexel;
void main() {
	vec3 s = texture2D( tSrc, vUv + vec2( -1.0, 0.0 ) * uTexel ).rgb + texture2D( tSrc, vUv + vec2( 1.0, 0.0 ) * uTexel ).rgb
		+ texture2D( tSrc, vUv + vec2( 0.0, -1.0 ) * uTexel ).rgb + texture2D( tSrc, vUv + vec2( 0.0, 1.0 ) * uTexel ).rgb;
	s += texture2D( tSrc, vUv + uTexel * 0.7 ).rgb + texture2D( tSrc, vUv - uTexel * 0.7 ).rgb + texture2D( tSrc, vUv + uTexel * vec2( 0.7, -0.7 ) ).rgb + texture2D( tSrc, vUv + uTexel * vec2( -0.7, 0.7 ) ).rgb;
	gl_FragColor = vec4( s * 0.125, 1.0 );
}`;

const COMP_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vSun;
uniform sampler2D tHdr; uniform vec2 uUv; uniform vec4 uSun; // xy = position in the view, z = strength, w = on screen
uniform vec3 uSunTint;
void main() {
	vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 );
	// is the disc visible? five probes of the rendered image, once per vertex
	float v = 0.0;
	if ( uSun.z > 0.0 ) {
		for ( int i = 0; i < 5; i ++ ) {
			vec2 o = i == 0 ? vec2( 0.0 ) : 0.006 * vec2( i < 3 ? ( i == 1 ? 1.0 : -1.0 ) : 0.0, i < 3 ? 0.0 : ( i == 3 ? 1.6 : -1.6 ) );
			vec3 c = textureLod( tHdr, clamp( uSun.xy + o, 0.002, 0.998 ) * uUv, 0.0 ).rgb;
			v += smoothstep( 2.5, 7.0, max( c.r, max( c.g, c.b ) ) );
		}
	}
	vSun = uSunTint * uSun.z * v * 0.2;
}`;
const COMP_FRAG = /* glsl */ `
varying vec2 vUv; varying vec3 vSun;
uniform sampler2D tHdr, tBloom, tAir;
uniform vec2 uUv, uTexel, uCentre, uAirTexel;
#ifdef DEPTH_FX
uniform sampler2D tAo; uniform highp sampler2D tDepth; uniform vec2 uAoTexel; uniform vec4 uProj; uniform float uAo;
#endif
uniform vec4 uSun;
uniform vec4 uWhip; // a fast pan: xy = how far the picture is dragged this frame in screen widths, z = 1 keeps the subject sharp, w = where across the screen it stands
uniform float uOwn; // onboard cameras: everything closer than this (in 16 m units) is the player's own car, 0 = off
uniform float uExposure, uBloom, uSat, uContrast, uBlur, uWetLens, uTime, uAspect, uVignette, uSharp, uAir, uGrain;
uniform vec3 uShadowTint, uLightTint, uBloomTint;
${FILMIC_GLSL}
float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
float h12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
/** never negative: one bad pixel must not spread through blur and sharpening */
vec4 src4( vec2 uv ) { return max( texture2D( tHdr, clamp( uv, vec2( 0.0005 ), vec2( 0.9995 ) ) * uUv ), vec4( 0.0 ) ); }
vec3 src( vec2 uv ) { return src4( uv ).rgb; }
float notOwn( float a ) { return smoothstep( uOwn, uOwn * 1.35, a ); }

/** water on the lens. xy = how far the picture behind it is bent, z = coverage, w = light: glint above, dark rim */
vec4 drops( vec2 uv, float amount ) {
	vec2 p = vec2( uv.x * uAspect, uv.y ); vec4 o = vec4( 0.0 );
	for ( int k = 0; k < 3; k ++ ) {
		float sc = k == 0 ? 10.0 : k == 1 ? 21.0 : 41.0;
		vec2 q = p * sc + float( k ) * 3.7, c = floor( q ), f = fract( q ) - 0.5;
		float h = h12( c + 11.0 ), h2 = h12( c + 3.1 ), h3 = h12( c + 5.7 ), life = fract( uTime * ( 0.05 + 0.09 * h2 ) + h3 * 7.0 );
		// lands in a blink, dries slowly from the rim inward
		float r = ( 0.13 + 0.15 * h2 ) * step( 1.0 - amount * ( k == 0 ? 0.13 : k == 1 ? 0.20 : 0.30 ), h ) * smoothstep( 0.0, 0.02, life ) * ( 1.0 - 0.9 * smoothstep( 0.35, 1.0, life ) );
		if ( r < 0.02 ) continue;
		vec2 v = ( f - ( vec2( h2, h3 ) - 0.5 ) * 0.44 ) / r;
		v.y *= v.y > 0.0 ? 0.92 - 0.12 * h3 : 1.06;                          // hangs a little: heavier below
		float wob = 1.0 + 0.10 * sin( atan( v.y, v.x + 1e-5 ) * 3.0 + h * 40.0 ), d = length( v ) * wob;
		if ( d > 1.0 ) continue;
		float m = 1.0 - smoothstep( 0.82, 1.0, d );
		vec2 g = v - vec2( -0.30, 0.42 );
		// a drop is a tiny fisheye: the whole street upside down inside it
		vec2 bend = v * r / sc * ( 4.0 + 3.0 * d * d ) * m;
		o = vec4( bend * vec2( 1.0 / uAspect, 1.0 ), max( o.z, m ), m * ( 0.45 * exp( - dot( g, g ) * 22.0 ) - 0.62 * smoothstep( 0.55, 1.0, d ) * ( 0.75 + 0.25 * v.y ) ) );
	}
	if ( uOwn > 0.0 ) {
		// only a camera bolted to the car sits in the airflow: small beads driven outward
		vec2 cn = uv - vec2( 0.5, 0.42 ); float cl = length( cn );
		vec2 pol = vec2( atan( cn.y, cn.x * uAspect + 1e-5 ) * 13.0, cl * 7.0 - uTime * 0.8 ), c = floor( pol ), f = fract( pol ) - 0.5; float h = h12( c );
		float x = ( f.x + ( h - 0.5 ) * 0.6 ) / 0.13, y = f.y / 0.32, m = max( 1.0 - x * x - y * y, 0.0 ) * step( 1.0 - amount * 0.35, h ) * smoothstep( 0.2, 0.45, cl );
		o += vec4( normalize( cn + 1e-4 ) * m * 0.018, m * 0.5, m * 0.12 );
	}
	return o;
}

#ifdef DEPTH_FX
/** contact shade, brought up from half size without bleeding over a depth edge */
float shade( vec2 uv ) {
	float d = textureLod( tDepth, clamp( uv, vec2( 0.001 ), vec2( 0.999 ) ) * uUv, 0.0 ).r, z = uProj.x * uProj.y / ( uProj.y - d * ( uProj.y - uProj.x ) );
	float own = log2( min( z, 500.0 ) + 1.0 ) / 9.0, s = 0.0, w = 0.0;
	for ( int i = 0; i < 4; i ++ ) {
		vec2 q = texture2D( tAo, uv + vec2( i < 2 ? -1.0 : 1.0, ( i & 1 ) == 0 ? -1.0 : 1.0 ) * 0.5 * uAoTexel ).rg;
		float k = max( 1.0 - abs( q.g - own ) * 28.0, 0.004 ); s += q.r * k; w += k;
	}
	return s / w;
}
#endif

void main() {
	vec2 uv = vUv;
	float bead = 0.0, lit = 0.0;
	if ( uWetLens > 0.01 ) { vec4 dr = drops( uv, uWetLens ); uv -= dr.xy; bead = min( dr.z, 1.0 ); lit = dr.w; }

	vec2 rad = uv - uCentre;
	float r = length( rad * vec2( uAspect, 1.0 ) / 0.9 );
	// keep the car and the road right ahead sharp
	float keep = smoothstep( 0.16, 0.62, length( ( uv - vec2( 0.5, 0.36 ) ) * vec2( uAspect * 0.62, 1.0 ) ) );
	float amt = uBlur * smoothstep( 0.18, 1.0, r ) * keep;
	if ( uOwn > 0.0 && amt > 0.0012 ) amt *= notOwn( src4( uv ).a );
	vec2 pan = uWhip.xy;
	bool whip = dot( pan, pan ) > 4e-6;
	if ( whip ) pan *= mix( 1.0, smoothstep( 0.06, 0.62, length( ( uv - vec2( uWhip.w, 0.42 ) ) * vec2( uAspect * 0.72, 1.0 ) ) ), uWhip.z );
	vec3 col;
	if ( amt > 0.0012 || whip ) {
		// the sample offset changes every frame, so its pattern averages out instead of sitting on the picture
		float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * mod( floor( uTime * 60.0 ), 64.0 ), vec2( 0.06711056, 0.00583715 ) ) ) );
		vec4 sum = vec4( 0.0 );
		int taps = whip ? 11 : 7;
		for ( int i = 0; i < taps; i ++ ) {
			float f = ( float( i ) + j ) / float( taps );
			vec4 q = src4( uv - rad * amt * f - pan * ( f - 0.5 ) );
			sum += vec4( min( q.rgb, vec3( 8.0 ) ), 1.0 ) * ( uOwn > 0.0 ? notOwn( q.a ) + 1e-3 : 1.0 );   // the own car is not dragged into the road either
		}
		col = sum.rgb / sum.a;
	} else {
		vec3 m = src( uv ), nw = src( uv + vec2( -1.0, -1.0 ) * uTexel ), ne = src( uv + vec2( 1.0, -1.0 ) * uTexel ), sw = src( uv + vec2( -1.0, 1.0 ) * uTexel ), se = src( uv + vec2( 1.0, 1.0 ) * uTexel );
		#ifdef EDGE_AA
			float lM = lum( m ), lA = lum( nw ), lB = lum( ne ), lC = lum( sw ), lD = lum( se );
			lM /= 1.0 + lM; lA /= 1.0 + lA; lB /= 1.0 + lB; lC /= 1.0 + lC; lD /= 1.0 + lD;
			float lo = min( lM, min( min( lA, lB ), min( lC, lD ) ) ), hi = max( lM, max( max( lA, lB ), max( lC, lD ) ) );
			if ( hi - lo > max( 0.03, hi * 0.10 ) ) {
				vec2 dir = vec2( - ( ( lA + lB ) - ( lC + lD ) ), ( lA + lC ) - ( lB + lD ) );
				float rd = max( ( lA + lB + lC + lD ) * 0.03125, 0.0078 );
				dir = clamp( dir / ( min( abs( dir.x ), abs( dir.y ) ) + rd ), -6.0, 6.0 ) * uTexel;
				vec3 a = 0.5 * ( src( uv - dir * 0.1667 ) + src( uv + dir * 0.1667 ) );
				vec3 b = a * 0.5 + 0.25 * ( src( uv - dir * 0.5 ) + src( uv + dir * 0.5 ) );
				float lb = lum( b ); lb /= 1.0 + lb;
				col = lb < lo || lb > hi ? a : b;
			} else col = m;
		#else
			col = m;
		#endif
		vec3 av = ( nw + ne + sw + se ) * 0.25;
		vec3 mx = max( m, max( max( nw, ne ), max( sw, se ) ) ), mn = min( m, min( min( nw, ne ), min( sw, se ) ) );
		col = clamp( col + ( col - av ) * uSharp, mn, mx );
	}

	#ifdef DEPTH_FX
		// light sources and their mirror images are not shaded by what stands in front of them
		if ( uAo > 0.0 ) col *= mix( 1.0, shade( uv ), uAo * ( 1.0 - smoothstep( 0.6, 2.5, lum( col ) * uExposure ) ) );
	#endif
	if ( uAir > 0.0 ) {
		vec3 mist = texture2D( tAir, uv - uAirTexel ).rgb + texture2D( tAir, uv + uAirTexel ).rgb + texture2D( tAir, uv + uAirTexel * vec2( 1.0, -1.0 ) ).rgb + texture2D( tAir, uv + uAirTexel * vec2( -1.0, 1.0 ) ).rgb;
		col += mist * 0.25 * uAir;
	}
	vec3 bl = texture2D( tBloom, uv ).rgb;
	col += bl * uBloomTint * uBloom * ( 1.0 + bead * 0.8 );
	col *= max( 1.0 + lit, 0.12 );
	// veil of light and a faint horizontal streak when looking toward the sun
	vec2 sd = ( vUv - uSun.xy ) * vec2( uAspect, 1.0 ); float sl = length( sd );
	col += vSun * ( 0.035 * exp( - sl * 2.6 ) + 0.10 * exp( - sl * 9.0 ) + 0.05 * exp( - abs( sd.y ) * 70.0 - abs( sd.x ) * 3.0 ) );
	{
		// one soft ghost mirrored through the centre
		vec2 g1 = ( vUv - ( 1.0 - uSun.xy ) ) * vec2( uAspect, 1.0 );
		col += vSun * vec3( 0.5, 0.8, 1.0 ) * 0.012 * ( 1.0 - smoothstep( 0.13, 0.16, length( g1 ) ) );
	}

	col *= uExposure;
	vec2 vg = ( vUv - 0.5 ) * vec2( mix( 1.0, uAspect, 0.35 ), 1.0 );
	col *= 1.0 - uVignette * smoothstep( 0.22, 0.95, dot( vg, vg ) * 2.0 );
	// contrast before the curve, around middle grey in stops: blacks close like film stock instead of being cut off
	col = 0.18 * pow( max( col, 0.0 ) / 0.18, vec3( uContrast ) );
	float l = lum( col );
	col *= mix( uShadowTint, uLightTint, smoothstep( 0.015, 0.55, l ) );
	col = max( mix( vec3( lum( col ) ), col, uSat ), 0.0 );
	col = max( flashFilmic( col ), 0.0 );
	col = mix( col * 12.92, 1.055 * pow( col, vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), col ) );
	// grain sits in the middle tones, plus the usual dither against banding
	float g8 = lum( col );
	col += ( h12( gl_FragCoord.xy + fract( uTime ) * 61.0 ) - 0.5 ) * ( 1.6 / 255.0 + uGrain * smoothstep( 0.0, 0.18, g8 ) * ( 1.0 - 0.8 * smoothstep( 0.35, 0.9, g8 ) ) );
	gl_FragColor = vec4( col, 1.0 );
}`;

export interface ViewTarget { hdr: THREE.WebGLRenderTarget; mips: THREE.WebGLRenderTarget[]; /** half-size contact shade, quarter-size mist */ ao: THREE.WebGLRenderTarget | null; air: THREE.WebGLRenderTarget | null; /** the same before the pattern is averaged out */ rawAo: THREE.WebGLRenderTarget | null; rawAir: THREE.WebGLRenderTarget | null; w: number; h: number }
export interface PostOptions { edgeAA: boolean; ao: number; air: number }

export class Post {
  readonly fs = new FullScreen();
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  readonly comp: THREE.ShaderMaterial;
  readonly black: THREE.DataTexture;
  air: AirPasses;
  constructor(private opt: PostOptions) {
    this.air = new AirPasses(opt.ao, opt.air);
    const base = { vertexShader: FS_VERT, depthTest: false, depthWrite: false } as const;
    this.down = new THREE.ShaderMaterial({ ...base, name: 'flash-down', fragmentShader: DOWN, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uUv: { value: new THREE.Vector2(1, 1) }, uFirst: { value: 0 } } });
    this.up = new THREE.ShaderMaterial({ ...base, name: 'flash-up', fragmentShader: UP, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } } });
    this.comp = new THREE.ShaderMaterial({
      name: 'flash-composite', vertexShader: COMP_VERT, fragmentShader: COMP_FRAG, depthTest: false, depthWrite: false, defines: this.defines(),
      uniforms: {
        tHdr: { value: null }, tBloom: { value: null }, uUv: { value: new THREE.Vector2(1, 1) }, uTexel: { value: new THREE.Vector2() }, uCentre: { value: new THREE.Vector2(0.5, 0.5) },
        uSun: { value: new THREE.Vector4() }, uSunTint: { value: new THREE.Color() }, uExposure: { value: 1 }, uBloom: { value: 0.05 }, uSat: { value: 1 }, uContrast: { value: 1 }, uBlur: { value: 0 }, uWhip: { value: new THREE.Vector4() }, uOwn: { value: 0 }, uWetLens: { value: 0 },
        uTime: { value: 0 }, uAspect: { value: 1.78 }, uVignette: { value: 0.2 }, uSharp: { value: 0.25 }, uAir: { value: 0 }, uGrain: { value: 0 }, tAir: { value: null }, uAirTexel: { value: new THREE.Vector2() }, tAo: { value: null }, tDepth: { value: null }, uAoTexel: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector4() }, uAo: { value: 0 }, uBloomTint: { value: new THREE.Vector3(1, 1, 1) }, uShadowTint: { value: new THREE.Vector3(1, 1, 1) }, uLightTint: { value: new THREE.Vector3(1, 1, 1) },
      },
    });
    this.black = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.black.needsUpdate = true;
  }
  private defines(): Record<string, string> { return { ...(this.opt.edgeAA ? { EDGE_AA: '' } : {}), ...(this.opt.ao ? { DEPTH_FX: '' } : {}) }; }
  /** switch tiers; the caller drops its targets as well */
  configure(o: PostOptions): void {
    const p = this.opt; if (p.edgeAA === o.edgeAA && p.ao === o.ao && p.air === o.air) return;
    this.opt = o; this.air.dispose(); this.air = new AirPasses(o.ao, o.air);
    this.comp.defines = this.defines(); this.comp.needsUpdate = true; this.warm = false;
  }
  private warm = false;
  /** the first look into the sun or the first lamp must not cost a frame: compile the depth passes now */
  prepare(r: THREE.WebGLRenderer): void {
    if (this.warm) return; this.warm = true;
    const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }), a = this.air, was = r.getRenderTarget();
    if (this.opt.ao) for (const m of [a.ao, a.blurAo]) this.pass(r, t, m);
    if (this.opt.air) for (const m of [a.lamps, a.shafts, a.blurAir]) this.pass(r, t, m);
    r.setRenderTarget(was); t.dispose();
  }

  createTarget(w: number, h: number, samples: number, bloom: boolean): ViewTarget {
    const hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    hdr.texture.name = 'flash-hdr';
    const { ao, air } = this.opt;
    // the passes below read the depth buffer; it is resolved together with the colour
    if (ao || air) { const d = (hdr.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType)); d.minFilter = d.magFilter = THREE.NearestFilter; }
    const small = (k: number, type: THREE.TextureDataType, name: string) => {
      const t = new THREE.WebGLRenderTarget(Math.max(4, Math.round(w / k)), Math.max(4, Math.round(h / k)), { type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      t.texture.name = name; return t;
    };
    const mips: THREE.WebGLRenderTarget[] = [];
    if (bloom) for (let i = 0, a = w >> 2, b = h >> 2; i < 5 && Math.min(a, b) >= 6; i++, a >>= 1, b >>= 1) {
      const m = new THREE.WebGLRenderTarget(Math.max(2, a), Math.max(2, b), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      m.texture.name = 'flash-bloom-' + i; mips.push(m);
    }
    return { hdr, mips, ao: ao ? small(2, THREE.UnsignedByteType, 'flash-ao') : null, air: air ? small(4, THREE.HalfFloatType, 'flash-air') : null, rawAo: ao ? small(2, THREE.UnsignedByteType, 'flash-ao-raw') : null, rawAir: air ? small(4, THREE.HalfFloatType, 'flash-air-raw') : null, w, h };
  }
  disposeTarget(t: ViewTarget): void { t.hdr.depthTexture?.dispose(); t.hdr.dispose(); t.ao?.dispose(); t.air?.dispose(); t.rawAo?.dispose(); t.rawAir?.dispose(); for (const m of t.mips) m.dispose(); }

  /** one full-screen draw into a small target */
  pass(r: THREE.WebGLRenderer, to: THREE.WebGLRenderTarget, m: THREE.ShaderMaterial): void { r.setRenderTarget(to); this.fs.draw(r, m); }
  blur(r: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, m: THREE.ShaderMaterial): void {
    m.uniforms.tSrc.value = from.texture; (m.uniforms.uTexel.value as THREE.Vector2).set(1 / from.width, 1 / from.height); this.pass(r, to, m);
  }

  /** t.w × t.h pixels are allocated, only the uw × uh corner has been rendered to */
  bloom(r: THREE.WebGLRenderer, t: ViewTarget, uw: number, uh: number, exposure: number): void {
    const M = t.mips; if (!M.length) return;
    const d = this.down.uniforms, u = this.up.uniforms;
    for (let i = 0; i < M.length; i++) {
      const s = i === 0 ? t.hdr : M[i - 1];
      d.tSrc.value = s.texture; (d.uTexel.value as THREE.Vector2).set(1 / s.width, 1 / s.height);
      (d.uUv.value as THREE.Vector2).set(i === 0 ? uw / t.w : 1, i === 0 ? uh / t.h : 1); d.uFirst.value = i === 0 ? exposure : 0;
      r.setRenderTarget(M[i]); this.fs.draw(r, this.down);
    }
    const auto = r.autoClear; r.autoClear = false;
    for (let i = M.length - 1; i > 0; i--) {
      u.tSrc.value = M[i].texture; (u.uTexel.value as THREE.Vector2).set(1 / M[i].width, 1 / M[i].height);
      r.setRenderTarget(M[i - 1]); this.fs.draw(r, this.up);
    }
    r.autoClear = auto;
  }
  bloomTexture(t: ViewTarget): THREE.Texture { return t.mips.length ? t.mips[0].texture : this.black; }
  dispose(): void { this.fs.dispose(); this.down.dispose(); this.up.dispose(); this.comp.dispose(); this.air.dispose(); this.black.dispose(); }
}
