import type { Career, Look } from '../game/career';
import type { RaceLength } from '../data/lengths';
import type { Kit } from '../data/parts';
import type { Offer, Story, Strength } from '../game/saga';
import type { Waiting } from '../game/keep';
import type { Compound, Difficulty, GameMode, PlayerConfig, Settings, WeatherMode } from '../core/types';
import type { LessonId, LessonMedal, LessonRun } from '../sim/school';
/** Shared shapes between the game and the UI. See docs/UI-CONTRACT.md */
export interface SeasonState {
  round: number; rounds: string[]; difficulty: Difficulty; laps: number; player: PlayerConfig;
  drivers: { id: string; code: string; name: string; teamId: string; points: number; wins: number }[];
  teams: { teamId: string; points: number }[];
  results: { circuitId: string; order: string[] }[];
  done: boolean;
}
export interface ResultsExtra {
  points: number[]; season: SeasonState | null; newRecord: boolean; medal: 'gold' | 'silver' | 'bronze' | null; canReplay: boolean;
  gained: { slot: number; from: number; to: number }[];
  /** what a season race paid */
  earned?: number;
  training?: number;
  /** on top of that: my own team is happy */
  bonus?: number;
}
export interface StartRequest { /** which round of which story this race belongs to */ tag?: string; mission?:string; mode: GameMode; circuitId: string; laps: number; difficulty: Difficulty; weather: WeatherMode; grid: number; /** the rivals in the order they start in, driver ids; without it the race draws lots */ field?: string[]; cars: number; players: PlayerConfig[]; /** mode 'school': which lesson; circuit, weather, tyre and cars follow from it */ lesson?: LessonId }
/** best result per lesson; only lessons with a medal are in here */
export type SchoolRecords = Partial<Record<LessonId, { medal: LessonMedal; score: number }>>;
export interface LessonReport { earned:number; run: LessonRun; /** better than anything before */ best: boolean; /** what stood on record before this run */ before: { medal: LessonMedal; score: number } | null; /** the medal is new on the licence, and perhaps the class as well */ card: '' | 'card' | 'up' }
export type UiSound = 'move' | 'select' | 'back' | 'start' | 'toggle' | 'error' | 'count' | 'slam' | 'sweep' | 'gain' | 'loss' | 'medal' | 'lamp' | 'out' | 'best' | 'coin';
/** places in the garage to look at the car from, one per screen */
export type Stage = 'title' | 'first' | 'main' | 'look' | 'opening' | 'sign' | 'gp' | 'timetrial' | 'season' | 'hub' | 'champion' | 'school' | 'duel' | 'duel1' | 'duel2' | 'settings' | 'controls' | 'team' | 'potential' | 'garage' | 'engine' | 'front' | 'rear' | 'brake' | 'susp' | 'battery' | 'tyres' | 'crew' | 'paint' | 'wheel' | 'helmet' | 'launch';
/** The player's hand on the car in the garage. Places are -1..1 from the middle of the picture, up is +; moves are in picture heights, right and down. `turnable` (turn.ts) makes them of pointers */
export interface CarHand {
  /** is there car at this place? */
  hits(x: number, y: number): boolean;
  grab(): void; drag(dx: number, dy: number): void;
  /** k times as large, round a place */
  pinch(k: number, x: number, y: number): void;
  slide(dx: number, dy: number): void;
  /** at this speed, a second: it runs on by its own weight. 0, 0 = it stays */
  release(vx: number, vy: number): void;
}
export interface UIHost {
  /** the copy of the records on the server; without it there is no account page */
  readonly account?: import('../game/account').Account;
  readonly career: Career;
  readonly settings: Settings;
  updateSettings(patch: Partial<Settings>): void;
  startRace(cfg: StartRequest): void;
  /** in a lesson: watch the instructor drive it, and take over from him */
  showDemo(): void; takeWheel(): void;
  /** a race that was left in the middle: what it was, back into it, forget it */
  waiting(slot: 'gp' | 'season'): Waiting | null; resumeRace(slot: 'gp' | 'season'): void; dropWaiting(slot: 'gp' | 'season'): void;
  /** will the running race still be there after leaving it? */
  keeps(): boolean;
  resume(): void; restart(): void; quitToMenu(): void; skip(): void; watchReplay(): void;
  /** the compound is for the next round only; without it the season's own player settings count */
  nextSeasonRace(compound?: Compound): void;
  showCar(teamId: string, seat: 0 | 1,look?:Look): void;
  /** swing the garage camera over to a screen's place. keep = from the side the player has turned the car to; circuit = hang its outline over the car. No effect outside the garage */
  stage(at: Stage, o?: { skill?: import('../data/potential').Skill | null; upgrade?: boolean; keep?: boolean; circuit?: string | null }): void;
  /** the player's hand on the car, for the pages that let it be turned */
  readonly hand: CarHand;
  /** the cursor stands on the door of the garage, or has left it: it is built ahead of time */
  garageSoon(on: boolean): void;
  /** these parts on the car in the garage, for a look; null = the ones that are bolted on */
  tryKit(kit: Kit | null): void;
  /** how good a team's car is this year, or will be next year */
  teamNow(id: string, next?: boolean): Strength;
  /** the part that was just bought goes on the car */
  fitPart(at: Stage): void;
  /** the parts of the garage in three dimensions. partPhoto: a picture of this one goes into `el` as soon as there is one, what is in there stays until then.
   *  partTurn: this one turns in `el` from now on, null = none does. partsSoon: they may be wanted next, get them ready while nobody waits */
  partPhoto(id: string, el: HTMLElement): void; partTurn(id: string | null, el?: HTMLElement): void; partsSoon(ids: string[]): void;
  /** the driver, photographed for the licence; null while there is no garage to take it in */
  portrait(): HTMLCanvasElement | null;
  /** the watch on the crew's practice stop in the garage */
  stopWatch(): { t: number; run: boolean; done: boolean } | null;
  /** something the player should feel: a camera punch in time with the graphics */
  punch?(slot: number, kind: 'gain' | 'loss' | 'record' | 'boost'): void;
  uiSound(kind: UiSound, rate?: number): void;
  /** the finale is running and a key was pressed: show everything at once */
  skipFinale(): void;
  requestPit(slot: number, on: boolean, compound?: Compound): void;
  /** the season that is on, inside the story */
  season(): SeasonState | null;
  /** my career from 2027 on (src/game/saga.ts); null = it has not begun */
  story(): Story | null;
  /** the first contract is signed; the seed is the one the offers were made with */
  newStory(p: PlayerConfig, difficulty: Difficulty, seed: number): void;
  /** how the next season race is driven; remembered for the ones after it */
  seasonRace(o: { length?: RaceLength; light?: number; difficulty?: Difficulty }): void;
  /** what my team hopes for in the next race, where I start, and the result that put me there (none before the first race of a year) */
  outlook(): { aim: number; pay: number; grid: number; last: { pos: number; out: boolean } | null } | null;
  /** the title has been celebrated: the year goes into the book, the prize is paid and the offers are on the table */
  closeYear(): number;
  /** next year's contract */
  sign(o: Offer): void;
  /** wet laps are separate records; weather defaults to 'dry' */
  records(circuitId: string, weather?: WeatherMode): { best: number; medal: 'gold' | 'silver' | 'bronze' | null; team?: string } | null;
  medalTimes(circuitId: string): [number, number, number];
  lessons(): SchoolRecords;
  /** is this player holding the battery key? */
  boostKey?(slot: number): boolean;
  /** how far the mouse has turned the wheel, -1..1 with left positive; null while something else steers */
  wheel?(): number | null;
  /** live performance numbers for the settings page */
  perf?(): { fps: number; tier: string; scale: number };
}
