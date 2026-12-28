import { CREW, crewLevel, toolsOf } from '../data/crew';
import { coatOf } from '../data/look';
import type { Lesson, LessonResult } from '../sim/school';
import { beats } from '../sim/school';
import { payout, ranks, scoreOf, type Mission, type MissionMedal, type MissionResult } from '../sim/mission';
import type { SchoolRecords, SeasonState } from '../ui/contract';
import { load, save, type Medal } from './store';

export const licensePay = 60;
export const prices = { crew: [140, 220, 320, 440], power: [220, 360, 520], tyres: [160, 280, 400] };
export type Upgrade = keyof typeof prices;
export type Trim = 'paint' | 'wheel' | 'helmet';
export type Look = Record<Trim, string>;
export const stock = (): Look => ({ paint: '', wheel: '', helmet: '' });
export interface Career {
  credits: number;
  levels: Record<Upgrade, number>;
  look: Look;
  second: Look;
  owned: string[];
  licenses: SchoolRecords;
  missions: Record<string, NonNullable<Medal>>;
  /** the record per mission, lower is better: seconds, a place, or minus what is counted */
  times: Record<string, number>;
}
export function newCareer(season: SeasonState | null, licenses: SchoolRecords): Career {
  const tools = toolsOf(season?.results ?? []),
    crew = crewLevel(tools);
  // Retain completed levels. Convert progress towards the next level once.
  const thresholds = [0, ...CREW.steps];
  const credits =
    crew === CREW.steps.length
      ? 0
      : Math.floor((prices.crew[crew] * (tools - thresholds[crew])) / (thresholds[crew + 1] - thresholds[crew]));
  return { credits, levels: { crew, power: 0, tyres: 0 }, look: stock(), second: stock(), owned: [], licenses, missions: {}, times: {} };
}
export function loadCareer(season: SeasonState | null) {
  const saved = load<Career>('career');
  if (saved?.levels && saved.look && saved.licenses && saved.missions && Array.isArray(saved.owned))
    return { ...saved, second: saved.second ?? stock(), times: saved.times ?? {} };
  const initial = newCareer(season, load<SchoolRecords>('school') ?? {});
  save('career', initial);
  return initial;
}
export function licenseResult(c: Career, l: Lesson, r: LessonResult) {
  const before = c.licenses[l.id] ?? null,
    best = !!r.medal && beats(l, r, before);
  const earned = best && !before?.medal ? licensePay : 0;
  if (best) {
    c.licenses[l.id] = { medal: r.medal, score: r.score };
    c.credits += earned;
    save('career', c);
    save('school', c.licenses);
  }
  return { before, best, earned };
}
/** books a mission that was won. A better medal pays in full, one that is there already only a part */
export function missionResult(c: Career, m: Mission, medal: MissionMedal, r: Pick<MissionResult, 'time' | 'score'>) {
  const old = c.missions[m.id], was = c.times[m.id], now = scoreOf(m, r), best = !(was <= now), earned = payout(m, medal, old);
  if (!old || ranks.indexOf(medal) < ranks.indexOf(old)) c.missions[m.id] = medal;
  if (best) c.times[m.id] = now;
  c.credits += earned; save('career', c);
  return { earned, best: best && was !== undefined, before: was ?? 0 };
}
export function upgrade(c: Career, k: Upgrade) {
  const price = prices[k][c.levels[k]];
  if (price === undefined || c.credits < price) return false;
  c.credits -= price;
  c.levels[k]++;
  save('career', c);
  return true;
}
export const trimPrice = (c: Career, k: Trim, color: string) => (!color || c.owned.includes(k + color) ? 0 : coatOf(k, color)?.price ?? 0);
export function equip(c: Career, k: Trim, color: string, slot = 0) {
  const price = trimPrice(c, k, color);
  if (!coatOf(k, color) || c.credits < price) return false;
  if (price) {
    c.credits -= price;
    c.owned.push(k + color);
  }
  (slot ? c.second : c.look)[k] = color;
  save('career', c);
  return true;
}
