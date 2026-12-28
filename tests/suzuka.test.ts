import { expect, it } from 'vitest';
import { loopDelta } from '../src/core/math';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Surface, Track, blankSample } from '../src/track/track';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig, tyresFor } from '../src/sim/setup';
import { surveyOf } from '../src/track/survey';
import { mapOf, mapSvg } from '../src/ui/maps';
import { humanHooks, humanPlayers } from '../tools/ai-humans';

const circuitId = 'suzuka', t = new Track(circuitById(circuitId)), deck = t.deck!, DT = 1 / 120;
/** the slowest the line allows between two places, km/h */
const slowest = (a: number, b: number) => { let m = 1e9; for (let s = a; s < b; s += 2) m = Math.min(m, t.vRef[t.idx(s)] * 3.6); return m; };

it('is the measured lap: length, eighteen corners, width, forty metres of hill', () => {
  expect(CIRCUITS.some((c) => c.id === circuitId)).toBe(true);
  expect(t.length).toBe(5807); expect(mapOf(circuitId).length).toBe(5807);
  expect(t.corners.map((c) => (c.dir < 0 ? 'R' : 'L')).join('')).toBe('RRLRLRLRRRLRLLLRLR');
  const climb = Math.max(...t.y) - Math.min(...t.y); expect(climb).toBeGreaterThan(36); expect(climb).toBeLessThan(44);
  expect(Math.min(...t.hw) * 2).toBeGreaterThan(9.5); expect(Math.max(...t.hw) * 2).toBeLessThan(17);
  expect(t.survey!.line.length).toBe(t.n);
});

it('has the speeds the place is known for', () => {
  expect(slowest(740, 860)).toBeGreaterThan(205); expect(slowest(1156, 1328)).toBeLessThan(175); // the waves get slower uphill
  expect(slowest(1952, 2010)).toBeGreaterThan(210); expect(slowest(2104, 2170)).toBeLessThan(140); // before the bridge
  expect(slowest(2556, 2663)).toBeLessThan(80); // the hairpin
  expect(slowest(4619, 4791)).toBeGreaterThan(290); // behind the bridge, all but flat
  expect(slowest(5043, 5163)).toBeLessThan(110); // the last chicane
});

it('runs over itself: one road at least five metres above the other, and only there', () => {
  expect(CIRCUITS.filter((c) => c.survey && surveyOf(c.survey).over).map((c) => c.id)).toEqual([circuitId]); expect(new Track(circuitById('silverstone'), true).deck).toBeNull();
  const lo = t.idx(deck.below), hi = t.idx(deck.above);
  expect(Math.hypot(t.x[lo] - t.x[hi], t.z[lo] - t.z[hi])).toBeLessThan(3); expect(t.y[hi] - t.y[lo]).toBeGreaterThan(5); expect(t.y[hi] - t.y[lo]).toBeLessThan(8);
  expect(t.onDeck(hi)).toBe(true); expect(t.onDeck(lo)).toBe(false);
  // the bank beside the bridge ends behind the barrier of the road below
  const p = blankSample(), q = blankSample();
  for (const i of [deck.i0 - 1, deck.i0 - 2, deck.i1 + 1, deck.i1 + 2]) for (const side of [1, -1]) { t.at(i * t.ds, side * ((side > 0 ? t.wallL[i] : t.wallR[i]) + 0.4), p); t.project(p.x, p.z, lo, q); expect(Math.abs(q.d) - (q.d > 0 ? t.wallL[q.i] : t.wallR[q.i]), `sample ${i}`).toBeGreaterThan(0.5); }
}, 30000);

it('never takes one road for the other', () => {
  const p = blankSample(), q = blankSample();
  for (const mid of [deck.below, deck.above]) for (let s = mid - 60; s <= mid + 60; s += 1) for (const d of [-5, 0, 5]) {
    t.at(s, d, p);
    t.project(p.x, p.z, t.idx(s - 3), q); expect(Math.abs(loopDelta(s, q.s, t.length)), `hint, s ${s} d ${d}`).toBeLessThan(2.5); // a car knows where it was
    t.project(p.x, p.z, -1, q, p.y); expect(Math.abs(loopDelta(s, q.s, t.length)), `height, s ${s} d ${d}`).toBeLessThan(2.5); // anything else knows how high it is
  }
});

/** two streams of cars across the bridge and under it at the same moment */
it('lets cars pass over and under each other without touching, and keeps lap and place', () => {
  const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 8, laps: 3, players: [], difficulty: 2, seed: 5, weather: 'dry' }));
  race.roll(race.cars.map((c, i) => { const s = (i % 2 ? deck.above - 95 : deck.below - 48) - (i >> 1) * 16, v = t.vRef[t.idx(s)] * 0.9; return { id: c.id, s, d: t.line[t.idx(s)], speed: v, dist: s }; }));
  let near = 1e9, touch = 0; race.events.on('collision', (e) => { if ((e.a + e.b) % 2) touch++; }); race.beginStart();
  const last = race.cars.map((c) => c.s), order = race.standings.map((q) => q.car);
  for (let k = 0; k < 5 * 120; k++) {
    race.step(DT);
    for (const c of race.cars) { const step = loopDelta(last[c.id], c.s, t.length); expect(Math.abs(step), `car ${c.id} jumped at ${c.s.toFixed(0)}`).toBeLessThan(2); last[c.id] = c.s; expect(Math.abs(c.y - t.y[t.idx(c.s)])).toBeLessThan(2.5); }
    for (const a of race.cars) for (const b of race.cars) if (a.id % 2 && !(b.id % 2)) near = Math.min(near, Math.hypot(a.x - b.x, a.z - b.z));
  }
  expect(near, 'they really were over one another').toBeLessThan(7); expect(touch).toBe(0);
  for (const c of race.cars) expect(c.lap).toBe(0);
  // the ones ahead on the road are still ahead: nobody swapped with the other stream
  const now = race.standings.map((q) => q.car); expect(now.filter((id) => id % 2).length).toBe(4); expect(new Set(now.slice(0, 4))).toEqual(new Set(order.slice(0, 4)));
}, 30000);

it('draws the upper road over the lower one on the map', () => {
  const m = mapOf(circuitId), [a, b] = m.over!, at = deck.above / t.length * (m.p.length / 2);
  expect(a).toBeLessThan(at); expect(b).toBeGreaterThan(at); expect(b - a).toBeLessThan(14);
  expect(mapSvg(circuitId)).toContain('map__up'); expect(mapSvg('spa')).not.toContain('map__up');
});

it('keeps every pit box of every circuit in its own pit lane', () => {
  for (const c of CIRCUITS) { const q = new Track(c, true), p = q.pit, len = loopDelta(p.s3, p.s0, q.length); for (const s of p.boxS) { const u = loopDelta(s, p.s0, q.length); expect(u, `${c.id}: box at ${s.toFixed(0)}`).toBeGreaterThan(0); expect(u, `${c.id}: box at ${s.toFixed(0)}`).toBeLessThan(len); } }
}, 60000);

it('has a paved way into the pits, through them and out again, wide enough for a car all along', () => {
  const R = t.pitRoad!, out: [number, number] = [0, 0]; let hint = -1, last = -1;
  for (let q = 20; q < R.n - 90; q++) {
    const p = t.project(R.x[q], R.z[q], hint); hint = p.i;
    const s = p.s, d = p.d, what = `${q * 2} m along the pit road, s ${s.toFixed(0)} d ${d.toFixed(1)}`;
    if (last >= 0) expect((((s - last) % t.length) + t.length) % t.length, what).toBeLessThan(12); last = s;
    for (const w of [-0.8, 0.8]) expect([Surface.Asphalt, Surface.Pit, Surface.Kerb], what).toContain(t.surfaceAt(s, d + w));
    t.corridor(s, d, out); expect(d - out[0], what).toBeGreaterThan(1.2); expect(out[1] - d, what).toBeGreaterThan(1.2);
  }
});

it.each([['dry', 0], ['rain', 0.9]] as const)('takes the player and the others in for tyres and out again (%s)', (weather, wet) => {
  const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 6, laps: 3, seed: 3, weather, difficulty: 1, players: humanPlayers('m'), ...tyresFor(3, t) }));
  const want = weather === 'dry' ? 'M' : 'W', hands = humanHooks('m'); let wall = 0, grass = 0; race.events.on('wall', (e) => { if (!['none', 'requested'].includes(race.cars[e.car].pit.phase)) wall = Math.max(wall, e.force); });
  race.roll(race.cars.map((c, i) => ({ id: c.id, s: 4560 - i * 24, d: 0, speed: 70, dist: 4560 - i * 24 }))); race.beginStart(); race.cars.forEach((c) => race.requestPit(c.id, true, want));
  for (let k = 0; k < 90 * 120 && race.cars.some((c) => c.pit.stops < 1 || c.pit.phase !== 'none'); k++) { if (wet) race.weather.wet = wet; hands.before?.(race, DT); race.step(DT); for (const c of race.cars) if (c.pit.phase !== 'none' && c.pit.phase !== 'requested') grass += +(c.surf.includes(Surface.Gravel) || c.surf.includes(Surface.Grass)); }
  for (const c of race.cars) { expect(c.pit.stops, c.driver.id).toBe(1); expect(c.compound).toBe(want); expect(c.pit.phase).toBe('none'); }
  expect(wall).toBeLessThan(6); expect(grass).toBe(0);
}, 60000);

it('leaves what lies on the lower road to the cars on the lower road', () => {
  const s = new RaceSession(t, makeRaceConfig({ circuitId, cars: 2, laps: 3, seed: 7, weather: 'dry', damage: true, players: [defaultPlayer()] })), v = s.playerCar(0)!, c = v.st; s.beginStart(); for (let k = 0; k < 1200 && s.phase !== 'race'; k++) s.update(1 / 60);
  s.vehicles.forEach((q) => { if (q !== v) { q.ghost = 1e9; q.st.retired = true; } });
  // knock a wing off somewhere, lay it under the bridge and let it be
  const at = 700, i = t.idx(at); v.place(t, at, t.wallL[i] - 3, 0); v.hold = false; c.yaw += Math.PI / 2; c.u = c.speed = 26; v.locate(t); for (let k = 0; k < 240; k++) s.update(1 / 60);
  const p = s.damage.pieces[0]; expect(p).toBeTruthy(); const g = t.at(deck.below, 0, blankSample());
  const over = (from: number) => { const was = p.kickT; for (let q = -6; q <= 6; q += 0.5) { p.x = g.x; p.z = g.z; p.y = g.y + 0.1; const u = t.project(g.x, g.z, t.idx(from), blankSample()); v.place(t, u.s + q, u.d, 40); s.damage.sweep(s.time + 60); } return p.kickT !== was; };
  expect(over(deck.above)).toBe(false); expect(over(deck.below)).toBe(true);
}, 30000);

it('gets a car into the pits that slid into the gravel in front of them, with a player at the wheel or not', () => {
  for (const [human, d, yaw] of [[true, -28, -0.45], [false, -14, -1.6]] as const) {
    const race = new RaceSession(t, makeRaceConfig({ circuitId, cars: 1, laps: 3, seed: 1, weather: 'rain', difficulty: 1, players: human ? [defaultPlayer()] : [] })), v = race.vehicles[0], c = v.st;
    race.roll([{ id: 0, s: 5197, dist: 5197, d, speed: 12 }]); race.requestPit(0, true, 'H'); race.beginStart(); c.yaw += yaw; v.locate(t);
    let beached = 0, most = 0; for (let k = 0; k < 90 * 120 && !(c.pit.stops && c.pit.phase === 'none'); k++) { race.weather.wet = 0.55; race.step(DT); beached = c.speed < 1.5 && c.pit.phase === 'entry' ? beached + DT : 0; most = Math.max(most, beached); }
    expect(c.pit.stops, human ? 'player' : 'ai').toBe(1); expect(c.pit.phase).toBe('none'); expect(most).toBeLessThan(4);
  }
}, 30000);
