/** A page that is a picture: what one is about to drive fills the screen, everything there is to choose from lies along the lower edge. */
import type { Ctx } from './ctx';
import { circuitById } from '../track/circuits';
import { div, el, reducedMotion, span, wait, type Kid } from './dom';
import { GLIDE, nudge, pop } from './motion';
import type { Page } from './nav';
import { H_BACK, disc, page, type Hint } from './parts';

type Rank = 'gold' | 'silver' | 'bronze';
export interface SceneItem {
  id: string; name: string; group: number;
  /** whose colours stand in until the picture is there */
  circuitId: string;
  medal?: Rank | null;
  /** where, how long, which weather */
  facts: string[];
  goal: Kid; prize: () => HTMLElement[];
  press: () => void;
}
/** pictures taken in the game itself (tools/stills.cjs) */
export const still = (id: string, small = false) => `${import.meta.env.BASE_URL}stills/${id}${small ? '-s' : ''}.webp`;
/** what a medal takes and what it brings */
export const prize = (k: Rank | null, big: string, small: Kid, won = false) => div('prz' + (won ? ' is-won' : ''), disc(k), div('prz__x', span('prz__t', big), small));
export const bestOf = (big: string) => div('prz prz--me', div('prz__x', span('prz__t', big), span('prz__k', '베스트')));
/** a figure in a black box, the same as the prizes of a mission */
export const box = (big: Kid, small: Kid, cls = '') => div('prz box ' + cls, div('prz__x', span('prz__t', big), span('prz__k', small)));
/** the lettering that stands on the picture */
export const brief = (facts: string[], name: string, goal: Kid, prizes: HTMLElement[]) => ({ facts: div('brf__f', ...facts.map((t) => span('', t))), name: el('h2', 'brf__n', name), goal: div('brf__g', goal), prize: div('brf__p', ...prizes) });

/** a picture as large as the screen; the next one is drawn in over it along the slant, from the side one is heading for */
export class Scene {
  readonly el = div('scene scene--open'); private at = ''; private n = 0; private since = 0;
  /** `first`: a small version that stands in until the picture is there; `none`: what to show when there is no picture at all */
  show(src: string, way: 1 | -1, q: { first?: string; none?: () => HTMLElement } = {}) {
    if (src === this.at) return; this.at = src; const my = ++this.n, o = { duration: 460, easing: GLIDE, fill: 'both' as const }, slide = (win: Element, a: number, b: number) => { win.animate([{ transform: `translateX(${a * 112}%) skewX(-12deg)` }, { transform: `translateX(${b * 112}%) skewX(-12deg)` }], o); win.firstElementChild!.animate([{ transform: `skewX(12deg) translateX(${-a * 92}%)` }, { transform: `skewX(12deg) translateX(${-b * 92}%)` }], o); };
    this.el.classList.remove('scene--open');
    const load = (s: string) => { const i = el('img', 'scene__i') as HTMLImageElement; i.alt = ''; i.decoding = 'async'; i.src = s; return i.decode().then(() => i, () => null); };
    const put = (pic: HTMLElement | null) => {
      if (my !== this.n) return; const win = div('scene__w', div('scene__s', pic)), old = [...this.el.children], fresh = !this.since; this.since = performance.now(); this.el.append(win);
      if ((old.length || !fresh) && !reducedMotion()) slide(win, way, 0);
      setTimeout(() => old.forEach((e) => e.remove()), old.length ? 480 : 0);
    };
    const big = load(src); if (!q.first) { big.then((i) => put(i ?? q.none?.() ?? null)); return; }
    // a picture that is at hand comes at once; a slow one lets the small version go first and is laid over it when it arrives
    const low = load(q.first), both = div('scene__d');
    Promise.race([big.then((i) => i ?? low), wait(90).then(() => low).then((i) => i ?? big)]).then((i) => {
      if (i) both.append(i); put(i ? both : q.none?.() ?? null);
      if (i) big.then((b) => { if (!b || b === i || my !== this.n) return; both.append(b); if (!reducedMotion()) b.animate([{ opacity: 0 }, { opacity: 1 }], 180); });
    });
  }
}

export function scenesPage(c: Ctx, o: { id: string; title: string; ok: string; groups: { name: string; count?: boolean }[]; items: SceneItem[]; at: string; moved: (id: string) => void; top?: Kid; back: () => void }): Page {
  const { host } = c, { items } = o, me = c.profile.players[0], scene = new Scene(), text = div('brf'), reel = div('reel__in'); let now = Math.max(0, items.findIndex((q) => q.id === o.at)), first = true;
  const fill = (i: number, way: 1 | -1) => {
    const q = items[i], b = brief(q.facts, q.name, q.goal, q.prize()); text.replaceChildren(b.facts, b.name, b.goal, b.prize);
    if (!first) { nudge(b.name, way * 2.4); nudge(b.goal, way * 1.6); [...b.prize.children].forEach((e, k) => pop(e, 1.12, 260 + k * 60)); } first = false;
  };
  const slide = (e: HTMLElement) => {
    if (c.touchOnly) { e.scrollIntoView({ inline: 'nearest', block: 'nearest' }); return; }
    const view = reel.parentElement!.clientWidth, x = Math.max(Math.min(0, view - reel.scrollWidth), Math.min(0, view * 0.42 - e.offsetLeft - e.offsetWidth / 2)); reel.style.transform = `translateX(${x}px)`; };
  const cards = items.map((q, i) => {
    const img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.decoding = 'async'; img.src = still(q.id, true); img.onerror = () => img.remove();
    const e = div('card f poster--' + circuitById(q.circuitId).theme, img, span('card__n', q.name), q.medal ? disc(q.medal) : null); e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', q.name);
    e.addEventListener('click', () => q.press());
    e.addEventListener('focus', () => {
      const way = i >= now ? 1 : -1, moved = i !== now || first; now = i; o.moved(q.id); scene.show(still(q.id), way); slide(e); if (moved) fill(i, way);
      // the next one is on its way before anybody asks for it
      for (const k of [i + way, i - way]) if (items[k]) new Image().src = still(items[k].id);
    });
    return e;
  });
  o.groups.forEach((g, k) => { const of = items.map((q, i) => (q.group === k ? i : -1)).filter((i) => i >= 0), won = of.filter((i) => items[i].medal).length; reel.append(div('reel__g', div('reel__t', g.name, g.count === false ? null : span('reel__c', won + '/' + of.length)), div('reel__r', ...of.map((i) => cards[i])))); });
  const e = page('jobs', o.title, [[['Enter'], 'A', o.ok] as Hint, H_BACK], text, div('reel', reel), o.top); e.prepend(scene.el);
  // where every frame counts the picture hangs still
  if (host.perf?.().tier === 'low') e.classList.add('jobs--still');
  host.showCar(me.teamId, me.seat); host.stage('school');
  fill(now, 1); scene.show(still(items[now].id), 1); requestAnimationFrame(() => slide(cards[now]));
  return { id: o.id, el: e, first: () => cards[now], start: () => items[now].press(), back: o.back, depth: 2, full: true };
}
