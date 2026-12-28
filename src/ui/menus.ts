import { stock } from '../game/career';
import { garagePage } from './garage';
import { missionsPage } from './missions';
import { MISSIONS } from '../data/missions';
import { keyName, layoutOf } from '../input/bindings';
/** Title, main menu, race set-up screens. */
import type { Compound, PlayerConfig, WeatherMode } from '../core/types';
import { formatTime } from '../core/math';
import { TEAMS, teamById } from '../data/teams';
import { defaultPlayer } from '../sim/setup';
import { CIRCUITS, YARD, circuitById } from '../track/circuits';
import type { Ctx } from './ctx';
import type { SeasonState, Stage, UIHost } from './contract';
import { div, el, lamps, raw, reducedMotion, setLamps, span, type Kid } from './dom';
import { ICON, PIC, helmet, type IconName } from './icons';
import { mapOf, mapSvg } from './maps';
import { crewRow } from './crew';
import { nudge, roll } from './motion';
import type { Focusable, Page } from './nav';
import { H_BACK, H_OK, brand, button, cap, choice, emblem, field, fit, goButton, hands, keycaps, meter, page, purse, teamLogo, teamVar, tile, tyreDot, type Row } from './parts';
import { LAPS } from './profile';
import { schoolPage } from './lessons';
import { PRESET, gearRow, modeRow, steerRow } from './settings';
import { LESSONS } from '../sim/school';
import { COMPOUND_LIST, WEATHER, WEATHER_MODES, difficultyName, gapText, rainOdds } from './text';

const DIFFS = [0, 1, 2, 3] as const;
const SPLIT = ['horizontal', 'vertical'] as const;

// ───────────────────────── title
export function titlePage(c: Ctx): Page {
  const quick = reducedMotion();
  const l = lamps(5, 'title__lamps');
  const e = div('scr title' + (quick ? ' title--quick' : ''),
    div('title__black'),
    div('title__lock', l, el('h1', 'title__name', 'FLASH ONE'), div('title__sub', 'Racing Series')),
    div('title__press', c.touchOnly
      ? span('title__touch', '노트북에서 열어 주세요')
      : span('title__key', 'PRESS ANY KEY')));
  const go = () => { c.host.uiSound('start'); if (c.profile.way) c.main(); else c.open(firstPage(c)); };
  e.addEventListener('click', go);
  let t: number[] = [];
  if (quick) setLamps(l, 5);
  else {
    // the start procedure is the opening titles: five on, all out, and we are away
    for (let i = 1; i <= 5; i++) t.push(window.setTimeout(() => { setLamps(l, i); }, 150 + i * 210));
    t.push(window.setTimeout(() => { setLamps(l, 0); e.classList.add('go'); }, 1650));
    t.push(window.setTimeout(() => { setLamps(l, 5); }, 2500));
  }
  const me = c.profile.players[0]; c.host.showCar(me.teamId, me.seat);
  c.host.stage('title');
  return {
    id: 'title', el: e, start: go, depth: 0,
    key: (k) => { if (k.repeat || ['Tab', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'CapsLock'].includes(k.code)) return false; go(); return true; },
    back: go, leave: () => t.forEach(clearTimeout),
  };
}

// ───────────────────────── first launch: how much of the car to take on. The pictures show what is yours, the caps which keys that takes
function firstPage(c: Ctx): Page {
  const WHEEL_KEYS: [string[], string] = [[keyName('left'), keyName('right')], 'L'], BRAKE_KEY: [string[], string] = [[keyName('down')], 'LT'], GEAR_KEYS: [string[], string][] = [[[keyName('gearDown')], 'LB'], [[keyName('gearUp')], 'RB']];
  const { host, profile: p } = c, me = p.players[0];
  const start = (i: number) => {
    // somebody who had already asked for a harder field keeps it
    const school = i === 3; host.updateSettings({ assists: { ...PRESET[Math.min(i, 1)].a, autoGear: i !== 2 }, difficulty: host.settings.difficulty > 1 ? host.settings.difficulty : 0 });
    p.way = true; p.done.race = 0; c.save(); host.uiSound('select'); if (school) c.open(schoolPage(c)); else c.main();
  };
  const tiles = [
    tile(PRESET[0].name, hands(PRESET[0].a), () => start(0), '', keycaps(WHEEL_KEYS)),
    tile(PRESET[1].name, hands(PRESET[1].a), () => start(1), '', keycaps(WHEEL_KEYS, BRAKE_KEY)),
    tile('수동 기어', hands({ ...PRESET[1].a, autoGear: false }), () => start(2), '', keycaps(WHEEL_KEYS, BRAKE_KEY, ...GEAR_KEYS)),
    tile('라이센스', raw(PIC.cone), () => start(3)),
  ];
  host.showCar(me.teamId, me.seat); host.stage('first');
  return { id: 'first', el: page('first', '주행 모드', [H_OK], div('tiles tiles--four', ...tiles)), first: () => tiles[1], depth: 0.5 };
}

// ───────────────────────── main menu: the car, and under it one tile per way to play
export function mainPage(c: Ctx): Page {
  const { host, profile: p } = c, s = host.season(), me = p.players[0], team = teamById(me.teamId), won = host.lessons();
  const tt = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry');
  const T = (at: Stage, name: string, pic: Kid, f: () => void, cls = '', live?: Kid) => {
    const e = tile(name, pic, () => { host.uiSound('select'); mem = name; f(); }, cls, live);
    e.addEventListener('focus', () => host.stage('main', { toward: at })); name === mem && (first = e); return e;
  };
  let first: HTMLElement | null = null;
  const gp = T('gp', '그랑프리', raw(mapSvg(p.circuit, { corners: false, drs: false, pad: 60 })), () => c.open(gpPage(c)), 'tile--gp poster--' + circuitById(p.circuit).theme);
  const tiles = div('tiles', gp,
    T('season', '시즌', raw(PIC.cup), () => c.season(), '', s && !s.done ? `${s.round + 1}/${s.rounds.length}` : null),
    T('timetrial', '타임 어택', raw(PIC.watch), () => c.open(timeTrialPage(c)), '', tt ? formatTime(tt.best) : null),
    T('school', '라이센스', raw(PIC.cone), () => c.open(schoolPage(c)), '', div('dots', ...LESSONS.map((l) => el('i', won[l.id]?.medal ?? '')))),
    T('school', '미션', raw(ICON.chequer), () => c.open(missionsPage(c)), '', `${Object.keys(host.career.missions).length}/${MISSIONS.length}`),
    T('garage','차고',raw(PIC.gun),()=>c.open(garagePage(c)),'',purse(host.career.credits)),
    T('duel', '2인 대결', div('vs', span('', 'P1'), span('', 'P2')), () => c.open(duelPage(c))),
    div('tiles__s',
      teamVar(T('team', '팀', teamLogo(team), () => c.open(teamPage(c, 0, () => c.main())), 'tile--s tile--team'), team.id),
      T('settings', '설정', raw(PIC.sliders), () => c.settings(() => c.main()), 'tile--s'),
      T('controls', '조작', raw(PIC.pad), () => c.controls(() => c.main()), 'tile--s'),
      T('controls', '도움말', raw(PIC.help), () => c.help(() => c.main()), 'tile--s')));
  host.showCar(me.teamId, me.seat);
  return { id: 'main', el: page('main', null, [H_OK], brand('main__brand'), tiles), first: () => first ?? gp, depth: 1 };
}
let mem = '그랑프리';

// ───────────────────────── the circuit: its outline hangs over the car in the garage, name and figures stand under it
export class Venue {
  readonly el: HTMLElement;
  private id = ''; private name = div('venue__name'); private ko = div('venue__ko'); /** where the measurements of a real place come from: their licences ask for it */ private src = el('a', 'venue__src', '지도 자료 © OpenStreetMap, SPW 외') as HTMLAnchorElement;
  private n = [0, 1, 2].map(() => document.createTextNode('')); private v = [0, 0, 0];
  constructor(private host: UIHost, private at: Stage, id: string) {
    const fact = (i: number, u: string) => span('fact', this.n[i], el('small', '', u));
    const fit_ = div('venue__fit', this.name), foot = div('venue__foot', this.ko, fact(0, 'km'), fact(1, '코너'), fact(2, 'km/h'), this.src);
    this.src.href = './credits.html'; this.src.target = '_blank'; this.src.tabIndex = -1;
    fit_.dataset.in = 'r'; foot.dataset.in = 'r';
    this.el = div('venue', fit_, foot); this.show(id, 0);
  }
  /** way: which side it was turned from */
  show(id: string, way = 1) {
    if (id === this.id) return; this.id = id;
    const d = circuitById(id), m = mapOf(id), v = [m.length / 1000, m.corners.length, m.vmax];
    this.el.className = 'venue poster--' + d.theme; this.name.textContent = d.name; this.ko.textContent = d.nameKo; this.src.hidden = !d.survey;
    v.forEach((x, i) => roll(this.n[i], x, (q) => (i ? String(Math.round(q)) : q.toFixed(3)), { from: this.v[i], ms: 520, delay: way ? 0 : 200 })); this.v = v;
    if (way) { nudge(this.name, way * 6); nudge(this.ko, way * 3); }
    this.host.stage(this.at, { circuit: id }); fit(this.name, 6.4);
  }
}
/** rows under each other; one sync brings all of them up to date */
export function optionList(rows: Row[]): { el: HTMLElement; sync(): void } { return { el: div('opts', ...rows.map((r) => r.el)), sync: () => rows.forEach((r) => r.sync()) }; }
export const pic = (i: string, ...t: Kid[]) => span('picv', raw(i), ...t);
const SKY: Record<WeatherMode, IconName> = { dry: 'sun', dynamic: 'drizzle', rain: 'rain', storm: 'storm' };
export const skyValue = (v: WeatherMode) => pic(ICON[SKY[v]], WEATHER[v]);
export const circuitRow = (c: Ctx, get: () => string, set: (v: string, way: -1 | 1) => void, yard = false): Row => choice(c.host, { label: yard ? '장소' : '서킷', values: (yard ? [YARD, ...CIRCUITS] : CIRCUITS).map((q) => q.id), wrap: true, get, set, show: (v) => circuitById(v).nameKo });
const lapRow = (c: Ctx, get: () => number, set: (v: number) => void): Row => choice(c.host, { label: '랩', values: LAPS, get, set, show: String });
const skyRow = (c: Ctx, get: () => WeatherMode, set: (v: WeatherMode) => void): Row => choice(c.host, { label: '날씨', values: WEATHER_MODES, get, set, show: skyValue, aria: (v) => WEATHER[v] });
/** alone on the road there are two kinds of day */
export const skyRow2 = (c: Ctx, wet: () => boolean, set: (v: boolean) => void): Row => choice(c.host, { label: '날씨', values: [false, true], get: wet, set, show: (v) => skyValue(v ? 'rain' : 'dry'), aria: (v) => WEATHER[v ? 'rain' : 'dry'] });
const levelRow = (c: Ctx, again: () => void): Row => choice(c.host, { label: '난이도', values: DIFFS, get: () => c.host.settings.difficulty, set: (v) => { c.host.updateSettings({ difficulty: v }); again(); }, show: difficultyName });
const teamRow = (c: Ctx, slot: 0 | 1, back: () => void): Row => {
  const p = c.profile.players[slot], v = span('opt__v'), e: Focusable = div('opt opt--team f', span('opt__k', '팀'), v);
  e.tabIndex = 0; e.setAttribute('role', 'button');
  const sync = () => { const t = teamById(p.teamId); teamVar(e, t.id); v.replaceChildren(teamLogo(t, undefined, 'opt__logo'), span('opt__team', t.name), span('opt__code', p.code || '---')); };
  e.addEventListener('click', () => { c.host.uiSound('select'); c.open(teamPage(c, slot, back)); });
  sync(); return { el: e, sync };
};

// ───────────────────────── grand prix
export function gpPage(c: Ctx): Page {
  const { host, profile: p } = c, me = p.players[0], venue = new Venue(host, 'gp', p.circuit);
  const again = () => { c.save(); list.sync(); };
  const start = goButton('레이스 시작', () => {
    host.uiSound('start');
    host.startRace({ mode: 'gp', circuitId: p.circuit, laps: p.laps, difficulty: host.settings.difficulty, weather: p.weather, grid: p.grid, cars: 20, players: [player(c, 0)] });
  });
  const list = optionList([
    circuitRow(c, () => p.circuit, (v, way) => { p.circuit = v; venue.show(v, way); again(); }),
    lapRow(c, () => p.laps, (v) => { p.laps = v; again(); }),
    skyRow(c, () => p.weather, (v) => { p.weather = v; again(); }),
    levelRow(c, again),
    choice(host, { label: '그리드', values: [0, 1, 5, 10, 15, 20], get: () => p.grid, set: (v) => { p.grid = v; again(); }, show: (v) => (v === 0 ? '랜덤' : v === 1 ? '폴 포지션' : `${v}위`) }),
    tyreRow(c, me, again), modeRow(c, again), gearRow(c, again), steerRow(c, again),
  ]);
  host.showCar(me.teamId, me.seat);
  const e = page('setup setup--gp', '그랑프리', [H_OK, H_BACK], div('setup__l', list.el, start), venue.el);
  return { id: 'gp', el: e, pane: [33.5, 0], depth: 2, first: () => start, back: () => c.main(), start: () => start.click() };
}
export const player = (c: Ctx, slot: 0 | 1): PlayerConfig => {
  const q = c.profile.players[slot];
  return { ...q, name: q.name || (slot ? '플레이어 2' : '플레이어'), code: (q.code || (slot ? 'PL2' : 'YOU')).padEnd(3, 'X'), assists: { ...c.host.settings.assists } };
};
/** in a duel an unnamed driver is simply P1 or P2, on both halves and in the result */
const duelTag = (q: PlayerConfig, slot: 0 | 1, k: 'name' | 'code') => (!q[k] || q[k] === defaultPlayer(slot)[k] ? `P${slot + 1}` : q[k]);
const duelist = (c: Ctx, slot: 0 | 1): PlayerConfig => { const q = c.profile.players[slot]; return { ...player(c, slot), name: duelTag(q, slot, 'name'), code: duelTag(q, slot, 'code') }; };
function tyreRow(c: Ctx, me: { compound: Compound }, again: () => void): Row {
  return choice(c.host, { label: '타이어', values: COMPOUND_LIST, get: () => me.compound, set: (v: Compound) => { me.compound = v; again(); }, show: (v) => span('tyrev', tyreDot(v), { S: '소프트', M: '미디엄', H: '하드', I: '인터', W: '웨트' }[v]), aria: (v) => v, marks: false });
}

/** starting tyre for the next season round. Every round has its own weather, so rain tyres never carry over from the last one */
export function seasonTyre(c: Ctx, round: number): { el: HTMLElement; get(): Compound } {
  const t = c.profile.seasonTyre;
  if (t.round !== round) { t.round = round; if (t.c === 'I' || t.c === 'W') t.c = 'M'; c.save(); }
  const me = { get compound() { return t.c; }, set compound(v: Compound) { t.c = v; } };
  return { el: div('hub__tyre', tyreRow(c, me, () => c.save()).el), get: () => t.c };
}

// ───────────────────────── team & seat
export function teamPage(c: Ctx, slot: 0 | 1, back: () => void, title = '팀'): Page {
  const { host, profile } = c, p = profile.players[slot];
  const facts = div('tfacts'), seats = div('seats');
  const rows = TEAMS.map((t) => {
    const r = teamVar(div('trow f', span('trow__bar'), teamLogo(t, undefined, 'trow__logo'), span('trow__n', t.name), span('trow__lamp')), t.id) as Focusable;
    r.tabIndex = 0; r.setAttribute('role', 'radio'); r.setAttribute('aria-label', t.nameKo);
    r.addEventListener('focus', () => pick(t.id));
    r.addEventListener('click', () => { pick(t.id); host.uiSound('select'); (seats.children[p.seat] as HTMLElement).focus(); });
    r.go = { right: () => seats.children[p.seat] as HTMLElement };
    return r;
  });
  const sync = () => {
    const t = teamById(p.teamId); teamVar(e, t.id);
    rows.forEach((r, i) => { r.classList.toggle('sel', TEAMS[i].id === t.id); r.setAttribute('aria-checked', String(TEAMS[i].id === t.id)); });
    facts.replaceChildren(teamLogo(t, undefined, 'tfacts__logo'), div('tfacts__name', t.name), div('', meter('엔진', (t.power - 0.97) / 0.05), meter('공력', (t.aero - 0.97) / 0.05)));
    t.drivers.forEach((d, i) => {
      const s = seats.children[i] as Focusable;
      s.replaceChildren(span('seat__no', String(d.number)), div('seat__t', div('seat__code', d.code), div('seat__name', d.nameKo)), raw(helmet(...d.helmet), 'seat__hat'), span('seat__lamp')); s.setAttribute('aria-label', d.nameKo);
      s.classList.toggle('sel', p.seat === i); s.setAttribute('aria-checked', String(p.seat === i));
    });
  };
  const pick = (id: string) => { if (id === p.teamId) return; p.teamId = id; host.showCar(id, p.seat); sync(); c.save(); };
  for (const i of [0, 1] as const) {
    const s: Focusable = div('seat f'); s.tabIndex = 0; s.setAttribute('role', 'radio');
    const take = () => { if (p.seat !== i) { p.seat = i; host.showCar(p.teamId, i); sync(); c.save(); } };
    s.addEventListener('focus', take);
    s.addEventListener('click', () => { take(); host.uiSound('select'); done.focus(); });
    s.go = i === 0 ? { left: () => rows[TEAMS.findIndex((t) => t.id === p.teamId)], up: () => rows[TEAMS.findIndex((t) => t.id === p.teamId)] } : { up: () => rows[TEAMS.findIndex((t) => t.id === p.teamId)] };
    seats.append(s);
  }
  const name = field(host, { label: '이름', max: 10, get: () => p.name, set: (v) => { p.name = v; c.save(); }, placeholder: '이름' });
  const code = field(host, { label: '코드', max: 3, get: () => p.code, set: (v) => { p.code = v; c.save(); }, placeholder: 'ABC', code: true });
  const done = button('결정', () => { host.uiSound('select'); back(); }, 'btn--main');
  const e = page('team', title, [H_OK, H_BACK], div('team__list', ...rows), facts,
    div('team__foot', seats, div('team__me', div('team__flds', name.el, code.el), done)));
  facts.dataset.in = 'd'; sync(); host.showCar(p.teamId, p.seat); host.stage('team');
  return { id: 'team', el: e, pane: [25.6, 0], depth: 3, first: () => rows[TEAMS.findIndex((t) => t.id === p.teamId)], back, start: () => done.click() };
}

// ───────────────────────── time trial
export function timeTrialPage(c: Ctx): Page {
  const { host, profile: p } = c, me = p.players[0], venue = new Venue(host, 'timetrial', p.ttCircuit);
  const medals = div('medals');
  const fill = () => {
    const r = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry'), m = host.medalTimes(p.ttCircuit);
    const line = (cls: string, t: string, on: boolean, x: Kid = null) => div(`medal medal--${cls}${on ? ' on' : ''}`, span('medal__lamp'), span('medal__t', t), x);
    const next = r ? ([2, 1, 0] as const).find((i) => r.best > m[i]) : 2;
    medals.replaceChildren(
      line('me', r ? formatTime(r.best) : '-:--.---', false),
      ...(['gold', 'silver', 'bronze'] as const).map((k, i) => line(k, formatTime(m[i]), !!r && r.best <= m[i], r && next === i ? span('medal__need', gapText(r.best - m[i])) : null)));
  };
  const again = () => { c.save(); fill(); list.sync(); };
  const start = goButton('스타트', () => {
    host.uiSound('start');
    host.startRace({ mode: 'timetrial', circuitId: p.ttCircuit, laps: 99, difficulty: host.settings.difficulty, weather: p.ttWet ? 'rain' : 'dry', grid: 1, cars: 1, players: [{ ...player(c, 0), compound: p.ttWet ? 'I' : 'S' }] });
  });
  const list = optionList([
    circuitRow(c, () => p.ttCircuit, (v, way) => { p.ttCircuit = v; venue.show(v, way); again(); }),
    skyRow2(c, () => p.ttWet, (v) => { p.ttWet = v; again(); }), modeRow(c, again), gearRow(c, again), steerRow(c, again),
  ]);
  fill(); host.showCar(me.teamId, me.seat);
  const e = page('setup setup--tt', '타임 어택', [H_OK, H_BACK], div('setup__l', list.el, medals, start), venue.el);
  return { id: 'timetrial', el: e, pane: [33.5, 0], depth: 2, first: () => start, back: () => c.main(), start: () => start.click() };
}

// ───────────────────────── duel
function duelKeys(): [string, [string,string][]][] {
  return [0,1].map(slot => {
    const l=layoutOf(true,slot);
    return ['P'+(slot+1), [[keyName('up',l),'가속'],[keyName('down',l),'브레이크'],[keyName('left',l)+' '+keyName('right',l),'조향'],[keyName('boost',l),'배터리'],[keyName('pit',l),'피트'],[keyName('nextTyre',l),'타이어']]];
  });
}
export const DUEL_KEYS = duelKeys();
export function duelPage(c: Ctx, focus = -1): Page {
  const { host, profile: p } = c, d = p.duel;
  const map = div('duel__map');
  const drawMap = () => { map.className = 'duel__map poster--' + circuitById(d.circuit).theme; map.replaceChildren(raw(mapSvg(d.circuit, { corners: false, drs: false, pad: 60 }), 'duel__svg'), div('duel__cname', circuitById(d.circuit).name)); };
  const teamRows: Row[] = [];
  const side = (slot: 0 | 1) => {
    const q = p.players[slot], head = div('dside__head');
    const paint = () => { const t = teamById(q.teamId); teamVar(e, t.id); head.replaceChildren(span('dside__p', slot ? 'P2' : 'P1'), teamLogo(t, undefined, 'dside__logo'), span('dside__team', t.name)); };
    const e: HTMLElement = div('dside dside--' + (slot + 1), head);
    const tr = choice(host, { label: '팀', values: TEAMS.map((t) => t.id), wrap: true, marks: false, get: () => q.teamId, set: (v) => { q.teamId = v; paint(); host.showCar(v,q.seat,slot?host.career.second:host.career.look); c.save(); }, show: (v) => teamById(v).nameKo });
    const tyre = choice(host, { label: '타이어', values: COMPOUND_LIST, get: () => q.compound, set: (v: Compound) => { q.compound = v; c.save(); }, show: (v) => span('tyrev', tyreDot(v), { S: '소프트', M: '미디엄', H: '하드', I: '인터', W: '웨트' }[v]), marks: false });
    teamRows.push(tr);
    const name = field(host, { label: '이름', max: 10, get: () => duelTag(q, slot, 'name'), set: (v) => { q.name = v; c.save(); }, placeholder: '이름' });
    const code = field(host, { label: '코드', max: 3, get: () => duelTag(q, slot, 'code'), set: (v) => { q.code = v; c.save(); }, placeholder: 'ABC', code: true });
    e.append(div('opts', tr.el, tyre.el), div('dside__flds', name.el, code.el), div('dkeys', ...duelKeys()[slot][1].map(([k, t]) => div('dkeys__r', span('dkeys__k', ...k.split(' ').map((x) => cap(x, x.length > 2))), span('', t)))));
    // the garage has one stand: whoever is choosing has their car on it
    e.addEventListener('focusin', () => { host.showCar(q.teamId,q.seat,slot?host.career.second:host.career.look); host.stage(slot ? 'duel2' : 'duel1'); });
    paint(); return e;
  };
  const again = () => { c.save(); list.sync(); };
  const start = goButton('대결 시작', () => {
    host.uiSound('start');
    host.startRace({ mode: 'duel', circuitId: d.circuit, laps: d.laps, difficulty: host.settings.difficulty, weather: d.weather, grid: d.ai ? Math.max(1, Math.round(d.ai / 2)) : 1, cars: d.ai + 2, players: [duelist(c, 0), duelist(c, 1)] });
  });
  const list = optionList([
    circuitRow(c, () => d.circuit, (v, way) => { d.circuit = v; drawMap(); nudge(map, way * 3); again(); }),
    lapRow(c, () => d.laps, (v) => { d.laps = v; again(); }),
    skyRow(c, () => d.weather, (v) => { d.weather = v; again(); }),
    choice(host, { label: 'AI', values: [0, 4, 8, 12, 18], get: () => d.ai, set: (v) => { d.ai = v; again(); }, show: (v) => (v ? `${v}대` : '없음') }),
    levelRow(c, again),
    choice(host, { label: '화면', values: SPLIT, get: () => host.settings.splitDir, set: (v) => { host.updateSettings({ splitDir: v }); again(); }, show: (v) => (v === 'horizontal' ? '위아래' : '좌우') }),
  ]);
  drawMap(); host.showCar(p.players[0].teamId, p.players[0].seat); host.stage('duel');
  const l = side(0), r = side(1), top = (q: HTMLElement) => q.querySelector<HTMLElement>('.opt');
  (start as Focusable).go = { left: () => top(l), right: () => top(r) };
  for (const q of [l, r]) q.querySelectorAll<Focusable>('.fld__i').forEach((i) => { i.go = { down: () => start }; });
  const mid = div('duel__mid', map, list.el, start); map.dataset.in = 'd'; mid.addEventListener('focusin', () => host.stage('duel'));
  const e = page('duel', '2인 대결', [H_OK, H_BACK], l, mid, r);
  void focus;
  return { id: 'duel', el: e, pane: [28, 28], depth: 2, first: () => start, back: () => c.main(), start: () => start.click() };
}

// ───────────────────────── season
export function seasonPage(c: Ctx): Page {
  const s = c.host.season();
  return s ? (s.done ? championPage(c, s) : hubPage(c, s)) : newSeasonPage(c);
}
function newSeasonPage(c: Ctx, focusTeam = false): Page {
  const { host, profile: p } = c;
  const again = () => { c.save(); list.sync(); };
  const team = teamRow(c, 0, () => c.open(newSeasonPage(c, true)));
  const start = goButton('시즌 개막', () => { host.uiSound('start'); host.newStory(player(c, 0), host.settings.difficulty); c.season(); });
  const list = optionList([team, levelRow(c, again), lapRow(c, () => p.seasonLaps, (v) => { p.seasonLaps = v; again(); }), modeRow(c, again), gearRow(c, again), steerRow(c, again)]);
  host.showCar(p.players[0].teamId, p.players[0].seat); host.stage('season');
  const tour = div('tour', ...CIRCUITS.map((q) => div('tour__c poster--' + q.theme, raw(mapSvg(q.id, { corners: false, drs: false, pad: 40 }), 'tour__m'), span('tour__n', q.nameKo)))); for (const q of tour.children) (q as HTMLElement).dataset.in = 'u';
  const e = page('setup setup--new', '새 시즌', [H_OK, H_BACK], div('setup__l', list.el, start), tour);
  return { id: 'season', el: e, pane: [33.5, 0], depth: 2, first: () => (focusTeam ? team.el : start), back: () => c.main(), start: () => start.click() };
}
export function standingsTable(s: SeasonState, kind: 'drivers' | 'teams', limit = 20): HTMLElement {
  const t = div('stand');
  if (kind === 'drivers') [...s.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, limit).forEach((d, i) => t.append(teamVar(div('stand__r' + (d.id.startsWith('player') ? ' me' : ''), span('stand__p', String(i + 1)), span('stand__bar'), span('stand__c', d.code), span('stand__n', d.name), span('stand__w', d.wins ? `${d.wins}승` : ''), span('stand__v', String(d.points))), d.teamId)));
  else [...s.teams].sort((a, b) => b.points - a.points).forEach((d, i) => { const q = teamById(d.teamId); t.append(teamVar(div('stand__r' + (d.teamId === s.player.teamId ? ' me' : ''), span('stand__p', String(i + 1)), span('stand__bar'), teamLogo(q, undefined, 'stand__logo'), span('stand__c stand__c--t', q.name), span('stand__v', String(d.points))), d.teamId)); });
  return t;
}
function hubPage(c: Ctx, s: SeasonState): Page {
  const { host } = c, next = s.rounds[s.round], d = circuitById(next);
  const tyre = seasonTyre(c, s.round);
  const start = goButton('다음 레이스', () => { host.uiSound('start'); host.nextSeasonRace(tyre.get()); });
  const cal = div('cal', ...s.rounds.map((id, i) => {
    const q = circuitById(id), r = s.results[i], pos = r ? r.order.findIndex((o) => o.startsWith('player')) + 1 : 0;
    const drv = r ? s.drivers.find((x) => x.id === r.order[0]) : null;
    const row = div(`cal__r poster--${q.theme}` + (i === s.round ? ' now' : i < s.round ? ' past' : ''), raw(mapSvg(id, { corners: false, drs: false, pad: 40 }), 'cal__map'),
      div('cal__t', span('cal__n', q.nameKo), r ? span('cal__s', raw(PIC.cup), drv?.code ?? '-') : i === s.round ? span('cal__s', raw(ICON.drizzle), rainOdds(q.rainChance)) : null), span('cal__p', r ? `P${pos || '-'}` : ''));
    return row;
  }));
  cal.style.setProperty('--n', String(s.rounds.length));
  let armed = false;
  const reset = button('새 시즌', () => { if (!armed) { armed = true; reset.querySelector('.btn__t')!.textContent = '정말 새로?'; host.uiSound('error'); return; } host.uiSound('select'); c.open(newSeasonPage(c)); }, 'btn--sub');
  reset.addEventListener('blur', () => { armed = false; reset.querySelector('.btn__t')!.textContent = '새 시즌'; });
  const done = lamps(s.rounds.length, 'hub__lamps'); setLamps(done, s.round);
  host.showCar(s.player.teamId, s.player.seat); host.stage('hub');
  const e = page('hub', null, [H_OK, H_BACK],
    div('hub__l', div('hub__head', el('h1', 'scr__title', '시즌'), done, span('hub__rd', `${s.round + 1}/${s.rounds.length}`)), cal, tyre.el, start, reset),
    div('hub__m', el('h2', 'hub__h', '드라이버'), standingsTable(s, 'drivers')),
    div('hub__r', el('h2', 'hub__h', '팀'), standingsTable(s, 'teams'), crewRow(host)));
  void d;
  return { id: 'season', el: e, pane: [104, 0, 0.8], depth: 2, first: () => start, back: () => c.main(), start: () => start.click() };
}
function championPage(c: Ctx, s: SeasonState): Page {
  const { host } = c, sorted = [...s.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins), w = sorted[0], t = teamById(w.teamId);
  const mine = sorted.findIndex((d) => d.id.startsWith('player')) + 1;
  const again = goButton('다음 시즌', () => { host.uiSound('select'); host.closeYear(); const o = host.story()?.offers[0]; if (o) host.sign(o); c.season(); });
  const human = w.id.startsWith('player');
  host.showCar(w.teamId, human ? s.player.seat : t.drivers[1].id === w.id ? 1 : 0, human ? host.career.look : stock()); host.stage('champion');
  const e = teamVar(page('champ', null, [H_OK, H_BACK],
    div('champ__l', emblem('champ__em'), el('h1', 'champ__h', '챔피언'), div('champ__name', mine === 1 ? s.player.name : w.name), div('champ__sub', span('', t.name), span('', `${w.points}점`), span('', `${w.wins}승`)),
      mine !== 1 ? div('champ__me', `P${mine}`) : null, again), div('hub__m', el('h2', 'hub__h', '최종 순위'), standingsTable(s, 'drivers'))), w.teamId);
  return { id: 'season', el: e, pane: [0, 28.5], depth: 2, first: () => again, back: () => c.main(), start: () => again.click() };
}
