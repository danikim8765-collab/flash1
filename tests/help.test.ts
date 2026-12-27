/** The help that makes the first hour playable: gas on automatic, a safety net under the brake, a field that waits. */
import { describe, expect, it } from 'vitest';
import { emptyControls, type Assists, type PlayerConfig, type RaceConfig } from '../src/core/types';
import { AI_ASSISTS } from '../src/sim/vehicle';
import { LEVELS } from '../src/sim/ai/style';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { PRESET, presetOf } from '../src/ui/settings';
import { DEFAULT_SETTINGS } from '../src/game/store';
import { drive } from '../tools/novice';
import { MouseWheel } from '../src/input/mouse';
import { trackOf } from '../tools/ai-recorder';

const dt = 1 / 120, me = (a: Partial<Assists> = {}): PlayerConfig => ({ ...defaultPlayer(0), assists: { ...PRESET[1].a, ...a } });
const session = (p: PlayerConfig, o: Partial<RaceConfig> = {}) => { const s = new RaceSession(trackOf('hanbit'), makeRaceConfig({ mode: 'gp', circuitId: 'hanbit', laps: 3, difficulty: 1, weather: 'dry', cars: 4, grid: 4, seed: 7, players: [p], ...o })); s.beginStart(); return s; };
/** until `t` seconds after the lights, with the pedals held as asked */
const run = (s: RaceSession, t: number, gas: (time: number) => number, brake: (time: number) => number = () => 0) => {
  const o = emptyControls(); let i = 0;
  while ((s.phase !== 'race' || s.time < t) && i++ < 120 * 60) { const now = s.phase === 'race' ? s.time : -1; o.throttle = gas(now); o.brake = brake(now); s.setControls(0, o); s.step(dt); }
};

describe('gas on automatic', () => {
  it('is what everybody starts with, and never what the computer drives with', () => {
    expect(DEFAULT_SETTINGS.assists.autoGas).toBe(true); expect(DEFAULT_SETTINGS.assists.autoBrake).toBe(false); expect(presetOf(DEFAULT_SETTINGS.assists)).toBe(1);
    expect(AI_ASSISTS.autoGas).toBe(false); expect(AI_ASSISTS.guide).toBe(0);
  });
  it('leaves the grid without a key, and not before the lights are out', () => {
    const s = session(me()); let early = 0; const o = emptyControls();
    while (s.phase !== 'race') { s.setControls(0, o); s.step(dt); early = Math.max(early, s.playerCar(0)!.st.speed); }
    expect(early).toBe(0); run(s, 4, () => 0); expect(s.playerCar(0)!.st.u).toBeGreaterThan(30);
  });
  it('rewards a well-timed press and forgives a key held on the grid', () => {
    const away = (gas: (t: number) => number) => { const s = session(me()); let said = ''; s.events.on('launch', (e) => { if (e.car === s.playerCar(0)!.st.id) said = e.quality; }); run(s, 3, gas); return { d: s.playerCar(0)!.st.u, said }; };
    const none = away(() => 0), timed = away((t) => (t > 0.2 ? 1 : 0)), held = away(() => 1);
    expect(none.said).toBe(''); expect(held.said).toBe(''); expect(timed.said).toBe('perfect');
    expect(timed.d).toBeGreaterThan(none.d + 0.5); expect(held.d).toBeCloseTo(none.d, 1);
  });
  it('lets go of the gas the moment the player brakes, and the car can still be stopped', () => {
    const s = session(me()); run(s, 4, () => 0); const c = s.playerCar(0)!, u = c.st.u;
    run(s, 4.5, () => 0, () => 1); expect(c.ctl.throttle).toBe(0); expect(c.st.u).toBeLessThan(u - 10);
  });
  it('stays out of it for a player who wants the pedals', () => {
    const s = session(me({ autoGas: false, guide: 0 })); run(s, 4, () => 0); expect(s.playerCar(0)!.st.speed).toBe(0);
  });
  it('works with gears changed by hand', () => {
    const s = session(me({ autoGear: false })), o = emptyControls(), v = s.playerCar(0)!; let top = 0;
    while (s.phase !== 'race' || s.time < 5) { o.shift = s.phase === 'race' && v.gearRatio(v.st.gear) > 0.96 && v.st.shiftT > 0.1 ? 1 : 0; s.setControls(0, o); s.step(dt); top = Math.max(top, v.st.gear); }
    expect(top).toBeGreaterThan(3); expect(v.st.u).toBeGreaterThan(35);
  });
});

describe('somebody who has never played', () => {
  it('stays on the road when only steering', () => { const r = drive('marea', 'first', PRESET[0].a, 1, 1, -1); expect(r.offP).toBeLessThan(3); expect(r.stop).toBe(0); expect(r.spins).toBe(0); });
  it('gets round braking for themselves, far better than with both pedals', () => {
    const now = drive('marea', 'first', PRESET[1].a, 1, 1, -1), was = drive('marea', 'first', { ...PRESET[1].a, autoGas: false, guide: 0 }, 1, 1, -1);
    expect(now.offP).toBeLessThan(18); expect(now.stop).toBeLessThan(1); expect(now.lap).toBeLessThan(was.lap - 15); expect(now.offP).toBeLessThan(was.offP * 0.6);
  });
  it('is not left alone on the easiest level, while the other levels wait for nobody', () => {
    expect([1, 2, 3].map((d) => LEVELS[d as 1].wait)).toEqual([0, 0, 0]);
    expect(drive('marea', 'first', PRESET[0].a, 2, 1, 0).gap).toBeLessThan(20);
  }, 40000);
});

describe('steering with the mouse', () => {
  const W = 1280, turn = (w: MouseWheel, x: number, u = 30, t = 0.6, quick = 1) => { w.move(x, W); for (let i = 0; i < t * 60; i++) w.update(1 / 60, u, quick); return w.value; };
  const ready = () => { const w = new MouseWheel(); w.move(W / 2, W); return w; };
  it('turns the way the hand goes, straight in the middle, full lock well inside the window', () => {
    const w = ready(); expect(turn(w, W / 2)).toBeCloseTo(0, 5); expect(turn(w, W / 2 + 120)).toBeLessThan(-0.1); expect(turn(w, W / 2 - 120)).toBeGreaterThan(0.1);
    expect(turn(w, W / 2 + 340)).toBe(-1); expect(turn(w, W / 2)).toBeCloseTo(0, 5); expect(turn(w, W / 2 + 6)).toBeCloseTo(0, 5);
  });
  it('is fine near the middle and quick at the end, and never jumps', () => {
    const w = ready(), a = Math.abs(turn(w, W / 2 + 80)), b = Math.abs(turn(w, W / 2 + 160)); expect(b).toBeGreaterThan(a * 2.2);
    const q = ready(); q.move(W, W); let was = 0; for (let i = 0; i < 60; i++) { q.update(1 / 60, 80); expect(Math.abs(q.value - was)).toBeLessThan(0.13); was = q.value; } expect(q.value).toBe(-1);
  });
  it('starts straight wherever the cursor was left, and finds the middle of the window again', () => {
    const w = new MouseWheel(); w.move(200, W); w.center(); expect(turn(w, 200)).toBeCloseTo(0, 5);
    expect(turn(w, 100)).toBeGreaterThan(0.15); // the hand goes left, so does the car, although the cursor was far left already
    for (const x of [500, 780, 400, 900, 500, 800]) turn(w, x); expect(turn(w, W / 2)).toBeCloseTo(0, 5);
  });
  it('is at least as easy for a beginner as the arrow keys', () => {
    const m = drive('marea', 'first', PRESET[1].a, 1, 1, -1, 1), k = drive('marea', 'first', PRESET[1].a, 1, 1, -1); expect(m.offP).toBeLessThan(k.offP + 3); expect(m.spins).toBe(0); expect(m.lap).toBeLessThan(k.lap + 5);
  });
});
