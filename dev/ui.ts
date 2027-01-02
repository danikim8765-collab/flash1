import { newCareer } from "../src/game/career";
/**
 * UI test page.  ?screen=title|main|gp|team|season|newseason|champion|offers|book|tt|duel|settings|controls|loading|intro|pause|results|ttres|duelres|seasonres|replay|hud|first|school|practice|circuits|lesson (&l=brake&at=done|roll|drive)
 *  circuits: the page every mode picks its circuit on, &m=gp|tt|duel|practice &c=circuit &new=2 (that many circuits nobody has written about, photographed or drawn a map of) &norec
 *  hud: &t=seconds &split=horizontal|vertical &w=dry|dynamic|rain|storm &bg=day|night|studio &hud=minimal &fx=radio|battle|start|pit|yellow|call|finish|wrong|limits … &live=1
 */
import { Rng } from '../src/core/math';
import { stockKit } from '../src/data/parts';
import * as saga from '../src/game/saga';
import { UI, type ResultsExtra, type UIHost } from '../src/ui';
import { practiceCircuits, practicePage, schoolPage } from '../src/ui/lessons';
import { attend, lessonSession } from '../tools/school';
import { bookPage } from '../src/ui/season';
import { duelCircuits, duelPage, gpCircuits, gpPage, teamPage, timeTrialCircuits, timeTrialPage } from '../src/ui/menus';
import { DEFAULT_SETTINGS, medalFor, medalTimes, POINTS } from '../src/game/store';
import { TEAMS } from '../src/data/teams';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { mapOf } from '../src/ui/maps';
import { defaultPlayer } from '../src/sim/setup';
import type { Settings, PlayerConfig } from '../src/core/types';
import { createAiDriver } from '../src/sim/ai/driver';
import { devSession, qs } from './harness';

const log: string[] = ((window as any).__log = []);
const screen = qs.get('screen') ?? 'main', split = (qs.get('split') as 'horizontal' | 'vertical' | null) ?? null;
if (!qs.has('keep')) localStorage.clear();
const settings: Settings = { ...DEFAULT_SETTINGS, assists: { ...DEFAULT_SETTINGS.assists }, hud: (qs.get('hud') as Settings['hud']) ?? 'full', splitDir: split ?? 'horizontal' };
const me: PlayerConfig = { ...defaultPlayer(0), name: '민준', code: 'MIN' };

/** a career with some past: `years` complete ones and `round` races of the next */
function story(years = 2, round = 3): saga.Story {
  const r = new Rng(11), st = saga.newStory({ ...me, teamId: 'kestrel', seat: 1 }, 1, 5);
  const one = () => {
    const c = st.season.rounds[st.season.round], all = st.season.drivers.map((d) => ({ id: d.id, teamId: d.teamId, out: r.next() < 0.04, points: 0, k: saga.isMe(d.id) ? 0.16 - st.year * 0 + r.next() * 0.5 : TEAMS.flatMap((t) => t.drivers).findIndex((q) => q.id === d.id) / 22 + r.next() * 0.55 })).sort((a, b) => +a.out - +b.out || a.k - b.k);
    all.forEach((q, i) => (q.points = q.out ? 0 : POINTS[i] ?? 0)); saga.raceDone(st, { circuitId: c, laps: 5, refLap: mapOf(c).ref, order: all, fast: all[0].id }, stockKit());
  };
  for (let y = 0; y < years; y++) { while (st.phase === 'race') one(); saga.closeYear(st); saga.sign(st, st.offers[st.offers.length - 1]); }
  for (let i = 0; i < round && st.phase === 'race'; i++) one(); return st;
}
let tale: saga.Story | null = ['season', 'seasonres', 'main', 'book'].includes(screen) ? story(+(qs.get('years') ?? 2), +(qs.get('round') ?? 3)) : screen === 'champion' ? story(1, 99) : screen === 'offers' ? (() => { const t = story(1, 99); saga.closeYear(t); return t; })() : null;
const L = (k: string) => (...a: unknown[]) => { log.push(k + ' ' + JSON.stringify(a)); };
let ui: UI;
const host: UIHost = { career:newCareer(null,{}),
  settings,
  updateSettings: (p) => { Object.assign(settings, p); L('settings')(p); },
  startRace: L('startRace'), showDemo: L('demo'), takeWheel: L('wheel'), portrait: () => null, partPhoto: () => {}, partTurn: () => {}, partsSoon: () => {}, resume: () => { L('resume')(); ui.hidePause(); }, restart: L('restart'), quitToMenu: () => { L('quit')(); ui.showMenu(); }, fitPart: () => {}, tryKit: () => {}, teamNow: () => ({ power: 1, aero: 1, level: 0 }), stopWatch: () => null, skipFinale: () => {}, skip: L('skip'), watchReplay: L('replay'), nextSeasonRace: L('nextSeasonRace'),
  hand: { hits: () => true, grab: L('grab'), drag: L('drag'), pinch: L('pinch'), slide: L('slide'), release: L('release') }, garageSoon: L('garageSoon'), showCar: (t, s) => { L('showCar')(t, s); paint(t); }, stage: L('stage'), punch: L('punch'), uiSound: L('snd'), requestPit: L('pit'),
  lessons: () => (qs.has('norec') ? {} : { brake: { medal: 'gold', score: 0.21 }, line: { medal: 'silver', score: 0.74 }, up: { medal: 'bronze', score: 4 } }),
  season: () => tale?.season ?? null, story: () => tale, newStory: (p, d) => { tale = saga.newStory(p, d, 5); L('newStory')(p); }, seasonRace: (o) => { if (tale) { if (o.length) tale.length = o.length; if (o.light) tale.light = o.light; if (o.difficulty !== undefined) tale.season.difficulty = o.difficulty; } L('seasonRace')(o); },
  outlook: () => (tale?.phase === 'race' ? { aim: saga.aimOf(tale, stockKit()).pos, pay: 80, grid: saga.gridOf(tale, stockKit()), last: saga.lastPlace(tale) } : null), closeYear: () => (tale?.phase === 'gala' ? saga.closeYear(tale) : 0), sign: (o) => { if (tale) saga.sign(tale, o); },
  records: (id, w = 'dry') => (qs.has('norec') ? null : { best: mapOf(id).ref * (w === 'dry' ? 1.07 : 1.21), medal: medalFor(mapOf(id).ref * 1.07, medalTimes(circuitById(id), mapOf(id).ref)), team: 'mirae' }),
  medalTimes: (id) => medalTimes(circuitById(id), mapOf(id).ref), waiting: () => null, resumeRace: L('resumeRace'), dropWaiting: L('dropWaiting'), keeps: () => screen === 'pause',
  perf: () => ({ fps: 58.7, tier: 'medium', scale: 0.85 }),
};

// ── stand-in picture: something as busy and as bright as the real thing
const cv = document.getElementById('bg') as HTMLCanvasElement;
function paint(team: string | null) {
  const w = (cv.width = innerWidth), h = (cv.height = innerHeight), g = cv.getContext('2d')!, mode = qs.get('bg') ?? (['hud', 'intro', 'replay', 'pause'].includes(screen) ? 'day' : 'studio');
  if (mode === 'studio') {
    const a = g.createRadialGradient(w * 0.62, h * 0.4, 20, w * 0.62, h * 0.5, w * 0.6); a.addColorStop(0, '#5b626c'); a.addColorStop(1, '#14171c'); g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.fillStyle = '#22262d'; g.fillRect(0, h * 0.66, w, h * 0.34);
    if (team) { const t = TEAMS.find((q) => q.id === team)!; g.fillStyle = t.primary; g.beginPath(); g.moveTo(w * 0.42, h * 0.64); g.lineTo(w * 0.5, h * 0.52); g.lineTo(w * 0.66, h * 0.44); g.lineTo(w * 0.86, h * 0.42); g.lineTo(w * 0.93, h * 0.64); g.fill(); g.fillStyle = '#0a0a0a'; for (const x of [0.5, 0.86]) { g.beginPath(); g.arc(w * x, h * 0.61, h * 0.075, 0, 7); g.fill(); } }
    return;
  }
  const night = mode === 'night', vw = split === 'vertical' ? w / 2 : w, vh = split === 'horizontal' ? h / 2 : h;
  for (const [ox, oy] of split === 'vertical' ? [[0, 0], [w / 2, 0]] : split === 'horizontal' ? [[0, 0], [0, h / 2]] : [[0, 0]]) {
    g.save(); g.beginPath(); g.rect(ox, oy, vw, vh); g.clip(); g.translate(ox, oy);
    const sky = g.createLinearGradient(0, 0, 0, vh * 0.46); sky.addColorStop(0, night ? '#05070f' : '#6fa9dd'); sky.addColorStop(1, night ? '#28325a' : '#fbeed6'); g.fillStyle = sky; g.fillRect(0, 0, vw, vh);
    for (let i = 0; i < 90; i++) { const x = ((i * 137.5) % 100) / 100 * vw, q = ((i * 61.8) % 100) / 100; g.fillStyle = night ? `hsl(${i * 47},70%,${20 + q * 45}%)` : `hsl(${90 + q * 50},${25 + q * 20}%,${24 + q * 30}%)`; g.fillRect(x, vh * (0.36 + q * 0.06), vw * 0.03, vh * 0.12); }
    g.fillStyle = night ? '#182016' : '#6c8a45'; g.fillRect(0, vh * 0.46, vw, vh);
    g.fillStyle = night ? '#23262c' : '#7d8086'; g.beginPath(); g.moveTo(vw * 0.47, vh * 0.46); g.lineTo(vw * 0.53, vh * 0.46); g.lineTo(vw * 1.15, vh); g.lineTo(-vw * 0.15, vh); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(vw * 0.473, vh * 0.46); g.lineTo(-vw * 0.08, vh); g.moveTo(vw * 0.527, vh * 0.46); g.lineTo(vw * 1.08, vh); g.stroke();
    g.fillStyle = '#00a38d'; g.fillRect(vw * 0.5 - vh * 0.16, vh * 0.66, vh * 0.32, vh * 0.12); g.fillStyle = '#111'; g.fillRect(vw * 0.5 - vh * 0.22, vh * 0.66, vh * 0.1, vh * 0.16); g.fillRect(vw * 0.5 + vh * 0.12, vh * 0.66, vh * 0.1, vh * 0.16);
    g.restore();
  }
}
paint(null);
ui = new UI(document.getElementById('ui')!, host);
(window as any).ui = ui; (window as any).host = host;
ui['ctx'].profile.players[0] = { ...me }; ui['ctx'].profile.players[1] = { ...defaultPlayer(1), name: '서연', code: 'SEO' };
const ctx = ui['ctx'], open = (p: any) => ui['open'](p);

const P0: PlayerConfig = { ...me, compound: 'M' }, P1: PlayerConfig = { ...defaultPlayer(1), name: '서연', code: 'SEO', compound: 'M' };
function race(mode: 'gp' | 'duel' | 'timetrial' | 'season' = 'gp', laps = 5) {
  const d = devSession({ mode, laps, players: mode === 'duel' ? [P0, P1] : [P0], cars: mode === 'timetrial' ? 1 : mode === 'duel' ? +(qs.get('cars') ?? 14) : 20, grid: 9 });
  // stand-in drivers for the humans: follow the reference line through the AI helpers of the cool-down autopilot
  const s = d.session, humans = s.vehicles.filter((v) => v.st.player >= 0);
  for (const v of humans) s.drivers[v.st.id] = createAiDriver(s, v);
  const drive = () => {};
  const run = (sec: number) => { s.beginStart(); for (let i = 0; i < sec * 120; i++) { drive(); s.step(1 / 120); } };
  return { ...d, run, drive };
}
const T = +(qs.get('t') ?? 60);
switch (screen) {
  case 'title': ui.showTitle(); break;
  case 'main': ui.showMenu('main'); break;
  case 'book': open(bookPage(ctx, () => ui.showMenu('season'))); break;
  case 'season': case 'newseason': case 'champion': case 'offers': ui.showMenu('season'); break;
  case 'gp': ctx.profile.circuit = qs.get('c') ?? 'marea'; open(gpPage(ctx)); break;
  case 'team': ctx.profile.players[0].teamId = qs.get('team') ?? 'mirae'; open(teamPage(ctx, 0, () => ctx.main())); break;
  case 'tt': ctx.profile.ttCircuit = qs.get('c') ?? 'marea'; open(timeTrialPage(ctx)); break;
  case 'school': open(schoolPage(ctx, qs.get('l') ?? '')); break;
  case 'practice': open(practicePage(ctx)); break;
  case 'circuits': {
    const m = qs.get('m') ?? 'gp', p = ctx.profile; for (let i = 1; i <= +(qs.get('new') ?? 0); i++) { const like = CIRCUITS[i % 2 ? 5 : 3]; CIRCUITS.push({ ...like, id: 'new' + i, name: 'NEW ' + i, nameKo: '새 서킷 ' + i, medals: [i, i, i], laps: 5 + i, halfWidth: like.halfWidth + 0.01 * i }); }
    p.circuit = p.ttCircuit = p.practice.circuit = p.duel.circuit = qs.get('c') ?? 'spa'; open({ gp: gpCircuits, tt: timeTrialCircuits, duel: duelCircuits, practice: practiceCircuits }[m as 'gp'](ctx)); break;
  }
  case 'first': ctx.profile.way = false; ui.showTitle(); break;
  case 'lesson': {
    const run = lessonSession(qs.get('l') ?? 'brake'), s = run.s, at = qs.get('at') ?? 'done', w = { lag: 0.1, sharp: true, pace: +(qs.get('pace') ?? 0.86), shift: 0.12, spread: 0.12, seed: +(qs.get('seed') ?? 11) };
    if (run.lesson.assists.autoGear === false) settings.assists.autoGear = false;
    if (at === 'done') { const res = attend(run, w)[0]; const earned = res.medal && !qs.has('before') ? 60 : 0; host.career.credits += earned; ui.showLesson(s, { run, earned, card: 'card', best: !!res.medal, before: qs.has('before') ? { medal: 'bronze', score: 1.62 } : null }); break; }
    ui.startHud(s, null); run.restart(); const goal = at === 'roll' ? -1 : +(qs.get('p') ?? 200); (window as any).run = run;
    // the instructor's own hands for the picture
    for (let i = 0; i < 6000 && run.p < (at === 'roll' ? -run.coach.u0 * 1.4 : goal); i++) { if (run.phase === 'drive') { const r = run.coach.trace, k = r.k(run.p); s.setControls(0, { steer: 0, throttle: r.thr[k], brake: qs.has('late') ? 0 : r.brk[k], boost: false, drs: false, shift: run.v.gearRatio(run.v.st.gear) > 0.97 && run.v.st.gear < 8 ? 1 : 0 }); } s.update(1 / 60); ui.updateHud(1 / 60); }
    break;
  }
  case 'duel': open(duelPage(ctx)); break;
  case 'settings': ui.showMenu(); ctx.settings(() => ctx.main()); break;
  case 'controls': ctx.controls(() => ctx.main()); break;
  case 'loading': ui.showLoading(qs.get('c') ?? 'marea', { mode: 'gp', laps: 5, weather: 'dynamic' }); ui.setLoading(+(qs.get('p') ?? 0.55), '관중석을 세우는 중'); break;
  case 'intro': { const r = race(); ui.showIntro(r.session); break; }
  case 'replay': ui.showReplayBar('3랩 1번 코너, KAN이 BRE를 안쪽에서 추월'); break;
  case 'ttres': { const r = race('timetrial', 99); r.run(200); ui.showResults(r.session, { points: [], season: null, newRecord: true, medal: 'silver', canReplay: false, gained: [] }); break; }
  case 'results': case 'duelres': case 'seasonres': {
    const mode = screen === 'duelres' ? 'duel' : screen === 'seasonres' ? 'season' : 'gp', r = race(mode, 3); r.run(20); r.session.requestPit(r.session.cars[4].id, true, 'H'); r.run(+(qs.get('t') ?? 260)); r.session.penalise(r.session.standings[6].car, 5, 'x'); r.session.classify();
    const x: ResultsExtra = { points: mode === 'duel' ? [] : POINTS, season: mode === 'season' ? tale!.season : null, newRecord: false, medal: null, canReplay: true, gained: [], earned: mode === 'season' ? 120 : 0 };
    ui.showResults(r.session, x); break;
  }
  case 'pause': { const r = race(); r.run(T); ui.startHud(r.session, null); for (let i = 0; i < 60; i++) ui.updateHud(1 / 60); ui.showPause(); break; }
  case 'hud': {
    const mode = split ? 'duel' : (qs.get('mode') as any) ?? 'gp', r = race(mode, mode === 'timetrial' ? 99 : +(qs.get('laps') ?? 5)), s = r.session, fx = qs.get('fx');
    if (fx !== 'start') r.run(Math.max(0, T - 6)); else s.beginStart();
    ui.startHud(s, split); (window as any).s = s;
    const step = (n: number) => { for (let i = 0; i < n; i++) { r.drive(); s.update(1 / 60); ui.updateHud(1 / 60); } };
    const car = s.cars.find((c) => c.player === 0)!, ev = s.events as any;
    if (fx === 'start') step(60 * +(qs.get('t') ?? 5.4)); else step(360);
    if (qs.has('wear')) { car.wear = [0.62, 0.83, 0.5, 0.58]; car.temp = [96, 131, 104, 74]; car.tyreLaps = 9; }
    if (fx === 'radio' || fx === 'all') for (const p of [0, 1]) ev.emit('radio', { player: p, text: '비가 1분 안에 온다. 이번 랩에 들어오면 인터, 한 바퀴 더 버티면 자리를 벌 수 있다.', tone: qs.get('tone') ?? 'info' });
    if (fx === 'yellow' || fx === 'all') ev.emit('yellow', { on: true, sector: 1 });
    if (fx === 'limits') ev.emit('trackLimits', { car: car.id, count: 3 });
    if (fx === 'pen') ev.emit('penalty', { car: car.id, seconds: 5, reason: '트랙 이탈 반복' });
    if (fx === 'final') ev.emit('finalLap', {});
    if (fx === 'fast' || fx === 'all') ev.emit('fastestLap', { car: car.id, time: 83.412 });
    if (fx === 'rain') ev.emit('weather', { kind: 'forecast', inSeconds: 74 });
    if (fx === 'launch') ev.emit('launch', { car: car.id, reaction: 0.214, quality: 'perfect' });
    if (fx === 'finish') ev.emit('finish', { car: car.id, pos: 3 });
    if (fx === 'call') ui['views'][0]['callout'](6, true, s.cars[3]);
    if (fx === 'battle' || fx === 'all') { const v = ui['views'][0] as any; const o = s.cars.find((c) => c.driver.id === 'bressan')!; v.l3.show(v.now, 60, Object.assign(document.createElement('div'), { className: 'l3__gap', innerHTML: '<span class="l3__gk">앞차</span><span class="l3__gv">0.42</span>' }), ui['views'][0] && (window as any).__who?.(o)); }
    if (fx === 'pitreq') { s.requestPit(car.id, true, 'I'); }
    if (fx === 'wrong') { ui['views'][0]['wrong'].set(true); ui['views'][0]['hint'].set(true); }
    if (fx === 'box') { car.pit.phase = 'box'; car.pit.t = 1.4; car.pit.total = 2.4; }
    if (fx !== 'start') { const f = fx === 'box' ? 24 : 40; for (let i = 0; i < f; i++) ui.updateHud(1 / 60); }
    if (qs.has('live')) { let last = performance.now(); const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; r.drive(); s.update(dt); ui.updateHud(dt); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
    (window as any).__step = step;
    (window as any).__bench = (n = 3000) => { let sim = 0, hud = 0, mx = 0; const all: number[] = []; for (let i = 0; i < n; i++) { r.drive(); s.update(1 / 60); const a = performance.now(); ui.updateHud(1 / 60); const q = performance.now() - a; hud += q; all.push(q); mx = Math.max(mx, q); } all.sort((a, b) => a - b); return { avg: +(hud / n).toFixed(3), p95: all[Math.floor(n * 0.95)], p99: all[Math.floor(n * 0.99)], max: mx, sim }; };
    break;
  }
}
document.fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(() => { (window as any).__ready = true; })));
