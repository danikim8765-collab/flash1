/** Timing tower: one absolutely placed row per car, sliding to its new slot. */
import type { SessionLike, Standing } from '../core/types';
import { Cls, Flag, Sty, Txt, div, el, reducedMotion, span } from './dom';
import { slide } from './motion';
import { ICON } from './icons';
import { emblem, teamVar } from './parts';
import { COMPOUNDS } from '../data/teams';

interface TRow { el: HTMLElement; hit: HTMLElement; y: Sty; pos: Txt; gap: Txt; pen: Txt; state: Cls; move: Cls; ty: Txt; tyc: Sty; fast: Flag; near: Flag; vis: Flag; nextGap: number; lastPos: number }

/** rows of the short tower */
const TOP = 3, AROUND = 7;
export class Tower {
  readonly el: HTMLElement;
  private rows: TRow[] = [];
  private lap: Txt; private mode: Txt; private body: HTMLElement;
  private interval = false; private modeT = 0; 
  fastest = -1;
  /** the full field, whatever the setting says */
  all = false;
  private churn = 0; private bigUntil = 0; private calmAt = 0; private last = 0; private n = -1;
  /** limit: rows of the split-screen window; 0 = the solo tower, short or full */
  constructor(private s: SessionLike, private me: number, private limit: number, private full: () => boolean) {
    this.lap = new Txt(span('tw__lap')); this.mode = new Txt(span('tw__mode'));
    this.body = div('tw__body');
    this.el = div('tw', div('tw__head', emblem('tw__em'), span('tw__lk', '랩'), this.lap.el, this.mode.el), this.body);
    for (const c of s.cars) {
      const hit = el('i', 'tw__f'), pos = new Txt(span('tw__p')), gap = new Txt(span('tw__g')), pen = new Txt(span('tw__pen')), ty = new Txt(span('tyre tw__t'));
      const e = teamVar(div('tw__r' + (c.id === me ? ' me' : c.player >= 0 ? ' riv' : ''), hit, pos.el, span('tw__bar'), span('tw__c', c.driver.code), pen.el, gap.el, ty.el), c.team.id);
      this.body.append(e);
      this.rows.push({ el: e, hit, y: new Sty(e, 'transform'), pos, gap, pen, state: new Cls(e), move: new Cls(e), ty, tyc: new Sty(ty.el, '--c'), fast: new Flag(e, 'fast'), near: new Flag(e, 'near'), vis: new Flag(e, 'hid'), nextGap: 0, lastPos: 0 });
    }
    this.mode.set('선두');
  }
  /** the order builds up from the top */
  arrive(delay: number) { this.s.standings.forEach((q, i) => slide(this.rows[q.car].el, -13, 0, delay + Math.min(12, i) * 26, 420)); }
  /** a car that has changed places lights up while it slides to its new line; mine jumps out as well */
  private mark(r: TRow, up: boolean, mine: boolean) {
    if (reducedMotion()) return;
    r.hit.dataset.k = up ? 'up' : 'dn'; r.hit.animate([{ opacity: mine ? 1 : 0.8 }, { opacity: 0 }], { duration: mine ? 900 : 620, easing: 'ease-in' });
    if (mine) r.el.animate([{ scale: '1' }, { scale: '1.1 1.25', offset: 0.18 }, { scale: '1' }], { duration: 560, easing: 'ease-out' });
  }
  /** ~6 Hz */
  update(now: number) {
    const s = this.s, st = s.standings, n = st.length;
    if (now - this.modeT > 14) { this.modeT = now; this.interval = !this.interval; this.mode.set(this.interval ? '앞차' : '선두'); for (const r of this.rows) r.nextGap = 0; }
    const lead = s.cars[st[0].car];
    this.lap.set(`${Math.min(s.config.laps, Math.max(1, lead.lap + 1))} / ${s.config.laps}`);
    // short tower: the top three and three either side of me; the whole field when a lot is changing at once
    const dt = Math.max(0, now - this.last); this.last = now; this.churn = s.time < 16 ? 0 : this.churn * Math.exp(-dt / 3);
    // Browser bars can take the last few rows of a landscape tablet away from the map.
    const compact = this.el.closest('.touch') && window.innerWidth > window.innerHeight * 1.45;
    const big = this.limit === 0 && (this.all || n <= TOP + AROUND ||
      (!compact && (this.full() || s.phase !== 'race' || s.time < 15 || now < this.bigUntil)));
    const top = this.limit ? 0 : TOP, win = this.limit || AROUND, p = st.findIndex((q) => q.car === this.me);
    const from = big ? 0 : Math.max(top, Math.min(n - win, p - Math.floor((win - 1) / 2))), rows = big ? n : Math.min(n, top + win), split = !big && !this.limit && from > top;
    if (rows + (split ? 0.3 : 0) !== this.n) { this.n = rows + (split ? 0.3 : 0); this.el.style.setProperty('--n', String(this.n)); }
    for (let i = 0; i < n; i++) {
      const q = st[i], c = s.cars[q.car], r = this.rows[q.car];
      const k = big || i < top ? i : i < from ? top : Math.min(rows - 1, i - from + top), on = big || i < top || (i >= from && i < from + win);
      r.vis.set(!on);
      r.y.set(`translateY(calc(${k + (split && k >= top ? 0.3 : 0)} * var(--rh)))`);
      if (r.lastPos !== i + 1) { if (r.lastPos) { this.churn++; if (on && s.time > 6 && s.phase === 'race') this.mark(r, r.lastPos > i + 1, q.car === this.me); } r.lastPos = i + 1; r.nextGap = 0; }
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
    if (this.churn > 8 && now > this.calmAt) { this.bigUntil = now + 7; this.calmAt = now + 32; this.churn = 0; }
  }
  private gap(q: Standing, i: number, st: Standing[]): string {
    if (this.s.phase === 'race' && this.s.time < 7) return ''; // off the grid at walking pace a gap in seconds means nothing
    if (this.s.phase !== 'race' && this.s.phase !== 'finished') return '';
    if (i === 0) return '선두';
    const f = (t: number) => (t >= 60 ? `+${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}` : `+${Math.max(0, t).toFixed(3)}`);
    if (this.interval) return q.lapsDown > st[i - 1].lapsDown ? '+1랩' : f(q.gapAhead);
    return q.lapsDown > 0 ? `+${q.lapsDown}랩` : f(q.gapLeader);
  }
}
void el; void ICON;
