import { CREW, crewLevel, toolsOf } from '../data/crew';
import type { Lesson, LessonResult } from '../sim/school';
import { beats } from '../sim/school';
import { payout, ranks, type Mission, type MissionMedal } from '../sim/mission';
import type { SchoolRecords, SeasonState } from '../ui/contract';
import { load, save, type Medal } from './store';

export const licensePay = 60;
export const prices = { crew: [140, 220, 320, 440], power: [220, 360, 520], tyres: [160, 280, 400] };
export type Upgrade = keyof typeof prices;
export type Trim = 'paint' | 'wheel' | 'helmet';
export type Look = Record<Trim, string>;
export const stock = (): Look => ({ paint: '', wheel: '', helmet: '' });
export const palette = [
  ['팀 기본', ''],
  ['솔라 골드', '#ffbb14'],
  ['아이스 블루', '#42dfff'],
  ['루비 레드', '#e51a42'],
  ['바이올렛', '#9854ff'],
  ['라임', '#acfa20'],
  ['펄 화이트', '#f0f3ff'],
];
export const cost = { paint: 150, wheel: 90, helmet: 60 };
export interface Career {
  credits: number;
  levels: Record<Upgrade, number>;
  look: Look;
  second: Look;
  owned: string[];
  licenses: SchoolRecords;
  lastMissionWin?: string;
  missions: Record<string, NonNullable<Medal>>;
  /** best time per mission, s */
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
/** books a mission that was won. The first medal always counts, later ones only when they are better */
export function missionResult(c: Career, m: Mission, medal: MissionMedal, time: number) {
  const old = c.missions[m.id], was = c.times[m.id], best = !(was <= time);
  if (!old || ranks.indexOf(medal) < ranks.indexOf(old)) c.missions[m.id] = medal;
  if (best) c.times[m.id] = time;
  const earned = payout(m, medal, c.lastMissionWin);
  c.lastMissionWin = m.id; c.credits += earned; save('career', c);
  return { earned, best, before: was ?? 0 };
}
export function upgrade(c: Career, k: Upgrade) {
  const price = prices[k][c.levels[k]];
  if (price === undefined || c.credits < price) return false;
  c.credits -= price;
  c.levels[k]++;
  save('career', c);
  return true;
}
export const trimPrice = (c: Career, k: Trim, color: string) => (!color || c.owned.includes(k + color) ? 0 : cost[k]);
export function equip(c: Career, k: Trim, color: string, slot = 0) {
  const price = trimPrice(c, k, color);
  if (!palette.some((p) => p[1] === color) || c.credits < price) return false;
  if (price) {
    c.credits -= price;
    c.owned.push(k + color);
  }
  (slot ? c.second : c.look)[k] = color;
  save('career', c);
  return true;
}
