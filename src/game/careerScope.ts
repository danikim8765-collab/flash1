import { migrateCareer, newCareer, type Career } from './career';

type Ledger = Career & { superFrom?: number; superPointsFrom?: number; grants?: string[] };
export function careerScope(s: string) {
  return s === 'parts' || s === 'money' || s === 'potential';
}

// Both the server's partial undo and the device's pending edits must leave
// unrelated fields intact. Convert pre-potential saves before touching money.
export function replaceFields(current: Ledger, source: Ledger | null, scope: string): Ledger {
  const normalize = (raw: Ledger | null): Ledger =>
    raw ? migrateCareer({ ...newCareer(null, {}), ...raw, refund: raw.refund, potential: raw.potential }) : newCareer(null, {});
  const c = normalize(current),
    from = normalize(source);
  if (scope === 'parts') {
    c.parts = from.parts;
    c.kit = from.kit;
  } else if (scope === 'potential') c.potential = from.potential;
  else if (scope === 'money') {
    c.credits = from.credits;
    c.points = from.points;
    c.superFrom = from.superFrom;
    c.superPointsFrom = from.superPointsFrom;
    c.refund = from.refund;
  }
  return c;
}
