import { CREW, crewLevel, toolsOf } from '../data/crew';
import { coatOf } from '../data/look';
import { partById, stockKit, type Kit } from '../data/parts';
import type { Lesson, LessonResult } from '../sim/school';
import { LESSONS, beats } from '../sim/school';
import { payout, ranks, scoreOf, type Mission, type MissionMedal, type MissionResult } from '../sim/mission';
import type { SchoolRecords, SeasonState } from '../ui/contract';
import { load, save, type Medal } from './store';

export const licensePay = 60;
export const prices = { crew: [140, 220, 320, 440], tyres: [160, 280, 400] };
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
  /** the parts in the driver's boxes and the ones on the car: they come along to every team */
  parts: string[];
  kit: Kit;
  licenses: SchoolRecords;
  /** the day the first one was passed, YYYY-MM-DD: printed on the card */
  issued?: string;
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
  return { credits, levels: { crew, tyres: 0 }, look: stock(), second: stock(), owned: [], parts: [], kit: stockKit(), licenses, missions: {}, times: {} };
}
/**
 * Before there were parts the engine had three levels. What was paid for comes back as engines that do at least as much:
 * the kick out of the corners for the first level, for the last one the best there is.
 */
const TUNED: string[][] = [[], ['engine1'], ['engine1', 'engine2', 'engine3'], ['engine1', 'engine2', 'engine3', 'engine4']];
const ON = ['engine0', 'engine1', 'engine3', 'engine4'];
function partsFrom(saved: Partial<Career>): Pick<Career, 'parts' | 'kit'> {
  const parts = Array.isArray(saved.parts) ? saved.parts.filter((id) => partById(id)?.price) : null, kit = { ...stockKit(), ...saved.kit };
  if (!parts) { const n = Math.max(0, Math.min(3, Math.round((saved.levels as { power?: number } | undefined)?.power ?? 0))); return { parts: [...TUNED[n]], kit: { ...stockKit(), engine: ON[n] } }; }
  // a part that is not there (any more) is not on the car
  for (const [slot, id] of Object.entries(kit)) { const q = partById(id); if (!q || q.slot !== slot || (q.price && !parts.includes(id))) kit[slot as keyof Kit] = `${slot}0`; }
  return { parts, kit };
}
export function loadCareer(season: SeasonState | null) {
  const saved = load<Career>('career');
  if (saved?.levels && saved.look && saved.licenses && saved.missions && Array.isArray(saved.owned))
    return { ...saved, ...partsFrom(saved), second: saved.second ?? stock(), times: saved.times ?? {}, issued: saved.issued ?? (passed(saved.licenses) ? today() : undefined) };
  const initial = newCareer(season, load<SchoolRecords>('school') ?? {});
  save('career', initial);
  return initial;
}
/** the classes of the racing licence, by how many of the seven lessons are passed */
export const GRADES = [
  { at: 0, k: 'L', name: '연습 면허' }, { at: 1, k: 'C', name: 'C급 라이센스' }, { at: 3, k: 'B', name: 'B급 라이센스' }, { at: 5, k: 'A', name: 'A급 라이센스' }, { at: 7, k: 'S', name: '슈퍼 라이센스' },
] as const;
export type Grade = (typeof GRADES)[number];
export const passed = (r: SchoolRecords) => LESSONS.filter((l) => r[l.id]?.medal).length;
export const gradeOf = (r: SchoolRecords): Grade => { const n = passed(r); return [...GRADES].reverse().find((g) => n >= g.at)!; };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function licenseResult(c: Career, l: Lesson, r: LessonResult) {
  const was = gradeOf(c.licenses), before = c.licenses[l.id] ?? null,
    best = !!r.medal && beats(l, r, before);
  const earned = best && !before?.medal ? licensePay : 0;
  if (best) {
    c.issued ??= today();
    c.licenses[l.id] = { medal: r.medal, score: r.score };
    c.credits += earned;
    save('career', c);
    save('school', c.licenses);
  }
  // the medal goes into the card, and with it perhaps the driver into the next class
  const card: '' | 'card' | 'up' = !best || before?.medal === r.medal ? '' : gradeOf(c.licenses) !== was ? 'up' : 'card';
  return { before, best, earned, card };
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
export const hasPart = (c: Career, id: string) => { const q = partById(id); return !!q && (!q.price || c.parts.includes(id)); };
/** buys a part if need be and bolts it on */
export function fitPart(c: Career, id: string): boolean {
  const q = partById(id); if (!q) return false;
  if (!hasPart(c, id)) { if (c.credits < q.price) return false; c.credits -= q.price; c.parts.push(id); }
  c.kit = { ...c.kit, [q.slot]: id }; save('career', c); return true;
}
export function fitKit(c: Career, kit: Kit) { for (const id of Object.values(kit)) if (!hasPart(c, id)) return false; c.kit = { ...kit }; save('career', c); return true; }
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
