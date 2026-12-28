import type { Difficulty, PlayerConfig, RaceConfig, WeatherMode, GameMode } from '../core/types';
import type { Mission } from '../data/missions';
import { isLong } from '../data/lengths';
import { PLAYER_ASSISTS } from './vehicle';

/** kilometres a medium lasts before it fades badly (0.65): two hours are two or three stops, one hour is one */
export const STINT_KM = 100;
/** Wear multiplier: in a sprint a medium ends at about 0.65 (fading), a soft reaches its cliff two thirds in and is dead at the flag. From there on tyres last a distance, not a race. */
export const wearForLaps = (laps: number, metres = 0) => 0.58 * (14 / Math.max(3, metres > 0 ? Math.min(laps, (STINT_KM * 1000) / metres) : laps));

/** Everything about the tyres that depends on the distance. In a race with stops a set lasts the same way everywhere, however long a lap takes, and the compounds lie closer together: otherwise softs, changed again and again, would beat every other plan. As it is, softs with four stops, mediums with three and hards with two come out within a few seconds of each other on every circuit (half the distance: two, one, one). */
export const tyresFor = (laps: number, t: { length: number; refLap: number }) => (isLong(laps, t.length) ? { tyreWear: wearForLaps(laps, t.length) * (81 / t.refLap) * 1.1, tyreGap: 0.4 } : { tyreWear: wearForLaps(laps, t.length), tyreGap: 1 });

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
