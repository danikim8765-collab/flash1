/** The car of the menus: the close-up model (hero/), its paint, its wheels, and the ways a screen can take it apart. */
import * as THREE from 'three';
import { clamp01, smoothstep } from '../../core/math';
import type { QualityTier } from '../../core/types';
import { dress, rim } from '../../data/look';
import { brakesOf, fittedOf, SLOTS } from '../../data/parts';
import { teamById } from '../../data/teams';
import type { Look } from '../../game/career';
import { dashTexture, finishOf, livery, wheelTextures } from './assets';
import { ASSEMBLIES, HUB, HeroParts, stockFit, type AssemblyId, type Fit } from './hero';
import type { MeshData } from './mesh';
import { stickerTexture } from './hero/stickers';
import { grainTexture } from './hero/surface';
import { flankTexture, wheel } from './hero/wheel';
import { bodyMaterial, streetUniforms, toGeometry, wheelMaterial, type CarUniforms } from './material';

const one = (v: number[]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(v), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
const fitOf = (code: number): Fit => Object.fromEntries(SLOTS.map((s) => [s, fittedOf(code, s)])) as Fit;

const HIDDEN: AssemblyId[] = ['brakeFL', 'brakeFR', 'brakeRL', 'brakeRR', 'cooling', 'cockpit'];
/** one part of the car: where it is, and every mesh that shows it (the spare nose in the garage is a second one) */
interface Slab { meshes: THREE.InstancedMesh[]; /** moved from its place on the car */ off: THREE.Matrix4 | null }

export class ShowroomCar {
  readonly group = new THREE.Group();
  /** livery colour used for accents in the set */
  readonly color = new THREE.Color('#ffffff');
  private parts = new Map<AssemblyId, Slab>(); private mat: THREE.MeshStandardMaterial;
  /** front and rear pair */
  private wheels: THREE.InstancedMesh[] = []; private hubs = [0, 1, 2, 3].map(() => new THREE.Matrix4()); private a = one([0, 0, 0, 0]); private b = one([0, 0, 0, 0]); private c = one([.55, .8, 1, .86]); private wa: THREE.InstancedBufferAttribute; private wb: THREE.InstancedBufferAttribute; private wc: THREE.InstancedBufferAttribute;
  private array: THREE.DataArrayTexture; private u: CarUniforms; private disposables: { dispose(): void }[] = []; private team = ''; private t = 0; private size: number;
  /** the brush: where along the car it is, how bright, which of the two coats is the new one */
  private wipe = { value: new THREE.Vector3(-9, 0, 0) }; private coats = [{ value: new THREE.Vector4() }, { value: new THREE.Vector4() }]; private brush = { value: new THREE.Color() }; private rims = [new THREE.Color(), new THREE.Color()]; private rimT = 9;
  private hot = { value: new THREE.Vector4(0, 0, 0, 0) }; private lift = 0; private body2 = { m: new THREE.Matrix4(), off: new THREE.Vector3() };
  /** dust, chips and scratches, grime low down */
  readonly worn = { value: new THREE.Vector4(1, 1, 1, 0) };
  /** steering offset in radians, for a little life on the turntable */
  steer = .20;
  /** goes up whenever the car looks different from before: other parts, paint, places, lamps */
  rev = 0;
  /** something on it is moving by itself: the brush, a part that slides into place */
  get stirring(): boolean { return this.wipe.value.y > 0 || this.snap.value.y > 0 || this.rimT < 1; }
  /** the rain light at the back breathes: how bright it is */
  get lamp(): number { return this.c.getX(0); }
  /** 0 = the engine cover is on, 1 = it hangs beside the car */
  cover = 0;
  constructor(tier: QualityTier = 'high') {
    const S = (this.size = tier === 'low' ? 1536 : 2048);
    this.array = new THREE.DataArrayTexture(new Uint8Array(S * S * 8), S, S, 2); const t = this.array; t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    this.u = { uLivery: { value: t }, uFinish: { value: Array.from({ length: 12 }, () => new THREE.Vector4(.26, 0, 1, 0)) }, uDash: { value: dashTexture() }, uTime: { value: 0 }, uDrops: { value: 0 }, ...streetUniforms() };
    const look = { uGrain: { value: grainTexture() }, uSticker: { value: stickerTexture() }, uWorn: this.worn };
    const bm = (this.mat = this.brushed(bodyMaterial(tier === 'low' ? 'medium' : 'ultra', this.u, { coat: tier !== 'low', hero: look }))), wt = wheelTextures(tier === 'low' ? 'medium' : 'high'), wm = this.scanned(wheelMaterial({ uWheel: { value: wt.map }, uWheelAvg: { value: wt.avg } }, { ...look, uSide: { value: flankTexture() } }));
    const cc = new THREE.Color('#ff3b30'), w4 = (v: number[]) => [...v, ...v, ...v, ...v];
    // the four wheels share their numbers: the front pair reads the first two rows, the rear pair the other two
    this.wa = one([.35, 0, 0, .05, -.9, 0, 0, .05, 1.2, 0, 0, .05, -.2, 0, 0, .05]); this.wb = one(w4([cc.r, cc.g, cc.b, 0])); this.wc = one(w4([1, 1, 1, 0]));
    for (const q of ASSEMBLIES) { this.parts.set(q.id, { meshes: [], off: null }); this.group.add(this.mesh(q.id)); }
    for (const k of [0, 1]) {
      const g = toGeometry(wheel(k ? .19 : .15)), half = (a: THREE.InstancedBufferAttribute) => { const h = new THREE.InstancedBufferAttribute((a.array as Float32Array).subarray(k * 8, k * 8 + 8), 4); h.setUsage(THREE.DynamicDrawUsage); this.halves.push(h); return h; };
      g.setAttribute('iA', half(this.wa)); g.setAttribute('iB', half(this.wb)); g.setAttribute('iC', half(this.wc)); const m = new THREE.InstancedMesh(g, wm, 2); m.name = k ? 'car-wheels-rear' : 'car-wheels-front'; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.wheels.push(m); this.group.add(m); this.disposables.push(g, m);
    }
    this.disposables.push(bm, wm, t); this.build(stockFit()); this.pose(0, null);
  }
  /** one more mesh of a part, in the paint of the car; it changes along with what is fitted. Not to be drawn before it has a shape: three would compile the paint without smooth normals, and keep it so */
  private mesh(id: AssemblyId): THREE.InstancedMesh {
    const slab = this.parts.get(id)!, m = new THREE.InstancedMesh(slab.meshes[0]?.geometry ?? new THREE.BufferGeometry(), this.mat, 1); m.name = 'car-' + id; m.setMatrixAt(0, new THREE.Matrix4()); m.castShadow = !HIDDEN.includes(id); m.receiveShadow = true; m.frustumCulled = false; m.visible = !!m.geometry.index; slab.meshes.push(m); this.disposables.push(m); return m;
  }
  /** makes what this kit needs and the car does not have yet. A worker does it where there is one, so that nothing stutters; the answers come in the order of the questions */
  private build(f: Fit) {
    if (this.worker === undefined) try {
      const w = (this.worker = new Worker(new URL('./hero/worker.ts', import.meta.url), { type: 'module' })); w.onmessage = (e: MessageEvent<[AssemblyId, MeshData][]>) => { this.asked--; this.wear(e.data); };
      w.onerror = (e) => { e.preventDefault(); w.terminate(); if (this.worker !== w) return; this.worker = null; this.asked = 0; this.build(fitOf(this.code)); };
    } catch { this.worker = null; }
    if (this.worker) { this.asked++; this.worker.postMessage({ fit: f, inside: this.inside }); } else this.wear((this.hero ??= new HeroParts()).fit(f, this.inside));
  }
  private worker: Worker | null | undefined; private hero: HeroParts | null = null; private asked = 0;
  /** nothing is being made: the car stands there complete */
  get ready(): boolean { return !this.asked; }
  private wear(made: Iterable<[AssemblyId, MeshData]>) {
    if (this.snap.value.x) this.snap.value.y = 1; // the new piece starts to slide when it is there
    for (const [id, data] of made) {
      const g = toGeometry(data), slab = this.parts.get(id)!, old = slab.meshes[0].geometry; g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c); for (const m of slab.meshes) { m.geometry = g; m.visible = true; } old.dispose();
    }
    this.place();
  }
  /** all the parts the car can be taken into (hero/index.ts has their names and the way they come off) */
  get assemblies(): AssemblyId[] { return [...this.parts.keys()]; }
  /** puts a part somewhere else, relative to its place on the car; null = back on */
  move(id: AssemblyId, off: THREE.Matrix4 | null) { const q = this.parts.get(id); if (q) { q.off = off ? (q.off ?? new THREE.Matrix4()).copy(off) : null; this.place(); } }
  /** the picture of the car in the floor, and its shadow, do without what sits behind other things */
  mirror(on: boolean) { for (const id of HIDDEN) for (const m of this.parts.get(id)!.meshes) m.layers.set(on ? 31 : 0); }
  private place() {
    this.rev++;
    const m = this.body2.m, base = new THREE.Matrix4().makeTranslation(0, this.lift, 0);
    for (const a of ASSEMBLIES) { const q = this.parts.get(a.id)!, o = q.meshes[0]; m.copy(base); if (q.off) m.multiply(q.off); if (a.hub !== undefined) m.multiply(this.hubs[a.hub]); o.setMatrixAt(0, m); o.instanceMatrix.needsUpdate = true; o.visible = !!o.geometry.index && (!a.inner || (this.inside && !this.lent.has(a.id))); }
  }
  private inside = false; private lent = new Set<AssemblyId>();
  /** shows what the covers hide. It is made the first time it is asked for */
  open(on: boolean) { if (on === this.inside) return; this.inside = on; if (on) this.build(fitOf(this.code)); this.place(); }
  /** somebody else shows this part for now (the workshop its engine, which it can take apart and heat up) */
  lend(id: AssemblyId, away: boolean) { if (away) this.lent.add(id); else this.lent.delete(id); this.place(); }
  /** what is bolted on (data/parts.ts, kitCode). A piece that changes while one looks slides into place and lights up */
  private code = 0; private snap = { value: new THREE.Vector2(0, 0) };
  setKit(code: number, live = true) {
    const was = this.code; if (code === was) return; this.code = code; this.b.setY(0, 2 * code); this.b.needsUpdate = true; this.build(fitOf(code));
    for (let w = 0; w < 4; w++) this.wb.setW(w, 2 * brakesOf(code)); this.touch();
    const slots = SLOTS.map((_, i) => i).filter((i) => fittedOf(code, SLOTS[i]) !== fittedOf(was, SLOTS[i])); this.snap.value.set(live && slots.length === 1 ? slots[0] + 1 : 0, 1);
  }
  /** a spare nose in the same paint, for the stand in the workshop */
  spare(): THREE.Object3D { return this.copy(['nose', 'frontWing']); }
  driver(): THREE.Object3D { return this.copy(['driver']); }
  private copy(ids: AssemblyId[]): THREE.Object3D { const g = new THREE.Group(); for (const id of ids) { const m = this.mesh(id); m.castShadow = m.receiveShadow = false; g.add(m); } return g; }
  /** the paint that is on right now, for the parts on the bench */
  paint() { const n = this.size * this.size * 4, k = this.wipe.value.z; return { data: (this.array.image as { data: Uint8Array }).data.subarray(k * n, (k + 1) * n), size: this.size, finish: this.coats[k].value, primary: this.two[0], accent: this.two[1] }; }
  /** changes with the paint, empty while there is none */
  get coat(): string { return this.team; } private two: [string, string] = ['#fff', '#fff'];
  /** new paint runs over the car from the nose to the tail, with a wet edge of light */
  private brushed(m: THREE.MeshStandardMaterial) {
    const base = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => {
      base.call(m, s, r); Object.assign(s.uniforms, { uSnap: this.snap, uWipe: this.wipe, uCoatA: this.coats[0], uCoatB: this.coats[1], uBrush: this.brush });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uSnap; varying float vSnap;')
        .replace('vec3 transformed = kP;', 'vSnap = aPart.z + aPart.w > 0.0 && floor(aPart.y * 255.0 + 0.5) == uSnap.x ? uSnap.y : 0.0; vec3 transformed = kP; if (vSnap > 0.0) { float e = vSnap * vSnap * vSnap; if (uSnap.x == 2.0) transformed.z += 0.16 * e; else if (uSnap.x == 3.0) transformed.y += 0.14 * e; else if (uSnap.x == 1.0) transformed.z -= 0.12 * e; }');
      s.fragmentShader = s.fragmentShader.replace(/\bvF\.([xyz])/g, 'wF.$1').replace('#include <common>', '#include <common>\nuniform vec3 uWipe, uBrush; varying float vSnap; uniform vec4 uCoatA, uCoatB; vec4 wF;')
        .replace('diffuseColor.rgb = texture(uLivery, vL).rgb;', 'float wd = vO.z + vO.y * 0.21 - uWipe.x, wn = step(0.0, wd); float wl = mix(1.0 - uWipe.z, uWipe.z, wn); wF = wl < 0.5 ? uCoatA : uCoatB; diffuseColor.rgb = texture(uLivery, vec3(vL.xy, wl)).rgb;')
        .replace('totalEmissiveRadiance = cGlow;', 'totalEmissiveRadiance = cGlow + vec3(0.9, 0.95, 1.0) * vSnap * vSnap * 0.9 + uBrush * uWipe.y * (exp(-max(wd, 0.0) * 9.0) * wn * 0.55 + exp(-abs(wd) * 55.0) * 2.2);').replace('vec4 wF;', 'vec4 wF; float wd = 9.0, wn = 1.0;').replace('float wd = vO.z', 'wd = vO.z').replace('- uWipe.x, wn = step', '- uWipe.x; wn = step');
    };
    m.customProgramCacheKey = () => key + '-room'; return m;
  }
  /** the tyres through a heat camera: hot shoulders and spots while they are bad, one even green when they are good */
  private scanned(m: THREE.MeshStandardMaterial) {
    const base = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      base.call(m, s, r); s.uniforms.uHot = this.hot;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 uHot; vec3 heatRamp(float t){ vec3 c = mix(vec3(0.02, 0.01, 0.16), vec3(0.03, 0.10, 0.75), smoothstep(0.0, 0.22, t)); c = mix(c, vec3(0.02, 0.62, 0.42), smoothstep(0.22, 0.44, t)); c = mix(c, vec3(0.62, 0.78, 0.04), smoothstep(0.50, 0.64, t)); c = mix(c, vec3(1.0, 0.36, 0.01), smoothstep(0.62, 0.78, t)); c = mix(c, vec3(1.0, 0.03, 0.02), smoothstep(0.78, 0.92, t)); return mix(c, vec3(1.0, 0.75, 0.55), smoothstep(0.96, 1.15, t)); }`)
        .replace('if (wet > 0.01 && kind != 4.0)', `if (uHot.x > 0.002) {
  float ac = vO.x / 0.15, an = atan(vO.y, vO.z), bad = 1.0 - uHot.y, T = 0.16 + 0.10 * smoothstep(0.10, 0.23, rad);
  if (kind <= 1.0) T = mix(0.34, 0.50, smoothstep(0.25, 0.34, rad)) + step(kind, 0.5) * (0.02 + bad * (0.50 * smoothstep(0.35, 1.0, abs(ac + 0.12)) + 0.14 * sin(an * 5.0 + ac * 3.0) + 0.10 * sin(an * 13.0 - ac * 5.0) * smoothstep(0.2, 0.9, abs(ac)))) + step(0.5, kind) * bad * 0.20 * smoothstep(0.27, 0.34, rad);
  float edge = vO.y + 0.36 - uHot.z, scan = uHot.x * step(edge, 0.0); vec3 th = heatRamp(T); diffuseColor.rgb = mix(diffuseColor.rgb, th * 0.30, scan); cRough = mix(cRough, 0.62, scan); cMetal *= 1.0 - scan; cGlow = mix(cGlow, th * 0.42, scan) + vec3(0.6, 0.9, 1.0) * exp(-abs(edge) * 160.0) * uHot.w * 1.6;
}
if (wet > 0.01 && kind != 4.0)`);
    };
    m.customProgramCacheKey = () => 'flash-car-wheel-room'; return m;
  }
  /** car up on its jacks, wheels off their hubs */
  pose(lift: number, off: ((w: number, o: THREE.Vector3) => boolean) | null) {
    this.lift = lift; const m = this.body2.m, q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3(), o = this.body2.off, st = off ? 0 : this.steer;
    for (let w = 0; w < 4; w++) {
      const f = w < 2, sg = w % 2 ? -1 : 1, H = HUB[f ? 0 : 1]; e.set(0, (f ? st : 0) + (sg < 0 ? Math.PI : 0), f ? .045 : .018); p.set(sg * H[0], H[1] + lift, H[2]);
      // what the wheel sits on turns with it about the same point
      this.hubs[w].compose(s.set(sg * H[0], H[1], H[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f ? st : 0, sg * (f ? .045 : .018), 'YXZ')), new THREE.Vector3(1, 1, 1)).multiply(m.makeTranslation(-sg * H[0], -H[1], -H[2]));
      if (off?.(w, o)) { p.x += sg * o.x; p.y += o.y - lift * Math.min(1, o.x * 1.6); p.z += o.z; } this.wheels[w >> 1].setMatrixAt(w & 1, m.compose(p, q.setFromEuler(e), s.set(1, 1, 1)));
    }
    for (const o of this.wheels) o.instanceMatrix.needsUpdate = true; this.a.setW(0, st * 5); this.a.needsUpdate = true; this.place();
  }
  /** `k` heat camera on, `even` 0..1 how evenly they warm up, `turn` radians since the last frame */
  heat(k: number, even: number, turn: number) {
    this.hot.value.set(k > .002 ? 1 : 0, even, k * .80, 4 * k * (1 - k)); if (turn) { for (let w = 0; w < 4; w++) this.wa.setX(w, this.wa.getX(w) + turn); this.touch(); }
  }
  /** compound on the wheels, how worn */
  tyre(c: [number, number, number], wear: number) { if (this.wb.getX(0) === Math.fround(c[0]) && this.wb.getY(0) === Math.fround(c[1])) return; for (let w = 0; w < 4; w++) { this.wb.setXYZ(w, ...c); this.wa.setW(w, wear); } this.touch(); }
  private halves: THREE.InstancedBufferAttribute[] = []; private touch() { this.rev++; for (const h of this.halves) h.needsUpdate = true; }
  /** `brush`: the new colours are painted on while you watch, else they are simply there */
  setTeam(teamId: string, seat: 0 | 1, look?: Look, brush = false): void {
    const t = dress(teamById(teamId), look), key = teamId + JSON.stringify(look);
    if (key !== this.team) {
      const n = brush && this.team ? 1 - this.wipe.value.z : this.wipe.value.z; this.team = key; this.two = [t.primary, t.accent]; (this.array.image as { data: Uint8Array }).data.set(livery({ team: t, drivers: [t.drivers[0], t.drivers[1]] }, this.size, false, true), n * this.size * this.size * 4); this.array.addLayerUpdate(n); this.array.needsUpdate = true;
      this.coats[n].value.copy(finishOf(t)); this.color.set(t.ui); this.rims[0].setRGB(this.wc.getX(0), this.wc.getY(0), this.wc.getZ(0)); this.rims[1].set(rim(t, look)); this.wipe.value.z = n;
      if (brush) { this.wipe.value.set(3.3, 1, n); this.brush.value.set(look?.paint || t.primary).lerp(new THREE.Color('#fff'), .35); this.rimT = 0; } else { this.wipe.value.set(-9, 0, n); this.rimT = 9; this.setRims(1); }
    }
    this.a.setY(0, seat); this.a.needsUpdate = true; this.rev++;
  }
  private setRims(k: number) { const [a, b] = this.rims; for (let i = 0; i < 4; i++) this.wc.setXYZ(i, a.r + (b.r - a.r) * k, a.g + (b.g - a.g) * k, a.b + (b.b - a.b) * k); this.touch(); }
  update(dt: number): void {
    this.t += dt; this.u.uTime.value = this.t; this.c.setX(0, .12 + .10 * Math.sin(this.t * 1.6)); this.c.needsUpdate = true;
    this.snap.value.y = Math.max(0, this.snap.value.y - dt * 2.6);
    const w = this.wipe.value; if (w.y) { w.x -= dt * 13; if (w.x < -3) { w.y = 0; w.x = -9; } } if (this.rimT < 1) { this.rimT = Math.min(1, this.rimT + dt * 4.5); this.setRims(this.rimT); }
    // the cover: up first, then over to the far side
    const k = clamp01(this.cover); if (k !== this.was) { this.was = k; const up = smoothstep(0, .55, k), out = smoothstep(.3, 1, k), e = new THREE.Euler(-.10 * out, .22 * out, .34 * out, 'YXZ'); this.move('cover', k ? this.body2.m.compose(new THREE.Vector3(-1.45 * out, .62 * up + .28 * out, .15 * out), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1)) : null); }
  }
  private was = 0;
  dispose(): void { this.worker?.terminate(); this.worker = null; this.group.removeFromParent(); for (const q of this.parts.values()) q.meshes[0].geometry.dispose(); for (const d of this.disposables) d.dispose(); }
}
