import { expect, it } from 'vitest';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { buildTerrain } from '../src/render/engine/landscape';
import { TIER_PARAMS } from '../src/render/engine/quality';
import { buildRibbon, prepareRibbon } from '../src/render/engine/ribbon';
import { calendar } from '../src/data/calendar';
import { fullLaps } from '../src/data/lengths';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig, tyresFor } from '../src/sim/setup';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Surface, Track } from '../src/track/track';
import { PRESET } from '../src/ui/settings';
import { Novice, SKILL } from '../tools/novice';
import { mapOf } from '../src/ui/maps';
import { humanHooks, humanPlayers } from '../tools/ai-humans';

const circuitId = 'interlagos', t = new Track(circuitById(circuitId));

it('runs anticlockwise through the S and climbs out of the last slow turn', () => {
  expect(t.length).toBe(4309);
  expect(mapOf(circuitId).length).toBe(t.length);
  expect(t.survey!.line.length).toBe(t.n);
  expect(t.drs).toHaveLength(2);
  expect(t.corners.map(c => c.dir)).toEqual([1,-1,1,1,1,-1,-1,-1,1,-1,1,1,1,1,1]);
  expect(t.kappa.reduce((a, k) => a + k * t.ds, 0)).toBeCloseTo(2 * Math.PI, 1);
  expect(Math.max(...t.hw) - Math.min(...t.hw)).toBeGreaterThan(3);
  expect(Math.max(...t.y) - Math.min(...t.y)).toBeCloseTo(42.8, 0);
  expect(t.at(220, 0).y - t.at(520, 0).y).toBeGreaterThan(17);
  expect(Math.min(...t.slope.slice(t.idx(250), t.idx(450)))).toBeLessThan(-0.10);
  expect(t.at(3680, 0).y - t.at(3210, 0).y).toBeGreaterThan(26);
  for (const { apex, dir } of t.survey!.plan.corners.slice(0, 14)) {
    expect(t.kappa[t.idx(apex)] * dir, String(apex)).toBeGreaterThan(0);
    expect(t.surfaceAt(apex, dir * (t.hw[t.idx(apex)] + 0.6)), String(apex)).toBe(Surface.Kerb);
  }
});

it('keeps automatic DRS shut after braking on the flying start until the next zone', () => {
  const race = new RaceSession(t, makeRaceConfig({ mode: 'timetrial', circuitId, cars: 1, grid: 1,
    weather: 'dry', seed: 5, tyreWear: 0, players: [{ ...defaultPlayer(), teamId: 'mirae', compound: 'M', assists: { ...PRESET[1].a } }] }));
  const c = race.playerCar(0)!.st, driver = new Novice(0, SKILL.good, 5), dt = 1 / 120;
  const next = t.drs.find(z => z.s0 < z.s1)!;
  const opened: number[] = [];
  let closedBeforeLine = false;
  race.beginStart();
  // Include the untimed approach. The same DRS zone continues past the timing line.
  for (let i = 0; i < 30 / dt && c.dist < next.s1; i++) {
    const wasOpen = c.drsOpen;
    driver.step(race, dt); race.step(dt);
    if (!wasOpen && c.drsOpen) opened.push(c.dist);
    if (wasOpen && !c.drsOpen && c.dist < 0 && c.brake >= 0.05) closedBeforeLine = true;
  }
  expect(closedBeforeLine).toBe(true);
  expect(opened).toHaveLength(2);
  expect(opened[0]).toBeLessThan(0);
  expect(opened[1]).toBeGreaterThanOrEqual(next.s0);
  expect(opened[1]).toBeLessThan(next.s1);
});

it.each(['low', 'medium'] as const)('anchors the banks to the actual %s terrain triangles', tier => {
  const params = TIER_PARAMS[tier], tiles = buildTerrain(t, params.terrainNear, params.terrainFar);
  const material = new MeshBasicMaterial(), meshes = tiles.map(tile => new Mesh(tile.geometry, material));
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 200);
  const ground = (x: number, z: number) => {
    ray.ray.origin.set(x, 120, z);
    const hit = ray.intersectObjects(meshes, false)[0];
    const height = tiles.map(tile => tile.heightAt?.(x, z)).find(y => y !== undefined);
    expect(height).toBeCloseTo(hit.point.y, 3);
    return hit.point.y;
  };
  const floor = ground(322, -102);
  for (const [x, z] of [[-213, -171], [344, 537], [239, -938], [982, 135]])
    expect(ground(x, z)).toBeGreaterThan(floor + 14);
  expect(ground(823, -151)).toBeLessThan(0);
  for (const [x, z] of [[648, -151], [998, -151], [823, -491], [823, 189]]) expect(ground(x, z)).toBeGreaterThan(0);
  for (const mesh of meshes) mesh.geometry.dispose();
  material.dispose();
});

it('keeps both wheels on paving on the left through the S to the back straight', () => {
  expect(t.pit.side).toBe(1);
  expect(t.pit.s3).toBeGreaterThan(t.corners[2].s1);
  const road = t.pitRoad!;
  let hint = -1, last = -1;
  for (let q = 15; q < road.n - 80; q++) {
    const { s, i, d } = t.project(road.x[q], road.z[q], hint);
    hint = i;
    if (last >= 0) expect((s - last + t.length) % t.length).toBeLessThan(9);
    last = s;
    if (t.pitWallAt(s)) expect(d).toBeGreaterThan(t.pitWallD(s) + 2);
    const [lo, hi] = t.corridor(s, d, [0, 0]);
    expect(Math.min(d - lo, hi - d), String(s)).toBeGreaterThan(2);
    for (const w of [-0.9, 0.9]) expect(t.surfaceAt(s, d + w), String(s)).not.toBeOneOf([Surface.Grass, Surface.Gravel]);
  }
});

it('renders continuous asphalt at the driving height across the entry and exit', () => {
  const meshes = buildRibbon(t, prepareRibbon(t), 100, 4).map(chunk => new Mesh(chunk.geometry));
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 3);
  for (let s = t.pit.s0; s < t.length + t.pit.s3; s += 2) {
    const p = t.at(s, t.pitPathD(s));
    ray.ray.origin.set(p.x, p.y + 1, p.z);
    const hit = ray.intersectObjects(meshes, false)[0];
    expect(hit, String(s)).toBeDefined();
    expect(Math.abs(hit.point.y - p.y), String(s)).toBeLessThan(0.08);
  }
});

it('enters the rotating championship calendar', () => {
  const ids = CIRCUITS.map(c => c.id), tours: string[][] = [];
  for (let year = 2027; year <= 2032; year++) tours.push(calendar(ids, year, 7, tours));
  expect(tours.flat()).toContain(circuitId);
});

it.each([3, fullLaps(t.length)])('services all 20 cars called together in a %i-lap GP', laps => {
  const track = new Track(circuitById(circuitId), laps === 3);
  const race = new RaceSession(track, makeRaceConfig({ circuitId, cars: 20, laps, seed: 3, weather: 'dry',
    difficulty: 1, players: humanPlayers('m'), ...tyresFor(laps, track) }));
  expect(race.light).toBe(laps === 3);
  expect(race.long).toBe(laps === 71);
  expect(track.pitLimitKmh).toBe(laps === 3 ? 130 : 80);
  expect(race.cars).toHaveLength(20);
  const hands = humanHooks('m'), walls: number[] = [], returned = new Set<number>();
  const events = race.cars.map(() => [] as string[]);
  const offPavement = new Set<number>();
  let peak = 0, inside = 0;
  race.events.on('pitEntry', ({ car }) => {
    events[car].push('entry');
    peak = Math.max(peak, ++inside);
  });
  race.events.on('pitStop', ({ car, compound }) => events[car].push(compound));
  race.events.on('wall', e => { if (!returned.has(e.car)) walls.push(e.car); });
  race.events.on('pitExit', ({ car }) => {
    events[car].push('exit');
    inside--;
    returned.add(car);
    const c = race.cars[car];
    expect(Math.abs(c.d)).toBeLessThan(track.half(track.idx(c.s)));
    expect(c.speed).toBeGreaterThan(8);
  });
  race.roll(race.cars.map((c, i) => ({ id: c.id, s: 3580 - i * 12, d: 0, speed: 48, dist: 3580 - i * 12 })));
  race.beginStart();
  const want = race.cars.map(c => c.compound === 'M' ? 'S' : 'M');
  for (const c of race.cars) race.requestPit(c.id, true, want[c.id]);
  for (let k = 0; k < 150 * 120 && returned.size < 20; k++) {
    hands.before?.(race, 1 / 120);
    race.step(1 / 120);
    for (const c of race.cars) {
      if (!events[c.id].length || returned.has(c.id)) continue;
      if (c.surf.includes(Surface.Grass) || c.surf.includes(Surface.Gravel)) offPavement.add(c.id);
    }
  }
  expect(peak).toBe(20);
  expect(inside).toBe(0);
  expect([...offPavement]).toEqual([]);
  expect(walls).toEqual([]);
  expect(returned.size).toBe(20);
  for (const c of race.cars) {
    expect(events[c.id]).toEqual(['entry', want[c.id], 'exit']);
    expect(c.pit.stops).toBe(1);
    expect(c.compound).toBe(want[c.id]);
    expect(c.pit.phase).toBe('none');
    expect(c.retired).toBe(false);
  }
}, 120000);
