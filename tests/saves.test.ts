import { beforeEach, describe, expect, it } from 'vitest';
import { forget, load, memoryShelf, onWrite, pack, save, unpack, useShelf } from '../src/game/docs';

beforeEach(() => useShelf(memoryShelf()));

describe('documents', () => {
  it('reads what an older version of the game has left behind', () => {
    useShelf(memoryShelf(new Map([['career', '{"credits":120}'], ['tt/hanbit', '{"best":80.1}'], ['camera', '"tcam"'], ['season', '{broken']])));
    expect(load<{ credits: number }>('career')?.credits).toBe(120); expect(load('season')).toBeNull();
    // it can be handed over, too, as something nobody knows the age of
    expect(pack().map((d) => [d.key, d.at]).sort()).toEqual([['career', 0], ['tt/hanbit', 0]]);
  });
  it('stamps what belongs to the driver and leaves out what belongs to the machine', () => {
    const seen: string[] = [], off = onWrite((k, s) => seen.push(k + s.rev));
    save('career', { credits: 1 }); save('career', { credits: 2 }); save('settings', { quality: 'low' }); off(); save('career', { credits: 3 });
    expect(seen).toEqual(['career1', 'career2']); expect(pack().map((d) => [d.key, d.rev])).toEqual([['career', 3]]);
  });
  it('two devices end up with the newer copy of each document, deleted ones included', () => {
    const a = memoryShelf(), b = memoryShelf(), at = Date.now() + 5000;
    useShelf(a); save('career', { credits: 10 }); save('race/gp', { lap: 3 });
    const first = pack(); useShelf(b); expect(unpack(first).sort()).toEqual(['career', 'race/gp']); expect(unpack(first)).toEqual([]);
    expect(unpack([{ key: 'career', rev: 2, at, data: { credits: 50 } }, { key: 'race/gp', rev: 2, at, data: null }])).toEqual(['career', 'race/gp']);
    const second = pack(at - 1); expect(second.find((d) => d.key === 'race/gp')?.data).toBeNull();
    useShelf(a); unpack(second); expect(load('career')).toEqual({ credits: 50 }); expect(load('race/gp')).toBeNull();
    // an old copy changes nothing, and nobody can push settings onto another machine
    expect(unpack(first)).toEqual([]); expect(unpack([{ key: 'settings', rev: 9, at: at * 2, data: {} }])).toEqual([]);
  });
  it('plays on when the storage is full', () => {
    useShelf({ ...memoryShelf(), set() { throw new Error('QuotaExceededError'); } });
    expect(save('career', { credits: 1 })).toBe(false); forget('career'); expect(load('career')).toBeNull();
  });
});
