import { existsSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { PATCHES } from '../src/data/patches';
import { hasReadPatch, markPatchRead } from '../src/ui/patchRead';

afterEach(() => vi.unstubAllGlobals());

it('keeps one article with a closing summary per day, newest first', () => {
  expect(PATCHES.length).toBeGreaterThan(0);
  PATCHES.forEach(({ date, title, intro, image, sections, summary }, i) => {
    expect(new Date(date).toISOString().slice(0, 10)).toBe(date);
    if (i) expect(PATCHES[i - 1].date > date).toBe(true);
    expect(title.trim()).toBeTruthy();
    expect(intro.trim()).toBeTruthy();
    expect(existsSync(`public/stills/${image}.webp`)).toBe(true);
    expect(summary.length).toBeGreaterThan(0);
    summary.forEach(line => expect(line.trim()).toBeTruthy());
    expect(sections.length).toBeGreaterThan(0);
    sections.forEach(({ heading, text }) => {
      expect(heading.trim()).toBeTruthy();
      expect(text.trim()).toBeTruthy();
    });
  });
});

it('remembers each guest or driver locally without changing any save documents', async () => {
  const disk = new Map([['flash-one/account', 'account'], ['flash-one/driver/abc/1/career', 'career'], ['flash-one/index', 'index']]);
  const before = new Map(disk);
  vi.stubGlobal('localStorage', { getItem: disk.get.bind(disk), setItem: disk.set.bind(disk) });
  const latest = PATCHES[0];
  expect(hasReadPatch('abc', latest)).toBe(false);
  markPatchRead('abc', latest);
  vi.resetModules();
  const reloaded = await import('../src/ui/patchRead');
  expect(reloaded.hasReadPatch('abc', { ...latest, title: '맞춤법 수정' })).toBe(true);
  expect(reloaded.hasReadPatch('abc', { ...latest, revision: (latest.revision ?? 1) + 1 })).toBe(false);
  expect(reloaded.hasReadPatch('abc', { ...latest, date: '2099-01-01' })).toBe(false);
  expect(reloaded.hasReadPatch('other', latest)).toBe(false);
  expect(reloaded.hasReadPatch(null, latest)).toBe(false);
  reloaded.markPatchRead(null, latest);
  expect(reloaded.hasReadPatch(null, latest)).toBe(true);
  expect(new Map([...disk].filter(([k]) => k.startsWith('flash-one/')))).toEqual(before);
});

it('does not loop on the home screen if local storage is blocked', () => {
  const blocked = () => { throw new Error('unavailable'); };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
  expect(hasReadPatch('offline', PATCHES[0])).toBe(false);
  markPatchRead('offline', PATCHES[0]);
  expect(hasReadPatch('offline', PATCHES[0])).toBe(true);
});
