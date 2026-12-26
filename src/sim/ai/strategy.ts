import { clamp, clamp01, lerp, loopDelta, smoothstep, type Rng } from '../../core/math';
import type { Compound } from '../../core/types';
import type { RaceSession } from '../session';
import { TYRES, compoundGrip, idealCompound, wearCondition, wearGrip } from '../tyres';
import type { Vehicle } from '../vehicle';

const SLICKS: Compound[] = ['S', 'M', 'H'];
const ALL: Compound[] = ['S', 'M', 'H', 'I', 'W'];
/** wear a medium takes per lap and per unit of config.tyreWear on an 81 s lap at racing pace (measured) */
const WEAR_LAP = 0.094;

export interface PitOptions {
  /** seconds lost to a perfect fresh-medium car until the flag for each choice */
  stay: number; now: number; next: number;
  /** best tyre when stopping now / a lap later */
  nowCmp: Compound; nextCmp: Compound;
  /** laps left after the coming passage of the pit lane */
  laps: number;
  /** wear at the flag without a stop */
  endWear: number;
}

/** The arithmetic behind every stop: used by the computer drivers and by the player's race engineer. */
export class StintMath {
  readonly out: PitOptions = { stay: 0, now: 0, next: 0, nowCmp: 'M', nextCmp: 'M', laps: 0, endWear: 0 };
  private readonly wet = new Float32Array(64);
  constructor(private readonly session: RaceSession) {}

  /** time a stop costs compared with driving past */
  get pitLoss() {
    const t = this.session.track, p = t.pit, L = t.length, at = (a: number, b: number) => (((b - a) % L) + L) % L;
    return at(p.s1, p.s2) / (p.speedLimit - 0.4) + (at(p.s0, p.s1) + at(p.s2, p.s3)) / 48 + 2.4 + 2.6 - at(p.s0, p.s3) / 78;
  }
  wearPerLap(c: Compound, wet: number) { return WEAR_LAP * this.session.config.tyreWear * TYRES[c].wear * wearCondition(c, wet) * (this.session.track.refLap / 81); }
  /** seconds per lap lost against fresh mediums in the dry */
  lapLoss(c: Compound, wear: number, wet: number) {
    const g = compoundGrip(c, wet) * wearGrip(wear);
    return this.session.track.refLap * 0.55 * (1 / g - 1);
  }
  /** water expected at the end of this lap and each lap after it; trust 0 = "it stays like this", 1 = believes the radar */
  private forecast(n: number, trust: number) {
    const s = this.session, wx = s.weather, lap = s.track.refLap * 1.08, f = wx.forecast;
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
  private stint(c: Compound, wear: number, from: number, n: number, rate: number) {
    let sum = 0;
    for (let k = from; k < n; k++) {
      const d = this.wearPerLap(c, this.wet[k]) * rate;
      sum += this.lapLoss(c, Math.min(1, wear + d * 0.5), this.wet[k]);
      wear = Math.min(1, wear + d);
    }
    return sum;
  }
  /** weigh staying out, stopping at the next pit entry, and stopping one lap later */
  options(veh: Vehicle, trust: number, rate = 1): PitOptions {
    const s = this.session, c = veh.st, o = this.out, lap = Math.max(0, c.lap);
    const n = Math.min(60, s.config.laps - (lap + 1)); // laps after the coming pit entry
    o.laps = n;
    const rest = 1 - clamp01(c.s / s.track.length), w0 = Math.max(c.wear[0], c.wear[1], c.wear[2], c.wear[3]);
    this.forecast(Math.max(1, n), trust);
    const cur = c.compound, wIn = Math.min(1, w0 + this.wearPerLap(cur, this.wet[0]) * rate * (c.lap < 0 ? 1 : rest));
    let ew = wIn;
    for (let k = 0; k < n; k++) ew += this.wearPerLap(cur, this.wet[k]) * rate;
    o.endWear = Math.min(1.3, ew);
    if (n <= 0) { o.stay = o.now = o.next = 0; return o; }
    const loss = this.pitLoss - (c.wingDamage > 0.12 ? -4.2 : 0), nose = 0.045 * c.wingDamage * s.track.refLap;
    o.stay = this.stint(cur, wIn, 0, n, rate) + nose * n;
    o.now = 1e9; o.next = 1e9;
    const cold = 0.8; // first corners on new rubber
    const next0 = this.stint(cur, wIn, 0, 1, rate) + nose + loss + cold;
    for (const q of ALL) {
      const a = this.stint(q, 0, 0, n, rate) + loss + cold; if (a < o.now) { o.now = a; o.nowCmp = q; }
      if (n > 1) { const b = next0 + this.stint(q, 0, 1, n, rate); if (b < o.next) { o.next = b; o.nextCmp = q; } }
    }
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
  private lapAsked = -2;
  private noise = 0;

  constructor(private readonly session: RaceSession, private readonly veh: Vehicle, private readonly rng: Rng) {
    this.math = new StintMath(session);
    const c = veh.st, t = c.driver.traits, plan = clamp01(t.consistency * 0.7 + t.tyreCare * 0.7 - 0.55);
    const strategist = c.driver.id === 'reinholt';
    this.trust = strategist ? 1 : clamp(plan + rng.range(-0.25, 0.15), 0.05, 1);
    this.margin = strategist ? -1 : lerp(4.5, 0.2, plan) + rng.range(-0.8, 1.4);
    this.rate = lerp(1.1, 0.9, t.tyreCare);
    if (session.config.mode !== 'timetrial') c.compound = c.pit.next = this.startTyre();
  }

  private startTyre(): Compound {
    const s = this.session, w = s.weather.wetLine, t = this.veh.st.driver.traits, r = this.rng;
    if (w > 0.1) return idealCompound(w + (r.chance(0.15) ? 0.1 : 0), 'M');
    // aggressive starters take softs, tyre whisperers stretch a harder one
    const mean = 0.42 + (t.attack - 0.7) * 0.7 + (t.start - 0.75) * 0.5 - (t.tyreCare - 0.68) * 0.7;
    // good teams do the sums: in a sprint without a stop, softs that are finished before the flag are a gamble few take
    const worn = this.math.wearPerLap('S', w) * this.rate * s.config.laps, sums = s.config.difficulty >= 2 && s.config.laps <= 8 ? 1 - 0.75 * smoothstep(0.7, 1, worn) : 1;
    if (r.next() < clamp(mean, 0.12, 0.8) * sums) return 'S';
    return r.chance(clamp(0.06 + (t.tyreCare - 0.6) * 0.45, 0.04, 0.25)) ? 'H' : 'M';
  }

  onStop() { this.lapAsked = this.veh.st.lap + 1; }

  /** called with every thought; the real decision happens once per lap, a little before the pit entry */
  think() {
    const s = this.session, c = this.veh.st, t = s.track, cfg = s.config;
    if (cfg.mode === 'timetrial' || c.lap < 0 || c.finished || c.lap >= cfg.laps - 1) return;
    if (c.pit.phase !== 'none' || this.lapAsked === c.lap) return;
    const to = loopDelta(t.pit.s0, c.s, t.length);
    if (to < 140 || to > 620) return;
    this.lapAsked = c.lap;
    this.noise = this.rng.gauss() * 0.8;
    const o = this.math.options(this.veh, this.trust, this.rate);
    let want = o.stay - o.now - this.margin - this.noise;
    // no gain in rushing if next lap is as good, unless there is somebody to undercut
    const st = s.standings, me = st.findIndex((q) => q.car === c.id), gapA = me > 0 ? st[me].gapAhead : 99;
    const undercut = gapA < 1.6 && c.driver.traits.consistency + c.driver.traits.attack > 1.45 ? 1.5 : 0;
    if (o.next < o.now - undercut - 0.4) want -= 6;
    // do not queue behind the team mate, and do not join a crowded lane for small change
    let busy = 0;
    for (const q of s.cars) if (q !== c && !q.retired && q.pit.phase !== 'none') { const near = Math.abs(loopDelta(q.s, c.s, t.length)) < 900; if (near) busy++; if (near && q.team.id === c.team.id) want -= 4.5; }
    want -= Math.max(0, busy - 2) * 0.9;
    if (want <= 0) return;
    let cmp = o.nowCmp;
    // slick choice is a matter of taste when the numbers are close
    if (SLICKS.includes(cmp) && cmp === 'M' && c.driver.traits.attack > 0.85) cmp = 'S';
    s.requestPit(c.id, true, cmp);
  }
}
