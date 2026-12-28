import { keyName } from '../input/bindings';
/**
 * The rear wing's state, readable without looking for it: a plate under the car whose bar runs out where the wing shuts by itself,
 * and green rails at both borders of the view for exactly as long as it is open.
 */
import type { CarState } from '../core/types';
import { Bar, Cls, Txt, div, el, raw, reducedMotion, span } from './dom';
import { SNAP } from './motion';
import { keyOr } from './coach';

/** the wing from the side: endplate, main plane, and the flap that lies down */
export const WING = '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M4 30c12 3 24 2 34-4l2 5c-11 7-24 8-36 5z" fill="currentColor"/><path class="wng__flap" d="M40 22c5-5 8-11 10-19l6 2c-2 9-6 16-12 22z" fill="currentColor"/></svg>';
/** seconds the plate stays to say that the wing has shut */
const SHUT = 1.1;

export class Wing {
  readonly el: HTMLElement;
  /** lives next to the other border lights, behind the panels */
  readonly rails = div('wrl', el('i'), el('i'));
  private state: Cls; private rail: Cls; private word = new Txt(span('wng__w')); private left: Bar; private whole = 1; private open = false; private t = 0;
  constructor(private c: CarState, private auto: () => boolean) {
    const b = el('b'); this.left = new Bar(b, 'X', 120);
    this.el = div('wng', raw(WING, 'wng__i'), span('wng__n', 'DRS'), this.word.el, span('wng__key', keyOr([keyName('drs')], 'RB')), span('wng__bar', b));
    this.state = new Cls(this.el); this.rail = new Cls(this.rails);
  }
  update(dt: number) {
    const c = this.c;
    const active=c.drsOpen && !c.finished && !c.retired;
    if (active !== this.open) {
      this.open = active; this.t = this.open ? 0 : SHUT; const still = reducedMotion();
      if (this.open) this.whole = Math.max(60, c.drsLeft);
      if (!still) {
        this.el.animate(this.open ? [{ scale: '1.35' }, { scale: '1' }] : [{ translate: '0 0' }, { translate: '0 .5rem', offset: 0.3 }, { translate: '0 0' }], { duration: 320, easing: SNAP });
        for (const [i, e] of [...this.rails.children].entries()) e.animate(this.open
          ? [{ transform: `translateX(${i ? 100 : -100}%) scaleX(3)` }, { transform: 'none' }]
          : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${i ? 100 : -100}%)` }], { duration: this.open ? 260 : 240, easing: this.open ? SNAP : 'ease-in' });
      }
    }
    this.t -= dt;
    const s = c.retired || c.finished ? '' : this.open ? 'open' : this.t > 0 ? 'shut' : c.drsAllowed && !this.auto() && c.brake < 0.05 ? 'ready' : '';
    this.state.set(s); this.rail.set(s==='open' ? 'open' : ''); this.word.set(s === 'open' ? '열림' : s === 'shut' ? '닫힘' : '');
    this.left.set(this.open ? c.drsLeft / this.whole : 0);
  }
}
