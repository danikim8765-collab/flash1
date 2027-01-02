/**
 * The parts in the cells of the garage. Every cell gets a picture, taken once and kept; only the part under the cursor is drawn live, turning.
 * Whatever takes time (the context, light, shapes, shaders, pictures) is one small step per frame, and while nobody looks at parts nothing runs at all.
 */
import type { ShowroomCar } from '../render/car/showroom';
import type { Engine } from '../render/engine/engine';
import { PartBench } from '../render/workshop/bench';

/** radians per second: once round in a quarter of a minute */
const PACE = Math.PI * 2 / 15;
/** pictures are shown at about this share of the size the turning part has, and in a little more light: their cells are dark */
const SMALL = .72;
const RATIO = { low: 1, medium: 1.25, high: 1.5, ultra: 2 } as const;
interface Cell { id: string; el: HTMLElement; done: string }

export class Bench {
  private gl: PartBench | null = null; private setup: Generator<void> | null = null; private failed = false;
  private cells: Cell[] = []; private photos = new Map<string, HTMLCanvasElement>(); private next: string[] = []; private warming = false;
  private at: { id: string; el: HTMLElement } | null = null; private live: { id: string; el: HTMLElement } | null = null;
  private yaw = 0; private whirl = 0; private wait = 0; private frame = 0; private coat = ''; private tier = ''; private w = 0; private h = 0; private ratio = 1; private ghost = document.createElement('canvas');
  private resizeAt = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private engine: Engine, private car: () => ShowroomCar | null) { this.ghost.className = 'p3__g'; addEventListener('resize', () => { this.resizeAt = performance.now() + 150; }); }

  /** a picture of this part goes into `el` as soon as there is one; what is in there stays until then */
  photo(id: string, el: HTMLElement): void { const c = this.cells.find((q) => q.el === el); if (c) { c.id = id; c.done = ''; } else this.cells.push({ id, el, done: '' }); }
  /** this one turns in `el` from now on; null = none does */
  turn(id: string | null, el?: HTMLElement): void { this.at = id && el ? { id, el } : null; }
  /** it was just bolted on: once round, quickly */
  spin(): void { if (!this.calm) this.whirl = 1; }
  /** somebody is about to come in: get everything ready that takes time */
  prepare(ids: string[]): void { for (const id of ids) if (!this.next.includes(id)) this.next.push(id); }

  /** once per frame while the menus are up */
  update(dt: number): void {
    if (!this.cells.length && !this.at && !this.next.length) return;
    if (this.tier && this.tier !== this.engine.homeTier) this.close(false);
    const car = this.car(), some = this.cells.find((c) => c.el.isConnected)?.el ?? this.at?.el; if (!car?.coat) return;
    if (this.cells.length) this.cells = this.cells.filter((c) => c.el.isConnected); if (this.at && !this.at.el.isConnected) this.at = null;
    if (this.failed || !this.work(car, some)) return;
    this.show(dt);
  }
  /** one step of what is still to do; false = not ready to draw yet */
  private work(car: ShowroomCar, some: HTMLElement | undefined): boolean {
    this.tier = this.engine.homeTier;
    if (!this.gl) { try { this.gl = new PartBench(this.engine.homeTier); this.setup = this.gl.setup(); } catch { this.failed = true; } return false; } // no second context to be had: the drawings stay
    const gl = this.gl; if (gl.lost) { this.close(false); this.failed = true; return false; }
    if (this.setup) { if (this.setup.next().done) this.setup = null; return false; }
    if (car.coat !== this.coat) { this.coat = car.coat; gl.paint(car.paint()); this.photos.clear(); for (const c of this.cells) c.done = ''; return gl.ready; }
    if (!gl.ready) { // one of each kind of surface, then the shaders, somewhere else than here
      if (!this.warming) { if (!gl.has('susp0')) { if (gl.ask('susp0')) gl.make('susp0'); return false; } this.warming = true; void gl.warm().catch(() => { if (this.gl === gl) this.failed = true; }); } return false;
    }
    // Keep the current pictures during a drag. Only rebuild if the cell size changed.
    if (some && (!this.w || (this.resizeAt && performance.now() >= this.resizeAt))) {
      const w = some.offsetWidth, h = some.offsetHeight; if (!w || !h) return false; this.resizeAt = 0;
      const ratio = Math.min(RATIO[this.engine.homeTier], devicePixelRatio || 1);
      if (w !== this.w || h !== this.h || ratio !== this.ratio) {
        this.w = w; this.h = h; this.ratio = ratio; gl.size(w, h, ratio); this.photos.clear(); for (const c of this.cells) c.done = '';
      }
    }
    // the part under the cursor first, then the pictures one sees, then what may be wanted soon
    const build = (id: string) => gl.has(id) || (gl.ask(id) && !!gl.make(id)), now = this.at; if (now && !gl.has(now.id) && build(now.id)) return true;
    if (this.w) for (const c of this.cells) if (c.done !== c.id) { const p = this.photos.get(c.id); if (p) { this.put(c, p); return true; } if (gl.has(c.id)) { this.put(c, this.take(gl, c.id)); return true; } if (build(c.id)) return true; }
    if (this.next.length && ++this.wait > 4) { this.wait = 0; const id = this.next[0]; if (gl.has(id)) { if (this.w && !this.photos.has(id)) this.take(gl, id); this.next.shift(); } else build(id); }
    return !!this.w;
  }
  private take(gl: PartBench, id: string): HTMLCanvasElement {
    gl.draw(id, 0, 1.3); this.frame = 0; const c = document.createElement('canvas'), k = this.ratio * SMALL; c.width = Math.round(this.w * k); c.height = Math.round(this.h * k); const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(gl.canvas, 0, 0, c.width, c.height); this.photos.set(id, c); return c;
  }
  private put(c: Cell, from: HTMLCanvasElement): void {
    let to = c.el.querySelector<HTMLCanvasElement>('.p3__s'); if (!to) { to = document.createElement('canvas'); to.className = 'p3__s'; c.el.append(to); }
    if (to.width !== from.width || to.height !== from.height) { to.width = from.width; to.height = from.height; } const g = to.getContext('2d')!; g.clearRect(0, 0, to.width, to.height); g.drawImage(from, 0, 0); c.done = c.id; c.el.classList.add('is-3d');
  }
  private show(dt: number): void {
    const gl = this.gl!, was = this.live, now = this.at && gl.has(this.at.id) ? this.at : null;
    if (was?.el !== now?.el || was?.id !== now?.id) {
      // the one that is put down fades from where it was to how it lies
      if (was && was.el !== now?.el && was.el.isConnected && !this.calm) { gl.draw(was.id, this.yaw); const c = this.ghost, k = gl.canvas; c.width = k.width; c.height = k.height; c.getContext('2d')!.drawImage(k, 0, 0); c.remove(); was.el.append(c); }
      was?.el.classList.remove('is-live'); this.live = now; this.whirl = was && now && was.el === now.el ? this.whirl : 0; this.yaw = 0; this.frame = 0;
      if (now) { now.el.append(gl.canvas); now.el.classList.add('is-3d', 'is-live'); } else gl.canvas.remove();
    }
    if (!now) return;
    if (!this.calm) { this.whirl = Math.max(0, this.whirl - dt * .9); this.yaw += dt * (PACE + 14 * this.whirl * this.whirl * this.whirl); }
    // it turns slowly: where frames are dear every second or third one will do
    const ms = this.engine.stats.frameMs, every = ms > 28 ? 3 : ms > 20 || this.engine.tier === 'low' ? 2 : 1;
    if (this.frame++ % every === 0) gl.draw(now.id, this.yaw);
  }
  /** a race begins: the card's memory is needed elsewhere */
  close(all = true): void {
    this.gl?.dispose(); this.gl = this.setup = null; this.warming = false; this.coat = this.tier = ''; this.w = 0; this.photos.clear(); this.live?.el.classList.remove('is-live'); this.live = null; this.ghost.remove(); for (const c of this.cells) c.done = ''; if (all) { this.cells = []; this.at = null; this.next = []; this.failed = false; }
  }
}
