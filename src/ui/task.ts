/** What a mission looks like while it runs: the medal one would get right now, the one figure that decides it, and how much of the task is done. */
import { ranks, showMark, type MissionLive, type MissionRun } from '../sim/mission';
import { Cls, Flag, Txt } from './dom';
import { div, el, span } from './dom';
import { pop } from './motion';
import { disc } from './parts';

export class TaskView {
  readonly el: HTMLElement;
  private num = new Txt(span('sch__n')); private text = new Txt(span('sch__t')); private call: Flag; private callC: Cls; private plate: Flag; private plateC: Cls; private medal = disc(null); private fig = new Txt(span('tsk__n')); private unit = new Txt(span('tsk__u')); private pips = div('tsk__p'); private bar = el('b'); private mark = el('i'); private rail = div('tsk__b', this.bar, this.mark); private next = div('tsk__x');
  private tier: MissionLive['medal'] | undefined; private n = -1; private go = 0; private was = false;
  constructor(private run: MissionRun) {
    const box = div('sch__b', this.num.el, this.text.el), p = div('tsk', this.medal, div('tsk__v', this.fig.el, this.unit.el), this.next, this.pips, this.rail); this.callC = new Cls(box); this.call = new Flag(box, 'on'); this.plateC = new Cls(p); this.plate = new Flag(p, 'on'); this.el = div('tskw', box, p); this.text.set(run.mission.goal);
    const q = run.live; this.pips.hidden = !q.pips; this.rail.hidden = q.bar < 0; this.mark.hidden = !q.mark || q.mark === 1; this.mark.style.left = q.mark * 100 + '%'; if (q.pips) for (let i = 0; i < q.pips[1]; i++) this.pips.append(el('i'));
  }
  update(dt: number) {
    const r = this.run, s = r.session, on = (s.phase === 'race' || s.phase === 'finished') && r.time >= 0; if (r.result) { this.call.set(false); return; }
    if (on && !this.was) { this.was = true; this.go = 1.1; this.num.set(''); this.text.set('출발!'); this.callC.set('go'); }
    this.go = Math.max(0, this.go - dt); this.call.set(!on || this.go > 0); this.plate.set(on && this.go === 0); if (!on) { if (s.rolling) this.num.set(String(Math.max(1, r.count))); return; }
    const q = r.live; this.fig.set(q.figure); this.unit.set(q.unit); this.plateC.set(q.alarm ? 'alarm' : '');
    if (q.medal !== this.tier) { const first = this.tier === undefined; this.tier = q.medal; const d = disc(q.medal); this.medal.replaceWith(d); this.medal = d; if (!first) pop(d, 1.7, 380);
      // what the next better one takes
      const m = r.mission, i = q.medal ? ranks.indexOf(q.medal) - 1 : 2; this.next.hidden = m.by === 'time' || i < 0; if (!this.next.hidden) this.next.replaceChildren(disc(ranks[i]), span('', showMark(m, i))); }
    if (q.pips && q.pips[0] !== this.n) { this.n = q.pips[0]; for (let i = 0; i < q.pips[1]; i++) { const e = this.pips.children[i], now = i < q.pips[0]; if (now && !e.classList.contains('on')) pop(e, 2.4, 420); e.classList.toggle('on', now); } }
    if (q.bar >= 0) this.bar.style.transform = `scaleX(${q.bar.toFixed(3)})`;
  }
}
