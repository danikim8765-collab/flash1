import type { TeamDef, DriverDef } from './teams';
import type { Look } from '../game/career';

export function dress(team: TeamDef, look?: Look): TeamDef {
  if (!look?.paint && !look?.helmet) return team;
  const driver = (d: DriverDef): DriverDef => (look.helmet ? { ...d, helmet: [look.helmet, '#111621'] } : d);
  return { ...team, primary: look.paint || team.primary, drivers: [driver(team.drivers[0]), driver(team.drivers[1])] };
}
export const rim = (t: TeamDef, look?: Look) =>
  look?.wheel || (t.id === 'noctis' ? t.secondary : t.id === 'kestrel' ? t.primary : t.accent);
