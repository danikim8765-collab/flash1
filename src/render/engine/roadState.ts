import * as THREE from 'three';
import { GW, HALF, type Ground } from '../../sim/ground';

/** rows brought up to date around every camera each frame, and rows of the rest of the lap taken in turn */
const NEAR = 14, TURN = 44;

/** The race's Ground as a small texture (80 × one row per 2 m). Two short uploads a frame, whatever happens on the road. */
export class RoadState {
  readonly uRoad: { value: THREE.Texture };
  /** 1 / width covered, 1 / lap */
  readonly uRoadK = { value: new THREE.Vector2(1 / (2 * HALF), 1) };
  private readonly clean: THREE.DataTexture;
  private tex: THREE.DataTexture | null = null; private src: THREE.DataTexture | null = null;
  private g: Ground | null = null; private next = 0; private rev = 0;
  private readonly box = new THREE.Box2(); private readonly at = new THREE.Vector2();

  constructor(private readonly renderer: THREE.WebGLRenderer, length: number) {
    this.clean = new THREE.DataTexture(new Uint8Array([0, 0, 128, 0]), 1, 1); this.clean.needsUpdate = true;
    this.uRoad = { value: this.clean }; this.uRoadK.value.y = 1 / length;
  }
  get ground() { return this.g; }
  bind(g: Ground | null) {
    if (g === this.g) return;
    this.tex?.dispose(); this.src?.dispose(); this.tex = this.src = null; this.g = g; this.uRoad.value = this.clean;
    if (!g) return;
    const make = () => { const t = new THREE.DataTexture(g.bytes, GW, g.n); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = false; return t; };
    g.paint(0, g.n); this.tex = make(); this.tex.needsUpdate = true; this.src = make(); this.rev = g.rev; this.uRoad.value = this.tex;
  }
  /** rows = where the cameras are (sample index), n of them valid */
  update(rows: Int32Array, n: number) {
    const g = this.g; if (!g || !this.tex) return;
    if (g.rev !== this.rev) { this.rev = g.rev; this.send(0, g.n); return; }
    for (let i = 0; i < n; i++) this.send((rows[i] - NEAR + g.n) % g.n, NEAR * 2);
    this.send(this.next, TURN); this.next = (this.next + TURN) % g.n;
  }
  private send(row: number, rows: number) {
    const g = this.g!, a = Math.min(rows, g.n - row); g.paint(row, a);
    this.box.min.set(0, row); this.box.max.set(GW, row + a); this.at.set(0, row);
    this.renderer.copyTextureToTexture(this.src!, this.tex!, this.box, this.at as unknown as THREE.Vector3);
    if (a < rows) this.send(0, rows - a);
  }
  dispose() { this.bind(null); this.clean.dispose(); }
}
