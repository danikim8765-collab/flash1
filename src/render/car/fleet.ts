import * as THREE from 'three';
import { damp } from '../../core/math';
import { COMPOUNDS, TEAMS } from '../../data/teams';
import { brakesOf } from '../../data/parts';
import type { CameraMode, CarState, Compound, Piece, QualityTier, WeatherState } from '../../core/types';
import { HURT, type DamageModel } from '../../sim/damage';
import { CAR } from '../../sim/spec';
import type { Track } from '../../track/track';
import { atlasSize, blobTexture, bodyData, dashTexture, finishOf, livery, liveryArray, loadFonts, wheelData, wheelTextures, type TeamSlot } from './assets';
import type { Lod } from './body';
import { PitCrew } from './crew';
import { Ghost, type GhostPose } from './ghost';
import type { StreetLight } from '../engine/world';
import { bodyDepth, bodyMaterial, streetUniforms, toGeometry, wheelMaterial, type CarUniforms, type WheelUniforms } from './material';
import { WHEEL_HW } from './wheel';
import { followLook, handsFor, wheelYaw } from './steer';
import { Wreck, looseParts } from './wreck';

const RF = CAR.wheelRadiusF;
const WX = [CAR.trackF / 2, -CAR.trackF / 2, CAR.trackR / 2, -CAR.trackR / 2], WZ = [CAR.a, CAR.a, -CAR.b, -CAR.b], WW = [.30, .30, .38, .38], CAMBER = [.045, -.045, .018, -.018];
/** LOD0 radius, LOD0 count, LOD1 radius, shadow casters: near (LOD1 mesh) / total */
const BUDGET: Record<QualityTier, [number, number, number, number, number]> = { low: [6, 1, 22, 0, 0], medium: [13, 2, 32, 2, 12], high: [20, 5, 75, 5, 20], ultra: [32, 8, 120, 8, 24] };

/** One instanced mesh with per-instance vec4 channels, rewritten for every view. */
class Batch {
  readonly mesh: THREE.InstancedMesh; readonly a: Float32Array; readonly b: Float32Array; readonly c: Float32Array; private dd: Float32Array | null = null; private at: THREE.InstancedBufferAttribute[]; n = 0;
  constructor(g: THREE.BufferGeometry, m: THREE.Material, readonly cap: number, where = false) {
    this.mesh = new THREE.InstancedMesh(g, m, cap); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.matrixAutoUpdate = false;
    this.at = (where ? ['iA', 'iB', 'iC', 'iD'] : ['iA', 'iB', 'iC']).map((k) => { const q = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); return q; });
    [this.a, this.b, this.c] = this.at.map((q) => q.array as Float32Array); if (where) this.dd = this.at[3].array as Float32Array; this.mesh.count = 0;
  }
  push(m: Float32Array, mo: number, a: Float32Array, b: Float32Array, c: Float32Array, o: number, where?: Float32Array) {
    if (this.n >= this.cap) return;
    const i = this.n++, d = this.mesh.instanceMatrix.array as Float32Array; for (let k = 0; k < 16; k++) d[i * 16 + k] = m[mo + k];
    if (where && this.dd) for (let k = 0; k < 4; k++) this.dd[i * 4 + k] = where[o + k];
    for (let k = 0; k < 4; k++) { this.a[i * 4 + k] = a[o + k]; this.b[i * 4 + k] = b[o + k]; this.c[i * 4 + k] = c[o + k]; }
  }
  commit() {
    this.mesh.count = this.n; if (!this.n) return;
    const im = this.mesh.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, this.n * 16); im.needsUpdate = true;
    for (const q of this.at) { q.clearUpdateRanges(); q.addUpdateRange(0, this.n * 4); q.needsUpdate = true; }
  }
}
/** draws only into shadow maps: zero cost in the colour pass */
function shadowOnly(b: Batch) {
  const m = b.mesh; m.castShadow = true; m.receiveShadow = false; m.count = 0;
  m.onBeforeShadow = () => { m.count = b.n; }; m.onAfterShadow = () => { m.count = 0; };
}

const tmpM = new THREE.Matrix4(), tmpM2 = new THREE.Matrix4(), tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1), tmpE = new THREE.Euler(0, 0, 0, 'YXZ'), frustum = new THREE.Frustum(), sphere = new THREE.Sphere(new THREE.Vector3(), 3.3), camPos = new THREE.Vector3(), off = new THREE.Vector3(), col = new THREE.Color();
const ROAD_E = new THREE.Euler(0, 0, 0, 'YXZ');

/** Paint and model everything ahead of time so the loading bar can move. Optional: the constructor does whatever is missing. */
export async function preloadCars(cars: CarState[], tier: QualityTier, onProgress?: (p: number) => void): Promise<void> {
  await loadFonts();
  const slots = teamSlots(cars), size = atlasSize(tier), steps = slots.length + 4; let i = 0;
  const tick = async () => { onProgress?.(++i / steps); await new Promise((r) => setTimeout(r)); };
  bodyData(0); await tick(); bodyData(1); bodyData(2); await tick(); wheelData(0); wheelData(1); wheelData(2); await tick(); wheelTextures(tier); await tick();
  for (const s of slots) { livery(s, size); await tick(); }
}
function teamSlots(cars: CarState[]): TeamSlot[] {
  const out: TeamSlot[] = [];
  for (const c of cars) {
    let s = out.find((q) => q.team === c.team);
    if (!s) { const def = TEAMS.find((t) => t.id === c.team.id) ?? c.team; out.push((s = { team: c.team, drivers: [def.drivers[0], def.drivers[1]] })); }
    s.drivers[seatOf(c)] = c.driver;
  }
  return out;
}
const seatOf = (c: CarState): 0 | 1 => (c.team.drivers[1].number === c.driver.number ? 1 : 0);

export class CarFleet {
  readonly group = new THREE.Group();
  private readonly n: number;
  private bodyM: Float32Array; private wheelM: Float32Array; private blobM: Float32Array;
  private A: Float32Array; private B: Float32Array; private C: Float32Array; private D: Float32Array; private wA: Float32Array; private wB: Float32Array; private wC: Float32Array;
  private bodies: Batch[] = []; private wheels: Batch[] = []; private shBody: Batch[] = []; private shWheel: Batch[] = []; private blob: THREE.InstancedMesh;
  private lod: Int8Array; private order: Int16Array; private distSq: Float32Array;
  private glow: Float32Array; private flap: Float32Array; private dirt: Float32Array; private look: Float32Array; private blurW: Float32Array;
  private u: CarUniforms; private wu: WheelUniforms; private array: THREE.DataArrayTexture; private geos: THREE.BufferGeometry[] = []; private mats: THREE.Material[] = [];
  private wreck: Wreck; private depth: THREE.MeshDepthMaterial; private bits: Batch; private shBits: Batch | null = null; private pieces: readonly Piece[] = []; private pM = new Float32Array(HURT.pieces * 16); private pA = new Float32Array(HURT.pieces * 4); private pB = new Float32Array(HURT.pieces * 4); private pC = new Float32Array(HURT.pieces * 4); private pD = new Float32Array(HURT.pieces * 4);
  private crew: PitCrew; private ghost: Ghost | null = null; private time = 0; private drops = 0; private night = false;
  private compoundRGB: Record<Compound, [number, number, number]>;

  constructor(private scene: THREE.Scene, private cars: CarState[], readonly tier: QualityTier) {
    const n = (this.n = cars.length), slots = teamSlots(cars);
    this.array = liveryArray(slots, atlasSize(tier), tier === 'low' ? 1 : tier === 'medium' ? 4 : 8);
    this.u = { uLivery: { value: this.array }, uFinish: { value: Array.from({ length: 12 }, (_, i) => (slots[i] ? finishOf(slots[i].team) : new THREE.Vector4(.3, 0, 1, 0))) }, uDash: { value: dashTexture() }, uTime: { value: 0 }, uDrops: { value: 0 }, ...streetUniforms() };
    this.wreck = new Wreck(cars); this.u.uDmg.value = this.wreck.tex; this.depth = bodyDepth(this.u); this.mats.push(this.depth);
    const wt = wheelTextures(tier); this.wu = { uWheel: { value: wt.map }, uWheelAvg: { value: wt.avg } };
    const bm = bodyMaterial(tier, this.u), wm = wheelMaterial(this.wu); this.mats.push(bm, wm);
    // LOD1/2 never show enough surface for a second specular lobe
    const bmFar = (bm as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial ? bodyMaterial(tier, this.u, { coat: false }) : bm; if (bmFar !== bm) this.mats.push(bmFar);
    const geo = (d: ReturnType<typeof bodyData>) => { const g = toGeometry(d); this.geos.push(g); return g; };
    const recv = tier !== 'low', bg = BUDGET[tier];
    for (const l of [0, 1, 2] as Lod[]) {
      const b = new Batch(geo(bodyData(l)), l === 0 ? bm : bmFar, l === 0 ? Math.min(n, bg[1] + 2) : n, true); b.mesh.receiveShadow = recv && l < 2; b.mesh.name = 'car-body-' + l; this.bodies.push(b); this.group.add(b.mesh);
      const w = new Batch(geo(wheelData(l)), wm, (l === 0 ? Math.min(n, bg[1] + 2) : n) * 4 + (l === 1 ? 12 : 0)); w.mesh.receiveShadow = recv && l < 2; w.mesh.name = 'car-wheel-' + l; this.wheels.push(w); this.group.add(w.mesh);
    }
    // parts that came off
    const loose = looseParts(bodyData(tier === 'high' || tier === 'ultra' ? 0 : 1)); this.bits = new Batch(geo(loose), bmFar, HURT.pieces, true); this.bits.mesh.receiveShadow = recv; this.bits.mesh.name = 'car-parts'; this.group.add(this.bits.mesh);
    if (bg[4]) { const sm = new THREE.MeshBasicMaterial(); this.mats.push(sm); this.shBits = new Batch(geo(loose), sm, HURT.pieces); this.shBits.mesh.customDepthMaterial = this.depth; shadowOnly(this.shBits); this.shBits.mesh.name = 'car-shadow-parts'; this.group.add(this.shBits.mesh); }
    if (bg[4]) for (const l of [1, 2] as Lod[]) {
      const cap = l === 1 ? bg[3] : bg[4], sm = new THREE.MeshBasicMaterial(); this.mats.push(sm);
      const b = new Batch(geo(bodyData(l)), sm, Math.min(n, cap)), w = new Batch(geo(wheelData(l)), sm, Math.min(n, cap) * 4); shadowOnly(b); shadowOnly(w); b.mesh.customDepthMaterial = this.depth; b.mesh.name = 'car-shadow-' + l; w.mesh.name = 'car-shadow-wheel-' + l; this.shBody.push(b); this.shWheel.push(w); this.group.add(b.mesh, w.mesh);
    }
    // contact shadow
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1.35, 0, 3.35, 1.35, 0, 3.35, 1.35, 0, -2.75, -1.35, 0, -2.75]), 3)); q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)); q.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); q.setIndex([0, 2, 1, 0, 3, 2].reverse()); this.geos.push(q);
    const sm = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, opacity: tier === 'low' ? .92 : .8, side: THREE.DoubleSide }); this.mats.push(sm);
    this.blob = new THREE.InstancedMesh(q, sm, n + HURT.pieces); this.blob.frustumCulled = false; this.blob.renderOrder = 2; this.blob.matrixAutoUpdate = false; this.blob.name = 'car-contact'; this.blob.userData.noMirror = true; this.blob.count = 0; this.group.add(this.blob);

    const f = (k: number) => new Float32Array(n * k);
    this.bodyM = f(16); this.wheelM = f(64); this.blobM = f(16); this.A = f(4); this.B = f(4); this.C = f(4); this.D = f(4); this.wA = f(16); this.wB = f(16); this.wC = f(16);
    this.glow = f(2); this.flap = f(1); this.dirt = f(1); this.look = f(1); this.blurW = f(4); this.distSq = f(1); this.order = new Int16Array(n); this.lod = new Int8Array((n + 1) * n).fill(2);
    const rgb = (h: string): [number, number, number] => { col.set(h); return [col.r, col.g, col.b]; };
    this.compoundRGB = { S: rgb(COMPOUNDS.S.color), M: rgb(COMPOUNDS.M.color), H: rgb(COMPOUNDS.H.color), I: rgb(COMPOUNDS.I.color), W: rgb(COMPOUNDS.W.color) };
    cars.forEach((c, i) => {
      this.A[i * 4] = slots.findIndex((s) => s.team === c.team); this.A[i * 4 + 1] = seatOf(c);
      const ac = rgb(c.rim || (c.team.id === 'noctis' ? c.team.secondary : c.team.id === 'kestrel' ? c.team.primary : c.team.accent)); for (let w = 0; w < 4; w++) this.wC.set(ac, (i * 4 + w) * 4);
    });
    this.crew = new PitCrew(this.group, tier);
    scene.add(this.group);
  }

  /** poses from CarState. Call once per frame, before the views are prepared. `damage`: the parts that lie on the road */
  update(dt: number, weather: WeatherState, night: boolean, damage?: DamageModel): void {
    this.time += dt; this.u.uTime.value = this.time; this.night = night;
    this.drops = damp(this.drops, Math.min(1, weather.rain * 1.3), weather.rain > this.drops ? .5 : .12, dt); this.u.uDrops.value = this.drops;
    const wetTrack = Math.max(weather.wet * .8, weather.wetLine);
    this.crew.update(dt, this.cars);
    this.pieces = damage?.pieces ?? []; this.wreck.update(dt, this.cars, this.pieces);
    for (let i = 0; i < this.n; i++) {
      const c = this.cars[i], o4 = i * 4, A = this.A, B = this.B, C = this.C;
      if (this.track) { const t = this.track, k = t.idx(c.s); this.D[o4] = c.s; this.D[o4 + 1] = c.d; this.D[o4 + 2] = t.tx[k]; this.D[o4 + 3] = t.tz[k]; }
      this.look[i] = followLook(this.look[i], c, dt); this.pose(c, i);
      // ── body channels
      this.flap[i] = damp(this.flap[i], c.drsOpen ? 1 : 0, 16, dt); A[o4 + 2] = this.flap[i];
      A[o4 + 3] = handsFor(this.look[i], c.speed);
      B[o4] = this.wreck.row(i); B[o4 + 1] = 2 * (c.fit ?? 0); B[o4 + 2] = Math.max(this.drops * .9, weather.wet * .7);
      // dust and rubber build up over the race; rain washes some of it back off
      const speedK = Math.min(1, c.speed / 60), grass = c.offTrack ? 1 : 0;
      this.dirt[i] = Math.max(0, Math.min(1, this.dirt[i] + dt * (speedK * .0011 + grass * speedK * .12 + c.dirty * speedK * .002) - dt * weather.rain * .02 * this.dirt[i])); B[o4 + 3] = this.dirt[i];
      // rain light: flashes 4 Hz while harvesting, steady-fast in the wet and in the pit lane
      const flash = (this.time * 4.2 + i * .37) % 1 < .5 ? 1 : .06, harvest = c.speed > 14 && !c.boosting && (c.brake > .1 || c.throttle < .2 || (c.speed > 78 && c.battery < .05)), pitLane = c.pit.phase !== 'none' && c.pit.phase !== 'requested';
      C[o4] = c.retired ? 0 : wetTrack > .25 || weather.rain > .08 ? flash : harvest || pitLane ? flash * .85 : .012;
      C[o4 + 1] = c.rpm / CAR.redline; C[o4 + 2] = Math.max(0, Math.min(8, c.gear)) + 16 * Math.min(511, Math.round(c.speed * 3.6)) + 8192 * Math.max(0, Math.min(99, c.lap + 1)); C[o4 + 3] = c.battery;
      // ── brakes
      const work = c.brake * Math.min(1, c.speed / 55);
      for (let a = 0; a < 2; a++) { const g = this.glow[i * 2 + a], t = Math.min(1, work * (a ? .8 : 1.12)); this.glow[i * 2 + a] = damp(g, t, t > g ? 2.4 : .75, dt); }
      // ── wheels
      const fresh = this.crew.swapped(c), cmp = fresh ? c.pit.next : c.compound, cc = this.compoundRGB[cmp], groove = (cmp === 'W' ? 1 : cmp === 'I' ? .5 : 0) + 2 * brakesOf(c.fit ?? 0);
      for (let w = 0; w < 4; w++) {
        const o = (o4 + w) * 4, ang = c.wheelAngle[w] % (Math.PI * 2), rolling = Math.abs(c.u) * (1 - c.lock[w < 2 ? 0 : 1]) + (w > 1 ? c.spin * 14 : 0), bl = Math.min(1, Math.max(0, (rolling - 5) / 13));
        this.blurW[o4 + w] = damp(this.blurW[o4 + w], bl, 20, dt);
        this.wA[o] = w % 2 ? -ang : ang; this.wA[o + 1] = this.blurW[o4 + w]; this.wA[o + 2] = this.glow[i * 2 + (w >> 1)] * (this.night ? 1.25 : 1); this.wA[o + 3] = fresh ? .05 : Math.min(1, .12 + c.wear[w] * 1.15);
        this.wB[o] = cc[0]; this.wB[o + 1] = cc[1]; this.wB[o + 2] = cc[2]; this.wB[o + 3] = groove; this.wC[o + 3] = B[o4 + 2];
      }
    }
    this.layBits(damage?.now ?? 0, weather);
    this.ghost?.update(dt);
  }

  private pose(c: CarState, i: number) {
    // road frame
    ROAD_E.set(-c.roadPitch, c.yaw, -c.roadRoll); tmpQ.setFromEuler(ROAD_E); tmpP.set(c.x, c.y, c.z); tmpS.set(1, 1, 1); tmpM.compose(tmpP, tmpQ, tmpS);
    tmpM.toArray(this.blobM, i * 16);
    // wheels stay on the road; the jacks lift the whole car
    const lift = this.crew.lift(c);
    for (let w = 0; w < 4; w++) {
      const sgn = w % 2 ? -1 : 1, loose = this.crew.wheelOffset(c, w, off);
      // a bent wheel points somewhere else, leans in and wobbles as it turns
      const bent = c.dmg.wheel[w]; tmpE.set(bent ? bent * .35 * Math.sin(c.wheelAngle[w]) : 0, wheelYaw(w < 2 ? this.look[i] : 0, sgn, bent, c.wheelAngle[w]) + (w % 2 ? Math.PI : 0), (w % 2 ? -1 : 1) * CAMBER[w] + sgn * bent * .9); tmpQ.setFromEuler(tmpE);
      if (loose) tmpP.set(WX[w] + sgn * off.x, RF - .004 + lift * (1 - Math.min(1, off.x * 1.6)) + off.y, WZ[w] + off.z); else tmpP.set(WX[w], RF - .004 + lift + c.air[w >> 1], WZ[w]); tmpS.set(WW[w] / (WHEEL_HW * 2), 1, 1); tmpM2.compose(tmpP, tmpQ, tmpS).premultiply(tmpM); tmpM2.toArray(this.wheelM, (i * 4 + w) * 16);
    }
    tmpE.set(c.pitch, 0, -c.roll); tmpQ.setFromEuler(tmpE); tmpP.set(0, c.heave + lift, 0); tmpS.set(1, 1, 1); tmpM2.compose(tmpP, tmpQ, tmpS).premultiply(tmpM); tmpM2.toArray(this.bodyM, i * 16);
  }

  /** where the loose parts are: a matrix that carries them there from their place on the car */
  private layBits(now: number, weather: WeatherState) {
    for (let k = 0; k < this.pieces.length; k++) {
      const p = this.pieces[k], o = k * 4, car = this.cars.findIndex((c) => c.id === p.car), ahead = p.rest ? 0 : Math.max(0, Math.min(.01, now - p.t0 - p.steps / 120));
      tmpQ.set(p.q[0], p.q[1], p.q[2], p.q[3]); tmpP.set(p.x + p.vx * ahead, p.y + p.vy * ahead, p.z + p.vz * ahead); tmpS.set(1, 1, 1); tmpM.compose(tmpP, tmpQ, tmpS); tmpM2.makeTranslation(-p.c[0], -p.c[1], -p.c[2]); tmpM.multiply(tmpM2).toArray(this.pM, k * 16);
      for (let q = 0; q < 2; q++) this.pA[o + q] = this.A[car * 4 + q]; this.pB[o] = this.wreck.pieceRow(k); this.pB[o + 1] = 2 * (this.cars[car]?.fit ?? 0); this.pB[o + 2] = Math.max(this.drops * .9, weather.wet * .7); this.pB[o + 3] = .5;
      if (this.track) { const i = Math.max(0, p.ti); this.pD[o] = p.s; this.pD[o + 1] = p.d; this.pD[o + 2] = this.track.tx[i]; this.pD[o + 3] = this.track.tz[i]; }
    }
  }

  /** per view: LOD by apparent size, frustum culling, onboard visibility */
  prepareView(camera: THREE.PerspectiveCamera, focusCar: number, mode: CameraMode): void {
    const n = this.n, bg = BUDGET[this.tier], cars = this.cars, base = (focusCar >= 0 && focusCar < n ? focusCar + 1 : 0) * n;
    camera.updateMatrixWorld(); camPos.setFromMatrixPosition(camera.matrixWorld); tmpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(tmpM);
    const zoom = Math.tan((camera.fov * Math.PI) / 360) / Math.tan(Math.PI / 6);
    for (let i = 0; i < n; i++) { const c = cars[i], dx = c.x - camPos.x, dy = c.y - camPos.y, dz = c.z - camPos.z; this.distSq[i] = i === focusCar ? 0 : dx * dx + dy * dy + dz * dz; let j = i - 1; while (j >= 0 && this.distSq[this.order[j]] > this.distSq[i]) { this.order[j + 1] = this.order[j]; j--; } this.order[j + 1] = i; }
    for (const b of this.bodies) b.n = 0; for (const b of this.wheels) b.n = 0; for (const b of this.shBody) b.n = 0; for (const b of this.shWheel) b.n = 0;
    let near = 0, nb = 0, cast = 0; const bm = this.blob.instanceMatrix.array as Float32Array, onboard = mode === 'cockpit';
    for (let k = 0; k < n; k++) {
      const i = this.order[k], d2 = this.distSq[i], d = Math.sqrt(d2) * zoom, c = cars[i];
      // shadow casters are not culled by the view: a car behind the camera still throws one into it
      if (cast < bg[4] && d2 < 130 * 130) { const s = cast < bg[3] ? 0 : 1; this.shBody[s].push(this.bodyM, i * 16, this.A, this.B, this.C, i * 4); for (let w = 0; w < 4; w++) this.shWheel[s].push(this.wheelM, (i * 4 + w) * 16, this.wA, this.wB, this.wC, (i * 4 + w) * 4); cast++; }
      sphere.center.set(c.x, c.y + .4, c.z); if (!frustum.intersectsSphere(sphere)) continue;
      const cur = this.lod[base + i]; let l = d < bg[0] * (cur === 0 ? 1.12 : 1) ? 0 : d < bg[2] * (cur <= 1 ? 1.1 : 1) ? 1 : 2; if (l === 0 && near >= bg[1] && i !== focusCar) l = 1; if (l === 0) near++; this.lod[base + i] = l;
      this.B[i * 4 + 1] = 2 * (c.fit ?? 0) + (onboard && i === focusCar ? 1 : 0);
      this.bodies[l].push(this.bodyM, i * 16, this.A, this.B, this.C, i * 4, this.D);
      const wl = this.wheels[l]; for (let w = 0; w < 4; w++) wl.push(this.wheelM, (i * 4 + w) * 16, this.wA, this.wB, this.wC, (i * 4 + w) * 4);
      if (d2 < 260 * 260) { for (let q = 0; q < 16; q++) bm[nb * 16 + q] = this.blobM[i * 16 + q]; nb++; }
    }
    this.bits.n = 0; if (this.shBits) this.shBits.n = 0;
    for (let k = 0; k < this.pieces.length; k++) {
      const p = this.pieces[k], dx = p.x - camPos.x, dz = p.z - camPos.z, d2 = dx * dx + dz * dz; if (d2 > 160 * 160) continue;
      if (this.shBits && d2 < 60 * 60) this.shBits.push(this.pM, k * 16, this.pA, this.pB, this.pC, k * 4);
      sphere.center.set(p.x, p.y, p.z); if (!frustum.intersectsSphere(sphere)) continue; this.bits.push(this.pM, k * 16, this.pA, this.pB, this.pC, k * 4, this.pD);
      // a dark patch under it that shrinks as it flies up
      const h = Math.max(0, p.y - (this.track ? this.track.project(p.x, p.z, p.ti, undefined, p.y).y : 0) - p.h[1]), z = Math.max(0, 1 - h / 1.2); if (z <= 0 || d2 > 70 * 70) continue;
      ROAD_E.set(0, Math.atan2(2 * (p.q[0] * p.q[2] + p.q[1] * p.q[3]), 1 - 2 * (p.q[0] * p.q[0] + p.q[1] * p.q[1])), 0); tmpQ.setFromEuler(ROAD_E); tmpS.set((p.h[0] + .06) / 1.05 * z, 1, (p.h[2] + .06) / 2.6 * z); tmpP.set(p.x, p.y - h - p.h[1] + .01, p.z); tmpM.compose(tmpP, tmpQ, tmpS).toArray(bm, nb * 16); nb++;
    }
    this.bits.commit(); if (this.shBits) { this.shBits.commit(); this.shBits.mesh.count = 0; }
    this.crew.prepare(camPos, frustum, this.wheels[1], this.compoundRGB);
    for (const b of this.bodies) b.commit(); for (const b of this.wheels) b.commit(); for (const b of this.shBody) { b.commit(); b.mesh.count = 0; } for (const b of this.shWheel) { b.commit(); b.mesh.count = 0; }
    this.blob.count = nb; if (nb) { this.blob.instanceMatrix.clearUpdateRanges(); this.blob.instanceMatrix.addUpdateRange(0, nb * 16); this.blob.instanceMatrix.needsUpdate = true; }
  }

  /** camera mounts. The quaternion looks along the car's +Z with +Y up (flip by π around Y for a three.js camera). */
  anchor(carId: number, which: 'eye' | 'tcam' | 'nose', outPos: THREE.Vector3, outQuat: THREE.Quaternion): void {
    const i = Math.max(0, Math.min(this.n - 1, carId)); tmpM.fromArray(this.bodyM, i * 16);
    if (which === 'eye') { outPos.set(0, .752, .345); tmpE.set(.085, 0, 0); } else if (which === 'tcam') { outPos.set(0, 1.075, -.055); tmpE.set(.16, 0, 0); } else { outPos.set(0, .56, 2.06); tmpE.set(.04, 0, 0); }
    outPos.applyMatrix4(tmpM); outQuat.setFromRotationMatrix(tmpM).multiply(tmpQ.setFromEuler(tmpE));
  }

  /** optional: tells the pit crew where the boxes are so they are in position before their car arrives, and the paint which street it mirrors */
  attachTrack(track: Track, street?: StreetLight): void {
    this.crew.attachTrack(track); this.track = track;
    if (street) { this.u.uNeon.value = street.uNeon.value; this.u.uPool.value = street.uPool.value; this.u.uStreet.value = street.uStreet.value; }
  }
  private track: Track | null = null;

  setGhost(pose: GhostPose | null): void {
    if (!pose) { this.ghost?.hide(); return; }
    if (!this.ghost) this.ghost = new Ghost(this.group); this.ghost.set(pose);
  }

  /** current triangles / draw calls prepared for the last view (without shadows) */
  get stats() { let tris = 0, calls = 0; for (const b of [...this.bodies, ...this.wheels, this.bits]) if (b.mesh.count) { calls++; tris += (b.mesh.count * b.mesh.geometry.index!.count) / 3; } if (this.blob.count) { calls++; tris += this.blob.count * 2; } const s = this.crew.stats; let st = 0, sc = 0; for (const b of [...this.shBody, ...this.shWheel, ...(this.shBits ? [this.shBits] : [])]) if (b.n) { sc++; st += (b.n * b.mesh.geometry.index!.count) / 3; } return { tris: tris + s.tris, calls: calls + s.calls, shadowTris: st, shadowCalls: sc, lod: this.bodies.map((b) => b.mesh.count) }; }

  dispose(): void {
    this.scene.remove(this.group); this.wreck.dispose(); this.bits.mesh.dispose(); this.shBits?.mesh.dispose(); this.crew.dispose(); this.ghost?.dispose(); for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); this.array.dispose();
    for (const b of [...this.bodies, ...this.wheels, ...this.shBody, ...this.shWheel]) b.mesh.dispose(); this.blob.dispose();
  }
}
