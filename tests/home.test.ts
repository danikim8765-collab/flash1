/** The garage behind the menus: drawn only when there is something new to see, and as sharp as ever whatever the races are drawn with. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/game/store';
import { guessTier, homeTier, resolveTier, setAutoCap, TIER_PARAMS } from '../src/render/engine/quality';
import { Watch, type Moment } from '../src/render/glance';
import { answer } from '../src/ui/spec';

const still: Moment = { places: [0, 0, 100, 40], h: 900, lights: [1, .5], rev: 0, sun: 0, stir: false, ribbon: false };
/** `seconds` at `hz` frames; how many pictures, reflections and shadows, and how far the last picture was ever behind, in pixels */
function film(at: (t: number) => Partial<Moment>, hz = 60, seconds = 10) {
  const w = new Watch(); let n = 0, floor = 0, shadow = 0, lag = 0, shown = 0; const pace: string[] = [];
  for (let i = 0; i < hz * seconds; i++) { const m = { ...still, ...at(i / hz) }; if (w.look(m, 1 / hz)) { n++; if (w.floor) floor++; if (w.shadow) shadow++; shown = m.places[0]; } lag = Math.max(lag, Math.abs(m.places[0] - shown)); pace.push(w.pace); }
  return { fps: n / seconds, floor: floor / seconds, shadow: shadow / seconds, lag, pace };
}
/** the slow walk of the camera: some 80 pixels to either side */
const walk = (t: number): Partial<Moment> => ({ places: [80 * Math.sin(t * .25), 0, 100, 40], sun: 24 * Math.sin(t * .25) });

describe('a garage in which nothing moves', () => {
  it('is drawn once a second, on any screen', () => { for (const hz of [60, 120, 144]) expect(film(() => ({}), hz).fps).toBeLessThanOrEqual(1.1); });
  it('is drawn at once when the car or a light changes', () => {
    const w = new Watch(); w.look(still, .016); w.look(still, .016); expect(w.look(still, .016)).toBe(false); expect(w.look({ ...still, lights: [1.1, .5] }, .016)).toBe(true); expect(w.look({ ...still, lights: [1.1, .5] }, .016)).toBe(false);
  });
});
describe('the slow walk of the camera', () => {
  it('needs less than half of the pictures, and no more on a fast screen', () => { for (const hz of [60, 72, 120]) { const f = film(walk, hz); expect(f.fps).toBeLessThan(31); expect(f.fps).toBeGreaterThan(12); } });
  it('is never behind by a pixel', () => { expect(film(walk).lag).toBeLessThan(1); });
  it('draws reflection and shadow even less often', () => { const f = film(walk); expect(f.floor).toBeLessThan(f.fps * .7); expect(f.shadow).toBeLessThan(f.fps * .7); });
  it('counts as rest: the picture is sharp', () => { expect(film(walk).pace.slice(2).every((p) => p === 'rest')).toBe(true); });
});
describe('a garage in which something moves', () => {
  it('has every frame while a hand turns the car, and a last sharp one when it stops', () => {
    const turn = film((t) => ({ places: [600 * t, 0, 100, 40], sun: 400 * t })); expect(turn.fps).toBeGreaterThan(59); expect(turn.floor).toBeGreaterThan(59); expect(turn.pace.at(-1)).toBe('turn');
    const w = new Watch(); let x = 0; for (let i = 0; i < 30; i++) w.look({ ...still, places: [(x += 10), 0, 100, 40] }, 1 / 60); expect(w.pace).toBe('turn');
    expect(w.look({ ...still, places: [x, 0, 100, 40] }, 1 / 60)).toBe(true); expect(w.pace).toBe('rest'); expect(w.look({ ...still, places: [x, 0, 100, 40] }, 1 / 60)).toBe(false);
  });
  it('has every frame for the workshop and the brush', () => { const f = film(() => ({ stir: true })); expect(f.fps).toBeCloseTo(60); expect(f.floor).toBeCloseTo(60); expect(f.shadow).toBeCloseTo(60); });
});

const gl = (name: string) => ({ getExtension: () => null, getParameter: () => name, RENDERER: 0 }) as unknown as WebGL2RenderingContext;
const pad = { touch: true, cores: 2 };
describe('the quality of the races', () => {
  it('begins in the middle on a tablet that does not say what it is', () => {
    expect(guessTier('Apple GPU', 2048 * 1536, undefined, pad)).toBe('medium'); expect(guessTier('Apple GPU', 2732 * 2048, undefined, { touch: true, cores: 10 })).toBe('medium');
    expect(guessTier('Apple GPU', 2560 * 1664, undefined, { touch: false, cores: 8 })).toBe('high'); expect(guessTier('Apple GPU', 2560 * 1600, undefined, { touch: false, cores: 4 })).toBe('medium');
  });
  it('begins with what the player has said, and goes down from there', () => {
    setAutoCap(null); expect(DEFAULT_SETTINGS.spec).toBe(null);
    for (const spec of ['low', 'medium', 'high'] as const) expect(resolveTier({ quality: 'auto', spec }, gl('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)'))).toBe(spec);
    setAutoCap('medium'); expect(resolveTier({ quality: 'auto', spec: 'high' }, gl('Apple GPU'))).toBe('medium'); expect(resolveTier({ quality: 'auto', spec: 'low' }, gl('Apple GPU'))).toBe('low'); setAutoCap(null);
  });
  it('is the one picked by hand, if there is one', () => { expect(resolveTier({ quality: 'ultra', spec: 'low' }, gl('Apple GPU'))).toBe('ultra'); });
  it('follows the answer, unless the player keeps the quality picked by hand', () => {
    expect(answer(null, 'low')).toEqual({ spec: 'low', quality: 'auto' }); expect(answer({ quality: 'ultra' }, 'medium')).toEqual({ spec: 'medium', quality: 'auto' });
    expect(answer({ quality: 'ultra' }, null)).toEqual({ spec: 'high' }); expect(answer({ quality: 'low' }, null)).toEqual({ spec: 'low' });
  });
});
describe('the quality of the garage', () => {
  it('does not go down with the races', () => {
    for (const race of ['low', 'medium', 'high'] as const) { expect(homeTier(race, 'Apple GPU', true, null)).toBe('high'); expect(homeTier(race, 'ANGLE (Apple, Apple M2)', false, null)).toBe('ultra'); }
    expect(homeTier('ultra', 'Apple GPU', true, null)).toBe('ultra'); for (const t of ['high', 'ultra'] as const) expect(TIER_PARAMS[t].dpr).toBeGreaterThanOrEqual(1.5);
  });
  it('gives way only to ?q= and to a machine without a graphics card', () => { expect(homeTier('low', 'Apple GPU', true, 'low')).toBe('low'); expect(homeTier('low', 'Google SwiftShader', false, null)).toBe('low'); });
});
