/**
 * How the interface moves. One spring, one slant, one order: things arrive one after another from the side the camera is turning
 * from, leave together, and answer a press at once. Only transform, translate and opacity are animated, so the browser can do it
 * without the main thread, also while a circuit is being built.
 */
import { reducedMotion } from './dom';
import { Spring } from '../core/spring';

/** a spring as a CSS easing; browsers without linear() get a curve with the same swing */
const springCss = (z: number, w: number, n = 26) => {
  if (!(globalThis.CSS?.supports?.('transition-timing-function', 'linear(0, 1)') ?? false)) return z < 0.95 ? 'cubic-bezier(.2, 1.3, .35, 1)' : 'cubic-bezier(.16, .9, .24, 1)';
  const s = new Spring(0, w, z), p = ['0']; for (let i = 1; i < n; i++) p.push(s.step(1, 1 / n).toFixed(3)); return `linear(${p.join(', ')}, 1)`;
};
/** SNAP swings past a little, GLIDE does not */
export const SNAP = springCss(0.68, 11), GLIDE = springCss(1, 9.5), IN = 'cubic-bezier(.6, 0, .9, .5)';
export function motionVars(root: HTMLElement) { root.style.setProperty('--snap', SNAP); root.style.setProperty('--glide', GLIDE); }

export type Way = 1 | -1;
/** things that arrive one by one. data-in on an element overrides where it comes from: l r u d (toward), z (grows), - (stays put) */
const ITEMS = '.brand, .scr__title, .mrow, .opt, .btn, .trow, .seat, .tile, .fld, .medal, .badge, .stand__r, .hub__h, .cal__r, .rtab__r, .tab, .les, .hints, [data-in]';
const FROM: Record<string, [number, number]> = { l: [6, 0], r: [-6, 0], u: [0, 3.4], d: [0, -3.4] };

/** let the children of a screen slide in, top to bottom */
export function enter(root: HTMLElement, way: Way, o: { delay?: number; gap?: number; max?: number } = {}) {
  if (reducedMotion()) return;
  const gap = o.gap ?? 21, max = o.max ?? 330; let i = 0;
  const all = root.querySelectorAll<HTMLElement>(ITEMS);
  for (const e of all) {
    const k = e.dataset.in; if (k === '-' || (e.parentElement?.closest(ITEMS) && !k)) continue;
    const at = (o.delay ?? 0) + (e.dataset.at ? +e.dataset.at : Math.min(max, i++ * gap)), [x, y] = (k && FROM[k]) || [5.2 * way, 0];
    if (k === 'z') e.animate([{ scale: '.72', opacity: 0 }, { scale: '1', opacity: 1 }], { duration: 460, delay: at, easing: SNAP, fill: 'backwards' });
    else {
      e.animate([{ translate: `${x}rem ${y}rem` }, { translate: '0 0' }], { duration: 440, delay: at, easing: GLIDE, fill: 'backwards' });
      e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, delay: at, easing: 'linear', fill: 'backwards' });
    }
  }
}

/** one thing slides in; used where a whole screen would be too much */
export function slide(e: Element | null | undefined, x: number, y: number, delay = 0, ms = 460) {
  if (!e || reducedMotion()) return;
  e.animate([{ translate: `${x}rem ${y}rem` }, { translate: '0 0' }], { duration: ms, delay, easing: GLIDE, fill: 'backwards' });
  e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, delay, easing: 'linear', fill: 'backwards' });
}

const going = new WeakMap<HTMLElement, () => void>();
/** the old screen steps aside; it is already dead to input */
export function leave(e: HTMLElement, way: Way, ms = 130, how: 'side' | 'in' = 'side') {
  if (reducedMotion()) { e.remove(); return; }
  e.inert = true; e.classList.add('leaving');
  const a = e.animate(how === 'in' ? [{ scale: '1' }, { scale: '1.05' }] : [{ translate: '0 0' }, { translate: `${-4.5 * way}rem 0` }], { duration: ms, easing: IN, fill: 'forwards' }), f = e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms * 0.75, easing: 'ease-out', fill: 'forwards' });
  const done = () => { going.delete(e); a.cancel(); f.cancel(); e.inert = false; e.classList.remove('leaving'); e.remove(); };
  a.onfinish = done; going.set(e, () => { a.onfinish = null; a.cancel(); f.cancel(); going.delete(e); e.inert = false; e.classList.remove('leaving'); });
}
/** a screen that comes back while it was still leaving */
export const recall = (e: HTMLElement) => going.get(e)?.();

/** one answer to a press or a change: the thing itself jumps, briefly */
export function pop(e: Element, from = 1.35, ms = 320) { if (!reducedMotion()) e.animate([{ scale: String(from) }, { scale: '1' }], { duration: ms, easing: SNAP }); }
/** a value that changed slides in from where it was turned */
export function nudge(e: Element, x: number, y = 0) {
  if (reducedMotion()) return;
  e.animate([{ translate: `${x}rem ${y}rem`, opacity: 0.1 }, { translate: '0 0', opacity: 1 }], { duration: 260, easing: SNAP });
}

/** numbers that run up to their value. All of them share one frame callback */
interface Run { e: Node; a: number; b: number; f: (v: number) => string; t0: number; ms: number; last: string }
const runs: Run[] = []; let ticking = false;
const tick = (now: number) => {
  for (let i = runs.length - 1; i >= 0; i--) {
    const r = runs[i], k = (now - r.t0) / r.ms; if (k < 0) continue;
    const s = k >= 1 ? r.f(r.b) : r.f(r.a + (r.b - r.a) * (1 - (1 - k) ** 3));
    if (s !== r.last) { r.last = s; r.e.textContent = s; }
    if (k >= 1) runs.splice(i, 1);
  }
  if (runs.length) requestAnimationFrame(tick); else ticking = false;
};
export function roll(e: Node, to: number, f: (v: number) => string, o: { from?: number; ms?: number; delay?: number } = {}) {
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].e === e) runs.splice(i, 1);
  if (reducedMotion()) { e.textContent = f(to); return; }
  const a = o.from ?? 0, first = f(a); e.textContent = first;
  runs.push({ e, a, b: to, f, t0: performance.now() + (o.delay ?? 0), ms: o.ms ?? 620, last: first });
  if (!ticking) { ticking = true; requestAnimationFrame(tick); }
}

/**
 * The picture that stays up while the world behind it is exchanged: a flat copy of the last frame between the 3D view and the interface.
 * It goes away either as a dissolve (when the car stands in the same place in both) or behind a slanted edge.
 */
export class Veil {
  readonly el = document.createElement('div');
  readonly still = document.createElement('canvas');
  private clip = document.createElement('div'); private edge = document.createElement('div');
  private anims: Animation[] = [];
  up = false;
  constructor() {
    this.el.className = 'veil'; this.clip.className = 'veil__clip'; this.edge.className = 'veil__edge'; this.still.className = 'veil__still';
    this.clip.append(this.still); this.el.append(this.clip, this.edge); this.el.hidden = true;
  }
  /** freeze the creeping where it is, so a dissolve lines up */
  private freeze() { for (const a of this.anims) a.pause(); }
  private stop() { for (const a of this.anims) { a.onfinish = null; a.cancel(); } this.anims = []; }
  /** `drift` keeps the held picture alive: it creeps closer until something new is ready */
  hold(o: { drift?: number; ms?: number } = {}) {
    this.stop(); this.up = true; this.el.hidden = false; this.edge.hidden = true;
    if (o.drift && !reducedMotion()) this.anims.push(this.still.animate([{ scale: '1' }, { scale: String(o.drift) }], { duration: o.ms ?? 9000, easing: 'cubic-bezier(.1, .5, .5, 1)', fill: 'forwards' }));
  }
  /** how far the held picture has crept in by now */
  get zoom() { return this.up ? +getComputedStyle(this.still).scale.split(' ')[0] || 1 : 1; }
  melt(ms = 420) {
    if (!this.up) return; this.up = false;
    if (reducedMotion()) { this.gone(); return; }
    this.freeze(); const a = this.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.3, 0, .4, 1)', fill: 'forwards' }); this.anims.push(a); a.onfinish = () => this.gone();
  }
  /** a slanted edge runs across and takes the old picture with it */
  slash(way: Way = 1, ms = 430) {
    if (!this.up) return; this.up = false;
    if (reducedMotion()) { this.gone(); return; }
    // the frame moves away, the picture inside moves back by as much: only the edge travels, and the compositor does it all
    const o = { duration: ms, easing: 'cubic-bezier(.62, .02, .2, 1)', fill: 'forwards' } as const, d = way * -128;
    this.edge.hidden = false; this.edge.classList.toggle('veil__edge--r', way < 0);
    const a = this.clip.animate([{ transform: 'translateX(0) skewX(-12deg)' }, { transform: `translateX(${d}%) skewX(-12deg)` }], o);
    this.anims.push(a, this.still.animate([{ transform: 'skewX(12deg) translateX(0)' }, { transform: `skewX(12deg) translateX(${-d * 1.24}vw)` }], o),
      this.edge.animate([{ transform: 'translateX(0) skewX(-12deg)' }, { transform: `translateX(${d * 1.24}vw) skewX(-12deg)` }], o));
    a.onfinish = () => this.gone();
  }
  private gone() { this.stop(); this.el.hidden = true; this.up = false; }
  drop() { this.gone(); }
}
