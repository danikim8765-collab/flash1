/** Choosing a circuit, the same page for every mode: the picture of the place fills the screen, all the others wait along the lower edge under their headings. */
import { formatTime } from '../core/math';
import { creditOf, lineOf, photoOf, tagsOf, venueGroups } from '../data/venues';
import { CIRCUITS, YARD, circuitById, type CircuitDef } from '../track/circuits';
import type { Ctx } from './ctx';
import { div, el, raw, span } from './dom';
import { climb, mapOf, mapReady, mapSvg } from './maps';
import { nudge, pop } from './motion';
import type { Focusable, Page } from './nav';
import { H_BACK, H_OK, disc, page } from './parts';
import { Scene, box, brief, still } from './scenes';

export interface PickOptions {
  /** the mode one is choosing for */
  title: string;
  /** where the cursor starts */
  at: string;
  /** the practice ground is one of the places */
  yard?: boolean;
  /** the lap in the rain is the one that counts */
  wet?: boolean;
  depth?: number;
  pick: (id: string) => void; back: () => void;
}
const outline = (id: string) => raw(mapSvg(id, { corners: false, drs: false, pad: 60 }), 'pick__o');

export function circuitsPage(c: Ctx, o: PickOptions): Page {
  const { host } = c, groups = venueGroups(o.yard ? [...CIRCUITS, YARD] : CIRCUITS), all = groups.flatMap((g) => g.list), me = c.profile.players[0];
  const scene = new Scene(), text = div('brf'), map = div('pick__map'), src = el('a', 'pick__src') as HTMLAnchorElement; src.href = './credits.html'; src.target = '_blank'; src.tabIndex = -1;
  let now = Math.max(0, all.findIndex((d) => d.id === o.at)), late = 0;
  /** the ones without a picture: their colours and a large outline fill the screen instead, and the small outline is not needed */
  const plain = new Set<string>(), poster = (d: CircuitDef) => { plain.add(d.id); if (all[now] === d) e.classList.add('pick--plain'); return div('scene__d pick__none poster--' + d.theme, mapReady(d.id) ? outline(d.id) : null); };

  // ── what is known about the place, on its picture
  const records = (d: CircuitDef) => {
    if (d.open) return [];
    // one is enough: the one for the weather that is set, or else the other
    const [a, b] = o.wet ? (['rain', 'dry'] as const) : (['dry', 'rain'] as const), r = host.records(d.id, a), q = r ?? host.records(d.id, b), rain = (r ? a : b) === 'rain';
    if (!q) return [box('기록 없음', '내 최고 기록', 'pick__no')];
    return [div('prz prz--me', q.medal ? disc(q.medal) : null, div('prz__x', span('prz__t', formatTime(q.best)), span('prz__k', rain ? '빗길 최고 기록' : '내 최고 기록')))];
  };
  const fill = (way: 1 | -1 | 0) => {
    const d = all[now], m = mapReady(d.id), up = m ? climb(d.id) : 0, km = m ? (m.length / 1000).toFixed(3) : '-';
    const figures = d.open ? [] : [box(span('', km, el('small', '', 'km')), '길이'), box(m ? String(m.corners.length) : '-', '코너'), box(span('', m ? String(up) : '-', el('small', '', 'm')), '고저차')];
    const b = brief([d.name, ...tagsOf(d, up)], d.nameKo, lineOf(d, up), [...figures, ...records(d)]); text.replaceChildren(b.facts, b.name, b.goal, b.prize);
    map.className = 'pick__map poster--' + d.theme; map.replaceChildren(...(m ? [raw(mapSvg(d.id, { corners: false, pad: 70 }), 'pick__m')] : []));
    e.classList.toggle('pick--plain', plain.has(d.id)); const credit = creditOf(d); src.hidden = !credit; src.textContent = credit ?? '';
    if (way) { nudge(b.name, way * 2.4); nudge(b.goal, way * 1.6); [...b.prize.children].forEach((e, k) => pop(e, 1.12, 200 + k * 50)); }
    // nobody has generated its outline yet: worth half a second of work, but only for a place one stays at
    clearTimeout(late); if (!m) late = window.setTimeout(() => { mapOf(d.id); stand(now); const none = scene.el.querySelector('.pick__none'); if (none && !none.firstChild) none.append(outline(d.id)); fill(0); }, 450);
  };
  const show = (way: 1 | -1) => { const d = all[now], id = photoOf(d.id); scene.show(still(id), way, { first: still(id, true), none: () => poster(d) }); };

  // ── the cards
  const cards = all.map((d, i) => {
    const img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.decoding = 'async'; img.src = still(photoOf(d.id), true); img.onerror = () => { img.remove(); bare.add(i); stand(i); };
    const won = d.open ? null : host.records(d.id, o.wet ? 'rain' : 'dry')?.medal;
    const e: Focusable = div('card card--at f poster--' + d.theme, img, span('card__n', d.nameKo), won ? disc(won) : null); e.dataset.in = 'u'; e.dataset.id = d.id; e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', d.nameKo);
    e.ownFocusSound = !d.open;
    // A touch release can follow the preview immediately. Leave confirmation to the page transition.
    e.addEventListener('click', () => { if (d.open) host.uiSound('select'); o.pick(d.id); });
    // Safari may dispatch a tap without focusing a div. Holding a card previews it.
    e.addEventListener('pointerdown', ev => { if (ev.pointerType === 'touch') e.focus({ preventScroll: true }); });
    e.addEventListener('focus', () => {
      const way = i >= now ? 1 : -1; if (i !== now) { now = i; host.venueSound(d.id); fill(way); show(way); } slide();
      // the next one is on its way before anybody asks for it
      for (const k of [i + way, i - way]) if (all[k]) new Image().src = still(photoOf(all[k].id));
    });
    return e;
  });
  /** cards whose picture is missing */
  const bare = new Set<number>(), stand = (i: number) => { if (bare.has(i) && mapReady(all[i].id) && !cards[i].querySelector('.pick__o')) cards[i].prepend(outline(all[i].id)); };
  let n = 0;
  const rows = groups.map((g) => { const own = cards.slice(n, (n += g.list.length)), reel = div('pick__in', ...own); return { own, reel, el: div('pick__row', div('pick__g', span('', g.name), span('pick__c', String(g.list.length))), div('pick__v', reel)) }; });
  /** a row that is longer than the screen follows the cursor */
  const slide = () => { for (const { own, reel } of rows) { const view = reel.parentElement!.clientWidth, over = reel.scrollWidth - view, at = own.indexOf(cards[now]); if (over <= 1) reel.style.transform = ''; else if (at >= 0) reel.style.transform = `translateX(${Math.max(-over, Math.min(0, view * 0.45 - own[at].offsetLeft - own[at].offsetWidth / 2))}px)`; } };
  // left and right run through all of them, up and down change the heading
  rows.forEach(({ own }, r) => own.forEach((e) => {
    const i = cards.indexOf(e), beside = (d: 1 | -1) => () => { const x = e.getBoundingClientRect(), mid = x.left + x.width / 2; let best: HTMLElement | null = null, far = Infinity; for (const q of rows[(r + d + rows.length) % rows.length].own) { const b = q.getBoundingClientRect(), off = Math.abs(b.left + b.width / 2 - mid); if (off < far) { far = off; best = q; } } return best; };
    (e as Focusable).go = { left: () => cards[i - 1], right: () => cards[i + 1], up: beside(-1), down: beside(1) };
  }));

  const e = page('jobs pick', o.title, [H_OK, H_BACK], map, div('pick__low', text, div('pick__rows', ...rows.map((r) => r.el))), src); e.prepend(scene.el);
  e.style.setProperty('--n', String(Math.max(...groups.map((g) => g.list.length)))); if (rows.length > 2) e.classList.add('pick--three');
  // where every frame counts the picture hangs still
  if (host.perf?.().tier === 'low') e.classList.add('jobs--still');
  host.showCar(me.teamId, me.seat); host.stage('school'); fill(0); show(1); requestAnimationFrame(slide); window.addEventListener('resize', slide);
  return { id: 'circuits', el: e, first: () => cards[now], start: () => cards[now].click(), back: o.back, leave: () => { clearTimeout(late); window.removeEventListener('resize', slide); }, depth: o.depth ?? 1.8, full: true };
}
