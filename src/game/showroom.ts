/** The car that stands in the light behind the menus. Built lazily, kept between races. */
import { createShowroomScene, type ShowroomScene } from '../render/car/index';
import type { Engine, ViewSpec } from '../render/engine/engine';

export class Showroom {
  private room: ShowroomScene | null = null;
  private tier = '';
  private team = 'mirae';
  private seat: 0 | 1 = 0;
  /** 0 = car centred, 1 = pushed right to leave room for the menu */
  private offset = 1;
  private view: ViewSpec | null = null;
  /** false while an opaque menu page covers the canvas: nothing is drawn, the laptop stays cool */
  visible = true;

  constructor(private engine: Engine) {}

  show(team: string | null, seat: 0 | 1): void {
    this.visible = team !== null;
    if (team) { this.team = team; this.seat = seat; this.room?.setTeam(team, seat); }
  }

  setOffset(k: number): void { this.offset = k; this.room?.setOffset(k); }

  /** throw the scene away; the next update builds a fresh one */
  invalidate(): void { this.room?.dispose(); this.room = null; }

  update(dt: number): ViewSpec {
    if (!this.room || this.tier !== this.engine.tier) this.build();
    const r = this.room!, el = this.engine.renderer.domElement;
    r.camera.aspect = Math.max(0.5, el.clientWidth / Math.max(1, el.clientHeight));
    r.update(dt);
    return this.view!;
  }

  private build(): void {
    this.room?.dispose();
    this.tier = this.engine.tier;
    const r = (this.room = createShowroomScene(this.engine.renderer, this.engine.tier));
    r.setTeam(this.team, this.seat); r.setOffset(this.offset);
    this.view = { scene: r.scene, camera: r.camera, rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: -1, speed: 0, wetLens: 0 };
  }
}
