/** First-race help: which keys drive, when to go, when to brake. It disappears for good once a race has been finished. */
import { compoundGrip } from '../sim/tyres';
import { isRace, type CarState, type GameMode, type SessionLike } from '../core/types';
import { clamp01 } from '../core/math';
import { Flag, div, raw, span } from './dom';
import { cap } from './parts';
import { ICON, mouseArt } from './icons';

/** what the mouse does when it is the steering wheel, by the pad button with the same job */
const MOUSE: Record<string, Parameters<typeof mouseArt>[0]> = { LT: 'left', RT: 'right', '왼쪽 스틱': 'move', RB: 'up', LB: 'down' };
/** the same thing on the keyboard, on a gamepad and with the mouse; `.hud.pad` and `.wheeling` pick which one shows */
export const keyOr = (keys: string[], pad: string) => span('ko' + (MOUSE[pad] ? ' ko--m' : ''), span('ko__k', ...keys.map((k) => cap(k, k.length > 1))), span('ko__p', span('padk' + (pad.length > 2 ? ' padk--start' : ''), pad)), MOUSE[pad] ? raw(mouseArt(MOUSE[pad]), 'ko__m') : null);

export interface KeySet { thr: string[]; brk: string[]; steer: string[]; boost: string[]; pit: string[]; reset: string[] }
/** the reset key does something else when driving alone */
export const RESET_TEXT: Partial<Record<GameMode, string>> = { practice: '되감기', school: '다시' };
export const keysOf = (duel: boolean, slot: number): KeySet =>
  !duel ? { thr: ['↑', 'W'], brk: ['↓', 'S'], steer: ['←', '→'], boost: ['Shift'], pit: ['P'], reset: ['R'] }
    : slot === 0 ? { thr: ['W'], brk: ['S'], steer: ['A', 'D'], boost: ['Shift'], pit: ['Q'], reset: ['R'] }
      : { thr: ['↑'], brk: ['↓'], steer: ['←', '→'], boost: ['/'], pit: ['Enter'], reset: ['Backspace'] };

/** the gamepad that drives this slot, by the rule in input.ts */
export function padOf(duel: boolean, slot: number): Gamepad | null {
  const live = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g && g.connected && g.buttons.length >= 10);
  return (duel ? (live.length === 1 ? (slot === 1 ? live[0] : null) : live[slot]) : live[0]) ?? null;
}
export const padBusy = (g: Gamepad) => g.buttons.some((b) => b.pressed || b.value > 0.2) || Math.abs(g.axes[0] ?? 0) > 0.4 || Math.abs(g.axes[1] ?? 0) > 0.4;

export class Coach {
  /** sits under the start lights */
  readonly go: HTMLElement;
  /** sits low in the middle, clear of the car */
  readonly strip: HTMLElement;
  readonly brake: HTMLElement;
  /** the first straights say what the battery is for */
  readonly boost: HTMLElement;
  private boostOn: Flag; private fired = false; private asked = 0; private boostT = 0;
  private goOn: Flag; private stripOn: Flag; private brakeOn: Flag; private knows = false; private shown = 0;
  constructor(private s: SessionLike, private c: CarState, k: KeySet, private auto: () => boolean, private gas: () => boolean, hand = false) {
    const tt = !isRace(s.config.mode), item = (keys: string[], pad: string, t: string) => span('keys__i', keyOr(keys, pad), t);
    const own = !gas();
    this.go = div('go1', keyOr(k.thr.slice(0, 1), 'RT'), '출발');
    this.strip = div('keys', own ? item(k.thr, 'RT', '가속') : null, auto() ? null : item(k.brk, 'LT', '브레이크'), item(k.steer, '왼쪽 스틱', '조향'), item(k.boost, 'A', '배터리'), hand ? span('keys__i', keyOr(['E'], 'RB'), keyOr(['Q'], 'LB'), '기어') : null, tt ? null : item(k.pit, 'X', '피트'));
    this.brake = div('brk1', keyOr(k.brk.slice(0, 1), 'LT'), '브레이크');
    this.boost = div('bst1', keyOr(k.boost, 'A'), raw(ICON.bolt), '배터리'); this.boostOn = new Flag(this.boost, 'on');
    this.goOn = new Flag(this.go, 'on'); this.stripOn = new Flag(this.strip, 'on'); this.brakeOn = new Flag(this.brake, 'on');
  }
  /** every other frame: a brake cue that comes late is worse than none */
  update() {
    const { s, c } = this, wait = s.phase === 'grid' || s.phase === 'lights', race = s.phase === 'race' && !c.finished && !c.retired;
    this.goOn.set(wait && isRace(s.config.mode) && !this.gas()); this.stripOn.set(wait || (race && s.time < 9));
    // whoever has braked at speed has found the key; with the gas on automatic the car may have done it, so the cue stays for longer
    const own = !this.gas(); if (own && race && c.u > 30 && c.brake > 0.1) this.knows = true;
    const driving = race && (c.pit.phase === 'none' || c.pit.phase === 'requested');
    this.battery(driving);
    if (this.knows || !driving || this.auto() || this.shown > (own ? 2 : 6)) { this.brakeOn.set(false); return; }
    const need = this.need(), was = this.brakeOn.on;
    // early enough for somebody who still has to find the key: about a second before the last possible moment
    const on = was ? need > 5 : need > 16 * this.grip() * (1 - 0.25 * clamp01(s.weather.wetLine * 1.6));
    if (on && !was) this.shown++;
    this.brakeOn.set(on);
  }
  /** on a straight, flat out, with charge to spend: until it has been used, three times at most */
  private battery(driving: boolean) {
    if (this.c.boosting) this.fired = true; if (this.fired || this.asked > 2 && !this.boostOn.on) { this.boostOn.set(false); return; }
    const { s, c } = this, was = this.boostOn.on; this.boostT += 1;
    const ok = driving && s.time > 10 && c.throttle > 0.8 && c.u > 30 && c.battery > 0.35 && Math.abs(c.relYaw) < 0.15 && this.straight(was ? 90 : 260);
    if (was ? !ok || this.boostT > 130 : ok && (this.boostT > 420 || !this.asked)) { this.boostOn.set(!was); this.boostT = 0; if (!was) this.asked++; }
  }
  private straight(m: number) { const t = this.s.track, i0 = t.idx(this.c.s); for (let d = 0; d <= m; d += 10) if (Math.abs(t.kappa[(i0 + Math.round(d / t.ds)) % t.n]) > 0.0022) return false; return true; }
  /** what these tyres hold on this road, against a dry one */
  private grip() { return Math.min(1, compoundGrip(this.c.compound, this.s.weather.wetLine) / compoundGrip('M', 0)); }
  /** deceleration (m/s²) that would still make the next real corner */
  private need(): number {
    const t = this.s.track, u = this.c.u, i0 = t.idx(this.c.s), slow = Math.sqrt(this.grip()); let a = 0;
    if (u < 25) return 0;
    for (let d = 10; d <= 320; d += 5) { const v = t.vRef[(i0 + Math.round(d / t.ds)) % t.n] * slow; if (v < u - 8) a = Math.max(a, (u * u - v * v) / (2 * d)); }
    return a;
  }
}
