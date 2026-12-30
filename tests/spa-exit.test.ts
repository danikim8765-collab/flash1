import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import type { WeatherMode } from '../src/core/types';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { circuitById, CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('spa'), true), X = track.survey!.exit.x, Z = track.survey!.exit.z;
const race = (cars: number, weather: WeatherMode) => {
  const s = new RaceSession(track, makeRaceConfig({ circuitId: 'spa', laps: 3, weather, difficulty: 1, seed: 3, cars, players: [], ...tyresFor(3, track) }));
  s.beginStart(); return s;
};
/** how far a car moved further than its speed carried it */
const extra = (x: number, z: number, x1: number, z1: number, v: number) => Math.hypot(x1 - x, z1 - z) - v / 120;

describe('the pit exit of Valfagne', () => {
  it('clears the wet pit road when all 20 cars switch to mediums on lap two of five', () => {
    const s = new RaceSession(track, makeRaceConfig({
      circuitId: 'spa', laps: 5, weather: 'rain', difficulty: 1, seed: 1, cars: 20, players: [], ...tyresFor(5, track),
    }));
    const asked = new Set<number>(), out = new Set<number>(), contacts = new Set<number>();
    s.events.on('wall', ({ car }) => {
      const p = s.cars[car].pit.phase;
      if (p !== 'none' && p !== 'requested' && !out.has(car)) contacts.add(car);
    });
    s.events.on('pitExit', ({ car }) => out.add(car));
    s.beginStart();
    for (let k = 0; k < 420 * 120 && out.size < 20; k++) {
      for (const c of s.cars) {
        if (asked.has(c.id) || c.lap !== 1 || c.s <= track.length * .5 || c.pit.phase !== 'none') continue;
        asked.add(c.id);
        s.requestPit(c.id, true, 'M');
      }
      s.step(1 / 120);
    }
    expect(asked.size).toBe(20);
    expect(out.size).toBe(20);
    expect(contacts.size).toBe(0);
  }, 180000);

  for (const weather of ['dry', 'rain'] as const) it(`takes all 20 cars back to the track without a jump (${weather})`, () => {
    const s = race(20, weather), last = s.cars.map((c) => [c.x, c.z, c.speed, c.s]), out = new Set<number>(), asked = new Set<number>(); let worst = 0, back = 0, where = 0;
    const contacts = new Set<number>();
    s.events.on('wall', ({ car }) => {
      if (s.cars[car].pit.phase === 'exit') contacts.add(car);
    });
    s.events.on('pitExit', ({ car }) => out.add(car));
    for (let k = 0; k < 330 * 120 && out.size < 20; k++) {
      for (const c of s.cars) if (c.lap === 0 && c.s > 3000 && !asked.has(c.id)) { asked.add(c.id); s.requestPit(c.id, true, weather === 'dry' ? 'M' : 'I'); }
      s.step(1 / 120);
      s.cars.forEach((c, i) => {
        const l = last[i], e = extra(l[0], l[1], c.x, c.z, Math.max(l[2], c.speed)); if (c.pit.phase === 'exit' && c.s > 150 && c.s < 560) { if (e > worst) { worst = e; where = c.s; } if (l[3] < 560) back = Math.max(back, l[3] - c.s, c.s - l[3] - 4); }
        last[i] = [c.x, c.z, c.speed, c.s];
      });
    }
    expect(contacts.size).toBe(0);
    expect(out.size).toBe(20); expect(worst, `sideways at ${Math.round(where)} m`).toBeLessThan(0.1);
    // its place along the lap runs on evenly as well
    expect(back).toBeLessThan(0.5);
  }, 60000);

  it('holds a car that drives into its rails from either side, at any speed and angle', () => {
    const E = track.exit; expect(E).toBeTruthy(); if (!E) return;
    const s = race(1, 'dry'), v = s.vehicles[0], c = v.st, r = new Rng(5), edge = track.wallR;
    const across = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(X.length - 1, i + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]); return [(Z[b] - Z[a]) / l, -(X[b] - X[a]) / l]; };
    const beside = (q: number, d: number) => { const i = track.idx(q); return [track.x[i] - track.lx[i] * d, track.z[i] - track.lz[i] * d]; }, rails: number[][] = [];
    const line = (a: number, b: number, step: number, f: (q: number) => number[]) => { for (let q = a; q + step <= b; q += step) rails.push([...f(q), ...f(q + step)]); };
    line(24, 51, 1, (i) => { const [x, z] = across(i); return [X[i] + x * 4.7, Z[i] + z * 4.7]; }); line(24, 52, 1, (i) => { const [x, z] = across(i); return [X[i] - x * 4.7, Z[i] - z * 4.7]; });
    line(E.gate1 + 1, 550, 2, (q) => beside(q, track.exitRail(q))); line(E.wall0, E.wall1, 2, (q) => beside(q, edge[track.idx(q)])); line(152, 230, 2, (q) => beside(q, edge[track.idx(q)]));
    const turn = (a: number, b: number, p: number, q: number, u: number, w: number) => Math.sign((p - a) * (w - b) - (q - b) * (u - a)), through = (a: number, b: number, x: number, z: number) => rails.some(([p, q, u, w]) => turn(a, b, x, z, p, q) !== turn(a, b, x, z, u, w) && turn(p, q, u, w, a, b) !== turn(p, q, u, w, x, z));
    for (let k = 0; k < 600; k++) s.step(1 / 120);
    for (let n = 0; n < 260; n++) {
      let x: number, z: number, yaw: number, i: number; const lane = n % 5 < 3;
      if (lane) { const q = r.int(26, 164), [a, b] = across(q), o = r.range(-1.5, 1.1); x = X[q] + a * o; z = Z[q] + b * o; yaw = Math.atan2(X[q + 1] - X[q], Z[q + 1] - Z[q]); i = track.idx(q < 45 ? 104 + q * 2 : 306 + (q - 52) * 2); }
      else { i = track.idx(r.range(330, 545)); const d = r.range(-track.hw[i], 2); x = track.x[i] + track.lx[i] * d; z = track.z[i] + track.lz[i] * d; yaw = Math.atan2(track.tx[i], track.tz[i]); }
      yaw += n % 3 ? r.range(-0.9, 0.9) : r.range(-3.1, 3.1); v.place(track, i * track.ds, 0, r.range(3, n % 4 ? 32 : 80), yaw); c.x = x; c.z = z; c.ti = i; v.locate(track); c.pit.phase = 'none';
      const gas = r.next(), steer = r.range(-1, 1); for (let k = 0; k < 10; k++) v.step(1 / 120, s.env);
      for (let k = 0; k < 220; k++) {
        const a = c.x, b = c.z, u = c.speed, at = `run ${n}, ${lane ? 'from the lane' : 'from the road'} at ${Math.round(c.s)} m, ${Math.round(u * 3.6)} km/h`; v.ctl.throttle = gas; v.ctl.brake = 0; v.ctl.steer = steer; v.step(1 / 120, s.env);
        // (the hairpin itself has nothing to do with the exit)
        if (c.s < 152 || c.s > 550 || (c.s > 205 && c.s < 300 && Math.abs(c.d) < 30)) break;
        if (through(a, b, c.x, c.z)) expect.fail('through a rail: ' + at); const e = extra(a, b, c.x, c.z, Math.max(u, c.speed)); if (e > 0.35) expect.fail(`thrown ${e.toFixed(2)} m: ` + at);
      }
    }
  }, 60000);

  it('is the only one of its kind', () => { for (const c of CIRCUITS) if (c.id !== 'spa') expect(new Track(c, true).exit, c.id).toBeNull(); }, 60000);
});
