/**
 * The pit crew of a season gets quicker with the results: every race brings tools, better places bring more, and full sets
 * take a slice off the time the car stands still. What makes a stop expensive (the pit lane, the stop itself, a stuck wheel
 * nut, a new wing) stays, so the most a whole season can save is six tenths out of some twenty seconds.
 * Everything follows from the results, so nothing extra is saved and older seasons get what they have earned.
 */
export const CREW = {
  /** tools that complete level 1, 2, 3, 4 */
  steps: [2, 5, 8, 11] as const,
  /** seconds off per level, and the time no stop goes below */
  cut: 0.15, floor: 1.7,
  /** seconds a clean stop takes: from, to */
  stop: [2.0, 2.7] as const,
};
export const toolsFor = (pos: number) => (pos === 1 ? 4 : pos <= 3 ? 3 : pos <= 10 ? 2 : 1);
export const crewLevel = (tools: number) => CREW.steps.filter((n) => tools >= n).length;
/** tools collected in these races; a race without the player in it brings none */
export const toolsOf = (results: readonly { order: readonly string[] }[]) =>
  results.reduce((a, r) => { const i = r.order.findIndex((id) => id.startsWith('player')); return i < 0 ? a : a + toolsFor(i + 1); }, 0);
/** a clean stop from the dice's 2.0–2.7 s, with this crew */
export const cleanStop = (rolled: number, level: number) => Math.max(CREW.floor, rolled - CREW.cut * level);
export const meanStop = (level: number) => cleanStop((CREW.stop[0] + CREW.stop[1]) / 2, level);
