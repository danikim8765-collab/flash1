import { MissionRun } from '../sim/mission';
import { TaskView } from './task';
import { keyName, layoutOf } from '../input/bindings';
/**
 * Race HUD, styled as a TV graphics package. Two rails: the race on the left (tower, map), my car on the right
 * (times, sky, radio, tyres, speed). The middle belongs to the road and only gets short-lived graphics.
 * Rules: lamps (circles) are states, slabs are values, a white slab is me.
 */
import type { Emitter } from '../core/events';
import { isRace, type CarState, type Compound, type RaceEvents, type SessionLike, type Standing } from '../core/types';
import { clamp01, formatTime, mod } from '../core/math';
import { COMPOUNDS } from '../data/teams';
import { CAR } from '../sim/spec';
import { Rewind } from '../sim/rewind';
import { LessonRun } from '../sim/school';
import { revsOf } from '../sim/vehicle';
import type { UIHost } from './contract';
import { Burst } from './burst';
import { Bar, Cls, Flag, Sty, Txt, div, el, lamps, raw, reducedMotion, replay, setLamps, span } from './dom';
import { ICON, WHEEL, skyIcon, type IconName } from './icons';
import { MiniMap } from './minimap';
import { SNAP, nudge, pop, slide } from './motion';
import { cap, teamLogo, teamVar } from './parts';
import { GearLight, revLamps } from './gearlight';
import { LessonCenter, LessonPanel, PracticePanel, lessonFigure } from './lessons';
import { Coach, RESET_TEXT, keyOr, keysOf, padBusy, padOf } from './coach';
import { COMPOUND_LIST, CROSS_INTER, CROSS_WET, EXACT, kmh, signed, skyName, skyNext, treadOf, wantedTread } from './text';
import { Tower } from './tower';
import { Wing } from './wing';
import type { Profile } from './profile';

export type HudSession = SessionLike & { events: Emitter<RaceEvents>; readonly over?: boolean; readonly tutor?: unknown };
export type Split = null | 'horizontal' | 'vertical';

interface Note { id: string; k: 'info' | 'warn' | 'white' | 'purple' | 'yellow' | 'rain' | 'green'; t: string; sub?: string; icon?: IconName; lamps?: [number, number]; ms?: number; pr?: number }

/** one message at a time in the top centre; urgent ones cut in, the rest wait */
class Notices {
  readonly el = div('ntc'); private q: (Note & { born: number })[] = []; private cur: Note | null = null; private until = 0; private box: HTMLElement | null = null;
  push(n: Note, now: number) {
    this.q = this.q.filter((x) => x.id !== n.id);
    if (this.cur && (this.cur.id === n.id || (n.pr ?? 1) > (this.cur.pr ?? 1))) { this.show(n, now); return; }
    this.q.push({ ...n, born: now }); if (this.q.length > 3) this.q.sort((a, b) => (b.pr ?? 1) - (a.pr ?? 1)).pop();
  }
  clear() { this.q = []; this.box?.remove(); this.box = null; this.cur = null; this.until = 0; }
  drop(id: string, now: number) { this.q = this.q.filter((x) => x.id !== id); if (this.cur?.id === id) this.until = now; }
  private show(n: Note, now: number) {
    this.cur = n; this.until = now + (n.ms ?? 2.8);
    const b = div(`ntc__b ntc__b--${n.k}`, n.icon ? raw(ICON[n.icon], 'ntc__i') : null, div('ntc__x', span('ntc__t', n.t), n.sub ? span('ntc__s', n.sub) : null));
    if (n.lamps) { const l = lamps(n.lamps[1], 'ntc__l'); setLamps(l, n.lamps[0]); b.append(l); }
    this.box?.remove(); this.box = b; this.el.append(b);
  }
  update(now: number) {
    if (this.cur && now >= this.until) { const b = this.box!; b.classList.add('bye'); setTimeout(() => b.remove(), 220); this.cur = null; this.box = null; this.until = now + 0.18; return; }
    if (!this.cur && this.q.length && now >= this.until) { this.q = this.q.filter((n) => now - n.born < 7); this.q.sort((a, b) => (b.pr ?? 1) - (a.pr ?? 1)); const n = this.q.shift(); if (n) this.show(n, now); }
  }
}

/** the speed ribbon ends here, km/h */
const VMAX = 350;
/** Speed, gear, revs, pedals, battery, wing. Runs every frame. */
export class Cluster {
  readonly el: HTMLElement;
  private rev = lamps(5, 'clu__rev'); private revN = -1; private cut: Flag;
  private gear = new Txt(span('clu__gear')); private spd = new Txt(span('clu__spd')); private unit = new Txt(span('clu__unit'));
  private thr: Bar; private brk: Bar; private bat: Bar; private low: Flag; private boost: Flag; private want: Flag; private drs: Cls; private drsT: Txt; private tow: Flag;
  /** the ribbon: how fast, and behind it in red what the brakes just took away */
  private vel: Bar; private was: Bar; private lost = 0; private lastGear = -1; private hundred = 0; private top: Flag; private gearBox: HTMLElement; private beat = el('i', 'clu__beat'); private batBox: HTMLElement; private wake = 0;
  private tr = el('canvas', 'clu__trace'); private g = this.tr.getContext('2d')!; private tw = 0; private th = 0;
  constructor(private c: CarState, private host: UIHost, private trace: boolean, key: string[] | null, private auto: () => boolean, private asked: () => boolean) {
    const thr = el('b', 'p-thr'), brk = el('b', 'p-brk'), bat = el('b'), drs = div('clu__drs'), batBox = div('clu__bat', raw(ICON.bolt, 'clu__bolt'), key ? keyOr(key, 'A') : null, span('clu__batb', bat));
    this.thr = new Bar(thr, 'Y', 40); this.brk = new Bar(brk, 'Y', 40); this.bat = new Bar(bat, 'X', 100);
    this.drsT = new Txt(drs); this.drsT.set('DRS');
    const tow = span('clu__tow', '슬립스트림');
    const v = el('b', 'clu__v'), w = el('b', 'clu__w'); this.vel = new Bar(v, 'X', 175); this.was = new Bar(w, 'X', 175); this.top = new Flag(this.spd.el, 'top'); this.batBox = batBox;
    this.gearBox = div('clu__gb', this.beat, this.gear.el);
    this.el = div('clu', this.rev, div('clu__vel', w, v, el('i'), el('i'), el('i')), div('clu__main', this.gearBox, div('clu__sp', this.spd.el, div('clu__un', this.unit.el, tow)), trace ? this.tr : null, div('clu__ped', span('clu__pb', brk), span('clu__pb', thr))), div('clu__foot', batBox, drs));
    this.cut = new Flag(this.rev, 'cut'); this.low = new Flag(batBox, 'low'); this.boost = new Flag(batBox, 'on'); this.want = new Flag(batBox, 'want'); this.drs = new Cls(drs); this.tow = new Flag(this.unit.el.parentElement!, 'tow');
  }
  /** the needles run once up to the stop and back when the display comes on */
  start() { if (!reducedMotion()) this.wake = 1; }
  update(dt: number) {
    const c = this.c, hand = !this.auto(), x = hand ? revsOf(c) : c.rpm / CAR.redline, v = Math.abs(c.u) * 3.6 / VMAX;
    let n = revLamps(x), show = v;
    if (this.wake > 0) { this.wake -= dt / 0.9; const k = Math.sin(Math.PI * clamp01(1 - this.wake)) ** 0.7; n = Math.max(n, Math.round(k * 5)); show = Math.max(v, k); }
    this.lost = v > this.lost ? v : Math.max(v, this.lost - (this.lost - v) * Math.min(1, 1.7 * dt) - 0.02 * dt);
    this.vel.set(show); this.was.set(this.wake > 0 ? show : this.lost); this.top.set(v > 300 / VMAX);
    // every hundred on the way up is a step you can see
    const h = Math.floor(v * VMAX / 100); if (h > this.hundred && this.wake <= 0) pop(this.spd.el, 1.3, 380); if (h > this.hundred || v * VMAX < this.hundred * 100 - 12) this.hundred = h;
    if (c.gear !== this.lastGear) {
      if (this.lastGear >= 0 && this.wake <= 0 && !reducedMotion()) {
        const up = c.gear > this.lastGear;
        this.gear.el.animate([{ translate: `0 ${up ? 60 : -60}%`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { translate: '0 0', opacity: 1 }], { duration: 230, easing: SNAP });
        this.beat.animate([{ opacity: up ? 0.95 : 0.4, scale: '1 1' }, { opacity: 0, scale: up ? '1 .2' : '1 1' }], { duration: up ? 240 : 150, easing: 'ease-out' });
      }
      this.lastGear = c.gear;
    }
    // the key is down but nothing can come yet (standing still, off the gas, empty): the box answers all the same
    const want = !c.boosting && this.asked(); if (want && !this.want.on) nudge(this.batBox, 3); this.want.set(want);
    if (c.boosting && !this.boost.on) pop(this.batBox, 1.08, 300); if (c.drsOpen && this.drs.now !== 'open') pop(this.drs.el, 1.3, 340);
    if (n !== this.revN) { this.revN = n; setLamps(this.rev, n); }
    this.cut.set(x > (hand ? 0.985 : 0.953) && c.throttle > 0.5);
    this.gear.set(c.gear === 0 ? 'N' : String(c.gear)); this.spd.set(String(kmh(Math.abs(c.u), this.host.settings.units)));
    this.unit.set(this.host.settings.units === 'mph' ? 'mph' : 'km/h');
    this.thr.set(c.throttle); this.brk.set(c.brake); this.bat.set(c.battery); this.low.set(c.battery < 0.12); this.boost.set(c.boosting);
    this.drs.set(c.drsOpen ? 'open' : c.drsAllowed ? 'ready' : ''); this.tow.set(c.tow > 0.3 && !c.drsOpen);
  }
  /** scrolling pedal trace, ≤ 20 Hz: the last few seconds of what your feet did */
  drawTrace() {
    if (!this.trace) return;
    if (!this.tw) { const d = Math.min(2, devicePixelRatio || 1); this.tw = this.tr.width = Math.round(this.tr.clientWidth * d); this.th = this.tr.height = Math.round(this.tr.clientHeight * d); if (!this.tw) return; }
    const g = this.g, w = this.tw, h = this.th, st = 2, lw = 2;
    g.globalCompositeOperation = 'copy'; g.drawImage(this.tr, -st, 0); g.globalCompositeOperation = 'source-over';
    g.clearRect(w - st, 0, st, h);
    const y = (v: number) => Math.round((h - lw) * (1 - v));
    const a = y(this.c.throttle), b = y(this.c.brake);
    g.fillStyle = '#f7f6f2'; g.fillRect(w - st, Math.min(a, this.py[0]), st, Math.abs(a - this.py[0]) + lw);
    g.fillStyle = '#ff3d14'; g.fillRect(w - st, Math.min(b, this.py[1]), st, Math.abs(b - this.py[1]) + lw);
    this.py[0] = a; this.py[1] = b;
  }
  private py = [0, 0];
  resize() { this.tw = 0; }
}

/** Running lap, last lap, sector lamps, live delta. */
class Timing {
  readonly el: HTMLElement;
  private cur = new Txt(span('tim__cur')); private dl = new Txt(span('tim__dl')); private dc: Cls; private cc: Cls; private bad: Flag;
  private sec: { t: Txt; c: Cls; run: Flag }[] = []; private last = new Txt(span('tim__v'));
  private pos = new Txt(span('pos__n')); lap = new Txt(span('pos__l')); readonly posEl: HTMLElement; private wide: Flag; private flash = el('i', 'pos__f'); private p = 0;
  private hold = 0; private colors: string[] = ['', '', '']; private freeze = 0;
  constructor(private s: SessionLike, private c: CarState, tt: boolean) {
    this.dc = new Cls(this.dl.el);
    this.posEl = div('pos', this.flash, this.pos.el, this.lap.el); this.wide = new Flag(this.posEl, 'd2');
    const secs = div('tim__secs', ...[0, 1, 2].map((i) => { const t = new Txt(span('tim__st')), e = div('tim__s', span('tim__sl', `S${i + 1}`), t.el); this.sec.push({ t, c: new Cls(e), run: new Flag(e, 'run') }); return e; }));
    const top = div('tim__top', this.cur.el, this.dl.el);
    this.cc = new Cls(top);
    this.el = div('tim' + (tt ? ' tim--tt' : ''), tt ? null : this.posEl, div('tim__b', top, secs, tt ? div('tim__ref', span('tim__k', '이전'), this.last.el) : null));
    this.bad = new Flag(this.el, 'bad');
  }
  adopt(o: Timing) { this.hold = o.hold; this.freeze = o.freeze; this.colors = [...o.colors]; this.cc.set(o.cc.now); }
  lapDone(time: number, col: string, now: number) { this.hold = now + 5; this.freeze = time; this.cc.set(col); pop(this.cur.el, 1.3, 420); }
  /** the number turns over like a board: from below when places are won, from above when they are lost */
  place(p: number, loud: boolean) {
    if (p === this.p) return; const up = p < this.p; this.p = p; this.pos.set(String(p)); this.wide.set(p > 9);
    if (!loud || reducedMotion()) return;
    this.flash.dataset.k = up ? 'up' : 'dn'; this.flash.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 720, easing: 'ease-in' });
    this.pos.el.animate([{ translate: `0 ${up ? 115 : -115}%` }, { translate: '0 0' }], { duration: 420, easing: SNAP }); pop(this.posEl, up ? 1.18 : 1.08, 420);
  }
  sector(i: number, col: string) { this.colors[i] = col; replay(this.sec[i].c.el as HTMLElement, 'pop'); }
  update(now: number) {
    const l = this.s.laps[this.c.id], held = now < this.hold;
    if (!held) this.cc.set('');
    this.cur.set(held ? formatTime(this.freeze) : this.c.finished ? formatTime(l.last) : l.cur > 0 ? formatTime(l.cur, 1) : '0.0');
    const d = l.delta, ok = isFinite(d) && !held && !this.c.finished;
    const bad = !l.valid && l.cur > 0 && !held && !this.c.finished;
    this.dl.set(bad ? '무효' : ok ? signed(d, 2) : ''); this.dc.set(bad ? 'bad' : !ok ? 'none' : d < 0 ? 'fast' : 'slow');
    const src = held ? l.lastSectors : l.sectors;
    for (let i = 0; i < 3; i++) {
      const v = src[i], q = this.sec[i];
      q.t.set(v > 0 ? v.toFixed(3) : l.bestSectors[i] > 0 ? l.bestSectors[i].toFixed(3) : '--.---'); q.c.set(v > 0 ? this.colors[i] || 'yellow' : ''); q.run.set(!held && i === l.sector && l.cur > 0);
    }
    this.last.set(formatTime(l.last)); this.bad.set(bad);
  }
}

/** Sky now, rain in the coming minutes, and how wet the road really is. */
class Sky {
  readonly el: HTMLElement;
  private ico = span('sky__i'); private ikey = ''; private name = new Txt(span('sky__n')); private when = new Txt(span('sky__w')); private more: Flag;
  private bars: Bar[] = []; private wet: Sty; private want = new Txt(span('sky__want')); private pct = new Txt(span('sky__pct')); private road: Cls;
  constructor(private s: SessionLike) {
    const fc = div('sky__fc', ...[0, 1, 2, 3, 4, 5, 6].map((i) => { const b = el('b'); this.bars.push(new Bar(b, 'Y', 20)); return div('sky__c', span('sky__cb', b), i % 2 ? null : span('sky__cl', i === 0 ? '지금' : `${i / 2}분`)); }));
    const needle = el('i', 'sky__nd'); this.wet = new Sty(needle, 'transform');
    const zones = div('sky__zones', span('z z--s'), span('z z--i'), span('z z--w'), div('sky__nw', needle));
    zones.style.gridTemplateColumns = `${CROSS_INTER}fr ${CROSS_WET - CROSS_INTER}fr ${1 - CROSS_WET}fr`;
    const road = div('sky__road', span('sky__rk', '노면'), zones, this.pct.el, this.want.el); this.road = new Cls(road);
    this.el = div('sky', div('sky__top', this.ico, this.name.el, this.when.el), div('sky__more', fc, road));
    this.more = new Flag(this.el, 'more');
  }
  update() {
    const w = this.s.weather, night = this.s.track.def.night, k = skyIcon(w.rain, w.cloud, night);
    if (k !== this.ikey) { this.ikey = k; this.ico.innerHTML = ICON[k]; }
    this.name.set(skyName(w, night));
    const rainy = w.forecast.some((q) => q > 0.05);
    this.when.set(skyNext(w));
    for (let i = 0; i < 7; i++) this.bars[i].set(i === 0 ? w.rain : w.forecast[i] ?? 0);
    this.more.set(rainy || w.wetLine > 0.03 || w.wet > 0.06 || w.rain > 0.03);
    const q = Math.round(w.wetLine * 100); this.wet.set(`translateX(${q}%)`); this.pct.set(`${q}%`);
    const want = wantedTread(w.wetLine); this.want.set(want === 'slick' ? '슬릭' : want === 'I' ? '인터' : '웨트'); this.road.set('w-' + want);
  }
}

/** Four corners of the car plus the pit wall's view on them. */
class Tyres {
  readonly el: HTMLElement;
  private w: { life: Bar; pct: Txt; c: Cls; temp: Txt; tc: Cls }[] = [];
  private dot = new Txt(span('tyre tyr__dot')); private dotC: Sty; private name = new Txt(span('tyr__n')); private age = new Txt(span('tyr__a')); private state: Cls; private why = new Txt(span('tyr__w'));
  private pit: HTMLElement; private pitT = new Txt(span('pit__t')); private pitS: Cls; private rejoin = new Txt(span('pit__re')); private opts: { e: HTMLElement; sel: Flag; rec: Flag }[] = [];
  recommended: Compound = 'M'; private open: Flag; private next = new Txt(span('tyre pit__next')); private nextC: Sty; private worst = new Txt(span('tyr__worst')); peek = 0;
  private brief = new Txt(span('tyr__b')); private one: Flag; private quiet: Flag; private topic = ''; private loudT = 0; private told = new Map<string, number>();
  constructor(private s: SessionLike, private c: CarState, host: UIHost, duel: boolean, private loss: number, private small: boolean) {
    this.dotC = new Sty(this.dot.el, '--c');
    const mk = (i: number) => { const b = el('b'), pct = new Txt(span('tyr__p')), temp = new Txt(span('tyr__c')), e = div('tyr__wh tyr__wh--' + i, span('tyr__r', b), div('tyr__v', pct.el, temp.el)); this.w.push({ life: new Bar(b, 'Y', 50), pct, c: new Cls(e), temp, tc: new Cls(temp.el) }); return e; };
    const wheels = div('tyr__car', mk(0), mk(1), mk(2), mk(3));
    COMPOUND_LIST.forEach((k, i) => {
      const dot = span('tyre', k), e = div('pit__o', dot, span('pit__key', duel ? '' : keyName(k))); dot.style.setProperty('--c', COMPOUNDS[k].color);
      e.addEventListener('click', () => host.requestPit(c.player, true, k)); this.opts.push({ e, sel: new Flag(e, 'sel'), rec: new Flag(e, 'rec') });
    });
    const key = keyName('pit', layoutOf(duel,c.player));
    this.nextC = new Sty(this.next.el, '--c');
    const head = div('pit__h', keyOr([key], 'X'), this.pitT.el, this.rejoin.el, this.next.el);
    head.addEventListener('click', () => host.requestPit(c.player, c.pit.phase !== 'requested'));
    this.pit = div('pit', head, div('pit__os', ...this.opts.map((o) => o.e), duel ? span('pit__cy', cap(keyName('nextTyre',layoutOf(true,c.player)))) : null)); this.pitS = new Cls(this.pit); this.open = new Flag(this.pit, 'open');
    const hint = !isRace(s.config.mode) ? null : div('tyr__key', keyOr([key], 'X'), '피트'); hint?.addEventListener('click', () => host.requestPit(c.player, true));
    const top = div('tyr', wheels, this.worst.el, this.brief.el, hint, div('tyr__i', div('tyr__h', this.dot.el, this.name.el), this.age.el, this.why.el));
    this.state = new Cls(top); this.one = new Flag(top, 'one'); this.quiet = new Flag(top, 'quiet');
    this.el = div('tyrbox', top, isRace(s.config.mode) ? this.pit : null);
  }
  update(st: Standing, now: number) {
    const c = this.c, s = this.s, w = s.weather; let worst = 0, hot = 0, cold = 0;
    for (let i = 0; i < 4; i++) {
      const q = this.w[i], life = 1 - c.wear[i], t = c.temp[i]; worst = Math.max(worst, c.wear[i]); if (t > 122) hot++; if (t < 78) cold++;
      q.life.set(life); q.pct.set(String(Math.round(life * 100))); q.c.set(life < 0.22 ? 'dead' : life < 0.45 ? 'worn' : ''); q.temp.set(`${Math.round(t / 2) * 2}°`); q.tc.set(t > 122 ? 'hot' : t < 78 ? 'cold' : '');
    }
    this.next.set(c.pit.next); this.nextC.set(COMPOUNDS[c.pit.next].color); this.worst.set(`${Math.round((1 - worst) * 100)}%`);
    this.dot.set(c.compound); this.dotC.set(COMPOUNDS[c.compound].color); this.name.set(COMPOUNDS[c.compound].nameKo); this.age.set(c.tyreLaps ? `${c.tyreLaps + 1}랩` : 'NEW');
    const want = wantedTread(w.wetLine), wrong = treadOf(c.compound) !== want, left = s.config.laps - Math.max(0, c.lap);
    // slicks: match life to what is left of the race
    const frac = left / s.config.laps;
    this.recommended = s.adviseTyre?.(c.id) ?? (want === 'I' ? 'I' : want === 'W' ? 'W' : frac < 0.45 ? 'S' : frac < 0.75 ? 'M' : 'H');
    const limit = worst > 0.78, racing = s.phase !== 'finished' && !c.finished && !c.retired;
    this.state.set(!racing ? '' : limit ? 'crit' : wrong || worst > 0.6 ? 'warn' : '');
    // the topic, in full, in short, and whether it deserves the big panel
    const [topic, long, short, big] = !racing ? ['', '', '', false] as const : wrong ? (want === 'slick' ? ['dry', '노면 마름', '노면 마름', true] as const : ['wet', '노면 젖음', '노면 젖음', true] as const)
      : limit ? ['limit', '한계', '한계', true] as const : worst > 0.6 ? ['worn', '마모', '마모', true] as const : hot > 1 ? ['hot', '과열', '과열', false] as const
        : cold > 2 ? ['cold', '차가움', '차가움', false] as const : c.wingDamage > 0.12 ? ['wing', '윙 손상', '윙 손상', true] as const : ['', '', '', false] as const;
    if (topic !== this.topic) { this.topic = topic; if (big && now - (this.told.get(topic) ?? -99) > 40) { this.told.set(topic, now); this.loudT = now + 6; } else if (!big) this.loudT = 0; }
    this.why.set(long); this.brief.set(short);
    const ph = c.pit.phase;
    // rain on the way with slicks on, or a road that is drying under the treads: the choice is laid out before the wall makes the call
    const slick = treadOf(c.compound) === 'slick', dilemma = racing && s.phase === 'race' && left > 1 && (slick ? w.rain > 0.05 || (w.nextKind === 'rain' && w.nextChange < 45) : w.rain < 0.03 && w.wetLine < CROSS_INTER + 0.1);
    const loud = isRace(s.config.mode) && (ph !== 'none' || dilemma || (racing && s.phase === 'race' && left > 1 && (wrong || limit)));
    this.one.set(this.small || !(loud || now < this.loudT)); this.quiet.set(!short && !loud && now >= this.peek);
    if (!isRace(s.config.mode)) return;
    const p = c.pit.phase, asked = p === 'requested', inPit = p !== 'none' && !asked, last = left <= 1, advise = racing && s.phase === 'race' && !last && !inPit && (wrong || limit);
    this.pitS.set(inPit ? 'in' : asked ? 'asked' : advise ? 'advise' : ''); this.open.set(loud || now < this.peek);
    this.pitT.set(inPit ? '피트 레인' : asked ? '피트인' : last && racing ? '파이널 랩' : advise ? '피트인 추천' : '피트');
    for (let i = 0; i < 5; i++) { const k = COMPOUND_LIST[i]; this.opts[i].sel.set(c.pit.next === k); this.opts[i].rec.set(advise && this.recommended === k || asked && this.recommended === k); }
    if ((asked || advise) && s.time > 5) { const at = st.gapLeader + st.lapsDown * s.track.refLap * 1.08 + this.loss; let n = 1; for (const q of s.standings) if (q.car !== c.id && !s.cars[q.car].retired && q.gapLeader + q.lapsDown * s.track.refLap * 1.08 < at) n++; this.rejoin.set(`→ P${n}`); }
    else this.rejoin.set('');
  }
}

/** the engineer talks in sentences; on the screen, at 300 km/h, stands the first thing he says */
export function brief(text: string): string {
  const parts = text.split(/(?<=[.!?])\s+/); let s = parts[0]; for (let i = 1; i < parts.length && s.length < 6; i++) s += ' ' + parts[i];
  return s.replace(/\.$/, '');
}
/** letters per second, about the pace of speech */
const CPS = 20;
/** Race engineer card. The whole text is laid out at once and revealed, so lines never jump. */
class Radio {
  readonly el = div('rad'); private a = el('span'); private b = el('span', 'rad__h'); private full = ''; private t = 0; private end = 0; private n = 0; private on: Flag; private tone: Cls;
  constructor(c: CarState) {
    teamVar(this.el, c.team.id);
    this.el.append(div('rad__top', teamLogo(c.team, undefined, 'rad__logo'), span('rad__who', '무전'), span('rad__wave', el('i'), el('i'), el('i'), el('i'), el('i'))), el('p', 'rad__t', this.a, this.b));
    this.on = new Flag(this.el, 'on'); this.tone = new Cls(this.el);
  }
  say(text: string, tone: string, now: number) { this.full = text; this.t = now; this.n = -1; this.end = now + Math.max(2.4, text.length / CPS + 1.5); this.tone.set('t-' + tone); this.on.set(true); this.type(0); }
  private type(n: number) { if (n === this.n) return; this.n = n; this.a.textContent = this.full.slice(0, n); this.b.textContent = this.full.slice(n); this.el.classList.toggle('talk', n < this.full.length); }
  update(now: number) { if (!this.on.on) return; this.type(Math.min(this.full.length, Math.floor((now - this.t) * CPS))); if (now > this.end) this.on.set(false); }
}

/** name strip at the bottom: who is fighting whom */
class LowerThird {
  readonly el = div('l3'); private until = 0; private box: HTMLElement | null = null; busy = false;
  show(now: number, ms: number, ...cells: (HTMLElement | null)[]) { this.box?.remove(); this.box = div('l3__b', ...cells); this.el.append(this.box); this.until = now + ms; this.busy = true; }
  update(now: number) { if (this.busy && now > this.until) { this.busy = false; const b = this.box; b?.classList.add('bye'); setTimeout(() => b?.remove(), 240); this.box = null; } }
}
const who = (c: CarState, sub: string, pos?: number) => teamVar(div('l3__who', pos ? span('l3__p', String(pos)) : null, span('l3__bar'), teamLogo(c.team, undefined, 'l3__logo'), div('l3__x', div('l3__n', span('l3__code', c.driver.code), c.driver.nameKo), sub ? div('l3__s', sub) : null)), c.team.id);

export class HudView {
  readonly el: HTMLElement;
  private car: CarState; private tower: Tower | null = null; private map: MiniMap; private clu: Cluster; private tim: Timing; private sky: Sky; private tyr: Tyres; private rad: Radio; private l3 = new LowerThird(); private l3off = new Flag(this.l3.el, 'off'); private ntc = new Notices();
  private lights: HTMLElement; private lightL: HTMLElement; private launch = div('launch'); private big = div('fin'); private brst = new Burst(); private pb = 0; private told = 0; private posT = 0; private shownPos = 0; private tv = false; private wrong: Flag; private hint: Flag; private ttp: TimeTrialPanel | PracticePanel | LessonPanel | null = null; private les: LessonCenter | null = null; private run: LessonRun | null = null; private rew: Rewind | null = null; private back: { on: Flag; t: Txt } | null = null; private light: GearLight; private wing: Wing; private handOn: Flag; private bigD: { t: Txt; c: Cls } | null = null; private handsW = raw(WHEEL, 'whl__w'); private handsM = el('i'); private hands = div('whl', this.handsW, div('whl__bar', this.handsM)); private handsOn = new Flag(this.hands, 'on'); private handsC = new Cls(this.hands); private handsAt = NaN; private flag: HTMLElement; private flagT: Txt; private flagOn: Flag; private stop: HTMLElement; private stopT: Txt; private stopOn: Flag; private stopS: Txt; private stopL: HTMLElement;
  private now = 0; private clock = 0; private tick = 0; private off: (() => void)[] = []; private mode: Cls; private said = 0; private sayT = 0; private lastCall = -9; private passed: CarState | null = null; private battleT = 0; private battleAt = new Map<number, number>(); private wrongT = 0; private stuckT = 0; private st: Standing; private coach: Coach | null = null; private padOn: Flag;
  constructor(private host: UIHost, private s: HudSession, readonly slot: number, private split: Split, profile: Profile, help = false, private pad = false) {
    const car = (this.car = s.cars.find((c) => c.player === slot) ?? s.cars[0]), tt = !isRace(s.config.mode), small = split !== null;
    this.st = s.standings.find((q) => q.car === car.id)!; if (s.tutor instanceof MissionRun) this.job = new TaskView(s.tutor);
    this.map = new MiniMap(s, car.id); const duel = s.config.mode === 'duel', keys = keysOf(duel, slot);     this.run = s.tutor instanceof LessonRun ? s.tutor : null; this.rew = s.tutor instanceof Rewind ? s.tutor : null; const run = this.run, auto = () => duel || (run?.lesson.assists.autoGear ?? host.settings.assists.autoGear);
    this.clu = new Cluster(car, host, !small, help || duel ? keys.boost : null, auto, () => s.phase === 'race' && !!host.boostKey?.(slot)); this.wing = new Wing(car, () => duel || host.settings.assists.autoDrs); this.light = new GearLight(car, auto);
    if (help && !run) this.coach = new Coach(s, car, keys, () => host.settings.assists.autoBrake, () => host.settings.assists.autoGas, !auto()); this.tim = new Timing(s, car, tt); this.sky = new Sky(s); this.rad = new Radio(car);
    const p = s.track.pit, lane = mod(p.s2 - p.s1, s.track.length), loss = lane / s.pitSpeed - lane / 74 + 2.4 + 2.6;
    this.tyr = new Tyres(s, car, host, s.config.mode === 'duel', loss, small);
    if (!tt) this.tower = new Tower(s, car.id, split ? 6 : 0, () => profile.tower === 'full');
    else if (run) { this.ttp = new LessonPanel(run, () => host.lessons(), keys.reset); this.les = new LessonCenter(run, keys, auto); }
    else this.ttp = this.rew ? new PracticePanel(s, car, keys.reset) : new TimeTrialPanel(s, car, host);
    this.lightL = el('div', 'lts__l', ...[0, 1, 2, 3, 4].map(() => span('lts__pod', el('i')))); this.lights = div('lts', this.lightL);
    this.flagT = new Txt(div('flg')); this.flag = this.flagT.el; this.flagOn = new Flag(this.flag, 'on');
    this.stopT = new Txt(span('stp__t')); this.stopS = new Txt(span('stp__s')); this.stopL = lamps(4, 'stp__l'); this.stop = teamVar(div('stp', teamLogo(car.team, undefined, 'stp__logo'), this.stopS.el, this.stopL, this.stopT.el), car.team.id); this.stopOn = new Flag(this.stop, 'on');
    const wrong = div('wrong', raw(ICON.uturn, 'wrong__i'), span('', '역주행')), hint = div('hintr', keyOr(keys.reset, 'Back'), span('', RESET_TEXT[s.config.mode] ?? '복귀'));
    this.wrong = new Flag(wrong, 'on'); this.hint = new Flag(hint, 'on');
    if (tt) { const t = new Txt(span('bigd__t')); const b = div('bigd', t.el); this.bigD = { t, c: new Cls(b) }; }
    if (this.rew) { const t = new Txt(span('sch__t')), b = div('sch__b', t.el); this.back = { on: new Flag(b, 'on'), t }; }
    this.el = teamVar(div(`hud hud--${split ?? 'single'} hud--s${slot}` + (tt ? ' hud--tt' : '') + (s.track.inner ? ' hud--yard' : '') + (run ? ' hud--school' : '') + (s.config.mode === 'duel' ? ' hud--duel' : ''),
      this.wing.rails, div('hud__l', this.tower?.el ?? this.ttp!.el, this.flag, this.map.el), div('hud__rt', this.tim.el, this.sky.el, this.rad.el), div('hud__rb', this.tyr.el, this.clu.el),
      div('hud__c', this.job?.el ?? null, this.lights, this.coach?.go ?? null, this.bigD ? (this.bigD.c.el as HTMLElement) : null, this.les?.top ?? null, this.back ? div('sch', this.back.on.el as HTMLElement) : null, this.ntc.el, this.launch, this.brst.el, wrong, hint), div('hud__b', this.les?.cue ?? null, this.les?.keys ?? null, this.coach?.brake ?? null, this.coach?.boost ?? null, this.coach?.strip ?? null, this.stop, this.l3.el, slot === 0 ? this.hands : null), this.light.el, this.wing.el, this.big, this.brst.rim), car.team.id);
    this.mode = new Cls(this.el); this.handOn = new Flag(this.el, 'hand'); this.padOn = new Flag(this.el, 'pad'); this.device();
    if (!duel) { const f = () => { this.pad = false; this.padOn.set(false); }; window.addEventListener('keydown', f); this.off.push(() => window.removeEventListener('keydown', f)); }
    this.pb = s.laps[car.id].best; this.listen(); this.said = this.shownPos = this.st.pos; this.tim.place(this.st.pos, false); this.clock = s.time;
    // filled in before the first frame, the turns below take over from there
    this.prime();
    if (s.phase === 'lights' || s.phase === 'grid') this.lights.classList.add('on');
    for (let i = 1; i <= s.lightsLit; i++) this.lightL.children[i - 1].classList.add('on');
  }
  /** the graphics come on one after another, from the sides they live on */
  arrive() {
    const left = this.tower?.el ?? this.ttp?.el;
    slide(left, -14, 0, 40); this.tower?.arrive(110); slide(this.map.el, -14, 0, 260);
    [this.tim.el, this.sky.el, this.tyr.el, this.clu.el].forEach((e, i) => slide(e, 17, 0, 90 + i * 75)); this.clu.start();
  }
  /** which prompts to show: in a duel whoever has a pad is on it, alone it is the last thing touched */
  private device() { const duel = this.s.config.mode === 'duel', g = padOf(duel, this.slot); if (duel) this.pad = !!g; else if (g && padBusy(g)) this.pad = true; else if (!g) this.pad = false; this.padOn.set(this.pad); }
  private prime() { const n = this.now; this.tower?.update(n); this.tim.update(n); this.tyr.update(this.st, n); this.sky.update(); this.slow(n, 0); }
  /** take over from a view that was laid out for another screen split */
  private job: TaskView | null = null;
  adopt(o: HudView): this {
    this.now = o.now; this.clock = o.clock; this.said = o.said; this.lastCall = o.lastCall; this.battleAt = o.battleAt;
    this.tim.adopt(o.tim); this.shownPos = o.shownPos; this.tim.place(o.shownPos, false); this.pb = o.pb; this.map.yellow = o.map.yellow; this.flagT.set(o.flag.textContent ?? ''); this.flagOn.set(o.flagOn.on);
    if (this.tower && o.tower) this.tower.fastest = o.tower.fastest;
    this.prime(); return this;
  }
  private listen() {
    const on = <K extends keyof RaceEvents>(k: K, f: (e: RaceEvents[K]) => void) => { this.off.push(this.s.events.on(k, f)); };
    const me = this.car.id, s = this.s, cars = s.cars, N = (n: Note) => { if (!this.tv) this.ntc.push(n, this.now); };
    on('phase', (e) => { if (e.phase === 'grid' || e.phase === 'lights') this.lights.classList.add('on'); });
    on('light', (e) => { this.lights.classList.add('on'); for (let i = 0; i < 5; i++) this.lightL.children[i].classList.toggle('on', i < e.n); });
    on('lightsOut', () => { for (const q of this.lightL.children) q.classList.remove('on'); this.lights.classList.add('go'); setTimeout(() => this.lights.classList.remove('on', 'go'), 1100); });
    on('launch', (e) => {
      if (e.car !== me) return;
      const [t, k] = ({ perfect: ['퍼펙트 스타트', 'purple'], good: ['굿 스타트', 'green'], ok: ['스타트', ''], slow: ['느린 스타트', 'yellow'], early: ['휠스핀', 'bad'] } as const)[e.quality];
      const b = div('launch__b ' + k, e.quality === 'early' ? null : span('launch__n', e.reaction.toFixed(3)), span('launch__t', t)); this.launch.replaceChildren(b); setTimeout(() => { b.classList.add('bye'); setTimeout(() => b.remove(), 240); }, 2300);
    });
    on('sector', (e) => { if (e.car === me) this.tim.sector(e.sector, e.color); });
    on('lap', (e) => { if (e.car !== me) return;
      if (e.valid && e.best && !isRace(s.config.mode) && !this.run) { const was = this.pb; this.brst.record('pb', e.time, '베스트 랩', was > 0 ? signed(e.time - was) : ''); this.host.punch?.(this.slot, 'record'); }
      // in a race the session keeps quiet about the leader's first flying lap; the driver who set it should not miss it
      const mine = e.valid && isRace(s.config.mode) && e.lap >= 2 && e.lap < s.config.laps && !this.tv && this.told !== e.time, gain = this.pb > e.time ? signed(e.time - this.pb) : '';
      if (mine && (e.fastest || (e.best && gain))) { this.brst.record(e.fastest ? 'rec' : 'pb', e.time, e.fastest ? '패스티스트 랩' : '베스트 랩', gain); this.host.punch?.(this.slot, 'record'); if (e.fastest && this.tower) this.tower.fastest = me; }
      if (e.valid && (e.time < this.pb || !this.pb)) this.pb = e.time;
      this.tim.lapDone(e.time, !e.valid ? 'void' : e.fastest && s.time > 100 ? 'purple' : e.best ? 'green' : 'yellow', this.now); if (this.ttp && 'lap' in this.ttp) this.ttp.lap(e.lap, e.time, e.valid, e.best); });
    on('lesson', (e) => { this.les?.event(e); if (e.phase === 'roll') this.ntc.clear(); });
    on('fastestLap', (e) => { if (this.tower) this.tower.fastest = e.car; const c = cars[e.car]; if (e.car === me) { this.told = e.time; if (!this.tv) { this.brst.record('rec', e.time, '패스티스트 랩', this.pb > 0 && this.pb > e.time ? signed(e.time - this.pb) : ''); this.host.punch?.(this.slot, 'record'); } } else N({ id: 'fast', k: 'purple', t: `${c.driver.code} 패스티스트 랩`, sub: formatTime(e.time), pr: 1, ms: 3 }); });
    on('penalty', (e) => { if (e.car === me) N({ id: 'pen', k: 'warn', icon: 'flag', t: `페널티 +${e.seconds}초`, pr: 5, ms: 4 }); });
    on('trackLimits', (e) => { if (e.car === me) N({ id: 'lim', k: 'info', t: '트랙 이탈', sub: !isRace(s.config.mode) ? '랩 무효' : undefined, lamps: !isRace(s.config.mode) ? undefined : [Math.min(4, e.count), 4], pr: 3, ms: 2.8 }); });
    on('overtake', (e) => {
      if (e.car === me) this.passed = cars[e.passed]; else if (e.passed === me) this.passed = cars[e.car];
      else if (e.pos <= 3 && s.time > 25 && !this.l3.busy && !this.split) { this.l3.show(this.now, 4, who(cars[e.car], `${cars[e.passed].driver.code} 추월`, e.pos)); }
    });
    on('pitEntry', (e) => { if (e.car === me) this.ntc.push({ id: 'pit', k: 'white', icon: 'wrench', t: '피트인', pr: 4, ms: 2.6 }, this.now); });
    on('pitStop', (e) => { if (e.car === me) { this.stopT.set(e.time.toFixed(2)); this.stopS.set(COMPOUNDS[e.compound].nameKo); this.stop.classList.add('ok'); } });
    on('pitExit', (e) => { if (e.car === me) { this.stop.classList.remove('ok'); N({ id: 'pit', k: 'white', t: `P${e.pos} 복귀`, pr: 4, ms: 3.2 }); this.said = e.pos; } });
    on('weather', (e) => {
      const m: Record<typeof e.kind, Note> = {
        forecast: { id: 'wx', k: 'rain', icon: 'drizzle', t: !e.inSeconds ? '비' : e.inSeconds > EXACT ? '비 예보' : `비 ${Math.max(10, Math.round(e.inSeconds / 10) * 10)}초 전`, pr: 3, ms: 3.6 },
        start: { id: 'wx', k: 'rain', icon: 'rain', t: '비 시작', pr: 3, ms: 3.4 }, heavier: { id: 'wx', k: 'rain', icon: 'storm', t: '폭우', pr: 3 },
        easing: { id: 'wx', k: 'info', icon: 'drizzle', t: '비 약해짐', pr: 2 }, stop: { id: 'wx', k: 'info', icon: 'cloud', t: '비 그침', pr: 3, ms: 3.2 }, dryline: { id: 'wx', k: 'info', icon: 'sun', t: '노면 마름', pr: 3, ms: 3.4 },
      };
      N(m[e.kind]);
    });
    // the key has done its work: nobody asks for it again while the car stands there and waits for the gas
    on('rescue', (e) => { if (e.car === me) this.stuckT = this.wrongT = -4; });
    on('pitRequest', (e) => { if (e.car === me) this.tyr.peek = this.now + 3; });
    // a lesson has its goal on the screen already
    if (!this.run) on('radio', (e) => { if (e.player === this.slot) this.rad.say(brief(e.text), e.tone, this.now); });
    on('yellow', (e) => { this.map.yellow = e.on ? e.sector : -1; this.flagOn.set(e.on && !this.tv); if (e.on) this.flagT.set(`옐로 플래그 S${e.sector + 1}`); else N({ id: 'yel', k: 'green', icon: 'flag', t: '그린 플래그', ms: 1.8 }); });
    on('retire', (e) => { if (e.car !== me && !this.split) this.l3.show(this.now, 4, who(cars[e.car], '리타이어')); });
    on('finalLap', () => N({ id: 'final', k: 'white', icon: 'flag', t: '파이널 랩', pr: 4, ms: 3.6 }));
    on('chequered', (e) => { if (e.car !== me) N({ id: 'chq', k: 'white', icon: 'chequer', t: `${cars[e.car].driver.code} 우승`, pr: 2, ms: 3 }); });
    on('finish', (e) => { if (e.car === me) this.finish(e.pos); });
  }
  private finish(pos: number) { this.toTv(); this.brst.glow(pos === 1 ? 'win' : 'fin'); this.host.uiSound('slam'); this.banner(pos === 1 ? '우승' : `${pos}위`); }
  /** the result as a lower third: it names the car without standing in front of it */
  private banner(big: string) {
    const c = this.car; this.big.replaceChildren(div('fin__b', div('fin__chq'), div('fin__n', big), div('fin__x', span('fin__t', c.driver.nameKo), span('fin__s', c.team.name)), teamLogo(c.team, undefined, 'fin__logo'))); this.big.classList.add('on'); pop(this.big.querySelector('.fin__n')!, 1.7, 460); slide(this.big.querySelector('.fin__x'), -3, 0, 130); slide(this.big.querySelector('.fin__logo'), -3, 0, 190);
  }
  /** my race is over and the director has the picture: tower and result only */
  toTv(result?: string): this {
    if (!this.tv) { this.tv = true; this.el.classList.add('hud--tv'); this.flagOn.set(false); this.ntc.clear(); this.brst.clear(); if (this.tower) { this.tower.all = true; this.tower.update(this.now); } }
    if (result) this.banner(result);
    return this;
  }
  resize() { this.map.resize(); this.clu.resize(); }
  /** deaf from now on; whoever owns the screen takes the element away */
  dispose() { this.off.forEach((f) => f()); this.off = []; this.brst.clear(); }

  update(dt: number) {
    // messages age with the race, even when it ran on while nothing was drawn
    this.job?.update(dt);
    const s = this.s, ran = s.time - this.clock; this.clock = s.time;
    const now = (this.now += ran > dt ? ran : dt), k = this.tick++, c = this.car, h = this.host.settings.hud;
    this.mode.set(h === 'full' ? '' : 'hud-' + h);
    if (h === 'off') { if (k % 6 === 0) this.ntc.update(now); return; }
    this.clu.update(dt); this.light.update(dt); this.wing.update(dt); this.handOn.set(this.light.shown); this.les?.update(dt); if (k % 2 === 0) this.coach?.update();
    const turn = this.slot === 0 && c.pit.phase !== 'lane' && c.pit.phase !== 'box' ? this.host.wheel?.() ?? null : null; this.handsOn.set(turn !== null);
    if (turn !== null) { const a = Math.round(turn * -100); if (a !== this.handsAt) { this.handsAt = a; this.handsW.style.transform = `rotate(${a}deg)`; this.handsM.style.transform = `translateX(${a / 20}rem)`; this.handsC.set(Math.abs(a) > 97 ? 'stop' : Math.abs(a) < 3 ? 'mid' : ''); } }
    if (this.back) { const w = this.rew!.wait; this.back.on.set(w > 0); if (w > 0) this.back.t.set(w > 0.45 ? '되감기' : '출발!'); }
    // everything else takes turns, so no frame carries more than one heavy part
    const f = k % 6;
    if (this.split ? k % 5 === this.slot * 2 : k % 3 === 0) { if (h === 'full') this.map.draw(); }
    if (k % 3 === 1) { this.clu.drawTrace(); this.rad.update(now); }
    if (k % 5 === 2) this.tim.update(now);
    if (f === 3) { for (const q of s.standings) if (q.car === c.id) { this.st = q; break; } if (this.tower && h === 'full') this.tower.update(now); this.ttp?.update(now); }
    if (k % 12 === 5) this.tyr.update(this.st, now);
    if (k % 30 === 8) this.sky.update();
    if (f === 4) this.slow(now, 6 * dt);
    if (this.stopOn.on && c.pit.phase === 'box') this.stopT.set(c.pit.t.toFixed(1));
  }
  /** ~10 Hz: position calls, pit graphic, wrong way, battles */
  private slow(now: number, dt: number) {
    const s = this.s, c = this.car, st = this.st, racing = s.phase === 'race' && !c.finished && !c.retired;
    if (c.finished || c.retired) this.toTv();
    if (this.tick % 30 < 6) this.device();
    this.ntc.update(now); this.l3.update(now); this.l3off.set(c.pit.phase !== 'none' && c.pit.phase !== 'requested');
    // the board turns once a change of places has held for a moment, so two cars side by side do not make it flutter
    if (st.pos === this.shownPos) this.posT = 0; else if (s.phase !== 'race' || (this.posT += dt) > 0.22) { this.shownPos = st.pos; this.posT = 0; this.tim.place(st.pos, s.phase === 'race'); } this.tim.lap.set(`${Math.min(s.config.laps, Math.max(1, c.lap + 1))}/${s.config.laps}랩`);
    if (this.bigD && this.run) { const [t, q] = lessonFigure(this.run); this.bigD.t.set(t); this.bigD.c.set(q); }
    else if (this.bigD) { const d = s.laps[c.id].delta; this.bigD.t.set(isFinite(d) ? signed(d) : ''); this.bigD.c.set(!isFinite(d) ? 'none' : d < 0 ? 'fast' : 'slow'); }
    if (c.pit.phase === 'box') this.ntc.drop('pit', now);
    const p = c.pit.phase, inPit = p === 'lane' || p === 'box' || p === 'release' || p === 'exit';
    this.stopOn.set(inPit);
    if (inPit) { if (p === 'lane') { this.stopS.set('피트 레인'); this.stopT.set(''); setLamps(this.stopL, 0); } else if (p === 'box') { this.stopS.set(COMPOUNDS[c.pit.next].nameKo); setLamps(this.stopL, Math.min(4, Math.floor((c.pit.t / Math.max(1, c.pit.total)) * 4.6))); } else setLamps(this.stopL, 4); }
    const free = p === 'none' || p === 'requested', back = racing && !s.track.inner && Math.abs(c.relYaw) > 2 && c.speed > 4 && free;
    this.wrongT = back ? this.wrongT + dt : 0; this.wrong.set(this.wrongT > 0.9);
    this.stuckT = racing && s.time > 5 && c.speed < 3 && free ? this.stuckT + dt : Math.min(0, this.stuckT + dt);
    // the same conditions as RaceSession.resetCar: never offer a key that would do nothing
    const works = racing && free && s.time >= 5 && (s.track.inner ? s.track.room(c.x, c.z, Math.sin(c.yaw), Math.cos(c.yaw)) < 7 : c.speed <= 10 || c.offTrack || Math.abs(c.relYaw) >= 1);
    this.hint.set(works && (this.stuckT > 1.6 || this.wrongT > 2.5));
    if (!racing || !isRace(s.config.mode)) return;
    // position call-out, once the change has settled
    if (st.pos !== this.said && !inPit) { this.sayT += dt; if (this.sayT > 0.35 && now - this.lastCall > 1.4 && s.time > 3) { const up = st.pos < this.said, o = this.passed; this.callout(st.pos, up, o); this.said = st.pos; this.lastCall = now; this.sayT = 0; this.passed = null; } } else this.sayT = 0;
    this.battle(now, dt);
  }
  private callout(pos: number, up: boolean, o: CarState | null) {
    const n = Math.abs(pos - this.said);
    this.brst.place(pos, up, o ? (up ? `${o.driver.code} 추월` : `${o.driver.code}에게 추월당함`) : up ? '순위 상승' : '순위 하락', n > 1 ? `${up ? '+' : '−'}${n}` : pos === 1 && up ? '선두' : '');
    this.host.punch?.(this.slot, up ? 'gain' : 'loss');
  }
  private battle(now: number, dt: number) {
    const s = this.s, st = this.st; if (s.time < 20 || this.split) return;
    const i = st.pos - 1, ahead = i > 0 && st.lapsDown === s.standings[i - 1].lapsDown ? s.cars[s.standings[i - 1].car] : null, bs = s.standings[i + 1], behind = bs ? s.cars[bs.car] : null;
    const tA = ahead && ahead.pit.phase === 'none' && st.gapAhead < 1.1, tB = behind && behind.pit.phase === 'none' && bs.gapAhead < 0.8;
    this.battleT = tA || tB ? this.battleT + dt : 0;
    if (this.battleT < 2.2 || this.l3.busy) return;
    const o = tA ? ahead! : behind!, seen = this.battleAt.get(o.id) ?? -99; if (now - seen < 55) return;
    this.battleAt.set(o.id, now);
    const g = div('l3__gap', span('l3__gk', tA ? '앞차' : '뒤차'), span('l3__gv', (tA ? st.gapAhead : bs.gapAhead).toFixed(2)));
    this.l3.show(now, 6, g, who(o, '', tA ? st.pos - 1 : st.pos + 1));
  }
}

/** time trial: medal ladder and the laps of this run, where the tower would be */
class TimeTrialPanel {
  readonly el: HTMLElement; private list = div('ttp__laps'); private m: [number, number, number]; private rows: HTMLElement[]; private best = -1;
  constructor(private s: SessionLike, private c: CarState, host: UIHost) {
    this.m = host.medalTimes(s.track.def.id); const wet = s.config.weather !== 'dry', r = host.records(s.track.def.id, s.config.weather);
    this.rows = (['gold', 'silver', 'bronze'] as const).map((k, i) => div('ttp__m ttp__m--' + k, span('medal__lamp'), span('ttp__v', formatTime(this.m[i]))));
    this.el = div('ttp', div('ttp__h', s.track.def.nameKo), ...this.rows, div('ttp__m ttp__m--me', span('ttp__k', '베스트'), span('ttp__v', r ? formatTime(r.best) : '-')), this.list);
  }
  lap(n: number, t: number, valid: boolean, best: boolean) { const r = div('ttp__l' + (best ? ' best' : '') + (valid ? '' : ' void'), span('ttp__n', String(n)), span('ttp__v', formatTime(t))); this.list.prepend(r); if (best) { for (const q of this.list.children) if (q !== r) q.classList.remove('best'); } while (this.list.children.length > 6) this.list.lastChild!.remove(); }
  update(_now: number) { const b = this.s.laps[this.c.id].best; if (b !== this.best) { this.best = b; this.rows.forEach((r, i) => r.classList.toggle('on', b > 0 && b <= this.m[i])); } }
}
