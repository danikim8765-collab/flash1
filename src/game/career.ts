import { cost, keys, levelsOf, prize, type Potential, type Skill } from '../data/potential';
import { CREW, crewLevel, toolsOf } from '../data/crew';
import { coatOf } from '../data/look';
import { partById, stockKit, type Kit } from '../data/parts';
import type { Lesson, LessonResult } from '../sim/school';
import { LESSONS, beats } from '../sim/school';
import { payout, ranks, scoreOf, type Mission, type MissionMedal, type MissionResult } from '../sim/mission';
import type { SchoolRecords, SeasonState } from '../ui/contract';
import { driverId } from './docs';
import { load, save, type Medal } from './store';

export const licensePay = 60;
const prices = { crew: [140, 220, 320, 440], tyres: [160, 280, 400] };

export type Trim = 'paint' | 'wheel' | 'helmet';
export type Look = Record<Trim, string>;
export const stock = (): Look => ({ paint: '', wheel: '', helmet: '' });
export interface Career {
  resultId?: string;
  /** Gold keeps the original storage key. Points buy training only. */
  credits: number;
  points: number;
  /** Kept at zero for saves opened by pre-potential clients. */
  levels: { crew: number; tyres: number };
  potential: Potential;
  refund: { amount: number; seen: boolean; id?: string; ownerId?: string | null; legacyTraining?: number };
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
  // Price completed levels and the partial progress left towards the next one.
  const thresholds = [0, ...CREW.steps];
  const credits =
    crew === CREW.steps.length
      ? 0
      : Math.floor((prices.crew[crew] * (tools - thresholds[crew])) / (thresholds[crew + 1] - thresholds[crew]));
  return migrateCareer({ credits, levels: { crew, tyres: 0 }, look: stock(), second: stock(), owned: [], parts: [], kit: stockKit(), licenses, missions: {}, times: {} });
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
type OldCareer = Omit<Career, 'potential' | 'refund' | 'points'> & Partial<Pick<Career, 'potential' | 'refund' | 'points'>>;
/** Only relevant when two devices independently retired the same crew/tyre levels.
 * Remember the old training cost before any point purchases can be mixed in. */
export function legacyTraining(c: OldCareer) {
  if (c.points !== undefined) return c.refund?.legacyTraining ?? 0;
  const trained = levelsOf(c.potential);
  return keys.reduce((sum, k) => {
    for (let i = 0; i < trained[k]; i++) sum += cost(i);
    return sum;
  }, 0);
}
export function migrateCareer(saved: OldCareer): Career {
  const paid = (k: keyof typeof prices) => prices[k].slice(0, Math.max(0, saved.levels[k])).reduce((a, b) => a + b, 0);
  const amount = saved.refund || saved.potential ? 0 : paid('crew') + paid('tyres');
  // A receipt describes exactly one conversion. Old fingerprints cannot prove
  // shared ownership and are never used to combine two careers.
  const receipt = saved.refund ?? { amount, seen: !amount };
  const refund = receipt.amount && !receipt.id
    ? { amount: receipt.amount, seen: receipt.seen, id: crypto.randomUUID(), ownerId: driverId() }
    : receipt;
  const spent = receipt.amount ? legacyTraining(saved) : 0;
  return {
    ...saved, ...partsFrom(saved), second: saved.second ?? stock(), times: saved.times ?? {},
    issued: saved.issued ?? (passed(saved.licenses) ? today() : undefined),
    credits: saved.credits + amount, points: saved.points ?? 0, levels: { crew: 0, tyres: 0 }, potential: levelsOf(saved.potential),
    refund: spent ? { ...refund, legacyTraining: spent } : refund,
  };
}
export function loadCareer(season: SeasonState | null): Career {
  const saved = load<OldCareer>('career');
  if (saved?.levels && saved.look && saved.licenses && saved.missions && Array.isArray(saved.owned)) {
    const c = migrateCareer(saved);
    // One document write includes the receipt, retired levels, parts conversion and money.
    if (!saved.refund || (saved.refund.amount && !saved.refund.id) || !saved.potential || saved.levels.crew || saved.levels.tyres) save('career', c);
    return c;
  }
  const initial = newCareer(season, load<SchoolRecords>('school') ?? {});
  save('career', initial);
  return initial;
}
export function takeRefundNotice(c: Career) {
  if (c.refund.seen || !c.refund.amount) return 0;
  const refund = { ...c.refund, seen: true };
  if (!save('career', { ...c, refund })) return 0;
  c.refund = refund;
  return refund.amount;
}
/** the classes of the racing licence, by how many of the seven lessons are passed */
export const GRADES = [
  { at: 0, k: 'L', name: '연습 면허' }, { at: 1, k: 'C', name: 'C급 라이센스' }, { at: 3, k: 'B', name: 'B급 라이센스' }, { at: 5, k: 'A', name: 'A급 라이센스' }, { at: 7, k: 'S', name: '슈퍼 라이센스' },
] as const;
export type Grade = (typeof GRADES)[number];
export const passed = (r: SchoolRecords) => LESSONS.filter((l) => r[l.id]?.medal).length;
export const gradeOf = (r: SchoolRecords): Grade => { const n = passed(r); return [...GRADES].reverse().find((g) => n >= g.at)!; };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// Install immutable replacements before saving: synchronous account listeners
// must see the new balance. Restore the original references on any failure.
function commit(c: Career, changes: Partial<Career>) {
  const before = { ...c };
  Object.assign(c, changes);
  if (save('career', c)) return true;
  for (const k of Object.keys(changes) as (keyof Career)[]) if (!(k in before)) delete c[k];
  Object.assign(c, before);
  return false;
}

export function licenseResult(c: Career, l: Lesson, r: LessonResult) {
  const was = gradeOf(c.licenses), before = c.licenses[l.id] ?? null,
    best = !!r.medal && beats(l, r, before);
  const earned = best && !before?.medal ? licensePay : 0;
  if (best) {
    const licenses = { ...c.licenses, [l.id]: { medal: r.medal, score: r.score } };
    if (!commit(c, { issued: c.issued ?? today(), licenses, credits: c.credits + earned }))
      return { before, best: false, earned: 0, card: '' as const, failed: true };
    save('school', c.licenses);
  }
  // the medal goes into the card, and with it perhaps the driver into the next class
  const card: '' | 'card' | 'up' = !best || before?.medal === r.medal ? '' : gradeOf(c.licenses) !== was ? 'up' : 'card';
  return { before, best, earned, card };
}
/** books a mission that was won. A better medal pays in full, one that is there already only a part */
export function missionResult(c: Career, m: Mission, medal: MissionMedal, r: Pick<MissionResult, 'time' | 'score'>, sponsor = c.potential.sponsor) {
  const old = c.missions[m.id], was = c.times[m.id], now = scoreOf(m, r), best = !(was <= now), training = payout(m, medal, old), earned = prize(training, sponsor);
  const missions = !old || ranks.indexOf(medal) < ranks.indexOf(old) ? { ...c.missions, [m.id]: medal } : c.missions;
  if (!commit(c, { missions, times: best ? { ...c.times, [m.id]: now } : c.times,
    points: c.points + training, credits: c.credits + earned }))
    return { earned: 0, training: 0, best: false, before: was ?? 0, failed: true };
  return { earned, training, best: best && was !== undefined, before: was ?? 0 };
}
export function train(c: Career, k: Skill) {
  const n = c.potential[k], price = cost(n);
  if (!price || c.points < price) return false;
  return commit(c, { points: c.points - price, potential: { ...c.potential, [k]: n + 1 } });
}
export const hasPart = (c: Career, id: string) => { const q = partById(id); return !!q && (!q.price || c.parts.includes(id)); };
/** buys a part if need be and bolts it on */
export function fitPart(c: Career, id: string): boolean {
  const q = partById(id); if (!q) return false;
  const owned = hasPart(c, id), price = owned ? 0 : q.price;
  if (c.credits < price) return false;
  return commit(c, { credits: c.credits - price, parts: owned ? c.parts : [...c.parts, id], kit: { ...c.kit, [q.slot]: id } });
}
export function fitKit(c: Career, kit: Kit) {
  return Object.values(kit).every(id => hasPart(c, id)) && commit(c, { kit: { ...kit } });
}
export const trimPrice = (c: Career, k: Trim, color: string) => (!color || c.owned.includes(k + color) ? 0 : coatOf(k, color)?.price ?? 0);
export function equip(c: Career, k: Trim, color: string, slot = 0) {
  const price = trimPrice(c, k, color);
  if (!coatOf(k, color) || c.credits < price) return false;
  const target = slot ? 'second' : 'look';
  return commit(c, { credits: c.credits - price, owned: price ? [...c.owned, k + color] : c.owned,
    [target]: { ...c[target], [k]: color } });
}
