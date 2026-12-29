/** The flying start of time attack and free practice: on every circuit, in the dry and in the rain, nobody has to touch the wheel before the line. */
import { describe, expect, it } from 'vitest';
import { flyingStart } from '../src/sim/flying';
import { pedalToward, steerToward } from '../src/sim/follow';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { CIRCUITS } from '../src/track/circuits';
import { PRESET } from '../src/ui/settings';
import { trackOf } from '../tools/ai-recorder';

const DT = 1 / 120;
const session = (id: string, mode: 'timetrial' | 'practice', weather: 'dry' | 'rain', preset = 1) => new RaceSession(trackOf(id), makeRaceConfig({ mode, circuitId: id, cars: 1, grid: 1, laps: 99, weather, seed: 7, tyreWear: 0, damage: false, players: [{ ...defaultPlayer(), compound: weather === 'rain' ? 'I' : 'S', assists: { ...PRESET[preset].a } }] }));

describe.each(CIRCUITS.map((c) => c.id))('%s', (id) => {
  it.each([['timetrial', 'dry'], ['timetrial', 'rain'], ['practice', 'dry'], ['practice', 'rain']] as const)('%s, %s: hands off, over the line and no wall', (mode, weather) => {
    for (const preset of [0, 1, 2, 3]) for (const gas of [0, 1]) {
      const s = session(id, mode, weather, preset), c = s.playerCar(0)!.st; let walls = 0, off = 0, soon = 0; s.events.on('wall', () => walls++); s.beginStart();
      // nothing pressed at all is only good for whoever has the gas on automatic; the others roll out
      while (c.dist < 30 && s.time < 14) { s.setControls(0, { steer: 0, throttle: gas, brake: 0, boost: false, drs: false, shift: 0 }); s.step(DT); if (c.offTrack) off++; if (s.time < 0.05) soon = Math.max(soon, c.brake); }
      expect([walls, off]).toEqual([0, 0]); expect(c.dist).toBeGreaterThanOrEqual(30); expect(soon).toBeLessThan(0.25);
    }
  });
  it('comes over the line as fast as the next lap does', () => {
    const s = session(id, 'timetrial', 'dry'), v = s.playerCar(0)!, c = v.st, t = s.track, at: number[] = []; v.assists = { ...v.assists, autoGas: false, guide: 0 }; let lap = -1; s.beginStart();
    for (let i = 0; i < 120 * 160 && c.lap < 1; i++) {
      const p = pedalToward(v, t.vRef[t.idx(c.s + c.u * 0.07)] * (c.lap < 0 ? 1.1 : 0.94 + 0.16 * +(c.s > t.length - 700 && t.vRef[c.ti] > 66)));
      s.setControls(0, { steer: steerToward(v, t, (k) => t.line[k], 0), throttle: Math.max(0, p), brake: Math.max(0, -p), boost: false, drs: true, shift: 0 }); s.step(DT); if (c.lap !== lap) { lap = c.lap; at.push(c.u * 3.6); }
    }
    expect(at).toHaveLength(2); expect(Math.abs(at[0] - at[1])).toBeLessThan(12);
  });
  // circuits to come: the line somewhere else on the same roads, in the middle of the corners too
  it('finds a place wherever the line may be', () => {
    const t = trackOf(id);
    for (let line = 0; line < t.length; line += t.length / 40) { const f = flyingStart(t, 1, line); expect(f.free / f.speed, `line at ${line.toFixed(0)}`).toBeGreaterThan(2); expect(Math.abs(f.d)).toBeLessThan(t.hw[t.idx(f.s)]); }
  });
});
