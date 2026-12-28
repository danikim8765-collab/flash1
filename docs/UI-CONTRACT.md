# UI contract (`src/ui/index.ts`)
Plain TypeScript + DOM + CSS (no framework). The UI owns `#ui` (a full-screen overlay above the canvas) and all styles.

```ts
export interface UIHost {                       // implemented by the game
  readonly settings: Settings;
  readonly career: Career;
  updateSettings(patch: Partial<Settings>): void;
  startRace(cfg: { mission?: string; lesson?: LessonId; mode: GameMode; circuitId: string; laps: number; difficulty: Difficulty; weather: WeatherMode; grid: number; cars: number; players: PlayerConfig[] }): void;
  resume(): void; restart(): void; quitToMenu(): void;
  showDemo(): void; takeWheel(): void;          // in a lesson: watch the instructor, take over from him
  portrait(): HTMLCanvasElement | null;         // the driver, photographed for the license
  skip(): void;                                 // skip intro fly-by / replay
  watchReplay(): void;                          // from results
  nextSeasonRace(): void;
  showCar(teamId: string, seat: 0 | 1, look?: Look): void;          // whose car stands in the garage behind the menu
  stage(at: Stage, o?: { toward?: Stage; circuit?: string | null }): void; // where the camera stands for this page
  punch?(slot: number, kind: 'gain' | 'loss' | 'record' | 'boost'): void;  // lens and sound of a burst
  uiSound(kind: 'move' | 'select' | 'back' | 'start' | 'toggle' | 'error'): void;
  requestPit(slot: number, on: boolean, compound?: Compound): void;
  boostKey?(slot: number): boolean;             // is this player holding the battery key
  season(): SeasonState | null; newSeason(p: PlayerConfig, difficulty: Difficulty, laps: number): void; 
  records(circuitId: string): { best: number; medal: 'gold' | 'silver' | 'bronze' | null; team?: string } | null;
  medalTimes(circuitId: string): [number, number, number];
  lessons(): SchoolRecords;                     // best result per driving-school lesson
}
export class UI {
  constructor(root: HTMLElement, host: UIHost);
  showTitle(): void;                            // "press any key", unlocks audio via first gesture (host listens itself)
  showMenu(screen?: 'main' | 'season' | 'school' | 'missions'): void;
  showLoading(circuitId: string, cfg: { mode: GameMode; laps: number; weather: WeatherMode }, film?: Film | null): void; // with a film the page is only its frame
  setLoading(p: number, label: string): void;
  showIntro(session: SessionLike): void;        // broadcast lower-thirds over the fly-by: circuit, weather, grid order
  startHud(session: SessionLike & { events: Emitter<RaceEvents> }, split: null | 'horizontal' | 'vertical'): void; // builds HUD per player, subscribes to events
  updateHud(dt: number): void;                  // every frame; must be cheap (write DOM only when text changes)
  showPause(): void; hidePause(): void;
  showResults(session: SessionLike, extra: ResultsExtra): void;
  showDemo(session: SessionLike, run: LessonRun): void;         // the page over the instructor's run
  showLesson(session: SessionLike, report: LessonReport): void; // across the line; the figures come in with finaleBeat
  showMission(run: MissionRun, won: { best: boolean; earned: number }): void;
  finaleBeat(b: Beat, quick?: boolean): void;                   // the clock is in src/game/finale.ts
  showReplayBar(label: string | null): void;    // broadcast "HIGHLIGHT REPLAY" bug + caption; null hides
  toast(text: string): void;
  hideAll(): void;
  /** gamepad/keyboard menu navigation: the UI handles keydown itself; host forwards pad buttons */
  nav(dir: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start'): void;
  readonly screen: string;                      // current screen id, '' when only the HUD is up
}
export interface SeasonState { round: number; rounds: string[]; difficulty: Difficulty; laps: number; player: PlayerConfig; drivers: { id: string; code: string; name: string; teamId: string; points: number; wins: number }[]; teams: { teamId: string; points: number }[]; results: { circuitId: string; order: string[] }[]; done: boolean }
export interface ResultsExtra { points: number[]; season: SeasonState | null; newRecord: boolean; medal: 'gold' | 'silver' | 'bronze' | null; canReplay: boolean; gained: { slot: number; from: number; to: number }[]; earned?: number }
```
Default driving keys. Read current bindings from `src/input/bindings.ts` for in-game labels.
- 1P: `W/S` or `↑/↓` throttle/brake, `A/D` or `←/→` steer, `Shift` battery boost, `Space` DRS (auto by default), `P` pit request, `1–5` tyre for the stop (S M H I W), `C` camera, `V` look back, `R` back to track, `Q/E` shift down/up (manual), `Esc` pause, `H` HUD.
- 2P split: P1 = `W A S D`, `Left Shift` boost, `Q` pit request, `Z` cycle tyre, `Tab`-free. P2 = arrow keys, `/` boost (`;` and `L` do the same; no Shift, see `input.ts`), `Enter` pit request, `.` cycle tyre. Gamepads: RT/LT pedals, left stick, A boost, X pit, Y camera, B look back, D-pad left/right tyre.
