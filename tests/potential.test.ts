import { beforeEach, describe, expect, it } from 'vitest';
import { cost, errorChance, errorLoss, keys, levelsOf, prize, tierColor, total } from '../src/data/potential';
import { loadCareer, newCareer, takeRefundNotice, train } from '../src/game/career';
import { memoryVault } from '../src/game/vault';
import { load, memoryShelf, recover, save, useShelf } from '../src/game/docs';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { capture, restore } from '../src/sim/snapshot';
import { circuitById } from '../src/track/circuits';
import { Surface, Track } from '../src/track/track';

const track = new Track(circuitById('beodeul'), true);
const full = levelsOf(Object.fromEntries(keys.map(k => [k, 9])));
const player = { ...defaultPlayer(), potential: full };
beforeEach(() => useShelf(memoryShelf()));

describe('potential ledger', () => {
  it('converts every legacy combination once, preserving the rest of the career and other documents', () => {
    const { potential, refund, ...old } = newCareer(null, {});
    for (let crew = 0; crew <= 4; crew++) for (let tyres = 0; tyres <= 3; tyres++) {
      const amount = [0,140,360,680,1120][crew] + [0,160,440,840][tyres];
      const records = { grants:['gift'], parts:['engine1'], owned:['wheel#abcd00'], missions:{ pass:'gold' }, times:{ pass:31 }, extra:{ value:9 } };
      save('career', { ...old, ...records, levels:{crew,tyres}, credits:23 });
      save('race/season', { lap:7 }); save('story', { year:2031 });
      const c = loadCareer(null);
      expect(c).toMatchObject({ ...records, credits:23+amount, potential:levelsOf(), levels:{ crew:0, tyres:0 } });
      expect(takeRefundNotice(loadCareer(null))).toBe(amount);
      expect(takeRefundNotice(loadCareer(null))).toBe(0);
      expect(loadCareer(null).credits).toBe(23+amount);
      expect(load('story')).toEqual({ year:2031 });
      expect(load('race/season')).toEqual({ lap:7 });
    }
  });
  it('ignores retired levels reintroduced alongside the receipt', () => {
    const c = newCareer(null,{});
    save('career',{ ...c, credits:45, potential:full, levels:{crew:4,tyres:3}, refund:{ amount:1960, seen:true } });
    expect(loadCareer(null)).toMatchObject({ credits:45, potential:full, levels:{crew:0,tyres:0} });
  });
  it('can start anywhere and pays exactly 480 per ability across all three tiers', () => {
    const c = newCareer(null,{});
    c.points = 6240;
    expect(keys.length).toBe(13);
    for (const k of [...keys].reverse()) {
      for (const price of [25,25,25,50,50,50,85,85,85]) {
        const before = c.points;
        expect(train(c,k)).toBe(true);
        expect(loadCareer(null).points).toBe(before-price);
      }
      expect(train(c,k)).toBe(false);
    }
    expect(total(loadCareer(null).potential)).toBe(117);
    expect(c.points).toBe(0); expect(cost(9)).toBe(0);
    expect(new Set(Array.from({length:9},(_,i)=>tierColor(i+1))).size).toBe(3);
  });
  it('rolls back a failed index write in both local storage and the crash recovery vault', async () => {
    const shelf = memoryShelf(), vault = memoryVault(), c = newCareer(null, {});
    c.points = 25;
    useShelf(shelf); await recover(vault);
    save('career', c);
    useShelf({ ...shelf, set(k, t) { if (k === 'index') throw Error('full'); shelf.set(k, t); } });
    await recover(vault);
    expect(train(c,'rain')).toBe(false);
    useShelf(shelf); await recover(vault);
    expect(loadCareer(null)).toMatchObject({ points:25, potential:{rain:0} });
  });
  it('never spends on failure, and cannot buy on credit', () => {
    const c = newCareer(null,{});
    c.points = 24; expect(train(c,'rain')).toBe(false);
    useShelf({...memoryShelf(),set:()=>{ throw Error('full'); }});
    c.points = 25; expect(train(c,'rain')).toBe(false);
    expect(c.points).toBe(25); expect(total(c.potential)).toBe(0);
  });
});

describe('race settings', () => {
  it.each(['season','mission','gp','school','practice','duel','timetrial'] as const)('%s takes only eligible player upgrades',mode=>{
    const cfg = makeRaceConfig({circuitId:'beodeul',mode,seed:7,cars:3,players:[player]});
    const on = ['gp','season','mission'].includes(mode);
    const s = new RaceSession(track,cfg), v = s.playerCar(0)!;
    expect(v.potential).toEqual(on?full:levelsOf());
    expect(v.wearRate).toBeCloseTo(on ? .64:1);
    expect(v.protection).toBeCloseTo(on ? .46:1);
    expect(s.vehicles.filter(v=>v!==s.playerCar(0)).every(v=>total(v.potential)===0)).toBe(true);
    const duo = new RaceSession(track,{...cfg,players:[player,{...defaultPlayer(1),potential:full}]});
    expect(duo.vehicles.every(v=>total(v.potential)===0)).toBe(true);
  });
  it('restores both generations of mid-race saves without consulting the live career',()=>{
    for (const p of [player,{ ...defaultPlayer(), crew:4, tyres:3 }]) {
      const cfg = makeRaceConfig({circuitId:'beodeul',seed:8,cars:3,laps:35,players:[p]});
      const a = new RaceSession(track,cfg); a.beginStart();
      for (let i=0;i<1500;i++) a.step(1/120);
      const snap = JSON.parse(JSON.stringify(capture(a)));
      const b = new RaceSession(track,structuredClone(cfg));
      restore(b,snap);
      expect(b.time).toBe(a.time); expect(b.phase).toBe('race');
      expect(b.playerCar(0)!.wearRate).toBeCloseTo(p.potential ? .64 : .76);
      expect(b.playerCar(0)!.potential).toEqual(p.potential ?? levelsOf());
      b.step(1/120); expect(b.time).toBeGreaterThan(a.time);
    }
  },30000);
  it('separates straight-line pursuit and defence from corner turbulence', () => {
    const run = (s: number, trained: boolean, ahead: boolean) => {
      const r = new RaceSession(track, makeRaceConfig({ mode:'gp', circuitId:'beodeul', seed:7, cars:2,
        players:[trained ? player : defaultPlayer()] }));
      const front = r.cars.find(c => (c.player === 0) === ahead)!.id;
      r.roll(r.cars.map(({id}) => ({ id, s:s + (id === front ? 9 : 0), dist:s, d:0, speed:40 })));
      r.beginStart(); r.step(1/120);
      return r.cars.find(c => c.id !== front)!;
    };
    const straight = track.kappa.findIndex((k,i) => i > 40 && Math.abs(k) < .0008) * track.ds;
    const bend = track.kappa.findIndex((k,i) => i > 40 && Math.abs(k) > .006) * track.ds;
    expect(straight).toBeGreaterThan(0); expect(bend).toBeGreaterThan(0);
    const base = run(straight,false,false), turn = run(bend,false,false);
    expect(run(straight,true,false).tow).toBeGreaterThan(base.tow);
    expect(run(straight,true,true).tow).toBeLessThan(base.tow);
    expect(run(straight,true,false).dirty).toBeCloseTo(base.dirty, 6);
    expect(run(bend,true,false).dirty).toBeLessThan(turn.dirty);
    expect(run(bend,true,false).tow).toBeCloseTo(turn.tow, 6);
  });
  it('leaves the onset of a slide alone and helps only after slipping on loose ground', () => {
    const i = track.runL.findIndex((surface,j) => j > 30 && surface === Surface.Grass && track.wallL[j] > track.hw[j]+7);
    expect(i).toBeGreaterThan(0);
    const slide = (rescue: number, d: number) => {
      const s = i * track.ds, r = new RaceSession(track, makeRaceConfig({ mode:'gp', circuitId:'beodeul', seed:7, cars:1,
        players:[{ ...defaultPlayer(), potential:levelsOf({rescue}) }] }));
      r.roll([{id:0, s, dist:s, d, speed:24}]); r.beginStart();
      const car = r.cars[0]; car.v = 2;
      r.step(1/120); const onset = car.v;
      // Force a slide. Each tick has two integrations, first detecting it, then damping it.
      car.v = 7; r.step(1/120);
      return { onset, after:car.v };
    };
    const d = track.hw[i] + 3.8, base = slide(0,d), trained = slide(9,d);
    expect(trained.onset).toBe(base.onset);
    expect(trained.after).toBeLessThan(base.after);
    expect(slide(9,0)).toEqual(slide(0,0));
  });
  it('reduces both kinds of pit risk and keeps the sponsor modest',()=>{
    expect(errorChance(9)).toBeCloseTo(.009); expect(errorLoss(9)).toBeCloseTo(.73);
    expect(prize(1000,9)).toBe(1180); expect(prize(0,9)).toBe(0);
  });
});

it('keeps pre-split gold and purchases intact and never spends them on training', () => {
  const { points, ...legacy } = newCareer(null, {});
  save('career', { ...legacy, credits: 990, potential: levelsOf({ start: 3 }), parts: ['engine1'], owned: ['paint#ff0000'] });
  const c = loadCareer(null);
  expect(train(c, 'start')).toBe(false);
  expect(loadCareer(null)).toMatchObject({ credits: 990, points: 0, potential: { start: 3 }, parts: ['engine1'], owned: ['paint#ff0000'] });
});
