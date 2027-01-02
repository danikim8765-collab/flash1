import { overview, type Visit } from '../render/workshop/training';
import { levelsOf, type Skill } from '../data/potential';
import type { Look } from '../game/career';
/** The car that stands in the light behind the menus. Every screen is a place to look at it from; going there is the transition. */
import { createShowroomScene, lens, type ShowroomScene } from '../render/car/index';
import type { Engine, ViewSpec } from '../render/engine/engine';
import { blankShot, type Shot } from '../render/shot';
import { LOOK, MENU, Turntable, type Reach } from '../render/turntable';
import { circuitById } from '../track/circuits';
import type { Stage } from '../ui/contract';
import { mapOf } from '../ui/maps';
import { kitCode, SLOTS, stockKit, type Kit } from '../data/parts';
import { Bench } from './bench';
import type { ShopLevels, ShopPart, StopWatch } from '../render/workshop/workshop';

const shot = (o: Partial<Shot>): Shot => ({ ...blankShot(), fov: 26, ty: .8, ...o });
const STAGES: Record<Stage, Shot> = {
  title: shot({ az: 1.02, el: .02, r: 10.4, ty: .95, x: .34, y: -.24 }),
  first: shot({ az: .5, el: .05, r: 14.6, x: .02, y: .46 }),
  main: shot({ az: .857, el: .055, r: 12.2, x: .06, y: .34 }),
  look: shot({ el: .1, r: 9.6, ty: .56 }),
  opening: shot({ az: .72, el: .05, r: 12.2, ty: .6, x: .4, y: .24 }),
  sign: shot({ az: .6, el: .05, r: 11.8, ty: .6, x: .38, y: .12 }),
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
  potential: overview,
  garage: shot({ az: .72, el: .09, r: 8.8, fov: 36, ty: .6, y: .2 }),
  front: shot({ az: .52, el: .30, r: 4.7, fov: 36, ty: .28, tz: 2.45, x: .36, y: .30 }),
  rear: shot({ az: 2.42, el: .22, r: 4.9, fov: 36, ty: .66, tz: -2.05, x: .36, y: .30 }),
  brake: shot({ az: 1.16, el: .16, r: 2.7, fov: 34, tx: .8, ty: .40, tz: 1.9, x: .36, y: .28 }),
  susp: shot({ az: .62, el: .52, r: 3.3, fov: 34, tx: .35, ty: .40, tz: 1.85, x: .36, y: .30 }),
  battery: shot({ az: 1.70, el: .46, r: 2.9, fov: 36, ty: .40, tz: -.45, x: .36, y: .28 }),
  engine: shot({ az: 1.86, el: .74, r: 2.15, fov: 36, ty: .48, tz: -.80, x: .36, y: .10 }),
  tyres: shot({ az: 1.12, el: .12, r: 3.6, fov: 34, tx: .8, ty: .36, tz: 1.9, x: .4, y: .1 }),
  crew: shot({ az: .60, el: .34, r: 9.2, fov: 38, ty: .5, x: .28, y: .1 }),
  paint: shot({ az: .86, el: .14, r: 7.7, fov: 38, ty: .55, y: .24 }),
  wheel: shot({ az: 1.30, el: .06, r: 2.9, fov: 34, tx: .8, ty: .36, tz: 1.9, x: .12, y: .14 }),
  helmet: shot({ az: .98, el: .66, r: 1.62, fov: 36, ty: .78, tz: .28, x: .04, y: .2 }),
  team: shot({ az: .55, el: .04, r: 12.4, ty: .62, x: .28, y: .06 }),
  launch: shot({ y: .34, az: Math.PI, el: .12, r: 9.2, fov: 40, ty: .75, tz: .6 }),
};

/** which screens stand in the workshop, and what they came to see there */
const SHOP: Partial<Record<Stage, ShopPart | null>> = { garage: null, front: 'front', rear: 'rear', brake: 'brake', susp: 'susp', battery: 'battery', engine: 'engine', tyres: 'tyres', crew: 'crew', paint: 'paint', wheel: 'wheel', helmet: 'helmet' };

/** what the player's hand may do with the car, where it may do anything. A screen that wants it adds a line here and calls `turnable` (ui/turn.ts) */
const HAND: Partial<Record<Stage, Reach>> = { main: MENU, look: LOOK };

/** seen from the side the car needs this much room to the left and right of the middle (m): on a narrow screen the camera stands back */
const BROAD = 3.35;
const roomy = (s: Shot, aspect: number): Shot => ({ ...s, r: Math.max(s.r, BROAD / (Math.tan(lens(s.fov, aspect) * Math.PI / 360) * aspect)) });

/** screens of races with equal cars, or with somebody else's */
const EQUAL = new Set<Stage>(['duel', 'duel1', 'duel2', 'timetrial', 'school', 'champion']);

export class Showroom {
  private room: ShowroomScene | null = null;
  private tier = '';
  private team = 'mirae'; private look?:Look;
  private seat: 0 | 1 = 0;
  private at: Shot = STAGES.title;
  private circuit: string | null = null;
  private view: ViewSpec | null = null;
  private whip = { x: 0, y: 0, hold: 1, cx: .5 };
  potential = levelsOf;
  private visit: Visit | null = null;
  private place: Stage = 'title'; private ahead = 0; private aspect = 16 / 9;
  /** how good the parts are by now */
  levels: () => ShopLevels = () => ({ tyres: 0, crew: 0, stop: 2.35 });
  /** the parts that are bolted on, and the ones held up for a look */
  kit: () => Kit = stockKit; private trying: Kit | null = null;
  tryOn(kit: Kit | null): void { this.trying = kit; this.enter(); }

  /** the player's hand on the car */
  readonly hand = new Turntable();
  /** the parts in the cells */
  readonly bench: Bench;
  constructor(private engine: Engine) { this.bench = new Bench(engine, () => this.room?.car ?? null); }

  show(team: string, seat: 0 | 1, look?: Look): void { const same = team === this.team && this.place in SHOP; this.look = look; this.team = team; this.seat = seat; this.room?.setTeam(team, seat, look, same); }
  /** swing over to a screen's place. `keep`: but stay on the side from which the player sees the car now */
  stage(at: Stage, o: { skill?: Skill | null; upgrade?: boolean; circuit?: string | null; fast?: boolean; keep?: boolean } = {}): void {
    this.visit = at === 'potential' ? { focus: o.skill ?? null, levels: this.potential(), upgrade: !!o.upgrade } : null;
    this.at = at in HAND ? roomy(STAGES[at], this.aspect) : STAGES[at]; this.room?.setShot(this.at, false, o.fast ? 8.5 : at in SHOP ? 5.2 : 6.4, o.keep); this.hand.reach = HAND[at] ?? MENU; this.place = at; this.enter(); this.room?.setTraining(this.visit);
    if (!(at in SHOP)) this.ahead = 0;
    this.circuit = o.circuit ?? null; this.hang();
  }
  /** the workshop is built while the cursor stands on its tile, not when the door opens */
  garageSoon(on: boolean): void { this.ahead = on && !this.room?.shop ? .35 : 0; }
  private enter(): void { this.room?.setShop(this.place in SHOP, SHOP[this.place] ?? null, this.levels(), this.trying ?? this.kit()); this.room?.setKit(EQUAL.has(this.place) ? 0 : kitCode(this.trying ?? this.kit()), this.place in SHOP); }
  /** something new was bought: it goes on while we look */
  fit(at: Stage): void { this.enter(); const p = SHOP[at]; if (p) this.room?.shop?.fit(p); }
  watch(): StopWatch | null { return this.room?.shop?.watch ?? null; }
  /** start the next menu from a given picture: the car is already on the screen, only the world changes round it */
  from(s: Shot): void { if (this.room) { this.room.setShot(s, true); this.room.setShot(this.at); } }
  get shot(): Shot | null { return this.room?.shot ?? null; }
  /** a race is chosen: in behind the car, at once */
  depart(): void { this.circuit = null; this.hang(); this.at = STAGES.launch; this.place = 'launch'; this.enter(); this.room?.setShot(this.at, false, 7.2); this.room?.surge(1); }

  /** the last picture taken */
  photo: { key: string; c: HTMLCanvasElement } | null = null;
  /** the picture for the licence, taken in the studio next door. Drawn on the canvas between two frames, so nobody sees it happen */
  portrait(): HTMLCanvasElement | null {
    const key = this.team + this.seat + JSON.stringify(this.look); if (this.photo?.key === key) return this.photo.c; const q = this.room?.portrait(); if (!q || !this.view) return null;
    const e = this.engine, v: ViewSpec = { scene: q.scene, camera: q.camera, rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: -1, speed: 0, wetLens: 0 }; e.render([v], 0); e.render([v], 0);
    const from = e.renderer.domElement, c = document.createElement('canvas'), h = from.height, w = Math.min(from.width, h * PHOTO); c.width = Math.round(PHOTO * 560); c.height = 560; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(from, (from.width - w) / 2, 0, w, h, 0, 0, c.width, c.height);
    e.render([this.view], 0); this.photo = { key, c }; return c;
  }

  /** throw the scene away; the next update builds a fresh one */
  invalidate(): void { this.room?.dispose(); this.room = null; }

  update(dt: number): ViewSpec {
    if (!this.room || this.tier !== this.engine.homeTier) this.build();
    const r = this.room!, el = this.engine.renderer.domElement;
    const a = Math.max(0.5, el.clientWidth / Math.max(1, el.clientHeight)); r.camera.aspect = a;
    // the tablet has been turned over: the whole car again, from the same side
    if (Math.abs(a - this.aspect) > .01) { this.aspect = a; if (this.place in HAND) r.setShot((this.at = roomy(STAGES[this.place], a)), false, 6.4, true); }
    if (this.ahead > 0 && (this.ahead -= dt) <= 0) { r.prepareShop(); const k = this.kit(); this.bench.prepare(SLOTS.map((s) => k[s])); }
    r.update(dt);
    // the room smears past a quick swing, the car in the middle of it does not
    this.whip.x = Math.max(-.12, Math.min(.12, r.sweep * .02)); this.whip.cx = .5 + r.shot.x / 2;
    return this.view!;
  }

  /** after `update`: does the picture have to be drawn again? Ask only if it will be. `all` = whatever has changed, something has */
  news(dt: number, all: boolean): boolean {
    const r = this.room!; if (!r.news(this.engine.renderer.domElement.clientHeight, dt, all)) return false; this.view!.pace = r.pace; return true;
  }

  private hang(): void {
    if (!this.circuit) { this.room?.setCircuit(null); return; }
    const m = mapOf(this.circuit); this.room?.setCircuit({ id: m.id, p: m.p, h: m.h, drs: m.drs, box: m.box, color: GLOW[circuitById(m.id).theme] });
  }
  private build(): void {
    const az = this.room?.turned ?? null; this.room?.dispose(); this.hand.rest();
    this.tier = this.engine.homeTier;
    const r = (this.room = createShowroomScene(this.engine.renderer, this.engine.homeTier, this.hand));
    r.setTeam(this.team, this.seat,this.look); r.setShot(az === null ? this.at : { ...this.at, az }, true); this.hang(); this.enter(); r.setTraining(this.visit);
    this.view = { scene: r.scene, camera: r.camera, rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: -1, speed: 0, wetLens: 0, whip: this.whip };
  }
}
/** width of the licence picture over its height */
export const PHOTO = 0.78;
const GLOW = { river: '#36d6a4', coast: '#23c4dd', airfield: '#5aa0ff', city: '#8a5bff', forest: '#4fd684', desert: '#ff7a3a', ardennes: '#e6b823', paulista: '#ffda36', satoyama: '#f08aa6' } as const;
export { STAGES };
