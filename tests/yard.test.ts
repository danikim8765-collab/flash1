import { describe, expect, it } from 'vitest';
import type { Controls } from '../src/core/types';
import { Rewind } from '../src/sim/rewind';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { CIRCUITS, YARD, circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { yardCones } from '../src/track/yard';

const track = new Track(YARD), y = track.yard!;
const inside = (x: number, z: number) => { const dx = y.bx - y.ax, dz = y.bz - y.az, k = Math.min(1, Math.max(0, ((x - y.ax) * dx + (z - y.az) * dz) / (dx * dx + dz * dz))); return y.r - Math.hypot(x - y.ax - dx * k, z - y.az - dz * k); };
const go = (o: Partial<Controls>): Controls => ({ steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0, ...o }) as Controls;
function alone(assists = {}) {
  const s = new RaceSession(track, makeRaceConfig({ mode: 'practice', circuitId: 'yard', cars: 1, laps: 999, seed: 3, weather: 'dry', players: [{ ...defaultPlayer(0), assists: { ...defaultPlayer(0).assists, ...assists } }] })); s.beginStart(); return s;
}

describe('the practice ground', () => {
  it('is found by its name and offered in no list of circuits', () => {
    expect(circuitById('yard')).toBe(YARD); expect(CIRCUITS.some((c) => c.id === 'yard')).toBe(false); expect(CIRCUITS[0].easy).toBe(true);
  });
  it('is one open space: from any place in it a car sees nothing but the barrier far away', () => {
    for (let i = 0; i < 40; i++) { const a = i * 2.4, r = (i / 40) * (y.r - 30), x = (y.ax + y.bx) / 2 + Math.sin(a) * r, z = (y.az + y.bz) / 2 + Math.cos(a) * r, k = inside(x, z); for (let j = 0; j < 8; j++) expect(track.room(x, z, Math.sin(j), Math.cos(j))).toBeGreaterThan(k - 0.5); }
    // every cone stands where somebody can reach it
    for (const c of yardCones(track)) expect(inside(c.x, c.z)).toBeGreaterThan(8);
  });
  it('lets a car cross the middle without a jump in where it is or a moment off the track', () => {
    const s = alone(), v = s.playerCar(0)!; const mx = (y.ax + y.bx) / 2, mz = (y.az + y.bz) / 2; v.pose(track, mx - 60, mz - 90, Math.atan2(60, 90), 30); let x = v.st.x, z = v.st.z;
    for (let i = 0; i < 120 * 6; i++) { s.setControls(0, go({ throttle: 0.4 })); s.step(1 / 120); expect(Math.hypot(v.st.x - x, v.st.z - z)).toBeLessThan(1); expect(v.st.offTrack).toBeFalsy(); x = v.st.x; z = v.st.z; }
    expect(v.st.u).toBeGreaterThan(20);
  });
  it('turns a beginner away from the barrier, who only holds the throttle', () => {
    const s = alone({ guide: 1, autoGas: true, autoBrake: true }), v = s.playerCar(0)!;
    for (let i = 0; i < 120 * 45; i++) { s.setControls(0, go({ throttle: 1 })); s.step(1 / 120); }
    expect(inside(v.st.x, v.st.z)).toBeGreaterThan(0); expect(v.st.wingDamage).toBeLessThan(0.2);
  });
  it('goes back a few seconds on demand, to a calm moment', () => {
    const s = alone(), v = s.playerCar(0)!, r = new Rewind(s); for (let i = 0; i < 120 * 8; i++) { s.setControls(0, go({ throttle: 0.6 })); s.step(1 / 120); } const x = v.st.x, z = v.st.z;
    expect(r.back()).toBe(true); expect(Math.hypot(v.st.x - x, v.st.z - z)).toBeGreaterThan(10); expect(Math.abs(v.st.v)).toBeLessThan(1.3); expect(inside(v.st.x, v.st.z)).toBeGreaterThan(5);
  });
});
