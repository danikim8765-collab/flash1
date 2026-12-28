/** The battery key held down on an empty battery: it goes out once, cleanly, for whoever drives and with whatever they drive. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Input } from '../src/input/input';
import { pedalToward, steerToward } from '../src/sim/follow';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { capture, restore } from '../src/sim/snapshot';
import { CAR } from '../src/sim/spec';
import { BATTERY, type Vehicle } from '../src/sim/vehicle';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('monza')), DT = 1 / 120;
/** the start of the longest straight */
const FROM = [...track.drs].sort((a, b) => ((b.s1 - b.s0 + track.length) % track.length) - ((a.s1 - a.s0 + track.length) % track.length))[0].s0;
function session(mode: 'practice' | 'gp' | 'duel' = 'practice'): RaceSession {
  const duel = mode === 'duel', s = new RaceSession(track, makeRaceConfig({ mode, circuitId: 'monza', cars: duel ? 2 : 1, laps: 5, weather: 'dry', players: duel ? [defaultPlayer(0), defaultPlayer(1)] : [defaultPlayer()] }));
  s.beginStart(); for (let i = 0; i < 120 * 20 && s.phase !== 'race'; i++) s.step(DT); expect(s.phase).toBe('race');
  s.cars.forEach((c, i) => { s.setCar(c.id, FROM, track.line[track.idx(FROM)] + i * 3, 55, FROM); s.playerCar(c.player)!.assists.autoGas = false; }); return s;
}
type Hands = { boost: boolean; throttle?: number; brake?: number };
const hold = (s: RaceSession, slot: number, h: Hands, lane = 0) => s.setControls(slot, { steer: steerToward(s.playerCar(slot)!, track, (i) => track.line[i] + lane, 0), throttle: h.throttle ?? 1, brake: h.brake ?? 0, boost: h.boost, drs: false, shift: 0 });
/** drives on and notes every time the battery comes on or goes out: its charge at that moment, negative = out */
function drive(s: RaceSession, seconds: number, h: Hands): number[] {
  const c = s.playerCar(0)!.st, log: number[] = []; for (let i = 0; i < seconds * 120; i++) { const was = c.boosting; hold(s, 0, h); s.step(DT); if (c.boosting !== was) log.push(c.boosting ? c.battery : -c.battery); } return log;
}
/** on the straight with a held key and a battery that has just run dry */
const dry = (mode?: 'gp') => { const s = session(mode), c = s.playerCar(0)!.st; c.battery = 0.02; expect(drive(s, 1.5, { boost: true })).toHaveLength(2); expect(c.boosting).toBe(false); return { s, c }; };

describe('an empty battery', () => {
  it('goes out once and stays out while the key is held, although a little keeps coming in', () => {
    const { s, c } = dry(), was = c.battery; expect(drive(s, 4, { boost: true })).toEqual([]); expect(c.battery).toBeGreaterThan(was + 0.005); expect(c.battery).toBeGreaterThan(BATTERY.empty * 2); expect(c.battery).toBeLessThan(BATTERY.again);
  });
  it('gives what there is to a key that has been up in between, and goes out once more', () => {
    const { s } = dry(); drive(s, 2, { boost: true }); expect(drive(s, 0.1, { boost: false })).toEqual([]);
    const log = drive(s, 2, { boost: true }); expect(log).toHaveLength(2); expect(log[0]).toBeGreaterThan(0); expect(log[1]).toBeLessThan(0);
  });
  it('does nothing at all for a new press while there is nothing in it', () => {
    const { s, c } = dry(); c.battery = 0; drive(s, 0.05, { boost: false }); expect(c.battery).toBeLessThan(BATTERY.empty); expect(drive(s, 3, { boost: true })).toEqual([]);
  });
  it('comes back by itself under a held key once the brakes have put a good second into it', () => {
    const { s, c } = dry(); let braked = 0;
    while (c.battery < BATTERY.again) { if (c.u < 40) s.setCar(c.id, FROM, track.line[track.idx(FROM)], 80, FROM), c.battery = 0.03; expect(drive(s, DT, { boost: true, throttle: 0, brake: 1 })).toEqual([]); if (++braked > 1200) throw new Error('never full'); }
    const log = drive(s, 0.4, { boost: true }); expect(log).toHaveLength(1); expect(log[0]).toBeGreaterThan(BATTERY.again - 0.002);
    let on = 0.4; while (c.boosting && on < 5) { drive(s, DT, { boost: true }); on += DT; } expect(on).toBeGreaterThan(1); expect(on).toBeLessThan(2);
  });
  it('is still out when a race that was left goes on', () => {
    const { s, c } = dry('gp'), b = session('gp'); restore(b, JSON.parse(JSON.stringify(capture(s)))); expect(b.playerCar(0)!.st.battery).toBe(c.battery);
    expect(drive(b, 3, { boost: true })).toEqual([]); drive(s, 3, { boost: true }); expect(b.playerCar(0)!.st.battery).toBe(c.battery);
  });
});

it('a battery with charge in it pushes and fills as it always did', () => {
  const s = session(), c = s.playerCar(0)!.st; drive(s, 0.3, { boost: false }); c.battery = 0.5; drive(s, 1, { boost: true }); expect(0.5 - c.battery).toBeCloseTo(CAR.boostPower / CAR.boostEnergy, 4);
  const was = c.battery; drive(s, 1, { boost: false }); expect(c.battery - was).toBeCloseTo(9e3 / CAR.boostEnergy, 5);
  // the gas lifted for a moment in between is no reason to wait: only running dry is
  c.battery = 0.03; expect(drive(s, 0.2, { boost: true })).toHaveLength(1); expect(drive(s, 0.3, { boost: true, throttle: 0 })).toHaveLength(1); expect(drive(s, 0.2, { boost: true })).toHaveLength(1);
});

describe('two players, one on the keyboard and one with a gamepad', () => {
  let input: Input; const page = new EventTarget(), pad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  const key = (type: 'keydown' | 'keyup', code: string) => page.dispatchEvent(Object.assign(new Event(type), { code, key: '', repeat: false, shiftKey: false, metaKey: false }));
  beforeAll(async () => {
    const g = globalThis as Record<string, unknown>; g.window = Object.assign(page, { innerWidth: 1280 }); g.document = Object.assign(new EventTarget(), { pointerLockElement: null, documentElement: { classList: { toggle() {} } }, body: {} });
    Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [pad] }, configurable: true });
    const { Input } = await import('../src/input/input'); input = new Input(); input.duel = true; input.driving = true;
  });
  it('hold their keys for two minutes: nobody\'s battery ever flickers, and neither waits for the other', () => {
    const s = session('duel'), cars = [0, 1].map((i) => s.playerCar(i)!) as Vehicle[], empty = [false, false], outs = [0, 0], ons = [0, 0], early: string[] = [], up = [false, false];
    const press = (slot: number, down: boolean) => { if (slot) pad.buttons[0] = { pressed: down, value: +down }; else key(down ? 'keydown' : 'keyup', 'ShiftLeft'); up[slot] = !down; };
    press(0, true); press(1, true); cars[0].st.battery = 0.05; cars[1].st.battery = 0.2;
    for (let f = 0; f < 60 * 120; f++) {
      // the second one lets go for a moment every seven seconds
      if (f % 420 === 400) press(1, false); if (f % 420 === 410) press(1, true);
      const ctl = input.poll(1 / 60, [cars[0].st.speed, cars[1].st.speed]); expect(ctl.map((c) => c.boost)).toEqual([!up[0], !up[1]]);
      cars.forEach((v, i) => { const ped = pedalToward(v, track.vRef[track.idx(v.st.s + v.st.u * 0.08)] * 0.9); hold(s, i, { boost: ctl[i].boost, throttle: Math.max(0, ped), brake: Math.max(0, -ped) }, i ? 1.5 : -1.5); if (up[i]) empty[i] = false; });
      for (let k = 0; k < 2; k++) {
        const was = cars.map((v) => v.st.boosting); s.step(DT);
        cars.forEach(({ st: c }, i) => {
          if (was[i] && !c.boosting && c.battery < BATTERY.empty) { empty[i] = true; outs[i]++; }
          if (!was[i] && c.boosting) { if (empty[i] && c.battery < BATTERY.again - 0.001) early.push(`P${i + 1} ${(f / 60).toFixed(2)}s ${c.battery.toFixed(4)}`); if (empty[i]) ons[i]++; empty[i] = false; }
        });
      }
    }
    expect(early).toEqual([]);
    // both have run dry several times and have come back, just not a dozen times a second
    for (const i of [0, 1]) { expect(outs[i]).toBeGreaterThanOrEqual(3); expect(outs[i]).toBeLessThan(25); } expect(ons[0]).toBeGreaterThanOrEqual(2);
  }, 30000);
});
