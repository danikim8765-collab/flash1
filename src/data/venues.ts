/**
 * What the page with the circuits (src/ui/circuits.ts) says about each of them. A circuit that is in CIRCUITS gets its place there by itself;
 * an entry here only makes it nicer: without one the text comes from the measured track, without a picture its outline stands in.
 * How to add a circuit: docs/ARCHITECTURE.md, "Choosing a circuit".
 */
import type { CircuitDef } from '../track/circuits';

/** `real`: measured from a place that exists, `original`: drawn for this game, `ground`: open tarmac, nothing is timed */
export type VenueGroup = 'real' | 'original' | 'ground';
export interface VenueInfo {
  /** what is special about driving here, one short line (about 20 letters) */
  line: string;
  /** who surveyed the place, shown next to its map because their licences ask for it */
  source?: string;
  /** only where it cannot be told from the circuit itself: a surveyed one is real */
  group?: VenueGroup;
  /** another picture than public/stills/at-<circuit>.webp */
  photo?: string;
}
export const GROUP_NAME: Record<VenueGroup, string> = { real: '실제', original: '오리지널', ground: '훈련장' };
const ORDER: VenueGroup[] = ['real', 'original', 'ground'];

export const VENUES: Record<string, VenueInfo> = {
  // measured
  spa: { line: '숲속 언덕으로 솟구치는 7km', source: 'SPW' },
  silverstone: { line: '옛 비행장을 가르는 고속 코너', source: 'Environment Agency' },
  monza: { line: '긴 직선 끝의 급브레이크' },
  suzuka: { line: '다리로 제 길을 넘는 8자 코스', source: '일본 국토지리원, Mapterhorn' },
  // drawn for this game
  beodeul: { line: '첫 레이스에 좋은 물가 마을' },
  marea: { line: '노을 지는 항구를 따라' },
  hanbit: { line: '벽 사이로 달리는 밤의 도심' },
  eisental: { line: '설산 아래 굽이치는 산길' },
  sarab: { line: '석양 속 사막을 가르는 직선' },
  yard: { line: '마음껏 돌고 미끄러지기', photo: 'yard' },
};

export const infoOf = (id: string): VenueInfo | undefined => (Object.hasOwn(VENUES, id) ? VENUES[id] : undefined);
export const photoOf = (id: string) => infoOf(id)?.photo ?? 'at-' + id;
export const groupOf = (d: CircuitDef): VenueGroup => infoOf(d.id)?.group ?? (d.open ? 'ground' : d.survey ? 'real' : 'original');
/** the circuits under their headings; a heading without circuits is left out */
export function venueGroups(list: readonly CircuitDef[]): { group: VenueGroup; name: string; list: CircuitDef[] }[] {
  return ORDER.map((group) => ({ group, name: GROUP_NAME[group], list: list.filter((d) => groupOf(d) === group) })).filter((g) => g.list.length > 0);
}
/** the line about a circuit nobody has written one for yet: taken from what is known about the road */
export function lineOf(d: CircuitDef, climb = 0): string {
  return infoOf(d.id)?.line ?? (d.open ? '마음껏 달리는 넓은 아스팔트' : d.night ? '불빛 아래 달리는 밤' : d.street ? '벽 사이로 달리는 시가지' : climb >= 50 ? '언덕을 오르내리는 길' : d.easy ? '첫 레이스에 좋은 넓은 길' : '새로 열린 서킷');
}
/** what to expect, in single words */
export function tagsOf(d: CircuitDef, climb = 0): string[] {
  return [d.easy && !d.open ? '쉬움' : '', d.night ? '야간' : '', d.street ? '시가지' : '', climb >= 50 ? '오르막' : '', d.rainChance >= 0.5 ? '비가 잦음' : ''].filter(Boolean);
}
/** for the maps of surveyed places */
export function creditOf(d: CircuitDef): string | null {
  if (!d.survey) return null; const s = infoOf(d.id)?.source; return `지도 자료 © OpenStreetMap${s ? ', ' + s : ''} 외`;
}
