/** Shared bits for dev pages: a real running race without the game shell. */
import { Track } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import type { RaceConfig } from '../src/core/types';
export const qs = new URLSearchParams(location.search);
export function devSession(over: Partial<RaceConfig> = {}) {
  const circuitId = qs.get('c') ?? 'marea';
  const track = new Track(circuitById(circuitId));
  const session = new RaceSession(track, makeRaceConfig({ circuitId, laps: 5, weather: (qs.get('w') as any) ?? 'dry', seed: 7, players: [], ...over }));
  /** fast-forward the simulation by seconds */
  const skip = (sec: number) => { session.beginStart(); for (let i = 0; i < sec * 120; i++) session.step(1 / 120); };
  return { track, session, skip };
}
