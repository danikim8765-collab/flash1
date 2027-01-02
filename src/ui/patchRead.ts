import type { Patch } from '../data/patches';

// A local preference, outside the save documents and the guest's temporary shelf.
const seen = new Set<string>();
const keyFor = (driver: string | null, patch: Patch) =>
  'flash-one-patches/' + (driver === null ? 'guest' : 'driver/' + driver) + '/' + patch.date + '/' + (patch.revision ?? 1);

export function hasReadPatch(driver: string | null, patch: Patch) {
  const key = keyFor(driver, patch);
  if (seen.has(key)) return true;
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}

export function markPatchRead(driver: string | null, patch: Patch) {
  const key = keyFor(driver, patch);
  seen.add(key);
  try { localStorage.setItem(key, '1'); } catch { /* still remember it for this session */ }
}
