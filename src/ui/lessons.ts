import { missionsPage } from './missions';
import { licensePay } from '../game/career';
import { keyName } from '../input/bindings';
/** Driving school: the page with the lessons, the verdict after each run, free practice, and what the HUD shows while a lesson is driven. */
import type { CarState, SessionLike } from '../core/types';
import { clamp, formatTime } from '../core/math';
import { LESSONS, SCHOOL, planOf, type Lesson, type LessonMedal, type LessonRun, type Plan, type Trace } from '../sim/school';
import { circuitById, YARD } from '../track/circuits';
import { Track } from '../track/track';
import type { LessonReport, SchoolRecords } from './contract';
import type { Ctx } from './ctx';
import { Cls, Flag, Txt, div, el, lamps, raw, span, type Kid } from './dom';
import { keyOr, type KeySet } from './coach';
import { mapSvg, yardSvg } from './maps';
import { PIC } from './icons';
import { Venue, circuitRow, optionList, player, skyRow2 } from './menus';
import type { Page } from './nav';
import { bigMedal, H_BACK, H_OK, button, cap, goButton, page, teamVar, type Hint } from './parts';
import { finalePage, type FinaleView } from './finale';
import { gearRow, modeRow, steerRow } from './settings';
import { MEDAL_NAME } from './text';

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

// ───────────────────────── the corner, drawn from the real road and the instructor's own run
let road: Track | null = null; const plans = new Map<string, Plan>();
const planFor = (l: Lesson): Plan => { let p = plans.get(l.id); if (!p) { const wet=l.weather==='rain'; p=planOf((road ??= new Track(circuitById(SCHOOL))),l,wet ? .5 : 0,wet ? .44 : 0); plans.set(l.id, p); } return p; };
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
  const go = (l: Lesson) => { at = l.id; host.uiSound('select'); c.open(briefing(c,l)); };
  const show = (l: Lesson) => {
    const r = all[l.id]; at = l.id;
    side.replaceChildren(raw(lessonMap(l), 'lsn__svg'));
    txt.replaceChildren(el('h2', 'lsn__name', l.name), div('lsn__goal', l.goal), ladder(l, r ?? null), div('licPay',r?'취득 완료 · 기록 도전':'최초 취득  +'+licensePay+' CR'));
  };
  const rows = LESSONS.map((l, i) => {
    const r = all[l.id], e = div('lrow f' + (r ? ' lrow--' + r.medal : ''), span('lrow__no', String(i + 1)), span('lrow__k', l.name), span('lrow__v', r ? scoreText(l, r.score) : ''), span('lrow__m'));
    e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', `${l.name}${r ? ` ${MEDAL_NAME[r.medal!]}` : ''}`);
    e.addEventListener('focus', () => show(l)); e.addEventListener('mouseenter', () => e.focus({ preventScroll: true })); e.addEventListener('click', () => go(l));
    return e;
  });
  const place = (name: string, pic: string, first: boolean, map: () => string, focus_: string, f: () => void) => {
    const e = div('lrow lrow--free' + (first ? ' lrow--first' : '') + ' f', span('lrow__k', name), raw(pic, 'lrow__pic')); e.tabIndex = 0; e.setAttribute('role', 'button');
    e.addEventListener('focus', () => { at = focus_; side.replaceChildren(raw(map(), 'lsn__svg')); txt.replaceChildren(el('h2', 'lsn__name', name), div('lsn__goal', cap(keyName('reset')), '되감기')); });
    e.addEventListener('mouseenter', () => e.focus({ preventScroll: true })); e.addEventListener('click', f); return e;
  };
  // the open ground needs no choices: one press and the car stands on it
  const yard = place(YARD.nameKo, PIC.cone, true, yardSvg, 'yard', () => { at = 'yard'; host.uiSound('start'); host.startRace(practiceRequest(c, YARD.id, 'dry')); });
  const free = place('자유 연습', PIC.wheel, false, () => mapSvg(c.profile.practice.circuit, { pad: 60 }), 'free', () => { host.uiSound('select'); c.open(practicePage(c)); });
  free.addEventListener('focus', () => { at = 'free'; side.replaceChildren(raw(mapSvg(c.profile.practice.circuit, { pad: 60 }), 'lsn__svg')); txt.replaceChildren(el('h2', 'lsn__name', '자유 연습'), div('lsn__goal', cap(keyName('reset')), '되감기')); });
  free.addEventListener('mouseenter', () => free.focus({ preventScroll: true })); free.addEventListener('click', () => { host.uiSound('select'); c.open(practicePage(c)); });
  host.showCar(c.profile.players[0].teamId, c.profile.players[0].seat); host.stage('school');
  const e = page('setup lsn', '라이센스', [H_OK, H_BACK], div('lsn__l', ...rows, yard, free), div('lsn__r', side, txt));
  const i = focus === 'free' || focus === 'yard' ? -1 : Math.max(0, LESSONS.findIndex((l) => l.id === (focus || next?.id)));
  return { id: 'school', el: e, pane: [104, 0, 0.8], depth: 2, first: () => (i >= 0 ? rows[i] : focus === 'yard' ? yard : free), back: () => { at = ''; c.main(); } };
}
const why = {
  brake:'직선에서 먼저 속도를 줄여야 코너에서 차가 바깥으로 밀리지 않아요.',
  line:'큰 원을 그리면 덜 꺾고도 빨리 돌아요. 세 게이트의 가운데를 연결하세요.',
  exit:'코너를 빠져나갈 때 붙인 속도가 다음 직선 끝까지 이어져요.',
  pass:'앞차 뒤에서는 공기 저항이 줄어요. 가까워지면 옆으로 나와 추월하세요.',
  up:'너무 늦게 올리면 엔진 회전이 한계에 걸려 가속이 끊겨요.',
  down:'낮은 기어로 코너를 나가야 바로 가속할 수 있어요.',
  wet:'빗길에서는 타이어가 미끄러져 멈추는 데 더 긴 거리가 필요해요.',
};
function briefing(c:Ctx,l:Lesson):Page {
  const {host}=c, r=planFor(l).coach.trace, record=host.lessons()[l.id];
  const start=goButton('시험 시작',()=>{ host.uiSound('start'); host.startRace(lessonRequest(c,l)); });
  const map=raw(lessonMap(l),'demoMap'), line=map.querySelector<SVGPathElement>('.lmap__line')!;
  const marker=map.querySelector('.lmap__car')!, length=line.getTotalLength();
  const rival=l.id==='pass' ? marker.cloneNode(true) as SVGPathElement : null;
  if (rival) { marker.before(rival); rival.style.fill='var(--rain)'; }
  const info=div('demoInfo'), timer=el('i'), rule=l.kind==='shift'?'정확한 변속 3회 이상':l.kind==='pass'?'앞차보다 먼저 구간 통과':
    (l.kind==='gates'?'게이트 2개 이상 · ':'')+(r.time+l.medals[2]).toFixed(2)+'초 안에 완주';
  const keys=[['가속',keyName('up')],['제동',keyName('down')],['조향',keyName('left')+' '+keyName('right')]];
  if (l.id==='pass') keys.push(['배터리',keyName('boost')]);
  if (!(l.assists.autoGear??host.settings.assists.autoGear)) keys.push(['업',keyName('gearUp')],['다운',keyName('gearDown')]);
  const e=page('brief','라이센스',[H_OK,H_BACK],
    div('briefText',div('careerTag','TEST  0'+(LESSONS.indexOf(l)+1)+'   /   07'),el('h2','lsn__name',l.name),
      div('briefWhy',why[l.id]),div('briefHow',l.say),div('briefKeys',...keys.map(([name,key])=>span('',cap(key),name))),
      div('briefRule','통과 · '+rule),div('licPay',record?'취득 완료 · 기록 도전':'최초 취득  +'+licensePay+' CR'),start),
    div('demo',div('careerTag','주행 시범   /   출발 신호부터 직접 가속'),map,info,div('demoTime',timer)));
  let raf=0, t0=performance.now();
  const place=(m:Element,p:number,offset=0)=>{
    const a=line.getPointAtLength(length*p), b=line.getPointAtLength(length*p+3);
    m.setAttribute('transform','translate('+a.x+' '+a.y+') rotate('+Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+') translate(0 '+offset+')');
  };
  const animate=(now:number)=>{
    const t=Math.min(.995,((now-t0)%7000)/6200);
    let i=0; while (i<r.last && r.t[i]<t*r.time) i++;
    const p=Math.min(.99,i/r.last), braking=r.brk[i]>.15;
    place(marker,p);
    if (rival) place(rival,.107+.73*p,Math.min(1,Math.max(0,(p-.15)*9))*24);
    const shifted=r.gear[i]!==r.gear[Math.max(0,i-6)];
    const action=rival && p>.17 && p<.52?keyName('boost')+' 배터리':shifted&&l.id==='up'?keyName('gearUp')+' 기어 업':shifted&&l.id==='down'?keyName('gearDown')+' 기어 다운':braking?keyName('down')+' 브레이크':r.thr[i]>.2?keyName('up')+' 가속':'페달 떼기';
    info.textContent=action+'    /    '+r.gear[i]+'단    /    '+Math.round(3.6*r.u[i])+' km/h';
    info.style.color=braking?'#ff744c':'var(--green)'; timer.style.transform='scaleX('+t+')';
    raf=requestAnimationFrame(animate);
  };
  animate(t0);
  return {id:'brief',el:e,depth:3,pane:[105,0,.93],first:()=>start,start:()=>start.click(),back:()=>c.open(schoolPage(c,l.id)),leave:()=>cancelAnimationFrame(raf)};
}
const lessonRequest = (c: Ctx, l: Lesson) => ({ mode: 'school' as const, lesson: l.id, circuitId: SCHOOL, laps: 99, difficulty: c.host.settings.difficulty, weather: l.weather, grid: 1, cars: 1, players: [player(c, 0)] });
function ladder(l: Lesson, r: { medal: LessonMedal } | null): HTMLElement {
  const won = r?.medal ? MEDALS.indexOf(r.medal) : 9;
  return div('lsn__medals', ...MEDALS.map((k, i) => div(`medal medal--${k}` + (i >= won ? ' on' : ''), span('medal__lamp'), span('medal__n', need(l, i)))));
}

// ───────────────────────── free practice
const practiceRequest = (c: Ctx, circuitId: string, weather: 'dry' | 'rain') => ({ mode: 'practice' as const, circuitId, laps: 99, difficulty: c.host.settings.difficulty, weather, grid: 1, cars: 1, players: [{ ...player(c, 0), compound: weather === 'rain' ? 'I' as const : 'M' as const }] });
export function practicePage(c: Ctx): Page {
  const { host, profile: p } = c, venue = new Venue(host, 'timetrial', p.practice.circuit), again = () => { c.save(); list.sync(); };
  const start = goButton('스타트', () => { host.uiSound('start'); host.startRace(practiceRequest(c, p.practice.circuit, p.practice.weather === 'rain' ? 'rain' : 'dry')); });
  const list = optionList([
    circuitRow(c, () => p.practice.circuit, (v, way) => { p.practice.circuit = v; venue.show(v, way); again(); }, true),
    skyRow2(c, () => p.practice.weather === 'rain', (v) => { p.practice.weather = v ? 'rain' : 'dry'; again(); }), modeRow(c, again), gearRow(c, again), steerRow(c, again),
  ]);
  host.showCar(p.players[0].teamId, p.players[0].seat);
  const e = page('setup', '자유 연습', [H_OK, H_BACK], div('setup__l', list.el, start), venue.el);
  return { id: 'practice', el: e, pane: [33.5, 0], depth: 3, first: () => start, back: () => c.open(schoolPage(c, 'free')), start: () => start.click() };
}

// ───────────────────────── verdict

export function lessonFinale(c: Ctx, s: SessionLike, x: LessonReport): FinaleView {
  const { host } = c, run = x.run, l = run.lesson, r = run.result!, next = nextLesson(host.lessons(), l.id), won = !!r.medal;
  const again = () => { host.uiSound('start'); host.restart(); }, list = () => { host.uiSound('back'); at = l.id; host.quitToMenu(); };
  const on = next ? button(next.name, () => { at = next.id; host.quitToMenu(); c.open(briefing(c, next)); }, 'btn--main') : button('미션', () => { host.uiSound('select'); host.quitToMenu(); c.open(missionsPage(c)); }, 'btn--main');
  const study = l.kind === 'pass' ? null : button('분석', () => { host.uiSound('select'); c.open(analysis(c, s, x, () => c.open(view.page))); });
  const view: FinaleView = finalePage(c, {
    tier: r.medal, what: l.name + ' 라이센스', best: won && x.best && !!x.before, earned: x.earned, reason: won ? undefined : r.title,
    figure: won ? (l.kind === 'time' || l.kind === 'gates' ? { label: '교관과 차이', value: r.score, show: secs, from: r.score + 1.6 } : { label: l.kind === 'shift' ? '퍼펙트 시프트' : '추월', text: scoreText(l, r.score) }) : null,
    tips: won ? undefined : r.advice, acts: [...(won ? [on, button('다시', again)] : [button('다시', again, 'btn--main')]), ...(study ? [study] : []), button('목록', list)], back: list, again,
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
