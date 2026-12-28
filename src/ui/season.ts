/** The season as a career: first contract, the hub between the races, the champion, next year's offers and the book of all the years. */
import { firstOffers, nextField, ranking, standings, strengthBook, totals as totalsOf, yearPrize, type Offer, type Story, type Strength } from '../game/saga';
import { stock } from '../game/career';
import { teamById } from '../data/teams';
import type { Difficulty } from '../core/types';
import { circuitById } from '../track/circuits';
import type { SeasonState } from './contract';
import type { Ctx } from './ctx';
import { div, el, raw, span } from './dom';
import { garagePage } from './garage';
import { box } from './home';
import { PIC, helmet } from './icons';
import { lengthSlabs, resumeSlab } from './lengths';
import { player, seasonTyre } from './menus';
import { nudge } from './motion';
import type { Focusable, Page } from './nav';
import { H_BACK, H_OK, button, choice, emblem, field, goButton, meter, page, purse, teamLogo, teamVar } from './parts';
import { Scene, brief, still } from './scenes';
import { WHY, goalText, newsLine, shortOf, standing, teamKo, teamOf } from './story';
import { difficultyName, rainOdds } from './text';

const DIFFS: readonly Difficulty[] = [0, 1, 2, 3];
export function seasonPage(c: Ctx): Page {
  const st = c.host.story(); return !st ? debutPage(c) : st.phase === 'gala' ? championPage(c, st) : st.phase === 'sign' ? offersPage(c, st) : hubPage(c, st);
}

// ───────────────────────── contracts
/** the cards of the teams that want me; the one that is looked at has its car on the stage */
function contracts(c: Ctx, offers: Offer[], field_: Record<string, Strength>, take: (o: Offer) => void): { deck: HTMLElement; cards: HTMLElement[]; text: HTMLElement } {
  const { host } = c, rank = ranking(field_), text = div('brf brf--sign'); let now = -1;
  const v = (x: number) => Math.max(0.04, Math.min(1, (x - 0.975) / 0.05));
  const point = (i: number) => {
    if (i === now) return; const o = offers[i], t = teamById(o.team), way = i >= now ? 1 : -1, first = now < 0, s = field_[o.team], mate = t.drivers[1 - o.seat]; now = i; host.showCar(o.team, o.seat);
    const b = brief([], t.nameKo, t.motto, [box(`${rank.indexOf(o.team) + 1}위`, '차 성능'), box(div('mates', raw(helmet(...mate.helmet), 'mates__h'), shortOf(mate.id)), '팀 동료'), ...(o.fee ? [box(purse(o.fee, 'prz__c'), '계약금')] : [])]);
    text.replaceChildren(b.name, b.goal, b.prize, div('sign__m', meter('엔진', v(s.power)), meter('공력', v(s.aero)))); teamVar(text, o.team); if (!first) { nudge(b.name, way * 2.4); nudge(b.goal, way * 1.6); }
  };
  const cards = offers.map((o, i) => { const t = teamById(o.team), e = teamVar(div('ofr f', teamLogo(t, undefined, 'ofr__logo'), span('ofr__n', t.name), span('ofr__w', WHY[o.why])), o.team); e.dataset.in = 'u'; e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', t.nameKo); e.addEventListener('focus', () => point(i)); e.addEventListener('click', () => take(o)); return e; });
  return { deck: div('deck deck--ofr', ...cards), cards, text };
}
/** my team in the season is also the one my car wears everywhere else, until I say otherwise */
function wear(c: Ctx, o: Offer) { const p = c.profile.players[0]; p.teamId = o.team; p.seat = o.seat; c.save(); }

let seed = 0;
function debutPage(c: Ctx): Page {
  const { host, profile } = c, p = profile.players[0]; seed ||= 1 + Math.floor(Math.random() * 2 ** 30); const f = strengthBook(seed), offers = firstOffers(f);
  const k = contracts(c, offers, f, (o) => { host.uiSound('start'); wear(c, o); host.newStory({ ...player(c, 0), compound: 'M' }, host.settings.difficulty, seed); seed = 0; c.season(); });
  const name = field(host, { label: '이름', max: 10, get: () => p.name, set: (v) => { p.name = v; c.save(); }, placeholder: '이름' }), code = field(host, { label: '코드', max: 3, get: () => p.code, set: (v) => { p.code = v; c.save(); }, placeholder: 'ABC', code: true });
  const level = choice(host, { label: '난이도', values: DIFFS, get: () => host.settings.difficulty, set: (v) => host.updateSettings({ difficulty: v }), show: difficultyName });
  host.stage('sign'); const e = page('jobs sign', '2027 데뷔', [H_OK, H_BACK], k.text, div('sign__me', name.el, code.el, level.el), k.deck);
  return { id: 'season', el: e, first: () => k.cards[0], back: () => { seed = 0; c.main(); }, depth: 2 };
}
function offersPage(c: Ctx, st: Story): Page {
  const { host } = c, k = contracts(c, st.offers, nextField(st), (o) => { host.uiSound('start'); wear(c, o); host.sign(o); c.season(); });
  host.stage('sign'); const e = page('jobs sign', `${st.year + 1} 계약`, [H_OK, H_BACK], k.text, purse(host.career.credits, 'purse--top'), button('기록', () => { host.uiSound('select'); c.open(bookPage(c, () => c.season())); }, 'sign__b'), k.deck);
  return { id: 'season', el: e, first: () => k.cards[0], back: () => c.main(), depth: 2 };
}

// ───────────────────────── tables
export function standingsTable(s: SeasonState, kind: 'drivers' | 'teams', limit = 20, near = false): HTMLElement {
  const t = div('stand');
  if (kind === 'teams') { [...s.teams].sort((a, b) => b.points - a.points).forEach((d, i) => { const q = teamById(d.teamId); t.append(teamVar(div('stand__r' + (d.teamId === s.player.teamId ? ' me' : ''), span('stand__p', String(i + 1)), span('stand__bar'), teamLogo(q, undefined, 'stand__logo'), span('stand__c stand__c--t', q.name), span('stand__v', String(d.points))), d.teamId)); }); return t; }
  const all = standings(s), me = all.findIndex((d) => d.id.startsWith('player')), show = all.map((_, i) => i).filter((i) => !near || i < 3 || Math.abs(i - Math.max(5, Math.min(me, all.length - 3))) <= limit - 6).slice(0, limit); let last = -1;
  for (const i of show) { const d = all[i]; t.append(teamVar(div('stand__r' + (i === me ? ' me' : '') + (last >= 0 && i > last + 1 ? ' skip' : ''), span('stand__p', String(i + 1)), span('stand__bar'), span('stand__c', d.code), span('stand__n', d.name), span('stand__w', d.wins ? `${d.wins}승` : ''), span('stand__v', String(d.points))), d.teamId)); last = i; }
  return t;
}

// ───────────────────────── between two races
/** who is watching and who has to be beaten */
export function strips(st: Story): HTMLElement[] {
  const out: HTMLElement[] = [], g = st.goal, v = st.rival;
  if (g) out.push(teamVar(div('strip', teamLogo(teamById(g.team), undefined, 'strip__l'), div('strip__t', span('strip__h', `${teamKo(g.team)}의 관심`), span('strip__s', goalText(g)))), g.team));
  if (v) { const team = teamOf(v.id)!, d = teamById(team).drivers.find((q) => q.id === v.id)!; out.push(teamVar(div('strip', raw(helmet(...d.helmet), 'strip__l'), div('strip__t', span('strip__h', '라이벌'), span('strip__s', d.nameKo)), span('strip__v' + (v.mine >= v.theirs ? ' up' : ''), `${v.mine}:${v.theirs}`)), team)); }
  for (const n of st.news) if (n.k === 'teams') { const l = newsLine(n); out.push(teamVar(div('strip', teamLogo(teamById(n.up), undefined, 'strip__l'), div('strip__t', span('strip__h', l.head), span('strip__s', l.text ?? ''))), n.up)); }
  return out.slice(0, 2);
}
function hubPage(c: Ctx, st: Story): Page {
  const { host } = c, s = st.season, next = s.rounds[s.round], d = circuitById(next), look = host.outlook(), w = host.waiting('season'), scene = new Scene(); scene.show(still('at-' + next), 1);
  const tyre = seasonTyre(c, st.year * 100 + s.round), start = goButton('레이스 시작', () => { host.uiSound('start'); host.nextSeasonRace(tyre.get()); });
  const slabs = lengthSlabs(host, next, () => [st.length, st.light], (l, n) => host.seasonRace({ length: l, light: n }), () => start.focus());
  const level = choice(host, { label: '난이도', values: DIFFS, get: () => s.difficulty, set: (v) => host.seasonRace({ difficulty: v }), show: difficultyName });
  const b = brief([`${s.round + 1}라운드`, `비 ${rainOdds(d.rainChance)}`, ...(look ? [`${look.grid}번 그리드`] : [])], d.nameKo, look ? span('aim', `팀 목표 ${look.aim === 1 ? '우승' : look.aim + '위'}`, purse(look.pay)) : null, []);
  const cal = div('tourc', ...s.rounds.map((id, i) => {
    const q = circuitById(id), r = st.log[i], img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.src = still('at-' + id, true); img.onerror = () => img.remove();
    return div(`rnd poster--${q.theme}` + (i === s.round ? ' now' : i < s.round ? ' past' : ''), img, span('rnd__n', q.nameKo), r ? span('rnd__p' + (r.p && r.p <= 3 ? ' p' + r.p : ''), r.p ? 'P' + r.p : '리타이어') : i === s.round ? span('rnd__l') : null);
  })); cal.dataset.in = 'u';
  const acts = w ? div('hubx hubx--rsm', resumeSlab(host, 'season', () => c.season())) : div('hubx', slabs, start, div('hubx__r', tyre.el, level.el));
  const side = div('hubx__s', button('차고', () => { host.uiSound('select'); c.open(garagePage(c, () => c.season())); }), button('기록', () => { host.uiSound('select'); c.open(bookPage(c, () => c.season())); }));
  host.showCar(s.player.teamId, s.player.seat); host.stage('hub');
  const e = page('jobs hubp', `${st.year} 시즌`, [H_OK, H_BACK], div('brf brf--hub', b.name, div('hubp__l', b.goal, b.facts)), div('strips', ...strips(st)), purse(host.career.credits, 'purse--top'), div('hubp__t', s.round ? standingsTable(s, 'drivers', 8, true) : lineUp(st)), acts, side, cal); e.prepend(scene.el);
  if (host.perf?.().tier === 'low') e.classList.add('jobs--still'); teamVar(e, s.player.teamId);
  return { id: 'season', el: e, first: () => (w ? acts.querySelector<HTMLElement>('.f') : start), back: () => c.main(), start: () => (w ? acts.querySelector<HTMLElement>('.f')! : start).click(), depth: 2, full: true };
}
/** before the first race nobody has points: the cars in the order the paddock expects them */
function lineUp(st: Story): HTMLElement { return div('stand stand--cars', ...ranking(st.field).slice(0, 10).map((id, i) => { const t = teamById(id); return teamVar(div('stand__r' + (id === st.season.player.teamId ? ' me' : ''), span('stand__p', String(i + 1)), span('stand__bar'), teamLogo(t, undefined, 'stand__logo'), span('stand__c stand__c--t', t.name)), id); })); }

// ───────────────────────── the end of a year
function championPage(c: Ctx, st: Story): Page {
  const { host } = c, s = st.season, all = standings(s), w = all[0], t = teamById(w.teamId), me = standing(st), human = w.id.startsWith('player'), prize = yearPrize(st);
  const go = goButton('다음 시즌', () => { host.uiSound('coin'); host.closeYear(); c.season(); });
  host.showCar(w.teamId, human ? s.player.seat : t.drivers[1].id === w.id ? 1 : 0, human ? host.career.look : stock()); host.stage('champion');
  const e = teamVar(page('champ', null, [H_OK, H_BACK],
    div('champ__l', emblem('champ__em'), el('h1', 'champ__h', `${st.year} 챔피언`), div('champ__name', human ? s.player.name : w.name), div('champ__sub', span('', t.name), span('', `${w.points}점`), span('', `${w.wins}승`)),
      div('champ__me', human ? '' : span('', `나 P${me.pos}`), purse(prize)), go), div('hub__m', el('h2', 'hub__h', '최종 순위'), standingsTable(s, 'drivers'))), w.teamId);
  return { id: 'season', el: e, pane: [0, 28.5], depth: 2, first: () => go, back: () => c.main(), start: () => go.click() };
}

// ───────────────────────── the book
export function bookPage(c: Ctx, back: () => void): Page {
  const { host } = c, st = host.story()!, tot = totalsOf(st), side = div('book__r');
  const big = (n: number | string, k: string) => box(String(n), k), live = st.phase !== 'sign';
  const show = (i: number) => {
    const h = i < 0 ? null : st.history[i];
    if (!h) { side.replaceChildren(div('book__a', el('h2', 'hub__h', '드라이버'), standingsTable(st.season, 'drivers')), div('book__b', el('h2', 'hub__h', '팀'), standingsTable(st.season, 'teams'))); return; }
    side.replaceChildren(div('book__a', el('h2', 'hub__h', `${h.year} 순위`), div('stand', ...h.top.map((q, k) => teamVar(div('stand__r' + (q.me ? ' me' : ''), span('stand__p', String(k + 1)), span('stand__bar'), teamLogo(teamById(q.team), undefined, 'stand__logo'), span('stand__n', q.name), span('stand__w'), span('stand__v', String(q.points))), q.team)), h.me.pos > h.top.length ? teamVar(div('stand__r me skip', span('stand__p', String(h.me.pos)), span('stand__bar'), teamLogo(teamById(h.me.team), undefined, 'stand__logo'), span('stand__n', st.season.player.name), span('stand__w'), span('stand__v', String(h.me.points))), h.me.team) : null),
      h.rival ? div('book__v', span('', `라이벌 ${h.rival.name}`), span('', `${h.rival.mine}:${h.rival.theirs}`)) : null),
      div('book__b', el('h2', 'hub__h', '경기'), div('stand', ...h.rounds.map((q) => div('stand__r book__q', span('stand__n', circuitById(q.c)?.nameKo ?? q.c), span('stand__v' + (q.p === 1 ? ' win' : ''), q.p ? 'P' + q.p : '-'))))));
  };
  const row = (i: number) => {
    const h = i < 0 ? null : st.history[i], e: Focusable = h ? teamVar(div('yr f', span('yr__y', String(h.year)), raw(PIC.cup, 'yr__c'), teamLogo(teamById(h.champion.team), undefined, 'yr__l'), span('yr__n', h.champion.name), span('yr__me' + (h.me.pos === 1 ? ' win' : ''), `P${h.me.pos}`), span('yr__w', h.me.wins ? `${h.me.wins}승` : '')), h.champion.team) : div('yr yr--now f', span('yr__y', String(st.year)), span('yr__n', `${st.season.round}/${st.season.rounds.length} 라운드`), span('yr__me', standing(st).pos ? `P${standing(st).pos}` : '-'), span('yr__w', standing(st).wins ? `${standing(st).wins}승` : ''));
    e.tabIndex = 0; e.setAttribute('role', 'option'); e.addEventListener('focus', () => { show(i); e.scrollIntoView({ block: 'nearest' }); }); return e;
  };
  const rows = [...(live ? [row(-1)] : []), ...st.history.map((_, i) => row(i)).reverse()], list = div('yrs', ...rows);
  host.showCar(st.season.player.teamId, st.season.player.seat); host.stage('hub'); show(live ? -1 : st.history.length - 1);
  const e = page('book', '기록', [H_BACK], div('book__t', big(tot.titles, '타이틀'), big(tot.wins, '우승'), big(tot.podiums, '포디움'), big(tot.races, '경기'), big(tot.best ? 'P' + tot.best : '-', '최고')), div('yrs__h', span('', '연도'), span('', '챔피언'), span('', '나')), list, side);
  return { id: 'book', el: e, pane: [104, 0, 0.9], first: () => rows[0], back, depth: 3 };
}
