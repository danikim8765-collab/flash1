/**
 * Pit crew: 14 low-poly people per stop, one draw call for everybody including wheel guns, jacks and the release light.
 * Each person is a row of bone matrices in a float texture; poses are solved every frame with two-bone IK in car space.
 */
import * as THREE from 'three';
import { clamp01, smoothstep } from '../../core/math';
import type { CarState, Compound, QualityTier } from '../../core/types';
import { TEAMS } from '../../data/teams';
import type { Track } from '../../track/track';
import { toGeometry } from './material';
import { B, Poser, TW, personMesh } from './person';

const PEOPLE = 14, STOPS = 3, NOMINAL = 2.3;
const WX = [.81, -.81, .78, -.78], WZ = [1.95, 1.95, -1.55, -1.55], HUB = .356;

interface Stop { car: number; on: boolean; lit: number; /** seconds since release, <0 while busy */ gone: number; m: THREE.Matrix4; yaw: number; x: number; z: number; p: number; k: number; /** livery colours: suit, trim, helmet A, helmet B */ rgb: Float32Array }
/** wheel batch of the fleet; used for the tyres in people's hands */
interface WheelSink { push(m: Float32Array, mo: number, a: Float32Array, b: Float32Array, c: Float32Array, o: number): void }

const mM = new THREE.Matrix4(), mW = new THREE.Matrix4(), mE = new THREE.Euler(0, 0, 0, 'YXZ'), mQ = new THREE.Quaternion(), mP = new THREE.Vector3(), mS = new THREE.Vector3(), sph = new THREE.Sphere(new THREE.Vector3(), 4.2);
const ease = (a: number, b: number, v: number) => smoothstep(a, b, v);

export class PitCrew {
  readonly mesh: THREE.InstancedMesh;
  private stops: Stop[] = []; private data = new Float32Array(TW * 4 * PEOPLE * STOPS); private pose = new Poser(this.data); private tex: THREE.DataTexture; private geo: THREE.BufferGeometry; private mat: THREE.MeshStandardMaterial; private depth: THREE.MeshDepthMaterial;
  private c1: THREE.InstancedBufferAttribute; private c2: THREE.InstancedBufferAttribute; private c3: THREE.InstancedBufferAttribute; private track: Track | null = null; private t = 0; private tris: number;
  /** tyres carried by hand: matrix + channels, 4 per stop */
  private hm = new Float32Array(16 * 4 * STOPS); private ha = new Float32Array(16 * STOPS); private hb = new Float32Array(16 * STOPS); private hc = new Float32Array(16 * STOPS); private cars: CarState[] = [];
  private people: number; private col = new THREE.Color();
  /** which side the garage is on when there is no pit lane */
  side = -1;
  constructor(private parent: THREE.Group, tier: QualityTier) {
    this.people = PEOPLE; this.geo = toGeometry(personMesh()); this.tris = this.geo.index!.count / 3;
    this.tex = new THREE.DataTexture(this.data, TW, PEOPLE * STOPS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const at = (n: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(PEOPLE * STOPS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, a); return a; };
    this.c1 = at('iA'); this.c2 = at('iB'); this.c3 = at('iC');
    const uB = { value: this.tex }, head = 'attribute vec4 aMat; attribute vec4 aPart; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; uniform highp sampler2D uBones;\nvarying vec4 vC;\nmat4 crewBone(){ int b = int(aPart.x * 255.0 + 0.5) * 3, r = int(iA.w + 0.5); vec4 x = texelFetch(uBones, ivec2(b, r), 0), y = texelFetch(uBones, ivec2(b + 1, r), 0), z = texelFetch(uBones, ivec2(b + 2, r), 0); return transpose(mat4(x, y, z, vec4(0.0, 0.0, 0.0, 1.0))); }';
    this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms.uBones = uB;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head + '\nvarying vec2 vRM;').replace('#include <beginnormal_vertex>', 'mat4 cb = crewBone(); vec3 objectNormal = mat3(cb) * normal;')
        .replace('#include <begin_vertex>', `vec3 transformed = (cb * vec4(position, 1.0)).xyz; float kd = floor(aMat.z * 255.0 + 0.5); vRM = aMat.xy; vC = vec4(0.0);
if (kd == 0.0) vC.rgb = iA.rgb; else if (kd == 1.0) vC.rgb = iB.rgb; else if (kd == 2.0) vC.rgb = iC.rgb; else if (kd == 3.0) vC.rgb = vec3(0.016); else if (kd == 4.0) vC.rgb = vec3(0.01, 0.011, 0.014); else if (kd == 5.0) vC = vec4(0.5, 0.01, 0.01, iB.w < 0.5 ? 6.0 : 0.05); else if (kd == 6.0) vC = vec4(0.01, 0.45, 0.08, iB.w > 0.5 ? 6.0 : 0.05); else vC.rgb = vec3(0.42, 0.43, 0.45);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC; varying vec2 vRM;').replace('#include <map_fragment>', 'diffuseColor.rgb = vC.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vRM.x, 0.05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vC.rgb * vC.a;');
    };
    this.mat.customProgramCacheKey = () => 'flash-crew';
    this.depth = new THREE.MeshDepthMaterial(); this.depth.onBeforeCompile = (s) => { s.uniforms.uBones = uB; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head).replace('#include <begin_vertex>', 'vec3 transformed = (crewBone() * vec4(position, 1.0)).xyz;'); }; this.depth.customProgramCacheKey = () => 'flash-crew-d';
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, PEOPLE * STOPS); this.mesh.name = 'pit-crew'; this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.customDepthMaterial = this.depth; this.mesh.castShadow = tier !== 'low'; this.mesh.receiveShadow = tier !== 'low'; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.visible = false; parent.add(this.mesh);
    for (let i = 0; i < STOPS; i++) this.stops.push({ car: -1, on: false, lit: 0, gone: -1, m: new THREE.Matrix4(), yaw: 0, x: 0, z: 0, p: 0, k: 0, rgb: new Float32Array(12) });
  }
  /** lets the crew stand ready before their car stops */
  attachTrack(t: Track) { this.track = t; }

  private carOf(id: number): CarState | null { for (const c of this.cars) if (c.id === id) return c; return null; }
  private stopOf(c: CarState): Stop | null { for (const s of this.stops) if (s.on && s.car === c.id && s.gone < 0) return s; return null; }
  /** 0..1 choreography clock: opening moves run from the start, closing moves are pinned to the end */
  private clock(c: CarState): number { if (c.pit.phase !== 'box') return c.pit.phase === 'release' ? 1 : 0; const T = Math.max(c.pit.total, .1), a = Math.min(.66, c.pit.t / NOMINAL), z = 1 - (T - c.pit.t) / NOMINAL; return clamp01(Math.max(a, z)); }
  /** jack height in metres */
  lift(c: CarState): number { if (c.pit.phase !== 'box') return 0; const p = this.clock(c); return .085 * (ease(.02, .11, p) - ease(.80, .88, p)); }
  /** true once the new set is on its way in: the fleet shows pit.next from here on */
  swapped(c: CarState): boolean { return c.pit.phase === 'box' && this.clock(c) > .37; }
  /** offset of the mounted wheel from its hub: x outwards, y up, z along the car */
  wheelOffset(c: CarState, w: number, out: THREE.Vector3): boolean {
    if (c.pit.phase !== 'box' || !this.stopOf(c)) return false;
    const p = this.clock(c), l = w * .012; const f = w < 2 ? 1 : -1;
    if (p < .37) { const a = ease(.17 + l, .25 + l, p), b = ease(.22 + l, .36, p); if (a <= 0) return false; out.set(a * .30 + b * .30, b * .06, b * .62 * f); }
    else { const a = ease(.38, .50 + l, p), b = ease(.48, .60 + l, p); if (b >= 1) return false; out.set((1 - a) * .30 + (1 - b) * .30, (1 - a) * .06, (1 - a) * -.62 * f); }
    return true;
  }

  update(dt: number, cars: CarState[]) {
    this.t += dt; this.cars = cars; let any = false;
    for (const c of cars) {
      const ph = c.pit.phase; if (ph !== 'box' && !(ph === 'lane' && this.track)) continue;
      if (this.stopOf(c)) continue;
      // a free slot, else the one that has been empty-handed longest
      let s: Stop | null = null; for (const q of this.stops) if (!q.on) { s = q; break; } if (!s) for (const q of this.stops) if (q.gone >= 0 && (!s || q.gone > s.gone)) s = q; if (!s) continue;
      s.on = true; s.car = c.id; s.gone = -1; s.lit = 0; s.k = 0;
      { const t = c.team, dark = t.id === 'noctis' || t.id === 'graphen'; this.col.set(t.primary).toArray(s.rgb, 0); this.col.set(t.secondary).toArray(s.rgb, 3); this.col.set(t.accent).toArray(s.rgb, 6); this.col.set(dark ? t.accent : t.secondary).toArray(s.rgb, 9); }
      if (ph === 'box') this.place(s, c.x, c.y, c.z, c.yaw, c.roadPitch, c.roadRoll);
      else { const T = this.track!, bs = T.pit.boxS[Math.max(0, TEAMS.findIndex((t) => t.id === c.team.id))], a = T.at(bs, T.pit.side * T.pit.boxD); this.place(s, a.x, a.y, a.z, Math.atan2(a.tx, a.tz), Math.atan(a.slope), Math.atan(Math.sin(a.bank))); }
    }
    for (let i = 0; i < STOPS; i++) {
      const s = this.stops[i]; if (!s.on) continue; const c = this.carOf(s.car); if (!c) { s.on = false; continue; }
      const ph = c.pit.phase; if (s.gone < 0 && (ph === 'none' || ph === 'exit' || c.retired)) s.gone = 0;
      if (s.gone >= 0) { s.gone += dt; if (s.gone > 6) { s.on = false; continue; } }
      if ((ph === 'box' || ph === 'release') && s.k === 0) { s.k = 1; this.place(s, c.x, c.y, c.z, c.yaw, c.roadPitch, c.roadRoll); }
      s.p = s.gone >= 0 ? 1 : this.clock(c); s.lit = s.p > .955 ? 1 : 0; any = true; this.solve(i, s, c, i * PEOPLE);
    }
    if (any) this.tex.needsUpdate = true; this.mesh.visible = any; if (!any) this.mesh.count = 0;
  }
  private place(s: Stop, x: number, y: number, z: number, yaw: number, rp: number, rr: number) { mE.set(-rp, yaw, -rr); s.m.compose(mP.set(x, y, z), mQ.setFromEuler(mE), mS.set(1, 1, 1)); s.x = x; s.z = z; s.yaw = yaw; }

  // ───────── posing
  private solve(slot: number, s: Stop, c: CarState, row: number) {
    const p = s.p, lift = s.gone < 0 ? this.lift(c) : 0, g = Math.max(0, s.gone), up = ease(.86, .95, p) * (1 - ease(1.2, 2.2, g)), rest = ease(1.0, 2.4, g), T = this.t;
    let r = row; const swap = p > .37;
    for (let w = 0; w < 4; w++) {
      const sg = w % 2 ? -1 : 1, f = w < 2 ? 1 : -1, wx = WX[w], wz = WZ[w], hubY = HUB + lift, face = -sg * Math.PI / 2, n = Math.sin(T * 2.1 + w * 1.7) * .006;
      // ── gunner: kneels square to the wheel, leans in to loosen, in again to tighten
      const inn = Math.max(ease(.05, .10, p) * (1 - ease(.17, .22, p)), ease(.58, .64, p) * (1 - ease(.80, .85, p))), rattle = inn > .9 ? Math.sin(T * 95 + w) * .003 : 0, nut = wx + sg * (.16 + (1 - inn) * .30), gy = hubY + (1 - inn) * .08 + n + rattle, gx = nut + sg * .27, bx = wx + sg * (1.02 - .10 * inn + rest * .5);
      this.pose.person(r, bx, wz - .12 * f, face, .50 + .28 * rest + .05 * up, .42 - .1 * inn - .25 * up - .3 * rest, .15, .30, 0, -.12, -.34 + .3 * rest, .06 * (1 - rest), gx + sg * .10, gy - .02 + up * .9, wz + (up * -.25) * sg, gx + sg * .02, gy - .10 - rest * .1, wz + .02 * sg, .12);
      if (up < .5) this.pose.bone(r, B.gun, gx, gy, wz, gx - sg, gy, wz, 0, 1, 0); else this.pose.bone(r, B.gun, gx, gy - .06, wz, gx - sg, gy - .5, wz, 0, 1, 0); r++;
      // ── carriers: one pulls the worn wheel away, the other feeds the new one in
      for (let q = 0; q < 2; q++) {
        const off = q === 0, dz = (off ? .62 : -.62) * f; let ox = .60, oy = .06, oz = dz;
        if (off && p < .37) { const a = ease(.17 + w * .012, .25 + w * .012, p), b = ease(.22 + w * .012, .36, p); ox = a * .30 + b * .30; oy = b * .06; oz = b * dz; } else if (!off && swap) { const a = ease(.38, .50 + w * .012, p), b = ease(.48, .60 + w * .012, p); ox = (1 - a) * .30 + (1 - b) * .30; oy = (1 - a) * .06; oz = (1 - a) * dz; }
        const holds = off ? p > .17 : p < .60, cx = wx + sg * ox, cy = HUB + lift * (1 - Math.min(1, ox * 1.6)) + oy, cz = wz + oz, back = off ? 0 : ease(.62, .72, p);
        // stand outboard of the wheel, a step towards their own side
        const px = cx + sg * (.50 + back * .32 + (off && p < .17 ? .10 : 0)), pz = cz + dz * (off && p < .17 ? .62 : .16) + dz * back * .55, yaw = Math.atan2(cx - px, cz - pz), hs = .30, free = holds ? 0 : 1, lean = .62 - .35 * free - .1 * rest, hh = .66 + .16 * free + .06 * rest;
        const hy = cy + .06 + free * .25, hx = cx + sg * (.02 + free * .18);
        const lz = -Math.sin(yaw), lxx = Math.cos(yaw);
        this.pose.person(r, px, pz, yaw, hh + n, lean, .20, .12, 0, -.20, -.14, 0, hx + lxx * hs, hy, cz + lz * hs, hx - lxx * hs, hy, cz - lz * hs, .1); r++;
      }
      // the wheel in somebody's hands (worn set after the swap, fresh set before)
      const h = slot * 4 + w, dz = (swap ? .62 : -.62) * f, yv = swap ? HUB + .06 : HUB + .06; mE.set(0, w % 2 ? Math.PI : 0, (w % 2 ? -1 : 1) * .06); mM.compose(mP.set(wx + sg * .60, yv, wz + dz), mQ.setFromEuler(mE), mS.set((w < 2 ? .30 : .38) / .30, 1, 1)); mW.multiplyMatrices(s.m, mM); mW.toArray(this.hm, h * 16);
      this.ha[h * 4] = .4 + w; this.ha[h * 4 + 1] = 0; this.ha[h * 4 + 2] = 0; this.ha[h * 4 + 3] = swap ? .9 : .02;
    }
    // ── jacks
    const side = this.track ? this.track.pit.side : this.side; // towards the garage
    for (let q = 0; q < 2; q++) {
      const fr = q === 0, sg = fr ? 1 : -1, z0 = fr ? 2.92 : -2.32, down = 1 - ease(.02, .11, p) + ease(.80, .88, p), hy = .72 + down * .30, len = .93, hz = z0 + sg * Math.sqrt(Math.max(.05, len * len - (hy - .10) * (hy - .10))), away = side * (fr ? ease(.88, .97, p) : s.gone < 0 ? 1 - ease(0, .06, p) : 0), n = Math.sin(T * 1.8 + q) * .006;
      const jx = away * 1.55, jz = hz + sg * Math.abs(away) * .15, bz = jz + sg * (.30 + (1 - down) * .05), ry = fr ? Math.PI : 0;
      this.pose.person(r, jx, bz, ry + away * .5, .84 + n - .05 * (1 - down), .22 + .16 * (1 - down), .15, .16, 0, -.15, -.18, 0, jx + (fr ? -.16 : .16), hy, jz, jx - (fr ? -.16 : .16), hy, jz, -.1);
      this.pose.bone(r, B.jack, jx, .10, z0 + sg * Math.abs(away) * .15, jx, hy, jz, 0, .5, sg);
      if (fr) this.pose.bone(r, B.stand, -side * 1.72, 0, 3.55, -side * 1.72, 1, 3.55, .32, 0, 1); r++;
    }
  }

  /** choose visible stops and fill instance data; adds hand-held tyres to the fleet's wheel batch */
  prepare(cam: THREE.Vector3, fr: THREE.Frustum, wheels: WheelSink, rgb: Record<Compound, [number, number, number]>) {
    if (!this.mesh.visible) return; let n = 0;
    for (let i = 0; i < STOPS; i++) {
      const s = this.stops[i]; if (!s.on) continue; const dx = s.x - cam.x, dz = s.z - cam.z; if (dx * dx + dz * dz > 95 * 95) continue; sph.center.setFromMatrixPosition(s.m); sph.center.y += .8; if (!fr.intersectsSphere(sph)) continue;
      const c = this.carOf(s.car); if (!c) continue; const g = s.rgb;
      for (let k = 0; k < this.people; k++, n++) {
        this.mesh.setMatrixAt(n, s.m); const h = k % 3 === 0 ? 6 : 9; this.c1.setXYZW(n, g[0], g[1], g[2], i * PEOPLE + k); this.c2.setXYZW(n, g[3], g[4], g[5], s.lit); this.c3.setXYZW(n, g[h], g[h + 1], g[h + 2], 0);
      }
      const busy = s.gone < 0, late = busy ? s.p > .37 : true, cc = rgb[late ? (busy ? c.compound : (c.pit.history[c.pit.history.length - 2]?.compound ?? c.compound)) : c.pit.next], cm = late ? (busy ? c.compound : (c.pit.history[c.pit.history.length - 2]?.compound ?? c.compound)) : c.pit.next;
      for (let w = 0; w < 4; w++) { const o = (i * 4 + w) * 4; this.hb[o] = cc[0]; this.hb[o + 1] = cc[1]; this.hb[o + 2] = cc[2]; this.hb[o + 3] = cm === 'W' ? 1 : cm === 'I' ? .5 : 0; this.hc[o] = .3; this.hc[o + 1] = .3; this.hc[o + 2] = .32; wheels.push(this.hm, (i * 4 + w) * 16, this.ha, this.hb, this.hc, o); }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.c1.needsUpdate = this.c2.needsUpdate = this.c3.needsUpdate = true;
  }
  /** everybody back to work at once: the next stop starts from the beginning */
  reset() { for (const s of this.stops) { s.on = false; s.gone = -1; } }
  /** where every shoe of the first stop stands */
  shoes(f: (x: number, z: number) => void) { if (this.stops[0].on) for (let r = 0; r < this.people; r++) for (const b of [B.ftL, B.ftR]) { const o = (r * TW + b * 3) * 4; f(this.data[o + 3], this.data[o + 11]); } }
  /** Static rehearsal poses. Keep the near side clear of the nose and driver. */
  lineup(level: number, paint: string, accent: string) {
    const count = level < 3 ? 0 : level < 6 ? 4 : level < 9 ? 8 : PEOPLE;
    const team = new THREE.Color(paint), trim = new THREE.Color(accent), white = new THREE.Color('#fafafb');
    const feet: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      const far = i % 2 === 0, side = far ? -1 : 1;
      const tech = i < 4, helper = i < 8;
      const x = tech ? side * 1.72 : helper ? side * 2.55 : i < 12 ? -3.38 : side * 1.25;
      const z = tech ? WZ[i] : helper ? WZ[i - 4] + (i < 6 ? -.46 : .46) : i < 12 ? (i - 9.5) * 1.18 : -3.34;
      const yaw = i >= 12 ? -side * .55 : -side * Math.PI / 2;
      const h = tech ? .48 : helper && !far ? .59 : .88;
      const hand = x + Math.sin(yaw) * (tech ? .57 : .34), reach = z + Math.cos(yaw) * .34;
      const y = tech ? HUB : h + .11;
      this.pose.person(i, x, z, yaw, tech ? h : h + .015 * Math.cos(i), tech ? .54 : .15,
        .16, .21, 0, -.15, -.22, 0, hand, y, reach - .12, hand, y - .06, reach + .12, .12);
      if (tech) this.pose.bone(i, B.gun, hand, HUB, z, hand - side, HUB, z, 0, 1, 0);
      const suit = level >= 9 || tech ? team : white, stripe = level >= 9 || tech ? white : team;
      const helmet = level >= 9 && tech ? trim : white;
      this.mesh.setMatrixAt(i, new THREE.Matrix4());
      this.c1.setXYZW(i, suit.r, suit.g, suit.b, i);
      this.c2.setXYZW(i, stripe.r, stripe.g, stripe.b, 0);
      this.c3.setXYZW(i, helmet.r, helmet.g, helmet.b, 0);
      feet.push([x, z]);
    }
    this.mesh.count = count; this.mesh.visible = !!count;
    this.mesh.instanceMatrix.needsUpdate = this.c1.needsUpdate = this.c2.needsUpdate = this.c3.needsUpdate = this.tex.needsUpdate = true;
    return feet;
  }
  get stats() { return { tris: this.mesh.visible ? this.mesh.count * this.tris : 0, calls: this.mesh.visible && this.mesh.count ? 1 : 0 }; }
  dispose() { this.parent.remove(this.mesh); this.mesh.dispose(); this.geo.dispose(); this.mat.dispose(); this.depth.dispose(); this.tex.dispose(); }
}
