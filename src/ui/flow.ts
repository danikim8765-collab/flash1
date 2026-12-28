/** Loading, fly-by graphics, pause, results, replay bug. */
import { isRace, type GameMode, type SessionLike, type Standing, type WeatherMode } from '../core/types';
import { formatTime } from '../core/math';
import { COMPOUNDS, teamById } from '../data/teams';
import { circuitById } from '../track/circuits';
import type { ResultsExtra } from './contract';
import type { Ctx } from './ctx';
import { Txt, div, el, lamps, raw, reducedMotion, setLamps, span, type Kid } from './dom';
import { ICON, skyIcon } from './icons';
import { GLIDE, SNAP, pop, roll } from './motion';
import { mapSvg } from './maps';
import type { Page } from './nav';
import { H_OK, bigMedal, button, emblem, fit, goButton, hints, page, purse, teamLogo, teamVar, tyreDot, type Hint } from './parts';
import { slab } from './finale';
import { standingsTable } from './season';
import { newsLine } from './story';
import { crewRow } from './crew';
import { lessonById } from '../sim/school';
import { WEATHER, difficultyName, gapText, signed, skyName, rainOdds } from './text';

// ───────────────────────── loading
const MODE: Record<GameMode, string> = { gp: '그랑프리', season: '시즌', timetrial: '타임 어택', duel: '2인 대결', practice: '자유 연습', school: '라이센스', mission:'미션' };
/** what the film adds, act by act */
const ACTS = ['도형', '재질', '노면 반사', '조명', '색 보정'];
/**
 * The way into a race. With the film (film/index.ts) the page is only a frame for it: the act that is being added, the speed, five
 * lamps and a bar in five pieces. Without it, the circuit's poster.
 */
export class Loading {
  readonly el: HTMLElement;
  private l = lamps(5, 'load__lamps'); private road: SVGPathElement | null; private p = 0; private x = 0; private act = -1;
  private stage = div('act'); private kmh = new Txt(span('')); private bars: HTMLElement[] = [];
  constructor(circuitId: string, cfg: { mode: GameMode; laps: number; weather: WeatherMode; lesson?: string }, private film = false) {
    const d = circuitById(circuitId), name = div('load__name', d.name), map = raw(mapSvg(circuitId, { drs: false, corners: false, pad: 60 }), 'load__map');
    this.road = map.querySelector('.map__road');
    const facts = !isRace(cfg.mode) ? [MODE[cfg.mode], ...(cfg.lesson ? [cfg.lesson] : [])] : [MODE[cfg.mode], `${cfg.laps}랩`, WEATHER[cfg.weather]];
    const fits = div('load__fit', name), sub = div('load__sub', el('strong', '', d.nameKo), ...facts.map((f) => span('', f)));
    const speed = div('load__kmh', this.kmh.el, el('small', '', 'KM/H')), bar = div('load__bar', ...ACTS.map(() => { const i = el('i'); this.bars.push(i); return el('b', '', i); })), foot = div('load__foot', bar, speed, this.l);
    map.dataset.in = 'r'; fits.dataset.in = 'r'; sub.dataset.in = 'r'; foot.dataset.in = 'u';
    // light running past: the compositor keeps it going while the circuit is being built
    this.el = div('scr load poster--' + d.theme + (film ? ' load--film' : ''), div('load__run', el('i'), el('i'), el('i'), el('i'), el('i'), el('i')), div('load__shade'), map, this.stage, div('load__txt', fits, sub), foot);
    if (film) foot.insertBefore(sub, this.l); else fit(name, 9);
    this.set(0, '준비 중');
  }
  set(p: number, label: string) {
    this.p = Math.max(this.p, p); this.el.setAttribute('aria-label', label);
    if (this.road) this.road.style.strokeDashoffset = String(1 - Math.min(1, this.p));
    if (this.film) { this.fill(this.act < 0 || this.p>=1 ? this.p : 0); return; }
    setLamps(this.l, this.p >= 1 ? 0 : Math.min(5, Math.floor(this.p * 5 + 0.35)));
    this.el.classList.toggle('done', this.p >= 1);
  }
  /** the film's first picture is on the screen */
  roll() { this.el.classList.add('rolling'); this.tick(0, 0, 0); }
  /** the bar in five pieces: the loading itself until the film rolls, then the film. It never runs back */
  private fill(x: number) { if (x <= this.x) return; this.x = x; this.bars.forEach((b, i) => { b.style.transform = `scaleX(${Math.min(1, Math.max(0, x * 5 - i)).toFixed(3)})`; }); }
  tick(act: number, kmh: number, x: number) {
    if (kmh) this.kmh.set(String(Math.round(kmh))); this.fill(x);
    if (act === this.act) return; this.act = act; setLamps(this.l, act + 1);
    const old = this.stage.firstElementChild as HTMLElement | null, e = div('act__in', div('act__n', el('b', '', String(act + 1)), `/${ACTS.length}`), div('act__t', ACTS[act]));
    this.stage.replaceChildren(e); if (old) { this.stage.append(old); old.className = 'act__in out'; old.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(3rem)', opacity: 0 }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).onfinish = () => old.remove(); }
    e.animate([{ clipPath: 'polygon(0 0, 0 0, -14% 100%, -14% 100%)', transform: 'translateX(-2.4rem)' }, { clipPath: 'polygon(0 0, 114% 0, 100% 100%, -14% 100%)', transform: 'none' }], { duration: 380, delay: old ? 70 : 0, easing: GLIDE, fill: 'backwards' });
  }
  plain() { if (!this.film) return; this.film = false; this.el.classList.remove('load--film', 'rolling'); this.el.querySelector('.load__txt')!.append(this.el.querySelector('.load__sub')!); fit(this.el.querySelector('.load__name')!, 9); this.set(this.p, '준비 중'); }
}

// ───────────────────────── fly-by
export function introPage(c: Ctx, s: SessionLike): Page {
  const d = s.track.def, cfg = s.config, w = s.weather, tt = !isRace(cfg.mode);
  const name = div('intro__name', d.name);
  const rainy = w.forecast.some((q) => q > 0.05);
  const sky = skyName(w, d.night), outlook = cfg.weather === 'dry' || (!rainy && w.wet < 0.05 && cfg.weather !== 'dynamic') ? '' : w.rain > 0.05 ? `노면 ${Math.round(w.wetLine * 100)}%` : w.nextKind === 'rain' && isFinite(w.nextChange) ? (w.nextChange > 180 ? '비 예보' : '곧 비') : `비 ${rainOdds(d.rainChance)}`;
  const plate = div('intro__plate poster--' + d.theme, div('intro__fit', name), div('intro__sub', el('strong', '', d.nameKo), ...(tt ? ['타임 어택'] : [`${cfg.laps}랩`, `${(s.track.length / 1000).toFixed(3)} km`, difficultyName(cfg.difficulty)]).map((t) => span('', t))));
  const sk = div('intro__sky', raw(ICON[skyIcon(w.rain, w.cloud, d.night)], 'intro__ico'), span('intro__s1', sky), outlook ? span('intro__s2', outlook) : null);
  const grid = tt ? null : div('sgrid', ...s.standings.map((st, i) => {
    const car = s.cars[st.car], me = car.player >= 0;
    const g = teamVar(div('sgrid__c' + (me ? ' me' : ''), span('sgrid__p', String(i + 1)), span('sgrid__bar'), span('sgrid__code', car.driver.code), tyreDot(car.compound)), car.team.id);
    g.style.setProperty('--col', String(Math.floor(i / 2))); g.style.setProperty('--row', String(i % 2)); g.style.setProperty('--i', String(i));
    return g;
  }));
  if (grid) { grid.style.setProperty('--cols', String(Math.ceil(s.standings.length / 2))); }
  plate.dataset.in = 'l'; sk.dataset.in = 'l'; sk.dataset.at = '70';
  const e = div('scr intro', div('intro__top', plate, sk), grid, hints([[['Enter'], 'A', '스킵']]));
  fit(name, 4.6);
  return { id: 'intro', el: e, start: () => c.host.skip(), key: (k) => { if (k.repeat) return false; if (k.code === 'Space' || k.code === 'Enter') { c.host.uiSound('select'); c.host.skip(); return true; } return false; } };
}

// ───────────────────────── pause
/** coming back from settings or controls lands on the row that led there */
const lastRow = new WeakMap<object, number>();
export function pausePage(c: Ctx, s: SessionLike | null, again: () => void): Page {
  const { host } = c; let armed: HTMLElement | null = null; const at = s ? (lastRow.get(s) ?? 0) : 0, alone = s?.config.mode === 'school' || s?.config.mode === 'practice';
  const rows: [string, () => void, string?][] = [
    ['계속', () => host.resume()],
    ...(s?.config.mode === 'school' ? [['시범', () => host.showDemo()] as [string, () => void]] : []),
    ['설정', () => { if (s) lastRow.set(s, 1); c.settings(again); }],
    ['조작', () => { if (s) lastRow.set(s, 2); c.controls(again); }],
    ['도움말', () => { if (s) lastRow.set(s, 3); c.help(again); }],
    // alone on the road there is nothing to lose, so nothing to ask
    ['재시작', () => host.restart(), alone ? undefined : '정말 재시작?'],
    host.keeps() ? ['저장하고 나가기', () => host.quitToMenu()] : ['나가기', () => host.quitToMenu(), alone ? undefined : '정말 나가기?'],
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
      info.push(teamVar(div('pause__me', span('stand__bar'), span('pause__code', car.driver.code), tt ? s.track.inner ? null : span('pause__v', formatTime(s.laps[car.id].best)) : span('pause__v', `P${st.pos}`), span('pause__s', tt ? '' : `${Math.min(s.config.laps, Math.max(1, car.lap + 1))}/${s.config.laps}랩`)), car.team.id));
    }
  }
  const e = page('pause', '일시정지', [H_OK, [['Esc'], 'B', '계속']], div('pause__info', ...info), list);
  return { id: 'pause', el: e, pane: [35, 0], depth: 1, first: () => { if (s) lastRow.delete(s); return list.children[at] as HTMLElement; }, back: () => host.resume(), start: () => host.resume() };
}

// ───────────────────────── results
export function resultsPage(c: Ctx, s: SessionLike, x: ResultsExtra): Page {
  return s.config.mode === 'timetrial' ? ttResults(c, s, x) : raceResults(c, s, x);
}
const HINT: Hint[] = [H_OK];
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
  const table = div('rtab' + (anyPts ? '' : ' rtab--nopts'), div('rtab__r rtab__h', span(''), span(''), span(''), span(''), span(''), span(''), span('', '베스트'), span('', '차이'), anyPts ? span('', '점수') : null),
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
  const goMenu = button('메뉴', () => { host.uiSound('back'); host.quitToMenu(); });
  const again = season ? null : button('한 판 더', () => { host.uiSound('start'); host.restart(); }, 'btn--main');
  const rep = x.canReplay ? button('하이라이트', () => { host.uiSound('select'); host.watchReplay(); }) : null;
  const e = page('res', null, HINT, div('res__l', div('res__head', div('res__where', s.track.def.nameKo), head), podium, acts), table);
  let first: HTMLElement;
  if (season) {
    const next = button('다음', () => { host.uiSound('select'); step2(); }, 'btn--main'); first = next;
    acts.append(next, ...(rep ? [rep] : []));
    const step2 = () => {
      const tale = host.story(), done = season.done;
      const go = goButton(done ? '시상식' : '계속', () => { host.uiSound('start'); host.quitToMenu(); });
      const before = new Map(st.map((q, i) => [s.cars[q.car].driver.id, x.points[i] ?? 0]));
      const drv = standingsTable(season, 'drivers');
      // what the race has changed in the story, one line after the other
      const news = (tale?.news ?? []).map(newsLine).slice(0, 5).map((q, i) => { const r = div('nws' + (q.good ? ' good' : ''), q.team ? teamLogo(teamById(q.team), undefined, 'nws__l') : span('nws__d'), div('nws__t', span('nws__h', q.head), q.text ? span('nws__s', q.text) : null), q.pay ? purse(q.pay, 'nws__p') : null); if (q.team) teamVar(r, q.team); r.dataset.in = 'l'; r.dataset.at = String(260 + i * 130); return r; });
      const e2 = page('res res--season', null, HINT, div('res__l', div('res__head', div('res__where', `${season.round}/${season.rounds.length}`), el('h1', 'res__h', `${tale?.year ?? ''} 시즌`)), div('nwss', ...news), div('res__acts', go)),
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
  const h = el('h1', 'res__h' + (me.pos === 1 ? ' win' : '')), end = car.retired ? '리타이어' : me.pos === 1 ? '우승' : `${me.pos}위`; h.dataset.in = 'l';
  if (car.retired) h.textContent = end; else climb(host, h, me.startPos, me.pos, end);
  return div('res__hd', h, car.retired || !diff ? null : div('res__line ' + (diff > 0 ? 'up' : 'dn'), diff > 0 ? '▲' : '▼', String(Math.abs(diff))), x.earned ? prizeMoney(host, x.earned, x.bonus) : null);
}
/** what the race paid, counted up into the purse */
function prizeMoney(host: Ctx['host'], n: number, later = 0): HTMLElement {
  const won = span('', '+0'), sum = span('trp__sum', ''), all = host.career.credits - later; roll(won, n, (v) => '+' + Math.round(v), { ms: 420, delay: 900 }); roll(sum, all, (v) => Math.round(v).toLocaleString('en-US'), { from: all - n, ms: 620, delay: 980 });
  const e = slab(span('trp__pay', raw(ICON.coin), won), sum, 'slab--pay'); if (!reducedMotion()) e.animate([{ translate: '-9rem 0', opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: 420, delay: 820, easing: SNAP, fill: 'backwards' }); return e;
}
function duelHead(s: SessionLike, m: Standing[]): HTMLElement {
  const [a, b] = m[0].pos < m[1].pos ? m : [m[1], m[0]], ca = s.cars[a.car], margin = b.finishTime && a.finishTime ? b.finishTime + b.penalty - a.finishTime - a.penalty : 0;
  return div('res__hd', el('h1', 'res__h win', `${ca.driver.nameKo} 승리`), div('res__line', margin > 0 ? `+${margin.toFixed(3)}` : `P${a.pos} / P${b.pos}`));
}
const raceTime = (t: number) => (t >= 3600 ? `${Math.floor(t / 3600)}:${formatTime(t % 3600).padStart(9, '0')}` : formatTime(t));

function ttResults(c: Ctx, s: SessionLike, x: ResultsExtra): Page {
  const { host } = c, car = s.cars.find((q) => q.player >= 0)!, lap = s.laps[car.id], id = s.track.def.id, m = host.medalTimes(id), wet = s.config.weather !== 'dry', rec = host.records(id, s.config.weather);
  const again = button('한 번 더', () => { host.uiSound('start'); host.restart(); }, 'btn--main');
  const next = lap.best ? ([2, 1, 0] as const).find((i) => lap.best > m[i]) : undefined;
  const gap = lap.best && rec && !x.newRecord ? signed(lap.best - rec.best) : '';
  const best = el('h1', lap.best ? 'ttres__t' : 'res__h', '기록 없음'); if (lap.best) roll(best, lap.best, (v) => formatTime(v), { from: lap.best + 3, ms: 640, delay: 80 }); best.dataset.in = 'l';
  const e = teamVar(page('res ttres', null, HINT, div('res__l', div('res__head', div('res__where', s.track.def.nameKo, wet ? raw(ICON.rain) : null, x.newRecord ? span('res__new', '신기록') : null), best, gap ? div('res__line dn', gap) : null),
    div('ttres__sec', ...[0, 1, 2].map((i) => div('ttres__s', span('', `S${i + 1}`), el('strong', '', lap.bestSectors[i] ? lap.bestSectors[i].toFixed(3) : '-')))),
    div('medals', ...(['gold', 'silver', 'bronze'] as const).map((k, i) => div(`medal medal--${k}` + (lap.best && lap.best <= m[i] ? ' on' : ''), span('medal__lamp'), span('medal__t', formatTime(m[i])), next === i ? span('medal__need', gapText(lap.best - m[i])) : null))),
    div('res__acts', again, button('메뉴', () => { host.uiSound('back'); host.quitToMenu(); }))),
    div('ttres__r', x.medal ? bigMedal(x.medal) : null, raw(mapSvg(id, { corners: false }), 'ttres__map'))), car.team.id);
  return { id: 'results', el: e, pane: TPANE, depth: 1, first: () => again };
}
const TPANE: Page['pane'] = [44, 0, 0.93];

// ───────────────────────── replay bug
export class ReplayBar {
  private cap = new Txt(span('rply__cap'));
  readonly el = div('scr rply', div('rply__bug', emblem('rply__em'), span('rply__t', '하이라이트')), div('rply__foot', this.cap.el, hints([[['Space'], 'A', '스킵']])));
  set(t: string) { this.cap.set(t); }
}
void COMPOUNDS;
