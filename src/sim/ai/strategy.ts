import { Rng, clamp, clamp01, lerp, loopDelta, smoothstep } from '../../core/math';
import type { Compound } from '../../core/types';
import { isLong } from '../../data/lengths';
import type { RaceSession } from '../session';
import { TYRES, compoundGrip, gapGrip, gapWear, idealCompound, wearCondition, wearGrip } from '../tyres';
import type { Vehicle } from '../vehicle';

const SLICKS: Compound[] = ['S', 'M', 'H'];
const ALL: Compound[] = ['S', 'M', 'H', 'I', 'W'];
/** wear a medium takes per lap and per unit of config.tyreWear on an 81 s lap at racing pace (measured) */
const WEAR_LAP = 0.094;

export interface PitOptions {
  /** seconds lost to a perfect fresh-medium car until the flag for each choice, every later stop included */
  stay: number; now: number; next: number;
  /** the same without ever stopping again */
  never: number;
  /** best tyre when stopping now / a lap later */
  nowCmp: Compound; nextCmp: Compound;
  /** laps left after the coming passage of the pit lane */
  laps: number;
  /** wear at the flag without a stop */
  endWear: number;
  /** the best plan: in how many laps to stop (0 = now, -1 = not at all), for what, and how many stops are left in it */
  plan: number; planCmp: Compound; stops: number;
}

/** laps a plan looks ahead: the longest race there is */
const AHEAD = 100;
/** seconds lost in the first corners on new rubber */
const COLD = 0.8;
/** pieces a lap is cut into to see how wet it is from one end to the other */
const CUT = 8;
/** what a stop costs on top once water is about: a slow road in and out of the lane (measured) */
const SPLASH = 1.2;
/** what the water takes from every tyre alike, rain tyres too: the polished line under it, and floating where it is deep (measured, one car alone on nine wetnesses) */
const film = (wet: number) => (1 - 0.09 * smoothstep(0.04, 0.24, wet)) * (1 - 0.1 * smoothstep(0.5, 1, wet));

/** The arithmetic behind every stop: used by the computer drivers and by the player's race engineer. */
export class StintMath {
  readonly out: PitOptions = { stay: 0, now: 0, next: 0, never: 0, nowCmp: 'M', nextCmp: 'M', laps: 0, endWear: 0, plan: -1, planCmp: 'M', stops: 0 };
  private readonly wet = new Float32Array(AHEAD + 1);
  /** cost of the best way home when new tyres go on after k laps: seconds, for which tyre, after how many laps the next stop comes, how many follow */
  private readonly V = new Float32Array(AHEAD + 1); private readonly vc = new Int8Array(AHEAD + 1); private readonly vn = new Int8Array(AHEAD + 1);
  /** the same from the coming stop on, for each tyre that could go on there */
  readonly first = new Float32Array(ALL.length);
  private readonly gap: number;
  /** Water on the road or on the radar: then every lap is worked out from what the road does during it. Without any, nothing below changes a dry race. */
  water = false;
  /** per lap and tyre: 1 / grip on the road of that lap, and what it does to the tread */
  private readonly slow = new Float32Array((AHEAD + 1) * ALL.length); private readonly rub = new Float32Array((AHEAD + 1) * ALL.length);
  constructor(private readonly session: RaceSession) { this.gap = session.config.tyreGap ?? 1; }

  /** time a stop costs compared with driving past */
  get pitLoss() {
    const t = this.session.track, p = t.pit, L = t.length, at = (a: number, b: number) => (((b - a) % L) + L) % L;
    return at(p.s1, p.s2) / (this.session.pitSpeed - 0.4) + (at(p.s0, p.s1) + at(p.s2, p.s3)) / 48 + 2.4 + 2.6 - at(p.s0, p.s3) / 78;
  }
  wearPerLap(c: Compound, wet: number) { return WEAR_LAP * this.session.config.tyreWear * gapWear(c, this.gap) * wearCondition(c, wet, this.session.light) * (this.session.track.refLap / 81); }
  /** seconds per lap lost against fresh mediums in the dry */
  lapLoss(c: Compound, wear: number, wet: number) {
    const g = compoundGrip(c, wet) * film(wet) * gapGrip(c, this.gap) * wearGrip(wear);
    // nobody plans a long race on a set with nothing left in it: one lock-up more and it is through
    return this.session.track.refLap * 0.55 * (1 / g - 1) + (this.gap < 1 && wear > 0.9 ? (wear - 0.9) * 20 : 0);
  }
  /** the same for lap k of the forecast */
  private lossOn(k: number, q: number, wear: number) {
    if (!this.water) return this.lapLoss(ALL[q], wear, this.wet[k]);
    return this.session.track.refLap * 0.55 * (this.slow[k * ALL.length + q] / (gapGrip(ALL[q], this.gap) * wearGrip(wear)) - 1) + (this.gap < 1 && wear > 0.9 ? (wear - 0.9) * 20 : 0);
  }
  private wearOn(k: number, q: number) { return this.water ? this.wearPerLap(ALL[q], 0) / wearCondition(ALL[q], 0, this.session.light) * this.rub[k * ALL.length + q] : this.wearPerLap(ALL[q], this.wet[k]); }
  /** how wet the road will be on each lap after the coming pit entry, `from` seconds away. read = how much of the rain on the radar they think will come */
  private radar(n: number, from: number, read: number) {
    const s = this.session, wx = s.weather, f = wx.forecast, m = ALL.length, last = f.length - 1, { slow, rub, wet } = this; let w = wx.wetLine, t = 0;
    // where the radar ends: rain that is easing goes on easing, a shower passes some time, a day of rain stays
    const fall = last > 0 ? Math.min(0, f[last] - f[last - 1]) : 0, pass = s.config.weather !== 'dynamic' ? 0 : s.long ? 1 / 20 : 1 / 4;
    const go = (dt: number) => {
      const at = (t + dt / 2) / 30, i = Math.floor(at), r = (last < 0 ? wx.rain : at >= last ? Math.max(0, f[last] + fall * (at - last)) * Math.exp(-(at - last) * pass) : lerp(f[i], f[i + 1], at - i)) * read * 0.93, cap = smoothstep(0, 0.9, r) * 0.91;
      w = w < cap ? Math.min(cap, w + r * 0.0124 * dt) : Math.max(cap, w - 0.0052 * dt); t += dt;
    };
    for (let x = 0; x < from; x += 10) go(Math.min(10, from - x));
    for (let k = 0; k <= n; k++) {
      let sum = 0; for (let q = 0; q < m; q++) slow[k * m + q] = rub[k * m + q] = 0;
      for (let x = 0; x < CUT; x++) {
        let best = 9; const was = w;
        for (let q = 0; q < m; q++) best = Math.min(best, 1 / (compoundGrip(ALL[q], w) * film(w)));
        // the more water the longer the lap, and the more of the shower falls into it
        go(((s.track.refLap * 1.08) / CUT) * (1 + 0.55 * Math.max(0, best - 1))); const mid = (was + w) / 2, film_ = film(mid); sum += mid;
        for (let q = 0; q < m; q++) { slow[k * m + q] += 1 / (compoundGrip(ALL[q], mid) * film_) / CUT; rub[k * m + q] += wearCondition(ALL[q], mid, s.light) / CUT; }
      }
      wet[k] = sum / CUT;
    }
  }
  /** water expected at the end of this lap and each lap after it; trust 0 = "it stays like this", 1 = believes the radar */
  private forecast(n: number, trust: number, from = 0, read = 1) {
    const s = this.session, wx = s.weather, lap = s.track.refLap * 1.08, f = wx.forecast;
    this.water = wx.wetLine > 0 || wx.rain > 0 || f.some((r) => r > 0); if (this.water) { this.radar(n, from, read); return; }
    let w = wx.wetLine, t = 0;
    for (let k = 0; k <= n; k++) {
      this.wet[k] = lerp(wx.wetLine, w, trust);
      for (let q = 0; q < 8; q++) {
        t += lap / 8;
        const r = f.length ? f[Math.min(f.length - 1, Math.floor(t / 30))] : wx.rain, cap = smoothstep(0, 0.9, r) * 0.91;
        w = w < cap ? Math.min(cap, w + r * 0.0124 * (lap / 8)) : Math.max(cap, w - 0.0052 * (lap / 8));
      }
    }
  }
  /** from the flag backwards: the best tyre to fit after each lap, and how long to run it */
  private solve(n: number, loss: number, rate: number) {
    const { V, vc, vn, wet, first } = this; V[n] = 0; vn[n] = 0; first.fill(1e9);
    for (let k = n - 1; k >= 0; k--) {
      let best = 1e9, bc = 1, bn = 0;
      for (let q = 0; q < ALL.length; q++) {
        // slicks in the rain and rain tyres in the sun need no arithmetic
        if (q < 3 ? wet[k] > 0.5 : wet[k] < 0.02) continue;
        let sum = COLD, wear = 0;
        for (let j = k; j < n && (sum < best || (k === 0 && sum < best + 30)); j++) {
          const d = this.wearOn(j, q) * rate; sum += this.lossOn(j, q, Math.min(1, wear + d * 0.5)); wear = Math.min(1, wear + d);
          const all = j + 1 < n ? sum + loss + V[j + 1] : sum;
          if (k === 0 && all < first[q]) first[q] = all;
          if (all < best) { best = all; bc = q; bn = j + 1 < n ? vn[j + 1] + 1 : 0; }
        }
      }
      V[k] = best; vc[k] = bc; vn[k] = bn;
    }
  }
  /** what each tyre costs to start a race on, best plans from there on included */
  opening(rate: number): Float32Array { this.water = false; this.wet.fill(this.session.weather.wetLine); this.solve(Math.min(AHEAD, this.session.config.laps), this.pitLoss, rate); return this.first; }
  /** weigh staying out, stopping at the next pit entry, and stopping one lap later */
  options(veh: Vehicle, trust: number, rate = 1, read = 1): PitOptions {
    const s = this.session, c = veh.st, o = this.out, lap = Math.max(0, c.lap);
    const n = Math.min(AHEAD, s.config.laps - (lap + 1)); // laps after the coming pit entry
    o.laps = n;
    const rest = 1 - clamp01(c.s / s.track.length), w0 = Math.max(c.wear[0], c.wear[1], c.wear[2], c.wear[3]);
    const L = s.track.length, to = (((s.track.pit.s0 - c.s) % L) + L) % L; this.forecast(Math.max(1, n), trust, (to / L) * s.track.refLap * 1.08, read);
    const cur = c.compound, own = ALL.indexOf(cur); let wear = Math.min(1, w0 + this.wearPerLap(cur, this.wet[0]) * rate * (c.lap < 0 ? 1 : rest)), ew = wear;
    for (let k = 0; k < n; k++) ew += this.wearOn(k, own) * rate;
    o.endWear = Math.min(1.3, ew);
    o.plan = -1; o.stops = 0; o.planCmp = cur;
    if (n <= 0) { o.stay = o.now = o.next = o.never = 0; return o; }
    const clean = this.pitLoss + (this.water ? SPLASH : 0), loss = clean + (c.wingDamage > 0.12 ? s.wingTime : 0), nose = 0.045 * c.wingDamage * s.track.refLap, V = this.V;
    this.solve(n, clean, rate);
    o.now = loss + V[0]; o.nowCmp = ALL[this.vc[0]]; o.next = 1e9; o.stay = 1e9;
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const d = this.wearOn(k, own) * rate; sum += this.lossOn(k, own, Math.min(1, wear + d * 0.5)) + nose; wear = Math.min(1, wear + d);
      const all = k + 1 < n ? sum + loss + V[k + 1] : sum;
      if (k === 0 && n > 1) { o.next = all; o.nextCmp = ALL[this.vc[1]]; }
      if (all < o.stay) { o.stay = all; o.plan = k + 1 < n ? k + 1 : -1; o.planCmp = k + 1 < n ? ALL[this.vc[k + 1]] : cur; o.stops = k + 1 < n ? this.vn[k + 1] + 1 : 0; }
    }
    o.never = sum;
    if (o.now < o.stay) { o.plan = 0; o.planCmp = o.nowCmp; o.stops = this.vn[0] + 1; }
    return o;
  }
}

/** Decides when a computer driver stops, and for what. Reads the weather with the driver's temperament. */
export class PitWall {
  private readonly math: StintMath;
  /** how much of the weather forecast this team believes, 0..1 */
  private readonly trust: number;
  /** seconds a stop must win before they go for it: gamblers wait, planners pull the trigger */
  private readonly margin: number;
  private readonly rate: number;
  /** how many seconds past the best moment this driver tends to stop; below 0: before it, to be past the others when they come */
  private readonly late: number;
  private readonly taste: number[]; private readonly long: boolean;
  /** how much of the rain on the radar this pit wall expects to arrive: nobody reads it quite right */
  private readonly read: number;
  private lapAsked = -2;
  private noise = 0;

  constructor(private readonly session: RaceSession, private readonly veh: Vehicle, private readonly rng: Rng) {
    this.math = new StintMath(session);
    const c = veh.st, t = c.driver.traits, plan = clamp01(t.consistency * 0.7 + t.tyreCare * 0.7 - 0.55);
    const strategist = c.driver.id === 'reinholt';
    // over a long distance every pit wall has the radar open
    this.trust = strategist ? 1 : clamp(plan + rng.range(-0.25, 0.15), isLong(session.config.laps, session.track.length) ? 0.75 : 0.05, 1);
    this.margin = strategist ? -1 : lerp(4.5, 0.2, plan) + rng.range(-0.8, 1.4);
    this.rate = lerp(1.1, 0.9, t.tyreCare);
    const own = new Rng(session.config.seed * 131 + c.id * 7 + 3);
    this.long = isLong(session.config.laps, session.track.length); this.late = lerp(1, -0.6, plan) + own.range(-0.7, 0.7);
    // aggressive drivers like softs, tyre whisperers a harder one: seconds they are ready to pay for it
    this.taste = [(0.72 - t.attack) * 14 + own.gauss() * 2.2, own.gauss() * 1.6, (0.72 - t.tyreCare) * 14 + own.gauss() * 2.2, 0, 0];
    this.read = strategist ? 1 : 1 + own.range(-0.16, 0.16) * (1.2 - plan);
    if (session.racing) c.compound = c.pit.next = this.startTyre();
  }

  private startTyre(): Compound {
    const s = this.session, w = s.weather.wetLine, t = this.veh.st.driver.traits, r = this.rng;
    if (w > 0.1) return idealCompound(w + (r.chance(0.15) ? 0.1 : 0), 'M');
    if (this.long) return this.liked(this.math.opening(this.rate));
    // aggressive starters take softs, tyre whisperers stretch a harder one
    const mean = 0.42 + (t.attack - 0.7) * 0.7 + (t.start - 0.75) * 0.5 - (t.tyreCare - 0.68) * 0.7;
    // good teams do the sums: in a sprint without a stop, softs that are finished before the flag are a gamble few take
    const worn = this.math.wearPerLap('S', w) * this.rate * s.config.laps, sums = s.config.difficulty >= 2 && s.config.laps <= 8 ? 1 - 0.75 * smoothstep(0.7, 1, worn) : 1;
    if (r.next() < clamp(mean, 0.12, 0.8) * sums) return 'S';
    return r.chance(clamp(0.06 + (t.tyreCare - 0.6) * 0.45, 0.04, 0.25)) ? 'H' : 'M';
  }

  private liked(cost: Float32Array): Compound { let b = 0; for (let q = 1; q < ALL.length; q++) if (cost[q] + this.taste[q] < cost[b] + this.taste[b]) b = q; return ALL[b]; }

  onStop() { this.lapAsked = this.veh.st.lap + 1; }

  /** called with every thought; the real decision happens once per lap, a little before the pit entry */
  think() {
    const s = this.session, c = this.veh.st, t = s.track, cfg = s.config;
    if (!this.session.racing || c.lap < 0 || c.finished || c.lap >= cfg.laps - 1) return;
    if (c.pit.phase !== 'none' || this.lapAsked === c.lap) return;
    const to = loopDelta(t.pit.s0, c.s, t.length);
    if (to < 140 || to > 620) return;
    this.lapAsked = c.lap;
    this.noise = this.rng.gauss() * 0.8;
    const o = this.math.options(this.veh, this.trust, this.rate, this.read);
    // two questions: is a stop worth it at all, and is there a better lap for it than this one?
    // (on a wet road the sums are about seconds a lap, not tenths: taste only decides when they come out about even.
    // In a sprint the field is still nose to tail, and whoever comes out of the lane has to find a way past it again)
    let want = Math.min(o.never - o.now - (this.math.water ? this.margin * 0.5 + (this.long ? 0 : 1.8) : this.margin) - this.noise, o.stay - o.now - this.late);
    // no gain in rushing if next lap is as good, unless there is somebody to undercut
    const st = s.standings, me = st.findIndex((q) => q.car === c.id), gapA = me > 0 ? st[me].gapAhead : 99;
    const undercut = gapA < 1.6 && c.driver.traits.consistency + c.driver.traits.attack > 1.45 ? 1.5 : 0;
    if (o.stay < o.never) want += undercut * 0.5;
    if (o.next < o.now - undercut - 0.4) want -= 6;
    // do not queue behind the team mate, and do not join a crowded lane for small change
    let busy = 0;
    for (const q of s.cars) if (q !== c && !q.retired && q.pit.phase !== 'none') { const near = Math.abs(loopDelta(q.s, c.s, t.length)) < 900; if (near) busy++; if (near && q.team.id === c.team.id) want -= 4.5; }
    want -= Math.max(0, busy - 2) * 0.9;
    if (want <= 0) return;
    let cmp = o.nowCmp;
    // slick choice is a matter of taste when the numbers are close
    if (this.long) { if (SLICKS.includes(cmp)) cmp = this.liked(this.math.first); } else if (cmp === 'M' && c.driver.traits.attack > 0.85) cmp = 'S';
    s.requestPit(c.id, true, cmp);
  }
}
