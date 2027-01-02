import { beforeEach, describe, it, expect } from 'vitest';
import { equip, fitPart, licenseResult, newCareer } from '../src/game/career';
import { LESSONS } from '../src/sim/school';

import { memoryShelf, useShelf } from '../src/game/docs';

beforeEach(() => useShelf(memoryShelf()));

describe('career', () => {
  it('issues each license exactly once and keeps the best result', () => {
    const c = newCareer(null, {});
    const pass = { medal: 'bronze' as const, score: 1, time: 12, title: '', advice: [] };
    expect(licenseResult(c, LESSONS[0], { ...pass, medal: null }).earned).toBe(0);
    expect(licenseResult(c, LESSONS[0], pass).earned).toBe(60);
    expect(licenseResult(c, LESSONS[0], { ...pass, medal: 'gold', score: 0 }).earned).toBe(0);
    expect(c.licenses.brake?.medal).toBe('gold');
    expect(licenseResult(newCareer(null, c.licenses), LESSONS[0], pass).earned).toBe(0);
    expect(equip(c, 'helmet', '#ffbb14')).toBe(true);
    expect(equip(c, 'helmet', '')).toBe(true);
    expect(equip(c, 'helmet', '#ffbb14')).toBe(true);
    expect(c.credits).toBe(0);
  });
});

it('never uses training points for parts or paint', () => {
  const c = newCareer(null, {});
  c.points = 500;
  expect(fitPart(c, 'rear1')).toBe(false);
  expect(equip(c, 'paint', '#ffbb14')).toBe(false);
  c.credits = 430;
  expect(fitPart(c, 'rear1')).toBe(true);
  expect(equip(c, 'paint', '#ffbb14')).toBe(true);
  expect(c).toMatchObject({ points: 500, credits: 0, parts: ['rear1'], owned: ['paint#ffbb14'] });
});

describe('durable purchases and awards', () => {
  it.each(['engine', 'kit', 'paint', 'license', 'mission'])('rolls back %s if the index write fails', async kind => {
    const { fitKit, missionResult } = await import('../src/game/career');
    const { missionById } = await import('../src/sim/mission');
    const { load, save, recover } = await import('../src/game/docs');
    const { memoryVault } = await import('../src/game/vault');
    const disk = memoryShelf(), vault = memoryVault();
    const c = newCareer(null, {}); c.credits = 10000; c.points = 24;
    if (kind === 'kit') c.parts.push('engine1');
    const before = structuredClone(c);
    useShelf(disk); await recover(vault); save('career', c);
    useShelf({ ...disk, set(k,v) { if(k==='index') throw Error('full'); disk.set(k,v); } });
    await recover(vault);
    if (kind === 'engine') expect(fitPart(c, 'engine1')).toBe(false);
    if (kind === 'kit') expect(fitKit(c, { ...c.kit, engine:'engine1' })).toBe(false);
    if (kind === 'paint') expect(equip(c, 'paint', '#ffbb14', 1)).toBe(false);
    if (kind === 'license') expect(licenseResult(c, LESSONS[0], {medal:'gold',score:1,time:12,title:'',advice:[]}).earned).toBe(0);
    if (kind === 'mission') expect(missionResult(c, missionById('podium'), 'gold', {time:180,score:1})).toMatchObject({earned:0,training:0});
    expect(c).toEqual(before);
    useShelf(disk); await recover(vault);
    expect(load('career')).toEqual(before); expect(load('school')).toBeNull();
  });
});
