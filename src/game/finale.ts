/**
 * From the line to the result without a cut. The car drives on, time stretches, the medal lands, then the figures drop in one by one.
 * Everything hangs on one clock that runs in real seconds; the race itself runs at `rate`.
 */
import { clamp, lerp } from '../core/math';
import { ease } from '../core/spring';
import type { UiSound } from '../audio/index';
import type { Shot } from '../render/shot';
import { Trophy, type Tier } from '../render/trophy/medal';

/** what appears, in this order */
export type Beat = 'open' | 'name' | 'time' | 'best' | 'card' | 'stamp' | 'pay' | 'acts';
export interface FinaleOut { beat(b: Beat, quick: boolean): void; sound(k: UiSound, rate?: number): void; shot(s: Partial<Shot>, w: number): void; jolt(k: number): void }
/** the medal hits this long after the line */
const LEAD = 1.02;
/** seconds after the blow (or after the line when there is no medal) */
type Plan = { rise: number } & Record<Exclude<Beat, 'open' | 'card' | 'stamp'>, number> & Partial<Record<Beat, number>>;
const PLAN: Record<Tier | 'none', Plan> = {
  gold: { rise: 1.95, name: 2.12, time: 2.5, best: 2.86, pay: 3.2, acts: 3.75 },
  silver: { rise: 0.72, name: 0.9, time: 1.26, best: 1.6, pay: 1.92, acts: 2.4 },
  bronze: { rise: 0.5, name: 0.66, time: 0.98, best: 1.28, pay: 1.56, acts: 2 },
  none: { rise: 9, name: 0.62, time: 1.05, best: 1.4, pay: 1.4, acts: 1.62 },
};
/** the medal takes this long from the air into its slot on the licence */
export const FLY = 0.3;
/** how long the picture stands still when the medal hits */
const STOP: Record<Tier, number> = { gold: 0.15, silver: 0.1, bronze: 0.06 };

export class Finale {
  /** seconds since the line */
  t = 0; on = false; done = false;
  readonly grade = { sat: 1, light: 1, vignette: 0 };
  private tier: Tier | null = null; private beats: Beat[] = []; private struck = false; private flown = false; private risen = false; private open = Infinity; private far = false; private plan: Plan = PLAN.none; private land = Infinity; private hush = false;
  constructor(readonly trophy: Trophy, private out: FinaleOut) {
    trophy.onLamp = (n) => { out.sound('lamp', 1); out.jolt(0.06 + n * 0.02); };
    trophy.onOpen = () => { this.open = this.t; out.sound('out'); out.sound('start'); out.jolt(0.5); };
  }
  /** `best`: the time is a record, so there is one more thing to say. `calm`: no motion wanted, straight to the end with the first step, once the page that shows it is there */
  start(tier: Tier | null, best: boolean, calm: boolean, night: boolean, card: '' | 'card' | 'up' = '') {
    const p = PLAN[tier ?? 'none'], at = (best ? p.best : p.time) + 0.95, stamp = at + 0.72, pay = stamp + (card === 'up' ? 1.5 : 0.85); this.land = Infinity;
    // a lesson passed: the medal goes into the licence before anything is paid
    this.plan = tier && card ? { ...p, card: at, stamp, pay, acts: pay + 0.5 } : p;
    this.tier = tier; this.t = 0; this.on = true; this.done = this.struck = this.flown = this.risen = this.far = false; this.open = Infinity; this.trophy.calm = calm; this.trophy.night = night ? 1 : 0; this.trophy.hide();
    this.beats = tier ? ['name', 'time', ...(best ? ['best' as const] : []), ...(card ? ['card' as const, 'stamp' as const] : []), 'pay', 'acts'] : ['name', 'time', 'acts'];
    this.out.beat('open', false); this.out.sound('sweep');
    // out of the slipstream and off to one side: the car keeps its line and now runs into the picture from the left
    this.out.shot(tier ? { az: 2.42, el: 0.15, r: 7.2, fov: 41, ty: 0.55, x: -0.47, y: -0.2 } : { az: 2.62, el: 0.21, r: 10.5, fov: 40, ty: 0.55, x: -0.45, y: -0.12 }, 4.4);
    this.hush = calm;
  }
  stop() { this.on = false; this.trophy.hide(); this.grade.sat = this.grade.light = 1; this.grade.vignette = 0; }

  /** everything at once */
  skip() {
    if (!this.on || this.done) return; const T = this.trophy;
    if (this.tier) { if (!T.on) T.strike(this.tier); T.goal.x = REST.x; T.goal.y = REST.y; T.goal.size = REST.size; if (!this.struck) this.out.sound('medal', RING[this.tier]); T.finish(); this.struck = this.flown = this.risen = true; this.open = 0; this.land = Infinity; if (this.plan.card) T.hide(); }
    this.t = Math.max(this.t, this.end); for (const b of this.beats.splice(0)) this.out.beat(b, true); this.done = true;
  }
  private get end() { return (this.tier ? LEAD : 0) + this.plan.acts; }

  /** advance; returns how fast the world runs. `run`: metres driven in the last frame */
  step(dt: number, run: number): number {
    if (!this.on) return 1; if (this.hush) { this.hush = false; this.skip(); } this.t += dt; const T = this.trophy, k = this.tier, plan = this.plan, since = this.t - (k ? LEAD : 0);
    if (k) {
      if (!this.flown && since >= -Trophy.FLIGHT) { this.flown = true; T.goal.x = HIT.x; T.goal.y = HIT.y; T.goal.size = HIT.size; T.strike(k); }
      T.update(dt, run);
      if (!this.struck && since >= 0) { this.struck = true; this.out.sound('medal', RING[k]); this.out.sound('slam'); if (k !== 'bronze') this.out.sound('gain'); this.out.jolt(k === 'gold' ? 1.1 : k === 'silver' ? 0.75 : 0.5); }
      if (!this.risen && since >= plan.rise) { this.risen = true; T.goal.x = REST.x; T.goal.y = REST.y; T.goal.size = REST.size; }
    }
    if (since >= this.land) { this.land = Infinity; this.out.sound('slam'); this.out.jolt(0.8); }
    while (this.beats.length && since >= (plan[this.beats[0]] ?? 0)) {
      const b = this.beats.shift()!; this.out.beat(b, false);
      // up over the card, a breath, and then it is no longer an object in the world but one on the card
      if (b === 'card') { T.goal.x = AIR.x; T.goal.y = AIR.y; T.goal.size = AIR.size; } else if (b === 'stamp') { T.hide(); this.land = since + FLY; } else if (b === 'acts') this.done = true;
    }
    // once the figures are read the camera walks on round the car
    if (this.done && !this.far && this.t > this.end + 2.2) { this.far = true; this.out.shot({ az: 1.5, el: 0.1, r: 7.8, fov: 38, ty: 0.55, x: -0.47, y: -0.16 }, 0.7); }
    const g = this.grade, a = ease(this.t / 1.1);
    if (k) { g.sat = 1; g.light = lerp(1, 0.86, a) * (1 + 0.5 * Math.max(0, 1 - Math.abs(since) * 9) * (since >= 0 ? 1 : 0)); g.vignette = 0.16 * a; }
    else { g.sat = lerp(1, 0.16, ease(this.t / 0.8)); g.light = lerp(1, 0.62, a); g.vignette = 0.34 * a; }
    return this.rate(since);
  }
  private rate(since: number): number {
    const k = this.tier; if (!k) return this.t < 0.5 ? lerp(1, 0.42, ease(this.t / 0.5)) : lerp(0.42, 1, ease((this.t - 0.9) / 2.4));
    if (since < 0) return lerp(1, 0.4, ease((this.t - 0.12) / (LEAD - 0.2)));
    if (since < STOP[k]) return 0.02;
    if (this.t - this.open < 0.08) return 0.02;
    const free = k === 'gold' ? clamp(this.t - this.open, 0, 9) : since - STOP[k];
    return lerp(k === 'gold' ? 0.3 : 0.24, 1, ease(free / 1.9));
  }
}
/** a heavier medal rings lower */
const RING: Record<Tier, number> = { gold: 0.9, silver: 1.06, bronze: 1.24 };
/** where it lands, and where it hangs while the figures come in underneath. View units, radius in picture heights */
const HIT = { x: 0.46, y: 0.02, size: 0.262 }, REST = { x: 0.46, y: 0.46, size: 0.158 };
/** over the licence, before it goes in */
export const AIR = { x: 0.46, y: 0.61, size: 0.125 };
