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
}
export interface StartRequest { mode: GameMode; circuitId: string; laps: number; difficulty: Difficulty; weather: WeatherMode; grid: number; cars: number; players: PlayerConfig[]; /** mode 'school': which lesson; circuit, weather, tyre and cars follow from it */ lesson?: LessonId }
/** best result per lesson; only lessons with a medal are in here */
export type SchoolRecords = Partial<Record<LessonId, { medal: LessonMedal; score: number }>>;
export interface LessonReport { run: LessonRun; /** better than anything before */ best: boolean; /** what stood on record before this run */ before: { medal: LessonMedal; score: number } | null }
export type UiSound = 'move' | 'select' | 'back' | 'start' | 'toggle' | 'error';
export interface UIHost {
  readonly settings: Settings;
  updateSettings(patch: Partial<Settings>): void;
  startRace(cfg: StartRequest): void;
  resume(): void; restart(): void; quitToMenu(): void; skip(): void; watchReplay(): void;
  /** the compound is for the next round only; without it the season's own player settings count */
  nextSeasonRace(compound?: Compound): void;
  showCar(teamId: string | null, seat: 0 | 1): void;
  uiSound(kind: UiSound): void;
  requestPit(slot: number, on: boolean, compound?: Compound): void;
  season(): SeasonState | null;
  newSeason(p: PlayerConfig, difficulty: Difficulty, laps: number): void;
  /** wet laps are separate records; weather defaults to 'dry' */
  records(circuitId: string, weather?: WeatherMode): { best: number; medal: 'gold' | 'silver' | 'bronze' | null; team?: string } | null;
  medalTimes(circuitId: string): [number, number, number];
  lessons(): SchoolRecords;
  /** live performance numbers for the settings page */
  perf?(): { fps: number; tier: string; scale: number };
}
