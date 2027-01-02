import { dress, rim } from '../data/look';
import { MissionRun, missionById } from '../sim/mission';
import { loadCareer, licenseResult, missionResult } from './career';
import { Account, bookGrants, setFull } from './account';
import { DemoFilm } from './demo';
import { Finale } from './finale';
import { Trophy } from '../render/trophy/medal';
import { fit } from '../render/trophy/shape';
import { mapOf } from '../ui/maps';
import * as THREE from 'three';
import { AudioEngine, type Listener } from '../audio/index';
import { clamp, clamp01, damp, smoothstep } from '../core/math';
import { Pacer } from '../core/pacer';
import { isRace, type CameraMode, type CarState, type Compound, type Controls, type GameMode, type PlayerConfig, type RaceConfig, type Settings } from '../core/types';
import { Input, type ActionEvent } from '../input/input';
import { CarFleet, preloadCars } from '../render/car/index';
import { Engine, type ViewSpec, type World } from '../render/engine/engine';
import { RaceFx } from '../render/fx/index';
import { GuideLine } from '../render/guide';
import { Cones } from '../render/cones';
import { LessonMarks } from '../render/marks';
import type { Scenery } from '../render/scenery/index';
import { RaceEngineer } from '../sim/engineer';
import { pedalToward, steerToward } from '../sim/follow';
import { Rewind } from '../sim/rewind';
import { LESSONS, LessonRun, SCHOOL, lessonById, type Lesson } from '../sim/school';
import { RaceSession } from '../sim/session';

import { missionConfig, tyresFor } from '../sim/setup';
import { circuitById, YARD } from '../track/circuits';
import { isLightRace } from '../data/lengths';
import { Track } from '../track/track';
import { UI, type UIHost } from '../ui/index';
import { MEDAL_NAME } from '../ui/text';
import type { LessonReport, SchoolRecords, SeasonState, StartRequest } from '../ui/contract';
import { CamBlend, CameraRig, IntroCamera, OrbitView, TvDirector } from './cameras';
import { blankShot, placeShot, readShot, type Shot } from '../render/shot';
import { Film } from '../film/index';
import type { FilmCar } from '../film/film';
import { easeOut } from '../core/spring';
import { GhostRecorder } from './ghost';
import { Replay, type Highlight } from './replay';
import { Keeper, newResultId, lookAgain, drop, fits, kept, revive, slotOf, waiting, type KeptRace, type Slot } from './keep';
import * as saga from './saga';
import { assistsFor } from './assists';
import { pointsFor, raceRewards, resultOf } from './season';
import { Showroom } from './showroom';
import { eligible } from '../data/potential';
import { kitCode, type Kit } from '../data/parts';
import { COMPOUNDS, teamById } from '../data/teams';
import { retire, saveResult } from './docs';
import { load, loadSeason, loadSettings, medalFor, medalTimes, save, ttKey, type Medal, type TimeRecord } from './store';

type State = 'menu' | 'loading' | 'intro' | 'demo' | 'race' | 'after' | 'results' | 'replay';
const TYRES: Compound[] = ['S', 'M', 'H', 'I', 'W'];
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export class Game implements UIHost {
  settings: Settings;
  readonly engine: Engine; readonly ui: UI; readonly audio: AudioEngine; readonly input = new Input();
  state: State = 'menu';
  paused = false;
  /** dev/test: a bot drives player cars */
  bot = 0;
  timeScale = 1;

  track: Track | null = null; world: World | null = null; scenery: Scenery | null = null;
  session: RaceSession | null = null; fleet: CarFleet | null = null; fx: RaceFx | null = null;
  rigs: CameraRig[] = []; tv: TvDirector | null = null; intro: IntroCamera | null = null;
  /** after the flag: a camera walking round the car, one per player */
  private orbits: OrbitView[] = []; private blends = [new CamBlend(), new CamBlend()]; private filmCam = new THREE.PerspectiveCamera();
  /** the camera each view had on the last frame, so the next one can take over from it */
  private shown: (THREE.PerspectiveCamera | null)[] = [null, null];
  /** 1 right after a hard cut, runs down to 0: the picture is torn sideways for a blink */
  private whip = 0; private whipWay = 1;
  /** the menu is over but the garage is still on screen: the camera swings in behind the car */
  private leaving = 0;
  replay: Replay | null = null;
  private worldKey = '';
  private engineers: RaceEngineer[] = []; private guides: GuideLine[] = [];
  private ghost: GhostRecorder | null = null;
  /** driving school: the lesson being driven, its paint on the road, and the way back in free practice */
  run: LessonRun | null = null; rewind: Rewind | null = null; private marks: LessonMarks | null = null; private cones: Cones | null = null;
  private report: LessonReport | null = null; private coachPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, dist: 0 }; private coachOn = false;
  private request: StartRequest | null = null;
  /** writes the running race down; seconds until a race that was picked up again starts to move */
  private keeper: Keeper | null = null; private wait = 0;
  private tale: saga.Story | null = saga.loadStory();
  readonly career = loadCareer(loadSeason());
  private inSeason = false;
  readonly account = new Account({
    idle: () => this.state === 'menu' && ['title', 'main', 'account'].includes(this.ui.page),
    reload: () => { retire(); location.reload(); },
    money: (list, full) => {
      const before = this.career.points, parts = this.career.parts.length;
      const n = bookGrants(this.career, list), turned = setFull(this.career, full);
      if (n) this.ui.toast(`${n>0?'+':''}${n.toLocaleString('en-US')} 골드`);
      else if (before !== this.career.points) this.ui.toast('포인트가 변경되었습니다.');
      else if (parts !== this.career.parts.length) this.ui.toast('부품을 받았습니다.');
      if ((n || before !== this.career.points || turned) && this.state === 'menu' && this.ui.page === 'main') this.ui.showMenu('main');
    },
  });
  /** what happens after the line of a mission or a lesson */
  readonly finale = new Finale(new Trophy(), { beat: (b, quick) => { if (b === 'name') this.audio.music('results'); this.ui.finaleBeat(b, quick); }, sound: (k, rate) => this.audio.ui(k, rate), shot: (q, w) => this.orbits[0]?.to(q, w), jolt: (k) => { const o = this.orbits[0]; if (o) o.jolt = Math.max(o.jolt, k); } });
  private showroom: Showroom | null = null;
  /** the loading film: made ready while somebody is still choosing, so that it is there the moment a race is chosen */
  private film = new Film(() => (this.engine.tier === 'low' || this.engine.tier === 'medium' ? this.engine.tier : 'high')); private filmFor = { circuit: '', team: 'mirae', seat: 0, t: 0 };
  /** the cars of the film: what they wear, what is bolted on where that counts, what they stand on */
  private filmCars(mode: string, players: PlayerConfig[]): FilmCar[] { const alone = players.length === 1 && (mode === 'mission' || mode === 'season' || mode === 'gp'); return players.map((p, i) => ({ team: p.teamId, seat: p.seat, look: i ? this.career.second : this.career.look, kit: alone ? kitCode(p.kit ?? this.career.kit) : 0, tyre: p.compound })); }
  private views: ViewSpec[] = [];
  private listeners: Listener[] = [];
  private last = 0; private clock = 0; private smoothDt = 1 / 60;
  /** as many pictures per second as the player has asked for, and no more */
  readonly pacer = new Pacer();
  private lights = 0; private afterT = 0; private tvCar = 0; private tvT = 0; private resultsShown = false;
  private clips: Highlight[] = []; private clip = 0; private clipT = 0;
  private refTimes = new Map<string, number>();
  private speeds: [number, number] = [0, 0];
  private lens = [0, 0];
  private token = 0;
  private hudLevel: Settings['hud'];
  private unhook: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.settings = loadSettings();
    this.hudLevel = this.settings.hud; this.steering();
    this.engine = new Engine(canvas, this.settings); this.pacer.target = this.settings.targetFps;
    this.audio = new AudioEngine(this.settings);
    this.ui = new UI(uiRoot, this, this.input); this.ui.root.insertBefore(this.film.el, this.ui.veil.el.nextSibling);
    for (let i = 0; i < 2; i++) {
      this.views.push({ camera: new THREE.PerspectiveCamera(), rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: -1, speed: 0, wetLens: 0 });
      this.listeners.push({ carId: -1, mode: 'chase', pos: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, 1), pan: 0 });
    }
    this.engine.beforeView.add((cam, view, i) => {
      const onboard = this.state === 'race' || this.state === 'intro' ? this.rigs[i]?.mode ?? 'chase' : 'tv';
      const mode: CameraMode = this.state === 'race' && !this.ownCarFinished(i) ? onboard : 'tv';
      this.fleet?.prepareView(cam, view.focusCar, mode);
      this.fx?.prepareView(cam, view, i);
      this.guides.forEach((g, k) => { if (g) g.mesh.visible = k === i && this.state === 'race' && this.settings.racingLine !== 'off' && !this.ownCarFinished(i); });
    });
    this.engine.overlay = (f) => { if (this.finale.trophy.on) this.finale.trophy.render(f); };
    this.input.onAction = (e) => this.action(e);
    this.input.onMenuButton = () => this.ui.padInput();
    this.input.onNav = (d) => this.ui.nav(d);
    window.addEventListener('resize', () => this.engine.resize());
    const unlock = () => { void this.audio.unlock().then(() => { if (this.state === 'menu') this.audio.music('menu'); }); };
    window.addEventListener('pointerdown', unlock, { once: true }); window.addEventListener('keydown', unlock, { once: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) return; if ((this.state === 'race' || this.state === 'intro') && !this.paused && !this.bot) this.pause(); else this.keeper?.now(); });
    // switched off for good: whatever has been driven is kept
    window.addEventListener('pagehide', () => { this.keeper?.now(); });
    // the game lost the keyboard (alt-tab, another window): nobody is driving any more
    window.addEventListener('blur', () => { if (this.state === 'race' && !this.paused && !this.bot) this.pause(); });
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' && this.state === 'after') this.afterT = 99;
    });
    // Ctrl sits next to Shift: Ctrl+W must not throw a race away without asking
    window.addEventListener('beforeunload', (e) => { if (!load<{locked?:boolean}>('account')?.locked && !this.bot && !this.keeper?.now() && ['intro', 'race', 'after'].includes(this.state)) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (this.state === 'intro' && !this.paused && ['Enter', 'Space'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.skip(); }
      else if (this.state === 'after' && ['Enter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); this.afterT = 99; }
      else if (this.state === 'replay' && ['Enter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); this.skip(); }
    }, true);
  }

  async start() {
    this.showroom = new Showroom(this.engine); this.showroom.kit = () => this.career.kit; this.showroom.potential = () => this.career.potential;
    this.engine.afterRestore.add(() => void this.rebuildCars());
    if (this.account.user && this.ui.profile.way) this.ui.showMenu();
    else this.ui.showTitle();
    this.account.onChange(() => {
      if (this.account.status === 'login' || this.account.status === 'blocked') {
        this.keeper?.now(); retire(); location.reload(); return;
      }
      if (this.account.conflict && !this.account.putOff && this.state === 'menu' && this.ui.page === 'main') this.ui.showAccount(); });
    this.account.start();
    const loop = (now: number) => {
      requestAnimationFrame(loop); const e = this.engine, p = this.pacer, n = e.drawn;
      // a canvas that has just been resized is empty: that cannot wait
      if (!p.due(now) && !e.stale) return; e.aim(p.goal); this.frame(now); p.took(now, e.drawn !== n);
    };
    requestAnimationFrame(loop);
  }

  // ───────────────────────── UIHost
  updateSettings(patch: Partial<Settings>) {
    if (patch.quality) this.engine.resetAuto();
    Object.assign(this.settings, patch);
    if (patch.assists) this.settings.assists = { ...this.settings.assists, ...patch.assists };
    save('settings', this.settings); this.steering();
    this.pacer.target = this.settings.targetFps; this.engine.applySettings(this.settings); this.audio.applySettings(this.settings);
    this.fx?.setTier(this.engine.tier);
    if (patch.splitDir) this.ui.setSplit(patch.splitDir);
    if (patch.hud) this.hudLevel = patch.hud;
    if (this.session) for (const v of this.session.vehicles) if (v.st.player >= 0) Object.assign(v.assists, assistsFor(this.session.config.mode, this.session.config.circuitId, this.settings.assists, this.request?.lesson));
  }
  perf() { return { fps: this.engine.resting ? 1000 / this.pacer.gap : this.engine.stats.fps, tier: this.engine.tier, scale: this.engine.stats.scale }; }
  uiSound(kind: Parameters<AudioEngine['ui']>[0], rate = 1) { this.audio.ui(kind, rate); }
  /** lens and sound of a burst, in step with its graphics */
  punch(slot: number, kind: 'gain' | 'loss' | 'record' | 'boost') { this.rigs[slot]?.punch({ gain: 78, loss: -46, record: 92, boost: 62 }[kind]); if (kind === 'gain' || kind === 'loss') this.audio.ui(kind); }
  showCar(teamId: string, seat: 0 | 1,look=this.career.look) { this.showroom?.show(teamId, seat,look); const f = this.filmFor; f.team = teamId; f.seat = seat; f.t = this.film.pause; }
  stage(...a: Parameters<UIHost['stage']>) {
    if (this.state !== 'menu') return; this.showroom?.stage(...a);
    const f = this.filmFor, s = this.season(); f.t = this.film.pause; f.circuit = a[1]?.circuit ?? (a[0] === 'hub' && s ? s.rounds[s.round] ?? '' : a[0] === 'school' ? SCHOOL : f.circuit);
  }
  get hand() { return this.showroom!.hand; }
  garageSoon(on: boolean) { if (this.state === 'menu') this.showroom?.garageSoon(on); }
  fitPart(at: Parameters<UIHost['stage']>[0]) { this.showroom?.fit(at); this.showroom?.bench.spin(); }
  partPhoto(id: string, el: HTMLElement) { this.showroom?.bench.photo(id, el); }
  partTurn(id: string | null, el?: HTMLElement) { this.showroom?.bench.turn(id, el); }
  partsSoon(ids: string[]) { this.showroom?.bench.prepare(ids); }
  tryKit(kit: Kit | null) { this.showroom?.tryOn(kit); }
  teamNow(id: string, next = false): saga.Strength { const st = this.tale, t = teamById(id); return (st && (next || st.phase === 'sign' ? saga.nextField(st) : saga.fieldNow(st))[id]) || { power: t.power, aero: t.aero, level: 0 }; }
  portrait() { return (this.state === 'menu' ? this.showroom?.portrait() : this.showroom?.photo?.c) ?? null; }
  stopWatch() { return this.showroom?.watch() ?? null; }
  private steering() { const i = this.input, s = this.settings; i.quick = s.keySteer; i.mouse = s.steerBy === 'mouse'; i.mouseQuick = s.mouseSteer; }
  wheel() { return this.input.hands; }
  boostKey(slot: number) { return this.input.boost[slot]; }
  requestPit(slot: number, on: boolean, compound?: Compound) { const v = this.session?.playerCar(slot); if (v) this.session!.requestPit(v.st.id, on, compound); }
  season(): SeasonState | null { return this.tale?.season ?? null; }
  story() { return this.tale; }
  private keepTale() { if (this.tale) saga.keepStory(this.tale); }
  private settle(story: saga.Story | null, gold: number, points: number, race?: Keeper | null) {
    const c = this.career, id = race?.resultId ?? newResultId();
    const before = { credits: c.credits, points: c.points, resultId: c.resultId };
    // Account.watch reads the live purse synchronously on commit.
    c.credits += gold; c.points += points; c.resultId = id;
    if (story) story.resultId = id;
    if (!saveResult({ career: c, ...(story && { story }), ...(race && { ['race/' + race.slot]: null }) })) {
      Object.assign(c, before);
      this.ui.toast('결과 저장 실패');
      return false;
    }
    if (story) this.tale = story;
    if (race) { race.detach(); lookAgain(); }
    return true;
  }
  newStory(p: StartRequest['players'][0], difficulty: Settings['difficulty'], seed: number) { drop('season'); this.tale = saga.newStory(p, difficulty, seed); this.keepTale(); }
  seasonRace(o: Parameters<UIHost['seasonRace']>[0]) { const st = this.tale; if (!st) return; if (o.length) st.length = o.length; if (o.light) st.light = o.light; if (o.difficulty !== undefined) st.season.difficulty = o.difficulty; this.keepTale(); }
  outlook() { const st = this.tale; if (!st || st.phase !== 'race') return null; const c = st.season.rounds[st.season.round], kit = this.career.kit; return { aim: saga.aimOf(st, kit).pos, pay: saga.aimPay(saga.seasonLaps(st), mapOf(c).ref), grid: saga.gridOf(st, kit), last: saga.lastPlace(st) }; }
  closeYear() {
    if (this.tale?.phase !== 'gala') return 0;
    const st = structuredClone(this.tale), n = saga.closeYear(st);
    return this.settle(st, n, 0) ? n : 0;
  }
  sign(o: saga.Offer) {
    if (this.tale?.phase !== 'sign') return;
    const st = structuredClone(this.tale);
    this.settle(st, saga.sign(st, o), 0);
  }
  nextSeasonRace(compound?: Compound) {
    const st = this.tale; if (!st || st.phase !== 'race') return; const s = st.season; drop('season');
    this.startRace({ mode: 'season', tag: saga.tagOf(st), circuitId: s.rounds[s.round], laps: saga.seasonLaps(st), difficulty: s.difficulty, weather: 'dynamic', grid: saga.gridOf(st, this.career.kit), field: saga.rivalsOnGrid(st), cars: 20, players: [{ ...s.player, compound: compound ?? s.player.compound, assists: { ...this.settings.assists } }] });
  }
  records(id: string, weather: StartRequest['weather'] = 'dry') {
    const r = load<TimeRecord>(ttKey(id, weather)); if (!r) return null;
    return { best: r.best, team: r.team, medal: medalFor(r.best, this.medalTimes(id)) };
  }
  medalTimes(id: string): [number, number, number] {
    let ref = this.refTimes.get(id);
    if (!ref) { ref = this.track?.def.id === id ? this.track.refLap : new Track(circuitById(id)).refLap; this.refTimes.set(id, ref); }
    return medalTimes(circuitById(id), ref);
  }
  lessons(): SchoolRecords { return this.career.licenses; }
  pause() { if (this.paused || !['race', 'intro'].includes(this.state)) return; this.paused = true; this.input.driving = false; this.audio.setPaused(true); this.keeper?.rest(); this.ui.showPause(); }
  /** will this race still be there after leaving it? */
  keeps() { return !!this.keeper?.ok && this.session?.phase === 'race'; }
  waiting(slot: Slot) {
    // a season race only goes on in the season it belongs to
    const w = waiting(slot); if (w && slot === 'season' && (!this.tale || this.tale.phase !== 'race' || w.tag !== saga.tagOf(this.tale))) { drop(slot); return null; } return w;
  }
  dropWaiting(slot: Slot) { drop(slot); }
  /** back into the race that was left */
  resumeRace(slot: Slot) { const k = kept(slot); if (!k) { drop(slot); this.ui.toast('저장된 경기를 열 수 없음'); return; } this.inSeason = slot === 'season'; void this.begin(k.req, k); }
  resume() { if (!this.paused) return; this.paused = false; this.input.clear(); this.input.driving = this.state === 'race' || this.state === 'intro'; this.audio.setPaused(false); this.ui.hidePause(); }
  restart() {
    if (!this.request || this.state === 'loading') return;
    if (this.run) { this.relesson(); return; }
    this.keeper?.done();
    // help switched on in the pause menu must survive "start again"
    for (const p of this.request.players) p.assists = { ...this.settings.assists };
    if (this.request.mode !== 'season' && this.request.mode !== 'mission') this.request.difficulty = this.settings.difficulty;
    this.paused = false; this.audio.setPaused(false); void this.begin(this.request);
  }
  quitToMenu() {
    // a time trial ends when the player says so: show what the run was worth before leaving
    const tt = this.session;
    if (this.state === 'race' && tt?.config.mode === 'timetrial' && tt.laps[0].best > 0) {
      this.paused = false; this.audio.setPaused(false); this.input.driving = false; tt.cars[0].finished = true; this.fleet?.setGhost(null);
      this.state = 'results'; this.tvT = 0; this.takeOrbit(0); this.ui.hidePause(); this.showResults(); this.audio.music('results'); return;
    }
    const mode = this.request?.mode, s = this.session, car = s ? s.playerCar(0)?.st ?? s.cars[0] : null, cam = this.shown[0];
    // the car stays where it is on the screen, the garage comes up round it
    const seen = car && cam && this.state !== 'loading' ? readShot(cam, car.x, car.y, car.z, car.yaw, blankShot()) : null, at = seen && seen.r < 14 && Math.hypot(seen.tx, seen.tz) < 8 ? seen : null;
    if (seen && !this.leaving) this.hold(); else this.ui.veil.drop(); this.film.drop();
    this.keeper?.now();
    this.leaving = 0; this.token++; this.paused = false; this.audio.setPaused(false); this.endRace(); this.state = 'menu'; this.input.driving = false; this.input.expect(false); this.engine.setSplit(1);
    this.audio.music('menu'); this.ui.showMenu(mode==='mission'?'missions':this.inSeason ? 'season' : mode === 'school' || mode === 'practice' ? 'school' : 'main');
    if (at) { at.r = clamp(at.r, 5, 9.4); at.el = clamp(at.el, 0.03, 0.5); this.showroom?.from(at); this.reveal = () => this.ui.veil.melt(420); }
    else if (seen) { this.showroom?.from({ ...blankShot(), az: 2.3, el: 0.12, r: 8.6 }); this.reveal = () => this.ui.veil.slash(-1, 400); }
  }
  /** done once the first frame of the new world is on the canvas */
  private reveal: (() => void) | null = null;
  /** keep the last picture on the screen while the world behind it is exchanged */
  private hold(o?: { drift?: number; ms?: number }) {
    const v = this.activeViews.length && this.session && this.world && !this.leaving ? this.activeViews : null;
    if (v) this.engine.render(v, 0); else if (this.showroom?.shot) this.engine.render([this.showroom.update(0)], 0); else return;
    if (this.engine.still(this.ui.veil.still)) this.ui.veil.hold(o);
  }
  /** a camera cut the way television does it: the old picture is wiped off and the new one snaps into focus */
  private cut(way: 1 | -1 = 1, ms = 360, quiet = false) { if (!quiet) this.audio.ui('sweep'); this.hold(); this.reveal = () => this.ui.veil.slash(way, ms); this.whip = 1; this.whipWay = way; }
  /** the best of the humans: whoever the last pictures belong to */
  private star(): CarState { const s = this.session!; for (const q of s.standings) if (s.cars[q.car].player >= 0) return s.cars[q.car]; return s.cars[0]; }
  private takeOrbit(i: number, w = 3.2, c: CarState = this.session!.playerCar(i)?.st ?? this.session!.cars[0]) {
    const s = this.session!, from = this.shown[Math.max(0, c.player)] ?? this.rigs[i]?.cam; const o = (this.orbits[i] ??= new OrbitView(s.track));
    if (from) o.take(from, c); o.to({ az: 0.62, el: 0.1, r: 7.4, fov: 40, ty: 0.55 }, w);
  }
  /** the instructor's run on the real road; somebody takes the wheel with `takeWheel` */
  private demo: DemoFilm | null = null;
  showDemo() {
    const run = this.run; if (!run) return; const from = this.state; this.paused = false; this.audio.setPaused(false); this.input.clear(); this.input.driving = false; this.finale.stop(); this.orbits = [];
    if (from !== 'loading') this.cut(-1, 300);
    this.state = 'demo'; this.demo = new DemoFilm(run, () => this.settings); this.demo.again(); this.ui.showDemo(this.session!, run);
  }
  takeWheel() { if (this.state !== 'demo') return; this.demo = null; this.cut(1, 300, true); this.shown[0] = null; this.relesson(); }
  /** the same lesson again, at once: only the car goes back */
  private relesson() {
    const fresh = this.state !== 'race'; this.paused = false; this.audio.setPaused(false); this.input.clear(); this.input.driving = true; this.state = 'race';
    if (fresh) { if (this.shown[0]) this.blends[0].start(this.shown[0], this.run!.v.st, 0.7); this.finale.stop(); this.orbits = []; this.ui.hideAll(); this.ui.startHud(this.session!, null); } else this.ui.hidePause();
    this.run!.restart();
  }
  skip() {
    if (this.paused) return;
    if (this.state === 'intro') this.toGrid();
    else if (this.state === 'replay') { this.clip++; this.startClip(); }
  }
  watchReplay() {
    if (!this.replay) return;
    this.clips = this.replay.pick(7); if (!this.clips.length) return;
    this.replay.begin(); this.state = 'replay'; this.clip = 0; this.audio.music('none'); this.startClip();
  }
  private startClip() {
    const h = this.clips[this.clip];
    if (!h) { this.cut(-1); this.replay?.end(); this.state = 'results'; this.ui.showReplayBar(null); this.showResults(); this.audio.music('results'); return; }
    this.cut(this.clip % 2 ? -1 : 1);
    this.clipT = h.t0; this.tv?.cut(); this.tv!.style = h.cam === 'heli' ? 'heli' : 'auto'; this.fx?.clear(); if (this.clip === 0) this.ui.hideAll(); this.ui.showReplayBar(h.label);
  }
  startRace(cfg: StartRequest) {
    this.inSeason = cfg.mode === 'season';
    save('player', cfg.players[0]);
    if (cfg.mode === 'duel') this.updateSettings({ difficulty: cfg.difficulty }); 
    void this.begin(cfg);
  }

  // ───────────────────────── race set-up
  /** the other teams as good as they are this year. Two on one screen always meet equal cars */
  private fieldFor(req: StartRequest): Partial<RaceConfig> {
    const st = this.tale, kit = this.career.kit; if (req.players.length !== 1) return {};
    return req.mode === 'season' && st ? { teams: saga.fieldNow(st), form: { ...st.form } } : req.mode === 'gp' ? { teams: saga.guests(st, kit), ...(st ? { form: { ...st.form } } : {}) } : {};
  }
  private async begin(req: StartRequest, back: KeptRace | null = null) {
    const token = ++this.token;
    const lesson = req.mode === 'school' ? lessonById(req.lesson) : null, tt = req.mode === 'timetrial', solo = !isRace(req.mode);
    if (lesson) { req.circuitId = SCHOOL; req.weather = lesson.weather; req.cars = lesson.kind === 'pass' ? 2 : 1; req.players = [{ ...req.players[0], compound: lesson.compound }]; }
    // whoever races alone brings along what they have bought
    if (!back && eligible(req.mode, req.players.length)) {
      req.players = [{ ...req.players[0], potential: { ...this.career.potential }, kit: { ...this.career.kit } }];
    }
    for (const p of req.players) p.assists = assistsFor(req.mode, req.circuitId, p.assists, req.lesson);
    const stale = () => token !== this.token, garage = this.state === 'menu' && !!this.showroom?.shot, again = !garage && !!this.session && req.circuitId === this.session.config.circuitId && req.mode === this.session.config.mode && req.mode !== 'school';
    // Both the road paint and the signs are baked into the cached world.
    const lightRace = isLightRace(back?.cfg ?? req);
    const worldKey = () => req.circuitId + this.engine.tier + (lightRace ? '-light' : '');
    // the car on its way round the chosen circuit, unless the same race just starts over: that is ready before a film could say anything
    const film = !again && Film.ok() && (garage || this.worldKey !== worldKey()) ? this.film : null; if (film) film.want(req.circuitId, this.filmCars(req.mode, req.players)); else this.film.drop();
    const stage = (p: number, label: string) => { this.ui.setLoading(p, label); film?.set(p); };
    this.request = req; let from: Shot | null = null; this.input.expect(req.players.length === 1);
    if (garage) {
      // out of the garage: the camera swings in behind the car while the loading graphics slide over it
      this.state = 'loading'; this.leaving = 0.001; this.showroom!.depart(); this.audio.music('none'); this.input.driving = false;
      this.ui.showLoading(req.circuitId, { mode: req.mode, laps: req.laps, weather: req.weather, lesson: lesson?.name, car: { team: req.players[0].teamId, seat: req.players[0].seat } }, film);
      while (this.leaving && this.leaving < 0.64 && !stale()) await nextFrame();
      if (stale()) return;
      this.hold({ drift: 1.14, ms: 14000 }); from = { ...this.showroom!.shot! }; this.leaving = 0; this.endRace(true); this.showroom!.bench.close();
    } else {
      this.hold({ drift: 1.06, ms: 9000 }); this.endRace(); this.state = 'loading'; this.audio.music('none'); this.input.driving = false;
      this.ui.showLoading(req.circuitId, { mode: req.mode, laps: req.laps, weather: req.weather, lesson: lesson?.name, car: { team: req.players[0].teamId, seat: req.players[0].seat } }, film);
    }
    // how long the last loading took on this machine tells the film when to let the car go. Nobody knows yet: rather too early than still in the garage when the race is ready
    const t0 = performance.now(), quick = this.worldKey === worldKey(), took = load<{ s: number }>('loading')?.s ?? 7;
    if (film) { film.onSound = (c) => this.audio.garage(c); film.onQuiet = () => this.audio.leaveGarage(); }
    film?.play(req.weather === 'rain' || req.weather === 'storm' ? 1 : 0, from, quick, quick ? 2 : took);
    await nextFrame(); await nextFrame();
    try {
      this.engine.settle();
      const key = worldKey();
      if (this.worldKey !== key) {
        const { buildScenery } = await import('../render/scenery/index');
        if (stale()) return;
        this.scenery?.dispose(); this.scenery = null; this.world = null; this.worldKey = '';
        stage(0.04, '노면을 까는 중'); await nextFrame();
        this.track = new Track(circuitById(req.circuitId), lightRace); this.refTimes.set(req.circuitId, this.track.refLap);
        const world = await this.engine.loadWorld(this.track, (p, label) => stage(0.06 + p * 0.44, label));
        this.world = world;
        const sc = await buildScenery(this.track, this.engine.tier, world, (p) => stage(0.5 + p * 0.3, '관중 입장'));
        this.scenery = sc;
        world.setReflectedLights(sc.lights);
        this.engine.scene.add(sc.group);
        this.worldKey = key;
        if (stale()) return;
      }
      const track = this.track!, world = this.world!;
      stage(0.82, '차량 배치'); await nextFrame();
      const mission = req.mode === 'mission' ? missionById(req.mission) : null, flying = solo || !!mission?.roll;
      if (back && !fits(back, track)) { drop(slotOf(req.mode, 1)!); throw new Error('the circuit has changed since this race was kept'); }
      const cfg: RaceConfig = back ? back.cfg : mission ? missionConfig(mission, req.players[0]) : {
        mode: req.mode as GameMode, circuitId: req.circuitId, laps: solo ? 999 : req.laps, difficulty: req.difficulty, weather: req.weather,
        cars: tt || req.mode === 'practice' ? 1 : Math.max(req.cars, req.players.length), grid: req.grid, players: req.players, seed: (Math.random() * 2 ** 31) | 0,
        ...(solo ? { tyreWear: 0 } : tyresFor(req.laps, track)), damage: !solo, lesson: lesson?.id, ...this.fieldFor(req),
        // the one to be passed never wears the pupil's own colours
        field: lesson ? [teamById(req.players[0].teamId === 'aurelio' ? 'solveig' : 'aurelio').drivers[0].id] : req.field,
      };
      const session = (this.session = new RaceSession(track, cfg));
      if (mission) new MissionRun(session, mission);
      if (solo) for (const v of session.vehicles) v.st.temp.fill(98);
      for (const car of session.cars) if (car.player>=0) {
        const look=car.player?this.career.second:this.career.look;
        car.team=dress(car.team,look); car.rim=rim(car.team,look);
        if (look.helmet) car.driver={...car.driver,helmet:[look.helmet,'#111621']};
      }
      await preloadCars(session.cars, this.engine.tier, (p) => stage(0.82 + p * 0.05, '차량 배치'));
      if (stale()) return;
      this.fleet = new CarFleet(this.engine.scene, session.cars, this.engine.tier); this.fleet.attachTrack(track, this.world?.street);
      world.bindGround(session.ground); this.fx = new RaceFx(this.engine.scene, track, session.cars, this.engine.tier, world, session.ground);
      this.rigs = req.players.map(() => new CameraRig(track, () => this.settings));
      const savedCam = load<CameraMode>('camera'); if (savedCam) this.rigs.forEach((r) => (r.mode = savedCam));
      this.guides = req.players.map(() => new GuideLine(track, this.engine.scene));
      this.engineers = solo ? [] : req.players.map((_, i) => new RaceEngineer(session, i));
      if (back) { await revive(back, session, this.engineers); Object.assign(session.playerCar(0)!.assists, assistsFor(req.mode, req.circuitId, this.settings.assists)); }
      this.tv = new TvDirector(track); this.replay = solo || req.mode==='mission' ? null : new Replay(session, track);
      const slot = slotOf(req.mode, req.players.length); this.keeper = slot ? new Keeper(slot, session, this.engineers, req, back?.ground, back?.info.resultId) : null;
      this.orbits = []; this.shown = [null, null]; this.blends.forEach((b) => b.stop());
      if (flying) session.beginStart();
      this.run = lesson ? new LessonRun(session, lesson) : null; this.marks = this.run ? new LessonMarks(track, this.engine.scene, this.run) : null;
      this.rewind = req.mode === 'practice' ? new Rewind(session) : null; this.cones = track.inner ? new Cones(this.engine.scene, session, this.engine.tier !== 'low') : null;
      this.ghost = tt ? new GhostRecorder() : null;
      if (this.ghost) this.ghost.best = load<TimeRecord>(ttKey(req.circuitId, req.weather))?.ghost ?? null;
      this.wire(session); this.scenery!.setLights(0); this.scenery!.setFlag('none');
      this.input.duel = req.players.length > 1; this.engine.setSplit(req.players.length); this.scenery!.setDuel(req.players.length > 1);
      stage(0.88, '엔진 예열'); await nextFrame();
      await this.audio.startRace(session);
      stage(0.94, '포메이션 랩'); await nextFrame();
      if (stale()) return;
      // draw once with everything on stage so shaders compile behind the loading screen
      this.fleet.update(1 / 60, session.weather, track.def.night, session.damage); this.updateActors(1 / 60);
      this.rigs.forEach((r, i) => { r.reset(); r.update(session.playerCar(i)?.st ?? session.cars[0], 1 / 60, this.fleet!, false); r.cam.updateMatrixWorld(); });
      await this.engine.compile(this.rigs[0].cam);
      if (stale()) return;
      this.rehearse(session);
      if (lesson || req.mode === 'mission') await this.castMedal(track, lesson);
      stage(1, '출발 준비'); await nextFrame(); await nextFrame();
      if (stale()) return;
      if (!quick && !document.hidden) save('loading', { s: Math.round((performance.now() - t0) / 100) / 10 });
      // Keep the simulation parked in loading. The saved estimate covers preparation alone.
      if (film?.playing) {
        await film.finish(show => this.ui.filmSkip(show));
        if (stale()) return;
        this.input.leaveFilm();
      }
      this.lens.fill(0); this.last = performance.now(); this.resultsShown = false; this.ttRecord = false; this.lights = 0;
      const veil = this.ui.veil, me = session.playerCar(0)?.st ?? session.cars[0];
      // the race's camera takes over from the film's: the car stays where it is on the screen, the world round it becomes the real one
      const seen = film?.visible && film.shot ? { ...film.shot } : null, shown = !!film?.visible, melt = () => { this.film.melt(); };
      if (seen) { from = seen; veil.drop(); } else if (shown) { from = null; veil.drop(); } else this.film.drop();
      // the held picture has crept closer by now: start the new camera from exactly what it shows
      if (from && !seen) { const z = veil.zoom; from.fov = (2 * Math.atan(Math.tan((from.fov * Math.PI) / 360) / z) * 180) / Math.PI; from.x *= z; from.y *= z; }
      if (back) {
        this.state = 'race'; this.input.clear(); this.input.driving = true; this.ui.startHud(session, null); this.wait = 3.2; this.reveal = shown ? melt : from ? () => veil.melt(520) : () => veil.slash(1, 420);
        this.updateCameras(1 / 60);
      } else if (flying) {
        if (this.run) this.showDemo(); else { this.state = 'race'; this.input.driving = true; this.ui.startHud(session, null); if (!again) this.tellYard(); }
        if (seen && this.run) { this.demo!.update(me, 0, 0, this.fleet!); this.reveal = melt; } else if (seen) { this.rigs[0].update(me, 1 / 60, this.fleet!, false); placeShot(this.filmCam, seen, me.x, me.y, me.z, me.yaw); this.blends[0].start(this.filmCam, me, 0.7); this.reveal = melt; } else if (shown) { if (this.run) this.demo!.update(me, 0, 0, this.fleet!); this.reveal = melt; } else { this.reveal = () => veil.slash(1, 420); this.whip = 1; this.whipWay = 1; }
      } else if (again) { this.toGrid(); this.reveal = () => veil.slash(1, 420); this.whip = 1; this.whipWay = 1; }
      else { this.intro = new IntroCamera(track, me, from); this.state = 'intro'; this.input.driving = true; this.ui.showIntro(session); this.audio.ui('sweep'); this.reveal = shown ? melt : from ? () => veil.melt(520) : () => veil.slash(1, 420); }
    } catch (err) {
      console.error(err);
      if (!stale()) { this.film.drop(); this.ui.veil.drop(); this.ui.toast('불러오지 못했습니다. 연결 상태와 화질 설정을 확인해 주세요.'); this.quitToMenu(); }
    }
  }
  /**
   * Draws a few hidden frames of the worst case (downpour, spray, lens drops) under the loading screen,
   * so the first real drop of rain does not stall the race while its shaders compile.
   */
  private rehearse(s: RaceSession) {
    const w = s.weather as { rain: number; wet: number; wetLine: number; cloud: number }, keep = { rain: w.rain, wet: w.wet, wetLine: w.wetLine, cloud: w.cloud };
    const view = this.views[0]; view.camera = this.rigs[0].cam; view.focusCar = s.playerCar(0)?.st.id ?? 0; view.speed = 60; view.ownCar = 0; view.rect.x = view.rect.y = 0; view.rect.w = view.rect.h = 1;
    this.activeViews.length = 0; this.activeViews.push(view);
    for (let k = 0; k < 3; k++) {
      const wet = k < 2; if (wet) { w.rain = 1; w.wet = 0.9; w.wetLine = 0.8; w.cloud = 1; } else Object.assign(w, keep);
      view.wetLens = wet ? 0.8 : 0; this.updateActors(1 / 30); this.engine.render(this.activeViews, 1 / 30);
    }
    Object.assign(w, keep); view.speed = 0; view.wetLens = 0; this.fx?.clear(); this.activeViews.length = 0;
  }
  /** the medals carry the circuit they are won on, or the stretch of road the lesson is about */
  private async castMedal(track: Track, l: Lesson | null) {
    await document.fonts.load("900 64px 'Flash Latin'").catch(() => []);
    const map = mapOf(track.def.id), w = this.run?.w, part: number[] = [];
    if (w) for (let q = 0; q <= w.span; q += 6) { const i = track.idx(w.s0 + q); part.push(track.x[i], track.z[i]); }
    this.finale.trophy.prepare(this.engine.renderer, w ? fit(part, false, 0.54, 120) : fit(map.p, true), !w, 'FLASH ONE', l ? 'LICENSE 0' + (LESSONS.indexOf(l) + 1) : track.def.name.split(' ').sort((a, b) => b.length - a.length)[0], this.engine.tier === 'low' ? 512 : 1024);
  }
  /** the browser took the GPU away and gave it back: car paint lives only on the GPU, so build it again */
  private async rebuildCars() {
    this.showroom?.invalidate();
    const s = this.session, f = this.fleet; if (!s || !f) return;
    await preloadCars(s.cars, this.engine.tier); if (this.session !== s || this.fleet !== f) return;
    f.dispose(); this.fleet = new CarFleet(this.engine.scene, s.cars, this.engine.tier); this.fleet.attachTrack(s.track, this.world?.street);
    this.fleet.update(1 / 60, s.weather, s.track.def.night, s.damage);
  }
  private toGrid() {
    const s = this.session!, fly = this.state === 'intro' ? this.intro : null, car = s.playerCar(0)?.st ?? s.cars[0], split = s.config.players.length > 1;
    if (fly && split) this.cut(); // two pictures from one: there is nothing to glide between
    else if (fly && (fly.t < fly.length || this.rigs[0].mode !== 'chase')) this.blends[0].start(fly.cam, car, fly.t < fly.length ? 0.55 : 0.4);
    this.state = 'race'; this.input.clear(); this.input.driving = true; this.rigs.forEach((r) => r.reset());
    this.ui.startHud(s, s.config.players.length > 1 ? this.settings.splitDir : null);
    if (s.startSwap) this.ui.toast(s.startSwap === 'I' || s.startSwap === 'W' ? `노면 젖음, ${COMPOUNDS[s.startSwap].nameKo} 장착` : '노면 마름, 미디엄 장착');
    else if (fly) this.tellYard();
    s.beginStart();
  }
  /** the help with the steering that the settings promise is off on the practice ground: say so on the way in */
  private tellYard() { if (this.session?.config.circuitId === YARD.id && this.settings.assists.guide > 0) this.ui.toast('훈련장: 트랙 유지 꺼짐'); }
  private endRace(keepScreen = false) {
    this.unhook.forEach((f) => f()); this.unhook = []; this.finale.stop();
    this.keeper?.detach(); this.keeper = null; this.wait = 0; this.ui.countdown(0);
    this.audio.stopRace(); this.fleet?.dispose(); this.fx?.dispose(); this.guides.forEach((g) => g.dispose());
    this.run?.dispose(); this.marks?.dispose(); this.cones?.dispose(); this.cones = null; this.run = null; this.demo = null; this.marks = null; this.rewind = null; this.report = null; this.coachOn = false; this.ghost = null;
    this.fleet = null; this.fx = null; this.guides = []; this.session?.events.clear(); this.session = null; this.replay = null; this.rigs = []; this.engineers = []; this.activeViews.length = 0;
    if (!keepScreen) this.ui.hideAll();
  }

  private slotOf(car: number) { return this.session?.cars[car]?.player ?? -1; }
  private ownCarFinished(slot: number) { const v = this.session?.playerCar(slot); return v ? v.st.finished : true; }

  private wire(s: RaceSession) {
    const on = s.events.on.bind(s.events), h = this.unhook;
    h.push(on('light', (e) => { this.lights = e.n; this.scenery?.setLights(e.n); this.rigs.forEach((r) => { r.hold = -2 - 1.3 * e.n; r.punch(-16); }); }));
    h.push(on('lightsOut', () => { this.lights = 0; this.scenery?.setLights(0); this.rigs.forEach((r) => { r.kick(0.4); r.hold = 0; r.punch(95); }); this.input.rumble(0, 0.9, 0.9, 320); }));
    h.push(on('yellow', (e) => this.scenery?.setFlag(e.on ? 'yellow' : 'none')));
    h.push(on('chequered', () => this.scenery?.setFlag('chequered')));
    // what is seen of a crash; a replay sends these again
    h.push(on('crash', (e) => this.fx?.crash(e)), on('partOff', (e) => this.fx?.torn(e.piece, e.force)), on('clatter', (e) => this.fx?.clatter(e.piece, e.speed, e.broken)));
    h.push(on('collision', (e) => {
      const A = s.cars[e.a], B = s.cars[e.b];
      for (const id of [e.a, e.b]) { const p = this.slotOf(id); if (p >= 0) { const o = id === e.a ? B : A, me = s.cars[id]; this.rigs[p]?.kick(clamp(e.force * 0.07, 0.1, 1), Math.sign((me.x - o.x) * Math.cos(me.yaw) - (me.z - o.z) * Math.sin(me.yaw))); this.input.rumble(p, e.force * 0.08, 0.5, 160); } }
    }));
    h.push(on('wall', (e) => {
      const c = s.cars[e.car];
      const p = this.slotOf(e.car); if (p >= 0) { this.rigs[p]?.kick(clamp(e.force * 0.09, 0.1, 1.4), c.d > 0 ? -1 : 1); this.input.rumble(p, e.force * 0.1, 0.6, 220); }
    }));
    h.push(on('lesson', (e) => {
      if (e.phase === 'roll') { this.rigs.forEach((r) => r.reset()); this.fx?.clear(); this.fleet?.setGhost(null); this.coachOn = false; this.report = null; }
      else if (e.phase === 'done') this.lessonDone();
      else if (e.phase === 'shown' && this.demo) this.demo.over = 0;
    }));
    h.push(on('finish', (e) => { if (e.pos === 1 && s.config.mode !== 'mission') { const c = s.cars[e.car]; this.fx?.confetti(c.x, c.y, c.z); } }));
    h.push(on('lap', (e) => { if (s.config.mode === 'timetrial' && this.slotOf(e.car) === 0) this.timeTrialLap(e.time, e.valid); }));
  }
  private lessonDone() {
    const run = this.run!;
    const won = licenseResult(this.career, run.lesson, run.result!);
    if (won.failed) this.ui.toast('결과 저장 실패');
    this.report = { run, ...won };
  }
  /** the instructor's run as a glass car, unless it would sit inside our own */
  private updateCoach() {
    const run = this.run!, k = run.lesson.kind, p = run.phase === 'drive' && (k === 'time' || k === 'gates') ? run.coach.trace.pose(run.t, this.coachPose) : null;
    if (p) { const c = run.v.st, d = Math.hypot(p.x - c.x, p.z - c.z); this.coachOn = d > (this.coachOn ? 4.4 : 5.4); this.coachPose.dist = run.p; }
    this.fleet!.setGhost(p && this.coachOn ? this.coachPose : null);
  }
  /** this time trial run set a new personal best */
  private ttRecord = false;
  private timeTrialLap(time: number, valid: boolean) {
    const g = this.ghost!, id = this.request!.circuitId, key = ttKey(id, this.request!.weather), rec = load<TimeRecord>(key);
    if (valid && time > 20 && (!rec || time < rec.best)) {
      const trace = g.take(); g.best = trace; save(key, { best: time, team: this.request!.players[0].teamId, ghost: trace } satisfies TimeRecord);
      const m = medalFor(time, this.medalTimes(id)), was = rec ? medalFor(rec.best, this.medalTimes(id)) : null;
      this.ttRecord = true;
      this.ui.toast(m && m !== was ? `${MEDAL_NAME[m]} 달성` : '신기록');
    }
    g.startLap();
  }

  // ───────────────────────── input
  private action(e: ActionEvent) {
    const s = this.session; if (!s) return;
    if (e.action === 'pause') { if (this.state === 'race' || this.state === 'intro') this.pause(); return; }
    if (e.action === 'skip') { if (this.state === 'intro' && !this.paused) this.skip(); return; }
    if (this.state !== 'race' || this.paused) return;
    const v = s.playerCar(e.slot); if (!v) return;
    const p = v.st.pit;
    if (e.action === 'camera') { const r = this.rigs[e.slot], was = this.shown[e.slot]; if (r && was) this.blends[e.slot].start(was, v.st, 0.3); const m = r?.cycle(); if (m && e.slot === 0) save('camera', m); this.audio.ui('move'); }
    else if (e.action === 'reset') {
      if (this.run) { this.cut(-1, 300); this.run.restart(); }
      else if (this.rewind?.back()) { this.cut(-1, 300); this.rigs.forEach((r) => r.reset()); this.fx?.clear(); this.audio.ui('back'); }
      else s.resetCar(v.st.id);
    }
    else if (e.action === 'hud') { const order: Settings['hud'][] = ['full', 'minimal', 'off']; this.hudLevel = order[(order.indexOf(this.hudLevel) + 1) % 3]; this.updateSettings({ hud: this.hudLevel }); }
    else if (!isRace(s.config.mode)) return;
    else if (e.action === 'pit') { if (e.compound) s.requestPit(v.st.id, p.phase === 'requested', e.compound); else s.requestPit(v.st.id, p.phase !== 'requested'); }
    else if (e.action === 'nextTyre' || e.action === 'prevTyre') s.requestPit(v.st.id, p.phase === 'requested', TYRES[(TYRES.indexOf(p.next) + (e.action === 'nextTyre' ? 1 : 4)) % 5]);
  }
  /** test driver: follows the line like a decent human */
  private drive(slot: number, out: Controls) {
    const s = this.session!, v = s.playerCar(slot)!, c = v.st, t = s.track, wet = s.weather.wetLine;
    out.steer = steerToward(v, t, (i) => t.line[i], wet);
    const ped = pedalToward(v, t.vRef[t.idx(c.s + c.u * 0.08)] * Math.sqrt((v.maxLat(50, wet) / v.maxLat(50, 0)) * v.cornering(c.u)) * this.bot);
    out.throttle = clamp(ped, 0, 1); out.brake = clamp(-ped, 0, 1); out.boost = c.battery > 0.4 && ped > 0.9 && c.u > 50;
    out.shift = v.assists.autoGear ? 0 : c.throttle > 0.5 && v.gearRatio(c.gear) > 0.965 ? 1 : c.gear > 1 && v.gearRatio(c.gear - 1) < 0.9 && c.shiftT > 0.1 ? -1 : 0;
  }

  // ───────────────────────── frame
  private frame(now: number) {
    let raw = (now - this.last) / 1000; this.last = now;
    if (!(raw > 0)) return;
    raw = Math.min(raw, 0.25);
    // ignore sub-millisecond rAF jitter so motion stays even
    this.smoothDt = Math.abs(raw - this.smoothDt) < 0.004 ? damp(this.smoothDt, raw, 12, raw) : raw;
    this.tick(Math.min(this.smoothDt, 0.1) * this.timeScale);
  }
  /** auto quality: steps the tier down when resolution alone cannot save the frame rate; in a race only if it is really bad */
  private tuneT = 0;
  private tuneQuality(dt: number) {
    this.tuneT += dt; if (this.tuneT < 0.5) return; this.tuneT = 0;
    const e = this.engine; if (!e.struggling || !(this.state === 'race' || this.state === 'after' ? e.crawling : this.state !== 'loading')) return;
    if (e.lowerTier()) { this.fx?.setTier(e.tier); this.ui.toast('화질 자동 조절'); }
  }
  /** while somebody is choosing, the film for what they are looking at is put together on its own thread */
  private warmFilm(dt: number) {
    const f = this.filmFor; f.t += dt; if (f.t < 0.9 || !Film.ok()) return; f.t = -1e9;
    const p = this.ui.profile, page = this.ui.page; const at = page === 'duel' ? p.duel.circuit : ['gp', 'timetrial', 'season', 'school', 'practice'].includes(page) ? f.circuit || p.circuit : p.circuit; const me = p.players[0]; this.film.want(at, page === 'duel' ? this.filmCars('duel', p.players) : this.filmCars(['timetrial', 'school', 'practice'].includes(page) ? page : 'gp', [{ ...me, teamId: f.team, seat: f.seat as 0 | 1 }]));
  }
  tick(dt: number) {
    this.clock += dt; this.tuneQuality(dt); if (this.state === 'menu') this.warmFilm(dt);
    const s = this.session, st = this.state;
    if (st === 'menu' || st === 'loading' || !s || !this.world) {
      this.input.poll(dt, this.speeds);
      if ((st === 'menu' || this.leaving) && this.showroom) { if (this.leaving) this.leaving += dt; const v = this.showroom.update(dt), e = this.engine; if (!this.ui.covered && this.showroom.news(dt, e.stale || !!this.reveal)) e.render([v], dt); else e.rest(); if (st === 'menu') this.showroom.bench.update(dt); this.unveil(); }
      this.audio.update(dt, []); return;
    }
    const P = s.config.players.length;
    if (this.paused) { this.input.poll(dt, this.speeds); this.freeze(dt); this.audio.update(dt, this.activeListeners); return; }
    // a race picked up again stands still until its driver has found the wheel
    if (this.wait > 0) {
      this.wait -= dt; const n = Math.ceil(this.wait); this.ui.countdown(Math.max(0, Math.min(3, n))); this.input.poll(dt, this.speeds);
      if (this.wait > 0) { this.freeze(dt); this.unveil(); this.ui.updateHud(0); this.audio.update(dt, this.activeListeners); return; }
    }

    // controls
    for (let i = 0; i < P; i++) this.speeds[i] = s.playerCar(i)?.st.speed ?? 0;
    const ctl = this.input.poll(dt, this.speeds);
    if (st === 'race') for (let i = 0; i < P; i++) { if (this.bot && (s.phase === 'race' || s.phase === 'finished')) this.drive(i, ctl[i]); s.setControls(i, ctl[i]); }

    // world; the finale stretches time
    const real = dt; if (this.finale.on) dt *= this.finale.step(dt, this.driven); this.driven = s.cars[Math.max(0, s.playerCar(0)?.st.id ?? 0)].speed * dt;
    if (this.demo && st === 'demo') dt *= this.demo.rate(real);
    if (st === 'replay') this.updateReplay(dt);
    else if (st !== 'intro') { s.update(dt); this.replay?.capture(dt); for (const e of this.engineers) e.update(dt); if (st === 'race') this.keeper?.tick(dt); }
    else s.update(dt);
    if (this.ghost && st === 'race') this.updateGhost(dt);
    if (this.run) { if (st !== 'demo') this.updateCoach(); this.marks!.update(); }
    this.cones?.update(dt);

    // cars first: onboard cameras ride on this frame's body pose, not the last one
    this.fleet!.update(dt, s.weather, s.track.def.night, s.damage);
    if (this.demo && st === 'demo') { if (this.demo.over > 1.15) { this.cut(1, 380, true); this.demo.again(); this.fleet!.update(0, s.weather, s.track.def.night, s.damage); } this.demo.update(s.playerCar(0)!.st, dt, real, this.fleet!); }
    this.updateCameras(this.finale.on ? Math.min(real, Math.max(dt, real * 0.55)) : dt);
    this.updateActors(dt);
    this.engine.render(this.activeViews, dt); this.unveil();
    this.ui.updateHud(dt);
    this.audio.update(real, this.activeListeners);
    this.flow(real);
  }
  /** the race stands still, and so does its picture: drawn again only when something else has changed it (the size, a setting), and once a second in case nobody said so */
  private freeze(dt: number) { const e = this.engine; if ((this.still += dt) >= 1 || e.stale || this.reveal) { this.still = 0; e.render(this.activeViews, 0); } e.rest(); }
  private still = 0;
  private unveil() { const f = this.reveal; if (f) { this.reveal = null; f(); } }
  private driven = 0;
  private activeViews: ViewSpec[] = []; private activeListeners: Listener[] = [];

  private ghostAt = -1;
  private updateGhost(dt: number) {
    const s = this.session!, g = this.ghost!, c = s.cars[0], lp = s.laps[0];
    if (c.lap >= 0) g.capture(c, dt);
    const p = c.lap >= 0 ? g.at(lp.cur) : null;
    // on a lap that runs over itself it stays on the road it came along
    if (p && s.track.deck) { let q = s.track.project(p.x, p.z, this.ghostAt); if (Math.abs(q.d) > 50) q = s.track.project(p.x, p.z, -1); this.ghostAt = q.i; p.y = q.y; }
    else if (p) p.y = s.track.project(p.x, p.z, -1).y; else this.ghostAt = -1;
    this.fleet!.setGhost(p);
  }

  private updateReplay(dt: number) {
    const h = this.clips[this.clip]; if (!h || !this.replay) return;
    const end = h.t1 - this.clipT, slow = h.label.includes('위로') && end < 3.4 && end > 1.4 ? 0.45 : 1;
    this.clipT += dt * slow; this.replay.apply(this.clipT, dt * slow);
    if (this.clipT >= h.t1) { this.clip++; this.startClip(); }
  }

  private updateCameras(dt: number) {
    const s = this.session!, st = this.state, P = s.config.players.length, split = P > 1 && (st === 'race');
    if (st === 'race' && s.phase === 'grid') for (const r of this.rigs) r.hold = Math.max(-2, r.hold - dt * 0.7);
    this.whip = Math.max(0, this.whip - dt * 4.6); const tear = this.whip > 0 ? this.whipWay * 0.2 * (1 - easeOut(1 - this.whip)) : 0;
    const V = this.activeViews; V.length = 0; this.activeListeners.length = 0;
    const horiz = this.settings.splitDir === 'horizontal';
    const n = split ? P : 1;
    for (let i = 0; i < n; i++) {
      const view = this.views[i], ls = this.listeners[i];
      let cam: THREE.PerspectiveCamera, car = st === 'after' || st === 'results' ? this.star() : s.playerCar(i)?.st ?? s.cars[0], mode: CameraMode = 'tv';
      if (st === 'intro') { if (this.intro!.update(dt)) this.toGrid(); if (this.state === 'intro') cam = this.intro!.cam; else { this.rigs[0].update(car, dt, this.fleet!, false); cam = this.blends[0].apply(this.rigs[0].cam, car, dt); } }
      else if (st === 'demo') { cam = this.demo!.cam; mode = this.demo!.mode; }
      else if (st === 'replay') { this.tv!.shift = 0; car = s.cars[this.clips[this.clip]?.car ?? 0]; this.tv!.update(car, dt); cam = this.tv!.cam; }
      else if (st === 'race' && !car.finished && car.player >= 0) { const rig = this.rigs[i]; rig.update(car, dt, this.fleet!, this.input.look[i], split && horiz); cam = this.input.look[i] ? rig.cam : this.blends[i].apply(rig.cam, car, dt); mode = rig.mode; }
      else {
        // after the flag the camera lets go of the tail and walks round the car; left alone it goes on to show the rest of the podium
        this.tvT += dt / n;
        const o = this.orbits[i] ?? (this.takeOrbit(i), this.orbits[i]);
        if (st === 'results' && !this.run && s.config.mode!=='mission' && isRace(s.config.mode) && this.tvT > 13) { this.tvT = 4; this.cut(1, 360, true); this.tvCar = (this.tvCar + 1) % Math.min(4, s.standings.length); }
        const other = st === 'results' && this.tvCar > 0 ? s.cars[s.standings[this.tvCar - 1].car] : car;
        if (other !== car) { car = other; this.tv!.style = 'auto'; this.tv!.shift = -0.45; this.tv!.update(car, dt); cam = this.tv!.cam; } else { o.update(car, dt); cam = o.cam; }
      }
      this.shown[i] = cam; view.whip = tear ? this.tear : undefined; view.grade = this.finale.on ? this.finale.grade : undefined; this.tear.x = tear;
      view.camera = cam; view.focusCar = car.id;
      view.speed = mode === 'tv' ? 0 : car.speed;
      // the player's own car rides with the camera, so speed must not smear it
      view.ownCar = mode === 'tcam' ? 3.7 : mode === 'cockpit' ? 3.2 : mode === 'nose' ? 1.4 : 0;
      const rain = s.weather.rain, onboard = mode === 'cockpit' || mode === 'tcam' || mode === 'nose';
      this.lens[i] = damp(this.lens[i], mode === 'tv' ? rain * 0.35 : clamp01(rain * 0.9 + car.dirty * s.weather.wet * 0.9) * (onboard ? 1 : 0.55), 1.4, dt);
      view.wetLens = this.lens[i];
      if (!split) { view.rect.x = view.rect.y = 0; view.rect.w = view.rect.h = 1; }
      else if (horiz) { view.rect.x = 0; view.rect.w = 1; view.rect.h = 0.5; view.rect.y = i * 0.5; }
      else { view.rect.y = 0; view.rect.h = 1; view.rect.w = 0.5; view.rect.x = i * 0.5; }
      cam.updateMatrixWorld();
      ls.carId = car.id; ls.mode = mode; ls.pos.copy(cam.position); cam.getWorldDirection(ls.forward); ls.pan = split ? (i ? 0.45 : -0.45) : 0;
      V.push(view); this.activeListeners.push(ls);
    }
    this.guides.forEach((g, i) => { const v = s.playerCar(i); if (v) g.update(v.st, v.maxLat(50, s.weather.wetLine) / v.maxLat(50, 0) * v.st.grip / Math.max(0.3, v.axleMu(true, 0) / 1.78) * v.cornering(50) || 1, st === 'race' && !v.st.finished ? this.settings.racingLine : 'off', dt); });
  }

  private tear = { x: 0, y: 0, hold: 0, cx: 0.5 };
  private focus: THREE.Vector3[] = [];
  private updateActors(dt: number) {
    const s = this.session!, w = this.world!;
    this.focus.length = 0;
    for (const v of this.activeViews) { const c = s.cars[Math.max(0, v.focusCar)]; const f = (this.focusPool[this.focus.length] ??= new THREE.Vector3()); f.set(c.x + Math.sin(c.yaw) * 14, c.y, c.z + Math.cos(c.yaw) * 14); this.focus.push(f); }
    if (!this.focus.length) this.focus.push((this.focusPool[0] ??= new THREE.Vector3()).set(s.cars[0].x, s.cars[0].y, s.cars[0].z));
    w.update(dt, this.clock, s.weather, this.focus);
    this.scenery!.update(dt, this.clock, s.weather, this.activeViews[0]?.camera.position ?? this.focus[0], s.cars);
    this.fx!.update(dt, this.clock, s.weather);
    this.rearLights();
  }
  private focusPool: THREE.Vector3[] = [];
  /** red rear lights of the nearest cars, mirrored in the wet road */
  private rearLights() {
    const s = this.session!, w = this.world!, cam = this.activeViews[0]?.camera; let n = 0;
    if (cam && s.weather.wet > 0.05) for (const c of s.cars) {
      if (n >= w.carLights.length) break;
      const dx = c.x - cam.position.x, dz = c.z - cam.position.z;
      if (c.retired || dx * dx + dz * dz > 22500) continue;
      const blink = c.brake > 0.1 ? 1 : Math.sin(this.clock * 24 + c.id) > 0 ? 0.85 : 0.12;
      w.carLights[n++].set(c.x - Math.sin(c.yaw) * 2.35, c.y + 0.35, c.z - Math.cos(c.yaw) * 2.35, blink);
    }
    w.carLightCount.value = n;
  }
  /** dev/test: run the race without drawing */
  fastForward(seconds: number) {
    const s = this.session; if (!s) return;
    if (this.state === 'intro') this.toGrid();
    const ctl: Controls = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 };
    for (let t = 0; t < seconds; t += 1 / 60) {
      for (let i = 0; i < s.config.players.length; i++) { if ((s.phase === 'race' || s.phase === 'finished') && this.bot) this.drive(i, ctl); s.setControls(i, ctl); }
      s.update(1 / 60); this.replay?.capture(1 / 60); for (const e of this.engineers) e.update(1 / 60); this.keeper?.tick(1 / 60);
      if (this.ghost) this.updateGhost(1 / 60);
    }
  }

  /** what happens after the flag */
  private flow(dt: number) {
    const s = this.session; if (!s) return;
    if (this.state === 'race' && s.tutor instanceof MissionRun && s.tutor.result) {
      const run = s.tutor, r = run.result!, won = r.medal ? missionResult(this.career, run.mission, r.medal, r, s.playerCar(0)!.potential.sponsor) : null;
      if (won?.failed) this.ui.toast('결과 저장 실패');
      this.finish(r.medal, !!won?.best); this.ui.showMission(run, won);
    } else if (this.state === 'race' && this.run?.phase === 'done') {
      const x = this.report!; this.fleet!.setGhost(null); this.finish(x.run.result!.medal, x.best, x.card); this.ui.showLesson(s, x);
    } else if (this.run || s.tutor instanceof MissionRun) { /* the finale has it */
    } else if (this.state === 'race' && isRace(s.config.mode)) {
      const humans = s.cars.filter((c) => c.player >= 0);
      if (humans.length && (humans.every((c) => c.finished || c.retired) || s.over)) { if (humans.length > 1) { const w = this.star(); this.cut(1, 420, true); this.orbits[0] = this.orbits[w.player]; if (!this.orbits[0]) this.takeOrbit(0, 3.2, w); } this.state = 'after'; this.afterT = 0; this.tvCar = 0; this.input.driving = false; this.engine.setSplit(1); if (!this.orbits[0]) this.takeOrbit(0); }
    } else if (this.state === 'after') {
      this.afterT += dt;
      if (this.afterT > 5) { this.state = 'results'; this.tvCar = 0; this.tvT = 0; this.showResults(); this.audio.music('results'); }
    }
  }
  /** across the line in a mission or a lesson: nobody drives any more, the picture goes on */
  private finish(medal: Medal, best: boolean, card: '' | 'card' | 'up' = '') {
    this.state = 'results'; this.input.driving = false; this.tvT = 0; this.tvCar = 0; const c = this.star(), from = this.shown[0] ?? this.rigs[0].cam, o = (this.orbits[0] ??= new OrbitView(this.session!.track));
    o.take(from, c, true); this.blends[0].stop(); this.finale.start(medal, best, matchMedia('(prefers-reduced-motion: reduce)').matches, this.session!.track.def.night, card);
  }
  skipFinale() { this.finale.skip(); }
  private lastExtra: Parameters<UI['showResults']>[1] | null = null;
  private showResults() {
    const s = this.session!; if (!this.orbits[0]) this.takeOrbit(0, 3.2, this.star());
    // the tables come in over one side: the car moves over to the other
    this.tvCar = 0; this.orbits[0].to(isRace(s.config.mode) ? { az: 0.82, el: 0.09, r: 11.8, fov: 40, ty: 0.6, x: -0.57, y: 0.23 } : { az: 0.7, el: 0.12, r: 8.2, fov: 38, ty: 0.55, x: 0.52 }, 3.6);
    if (!this.resultsShown) {
      s.classify();
      const points = pointsFor(s);
      let { earned, training } = raceRewards(s, points);
      const draft = this.inSeason && this.tale?.phase === 'race' && this.request?.tag === saga.tagOf(this.tale)
        ? structuredClone(this.tale) : null;
      let bonus = draft ? saga.raceDone(draft, resultOf(s, points), this.career.kit) : 0;
      const paid = this.keeper && this.career.resultId === this.keeper.resultId;
      if (paid) this.keeper?.done();
      const payable = this.keeper || draft || earned || training;
      this.resultsShown = !!paid || !payable || ((!this.inSeason || !!draft) &&
        this.settle(draft, earned + bonus, training, this.keeper));
      if (paid || !this.resultsShown) earned = training = bonus = 0;
      this.lastExtra = {
        earned, training, bonus, points, season: this.inSeason ? this.season() : null, newRecord: this.ttRecord, medal: s.config.mode === 'timetrial' && s.laps[0].best > 0 ? medalFor(s.laps[0].best, this.medalTimes(s.track.def.id)) : null, canReplay: !!this.replay && this.replay.highlights.length > 0,
        gained: s.config.players.map((_, slot) => { const v = s.playerCar(slot)!, st = s.standings.find((q) => q.car === v.st.id)!; return { slot, from: st.startPos, to: st.pos }; }),
      };
    }
    this.ui.showResults(s, this.lastExtra!);
  }
}
void smoothstep;
