import type { Difficulty, PlayerConfig, RaceConfig, WeatherMode, GameMode } from '../core/types';
import type { Mission } from '../data/missions';
import { PLAYER_ASSISTS } from './vehicle';

/** Wear multiplier: over any race distance a medium ends at about 0.65 (fading), a soft reaches its cliff two thirds in and is dead at the flag. */
export const wearForLaps = (laps: number) => 0.58 * (14 / Math.max(3, laps));

export function defaultPlayer(slot = 0): PlayerConfig {
  return { name: slot ? '플레이어 2' : '플레이어', code: slot ? 'PL2' : 'YOU', teamId: slot ? 'valdren' : 'mirae', seat: 0, assists: { ...PLAYER_ASSISTS }, compound: 'S' };
}
export function makeRaceConfig(o: Partial<RaceConfig> & { circuitId: string }): RaceConfig {
  const laps = o.laps ?? 5;
  return {
    mode: 'gp' as GameMode, laps, difficulty: 1 as Difficulty, weather: 'dynamic' as WeatherMode, cars: 20, grid: 0,
    players: [defaultPlayer()], seed: (Math.random() * 1e9) | 0, tyreWear: wearForLaps(laps), damage: true, ...o,
  };
}
/** the race a mission is driven in: the same sky and the same rivals on every try */
export const missionConfig = (m: Mission, p: PlayerConfig): RaceConfig =>
  makeRaceConfig({ mode: 'mission', circuitId: m.circuitId, laps: m.laps, difficulty: m.difficulty, weather: m.weather, cars: m.cars, grid: m.grid, field: m.field, seed: m.seed ?? 274, players: [{ ...p, compound: m.compound }] });
