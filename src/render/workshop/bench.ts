/**
 * The bench: one part of the garage in the light, turning. It has a small canvas of its own, so what is drawn is no bigger than the cell
 * it is shown in, the page behind it shows through, and the car in the workshop is not drawn a second time.
 * The parts are the ones on the car: wings and arms out of its model (car/piece.ts), the engine out of the workshop (unit.ts), what the
 * car hides built out in the same sizes and colours (pieces.ts).
 */
import * as THREE from 'three';
import type { QualityTier } from '../../core/types';
import type { Slot } from '../../data/parts';
import { loadFonts } from '../car/assets';
import { LATIN } from '../car/livery';
import { bodyMaterial, streetUniforms, toGeometry, type CarUniforms } from '../car/material';
import { bodyPiece, noseCut, NOSE } from '../car/piece';
import { studioEnv } from '../car/showroom';
import '../engine/shared';
import { fromRows, Kit } from './kit';
import { labels } from './pieces';
import { shopMaterial, type ShopUniforms } from './set';
import { shapeOf } from './shapes';

/** where a part is held (its middle on the car), how far away the camera is, from how high it looks, how it is turned at first; what it throws its shadow with (half sizes, how far below the middle) */
interface Hold { at: [number, number, number]; r: number; el: number; yaw: number; foot: [number, number, number]; lift?: number }
const HOLD: Record<Slot, Hold> = {
  engine: { at: [0, .43, -1.09], r: 3.5, el: .27, yaw: -.95, foot: [.26, .84, -.32], lift: -.05 },
  front: { at: [0, .16, 2.62], r: 3.45, el: .40, yaw: .50, foot: [.98, .30, -.13], lift: -.075 },
  rear: { at: [0, .635, -2.09], r: 3.05, el: .32, yaw: 2.55, foot: [.52, .28, -.37], lift: -.05 },
  brake: { at: [-.015, .012, .015], r: 1.44, el: .24, yaw: -.72, foot: [.10, .20, -.215], lift: -.022 },
  susp: { at: [.43, .365, 1.88], r: 2.08, el: .42, yaw: -.62, foot: [.36, .44, -.205], lift: -.045 },
  battery: { at: [0, .12, 0], r: 2.05, el: .46, yaw: -.92, foot: [.19, .40, -.12] },
};
const FOV = 22;
export interface BenchPaint { data: Uint8Array; size: number; finish: THREE.Vector4; primary: string; accent: string }
const slotOf = (id: string): Slot => id.replace(/\d+$/, '') as Slot;

export class PartBench {
  readonly canvas: HTMLCanvasElement; readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(FOV, 1.6, .2, 12); private turn = new THREE.Group(); private shadow: THREE.Mesh;
  private pieces = new Map<string, THREE.Object3D>(); private on: THREE.Object3D | null = null; private trash: { dispose(): void }[] = [];
  private body: THREE.MeshStandardMaterial | null = null; private made: THREE.MeshStandardMaterial | null = null; private u: CarUniforms | null = null; private shop: ShopUniforms | null = null; private livery: THREE.DataArrayTexture | null = null;
  /** the shaders are there: from now on drawing never waits */
  ready = false; lost = false;

  constructor(private tier: QualityTier) {
    const r = (this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, stencil: false, powerPreference: 'high-performance' })); this.canvas = r.domElement;
    r.setClearColor(0, 0); r.toneMapping = THREE.CustomToneMapping; r.toneMappingExposure = 1.0; r.shadowMap.enabled = tier !== 'low'; r.shadowMap.type = THREE.PCFShadowMap;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    const s = this.scene; s.add(this.turn); s.environmentIntensity = 1.15;
    const lamp = (c: string, k: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(c, k); l.position.set(x, y, z); s.add(l); return l; };
    const key = lamp('#fff4e6', 2.8, -2.2, 3.4, 2.6); lamp('#dbe8ff', 1.7, 3.0, 1.2, 3.0); lamp('#cfe2ff', 2.6, -3.2, 1.8, -3); lamp('#ffe6cc', 2.0, 3.2, 2.0, -2.6);
    key.castShadow = tier !== 'low'; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0004; key.shadow.normalBias = .004; key.shadow.radius = 3; const c = key.shadow.camera; c.near = 1; c.far = 9; c.left = c.bottom = -1.15; c.right = c.top = 1.15;
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 q; void main(){ float d = 1.0 - smoothstep(0.15, 1.0, length(q)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.42 * d * d); }' });
    this.shadow = new THREE.Mesh(g, m); this.turn.add(this.shadow); this.trash.push(g, m, key.shadow);
  }
  /** the steps of setting it up, one per frame: none of them is long */
  *setup(): Generator<void> {
    const rt = studioEnv(this.renderer); this.scene.environment = rt.texture; this.trash.push(rt); yield;
    const cv = labels(LATIN), t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.trash.push(t); void loadFonts().then(() => { t.image = labels(LATIN); t.needsUpdate = true; });
    this.shop = { uLit: { value: new Float32Array(5) }, uAtlas: { value: t }, uTeam: { value: new THREE.Color('#fff') }, uTrim: { value: new THREE.Color('#fff') }, uFit: { value: 99 }, uHeat: { value: .12 }, uKey: { value: 1 }, uLampK: { value: 1 } };
    const m = shopMaterial(this.shop), base = m.onBeforeCompile; this.made = m; this.trash.push(m);
    // no ceiling lamps here: the light of the studio instead, soft light too
    m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('float sl = shopLight(vP, normalize(vN2));', 'float sl = 0.0;').replace('reflectedLight.indirectDiffuse *= 0.0;', 'reflectedLight.indirectDiffuse *= vM.w;'); };
    m.customProgramCacheKey = () => 'flash-bench'; const coat = this.tier !== 'low';
    this.u = { uLivery: { value: null }, uFinish: { value: Array.from({ length: 12 }, () => new THREE.Vector4(.26, 0, 1, 0)) }, uDash: { value: null }, uTime: { value: 0 }, uDrops: { value: 0 }, ...streetUniforms(), uShape: { value: null } }; this.body = bodyMaterial('low', this.u, { coat }); this.trash.push(this.body); yield;
  }
  /** the colours of the car */
  paint(p: BenchPaint) {
    this.shop!.uTeam.value.set(p.primary); this.shop!.uTrim.value.set(p.accent); this.livery?.dispose();
    const t = (this.livery = new THREE.DataArrayTexture(p.data as Uint8Array<ArrayBuffer>, p.size, p.size, 1)); t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
    t.onUpdate = () => { (t.image as { data: Uint8Array | null }).data = null; t.onUpdate = null; }; this.u!.uLivery.value = t; this.u!.uFinish.value[0].copy(p.finish); this.renderer.initTexture(t);
  }
  size(w: number, h: number, dpr: number) { this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; }
  has(id: string) { return this.pieces.has(id); }
  private worker: Worker | null | undefined; private rows = new Map<string, Float32Array | null>();
  /** the shape is worked out on a thread of its own; true once it is here and `make` takes no time */
  ask(id: string): boolean {
    if (id.startsWith('front') || id.startsWith('rear')) return true; const r = this.rows.get(id); if (r) return true; if (r === null) return false;
    if (this.worker === undefined) try { const w = (this.worker = new Worker(new URL('./shapes.worker.ts', import.meta.url), { type: 'module' })); w.onmessage = (e: MessageEvent<{ id: string; rows: Float32Array }>) => { this.rows.set(e.data.id, e.data.rows); }; w.onerror = () => { this.worker = null; w.terminate(); for (const [k, v] of this.rows) if (!v) this.rows.delete(k); }; } catch { this.worker = null; }
    if (!this.worker) return true; this.rows.set(id, null); this.worker.postMessage(id); return false;
  }
  /** puts one part together */
  make(id: string): THREE.Object3D {
    let o = this.pieces.get(id); if (o) return o; const slot = slotOf(id), n = +id.slice(slot.length), h = HOLD[slot]; o = new THREE.Group(); o.visible = false;
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; q.position.set(-h.at[0], -h.at[1], -h.at[2]); q.frustumCulled = false; o!.add(q); this.trash.push(g); };
    const skin = (what: 'front' | 'rear' | 'susp') => {
      const g = toGeometry(bodyPiece(what, n)), one = (k: string, v: number[]) => g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(v), 4)); one('iA', [0, 0, 0, 0]); one('iB', [0, 0, 0, 0]); one('iC', [.55, .8, 1, .9]); one('iD', [0, 0, 0, 1]);
      const q = new THREE.InstancedMesh(g, this.body!, 1); q.setMatrixAt(0, new THREE.Matrix4()); q.castShadow = q.receiveShadow = true; q.position.set(-h.at[0], -h.at[1], -h.at[2]); q.frustumCulled = false; o!.add(q); this.trash.push(g, q);
    };
    const own = () => { const r = this.rows.get(id) ?? shapeOf(id); this.rows.delete(id); const g = fromRows(r); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...h.at), 1.2); add(g, this.made!); };
    if (slot === 'front') { skin('front'); add(cap(), this.made!); } else if (slot === 'rear') skin('rear'); else { if (slot === 'susp') skin('susp'); own(); }
    this.pieces.set(id, o); this.turn.add(o); return o;
  }
  /** compiles off the main thread; `ready` once it is done */
  async warm(): Promise<void> {
    for (const o of this.pieces.values()) o.visible = true;
    const done = this.renderer.compileAsync(this.scene, this.camera); for (const o of this.pieces.values()) o.visible = false; if (this.on) this.on.visible = true; await done; this.ready = true;
  }
  /** `yaw`: how far it has turned since it was picked up */
  draw(id: string, yaw = 0, light = 1): void {
    if (this.lost) return; this.renderer.toneMappingExposure = light; const o = this.make(id), h = HOLD[slotOf(id)]; if (this.on !== o) { if (this.on) this.on.visible = false; o.visible = true; this.on = o; }
    this.turn.rotation.y = h.yaw + yaw; this.shadow.scale.set(h.foot[0] * 1.5, 1, h.foot[1] * 1.5); this.shadow.position.y = h.foot[2] - .012;
    const c = this.camera; c.position.set(0, Math.sin(h.el) * h.r, Math.cos(h.el) * h.r); c.lookAt(0, h.lift ?? 0, 0); c.updateProjectionMatrix(); this.renderer.render(this.scene, c);
  }
  dispose() { this.worker?.terminate(); for (const d of this.trash) d.dispose(); this.livery?.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); this.canvas.remove(); }
}
/** the wall in the nose where it comes off the car, with its four pins */
function cap(): THREE.BufferGeometry {
  const k = new Kit(), z = NOSE + .03, r = noseCut().map(([x, y]) => [x * .985, y] as const), m = [0, 0, -1] as [number, number, number]; k.use('#15171b', .45, .2);
  for (let i = 1; i < r.length; i++) { const [x0, y0] = r[i - 1], [x1, y1] = r[i]; k.tri([-x0, y0, z], [x0, y0, z], [x1, y1, z], m, m, m); k.tri([-x0, y0, z], [x1, y1, z], [-x1, y1, z], m, m, m); }
  k.use('#c9ced5', .22, 1); for (const x of [-.085, .085]) for (const y of [.235, .345]) k.at(x, y, z, -Math.PI / 2).lathe([[0, 0], [.013, 0], [.013, .022], [.007, .036], [0, .036]], 14); return k.build();
}
