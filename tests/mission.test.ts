import { describe, expect, it } from 'vitest';
import { AGAIN, CUT, MISSIONS, MissionRun, medalOf, missionById, payout, ranks, scoreOf } from '../src/sim/mission';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig, missionConfig } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { memoryShelf, useShelf } from '../src/game/docs';
import { missionResult, newCareer, train } from '../src/game/career';
import { payFor } from '../src/data/lengths';
import { createSeason, raceRewards } from '../src/game/season';
import { dress } from '../src/data/look';
import { TEAMS } from '../src/data/teams';

const track = new Track(circuitById('beodeul'));
function job(id: string) {
  const m = missionById(id);
  const session = new RaceSession(m.circuitId === 'beodeul' ? track : new Track(circuitById(m.circuitId)), missionConfig(m, defaultPlayer()));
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
    expect(r.live.pips).toEqual([2, 3]);
    d.dist = 80;
    r.car.offTrack = true;
    r.after(0.1);
    r.car.offTrack = false;
    r.after(0.1);
    expect(r.live.pips).toEqual([2, 3]);
    d.dist = 110;
    r.after(0.1);
    d.dist = 80;
    r.after(0.1);
    expect(r.live.pips).toEqual([3, 3]);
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
    useShelf(memoryShelf());
    expect(c.potential.crew).toBe(0);
    expect(c.credits).toBe(146 + 140);
    c.points = 5000;
    for (let i = 0; i < 9; i++) expect(train(c, 'crew')).toBe(true);
    const before = c.points;
    expect(train(c, 'crew')).toBe(false);
    expect(c.points).toBe(before);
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
            players: [{ ...p, crew: level, tyres: level }, ...(mode === 'duel' ? [defaultPlayer(1)] : [])],
          }),
        );
      const v = session(99).playerCar(0)!,
        base = session(0).playerCar(0)!,
        eligible = mode === 'season' || mode === 'mission' || mode === 'gp';
      for (const kmh of [0, 150, 260, 300]) expect(v.enginePowerAt(kmh / 3.6)).toBe(base.perf.power);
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

it('pays in full for a better medal and only a part for one that is there', () => {
  for (const m of MISSIONS) {
    const [g, s, b] = ranks.map((r) => payout(m, r));
    expect(g).toBeGreaterThan(s); expect(s).toBeGreaterThan(b);
    expect(payout(m, 'gold', 'silver')).toBe(g);
    expect(payout(m, 'silver', 'gold')).toBeLessThanOrEqual(s * AGAIN + 5);
    // nobody gets rich by driving the short ones over and over
    expect(payout(m, 'gold', 'gold') / m.span).toBeLessThan(1.1);
  }
  useShelf(memoryShelf());
  const c = newCareer(null, {}), m = missionById('podium');
  expect(missionResult(c, m, 'silver', { time: 190, score: 2 })).toMatchObject({ earned: payout(m, 'silver'), best: false });
  expect(missionResult(c, m, 'gold', { time: 195, score: 1 })).toMatchObject({ earned: payout(m, 'gold'), best: true });
  expect(missionResult(c, m, 'bronze', { time: 180, score: 3 })).toMatchObject({ earned: payout(m, 'bronze', 'gold'), best: false });
  expect(c.missions.podium).toBe('gold'); expect(c.times.podium).toBe(1);
});

it('pays for the distance driven and the classified points, in a season race and in a Grand Prix alone', () => {
  const race = new RaceSession(track, makeRaceConfig({ mode: 'season', circuitId: 'beodeul', laps: 5, grid: 2, cars: 2 }));
  const car = race.playerCar(0)!.st, points = [25, 18], ref = track.refLap;
  car.lap = 5;
  expect(raceRewards(race, points)).toEqual({ earned: payFor(5, ref, 0), training: 0 });
  car.finished = true;
  expect(raceRewards(race, points)).toEqual({ earned: payFor(5, ref, 18), training: payFor(5, ref, 18) });
  race.standings.reverse();
  expect(raceRewards(race, points)).toEqual({ earned: payFor(5, ref, 25), training: payFor(5, ref, 25) });
  // out on lap three: the two laps are paid, the result is not
  car.retired = true; car.lap = 2;
  expect(raceRewards(race, points)).toEqual({ earned: payFor(5, ref, 0, 2), training: 0 });
  race.config.mode = 'duel'; expect(raceRewards(race, points)).toEqual({ earned: 0, training: 0 });
  // an hour pays like an hour: ten times six minutes
  expect(payFor(50, 80, 10) / payFor(5, 80, 10)).toBeGreaterThan(9); expect(payFor(50, 80, 10) / payFor(5, 80, 10)).toBeLessThan(11);
});

describe('races with a twist', () => {
  it('most of them are against others, on every circuit, in three steps', () => {
    expect(MISSIONS.filter((m) => m.cars > 1).length).toBeGreaterThanOrEqual(11);
    expect(new Set(MISSIONS.map((m) => m.circuitId)).size).toBe(6);
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    for (const t of [0, 1, 2]) expect(MISSIONS.filter((m) => m.tier === t)).toHaveLength(5);
  });
  it('medals follow whatever is measured', () => {
    expect(medalOf(missionById('podium'), 2)).toBe('silver'); expect(medalOf(missionById('podium'), 4)).toBeNull();
    expect(medalOf(missionById('traffic'), 99)).toBe('gold'); expect(medalOf(missionById('traffic'), 0)).toBeNull();
    expect(medalOf(missionById('ace'), 0.2)).toBe('silver');
    expect(scoreOf(missionById('traffic'), { time: 60, score: 9 })).toBeLessThan(scoreOf(missionById('traffic'), { time: 60, score: 8 }));
  });
  it('rolls in together and hands over after the countdown', () => {
    const r = job('traffic'), s = r.session, me = s.playerCar(0)!, gap = s.cars.map((c) => c.dist - r.car.dist);
    s.beginStart(); expect(s.phase).toBe('race'); expect(r.drives(me)).toBe(true); expect(r.count).toBe(3);
    for (let i = 0; i < 120 * 2.9; i++) s.step(1 / 120);
    s.cars.forEach((c, i) => expect(Math.abs(c.dist - r.car.dist - gap[i])).toBeLessThan(6));
    for (let i = 0; i < 30; i++) s.step(1 / 120);
    expect(r.drives(me)).toBe(false); expect(r.time).toBeGreaterThan(0); expect(r.car.speed).toBeGreaterThan(45);
  });
  it('breaks the wing before the hand-over, and that costs grip', () => {
    const r = job('wound'), s = r.session; s.beginStart(); for (let i = 0; i < 120 * 3; i++) s.step(1 / 120);
    expect(r.car.wingDamage).toBeGreaterThan(0.7); expect([...r.car.dmg.part].some((p) => p >= 1)).toBe(true); expect(r.standing.pos).toBe(1);
  });
  it('the knockout takes the last one out every time the clock runs down, and the player ends it', () => {
    const r = job('survive'), s = r.session, step = (t: number) => { s.time += t; r.after(t); };
    s.time = 1; s.phase = 'race'; const before = s.standings.map((q) => q.car);
    step(CUT.first); expect([...r.out]).toEqual([before.filter((id) => id !== r.car.id).at(-1)]); expect(s.cars[[...r.out][0]].retired).toBe(true); expect(r.result).toBeNull();
    const q = s.standings, me = q.findIndex((x) => x.car === r.car.id), run = q.filter((x) => !s.cars[x.car].retired).length; q.splice(run - 1, 0, ...q.splice(me, 1)); q.forEach((x, i) => (x.pos = i + 1));
    step(CUT.every); expect(r.result).toMatchObject({ medal: null, score: run });
  });
  it('the dash ends at the first corner, not at the flag', () => {
    const r = job('launch'); r.car.lap = 0; r.car.dist = r.mission.to! + 1; r.session.time = 12; r.standing.pos = 2; r.after(1 / 120); expect(r.result?.medal).toBe('gold');
  });
});

it('pays training only for driving, with sponsorship affecting gold alone', () => {
  useShelf(memoryShelf());
  const c = newCareer(null, {}), m = missionById('podium');
  c.potential.sponsor = 9;
  const first = payout(m, 'gold'), again = payout(m, 'gold', 'gold');
  for (const training of [first, again]) {
    expect(missionResult(c,m,'gold',{ time: 180, score: 1 })).toMatchObject({ training, earned: Math.round(training * 1.18) });
  }
  expect(c.points).toBe(first + again);
  expect(c.credits).toBeGreaterThan(c.points);
  const race = new RaceSession(track, makeRaceConfig({ mode: 'gp', circuitId: 'beodeul', laps: 3, cars: 1,
    players: [{ ...defaultPlayer(), potential: c.potential }] }));
  const car = race.playerCar(0)!.st;
  car.lap = 3; car.finished = true;
  const finish = raceRewards(race, [0]), win = raceRewards(race, [25]);
  expect(finish.training).toBeGreaterThanOrEqual(25);
  expect(win.training).toBeGreaterThan(finish.training);
  expect(win.earned).toBe(Math.round(win.training * 1.18));
  for (const mode of ['duel','timetrial','school','mission','practice'] as const) {
    race.config.mode = mode;
    expect(raceRewards(race,[25])).toEqual({ earned: 0, training: 0 });
  }
});
