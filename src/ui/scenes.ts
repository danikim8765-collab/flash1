/** A page that is a picture: what one is about to drive fills the screen, everything there is to choose from lies along the lower edge. */
import type { Ctx } from './ctx';
import { circuitById } from '../track/circuits';
import { div, el, reducedMotion, span, type Kid } from './dom';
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
/** the lettering that stands on the picture */
export const brief = (facts: string[], name: string, goal: Kid, prizes: HTMLElement[]) => ({ facts: div('brf__f', ...facts.map((t) => span('', t))), name: el('h2', 'brf__n', name), goal: div('brf__g', goal), prize: div('brf__p', ...prizes) });

/** a picture as large as the screen; the next one is drawn in over it along the slant, from the side one is heading for. '' = no picture, the garage behind it shows */
export class Scene {
  readonly el = div('scene scene--open'); private at = ''; private n = 0; private since = 0;
  /** the picture has settled: nothing behind it needs to be drawn */
  get covers() { return !!this.at && performance.now() - this.since > 700; }
  show(src: string, way: 1 | -1) {
    if (src === this.at) return; this.at = src; const my = ++this.n, o = { duration: 460, easing: GLIDE, fill: 'both' as const }, slide = (win: Element, a: number, b: number) => { win.animate([{ transform: `translateX(${a * 112}%) skewX(-12deg)` }, { transform: `translateX(${b * 112}%) skewX(-12deg)` }], o); win.firstElementChild!.animate([{ transform: `skewX(12deg) translateX(${-a * 92}%)` }, { transform: `skewX(12deg) translateX(${-b * 92}%)` }], o); };
    this.el.classList.toggle('scene--open', !src);
    if (!src) { const old = [...this.el.children]; for (const e of old) if (!reducedMotion()) slide(e, 0, -way); setTimeout(() => old.forEach((e) => e.remove()), reducedMotion() ? 0 : 470); return; }
    const img = el('img', 'scene__i') as HTMLImageElement; img.alt = ''; img.decoding = 'async'; img.src = src;
    const put = () => {
      if (my !== this.n) return; const win = div('scene__w', div('scene__s', img)), old = [...this.el.children], fresh = !this.since; this.since = performance.now(); this.el.append(win);
      if ((old.length || !fresh) && !reducedMotion()) slide(win, way, 0);
      setTimeout(() => old.forEach((e) => e.remove()), old.length ? 480 : 0);
    };
    img.decode().then(put, () => { img.remove(); put(); });
  }
}

export function scenesPage(c: Ctx, o: { id: string; title: string; ok: string; groups: { name: string; count?: boolean }[]; items: SceneItem[]; at: string; moved: (id: string) => void; top?: Kid; back: () => void }): Page {
  const { host } = c, { items } = o, me = c.profile.players[0], scene = new Scene(), box = div('brf'), reel = div('reel__in'); let now = Math.max(0, items.findIndex((q) => q.id === o.at)), first = true;
  const fill = (i: number, way: 1 | -1) => {
    const q = items[i], b = brief(q.facts, q.name, q.goal, q.prize()); box.replaceChildren(b.facts, b.name, b.goal, b.prize);
    if (!first) { nudge(b.name, way * 2.4); nudge(b.goal, way * 1.6); [...b.prize.children].forEach((e, k) => pop(e, 1.12, 260 + k * 60)); } first = false;
  };
  const slide = (e: HTMLElement) => { const view = reel.parentElement!.clientWidth, x = Math.max(Math.min(0, view - reel.scrollWidth), Math.min(0, view * 0.42 - e.offsetLeft - e.offsetWidth / 2)); reel.style.transform = `translateX(${x}px)`; };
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
  const e = page('jobs', o.title, [[['Enter'], 'A', o.ok] as Hint, H_BACK], box, div('reel', reel), o.top); e.prepend(scene.el);
  // where every frame counts the picture hangs still
  if (host.perf?.().tier === 'low') e.classList.add('jobs--still');
  host.showCar(me.teamId, me.seat); host.stage('school');
  fill(now, 1); scene.show(still(items[now].id), 1); requestAnimationFrame(() => slide(cards[now]));
  return { id: o.id, el: e, first: () => cards[now], start: () => items[now].press(), back: o.back, depth: 2, full: true };
}
