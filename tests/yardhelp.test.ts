import { describe, expect, it } from 'vitest';
import { assistsFor } from '../src/game/assists';
import { DEFAULT_SETTINGS } from '../src/game/store';
import { CIRCUITS, YARD } from '../src/track/circuits';

describe('help with the steering on the practice ground', () => {
  const set = { ...DEFAULT_SETTINGS.assists, guide: 0.6 };
  it('is off there in every mode, and nothing else changes', () => {
    for (const mode of ['practice', 'timetrial', 'gp', 'season', 'mission', 'duel', 'school']) expect(assistsFor(mode, YARD.id, set).guide, mode).toBe(0);
    expect(assistsFor('practice', YARD.id, set)).toEqual({ ...set, guide: 0 });
    expect(assistsFor('timetrial', YARD.id, { ...set, guide: 1 }).guide).toBe(0);
  });
  it('leaves the settings alone, and they count again on every circuit', () => {
    const kept = { ...set }; assistsFor('practice', YARD.id, set); expect(set).toEqual(kept);
    for (const c of CIRCUITS) for (const mode of ['practice', 'timetrial', 'gp', 'season']) expect(assistsFor(mode, c.id, set), `${mode} ${c.id}`).toEqual(set);
  });
  it('stays off in the lessons', () => expect(assistsFor('school', CIRCUITS[0].id, set).guide).toBe(0));
});
