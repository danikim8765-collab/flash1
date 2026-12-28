import type { Look } from '../game/career';
/** The car that stands in the light behind the menus. Every screen is a place to look at it from; going there is the transition. */
import { createShowroomScene, type ShowroomScene } from '../render/car/index';
import type { Engine, ViewSpec } from '../render/engine/engine';
import { blankShot, mixShot, type Shot } from '../render/shot';
import { circuitById } from '../track/circuits';
import type { Stage } from '../ui/contract';
import { mapOf } from '../ui/maps';

const shot = (o: Partial<Shot>): Shot => ({ ...blankShot(), fov: 26, ty: .8, ...o });
const STAGES: Record<Stage, Shot> = {
  title: shot({ az: 1.02, el: .02, r: 10.4, ty: .95, x: .34, y: -.24 }),
  first: shot({ az: .5, el: .05, r: 14.6, x: .02, y: .46 }),
  main: shot({ az: .857, el: .055, r: 12.2, x: .06, y: .34 }),
  gp: shot({ az: .62, el: .05, r: 16.4, ty: .55, x: .42, y: -.09 }),
  timetrial: shot({ az: 1.42, el: .04, r: 16.4, ty: .55, x: .42, y: -.09 }),
  season: shot({ az: 2.42, el: .2, r: 12.4, ty: .6, x: .43, y: .24 }),
  hub: shot({ az: 2.6, el: .16, r: 8.6, x: .3, y: -.1 }),
  champion: shot({ az: -.24, el: .02, r: 15.5, ty: .7, x: .03, y: 0 }),
  school: shot({ az: .24, el: .3, r: 11.2, ty: .5, x: .4, y: -.3 }),
  duel: shot({ az: 0, el: .06, r: 17.8, ty: .6, y: .6 }),
  duel1: shot({ az: .62, el: .06, r: 17, ty: .6, y: .6 }),
  duel2: shot({ az: -.62, el: .06, r: 17, ty: .6, y: .6 }),
  settings: shot({ az: 2.5, el: .46, r: 6.1, fov: 34, ty: .72, tz: -.1, x: .7, y: .12 }),
  controls: shot({ az: 3.05, el: .72, r: 3.3, fov: 38, ty: .78, tz: .35, y: .1 }),
  garage: shot({ az:.82,el:.19,r:14.8,ty:.65,x:.44,y:0 }),
  helmet: shot({ az:1.1,el:.54,r:4.2,ty:.94,x:.44,y:0 }),
  wheel: shot({ az:1.48,el:.1,r:6.4,ty:.43,tz:1.5,x:.46,y:0 }),
  team: shot({ az: .55, el: .04, r: 12.4, ty: .62, x: .28, y: .06 }),
  launch: shot({ y: .34, az: Math.PI, el: .12, r: 9.2, fov: 40, ty: .75, tz: .6 }),
};

export class Showroom {
  private room: ShowroomScene | null = null;
  private tier = '';
  private team = 'mirae'; private look?:Look;
  private seat: 0 | 1 = 0;
  private at: Shot = STAGES.title;
  private circuit: string | null = null;
  private view: ViewSpec | null = null;
  private whip = { x: 0, y: 0, hold: 1, cx: .5 };

  constructor(private engine: Engine) {}

  show(team: string, seat: 0 | 1, look?:Look): void { this.look=look; this.team = team; this.seat = seat; this.room?.setTeam(team, seat,look); }
  /** swing over to a screen's place. `toward` leans part of the way to another one: what the cursor is pointing at */
  stage(at: Stage, o: { toward?: Stage; circuit?: string | null; fast?: boolean } = {}): void {
    this.at = o.toward ? mixShot(STAGES[at], { ...STAGES[o.toward], x: STAGES[at].x, y: STAGES[at].y, r: Math.max(8.5, STAGES[o.toward].r), fov: 26, tz: 0 }, .42) : STAGES[at];
    this.room?.setShot(this.at, false, o.fast ? 8.5 : 6.4);
    this.circuit = o.circuit ?? null; this.hang();
  }
  /** start the next menu from a given picture: the car is already on the screen, only the world changes round it */
  from(s: Shot): void { if (this.room) { this.room.setShot(s, true); this.room.setShot(this.at); } }
  get shot(): Shot | null { return this.room?.shot ?? null; }
  /** a race is chosen: in behind the car, at once */
  depart(): void { this.circuit = null; this.hang(); this.at = STAGES.launch; this.room?.setShot(this.at, false, 7.2); this.room?.surge(1); }

  /** throw the scene away; the next update builds a fresh one */
  invalidate(): void { this.room?.dispose(); this.room = null; }

  update(dt: number): ViewSpec {
    if (!this.room || this.tier !== this.engine.tier) this.build();
    const r = this.room!, el = this.engine.renderer.domElement;
    r.camera.aspect = Math.max(0.5, el.clientWidth / Math.max(1, el.clientHeight));
    r.update(dt);
    // the room smears past a quick swing, the car in the middle of it does not
    this.whip.x = Math.max(-.12, Math.min(.12, r.sweep * .02)); this.whip.cx = .5 + r.shot.x / 2;
    return this.view!;
  }

  private hang(): void {
    if (!this.circuit) { this.room?.setCircuit(null); return; }
    const m = mapOf(this.circuit); this.room?.setCircuit({ id: m.id, p: m.p, h: m.h, drs: m.drs, box: m.box, color: GLOW[circuitById(m.id).theme] });
  }
  private build(): void {
    this.room?.dispose();
    this.tier = this.engine.tier;
    const r = (this.room = createShowroomScene(this.engine.renderer, this.engine.tier));
    r.setTeam(this.team, this.seat,this.look); r.setShot(this.at, true); this.hang();
    this.view = { scene: r.scene, camera: r.camera, rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: -1, speed: 0, wetLens: 0, whip: this.whip };
  }
}
const GLOW = { river: '#36d6a4', coast: '#23c4dd', city: '#8a5bff', forest: '#4fd684', desert: '#ff7a3a' } as const;
export { STAGES };
