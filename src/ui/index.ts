import { missionsPage, missionFinale } from './missions';
import type { MissionRun } from '../sim/mission';
import { keyRevision } from '../input/bindings';
import type { Beat } from '../game/finale';
import type { FinaleView } from './finale';
import '../styles/finale.css';
import '../styles/garage.css';
import '../styles/missions.css';
import '../styles/circuits.css';
import '../styles/season.css';
import '../styles/license.css';
import '../styles/account.css';
import { accountPage } from './account';
/** FLASH ONE user interface: menus + broadcast HUD. Contract: docs/UI-CONTRACT.md */
import type { Film } from '../film/index';
import '../styles/fonts.css';
import '../styles/base.css';
import '../styles/menu.css';
import '../styles/hud.css';
import '../styles/help.css';
import '../styles/touch.css';
import type { Input } from '../input/input';
import { touchDevice } from '../input/touch';
import { TouchDeck } from './touch';
import { isRace, type GameMode, type SessionLike, type WeatherMode } from '../core/types';
import type { LessonReport, ResultsExtra, UIHost } from './contract';
import type { Ctx } from './ctx';
import { div, el, reducedMotion, span } from './dom';
import { HudView, type HudSession, type Split } from './hud';
import { Loading, ReplayBar, introPage, pausePage, resultsPage } from './flow';
import { mainPage } from './home';
import { titlePage } from './menus';
import { seasonPage } from './season';
import { demoPage, type DemoPage } from './demo';
import { lessonFinale, schoolPage } from './lessons';
import type { LessonRun } from '../sim/school';
import { Nav, type NavDir, type Page } from './nav';
import { Veil, enter, leave, motionVars, recall, type Way } from './motion';
import { loadProfile, saveProfile } from './profile';
import { controlsPage, settingsPage } from './settings';
import { helpPage } from './help';
export type { LessonReport, ResultsExtra, SchoolRecords, SeasonState, StartRequest, UIHost, UiSound } from './contract';
export type { NavDir } from './nav';

export class UI {
  private readonly layer = { hud: div('ui__hud'), scr: div('ui__scr'), rep: div('ui__rep'), toast: div('ui__toast') };
  /** the old picture while the world changes; two dark panes with a slanted edge that stretch from screen to screen */
  readonly veil = new Veil();
  private readonly panes = [div('pane pane--l'), div('pane pane--r')] as const;
  private readonly nav_: Nav;
  private readonly ctx: Ctx;
  private views: HudView[] = [];
  private session: SessionLike | null = null;
  private loading: Loading | null = null;
  private replay_: ReplayBar | null = null;
  private toastT = 0;
  private under: Page | null = null;

  private readonly deck?: TouchDeck;
  constructor(readonly root: HTMLElement, readonly host: UIHost, input?: Input) {
    root.classList.add('ui'); motionVars(root); root.append(this.veil.el, this.layer.hud, div('panes', ...this.panes), this.layer.scr, this.layer.rep, this.layer.toast);
    this.layer.toast.setAttribute('role', 'status');
    this.nav_ = new Nav((k) => host.uiSound(k));
    root.dataset.device = 'key'; this.nav_.onDevice = (d) => { root.dataset.device = d; };
    const profile = loadProfile();
    const touchOnly = touchDevice();
    if (input && touchOnly) this.deck = new TouchDeck(root, input, host);
    this.ctx = {
      host, nav: this.nav_, profile, touchOnly,
      save: () => saveProfile(profile), open: (p) => this.open(p),
      main: () => this.open(mainPage(this.ctx)), season: () => this.open(seasonPage(this.ctx)),
      settings: (back) => this.open(settingsPage(this.ctx, back, this.views.length > 0)), controls: (back) => this.open(controlsPage(this.ctx, back, this.duelOn() ? 'duel' : undefined)),
      help: (back) => this.open(helpPage(this.ctx, back, this.duelOn())),
    };
    window.addEventListener('resize', () => this.views.forEach((v) => v.resize()));
    if (reducedMotion()) root.classList.add('calm');
  }

  // ───────────────────────── screens
  private open(p: Page | null) {
    const old = this.nav_.page, way: Way = old && p && (p.depth ?? 9) < (old.depth ?? 9) ? -1 : 1;
    if (old && old.el !== p?.el) leave(old.el,way);
    if (old && p && old !== p && old.id !== 'replay' && p.depth !== undefined && p.depth !== old.depth) this.host.uiSound('sweep');
    if (p && this.deck && !p.el.querySelector('.touch-nav')) {
      const skip = p.id === 'intro' || p.id === 'replay';
      const back = p.back && !['title', 'look', 'account', 'pause', 'potential', 'patches', 'results', 'finale'].includes(p.id);
      if (skip || back) {
        const b = el('button', 'touch-nav', skip ? '건너뛰기' : '‹  뒤로');
        b.setAttribute('aria-label', skip ? '건너뛰기' : '뒤로');
        b.onclick = () => { if (skip) p.start?.(); else { this.host.uiSound('back'); p.back?.(); } };
        p.el.append(b);
      }
    }
    if (p) { recall(p.el); this.layer.scr.append(p.el); enter(p.el, way, { delay: old ? 70 : 0 }); }
    this.pane(p?.pane);
    this.layer.scr.dataset.id = p?.id ?? '';
    this.layer.hud.classList.toggle('behind', !!p && this.views.length > 0);
    this.nav_.open(p);
    if (p?.id !== 'loading') this.loading = null;
  }
  private pane(q: Page['pane']) {
    const [l, r, k = 0.9] = q ?? [0, 0]; const set = (e: HTMLElement, w: number, s: number) => { e.style.transform = `translateX(${s * (w ? w : -7)}rem) skewX(-7deg)`; if (w) e.style.opacity = String(k); };
    set(this.panes[0], l, 1); set(this.panes[1], r, -1);
  }
  private dropHud() { this.deck?.stop(); this.under = null; this.flagged = false; this.views.forEach((v) => { v.dispose(); leave(v.el, 1, 160, 'in'); }); this.views = []; delete this.layer.hud.dataset.split; this.root.classList.remove('racing'); }
  private dropReplay() { this.replay_ = null; }

  /** opening titles; any key goes on to the main menu */
  showTitle(): void { this.dropHud(); this.dropReplay(); this.open(titlePage(this.ctx)); }
  showMenu(screen: 'main' | 'season' | 'school' | 'missions' = 'main'): void {
    this.dropHud(); this.dropReplay(); this.session = null;
    this.open(screen === 'missions' ? missionsPage(this.ctx) : screen === 'season' ? seasonPage(this.ctx) : screen === 'school' ? schoolPage(this.ctx) : mainPage(this.ctx));
  }
  showLoading(circuitId: string, cfg: { mode: GameMode; laps: number; weather: WeatherMode; lesson?: string; /** whose garage it is */ car?: { team: string; seat: number } }, film: Film | null = null): void {
    this.dropHud(); this.dropReplay();
    const l = new Loading(circuitId, cfg, !!film); if (film) { film.onFirst = () => l.roll(); film.onTick = (kmh, x) => l.tick(kmh, x); film.onLost = () => l.plain(); }
    this.open({ id: 'loading', el: l.el }); this.loading = l;
  }
  showAccount(): void { this.open(accountPage(this.ctx)); }
  get profile() { return this.ctx.profile; }
  get page() { return this.nav_.page?.id ?? ''; }
  /** a picture lies over everything, and it has finished moving in */
  get covered() { return !!this.nav_.page?.full && performance.now() - this.nav_.shownAt > 1200; }
  filmSkip(show: boolean) { this.loading?.skip(show); }
  setLoading(p: number, label: string): void { this.loading?.set(p, label); }
  showIntro(session: SessionLike): void { this.dropHud(); this.dropReplay(); this.session = session; this.open(introPage(this.ctx, session)); }

  private hudKeys = keyRevision;
  startHud(session: HudSession, split: Split): void {
    this.hudKeys = keyRevision;
    this.dropHud(); this.dropReplay(); this.session = session; this.open(null); this.root.classList.add('racing');
    const slots = session.cars.filter((c) => c.player >= 0).map((c) => c.player).sort();
    this.views = (split ? [0, 1] : [slots[0] ?? 0]).map((s) => this.view(s, split, true));
    if (split) this.layer.hud.dataset.split = split;
    this.layer.hud.append(...this.views.map((v) => v.el)); this.views.forEach((v) => v.arrive());
    this.deck?.start(session, split);
  }
  private view(slot: number, split: Split, help: boolean) {
    const s = this.session as HudSession, first = this.ctx.profile.done[UI.kind(s)] === 0;
    return new HudView(this.host, s, slot, split, this.ctx.profile, (help && first) || !!s.track.inner, this.root.dataset.device === 'pad');
  }
  /** two people are driving right now: explanations show both sets of keys */
  private duelOn = () => this.views.length > 0 && this.session?.config.mode === 'duel';
  private static kind = (s: SessionLike) => (s.config.mode === 'duel' ? 'duel' : isRace(s.config.mode) ? 'race' : 'tt');
  /** lay the running HUD out for another split; safe to call at any time, does nothing unless two players are racing */
  setSplit(split: Exclude<Split, null>): void {
    if (this.views.length !== 2 || this.layer.hud.dataset.split === split) return;
    const old = this.views;
    this.views = old.map((v) => this.view(v.slot, split, true).adopt(v));
    old.forEach((v) => v.dispose());
    if (!this.nav_.page) this.deck?.start(this.session!, split);
    this.layer.hud.dataset.split = split; this.layer.hud.replaceChildren(...this.views.map((v) => v.el));
  }
  updateHud(dt: number): void { this.deck?.update(); if (this.dem && this.nav_.page === this.dem.page) this.dem.update(dt); for (const v of this.views) v.update(dt); if (this.views.length) this.afterFlag(); }
  /** once nobody is driving any more the picture is one TV frame: a duel folds into a single view for the winner of the two */
  private flagged = false;
  private afterFlag() {
    if (this.flagged) return;
    const s = this.session as HudSession, me = this.views.map((v) => s.cars.find((c) => c.player === v.slot)!);
    if (!isRace(s.config.mode) || !(s.over || me.every((c) => c.finished || c.retired))) return;
    this.flagged = true; this.deck?.stop();
    if (this.views.length === 1) { this.views[0].toTv(); return; }
    const best = s.standings.find((q) => s.cars[q.car].player >= 0)!, slot = s.cars[best.car].player, old = this.views;
    this.views = [this.view(slot, null, false).adopt(old.find((v) => v.slot === slot) ?? old[0]).toTv('승리')];
    old.forEach((v) => v.dispose()); delete this.layer.hud.dataset.split; this.layer.hud.replaceChildren(this.views[0].el);
  }

  showPause(): void {
    this.deck?.stop();
    // pausing during the fly-by keeps its graphics for later
    if (this.nav_.page?.id === 'intro') this.under = this.nav_.page;
    this.open(pausePage(this.ctx, this.session, () => this.showPause()));
  }
  hidePause(): void { const u = this.under; this.under = null; if (this.nav_.page) this.open(u);
    if (this.views.length) this.deck?.start(this.session!, this.duelOn() ? this.host.settings.splitDir : null);
    if (this.views.length && this.hudKeys !== keyRevision) {
      this.hudKeys = keyRevision;
      const old=this.views, split=old.length===2 ? this.host.settings.splitDir : null;
      this.views=old.map(v=>this.view(v.slot,split,true).adopt(v));
      old.forEach(v=>v.dispose()); this.layer.hud.replaceChildren(...this.views.map(v=>v.el));
    } }
  /** coming back from the highlights shows the same results again */
  private counted: SessionLike | null = null;
  showResults(session: SessionLike, extra: ResultsExtra): void {
    if (this.counted !== session) {
      this.counted = session; const p = this.ctx.profile, k = UI.kind(session);
      if (k === 'tt' ? session.laps.some((l) => l.best > 0) : session.cars.some((c) => c.player >= 0 && c.finished && !c.retired)) { p.done[k]++; this.ctx.save(); }
    }
    this.dropHud(); this.dropReplay(); this.session = session; this.open(resultsPage(this.ctx, session, extra)); }

  /** across the line of a lesson or a mission: the car drives on, the figures come in one by one when the game calls `finaleBeat` */
  private fin: FinaleView | null = null;
  showLesson(session: SessionLike, report: LessonReport): void { this.dropHud(); this.dropReplay(); this.session = session; this.fin = lessonFinale(this.ctx, session, report); this.open(this.fin.page); }
  showMission(run: MissionRun, won: Parameters<typeof missionFinale>[2]): void { this.dropHud(); this.dropReplay(); this.fin = missionFinale(this.ctx, run, won); this.open(this.fin.page); }
  /** the instructor drives; the page only says what he does */
  private dem: DemoPage | null = null;
  showDemo(session: SessionLike, run: LessonRun): void { this.dropHud(); this.dropReplay(); this.session = session; this.dem = demoPage(this.ctx, run); this.open(this.dem.page); }
  finaleBeat(b: Beat, quick = false): void { this.fin?.beat(b, quick); }
  showReplayBar(label: string | null): void {
    if (label === null) { if (this.replay_) { this.dropReplay(); if (this.nav_.page?.id === 'replay') this.open(null); } return; }
    if (!this.replay_) {
      this.replay_ = new ReplayBar(); this.layer.hud.classList.add('behind');
      const skip = () => this.host.skip();
      this.open({ id: 'replay', el: this.replay_.el, back: skip, start: skip, key: (e) => { if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) { skip(); return true; } return false; } });
     
    }
    this.replay_.set(label);
  }
  /** 3, 2, 1 before a race that was left goes on; 0 = away with it */
  private count_: HTMLElement | null = null; private countN = 0;
  countdown(n: number): void {
    if (n === this.countN) return; this.countN = n; this.count_?.remove(); this.count_ = null; if (!n) return;
    this.count_ = div('countdown', span('', String(n))); this.layer.rep.append(this.count_); this.host.uiSound('lamp');
  }
  toast(text: string): void {
    const t = span('toast', text); this.layer.toast.replaceChildren(t);
    clearTimeout(this.toastT); this.toastT = window.setTimeout(() => t.remove(), 3200);
  }
  hideAll(): void { this.dropHud(); this.dropReplay(); this.open(null); }

  /** gamepad buttons, forwarded by the host */
  padInput(): void { this.nav_.page?.padInput?.(); }
  nav(dir: NavDir): void {
    const id = this.nav_.page?.id;
    if (dir === 'ok' && (id === 'title' || id === 'intro' || id === 'replay')) { this.nav_.pad('start'); return; }
    this.nav_.pad(dir);
  }
  /** current screen id, '' when only the HUD (or nothing) is up */
  get screen(): string { return this.nav_.page?.id ?? ''; }
}
