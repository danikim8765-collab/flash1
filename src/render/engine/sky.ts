/** Procedural sky dome, and the small prefiltered environment cube that lights every standard material. */
import * as THREE from 'three';
import { photo, pixels } from '../photo';
import { FOG, HAZE_GLSL, type WorldUniforms } from './shared';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
	vDir = position;
	vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 );
	gl_Position = p.xyww;            // always on the far plane, whatever camera.far is
	gl_Position.z *= 0.999999;
}`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform sampler2D uNoise;
uniform vec3 uZenith, uSunRad, uCloudLit, uCloudShade, uDiscDir, uGroundRad;
uniform float uCover, uTimeS, uStars, uFloodEnv, uNightK;
uniform vec2 uWindS;
${HAZE_GLSL}
#ifdef PHOTO
uniform sampler2D uClouds; uniform float uSunAz;
/** clouds of a photographed sky: r the light on them, g how dense they are. The sun of the picture stands where the sun of the circuit does */
vec2 photoClouds( vec3 dir ) {
	float u = ( atan( dir.x, - dir.z ) - uSunAz ) * 0.15915494 + 0.6 + uTimeS * 0.00003, a = fract( u ), b = fract( u + 0.5 ) - 0.5; u = fwidth( a ) < fwidth( b ) + 1e-4 ? a : b;
	float el = asin( clamp( dir.y, 0.0, 1.0 ) ) * 57.29578; return texture2D( uClouds, vec2( u, 1.0 - ( sqrt( el + 6.0 ) - 2.449490 ) / 7.348469 ) ).rg;
}
#endif

float cloudDensity( vec2 p, float cover, float fine, out float raw ) {
	vec4 a = texture2D( uNoise, p * 0.11 );
	vec4 b = texture2D( uNoise, p * 0.37 + a.rb * 0.06 );
	b = mix( vec4( 0.5 ), b, fine );                    // toward the horizon only the large shapes survive
	float n = a.g * 0.62 + a.r * 0.2 + b.g * 0.26 + b.b * 0.1 - 0.09;
	#ifdef RICH
		n += ( texture2D( uNoise, p * 1.31 ).g - 0.5 ) * 0.13 * fine;
	#endif
	raw = n;
	float th = mix( 0.86, 0.16, cover );
	return smoothstep( th, th + mix( 0.17, 0.4, cover ), n );
}
float hash13( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }

void main() {
	vec3 dir = normalize( vDir );
	vec3 haze = flashHaze( dir );
	float y = max( dir.y, 0.0 );
	float mu = dot( dir, uDiscDir );
	float mu01 = clamp( mu * 0.5 + 0.5, 0.0, 1.0 );

	// clear air: horizon haze thinning into the zenith colour, brighter band around the sun's side
	float h = exp( - y * 5.2 );
	float h2 = exp( - y * 1.9 );
	vec3 mid = mix( uZenith * 1.9, haze, 0.32 );
	vec3 col = mix( mix( uZenith, mid, h2 ), haze, h );
	float clear = 1.0 - uCover * 0.92;
	col += uSunRad * ( 0.020 * pow( mu01, 24.0 ) + 0.055 * pow( mu01, 220.0 ) ) * clear;

	#ifndef ENV
	if ( uStars > 0.0 && dir.y > 0.05 ) {
		vec3 sp = dir * 190.0, c = floor( sp ), f = fract( sp ) - 0.5;
		float r = hash13( c );
		float tw = 0.75 + 0.25 * sin( uTimeS * ( 2.0 + r * 5.0 ) + r * 90.0 );
		float s = smoothstep( 0.985, 1.0, r ) * ( 1.0 - smoothstep( 0.05, 0.42, length( f ) ) );
		col += vec3( 0.85, 0.92, 1.0 ) * s * tw * uStars * 1.4 * smoothstep( 0.18, 0.75, dir.y - 0.35 * pow( mu01, 3.0 ) );
	}
	// the disc itself, softened by cloud
	float disc = smoothstep( 0.99985, 0.99995, mu );
	col += uSunRad * disc * 9.0 * clear * clear * ( 1.0 - uNightK );
	#endif

	if ( dir.y > 0.0 ) {
		// high thin streaks
		vec2 cp = dir.xz / ( dir.y + 0.16 );
		vec2 cw = ( texture2D( uNoise, cp * 0.045 ).rg - 0.5 ) * 0.9;                 // torn and bent by the wind: straight streaks would all point at one spot of the horizon
		float ci = texture2D( uNoise, vec2( dot( cp, vec2( 0.83, 0.55 ) ) * 0.10, dot( cp, vec2( -0.55, 0.83 ) ) * 0.17 ) + cw + uTimeS * 0.0004 ).r;
		ci = smoothstep( 0.44, 0.95, ci ) * ( 1.0 - uCover * 0.7 ) * 0.34 * smoothstep( 0.02, 0.2, dir.y );
		vec3 lit = uCloudLit * ( 0.55 + 0.9 * pow( mu01, 5.0 ) );
		col = mix( col, mix( lit, col, 0.35 ), ci );

		// main deck on a flattened dome
		vec2 p = dir.xz / ( dir.y + 0.11 ) * 1.05 + uWindS * uTimeS * 0.0016;
		float raw, raw2;
		float fine = smoothstep( 0.02, 0.32, dir.y );
		float cover = uCover;
		#ifdef STORM
			// A bank of storm clouds in the east. Share it with the reflection probe.
			float front = smoothstep( 0.08, 0.74, dot( dir.xz, vec2( 0.94, 0.34 ) ) - dir.y * 0.44 + 0.19 * ( ci - 0.25 ) );
			cover = mix( cover, 1.0, front * 0.93 );
		#endif
		#ifdef PHOTO
			float deck = smoothstep( 0.66, 0.9, cover );                                // a closed deck has no single clouds to photograph
			if ( deck < 1.0 ) {
				vec2 ph = photoClouds( dir ); float pd = smoothstep( mix( 0.34, 0.0, smoothstep( 0.2, 0.5, cover ) ), 1.0, ph.g ) * ( 0.80 + 0.20 * ph.r );
				vec3 pc = mix( uCloudShade, uCloudLit, 0.06 + 0.70 * ph.r * ph.r + 0.10 * ph.r ) + uSunRad * pow( mu01, 14.0 ) * ( 1.0 - pd ) * 0.10 * clear;
				pc = mix( pc, haze, exp( - y * 9.0 ) * 0.8 ); col = mix( col, pc, pd * ( 1.0 - deck ) * smoothstep( 0.0, 0.05, dir.y ) );
			}
		#else
			float deck = 1.0;
		#endif
		float d = deck > 0.0 ? cloudDensity( p, cover, fine, raw ) * deck : 0.0;
		if ( d > 0.002 ) {
			vec2 toSun = normalize( uDiscDir.xz + 1e-4 ) * 0.22;
			float d2 = cloudDensity( p + toSun * ( 1.15 - uCover * 0.5 ), cover, fine, raw2 );
			float thick = clamp( ( raw - mix( 0.86, 0.16, cover ) ) * 2.4, 0.0, 1.0 );
			float light = exp( - d2 * 1.5 ) * ( 1.0 - 0.55 * thick ) + clamp( ( raw - raw2 ) * 2.6, -0.25, 0.5 );
			light = clamp( light + 0.12, 0.0, 1.25 );
			light = mix( light, 0.46, 0.6 * smoothstep( 0.6, 1.0, uCover ) );      // a closed deck is soft, not brushed
			vec3 cc = mix( uCloudShade, uCloudLit, light );
			cc += uSunRad * pow( mu01, 14.0 ) * ( 1.0 - thick ) * 0.10 * clear;       // silver lining
			cc *= mix( 1.0, 0.72 + 0.56 * texture2D( uNoise, p * 0.05 ).r, uCover );   // large scale variation of an overcast
			#ifdef STORM
				cc *= mix( vec3( 1.0 ), vec3( 0.13, 0.18, 0.26 ), front * ( 0.77 + 0.23 * thick ) );
			#endif
			float far = exp( - y * 9.0 );
			cc = mix( cc, haze, far * 0.85 );
			col = mix( col, cc, d * smoothstep( 0.0, 0.05, dir.y ) );
		}
		col = mix( col, haze, exp( - y * 26.0 ) );
	} else col = haze;

	#ifdef ENV
		if ( dir.y < 0.02 ) col = mix( col, uGroundRad, ( 1.0 - smoothstep( -0.12, 0.02, dir.y ) ) );
		// rows of soft boxes: what a car body mirrors under trackside floodlights
		if ( uFloodEnv > 0.0 && dir.y > 0.0 ) {
			float az = atan( dir.x, dir.z + 1e-5 ) / 6.2831853 * 14.0;
			vec2 q = vec2( ( fract( az ) - 0.5 ) * 0.45, dir.y - ( mod( floor( az ), 2.0 ) < 0.5 ? 0.42 : 0.6 ) );
			float box = ( 1.0 - smoothstep( 0.06, 0.10, abs( q.x ) ) ) * ( 1.0 - smoothstep( 0.03, 0.055, abs( q.y ) ) );
			col += vec3( 0.92, 0.97, 1.05 ) * box * 7.0 * uFloodEnv;
			col += vec3( 0.9, 0.95, 1.05 ) * uFloodEnv * 0.05 * smoothstep( 0.0, 0.5, dir.y );
		}
	#endif
	// tiny dither against banding in the HDR target
	col *= 1.0 + ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) * 0.012;
	gl_FragColor = vec4( max( col, 0.0 ), 1.0 );
	#ifndef ENV
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	#endif
}`;

const ENV_SIZE = 128, ENV_LODS = 5; // 128 → 8: same roughness mapping as three's PMREM (last level 8²)

const FACE_DIR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
const FACE_UP = [[0, -1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, -1, 0]] as const;

const FILTER_FRAG = /* glsl */ `
varying vec3 vDir;
uniform samplerCube uSrc;
uniform float uRough;
void main() {
	vec3 N = normalize( vDir );
	if ( uRough < 0.01 ) { gl_FragColor = vec4( textureLod( uSrc, N, 0.0 ).rgb, 1.0 ); return; }
	vec3 up = abs( N.y ) < 0.99 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
	vec3 T = normalize( cross( up, N ) ), B = cross( N, T );
	float a2 = uRough * uRough; a2 *= a2;
	vec3 sum = vec3( 0.0 ); float w = 0.0;
	// golden-angle spiral over the GGX lobe with V = N, reading a source mip that matches each sample's solid angle
	for ( int i = 0; i < SAMPLES; i ++ ) {
		float x = ( float( i ) + 0.5 ) / float( SAMPLES );
		float inv = 1.0 / ( 1.0 - x + a2 * x );
		float nl = ( 1.0 - x - a2 * x ) * inv;
		if ( nl <= 0.0 ) continue;
		float st = sqrt( max( 0.0, 1.0 - nl * nl ) ), ph = float( i ) * 2.39996323;
		vec3 L = N * nl + ( T * cos( ph ) + B * sin( ph ) ) * st;
		// pdf(L) = 1 / (4π·a2·inv²); compare the sample's solid angle with that of a source texel
		float lod = clamp( 0.5 * log2( 6.0 * float( SRC * SRC ) * a2 * inv * inv / float( SAMPLES ) ) + 0.5, 0.0, 6.0 );
		sum += textureLod( uSrc, L, lod ).rgb * nl; w += nl;
	}
	gl_FragColor = vec4( sum / w, 1.0 );
}`;

export interface SkyState {
  zenith: THREE.Color; sunRad: THREE.Color; cloudLit: THREE.Color; cloudShade: THREE.Color; ground: THREE.Color;
  cover: number; stars: number; flood: number; night: number;
}

/** the clouds of one of the photographed skies; null = the sky makes its own */
export async function cloudMap(name: 'sky-fair' | 'sky-broken', w: number): Promise<THREE.DataTexture | null> {
  const i = await photo(name); if (!i) return null; const h = Math.round((w * 3) / 16), N = w * h, d = pixels(i, w, h * 2), rg = new Uint8Array(N * 2);
  for (let k = 0; k < N; k++) { rg[k * 2] = d[k * 4]; rg[k * 2 + 1] = d[(N + k) * 4]; }
  const t = new THREE.DataTexture(rg, w, h, THREE.RGFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.name = 'clouds'; t.needsUpdate = true; return t;
}

export class Sky {
  readonly mesh: THREE.Mesh;
  /** disc position in the sky (may be lower than the direction used for shading) */
  readonly discDir = new THREE.Vector3(0, 1, 0);
  readonly env: THREE.WebGLCubeRenderTarget;
  readonly envMaxLod = Math.log2(ENV_SIZE) - 3;
  private readonly u: Record<string, THREE.IUniform>;
  private readonly mat: THREE.ShaderMaterial;
  private readonly envMat: THREE.ShaderMaterial;
  private readonly filterMat: THREE.ShaderMaterial;
  private readonly src: THREE.WebGLCubeRenderTarget;
  private readonly cube: THREE.Mesh;
  private readonly cam = new THREE.PerspectiveCamera(90, 1, 0.1, 10);
  /** next step of a running refresh, -1 = idle. 0..5 capture faces, then faces × mip levels */
  private step = -1;
  private readonly steps: number;

  constructor(noise: THREE.Texture, private readonly clouds: THREE.Texture | null, rich: boolean, shared: WorldUniforms, storm = false) {
    this.u = {
      uNoise: { value: noise }, uFogP: { value: FOG }, uTimeS: shared.uTime, uWindS: shared.uWind,
      uZenith: { value: new THREE.Color() }, uSunRad: { value: new THREE.Color() }, uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
      uGroundRad: { value: new THREE.Color() }, uDiscDir: { value: this.discDir },
      uCover: { value: 0.2 }, uStars: { value: 0 }, uFloodEnv: { value: 0 }, uNightK: { value: 0 }, uClouds: { value: clouds }, uSunAz: { value: 0 },
    };
    const defs: Record<string, string> = rich ? { RICH: '' } : {};
    if (storm) defs.STORM = ''; if (clouds) defs.PHOTO = '';
    this.mat = new THREE.ShaderMaterial({ name: 'flash-sky', vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.u, defines: defs, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth });
    this.mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 2), this.mat);
    this.mesh.name = 'sky'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1000; // after all opaque geometry: only visible pixels are shaded
    this.mesh.matrixAutoUpdate = false;

    this.envMat = new THREE.ShaderMaterial({ name: 'flash-sky-env', vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.u, defines: { ENV: '', ...(storm ? { STORM: '' } : {}), ...(clouds ? { PHOTO: '' } : {}) }, side: THREE.BackSide, depthWrite: false, depthTest: false });
    this.filterMat = new THREE.ShaderMaterial({
      name: 'flash-env-filter', vertexShader: SKY_VERT, fragmentShader: FILTER_FRAG, defines: { SAMPLES: 40, SRC: ENV_SIZE },
      uniforms: { uSrc: { value: null }, uRough: { value: 0 } }, side: THREE.BackSide, depthWrite: false, depthTest: false,
    });
    const opt: THREE.RenderTargetOptions = { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace };
    this.src = new THREE.WebGLCubeRenderTarget(ENV_SIZE, { ...opt, generateMipmaps: true });
    this.env = new THREE.WebGLCubeRenderTarget(ENV_SIZE, { ...opt, generateMipmaps: false });
    for (let l = 0; l < ENV_LODS; l++) this.env.texture.mipmaps.push({ width: ENV_SIZE >> l, height: ENV_SIZE >> l } as never);
    this.env.texture.name = 'flash-env';
    // tells three that this cube is already prefiltered
    (this.env.texture as THREE.Texture & { isPMREMTexture: boolean }).isPMREMTexture = true;
    this.filterMat.uniforms.uSrc.value = this.src.texture;
    this.steps = 6 + 6 * ENV_LODS;
    this.cube = new THREE.Mesh(this.mesh.geometry, this.envMat);
    this.cube.frustumCulled = false;
  }

  set(s: SkyState): void {
    const u = this.u;
    (u.uZenith.value as THREE.Color).copy(s.zenith); (u.uSunRad.value as THREE.Color).copy(s.sunRad);
    (u.uCloudLit.value as THREE.Color).copy(s.cloudLit); (u.uCloudShade.value as THREE.Color).copy(s.cloudShade); (u.uGroundRad.value as THREE.Color).copy(s.ground);
    u.uSunAz.value = Math.atan2(this.discDir.x, -this.discDir.z); u.uCover.value = s.cover; u.uStars.value = s.stars; u.uFloodEnv.value = s.flood; u.uNightK.value = s.night;
  }

  get busy(): boolean { return this.step >= 0; }
  /** start rebuilding the environment; work is spread over the following frames */
  requestEnv(restart = false): void { if (restart || this.step < 0) this.step = 0; }
  /** do `count` small draws of the running refresh (36 in total) */
  advanceEnv(renderer: THREE.WebGLRenderer, count: number): void {
    if (this.step < 0) return;
    const rt = renderer.getRenderTarget(), shadow = renderer.shadowMap.autoUpdate, tm = renderer.toneMapping;
    renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping;
    for (let q = 0; q < count && this.step >= 0; q++) {
      const k = this.step, face = k % 6, d = FACE_DIR[face], up = FACE_UP[face];
      this.cam.up.set(up[0], up[1], up[2]); this.cam.lookAt(d[0], d[1], d[2]); this.cam.updateMatrixWorld(true);
      if (k < 6) {
        this.cube.material = this.envMat;
        (this.src.texture as THREE.Texture & { mipmapsAutoUpdate: boolean }).mipmapsAutoUpdate = face === 5; // mip chain once, after the last face
        renderer.setRenderTarget(this.src, face);
      } else {
        const lod = Math.floor(k / 6) - 1, size = ENV_SIZE >> lod, x = lod / this.envMaxLod;
        this.cube.material = this.filterMat;
        this.filterMat.uniforms.uRough.value = 1 - Math.sqrt(1 - x);
        this.env.viewport.set(0, 0, size, size); this.env.scissor.set(0, 0, size, size);
        renderer.setRenderTarget(this.env, face, lod);
      }
      renderer.render(this.cube, this.cam);
      this.step = k + 1 < this.steps ? k + 1 : -1;
    }
    renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = shadow; renderer.toneMapping = tm;
  }

  dispose(): void {
    this.clouds?.dispose(); this.mesh.geometry.dispose(); this.mat.dispose(); this.envMat.dispose(); this.filterMat.dispose(); this.src.dispose(); this.env.dispose();
  }
}
