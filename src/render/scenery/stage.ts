import * as THREE from 'three';
import { mod } from '../../core/math';
import { Field, order, sorted } from './field';
import type { Track } from '../../track/track';
import { rgb, Geo, type Rect } from './geo';
import type { Atlas } from './atlas';
import type { Mats } from './materials';
import type { Site } from './site';
import type { SceneryLight, TierSpec } from './types';

/**
 * Per-camera visibility by distance. three calls `update(camera)` on every LOD object for every rendered view,
 * so split screen gets its own culling without any hook in the engine.
 */
export class ViewLod extends THREE.LOD {
  private items: { o: THREE.Object3D; c: THREE.Vector3; r: number; full: number; duel: number }[] = [];
  private cams: (THREE.Camera | null)[] = [null, null];
  private last = 1;
  readonly fields: Field[] = [];
  /** two views share the machine: everything ends sooner */
  duel = false;
  /** how far the mirror in the wet road looks: small things, big things (m) */
  mirrorNear = 150; mirrorFar = 700;
  place(o: THREE.Mesh, far: number, duel: number) {
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const b = g.boundingSphere!;
    o.matrixAutoUpdate = false;
    this.track(o, b.center, b.radius, far, duel);
  }
  track(o: THREE.Object3D, c: THREE.Vector3, r: number, full: number, duel: number) {
    this.items.push({ o, c, r, full, duel });
    super.add(o);
  }
  override update(camera: THREE.Camera): void {
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14], two = this.duel;
    if (camera.userData.mirror) {
      // the picture in the wet road is small and broken up: near things only, no fences, no people, nothing remote; plants as the last view left them
      for (let i = 0; i < this.items.length; i++) {
        const q = this.items[i], dx = q.c.x - x, dy = q.c.y - y, dz = q.c.z - z, m = (q.full > 1500 ? this.mirrorFar : this.mirrorNear) + q.r;
        q.o.visible = q.o.name !== 'fence' && q.o.name !== 'crowd' && q.o.name !== 'remote' && dx * dx + dy * dy + dz * dz < m * m;
      }
      if (two) for (const f of this.fields) for (const s of f.slots) s.im.visible = false;
      for (const f of this.fields) if (f.name === 'tufts') for (const s of f.slots) s.im.visible = false;
      return;
    }
    for (let i = 0; i < this.items.length; i++) {
      const q = this.items[i], dx = q.c.x - x, dy = q.c.y - y, dz = q.c.z - z, m = (two ? q.duel : q.full) + q.r;
      q.o.visible = dx * dx + dy * dy + dz * dz < m * m;
    }
    let v = this.cams[0] === camera ? 0 : this.cams[1] === camera ? 1 : -1;
    if (v < 0) { v = this.cams[0] ? (this.cams[1] ? 1 - this.last : 1) : 0; this.cams[v] = camera; }
    this.last = v;
    const h = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / h, fz = -e[10] / h, steep = h < 0.8; // looking far down: take the whole circle
    const tanH = steep ? 50 : 1 / Math.max(0.05, camera.projectionMatrix.elements[0]);
    for (let i = 0; i < this.fields.length; i++) this.fields[i].update(v, this, x, z, fx, fz, tanH);
  }
  forget() { this.cams[0] = this.cams[1] = null; this.items.length = 0; this.fields.length = 0; }
}

/** LED surfaces: their own little vertex format, all in one mesh. */
class LedBuf {
  p: number[] = []; uv: number[] = []; col: number[] = []; rect: number[] = []; par: number[] = []; idx: number[] = [];
  quad(a: ArrayLike<number>, b: ArrayLike<number>, c: ArrayLike<number>, d: ArrayLike<number>, hex: string, r: Rect, type: number, param: number, gain: number) {
    const s = this.p.length / 3, k = rgb(hex);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) || 1;
    for (const q of [a, b, c, d]) { this.p.push(q[0], q[1], q[2]); this.col.push(k[0], k[1], k[2], 255); this.rect.push(r.u0, r.v0, r.u1, r.v1); this.par.push(type, param, w / h, gain); }
    this.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    this.idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
  }
}

export interface PlantKind {
  name: string;
  /** near geometry, built once */
  geo: THREE.BufferGeometry;
  /** sprite rect of the far card: uv origin and size in the foliage atlas */
  card: Rect;
  /** height of the near geometry in metres at scale 1 and width/height of the card */
  height: number; aspect: number;
}
interface PropKind { geo: Geo; m: number[]; c: number[]; far: number }
interface PlantCell { m: number[]; c: number[] }

/** split screen: share of the trees that stay, and how far their full geometry reaches */
const DUEL_TREES = 0.65, DUEL_NEAR = 0.62;

/** Collects everything while the circuit is being dressed, then turns it into few meshes. */
export class Stage {
  readonly group = new THREE.Group();
  readonly lod = new ViewLod();
  readonly lights: SceneryLight[] = [];
  readonly nearLen: number;
  private near: Geo[] = [];
  private cells = new Map<string, Geo>();
  private fences: { p: number[]; uv: number[]; idx: number[] }[] = [];
  readonly led = new LedBuf();
  private glowP: number[] = []; private glowC: number[] = []; private glowK: number[] = []; private glowM: number[] = [];
  private crowds: { pos: number[]; spr: number[]; tin: number[] }[] = [];
  private kinds: PlantKind[] = [];
  private plantM: number[] = []; private plantC: number[] = []; private plantK: number[] = [];
  private far = { pos: [] as number[], spr: [] as number[], tin: [] as number[] };
  private tufts: PlantCell = { m: [], c: [] };
  /** what setDuel() changes */
  private thin: { g: THREE.InstancedBufferGeometry; n: number; duel: number }[] = [];
  private casters: THREE.Mesh[] = [];
  private trees: { f: Field; full: number; duel: number; tall: boolean }[] = [];
  private cellSize: number;
  private geos: THREE.BufferGeometry[] = [];
  readonly meshes: THREE.Mesh[] = [];
  /** moving parts: called once per frame, must not allocate */
  readonly ticks: ((time: number) => void)[] = [];
  /** named places for the test bench */
  readonly marks: Record<string, [number, number, number]> = {};

  constructor(readonly track: Track, readonly spec: TierSpec, readonly atlas: Atlas, readonly mats: Mats, readonly site: Site) {
    const want = spec.tier === 'low' ? 420 : 260;
    const n = Math.max(1, Math.round(track.length / want));
    this.nearLen = track.length / n;
    this.cellSize = spec.tier === 'low' ? 900 : 720;
    for (let i = 0; i < n; i++) { this.near.push(this.geo(6000)); this.fences.push({ p: [], uv: [], idx: [] }); this.crowds.push({ pos: [], spr: [], tin: [] }); }
    if (spec.tier === 'medium') { this.lod.mirrorNear = 90; this.lod.mirrorFar = 420; }
    this.group.add(this.lod);
    this.group.name = 'scenery';
  }
  geo(n = 2000): Geo { const g = new Geo(n); g.white = this.atlas.get('white'); return g; }
  chunk(s: number) { return Math.floor(mod(s, this.track.length) / this.nearLen) % this.near.length; }
  /** detail layer near the road: culled by distance */
  nearAt(s: number): Geo { return this.near[this.chunk(s)]; }
  /** large structures: always drawn when in view. `remote`: so far from the road that nobody sees its shadow or its mirror image, so neither is drawn */
  cellAt(x: number, z: number, remote = false): Geo {
    const q = this.cellSize * (remote ? 2 : 1), k = `${remote ? 'r' : ''}${Math.floor(x / q)},${Math.floor(z / q)}`;
    let g = this.cells.get(k);
    if (!g) { g = this.geo(4000); this.cells.set(k, g); }
    return g;
  }
  /** grass on the verge: tiny, drawn only close to the camera */
  tuft(x: number, y: number, z: number, scale: number, yaw: number, tint: [number, number, number], s: number, d: number) {
    const c = this.tufts, co = Math.cos(yaw) * scale, si = Math.sin(yaw) * scale; c.m.push(co, 0, -si, 0, 0, scale, 0, 0, si, 0, co, 0, x, y, z, 1); c.c.push(Math.round(mod(s, this.track.length)) * 2 + tint[0], Math.round((d + 32) * 4) * 2 + tint[1], tint[2]); // the place in track space rides along with the colour
  }
  private props = new Map<string, PropKind>();
  /** a shape that will be repeated all over the circuit: one instanced draw per kind, only the copies near the camera (Field) */
  propKind(name: string, far: number, build: (g: Geo) => void) { const geo = this.geo(400); geo.frame(0, 0, 0); build(geo); this.props.set(name, { geo, m: [], c: [], far: this.spec.tier === 'medium' ? far * 0.6 : far }); }
  prop(name: string, x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1, shade = 1) {
    const k = this.props.get(name); if (!k) return;
    const c = Math.cos(yaw), s = Math.sin(yaw); k.m.push(c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1); k.c.push(shade, shade, shade);
  }
  /** a moving part with its own transform, hidden beyond `far` metres from where it is now */
  part(g: Geo, far: number): THREE.Mesh { const o = new THREE.Mesh(g.build(), this.mats.solid), b = (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere!); o.castShadow = this.spec.shadows; o.name = 'part'; this.casters.push(o); this.geos.push(o.geometry); this.meshes.push(o); this.lod.track(o, o.position, b.radius + b.center.length(), far, far * 0.55); return o; }
  partInst(g: Geo, n: number, _far: number): THREE.InstancedMesh { const o = new THREE.InstancedMesh(g.build(), this.mats.solid, n); o.frustumCulled = false; this.adopt(o); return o; }
  /** take over a mesh built elsewhere (drawn whenever the group is) */
  adopt(o: THREE.Mesh) { this.geos.push(o.geometry); this.meshes.push(o); this.group.add(o); }
  /** a hand-made part of the near layer, merged into its chunk */
  addSolid(g: Geo, s: number) { this.nearAt(s).append(g); }
  fence(s: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, h: number, u0: number, u1: number, y0 = 0) {
    const f = this.fences[this.chunk(s)], k = f.p.length / 3;
    f.p.push(ax, ay + y0, az, bx, by + y0, bz, bx, by + h, bz, ax, ay + h, az);
    f.uv.push(u0, 0, u1, 0, u1, (h - y0), u0, (h - y0));
    f.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  light(x: number, y: number, z: number, hex: string, intensity: number, radius: number, kind: SceneryLight['kind']) {
    const c = new THREE.Color(hex);
    this.lights.push({ x, y, z, color: [c.r, c.g, c.b], intensity, radius, kind });
  }
  halo(x: number, y: number, z: number, hex: string, size: number, gain: number) {
    const c = new THREE.Color(hex);
    this.glowP.push(x, y, z, size); this.glowC.push(c.r, c.g, c.b, gain); this.glowK.push(0, 0, 0); this.glowM.push(0, 0, 0, 0);
  }
  /** a halo that travels from a to b for ever (traffic on a flyover) */
  mover(a: [number, number, number], b: [number, number, number], hex: string, size: number, gain: number, phase: number) {
    this.halo(a[0], a[1], a[2], hex, size, gain); this.glowM.splice(-4, 4, b[0] - a[0], b[1] - a[1], b[2] - a[2], phase);
  }
  cone(x: number, y: number, z: number, hex: string, len: number, w0: number, w1: number, gain: number) {
    const c = new THREE.Color(hex);
    this.glowP.push(x, y, z, -len); this.glowC.push(c.r, c.g, c.b, gain); this.glowK.push(w0, w1, 0); this.glowM.push(0, 0, 0, 0);
  }
  /** LED quad in the local frame of g */
  screen(g: Geo, x: number, y0: number, z: number, w: number, h: number, type: number, param: number, gain: number, hex = '#ffffff', tile = 'white', part?: [number, number, number, number]) {
    const v = g.nv, m = g.triangles; g.panel(x, y0, z, w, h); // use the builder's transform, then take the four corners back out
    const q = (i: number) => g.pos.slice((v + i) * 3, (v + i) * 3 + 3);
    this.led.quad(q(0), q(1), q(2), q(3), hex, part ? this.atlas.part(tile, ...part) : this.atlas.get(tile), type, param, gain);
    g.nv = v; g.ni = m * 3;
  }
  person(s: number, x: number, y: number, z: number, h: number, u: number, v: number, asp: number, phase: number, r: number, g: number, b: number, self: number) {
    const c = this.crowds[this.chunk(s)], l = (r + g + b) / 3; // real crowds are duller than their team shirts
    const night = this.track.def.night, k = night ? 0.7 : 0.46, q = night ? 0.26 : 0.8; if (night) self *= 0.4;
    r = (r + (l - r) * k) * q; g = (g + (l - g) * k) * q; b = (b + (l - b) * k) * q;
    // half of them come from the second sheet, and half of each stand the other way round
    const hash = (phase * 7.77) % 1; if (hash > 0.5) v += 0.5; if ((phase * 31.3) % 1 > 0.5) asp = -asp;
    c.pos.push(x, y, z, h * 1.12); c.spr.push(u, v, asp, phase); c.tin.push(r, g, b, self);
  }
  plant(kind: PlantKind, x: number, y: number, z: number, scale: number, yaw: number, tint: [number, number, number], self = 0, stretch = 1) {
    let k = this.kinds.indexOf(kind); if (k < 0) k = this.kinds.push(kind) - 1;
    const co = Math.cos(yaw) * scale, si = Math.sin(yaw) * scale, h = kind.height * scale * stretch, f = this.far;
    this.plantK.push(k); this.plantM.push(co, 0, -si, 0, 0, scale * stretch, 0, 0, si, 0, co, 0, x, y, z, 1); this.plantC.push(tint[0], tint[1], tint[2]);
    f.pos.push(x, y, z, h); f.spr.push(kind.card.u0, kind.card.v0, kind.aspect / stretch, kind.card.u1 - kind.card.u0); f.tin.push(tint[0] * 0.5, tint[1] * 0.5, tint[2] * 0.5, self);
  }

  /** bake emitters into a per-vertex light attribute (night circuits) */
  private bake(g: Geo): Uint8Array | null {
    if (!this.lights.length) return null;
    const cs = 24, grid = new Map<number, SceneryLight[]>(), key = (a: number, b: number) => (a + 4096) * 8192 + b + 4096;
    for (const l of this.lights) {
      const r = Math.ceil(l.radius / cs), cx = Math.floor(l.x / cs), cz = Math.floor(l.z / cs);
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const k = key(cx + i, cz + j); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(l); }
    }
    const out = new Uint8Array(g.nv * 4); let any = false;
    for (let i = 0; i < g.nv; i++) {
      const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], list = grid.get(key(Math.floor(x / cs), Math.floor(z / cs)));
      if (!list) continue;
      const nx = g.nrm[i * 4] / 127, ny = g.nrm[i * 4 + 1] / 127, nz = g.nrm[i * 4 + 2] / 127;
      let r = 0, gg = 0, b = 0;
      for (const l of list) {
        const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz, R = l.radius;
        if (d2 > R * R) continue;
        const d = Math.sqrt(d2) + 0.01, nl = (dx * nx + dy * ny + dz * nz) / d * 0.75 + 0.25;
        if (nl <= 0) continue;
        const w = 1 - d2 / (R * R), f = (l.intensity * nl * w * w * 14) / (d2 + 10);
        r += l.color[0] * f; gg += l.color[1] * f; b += l.color[2] * f;
      }
      const e = (v: number) => Math.min(255, Math.sqrt(v / 6) * 255);
      if (r + gg + b > 0.002) { any = true; out[i * 4] = e(r); out[i * 4 + 1] = e(gg); out[i * 4 + 2] = e(b); }
    }
    return any ? out : null;
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, far: number, cast = false, receive = false, duel = far): THREE.Mesh {
    const o = new THREE.Mesh(g, m); o.castShadow = cast && this.spec.shadows; o.receiveShadow = receive && this.spec.shadows;
    this.geos.push(g); this.meshes.push(o); if (o.castShadow) this.casters.push(o);
    if (isFinite(far)) this.lod.place(o, far, duel); else { o.matrixAutoUpdate = false; this.group.add(o); }
    return o;
  }

  async finish(breathe: () => Promise<void>, foliageTex: THREE.Texture | null, tuftGeo: THREE.BufferGeometry | null, crowdTex: THREE.Texture | null, crowdFrame: THREE.Vector4, baked: boolean) {
    const { spec, mats } = this;
    let t = performance.now();
    const slice = async () => { if (performance.now() - t > 14) { await breathe(); t = performance.now(); } };
    for (const g of this.near) if (g.ni) { this.mesh(g.build({ lit: baked ? this.bake(g) : null }), mats.solid, spec.detailFar, true, true, spec.detailFar * 0.5).name = 'near'; await slice(); }
    for (const [k, g] of this.cells) if (g.ni) { const remote = k[0] === 'r'; this.mesh(g.build({ lit: baked ? this.bake(g) : null }), mats.solid, 2600, !remote, true, 850).name = remote ? 'remote' : 'big'; await slice(); }
    for (const [name, k] of this.props) if (k.c.length) {
      const g = k.geo.build(), o = order(k.c.length / 3, 5); this.geos.push(g);
      const f = new Field(g, mats.solid, sorted(k.m, 16, o), sorted(k.c, 3, o), k.far, false, name); this.lod.fields.push(f); this.trees.push({ f, full: f.n, duel: Math.round(f.n * 0.7), tall: false });
      await slice();
    }
    this.props.clear();
    for (const f of this.fences) if (f.idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(f.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(f.uv, 2)); g.setIndex(f.idx); g.computeBoundingSphere();
      const o = this.mesh(g, mats.fence, spec.fenceFar, false, false, spec.fenceFar * 0.45); o.renderOrder = 2; o.name = 'fence';
    }
    await slice();
    if (this.led.idx.length) {
      const l = this.led, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(l.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(l.uv, 2));
      g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(l.col), 4, true)); g.setAttribute('aRect', new THREE.Float32BufferAttribute(l.rect, 4)); g.setAttribute('aPar', new THREE.Float32BufferAttribute(l.par, 4));
      g.setIndex(l.idx); g.computeBoundingSphere();
      this.mesh(g, mats.led, Infinity).name = 'led';
    }
    if (this.glowP.length) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(this.glowP), 4)); g.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(this.glowC), 4)); g.setAttribute('aCone', new THREE.InstancedBufferAttribute(new Float32Array(this.glowK), 3)); g.setAttribute('aMove', new THREE.InstancedBufferAttribute(new Float32Array(this.glowM), 4));
      g.instanceCount = this.glowP.length / 4;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
      const o = this.mesh(g, mats.glow, Infinity); o.frustumCulled = false; o.renderOrder = 6; o.name = 'glow';
    }
    if (crowdTex) {
      const m = mats.cards(crowdTex, 'crowd', crowdFrame);
      for (const c of this.crowds) if (c.pos.length) this.mesh(this.cardGeo(c, 0.55), m, spec.crowdFar, false, false, spec.crowdFar * 0.6).name = 'crowd';
    }
    await slice();
    if (foliageTex) {
      if (tuftGeo && this.tufts.c.length) {
        this.geos.push(tuftGeo); const o = order(this.tufts.c.length / 3, 7), f = new Field(tuftGeo, mats.foliage(foliageTex, spec.tuftFar), sorted(this.tufts.m, 16, o), sorted(this.tufts.c, 3, o), spec.tuftFar, false, 'tufts');
        this.lod.fields.push(f); this.trees.push({ f, full: f.n, duel: Math.round(f.n * 0.6), tall: false }); await slice();
      }
      const n = this.plantK.length, o = order(n, 11), cut = Math.round(n * DUEL_TREES);
      if (n) {
        const f = this.far, r = this.kinds[0].card, m = mats.cards(foliageTex, 'tree', new THREE.Vector4(0, r.v1 - r.v0, 0, 0));
        this.mesh(this.cardGeo(f, DUEL_TREES, o), m, Infinity).name = 'trees-far'; await slice();
      }
      const near = mats.foliage(foliageTex);
      for (let k = 0; k < this.kinds.length; k++) {
        let c = 0, d = 0; for (let i = 0; i < n; i++) if (this.plantK[o[i]] === k) { c++; if (i < cut) d++; }
        const mine = new Uint32Array(c); for (let i = 0, q = 0; i < n; i++) if (this.plantK[o[i]] === k) mine[q++] = o[i];
        const f = new Field(this.kinds[k].geo, near, sorted(this.plantM, 16, mine), sorted(this.plantC, 3, mine), spec.treeNear, spec.shadows, 'trees-near');
        this.lod.fields.push(f); this.trees.push({ f, full: c, duel: d, tall: true }); await slice();
      }
      this.plantM.length = this.plantC.length = this.plantK.length = this.tufts.m.length = this.tufts.c.length = 0;
    }
  }
  /** plant shapes nobody used still belong to us */
  own(g: THREE.BufferGeometry) { this.geos.push(g); }
  /** lighter dressing while two views are drawn per frame */
  setDuel(on: boolean) {
    const { spec, mats, lod } = this; lod.duel = on; mats.u.uNear.value = spec.treeNear * (on ? DUEL_NEAR : 1);
    for (const t of this.thin) t.g.instanceCount = on ? t.duel : t.n;
    for (const c of this.casters) c.castShadow = !on;
    for (const t of this.trees) { t.f.n = on ? t.duel : t.full; if (t.tall) { t.f.far = mats.u.uNear.value; t.f.shadowR = on ? 50 : 80; } }
  }
  private cardGeo(c: { pos: number[]; spr: number[]; tin: number[] }, duel: number, o = order(c.pos.length / 4, 5)): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry(), n = c.pos.length / 4;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(sorted(c.pos, 4, o), 4)); g.setAttribute('aSpr', new THREE.InstancedBufferAttribute(sorted(c.spr, 4, o), 4)); g.setAttribute('aTin', new THREE.InstancedBufferAttribute(sorted(c.tin, 4, o), 4));
    g.instanceCount = n; this.thin.push({ g, n, duel: Math.round(n * duel) });
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { const x = c.pos[i * 4], y = c.pos[i * 4 + 1], z = c.pos[i * 4 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 20);
    return g;
  }
  dispose() {
    for (const m of this.meshes) if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
    for (const f of this.lod.fields) f.dispose();
    for (const g of this.geos) g.dispose();
    this.group.clear(); this.lod.clear(); this.lod.forget();
  }
}
