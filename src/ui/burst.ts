/**
 * The loud moments: a place won, a place lost, a record. Up in the sky over the road, over within a second or so,
 * with a flash at the very edges of the picture that the eye catches without leaving the braking point.
 */
import { formatTime } from '../core/math';
import { div, el, reducedMotion, span } from './dom';
import { SNAP, roll } from './motion';

export type BurstKind = 'up' | 'dn' | 'rec' | 'pb';
type Rim = BurstKind | 'win' | 'fin';
const LIFE: Record<BurstKind, number> = { up: 1250, dn: 1000, rec: 2300, pb: 2300 };

export class Burst {
  readonly el = div('brst');
  /** lights at the left and right border of the view */
  readonly rim = div('rim', el('i'), el('i'));
  private box: HTMLElement | null = null; private t = 0; private kind: BurstKind = 'up';
  private show(kind: BurstKind, big: HTMLElement, title: string, sub: string) {
    window.clearTimeout(this.t); this.box?.remove(); this.kind = kind;
    const box = (this.box = div('brst__b brst__b--' + kind, kind === 'dn' ? null : div('brst__fan', el('i'), el('i'), el('i'), el('i'), el('i'), el('i')), big, div('brst__x', div('brst__in', span('brst__t', title), sub ? span('brst__s', sub) : null))));
    this.el.append(box);
    if (!reducedMotion()) {
      big.animate([{ scale: kind === 'dn' ? '1.25' : '2', opacity: 0 }, { opacity: 1, offset: 0.12 }, { scale: '1', opacity: 1 }], { duration: 340, easing: SNAP });
      this.glow(kind);
    }
    this.t = window.setTimeout(() => { box.classList.add('bye'); this.t = window.setTimeout(() => { box.remove(); if (this.box === box) this.box = null; }, 170); }, LIFE[kind]);
  }
  glow(kind: Rim) {
    if (reducedMotion()) return; const o = kind === 'dn' ? 0.45 : 0.8; this.rim.dataset.k = kind;
    for (const [i, e] of [...this.rim.children].entries()) e.animate([{ opacity: 0, translate: `${i ? 40 : -40}% 0` }, { opacity: o, translate: '0 0', offset: 0.14 }, { opacity: 0, translate: `${i ? 30 : -30}% 0` }], { duration: kind === 'dn' ? 420 : kind === 'win' ? 1100 : 620, easing: 'ease-out' });
  }
  /** a record on the screen is not wiped off by the next change of places */
  private get held() { return !!this.box && (this.kind === 'rec' || this.kind === 'pb'); }
  place(pos: number, up: boolean, title: string, sub: string) { if (!this.held) this.show(up ? 'up' : 'dn', div('brst__n', span('brst__a', up ? '▲' : '▼'), String(pos)), title, sub); }
  record(kind: 'rec' | 'pb', time: number, title: string, sub: string) {
    const n = div('brst__n brst__n--t'); roll(n, time, (v) => formatTime(v), { from: time + 1.9, ms: 420 }); this.show(kind, n, title, sub);
  }
  clear() { window.clearTimeout(this.t); this.box?.remove(); this.box = null; }
}
