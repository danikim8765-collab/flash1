import { missionsPage } from './missions';
import { licensePay } from '../game/career';
import { keyName } from '../input/bindings';
/** Driving school: the page with the lessons, the verdict after each run, free practice, and what the HUD shows while a lesson is driven. */
import type { CarState, SessionLike } from '../core/types';
import { clamp, formatTime } from '../core/math';
import { LESSONS, SCHOOL, type Lesson, type LessonMedal, type LessonRun, type Trace } from '../sim/school';
import { circuitById, YARD } from '../track/circuits';
import type { LessonReport, SchoolRecords } from './contract';
import { circuitsPage } from './circuits';
import type { Ctx } from './ctx';
import { Cls, Flag, Txt, div, el, lamps, raw, span, type Kid } from './dom';
import { keyOr, type KeySet } from './coach';
import { Venue, circuitRow, optionList, player, skyRow2 } from './menus';
import type { Page } from './nav';
import { H_BACK, H_OK, button, cap, goButton, page, purse, teamVar } from './parts';
import { bestOf, prize, scenesPage, type SceneItem } from './scenes';
import { licensePage, licenseTile, stamping } from './license';
import { finalePage, type FinaleView } from './finale';
import { gearRow, modeRow, steerRow } from './settings';

const MEDALS = ['gold', 'silver', 'bronze'] as const;
const secs = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}`;
/** a result in the unit its lesson is judged by */
export const scoreText = (l: Lesson, v: number) => (l.kind === 'shift' ? `${v} / 7` : l.kind === 'pass' ? ['', '접촉', '코너', '직선'][v] ?? '' : secs(v));
const need = (l: Lesson, i: number) => (l.kind === 'shift' ? `${l.medals[i]} / 7` : l.kind === 'pass' ? ['직선', '코너', '접촉'][i] : secs(l.medals[i]));
/** the lesson worth doing next: the first one without a medal, or after `from` */
export function nextLesson(all: SchoolRecords, from?: string): Lesson | null {
  const i = from ? LESSONS.findIndex((l) => l.id === from) + 1 : 0, order = [...LESSONS.slice(i), ...LESSONS.slice(0, i)].filter((l) => l.id !== from);
  return order.find((l) => !all[l.id]) ?? (from ? (LESSONS[i] ?? null) : null);
}

// ───────────────────────── the lessons, each one a scene from the road it is about
let at = '';
export const lessonFacts = (l: Lesson) => [circuitById(SCHOOL).nameKo, l.corner ? l.corner + '번 코너' : '스타트 직선', l.weather === 'rain' ? '비' : ''].filter(Boolean);
export function lessonPrize(l: Lesson, r: { medal: LessonMedal; score: number } | null): HTMLElement[] {
  const won = r?.medal ? MEDALS.indexOf(r.medal) : 9, word = l.kind === 'shift' ? '퍼펙트 변속' : l.kind === 'pass' ? '' : '교관과 차이';
  return [...(word ? [div('prz prz--k', word)] : []), ...MEDALS.map((k, i) => prize(k, l.kind === 'pass' ? ['직선 추월', '코너 추월', '접촉 추월'][i] : need(l, i), null, i >= won)), r?.medal && l.kind !== 'pass' ? bestOf(scoreText(l, r.score)) : r?.medal ? null : div('prz prz--pay', div('prz__x', purse(licensePay, 'prz__t'), span('prz__k', '첫 취득')))].filter((e) => !!e) as HTMLElement[];
}
export function schoolPage(c: Ctx, focus = at): Page {
  const { host } = c, all = host.lessons(), next = nextLesson(all), back = () => { at = ''; c.main(); };
  const lessons = LESSONS.map((l): SceneItem => ({ id: l.id, name: l.name, group: 0, circuitId: SCHOOL, medal: all[l.id]?.medal, facts: lessonFacts(l), goal: l.goal, prize: () => lessonPrize(l, all[l.id] ?? null), press: () => { host.uiSound('start'); host.startRace(lessonRequest(c, l)); } }));
  const rewind = () => [div('prz prz--k', c.touchOnly ? null : cap(keyName('reset'), true), '되감기')];
  return scenesPage(c, {
    id: 'school', title: '라이센스', ok: '선택', groups: [{ name: '시험' }, { name: '연습', count: false }], at: focus || next?.id || LESSONS[0].id, moved: (id) => { at = id; }, top: licenseTile(c, () => c.open(licensePage(c, () => c.open(schoolPage(c))))), back,
    items: [...lessons,
      // the open ground needs no choices: one press and the car stands on it
      { id: 'yard', name: YARD.nameKo, group: 1, circuitId: YARD.id, facts: ['아무 데나'], goal: '마음껏 돌고 미끄러지기', prize: rewind, press: () => { host.uiSound('start'); host.startRace(practiceRequest(c, YARD.id, 'dry')); } },
      { id: 'free', name: '자유 연습', group: 1, circuitId: c.profile.practice.circuit, facts: ['모든 서킷'], goal: '혼자 달리기', prize: rewind, press: () => { host.uiSound('select'); c.open(practiceCircuits(c)); } }],
  });
}
const lessonRequest = (c: Ctx, l: Lesson) => ({ mode: 'school' as const, lesson: l.id, circuitId: SCHOOL, laps: 99, difficulty: c.host.settings.difficulty, weather: l.weather, grid: 1, cars: 1, players: [player(c, 0)] });

// ───────────────────────── free practice
const practiceRequest = (c: Ctx, circuitId: string, weather: 'dry' | 'rain') => ({ mode: 'practice' as const, circuitId, laps: 99, difficulty: c.host.settings.difficulty, weather, grid: 1, cars: 1, players: [{ ...player(c, 0), compound: weather === 'rain' ? 'I' as const : 'M' as const }] });
export const practiceCircuits = (c: Ctx): Page => circuitsPage(c, { title: '자유 연습', at: c.profile.practice.circuit, yard: true, wet: c.profile.practice.weather === 'rain', depth: 2.5, back: () => c.open(schoolPage(c, 'free')), pick: (id) => { c.profile.practice.circuit = id; c.save(); c.open(practicePage(c)); } });
export function practicePage(c: Ctx): Page {
  const { host, profile: p } = c, venue = new Venue(host, 'timetrial', p.practice.circuit), again = () => { c.save(); list.sync(); };
  const start = goButton('스타트', () => { host.uiSound('start'); host.startRace(practiceRequest(c, p.practice.circuit, p.practice.weather === 'rain' ? 'rain' : 'dry')); });
  const list = optionList([
    circuitRow(c, () => p.practice.circuit, (v, way) => { p.practice.circuit = v; venue.show(v, way); again(); }, () => c.open(practiceCircuits(c)), true),
    skyRow2(c, () => p.practice.weather === 'rain', (v) => { p.practice.weather = v ? 'rain' : 'dry'; again(); }), modeRow(c, again), gearRow(c, again), steerRow(c, again),
  ]);
  host.showCar(p.players[0].teamId, p.players[0].seat);
  const e = page('setup', '자유 연습', [H_OK, H_BACK], div('setup__l', list.el, start), venue.el);
  return { id: 'practice', el: e, pane: [33.5, 0], depth: 3, first: () => start, back: () => c.open(practiceCircuits(c)), start: () => start.click() };
}

// ───────────────────────── verdict

export function lessonFinale(c: Ctx, s: SessionLike, x: LessonReport): FinaleView {
  const { host } = c, run = x.run, l = run.lesson, r = run.result!, next = nextLesson(host.lessons(), l.id), won = !!r.medal;
  const again = () => { host.uiSound('start'); host.restart(); }, list = () => { host.uiSound('back'); at = l.id; host.quitToMenu(); };
  const on = next ? button(next.name, () => { at = next.id; host.uiSound('start'); host.startRace(lessonRequest(c, next)); }, 'btn--main') : button('미션', () => { host.uiSound('select'); host.quitToMenu(); c.open(missionsPage(c)); }, 'btn--main');
  const study = l.kind === 'pass' ? null : button('분석', () => { host.uiSound('select'); c.open(analysis(c, s, x, () => c.open(view.page))); });
  // a slot on the licence that was empty, or held a lesser medal, is filled before our eyes
  const card = r.medal && x.card ? stamping(c, l.id, x.before, r.medal) : undefined;
  const view: FinaleView = finalePage(c, {
    card,
    tier: r.medal, what: l.name + ' 라이센스', best: won && x.best && !!x.before, earned: x.earned, reason: won ? undefined : r.title,
    figure: won ? (l.kind === 'time' || l.kind === 'gates' ? { label: '교관과 차이', value: r.score, show: secs, from: r.score + 1.6 } : { label: l.kind === 'shift' ? '퍼펙트 시프트' : '추월', text: scoreText(l, r.score) }) : null,
    tips: won ? undefined : r.advice, acts: [...(won ? [on, button('다시', again)] : [button('다시', again, 'btn--main'), button('시범', () => { host.uiSound('start'); host.showDemo(); })]), ...(study ? [study] : []), button('목록', list)], back: list, again,
  });
  return view;
}
/** where the time went: my speed over the instructor's, and what he says about it */
function analysis(c: Ctx, s: SessionLike, x: LessonReport, back: () => void): Page {
  const run = x.run, r = run.result!, close = button('닫기', () => { c.host.uiSound('back'); back(); });
  const e = teamVar(page('res ttres lres', null, [H_BACK], div('res__l', div('res__head', div('res__where', run.lesson.name), el('h1', 'res__h', r.title)),
    div('lres__adv', ...r.advice.map((a) => div('lres__a' + (a.good ? ' good' : ''), span('lres__lamp'), el('p', '', a.text)))), chart(run), div('res__acts', close))), s.cars[0].team.id);
  return { id: 'results', el: e, pane: [44, 0, 0.93], depth: 2, first: () => close, back };
}
/** speed along the road, mine over the instructor's: where the two part is where the time went */
function chart(run: LessonRun): HTMLElement {
  const W = 700, H = 176, x0 = 40, x1 = W - 8, y0 = 12, y1 = H - 26, me = run.me, ref = run.coach.trace, span_ = run.w.span, w = run.w;
  let top = 0, low = 999; for (const t of [me, ref]) for (let i = 0; i <= t.last; i++) { top = Math.max(top, t.u[i] * 3.6); low = Math.min(low, t.u[i] * 3.6); }
  const grid = top - low > 130 ? 100 : 50, hi = top + 10, lo = Math.max(0, low - 14), X = (p: number) => x0 + (p / span_) * (x1 - x0), Y = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
  const path = (t: Trace) => { let d = ''; for (let i = 0; i <= t.last && i * 2 <= span_; i += 2) d += `${d ? 'L' : 'M'}${X(i * 2).toFixed(1)} ${Y(t.u[i] * 3.6).toFixed(1)}`; return d; };
  let s = `<svg class="spd" viewBox="0 0 ${W} ${H}" role="img" aria-label="구간 속도, 나와 교관">`;
  for (let v = Math.ceil(lo / grid) * grid; v <= hi; v += grid) s += `<path class="spd__g" d="M${x0} ${Y(v).toFixed(1)}H${x1}"/><text class="spd__y" x="${x0 - 7}" y="${Y(v).toFixed(1)}" dy=".35em">${v}</text>`;
  if (w.corner) s += `<path class="spd__c" d="M${X(w.in).toFixed(1)} ${y1}V${y0}M${X(w.out).toFixed(1)} ${y1}V${y0}"/><text class="spd__x" x="${((X(w.in) + X(w.out)) / 2).toFixed(1)}" y="${H - 8}">${w.corner.number}</text>`;
  s += `<path class="spd__ref" d="${path(ref)}"/><path class="spd__me" d="${path(me)}"/><path class="spd__h" d=""/></svg>`;
  const box = raw(s, 'spd__svg'), read = new Txt(span('spd__read')), rest = 'km/h', svg = box.firstElementChild as SVGSVGElement, hair = svg.querySelector('.spd__h')!; read.set(rest);
  svg.addEventListener('pointermove', (ev) => {
    const b = svg.getBoundingClientRect(), p = clamp((((ev.clientX - b.left) / b.width) * W - x0) / (x1 - x0), 0, 1) * span_, a = Math.round(me.u[me.k(p)] * 3.6), q = Math.round(ref.u[ref.k(p)] * 3.6);
    hair.setAttribute('d', `M${X(p).toFixed(1)} ${y0}V${y1}`); read.set(`${a} / ${q}`);
  });
  svg.addEventListener('pointerleave', () => { hair.setAttribute('d', ''); read.set(rest); });
  return div('spdbox', div('spd__top', span('spd__k spd__k--me', '나'), span('spd__k spd__k--ref', '교관'), read.el), box);
}

// ───────────────────────── while driving
/** left rail: what to do, what it takes, how it went so far */
export class LessonPanel {
  readonly el: HTMLElement; private best = new Txt(span('ttp__v')); private rows: HTMLElement[]; private shifts: HTMLElement[] = []; private n = -1; private t = -1;
  constructor(private run: LessonRun, private records: () => SchoolRecords, reset: string[]) {
    const l = run.lesson;
    this.rows = MEDALS.map((k, i) => div('ttp__m ttp__m--' + k, span('medal__lamp'), span('ttp__v ttp__v--ko', need(l, i))));
    if (l.kind === 'shift') for (let g = 1; g < 8; g++) this.shifts.push(div('shf', span('shf__g', `${g}→${g + 1}`), el('i'), span('shf__t', '')));
    this.el = div('ttp lsp', div('ttp__h', l.name), div('lsp__goal', l.goal), ...this.rows, div('ttp__m ttp__m--me', span('ttp__k', '베스트'), this.best.el), this.shifts.length ? div('shfs', ...this.shifts) : null, div('lsp__r', keyOr(reset, 'Back'), '다시'));
    this.record();
  }
  private record() { const l = this.run.lesson, r = this.records()[l.id], won = r?.medal ? MEDALS.indexOf(r.medal) : 9; this.best.set(r ? scoreText(l, r.score) : '-'); this.rows.forEach((q, i) => q.classList.toggle('on', i >= won)); }
  update() {
    const q = this.run.shifts; if (this.run.tries !== this.t) { this.t = this.run.tries; this.record(); }
    if (!this.shifts.length || q.length === this.n) return; this.n = q.length;
    this.shifts.forEach((e, i) => { const g = q.find((z) => z.gear === i + 1)?.grade; e.className = 'shf' + (g === undefined ? '' : ' ' + (g || 'early')); (e.lastChild as HTMLElement).textContent = g === undefined ? '' : { clean: '퍼펙트', ok: '빠름', early: '빠름', late: '늦음', '': '-' }[g]; });
  }
}
/** the middle: countdown and goal before, the pointer during, the medal after */
export class LessonCenter {
  /** under the top edge */
  readonly top: HTMLElement;
  /** low in the middle */
  readonly cue: HTMLElement; readonly keys: HTMLElement;
  private num = new Txt(span('sch__n')); private text = new Txt(span('sch__t')); private cls: Cls; private on: Flag; private cueC: Cls; private keysOn: Flag; private lamps: HTMLElement | null; private until = 0; private now = 0;
  constructor(private run: LessonRun, k: KeySet, auto: () => boolean) {
    const id = run.lesson.id, it = (keys: string[], pad: string, t: string) => span('keys__i', keyOr(keys, pad), t);
    this.lamps = run.gates.length ? lamps(run.gates.length, 'gts') : null;
    const box = div('sch__b', this.num.el, this.text.el); this.top = div('sch', box, this.lamps); this.cls = new Cls(box); this.on = new Flag(box, 'on');
    this.cue = div('cue', span('cue__q cue__q--brake', keyOr(k.brk.slice(0, 1), 'LT'), '브레이크'), span('cue__q cue__q--gas', keyOr(k.thr.slice(0, 1), 'RT'), '가속'), span('cue__q cue__q--down', keyOr([keyName('gearDown')], 'LB'), '기어'), span('cue__q cue__q--boost', keyOr(k.boost, 'A'), '배터리')); this.cueC = new Cls(this.cue);
    const list: Kid[] = [it(k.thr, 'RT', '가속'), id === 'up' ? null : it(k.brk, 'LT', '브레이크'), it(k.steer, '왼쪽 스틱', '조향'), id === 'pass' ? it(k.boost, 'A', '배터리') : null, auto() ? null : it([keyName('gearUp')], 'RB', '기어 +'), auto() || id === 'up' ? null : it([keyName('gearDown')], 'LB', '기어 −')];
    this.keys = div('keys', ...list); this.keysOn = new Flag(this.keys, 'on');
  }
  event(e: { phase: string; n?: number }) {
    const run = this.run;
    if (e.phase === 'roll') { this.cls.set(''); this.num.set(''); this.text.set(run.lesson.goal); this.on.set(true); this.until = 0; }
    else if (e.phase === 'count') this.num.set(String(e.n));
    else if (e.phase === 'drive') { this.cls.set('go'); this.num.set(''); this.text.set('출발!'); this.until = this.now + 1; }
    else this.on.set(false);
  }
  update(dt: number) {
    this.now += dt; const run = this.run; if (this.until && this.now > this.until) { this.until = 0; this.on.set(false); }
    this.cueC.set(run.phase === 'drive' ? run.cue : ''); this.keysOn.set(run.phase === 'roll');
    if (this.lamps) run.gates.forEach((g, i) => { const q = this.lamps!.children[i]; q.classList.toggle('hit', g.state === 'hit'); q.classList.toggle('miss', g.state === 'miss'); });
  }
}
/** the figure at the top while a lesson runs: seconds to the instructor, or metres to the car ahead */
export function lessonFigure(run: LessonRun): [text: string, cls: string] {
  if (run.phase !== 'drive' || run.lesson.kind === 'shift') return ['', 'none'];
  if (run.rival) { const g = run.rival.st.dist - run.v.st.dist; return [g > 0 ? `${Math.max(0, Math.round(g - 5))}m` : '추월', g > 0 ? 'mid' : 'fast']; }
  const d = run.delta; return isFinite(d) && run.p > 40 ? [`${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`, d < 0.05 ? 'fast' : 'slow'] : ['', 'none'];
}
/** free practice: laps of today and the one key that matters */
export class PracticePanel {
  readonly el: HTMLElement; private list = div('ttp__laps'); private best = new Txt(span('ttp__v')); private b = -1;
  constructor(private s: SessionLike, private c: CarState, reset: string[]) { this.el = div('ttp lsp', div('ttp__h', s.track.def.nameKo), div('ttp__m ttp__m--me', span('ttp__k', s.track.inner ? '최고 속도' : '베스트'), this.best.el), this.list, div('lsp__r', keyOr(reset, 'Back'), '되감기')); this.best.set('-'); }
  lap(n: number, t: number, valid: boolean, best: boolean) { const r = div('ttp__l' + (best ? ' best' : '') + (valid ? '' : ' void'), span('ttp__n', String(n)), span('ttp__v', formatTime(t))); this.list.prepend(r); if (best) for (const q of this.list.children) if (q !== r) q.classList.remove('best'); while (this.list.children.length > 6) this.list.lastChild!.remove(); }
  update() {
    // in the yard there are no laps: the one figure is how fast it went
    if (this.s.track.inner) { const v = Math.round(this.c.speed * 3.6); if (v > this.b && this.c.speed > 3) { this.b = v; this.best.set(`${v} km/h`); } return; }
    const b = this.s.laps[this.c.id].best; if (b !== this.b) { this.b = b; this.best.set(b > 0 ? formatTime(b) : '-'); } }
}
