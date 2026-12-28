import { describe, expect, it } from 'vitest';
import { Finale, type Beat } from '../src/game/finale';
import type { Trophy } from '../src/render/trophy/medal';

/** the clock of the finale without a picture */
function setup() {
  const beats: string[] = [], sounds: string[] = [];
  const trophy = { goal: { x: 0, y: 0, size: 0 }, on: false, calm: false, night: 0, onLamp: (_: number) => {}, onOpen: () => {}, strike() { this.on = true; }, finish() {}, update() {}, hide() { this.on = false; } };
  const f = new Finale(trophy as unknown as Trophy, { beat: (b: Beat, quick) => beats.push(b + (quick ? '!' : '')), sound: (k) => sounds.push(k), shot: () => {}, jolt: () => {} });
  return { f, beats, sounds, trophy };
}
describe('finale', () => {
  it('brings the medal first and then one figure after another', () => {
    const { f, beats, sounds } = setup(); f.start('gold', true, false, false); let slow = 1;
    for (let i = 0; i < 60 * 6; i++) { const r = f.step(1 / 60, 1); expect(r).toBeGreaterThan(0); expect(r).toBeLessThanOrEqual(1); slow = Math.min(slow, r); if (beats.length === 1) expect(f.done).toBe(false); }
    expect(beats).toEqual(['open', 'name', 'time', 'best', 'pay', 'acts']); expect(sounds.filter((s) => s === 'medal')).toHaveLength(1);
    expect(slow).toBeLessThan(0.1); expect(f.done).toBe(true); expect(f.grade.sat).toBe(1);
  });
  it('jumps straight to the end on a press, whatever has been shown', () => {
    for (const at of [0.1, 0.9, 1.5, 3.4]) {
      const { f, beats, sounds, trophy } = setup(); f.start('silver', false, false, false); for (let t = 0; t < at; t += 1 / 60) f.step(1 / 60, 1);
      f.skip(); f.skip(); expect(beats.map((b) => b.replace('!', ''))).toEqual(['open', 'name', 'time', 'pay', 'acts']); expect(f.done).toBe(true); expect(trophy.on).toBe(true); expect(sounds.filter((s) => s === 'medal')).toHaveLength(1);
    }
  });
  it('has no medal and no colour when it went wrong', () => {
    const { f, beats, trophy } = setup(); f.start(null, false, false, false); for (let i = 0; i < 200; i++) f.step(1 / 60, 1);
    expect(beats).toEqual(['open', 'name', 'time', 'acts']); expect(trophy.on).toBe(false); expect(f.grade.sat).toBeLessThan(0.3); f.stop(); expect(f.grade.sat).toBe(1);
  });
  it('keeps still when motion is not wanted', () => {
    const { f, beats } = setup(); f.start('bronze', true, true, false);
    // the page that shows it is only opened after the start: nothing may be told before that
    expect(beats).toEqual(['open']); f.step(1 / 60, 1); expect(beats).toEqual(['open', 'name!', 'time!', 'best!', 'pay!', 'acts!']);
  });
  it('puts the medal into the licence before anything is paid', () => {
    for (const card of ['card', 'up'] as const) {
      const { f, beats, sounds, trophy } = setup(); f.start('gold', false, false, false, card); for (let i = 0; i < 60 * 8; i++) f.step(1 / 60, 1);
      expect(beats).toEqual(['open', 'name', 'time', 'card', 'stamp', 'pay', 'acts']); expect(trophy.on).toBe(false); expect(f.done).toBe(true); expect(sounds.filter((s) => s === 'slam')).toHaveLength(2);
    }
    const { f, beats, trophy } = setup(); f.start('bronze', false, false, false, 'card'); f.step(0.3, 1); f.skip(); expect(beats.slice(1)).toEqual(['name!', 'time!', 'card!', 'stamp!', 'pay!', 'acts!']); expect(trophy.on).toBe(false);
  });
});
