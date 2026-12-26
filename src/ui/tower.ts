/** Timing tower: one absolutely placed row per car, sliding to its new slot. */
import type { SessionLike, Standing } from '../core/types';
import { Cls, Flag, Sty, Txt, div, el, span } from './dom';
import { ICON } from './icons';
import { emblem, teamVar } from './parts';
import { COMPOUNDS } from '../data/teams';

interface TRow { el: HTMLElement; y: Sty; pos: Txt; gap: Txt; pen: Txt; state: Cls; move: Cls; ty: Txt; tyc: Sty; fast: Flag; near: Flag; vis: Flag; nextGap: number; lastPos: number }

export class Tower {
  readonly el: HTMLElement;
  private rows: TRow[] = [];
  private lap: Txt; private mode: Txt; private body: HTMLElement;
  private interval = false; private modeT = 0; private start = -1; private shown = 0;
  fastest = -1;
  constructor(private s: SessionLike, private me: number, private limit: number) {
    this.lap = new Txt(span('tw__lap')); this.mode = new Txt(span('tw__mode'));
    this.body = div('tw__body');
    this.el = div('tw', div('tw__head', emblem('tw__em'), span('tw__lk', '랩'), this.lap.el, this.mode.el), this.body);
    this.el.style.setProperty('--n', String(Math.min(limit, s.cars.length)));
    for (const c of s.cars) {
      const pos = new Txt(span('tw__p')), gap = new Txt(span('tw__g')), pen = new Txt(span('tw__pen')), ty = new Txt(span('tyre tw__t'));
      const e = teamVar(div('tw__r' + (c.id === me ? ' me' : c.player >= 0 ? ' riv' : ''), pos.el, span('tw__bar'), span('tw__c', c.driver.code), pen.el, gap.el, ty.el), c.team.id);
      this.body.append(e);
      this.rows.push({ el: e, y: new Sty(e, 'transform'), pos, gap, pen, state: new Cls(e), move: new Cls(e), ty, tyc: new Sty(ty.el, '--c'), fast: new Flag(e, 'fast'), near: new Flag(e, 'near'), vis: new Flag(e, 'hid'), nextGap: 0, lastPos: 0 });
    }
    this.mode.set('리더와 차이');
  }
  /** ~6 Hz */
  update(now: number) {
    const s = this.s, st = s.standings, n = st.length;
    if (now - this.modeT > 14) { this.modeT = now; this.interval = !this.interval; this.mode.set(this.interval ? '앞차와 간격' : '리더와 차이'); for (const r of this.rows) r.nextGap = 0; }
    const lead = s.cars[st[0].car];
    this.lap.set(`${Math.min(s.config.laps, Math.max(1, lead.lap + 1))} / ${s.config.laps}`);
    // a short tower shows a window around its own driver
    let from = 0;
    if (n > this.limit) { const p = st.findIndex((q) => q.car === this.me); from = Math.max(0, Math.min(n - this.limit, p - Math.floor((this.limit - 1) / 2))); }
    this.start = from; this.shown = Math.min(n, this.limit);
    for (let i = 0; i < n; i++) {
      const q = st[i], c = s.cars[q.car], r = this.rows[q.car], k = i - from;
      r.vis.set(k < 0 || k >= this.limit);
      r.y.set(`translateY(calc(${k} * var(--rh)))`);
      if (r.lastPos !== i + 1) { r.lastPos = i + 1; r.nextGap = 0; }
      r.pos.set(String(i + 1));
      r.move.set(q.delta > 0 ? 'up' : q.delta < 0 ? 'dn' : '');
      r.fast.set(this.fastest === q.car);
      r.ty.set(c.compound); r.tyc.set(COMPOUNDS[c.compound].color);
      r.pen.set(q.penalty > 0 ? `+${q.penalty}s` : '');
      const pit = c.pit.phase !== 'none' && c.pit.phase !== 'requested';
      const mode = c.retired ? 'out' : c.finished ? 'fin' : pit ? 'pit' : '';
      if (mode !== '') r.nextGap = 0;
      r.state.set(mode && 'st-' + mode);
      r.near.set(!mode && i > 0 && q.lapsDown === 0 && q.gapAhead < 1 && s.phase === 'race' && s.time > 8);
      if (mode === 'out') r.gap.set('OUT');
      else if (mode === 'pit') r.gap.set('PIT');
      else if (now >= r.nextGap) {
        // refreshed about once a second and staggered, like a real feed: calm enough to read
        r.nextGap = now + 0.9 + (q.car % 5) * 0.06;
        r.gap.set(this.gap(q, i, st));
      }
    }
  }
  private gap(q: Standing, i: number, st: Standing[]): string {
    if (this.s.phase === 'race' && this.s.time < 7) return ''; // off the grid at walking pace a gap in seconds means nothing
    if (this.s.phase !== 'race' && this.s.phase !== 'finished') return '';
    if (i === 0) return this.interval ? '선두' : '리더';
    const f = (t: number) => (t >= 60 ? `+${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}` : `+${Math.max(0, t).toFixed(3)}`);
    if (this.interval) return q.lapsDown > st[i - 1].lapsDown ? '+1랩' : f(q.gapAhead);
    return q.lapsDown > 0 ? `+${q.lapsDown}랩` : f(q.gapLeader);
  }
}
void el; void ICON;
