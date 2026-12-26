import * as THREE from 'three';
import { rgb } from './geo';
import type { Stage } from './stage';

/** facade styles understood by the shader */
export const enum Fac { Flats = 0, Office = 1, Glass = 2, Dark = 3, /** shop windows at street level */ Shop = 4 }

/**
 * The whole city in one instanced draw call. The fragment shader builds the facade: window grid, brick / concrete / metal / stone
 * with relief, reveals and dirt, and behind every lit pane a room. Rooms are interior mapping: the view ray is followed into a box
 * behind the glass until it meets a wall, so they have depth without a single extra triangle.
 */
export class Towers {
  private a: number[] = []; private b: number[] = []; private c: number[] = []; private e: number[] = [];
  get count() { return this.a.length / 4; }
  /** edge: 0 none, 1 corner lines + crown, 2 crown + rings, 3 crown only */
  box(x: number, y0: number, z: number, yaw: number, w: number, h: number, d: number, style: Fac, wall: string, accent: string, seed: number, edge = 0) {
    const p = rgb(wall), q = rgb(accent);
    this.a.push(x, y0, z, yaw); this.b.push(w, h, d, seed); this.c.push(p[0] / 255, p[1] / 255, p[2] / 255, style); this.e.push(q[0] / 255, q[1] / 255, q[2] / 255, edge);
  }
  build(st: Stage): THREE.Mesh | null {
    if (!this.a.length) return null;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), g = new THREE.InstancedBufferGeometry();
    // drop the bottom face (6 indices per side, order +x -x +y -y +z -z)
    const ix = Array.from(box.index!.array as Uint16Array); ix.splice(18, 6); g.setIndex(ix);
    g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal); g.setAttribute('uv', box.attributes.uv);
    g.setAttribute('aA', new THREE.InstancedBufferAttribute(new Float32Array(this.a), 4)); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(this.b), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(this.c), 4)); g.setAttribute('aE', new THREE.InstancedBufferAttribute(new Float32Array(this.e), 4));
    g.instanceCount = this.count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const pbr = st.spec.pbr, m = st.mats.own(pbr ? new THREE.MeshStandardMaterial({ roughness: 0.5 }) : new THREE.MeshLambertMaterial()), u = st.mats.u;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uTime: u.uTime, uWet: u.uWet, uSurf: u.uSurf, uAirMap: u.uAirMap, uAirRect: u.uAirRect }); if (pbr) s.defines = { ...s.defines, FACADE: '' };
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aA, aB, aC, aE; varying vec4 vF; varying vec4 vC2, vE2; varying vec2 vDim; varying vec3 vRay, vTanW; varying vec4 vWpos; mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rotY(aA.w) * normal;')
        .replace('#include <begin_vertex>', /* glsl */ `vec3 lp = position * aB.xyz; vec3 transformed = rotY(aA.w) * lp + aA.xyz;
          bool sideX = abs(normal.x) > 0.5; float wid = sideX ? aB.z : aB.x;
          vF = vec4(((sideX ? position.z : position.x) + 0.5) * wid, lp.y, abs(normal.y) > 0.5 ? -1.0 : aB.w + normal.x * 0.13 + normal.z * 0.37 + 0.6, aB.w); vDim = vec2(wid, aB.y); vC2 = aC; vE2 = aE;
          vec3 ry = lp - transpose(rotY(aA.w)) * (cameraPosition - aA.xyz); vRay = vec3(sideX ? ry.z : ry.x, ry.y, -dot(ry, normal));       // facade space: along, up, into the building
          vTanW = rotY(aA.w) * (sideX ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)); vWpos = vec4(transformed + objectNormal * 5.0, lp.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
        varying vec4 vF; varying vec4 vC2, vE2; varying vec2 vDim; varying vec3 vRay, vTanW; varying vec4 vWpos; uniform float uTime, uWet;
        float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float win(float x, float a, float b, float w){ w = max(w, 1e-3); return clamp((x - a) / w + 0.5, 0.0, 1.0) * clamp((b - x) / w + 0.5, 0.0, 1.0); }
        float fall(float a, float b, float x){ return 1.0 - smoothstep(a, b, x); }
        #ifdef FACADE
        uniform highp sampler2DArray uSurf; uniform sampler2D uAirMap; uniform vec4 uAirRect;
        /** shelves full of things: colour of one pixel, p in metres */
        vec3 shelf(vec2 p, float seed){
          float row = floor(p.y / 0.46), y = fract(p.y / 0.46); vec2 c = vec2(floor(p.x / 0.17), row); float h = h21(c + seed * 7.0), hh = 0.35 + 0.5 * h21(c.yx + seed);
          vec3 col = 0.10 + 0.75 * pow(vec3(h, h21(c + 3.7 + seed), h21(c + 8.3 + seed)), vec3(1.7)); col = mix(vec3(dot(col, vec3(0.33))) * vec3(1.05, 1.0, 0.9), col, 0.42); if (h21(c * 1.3 + seed) < 0.16) hh = 0.0;      // sold out
          return y < 0.09 ? vec3(0.30, 0.26, 0.22) : y - 0.09 < hh ? col * (0.45 + 0.35 * step(0.12, fract(p.x / 0.17))) : vec3(0.10, 0.085, 0.07);
        }
        /** p = where the ray enters the room (m), rd = its direction (z into the building), S = room size. Returns light toward the eye */
        vec3 room(vec2 p, vec3 rd, vec3 S, float seed, float shop, vec3 tone){
          rd.z = max(rd.z, 0.04); vec3 far = vec3(rd.x > 0.0 ? S.x : 0.0, rd.y > 0.0 ? S.y : 0.0, S.z), o = vec3(p, 0.0), t3 = (far - o) / (rd + vec3(equal(rd, vec3(0.0))) * 1e-4);
          float t = min(t3.x, min(t3.y, t3.z)), h1 = h21(vec2(seed, 1.7)), h2 = h21(vec2(seed, 5.1)); vec3 q = o + rd * t, alb;
          vec3 paint = mix(vec3(0.62, 0.55, 0.46), h1 < 0.3 ? vec3(0.36, 0.46, 0.50) : h1 < 0.6 ? vec3(0.60, 0.42, 0.30) : vec3(0.70, 0.68, 0.62), 0.7);
          if (t == t3.y) alb = rd.y > 0.0 ? vec3(0.78) + 5.0 * vec3(win(fract(q.x / 1.6), 0.38, 0.62, 0.02) * win(fract(q.z / 1.9), 0.2, 0.8, 0.02)) : mix(vec3(0.20, 0.13, 0.08), vec3(0.34, 0.33, 0.31), shop) * (0.8 + 0.2 * step(0.06, fract(q.x * 2.0)));
          else {
            vec2 w = t == t3.z ? q.xy : vec2(q.z, q.y); float side = t == t3.z ? 1.0 : 0.72;
            if (shop > 0.5 && h2 < 0.42) alb = (q.y < 2.35 ? shelf(w + h1 * 3.0, floor(seed * 13.0)) : paint) * side;
            else if (shop > 0.5) { // a bar or kitchen: dark panelling, bottles above a counter, a lit menu
              alb = vec3(0.17, 0.105, 0.065) * (0.4 + 0.9 * h1) * (0.75 + 0.25 * step(0.07, fract(w.x * 2.3))) * side;
              if (w.y < 1.05) alb = vec3(0.16, 0.10, 0.07) * (0.8 + 0.4 * step(0.98, w.y / 1.05));
              else if (w.y > 1.35 && w.y < 1.75) alb = shelf(vec2(w.x * 1.6, w.y - 1.35), floor(seed * 7.0)) * vec3(1.0, 0.8, 0.5);
              else if (w.y > 2.05 && w.y < 2.5 && t == t3.z) alb = vec3(1.5, 1.15, 0.7) * (0.35 + 0.65 * step(0.35, h21(floor(w * vec2(7.0, 6.0)) + seed)));
            }
            else {
              alb = paint * side;
              vec2 pic = abs(w - vec2(S.x * (0.3 + 0.4 * h2), 1.55)); if (t == t3.z && max(pic.x * 0.8, pic.y) < 0.32) alb = vec3(h2, 0.4, 1.0 - h1) * 0.5;       // a picture
              if (t == t3.z && abs(w.x - S.x * (0.75 - 0.5 * h2)) < 0.42 && w.y < 2.05) alb = vec3(0.17, 0.10, 0.06);                               // a door
              if (w.y < 0.85 && fract(w.x * 0.31 + h1) < 0.55) alb = vec3(0.13, 0.10, 0.09) + 0.1 * h2;                                              // something to sit on
            }
          }
          vec3 L = vec3(S.x * 0.5, S.y - 0.15, S.z * 0.42) - q; float light = 0.16 + 1.25 / (0.75 + dot(L, L) * mix(0.42, 0.20, shop)); tone = shop > 0.5 ? (h2 < 0.2 ? vec3(0.86, 0.95, 1.0) : h2 < 0.42 ? vec3(1.0, 0.84, 0.60) : vec3(1.0, 0.60, 0.28)) : tone;
          // somebody standing in there
          float zp = mix(1.7, 0.9 + 1.4 * h2, shop), k = zp / rd.z; if (k < t && fract(seed * 5.3) < mix(0.22, 0.6, shop)) { vec2 b = (o + rd * k).xy - vec2(S.x * (0.2 + 0.6 * h1), 0.0);
            float head = length(b - vec2(0.0, 1.62)) - 0.12, body = max(abs(b.x) - (b.y > 0.85 ? 0.23 - 0.10 * smoothstep(1.2, 1.5, b.y) : 0.17), b.y - 1.46); if (min(head, body) < 0.0) { alb = b.y > 1.47 ? vec3(0.32, 0.2, 0.14) : b.y > 0.85 ? vec3(0.1 + 0.4 * h2, 0.1 + 0.25 * h1, 0.2) : vec3(0.05); light *= 0.6; } }
          // pendant lamps in a row
          if (shop > 0.5 && h2 >= 0.42) { float kz = 2.1 / rd.z; if (kz < t) { vec2 b = (o + rd * kz).xy; b.x = (fract(b.x / 1.3) - 0.5) * 1.3; float dd = length(b - vec2(0.0, 2.15)); if (dd < 0.13) return tone * 3.2; light += 0.05 / (0.05 + dd * dd); if (abs(b.x) < 0.012 && b.y > 2.2) return vec3(0.01); } }
          return alb * light * tone;
        }
        #endif`)
        .replace('#include <map_fragment>', /* glsl */ `
        vec3 wallC = vC2.rgb * vC2.rgb; diffuseColor.rgb = wallC; vec3 facE = vec3(0.0); float gls = 0.0, facRgh = 0.85; vec2 facN = vec2(0.0);
        vec2 wm = fwidth(vF.xy);
        if (vF.z > 0.0) {
          float st = vC2.a; vec2 cs = st > 3.5 ? vec2(5.4, vDim.y) : st < 0.5 ? vec2(2.9, 3.2) : st < 1.5 ? vec2(1.7, 3.6) : st < 2.5 ? vec2(1.5, 3.8) : vec2(3.6, 3.3);
          float nx = st > 3.5 ? max(2.0, floor(vDim.x / cs.x + 0.5)) : max(1.0, floor(vDim.x / cs.x)); cs.x = max(vDim.x, 0.5) / nx;
          vec2 q = vF.xy / cs, id = floor(q), f = fract(q), w = wm / cs;
          vec4 bx = st > 3.5 ? vec4(0.03, 0.97, 0.03, 0.97) : st < 0.5 ? vec4(0.22, 0.78, 0.30, 0.78) : st < 1.5 ? vec4(0.04, 0.96, 0.26, 0.82) : st < 2.5 ? vec4(0.03, 0.97, 0.05, 0.95) : vec4(0.3, 0.7, 0.3, 0.75);
          float mk = win(f.x, bx.x, bx.y, w.x) * win(f.y, bx.z, bx.w, w.y), avg = (bx.y - bx.x) * (bx.w - bx.z), far = smoothstep(0.45, 1.3, max(w.x, w.y));
          float seed = floor(vF.z * 911.7), r1 = h21(id + seed), r2 = h21(id * 1.7 + seed + 9.1), fl = h21(vec2(id.y, seed)), bay = h21(floor(id / vec2(4.0, 3.0)) + seed * 1.3);
          float dens = st > 3.5 ? 1.0 : st < 0.5 ? 0.24 : st < 1.5 ? 0.08 + 0.55 * step(0.70, fl) : st < 2.5 ? 0.08 + 0.42 * step(0.72, bay) : 0.07;
          float lit = step(r1, dens) * (st > 3.5 ? 0.9 : 0.16 + 0.84 * r2 * r2);      // most lit rooms glow, a few shine
          // distant facades: average the grid but keep blocks of light so towers still sparkle
          float litF = dens * 0.72 * (0.45 + 1.1 * bay);
          vec3 tone = r2 < 0.55 ? vec3(1.0, 0.62, 0.30) : r2 < 0.82 ? vec3(1.0, 0.86, 0.66) : vec3(0.62, 0.82, 1.0);
          vec3 toneF = mix(vec3(1.0, 0.70, 0.40), vec3(0.75, 0.86, 1.0), st < 0.5 ? 0.12 : 0.55);
          if (st > 0.5 && st < 1.5) tone = mix(vec3(1.0, 0.9, 0.74), vec3(0.7, 0.86, 1.0), step(0.5, fract(seed * 0.37)));
          // curtains, people, ceiling lights: brighter toward the top of the pane
          float inn = 0.55 + 0.6 * smoothstep(0.2, 0.9, f.y); if (st < 0.5) inn *= 0.72 + 0.28 * step(0.5, fract(f.x * 2.0 + r2));
          // close up the panes get frames, half-drawn blinds and furniture shapes instead of flat light
          float nr = 1.0 - smoothstep(0.03, 0.16, max(w.x, w.y)); vec3 inside = vec3(0.0); float deep = 0.0;
          #ifdef FACADE
          deep = 1.0 - smoothstep(0.05, 0.22, max(w.x, w.y));
          if (deep > 0.0 && mk > 0.01 && lit > 0.0) {
            // offices are wide: several panes look into one room
            float span = st > 3.5 ? 1.0 : st < 0.5 ? 1.0 : 3.0, cx = floor(id.x / span), rs = h21(vec2(cx, id.y) + seed * 0.7);
            vec3 S = vec3(cs.x * span, cs.y, st > 3.5 ? 6.5 : st < 0.5 ? 3.8 : 6.0);
            inside = room(vec2(q.x - cx * span, f.y) * cs, vRay, S, rs * 97.0 + 1.0, step(3.5, st), tone) * (st > 3.5 ? 1.1 : 0.95);
            float bl = st > 3.5 ? 0.0 : step(1.0 - r1 * 1.5 * step(0.45, r2), (f.y - bx.z) / (bx.w - bx.z));      // half-drawn blinds
            inside = mix(inside, tone * 0.34 * (0.7 + 0.3 * step(0.4, fract(f.y * cs.y * 14.0))), bl);
            // frames and mullions
            float mu = st > 3.5 ? step(0.018, abs(f.x - 0.38)) * step(0.018, abs(f.x - 0.62)) * step(0.02, abs(f.y - 0.78)) : st < 0.5 ? step(0.022, abs(f.x - 0.5)) : 1.0; inside *= mix(0.06, 1.0, mu);
          }
          #endif
          if (nr > 0.0) {
            vec2 g2 = vec2((f.x - bx.x) / (bx.y - bx.x), (f.y - bx.z) / (bx.w - bx.z)); float blind = step(1.0 - r1 * 1.6 * step(0.35, r2), g2.y);
            float slat = 0.55 + 0.3 * step(0.5, fract(g2.y * 22.0)), fur = step(g2.y, 0.16 + 0.42 * h21(vec2(floor(g2.x * 5.0), r2 * 57.0))), lamp = 1.0 - smoothstep(0.0, 0.3, length((g2 - vec2(0.25 + 0.5 * r2, 0.82)) * vec2(1.0, 1.5)));
            float d = mix((0.42 + 0.9 * lamp) * mix(1.0, 0.28, fur), slat * 0.75, blind) * (0.3 + 0.7 * step(0.025, abs(g2.x - 0.5)));
            inn *= mix(1.0, d, nr);
          }
          float gy = 1.0 - 0.35 * smoothstep(0.0, 140.0, vF.y);
          facE = mix(tone * lit * mk * inn * 1.1, toneF * litF * avg * 0.9, far) * gy;
          facE = mix(facE, inside * lit * mk * gy * 1.9, deep * (1.0 - far));
          gls = mix(mk, avg, far); vec3 wc = wallC * (0.8 + 0.2 * step(0.06, f.y));
          #ifdef FACADE
          {
            float lay = st < 0.5 ? (fract(seed * 0.317) < 0.55 ? 0.0 : 1.0) : st < 1.5 ? (fract(seed * 0.71) < 0.5 ? 3.0 : 1.0) : st < 2.5 ? 2.0 : 1.0; vec4 sf = texture(uSurf, vec3(vF.xy * 0.5, lay));
            if (lay < 0.5) wc = mix(wc, vec3(0.115, 0.052, 0.035) * (0.6 + 0.8 * fract(seed * 0.93)), 0.72);
            // how deep the wall is cut: shade under the lintel and along the jambs, dirt washed down below every sill
            vec2 dm = max(vec2(bx.x, bx.z) - f, f - vec2(bx.y, bx.w)) * cs; float edge = max(dm.x, dm.y);        // metres outside (+) or inside (-) the opening
            float relief = 1.0 - far; gls *= mix(1.0, smoothstep(0.0, 0.05, -edge + wm.x), relief);
            float under = (bx.z - f.y) * cs.y, sill = win(under, 0.0, 0.10, w.y * cs.y) * step(bx.x - 0.03, f.x) * step(f.x, bx.y + 0.03);
            float streak = smoothstep(1.3, 0.0, under) * step(0.0, under) * step(bx.x, f.x) * step(f.x, bx.y) * sf.b;
            wc *= sf.b * 2.0 * (1.0 - 0.45 * streak * relief) * (1.0 + 0.55 * sill * relief) * (1.0 - 0.40 * relief * smoothstep(0.35, 0.0, edge) * step(0.0, edge)) * (1.0 - 0.25 * uWet);
            facRgh = clamp(0.84 * sf.a * 2.0, 0.2, 1.0) * (1.0 - 0.4 * uWet);
            facN = (sf.rg * 2.0 - 1.0) * (1.0 - gls) * relief + vec2(0.0, -0.45) * sill * relief;
            // no pane sits perfectly true: each one catches another piece of the street
            facN += (vec2(r1, r2) - 0.5) * vec2(0.05, 0.035) * gls * relief;
            // lamps and signs light the lower storeys (their map seen from above, read in front of the wall)
            vec3 sl = textureLod(uAirMap, (vWpos.xz - uAirRect.xy) * uAirRect.zw, 2.7).rgb;
            float hs = vWpos.w; vec3 stL = sl * exp(-max(hs - 7.0, 0.0) * 0.12) * (0.75 + 0.25 * smoothstep(0.0, 4.0, hs)) * (1.0 + (hs < 9.0 ? 1.3 : -1.3) * facN.y + facN.x * 0.6);
            facE += wc * stL * 9.0 * (1.0 - gls);
          }
          #endif
          diffuseColor.rgb = mix(wc, vec3(0.010, 0.013, 0.018), gls);
          // LED edges and crown
          float e = vE2.a; if (e > 0.0) {
            float ex = min(vF.x, vDim.x - vF.x), wx = wm.x, top = vDim.y - vF.y, fy = fract(vF.y / 12.0), k = e < 1.5 ? fall(0.1, 0.26 + wx, ex) * min(1.0, 0.36 / max(wx, 0.36)) : 0.0;
            float cr = smoothstep(0.0, 0.2, top) * fall(1.2, 1.5, top); if (e > 1.5 && e < 2.5) cr = max(cr, smoothstep(0.5, 0.55, fy) * fall(0.57, 0.62, fy) * 0.7);
            float run = 0.45 + 0.55 * smoothstep(0.35, 1.0, sin(vF.y * 0.045 - uTime * 0.8 + seed) * 0.5 + 0.5);
            facE += vE2.rgb * vE2.rgb * (k * run * 0.8 + cr * 0.75);
          }
          if (vF.y < 0.6) facE *= 0.0;
        } else { diffuseColor.rgb = wallC * 0.5; }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = facE;');
      if (pbr) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(facRgh, 0.10, gls);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(vTanW * facN.x + vec3(0.0, facN.y, 0.0), 0.0)).xyz);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;');
    };
    m.customProgramCacheKey = () => 'scn-tower' + (pbr ? 'P' : 'L');
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = 'towers'; st.adopt(o); box.dispose();
    return o;
  }
}
