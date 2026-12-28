/**
 * The loading film, seen from the page. Our own car runs along the chosen circuit while the race is being built, and with the
 * progress the picture is finished in five acts: shapes, materials, a mirroring road, light, grade. The last act looks like the
 * race, stands where the race's camera starts, and dissolves into it.
 *
 * It lives in a worker with a canvas of its own (film/worker.ts), is warmed up while the player is still in the menus, and is
 * thrown away when the race begins. Where a browser cannot do that, or somebody asked for less motion, `ok()` says no and the
 * plain loading screen stays.
 */
import type { Shot } from '../render/shot';
import { reducedMotion } from '../ui/dom';
import type { FilmCar } from './film';

export type FilmCall =
  | { t: 'open'; canvas: OffscreenCanvas; w: number; h: number; tier: 'low' | 'medium' | 'high'; force: boolean }
  | { t: 'want'; circuit: string; cars: FilmCar[] }
  | { t: 'play'; rain: number; shot: Shot | null; quick: boolean }
  | { t: 'x'; x: number } | { t: 'size'; w: number; h: number } | { t: 'stop' };
export type FilmNews = { t: 'ready' } | { t: 'first' } | { t: 'no'; why: string } | { t: 'tick'; act: number; kmh: number; x: number; shot: Shot };

/** loading progress → film progress; the last act has begun before the long wait for the graphics driver */
const PACE = [[0, 0], [0.069, 0.16], [0.465, 0.25], [0.5, 0.46], [0.65, 0.56], [0.8, 0.64], [0.82, 0.66], [0.88, 0.84], [0.94, 0.87], [0.999, 0.93], [1, 1]];
/** test hook: ?film=1 plays it even where it would be too slow, ?film=0 never */
const ASK = new URLSearchParams(location.search).get('film'), FORCE = ASK === '1';
let broken = ASK === '0';
export class Film {
  static ok(): boolean { return !broken && typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype && !reducedMotion(); }
  readonly el = document.createElement('div');
  private worker: Worker | null = null; private key = ''; private canvas: HTMLCanvasElement | null = null;
  /** what the ride looks like right now; null until the first picture is on the screen */
  shot: Shot | null = null;
  playing = false;
  /** the set stands: from now on play() has a picture within a frame or two */
  ready = false;
  /** act 0..4, speed, progress of the film itself */
  onTick: ((act: number, kmh: number, x: number) => void) | null = null;
  onFirst: (() => void) | null = null;
  /** the browser took the film away in the middle: the plain loading screen has to do */
  onLost: (() => void) | null = null;
  constructor(private tier: () => 'low' | 'medium' | 'high') { this.el.className = 'film'; this.el.hidden = true; window.addEventListener('resize', () => this.worker && this.send({ t: 'size', ...this.dims() })); }
  private dims() { return { w: Math.max(2, Math.round(innerWidth * Math.min(devicePixelRatio || 1, 2))), h: Math.max(2, Math.round(innerHeight * Math.min(devicePixelRatio || 1, 2))) }; }
  private send(m: FilmCall, move: Transferable[] = []) { this.worker?.postMessage(m, move); }
  /** have the set for this circuit and these cars ready; cheap to call again and again */
  want(circuit: string, cars: FilmCar[]) {
    if (!Film.ok()) return; const key = JSON.stringify([circuit, cars]);
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); const c = (this.canvas = document.createElement('canvas')), o = c.transferControlToOffscreen(); this.el.replaceChildren(c); this.key = '';
        this.worker.onerror = () => { broken = true; this.lost(); }; this.worker.onmessage = (e: MessageEvent<FilmNews>) => this.news(e.data); this.send({ t: 'open', canvas: o, ...this.dims(), tier: this.tier(), force: FORCE }, [o]);
      } catch { broken = true; this.drop(); return; }
    }
    if (key !== this.key) { this.key = key; this.ready = false; this.send({ t: 'want', circuit, cars }); }
  }
  private lost() { const f = this.playing ? this.onLost : null; this.drop(); f?.(); }
  private news(m: FilmNews) {
    if (m.t === 'no') { console.info('loading film:', m.why); broken = true; this.lost(); return; }
    if (m.t === 'ready') this.ready = true;
    if (!this.playing) return;
    if (m.t === 'first') { this.el.hidden = false; this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); this.onFirst?.(); }
    else if (m.t === 'tick') { this.shot = m.shot; this.onTick?.(m.act, m.kmh, m.x); }
  }
  /** `from`: the picture that is on the screen now, as seen from the car; the film's camera starts there. `quick`: the circuit is still standing, so there is little to load */
  play(rain: number, from: Shot | null, quick: boolean): boolean { if (!this.worker) return false; this.shot = null; this.playing = true; this.el.getAnimations().forEach((a) => a.cancel()); this.send({ t: 'play', rain, shot: from, quick }); return true; }
  /** how far the loading is, 0..1. The five acts are spread over the time things take, not over their number */
  set(p: number) { if (!this.playing) return; let i = 1; while (i < PACE.length - 1 && p > PACE[i][0]) i++; const [a, x] = PACE[i - 1], [b, y] = PACE[i]; this.send({ t: 'x', x: x + (y - x) * Math.min(1, Math.max(0, (p - a) / (b - a))) }); }
  /** is there a picture to dissolve from? */
  get visible() { return this.playing && !this.el.hidden; }
  /** into the race; the film runs on until it can no longer be seen, then everything it needed is given back */
  melt(ms = 560) {
    if (!this.visible) { this.drop(); return; } this.playing = false; this.onTick = this.onFirst = this.onLost = null;
    const a = this.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.35, 0, .3, 1)', fill: 'forwards' }); a.onfinish = () => this.drop();
  }
  drop() { this.el.getAnimations().forEach((a) => { a.onfinish = null; a.cancel(); }); this.el.hidden = true; this.playing = this.ready = false; this.shot = null; this.onTick = this.onFirst = this.onLost = null; this.worker?.terminate(); this.worker = null; this.key = ''; this.canvas?.remove(); this.canvas = null; }
}
