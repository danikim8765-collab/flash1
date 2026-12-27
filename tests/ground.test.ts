/** The road remembers: what cars and weather do to it, what that costs, and that nobody slips on something that cannot be seen. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Compound, Controls, RaceConfig } from '../src/core/types';
import { Replay } from '../src/game/replay';
import { InstancePool, QUAD } from '../src/render/fx/pool';
import { CELL, GW, Ground, HALF, tyreState } from '../src/sim/ground';
import { RaceSession } from '../src/sim/session';
import { steerToward } from '../src/sim/follow';
import { defaultPlayer, wearForLaps } from '../src/sim/setup';
import { PLAYER_ASSISTS, Vehicle } from '../src/sim/vehicle';
import { circuitById } from '../src/track/circuits';
import { Surface, Track } from '../src/track/track';

const track = new Track(circuitById('marea'));
const session = (o: Partial<RaceConfig> = {}) => {
  const s = new RaceSession(track, { mode: 'practice', circuitId: 'marea', laps: 999, difficulty: 2, weather: 'dry', cars: 1, grid: 1, seed: 3, tyreWear: 0, damage: false, players: [{ ...defaultPlayer(), assists: { ...PLAYER_ASSISTS, autoBrake: false, stability: 0.2 } }], ...o } as RaceConfig);
  s.beginStart(); for (let k = 0; k < 1500 && s.phase !== 'race'; k++) s.update(1 / 60); return s;
};
/** a stretch of 200 m with grass on the left and hardly any bend */
const S = (() => { for (let i = 60; i < track.n - 120; i++) { let ok = true; for (let j = -5; j < 100 && ok; j++) ok = track.runL[i + j] === Surface.Grass && track.kerbL[i + j] < 0.05 && Math.abs(track.kappa[i + j]) < 0.004 && track.wallL[i + j] > track.hw[i + j] + 6; if (ok) return i * track.ds; } throw new Error('no grass'); })();
const D = track.hw[track.idx(S)] + 2.4, ctl: Controls = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 };
/** put the only car on the verge and keep it going like this for a while */
const over = (s: RaceSession, d: number, sec: number, set: (v: Vehicle) => void) => { const v = s.playerCar(0)!; v.place(track, S, d, 0); v.ghost = 0; v.hold = false; for (let t = 0; t < sec; t += 1 / 60) { set(v); s.setControls(0, ctl); s.update(1 / 60); } return v; };
const around = (g: Ground, a: Float32Array, d: number, len = 30) => { let m = 0; for (let x = 0; x < len; x += 1) for (let w = -1.5; w <= 1.5; w += 0.5) m = Math.max(m, a[g.cellAt(S + x, d + w)]); return m; };
const roll = (g: Ground, v: Vehicle, d: number, speed: number, how: { slip?: number; lock?: number; spin?: number }, len = 40) => {
  const c = v.st; c.speed = speed; c.surf.fill(track.surfaceAt(S, d)); c.slip.fill(how.slip ?? 0); c.lock[0] = c.lock[1] = how.lock ?? 0; c.spin = how.spin ?? 0;
  for (let x = 0; x < len; x += speed / 120) for (let j = 0; j < 4; j++) g.roll(c, j, S + x, d + (j % 2 ? -0.8 : 0.8), 0.3, 1 / 120);
};

describe('the ground', () => {
  it('leaves the clean dry line exactly as it was, wherever it runs', () => {
    const g = new Ground(track); for (let i = 0; i < track.n; i += 3) { expect(g.ahead(i, track.line[i])).toBeGreaterThan(0.99); expect(g.ahead(i, track.line[i])).toBeLessThanOrEqual(1); }
  });
  it('grass and gravel on slicks are nearly ice, worse in the wet, and a rain tyre finds more', () => {
    const g = new Ground(track), o = g.cellAt(S, D), at = (sf: Surface, c: Compound) => g.looseAt(o, sf, c, 0.56);
    expect(at(Surface.Grass, 'S')).toBeLessThan(0.45); expect(at(Surface.Gravel, 'S')).toBeLessThan(0.6);
    const dry = at(Surface.Grass, 'M'); g.wet = 0.7; expect(at(Surface.Grass, 'M')).toBeLessThan(dry * 0.45); expect(at(Surface.Grass, 'W')).toBeGreaterThan(at(Surface.Grass, 'M') * 2);
  });
  it('in the rain the rubbered line is the slippery one', () => {
    const g = new Ground(track); g.wet = g.wetLine = 0.6; let n = 0, better = 0;
    for (let i = 0; i < track.n; i += 5) { if (Math.abs(track.kappa[i]) < 0.008) continue; const out = track.line[i] - Math.sign(track.kappa[i]) * 3; if (Math.abs(out) > track.hw[i] - 1) continue; n++; if (g.hardAt(g.cellAt(i * track.ds, out), 3, 0.5) > g.hardAt(g.cellAt(i * track.ds, track.line[i]), 0, 0.5) + 0.05) better++; }
    expect(n).toBeGreaterThan(20); expect(better / n).toBeGreaterThan(0.95);
  });
  it('water stands in low places only, and tyres dry their own path first', () => {
    const g = new Ground(track); g.wet = 0.8; g.wetLine = 0.7; let pools = 0, low = 0, all = 0, hard = 0;
    for (let o = 0; o < g.basin.length; o++) { if (g.soft[o]) continue; hard++; all += g.basin[o]; if (g.poolAt(o) > 0.5) { pools++; low += g.basin[o]; } }
    expect(pools / hard).toBeGreaterThan(0.02); expect(pools / hard).toBeLessThan(0.25); expect(low / pools).toBeGreaterThan((all / hard) * 1.8);
    const v = session().playerCar(0)!; g.wet = g.wetLine = 0.4; const o = g.cellAt(S + 10, 0.8), was = g.filmAt(o, 0); for (let k = 0; k < 40; k++) roll(g, v, 0, 50, {}, 20); expect(g.filmAt(o, 0)).toBeLessThan(was * 0.75); expect(g.filmAt(g.cellAt(S + 10, 4), 0)).toBeCloseTo(was, 5);
  });
  it('slowly, fast, sliding, locked and spinning each leave something else in the grass', () => {
    const v = session().playerCar(0)!, leave = (speed: number, how: Parameters<typeof roll>[4]) => { const g = new Ground(track); roll(g, v, D, speed, how); return { down: around(g, g.crumb, D), torn: around(g, g.soil, D) }; };
    const slow = leave(5, {}), fast = leave(62, {}), slide = leave(20, { slip: 1 }), lock = leave(20, { lock: 1 }), spin = leave(3, { spin: 1 });
    expect(slow.down).toBeGreaterThan(0.6); expect(slow.torn).toBeLessThan(0.05); expect(fast.down).toBeLessThan(slow.down * 0.6); expect(fast.torn).toBeLessThan(0.1);
    expect(slide.torn).toBeGreaterThan(0.6); expect(lock.torn).toBeGreaterThan(0.4); expect(spin.torn).toBeGreaterThan(0.8);
  });
  it('pressed grass gets up again, torn ground stays open', () => {
    const g = new Ground(track), v = session().playerCar(0)!; roll(g, v, D, 5, {}); const o = around(g, g.crumb, D); for (let t = 0; t < 30; t += 0.1) g.relax(0.1); expect(o).toBeGreaterThan(0.6); expect(around(g, g.crumb, D)).toBe(0);
    roll(g, v, D, 20, { slip: 1 }); const torn = around(g, g.soil, D); for (let t = 0; t < 30; t += 0.1) g.relax(0.1); expect(around(g, g.soil, D)).toBeCloseTo(torn, 3);
  });
  it('the picture and the grip come from the same cell', () => {
    const g = new Ground(track), o = g.cellAt(S, 4); g.crumb[o] = 0.8; g.paint(0, g.n); expect(g.bytes[o * 4 + 1]).toBeGreaterThan(200); expect(g.hardAt(o, 4, 0)).toBeLessThan(0.9);
    for (let k = 0; k < g.crumb.length; k++) if (!g.soft[k] && g.bytes[k * 4 + 1] < 5 && g.bytes[k * 4 + 3] < 5 && k % GW > 0 && k % GW < GW - 1) expect(g.hardAt(k, 0, 0)).toBeGreaterThan(0.97);
  });
});

describe('the tyres', () => {
  it('come back dirty from the grass and clean themselves within a few corners', () => {
    const s = session(), v = over(s, D, 1.5, (q) => { q.st.u = 20; }), c = v.st; expect(c.dirt[0]).toBeGreaterThan(0.5); expect(tyreState(c.dirt[0], c.pick[0], 0)).toBeLessThan(0.93);
    const at = c.dirt[0]; let run = 0; v.place(track, S, 0, 30); c.dirt.fill(at); for (; run < 700; run += 0.5) { c.u = 30; s.setControls(0, { ...ctl, steer: steerToward(v, track, (i: number) => track.line[i], 0, 1) }); s.update(1 / 60); expect(Math.max(...c.surf)).toBeLessThan(Surface.Runoff); } expect(c.dirt[0]).toBeLessThan(at * 0.15); expect(around(s.ground, s.ground.soil, 0)).toBeGreaterThan(0.05);
  });
  it('a locked wheel is ground flat, rolling does nothing, new tyres are round', () => {
    const s = session(), v = s.playerCar(0)!, c = v.st; v.assists = { ...v.assists, abs: false }; v.place(track, S, 0, 78); for (let k = 0; k < 60; k++) { ctl.brake = 0; s.setControls(0, ctl); s.update(1 / 60); } expect(Math.max(...c.flat)).toBe(0);
    for (let k = 0; k < 70; k++) { ctl.brake = 1; s.setControls(0, ctl); s.update(1 / 60); } ctl.brake = 0; expect(Math.max(c.flat[0], c.flat[1])).toBeGreaterThan(0.15); v.fitTyres('M'); expect(Math.max(...c.flat)).toBe(0);
  });
});

describe('the marks on the ground', () => {
  it('all reach the picture, even when several frames of them pass without one', () => {
    const p = new InstancePool(8, 4, [['iA', 4]], QUAD), sent = () => p.buf.updateRanges.map((r) => [r.start, r.count]), upload = () => { p.buf.clearUpdateRanges(); p.buf.onUploadCallback(); };
    p.take(0, 9); p.flush(); expect(sent()).toEqual([]); upload(); // the first time everything goes
    p.take(0, 9); p.flush(); expect(sent()).toEqual([[4, 4]]); upload();
    for (let k = 0; k < 3; k++) { p.take(0, 9); p.flush(); } expect(sent()).toEqual([]); upload();
    p.take(0, 9); p.flush(); expect(sent()).toEqual([[20, 4]]); p.clear(); expect(sent()).toEqual([]);
  });
});

describe('a race', () => {
  let s: RaceSession, before: Uint8Array;
  beforeAll(() => { s = session({ mode: 'gp', laps: 3, cars: 12, grid: 12, tyreWear: wearForLaps(3) }); s.playerCar(0)!.st.retired = true; for (let k = 0; k < 60 * 400 && s.leaderLap < 3; k++) s.update(1 / 60); before = Ground.snap(track.n); }, 60000);
  const mean = (f: (o: number, x: number) => number, lo: number, hi: number) => { let a = 0, n = 0; for (let i = 0; i < track.n; i++) { const out = -Math.sign(track.kappa[i]); if (Math.abs(track.kappa[i]) < 0.012) continue; for (let k = 0; k < GW; k++) { const d = (k + 0.5) * CELL - HALF, x = (d - track.line[i]) * out; if (Math.abs(d) < track.hw[i] && x >= lo && x < hi) { a += f(i * GW + k, x); n++; } } } return a / n; };
  it('blackens the line and throws the crumbs to the outside of the corners', () => {
    const g = s.ground; expect(mean((o) => g.rub[o], -1, 1)).toBeGreaterThan(0.4); expect(mean((o) => g.rub[o], -1, 1)).toBeGreaterThan(mean((o) => g.rub[o], 3, 5) * 2.5); expect(mean((o) => g.crumb[o], 2.5, 5)).toBeGreaterThan(0.2); expect(mean((o) => g.crumb[o], -1, 1)).toBeLessThan(0.06);
  });
  it('the line still holds as if glued, beside it it does not', () => {
    const g = s.ground; expect(mean((o, x) => g.hardAt(o, x, 0), -1, 1)).toBeGreaterThan(0.98); expect(mean((o, x) => g.hardAt(o, x, 0), 2.5, 5)).toBeLessThan(0.96);
  });
  it('a replay leaves the ground as it found it', () => {
    const rep = new Replay(s, track); for (let k = 0; k < 300; k++) { s.update(1 / 60); rep.capture(1 / 60); } s.ground.save(before); rep.begin(); for (let t = 0.5; t < 3; t += 1 / 60) rep.apply(t, 1 / 60); rep.end(); const after = Ground.snap(track.n); s.ground.save(after);
    let worst = 0; for (let i = 0; i < after.length; i++) worst = Math.max(worst, Math.abs(after[i] - before[i])); expect(worst).toBeLessThanOrEqual(1);
  });
  it('is gentler with beginners and leaves the driving school alone', () => {
    const bite = (o: Partial<RaceConfig>) => session(o).ground.bite; expect(bite({ mode: 'school' })).toBe(0); expect(bite({ mode: 'gp', laps: 3, cars: 2, difficulty: 0 })).toBeLessThan(bite({ mode: 'gp', laps: 3, cars: 2, difficulty: 2 }) * 0.7);
  });
});
