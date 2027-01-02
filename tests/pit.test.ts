import { expect, it } from 'vitest';
import { loopDelta } from '../src/core/math';
import { fullLaps } from '../src/data/lengths';
import { TEAMS } from '../src/data/teams';
import { CAR } from '../src/sim/spec';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { CIRCUITS } from '../src/track/circuits';
import { Surface, Track } from '../src/track/track';

for (const def of CIRCUITS) for (const limit of [130, 80]) {
  it(`${def.id} pit entry, tyre service and rejoin at ${limit} km/h`, () => {
    const t = new Track(def, limit === 130), p = t.pit;
    const crowded = def.id === 'monza';
    const race = new RaceSession(t, makeRaceConfig({
      circuitId: def.id, laps: limit === 130 ? 3 : fullLaps(t.length),
      cars: crowded ? 20 : 3, grid: 1, seed: 8, weather: 'dry',
      field: crowded ? ['yoon'] : undefined,
    }));
    expect(t.pitLimitKmh).toBe(limit);
    if (crowded) expect(race.cars[1].team.id).toBe(race.cars[0].team.id);
    const stats = race.cars.map(() => ({ events: [] as string[], grass: 0, wall: 0, clearance: Infinity, peak: 0 }));
    race.roll(race.cars.map((c, id) => {
      const s = p.s0 - 36 - (crowded ? 10 : 22) * id, i = t.idx(s);
      return { id, s, dist: s, d: t.line[i], speed: Math.min(77, t.vRef[i] * 0.94) };
    }));
    for (const c of race.cars) race.requestPit(c.id, true, 'H');
    race.events.on('pitEntry', ({ car }) => stats[car].events.push('entry'));
    race.events.on('pitStop', ({ car }) => {
      const c = race.cars[car], box = p.boxS[TEAMS.findIndex(q => q.id === c.team.id)];
      expect(Math.abs(loopDelta(box, c.s, t.length))).toBeLessThan(1);
      expect(Math.abs(c.d - p.side * p.boxD)).toBeLessThan(.12);
      expect(Math.abs(c.relYaw)).toBeLessThan(.015);
      expect(c.speed).toBeLessThan(0.1);
      stats[car].events.push('stop');
    });
    race.events.on('pitExit', ({ car }) => {
      const c = race.cars[car];
      expect(Math.abs(c.d)).toBeLessThan(t.half(t.idx(c.s)));
      expect(c.speed).toBeGreaterThan(8);
      stats[car].events.push('exit');
    });
    // After handover the test player has no steering input.
    race.events.on('wall', ({ car }) => { if (!stats[car].events.includes('exit')) stats[car].wall++; });
    let nearest = Infinity;
    race.beginStart();
    for (let k = 0; k < 110 * 120 && stats.some(a => !a.events.includes('exit')); k++) {
      race.step(1 / 120);
      for (const c of race.cars) {
        const a = stats[c.id];
        if (!a.events.length || a.events.includes('exit')) continue;
        if (crowded) for (const other of race.cars) {
          if (other.id >= c.id || Math.abs(c.d - other.d) > 2 || other.pit.phase === 'none') continue;
          nearest = Math.min(nearest, Math.hypot(c.x - other.x, c.z - other.z));
        }
        if (c.surf.includes(Surface.Grass)) a.grass++;
        if (t.pitWallAt(c.s)) a.clearance = Math.min(a.clearance, c.d * p.side - t.pitWallD(c.s));
        if (t.inPitRange(c.s, p.s1, p.s2)) a.peak = Math.max(a.peak, c.speed * 3.6);
      }
    }
    for (const c of race.cars) {
      const a = stats[c.id];
      expect(a.events).toEqual(['entry', 'stop', 'exit']);
      expect(c.compound).toBe('H');
      expect(a.wall).toBe(0);
      expect(a.grass).toBe(0);
      expect(a.clearance).toBeGreaterThan(1);
      if (crowded) expect(a.peak).toBeLessThan(limit + 1);
    }
    if (crowded) expect(nearest).toBeGreaterThan(5);
    expect(Math.max(...stats.map(a => a.peak))).toBeGreaterThan(limit - 4);
  }, 60000);
}

// Keep the mixed player/AI checks above. A full AI grid has a different box
// order, including a stopped queue behind the first Valfagne box (seed 1).
for (const def of CIRCUITS) for (const limit of [130, 80]) {
  const conditions = def.id === 'spa' || def.id === 'interlagos' || (limit === 130 && ['marea', 'eisental', 'silverstone'].includes(def.id)) ? ['dry', 'rain'] as const : ['dry'] as const;
  for (const weather of conditions) it(`${def.id} services all 20 AI cars on one pit call at ${limit} km/h in ${weather}`, () => {
    const t = new Track(def, limit === 130);
    const race = new RaceSession(t, makeRaceConfig({
      circuitId: def.id, laps: limit === 130 ? 3 : fullLaps(t.length),
      players: [], cars: 20, weather, seed: 1, grid: 1,
    }));
    expect(race.cars).toHaveLength(20);
    race.roll(race.cars.map(({ id }) => {
      const s = t.pit.s0 - 36 - 10 * id, i = t.idx(s);
      return { id, s, dist: s, d: t.line[i], speed: Math.min(35, t.vRef[i] * 0.94) };
    }));
    const events = race.cars.map(() => [] as string[]);
    race.events.on('wall', ({ car }) => {
      const c = race.cars[car], u = t.rel(c.s);
      if (weather === 'rain' && c.pit.phase === 'exit') events[car].push('wall at exit');
      if (c.pit.phase === 'lane' && u >= t.garageOpening.from && u <= t.garageOpening.to) {
        events[car].push('wall at garage');
      }
    });
    race.events.on('pitEntry', ({ car }) => events[car].push('entry-' + race.cars[car].lap));
    race.events.on('pitStop', ({ car, compound }) => events[car].push(compound));
    race.events.on('pitExit', ({ car }) => events[car].push('exit'));
    for (const c of race.cars) race.requestPit(c.id, true, 'H');
    race.beginStart();
    let closest = Infinity, inline = Infinity;
    for (let k = 0; k < 150 * 120 && events.some(e => !e.includes('exit')); k++) {
      race.step(1 / 120);
      // Cars on the same path must not pass through one another. Resolve
      // distances in the car's frame so a separate stall is not a follower.
      for (const c of race.cars) {
        if (c.pit.phase !== 'lane' && c.pit.phase !== 'entry') continue;
        const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
        for (const o of race.cars) {
          if (o.id >= c.id || (o.pit.phase !== 'lane' && o.pit.phase !== 'entry')) continue;
          const x = o.x - c.x, z = o.z - c.z;
          if (Math.abs(x*cos - z*sin) < CAR.halfWidth * 2) inline = Math.min(inline, Math.abs(x*sin + z*cos));
        }
      }
      if (def.id !== 'interlagos') continue;
      // Check real passing cars, including their yaw when merging from
      // neighbouring stalls. pit-crew.test.ts measures the posed envelope.
      for (const box of race.cars) {
        if (box.pit.phase !== 'box' && box.pit.phase !== 'release') continue;
        const sin = Math.sin(box.yaw), cos = Math.cos(box.yaw);
        for (const other of race.cars) {
          if (box === other) continue;
          const x = other.x - box.x, z = other.z - box.z;
          if (Math.abs(x*sin + z*cos) > 6) continue;
          const side = Math.abs(x*cos - z*sin);
          const yaw = Math.abs(Math.sin(other.yaw - box.yaw));
          closest = Math.min(closest, side - CAR.halfWidth - yaw * CAR.noseX);
        }
      }
    }
    expect(inline).toBeGreaterThanOrEqual(CAR.noseX + CAR.tailX);
    if (def.id === 'interlagos') {
      expect(closest).toBeLessThan(Infinity);
      expect(closest).toBeGreaterThan(2.95);
    }
    for (const c of race.cars) {
      expect(events[c.id], `car ${c.id} in ${c.pit.phase} at ${Math.round(c.s)} m`).toEqual(['entry-0', 'H', 'exit']);
      expect(c.pit.stops).toBe(1);
      expect(c.compound).toBe('H');
    }
  }, 60000);
}

// A whole light race, everybody called in on the second lap: where the first box lies right behind the entry, the second car
// of a team could end up on top of the first. Then the two waited for each other, and the queue behind them, until the flag.
it.each([['marea', 1], ['marea', 5], ['hanbit', 1], ['eisental', 5], ['sarab', 5]] as const)('%s lets everybody out again after one pit call in the race (seed %i)', (id, seed) => {
  const t = new Track(CIRCUITS.find((c) => c.id === id)!, true), laps = 5;
  const race = new RaceSession(t, makeRaceConfig({ circuitId: id, laps, cars: 20, players: [], weather: 'dry', seed, difficulty: 1, ...tyresFor(laps, t) }));
  const asked = new Set<number>(), out = new Set<number>(); race.events.on('pitExit', ({ car }) => out.add(car)); race.beginStart();
  for (let k = 0; k < 300 * 120 && out.size < 20; k++) {
    for (const c of race.cars) if (!asked.has(c.id) && c.lap === 1 && c.s > t.length * 0.5 && c.pit.phase === 'none') { asked.add(c.id); race.requestPit(c.id, true, c.compound === 'M' ? 'S' : 'M'); }
    race.step(1 / 120);
  }
  expect(race.cars.filter((c) => !out.has(c.id)).map((c) => `${c.id} ${c.pit.phase} at ${Math.round(c.s)} m`)).toEqual([]);
}, 60000);

// Only cars that had not asked for the pits were pulled out of the gravel: the others stayed there for the rest of the race.
it.each(['silverstone', 'monza', 'suzuka'])('%s helps a car out of the gravel that is on its way to the pits', (id) => {
  const t = new Track(CIRCUITS.find((c) => c.id === id)!, true); let s = 0, d = 0;
  for (let i = 300; i < t.n && !d; i++) for (const side of [1, -1]) { const q = side * (t.half(i) + 7); if (!d && [0, 10, 20].every((k) => t.surfaceAt((i + k) * t.ds, q) === Surface.Gravel) && Math.abs(q) < (side > 0 ? t.wallL[i] : t.wallR[i]) - 3) { s = i * t.ds; d = q; } }
  expect(d, 'no gravel found').not.toBe(0);
  const race = new RaceSession(t, makeRaceConfig({ circuitId: id, laps: 3, cars: 2, players: [], weather: 'dry', seed: 1 }));
  race.roll([{ id: 0, s, dist: s, d, speed: 0 }, { id: 1, s: s + 1500, dist: s + 1500, d: 0, speed: 40 }]); race.requestPit(0, true, 'H'); race.beginStart();
  for (let k = 0; k < 20 * 120; k++) race.step(1 / 120);
  expect(race.cars[0].offTrack).toBe(false); expect(race.cars[0].speed).toBeGreaterThan(15);
}, 30000);

// The short rolling grid above starts after the last bend. Enter it at
// racing speed to exercise the actual handover to the Monza pit guide.
it.each(['dry', 'rain'] as const)('Querceto stays on pavement through pit entry in %s', weather => {
  const t = new Track(CIRCUITS.find(d => d.id === 'monza')!, true);
  const race = new RaceSession(t, makeRaceConfig({
    circuitId: 'monza', players: [], cars: 2, laps: 3, weather, seed: 1,
  }));
  const s = 4950;
  race.roll([{ id: 0, s, dist: s, d: t.line[t.idx(s)], speed: 65 },
    { id: 1, s: 3000, dist: 3000, d: 0, speed: 40 }]);
  const c = race.cars[0];
  race.requestPit(0, true, 'H');
  race.beginStart();
  let jump = 0, grass = 0, walls = 0;
  race.events.on('wall', e => { if (!e.car) walls++; });
  for (let k = 0; k < 90 * 120 && c.pit.phase !== 'none'; k++) {
    const x = c.x, z = c.z;
    race.step(1 / 120);
    jump = Math.max(jump, Math.hypot(c.x - x, c.z - z));
    if (c.surf.includes(Surface.Grass) || c.surf.includes(Surface.Gravel)) grass++;
  }
  expect([c.pit.phase, c.pit.stops, walls, grass]).toEqual(['none', 1, 0, 0]);
  expect(jump).toBeLessThan(1);
}, 60000);

it('rolls off wet gravel on slicks without jumping to the pit road', () => {
  const t = new Track(CIRCUITS.find(d => d.id === 'monza')!);
  const race = new RaceSession(t, makeRaceConfig({
    circuitId: 'monza', players: [], cars: 2, laps: 3, weather: 'rain', seed: 1,
  }));
  race.roll([{ id: 0, s: 5050, dist: 5050, d: 10, speed: 0 },
    { id: 1, s: 3000, dist: 3000, d: 0, speed: 40 }]);
  const c = race.cars[0];
  race.requestPit(0, true, 'H');
  race.beginStart();
  c.pit.phase = 'entry';
  c.compound = 'M';
  let jump = 0;
  for (let k = 0; k < 35 * 120 && c.pit.phase === 'entry'; k++) {
    const x = c.x, z = c.z;
    race.step(1/120);
    jump = Math.max(jump, Math.hypot(c.x-x,c.z-z));
  }
  expect(jump).toBeLessThan(1);
  expect(c.pit.phase).toBe('lane');
}, 60000);
