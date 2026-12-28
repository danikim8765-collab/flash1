import { describe, expect, it } from 'vitest';
import { MISSIONS, MissionRun, payout } from '../src/sim/mission';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { newCareer, upgrade } from '../src/game/career';
import { createSeason, seasonCredits } from '../src/game/season';
import { dress } from '../src/data/look';
import { TEAMS } from '../src/data/teams';

const track = new Track(circuitById('beodeul'));
function job(id: string) {
  const m = MISSIONS.find((m) => m.id === id)!;
  const session = new RaceSession(track, makeRaceConfig({ ...m, mode: 'mission', seed: 274 }));
  return new MissionRun(session, m);
}
function finish(run: MissionRun, seconds = 50) {
  run.car.lap = run.mission.laps;
  run.car.finished = true;
  run.standing.finishTime = seconds;
  run.after(1 / 120);
  return run.result!.medal;
}

describe('mission objectives', () => {
  it('checks each rival only once, excludes the pit lane, and requires the finish', () => {
    const r = job('rain');
    const [a, b, c, d] = r.session.cars;
    r.car.dist = 100;
    for (const rival of r.session.cars) if (rival !== r.car) rival.dist = 150;
    a.dist = 80;
    b.dist = 90;
    c.dist = 90;
    c.pit.phase = 'lane';
    r.after(0.1);
    a.dist = 120;
    r.after(0.1);
    a.dist = 80;
    c.pit.phase = 'none';
    r.after(0.1);
    expect(r.status).toContain('2 / 3');
    d.dist = 80;
    r.car.offTrack = true;
    r.after(0.1);
    r.car.offTrack = false;
    r.after(0.1);
    expect(r.status).toContain('2 / 3');
    d.dist = 110;
    r.after(0.1);
    d.dist = 80;
    r.after(0.1);
    expect(r.status).toContain('목표 달성');
    expect(r.result).toBeNull();
    expect(finish(r)).toBe('gold');
  });
  it('does not count a cancelled pit call', () => {
    const r = job('pit');
    r.session.requestPit(r.car.id, true);
    r.session.requestPit(r.car.id, false);
    r.car.lap = 1;
    r.after(0.1);
    expect(r.result?.medal).toBeNull();
  });
  it('penalties count towards the deadline and a missed objective cannot pay', () => {
    const r = job('clean');
    r.standing.penalty = 5;
    expect(finish(r, 50)).toBe('silver');
    expect(finish(job('clean'), 73)).toBeNull();
    const hit = job('clean');
    hit.session.events.emit('trackLimits', { car: hit.car.id, count: 1 });
    expect(finish(hit)).toBeNull();
    const tyre = job('tyres');
    tyre.car.wear[3] = 0.465;
    expect(finish(tyre)).toBeNull();
    expect(finish(job('battery'))).toBeNull();
    expect(finish(job('pit'))).toBeNull();
    expect(finish(job('podium'))).toBeNull();
  });
  it('requires real boost time, not a pressed button, and rewards higher medals', () => {
    const r = job('battery');
    r.car.boosting = true;
    r.after(12);
    r.car.boosting = false;
    expect(finish(r)).toBe('gold');
    expect(payout(r.mission, 'gold')).toBeGreaterThan(payout(r.mission, 'silver'));
  });
});

describe('garage', () => {
  it('carries over the old crew, credits partial progress and caps purchases', () => {
    const s = createSeason(defaultPlayer(), 1, 5);
    s.results.push({ circuitId: 'beodeul', order: ['player0'] });
    const c = newCareer(s, {});
    expect(c.levels.crew).toBe(1);
    expect(c.credits).toBe(146);
    c.credits = 5000;
    for (let i = 0; i < 3; i++) expect(upgrade(c, 'crew')).toBe(true);
    const before = c.credits;
    expect(upgrade(c, 'crew')).toBe(false);
    expect(c.credits).toBe(before);
    expect(s.results).toHaveLength(1);
  });
  it.each(['gp', 'timetrial', 'duel', 'school', 'practice', 'mission', 'season'] as const)(
    '%s respects the performance boundary',
    (mode) => {
      const p = defaultPlayer();
      const session = (level: number) =>
        new RaceSession(
          track,
          makeRaceConfig({
            mode,
            circuitId: 'beodeul',
            seed: 34,
            cars: 2,
            players: [{ ...p, crew: level, tyres: level, power: level }, ...(mode === 'duel' ? [defaultPlayer(1)] : [])],
          }),
        );
      const v = session(99).playerCar(0)!,
        base = session(0).playerCar(0)!,
        eligible = mode === 'season' || mode === 'mission';
      for (const level of [1, 2, 3, 99]) {
        const car = session(level).playerCar(0)!;
        expect(car.enginePowerAt(210 / 3.6) / base.perf.power).toBeCloseTo(eligible ? 1 + Math.min(level, 3) * .03 : 1);
        for (const kmh of [0, 150, 260, 300]) expect(car.enginePowerAt(kmh / 3.6)).toBe(base.perf.power);
      }
      expect(v.wearRate).toBeCloseTo(eligible ? 0.76 : 1);
      if (mode === 'duel' || mode === 'timetrial') expect(v.perf.power).toBe(1);
    },
  );
  it('never paints the AI teammate or changes performance', () => {
    const team = TEAMS[0],
      copy = structuredClone(team),
      red = dress(team, { paint: '#ff0000', helmet: '#00ff00', wheel: '' });
    expect(team).toEqual(copy);
    expect(red.primary).toBe('#ff0000');
    expect(red.drivers[0].helmet[0]).toBe('#00ff00');
    expect(red.power).toBe(team.power);
  });
});

it('pays for target duration and restores full rewards after a different win', () => {
  for (const m of MISSIONS) {
    const gold = payout(m, 'gold');
    expect(payout(m, 'gold', m.id)).toBeLessThanOrEqual(gold * .25 + 1);
    expect(payout(m, 'gold', 'other')).toBe(gold);
    expect(gold / m.times[0]).toBeLessThan(3.2);
  }
  expect(payout(MISSIONS[1], 'bronze')).toBeGreaterThan(payout(MISSIONS[0], 'bronze'));
});

it('rewards completed season laps and the player’s classified points only', () => {
  const race = new RaceSession(track, makeRaceConfig({ mode: 'season', circuitId: 'beodeul', laps: 5, grid: 2, cars: 2 }));
  const car = race.playerCar(0)!.st;
  const points = [25, 18];
  car.lap = 5;
  expect(seasonCredits(race, points)).toBe(0);
  car.finished = true;
  expect(seasonCredits(race, points)).toBe(229);
  race.standings.reverse();
  expect(seasonCredits(race, points)).toBe(250);
  car.retired = true;
  expect(seasonCredits(race, points)).toBe(0);
});
