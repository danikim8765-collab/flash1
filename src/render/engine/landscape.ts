/** Terrain tiles, the sea, and the far horizon (mountains, headlands, dunes, distant skyline). Geometry only + their shaders. */
import * as THREE from 'three';
import { Rng, clamp, clamp01, fbm2, lerp, noise2, smoothstep } from '../../core/math';
import { CAPE } from '../../track/cape';
import type { ThemeId } from '../../track/circuits';
import type { Track } from '../../track/track';

export interface TerrainTile {
  geometry: THREE.BufferGeometry;
  heightAt?: (x: number, z: number) => number | undefined;
}

/** Regular grid over track.terrain, cut into tiles; coarse where the lap is far away; sunk under the road ribbon. */
export function buildTerrain(track: Track, near: number, far: number): TerrainTile[] {
  const t = track.terrain, W = (t.w - 1) * t.cell, H = (t.h - 1) * t.cell, tile = 288;
  const nx = Math.max(1, Math.round(W / tile)), nz = Math.max(1, Math.round(H / tile)), tw = W / nx, th = H / nz, cape = track.def.terrain.cape;
  // distance to the lap and its barrier, on the terrain's own lattice
  const dist = new Float32Array(t.w * t.h), rim = new Float32Array(t.w * t.h), snug = track.deck ? new Float32Array(t.w * t.h) : null;
  for (let z = 0; z < t.h; z++) for (let x = 0; x < t.w; x++) {
    const p = track.project(t.x0 + x * t.cell, t.z0 + z * t.cell), k = z * t.w + x;
    const ad = Math.hypot(p.x - (track.x[p.i]), p.z - track.z[p.i]);
    const wall = p.d > 0 ? track.wallL[p.i] : track.wallR[p.i];
    dist[k] = Math.max(Math.abs(p.d), ad - 3); rim[k] = dist[k] - wall; if (snug) snug[k] = track.snug(p.i);
  }
  const bil = (a: Float32Array, x: number, z: number) => {
    const fx = clamp((x - t.x0) / t.cell, 0, t.w - 1.001), fz = clamp((z - t.z0) / t.cell, 0, t.h - 1.001), ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, w = fz - iz, k = iz * t.w + ix;
    return lerp(lerp(a[k], a[k + 1], u), lerp(a[k + t.w], a[k + t.w + 1], u), w);
  };
  const out: TerrainTile[] = [];
  for (let tz = 0; tz < nz; tz++) for (let tx = 0; tx < nx; tx++) {
    const x0 = t.x0 + tx * tw, z0 = t.z0 + tz * th;
    let mind = 1e9;
    for (let q = 0; q <= 8; q++) for (let r = 0; r <= 8; r++) mind = Math.min(mind, bil(dist, x0 + (tw * q) / 8, z0 + (th * r) / 8));
    const cell = mind < 130 ? near : far, cx = Math.max(2, Math.round(tw / cell)), cz = Math.max(2, Math.round(th / cell));
    // one extra ring folded down as a skirt hides T-junctions between tiles of different density
    const w = cx + 3, h = cz + 3, pos = new Float32Array(w * h * 3), nor = new Int8Array(w * h * 4), ad = new Float32Array(w * h), idx: number[] = [], sunk = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, gi = clamp(i - 1, 0, cx), gj = clamp(j - 1, 0, cz), skirt = i === 0 || j === 0 || i === w - 1 || j === h - 1;
      const x = x0 + (gi / cx) * tw, z = z0 + (gj / cz) * th, r = bil(rim, x, z);
      let y = track.groundHeight(x, z);
      // duck under the ribbon: fully near the barrier, not at all beyond its outer row
      const deep = snug ? track.patchDepth(x, z) : -1, duck = 1.6 * (1 - smoothstep(6, 19, r)) + 1.2 * (1 - smoothstep(-6, 4, r));
      y -= snug ? duck * (1 - bil(snug, x, z)) + 0.4 * smoothstep(0, 10, deep) : duck;
      // round the crossing lies a finer piece of land
      sunk[k] = r < -14 || deep > 10 || (cape && y < CAPE.sea - 2.2) ? 1 : 0; // … and nobody sees the bottom of the sea
      if (skirt) y -= 3;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      ad[k] = Math.max(0, r);
      const e = Math.max(near, 10), gx = track.groundHeight(x + e, z) - track.groundHeight(x - e, z), gz = track.groundHeight(x, z + e) - track.groundHeight(x, z - e), l = 1 / Math.hypot(gx / (2 * e), 1, gz / (2 * e));
      nor[k * 4] = Math.round((-gx / (2 * e)) * l * 127); nor[k * 4 + 1] = Math.round(l * 127); nor[k * 4 + 2] = Math.round((-gz / (2 * e)) * l * 127);
    }
    for (let j = 0; j + 1 < h; j++) for (let i = 0; i + 1 < w; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      if (sunk[a] && sunk[b] && sunk[c] && sunk[d]) continue; // under the road
      if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('aDist', new THREE.BufferAttribute(ad, 1));
    g.setIndex(idx); g.computeBoundingSphere();
    const piece: TerrainTile = { geometry: g };
    // The distant hills use much larger triangles than the source grid. Interpolate
    // the very triangle drawn above, excluding skirts, to anchor trees to those hills.
    if (track.def.theme === 'paulista') piece.heightAt = (x, z) => {
      if (x < x0 || z < z0 || x > x0 + tw || z > z0 + th) return;
      const u = (x - x0) * cx / tw, v = (z - z0) * cz / th;
      const i = Math.min(cx - 1, Math.floor(u)), j = Math.min(cz - 1, Math.floor(v));
      const a = (j + 1) * w + i + 1, b = a + 1, c = a + w, d = c + 1;
      const y = (k: number) => pos[k * 3 + 1], dx = u - i, dz = v - j;
      const plane = y(a) + dx * (y(b) - y(a)) + dz * (y(c) - y(a));
      const opposite = (i + j) & 1 ? Math.max(0, dx + dz - 1) : Math.min(dx, dz);
      return plane + opposite * (y(d) - y(c) - y(b) + y(a));
    };
    out.push(piece);
  }
  if (track.crossingLand) out.push({ geometry: crossing(track, track.crossingLand) });
  return out;
}
/** the land round the place where the lap runs over itself, in the mesh it was measured in: banks and cuttings right up to the barriers */
function crossing(track: Track, p: { x0: number; z0: number; cell: number; w: number; h: number }): THREE.BufferGeometry {
  const w = p.w, h = p.h, n = w * h, pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), ad = new Float32Array(n), idx: number[] = [], q = { ...track.at(0, 0) };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, x = p.x0 + i * p.cell, z = p.z0 + j * p.cell, e = 3; track.project(x, z, -1, q);
    const r = Math.hypot(x - track.x[q.i], z - track.z[q.i]) - (q.d > 0 ? track.wallL[q.i] : track.wallR[q.i]), away = 1 - track.snug(q.i), rim = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    pos[k * 3] = x; pos[k * 3 + 2] = z; ad[k] = Math.max(0, r);
    pos[k * 3 + 1] = track.groundHeight(x, z) - away * (1.6 * (1 - smoothstep(6, 19, r)) + 1.2 * (1 - smoothstep(-6, 4, r))) - (rim ? 2.5 : 0);
    const gx = track.groundHeight(x + e, z) - track.groundHeight(x - e, z), gz = track.groundHeight(x, z + e) - track.groundHeight(x, z - e), l = 1 / Math.hypot(gx / (2 * e), 1, gz / (2 * e));
    nor[k * 4] = Math.round((-gx / (2 * e)) * l * 127); nor[k * 4 + 1] = Math.round(l * 127); nor[k * 4 + 2] = Math.round((-gz / (2 * e)) * l * 127);
  }
  for (let j = 0; j + 1 < h; j++) for (let i = 0; i + 1 < w; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aDist', new THREE.BufferAttribute(ad, 1)); g.setIndex(idx); g.computeBoundingSphere();
  return g;
}

/** terrain heights as a texture: the sea reads its depth from it */
export function heightTexture(track: Track): THREE.DataTexture {
  const t = track.terrain, d = new Uint16Array(t.w * t.h);
  for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(clamp(t.height[i], -500, 500));
  const x = new THREE.DataTexture(d, t.w, t.h, THREE.RedFormat, THREE.HalfFloatType);
  x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearFilter; x.needsUpdate = true;
  return x;
}

export const SEA_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vWP;
void main() {
	vec4 wp = modelMatrix * vec4( position, 1.0 );
	vec4 mvPosition = viewMatrix * wp;
	gl_Position = projectionMatrix * mvPosition;
	gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99999 );
	vWP = wp.xyz;
	#include <fog_vertex>
}`;
export const SEA_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vWP;
uniform sampler2D uNoise, uHeight;
uniform samplerCube uEnv;
uniform vec3 uSunDir, uSunColor, uAmbSky, uDeep, uShallow;
uniform float uTime, uRain, uEnvMaxLod, uFarF, uLevel;
uniform vec4 uHeightMap;  // x0, z0, 1/width, 1/depth in metres
void main() {
	vec3 V = cameraPosition - vWP; float dist = length( V ); V /= dist;
	vec2 p = vWP.xz;
	float t = uTime;
	vec2 a = texture2D( uNoise, p * 0.0091 + vec2( 0.0021, 0.0034 ) * t ).rb - 0.5;
	vec2 b = texture2D( uNoise, p * 0.037 + vec2( -0.0084, 0.0061 ) * t ).rb - 0.5;
	vec2 c = texture2D( uNoise, p * 0.171 + vec2( 0.026, -0.019 ) * t ).rb - 0.5;
	float far = smoothstep( 100.0, 1600.0, dist );
	vec2 n = a * 0.22 + b * 0.26 + c * 0.24 * ( 1.0 - far );
	#ifdef CALM
		n *= 0.34;                                                // a canal between walls: ripples, no swell and no surf
	#endif
	n *= 0.75 + 0.6 * uRain;
	vec3 N = normalize( vec3( n.x, 1.0, n.y ) );
	float nv = max( dot( N, V ), 0.03 );
	float F = 0.02 + 0.98 * pow( 1.0 - nv, 5.0 );
	F = min( F, mix( 0.9, uFarF, far ) );                       // distant waves hide their mirror-like faces
	vec3 R = reflect( - V, N ); R.y = abs( R.y ) + 0.02 + far * 0.10;
	vec3 sky = textureLod( uEnv, normalize( R ), 0.6 + far * 1.4 ).rgb;
	vec2 hu = ( p - uHeightMap.xy ) * uHeightMap.zw;
	float inside = step( 0.0, hu.x ) * step( hu.x, 1.0 ) * step( 0.0, hu.y ) * step( hu.y, 1.0 );
	float depth = mix( 12.0, max( 0.0, uLevel - texture2D( uHeight, clamp( hu, 0.0, 1.0 ) ).r ), inside );
	vec3 light = uSunColor * RECIPROCAL_PI * 0.7 + uAmbSky;
	vec3 body = mix( uShallow, uDeep, smoothstep( 0.2, 5.5, depth ) ) * light;
	vec3 col = mix( body, sky, F );
	// glitter: many tiny facets that flash as they pass the mirror angle
	vec3 H = normalize( V + uSunDir + vec3( 0.0, 1e-4, 0.0 ) );
	vec2 g = texture2D( uNoise, p * 0.43 + vec2( 0.05, -0.034 ) * t ).ra - 0.5;
	vec3 Ng = normalize( vec3( n.x * 1.3 + g.x * 0.30, 1.0, n.y * 1.3 + g.y * 0.30 ) );
	float s = pow( max( dot( Ng, H ), 0.0 ), 420.0 ) * 26.0 + pow( max( dot( N, H ), 0.0 ), 60.0 ) * 0.7;
	col += uSunColor * s * 0.55;
	// surf at the shoreline
	float wash = 0.5 + 0.5 * sin( t * 0.55 + a.x * 14.0 + depth * 2.2 );
	float foam = ( 1.0 - smoothstep( 0.0, 1.1 + 0.7 * wash, depth ) ) * smoothstep( 0.40, 0.72, texture2D( uNoise, p * 0.09 + t * 0.004 ).g + 0.25 * wash );
	foam += smoothstep( 0.92 - 0.1 * uRain, 1.05, texture2D( uNoise, p * vec2( 0.017, 0.031 ) - t * 0.0016 ).g + b.x * 0.5 + c.y * 0.5 ) * 0.3 * ( 1.0 - far );
	#ifdef CALM
		foam = 0.0;
	#endif
	col = mix( col, vec3( 0.85 ) * light, clamp( foam, 0.0, 0.85 ) );
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`;

/** Rings of land around the circuit. Vertex colour = albedo; aFx: r lit windows, g haze layer. */
export function buildHorizon(track: Track, theme: ThemeId, rich: boolean): THREE.BufferGeometry {
  const b = track.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, R0 = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 460;
  const pos: number[] = [], col: number[] = [], fx: number[] = [], idx: number[] = [];
  const rng = new Rng(41);
  type Ring = { r0: number; r1: number; base: number; h: (a: number) => number; low: number[]; high: number[]; snow?: number; rows: number };
  const seg = rich ? 420 : 260;
  const fold = (a: number, f: number, seed: number) => 1 - Math.abs(noise2(Math.cos(a) * f + 9, Math.sin(a) * f + 5, seed));
  const ring = (g: Ring, mask: (a: number) => number = () => 1) => {
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, m = mask(a), peak = g.h(a) * m - (1 - m) * 40; // where there is no land it lies under the sea
      for (let j = 0; j <= g.rows; j++) {
        const t = j / g.rows, r = lerp(g.r0, g.r1, t), jag = j > 0 && j < g.rows ? noise2(i * 0.9, j * 7.3, 5) * 0.22 : 0;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = lerp(g.base, peak, clamp01(Math.pow(t, 1.35) + jag * t * (1 - t) * 2.4));
        pos.push(x, y, z);
        const sn = g.snow ? smoothstep(g.snow * 0.8, g.snow * 1.15, y + noise2(i * 0.7, j * 1.9, 8) * g.snow * 0.25) : 0;
        const k = clamp01(t + noise2(i * 0.5, j * 1.3, 3) * 0.3);
        for (let q = 0; q < 3; q++) col.push(lerp(lerp(g.low[q], g.high[q], k), 0.85, sn));
        fx.push(0, 0);
      }
    }
    const w = g.rows + 1;
    for (let i = 0; i < seg; i++) for (let j = 0; j < g.rows; j++) { const p = base + i * w + j; idx.push(p, p + w, p + 1, p + 1, p + w, p + w + 1); }
  };
  /** land from the terrain's rim out to the first ring */
  const apron = (y: number, c: number[], r1: number) => {
    const base = pos.length / 3, n = 96, rows = [R0 * 0.55, R0 * 1.1, r1];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; for (const r of rows) { pos.push(cx + Math.sin(a) * r, y - (r === rows[0] ? 14 : 0), cz + Math.cos(a) * r); col.push(c[0], c[1], c[2]); fx.push(0, 0); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const p = base + i * 3 + j; idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); }
  };
  /** carries the drawn land on from its own edge, at the height it has there, to the foot of the first ridge */
  const beyond = (y: number, c: number[], r1: number, mask: (a: number) => number) => {
    const base = pos.length / 3, n = 144, t = track.terrain, X = [t.x0 + 14, t.x0 + (t.w - 1) * t.cell - 14], Z = [t.z0 + 14, t.z0 + (t.h - 1) * t.cell - 14];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, u = Math.sin(a), v = Math.cos(a), e = Math.min(Math.abs(u) < 1e-6 ? 1e9 : ((u > 0 ? X[1] : X[0]) - cx) / u, Math.abs(v) < 1e-6 ? 1e9 : ((v > 0 ? Z[1] : Z[0]) - cz) / v), m = mask(a), g = track.groundHeight(cx + u * e, cz + v * e) - 3;
      for (const [r, h] of [[e, g], [Math.max(e + 160, 1420), m * y - (1 - m) * 40], [r1, m * y - (1 - m) * 40]]) { pos.push(cx + u * r, h, cz + v * r); col.push(c[0], c[1], c[2]); fx.push(0, 0); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const p = base + i * 3 + j; idx.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); }
  };
  if (track.survey) {
    // the real skyline: what stands highest at each bearing, ridge behind ridge
    const F = track.survey.far, m = 3 * F.n, B = F.rings.length;
    F.rings.forEach((g, q) => {
      const base = pos.length / 3, f = q / (B - 1), low = [lerp(0.040, 0.085, f), lerp(0.068, 0.115, f), lerp(0.030, 0.085, f)], high = [lerp(0.062, 0.105, f), lerp(0.098, 0.138, f), lerp(0.044, 0.105, f)];
      for (let i = 0; i <= m; i++) {
        const a = (i / m) * Math.PI * 2, u = (i / 3) % F.n, i0 = Math.floor(u), i1 = (i0 + 1) % F.n, t = smoothstep(0, 1, u - i0), h = lerp(g.h[i0], g.h[i1], t) + 14 + 5 * noise2(i * 0.9, q * 7, 3) + 3 * noise2(i * 2.3, q * 3, 4), r = lerp(g.r[i0], g.r[i1], t);
        for (const [dr, dy] of [[q ? -0.24 : -0.42, -150], [-0.13, -62], [-0.05, -20], [0, 0], [0.10, -46]]) { const R = r * (1 + dr), k = clamp01(1 + dy / 90 + noise2(i * 0.5, dr * 40 + q, 3) * 0.4); pos.push(cx + Math.sin(a) * R, h + dy + (dy ? 7 * noise2(i * 0.35, dr * 90, 8) : 0), cz + Math.cos(a) * R); for (let c = 0; c < 3; c++) col.push(lerp(low[c], high[c], k)); fx.push(0, 0); }
      }
      for (let i = 0; i < m; i++) for (let j = 0; j < 4; j++) { const p = base + i * 5 + j; idx.push(p, p + 1, p + 5, p + 1, p + 6, p + 5); }
    });
  } else if (theme === 'forest') {
    apron(12, [0.05, 0.075, 0.04], 2700);
    ring({ r0: 1900, r1: 2700, base: 0, rows: 5, low: [0.035, 0.062, 0.035], high: [0.05, 0.08, 0.045], h: (a) => 120 + 130 * fold(a, 3.2, 2) + 45 * fold(a, 9, 12) });
    ring({ r0: 2900, r1: 4300, base: 40, rows: 7, low: [0.055, 0.085, 0.055], high: [0.20, 0.20, 0.20], snow: 700, h: (a) => 300 + 330 * fold(a, 3.4, 5) ** 2 + 170 * fold(a, 9, 15) ** 2 + 70 * fold(a, 26, 16) });
    ring({ r0: 4800, r1: 7400, base: 100, rows: 8, low: [0.13, 0.14, 0.15], high: [0.26, 0.26, 0.28], snow: 900, h: (a) => 780 + 640 * fold(a, 2.6, 9) ** 2 + 420 * fold(a, 7.5, 21) ** 2 + 190 * fold(a, 21, 22) ** 1.5 + 60 * fold(a, 55, 23) });
  } else if (theme === 'river') {
    // soft ridges one behind the other, each a shade bluer
    apron(2, [0.10, 0.145, 0.055], 2300);
    ring({ r0: 1500, r1: 2300, base: 0, rows: 5, low: [0.075, 0.12, 0.05], high: [0.09, 0.135, 0.06], h: (a) => 60 + 120 * fold(a, 2.6, 3) + 34 * fold(a, 8, 12) });
    ring({ r0: 2700, r1: 3900, base: 10, rows: 6, low: [0.085, 0.13, 0.075], high: [0.11, 0.15, 0.10], h: (a) => 170 + 250 * fold(a, 3.1, 6) ** 1.6 + 60 * fold(a, 9, 14) });
    ring({ r0: 4600, r1: 6600, base: 60, rows: 6, low: [0.12, 0.16, 0.13], high: [0.16, 0.19, 0.17], h: (a) => 380 + 420 * fold(a, 2.8, 9) ** 1.8 + 110 * fold(a, 8, 22) });
  } else if (theme === 'coast') {
    // a cape: open water east, south and west; only behind the northern bay the land goes on, up to bare limestone mountains
    const land = (a: number) => smoothstep(0.66, 0.88, -Math.cos(a) + 0.05 * noise2(Math.sin(a) * 5, 3, 1)), far = (a: number) => smoothstep(0.50, 0.92, -Math.cos(a) + 0.06 * noise2(Math.sin(a) * 6, 7, 2));
    beyond(96, [0.12, 0.135, 0.06], 2400, land);
    ring({ r0: 1500, r1: 2700, base: -6, rows: 5, low: [0.115, 0.13, 0.055], high: [0.20, 0.185, 0.10], h: (a) => 190 + 150 * fold(a, 4.0, 4) + 130 * fbm2(a * 6, 3, 4) }, land);
    ring({ r0: 3200, r1: 5200, base: -6, rows: 8, low: [0.17, 0.18, 0.11], high: [0.50, 0.465, 0.41], h: (a) => 560 + 420 * fbm2(a * 4.2 + 3, 7, 5) + 230 * fold(a, 15, 17) + 120 * fbm2(a * 31, 5, 3) }, far);
    // what stands on the horizon: a sleeping volcano across the gulf, islands, a far cape; [azimuth, half width, height, distance, peak: 1 = a cone]
    for (const [az, w, h, r, cone] of [[1.36, 0.20, 640, 7600, 1], [1.02, 0.05, 120, 5600, 0], [0.42, 0.10, 210, 6900, 0], [0.12, 0.035, 80, 5200, 0], [-0.42, 0.13, 300, 7400, 0], [-0.95, 0.06, 150, 5900, 0], [-1.45, 0.12, 330, 7800, 0], [2.02, 0.16, 280, 6600, 0]] as const) {
      const p0 = pos.length / 3, n = rich ? 44 : 26;
      for (let i = 0; i <= n; i++) {
        const t = i / n, u = Math.abs(t - 0.5) * 2, a = az + (t - 0.5) * w * 2, crest = cone ? Math.min((1 - u) ** 1.7 * 1.12, 0.93 - 0.05 * Math.cos(t * 40)) : Math.sin(Math.PI * t) ** 0.7 * (0.55 + 0.6 * fold(t * 5 + az, 2.4, 3)) * (1 - 0.2 * fold(t * 17, 2, 8)), y = h * crest;
        for (const [q, dr] of [[-0.012, 0], [0.42, 240], [1, 520]] as const) { pos.push(cx + Math.sin(a) * (r + dr), Math.max(-4, y * q * (q === 0.42 ? 0.8 + 0.4 * fold(t * 9, 3, 6) : 1)), cz + Math.cos(a) * (r + dr)); col.push(lerp(0.13, 0.30, q), lerp(0.14, 0.27, q), lerp(0.08, 0.21, q)); fx.push(0, 0); }
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const p = p0 + i * 3 + j; idx.push(p, p + 3, p + 1, p + 1, p + 3, p + 4); }
    }
  } else if (theme === 'desert') {
    apron(6, [0.46, 0.29, 0.16], 2600);
    ring({ r0: 1800, r1: 2500, base: 0, rows: 4, low: [0.47, 0.30, 0.165], high: [0.52, 0.34, 0.19], h: (a) => 24 + 52 * fold(a, 5.5, 2) });
    ring({ r0: 2600, r1: 3500, base: 0, rows: 4, low: [0.44, 0.27, 0.15], high: [0.50, 0.32, 0.18], h: (a) => 48 + 95 * fold(a, 4.5, 6) });
    // table mountains: flat tops, steep faces
    ring({ r0: 5200, r1: 6000, base: 0, rows: 5, low: [0.33, 0.18, 0.11], high: [0.40, 0.22, 0.13], h: (a) => { const v = fbm2(Math.cos(a) * 5 + 3, Math.sin(a) * 5, 3, 4); return 60 + 380 * smoothstep(0.02, 0.10, v) + 190 * smoothstep(0.22, 0.27, v) + 22 * noise2(a * 40, 1, 2); } });
  } else {
    apron(1, [0.05, 0.05, 0.055], 5200);
    ring({ r0: 5200, r1: 7000, base: 0, rows: 3, low: [0.03, 0.032, 0.04], high: [0.03, 0.032, 0.045], h: (a) => 130 + 260 * fold(a, 3.1, 4) });
    // distant towers with lit windows
    const n = rich ? 620 : 380;
    for (let q = 0; q < n; q++) {
      const a = rng.next() * Math.PI * 2, r = 1650 + 2700 * rng.next(), centre = Math.max(0, 1 - Math.abs(((a - 2.3 + 9.42) % 6.283) - 3.14159) / 0.8), second = Math.max(0, 1 - Math.abs(((a - 5.0 + 9.42) % 6.283) - 3.14159) / 0.5);
      const tall = Math.max(centre, second * 0.8), h = 22 + 55 * rng.next() + tall * tall * 330 * rng.next() ** 1.6, w = 16 + 24 * rng.next() + tall * 14, dp = 16 + 18 * rng.next(), yaw = a + rng.range(-0.5, 0.5);
      const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r, c = Math.cos(yaw), s = Math.sin(yaw), shade = rng.range(0.02, 0.06), lit = rng.range(0.25, 1), p0 = pos.length / 3;
      const C = [[-w, -dp], [w, -dp], [w, dp], [-w, dp]];
      for (let f = 0; f < 4; f++) for (const [e, top] of [[f, 0], [(f + 1) % 4, 0], [(f + 1) % 4, 1], [f, 1]] as const) { pos.push(x + C[e][0] * c / 2 + C[e][1] * s / 2, top ? h : -2, z - C[e][0] * s / 2 + C[e][1] * c / 2); col.push(shade, shade, shade * 1.2); fx.push(lit, rng.next() < 0 ? 1 : (q % 97) / 97); }
      for (let f = 0; f < 4; f++) { const p = p0 + f * 4; idx.push(p, p + 2, p + 1, p, p + 3, p + 2); }
      const t0 = pos.length / 3; for (const e of C) { pos.push(x + e[0] * c / 2 + e[1] * s / 2, h, z - e[0] * s / 2 + e[1] * c / 2); col.push(shade, shade, shade); fx.push(0, 0); }
      idx.push(t0, t0 + 2, t0 + 1, t0, t0 + 3, t0 + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aFx', new THREE.Float32BufferAttribute(fx, 2));
  g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return g;
}

export const HORIZON_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 color; attribute vec2 aFx;
varying vec3 vCol, vN, vWP; varying vec2 vFx;
void main() {
	vec4 wp = vec4( position, 1.0 );
	vec4 mvPosition = viewMatrix * wp;
	gl_Position = projectionMatrix * mvPosition;
	gl_Position.z = min( gl_Position.z, gl_Position.w * 0.99999 );
	vCol = color; vN = normal; vWP = wp.xyz; vFx = aFx;
	#include <fog_vertex>
}`;
export const HORIZON_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vCol, vN, vWP; varying vec2 vFx;
uniform sampler2D uNoise;
uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround;
uniform float uNight, uFade, uTime;
void main() {
	vec3 N = normalize( vN );
	vec4 n1 = texture2D( uNoise, vec2( vWP.x + vWP.z * 0.7, vWP.y * 1.6 + vWP.z * 0.35 ) * 0.0016 );
	vec4 n2 = texture2D( uNoise, vec2( vWP.x - vWP.z * 0.6, vWP.y * 2.0 - vWP.x * 0.3 ) * 0.0071 );
	N = normalize( N + vec3( n1.r - 0.5, 0.0, n1.b - 0.5 ) * 0.9 + vec3( n2.r - 0.5, 0.0, n2.b - 0.5 ) * 0.5 );
	float snow = smoothstep( 0.42, 0.74, min( vCol.r, vCol.b ) );
	vec3 alb = vCol * mix( 0.62 + 0.5 * n1.g + 0.28 * n2.g, 0.94 + 0.16 * n2.g, snow * 0.8 );
	float key = 1.0 - 0.96 * uNight;
	float nl = max( dot( N, uSunDir ), 0.0 );
	nl = mix( nl, sqrt( nl ) * 1.15, snow );                 // snow scatters: caps catch the light early
	vec3 col = alb * ( uSunColor * key * nl * RECIPROCAL_PI + mix( uAmbGround, uAmbSky, N.y * 0.35 + 0.65 ) * ( 1.0 - 0.7 * uNight ) );
	if ( vFx.x > 0.0 ) {
		// windows: a stable random grid that averages out instead of sparkling at distance
		float u = abs( vN.x ) > abs( vN.z ) ? vWP.z : vWP.x;
		vec2 c = vec2( u / 4.2, vWP.y / 3.6 ), w = fwidth( c ), f = fract( c );
		vec2 id = floor( c ) + floor( vFx.y * 97.0 ) * 13.0;
		float h = fract( sin( dot( id, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
		float on = step( 1.0 - 0.46 * vFx.x, h );
		float win = step( 0.2, f.x ) * step( f.x, 0.8 ) * step( 0.25, f.y ) * step( f.y, 0.75 ) * on;
		win = mix( win, 0.3 * 0.46 * vFx.x, smoothstep( 0.35, 1.1, max( w.x, w.y ) ) );
		vec3 warm = mix( vec3( 1.0, 0.72, 0.38 ), vec3( 0.65, 0.82, 1.0 ), step( 0.72, fract( h * 17.0 ) ) );
		col += warm * win * ( 0.5 + 0.9 * fract( h * 5.0 ) ) * uNight;
	}
	else if ( uNight > 0.5 && vWP.y < 30.0 ) {
		vec2 g = vWP.xz / 92.0, gw = fwidth( g ) + 0.02;
		vec2 ln = ( 1.0 - smoothstep( vec2( 0.02 ), 0.06 + gw, abs( fract( g + ( n1.rb - 0.5 ) * 0.25 ) - 0.5 ) ) ) / ( 1.0 + gw * 9.0 );
		col += vec3( 1.0, 0.62, 0.28 ) * max( ln.x, ln.y ) * ( 0.25 + 1.2 * n2.g * n2.b ) * 0.45 + vec3( 0.022, 0.022, 0.028 );
	}
	gl_FragColor = vec4( col, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#ifdef USE_FOG
	{
		// the far rings get a gentler, distance-compressed version of the fog so silhouettes keep their layers
		vec3 r = vFogRay * uFade;
		vec3 hz = flashHaze( vFogRay );
		#ifdef TONE_MAPPING
			hz = linearToOutputTexel( vec4( toneMapping( hz ), 1.0 ) ).rgb;
		#endif
		gl_FragColor.rgb = mix( gl_FragColor.rgb, hz, clamp( flashFogAmount( r ), 0.0, 1.0 ) );
	}
	#endif
}`;
