/** How long a race is. Grand Prix and season races choose from the same three. */
export type RaceLength = 'full' | 'half' | 'light';
export const LENGTHS: RaceLength[] = ['full', 'half', 'light'];
/** the real rule: the smallest number of laps that is more than 305 km */
export const RACE_KM = 305;
/** a light race is one of these */
export const LIGHT = [3, 5] as const;
export const isLightRace = ({ mode, laps }: { mode: string; laps: number }) =>
  (mode === 'gp' || mode === 'season' || mode === 'duel') && LIGHT.some(n => n === laps);
export const LIGHT_PIT_SPEED = 130 / 3.6;
export type LightLaps = (typeof LIGHT)[number];
export const fullLaps = (metres: number) => Math.ceil((RACE_KM * 1000) / metres);
export const lapsFor = (l: RaceLength, metres: number, light: number = 5) => (l === 'full' ? fullLaps(metres) : l === 'half' ? Math.ceil(fullLaps(metres) / 2) : light);
/** which of the three a number of laps is, for races that only remember their laps */
export const lengthOf = (laps: number, metres: number): RaceLength => (laps <= 12 ? 'light' : laps * metres > 0.75 * RACE_KM * 1000 ? 'full' : 'half');
/** a race with stops in it, not a sprint */
export const isLong = (laps: number, metres: number) => laps * metres > 90e3;
/** minutes from lights to flag for somebody who drives like most people do */
export const minutesFor = (laps: number, refLap: number) => (laps * refLap * 1.1) / 60;
/** credits a minute of racing pays, and one championship point on top of it in a short race */
const PER_MINUTE = 24, PER_POINT = 3;
/** What a race pays: by the time spent on the road, plus a bonus for the result that grows with it. A race not finished pays its laps (and has no points). */
export function payFor(laps: number, refLap: number, points: number, done = laps) {
  const all = minutesFor(laps, refLap), ran = minutesFor(Math.max(0, Math.min(done, laps)), refLap);
  return Math.round(ran * PER_MINUTE + points * PER_POINT * Math.max(1, all / 8));
}
