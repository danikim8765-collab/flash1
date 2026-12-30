import type { Difficulty, PlayerConfig } from '../core/types';
import { prize } from '../data/potential';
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
export function raceRewards(session: RaceSession, points: number[]) {
  const car = session.playerCar(0)?.st, cfg = session.config;
  if ((cfg.mode !== 'season' && cfg.mode !== 'gp') || cfg.players.length !== 1 || !car) return { earned: 0, training: 0 };
  const index = session.standings.findIndex(s => s.car === car.id), laps = Math.min(cfg.laps, Math.max(0, car.lap));
  const finished = car.finished && !car.retired;
  // Match the pre-split pace for full races. Distance still pays gold on retirement.
  const base = payFor(cfg.laps, session.track.refLap, finished ? points[index] ?? 0 : 0, laps);
  return { earned: prize(base, session.playerCar(0)!.potential.sponsor), training: finished ? base : 0 };
}

/** a race as the books see it, first to last */
export interface Result { circuitId: string; laps: number; refLap: number; order: { id: string; teamId: string; points: number; out: boolean }[]; /** who drove the fastest lap */ fast: string }
export function resultOf(session: RaceSession, points: number[]): Result {
  const id = (car: number) => session.cars[car]?.driver.id ?? '';
  return { circuitId: session.config.circuitId, laps: session.config.laps, refLap: session.track.refLap, fast: id(session.fastest.car), order: session.standings.map((q, i) => ({ id: id(q.car), teamId: session.cars[q.car].team.id, points: points[i], out: session.cars[q.car].retired })) };
}
export function applyRace(season: SeasonState, race: Result) {
  race.order.forEach((q, i) => {
    const d = season.drivers.find((x) => x.id === q.id); if (d) { d.points += q.points; if (i === 0) d.wins++; }
    const t = season.teams.find((x) => x.teamId === q.teamId); if (t) t.points += q.points;
  });
  season.results.push({ circuitId: race.circuitId, order: race.order.map((q) => q.id) });
  season.round++;
  season.drivers.sort((a, b) => b.points - a.points || b.wins - a.wins);
  season.teams.sort((a, b) => b.points - a.points);
  season.done = season.round >= season.rounds.length;
}
