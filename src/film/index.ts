/**
 * The loading film, seen from the page. While the race is being built our own car leaves the garage of its team: it is dark, the starter
 * turns, the engine catches, the lamps come on, the shutter goes up, and the car is out sideways on smoking tyres and away down the pit
 * lane of the chosen circuit, in its weather. How long
 * each part takes follows from how far the loading is (plot.ts); at the end the camera stands behind the car the way the race's own
 * does, and one picture dissolves into the other.
 *
 * It lives in a worker with a canvas of its own (film/worker.ts), is warmed up while the player is still in the menus, and is
 * thrown away when the race begins. Where a browser cannot do that, or somebody asked for less motion, `ok()` says no and the
 * plain loading screen stays.
 */
import type { Shot } from '../render/shot';
import { reducedMotion } from '../ui/dom';
import type { FilmCar } from './film';
import type { Cues } from './plot';
import { tyrePicture, type TyrePicture } from './tyre';

export type FilmCall =
  | { t: 'open'; canvas: OffscreenCanvas; w: number; h: number; tier: 'low' | 'medium' | 'high'; force: boolean; tyre: TyrePicture }
  | { t: 'want'; circuit: string; cars: FilmCar[] }
  | { t: 'play'; rain: number; shot: Shot | null; quick: boolean; hint: number }
  | { t: 'x'; x: number } | { t: 'size'; w: number; h: number } | { t: 'stop' };
export type FilmNews = { t: 'ready' } | { t: 'first' } | { t: 'out'; shot: Shot } | { t: 'no'; why: string } | ({ t: 'tick'; x: number; shot: Shot | null } & Cues);

/** loading progress → share of the time it takes: the steps of the loading are not equally long, the long wait for the graphics driver comes last */
const PACE = [[0, 0], [0.069, 0.16], [0.465, 0.25], [0.5, 0.46], [0.65, 0.56], [0.8, 0.64], [0.82, 0.66], [0.88, 0.84], [0.94, 0.87], [0.999, 0.93], [1, 1]];
/** test hook: ?film=1 plays it even where it would be too slow, ?film=0 never */
const ASK = new URLSearchParams(location.search).get('film'), FORCE = ASK === '1';
let broken = ASK === '0';
export class Film {
  static ok(): boolean { return !broken && typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype && !reducedMotion(); }
  readonly el = document.createElement('div');
  private worker: Worker | null = null; private key = ''; private canvas: HTMLCanvasElement | null = null;
  /** where the camera stands, as seen from the car: only while it stands behind it. Null for the cameras along the lane */
  shot: Shot | null = null;
  playing = false;
  /** the set stands: from now on play() has a picture within a frame or two */
  ready = false;
  /** speed, share of the bar */
  onTick: ((kmh: number, x: number) => void) | null = null;
  onFirst: (() => void) | null = null;
  /** the browser took the film away in the middle: the plain loading screen has to do */
  onLost: (() => void) | null = null;
  /** what the sound goes by, and one last word when the picture is gone for any reason */
  onSound: ((c: Cues) => void) | null = null; onQuiet: (() => void) | null = null;
  constructor(private tier: () => 'low' | 'medium' | 'high') { this.el.className = 'film'; this.el.hidden = true; window.addEventListener('resize', () => this.worker && this.send({ t: 'size', ...this.dims() })); }
  private dims() { return { w: Math.max(2, Math.round(innerWidth * Math.min(devicePixelRatio || 1, 2))), h: Math.max(2, Math.round(innerHeight * Math.min(devicePixelRatio || 1, 2))) }; }
  private send(m: FilmCall, move: Transferable[] = []) { this.worker?.postMessage(m, move); }
  /** where the menu's clock starts that waits for the player to settle on something: most of the way there as long as nothing has been prepared at all */
  get pause() { return this.worker ? 0 : 0.7; }
  /** have the set for this circuit and these cars ready; cheap to call again and again */
  want(circuit: string, cars: FilmCar[]) {
    if (!Film.ok()) return; const key = JSON.stringify([circuit, cars]);
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); const c = (this.canvas = document.createElement('canvas')), o = c.transferControlToOffscreen(); this.el.replaceChildren(c); this.key = '';
        this.worker.onerror = () => { broken = true; this.lost(); }; this.worker.onmessage = (e: MessageEvent<FilmNews>) => this.news(e.data); const tier = this.tier(), tyre = tyrePicture(tier); this.send({ t: 'open', canvas: o, ...this.dims(), tier, force: FORCE, tyre }, [o, tyre.data.buffer]);
      } catch { broken = true; this.drop(); return; }
    }
    if (key !== this.key) { this.key = key; this.ready = false; this.send({ t: 'want', circuit, cars }); }
  }
  private lost() { const f = this.onLost; this.drop(); f?.(); }
  private news(m: FilmNews) {
    if (m.t === 'no') { console.info('loading film:', m.why); broken = true; this.lost(); return; }
    if (m.t === 'ready') this.ready = true;
    if (!this.playing) return;
    if (m.t === 'out') { this.shot = m.shot; this.exited = true; this.release?.(); }
    if (m.t === 'first') { this.el.hidden = false; this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' }); this.onFirst?.(); }
    else if (m.t === 'tick') { this.lastTick = performance.now(); this.shot = m.shot; this.onTick?.(m.kmh, m.x); this.onSound?.(m); }
  }
  /** `from`: the picture that is on the screen now, as seen from the car; the film's camera starts there. `quick`: the circuit is still standing, so there is little to load; `hint`: seconds it took the last time */
  play(rain: number, from: Shot | null, quick: boolean, hint: number): boolean { if (!this.worker) { this.lost(); return false; } this.release?.(); this.exited = false; this.shot = null; this.playing = true; this.el.getAnimations().forEach((a) => a.cancel()); this.send({ t: 'play', rain, shot: from, quick, hint }); return true; }
  /** how far the loading is, 0..1 */
  set(p: number) { if (!this.playing) return; let i = 1; while (i < PACE.length - 1 && p > PACE[i][0]) i++; const [a, x] = PACE[i - 1], [b, y] = PACE[i]; this.send({ t: 'x', x: x + (y - x) * Math.min(1, Math.max(0, (p - a) / (b - a))) }); }
  private exited = false;
  private lastTick = 0;
  private release: (() => void) | null = null;
  /** Only the ready race can wait here. A lost worker must never strand it. */
  finish(hint: (show: boolean) => void): Promise<void> {
    if (!this.playing || this.exited) return Promise.resolve();
    return new Promise(resolve => {
      const ready = performance.now(), controls = new AbortController();
      const skip = (e: KeyboardEvent | PointerEvent) => {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.timeStamp >= ready && !('repeat' in e && e.repeat)) this.release?.();
      };
      const done = () => {
        clearTimeout(timeout); controls.abort();
        this.release = null; hint(false); resolve();
      };
      // Guard a silent worker, without cutting off a film still moving.
      // The race submits three full rehearsal frames before handover. A live
      // film may be queued behind all three even though the worker is healthy.
      const silence = this.visible ? 30000 : 4000;
      this.lastTick = ready;
      const check = () => {
        const left = silence - (performance.now() - this.lastTick);
        if (left <= 0) done(); else timeout = setTimeout(check, left);
      };
      let timeout = setTimeout(check, silence);
      this.release = done;
      window.addEventListener('keydown', skip, { capture: true, signal: controls.signal });
      window.addEventListener('pointerdown', skip, { capture: true, signal: controls.signal });
      hint(true);
    });
  }
  /** is there a picture to dissolve from? */
  get visible() { return this.playing && !this.el.hidden; }
  /** into the race; the film runs on until it can no longer be seen, then everything it needed is given back */
  melt(ms = 560) {
    if (!this.visible) { this.drop(); return; } this.playing = false; this.onTick = this.onFirst = this.onLost = null; this.onQuiet?.();
    const a = this.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.35, 0, .3, 1)', fill: 'forwards' }); a.onfinish = () => this.drop();
  }
  drop() { this.release?.(); this.el.getAnimations().forEach((a) => { a.onfinish = null; a.cancel(); }); this.el.hidden = true; if (this.playing) this.onQuiet?.(); this.playing = this.ready = false; this.shot = null; this.onTick = this.onFirst = this.onLost = null; this.worker?.terminate(); this.worker = null; this.key = ''; this.canvas?.remove(); this.canvas = null; }
}
