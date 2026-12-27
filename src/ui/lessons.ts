/** Driving school: the page with the lessons, the verdict after each run, free practice, and what the HUD shows while a lesson is driven. */
import type { CarState, SessionLike, WeatherMode } from '../core/types';
import { clamp, formatTime } from '../core/math';
import { LESSONS, SCHOOL, planOf, type Lesson, type LessonMedal, type LessonRun, type Plan, type Trace } from '../sim/school';
import { CIRCUITS, circuitById } from '../track/circuits';
import { Track } from '../track/track';
import type { LessonReport, SchoolRecords } from './contract';
import type { Ctx } from './ctx';
import { Cls, Flag, Txt, div, el, lamps, raw, span, type Kid } from './dom';
import { keyOr, type KeySet } from './coach';
import { mapSvg } from './maps';
import { Venue, optionList, player } from './menus';
import type { Page } from './nav';
import { bigMedal, H_ADJ, H_BACK, H_MOVE, H_OK, button, choice, goButton, page, teamVar, type Hint, type Row } from './parts';
import { PRESET, gearRow, steerRow, STEER, presetAssists, presetOf } from './settings';
import { MEDAL_NAME, WEATHER } from './text';

const MEDALS = ['gold', 'silver', 'bronze'] as const;
const secs = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(2)}초`;
/** a result in the unit its lesson is judged by */
export const scoreText = (l: Lesson, v: number) => (l.kind === 'shift' ? `${v} / 7` : l.kind === 'pass' ? ['', '스치고 추월', '코너에서 추월', '직선에서 추월'][v] ?? '' : secs(v));
const need = (l: Lesson, i: number) => (l.kind === 'shift' ? `${l.medals[i]}번 깨끗하게` : l.kind === 'pass' ? ['직선에서 추월', '코너에서 추월', '닿더라도 추월'][i] : `교관 ${secs(l.medals[i])}`);
/** the lesson worth doing next: the first one without a medal, or after `from` */
export function nextLesson(all: SchoolRecords, from?: string): Lesson | null {
  const i = from ? LESSONS.findIndex((l) => l.id === from) + 1 : 0, order = [...LESSONS.slice(i), ...LESSONS.slice(0, i)].filter((l) => l.id !== from);
  return order.find((l) => !all[l.id]) ?? (from ? (LESSONS[i] ?? null) : null);
}
export const medalCount = (all: SchoolRecords) => LESSONS.filter((l) => all[l.id]).length;

// ───────────────────────── the corner, drawn from the real road and the instructor's own run
let road: Track | null = null; const plans = new Map<string, Plan>();
const planFor = (l: Lesson): Plan => { let p = plans.get(l.id); if (!p) { const wet = l.weather === 'dry' ? 0 : 0.7; p = planOf((road ??= new Track(circuitById(SCHOOL))), l, wet, wet); plans.set(l.id, p); } return p; };
const MW = 760, MH = 380;
export function lessonMap(l: Lesson): string {
  const { w, coach, brakeP, gasP, gates } = planFor(l), t = road!, r = coach.trace, L = t.length, step = 4, A = -30, B = w.span + 30;
  const pt = (p: number, d: number): [number, number] => { const i = t.idx((((w.s0 + p) % L) + L) % L); return [t.x[i] + t.lx[i] * d, t.z[i] + t.lz[i] * d]; };
  const line: [number, number][] = [], left: [number, number][] = [], right: [number, number][] = [], hw = (p: number) => t.hw[t.idx((((w.s0 + p) % L) + L) % L)];
  for (let p = A; p <= B; p += step) { left.push(pt(p, hw(p))); right.push(pt(p, -hw(p))); }
  for (let p = 0; p <= w.span; p += step) line.push(pt(p, r.d[r.k(p)]));
  // turned so that it fills the frame and is driven upwards or to the right, the way one reads a corner
  const all = [...left, ...right], [ax, az] = pt(A, 0), [bx, bz] = pt(A + 60, 0); let best = -1, cs = 1, sn = 0, k = 1, ox = 0, oy = 0;
  for (let deg = 0; deg < 360; deg += 6) {
    const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), dx = (bx - ax) * c - (bz - az) * s, dy = (bx - ax) * s + (bz - az) * c;
    if (dy > 12 || dx < -30) continue;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, z] of all) { const X = x * c - z * s, Y = x * s + z * c; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    const q = Math.min((MW - 120) / (x1 - x0), (MH - 70) / (y1 - y0)); if (q > best) { best = q; cs = c; sn = s; k = q; ox = MW / 2 - (k * (x0 + x1)) / 2; oy = MH / 2 - (k * (y0 + y1)) / 2; }
  }
  const M = ([x, z]: [number, number]): [number, number] => [ox + k * (x * cs - z * sn), oy + k * (x * sn + z * cs)], f = (q: [number, number]) => { const [x, y] = M(q); return `${x.toFixed(1)} ${y.toFixed(1)}`; };
  const path = (a: [number, number][]) => a.map((q, i) => (i ? 'L' : 'M') + f(q)).join(''), part = (a: number, b: number) => line.slice(Math.round(a / step), Math.round(b / step) + 1);
  // a line across the road with its name beside it, on the outside of the corner
  const side = w.corner ? -w.corner.dir : 1;
  const cross = (p: number, cls: string, name: string) => { const [x, y] = M(pt(p, side * (hw(p) + 26 / k))), [u] = M(pt(p, 0)); return `<path class="lmap__x ${cls}" d="M${f(pt(p, hw(p) + 5 / k))}L${f(pt(p, -hw(p) - 5 / k))}"/>${name ? `<text class="lmap__t ${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" dy=".35em" text-anchor="${Math.abs(x - u) < 9 ? 'middle' : x < u ? 'end' : 'start'}">${name}</text>` : ''}`; };
  let s = `<svg class="lmap" viewBox="0 0 ${MW} ${MH}" role="img" aria-label="${l.name} 구간"><path class="lmap__road" d="${path(left)}${path(right.reverse()).replace('M', 'L')}Z"/><path class="lmap__line" d="${path(line)}"/>`;
  if (brakeP > 0) { let e = brakeP; while (e < w.apex && r.brk[r.k(e)] > 0.12) e += GAP2; s += `<path class="lmap__brk" d="${path(part(brakeP, e))}"/>`; }
  if (gasP > 0 && l.id === 'exit') s += `<path class="lmap__gas" d="${path(part(gasP, w.span))}"/>`;
  if (brakeP > 0) s += cross(brakeP, 'brk', '브레이크'); if (gasP > 0 && l.id === 'exit') s += cross(gasP, 'gas', '가속');
  for (const g of gates) s += `<path class="lmap__gate" d="M${f(pt(g.p, g.d - Math.max(g.half, 9 / k)))}L${f(pt(g.p, g.d + Math.max(g.half, 9 / k)))}"/>`;
  if (w.corner && l.kind !== 'pass') { const [x, y] = M(pt(w.apex, -side * (hw(w.apex) + 24 / k))); s += `<text class="lmap__n" x="${x.toFixed(1)}" y="${y.toFixed(1)}" dy=".35em" text-anchor="middle">${w.corner.number}</text>`; }
  const [hx, hy] = M(pt(0, r.d[0])), [tx, ty] = M(pt(14, r.d[0])), a = Math.atan2(ty - hy, tx - hx) * (180 / Math.PI);
  return s + cross(w.span, 'end', '') + `<path class="lmap__car" transform="translate(${hx.toFixed(1)} ${hy.toFixed(1)}) rotate(${a.toFixed(1)})" d="M13 0L-9 9L-4 0L-9 -9Z"/></svg>`;
}
const GAP2 = 4;

// ───────────────────────── lesson list
let at = '';
export function schoolPage(c: Ctx, focus = at): Page {
  const { host } = c, all = host.lessons(), next = nextLesson(all), side = div('lsn__map'), txt = div('lsn__txt');
  const go = (l: Lesson) => { at = l.id; host.uiSound('start'); host.startRace(lessonRequest(c, l)); };
  const show = (l: Lesson) => {
    const r = all[l.id]; at = l.id;
    side.replaceChildren(raw(lessonMap(l), 'lsn__svg'));
    txt.replaceChildren(el('h2', 'lsn__name', l.name), el('p', 'lsn__goal', l.goal), el('p', 'lsn__why', l.why), ladder(l, r ?? null));
  };
  const rows = LESSONS.map((l, i) => {
    const r = all[l.id], e = div('lrow f' + (r ? ' lrow--' + r.medal : ''), span('lrow__no', String(i + 1)), span('lrow__k', l.name), next === l ? span('lrow__tag', '다음') : span('lrow__v', r ? scoreText(l, r.score) : ''), span('lrow__m'));
    e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', `${i + 1}. ${l.name}. ${l.goal}${r ? ` ${MEDAL_NAME[r.medal!]}` : ''}`);
    e.addEventListener('focus', () => show(l)); e.addEventListener('mouseenter', () => e.focus({ preventScroll: true })); e.addEventListener('click', () => go(l));
    return e;
  });
  const free = div('lrow lrow--free f', span('lrow__k', '자유 연습'), span('lrow__v', 'R을 누르면 코너 앞으로')); free.tabIndex = 0; free.setAttribute('role', 'button');
  free.addEventListener('focus', () => { at = 'free'; side.replaceChildren(raw(mapSvg(c.profile.practice.circuit, { pad: 60 }), 'lsn__svg')); txt.replaceChildren(el('h2', 'lsn__name', '자유 연습'), el('p', 'lsn__goal', '서킷을 골라 혼자 달린다. 코너를 망치면 R로 되감는다.'), el('p', 'lsn__why', '같은 코너를 될 때까지 다시 탄다. 타이어는 닳지 않고 차도 부서지지 않는다.')); });
  free.addEventListener('mouseenter', () => free.focus({ preventScroll: true })); free.addEventListener('click', () => { host.uiSound('select'); c.open(practicePage(c)); });
  host.showCar(c.profile.players[0].teamId, c.profile.players[0].seat); host.stage('school');
  const e = page('setup lsn', '드라이빙 스쿨', [H_MOVE, [['Enter'], 'A', '시작'], H_BACK], div('lsn__l', ...rows, free), div('lsn__r', side, txt));
  const i = focus === 'free' ? -1 : Math.max(0, LESSONS.findIndex((l) => l.id === (focus || next?.id)));
  return { id: 'school', el: e, pane: [104, 0, 0.8], depth: 2, first: () => (i < 0 ? free : rows[i]), back: () => { at = ''; c.main(); } };
}
const lessonRequest = (c: Ctx, l: Lesson) => ({ mode: 'school' as const, lesson: l.id, circuitId: SCHOOL, laps: 99, difficulty: c.host.settings.difficulty, weather: l.weather, grid: 1, cars: 1, players: [player(c, 0)] });
function ladder(l: Lesson, r: { medal: LessonMedal; score: number } | null): HTMLElement {
  const won = r?.medal ? MEDALS.indexOf(r.medal) : 9;
  return div('lsn__medals', ...MEDALS.map((k, i) => div(`medal medal--${k}` + (i >= won ? ' on' : ''), span('medal__lamp'), span('medal__k', MEDAL_NAME[k]), span('medal__n', need(l, i)))), r ? div('lsn__best', span('', '내 최고'), el('strong', '', scoreText(l, r.score))) : null);
}

// ───────────────────────── free practice
export function practicePage(c: Ctx): Page {
  const { host, profile: p } = c, venue = new Venue(host, 'timetrial', p.practice.circuit), notes = new Map<HTMLElement, () => string>(), N = (r: Row, f: () => string) => { notes.set(r.el, f); return r; }, again = () => { c.save(); list.sync(); };
  const skies: WeatherMode[] = ['dry', 'rain'];
  const start = goButton('연습 시작', () => { host.uiSound('start'); host.startRace({ mode: 'practice', circuitId: p.practice.circuit, laps: 99, difficulty: host.settings.difficulty, weather: p.practice.weather, grid: 1, cars: 1, players: [{ ...player(c, 0), compound: p.practice.weather === 'rain' ? 'I' : 'M' }] }); });
  const list = optionList([
    N(choice(host, { label: '서킷', values: CIRCUITS.map((q) => q.id), wrap: true, get: () => p.practice.circuit, set: (v, way) => { p.practice.circuit = v; venue.show(v, way); again(); }, show: (v) => circuitById(v).nameKo }), () => '달리다가 R을 누르면 방금 지난 코너 앞으로 돌아간다. 바로 또 누르면 하나 더 앞으로.'),
    N(choice(host, { label: '날씨', values: skies, get: () => p.practice.weather, set: (v) => { p.practice.weather = v; again(); }, show: (v) => WEATHER[v].name }), () => (p.practice.weather === 'rain' ? '젖은 노면을 인터 타이어로 달린다.' : '마른 노면을 미디엄 타이어로 달린다.')),
    N(choice(host, { label: '조작 보조', values: presetOf(host.settings.assists) < 0 ? [0, 1, 2, 3, -1] : [0, 1, 2, 3], get: () => presetOf(host.settings.assists), set: (v) => { if (v >= 0) host.updateSettings({ assists: presetAssists(v, host.settings.assists) }); again(); }, show: (v) => (v < 0 ? '직접 설정' : PRESET[v].name) }), () => PRESET[presetOf(host.settings.assists)]?.note ?? '설정에서 하나씩 맞춘 상태.'),
    N(gearRow(c, again), () => gearNote(c)),
    N(steerRow(c, again), () => STEER[host.settings.steerBy][1]),
  ], notes);
  host.showCar(p.players[0].teamId, p.players[0].seat);
  const e = page('setup', '자유 연습', [H_MOVE, H_ADJ, H_OK, H_BACK], div('setup__l', list.el, start, list.note), venue.el);
  return { id: 'practice', el: e, pane: [33.5, 0], depth: 3, first: () => start, back: () => c.open(schoolPage(c, 'free')), start: () => start.click() };
}
export const gearNote = (c: Ctx) => (c.host.settings.assists.autoGear ? '차가 알아서 변속한다. 손으로 딱 맞춰 올리면 이보다 빠르다.' : 'E로 올리고 Q로 내린다. 램프 다섯 개가 다 켜졌을 때 올리면 자동보다 빠르다.');

// ───────────────────────── verdict
const HINT: Hint[] = [[['←', '→'], '✛', '이동'], H_OK, [['R'], 'Y', '다시']];
export function lessonResults(c: Ctx, s: SessionLike, x: LessonReport): Page {
  const { host } = c, run = x.run, l = run.lesson, r = run.result!, all = host.lessons(), no = LESSONS.indexOf(l) + 1, next = nextLesson(all, l.id), done = medalCount(all) === LESSONS.length;
  const retry = () => { host.uiSound('start'); host.restart(); };
  const again = button('다시', retry, r.medal ? '' : 'btn--main');
  const on = next ? button(`다음, ${next.name}`, () => { at = next.id; host.uiSound('start'); host.startRace(lessonRequest(c, next)); }, r.medal ? 'btn--main' : '') : button('자유 연습', () => { host.uiSound('select'); host.quitToMenu(); c.open(practicePage(c)); }, 'btn--main');
  const line = x.best && x.before ? `내 최고를 새로 썼다. 전에는 ${scoreText(l, x.before.score)}.` : x.best ? (done ? '이걸로 일곱 레슨에서 모두 메달을 땄다.' : '이 레슨의 첫 메달.') : r.medal && x.before ? `내 최고는 ${scoreText(l, x.before.score)}.` : r.medal ? '' : `${MEDAL_NAME.bronze}까지 ${short(l, r.score)}`;
  const e = teamVar(page('res ttres lres', null, HINT, div('res__l', div('res__head', div('res__where', `드라이빙 스쿨 ${no} / ${LESSONS.length}, ${l.name}`), el('h1', 'res__h', r.title), line ? el('p', 'res__line', line) : null),
    div('lres__adv', ...r.advice.map((a) => div('lres__a' + (a.good ? ' good' : ''), span('lres__lamp'), el('p', '', a.text)))),
    l.kind === 'pass' ? null : chart(run), div('res__acts', ...(r.medal ? [on, again] : [again, on]), button('스쿨로', () => { host.uiSound('back'); at = l.id; host.quitToMenu(); }))),
    div('ttres__r', r.medal ? bigMedal(r.medal) : null)), s.cars[0].team.id);
  return { id: 'results', el: e, pane: [44, 0, 0.93], depth: 1, first: () => (r.medal ? on : again), back: () => { at = l.id; host.quitToMenu(); }, key: (k) => { if (k.code === 'KeyR' && !k.repeat) { retry(); return true; } return false; } };
}
const short = (l: Lesson, v: number) => (l.kind === 'shift' ? `깨끗한 변속 ${l.medals[2] - v}번 모자랐다.` : l.kind === 'pass' ? '앞차 한 대가 남았다.' : !isFinite(v) || v <= l.medals[2] ? '필요한 건 깨끗한 한 번.' : `${(v - l.medals[2]).toFixed(2)}초 모자랐다.`);

/** speed along the road, mine over the instructor's: where the two part is where the time went */
function chart(run: LessonRun): HTMLElement {
  const W = 700, H = 176, x0 = 40, x1 = W - 8, y0 = 12, y1 = H - 26, me = run.me, ref = run.coach.trace, span_ = run.w.span, w = run.w;
  let top = 0, low = 999; for (const t of [me, ref]) for (let i = 0; i <= t.last; i++) { top = Math.max(top, t.u[i] * 3.6); low = Math.min(low, t.u[i] * 3.6); }
  const grid = top - low > 130 ? 100 : 50, hi = top + 10, lo = Math.max(0, low - 14), X = (p: number) => x0 + (p / span_) * (x1 - x0), Y = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
  const path = (t: Trace) => { let d = ''; for (let i = 0; i <= t.last && i * 2 <= span_; i += 2) d += `${d ? 'L' : 'M'}${X(i * 2).toFixed(1)} ${Y(t.u[i] * 3.6).toFixed(1)}`; return d; };
  let s = `<svg class="spd" viewBox="0 0 ${W} ${H}" role="img" aria-label="구간 속도, 나와 교관">`;
  for (let v = Math.ceil(lo / grid) * grid; v <= hi; v += grid) s += `<path class="spd__g" d="M${x0} ${Y(v).toFixed(1)}H${x1}"/><text class="spd__y" x="${x0 - 7}" y="${Y(v).toFixed(1)}" dy=".35em">${v}</text>`;
  if (w.corner) s += `<path class="spd__c" d="M${X(w.in).toFixed(1)} ${y1}V${y0}M${X(w.out).toFixed(1)} ${y1}V${y0}"/><text class="spd__x" x="${((X(w.in) + X(w.out)) / 2).toFixed(1)}" y="${H - 8}">${w.corner.number}번 코너</text>`;
  s += `<path class="spd__ref" d="${path(ref)}"/><path class="spd__me" d="${path(me)}"/><path class="spd__h" d=""/></svg>`;
  const box = raw(s, 'spd__svg'), read = new Txt(span('spd__read')), rest = '시속 km', svg = box.firstElementChild as SVGSVGElement, hair = svg.querySelector('.spd__h')!; read.set(rest);
  svg.addEventListener('pointermove', (ev) => {
    const b = svg.getBoundingClientRect(), p = clamp((((ev.clientX - b.left) / b.width) * W - x0) / (x1 - x0), 0, 1) * span_, a = Math.round(me.u[me.k(p)] * 3.6), q = Math.round(ref.u[ref.k(p)] * 3.6);
    hair.setAttribute('d', `M${X(p).toFixed(1)} ${y0}V${y1}`); read.set(`나 ${a}, 교관 ${q}`);
  });
  svg.addEventListener('pointerleave', () => { hair.setAttribute('d', ''); read.set(rest); });
  return div('spdbox', div('spd__top', span('spd__k spd__k--me', '나'), span('spd__k spd__k--ref', '교관'), read.el), box);
}

// ───────────────────────── while driving
/** left rail: what to do, what it takes, how it went so far */
export class LessonPanel {
  readonly el: HTMLElement; private best = new Txt(span('ttp__v')); private tries = new Txt(span('ttp__v')); private rows: HTMLElement[]; private shifts: HTMLElement[] = []; private n = -1; private t = -1;
  constructor(private run: LessonRun, private records: () => SchoolRecords, reset: string[]) {
    const l = run.lesson;
    this.rows = MEDALS.map((k, i) => div('ttp__m ttp__m--' + k, span('medal__lamp'), span('ttp__k', MEDAL_NAME[k]), span('ttp__v ttp__v--ko', need(l, i).replace('교관 ', ''))));
    if (l.kind === 'shift') for (let g = 1; g < 8; g++) this.shifts.push(div('shf', span('shf__g', `${g}→${g + 1}`), el('i'), span('shf__t', '')));
    this.el = div('ttp lsp', div('ttp__h', l.name), el('p', 'lsp__goal', l.goal), ...this.rows, div('ttp__m ttp__m--me', span('ttp__k', '내 최고'), this.best.el), div('ttp__m', span('ttp__k', '시도'), this.tries.el), this.shifts.length ? div('shfs', ...this.shifts) : null, div('lsp__r', keyOr(reset, 'Back'), '처음부터 다시'));
    this.record();
  }
  private record() { const l = this.run.lesson, r = this.records()[l.id], won = r?.medal ? MEDALS.indexOf(r.medal) : 9; this.best.set(r ? scoreText(l, r.score) : '없음'); this.rows.forEach((q, i) => q.classList.toggle('on', i >= won)); }
  update() {
    const q = this.run.shifts; if (this.run.tries !== this.t) { this.t = this.run.tries; this.tries.set(`${this.t}번째`); this.record(); }
    if (!this.shifts.length || q.length === this.n) return; this.n = q.length;
    this.shifts.forEach((e, i) => { const g = q.find((z) => z.gear === i + 1)?.grade; e.className = 'shf' + (g === undefined ? '' : ' ' + (g || 'early')); (e.lastChild as HTMLElement).textContent = g === undefined ? '' : { clean: '딱 맞음', ok: '조금 빨랐다', early: '빨랐다', late: '늦었다', '': '가속 없이' }[g]; });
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
    this.cue = div('cue', span('cue__q cue__q--brake', '지금', keyOr(k.brk.slice(0, 1), 'LT'), '브레이크'), span('cue__q cue__q--gas', '지금', keyOr(k.thr.slice(0, 1), 'RT'), '가속'), span('cue__q cue__q--down', keyOr(['Q'], 'LB'), '기어 내리기'), span('cue__q cue__q--boost', keyOr(k.boost, 'A'), '배터리')); this.cueC = new Cls(this.cue);
    const list: Kid[] = [it(k.thr, 'RT', '가속'), id === 'up' ? null : it(k.brk, 'LT', '브레이크'), it(k.steer, '왼쪽 스틱', '조향'), id === 'pass' ? it(k.boost, 'A', '배터리') : null, auto() ? null : it(['E'], 'RB', '기어 올리기'), auto() || id === 'up' ? null : it(['Q'], 'LB', '내리기')];
    this.keys = div('keys', ...list); this.keysOn = new Flag(this.keys, 'on');
  }
  event(e: { phase: string; n?: number }) {
    const run = this.run;
    if (e.phase === 'roll') { this.cls.set(''); this.num.set(''); this.text.set(run.lesson.goal); this.on.set(true); this.until = 0; }
    else if (e.phase === 'count') this.num.set(String(e.n));
    else if (e.phase === 'drive') { this.cls.set('go'); this.num.set(''); this.text.set('지금부터 내 차례'); this.until = this.now + 1; }
    else { const m = run.result!.medal; this.cls.set('m-' + (m ?? 'none')); this.num.set(''); this.text.set(m ? MEDAL_NAME[m] : run.result!.title); this.on.set(true); this.until = 0; }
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
  if (run.rival) { const g = run.rival.st.dist - run.v.st.dist; return [g > 0 ? `앞차 ${Math.max(0, Math.round(g - 5))}m` : '앞섰다', g > 0 ? 'mid' : 'fast']; }
  const d = run.delta; return isFinite(d) && run.p > 40 ? [`${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`, d < 0.05 ? 'fast' : 'slow'] : ['', 'none'];
}
/** free practice: laps of today and the one key that matters */
export class PracticePanel {
  readonly el: HTMLElement; private list = div('ttp__laps'); private best = new Txt(span('ttp__v')); private b = -1;
  constructor(private s: SessionLike, private c: CarState, reset: string[]) { this.el = div('ttp lsp', div('ttp__h', '자유 연습'), el('p', 'lsp__goal', s.track.def.nameKo), div('ttp__m ttp__m--me', span('ttp__k', '오늘 최고'), this.best.el), this.list, div('lsp__r', keyOr(reset, 'Back'), '코너 앞으로')); this.best.set('없음'); }
  lap(n: number, t: number, valid: boolean, best: boolean) { const r = div('ttp__l' + (best ? ' best' : '') + (valid ? '' : ' void'), span('ttp__n', String(n)), span('ttp__v', formatTime(t))); this.list.prepend(r); if (best) for (const q of this.list.children) if (q !== r) q.classList.remove('best'); while (this.list.children.length > 6) this.list.lastChild!.remove(); }
  update() { const b = this.s.laps[this.c.id].best; if (b !== this.b) { this.b = b; this.best.set(b > 0 ? formatTime(b) : '없음'); } }
}
