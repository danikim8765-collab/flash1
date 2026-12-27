/** Loading, fly-by graphics, pause, results, replay bug. */
import { isRace, type GameMode, type SessionLike, type Standing, type WeatherMode } from '../core/types';
import { formatTime } from '../core/math';
import { COMPOUNDS } from '../data/teams';
import { circuitById } from '../track/circuits';
import type { ResultsExtra } from './contract';
import type { Ctx } from './ctx';
import { Txt, div, el, lamps, raw, reducedMotion, setLamps, span, type Kid } from './dom';
import { ICON, skyIcon } from './icons';
import { GLIDE, SNAP, pop, roll } from './motion';
import { mapSvg } from './maps';
import type { Page } from './nav';
import { H_ALL, H_MOVE, H_OK, bigMedal, button, emblem, fit, goButton, hints, page, teamLogo, teamVar, tyreDot, type Hint } from './parts';
import { seasonTyre, standingsTable } from './menus';
import { lessonById } from '../sim/school';
import { MEDAL_NAME, WEATHER, difficultyName, gapText, josa, skyName, rainOdds } from './text';

// ───────────────────────── loading
const TIPS = [
  '브레이크는 코너 앞 직선에서 끝낸다. 꺾으면서 밟으면 앞이 밀려난다.',
  '앞차 바로 뒤에서는 코너가 어렵고 직선이 쉽다. 직선 끝을 노리자.',
  '신호등은 다섯 개가 켜지고 한꺼번에 꺼진다. 꺼진 뒤에 밟는다.',
  '비가 내리기 시작하면 주행선이 가장 늦게 젖는다.',
  '타이어는 절반이 닳을 때까지 버티다가 끝에서 갑자기 무너진다.',
  '인터는 마른 노면에서 금방 닳는다. 비가 그치면 서두르자.',
  '배터리는 브레이크를 밟을 때 다시 찬다.',
  '앞차와 1초 안쪽이면 직선에서 DRS가 열린다.',
  '피트에 들어가면 약 20초를 잃는다. 그만큼 더 빨라질 수 있을 때 들어간다.',
  '문 닫는 남자 브레산을 안쪽으로 제치려면 두 번 속여야 한다.',
];
const MODE: Record<GameMode, string> = { gp: '그랑프리', season: '시즌', timetrial: '타임 어택', duel: '2인 대결', practice: '자유 연습', school: '드라이빙 스쿨' };
export class Loading {
  readonly el: HTMLElement;
  private l = lamps(5, 'load__lamps'); private label = new Txt(span('load__label')); private road: SVGPathElement | null; private p = 0;
  constructor(circuitId: string, cfg: { mode: GameMode; laps: number; weather: WeatherMode; lesson?: string }) {
    const d = circuitById(circuitId), name = div('load__name', d.name), map = raw(mapSvg(circuitId, { drs: false, corners: false, pad: 60 }), 'load__map');
    this.road = map.querySelector('.map__road');
    const facts = !isRace(cfg.mode) ? [MODE[cfg.mode], ...(cfg.lesson ? [cfg.lesson] : [])] : [MODE[cfg.mode], `${cfg.laps}랩`, WEATHER[cfg.weather].name];
    const fits = div('load__fit', name), sub = div('load__sub', el('strong', '', d.nameKo), ...facts.map((f) => span('', f))), foot = div('load__foot', this.l, this.label.el, el('p', 'load__tip', TIPS[Math.floor(Math.random() * TIPS.length)]));
    map.dataset.in = 'r'; fits.dataset.in = 'r'; sub.dataset.in = 'r'; foot.dataset.in = 'u';
    // light running past: the compositor keeps it going while the circuit is being built
    this.el = div('scr load poster--' + d.theme, div('load__run', el('i'), el('i'), el('i'), el('i'), el('i'), el('i')), div('load__shade'), map, div('load__txt', fits, sub), foot);
    fit(name, 9);
    this.set(0, '준비 중');
  }
  set(p: number, label: string) {
    this.p = Math.max(this.p, p); this.label.set(label);
    if (this.road) this.road.style.strokeDashoffset = String(1 - Math.min(1, this.p));
    setLamps(this.l, this.p >= 1 ? 0 : Math.min(5, Math.floor(this.p * 5 + 0.35)));
    this.el.classList.toggle('done', this.p >= 1);
  }
}

// ───────────────────────── fly-by
export function introPage(c: Ctx, s: SessionLike): Page {
  const d = s.track.def, cfg = s.config, w = s.weather, tt = !isRace(cfg.mode);
  const name = div('intro__name', d.name);
  const rainy = w.forecast.some((q) => q > 0.05);
  const sky = skyName(w, d.night), outlook = cfg.weather === 'dry' || (!rainy && w.wet < 0.05 && cfg.weather !== 'dynamic') ? '비 소식 없음' : w.rain > 0.05 ? `노면 ${Math.round(w.wetLine * 100)}% 젖음` : w.nextKind === 'rain' && isFinite(w.nextChange) ? (w.nextChange > 180 ? '비 예보' : '곧 비') : rainOdds(d.rainChance);
  const plate = div('intro__plate poster--' + d.theme, div('intro__fit', name), div('intro__sub', el('strong', '', d.nameKo), ...(tt ? ['타임 어택'] : [`${cfg.laps}랩`, `${(s.track.length / 1000).toFixed(3)} km`, difficultyName(cfg.difficulty)]).map((t) => span('', t))));
  const sk = div('intro__sky', raw(ICON[skyIcon(w.rain, w.cloud, d.night)], 'intro__ico'), span('intro__s1', sky), span('intro__s2', outlook));
  const grid = tt ? null : div('sgrid', ...s.standings.map((st, i) => {
    const car = s.cars[st.car], me = car.player >= 0;
    const g = teamVar(div('sgrid__c' + (me ? ' me' : ''), span('sgrid__p', String(i + 1)), span('sgrid__bar'), span('sgrid__code', car.driver.code), tyreDot(car.compound)), car.team.id);
    g.style.setProperty('--col', String(Math.floor(i / 2))); g.style.setProperty('--row', String(i % 2)); g.style.setProperty('--i', String(i));
    return g;
  }));
  if (grid) { grid.style.setProperty('--cols', String(Math.ceil(s.standings.length / 2))); }
  plate.dataset.in = 'l'; sk.dataset.in = 'l'; sk.dataset.at = '70';
  const e = div('scr intro', div('intro__top', plate, sk), grid, hints([[['Enter', 'Space'], 'A', '바로 출발선으로'], [['Esc'], 'Start', '일시정지']]));
  fit(name, 4.6);
  return { id: 'intro', el: e, start: () => c.host.skip(), key: (k) => { if (k.repeat) return false; if (k.code === 'Space' || k.code === 'Enter') { c.host.uiSound('select'); c.host.skip(); return true; } return false; } };
}

// ───────────────────────── pause
/** coming back from settings or controls lands on the row that led there */
const lastRow = new WeakMap<object, number>();
export function pausePage(c: Ctx, s: SessionLike | null, again: () => void): Page {
  const { host } = c; let armed: HTMLElement | null = null; const at = s ? (lastRow.get(s) ?? 0) : 0, alone = s?.config.mode === 'school' || s?.config.mode === 'practice';
  const rows: [string, () => void, string?][] = [
    ['계속 달리기', () => host.resume()],
    ['설정', () => { if (s) lastRow.set(s, 1); c.settings(again); }],
    ['조작법', () => { if (s) lastRow.set(s, 2); c.controls(again); }],
    // alone on the road there is nothing to lose, so nothing to ask
    ['처음부터 다시', () => host.restart(), alone ? undefined : '정말 다시 시작할까?'],
    [alone ? '스쿨로 나가기' : '메뉴로 나가기', () => host.quitToMenu(), alone ? undefined : '이 레이스를 포기할까?'],
  ];
  const list = div('main__list', ...rows.map(([k, f, ask]) => {
    const kEl = span('mrow__k', k), r = div('mrow f', span('mrow__s'), span('mrow__lamp'), kEl); r.tabIndex = 0; r.setAttribute('role', 'button');
    r.addEventListener('click', () => {
      if (ask && armed !== r) { armed = r; r.classList.add('ask'); kEl.textContent = ask; host.uiSound('toggle'); return; }
      host.uiSound('select'); f();
    });
    r.addEventListener('blur', () => { if (armed === r) { armed = null; r.classList.remove('ask'); kEl.textContent = k; } });
    return r;
  }));
  const info: Kid[] = [];
  if (s) {
    const d = s.track.def, me = s.cars.filter((q) => q.player >= 0).sort((a, b) => a.player - b.player);
    info.push(div('pause__where', d.nameKo));
    for (const car of me) {
      const st = s.standings.find((q) => q.car === car.id)!, tt = !isRace(s.config.mode);
      if (s.config.mode === 'school') { info.push(div('pause__me', span('pause__v', lessonById(s.config.lesson).name))); continue; }
      info.push(teamVar(div('pause__me', span('stand__bar'), span('pause__code', car.driver.code), tt ? span('pause__v', formatTime(s.laps[car.id].best)) : span('pause__v', `${st.pos}위`), span('pause__s', tt ? '베스트' : `${Math.min(s.config.laps, Math.max(1, car.lap + 1))} / ${s.config.laps}랩`)), car.team.id));
    }
  }
  const e = page('pause', '일시정지', [H_MOVE, H_OK, [['Esc'], 'B', '계속 달리기']], div('pause__info', ...info), list);
  return { id: 'pause', el: e, pane: [35, 0], depth: 1, first: () => { if (s) lastRow.delete(s); return list.children[at] as HTMLElement; }, back: () => host.resume(), start: () => host.resume() };
}

// ───────────────────────── results
export function resultsPage(c: Ctx, s: SessionLike, x: ResultsExtra): Page {
  return s.config.mode === 'timetrial' ? ttResults(c, s, x) : raceResults(c, s, x);
}
const HINT: Hint[] = [[['←', '→'], '✛', '이동'], H_OK];
function raceResults(c: Ctx, s: SessionLike, x: ResultsExtra): Page {
  const { host } = c, st = s.standings, lead = st[0], duel = s.config.mode === 'duel';
  const fast = st.reduce<Standing | null>((b, q) => (q.bestLap > 0 && (!b || q.bestLap < b.bestLap) ? q : b), null);
  const gap = (q: Standing) => (s.cars[q.car].retired ? '리타이어' : q === lead ? raceTime(q.finishTime) : q.lapsDown > 0 ? `+${q.lapsDown}랩` : `+${q.gapLeader < 60 ? Math.max(0.001, q.gapLeader).toFixed(3) : raceTime(q.gapLeader)}`);
  // a duel puts the two friends on the steps instead of the top three
  const pair = st.filter((q) => s.cars[q.car].player >= 0), steps = duel && pair.length === 2 ? [...pair].sort((a, b) => s.cars[a.car].player - s.cars[b.car].player) : [1, 0, 2].filter((i) => st[i]).map((i) => st[i]);
  const podium = div('podium' + (duel ? ' podium--duel' : ''), ...steps.map((q) => {
    const i = st.indexOf(q), car = s.cars[q.car], t = car.team, step = duel ? (q === pair[0] ? 1 : 3) : i + 1;
    return teamVar(div(`pod pod--${step}` + (car.player >= 0 && !duel ? ' me' : ''), teamLogo(t, undefined, 'pod__logo'), div('pod__code', car.driver.code), div('pod__name', car.driver.nameKo), div('pod__gap', gap(q)), div('pod__block', span('pod__no', String(i + 1)))), t.id);
  }));
  podium.dataset.in = '-'; for (const p of podium.children) (p as HTMLElement).dataset.in = 'u';
  steps.forEach((q, i) => { (podium.children[i] as HTMLElement).dataset.at = String([420, 330, 240][Math.min(2, duel ? pair.indexOf(q) : st.indexOf(q))]); });
  const anyPts = x.points.some((p) => p > 0);
  const table = div('rtab' + (anyPts ? '' : ' rtab--nopts'), div('rtab__r rtab__h', span('', ''), span('', '변동'), span(''), span('', '드라이버'), span(''), span('', '타이어'), span('', '베스트 랩'), span('', '차이'), anyPts ? span('', '포인트') : null),
    ...st.map((q, i) => {
      const car = s.cars[q.car], ch = q.startPos - (i + 1), pts = x.points[i] ?? 0;
      return teamVar(div('rtab__r' + (car.player >= 0 ? ' me' : '') + (car.retired ? ' out' : ''), span('rtab__p', String(i + 1)),
        span('rtab__d ' + (ch > 0 ? 'up' : ch < 0 ? 'dn' : ''), ch ? `${ch > 0 ? '▲' : '▼'}${Math.abs(ch)}` : '–'), span('rtab__bar'), span('rtab__c', car.driver.code),
        span('rtab__n', car.driver.nameKo, q.penalty ? span('rtab__pen', `+${q.penalty}초`) : null),
        span('rtab__t', ...car.pit.history.slice(-4).map((h) => tyreDot(h.compound))), span('rtab__b' + (q === fast ? ' fast' : ''), q.bestLap ? formatTime(q.bestLap) : '-'), span('rtab__g', gap(q)), anyPts ? points(pts, i) : null), car.team.id);
    }));
  const mine = st.filter((q) => s.cars[q.car].player >= 0).sort((a, b) => s.cars[a.car].player - s.cars[b.car].player);
  const head = duel ? duelHead(s, mine) : soloHead(host, s, mine[0], x);
  const season = s.config.mode === 'season' ? x.season : null;
  const acts = div('res__acts');
  const goMenu = button('메뉴로', () => { host.uiSound('back'); host.quitToMenu(); });
  const again = season ? null : button('다시 달리기', () => { host.uiSound('start'); host.restart(); }, 'btn--main');
  const rep = x.canReplay ? button('하이라이트 보기', () => { host.uiSound('select'); host.watchReplay(); }) : null;
  const e = page('res', null, HINT, div('res__l', div('res__head', div('res__where', s.track.def.nameKo), head), podium, acts), table);
  let first: HTMLElement;
  if (season) {
    const next = button('시즌 순위', () => { host.uiSound('select'); step2(); }, 'btn--main'); first = next;
    acts.append(next, ...(rep ? [rep] : []));
    const step2 = () => {
      const last = season.done, nx = last ? null : circuitById(season.rounds[season.round]);
      const tyre = last ? null : seasonTyre(c, season.round);
      const go = last ? goButton('시즌 마치기', () => { host.uiSound('start'); host.quitToMenu(); c.season(); }) : goButton(`${nx!.nameKo}${josa(nx!.nameKo, '으로', '로').slice(nx!.nameKo.length)} 이동`, () => { host.uiSound('start'); host.nextSeasonRace(tyre!.get()); });
      const menu = button('메뉴로', () => { host.uiSound('back'); host.quitToMenu(); });
      const before = new Map(st.map((q, i) => [s.cars[q.car].driver.id, x.points[i] ?? 0]));
      const drv = standingsTable(season, 'drivers');
      const e2 = page('res res--season', null, last ? HINT : [H_ALL, H_OK], div('res__l', div('res__head', div('res__where', last ? '시즌 종료' : `${season.round} / ${season.rounds.length} 라운드까지`), el('h1', 'res__h', '시즌 순위')), nx ? div('res__next', span('', '다음 서킷'), el('strong', '', nx.nameKo), raw(mapSvg(nx.id, { corners: false, drs: false, pad: 40 }), 'res__nmap')) : null, tyre?.el ?? null, div('res__acts', go, menu)),
        div('hub__m', el('h2', 'hub__h', '드라이버'), drv), div('hub__r', el('h2', 'hub__h', '팀'), standingsTable(season, 'teams')));
      [...season.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, 20).forEach((q, i) => { const g = before.get(q.id); if (g) drv.children[i].querySelector('.stand__w')!.textContent = `+${g}`; });
      c.open({ id: 'results', el: e2, pane: PANE, depth: 2, first: () => go }); reorder(drv, season, before);
    };
  } else { first = again!; acts.append(again!, ...(rep ? [rep] : []), goMenu); }
  return { id: 'results', el: e, pane: PANE, depth: 1, first: () => first };
}
/** the tables stand on a dark pane with the usual slant; the car drives on beside it */
const PANE: Page['pane'] = [0, 50, 0.93];
const points = (n: number, row: number) => { const e = span('rtab__pt'); if (n) roll(e, n, (v) => `+${Math.round(v)}`, { ms: 420, delay: 420 + row * 34 }); return e; };
/** the championship as it stood before, then everybody moves to where the race has put them */
function reorder(t: HTMLElement, s: NonNullable<ResultsExtra['season']>, won: Map<string, number>) {
  if (reducedMotion()) return;
  const now = [...s.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins), old = [...now].sort((a, b) => b.points - (won.get(b.id) ?? 0) - a.points + (won.get(a.id) ?? 0));
  const rows = [...t.children] as HTMLElement[], h = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : 0;
  now.slice(0, rows.length).forEach((d, i) => {
    const e = rows[i], g = won.get(d.id) ?? 0, by = old.indexOf(d) - i, v = e.querySelector('.stand__v');
    if (by) e.animate([{ transform: `translateY(${by * h}px)` }, { transform: 'none' }], { duration: 700, delay: 620, easing: GLIDE, fill: 'backwards' });
    if (by > 0) e.style.zIndex = '1'; if (g && v) { roll(v, d.points, (x) => String(Math.round(x)), { from: d.points - g, ms: 520, delay: 380 }); window.setTimeout(() => pop(v, 1.35), 900); }
  });
}
/** from the place on the grid to the place at the flag */
function climb(host: Ctx['host'], e: HTMLElement, from: number, to: number, end: string) {
  if (reducedMotion() || from === to) { e.textContent = end; pop(e, 1.5, 460); host.uiSound('slam'); return e; }
  const ms = Math.min(760, 260 + Math.abs(from - to) * 70); let at = from;
  roll(e, to, (v) => { const n = Math.round(v); if (n !== at) { at = n; if (n !== to) host.uiSound('count'); else { e.animate([{ scale: '1.32' }, { scale: '1' }], { duration: 460, easing: SNAP }); host.uiSound('slam'); } } return n === to ? end : `${n}위`; }, { from, ms, delay: 120 }); return e;
}
function soloHead(host: Ctx['host'], s: SessionLike, me: Standing, x: ResultsExtra): HTMLElement {
  const car = s.cars[me.car], g = x.gained.find((q) => q.slot === car.player), diff = g ? g.from - g.to : me.startPos - me.pos;
  const line = car.retired ? '완주하지 못했다.' : me.pos === 1 ? (diff > 0 ? `${me.startPos}번째에서 출발해 맨 앞에서 끝냈다.` : '맨 앞에서 출발해 맨 앞에서 끝냈다.') : diff > 0 ? `${me.startPos}번째에서 출발해 ${diff}대를 제쳤다.` : diff < 0 ? `출발 순위보다 ${-diff}자리 떨어졌다.` : '출발한 자리를 지켰다.';
  const h = el('h1', 'res__h' + (me.pos === 1 ? ' win' : '')), end = car.retired ? '리타이어' : me.pos === 1 ? '우승' : `${me.pos}위`; h.dataset.in = 'l';
  if (car.retired) h.textContent = end; else climb(host, h, me.startPos, me.pos, end);
  return div('res__hd', h, el('p', 'res__line', line));
}
function duelHead(s: SessionLike, m: Standing[]): HTMLElement {
  const [a, b] = m[0].pos < m[1].pos ? m : [m[1], m[0]], ca = s.cars[a.car], margin = b.finishTime && a.finishTime ? b.finishTime + b.penalty - a.finishTime - a.penalty : 0;
  return div('res__hd', el('h1', 'res__h win', `${ca.driver.nameKo} 승리`), el('p', 'res__line', margin > 0 ? `${margin.toFixed(3)}초 차이. ${a.pos}위와 ${b.pos}위로 들어왔다.` : `${a.pos}위와 ${b.pos}위로 들어왔다.`));
}
const raceTime = (t: number) => (t >= 3600 ? `${Math.floor(t / 3600)}:${formatTime(t % 3600).padStart(9, '0')}` : formatTime(t));

function ttResults(c: Ctx, s: SessionLike, x: ResultsExtra): Page {
  const { host } = c, car = s.cars.find((q) => q.player >= 0)!, lap = s.laps[car.id], id = s.track.def.id, m = host.medalTimes(id), wet = s.config.weather !== 'dry', rec = host.records(id, s.config.weather);
  const again = button('다시 도전', () => { host.uiSound('start'); host.restart(); }, 'btn--main');
  const next = lap.best ? ([2, 1, 0] as const).find((i) => lap.best > m[i]) : undefined;
  const line = !lap.best ? '유효한 랩이 없다. 흰 선 안쪽을 지키면 기록이 남는다.' : x.newRecord ? `${wet ? '젖은 노면' : '내'} 최고 기록을 새로 썼다. 다음 고스트는 방금 그 랩이다.` : rec ? `${wet ? '젖은 노면' : '내'} 최고 기록 ${formatTime(rec.best)}까지 ${(lap.best - rec.best).toFixed(3)}초.` : '';
  const best = el('h1', lap.best ? 'ttres__t' : 'res__h', '기록 없음'); if (lap.best) roll(best, lap.best, (v) => formatTime(v), { from: lap.best + 3, ms: 640, delay: 80 }); best.dataset.in = 'l';
  const e = teamVar(page('res ttres', null, HINT, div('res__l', div('res__head', div('res__where', `${s.track.def.nameKo} 타임 어택${wet ? ', 젖은 노면' : ''}`), best, el('p', 'res__line', line)),
    div('ttres__sec', ...[0, 1, 2].map((i) => div('ttres__s', span('', `섹터 ${i + 1}`), el('strong', '', lap.bestSectors[i] ? lap.bestSectors[i].toFixed(3) : '-')))),
    div('medals', ...(['gold', 'silver', 'bronze'] as const).map((k, i) => div(`medal medal--${k}` + (lap.best && lap.best <= m[i] ? ' on' : ''), span('medal__lamp'), span('medal__k', MEDAL_NAME[k]), span('medal__t', formatTime(m[i])), next === i ? span('medal__need', gapText(lap.best - m[i])) : null))),
    div('res__acts', again, button('메뉴로', () => { host.uiSound('back'); host.quitToMenu(); }))),
    div('ttres__r', x.medal ? bigMedal(x.medal) : null, raw(mapSvg(id, { corners: false }), 'ttres__map'))), car.team.id);
  return { id: 'results', el: e, pane: TPANE, depth: 1, first: () => again };
}
const TPANE: Page['pane'] = [44, 0, 0.93];

// ───────────────────────── replay bug
export class ReplayBar {
  private cap = new Txt(span('rply__cap'));
  readonly el = div('scr rply', div('rply__bug', emblem('rply__em'), span('rply__t', '하이라이트')), div('rply__foot', this.cap.el, hints([[['Space'], 'A', '건너뛰기']])));
  set(t: string) { this.cap.set(t); }
}
void COMPOUNDS;
