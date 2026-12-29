import { describe, it, expect } from 'vitest';
import { equip, fitPart, licenseResult, newCareer } from '../src/game/career';
import { LESSONS } from '../src/sim/school';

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
