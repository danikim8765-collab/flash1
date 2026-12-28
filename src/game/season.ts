import type { Difficulty, PlayerConfig } from '../core/types';
import { payFor } from '../data/lengths';
import { TEAMS } from '../data/teams';
import type { RaceSession } from '../sim/session';
import { CIRCUITS } from '../track/circuits';
import type { SeasonState } from '../ui/contract';
import { POINTS } from './store';

export function createSeason(p: PlayerConfig, difficulty: Difficulty, laps: number): SeasonState {
  const drivers: SeasonState['drivers'] = [];
  for (const t of TEAMS) t.drivers.forEach((d, seat) => {
    const me = t.id === p.teamId && seat === p.seat;
    drivers.push(me ? { id: 'player0', code: p.code, name: p.name, teamId: t.id, points: 0, wins: 0 } : { id: d.id, code: d.code, name: d.nameKo, teamId: t.id, points: 0, wins: 0 });
  });
  return { round: 0, rounds: CIRCUITS.map((c) => c.id), difficulty, laps, player: p, drivers, teams: TEAMS.map((t) => ({ teamId: t.id, points: 0 })), results: [], done: false };
}

export function pointsFor(session: RaceSession): number[] {
  return session.standings.map((s, i) => {
    const c = session.cars[s.car];
    if (c.retired) return 0;
    return (POINTS[i] ?? 0) + (session.fastest.car === s.car && i < 10 ? 1 : 0);
  });
}

/** What the race pays the player: a season race or a Grand Prix driven alone, by its length and the result. Points include the fastest lap. */
export function raceCredits(session: RaceSession, points: number[]): number {
  const car = session.playerCar(0)?.st, cfg = session.config;
  if ((cfg.mode !== 'season' && cfg.mode !== 'gp') || cfg.players.length !== 1 || !car) return 0;
  const index = session.standings.findIndex(s => s.car === car.id), laps = Math.min(cfg.laps, Math.max(0, car.lap));
  return payFor(cfg.laps, session.track.refLap, car.finished && !car.retired ? points[index] ?? 0 : 0, laps);
}

export function applyRace(season: SeasonState, session: RaceSession, points: number[]) {
  const order: string[] = [];
  session.standings.forEach((s, i) => {
    const c = session.cars[s.car], id = c.driver.id;
    order.push(id);
    const d = season.drivers.find((q) => q.id === id); if (d) { d.points += points[i]; if (i === 0) d.wins++; }
    const t = season.teams.find((q) => q.teamId === c.team.id); if (t) t.points += points[i];
  });
  season.results.push({ circuitId: session.config.circuitId, order });
  season.round++;
  season.drivers.sort((a, b) => b.points - a.points || b.wins - a.wins);
  season.teams.sort((a, b) => b.points - a.points);
  season.done = season.round >= season.rounds.length;
}
