import { keyName } from '../input/bindings';
/** Manual gearbox: five lamps and the gear, low in the middle where the eyes already are. Only a driver who shifts by hand ever sees it. */
import type { CarState } from '../core/types';
import { revsOf } from '../sim/vehicle';
import { Cls, Flag, Txt, div, lamps, setLamps, span } from './dom';
import { keyOr } from './coach';

/** lamps lit at these revs; the fifth is the moment to shift (SHIFT.clean) */
export const revLamps = (x: number) => (x > 0.945 ? 5 : x > 0.91 ? 4 : x > 0.875 ? 3 : x > 0.835 ? 2 : x > 0.79 ? 1 : 0);

export class GearLight {
  readonly el: HTMLElement;
  private l = lamps(5, 'sft__l'); private n = -1; private gear = new Txt(span('sft__g')); private on: Flag; private state: Cls; private tip: Cls;
  private last = 0; private deny = 9; private good = 0; private no = 0; private lim = 0; private lazy = 0;
  constructor(private c: CarState, private auto: () => boolean) {
    const tip = div('sft__tip', span('sft__up', keyOr([keyName('gearUp')], 'RB'), '업'), span('sft__dn', keyOr([keyName('gearDown')], 'LB'), '다운'), span('sft__no', '빠름'));
    this.el = div('sft', this.l, this.gear.el, tip); this.on = new Flag(this.el, 'on'); this.state = new Cls(this.el); this.tip = new Cls(tip);
    this.last = c.gear; this.deny = c.denyT;
  }
  get shown() { return this.on.on; }
  update(dt: number) {
    const c = this.c, on = !this.auto() && !c.finished && !c.retired && (c.pit.phase === 'none' || c.pit.phase === 'requested');
    this.on.set(on); if (!on) return;
    const x = revsOf(c), n = revLamps(x); if (n !== this.n) { this.n = n; setLamps(this.l, n); }
    this.gear.set(c.gear === 0 ? 'N' : String(c.gear));
    if (c.gear > this.last && c.shiftGrade === 'clean') this.good = 0.4; this.last = c.gear;
    if (c.denyT < this.deny) this.no = 0.7; this.deny = c.denyT;
    this.good -= dt; this.no -= dt;
    this.lim = c.gear < 8 && x > 0.985 && c.throttle > 0.4 ? this.lim + dt : 0;
    this.lazy = c.gear > 1 && x < 0.55 && c.throttle > 0.7 && c.shiftT > 0.6 ? this.lazy + dt : 0;
    this.state.set(this.no > 0 ? 'no' : this.good > 0 ? 'good' : this.lim > 0.1 ? 'cut' : '');
    this.tip.set(this.no > 0 ? 'no' : this.lim > 0.3 ? 'up' : this.lazy > 0.5 ? 'dn' : '');
  }
}
