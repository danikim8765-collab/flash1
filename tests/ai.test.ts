import { describe, expect, it } from 'vitest';
import { RaceSession } from '../src/sim/session';
import { RaceEngineer } from '../src/sim/engineer';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { steerToward } from '../src/sim/follow';
import { CIRCUITS } from '../src/track/circuits';
import { humanHooks, humanPlayers } from '../tools/ai-humans';
import { runRace, trackOf } from '../tools/ai-recorder';

const LONG = 120_000;

// The promise: twenty drivers who race each other, not a train and not a demolition derby.
describe.each(CIRCUITS.map((c) => [c.id] as const))('%s', (id) => {
  it('three laps: everybody gets round, places change hands, nobody queues up or parks', () => {
    const { stats: r } = runRace({ circuitId: id, laps: 3, seed: 5, difficulty: 1 });
    expect(r.cars.filter((c) => !c.dnf && c.finish > 0).length).toBeGreaterThanOrEqual(17);
    expect(r.stuck).toBe(0);
    expect(r.pitCrash).toBe(0);
    expect(r.passes).toBeGreaterThanOrEqual(6);
    expect(r.train).toBeLessThan(0.25);
    // over many races 0.03 to 0.05 of the time is spent in chains; one race alone may lie a little above
    expect(r.chain).toBeLessThan(0.07);
    expect(r.contacts).toBeLessThan(1.6);
  }, LONG);

  // Reported from the real game: the player touched a car from behind at the start and it crawled along for five seconds.
  it.each([[0.1, 0], [1.9, 0], [-1.9, 0], [1.9, 1], [-1.9, 1]])('never lifts for a car pushing its tail (offset %s, neighbour %s)', (off, neighbour) => {
    const run = (pushed: boolean) => {
      const track = trackOf(id), s = new RaceSession(track, makeRaceConfig({ circuitId: id, cars: 4, laps: 3, seed: 11, weather: 'dry', players: [defaultPlayer()] }));
      s.beginStart();
      while (s.phase !== 'race') s.step(1 / 120);
      for (let k = 0; k < 120 * 6; k++) s.step(1 / 120); // everybody is rolling and the start is over
      const me = s.playerCar(0)!, ai = s.vehicles.filter((v) => v !== me), s0 = track.drs[track.drs.length - 1].s0, near = pushed && neighbour;
      ai[0].place(track, s0, 0, 20); s.drivers[ai[0].st.id]!.launch(); me.place(track, pushed ? s0 - 5.3 : s0 - 900, off, 21);
      ai[1].place(track, near ? s0 - 3 : s0 + 1500, near ? -Math.sign(off) * 2.6 : 0, 20); ai[2].place(track, s0 + 1700, 0, 40); s.drivers[ai[1].st.id]!.launch(); // launch() takes the lane from where the car stands
      let lift = 0, worst = 0;
      for (let k = 0; k < 120 * 4; k++) {
        s.setControls(0, { steer: steerToward(me, track, () => off, 0), throttle: pushed ? 1 : 0, brake: 0, boost: false, drs: false, shift: 0 });
        s.step(1 / 120);
        lift = ai[0].ctl.throttle < 0.3 ? lift + 1 / 120 : 0; worst = Math.max(worst, lift);
      }
      return { worst, speed: ai[0].st.speed };
    };
    const free = run(false), r = run(true);
    expect(r.worst).toBeLessThan(1);
    expect(r.speed).toBeGreaterThan(free.speed * 0.9);
  });
});

it('the race engineer talks, and does not repeat himself like a parrot', () => {
  const said: string[] = [], hk = humanHooks('p'); let eng: RaceEngineer;
  runRace({ circuitId: 'marea', weather: 'dynamic', laps: 3, seed: 3, difficulty: 1, players: humanPlayers('p') }, {
    setup: (s) => { eng = new RaceEngineer(s, 0); s.events.on('radio', (e) => said.push(e.text)); },
    before: (s, dt) => { hk.before?.(s, dt); eng.update(dt); },
  });
  expect(said.length).toBeGreaterThan(8);
  expect(new Set(said).size).toBeGreaterThan(said.length * 0.75);
  for (const t of said) { expect(t).not.toMatch(/[{}]|undefined|NaN/); }
}, LONG);
