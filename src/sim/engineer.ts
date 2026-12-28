import { Rng, clamp, loopDelta } from '../core/math';
import type { CarState, Compound, RaceEvents, Standing } from '../core/types';
import { COMPOUNDS } from '../data/teams';
import { StintMath } from './ai/strategy';
import { HABITS, LINES } from './engineer-lines';
import type { RaceSession } from './session';
import { compoundGrip, idealCompound } from './tyres';
import type { Vehicle } from './vehicle';

type Tone = RaceEvents['radio']['tone'];
interface Say { key: string; tone: Tone; /** 0 chatter … 10 now */ prio: number; until: number; vars: Vars; calm: boolean }
interface Vars { a?: CarState; b?: CarState; n?: string | number; p?: number; t?: Compound; c?: string; h?: string; g?: number }

/**
 * The voice on the pit wall. Listens to the session, keeps a small queue sorted by importance, and talks like a
 * person: one thing at a time, on the straights when it can wait, never the same sentence twice in a row.
 */
export class RaceEngineer {
  private readonly rng: Rng;
  private readonly veh: Vehicle;
  private readonly c: CarState;
  private readonly math: StintMath;
  private queue: Say[] = [];
  /** when the current line is over; last time each topic was used; how often each variant was used */
  private quiet = 0; private now = 0; private lastSaid = -99;
  private readonly topicT = new Map<string, number>();
  private readonly used = new Map<string, number[]>();
  private readonly spoken: string[] = [];

  private tick = 0;
  private posKnown = 0; private posT = 0; private posShown = 0;
  private aheadId = -1; private behindId = -1; private aheadT = 0;
  private gapA = 99; private gapB = 99; private gapA0 = 99; private gapB0 = 99; private gapT = 0;
  private metA = -1; private metB = -1; private stuckT = 0;
  private tyreStage = 0; private lapAdvised = -9; private rainCall = 0; private wing = 0;
  private batT = 0; private batLow = false; private corner: string | null = null;
  /** the lap on which the tyres went on that the plan was last explained for; how much of the race has been announced */
  private planLap = -99; private told = 0;
  private asked = false; private finalSaid = false; private greeted = false; private lastLapT = 0; private yellowT = -99;

  constructor(private readonly session: RaceSession, private readonly slot: number) {
    this.veh = session.playerCar(slot) ?? session.vehicles[0];
    this.c = this.veh.st;
    this.rng = new Rng(session.config.seed * 17 + 101 * slot + 5);
    this.math = new StintMath(session);
    this.posKnown = this.posShown = session.posOf(this.c.id);
    if (session.racing && session.playerCar(slot)) this.listen();
  }

  // ───────────────────────── events
  private listen() {
    const { events: ev, config: cfg } = this.session, me = this.c.id, solo = this.session.cars.length < 3;
    ev.on('phase', (e) => { if (e.phase === 'grid') this.greet(); });
    ev.on('launch', (e) => {
      if (e.car !== me) return;
      if (e.quality === 'perfect') this.say('launchPerfect', 'good', 5, { }, 4); else if (e.quality === 'slow') this.say('launchSlow', 'info', 4, {}, 4); else if (e.quality === 'early') this.say('launchEarly', 'warn', 5, {}, 4);
    });
    ev.on('overtake', (e) => { if (e.car === me && e.corner !== null) this.corner = this.session.track.corners[e.corner]?.name ?? null; });
    ev.on('lap', (e) => { if (e.car === me) this.onLap(e.lap, e.time, e.best, e.fastest, e.valid); });
    ev.on('trackLimits', (e) => { if (e.car === me && e.count <= 3) this.say(e.count === 1 ? 'limits1' : e.count === 2 ? 'limits2' : 'limits3', 'warn', e.count === 3 ? 8 : 6, {}, 8); });
    ev.on('penalty', (e) => { if (e.car === me) this.say('penalty', 'warn', 8, { n: e.seconds }, 12); });
    ev.on('collision', (e) => { if ((e.a === me || e.b === me) && e.force > 6 && this.session.time > 8) this.say('hit', 'info', 5, {}, 6, 30); });
    ev.on('wall', (e) => { if (e.car === me && e.force > 7) this.say('wall', 'warn', 5, {}, 6, 30); });
    ev.on('spinout', (e) => { if (e.car === me) this.say('spin', 'warn', 7, {}, 5, 15); });
    ev.on('pitRequest', (e) => {
      if (e.car !== me) return;
      const was = this.asked; this.asked = e.on;
      if (cfg.laps - this.c.lap <= 1) { this.say('boxMissed', 'info', 8, {}, 5, 25); return; }
      if (!e.on && !was) return; // only picked a tyre for later
      this.drop('window', 'windowClose', 'undercut', 'boxInter', 'boxWet', 'boxSlick', 'crossMaybe');
      if (e.on) this.say(this.recent('boxConfirm', 12) ? 'boxChange' : 'boxConfirm', 'box', 9, { t: e.compound }, 5, 0); else this.say('boxCancel', 'info', 8, {}, 4, 0);
    });
    ev.on('pitEntry', (e) => {
      if (e.car === me) { this.say('pitIn', 'box', 8, {}, 4); return; }
      // the fight goes on in the pit lane: whoever we are racing has just gone in
      const o = this.session.cars[e.car]; if (!this.session.long || this.asked || this.c.pit.phase !== 'none') return;
      if (e.car === this.aheadId && this.gapA < 12) this.say('rivalInA', 'info', 6, { a: o }, 9, 40); else if (e.car === this.behindId && this.gapB < 12) this.say('rivalInB', 'warn', 6, { b: o }, 9, 40);
    });
    ev.on('pitStop', (e) => { if (e.car === me) this.say(e.time < 2.35 ? 'pitFast' : e.time > 3.6 && this.wing < 0.12 ? 'pitSlow' : 'pitOk', 'box', 9, { n: e.time.toFixed(1) }, 4); });
    ev.on('pitExit', (e) => {
      if (e.car !== me) return;
      this.asked = false;
      this.tyreStage = 0; this.rainCall = 0; this.wing = 0; this.posKnown = this.posShown = e.pos;
      this.say('pitOut', 'info', 7, { p: e.pos }, 8);
      if (this.session.weather.wetLine < 0.15) this.say('tyreCold', 'info', 3, {}, 9);
    });
    ev.on('yellow', (e) => {
      if (!e.on || this.now - this.yellowT < 25) return;
      this.yellowT = this.now;
      this.say('yellow', 'warn', 6, { n: e.sector + 1 }, 5);
    });
    ev.on('retire', (e) => {
      const o = this.session.cars[e.car];
      if (e.car === me || solo) return;
      this.say(e.car === this.aheadId ? 'retireA' : 'retireAny', e.car === this.aheadId ? 'good' : 'info', 4, { a: o, p: this.session.posOf(me) }, 12);
    });
    ev.on('weather', (e) => this.onWeather(e.kind, e.inSeconds));
    ev.on('finish', (e) => { if (e.car === me) this.onFinish(e.pos); });
    void cfg;
  }

  private greet() {
    if (this.greeted) return;
    this.greeted = true;
    const s = this.session, p = s.posOf(this.c.id), n = s.cars.length, w = s.weather;
    if (n < 3) { this.say('gridFront', 'info', 5, { p }, 8); return; }
    this.say(p === 1 ? 'gridPole' : p <= 4 ? 'gridFront' : p <= n * 0.7 ? 'gridMid' : 'gridBack', 'info', 5, { p }, 8);
    if (w.wetLine > 0.12) this.say('gridWet', 'warn', 4, {}, 8);
    else if (w.nextKind === 'rain') this.say('gridRainSoon', 'info', 4, {}, 8);
  }

  private onLap(lap: number, time: number, best: boolean, fastest: boolean, valid: boolean) {
    const s = this.session, me = this.c, p = s.posOf(me.id), left = s.config.laps - lap;
    if (left <= 0) return;
    if (left === 1) { this.finalLap(p); this.lastLapT = time; return; }
    if (s.long) {
      const k = left <= 5 ? 3 : left <= 10 ? 2 : lap * 2 >= s.config.laps ? 1 : 0;
      if (k > this.told) { this.told = k; this.say(k === 1 ? 'halfway' : 'lapsLeft', 'info', 5, { n: left, p }, 14); }
    }
    if (lap === 1 && s.cars.length > 2) {
      const start = this.standing().startPos, d = start - p;
      this.say(d > 0 ? 'lap1Up' : d < 0 ? 'lap1Down' : 'lap1Same', d > 0 ? 'good' : 'info', 5, { n: Math.abs(d), p }, 14);
      this.posShown = p;
    } else if (me.pit.phase === 'none' || me.pit.phase === 'requested') {
      const t = spoken(time);
      if (fastest && valid && lap > 1) this.say('fastest', 'good', 5, { n: t }, 12);
      else if (best && valid && lap > 1) this.say('best', 'good', 3, { n: t }, 12);
      else if (this.lastLapT > 0 && time > this.lastLapT + 3 && s.weather.wetLine < 0.05) this.say('slowLap', 'info', 2, { n: t }, 10, 100);
      else if (this.lastLapT > 0 && Math.abs(time - this.lastLapT) < 0.35) this.say('steady', 'good', 2, { n: t }, 10, 100);
    }
    this.lastLapT = time;
  }

  private finalLap(p: number) {
    if (this.finalSaid) return;
    this.finalSaid = true;
    this.queue.length = 0;
    const { a, b, ga, gb } = this.around(), wear = Math.max(...this.c.wear);
    if (wear > 0.78) this.say('finalWorn', 'warn', 9, { p }, 12);
    else if (p === 1) this.say('finalLead', 'info', 9, { p }, 12);
    else if (a && ga < 1.8) this.say('finalAttack', 'warn', 9, { a, n: sec(ga) }, 12);
    else if (b && gb < 1.5) this.say('finalDefend', 'warn', 9, { b, n: sec(gb) }, 12);
    else this.say('finalLap', 'info', 9, { p }, 12);
    if (wear > 0.78 && a && ga < 1.2) this.say('finalAttack', 'warn', 5, { a, n: sec(ga) }, 20);
    else if (wear > 0.78 && b && gb < 1.2) this.say('finalDefend', 'warn', 5, { b, n: sec(gb) }, 20);
  }

  private onFinish(p: number) {
    this.queue.length = 0;
    const start = this.standing().startPos, d = start - p, n = this.session.cars.length;
    this.quiet = Math.min(this.quiet, this.now + 0.8);
    if (p === 1) this.say('win', 'good', 10, { p }, 15);
    else if (n < 3) this.say('noPoints', 'info', 10, { p }, 15);
    else if (p <= 3) this.say('podium', 'good', 10, { p }, 15);
    else if (d >= 5) this.say('finishUp', 'good', 10, { p, n: d, g: start }, 15);
    else if (p <= 10) this.say('points', 'good', 10, { p }, 15);
    else this.say('noPoints', 'info', 10, { p }, 15);
  }

  private onWeather(kind: RaceEvents['weather']['kind'], inSeconds = 60) {
    const s = this.session, left = s.config.laps - Math.max(0, this.c.lap), wear = Math.max(...this.c.wear);
    if (this.c.finished) return;
    if (kind === 'forecast') {
      const n = Math.max(5, Math.round(inSeconds / 5) * 5), togo = left * s.track.refLap * 1.08 - this.session.laps[this.c.id].cur;
      if (togo < inSeconds + 40) this.say('rainEnd', 'info', 6, { n }, 15);
      else if (inSeconds > 65) this.say('rainFar', 'warn', 6, { n }, 15);
      // the moment to decide: only a set that has just been fitted settles the question
      else if (wear < 0.12 && s.config.laps > 3) this.say('rainFresh', 'warn', 6, { n }, 15);
      else this.say('rainDilemma', 'warn', 7, { n }, 15);
    } else if (kind === 'start') { this.say('rainStart', 'warn', 7, {}, 10); this.rainCall = 0; }
    else if (kind === 'heavier') this.say('rainHeavy', 'warn', 6, {}, 10);
    else if (kind === 'stop') { this.say(this.c.compound === 'I' || this.c.compound === 'W' ? 'drying' : 'dryingSlick', 'info', 5, {}, 12); this.rainCall = 0; }
    else if (kind === 'dryline' && (this.c.compound === 'I' || this.c.compound === 'W')) this.say('dryline', 'info', 5, {}, 12);
  }

  // ───────────────────────── watching
  update(dt: number) {
    const s = this.session;
    if (!s.racing) return;
    this.now += dt;
    if (s.phase === 'race' && !this.c.finished && !this.c.retired) {
      this.tick += dt;
      if (this.tick > 0.25) { this.watch(this.tick); this.tick = 0; }
    }
    this.speak();
  }

  private standing(): Standing { return this.session.standings.find((q) => q.car === this.c.id)!; }
  private around() {
    const st = this.session.standings, i = st.findIndex((q) => q.car === this.c.id), cars = this.session.cars;
    const f = i > 0 ? st[i - 1] : null, r = i < st.length - 1 ? st[i + 1] : null;
    const a = f && !cars[f.car].retired && !cars[f.car].finished ? cars[f.car] : null, b = r && !cars[r.car].retired ? cars[r.car] : null;
    return { a, b, ga: a ? st[i].gapAhead : 99, gb: b ? st[i + 1].gapAhead : 99, p: i + 1 };
  }

  private watch(dt: number) {
    const s = this.session, c = this.c, left = s.config.laps - Math.max(0, c.lap);
    const { a, b, ga, gb, p } = this.around();
    const pitting = c.pit.phase !== 'none' && c.pit.phase !== 'requested';
    this.gapA = ga; this.gapB = gb;
    if (this.aheadId !== (a?.id ?? -1)) { this.aheadId = a?.id ?? -1; this.aheadT = 0; this.stuckT = 0; }
    this.behindId = b?.id ?? -1; this.aheadT += dt;

    // ── places won and lost, once they have settled
    if (p !== this.posKnown) { this.posKnown = p; this.posT = 0; } else this.posT += dt;
    if (this.posT > 1.6 && this.posShown !== p && !pitting && c.lap >= 1) {
      const up = p < this.posShown;
      if (up) this.say(p === 1 ? 'leadTaken' : p <= 3 && this.posShown > 3 ? 'podiumIn' : this.corner && this.rng.chance(0.35) ? 'gainedBig' : 'gained', 'good', 6, { p, c: this.corner ?? '거기' }, 5, 6);
      else if (a) this.say('lost', 'warn', 5, { p, b: a }, 5, 14);
      this.posShown = p; this.corner = null; this.gapT = 0;
    } else if (c.lap < 1) this.posShown = p;
    if (pitting) return;

    // ── traffic
    if (s.time > 25) {
      if (a && ga < 1.25 && this.metA !== a.id && this.aheadT > 2.5) {
        this.metA = a.id;
        const h = HABITS[a.driver.id];
        if (a.player >= 0) this.say('closeAHuman', 'info', 5, { a, n: sec(ga) }, 8, 25); else if (h) this.say('closeA', 'info', 5, { a, n: sec(ga), h: this.pick('hA' + a.driver.id, h.a) }, 9, 16);
      }
      if (b && gb < 1.05 && this.metB !== b.id && (b.pit.phase === 'none' || b.pit.phase === 'requested')) {
        this.metB = b.id;
        const h = HABITS[b.driver.id];
        if (b.player >= 0) this.say('closeBHuman', 'warn', 5, { b, n: sec(gb) }, 8, 25); else if (h) this.say('closeB', 'warn', 5, { b, n: sec(gb), h: this.pick('hB' + b.driver.id, h.b) }, 9, 16);
      }
      if (a && ga > 0.05 && ga < 0.95 && s.leaderLap >= 1 && s.weather.wetLine < 0.12 && c.lap >= 1) this.say('drs', 'info', 3, { a }, 5, 95);
      this.stuckT = a && ga < 1.1 ? this.stuckT + dt : 0;
      if (this.stuckT > 45 && a) { this.stuckT = 0; this.say('stuck', 'info', 4, { a }, 8, 80); }
      // the regular gap report
      this.gapT += dt;
      if (this.gapT > 38 && this.now - this.lastSaid > 11) {
        this.gapT = 0;
        const dA = ga - this.gapA0, dB = gb - this.gapB0;
        if (p === 1 && b && gb > 1) this.say('leading', 'info', 2, { n: sec(gb) }, 8);
        else if (b && gb < 4 && dB < -0.4) this.say('gapBClosing', 'warn', 3, { b, n: sec(gb) }, 8);
        else if (a && ga < 8 && (ga < 4 || !b || gb > 3)) this.say(dA > 0.5 ? 'gapAway' : dA < -0.35 ? 'gapAClosing' : 'gapA', 'info', 2, { a, n: sec(ga) }, 8);
        else if (b && gb > 2.5) this.say('gapB', 'info', 1, { b, n: sec(gb) }, 8);
        this.gapA0 = ga; this.gapB0 = gb;
      }
    }
    this.watchTyres(left);
    this.watchPit(left, a, ga);

    // ── damage and battery
    if (c.wingDamage > 0.4 && this.wing < 0.4) { this.wing = c.wingDamage; this.say('wingBad', 'warn', 7, {}, 10); } else if (c.wingDamage > 0.1 && this.wing < 0.1) { this.wing = c.wingDamage; this.say('wing', 'warn', 6, {}, 10); }
    this.batT = c.battery > 0.985 && s.time > 40 ? this.batT + dt : 0;
    if (this.batT > 14) { this.batT = 0; this.say('batFull', 'info', 2, {}, 6, 110); }
    if (c.battery < 0.04 && !this.batLow) { this.batLow = true; this.say('batLow', 'info', 2, {}, 5, 90); } else if (c.battery > 0.4) this.batLow = false;
  }

  private watchTyres(left: number) {
    const c = this.c, w = Math.max(c.wear[0], c.wear[1], c.wear[2], c.wear[3]);
    const stage = w > 0.93 ? 4 : w > 0.74 ? 3 : w > 0.6 ? 2 : w > 0.42 ? 1 : 0;
    if (stage <= this.tyreStage) return;
    this.tyreStage = stage;
    if (c.pit.phase === 'requested' || (left <= 1 && this.finalSaid && stage < 4)) return;
    const t = c.compound;
    if (stage === 1) this.say('tyreMid', 'info', 2, { t }, 12);
    else if (stage === 2) this.say('tyreWorn', 'warn', 4, { t }, 10);
    else if (stage === 3) this.say('tyreCliff', 'warn', 6, { t }, 10);
    else this.say('tyreDead', 'warn', 5, { t }, 10);
  }

  /** advice for the coming passage of the pit entry, given once per lap a good way before it */
  private watchPit(left: number, a: CarState | null, ga: number) {
    const s = this.session, c = this.c, t = s.track, wx = s.weather;
    if (c.lap < 0 || left <= 1 || c.pit.phase !== 'none') return;
    const to = loopDelta(t.pit.s0, c.s, t.length), wetNow = wx.wetLine > 0.05 || c.compound === 'I' || c.compound === 'W';
    // in changing conditions the call can come earlier in the lap
    const near = to > 350 && to < (wetNow ? t.length * 0.45 : 1500);
    if (!near || this.lapAdvised === c.lap) return;
    this.lapAdvised = c.lap;
    // what a stop is worth at all, and what is lost by making it now and not on its best lap
    const o = s.pitPlan(c.id, 0.85), win = o.never - o.now, soon = o.now - o.stay, cmp = o.nowCmp, wrong = idealCompound(wx.wetLine, 'M');
    const slick = c.compound !== 'I' && c.compound !== 'W', toSlick = cmp !== 'I' && cmp !== 'W';
    if (wetNow && slick !== toSlick) {
      const perLap = clamp(this.math.lapLoss(c.compound, 0.3, wx.wetLine) - this.math.lapLoss(wrong, 0, wx.wetLine), 0, 60);
      const n = Math.max(1, Math.round(perLap));
      if (win > 4 && o.now <= o.next + 1.5) this.say(cmp === 'W' ? 'boxWet' : cmp === 'I' ? 'boxInter' : 'boxSlick', 'box', 9, { n, t: cmp }, 8);
      else if (win > -5) this.say('crossMaybe', 'warn', 7, { t: cmp }, 9);
      else if (this.rainCall++ === 0) this.say('crossStay', 'info', 5, {}, 9);
      return;
    }
    if (wetNow && compoundGrip(c.compound, wx.wetLine) < compoundGrip(wrong, wx.wetLine) * 0.96 && win > 3) { this.say(wrong === 'W' ? 'boxWet' : 'boxInter', 'box', 8, { n: 2, t: wrong }, 8); return; }
    if (s.long && o.plan > 2 && c.tyreLaps >= 2 && this.planLap !== c.lap - c.tyreLaps) { this.planLap = c.lap - c.tyreLaps; this.say(o.stops > 1 ? 'planMore' : 'planOne', 'info', 4, { n: o.plan, t: o.planCmp, g: o.stops }, 14); return; }
    if (win > 2.5 && soon < 1) this.say('window', 'box', 7, { t: cmp, n: Math.round(win) }, 9);
    else if (win > -2.5 && soon < 1.5 && o.endWear > 0.7) this.say(a && ga < 1.6 ? 'undercut' : 'windowClose', 'info', 5, { a: a ?? undefined, t: cmp }, 9);
    else if (o.endWear > 0.72 && o.endWear < 1 && c.lap >= 1) this.say('tyreEnough', 'info', 3, {}, 9, 200);
  }

  // ───────────────────────── talking
  /** queue a line. `hold`: seconds it stays relevant; `every`: minimum time between two lines on the topic */
  private say(key: string, tone: Tone, prio: number, vars: Vars, hold: number, every = 20) {
    if (this.recent(key, every)) return;
    for (const q of this.queue) if (q.key === key) { q.vars = vars; q.until = this.now + hold; return; }
    this.queue.push({ key, tone, prio, vars, until: this.now + hold, calm: prio < 5 });
  }
  private recent(key: string, sec: number) { const t = this.topicT.get(key); return t !== undefined && this.now - t < sec; }
  private drop(...keys: string[]) { this.queue = this.queue.filter((q) => !keys.includes(q.key)); }

  private speak() {
    if (!this.queue.length) return;
    let best = -1;
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].until < this.now) this.queue.splice(i, 1);
    for (let i = 0; i < this.queue.length; i++) if (best < 0 || this.queue[i].prio > this.queue[best].prio) best = i;
    if (best < 0) return;
    const m = this.queue[best];
    // urgent lines may cut in; small talk waits for a straight and a pause
    if (this.now < this.quiet - (m.prio >= 8 ? 2.2 : 0)) return;
    if (m.calm && (this.now - this.lastSaid < 9 || !this.onStraight())) return;
    if (m.prio < 8 && m.prio >= 5 && this.c.brake > 0.3) return;
    this.queue.splice(best, 1);
    if (m.vars.p !== undefined && !this.c.finished) m.vars.p = this.session.posOf(this.c.id); // may have changed while waiting
    const text = fill(this.pick(m.key, LINES[m.key]), m.vars);
    this.topicT.set(m.key, this.now); this.lastSaid = this.now;
    this.quiet = this.now + 3 + text.length * 0.085;
    this.session.events.emit('radio', { player: this.slot, text, tone: m.tone });
  }
  private onStraight() { const c = this.c; return c.brake < 0.05 && Math.abs(c.ay) < 9 && c.throttle > 0.3; }

  /** least used variant, never one of the last lines heard */
  private pick(key: string, pool: readonly string[]): string {
    let n = this.used.get(key);
    if (!n) this.used.set(key, (n = pool.map(() => 0)));
    let best = 0, bs = 1e9;
    for (let i = 0; i < pool.length; i++) { const s = n[i] * 10 + this.rng.next() * 5 + (this.spoken.includes(pool[i]) ? 30 : 0); if (s < bs) { bs = s; best = i; } }
    n[best]++;
    this.spoken.push(pool[best]); if (this.spoken.length > 12) this.spoken.shift();
    return pool[best];
  }
}

const sec = (t: number) => t.toFixed(1);
/** 84.32 → "1분 24.3" */
const spoken = (t: number) => (t >= 60 ? `${Math.floor(t / 60)}분 ${(t % 60).toFixed(1)}초` : `${t.toFixed(1)}초`);
const nameOf = (c: CarState) => HABITS[c.driver.id]?.call ?? c.driver.nameKo;
/** does a Korean word end in a consonant (받침)? 8 = ㄹ */
export function batchim(w: string): number { const k = w.charCodeAt(w.length - 1) - 0xac00; return k >= 0 && k < 11172 ? k % 28 : 0; }
function particle(w: string, kind: string) {
  const b = batchim(w);
  if (kind === '은') return b ? '은' : '는';
  if (kind === '이') return b ? '이' : '가';
  if (kind === '을') return b ? '을' : '를';
  return b && b !== 8 ? '으로' : '로';
}
function fill(text: string, v: Vars): string {
  const word = (k: string) => (k === 'a' ? (v.a ? nameOf(v.a) : '앞차') : k === 'b' ? (v.b ? nameOf(v.b) : '뒤차') : v.t ? COMPOUNDS[v.t].nameKo : '타이어');
  return text
    .replace(/\{([은이을로])([abt])\}/g, (_, p: string, k: string) => particle(word(k), p))
    .replace(/\{([abt])\}/g, (_, k: string) => word(k))
    .replace(/\{([npchg])\}/g, (_, k: string) => String(v[k as 'n'] ?? ''));
}
