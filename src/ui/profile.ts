/** What the player picked last time, so every menu opens where they left it. */
import type { Compound, PlayerConfig, WeatherMode } from '../core/types';
import { defaultPlayer } from '../sim/setup';
import { LENGTHS, LIGHT, type LightLaps, type RaceLength } from '../data/lengths';
import { TEAMS } from '../data/teams';
import { load, save } from '../game/docs';
import { CIRCUITS, YARD } from '../track/circuits';

export interface Profile {
  players: [PlayerConfig, PlayerConfig];
  circuit: string; weather: WeatherMode; grid: number;
  /** how long the last Grand Prix was, and how many laps a light one has */
  length: RaceLength; light: LightLaps;
  ttCircuit: string; ttWet: boolean;
  /** free practice */
  practice: { circuit: string; weather: WeatherMode };
  duel: { circuit: string; laps: number; weather: WeatherMode; ai: number };
  /** starting tyre for the season round it was picked for */
  seasonTyre: { round: number; c: Compound };
  /** the question about how to drive has been answered; everybody gets it once more since the car can accelerate by itself */
  way: boolean;
  /** races, duels and time trials finished: help on the track stays until the first one is done */
  done: { race: number; duel: number; tt: number };
  /** timing tower: the cars that matter to me, or always the whole field */
  tower: 'short' | 'full';
  /** 2: opened since the first circuit became Beodeulnae and practice got its own ground. Everybody is shown the new places once */
  v: number;
}
export const LAPS = [3, 5, 8, 12, 20];
export function loadProfile(): Profile {
  const base: Profile = {
    players: [defaultPlayer(0), defaultPlayer(1)], circuit: CIRCUITS[0].id, length: 'light', light: 5, weather: 'dynamic', grid: 0,
    ttCircuit: CIRCUITS[0].id, ttWet: false, practice: { circuit: CIRCUITS[0].id, weather: 'dry' }, duel: { circuit: CIRCUITS[0].id, laps: 3, weather: 'dry', ai: 8 }, seasonTyre: { round: 0, c: 'M' }, way: false, done: { race: 0, duel: 0, tt: 0 }, tower: 'short', v: 2,
  };
  try {
    const s = load<Partial<Profile>>('ui');
    if (s) {
      const p = { ...base, ...s, practice: { ...base.practice, ...(s.practice ?? {}) }, duel: { ...base.duel, ...(s.duel ?? {}) } };
      p.players = [0, 1].map((i) => ({ ...base.players[i], ...(s.players?.[i] ?? {}) })) as Profile['players'];
      p.done = { ...base.done, ...(s.done ?? {}) };
      p.seasonTyre = { ...base.seasonTyre, ...(s.seasonTyre ?? {}) };
      if (!s.v) { p.circuit = p.ttCircuit = p.duel.circuit = base.circuit; p.practice.circuit = base.practice.circuit; p.v = base.v; }
      if (!LENGTHS.includes(p.length)) p.length = base.length; if (!LIGHT.includes(p.light)) p.light = base.light;
      const ok = (id: string) => CIRCUITS.some((c) => c.id === id);
      if (!ok(p.circuit)) p.circuit = base.circuit; if (!ok(p.ttCircuit)) p.ttCircuit = base.circuit; if (!ok(p.practice.circuit) && p.practice.circuit !== YARD.id) p.practice.circuit = base.circuit; if (!ok(p.duel.circuit)) p.duel.circuit = base.circuit;
      for (const q of p.players) if ((q.teamId as string) === 'vantor') q.teamId = 'valdren';
      for (const q of p.players) if (!TEAMS.some((t) => t.id === q.teamId)) q.teamId = 'mirae';
      return p;
    }
  } catch { /* unreadable or blocked storage: start fresh */ }
  return base;
}
export function saveProfile(p: Profile) { save('ui', p); }
