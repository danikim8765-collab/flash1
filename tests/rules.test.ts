/** Race rules a player would notice when they are wrong: classification, penalties, rescue, pit wall. */
import { describe, expect, it } from 'vitest';
import type { Controls, RaceConfig } from '../src/core/types';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, wearForLaps } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('hanbit')), L = track.length;
const race = (o: Partial<RaceConfig> = {}, assists = {}) => {
  const me = defaultPlayer(), laps = o.laps ?? 3;
  const s = new RaceSession(track, { mode: 'gp', circuitId: 'hanbit', laps, difficulty: 1, weather: 'dry', cars: 10, grid: 10, seed: 7, tyreWear: wearForLaps(laps), damage: true,
    players: [{ ...me, assists: { ...me.assists, ...assists } }], ...o } as RaceConfig);
  s.beginStart(); return s;
};
const ctl: Controls = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 };
const run = (s: RaceSession, sec: number, c: Partial<Controls> = {}) => { for (let t = 0; t < sec; t += 1 / 60) { s.setControls(0, { ...ctl, ...c }); s.update(1 / 60); } };
const toGreen = (s: RaceSession) => { for (let k = 0; k < 1200 && s.phase !== 'race'; k++) run(s, 1 / 60); };

describe('race rules', { timeout: 50000 }, () => {
  it('a lapped player gets the place of a lapped car, and the result never changes afterwards', () => {
    const s = race({ laps: 2 }); toGreen(s); run(s, 12);
    const leader = s.cars[s.standings[0].car], me = s.playerCar(0)!.st;
    // put the player just before the line, one lap down, as the leader comes to the flag
    for (let k = 0; k < 60 * 400 && !leader.finished && !s.cars.some((c) => c.finished); k++) run(s, 1 / 60);
    expect(s.phase).toBe('finished');
    const v = s.playerCar(0)!; me.lap = 0; v.place(track, L - 40, track.line[track.idx(L - 40)], 60); me.dist = L - 40;
    run(s, 2, { throttle: 1 });
    expect(me.finished).toBe(true);
    const done = s.cars.filter((c) => !c.retired).length;
    expect(s.posOf(me.id)).toBeGreaterThanOrEqual(done - 1);
    s.classify(); const order = s.standings.map((q) => q.car).join();
    run(s, 20); s.classify();
    expect(s.standings.map((q) => q.car).join()).toBe(order);
  });
  it('a time penalty counts even when the rivals are still on the road', () => {
    const s = race({ laps: 1 }); toGreen(s); run(s, 12);
    for (let k = 0; k < 60 * 400 && !s.cars.some((c) => c.finished); k++) run(s, 1 / 60);
    const w = s.cars.find((c) => c.finished)!, second = s.standings.find((q) => q.car !== w.id)!;
    expect(second).toBeTruthy(); s.penalise(w.id, 10, 'test'); s.classify();
    expect(s.posOf(w.id)).toBeGreaterThan(1);
  });
  it('the rescue key is no launch cheat', () => {
    const a = race(), b = race(); toGreen(a); toGreen(b);
    run(a, 0.4, { throttle: 1 }); run(b, 0.4, { throttle: 1 }); b.resetCar(b.playerCar(0)!.st.id);
    run(a, 3, { throttle: 1 }); run(b, 3, { throttle: 1 });
    expect(Math.abs(a.playerCar(0)!.st.dist - b.playerCar(0)!.st.dist)).toBeLessThan(0.5);
  });
  it.each([{ autoBrake: true }, { autoBrake: false }])('brake at a standstill rolls back (%o), also with a pit request', (as) => {
    const s = race({}, as); toGreen(s); run(s, 0.8, { throttle: 1 });
    const c = s.playerCar(0)!.st; for (let k = 0; k < 300 && c.u > 0.2; k++) run(s, 1 / 60, { brake: 1 });
    s.requestPit(c.id, true); const x = c.x, z = c.z;
    run(s, 2.5, { brake: 1 });
    expect(Math.hypot(c.x - x, c.z - z)).toBeGreaterThan(4);
  });
  it('without a choice the crew prepares the tyre the road needs; a choice is respected', () => {
    const s = race({ laps: 10 }), c = s.playerCar(0)!.st; toGreen(s); run(s, 0.2);
    expect(['S', 'M', 'H']).toContain(c.pit.next);
    (s.weather as { wetLine: number }).wetLine = 0.95; run(s, 0.6); const wet = c.pit.next;
    expect(['I', 'W']).toContain(wet);
    s.requestPit(c.id, true, 'S'); run(s, 0.2); expect(c.pit.next).toBe('S');
  });
  it.each([['marea', 58], ['hanbit', 30], ['eisental', 45], ['spa', 60]])('%s: a stop called %i s before the rain gets a wet-weather tyre, one in the dry does not', (id, ahead) => {
    const t = new Track(circuitById(id)), me = defaultPlayer();
    const s = new RaceSession(t, { mode: 'gp', circuitId: id, laps: 6, difficulty: 1, weather: 'dry', cars: 2, grid: 2, seed: 3, tyreWear: wearForLaps(6), damage: true, players: [me] } as RaceConfig);
    s.beginStart(); toGreen(s); run(s, 1);
    const c = s.playerCar(0)!.st; expect(['S', 'M', 'H']).toContain(s.adviseTyre(c.id));
    const now = s.time, k = (s.weather as unknown as { keys: { t: number; rain: number }[] }).keys;
    k.splice(0, k.length, { t: 0, rain: 0 }, { t: now + ahead, rain: 0 }, { t: now + ahead + 26, rain: 0.5 }, { t: now + ahead + 60, rain: 0.8 }, { t: now + 900, rain: 0.8 });
    // the car is half a lap from the pits when the driver calls it
    const v = s.playerCar(0)!, at = t.pit.s0 - t.length * 0.5; v.place(t, ((at % t.length) + t.length) % t.length, 0, 50); c.lap = 1;
    s.requestPit(c.id, true); s.update(1 / 60);
    expect(['I', 'W']).toContain(c.pit.next);
  });
  it('ends although a player never comes home', () => {
    const s = race({ laps: 1 }); toGreen(s);
    for (let k = 0; k < 60 * 420 && !s.over; k++) { s.setControls(0, ctl); s.update(1 / 60); }
    expect(s.over).toBe(true);
  });
});
