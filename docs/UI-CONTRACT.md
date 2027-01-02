# UI contract (`src/ui/index.ts`)
Plain TypeScript + DOM + CSS (no framework). The UI owns `#ui` (a full-screen overlay above the canvas) and all styles.

What the game offers the UI is `UIHost` in `src/ui/contract.ts`, with a comment on every call; that file is the contract. In short:

- **State**: `career`, `story()`, `season()`, `records()`, `lessons()`, `settings`. Read it, never write it.
- **Races**: `startRace(cfg)`, `nextSeasonRace(compound?)`, `seasonRace({ length, light, difficulty })`, `waiting(slot)` / `resumeRace(slot)` / `dropWaiting(slot)` for a race left in the middle, `keeps()` = is it safe to leave this one.
- **Years**: `newStory(…)`, `outlook()`, `closeYear()`, `sign(offer)`.
- **Potential** uses `stage('potential', { skill, upgrade })` with a null skill for the wide shot. The career purchase commits before the reveal. Calling the same stage again skips straight to the new equipment.
- **The garage behind the menu**: `showCar`, `stage(at, { keep, circuit })`, `hand` (the car can be turned: `turnable` in `src/ui/turn.ts`), `garageSoon(on)` while the cursor is on its door, `tryKit(kit)` for a look at parts, `fitPart(at)` when one was bought. Parts in cells: `partPhoto(id, el)` puts a picture of the real part into `el`, `partTurn(id, el)` lets it turn there (null = none), `partsSoon(ids)` gets some ready ahead. `el` keeps its drawing until the picture is there, and for good where no second context is to be had.

```ts
export class UI {
  constructor(root: HTMLElement, host: UIHost);
  showTitle(): void;                            // "press any key", unlocks audio via first gesture (host listens itself)
  showMenu(screen?: 'main' | 'season' | 'school' | 'missions'): void;
  showLoading(circuitId: string, cfg: { mode: GameMode; laps: number; weather: WeatherMode; car?: { team: string; seat: number } }, film?: Film | null): void; // with a film the page is only its frame; `car` names who leaves the garage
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
```
Default driving keys. Read current bindings from `src/input/bindings.ts` for in-game labels.
- 1P: `W/S` or `↑/↓` throttle/brake, `A/D` or `←/→` steer, `Shift` battery boost, `Space` DRS (auto by default), `P` pit request, `1–5` tyre for the stop (S M H I W), `C` camera, `V` look back, `R` back to track, `Q/E` shift down/up (manual), `Esc` pause, `H` HUD.
- 2P split: P1 = `W A S D`, `Left Shift` boost, `Q` pit request, `Z` cycle tyre, `Tab`-free. P2 = arrow keys, `/` boost (`;` and `L` do the same; no Shift, see `input.ts`), `Enter` pit request, `.` cycle tyre. Gamepads: RT/LT pedals, left stick, A boost, X pit, Y camera, B look back, D-pad left/right tyre.
- An empty battery goes out once and stays out while the key is held. It comes back when the key has been up in between, or by itself with 5 % in it, a good second (`BATTERY` in `src/sim/vehicle.ts`). The same for every player, key and pad.
