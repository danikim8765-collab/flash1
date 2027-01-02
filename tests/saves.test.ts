import { beforeEach, describe, expect, it, vi } from 'vitest';
import { retire, saveResult, forget, load, memoryShelf, onWrite, pack, recover, save, saveOften, unpack, useShelf } from '../src/game/docs';
import { memoryVault, openVault } from '../src/game/vault';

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
    expect(load<any>('index').career).toEqual({ rev: 2, at, ownerId: null, generation: expect.any(Number) });
    // an old copy changes nothing, and nobody can push settings onto another machine
    expect(unpack(first)).toEqual([]); expect(unpack([{ key: 'settings', rev: 9, at: at * 2, data: {} }])).toEqual([]);
  });
  it('plays on when the storage is full', () => {
    useShelf({ ...memoryShelf(), set() { throw new Error('QuotaExceededError'); } });
    expect(save('career', { credits: 1 })).toBe(false); forget('career'); expect(load('career')).toBeNull();
  });

  it('brings back after a crash what never reached the first store', async () => {
    const disk = new Map<string, string>(), safe = memoryVault(); useShelf(memoryShelf(disk)); await recover(safe);
    save('career', { credits: 100 }); saveOften('race/gp', { lap: 3 }); const onDisk = new Map(disk), older = new Map([...disk, ['race/gp', '{"lap":3}']]);
    save('career', { credits: 900 }); saveOften('race/gp', { lap: 41 }); expect(load('race/gp')).toEqual({ lap: 41 }); expect(disk.has('race/gp')).toBe(false);
    // the power goes: the first store is as old as its last trip to the disk
    useShelf(memoryShelf(onDisk)); expect(load('career')).toEqual({ credits: 100 });
    expect((await recover(safe)).sort()).toEqual(['career', 'race/gp']); expect(load('career')).toEqual({ credits: 900 }); expect(load('race/gp')).toEqual({ lap: 41 });
    expect(pack().map((d) => d.key).sort()).toEqual(['career', 'race/gp']);
    // a finished race stays finished
    forget('race/gp'); useShelf(memoryShelf(older)); await recover(safe); expect(load('race/gp')).toBeNull();
  });
  it('does not mark an older race current when saving another document, or allow a retired tab to overwrite it', async () => {
    const shelf = memoryShelf(), vault = memoryVault();
    useShelf(shelf); await recover(vault);
    save('race/gp', { lap: 1 }); saveOften('race/gp', { lap: 9 }); save('career', { credits: 17 });
    retire();
    expect(save('career', { credits: 0 })).toBe(false);
    expect(saveOften('race/gp', { lap: 2 })).toBe(false);
    expect(forget('race/gp')).toBe(false);
    useShelf(shelf); await recover(vault);
    expect(load('race/gp')).toEqual({ lap: 9 });
    expect(load('career')).toEqual({ credits: 17 });
  });
  it('recovers a vault-only race whose stamp an older client already copied into the index', async () => {
    const shelf = memoryShelf();
    shelf.set('race/gp', '{"lap":1}');
    shelf.set('index', '{"race/gp":{"rev":2,"at":10}}');
    useShelf(shelf);
    await recover(memoryVault(new Map([['race/gp', { text: '{"lap":2}', rev: 2, at: 10 }]])));
    expect(load('race/gp')).toEqual({ lap: 2 });
  });
  it('offers the latest vault checkpoint for upload when localStorage is full', async () => {
    const shelf = memoryShelf(), vault = memoryVault();
    shelf.set('race/gp', '{"lap":1}');
    useShelf({ ...shelf, set() { throw Error('full'); } });
    await recover(vault);
    save('race/gp', { lap: 4 });
    expect(pack()).toMatchObject([{ key: 'race/gp', data: { lap: 4 } }]);
  });
  it('takes the saves from the time before the vault along, and lives without one', async () => {
    const safe = memoryVault(); useShelf(memoryShelf(new Map([['career', '{"credits":7}'], ['season', '{"round":2}']]))); expect(await recover(safe)).toEqual([]); expect((await safe.all()).map(([k, c]) => [k, c.text])).toEqual([['career', '{"credits":7}']]);
    useShelf(memoryShelf()); expect(await recover(null)).toEqual([]); saveOften('race/gp', { lap: 2 }); expect(load('race/gp')).toEqual({ lap: 2 });
  });
});

it('waits for a vault that opens after the former 1.5 second cutoff',async()=>{
  const request = { result: {}, onsuccess: () => {} };
  vi.useFakeTimers();
  vi.stubGlobal('indexedDB',{ open:()=>request });
  try {
    let settled=false;
    const opened = openVault().then(v=>{ settled=true; return v; });
    await vi.advanceTimersByTimeAsync(2100);
    expect(settled).toBe(false);
    request.onsuccess();
    expect(await opened).not.toBeNull();
  } finally { vi.unstubAllGlobals(); vi.useRealTimers(); }
});

it('migrates an intact login and its vault-only race without changing revisions', async () => {
  const disk = memoryShelf();
  disk.set('account', JSON.stringify({ id: 'one', token: 'local', ready: true, seen: {} }));
  disk.set('career', '{"credits":812}');
  disk.set('index', '{"career":{"rev":4,"at":100}}');
  disk.set('school', '{"pass":"gold"}');
  const vault = memoryVault(new Map([['race/gp', { text: '{"lap":7}', rev: 9, at: 110 }]]));
  useShelf(disk); await recover(vault);
  const gen = load<any>('account').generation;
  expect(gen).toBeGreaterThan(0);
  expect(pack()).toContainEqual({ key: 'career', data: { credits: 812 }, ownerId: 'one', generation: gen, rev: 4, at: 100 });
  expect(load('school')).toEqual({ pass: 'gold' });
  useShelf(disk); await recover(vault);
  expect(load('race/gp')).toEqual({ lap: 7 });
  disk.remove('account'); useShelf(disk); await recover(vault);
  expect(pack()).toEqual([]); expect(load('career')).toBeNull();
});

it('leaves a legacy save intact when the generation cannot be committed', async () => {
  const disk = memoryShelf();
  disk.set('account', '{"id":"one","token":"old"}');
  disk.set('career', '{"credits":812}');
  const before = disk.keys();
  useShelf({ ...disk, set(k, v) { if (k === 'account') throw Error('full'); disk.set(k, v); } });
  await recover(memoryVault());
  expect(disk.keys()).toEqual(before);
  expect(load('career')).toEqual({ credits: 812 });
  expect(load('account')).toEqual({ id: 'one', token: 'old' });
  expect((await import('../src/game/docs')).canExchange()).toBe(false);
});

it('keeps a complete race result or none of it if a local document write fails', async () => {
  const disk = memoryShelf(), vault = memoryVault();
  useShelf(disk); await recover(vault);
  save('career', {credits:10}); save('story',{round:1}); saveOften('race/season',{lap:7});
  const before = pack();
  useShelf({ ...disk, set(k,v) { if(k==='story') throw Error('quota'); disk.set(k,v); } });
  await recover(vault);
  const at = Date.now()+500;
  expect(unpack([{key:'career',data:{credits:810},rev:2,at},{key:'story',data:{round:2},rev:2,at},
    {key:'race/season',data:null,rev:2,at}])).toEqual([]);
  expect(pack()).toEqual(before);
  useShelf(disk); await recover(vault);
  expect(pack()).toEqual(before);
});

it('rolls back a browser shutdown during publication before recovery or sync', async () => {
  const disk = memoryShelf();
  useShelf(disk); save('career',{credits:10}); save('story',{round:1}); save('race/season',{lap:7});
  const before = pack();
  disk.set('result-rollback', JSON.stringify(['career','story','race/season','index'].map(key => [key, disk.get(key)])));
  disk.set('career','{"credits":810}'); disk.remove('race/season');
  useShelf(disk); await recover(memoryVault());
  expect(pack()).toEqual(before);
  expect(disk.get('result-rollback')).toBeNull();
});

it('accepts a newer career even when the incoming season is older than this device', () => {
  save('career', { credits: 10 }); save('story', { round: 4 });
  const at = Date.now() + 1000;
  expect(unpack([{ key: 'story', rev: 1, at: 1, data: { round: 2 } },
    { key: 'career', rev: 2, at, data: { credits: 900 } }])).toEqual(['career']);
  expect(load('career')).toEqual({ credits: 900 });
  expect(load('story')).toEqual({ round: 4 });
});

it('keeps newer result documents atomic even with a stale GP checkpoint in the batch', () => {
  const disk = memoryShelf();
  useShelf(disk);
  save('career', { credits: 10 }); save('story', { round: 1 }); save('race/gp', { lap: 7 });
  const before = pack(), at = Date.now() + 500;
  const docs = [
    { key: 'career', rev: 2, at, data: { credits: 50, resultId: 'finish' } },
    { key: 'story', rev: 2, at, data: { round: 2, resultId: 'finish' } },
    { key: 'race/gp', rev: 1, at: 1, data: null },
  ];
  useShelf({ ...disk, set(k, v) { if (k === 'story') throw Error('quota'); disk.set(k, v); } });
  expect(unpack(docs)).toEqual([]);
  expect(pack()).toEqual(before);
  useShelf(disk);
  expect(unpack(docs)).toEqual(['career', 'story']);
  expect(load('race/gp')).toEqual({ lap: 7 });
});

it.each(['abort', 'throw'])('reports a failed IndexedDB result batch on %s', async mode => {
  const error = new Error('quota');
  const tx = {
    error, onabort: () => {}, oncomplete: () => {},
    abort() { this.onabort(); },
    objectStore: () => ({ put() { if (mode === 'throw') throw error; } }),
  };
  const request = { result: { transaction: () => tx }, onsuccess: () => {} };
  vi.stubGlobal('indexedDB', { open: () => request });
  try {
    const opened = openVault();
    request.onsuccess();
    const vault = await opened;
    const written = vault!.putMany([['career', { text: '{}', at: 2, rev: 2 }]]);
    if (mode === 'abort') tx.abort();
    await expect(written).rejects.toThrow('quota');
  } finally { vi.unstubAllGlobals(); }
});

it('reports a failed result backup without undoing the committed shelf result', async () => {
  const disk = memoryShelf(), vault = memoryVault();
  useShelf(disk); await recover(vault);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const error = new Error('quota');
  vault.putMany = async () => { throw error; };
  try {
    expect(saveResult({ career: { credits: 90 }, story: { round: 2 } })).toBe(true);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining('IndexedDB'), error));
    useShelf(disk);
    expect(load('career')).toEqual({ credits: 90 });
    expect(load('story')).toEqual({ round: 2 });
  } finally { warn.mockRestore(); }
});
