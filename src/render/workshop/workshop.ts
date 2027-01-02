/**
 * The workshop round the car in the menus. It hangs in car space, so the camera can walk round the car and the room stays put.
 * Built on the first visit. What it shows of the car follows the career: another power unit per level, tyres seen through a heat camera, a crew that really does the stop.
 */
import * as THREE from 'three';
import { clamp01, damp } from '../../core/math';
import type { CarState, Compound, QualityTier, TeamDef } from '../../core/types';
import { COMPOUNDS } from '../../data/teams';
import { wheelData, wheelTextures } from '../car/assets';
import { PitCrew } from '../car/crew';
import { toGeometry, wheelMaterial } from '../car/material';
import type { ShowroomCar } from '../car/showroom';
import type { Kit, Slot } from '../../data/parts';
import { roomGeometry, shopMaterial, ShopPrint, type ShopUniforms } from './set';
import { unitGeometry } from './unit';

export type ShopPart = Slot | 'tyres' | 'crew' | 'paint' | 'wheel' | 'helmet';
export interface ShopLevels { tyres: number; crew: number; /** seconds a stop takes with this crew */ stop: number }
/** the watch on the stop, for the screen: seconds so far, whether it runs */
export interface StopWatch { t: number; run: boolean; done: boolean }

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'), O = new THREE.Vector3();
const rgb = (h: string): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const TYRES = Object.fromEntries(Object.entries(COMPOUNDS).map(([k, v]) => [k, rgb(v.color)])) as Record<Compound, [number, number, number]>;
const ANY = { intersectsSphere: () => true } as unknown as THREE.Frustum;
const RACK: Compound[] = ['S', 'S', 'M', 'M', 'H', 'I', 'I', 'W', 'S', 'M'];
const channel = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };

export class Workshop {
  readonly group = new THREE.Group();
  readonly env: THREE.WebGLRenderTarget;
  /** the five lamps, 0..1; the floor uses them too */
  readonly lit = new Float32Array(5);
  readonly print = new ShopPrint();
  readonly watch: StopWatch = { t: 0, run: false, done: false };
  private u: ShopUniforms; private uUnit: ShopUniforms; private mat: THREE.MeshStandardMaterial; private uMat: THREE.MeshStandardMaterial; private room: THREE.Mesh; private unit: THREE.Mesh; private units: (THREE.BufferGeometry | undefined)[] = [];
  private rack: THREE.InstancedMesh; private held: THREE.InstancedMesh; private hA = channel(4); private hB = channel(4); private hC = channel(4); private feet: THREE.InstancedMesh;
  private crew: PitCrew; private driver: CarState; private people = false; private wantPeople = false; private dark = 0; private clock = 0; private after = 0;
  private t = 0; private on = 0; private part: ShopPart | null = null; private lv: ShopLevels = { tyres: 0, crew: 0, stop: 2.35 }; private power = -1; private heat = 0; private spin = 0; private lift = 0; private fitT = 9; private even = 0; private trash: { dispose(): void }[] = [];

  constructor(renderer: THREE.WebGLRenderer, tier: QualityTier, private car: ShowroomCar, studio: THREE.Texture) {
    this.u = { uLit: { value: this.lit }, uAtlas: { value: this.print.texture }, uTeam: { value: new THREE.Color('#fff') }, uTrim: { value: new THREE.Color('#fff') }, uFit: { value: 99 }, uHeat: { value: 0 }, uKey: { value: 0 }, uLampK: { value: 1 } };
    this.uUnit = { ...this.u, uFit: { value: 99 }, uHeat: { value: 0 }, uKey: { value: .7 } };
    this.mat = shopMaterial(this.u); this.uMat = shopMaterial(this.uUnit);
    const g = roomGeometry(); this.room = new THREE.Mesh(g, this.mat); this.room.name = 'workshop'; this.unit = new THREE.Mesh(undefined, this.uMat); this.unit.name = 'power-unit'; this.unit.castShadow = this.unit.receiveShadow = tier !== 'low'; this.unit.frustumCulled = false;
    this.group.add(this.room, this.unit); this.group.visible = false;
    // tyres in the rack and in the hands of the crew: the real ones, a detail step down
    const wt = wheelTextures(tier === 'low' ? 'medium' : 'high'), wm = wheelMaterial({ uWheel: { value: wt.map }, uWheelAvg: { value: wt.avg } }), wheels = (n: number, a: THREE.InstancedBufferAttribute, b: THREE.InstancedBufferAttribute, c: THREE.InstancedBufferAttribute) => {
      const w = toGeometry(wheelData(1)); w.setAttribute('iA', a); w.setAttribute('iB', b); w.setAttribute('iC', c); const m = new THREE.InstancedMesh(w, wm, n); m.frustumCulled = false; this.trash.push(w, m); this.group.add(m); return m;
    };
    const a = channel(10), b = channel(10), c = channel(10); this.rack = wheels(10, a, b, c);
    RACK.forEach((k, i) => { const y = i < 5 ? .44 : 1.24, r = i % 5; E.set(0, 0, Math.PI * 0); this.rack.setMatrixAt(i, M.compose(P.set(-5.84, y + .03, .86 + r * .70), Q.setFromEuler(E), SC.set(1.05, .94, .94))); a.setXYZW(i, i * 1.7, 0, 0, i > 7 ? .8 : .03); b.setXYZW(i, ...TYRES[k], k === 'W' ? 1 : k === 'I' ? .5 : 0); c.setXYZW(i, .3, .3, .32, 0); });
    this.held = wheels(4, this.hA, this.hB, this.hC); this.held.visible = false; this.trash.push(wm);
    const nose = car.spare(); nose.position.set(2.3, .46, -7.62); this.group.add(nose);
    this.crew = new PitCrew(this.group, tier); this.crew.mesh.receiveShadow = false; this.crew.side = 1;
    this.driver = { id: 0, x: 0, y: 0, z: 0, yaw: 0, roadPitch: 0, roadRoll: 0, compound: 'M', retired: false, pit: { phase: 'none', next: 'S', t: 0, total: 2.35, stops: 0, history: [] } } as unknown as CarState;
    // where the shoes touch the floor
    const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, vertexShader: 'varying vec2 q; void main(){ q = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 q; void main(){ float d = length(q) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - smoothstep(0.0, 1.0, d))); }' }), fg = new THREE.PlaneGeometry(.62, .62).rotateX(-Math.PI / 2);
    this.feet = new THREE.InstancedMesh(fg, fm, 32); this.feet.frustumCulled = false; this.feet.visible = false; this.group.add(this.feet); this.trash.push(fg, fm, this.feet, g, this.mat, this.uMat, this.print);
    this.env = this.bake(renderer, studio); this.trash.push(this.env);
  }
  /** what the paint mirrors in here: the room itself, seen from where the car stands */
  private bake(renderer: THREE.WebGLRenderer, studio: THREE.Texture) {
    const s = new THREE.Scene(), p = new THREE.PMREMGenerator(renderer), m = new THREE.Mesh(this.room.geometry, this.mat); s.environment = studio; s.environmentIntensity = .15; this.lit.fill(1.9); s.add(m);
    // two big soft lights that only the paint sees: one from the open side, one low along the flank
    const soft = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), sq = new THREE.PlaneGeometry(1, 1), box = (x: number, y: number, z: number, w: number, h: number, v: number) => { const q = new THREE.Mesh(sq, soft.clone()); (q.material as THREE.MeshBasicMaterial).color.setScalar(v); q.position.set(x, y, z); q.scale.set(w, h, 1); q.lookAt(0, .8, 0); s.add(q); this.trash.push(q.material as THREE.Material); };
    box(5.6, 1.9, 4.6, 6, 1.5, 2.6); box(6, 1.2, -1.6, 5, .9, 1.9); box(0, 1.5, 7, 5, 1.2, 2.2); box(5.2, 2.6, -5.4, 4, .8, 2.4); this.trash.push(soft, sq);
    const rt = p.fromScene(s, .01, .1, 40, { position: new THREE.Vector3(0, 1.0, .2) }); p.dispose(); this.lit.fill(0); return rt;
  }
  /** the floor is about to look at the room */
  mirror(on: boolean) { this.u.uLampK.value = on ? .16 : 1; }
  setTeam(t: TeamDef) { this.u.uTeam.value.set(t.primary); this.u.uTrim.value.set(t.accent); this.print.sign(t); (this.driver as { team: TeamDef }).team = t; }
  /** what the camera is going to look at, and how good it is by now */
  show(part: ShopPart | null, lv: ShopLevels, kit: Kit) {
    const again = part !== this.part, power = +kit.engine.slice(6); if (power !== this.power) { const swap = this.power >= 0 && part === 'engine'; this.build((this.power = power)); if (swap) this.fit('engine'); } this.lv = { ...lv }; this.part = part; this.wantPeople = part === 'crew';
    if (again && part === 'crew') this.after = 0;
  }
  private build(l: number) { this.unit.geometry = this.units[l] ??= unitGeometry(l); }
  /** the new part goes in */
  fit(part: ShopPart) {
    if (part === 'engine') { this.fitT = 0; this.uUnit.uFit.value = 0; }
    else if (part === 'crew') { this.clock = 0; this.after = 0; this.people = false; this.dark = 1; }
    else if (part === 'tyres') this.fitT = 0;
  }
  /** `on`: how far the room is there, 0..1. `since`: seconds since its lights were asked for */
  update(dt: number, on: number, since: number): void {
    this.on = on; this.group.visible = on > 0; if (!on) return; this.t += dt; const car = this.car;
    // people do not walk in: the lights go, and when they come back everybody is in place
    if (this.wantPeople !== this.people) { this.dark = Math.min(1, this.dark + dt * 9); if (this.dark >= 1) { this.people = this.wantPeople; this.start(); } } else this.dark = Math.max(0, this.dark - dt * 4.5);
    for (let i = 0; i < 5; i++) { const k = clamp01((since - .05 - i * .07) * 12), f = k < 1 && k > 0 ? .5 + .5 * Math.sin(since * 120 + i) ** 2 : 1; this.lit[i] = k * f * (1 - .94 * this.dark); }
    // engine: the cover goes up on its straps, the unit is there to be looked at
    const eng = this.part === 'engine'; this.lift = damp(this.lift, eng ? 1 : 0, eng ? 4.2 : 6.5, dt); if (!eng && this.lift < .004) this.lift = 0; car.cover = this.lift; const up = this.lift > 0; if (up !== this.unit.visible) { car.lend('engine', up); car.open(up); } this.unit.visible = up;
    this.fitT += dt; const f = this.fitT; if (eng) { this.uUnit.uFit.value = f < 2 ? f * 4.6 : 99; }
    this.uUnit.uHeat.value = damp(this.uUnit.uHeat.value, eng ? (f > 1.25 && f < 3.4 ? 1.5 : [.0, .10, .10, .05, .45][this.power] * (1 + .25 * Math.sin(this.t * 2.1))) : 0, 3, dt);
    // tyres: a heat camera on the rubber, and how even it is
    const hot = this.part === 'tyres'; this.heat = damp(this.heat, hot ? 1 : 0, 5, dt); this.spin = damp(this.spin, hot ? (f < 1.4 ? 26 : 5.5) : 0, 2.6, dt); this.even = damp(this.even, this.lv.tyres / 3, 2.2, dt); car.heat(this.heat, this.even, this.spin * dt);
    this.stop(dt);
  }
  /** everybody ready, tyres in hand */
  private start() { const p = this.driver.pit; this.clock = 0; this.after = 0; p.phase = this.people ? 'box' : 'none'; p.t = 0; this.watch.t = 0; this.watch.run = this.watch.done = false; this.driver.compound = 'M'; p.next = 'S'; p.history = [{ compound: 'M' }] as never; this.crew.reset(); }
  private stop(dt: number) {
    const c = this.driver, p = c.pit, car = this.car; this.held.visible = this.feet.visible = this.people;
    if (!this.people) { this.crew.mesh.visible = false; this.held.count = 0; car.pose(0, null); this.watch.run = false; return; }
    this.clock += dt; const go = this.clock - 1.15; p.total = this.lv.stop;
    if (p.phase === 'box') { p.t = Math.max(0, Math.min(p.total, go)); this.watch.t = p.t; this.watch.run = go > 0; if (go >= p.total) { p.phase = 'release' as never; c.compound = 'S'; this.watch.t = p.total; this.watch.run = false; this.watch.done = true; } }
    else { this.after += dt; if (this.after > .5 && this.after - dt <= .5) p.phase = 'none'; if (this.after > 8.5) { this.dark = Math.min(1, this.dark + dt * 14); if (this.dark >= .99) this.start(); } }
    this.crew.update(this.after > 3.4 ? 0 : dt, [c]);
    this.crew.prepare(O.set(0, 0, 0), ANY, this.sink, TYRES); this.sink.n = 0; this.held.count = 4; this.held.instanceMatrix.needsUpdate = this.hA.needsUpdate = this.hB.needsUpdate = this.hC.needsUpdate = true;
    const fresh = this.crew.swapped(c) || p.phase !== 'box', cm = TYRES[fresh ? 'S' : 'M']; car.tyre(cm, fresh ? .02 : .55);
    const lift = this.crew.lift(c); car.pose(lift, (w, o) => this.crew.wheelOffset(c, w, o));
    let n = 0; this.crew.shoes((x, z) => { if (n < 32) this.feet.setMatrixAt(n++, M2.makeTranslation(x, .004, z)); }); this.feet.count = n; this.feet.instanceMatrix.needsUpdate = true;
  }
  private sink = { n: 0, push: (m: Float32Array, mo: number, a: Float32Array, b: Float32Array, c: Float32Array, o: number) => { const i = this.sink.n++; if (i > 3) return; (this.held.instanceMatrix.array as Float32Array).set(m.subarray(mo, mo + 16), i * 16); (this.hA.array as Float32Array).set(a.subarray(o, o + 4), i * 4); (this.hB.array as Float32Array).set(b.subarray(o, o + 4), i * 4); (this.hC.array as Float32Array).set(c.subarray(o, o + 4), i * 4); } };
  dispose() { this.group.removeFromParent(); this.crew.dispose(); for (const g of this.units) g?.dispose(); for (const d of this.trash) d.dispose(); }
}
