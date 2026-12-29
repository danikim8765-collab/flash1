/** The rescue key (R): the car stands still on the road afterwards, and nobody drives into it before it is up to speed. */
import { describe, expect, it } from 'vitest';
import type { Controls, RaceConfig } from '../src/core/types';
import { Rewind } from '../src/sim/rewind';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('hanbit'));
const ctl: Controls = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 };
const race = (o: Partial<RaceConfig> = {}, assists = {}) => {
  const me = defaultPlayer(), s = new RaceSession(track, makeRaceConfig({ circuitId: 'hanbit', laps: 3, weather: 'dry', cars: 2, grid: 2, seed: 7, players: [{ ...me, assists: { ...me.assists, ...assists } }], ...o }));
  s.beginStart(); while (s.phase !== 'race') s.update(1 / 60); return s;
};
const run = (s: RaceSession, sec: number, c: Partial<Controls> = {}, each?: () => void) => { for (let t = 0; t < sec - 1e-6; t += 1 / 60) { s.setControls(0, { ...ctl, ...c }); s.update(1 / 60); each?.(); } };
/** a car in the grass, facing the wrong way */
const strand = (s: RaceSession, at = 1500) => { const v = s.playerCar(0)!, keep = v.st.dist; run(s, 6); v.place(track, at, track.hw[track.idx(at)] + 3, 8); v.st.yaw += 2; v.st.dist = keep; run(s, 0.1); return v; };

describe('back on the road', { timeout: 60000 }, () => {
  it('starts from a complete standstill and stays there until there is some gas', () => {
    const s = race({}, { autoGas: false }), v = strand(s), c = v.st, dist = c.dist, lap = c.lap; let told = 0; s.events.on('rescue', (e) => { if (e.car === c.id) told++; });
    s.resetCar(c.id); expect(told).toBe(1);
    expect(c.speed).toBe(0); expect(c.u).toBe(0); expect(c.v).toBe(0); expect(Math.abs(c.r)).toBe(0); expect(c.dist).toBe(dist); expect(c.lap).toBe(lap); expect(Math.abs(c.d)).toBeLessThan(track.hw[c.ti]); expect(Math.abs(c.relYaw)).toBeLessThan(0.01);
    run(s, 1); expect(c.speed).toBeLessThan(0.3);
    run(s, 3, { throttle: 1 }); expect(c.speed).toBeGreaterThan(18);
  });
  it('with the gas on automatic the car sets off by itself, from zero', () => {
    const s = race({}, { autoGas: true }), v = strand(s); s.resetCar(v.st.id); expect(v.st.speed).toBe(0); run(s, 0.2); expect(v.st.speed).toBeLessThan(5); run(s, 3); expect(v.st.speed).toBeGreaterThan(18);
  });
  it('whoever comes from behind passes through a car that waits for its gas, and through one that is just setting off', () => {
    for (const wait of [0, 1.5, 4]) {
      const s = race({}, { autoGas: false }), v = strand(s), me = v.st, o = s.vehicles.find((q) => q !== v)!; let hits = 0; s.events.on('collision', () => hits++); s.drivers[o.st.id] = null;
      s.resetCar(me.id); if (wait) run(s, wait);
      // somebody arrives flat out on the same piece of road, one second after the player has found the gas
      const at = me.s; o.place(track, at - 75, me.d, 70); o.ctl.throttle = 1; o.ctl.steer = 0; run(s, 1.4, { throttle: 1 });
      expect(hits, `gas after ${wait} s`).toBe(0);
    }
  });
  it('is solid again: 2.5 s after it rolls, and in the end also when it never does', () => {
    const s = race({}, { autoGas: false }), v = strand(s); s.resetCar(v.st.id); let t = 0, rolling = -1; run(s, 7, { throttle: 1 }, () => { t += 1 / 60; if (rolling < 0 && v.st.speed >= 12) rolling = t; if (rolling >= 0 && t < rolling + 2.4) expect(v.ghost).toBeGreaterThan(0); if (rolling >= 0 && t > rolling + 2.6) expect(v.ghost).toBeLessThanOrEqual(0); }); expect(rolling).toBeGreaterThan(0.5); expect(rolling).toBeLessThan(2.5);
    const q = race({}, { autoGas: false }), w = strand(q); q.resetCar(w.st.id); run(q, 11); expect(w.ghost).toBeLessThanOrEqual(0);
  });
  it('rewinding in free practice still hands the car back at speed', () => {
    const s = new RaceSession(track, makeRaceConfig({ mode: 'practice', circuitId: 'hanbit', laps: 999, weather: 'dry', cars: 1, grid: 1, seed: 3, tyreWear: 0, damage: false, players: [defaultPlayer()] })); s.beginStart(); const r = new Rewind(s);
    run(s, 12); expect(r.back()).toBe(true); expect(s.playerCar(0)!.st.speed).toBeGreaterThanOrEqual(18);
  });
});
