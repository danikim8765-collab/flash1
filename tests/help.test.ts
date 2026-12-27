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
  const W = 1280, STOP = W * 0.26, hold = (w: MouseWheel, t = 0.6, u = 30, quick = 1) => { for (let i = 0; i < t * 60; i++) w.update(1 / 60, u, quick); return w.value; };
  const turn = (dx: number, quick = 1) => { const w = new MouseWheel(); w.move(dx, W); return hold(w, 0.6, 30, quick); };
  it('turns the way the hand goes, and every pixel is the same bit of wheel', () => {
    expect(turn(0)).toBeCloseTo(0, 9); expect(turn(STOP)).toBeCloseTo(-1, 6); expect(turn(-STOP)).toBeCloseTo(1, 6);
    for (const part of [0.06, 0.1, 0.25, 0.5, 0.75, 0.9]) { expect(turn(-STOP * part)).toBeCloseTo(part, 5); expect(turn(STOP * part)).toBeCloseTo(-part, 5); }
    expect(turn(-STOP * 0.25, 2)).toBeCloseTo(0.5, 5);
  });
  it('has an end stop: however far the hand pushed on, it comes back with the first movement', () => {
    const w = new MouseWheel(); for (let i = 0; i < 40; i++) { w.move(90, W); w.update(1 / 60, 30); } expect(hold(w)).toBe(-1);
    w.move(-STOP / 2, W); expect(hold(w)).toBeCloseTo(-0.5, 5); w.move(-STOP / 2, W); expect(hold(w)).toBeCloseTo(0, 5);
  });
  it('is straight again after half an hour of pushing past both stops', () => {
    const w = new MouseWheel(); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 400; k++) { w.move((rnd() - 0.45) * 2400, W); hold(w, 0.3); expect(Math.abs(w.value)).toBeLessThanOrEqual(1); }
    // from wherever it is, one stop's worth of hand is always enough to be straight
    const at = w.value; w.move(at * STOP, W); expect(hold(w)).toBeCloseTo(0, 5);
  });
  it('settles when it is let go almost straight, and stays put in a corner', () => {
    const a = new MouseWheel(); a.move(8, W); expect(hold(a, 1.2)).toBeCloseTo(0, 6);
    const b = new MouseWheel(); b.move(60, W); const v = hold(b, 0.6); expect(hold(b, 6)).toBeCloseTo(v, 6); expect(v).toBeLessThan(-0.15);
  });
  it('never jumps', () => { const w = new MouseWheel(); w.move(W, W); let was = 0; for (let i = 0; i < 60; i++) { w.update(1 / 60, 80); expect(Math.abs(w.value - was)).toBeLessThan(0.13); was = w.value; } expect(w.value).toBe(-1); });
  it('is at least as easy for a beginner as the arrow keys', () => {
    const m = drive('marea', 'first', PRESET[1].a, 1, 1, -1, 1), k = drive('marea', 'first', PRESET[1].a, 1, 1, -1); expect(m.offP).toBeLessThan(k.offP + 3); expect(m.spins).toBe(0); expect(m.lap).toBeLessThan(k.lap + 5);
  });
});
