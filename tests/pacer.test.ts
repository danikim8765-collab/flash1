/** "프레임 60" is a limit, whatever the screen can do; and a slow machine or a slow screen must not confuse it. */
import { describe, expect, it } from 'vitest';
import { Pacer } from '../src/core/pacer';

interface Run { /** whole milliseconds, as Safari and Firefox report them */ round?: boolean; /** ms the graphics card needs for a picture */ work?: number; /** does this step draw? */ draws?: (i: number) => boolean }
const clock = new Map<Pacer, number>();
/** a screen with `hz` refreshes, a call at each one that the machine does not miss */
function watch(p: Pacer, hz: number, seconds: number, { round = false, work = 0, draws = () => true }: Run = {}) {
  const at: number[] = [], start = clock.get(p) ?? 1000; let t = start, free = 0, i = 0; clock.set(p, start + seconds * 1000);
  for (let k = 1; k <= hz * seconds; k++) {
    t = start + (k * 1000) / hz; if (t < free - 1e-6) continue; // still busy: this refresh passes without a call
    const now = round ? Math.round(t) : t; if (!p.due(now)) continue;
    const d = draws(i++); p.took(now, d); if (d) { at.push(t); free = t + work; }
  }
  const late = at.filter((v) => v > start + seconds * 500), gaps = late.slice(1).map((v, n) => v - late[n]);
  return { fps: 1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length), even: Math.max(...gaps) - Math.min(...gaps) };
}
describe('the limit on pictures per second', () => {
  for (const round of [false, true]) it('holds on fast screens, at even intervals' + (round ? ' (clock in whole ms)' : ''), () => {
    for (const [hz, target, fps] of [[60, 60, 60], [120, 60, 60], [144, 60, 72], [240, 60, 60], [165, 60, 82.5], [120, 120, 120], [144, 120, 144], [60, 30, 30], [120, 30, 30], [59.94, 60, 59.94], [119.88, 60, 59.94]] as const) {
      const r = watch(new Pacer(target), hz, 6, { round }); expect(r.fps, `${target} on ${hz} Hz`).toBeCloseTo(fps, 0); expect(r.even, `${target} on ${hz} Hz`).toBeLessThan(0.1);
    }
  });
  it('never gives less than was asked for where the screen could do it', () => { for (const hz of [60, 75, 90, 100, 144, 165, 180, 200]) { const f = watch(new Pacer(60), hz, 6).fps; expect(f).toBeGreaterThan(59.5); expect(f).toBeLessThan(120); } });
  it('does not make a slow machine slower', () => {
    // 12 ms a picture on a 120 Hz screen: every second refresh, as without a limit. 20 ms: every third
    expect(watch(new Pacer(60), 120, 6, { work: 12 }).fps).toBeCloseTo(60, 0); expect(watch(new Pacer(60), 120, 6, { work: 20 }).fps).toBeCloseTo(40, 0); expect(watch(new Pacer(60), 60, 6, { work: 20 }).fps).toBeCloseTo(30, 0);
  });
});
describe('what the picture is measured against', () => {
  it('a 60 Hz screen cannot show 120: nothing to get blurred for', () => { const p = new Pacer(120); watch(p, 60, 6); expect(p.goal).toBeCloseTo(60, 0); });
  it('asks a fast screen for what the player wants', () => { const p = new Pacer(120); watch(p, 120, 6); expect(p.goal).toBeCloseTo(120, 0); const q = new Pacer(60); watch(q, 144, 6); expect(q.goal).toBe(60); });
  it('a slow machine is not a slow screen', () => { const p = new Pacer(60); watch(p, 60, 6, { work: 30 }); expect(p.goal).toBeGreaterThanOrEqual(60); });
  it('a tablet in low power mode is one', () => { const p = new Pacer(60); watch(p, 30, 6, { draws: (i) => i % 6 === 0 }); expect(p.goal).toBeCloseTo(30, 0); expect(watch(p, 30, 2).fps).toBeCloseTo(30, 0); });
  it('and gets its speed back when it is charged', () => { const p = new Pacer(60); watch(p, 30, 6, { draws: (i) => i % 6 === 0 }); watch(p, 60, 2); expect(p.goal).toBeCloseTo(60, 0); });
});
