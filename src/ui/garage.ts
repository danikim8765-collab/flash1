/** The garage: the car in its workshop, one tile per part under it. Standing on a tile walks the camera there, opening it lets you work on the part. */
import { meanStop } from '../data/crew';
import { COATS, coatOf, type Coat } from '../data/look';
import { equip, prices, trimPrice, upgrade, type Look, type Trim, type Upgrade } from '../game/career';
import { TYRE_LIFE_PERCENT } from '../sim/spec';
import type { Stage } from './contract';
import type { Ctx } from './ctx';
import { div, el, raw, span } from './dom';
import { helmet, ICON, PIC } from './icons';
import { missionsPage } from './missions';
import { nudge, pop, roll } from './motion';
import type { Focusable, Page } from './nav';
import { button, H_BACK, H_OK, page, purse, tile } from './parts';
import { teamById } from '../data/teams';

/** seconds from 180 to 250 km/h with each power unit, measured on the straight of the test track */
const SPRINT = [2.32, 2.23, 2.15, 2.08];
interface Work { stage: Stage; name: string; pic: string; label: string; unit: string; digits: number; at: (level: number) => number; sound: number }
const WORK: Record<Upgrade, Work> = {
  power: { stage: 'engine', name: '엔진', pic: PIC.engine, label: '180 → 250 km/h', unit: '초', digits: 2, at: (n) => SPRINT[n], sound: .82 },
  tyres: { stage: 'tyres', name: '타이어', pic: PIC.tyre, label: '반환점에서 남은 타이어', unit: '%', digits: 0, at: (n) => 50 + (n * TYRE_LIFE_PERCENT) / 2, sound: 1.08 },
  crew: { stage: 'crew', name: '피트 크루', pic: PIC.gun, label: '타이어 교체', unit: '초', digits: 2, at: meanStop, sound: 1 },
};
const TRIM: Record<Trim, { name: string; pic: string }> = { paint: { name: '차체', pic: PIC.spray }, wheel: { name: '휠', pic: PIC.rim }, helmet: { name: '헬멧', pic: '' } };
let mem = 'power';
const levels = (n: number, all: number) => div('lvl', ...Array.from({ length: all }, (_, i) => el('i', i < n ? 'on' : '')));
const chip = (c: Coat, own: string, cls = 'swatch') => { const e = span(cls); e.style.setProperty('--c', c.id || own); if (c.finish) e.classList.add('is-' + c.finish); return e; };

export function garagePage(c: Ctx): Page {
  const { host } = c, career = host.career, me = c.profile.players[0], team = teamById(me.teamId); let first: HTMLElement | null = null;
  const T = (key: string, at: Stage, name: string, pic: HTMLElement, live: HTMLElement, open: () => Page) => {
    const e = tile(name, pic, () => { mem = key; host.uiSound('select'); c.open(open()); }, '', live); e.addEventListener('focus', () => host.stage(at)); if (key === mem) first = e; return e;
  };
  const own: Record<Trim, string> = { paint: team.primary, wheel: team.accent, helmet: team.drivers[me.seat].helmet[0] };
  const tiles = div('tiles tiles--six',
    ...(Object.keys(WORK) as Upgrade[]).map((k) => T(k, WORK[k].stage, WORK[k].name, raw(WORK[k].pic), levels(career.levels[k], prices[k].length), () => workPage(c, k))),
    ...(Object.keys(TRIM) as Trim[]).map((k) => T(k, k, TRIM[k].name, k === 'helmet' ? raw(helmet(career.look.helmet || own.helmet, '#f7f6f2')) : raw(TRIM[k].pic), chip(coatOf(k, career.look[k]) ?? COATS[k][0], own[k]), () => trimPage(c, k))));
  host.showCar(me.teamId, me.seat);
  return { id: 'garage', el: page('shop', '차고', [H_OK, H_BACK], purse(career.credits, 'purse--top'), tiles), first: () => first, depth: 2, back: c.main };
}

/** one part to make better: the figure now, the figure after, and the button */
function workPage(c: Ctx, k: Upgrade): Page {
  const { host } = c, career = host.career, w = WORK[k], all = prices[k].length, money = purse(career.credits, 'purse--top'), f = (v: number) => v.toFixed(w.digits);
  const now = document.createTextNode(''), next = document.createTextNode(''), big = div('gain__now', span('', now), el('small', '', w.unit)), after = div('gain__next', raw(ICON.right), span('', next), el('small', '', w.unit)), pips = div('lvls');
  const cost = purse(0, 'purse--buy'), buy = button('업그레이드', () => {
    const n = career.levels[k], price = prices[k][n];
    if (price === undefined) return;
    if (!upgrade(career, k)) { host.uiSound('error'); nudge(cost, 1.4); return; }
    host.uiSound('coin', w.sound); host.fitPart(w.stage); money.set(career.credits, true); buy.setAttribute('aria-disabled', 'true'); wait = window.setTimeout(land, k === 'crew' ? 900 : 1250);
  }, 'btn--main btn--buy', cost), earn = button('미션에서 벌기', () => { host.uiSound('select'); c.open(missionsPage(c)); }, 'btn--earn');
  let wait = 0, tick = 0;
  /** the part is in: now the figure moves */
  const land = () => { const n = career.levels[k]; host.uiSound('slam'); roll(now, w.at(n), f, { from: w.at(n - 1), ms: 620 }); pop(big, 1.16, 420); buy.removeAttribute('aria-disabled'); sync(true); };
  const sync = (hold = false) => {
    const n = career.levels[k], price = prices[k][n], full = price === undefined, short = !full && career.credits < price; pips.replaceChildren(levels(n, all)); if (hold) pop(pips.querySelectorAll('i')[n - 1], 2.2, 420);
    if (!hold) now.data = f(w.at(n)); after.hidden = full; if (!full) { next.data = f(w.at(n + 1)); cost.set(price); }
    buy.hidden = full; buy.classList.toggle('btn--short', short); earn.hidden = !short; if (full) { root.classList.add('is-full'); root.focus({ preventScroll: true }); } else if (document.activeElement === root || !root.contains(document.activeElement)) buy.focus({ preventScroll: true });
  };
  const root = page('shop shop--part', w.name, [H_OK, H_BACK], money, div('work', pips, div('gain', big, after), div('gain__k', w.label), div('work__acts', buy, earn))); root.tabIndex = -1;
  sync(); host.stage(w.stage);
  // the crew does its stop beside the figure: the watch is the figure
  if (k === 'crew') { const run = () => { tick = requestAnimationFrame(run); const s = host.stopWatch(); if (!s || wait) return; big.classList.toggle('is-run', s.run); if (s.run || s.done) now.data = f(s.run ? s.t : w.at(career.levels[k])); }; tick = requestAnimationFrame(run); buy.addEventListener('click', () => window.setTimeout(() => { wait = 0; }, 950)); }
  return { id: 'work', el: root, pane: [36.5, 0, .88], first: () => (buy.hidden ? root : buy), depth: 3, leave: () => { clearTimeout(wait); cancelAnimationFrame(tick); }, back: () => c.open(garagePage(c)) };
}

/** colours: standing on one puts it on the car at once */
function trimPage(c: Ctx, k: Trim): Page {
  const { host } = c, career = host.career; let slot: 0 | 1 = 0, at = 0, timer = 0;
  const who = () => c.profile.players[slot], worn = (): Look => (slot ? career.second : career.look), own = () => { const t = teamById(who().teamId); return k === 'paint' ? t.primary : k === 'wheel' ? t.accent : t.drivers[who().seat].helmet[0]; };
  const money = purse(career.credits, 'purse--top'), name = div('coat__n'), state = div('coat__s'), row = div('coats');
  const wear = (id: string) => { const q = who(); host.showCar(q.teamId, q.seat, { ...worn(), [k]: id }); };
  const tell = () => { const q = COATS[k][at], price = trimPrice(career, k, q.id), on = worn()[k] === q.id; name.textContent = q.name; state.replaceChildren(price ? purse(price, career.credits < price ? 'is-short' : '') : span(on ? 'is-on' : '', on ? '장착' : '보유')); };
  const cells = COATS[k].map((q, i) => {
    const e: Focusable = div('coat f', chip(q, own(), 'coat__c'), raw(ICON.check, 'coat__on')); e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', q.name);
    e.addEventListener('focus', () => { if (at === i && timer) return; at = i; tell(); clearTimeout(timer); timer = window.setTimeout(() => wear(q.id), 45); });
    e.addEventListener('click', () => {
      const price = trimPrice(career, k, q.id); if (worn()[k] === q.id) { nudge(e, 0, -.4); return; }
      if (!equip(career, k, q.id, slot)) { host.uiSound('error'); nudge(state, 1.4); return; }
      host.uiSound(price ? 'coin' : 'toggle'); money.set(career.credits, true); mark(); tell(); pop(e.lastElementChild!, 2, 380); pop(state, 1.3, 300);
    });
    return e;
  });
  const mark = () => cells.forEach((e, i) => { const q = COATS[k][i]; e.classList.toggle('is-on', worn()[k] === q.id); e.classList.toggle('is-shut', trimPrice(career, k, q.id) > 0); if (!i) (e.firstElementChild as HTMLElement).style.setProperty('--c', own()); });
  row.append(...cells); mark();
  const seats = ([0, 1] as const).map((i) => { const b = button('P' + (i + 1), () => { slot = i; seats.forEach((s, j) => s.classList.toggle('is-on', j === i)); host.uiSound('toggle'); mark(); const n = COATS[k].findIndex((q) => q.id === worn()[k]); at = -1; cells[Math.max(0, n)].focus({ preventScroll: true }); }, 'who' + (i ? '' : ' is-on')); return b; });
  const here = Math.max(0, COATS[k].findIndex((q) => q.id === career.look[k])); at = here; tell(); host.stage(k);
  return { id: 'trim', el: page('shop shop--part', TRIM[k].name, [H_OK, H_BACK], money, div('coat__head', name, state), row, div('whos', ...seats)), first: () => cells[here], depth: 3, leave: () => { clearTimeout(timer); const q = c.profile.players[0]; host.showCar(q.teamId, q.seat); }, back: () => c.open(garagePage(c)) };
}
