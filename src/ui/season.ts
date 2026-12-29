/** The season as a career. Coming in one always sees the same page: the year, where one stands, what is next and the calendar under it. Behind it: contracts, the next race, the champion and the book of all the years. */
import { firstOffers, nextField, nextTour, ranking, FIRST_YEAR, standings, strengthBook, totals as totalsOf, yearPrize, type Offer, type Story, type Strength } from '../game/saga';
import { stock } from '../game/career';
import { teamById } from '../data/teams';
import type { Difficulty } from '../core/types';
import { circuitById } from '../track/circuits';
import type { SeasonState } from './contract';
import type { Ctx } from './ctx';
import { div, el, raw, span, type Kid } from './dom';
import { garagePage } from './garage';
import { PIC, helmet } from './icons';
import { mapSvg } from './maps';
import { ago, lengthSlabs, resumeSlab } from './lengths';
import { player, seasonTyre } from './menus';
import { nudge } from './motion';
import type { Focusable, Page } from './nav';
import { H_BACK, H_OK, button, choice, emblem, field, goButton, meter, page, purse, teamLogo, teamVar } from './parts';
import { Scene, box, brief, still } from './scenes';
import { WHY, goalText, newsLine, shortOf, standing, teamKo, teamOf } from './story';
import { difficultyName, rainOdds } from './text';

const DIFFS: readonly Difficulty[] = [0, 1, 2, 3];
export function seasonPage(c: Ctx): Page {
  const st = c.host.story(); return !st || st.phase === 'sign' ? openingPage(c, st) : st.phase === 'gala' ? championPage(c, st) : hubPage(c, st);
}

// ───────────────────────── the page one comes in on
interface Front {
  year: number; facts: Kid[]; goal?: string; /** where I stand, as figures */ boxes: HTMLElement[]; /** who is in it with me */ people?: HTMLElement[];
  /** what happens next, with the button for it */ act: HTMLElement; side?: HTMLElement[]; right?: HTMLElement | null;
  rounds: string[]; /** the round that is next, -1 = the year has not begun */ at: number; log?: Story['log'];
}
function front(c: Ctx, cls: string, o: Front): HTMLElement {
  const { host } = c, cal = div('tourc', ...o.rounds.map((id, i) => {
    const q = circuitById(id), r = o.log?.[i], img = el('img', 'card__i') as HTMLImageElement; img.alt = ''; img.src = still('at-' + id, true); img.onerror = () => img.remove();
    return div(`rnd poster--${q.theme}` + (o.at < 0 ? ' all' : i === o.at ? ' now' : i < o.at ? ' past' : ''), img, span('rnd__n', q.nameKo), r ? span('rnd__p' + (r.p && r.p <= 3 ? ' rnd__p--' + r.p : ''), r.p ? 'P' + r.p : '리타이어') : i === o.at ? span('rnd__l') : null);
  }));
  const top = div('seas__t', el('h1', 'seas__y', `${o.year} 시즌`), div('brf__f', ...o.facts.map((t) => span('', t))), o.goal ? div('brf__g', o.goal) : null, div('seas__b', div('brf__p', ...o.boxes), ...(o.people?.slice(0, 1) ?? [])), o.people && o.people.length > 1 ? div('seas__b', ...o.people.slice(1)) : null);
  for (const e of [...top.children, o.act] as HTMLElement[]) e.dataset.in = 'l'; cal.dataset.in = 'u';
  return page('jobs seas ' + cls, null, [H_OK, H_BACK], top, purse(host.career.credits, 'purse--top'), o.right ? div('seas__r', o.right) : null, div('seas__a' + (o.side ? '' : ' seas__a--one'), o.act, o.side ? div('seas__s', ...o.side) : null), cal);
}
/** the slab in front of the button: what is next, in large letters */
const lead = (label: string, name: string, ...more: Kid[]) => div('nxt', div('nxt__t', span('nxt__k', label), span('nxt__n', name)), ...more);
const inside = (c: Ctx) => [button('차고', () => { c.host.uiSound('select'); c.open(garagePage(c, () => c.season())); }), button('기록', () => { c.host.uiSound('select'); c.open(bookPage(c, () => c.season())); })];

let seed = 0;
/** a year that has not begun yet: the very first one explains itself in three steps, later ones look back at what has been won */
function openingPage(c: Ctx, st: Story | null): Page {
  const { host, profile } = c; seed ||= 1 + Math.floor(Math.random() * 2 ** 30); const rounds = nextTour(st, seed), offers = st?.offers ?? firstOffers(strengthBook(seed)), last = st?.history[st.history.length - 1], tot = st && totalsOf(st), me = st?.season.player ?? profile.players[0];
  const go = goButton('팀 고르기', () => { host.uiSound('select'); c.open(st ? offersPage(c, st) : debutPage(c)); });
  const e = front(c, 'seas--open', {
    year: st ? st.year + 1 : FIRST_YEAR, rounds, at: -1,
    facts: last ? [`지난 시즌 P${last.me.pos}`, `${rounds.length}경기`] : ['신인 드라이버', `${rounds.length}경기`], goal: st ? undefined : '작은 팀에서 시작해 챔피언까지',
    boxes: tot ? [box(String(tot.titles), '타이틀'), box(String(tot.wins), '통산 우승'), box(String(tot.podiums), '통산 포디움')] : [box('1', '팀 고르기'), box('2', `${rounds.length}경기 달리기`), box('3', '점수 1위가 챔피언')],
    act: div('rsm', lead(st ? '계약 제안' : '데뷔 제안', `${offers.length}팀`, div('nxt__l', ...offers.map((q) => teamLogo(teamById(q.team))))), go), side: st ? inside(c) : undefined,
  });
  host.showCar(me.teamId, me.seat); host.stage('opening');
  return { id: 'season', el: e, first: () => go, start: () => go.click(), back: () => c.main(), depth: 2 };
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

function debutPage(c: Ctx): Page {
  const { host, profile } = c, p = profile.players[0], f = strengthBook(seed), offers = firstOffers(f);
  const k = contracts(c, offers, f, (o) => { host.uiSound('start'); wear(c, o); host.newStory({ ...player(c, 0), compound: 'M' }, host.settings.difficulty, seed); seed = 0; c.season(); });
  const name = field(host, { label: '이름', max: 10, get: () => p.name, set: (v) => { p.name = v; c.save(); }, placeholder: '이름' }), code = field(host, { label: '코드', max: 3, get: () => p.code, set: (v) => { p.code = v; c.save(); }, placeholder: 'ABC', code: true });
  const level = choice(host, { label: '난이도', values: DIFFS, get: () => host.settings.difficulty, set: (v) => host.updateSettings({ difficulty: v }), show: difficultyName });
  host.stage('sign'); const e = page('jobs sign', '2027 데뷔', [H_OK, H_BACK], k.text, div('sign__me', name.el, code.el, level.el), k.deck);
  return { id: 'season', el: e, first: () => k.cards[0], back: () => c.season(), depth: 3 };
}
function offersPage(c: Ctx, st: Story): Page {
  const { host } = c, k = contracts(c, st.offers, nextField(st), (o) => { host.uiSound('start'); wear(c, o); host.sign(o); c.season(); });
  host.stage('sign'); const e = page('jobs sign', `${st.year + 1} 계약`, [H_OK, H_BACK], k.text, purse(host.career.credits, 'purse--top'), k.deck);
  return { id: 'season', el: e, first: () => k.cards[0], back: () => c.season(), depth: 3 };
}

// ───────────────────────── tables
export function standingsTable(s: SeasonState, kind: 'drivers' | 'teams', limit = 20, near = false): HTMLElement {
  const t = div('stand');
  if (kind === 'teams') { [...s.teams].sort((a, b) => b.points - a.points).forEach((d, i) => { const q = teamById(d.teamId); t.append(teamVar(div('stand__r' + (d.teamId === s.player.teamId ? ' me' : ''), span('stand__p', String(i + 1)), span('stand__bar'), teamLogo(q, undefined, 'stand__logo'), span('stand__c stand__c--t', q.name), span('stand__v', String(d.points))), d.teamId)); }); return t; }
  const all = standings(s), me = all.findIndex((d) => d.id.startsWith('player')), show = near ? around(all.length, me, Math.floor((limit - 4) / 2)) : all.map((_, i) => i).slice(0, limit); let last = -1;
  for (const i of show) { const d = all[i]; t.append(teamVar(div('stand__r' + (i === me ? ' me' : '') + (last >= 0 && i > last + 1 ? ' skip' : ''), span('stand__p', String(i + 1)), span('stand__bar'), span('stand__c', d.code), span('stand__n', d.name), span('stand__w', d.wins ? `${d.wins}승` : ''), span('stand__v', String(d.points))), d.teamId)); last = i; }
  return t;
}

// ───────────────────────── between two races
/** who has to be beaten and who is watching */
function people(st: Story): HTMLElement[] {
  const out: HTMLElement[] = [], g = st.goal, v = st.rival;
  if (v) { const team = teamOf(v.id)!, d = teamById(team).drivers.find((q) => q.id === v.id)!; out.push(teamVar(div('strip', raw(helmet(...d.helmet), 'strip__l'), div('strip__t', span('strip__h', '라이벌'), span('strip__s', d.nameKo)), div('strip__v' + (v.mine >= v.theirs ? ' up' : ''), span('', `${v.mine}:${v.theirs}`), span('strip__h', '맞대결'))), team)); }
  if (g) out.push(teamVar(div('strip', teamLogo(teamById(g.team), undefined, 'strip__l'), div('strip__t', span('strip__h', `${teamKo(g.team)}의 관심`), span('strip__s', goalText(g)))), g.team));
  for (const n of st.news) if (n.k === 'teams') { const l = newsLine(n); out.push(teamVar(div('strip', teamLogo(teamById(n.up), undefined, 'strip__l'), div('strip__t', span('strip__h', l.head), span('strip__s', l.text ?? ''))), n.up)); }
  return out.slice(0, 2);
}
const scenery = (e: HTMLElement, c: Ctx, circuit: string) => { const scene = new Scene(); scene.show(still('at-' + circuit), 1); e.prepend(scene.el); if (c.host.perf?.().tier === 'low') e.classList.add('jobs--still'); };
function hubPage(c: Ctx, st: Story): Page {
  const { host } = c, s = st.season, n = s.rounds.length, next = s.rounds[s.round], d = circuitById(next), w = host.waiting('season'), me = standing(st), team = teamById(s.player.teamId), cars = ranking(st.field);
  const go = goButton(!s.round ? '첫 경기' : s.round === n - 1 ? '마지막 경기' : '다음 경기', () => { host.uiSound('select'); c.open(racePage(c, st)); }), map = raw(mapSvg(next, { corners: false, drs: false, pad: 30 }), 'nxt__m');
  const act = w ? resumeSlab(host, 'season', () => c.season(), lead('달리던 경기', d.nameKo, div('nxt__f', span('', `${w.lap}/${w.laps}랩`), span('', `P${w.pos}`), span('nxt__o', ago(w.at))))) : div('rsm', lead(`${s.round + 1}라운드`, d.nameKo, map), go);
  const first = () => (w ? act.querySelector<HTMLElement>('.f')! : go);
  const e = front(c, 'seas--hub', {
    year: st.year, rounds: s.rounds, at: s.round, log: st.log, facts: [span('seas__m', teamLogo(team), team.nameKo), `라운드 ${s.round + 1}/${n}`],
    boxes: me.pos ? [box(`P${me.pos}`, '순위', 'box--me'), box(String(me.points), '점수'), ...(me.wins ? [box(String(me.wins), '우승')] : [])] : [box(`${cars.indexOf(team.id) + 1}위`, '차 성능'), box('0', '점수')],
    people: people(st), act, side: inside(c), right: s.round ? div('', el('h2', 'hub__h', '드라이버 순위'), standingsTable(s, 'drivers', 7, true)) : div('', el('h2', 'hub__h', '차 성능 순위'), lineUp(st, cars)),
  });
  scenery(e, c, next); teamVar(e, team.id); host.showCar(team.id, s.player.seat); host.stage('hub');
  return { id: 'season', el: e, first, back: () => c.main(), start: () => first().click(), depth: 2, full: true };
}
/** everything there is to decide about the next race, on a picture of where it is */
function racePage(c: Ctx, st: Story): Page {
  const { host } = c, s = st.season, next = s.rounds[s.round], d = circuitById(next), text = div('brf brf--race');
  const tyre = seasonTyre(c, st.year * 100 + s.round), start = goButton('레이스 시작', () => { host.uiSound('start'); host.nextSeasonRace(tyre.get()); });
  // where one starts and what the team pays depend on how long the race is
  const tell = () => { const look = host.outlook(), b = brief([`${s.round + 1}라운드`, `비 ${rainOdds(d.rainChance)}`, ...(look ? [look.last ? `전 경기 ${look.last.out ? '리타이어' : look.last.pos + '위'} → ${look.grid}번 그리드` : `${look.grid}번 그리드`] : [])], d.nameKo, look ? span('aim', `팀 목표 ${look.aim === 1 ? '우승' : look.aim + '위'}`, purse(look.pay)) : null, []); text.replaceChildren(b.facts, b.name, b.goal); };
  const slabs = lengthSlabs(host, next, () => [st.length, st.light], (l, n) => { host.seasonRace({ length: l, light: n }); tell(); }, () => start.focus());
  const level = choice(host, { label: '난이도', values: DIFFS, get: () => s.difficulty, set: (v) => { host.seasonRace({ difficulty: v }); tell(); }, show: difficultyName }); tell();
  const e = page('jobs seasr', `${st.year} 시즌`, [H_OK, H_BACK], text, purse(host.career.credits, 'purse--top'), div('hubx', slabs, start, div('hubx__r', tyre.el, level.el)));
  scenery(e, c, next); teamVar(e, s.player.teamId);
  return { id: 'season', el: e, first: () => start, back: () => c.season(), start: () => start.click(), depth: 3, full: true };
}
/** which of a long list to show: the best three, and whoever is next to me */
const around = (n: number, me: number, near: number) => Array.from({ length: n }, (_, i) => i).filter((i) => i < 3 || Math.abs(i - Math.max(3 + near, Math.min(me, n - 1 - near))) <= near);
/** before the first race nobody has points: the cars in the order the paddock expects them */
function lineUp(st: Story, cars: string[]): HTMLElement {
  const mine = cars.indexOf(st.season.player.teamId), show = around(cars.length, mine, 1);
  return div('stand stand--cars', ...show.map((i, k) => { const t = teamById(cars[i]); return teamVar(div('stand__r' + (i === mine ? ' me' : '') + (k && show[k - 1] < i - 1 ? ' skip' : ''), span('stand__p', String(i + 1)), span('stand__bar'), teamLogo(t, undefined, 'stand__logo'), span('stand__c stand__c--t', t.name)), t.id); }));
}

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
