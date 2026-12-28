/** Gears by hand: up is the driver's business, down happens by itself, and whoever is quicker still gains by it. */
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../src/sim/school';
import { TEAMS } from '../src/data/teams';
import { PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from '../src/sim/vehicle';
import { trackOf } from '../tools/ai-recorder';
import { gearLap } from '../tools/gears';
import { CIRCUITS } from '../src/track/circuits';

const t = trackOf('beodeul'), DT = 1 / 120;
function car(kmh: number, wet = 0, as = {}) {
  const v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, wet ? 'I' : 'M'), { ...PLAYER_ASSISTS, autoGear: false, ...as }), env: StepEnv = { track: t, wet, wetLine: wet, tyreWear: 0, damage: false };
  v.st.temp.fill(98); v.place(t, t.length - 250, 0, kmh / 3.6); v.st.battery = 0; return { v, c: v.st, go: (s: number, thr: number, brk: number, f = () => {}) => { for (let i = 0; i < s * 120; i++) { v.ctl.throttle = thr; v.ctl.brake = brk; f(); v.step(DT, env); } } };
}
describe.each([['dry', 0], ['rain', 0.45]] as const)('%s', (_n, wet) => {
  it('under braking the gears come down one by one, without a key', () => {
    const { c, go, v } = car(310, wet), seen = [c.gear]; expect(c.gear).toBe(8);
    go(8, 0, 1, () => { if (c.u < 70 / 3.6) v.ctl.brake = 0; if (c.gear !== seen.at(-1)) seen.push(c.gear); }); expect(seen).toEqual([8, 7, 6, 5, 4, 3, 2, 1].slice(0, seen.length)); expect(c.gear).toBeLessThanOrEqual(2);
  });
  it('changing down first puts more into the battery', () => {
    const stop = (own: boolean) => { const { c, v, go } = car(310, wet); while (c.u > 90 / 3.6) go(DT, 0, 1, () => { if (own && c.gear > 1 && v.gearRatio(c.gear - 1) < 1.02) v.ctl.shift = -1; }); return c.battery; };
    expect(stop(true)).toBeGreaterThan(stop(false) * 1.08);
  });
});
it('never up by itself, and an early change up is not undone', () => {
  const a = car(150); const g = a.c.gear; a.go(4, 1, 0); expect(a.c.gear).toBe(g);
  const b = car(120); b.v.ctl.shift = 1; b.go(0.2, 0.6, 0); b.v.ctl.shift = 1; const was = b.c.gear; b.go(0.2, 0.6, 0); expect(b.c.gear).toBe(was + 1); b.go(1.5, 0.6, 0); expect(b.c.gear).toBe(was + 1);
});
it('the lessons about gears leave every change to the pupil', () => {
  for (const id of ['up', 'down']) expect(LESSONS.find((l) => l.id === id)!.assists.autoDown).toBe(false);
  const { c, go } = car(310, 0, LESSONS.find((l) => l.id === 'down')!.assists); go(2.5, 0, 1); expect(c.u).toBeLessThan(40); expect(c.gear).toBe(8);
});
it.each(CIRCUITS.map((c) => c.id))('%s: only ever changing up is good enough, doing both is no slower', (id) => {
  const tr = trackOf(id), auto = gearLap(tr, 'auto').lap, up = gearLap(tr, 'uponly').lap, good = gearLap(tr, 'good').lap; expect(up).toBeLessThan(auto + 0.4); expect(good).toBeLessThan(up + 0.05);
});
