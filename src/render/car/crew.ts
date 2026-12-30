/**
 * Pit crew: 14 low-poly people per stop, one draw call for everybody including wheel guns, jacks and the release light.
 * Each person is a row of bone matrices in a float texture; poses are solved every frame with two-bone IK in car space.
 */
import * as THREE from 'three';
import { clamp01, smoothstep, loopDelta } from '../../core/math';
import type { CarState, Compound, QualityTier } from '../../core/types';
import { TEAMS } from '../../data/teams';
import type { Track } from '../../track/track';
import { toGeometry } from './material';
import { B, JACKET_GLSL, Poser, TW, personMesh } from './person';

const PEOPLE = 14, STOPS = 3, NOMINAL = 2.3;
const WX = [.81, -.81, .78, -.78], WZ = [1.95, 1.95, -1.55, -1.55], HUB = .356;

interface Stop { dirty: boolean; old: Compound; car: number; on: boolean; lit: number; /** seconds since release, <0 while busy */ gone: number; m: THREE.Matrix4; yaw: number; x: number; z: number; p: number; k: number; /** livery colours: suit, panels, cuffs */ rgb: Float32Array }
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
    this.people = PEOPLE; this.geo = toGeometry(personMesh(false, false, tier === 'low')); this.tris = this.geo.index!.count / 3;
    this.tex = new THREE.DataTexture(this.data, TW, PEOPLE * STOPS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const at = (n: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(PEOPLE * STOPS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, a); return a; };
    this.c1 = at('iA'); this.c2 = at('iB'); this.c3 = at('iC');
    const uB = { value: this.tex }, head = JACKET_GLSL + 'attribute vec4 aMat; attribute vec4 aPart; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; uniform highp sampler2D uBones;\nvarying vec4 vC;\nmat4 crewBone(){ int b = int(aPart.x * 255.0 + 0.5) * 3, r = int(iA.w + 0.5); vec4 x = texelFetch(uBones, ivec2(b, r), 0), y = texelFetch(uBones, ivec2(b + 1, r), 0), z = texelFetch(uBones, ivec2(b + 2, r), 0); return transpose(mat4(x, y, z, vec4(0.0, 0.0, 0.0, 1.0))); }';
    this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms.uBones = uB;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head + '\nvarying vec2 vRM;').replace('#include <beginnormal_vertex>', 'mat4 cb = crewBone(); vec3 objectNormal = mat3(cb) * normal;')
        .replace('#include <begin_vertex>', `vec3 transformed = (cb * vec4(aPart.x == 0.0 ? jacketFold(position, aPart.y, cb[1].y) : position, 1.0)).xyz; float kd = floor(aMat.z * 255.0 + 0.5); vRM = aMat.xy; vC = vec4(0.0);
if (kd == 10.0) vC.rgb = mix(vec3(0.95), iB.rgb, 0.12); else if (kd == 0.0) vC.rgb = iA.rgb; else if (kd == 1.0) vC.rgb = iB.rgb; else if (kd == 2.0) vC.rgb = iC.rgb; else if (kd == 3.0) vC.rgb = vec3(0.016); else if (kd == 4.0) vC.rgb = vec3(0.01, 0.011, 0.014); else if (kd == 5.0) vC = vec4(0.5, 0.01, 0.01, iB.w < 0.5 ? 6.0 : 0.05); else if (kd == 6.0) vC = vec4(0.01, 0.45, 0.08, iB.w > 0.5 ? 6.0 : 0.05); else vC.rgb = vec3(0.42, 0.43, 0.45);
if (aPart.x == 0.0) vC.rgb *= jacketShade(aPart.y, cb[1].y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC; varying vec2 vRM;').replace('#include <map_fragment>', 'diffuseColor.rgb = vC.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vRM.x, 0.05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vC.rgb * vC.a;');
    };
    this.mat.customProgramCacheKey = () => 'flash-crew';
    this.depth = new THREE.MeshDepthMaterial(); this.depth.onBeforeCompile = (s) => { s.uniforms.uBones = uB; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head).replace('#include <begin_vertex>', 'mat4 cb = crewBone(); vec3 transformed = (cb * vec4(aPart.x == 0.0 ? jacketFold(position, aPart.y, cb[1].y) : position, 1.0)).xyz;'); }; this.depth.customProgramCacheKey = () => 'flash-crew-d';
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, PEOPLE * STOPS); this.mesh.name = 'pit-crew'; this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.customDepthMaterial = this.depth; this.mesh.castShadow = tier !== 'low'; this.mesh.receiveShadow = tier !== 'low'; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.visible = false; parent.add(this.mesh);
    for (let i = 0; i < STOPS; i++) this.stops.push({ dirty: true, old: 'M', car: -1, on: false, lit: 0, gone: -1, m: new THREE.Matrix4(), yaw: 0, x: 0, z: 0, p: 0, k: 0, rgb: new Float32Array(9) });
  }
  /** lets the crew stand ready before their car stops */
  attachTrack(t: Track) { this.track = t; }

  private carOf(id: number): CarState | null { for (const c of this.cars) if (c.id === id) return c; return null; }
  private stopOf(c: CarState): Stop | null { for (const s of this.stops) if (s.on && s.car === c.id && s.gone < 0) return s; return null; }
  /** 0..1 choreography clock: opening moves run from the start, closing moves are pinned to the end */
  private clock(c: CarState): number { if (c.pit.phase !== 'box') return c.pit.phase === 'release' ? 1 : 0; const T = Math.max(c.pit.total, .1), span = Math.min(T,NOMINAL), a = Math.min(.66, c.pit.t / span), z = 1 - (T - c.pit.t) / span; return clamp01(Math.max(a, z)); }
  /** jack height in metres */
  lift(c: CarState): number { if (c.pit.phase !== 'box') return 0; const p = this.clock(c); return .085 * (ease(.075, .15, p) - ease(.80, .88, p)); }
  /** true once the new set is on its way in: the fleet shows pit.next from here on */
  swapped(c: CarState): boolean { return c.pit.phase === 'box' && this.clock(c) >= .37; }
  /** offset of the mounted wheel from its hub: x outwards, y up, z along the car */
  wheelOffset(c: CarState, w: number, out: THREE.Vector3): boolean {
    if (c.pit.phase !== 'box' || !this.stopOf(c)) return false;
    const p = this.clock(c);
    this.tyrePath(p,w,p < .37,out);
    return out.x > 0;
  }
  private offset = new THREE.Vector3();
  private tyrePath(p: number, w: number, off: boolean, out: THREE.Vector3) {
    const delay = w*.008, end = (w < 2 ? 1 : -1)*(off ? 1 : -1);
    const slide = off ? ease(.18+delay,.28+delay,p) : 1-ease(.49+delay,.59+delay,p);
    const carry = off ? ease(.245+delay,.37,p) : 1-ease(.37,.50+delay,p);
    const clear = off ? ease(.62,.95,p) : 1-ease(0,.21,p);
    out.set(.42*slide+.24*carry+.48*clear,.08*carry,end*.86*carry);
  }

  update(dt: number, cars: CarState[]) {
    this.t += dt; this.cars = cars; let any = false;
    for (const c of cars) {
      const ph = c.pit.phase; if (ph !== 'box' && !(ph === 'lane' && this.track)) continue;
      if (this.stopOf(c)) continue;
      if (this.track && ph === 'lane') {
        const at = this.track.pit.boxS[TEAMS.findIndex(t => t.id === c.team.id)];
        if (loopDelta(at,c.s,this.track.length) > 42) continue;
      }
      // One physical crew per team, including back-to-back stops.
      const previous = this.stops.find(q => q.on && this.carOf(q.car)?.team.id === c.team.id);
      if (previous && previous.gone < 0) {
        const other = this.carOf(previous.car)!;
        if (other.pit.phase !== 'lane' || !this.track || loopDelta(other.s,c.s,this.track.length) > 0) continue;
      }
      if (previous) previous.on = false;
      // a free slot, else the one that has been empty-handed longest
      let s: Stop | null = null; for (const q of this.stops) if (!q.on) { s = q; break; } if (!s) for (const q of this.stops) if (q.gone >= 0 && (!s || q.gone > s.gone)) s = q;
      if (!s && c.player >= 0) s = this.stops.find(q => (this.carOf(q.car)?.player ?? -1) < 0) ?? null;
      if (!s) continue;
      s.old = c.compound; s.dirty = true;
      s.on = true; s.car = c.id; s.gone = -1; s.lit = 0; s.k = 0;
      { const t = c.team; this.col.set(t.primary).toArray(s.rgb, 0); this.col.set(t.secondary).toArray(s.rgb, 3); this.col.set(t.accent).toArray(s.rgb, 6); }
      if (ph === 'box') this.place(s, c.x, c.y, c.z, c.yaw, c.roadPitch, c.roadRoll);
      else { const T = this.track!, bs = T.pit.boxS[Math.max(0, TEAMS.findIndex((t) => t.id === c.team.id))], a = T.at(bs, T.pit.side * T.pit.boxD); this.place(s, a.x, a.y, a.z, Math.atan2(a.tx, a.tz), Math.atan(a.slope), Math.atan(Math.sin(a.bank))); }
    }
    for (let i = 0; i < STOPS; i++) {
      const s = this.stops[i]; if (!s.on) continue; const c = this.carOf(s.car); if (!c) { s.on = false; continue; }
      const ph = c.pit.phase; if (s.gone < 0 && (ph === 'none' || ph === 'requested' || ph === 'exit' || c.retired)) s.gone = 0;
      if (s.gone >= 0) { s.gone += dt; if (s.gone > 6) { s.on = false; continue; } }
      if ((ph === 'box' || ph === 'release') && s.k === 0) { s.k = 1; this.place(s, c.x, c.y, c.z, c.yaw, c.roadPitch, c.roadRoll); }
      const p = s.gone >= 0 ? 1 : this.clock(c);
      if (p !== s.p) s.dirty = true;
      s.p = p; s.lit = ph === 'exit' || s.gone >= 0 ? 1 : 0; any = true;
    }
    this.mesh.visible = any; if (!any) this.mesh.count = 0;
  }
  private place(s: Stop, x: number, y: number, z: number, yaw: number, rp: number, rr: number) { mE.set(-rp, yaw, -rr); s.m.compose(mP.set(x, y, z), mQ.setFromEuler(mE), mS.set(1, 1, 1)); s.x = x; s.z = z; s.yaw = yaw; }

  // ───────── posing
  private solve(slot: number, s: Stop, c: CarState, row: number) {
    const p = s.p, lift = s.gone < 0 ? this.lift(c) : 0, T = this.t;
    const side = this.track?.pit.side ?? this.side;
    const retreat = ease(.76,.98,p), ready = ease(0,.12,p) - retreat;
    const swap = p >= .37;
    let r = row;
    for (let w = 0; w < 4; w++) {
      const sg = w % 2 ? -1 : 1, f = w < 2 ? 1 : -1, wx = WX[w], wz = WZ[w];
      const face = -sg * Math.PI / 2, bob = Math.sin(T * 2.1 + w * 1.7) * .006;
      // The socket clears the tyre's entire path before the carriers cross.
      const delay = w*.008;
      const engaged = ease(.015,.105,p) - ease(.15+delay,.23+delay,p)
        + ease(.57+delay,.66+delay,p) - ease(.74+delay,.84+delay,p);
      const pull = 1-engaged, gx = wx + sg*(.41+.77*pull);
      const gy = HUB + lift + pull*.17 + bob*pull + engaged*Math.sin(T*95+w)*.003;
      const bx = sg*(2.38-.58*engaged), stand = 1-ready;
      this.pose.person(r, bx, wz, face, .42+.115*stand, .79-.45*pull,
        .19,.27,0, -.15,-.24,.105,
        gx-sg*.105,gy-.025,wz+sg*.041, gx+sg*.016,gy-.089,wz-sg*.024,.32, true);
      this.pose.bone(r++, B.gun, gx,gy,wz, gx-sg,gy,wz, 0,1,0);

      for (let q = 0; q < 2; q++) {
        const off = q === 0, end = (off ? 1 : -1)*f;
        this.tyrePath(p,w,off,this.offset);
        const {x,y,z} = this.offset;
        const cx = wx+sg*x, cy = HUB+lift*(1-Math.min(1,x*1.6))+y, cz = wz+z;
        const free = off ? 1-ease(0,.15,p) : ease(.61,.8,p);
        // Stagger the hips along the car so the gunner works between them.
        const px = sg*(1.27+.68*free+.60*x), pz = wz+end*(.62+.78*Math.abs(z)+.34*free);
        const yaw = Math.atan2(cx-px,cz-pz), dx = Math.cos(yaw), dz = -Math.sin(yaw);
        const hx = cx+sg*(.066+.68*free), hy = cy+.11+free*.25, hz = cz+end*(.17+.42*free);
        this.pose.person(r++,px,pz,yaw,.615+.19*free+.08*x+bob,.91-.55*free-.24*x,
          .21,.16,0, -.21,-.22,0,
          hx+dx*.17,hy+.14,hz+dz*.215, hx-dx*.17,hy-.03,hz-dz*.215,.29);
      }
      // At the handoff the fleet and crew exchange which wheel they render.
      const h = slot*4+w;
      this.tyrePath(p,w,swap,this.offset);
      mE.set(0,w%2 ? Math.PI : 0,sg*.06);
      mM.compose(mP.set(wx+sg*this.offset.x,HUB+this.offset.y,wz+this.offset.z),
        mQ.setFromEuler(mE),mS.set((w<2 ? .30 : .38)/.30,1,1));
      mW.multiplyMatrices(s.m,mM); mW.toArray(this.hm,h*16);
      this.ha[h*4] = .4+w; this.ha[h*4+3] = swap ? .9 : .02;
    }
    // Both jacks enter from the garage side, then withdraw before release.
    for (let q = 0; q < 2; q++) {
      const fr = q === 0, sg = fr ? 1 : -1, z0 = fr ? 2.92 : -2.32, down = 1 - lift/.085, hy = .69 + down * .26, len = .93, hz = z0 + sg * Math.sqrt(Math.max(.05, len * len - (hy - .10) * (hy - .10))), away = side * (1 - ease(0, .075, p) + ease(.87,.99,p)), n = Math.sin(T * 1.8 + q) * .006;
      const jx = away * 1.66, jz = hz + sg * Math.abs(away) * .15, bz = jz + sg * (.30 + (1 - down) * .05), ry = fr ? Math.PI : 0;
      this.pose.person(r, jx, bz, ry + away * .5, .84 + n - .05 * (1 - down), .22 + .16 * (1 - down), .15, .16, 0, -.15, -.18, 0, jx + (fr ? -.16 : .16), hy, jz, jx - (fr ? -.16 : .16), hy, jz, -.1);
      this.pose.bone(r, B.jack, jx, .10, z0 + sg * Math.abs(away) * .15, jx, hy, jz, 0, .5, sg);
      if (fr) this.pose.bone(r, B.stand, side * 2.65, 0, 3.55, side * 2.65, 1, 3.55, .32, 0, 1); r++;
    }
  }

  /** choose visible stops and fill instance data; adds hand-held tyres to the fleet's wheel batch */
  prepare(cam: THREE.Vector3, fr: THREE.Frustum, wheels: WheelSink, rgb: Record<Compound, [number, number, number]>) {
    if (!this.mesh.visible) return; let n = 0;
    for (let i = 0; i < STOPS; i++) {
      const s = this.stops[i]; if (!s.on) continue; const dx = s.x - cam.x, dz = s.z - cam.z; if (dx * dx + dz * dz > 95 * 95) continue; sph.center.setFromMatrixPosition(s.m); sph.center.y += .8; if (!fr.intersectsSphere(sph)) continue;
      const c = this.carOf(s.car); if (!c) continue;
      // Solve only visible crews, once for both split-screen cameras.
      // Waiting crews keep their last pose without another texture upload.
      if (s.dirty) {
        this.solve(i,s,c,i*PEOPLE);
        this.tex.needsUpdate = true;
        s.dirty = false;
      }
      const g = s.rgb;
      for (let k = 0; k < this.people; k++, n++) {
        this.mesh.setMatrixAt(n, s.m); this.c1.setXYZW(n, g[0], g[1], g[2], i * PEOPLE + k); this.c2.setXYZW(n, g[3], g[4], g[5], s.lit); this.c3.setXYZW(n, g[6], g[7], g[8], 0);
      }
      const cm = s.p >= .37 ? s.old : c.pit.next, cc = rgb[cm];
      for (let w = 0; w < 4; w++) { const o = (i * 4 + w) * 4; this.hb[o] = cc[0]; this.hb[o + 1] = cc[1]; this.hb[o + 2] = cc[2]; this.hb[o + 3] = cm === 'W' ? 1 : cm === 'I' ? .5 : 0; this.hc[o] = .3; this.hc[o + 1] = .3; this.hc[o + 2] = .32; wheels.push(this.hm, (i * 4 + w) * 16, this.ha, this.hb, this.hc, o); }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.c1.needsUpdate = this.c2.needsUpdate = this.c3.needsUpdate = true;
  }
  /** everybody back to work at once: the next stop starts from the beginning */
  reset() { for (const s of this.stops) { s.on = false; s.gone = -1; } }
  /** where every shoe of the first stop stands */
  shoes(f: (x: number, z: number) => void) { if (this.stops[0].on) for (let r = 0; r < this.people; r++) for (const b of [B.ftL, B.ftR]) { const o = (r * TW + b * 3) * 4; f(this.data[o + 3], this.data[o + 11]); } }
  /** One instance per mechanic, with the same suit and equipment as race day. */
  lineup(level: number, paint: string, accent: string, secondary: string) {
    const count = 8 + 2 * Math.floor(level / 3);
    const team = new THREE.Color(paint), trim = new THREE.Color(accent), stripe = new THREE.Color(secondary);
    const feet: [number, number][] = [];
    this.mesh.count = count;
    this.rehearse(0, feet);
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, new THREE.Matrix4());
      this.c1.setXYZW(i, team.r, team.g, team.b, i);
      this.c2.setXYZW(i, stripe.r, stripe.g, stripe.b, 0);
      this.c3.setXYZW(i, trim.r, trim.g, trim.b, 0);
    }
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = this.c1.needsUpdate = this.c2.needsUpdate = this.c3.needsUpdate = true;
    return feet;
  }
  /** Shift weight and look down at the work. Hands remain anchored to the tools. */
  rehearse(time: number, feet?: [number, number][]) {
    for (let i = 0; i < this.mesh.count; i++) {
      const side = i % 2 ? 1 : -1;
      const lean = .067 * Math.sin(2.4*time + i*2.1), nod = .12 * Math.sin(3.7*time + i);
      let x: number, z: number;
      if (i < 4) {
        x = side * 1.72; z = WZ[i];
        const gun = side * 1.24;
        this.pose.person(i, x, z, -side * Math.PI / 2, .42, .79 + lean,
          .16, .21, 0, -.15, -.22, .105,
          gun - side*.105, HUB-.025, z+side*.041, gun+side*.016, HUB-.089, z-side*.024, .32 + nod, true);
        this.pose.bone(i, B.gun, gun, HUB, z, gun - side, HUB, z, 0, 1, 0);
      } else if (i < 6) {
        // Jack handles follow the same arc as the race crew's lowered jacks.
        const end = -side, pad = end > 0 ? 2.92 : -2.32, handle = pad + end * .377;
        x = 0; z = handle + end * .33;
        this.pose.person(i, x, z, end > 0 ? Math.PI : 0, .84, .22 + lean,
          .15,.16,0, -.15,-.18,0, -end*.16,.95,handle, end*.16,.95,handle, -.1 + nod);
        this.pose.bone(i, B.jack, 0,.1,pad, 0,.95,handle, 0,.5,end);
        if (i === 4) this.pose.bone(i, B.stand, -1.17,0,3.68, -1.17,1,3.68, .32,0,1);
      } else if (i < 10) {
        const w = i - 6, end = w < 2 ? -1 : 1;
        x = side * 1.32; z = WZ[w] + end * .78;
        const yaw = Math.atan2(WX[w]-x,WZ[w]-z), hand = side * .96;
        this.pose.person(i, x,z,yaw, .63,.91+lean, .21,.16,0, -.21,-.22,0,
          hand+.17*Math.cos(yaw),.62,WZ[w]+end*.18-.17*Math.sin(yaw),
          hand-.17*Math.cos(yaw),.44,WZ[w]+end*.18+.17*Math.sin(yaw),.29+nod);
      } else {
        x = side * 2.65; z = i < 12 ? -1.96 : 2.39;
        const hand = x - side * .38;
        this.pose.person(i, x,z,-side*1.57, .86,.22+lean, .16,.21,0, -.15,-.22,0,
          hand,1,z+side*.11, hand,.95,z-side*.11,.23+nod);
      }
      feet?.push([x, z]);
    }
    this.tex.needsUpdate = true;
  }
  get stats() { return { tris: this.mesh.visible ? this.mesh.count * this.tris : 0, calls: this.mesh.visible && this.mesh.count ? 1 : 0 }; }
  dispose() { this.parent.remove(this.mesh); this.mesh.dispose(); this.geo.dispose(); this.mat.dispose(); this.depth.dispose(); this.tex.dispose(); }
}
