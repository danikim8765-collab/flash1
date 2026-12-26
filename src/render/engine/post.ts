/** Post chain: small bloom pyramid + one merged composite (lens rain, speed blur, edge AA, sharpen, bloom, glare, tone curve, grade, vignette). */
import * as THREE from 'three';
import { FILMIC_GLSL } from './shared';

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
uniform sampler2D tHdr, tBloom;
uniform vec2 uUv, uTexel, uCentre;
uniform vec4 uSun;
uniform float uExposure, uBloom, uSat, uContrast, uBlur, uWetLens, uTime, uAspect, uVignette, uSharp, uRainy;
uniform vec3 uShadowTint, uLightTint;
${FILMIC_GLSL}
float lum( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
float h12( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
/** never negative: one bad pixel must not spread through blur and sharpening */
vec3 src( vec2 uv ) { return max( texture2D( tHdr, clamp( uv, vec2( 0.0005 ), vec2( 0.9995 ) ) * uUv ).rgb, vec3( 0.0 ) ); }

/** water on the lens: beads that sit still and evaporate, plus runners pushed outward by the airflow */
vec3 drops( vec2 uv, float amount ) {
	vec2 p = vec2( uv.x * uAspect, uv.y ); vec3 o = vec3( 0.0 );
	for ( int k = 0; k < 2; k ++ ) {
		float sc = k == 0 ? 9.0 : 17.0;
		vec2 q = p * sc + float( k ) * 3.7, c = floor( q ), f = fract( q ) - 0.5;
		float h = h12( c + 11.0 ), life = fract( uTime * ( 0.10 + 0.12 * h ) + h * 7.0 );
		vec2 ctr = ( vec2( h12( c + 3.1 ), h12( c + 5.7 ) ) - 0.5 ) * 0.55;
		float r = ( 0.10 + 0.22 * h12( c + 1.3 ) ) * step( 1.0 - amount * 0.75, h ) * smoothstep( 0.0, 0.04, life ) * ( 1.0 - smoothstep( 0.35, 1.0, life ) );
		vec2 v = f - ctr; v.y *= 0.8;
		float d = length( v ), m = r > 0.001 ? 1.0 - smoothstep( r * 0.45, r, d ) : 0.0;
		o.xy += v * m * 0.82 / sc * vec2( 1.0 / uAspect, 1.25 ); o.z = max( o.z, m );
	}
	vec2 cn = uv - vec2( 0.5, 0.42 );
	vec2 pol = vec2( atan( cn.y, cn.x * uAspect + 1e-5 ) * 5.5, length( cn ) * 2.6 - uTime * 0.55 );
	vec2 c = floor( pol ), f = fract( pol ) - 0.5; float h = h12( c );
	float m = ( 1.0 - smoothstep( 0.02, 0.10, abs( f.x + ( h - 0.5 ) * 0.5 ) ) ) * ( 1.0 - smoothstep( 0.1, 0.5, abs( f.y ) ) ) * step( 1.0 - amount * 0.5, h ) * smoothstep( 0.18, 0.45, length( cn ) );
	o.xy += normalize( cn + 1e-4 ) * m * 0.03; o.z = max( o.z, m * 0.6 );
	return o;
}

void main() {
	vec2 uv = vUv;
	float bead = 0.0;
	if ( uWetLens > 0.01 ) { vec3 dr = drops( uv, uWetLens ); uv -= dr.xy; bead = dr.z; }

	vec2 rad = uv - uCentre;
	float r = length( rad * vec2( uAspect, 1.0 ) / 0.9 );
	// keep the car and the road right ahead sharp
	float keep = smoothstep( 0.16, 0.62, length( ( uv - vec2( 0.5, 0.36 ) ) * vec2( uAspect * 0.62, 1.0 ) ) );
	float amt = uBlur * smoothstep( 0.18, 1.0, r ) * keep;
	vec3 col;
	if ( amt > 0.0012 ) {
		float j = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
		col = vec3( 0.0 );
		for ( int i = 0; i < 7; i ++ ) col += min( src( uv - rad * amt * ( ( float( i ) + j ) / 7.0 ) ), vec3( 8.0 ) );
		col /= 7.0;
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

	vec3 bl = texture2D( tBloom, uv ).rgb;
	col += bl * uBloom * ( 1.0 + bead * 1.5 );
	// veil of light and a faint horizontal streak when looking toward the sun
	vec2 sd = ( vUv - uSun.xy ) * vec2( uAspect, 1.0 ); float sl = length( sd );
	col += vSun * ( 0.035 * exp( - sl * 2.6 ) + 0.10 * exp( - sl * 9.0 ) + 0.05 * exp( - abs( sd.y ) * 70.0 - abs( sd.x ) * 3.0 ) );
	{
		// two soft ghosts mirrored through the centre
		vec2 g1 = ( vUv - ( 1.0 - uSun.xy ) ) * vec2( uAspect, 1.0 ), g2 = ( vUv - mix( uSun.xy, vec2( 0.5 ), 1.45 ) ) * vec2( uAspect, 1.0 );
		col += vSun * vec3( 0.5, 0.8, 1.0 ) * 0.012 * ( 1.0 - smoothstep( 0.13, 0.16, length( g1 ) ) ) + vSun * vec3( 1.0, 0.6, 0.35 ) * 0.02 * ( 1.0 - smoothstep( 0.045, 0.06, length( g2 ) ) );
	}

	col *= uExposure;
	vec2 vg = ( vUv - 0.5 ) * vec2( mix( 1.0, uAspect, 0.35 ), 1.0 );
	col *= 1.0 - uVignette * smoothstep( 0.22, 0.95, dot( vg, vg ) * 2.0 );
	float l = lum( col );
	col *= mix( uShadowTint, uLightTint, smoothstep( 0.02, 0.6, l ) );
	col = max( mix( vec3( lum( col ) ), col, uSat ), 0.0 );
	col = flashFilmic( col );
	col = mix( vec3( 0.18 ), col, uContrast );
	col = max( col, 0.0 );
	col = mix( col * 12.92, 1.055 * pow( col, vec3( 1.0 / 2.4 ) ) - 0.055, step( vec3( 0.0031308 ), col ) );
	col += ( h12( gl_FragCoord.xy + fract( uTime ) * 61.0 ) - 0.5 ) * ( 1.6 / 255.0 );
	gl_FragColor = vec4( col, 1.0 );
}`;

export interface ViewTarget { hdr: THREE.WebGLRenderTarget; mips: THREE.WebGLRenderTarget[]; w: number; h: number }

export class Post {
  readonly fs = new FullScreen();
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  readonly comp: THREE.ShaderMaterial;
  private readonly black: THREE.DataTexture;
  constructor(edgeAA: boolean) {
    const base = { vertexShader: FS_VERT, depthTest: false, depthWrite: false } as const;
    this.down = new THREE.ShaderMaterial({ ...base, name: 'flash-down', fragmentShader: DOWN, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uUv: { value: new THREE.Vector2(1, 1) }, uFirst: { value: 0 } } });
    this.up = new THREE.ShaderMaterial({ ...base, name: 'flash-up', fragmentShader: UP, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } } });
    this.comp = new THREE.ShaderMaterial({
      name: 'flash-composite', vertexShader: COMP_VERT, fragmentShader: COMP_FRAG, depthTest: false, depthWrite: false, defines: edgeAA ? { EDGE_AA: '' } : {},
      uniforms: {
        tHdr: { value: null }, tBloom: { value: null }, uUv: { value: new THREE.Vector2(1, 1) }, uTexel: { value: new THREE.Vector2() }, uCentre: { value: new THREE.Vector2(0.5, 0.5) },
        uSun: { value: new THREE.Vector4() }, uSunTint: { value: new THREE.Color() }, uExposure: { value: 1 }, uBloom: { value: 0.05 }, uSat: { value: 1 }, uContrast: { value: 1 }, uBlur: { value: 0 }, uWetLens: { value: 0 },
        uTime: { value: 0 }, uAspect: { value: 1.78 }, uVignette: { value: 0.2 }, uSharp: { value: 0.25 }, uRainy: { value: 0 }, uShadowTint: { value: new THREE.Vector3(1, 1, 1) }, uLightTint: { value: new THREE.Vector3(1, 1, 1) },
      },
    });
    this.black = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.black.needsUpdate = true;
  }
  setEdgeAA(on: boolean): void {
    const has = 'EDGE_AA' in (this.comp.defines ?? {});
    if (has === on) return;
    this.comp.defines = on ? { EDGE_AA: '' } : {}; this.comp.needsUpdate = true;
  }

  createTarget(w: number, h: number, samples: number, bloom: boolean): ViewTarget {
    const hdr = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    hdr.texture.name = 'flash-hdr';
    const mips: THREE.WebGLRenderTarget[] = [];
    if (bloom) for (let i = 0, a = w >> 2, b = h >> 2; i < 5 && Math.min(a, b) >= 6; i++, a >>= 1, b >>= 1) {
      const m = new THREE.WebGLRenderTarget(Math.max(2, a), Math.max(2, b), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
      m.texture.name = 'flash-bloom-' + i; mips.push(m);
    }
    return { hdr, mips, w, h };
  }
  disposeTarget(t: ViewTarget): void { t.hdr.dispose(); for (const m of t.mips) m.dispose(); }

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
  dispose(): void { this.fs.dispose(); this.down.dispose(); this.up.dispose(); this.comp.dispose(); this.black.dispose(); }
}
