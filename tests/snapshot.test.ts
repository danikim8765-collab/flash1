/** A race that is switched off in the middle goes on as if nothing had happened. */
import { describe, expect, it } from 'vitest';
import type { RaceConfig } from '../src/core/types';
import { RaceEngineer } from '../src/sim/engineer';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig, tyresFor } from '../src/sim/setup';
import { capture, packGround, restore, unpackGround } from '../src/sim/snapshot';
import { memoryShelf, load, useShelf } from '../src/game/docs';
import { Keeper, fits, kept, lookAgain, revive, waiting } from '../src/game/keep';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('marea'));
const config = (o: Partial<RaceConfig> = {}) => makeRaceConfig({ circuitId: 'marea', laps: 30, weather: 'rain', seed: 11, players: [defaultPlayer()], ...tyresFor(30, track), ...o });
const wake = (cfg: RaceConfig) => { const s = new RaceSession(track, cfg); return { s, e: new RaceEngineer(s, 0) }; };
const drive = (q: { s: RaceSession; e: RaceEngineer }, seconds: number, seen?: string[]) => {
  const off = seen ? [q.s.events.on('overtake', (x) => seen.push(`o${x.car}>${x.passed}`)), q.s.events.on('pitStop', (x) => seen.push(`p${x.car} ${x.time}`)), q.s.events.on('radio', (x) => seen.push(x.text)), q.s.events.on('retire', (x) => seen.push('r' + x.car))] : [];
  for (let i = 0; i < seconds * 120; i++) { const v = q.s.playerCar(0)!; q.s.setControls(0, { ...v.ctl, throttle: 0.55, brake: 0, steer: 0 }); q.s.step(1 / 120); q.e.update(1 / 120); }
  off.forEach((f) => f());
};
const picture = (s: RaceSession) => s.cars.map((c) => [c.x, c.z, c.yaw, c.u, c.wear[0], c.temp[2], c.dist, c.lap, c.compound, c.pit.phase, c.battery, c.wingDamage, c.dmg.nDents]);

describe('a race written down and read again', () => {
  it('goes on exactly the same: the same passes, the same stops, the same radio', () => {
    const cfg = config(), a = wake(cfg); a.s.beginStart(); drive(a, 260);
    const text = JSON.stringify(capture(a.s, [a.e])); expect(text.length).toBeLessThan(700e3);
    const b = wake(JSON.parse(JSON.stringify(cfg))); restore(b.s, JSON.parse(text), [b.e]);
    // the ground travels separately and coarser; here it is the same, so that every digit can be compared
    for (const k of ['rub', 'crumb', 'soil', 'swept'] as const) b.s.ground[k].set(a.s.ground[k]); for (const k of ['row', 'carry', 'dice', 'wet', 'wetLine', 'rain'] as const) (b.s.ground as any)[k] = (a.s.ground as any)[k];
    expect(picture(b.s)).toEqual(picture(a.s)); expect(b.s.standings).toEqual(a.s.standings); expect(b.s.time).toBe(a.s.time);
    const x: string[] = [], y: string[] = []; drive(a, 200, x); drive(b, 200, y);
    expect(x.length).toBeGreaterThan(8); expect(y).toEqual(x);
    expect(picture(b.s)).toEqual(picture(a.s)); expect(b.s.standings).toEqual(a.s.standings);
  }, 180000);

  it('leaves the race it was taken from alone, and can be taken at any moment', () => {
    const cfg = config({ laps: 5, ...tyresFor(5, track), weather: 'dynamic' }), a = wake(cfg), c = wake(cfg); a.s.beginStart(); c.s.beginStart();
    for (let k = 0; k < 12; k++) { drive(a, 3.3); drive(c, 3.3); capture(a.s, [a.e]); }
    expect(picture(a.s)).toEqual(picture(c.s));
    // on the grid, before the lights
    const g = wake(cfg), h = wake(cfg); restore(h.s, JSON.parse(JSON.stringify(capture(g.s, [g.e]))), [h.e]); g.s.beginStart(); h.s.beginStart(); drive(g, 20); drive(h, 20); expect(picture(h.s)).toEqual(picture(g.s));
  }, 60000);

  it('dents, loose wings and parts on the road are still there, also after a look back', () => {
    const cfg = config({ weather: 'dry' }), a = wake(cfg); a.s.beginStart(); drive(a, 150); expect(a.s.cars.some((c) => c.dmg.nDents + c.dmg.nScuffs > 0)).toBe(true);
    const b = wake(cfg); restore(b.s, JSON.parse(JSON.stringify(capture(a.s, [a.e]))), [b.e]);
    const look = (s: RaceSession) => JSON.stringify([s.cars.map((c) => [...c.dmg.dents, ...c.dmg.part, ...c.dmg.wheel, c.dmg.nScuffs]), s.damage.pieces.map((p) => [p.id, p.x, p.y, p.z])]), was = look(a.s);
    expect(look(b.s)).toBe(was);
    const now = b.s.damage.now; drive(b, 20); b.s.damage.seek(now); expect(look(b.s)).toBe(was);
  }, 60000);

  it('the ground comes back nearly as it was, in a small parcel', async () => {
    const a = wake(config({ weather: 'dry' })); a.s.beginStart(); drive(a, 120); const text = await packGround(a.s.ground), b = wake(config()); expect(text.length).toBeLessThan(400e3);
    expect(await unpackGround(b.s.ground, text)).toBe(true); let far = 0, sum = 0; const p = a.s.ground.rub, q = b.s.ground.rub; for (let i = 0; i < p.length; i++) { sum += Math.abs(p[i] - q[i]); far = Math.max(far, Math.abs(p[i] - q[i])); } expect(sum / p.length).toBeLessThan(0.004); expect(far).toBeLessThan(0.5);
    expect(Math.max(...q.slice(0, 50000))).toBeGreaterThan(0);
  }, 60000);

  it('is kept for later, once per kind of race, and forgotten when it is decided', async () => {
    useShelf(memoryShelf()); lookAgain(); const cfg = config(), a = wake(cfg), req = { mode: 'gp', circuitId: 'marea' } as never, k = new Keeper('gp', a.s, [a.e], req);
    expect(k.now()).toBe(false); a.s.beginStart(); drive(a, 70); expect(k.now()).toBe(true);
    expect(waiting('gp')).toMatchObject({ circuitId: 'marea', laps: 30, pos: a.s.posOf(a.s.playerCar(0)!.st.id) }); expect(waiting('season')).toBeNull(); lookAgain();
    const doc = kept('gp')!, b = wake(doc.cfg); expect(fits(doc, track)).toBe(true); await revive(doc, b.s, [b.e]); expect(picture(b.s)).toEqual(picture(a.s));
    k.detach(); expect(k.now()).toBe(false); expect(waiting('gp')).toEqual(doc.info);
    k.done(); expect(waiting('gp')).toBeNull(); expect(load('race/gp')).toBeNull(); expect(k.now()).toBe(false);
  }, 60000);

  it('refuses what does not fit', () => {
    const a = wake(config()), snap = capture(a.s, [a.e]);
    expect(() => restore(wake(config({ cars: 12 })).s, snap)).toThrow(); expect(() => restore(a.s, { ...snap, v: 0 }, [a.e])).toThrow();
  });
});
