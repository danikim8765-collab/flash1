/** The garage: the car in its workshop, one tile per part under it. Standing on a tile walks the camera there, opening it lets you work on the part. */
import { meanStop } from '../data/crew';
import { COATS, coatOf, type Coat } from '../data/look';
import { SLOTS, SLOT_NAME, bestKit, buildOf, lapGain, partById, partsOf, roomFor, type Kit, type Slot } from '../data/parts';
import { equip, fitKit, fitPart, hasPart, prices, trimPrice, upgrade, type Look, type Trim, type Upgrade } from '../game/career';
import { FIGURES, sheetOf, type Figure } from '../sim/sheet';
import { CIRCUITS, circuitById } from '../track/circuits';
import { TYRE_LIFE_PERCENT } from '../sim/spec';
import type { Stage } from './contract';
import type { Ctx } from './ctx';
import { div, el, raw, span } from './dom';
import { helmet, ICON, PIC } from './icons';
import { mapSvg } from './maps';
import { missionsPage } from './missions';
import { nudge, pop, roll } from './motion';
import type { Focusable, Page } from './nav';
import { button, choice, H_BACK, H_OK, page, purse, tile } from './parts';
import { partPic } from './partpics';
import { teamById } from '../data/teams';

interface Work { stage: Stage; name: string; pic: string; label: string; unit: string; digits: number; at: (level: number) => number; sound: number }
const WORK: Record<Upgrade, Work> = {
  tyres: { stage: 'tyres', name: '타이어', pic: PIC.tyre, label: '반환점에서 남은 타이어', unit: '%', digits: 0, at: (n) => 50 + (n * TYRE_LIFE_PERCENT) / 2, sound: 1.08 },
  crew: { stage: 'crew', name: '피트 크루', pic: PIC.gun, label: '타이어 교체', unit: '초', digits: 2, at: meanStop, sound: 1 },
};
const TRIM: Record<Trim, { name: string; pic: string }> = { paint: { name: '차체', pic: PIC.spray }, wheel: { name: '휠', pic: PIC.rim }, helmet: { name: '헬멧', pic: '' } };
let mem = 'engine', where = '';
/** a part in its cell: the drawing until there is a picture of the real thing */
const view = (c: Ctx, id: string) => { const e = raw(partPic(id), 'p3 p3--' + id.replace(/\d/, '')); c.host.partPhoto(id, e); return e; };
/** it turns while the cursor is on its cell */
const turns = (c: Ctx, cell: HTMLElement, pic: HTMLElement, id: () => string) => { cell.addEventListener('focus', () => c.host.partTurn(id(), pic)); cell.addEventListener('blur', () => c.host.partTurn(null)); };
const levels = (n: number, all: number) => div('lvl', ...Array.from({ length: all }, (_, i) => el('i', i < n ? 'on' : '')));
const chip = (c: Coat, own: string, cls = 'swatch') => { const e = span(cls); e.style.setProperty('--c', c.id || own); if (c.finish) e.classList.add('is-' + c.finish); return e; };

/** the car on the stand is the one of the season while there is one */
const mine = (c: Ctx) => c.host.season()?.player ?? c.profile.players[0];
/** the race the garage is thinking of: the next one of the season, or whichever circuit was looked at last */
function circuitHere(c: Ctx): string { const s = c.host.season(); return where && CIRCUITS.some((q) => q.id === where) ? where : (s && !s.done && s.rounds[s.round]) || c.profile.circuit || CIRCUITS[0].id; }
const secs = (t: number) => (Math.abs(t) < 0.005 ? '0.00' : (t < 0 ? '−' : '+') + Math.abs(t).toFixed(2));
const STAGE_OF: Record<Slot, Stage> = { engine: 'engine', front: 'front', rear: 'rear', brake: 'brake', susp: 'susp', battery: 'battery' };

export function garagePage(c: Ctx, back: () => void = c.main): Page {
  const { host } = c, career = host.career, me = mine(c), team = teamById(me.teamId), room = roomOf(c); let first: HTMLElement | null = null; where = circuitHere(c);
  const T = (key: string, at: Stage, name: string, pic: HTMLElement, live: HTMLElement | null, open: () => Page, cls = '') => {
    const e = tile(name, pic, () => { mem = key; host.uiSound('select'); c.open(open()); }, cls, live ?? undefined); e.addEventListener('focus', () => host.stage(at)); if (key === mem) first = e; return e;
  };
  const own: Record<Trim, string> = { paint: team.primary, wheel: team.accent, helmet: team.drivers[me.seat].helmet[0] }, slots = new Map<Slot, { pic: HTMLElement; live: HTMLElement; id: string }>();
  const parts = div('tiles tiles--six', ...SLOTS.map((k) => { const pic = view(c, career.kit[k]), live = span('pname'), e = T(k, STAGE_OF[k], SLOT_NAME[k], pic, live, () => slotPage(c, k, back)); turns(c, e, pic, () => career.kit[k]); slots.set(k, { pic, live, id: career.kit[k] }); return e; }));
  const rest = div('tiles tiles--slim',
    ...(Object.keys(WORK) as Upgrade[]).map((k) => T(k, WORK[k].stage, WORK[k].name, raw(WORK[k].pic), levels(career.levels[k], prices[k].length), () => workPage(c, k, back), 'tile--slim')),
    ...(Object.keys(TRIM) as Trim[]).map((k) => T(k, k, TRIM[k].name, k === 'helmet' ? raw(helmet(career.look.helmet || own.helmet, '#f7f6f2')) : raw(TRIM[k].pic), chip(coatOf(k, career.look[k]) ?? COATS[k][0], own[k]), () => trimPage(c, k, back), 'tile--slim')));
  // the circuit, and what this set of parts is worth there
  const now = span('fitb__v'), bar = choice(host, { label: '서킷', values: CIRCUITS.map((q) => q.id), get: () => where, set: (v) => { where = v; sync(); }, show: (v) => circuitById(v).nameKo, wrap: true, marks: false });
  const fitText = span('fitb__v'), auto = button('추천 세팅', () => { const kit = bestKit(where, career.parts); if (same(kit, career.kit)) { nudge(auto, 0, -.4); return; } if (!fitKit(career, kit)) return; host.uiSound('slam'); host.tryKit(null); host.fitPart('garage'); sync(true); }, 'fitb__go', fitText);
  bar.el.addEventListener('focus', () => host.stage('garage')); auto.addEventListener('focus', () => host.stage('garage'));
  const sync = (pops = false) => {
    const best = bestKit(where, career.parts), g = lapGain(where, buildOf(career.kit, room)), h = lapGain(where, buildOf(best, room)), done = same(best, career.kit);
    now.textContent = secs(g) + '초'; now.className = 'fitb__v ' + (g < -0.005 ? 'is-good' : g > 0.005 ? 'is-bad' : ''); fitText.textContent = done ? '장착 중' : secs(h) + '초'; auto.classList.toggle('is-done', done); if (pops) pop(now, 1.3, 320);
    for (const [k, e] of slots) { const id = career.kit[k], fresh = e.id !== id; e.live.textContent = partById(id)!.name; e.live.classList.toggle('is-stock', id.endsWith('0')); if (fresh) { e.id = id; host.partPhoto(id, e.pic); if (pops) pop(e.pic.parentElement!, 1.2, 380); } }
  };
  sync(); host.showCar(me.teamId, me.seat); host.tryKit(null);
  const row = div('fitb', bar.el, span('fitb__now', span('fitb__k', '지금'), now), auto);
  return { id: 'garage', el: page('shop shop--home', '차고', [H_OK, H_BACK], purse(career.credits, 'purse--top'), row, rest, parts), first: () => first, depth: 2, back };
}
const same = (a: Kit, b: Kit) => SLOTS.every((s) => a[s] === b[s]);
/** how much of the parts' effect this team's car leaves */
const roomOf = (c: Ctx) => { const t = c.host.teamNow(mine(c).teamId); return roomFor(t.power, t.aero); };

/** which figures tell the parts of a slot apart */
const TELLS: Record<Slot, Figure[]> = { engine: ['low', 'high', 'top', 'life'], front: ['fast', 'slow', 'top', 'stop'], rear: ['fast', 'top', 'open', 'high'], brake: ['stop', 'fill', 'life'], susp: ['slow', 'fast', 'life'], battery: ['boost', 'push', 'fill'] };
/** the parts of one place on the car: standing on one bolts it on for a look, pressing buys it or changes to it */
function slotPage(c: Ctx, k: Slot, home: () => void): Page {
  const { host } = c, career = host.career, t = host.teamNow(mine(c).teamId), room = roomFor(t.power, t.aero), list = partsOf(k), next = circuitHere(c); let at = Math.max(0, list.findIndex((q) => q.id === career.kit[k])), timer = 0;
  const sheet = (id: string) => sheetOf(buildOf({ ...career.kit, [k]: id }, room), t.power, t.aero), money = purse(career.credits, 'purse--top');
  const tag = div('pt__tag'), name = div('pt__n'), text = div('pt__x');
  const figs = TELLS[k].map((f) => { const node = document.createTextNode(''), d = span('fig__d'), o = FIGURES[f]; return { f, o, node, d, was: sheet(list[at].id)[f], el: div('fig', span('fig__k', o.name), div('fig__v', span('', node), el('small', '', o.unit), d)) }; });
  const maps = CIRCUITS.map((q) => { const v = span('cg__v'), e = div('cg' + (q.id === next ? ' is-next' : ''), raw(mapSvg(q.id, { corners: false, drs: false, pad: 40 }), 'cg__m'), v); e.title = q.nameKo; return { id: q.id, v, e }; });
  const tell = (instant = false) => {
    const p = list[at], now = sheet(career.kit[k]), then = sheet(p.id); tag.textContent = p.tag; name.textContent = p.name; text.textContent = p.text;
    for (const g of figs) { const v = then[g.f], d = v - now[g.f], show = Math.abs(d) >= 0.5 * 10 ** -g.o.digits; const f = (x: number) => x.toFixed(g.o.digits); if (instant || g.was === v) g.node.data = f(v); else roll(g.node, v, f, { from: g.was, ms: 260 }); g.was = v; g.d.textContent = show ? (d > 0 ? '+' : '−') + Math.abs(d).toFixed(g.o.digits) : ''; g.d.className = 'fig__d ' + (d > 0 === g.o.up ? 'is-good' : 'is-bad'); }
    for (const m of maps) { const g = lapGain(m.id, buildOf({ [k]: p.id }, room)); m.v.textContent = secs(g); m.v.className = 'cg__v ' + (g < -0.02 ? 'is-good' : g > 0.02 ? 'is-bad' : ''); }
  };
  const cells = list.map((p, i) => {
    const foot = div('pc__f'), pic = view(c, p.id), e: Focusable = div('pc f', div('pc__p', pic), span('pc__n', p.name), foot); turns(c, e, pic, () => p.id); e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', p.name);
    e.addEventListener('focus', () => { if (at === i && timer) return; at = i; tell(); clearTimeout(timer); timer = window.setTimeout(() => host.tryKit({ ...career.kit, [k]: p.id }), 45); });
    e.addEventListener('click', () => {
      if (career.kit[k] === p.id) { nudge(e, 0, -.4); return; } const had = hasPart(career, p.id);
      if (!fitPart(career, p.id)) { host.uiSound('error'); nudge(foot, 1.4); return; }
      host.uiSound(had ? 'slam' : 'coin', had ? 1.1 : .9); if (!had) money.set(career.credits, true); host.fitPart(STAGE_OF[k]); mark(); tell(); pop(foot, 1.3, 320); pop(e.firstElementChild!, 1.14, 380);
    });
    return { p, e, foot };
  });
  const mark = () => { for (const { p, e, foot } of cells) { const on = career.kit[k] === p.id, has = hasPart(career, p.id); e.classList.toggle('is-on', on); e.classList.toggle('is-shut', !has); foot.replaceChildren(on ? span('pc__s is-on', '장착 중') : has ? span('pc__s', '보유') : purse(p.price, career.credits < p.price ? 'is-short' : '')); } };
  mark(); tell(true); host.stage(STAGE_OF[k]);
  const left = div('pt', div('pt__h', name, tag), text, div('pt__f', ...figs.map((g) => g.el)), div('pt__ck', '한 바퀴 기록, 순정과 비교'), div('pt__c', ...maps.map((m) => m.e)));
  return { id: 'slot', el: page('shop shop--slot', SLOT_NAME[k], [H_OK, H_BACK], money, left, div('pcs', ...cells.map((q) => q.e))), pane: [38, 0, .9], first: () => cells[at].e, depth: 3, leave: () => { clearTimeout(timer); host.tryKit(null); }, back: () => c.open(garagePage(c, home)) };
}

/** one part to make better: the figure now, the figure after, and the button */
function workPage(c: Ctx, k: Upgrade, home: () => void): Page {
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
  return { id: 'work', el: root, pane: [36.5, 0, .88], first: () => (buy.hidden ? root : buy), depth: 3, leave: () => { clearTimeout(wait); cancelAnimationFrame(tick); }, back: () => c.open(garagePage(c, home)) };
}

/** colours: standing on one puts it on the car at once */
function trimPage(c: Ctx, k: Trim, home: () => void): Page {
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
  return { id: 'trim', el: page('shop shop--part', TRIM[k].name, [H_OK, H_BACK], money, div('coat__head', name, state), row, div('whos', ...seats)), first: () => cells[here], depth: 3, leave: () => { clearTimeout(timer); const q = mine(c); host.showCar(q.teamId, q.seat); }, back: () => c.open(garagePage(c, home)) };
}
