/**
 * The figures that drop in after the line of a mission or a lesson. The race goes on behind them and the medal is a real object in
 * the picture (game/finale.ts owns the clock); this is only the lettering: each beat brings one thing, hard and in place.
 */
import type { Tier } from '../render/trophy/medal';
import { bindings, keyName } from '../input/bindings';
import { AIR, FLY, type Beat } from '../game/finale';
import type { Ctx } from './ctx';
import { div, el, lamps, raw, reducedMotion, setLamps, span, type Kid } from './dom';
import { ICON } from './icons';
import { GLIDE, SNAP, roll } from './motion';
import type { Page } from './nav';
import { H_OK, hints } from './parts';
import { MEDAL_NAME } from './text';

export interface FinaleInfo {
  tier: Tier | null;
  /** what was driven */
  what: string;
  /** the one figure that counts: text, or a number that runs down to its value */
  figure: { label: string; text?: string; value?: number; show?: (v: number) => string; from?: number } | null;
  best: boolean;
  earned: number;
  training?: number;
  /** when it went wrong: what happened, and how close it was */
  reason?: string; near?: [figure: string, label: string];
  /** what to do better, at most two lines */
  tips?: { good: boolean; text: string }[];
  /** first one gets the cursor */
  acts: HTMLElement[];
  /** the licence this medal goes into; `up` names the class it lifts the driver to */
  card?: { el: HTMLElement; layer: HTMLElement; up: string; go(from: { x: number; y: number; r: number }, ms: number, done: () => void): void; set(): void };
  back: () => void; again: () => void;
}
export interface FinaleView { page: Page; beat(b: Beat, quick: boolean): void }

/** a slab with a figure and what it is, cut at the slant everything here is cut at */
export const slab = (big: Kid, label: Kid, cls = '') => div('slab ' + cls, div('slab__n', big), div('slab__x', div('slab__in', label)));

/** Both rewards share the same reveal beat. Season bonuses have their own news item. */
export function rewards(career: Ctx['host']['career'], gold: number, points = 0, bonus = 0) {
  const amounts = [
    { icon: ICON.point, name: '포인트', gain: points, balance: career.points },
    { icon: ICON.coin, name: '골드', gain: gold, balance: career.credits - bonus },
  ].filter(item => item.gain).map(item => ({ ...item, won: span('', '+0'), sum: span('trp__sum') }));
  const el = div('rewards', ...amounts.map(({ icon, name, won, sum }) =>
    div('reward', span('trp__pay', raw(icon), won), span('reward__balance', name, sum))));
  const plus = (v: number) => '+' + Math.round(v).toLocaleString('en-US');
  const count = (v: number) => Math.round(v).toLocaleString('en-US');
  return { el, show(quick: boolean, delay = 0) {
    for (const { won, sum, gain, balance } of amounts) {
      if (quick) { won.textContent = plus(gain); sum.textContent = count(balance); }
      else {
        roll(won, gain, plus, { ms: 420, delay });
        roll(sum, balance, count, { from: balance - gain, ms: 620, delay: delay + 80 });
      }
    }
  } };
}

export function finalePage(c: Ctx, x: FinaleInfo): FinaleView {
  const { host } = c, sound = host.uiSound.bind(host), won = !!x.tier;
  const name = el('h1', 'trp__m', won ? MEDAL_NAME[x.tier!] : '실패'), row = lamps(5, 'trp__lamps'), num = span('', '');
  const what = div('trp__what', x.what), time = x.figure ? slab(num, x.figure.label, 'slab--time') : null, best = x.best ? div('trp__best', '신기록') : null;
  const payment = rewards(host.career, x.earned, x.training), pay = x.earned ? payment.el : null;
  const why = x.reason ? div('trp__why', x.reason) : null, near = x.near ? slab(x.near[0], x.near[1], 'slab--near') : null;
  const tips = x.tips?.length ? div('trp__tips', ...x.tips.slice(0, 2).map((t) => div('trp__tip' + (t.good ? ' good' : ''), el('i'), t.text))) : null;
  const acts = div('trp__acts', ...x.acts);
  if (won) row.remove(); else setLamps(row, 5);
  const e = div('scr trp ' + (won ? 'trp--' + x.tier : 'trp--lost'), won ? null : div('trp__shade'), x.card?.layer, div('trp__c', won ? null : row, name, what, why, div('trp__line', time, best), near, x.card ? null : pay, tips, x.card ? null : acts), x.card ? div('trp__lic', x.card.el, pay, acts) : null, hints([H_OK]));
  const parts = [name, what, row, why, time, best, near, x.card?.el, pay, tips, acts, e.lastElementChild as HTMLElement]; for (const p of parts) p?.classList.add('wait');
  let done = false;
  const show = (p: HTMLElement | null | undefined, how: 'slam' | 'side' | 'up', quick: boolean, delay = 0) => {
    if (!p) return; p.classList.remove('wait'); if (reducedMotion() || quick) return;
    if (how === 'slam') p.animate([{ scale: '2.3', opacity: 0 }, { opacity: 1, offset: 0.14 }, { scale: '1', opacity: 1 }], { duration: 360, delay, easing: SNAP, fill: 'backwards' });
    else { p.animate([{ translate: how === 'side' ? '9rem 0' : '0 2.4rem' }, { translate: '0 0' }], { duration: 420, delay, easing: how === 'side' ? SNAP : GLIDE, fill: 'backwards' }); p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 90, delay, fill: 'backwards' }); }
  };
  const beat = (b: Beat, quick: boolean) => {
    const say = (k: Parameters<typeof sound>[0], rate?: number) => { if (!quick) sound(k, rate); };
    if (b === 'name') {
      if (won) { say('slam'); show(name, 'slam', quick); show(what, 'up', quick, 90); }
      else {
        // the lamps go out one after another: this one does not count
        row.classList.remove('wait'); const off = (n: number) => setLamps(row, 5 - n); if (quick || reducedMotion()) off(5); else for (let i = 1; i <= 5; i++) setTimeout(() => off(i), i * 55);
        say('loss'); show(name, 'up', quick, 60); show(what, 'up', quick, 110); show(why, 'side', quick, 260);
      }
    } else if (b === 'time') {
      const f = x.figure; if (f) { show(time, 'side', quick); say('toggle'); if (f.value !== undefined && f.show) { if (quick) num.textContent = f.show(f.value); else roll(num, f.value, f.show, { from: f.from ?? 0, ms: 380 }); } else num.textContent = f.text ?? ''; }
      show(near, 'side', quick, 120);
    } else if (b === 'best') { show(best, 'slam', quick); say('best'); }
    else if (b === 'card') {
      // the lettering makes room and the licence comes up from below, still swinging
      const k = x.card!.el, q = name.parentElement!; k.classList.remove('wait'); if (!quick && !reducedMotion()) {
        say('sweep'); q.animate([{ translate: '0 0', opacity: 1 }, { translate: '3rem 0', opacity: 0 }], { duration: 170, easing: 'ease-in', fill: 'forwards' });
        k.animate([{ transform: 'translate(9rem, 34rem) rotate(24deg) scale(1.15)' }, { transform: 'none' }], { duration: 640, easing: SNAP, fill: 'backwards' });
      }
    } else if (b === 'stamp') {
      const k = x.card!, q = name.parentElement!, head = () => {
        q.getAnimations().forEach((a) => a.cancel()); e.classList.add('trp--in'); if (k.up) { name.textContent = k.up; e.classList.add('trp--up'); }
      };
      if (quick || reducedMotion()) { k.set(); head(); return; }
      const r = e.getBoundingClientRect(); k.go({ x: r.left + (r.width / 2) * (1 + AIR.x), y: r.top + (r.height / 2) * (1 - AIR.y), r: (AIR.size * r.height) }, FLY * 1000, () => {
        if (!k.up) { head(); show(name, 'slam', false); show(name.nextElementSibling as HTMLElement, 'up', false, 60); return; }
        setTimeout(() => { head(); say('slam', 0.8); say('best'); show(name, 'slam', false); }, 700);
      });
    } else if (b === 'pay') {
      if (!pay) return; show(pay, 'side', quick);
      payment.show(quick);
      if (!quick && !reducedMotion()) for (let i = 0; i < 7; i++) setTimeout(() => { if (!done) sound('coin', 1 + i * 0.045); }, i * 62);
    // without motion the style sheet still takes a moment to make the buttons visible, and what is hidden cannot be focused
    } else if (b === 'acts') { done = true; show(tips, 'up', quick); show(acts, 'up', quick, 60); e.lastElementChild!.classList.remove('wait'); const take = () => { if (e.isConnected) x.acts[0].focus({ preventScroll: true }); }; take(); if (document.activeElement !== x.acts[0]) setTimeout(take, 30); if (quick) sound('select'); }
  };
  // keys that drive the car must not start anything by themselves while the result comes in
  const reset = bindings.solo.reset.filter((k) => !/^(Arrow|Key[WASD]$|Enter$|Space$|Backspace$)/.test(k)); void keyName;
  const skip = () => { if (!done) host.skipFinale(); };
  e.addEventListener('click', (ev) => { if (!done) { ev.stopPropagation(); skip(); } }, true);
  const page: Page = {
    id: 'finale', el: e, depth: 1, first: () => (done ? x.acts[0] : null),
    back: () => (done ? x.back() : skip()), start: () => (done ? (document.activeElement as HTMLElement | null)?.click() : skip()),
    key: (k) => {
      if (!done) { if (!k.repeat && !/^(Arrow|Key[WASD]$|Shift|Control|Alt|Meta|Tab)/.test(k.code)) skip(); return true; }
      if (reset.includes(k.code) && !k.repeat) { x.again(); return true; } return false;
    },
  };
  return { page, beat };
}
