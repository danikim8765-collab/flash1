/** Title, main menu, race set-up screens. */
import type { Compound, PlayerConfig, WeatherMode } from '../core/types';
import { formatTime } from '../core/math';
import { TEAMS, teamById } from '../data/teams';
import { defaultPlayer } from '../sim/setup';
import { CIRCUITS, circuitById } from '../track/circuits';
import type { Ctx } from './ctx';
import type { SeasonState, Stage, UIHost } from './contract';
import { div, el, lamps, raw, reducedMotion, setLamps, span, type Kid } from './dom';
import { climb, mapOf, mapSvg } from './maps';
import { nudge, roll } from './motion';
import type { Focusable, Page } from './nav';
import { H_ADJ, H_ALL, H_BACK, H_MOVE, H_OK, brand, button, cap, choice, emblem, field, fit, goButton, hints, meter, page, teamLogo, teamVar, toggle, tyreDot, type Row } from './parts';
import { LAPS } from './profile';
import { gearNote, medalCount, schoolPage } from './lessons';
import { PRESET, gearRow, steerRow, STEER, presetAssists, presetOf } from './settings';
import { LESSONS } from '../sim/school';
import { COMPOUND_LIST, COMPOUND_NOTE, DIFFICULTY, MEDAL_NAME, WEATHER, WEATHER_MODES, difficultyName, gapText, rainOdds } from './text';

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
      ? span('title__touch', '이 게임은 키보드나 게임패드로 달려요. 노트북에서 열어 주세요.')
      : span('title__key', '아무 키나 누르면 시작')));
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
  c.host.stage('title');
  return {
    id: 'title', el: e, start: go, depth: 0,
    key: (k) => { if (k.repeat || ['Tab', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'CapsLock'].includes(k.code)) return false; go(); return true; },
    back: go, leave: () => t.forEach(clearTimeout),
  };
}

// ───────────────────────── first launch: one question, so nobody meets the first corner unprepared
function firstPage(c: Ctx): Page {
  const { host, profile: p } = c, me = p.players[0];
  const opts: [string, string, string][] = [
    ['편하게', '방향만 잡으면 된다. 가속과 브레이크는 차가 알아서 한다.', ''],
    ['브레이크만', '가속은 차가 알아서 한다. 코너 앞에서 브레이크를 밟는다.', '추천'],
    ['수동 기어', '브레이크와 변속을 직접. E로 올리고 Q로 내린다.', ''],
    ['스쿨부터', '짧은 레슨으로 브레이크와 코너부터 익힌다.', ''],
  ];
  const rows = opts.map(([k, n, tag], i) => {
    const r = div('ask1 f', div('ask1__h', span('ask1__k', k), tag ? span('ask1__tag', tag) : null), span('ask1__n', n), lamps(5, 'btn__l'));
    r.tabIndex = 0; r.setAttribute('role', 'button'); r.setAttribute('aria-label', `${k}. ${n}`);
    r.addEventListener('click', () => {
      // somebody who had already asked for a harder field keeps it
      const school = i === 3; host.updateSettings({ assists: { ...PRESET[Math.min(i, 1)].a, autoGear: i !== 2 }, difficulty: host.settings.difficulty > 1 ? host.settings.difficulty : 0 });
      p.way = true; p.done.race = 0; c.save(); host.uiSound('select'); if (school) c.open(schoolPage(c)); else c.main();
    });
    return r;
  });
  const ask = el('h1', 'first__q', '어떻게 달릴까?'), later = el('p', 'first__n', '언제든 설정에서 바꿀 수 있다. 마우스로 핸들을 돌릴 수도 있다.'); ask.dataset.in = later.dataset.in = 's';
  const e = page('first', null, [H_MOVE, H_OK], brand('main__brand'), div('first__l', ask, ...rows, later));
  host.showCar(me.teamId, me.seat); host.stage('first');
  return { id: 'first', el: e, first: () => rows[1], pane: [34, 0], depth: 0.5 };
}

// ───────────────────────── main menu: a timing tower with live values in the gap column
export function mainPage(c: Ctx): Page {
  const { host, profile: p } = c, s = host.season(), me = p.players[0], team = teamById(me.teamId);
  const tt = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry');
  const got = medalCount(host.lessons());
  const quality = { auto: '자동', low: '낮음', medium: '중간', high: '높음', ultra: '최고' }[host.settings.quality];
  const go: Stage[] = ['gp', 'season', 'timetrial', 'school', 'duel', 'settings', 'controls'];
  const rows: [string, string, string, () => void][] = [
    ['그랑프리', `${circuitById(p.circuit).nameKo}, ${p.laps}랩`, '스무 대가 한꺼번에 출발하는 단판 레이스', () => c.open(gpPage(c))],
    ['시즌', s && !s.done ? `${s.round + 1} / ${s.rounds.length} 라운드` : '새로 시작', '모든 서킷을 돌며 포인트를 쌓아 챔피언에 도전', () => c.season()],
    ['타임 어택', tt ? (p.ttWet ? '젖은 노면 ' : '') + formatTime(tt.best) : '기록 없음', '혼자 달리는 한 바퀴. 내 고스트가 상대', () => c.open(timeTrialPage(c))],
    ['드라이빙 스쿨', got ? `메달 ${got} / ${LESSONS.length}` : '처음이라면 여기부터', '30초짜리 레슨 일곱 개와, 되감을 수 있는 자유 연습', () => c.open(schoolPage(c))],
    ['2인 대결', '화면 분할', '노트북 하나로 친구와 나란히 달린다', () => c.open(duelPage(c))],
    ['설정', `화질 ${quality}`, '화질, 조작 보조, 소리, HUD', () => c.settings(() => c.main())],
    ['조작법', '', '키보드와 게임패드 배치', () => c.controls(() => c.main())],
  ];
  const note = div('main__note'); note.dataset.in = 's';
  const list = div('main__list', ...rows.map(([k, v, n, f], i) => {
    const r = div('mrow f', span('mrow__s'), span('mrow__lamp'), span('mrow__k', k), span('mrow__v', v));
    r.tabIndex = 0; r.setAttribute('role', 'button'); r.setAttribute('aria-label', `${k}. ${n}`);
    r.addEventListener('focus', () => { if (note.textContent !== n) { const was = note.textContent; note.textContent = n; if (was) nudge(note, 1.2); } host.stage('main', { toward: go[i] }); });
    r.addEventListener('click', () => { host.uiSound('select'); mem = rows.findIndex((q) => q[0] === k); f(); });
    return r;
  }));
  const d = team.drivers[me.seat];
  const badge = teamVar(div('badge', teamLogo(team, undefined, 'badge__logo'), div('badge__t', div('badge__name', team.name), div('badge__sub', `${me.name}, ${d.nameKo} 대신 출전`))), team.id);
  badge.dataset.in = 'r';
  const e = page('main', null, [H_MOVE, H_OK], brand('main__brand'), list, note, badge);
  host.showCar(me.teamId, me.seat);
  return { id: 'main', el: e, first: () => list.children[mem] as HTMLElement, depth: 1 };
}
let mem = 0;

// ───────────────────────── the circuit: its outline hangs over the car in the garage, name and figures stand under it
export class Venue {
  readonly el: HTMLElement;
  private id = ''; private name = div('venue__name'); private line = div('venue__line'); private blurb = el('p', 'venue__blurb');
  private n = ['길이', '코너', '고저차', '최대 감속', ''].map(() => document.createTextNode('')); private v = [0, 0, 0, 0, 0];
  constructor(private host: UIHost, private at: Stage, id: string) {
    const fact = (k: string, u: string, ...kids: Kid[]) => div('fact', span('fact__k', k), span('fact__v', ...kids, el('small', '', u)));
    const fit_ = div('venue__fit', this.name), facts = div('venue__facts', fact('길이', 'km', this.n[0]), fact('코너', '개', this.n[1]), fact('고저차', 'm', this.n[2]), fact('최대 감속', 'km/h', this.n[3], ' → ', this.n[4]));
    fit_.dataset.in = 'r'; this.line.dataset.in = 'r'; this.blurb.dataset.in = 'r'; facts.dataset.in = 'r';
    this.el = div('venue', fit_, this.line, this.blurb, facts); this.show(id, 0);
  }
  /** way: which side it was turned from */
  show(id: string, way = 1) {
    if (id === this.id) return; this.id = id;
    const d = circuitById(id), m = mapOf(id), v = [m.length / 1000, m.corners.length, climb(id), m.stop[1], m.stop[2]];
    this.el.className = 'venue poster--' + d.theme; this.name.textContent = d.name; this.blurb.textContent = d.blurb;
    this.line.replaceChildren(el('strong', '', d.nameKo), ...d.place.split(' · ').map((t) => span('', t)));
    v.forEach((x, i) => roll(this.n[i], x, (q) => (i ? String(Math.round(q)) : q.toFixed(3)), { from: this.v[i], ms: 520, delay: way ? 0 : 200 })); this.v = v;
    if (way) { nudge(this.name, way * 6); nudge(this.line, way * 3); nudge(this.blurb, way * 2); }
    this.host.stage(this.at, { circuit: id }); fit(this.name, 6.4);
  }
}
/** option list with a one-line explanation of whatever is focused */
export function optionList(rows: (Row | HTMLElement)[], notes: Map<HTMLElement, () => string>): { el: HTMLElement; sync(): void; note: HTMLElement } {
  const note = el('p', 'note'); note.setAttribute('aria-live', 'polite');
  const list = div('opts', ...rows.map((r) => (r instanceof HTMLElement ? r : r.el)));
  const show = () => { const f = notes.get(document.activeElement as HTMLElement); note.textContent = f ? f() : ''; };
  list.addEventListener('focusin', show); list.addEventListener('click', () => queueMicrotask(show));
  return { el: list, note, sync: () => { for (const r of rows) if (!(r instanceof HTMLElement)) r.sync(); show(); } };
}
/** wraps a row so that every change also refreshes notes and poster */
const minutes = (id: string, laps: number) => Math.max(1, Math.round((mapOf(id).ref * 1.1 * laps) / 60));
const teamRow = (c: Ctx, slot: 0 | 1, back: () => void): Row => {
  const p = c.profile.players[slot], v = span('opt__v'), e: Focusable = div('opt opt--team f', span('opt__k', '팀과 드라이버'), v);
  e.tabIndex = 0; e.setAttribute('role', 'button');
  const sync = () => { const t = teamById(p.teamId); teamVar(e, t.id); v.replaceChildren(teamLogo(t, undefined, 'opt__logo'), span('opt__team', t.name), span('opt__code', p.code || '---')); };
  e.addEventListener('click', () => { c.host.uiSound('select'); c.open(teamPage(c, slot, back)); });
  sync(); return { el: e, sync };
};

// ───────────────────────── grand prix
export function gpPage(c: Ctx, focusTeam = false): Page {
  const { host, profile: p } = c, me = p.players[0], venue = new Venue(host, 'gp', p.circuit), notes = new Map<HTMLElement, () => string>();
  const again = () => { c.save(); list.sync(); };
  const N = (r: Row, f: () => string) => { notes.set(r.el, f); return r; };
  const team = teamRow(c, 0, () => c.open(gpPage(c, true)));
  const start = goButton('레이스 시작', () => {
    host.uiSound('start');
    host.startRace({ mode: 'gp', circuitId: p.circuit, laps: p.laps, difficulty: host.settings.difficulty, weather: p.weather, grid: p.grid, cars: 20, players: [player(c, 0)] });
  });
  const list = optionList([
    N(choice(host, { label: '서킷', values: CIRCUITS.map((q) => q.id), wrap: true, get: () => p.circuit, set: (v, way) => { p.circuit = v; venue.show(v, way); again(); }, show: (v) => circuitById(v).nameKo }), () => circuitById(p.circuit).character.split(' · ').join(', ') + '에서 차이가 난다.'),
    N(choice(host, { label: '랩', values: LAPS, get: () => p.laps, set: (v) => { p.laps = v; again(); }, show: (v) => `${v}랩` }), () => `약 ${minutes(p.circuit, p.laps)}분. 랩이 적으면 타이어도 그만큼 빨리 닳는다. 짧은 레이스에도 피트 고민은 있다.`),
    N(choice(host, { label: '난이도', values: DIFFS, get: () => host.settings.difficulty, set: (v) => { host.updateSettings({ difficulty: v }); again(); }, show: (v) => difficultyName(v) }), () => DIFFICULTY[host.settings.difficulty].note),
    N(choice(host, { label: '조작 보조', values: presetOf(host.settings.assists) < 0 ? [0, 1, 2, 3, -1] : [0, 1, 2, 3], get: () => presetOf(host.settings.assists), set: (v) => { if (v >= 0) host.updateSettings({ assists: presetAssists(v, host.settings.assists) }); again(); }, show: (v) => (v < 0 ? '직접 설정' : PRESET[v].name) }), () => PRESET[presetOf(host.settings.assists)]?.note ?? '설정에서 하나씩 맞춘 상태.'),
    N(gearRow(c, again), () => gearNote(c)),
    N(steerRow(c, again), () => STEER[host.settings.steerBy][1]),
    N(choice(host, { label: '날씨', values: WEATHER_MODES, get: () => p.weather, set: (v: WeatherMode) => { p.weather = v; again(); }, show: (v) => WEATHER[v].name }), () => WEATHER[p.weather].note),
    N(choice(host, { label: '출발 순위', values: [0, 1, 5, 10, 15, 20], get: () => p.grid, set: (v) => { p.grid = v; again(); }, show: (v) => (v === 0 ? '중위권 무작위' : v === 1 ? '폴 포지션' : v === 20 ? '맨 뒤' : `${v}번째`) }), () => (p.grid === 1 ? '앞에 아무도 없다. 1번 코너까지 지키는 게 일이다.' : p.grid === 20 ? '스무 번째에서 시작한다. 추월할 차가 열아홉 대.' : '앞뒤로 차가 꽉 찬 자리에서 출발한다.')),
    N(tyreRow(c, me, again), () => `${COMPOUND_NOTE[me.compound]}. 레이스 중에는 숫자 키로 다음 타이어를 고른다.`),
    N(team, () => { const t = teamById(me.teamId); return `${t.nameKo}, “${t.motto}”`; }),
  ], notes);
  host.showCar(me.teamId, me.seat);
  const e = page('setup setup--gp', '그랑프리', [H_MOVE, H_ADJ, H_OK, H_BACK], div('setup__l', list.el, start, list.note), venue.el);
  return { id: 'gp', el: e, pane: [33.5, 0], depth: 2, first: () => (focusTeam ? team.el : start), back: () => c.main(), start: () => start.click() };
}
export const player = (c: Ctx, slot: 0 | 1): PlayerConfig => {
  const q = c.profile.players[slot];
  return { ...q, name: q.name || (slot ? '플레이어 2' : '플레이어'), code: (q.code || (slot ? 'PL2' : 'YOU')).padEnd(3, 'X'), assists: { ...c.host.settings.assists } };
};
/** in a duel an unnamed driver is simply P1 or P2, on both halves and in the result */
const duelTag = (q: PlayerConfig, slot: 0 | 1, k: 'name' | 'code') => (!q[k] || q[k] === defaultPlayer(slot)[k] ? `P${slot + 1}` : q[k]);
const duelist = (c: Ctx, slot: 0 | 1): PlayerConfig => { const q = c.profile.players[slot]; return { ...player(c, slot), name: duelTag(q, slot, 'name'), code: duelTag(q, slot, 'code') }; };
function tyreRow(c: Ctx, me: { compound: Compound }, again: () => void): Row {
  return choice(c.host, { label: '시작 타이어', values: COMPOUND_LIST, get: () => me.compound, set: (v: Compound) => { me.compound = v; again(); }, show: (v) => span('tyrev', tyreDot(v), { S: '소프트', M: '미디엄', H: '하드', I: '인터', W: '웨트' }[v]), aria: (v) => v, marks: false });
}

/** starting tyre for the next season round. Every round has its own weather, so rain tyres never carry over from the last one */
export function seasonTyre(c: Ctx, round: number): { el: HTMLElement; get(): Compound } {
  const t = c.profile.seasonTyre;
  if (t.round !== round) { t.round = round; if (t.c === 'I' || t.c === 'W') t.c = 'M'; c.save(); }
  const me = { get compound() { return t.c; }, set compound(v: Compound) { t.c = v; } };
  return { el: div('hub__tyre', tyreRow(c, me, () => c.save()).el), get: () => t.c };
}

// ───────────────────────── team & seat
export function teamPage(c: Ctx, slot: 0 | 1, back: () => void, title = '팀과 드라이버'): Page {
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
    facts.replaceChildren(teamLogo(t, undefined, 'tfacts__logo'), div('', div('tfacts__name', t.name), div('tfacts__sub', `${t.nameKo}. ${t.motto}.`)),
      div('', meter('엔진', (t.power - 0.97) / 0.05, grade(t.power, (q) => q.power)), meter('공력', (t.aero - 0.97) / 0.05, grade(t.aero, (q) => q.aero))));
    t.drivers.forEach((d, i) => {
      const s = seats.children[i] as Focusable;
      s.replaceChildren(div('seat__top', span('seat__no', String(d.number)), span('seat__code', d.code), span('seat__lamp')), div('seat__name', d.nameKo), div('seat__tag', d.tag), el('p', 'seat__bio', d.bio));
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
  const name = field(host, { label: '내 이름', max: 10, get: () => p.name, set: (v) => { p.name = v; c.save(); }, placeholder: '이름' });
  const code = field(host, { label: '중계 코드', max: 3, get: () => p.code, set: (v) => { p.code = v; c.save(); }, placeholder: 'ABC', code: true });
  const done = button('이 시트로 결정', () => { host.uiSound('select'); back(); }, 'btn--main');
  const e = page('team', title, [H_ALL, H_OK, H_BACK], div('team__list', ...rows), facts,
    div('team__foot', div('team__q', '누구 대신 달릴까'), seats, div('team__me', div('team__flds', name.el, code.el), done)));
  facts.dataset.in = 'd'; sync(); host.showCar(p.teamId, p.seat); host.stage('team');
  return { id: 'team', el: e, pane: [25.6, 0], depth: 3, first: () => rows[TEAMS.findIndex((t) => t.id === p.teamId)], back, start: () => done.click() };
}
const grade = (v: number, f: (t: (typeof TEAMS)[0]) => number) => { const r = 1 + TEAMS.filter((t) => f(t) > v + 1e-6).length; return `${r}위`; };

// ───────────────────────── time trial
export function timeTrialPage(c: Ctx, focusTeam = false): Page {
  const { host, profile: p } = c, me = p.players[0], venue = new Venue(host, 'timetrial', p.ttCircuit), notes = new Map<HTMLElement, () => string>();
  const medals = div('medals');
  const fill = () => {
    const r = host.records(p.ttCircuit, p.ttWet ? 'rain' : 'dry'), m = host.medalTimes(p.ttCircuit);
    const line = (cls: string, k: string, t: string, on: boolean, x: Kid = null) => div(`medal medal--${cls}${on ? ' on' : ''}`, span('medal__lamp'), span('medal__k', k), span('medal__t', t), x);
    const next = r ? ([2, 1, 0] as const).find((i) => r.best > m[i]) : 2;
    medals.replaceChildren(
      line('me', p.ttWet ? '젖은 노면 기록' : '내 기록', r ? formatTime(r.best) : '아직 없음', false),
      ...(['gold', 'silver', 'bronze'] as const).map((k, i) => line(k, MEDAL_NAME[k], formatTime(m[i]), !!r && r.best <= m[i], r && next === i ? span('medal__need', gapText(r.best - m[i])) : null)));
  };
  const again = () => { c.save(); fill(); list.sync(); };
  const N = (r: Row, f: () => string) => { notes.set(r.el, f); return r; };
  const team = teamRow(c, 0, () => c.open(timeTrialPage(c, true)));
  const start = goButton('기록 도전', () => {
    host.uiSound('start');
    host.startRace({ mode: 'timetrial', circuitId: p.ttCircuit, laps: 99, difficulty: host.settings.difficulty, weather: p.ttWet ? 'rain' : 'dry', grid: 1, cars: 1, players: [{ ...player(c, 0), compound: p.ttWet ? 'I' : 'S' }] });
  });
  const list = optionList([
    N(choice(host, { label: '서킷', values: CIRCUITS.map((q) => q.id), wrap: true, get: () => p.ttCircuit, set: (v, way) => { p.ttCircuit = v; venue.show(v, way); again(); }, show: (v) => circuitById(v).nameKo }), () => '달리던 속도 그대로 출발선을 지나는 순간 기록이 시작된다.'),
    N(toggle(host, { label: '노면', get: () => p.ttWet, set: (v) => { p.ttWet = v; again(); }, on: '젖음', off: '마름' }), () => (p.ttWet ? '비 오는 트랙을 인터로 달린다. 기록과 고스트는 따로 남고, 메달은 마른 노면 기준.' : '마른 노면, 새 소프트 타이어.')),
    N(gearRow(c, again), () => gearNote(c)),
    N(steerRow(c, again), () => STEER[host.settings.steerBy][1]),
    N(team, () => '타임 어택에서는 모든 팀 차의 성능이 같다. 색만 고르면 된다.'),
  ], notes);
  fill(); host.showCar(me.teamId, me.seat);
  const e = page('setup setup--tt', '타임 어택', [H_MOVE, H_ADJ, H_OK, H_BACK], div('setup__l', list.el, medals, start, list.note), venue.el);
  return { id: 'timetrial', el: e, pane: [33.5, 0], depth: 2, first: () => (focusTeam ? team.el : start), back: () => c.main(), start: () => start.click() };
}

// ───────────────────────── duel
export const DUEL_KEYS: [string, [string, string][]][] = [
  ['P1', [['W', '가속'], ['S', '브레이크'], ['A D', '조향'], ['왼쪽 Shift F', '배터리'], ['Q', '피트'], ['Z', '타이어 고르기']]],
  ['P2', [['↑', '가속'], ['↓', '브레이크'], ['← →', '조향'], ['오른쪽 Shift /', '배터리'], ['Enter', '피트'], ['.', '타이어 고르기']]],
];
export function duelPage(c: Ctx, focus = -1): Page {
  const { host, profile: p } = c, d = p.duel, notes = new Map<HTMLElement, () => string>();
  const map = div('duel__map');
  const drawMap = () => { map.className = 'duel__map poster--' + circuitById(d.circuit).theme; map.replaceChildren(raw(mapSvg(d.circuit, { corners: false, drs: false, pad: 60 }), 'duel__svg'), div('duel__cname', circuitById(d.circuit).name)); };
  const teamRows: Row[] = [];
  const side = (slot: 0 | 1) => {
    const q = p.players[slot], head = div('dside__head');
    const paint = () => { const t = teamById(q.teamId); teamVar(e, t.id); head.replaceChildren(span('dside__p', slot ? 'P2' : 'P1'), teamLogo(t, undefined, 'dside__logo'), span('dside__team', t.name)); };
    const e: HTMLElement = div('dside dside--' + (slot + 1), head);
    const tr = choice(host, { label: '팀', values: TEAMS.map((t) => t.id), wrap: true, marks: false, get: () => q.teamId, set: (v) => { q.teamId = v; paint(); host.showCar(v, q.seat); c.save(); }, show: (v) => teamById(v).nameKo });
    const tyre = choice(host, { label: '타이어', values: COMPOUND_LIST, get: () => q.compound, set: (v: Compound) => { q.compound = v; c.save(); }, show: (v) => span('tyrev', tyreDot(v), { S: '소프트', M: '미디엄', H: '하드', I: '인터', W: '웨트' }[v]), marks: false });
    teamRows.push(tr);
    const name = field(host, { label: '이름', max: 10, get: () => duelTag(q, slot, 'name'), set: (v) => { q.name = v; c.save(); }, placeholder: '이름' });
    const code = field(host, { label: '코드', max: 3, get: () => duelTag(q, slot, 'code'), set: (v) => { q.code = v; c.save(); }, placeholder: 'ABC', code: true });
    e.append(div('opts', tr.el, tyre.el), div('dside__flds', name.el, code.el), div('dkeys', ...DUEL_KEYS[slot][1].map(([k, t]) => div('dkeys__r', span('dkeys__k', ...k.split(/(?<=^[AD←]) | (?=[F/]$)/).flatMap((x, i) => [i && k.includes('Shift') ? span('dkeys__or', '또는') : null, cap(x, x.length > 2)])), span('', t)))));
    // the garage has one stand: whoever is choosing has their car on it
    e.addEventListener('focusin', () => { host.showCar(q.teamId, q.seat); host.stage(slot ? 'duel2' : 'duel1'); });
    paint(); return e;
  };
  const again = () => { c.save(); list.sync(); };
  const N = (r: Row, f: () => string) => { notes.set(r.el, f); return r; };
  const start = goButton('대결 시작', () => {
    host.uiSound('start');
    host.startRace({ mode: 'duel', circuitId: d.circuit, laps: d.laps, difficulty: host.settings.difficulty, weather: d.weather, grid: d.ai ? Math.max(1, Math.round(d.ai / 2)) : 1, cars: d.ai + 2, players: [duelist(c, 0), duelist(c, 1)] });
  });
  const list = optionList([
    N(choice(host, { label: '서킷', values: CIRCUITS.map((q) => q.id), wrap: true, get: () => d.circuit, set: (v, way) => { d.circuit = v; drawMap(); nudge(map, way * 3); again(); }, show: (v) => circuitById(v).nameKo }), () => circuitById(d.circuit).character.split(' · ').join(', ') + '에서 차이가 난다.'),
    N(choice(host, { label: '랩', values: LAPS, get: () => d.laps, set: (v) => { d.laps = v; again(); }, show: (v) => `${v}랩` }), () => `약 ${minutes(d.circuit, d.laps)}분.`),
    N(choice(host, { label: '날씨', values: WEATHER_MODES, get: () => d.weather, set: (v: WeatherMode) => { d.weather = v; again(); }, show: (v) => WEATHER[v].name }), () => WEATHER[d.weather].note),
    N(choice(host, { label: 'AI 난이도', values: DIFFS, get: () => host.settings.difficulty, set: (v) => { host.updateSettings({ difficulty: v }); again(); }, show: (v) => difficultyName(v) }), () => DIFFICULTY[host.settings.difficulty].note),
    N(choice(host, { label: 'AI 차량', values: [0, 4, 8, 12, 18], get: () => d.ai, set: (v) => { d.ai = v; again(); }, show: (v) => (v ? `${v}대` : '없음') }), () => (d.ai ? '둘 사이에 다른 차가 끼어든다. 화면이 끊기면 줄여 보자.' : '트랙 위에 단둘이.')),
    N(choice(host, { label: '화면 분할', values: SPLIT, get: () => host.settings.splitDir, set: (v) => { host.updateSettings({ splitDir: v }); again(); }, show: (v) => (v === 'horizontal' ? '위아래' : '좌우') }), () => (host.settings.splitDir === 'horizontal' ? 'P1이 위, P2가 아래. 좌우 시야가 넓다.' : 'P1이 왼쪽, P2가 오른쪽. 앉은 자리와 맞는다.')),
  ], notes);
  drawMap(); host.showCar(p.players[0].teamId, p.players[0].seat); host.stage('duel');
  const l = side(0), r = side(1), top = (q: HTMLElement) => q.querySelector<HTMLElement>('.opt');
  (start as Focusable).go = { left: () => top(l), right: () => top(r) };
  for (const q of [l, r]) q.querySelectorAll<Focusable>('.fld__i').forEach((i) => { i.go = { down: () => start }; });
  start.addEventListener('focus', () => { list.note.textContent = '← P1 설정, → P2 설정'; });
  const mid = div('duel__mid', map, list.el, start, list.note); map.dataset.in = 'd'; mid.addEventListener('focusin', () => host.stage('duel'));
  const e = page('duel', '2인 대결', [H_MOVE, [['←', '→'], '✛', '바꾸기, P1·P2 칸 이동'], H_OK, H_BACK], l, mid, r);
  void focus;
  return { id: 'duel', el: e, pane: [28, 28], depth: 2, first: () => start, back: () => c.main(), start: () => start.click() };
}

// ───────────────────────── season
export function seasonPage(c: Ctx): Page {
  const s = c.host.season();
  return s ? (s.done ? championPage(c, s) : hubPage(c, s)) : newSeasonPage(c);
}
function newSeasonPage(c: Ctx, focusTeam = false): Page {
  const { host, profile: p } = c, notes = new Map<HTMLElement, () => string>();
  const again = () => { c.save(); list.sync(); };
  const N = (r: Row, f: () => string) => { notes.set(r.el, f); return r; };
  const team = teamRow(c, 0, () => c.open(newSeasonPage(c, true)));
  const start = goButton('시즌 개막', () => { host.uiSound('start'); host.newSeason(player(c, 0), host.settings.difficulty, p.seasonLaps); c.season(); });
  const list = optionList([
    N(team, () => { const t = teamById(p.players[0].teamId); return `시즌 내내 ${t.nameKo}의 차를 탄다. 작은 팀일수록 포인트 하나가 크다.`; }),
    N(choice(host, { label: '난이도', values: DIFFS, get: () => host.settings.difficulty, set: (v) => { host.updateSettings({ difficulty: v }); again(); }, show: (v) => difficultyName(v) }), () => DIFFICULTY[host.settings.difficulty].note),
    N(choice(host, { label: '라운드당 랩', values: LAPS, get: () => p.seasonLaps, set: (v) => { p.seasonLaps = v; again(); }, show: (v) => `${v}랩` }), () => `라운드마다 약 ${minutes(p.circuit, p.seasonLaps)}분.`),
  ], notes);
  host.showCar(p.players[0].teamId, p.players[0].seat); host.stage('season');
  const e = page('setup setup--new', '새 시즌', [H_MOVE, H_ADJ, H_OK, H_BACK], div('setup__l', el('p', 'setup__lead', '서킷마다 날씨도 성격도 다르다. 포인트는 1위 25점부터 10위 1점까지. 10위 안에서 가장 빠른 랩을 기록하면 1점을 더 준다. 마지막 라운드가 끝났을 때 포인트가 가장 많은 드라이버가 챔피언이다.'), list.el, start, list.note));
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
      div('cal__t', span('cal__n', q.nameKo), span('cal__s', r ? `우승 ${drv?.code ?? '-'}` : i === s.round ? `${s.laps}랩, ${rainOdds(q.rainChance)}` : `${s.laps}랩`)), span('cal__p', r ? `${pos || '-'}위` : i === s.round ? '다음' : ''));
    return row;
  }));
  cal.style.setProperty('--n', String(s.rounds.length));
  let armed = false;
  const reset = button('시즌 새로 시작', () => { if (!armed) { armed = true; reset.querySelector('.btn__t')!.textContent = '한 번 더 누르면 새 시즌 설정으로'; host.uiSound('error'); return; } host.uiSound('select'); c.open(newSeasonPage(c)); }, 'btn--sub');
  reset.addEventListener('blur', () => { armed = false; reset.querySelector('.btn__t')!.textContent = '시즌 새로 시작'; });
  const done = lamps(s.rounds.length, 'hub__lamps'); setLamps(done, s.round);
  host.showCar(s.player.teamId, s.player.seat); host.stage('hub');
  const e = page('hub', null, [H_MOVE, H_ADJ, H_OK, H_BACK],
    div('hub__l', div('hub__head', el('h1', 'scr__title', '시즌'), done, span('hub__rd', `${s.round + 1} / ${s.rounds.length} 라운드`)), cal, tyre.el, start, reset),
    div('hub__m', el('h2', 'hub__h', '드라이버'), standingsTable(s, 'drivers')),
    div('hub__r', el('h2', 'hub__h', '팀'), standingsTable(s, 'teams')));
  void d;
  return { id: 'season', el: e, pane: [104, 0, 0.8], depth: 2, first: () => start, back: () => c.main(), start: () => start.click() };
}
function championPage(c: Ctx, s: SeasonState): Page {
  const { host } = c, sorted = [...s.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins), w = sorted[0], t = teamById(w.teamId);
  const mine = sorted.findIndex((d) => d.id.startsWith('player')) + 1;
  const again = goButton('새 시즌 시작', () => { host.uiSound('select'); c.open(newSeasonPage(c)); });
  host.showCar(w.teamId, w.id.startsWith('player') ? s.player.seat : t.drivers.findIndex((d) => d.id === w.id) === 1 ? 1 : 0); host.stage('champion');
  const e = teamVar(page('champ', null, [H_MOVE, H_OK, H_BACK],
    div('champ__l', emblem('champ__em'), el('h1', 'champ__h', '시즌 챔피언'), div('champ__name', mine === 1 ? s.player.name : w.name), div('champ__sub', span('', t.name), span('', `${w.points}점`), span('', `${w.wins}승`)),
      mine !== 1 ? el('p', 'champ__me', `${s.player.name}의 최종 순위는 ${mine}위.`) : el('p', 'champ__me', '시즌 내내 쌓은 포인트가 누구보다 많았다.'), again), div('hub__m', el('h2', 'hub__h', '최종 순위'), standingsTable(s, 'drivers'))), w.teamId);
  return { id: 'season', el: e, pane: [0, 28.5], depth: 2, first: () => again, back: () => c.main(), start: () => again.click() };
}
export { hints };
