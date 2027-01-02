import { afterEach, describe, expect, it } from 'vitest';
import { brakesOf, fittedOf, KIT_BITS, kitCode, teamKit, FACTORS, PARTS, SLOTS, bestKit, buildOf, lapGain, noBuild, partsOf, roomFor, stockKit, teamBuild, type Kit } from '../src/data/parts';
import { CIRCUIT_FIT } from '../src/data/gen/fit';
import { TEAMS } from '../src/data/teams';
import { fitKit, fitPart, loadCareer, newCareer } from '../src/game/career';
import { load, memoryShelf, save, useShelf } from '../src/game/docs';
import type { GameMode } from '../src/core/types';
import { lapOnPaper } from '../src/sim/lap';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { steerToward } from '../src/sim/follow';
import { sheetOf } from '../src/sim/sheet';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const works = Object.fromEntries(SLOTS.map((s) => [s, s + '4'])) as Kit, track = new Track(circuitById('beodeul'));
const car = (mode: GameMode, kit: Kit, teamId = 'mirae', duo = false) => new RaceSession(track, makeRaceConfig({ mode, circuitId: 'beodeul', seed: 3, cars: 4, players: [{ ...defaultPlayer(), teamId, kit }, ...(duo ? [defaultPlayer(1)] : [])] })).playerCar(0)!;

describe('the catalogue', () => {
  it('has a free part and four to buy in every slot, each with something to say', () => {
    for (const s of SLOTS) { const l = partsOf(s); expect(l).toHaveLength(5); expect(l[0]).toMatchObject({ id: s + '0', price: 0, does: {} }); for (const p of l.slice(1)) { expect(p.price).toBeGreaterThan(0); expect(Object.keys(p.does).length).toBeGreaterThan(0); expect(p.tag && p.text).toBeTruthy(); } }
    expect(new Set(PARTS.map((p) => p.id)).size).toBe(PARTS.length);
  });
  it('knows every circuit there is (after adding one: npx tsx tools/fit.ts)', () => {
    for (const c of CIRCUITS) { expect(CIRCUIT_FIT[c.id], c.id).toBeDefined(); for (const k of FACTORS) expect(Number.isFinite(CIRCUIT_FIT[c.id][k])).toBe(true); }
  });
  it('is not a ladder: the best set differs from circuit to circuit, and money alone does not find it', () => {
    const all = PARTS.map((p) => p.id), kits = CIRCUITS.map((c) => bestKit(c.id, all)), differ = new Set(kits.map((k) => Object.values(k).join()));
    expect(differ.size).toBeGreaterThanOrEqual(5);
    // somewhere the cheap wings beat the dearest ones, and somewhere else it is the other way round
    for (const slot of ['front', 'rear', 'susp'] as const) { const cheap = CIRCUITS.map((c) => Math.min(lapGain(c.id, buildOf({ [slot]: slot + '1' })), lapGain(c.id, buildOf({ [slot]: slot + '2' }))) < lapGain(c.id, buildOf({ [slot]: slot + '4' }))); expect(cheap, slot).toContain(true); expect(cheap, slot).toContain(false); }
    // a wing for the straights is the wrong one somewhere, and so is the one for the corners
    for (const id of ['front1', 'front2', 'rear1', 'rear2', 'susp1', 'susp2', 'engine1']) { const g = CIRCUITS.map((c) => lapGain(c.id, buildOf({ [id.slice(0, -1)]: id }))); expect(Math.min(...g), id).toBeLessThan(-0.1); expect(Math.max(...g), id).toBeGreaterThan(0.01); }
  });
});

describe('team and parts together', () => {
  const best = (t: { power: number; aero: number }, c: Track, kit: Kit | null) => lapOnPaper(c, buildOf(kit, roomFor(t.power, t.aero)), t).time;
  it('lets the weakest car with good parts fight the strongest, and the strongest with everything not run away', () => {
    const c = new Track(circuitById('marea')), all = PARTS.map((p) => p.id), kit = bestKit('marea', all), rank = [...TEAMS].sort((a, b) => best(a, c, null) - best(b, c, null)), top = rank[0], low = rank[rank.length - 1];
    const gap = best(low, c, null) - best(top, c, null); expect(gap).toBeGreaterThan(0.3);
    expect(best(low, c, kit)).toBeLessThan(best(top, c, null));
    // with the same parts on both the gap is much smaller than between the bare cars
    expect(best(low, c, kit) - best(top, c, kit)).toBeLessThan(gap * 0.6);
    // everything money can buy is a second and a half a lap at most, a developed rival has most of that too
    const lead = best(top, c, null) - best(top, c, kit), rivals = lapOnPaper(c, noBuild(), top).time - lapOnPaper(c, teamBuild(1), top).time; expect(lead).toBeLessThan(1.3); expect(rivals).toBeGreaterThan(lead * 0.7);
  });
  it('counts wherever one races alone, and nowhere else', () => {
    for (const m of ['season', 'mission', 'gp'] as const) { const v = car(m, works); expect(v.build.high, m).toBeGreaterThan(0.01); expect(v.build).toEqual(buildOf(works, roomFor(v.perf.power, v.perf.aero))); }
    for (const m of ['timetrial', 'practice', 'school'] as const) expect(car(m, works).build, m).toEqual(noBuild());
    expect(car('duel', works, 'mirae', true).build).toEqual(noBuild()); expect(car('gp', works, 'mirae', true).build).toEqual(noBuild());
  });
  it('gives the rivals what their year has brought them', () => {
    const teams = Object.fromEntries(TEAMS.map((t) => [t.id, { power: 1.02, aero: 0.99, level: 0.5 }])), s = new RaceSession(track, makeRaceConfig({ mode: 'season', circuitId: 'beodeul', cars: 4, seed: 1, players: [defaultPlayer()], teams }));
    for (const v of s.vehicles) { expect(v.perf.power).toBe(1.02); expect(v.build).toEqual(v.st.player < 0 ? teamBuild(0.5) : buildOf(stockKit())); }
  });
});

describe('what a part does to the car', () => {
  const at = (id: string) => sheetOf(buildOf({ [id.slice(0, -1)]: id })), base = sheetOf(noBuild());
  it('can be read off the sheet', () => {
    expect(at('rear1').top).toBeGreaterThan(base.top + 3); expect(at('rear1').fast).toBeLessThan(base.fast - 1); expect(at('rear2').top).toBeLessThan(base.top - 2); expect(at('rear2').fast).toBeGreaterThan(base.fast + 1);
    expect(at('engine1').low).toBeLessThan(base.low - 0.05); expect(at('engine2').high).toBeLessThan(base.high - 0.05); expect(at('brake2').stop).toBeLessThan(base.stop - 4); expect(at('susp3').life).toBeGreaterThan(115); expect(at('battery2').boost).toBeGreaterThan(base.boost * 1.5); expect(at('battery3').push).toBeGreaterThan(base.push * 1.3);
  });
  it('and is there on the road', () => {
    const run = (kit: Partial<Kit>) => { const s = new RaceSession(track, makeRaceConfig({ mode: 'practice', circuitId: 'beodeul', cars: 1, weather: 'dry', players: [defaultPlayer()] })), v = s.playerCar(0)!, from = [...track.drs].sort((a, b) => ((b.s1 - b.s0 + track.length) % track.length) - ((a.s1 - a.s0 + track.length) % track.length))[0].s0; v.build = buildOf(kit); s.beginStart(); s.setCar(v.st.id, from, track.line[track.idx(from)], 66, from); for (let i = 0; i < 120 * 3; i++) { s.setControls(0, { steer: steerToward(v, track, (q) => track.line[q], 0), throttle: 1, brake: 0, boost: false, drs: false, shift: 0 } as never); s.step(1 / 120); } return v.st.u; };
    expect(run({ rear: 'rear1' })).toBeGreaterThan(run({}) + 0.3); expect(run({ rear: 'rear2' })).toBeLessThan(run({}) - 0.2); expect(run({ engine: 'engine4' })).toBeGreaterThan(run({}) + 0.3);
  });
});

describe('the garage', () => {
  afterEach(() => useShelf(memoryShelf()));
  it('sells a part once, puts it on, and lets it be changed for nothing afterwards', () => {
    useShelf(memoryShelf()); const c = newCareer(null, {}); expect(fitPart(c, 'rear1')).toBe(false); c.credits = 300;
    expect(fitPart(c, 'rear1')).toBe(true); expect(c.credits).toBe(20); expect(c.kit.rear).toBe('rear1'); expect(fitPart(c, 'rear0')).toBe(true); expect(fitPart(c, 'rear1')).toBe(true); expect(c.credits).toBe(20); expect(c.parts).toEqual(['rear1']);
    expect(fitPart(c, 'nothing')).toBe(false); expect(fitKit(c, { ...stockKit(), engine: 'engine4' })).toBe(false); expect(fitKit(c, stockKit())).toBe(true); expect(loadCareer(null)).toMatchObject({ parts: ['rear1'], kit: stockKit(), credits: 20 });
  });
  it('turns engine levels that were paid for into engines at least as good, and keeps everything else', () => {
    const old = (power: number) => ({ credits: 77, levels: { crew: 2, power, tyres: 3 }, look: { paint: '#ff0000', wheel: '', helmet: '' }, second: { paint: '', wheel: '', helmet: '' }, owned: ['paint#ff0000'], licenses: {}, missions: { clean: 'gold' }, times: { clean: 50 } });
    for (const [n, engine] of [[0, 'engine0'], [1, 'engine1'], [2, 'engine3'], [3, 'engine4']] as const) {
      useShelf(memoryShelf()); save('career', old(n)); const c = loadCareer(null);
      expect(c).toMatchObject({ credits: 1277, owned: ['paint#ff0000'], missions: { clean: 'gold' }, kit: { ...stockKit(), engine } }); expect(c.levels).toMatchObject({ crew: 0, tyres: 0 }); expect(c.parts).toHaveLength([0, 1, 3, 4][n]);
      // worth no less than what was paid
      expect(c.parts.reduce((a, id) => a + PARTS.find((p) => p.id === id)!.price, 0)).toBeGreaterThanOrEqual([0, 220, 580, 1100][n]);
      fitPart(c, 'engine0'); expect((load('career') as { parts: string[] }).parts).toEqual(c.parts); expect(loadCareer(null).kit.engine).toBe('engine0');
    }
  });
  it('does not trust a kit with parts nobody owns', () => { useShelf(memoryShelf()); const c = newCareer(null, {}); save('career', { ...c, parts: ['engine1', 'junk'], kit: { ...stockKit(), engine: 'engine4', rear: 'front1' } }); expect(loadCareer(null)).toMatchObject({ parts: ['engine1'], kit: stockKit() }); });
});

describe('parts on the model of the car', () => {
  it('gives every bought part a shape of its own, without holes and inside the car', async () => {
    const { buildBody } = await import('../src/render/car/body'), { MORPH } = await import('../src/render/car/mesh');
    for (const lod of [0, 1, 2] as const) {
      const d = buildBody(lod), moved = new Map<string, number>();
      for (let i = 0; i < d.part.length / 4; i++) {
        const k = d.part[i * 4 + 2] + 256 * d.part[i * 4 + 3]; if (!k) continue; const slot = d.part[i * 4 + 1], { n, data: m } = d.morph!.find((q) => q.slot === slot)!;
        for (let v = 0; v < n; v++) {
          const o = ((k - 1) * n + v) * MORPH, p = m.subarray(o, o + 3); expect(Math.abs(p[0]) < 1.001 && p[1] > .02 && p[1] < 1.02 && Math.abs(p[2]) < 2.95).toBe(true);
          const far = Math.hypot(p[0] - d.position[i * 3], p[1] - d.position[i * 3 + 1], p[2] - d.position[i * 3 + 2]), key = `${slot}/${v + 1}`; moved.set(key, Math.max(moved.get(key) ?? 0, far));
        }
      }
      // engine, front and rear wing, suspension, battery; the brakes belong to the wheels
      for (const s of lod === 2 ? [2, 3] : [1, 2, 3, 5, 6]) for (let v = 1; v < partsOf(SLOTS[s - 1]).length; v++) expect(moved.get(`${s}/${v}`), `slot ${s}, part ${v}, model ${lod}`).toBeGreaterThan(.004);
    }
  });
  it('packs a kit into one number', () => {
    expect(kitCode(stockKit())).toBe(0); const c = kitCode({ ...stockKit(), front: 'front2', brake: 'brake4', battery: 'battery1' });
    expect(SLOTS.map((s) => fittedOf(c, s))).toEqual([0, 2, 0, 4, 0, 1]); expect(brakesOf(c)).toBe(4);
    expect(kitCode(teamKit('marea', 0.05))).toBe(0); expect(kitCode(teamKit('marea', 1))).toBeGreaterThan(0);
  });
  it('has room for twenty front wings and more', async () => {
    const { buildBody, PIECES } = await import('../src/render/car/body'), { FRONT_WINGS } = await import('../src/render/car/front-wings'), { shapeTable } = await import('../src/render/car/shapes'), { MORPH } = await import('../src/render/car/mesh');
    expect(FRONT_WINGS.length).toBe(partsOf('front').length); expect(1 << KIT_BITS.front).toBeGreaterThanOrEqual(20);
    // the number of a kit and the bit for the hidden head go to the graphics card in one float
    expect(2 ** (SLOTS.reduce((n, s) => n + KIT_BITS[s], 0) + 1)).toBeLessThanOrEqual(2 ** 24);
    for (const s of SLOTS) expect(partsOf(s).length).toBeLessThanOrEqual(1 << KIT_BITS[s]);
    const have = FRONT_WINGS.length; while (FRONT_WINGS.length < 20) FRONT_WINGS.push({ ...FRONT_WINGS[FRONT_WINGS.length % have], flare: .03 + .001 * FRONT_WINGS.length });
    try {
      const models = ([0, 1, 2] as const).map((l) => buildBody(l, PIECES.map((p) => (p.slot === 2 ? { ...p, n: 19 } : p)))), plain = models.map((d) => d.morph!.map((m) => m.data.length)), t = shapeTable(models);
      // every vertex finds its own row: the last one of the last model ends where the next slot begins
      for (const [k, { slot, n }] of models[0].morph!.entries()) { let last = 0; for (const d of models) for (let i = 0; i < d.part.length; i += 4) if (d.part[i + 1] === slot) last = Math.max(last, d.part[i + 2] + 256 * d.part[i + 3]); expect(last * n * MORPH).toBe(plain.reduce((s, p) => s + p[k], 0)); expect(t.piece[slot * 2 + 1]).toBe(n); }
      expect(t.h).toBeLessThanOrEqual(2048);
    } finally { FRONT_WINGS.length = have; }
  });
});
