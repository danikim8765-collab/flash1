/** The promise "smooth first": a simulated slow GPU must end at a smaller picture, and then ask for a lower tier. */
import { describe, expect, it } from 'vitest';
import { guessTier, ResolutionGovernor, tierBelow } from '../src/render/engine/quality';

/** frame time of a machine that needs `fixed` ms plus `fill` ms at full resolution, on a 60 Hz screen with vsync */
const run = (fixed: number, fill: number, seconds: number, vsync = true) => {
  const g = new ResolutionGovernor(1, 60); let t = 0;
  while (t < seconds) { const raw = fixed + fill * g.scale * g.scale, ms = vsync ? Math.max(1, Math.ceil(raw / 16.67 - 0.02)) * 16.67 : raw; g.push(ms); t += ms / 1000; }
  return g;
};
describe('automatic quality', () => {
  it('leaves a fast machine alone', () => { const g = run(3, 8, 20); expect(g.scale).toBe(1); expect(g.struggling).toBe(false); });
  it('lowers the resolution until a fill-limited machine is smooth', () => { const g = run(4, 20, 30); expect(g.scale).toBeLessThan(0.85); expect(g.struggling).toBe(false); });
  it('asks for a lower tier when the smallest picture is still slow', () => { expect(run(14, 30, 20).struggling).toBe(true); expect(run(24, 30, 20, false).struggling).toBe(true); });
  it('guesses sensible first tiers', () => {
    expect(guessTier('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 1920 * 1080, 8)).toBe('medium');
    expect(guessTier('ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11)', 1366 * 768, 4)).toBe('low');
    expect(guessTier('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU)', 1920 * 1080, 16)).toBe('high');
    expect(guessTier('ANGLE (Apple, ANGLE Metal Renderer: Apple M2)', 2560 * 1664, 8)).toBe('high');
    expect(tierBelow('medium')).toBe('low'); expect(tierBelow('low')).toBe(null);
  });
});
