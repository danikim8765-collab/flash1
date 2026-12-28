import type { TeamDef, DriverDef } from './teams';
import type { Look, Trim } from '../game/career';

/** a colour to buy. `finish` comes with it: what the paint is made of */
export interface Coat { name: string; id: string; price: number; finish?: TeamDef['finish'] }
const solid = (price: number): Coat[] => [['솔라 골드', '#ffbb14'], ['아이스 블루', '#42dfff'], ['루비 레드', '#e51a42'], ['바이올렛', '#9854ff'], ['라임', '#acfa20'], ['펄 화이트', '#f0f3ff']].map(([name, id]) => ({ name, id, price }));
const team: Coat = { name: '팀 컬러', id: '', price: 0 };
export const COATS: Record<Trim, readonly Coat[]> = {
  paint: [team, ...solid(150), { name: '스텔스', id: '#1c1f24', price: 280, finish: 'matte' }, { name: '콘크리트', id: '#8d939b', price: 280, finish: 'matte' }, { name: '미드나잇', id: '#2a3fd0', price: 360, finish: 'metallic' }, { name: '에메랄드', id: '#0c9a68', price: 360, finish: 'metallic' }, { name: '크롬', id: '#dfe3e9', price: 900, finish: 'chrome' }, { name: '골드 크롬', id: '#f0b64a', price: 1400, finish: 'chrome' }],
  wheel: [team, ...solid(90), { name: '시그널', id: '#ff3d14', price: 90 }, { name: '블랙', id: '#14161a', price: 90 }],
  helmet: [team, ...solid(60), { name: '시그널', id: '#ff3d14', price: 60 }, { name: '블랙', id: '#14161a', price: 60 }],
};
export const coatOf = (k: Trim, id: string): Coat | undefined => COATS[k].find((c) => c.id === id);

export function dress(team: TeamDef, look?: Look): TeamDef {
  if (!look?.paint && !look?.helmet) return team;
  const driver = (d: DriverDef): DriverDef => (look.helmet ? { ...d, helmet: [look.helmet, '#111621'] } : d);
  return { ...team, primary: look.paint || team.primary, finish: coatOf('paint', look.paint)?.finish ?? team.finish, drivers: [driver(team.drivers[0]), driver(team.drivers[1])] };
}
export const rim = (t: TeamDef, look?: Look) =>
  look?.wheel || (t.id === 'noctis' ? t.secondary : t.id === 'kestrel' ? t.primary : t.accent);
