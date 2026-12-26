import * as THREE from 'three';
import { rgb } from './geo';
import type { Stage } from './stage';

/** facade styles understood by the shader */
export const enum Fac { Flats = 0, Office = 1, Glass = 2, Dark = 3 }

/** The whole city in one instanced draw call: every box gets its window grid, lights and LED edges in the fragment shader. */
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
      s.uniforms.uTime = u.uTime;
      s.vertexShader = s.vertexShader.replace('#include <common>', /* glsl */ `#include <common>
        attribute vec4 aA, aB, aC, aE; varying vec4 vF; varying vec4 vC2, vE2; varying vec2 vDim; mat3 rotY(float a){ float c = cos(a), s = sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = rotY(aA.w) * normal;')
        .replace('#include <begin_vertex>', /* glsl */ `vec3 lp = position * aB.xyz; vec3 transformed = rotY(aA.w) * lp + aA.xyz;
          bool sideX = abs(normal.x) > 0.5; float wid = sideX ? aB.z : aB.x;
          vF = vec4(((sideX ? position.z : position.x) + 0.5) * wid, lp.y, abs(normal.y) > 0.5 ? -1.0 : aB.w + normal.x * 0.13 + normal.z * 0.37 + 0.6, aB.w); vDim = vec2(wid, aB.y); vC2 = aC; vE2 = aE;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
        varying vec4 vF; varying vec4 vC2, vE2; varying vec2 vDim; uniform float uTime;
        float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float win(float x, float a, float b, float w){ w = max(w, 1e-3); return clamp((x - a) / w + 0.5, 0.0, 1.0) * clamp((b - x) / w + 0.5, 0.0, 1.0); }
        float fall(float a, float b, float x){ return 1.0 - smoothstep(a, b, x); }`)
        .replace('#include <map_fragment>', /* glsl */ `
        vec3 wallC = vC2.rgb * vC2.rgb; diffuseColor.rgb = wallC; vec3 facE = vec3(0.0); float gls = 0.0;
        vec2 wm = fwidth(vF.xy);
        if (vF.z > 0.0) {
          float st = vC2.a; vec2 cs = st < 0.5 ? vec2(2.9, 3.2) : st < 1.5 ? vec2(1.7, 3.6) : st < 2.5 ? vec2(1.5, 3.8) : vec2(3.6, 3.3);
          float nx = max(1.0, floor(vDim.x / cs.x)); cs.x = max(vDim.x, 0.5) / nx;
          vec2 q = vF.xy / cs, id = floor(q), f = fract(q), w = wm / cs;
          vec4 bx = st < 0.5 ? vec4(0.17, 0.83, 0.28, 0.80) : st < 1.5 ? vec4(0.04, 0.96, 0.26, 0.82) : st < 2.5 ? vec4(0.03, 0.97, 0.05, 0.95) : vec4(0.3, 0.7, 0.3, 0.75);
          float mk = win(f.x, bx.x, bx.y, w.x) * win(f.y, bx.z, bx.w, w.y), avg = (bx.y - bx.x) * (bx.w - bx.z), far = smoothstep(0.45, 1.3, max(w.x, w.y));
          float seed = floor(vF.z * 911.7), r1 = h21(id + seed), r2 = h21(id * 1.7 + seed + 9.1), fl = h21(vec2(id.y, seed)), bay = h21(floor(id / vec2(4.0, 3.0)) + seed * 1.3);
          float dens = st < 0.5 ? 0.42 : st < 1.5 ? 0.14 + 0.72 * step(0.5, fl) : st < 2.5 ? 0.16 + 0.5 * step(0.62, bay) : 0.10;
          float lit = step(r1, dens) * (0.45 + 0.75 * r2);
          // distant facades: average the grid but keep blocks of light so towers still sparkle
          float litF = dens * 0.72 * (0.45 + 1.1 * bay);
          vec3 tone = r2 < 0.55 ? vec3(1.0, 0.62, 0.30) : r2 < 0.82 ? vec3(1.0, 0.86, 0.66) : vec3(0.62, 0.82, 1.0);
          vec3 toneF = mix(vec3(1.0, 0.70, 0.40), vec3(0.75, 0.86, 1.0), st < 0.5 ? 0.12 : 0.55);
          if (st > 0.5 && st < 1.5) tone = mix(vec3(1.0, 0.9, 0.74), vec3(0.7, 0.86, 1.0), step(0.5, fract(seed * 0.37)));
          // curtains, people, ceiling lights: brighter toward the top of the pane
          float inn = 0.55 + 0.6 * smoothstep(0.2, 0.9, f.y); if (st < 0.5) inn *= 0.72 + 0.28 * step(0.5, fract(f.x * 2.0 + r2));
          // close up the panes get frames, half-drawn blinds and furniture shapes instead of flat light
          float nr = 1.0 - smoothstep(0.03, 0.16, max(w.x, w.y));
          if (nr > 0.0) {
            vec2 g2 = vec2((f.x - bx.x) / (bx.y - bx.x), (f.y - bx.z) / (bx.w - bx.z)); float blind = step(1.0 - r1 * 1.6 * step(0.35, r2), g2.y);
            float slat = 0.55 + 0.3 * step(0.5, fract(g2.y * 22.0)), fur = step(g2.y, 0.16 + 0.42 * h21(vec2(floor(g2.x * 5.0), r2 * 57.0))), lamp = 1.0 - smoothstep(0.0, 0.3, length((g2 - vec2(0.25 + 0.5 * r2, 0.82)) * vec2(1.0, 1.5)));
            float d = mix((0.42 + 0.9 * lamp) * mix(1.0, 0.28, fur), slat * 0.75, blind) * (0.3 + 0.7 * step(0.025, abs(g2.x - 0.5)));
            inn *= mix(1.0, d, nr);
          }
          float gy = 1.0 - 0.35 * smoothstep(0.0, 140.0, vF.y);
          facE = mix(tone * lit * mk * inn * 1.1, toneF * litF * avg * 0.9, far) * gy;
          gls = mix(mk, avg, far); diffuseColor.rgb = mix(wallC * (0.8 + 0.2 * step(0.06, f.y)), vec3(0.012, 0.016, 0.024), gls);
          // LED edges and crown
          float e = vE2.a; if (e > 0.0) {
            float ex = min(vF.x, vDim.x - vF.x), wx = wm.x, top = vDim.y - vF.y, fy = fract(vF.y / 12.0), k = e < 1.5 ? fall(0.1, 0.26 + wx, ex) * min(1.0, 0.36 / max(wx, 0.36)) : 0.0;
            float cr = smoothstep(0.0, 0.2, top) * fall(1.2, 1.5, top); if (e > 1.5 && e < 2.5) cr = max(cr, smoothstep(0.5, 0.55, fy) * fall(0.57, 0.62, fy) * 0.7);
            float run = 0.45 + 0.55 * smoothstep(0.35, 1.0, sin(vF.y * 0.045 - uTime * 0.8 + seed) * 0.5 + 0.5);
            facE += vE2.rgb * vE2.rgb * (k * run * 2.6 + cr * 2.2);
          }
          if (vF.y < 0.6) facE *= 0.0;
        } else { diffuseColor.rgb = wallC * 0.5; }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = facE;');
      if (pbr) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.85, 0.12, gls);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;');
    };
    m.customProgramCacheKey = () => 'scn-tower' + (pbr ? 'P' : 'L');
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = 'towers'; st.adopt(o); box.dispose();
    return o;
  }
}
