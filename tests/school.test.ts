import { describe, expect, it } from 'vitest';
import { wrapAngle } from '../src/core/math';
import { emptyControls } from '../src/core/types';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { coachShift, LESSONS, LessonRun, SCHOOL } from '../src/sim/school';
import { Rewind } from '../src/sim/rewind';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer } from '../src/sim/setup';
import { PLAYER_ASSISTS } from '../src/sim/vehicle';
import { pedalToward, steerToward } from '../src/sim/follow';
import { gearLap } from '../tools/gears';
import { PRESET, presetAssists, presetOf } from '../src/ui/settings';
import { attend, lessonSession, schoolTrack, STUDENTS } from '../tools/school';

const rank = { gold: 3, silver: 2, bronze: 1 } as const, val = (m: keyof typeof rank | null) => (m ? rank[m] : 0);

describe('driving school', () => {
  it.each(LESSONS)('$id: hands over a settled car that coasts straight for a second, including after restart', ({ id }) => {
    const run = lessonSession(id), c = run.v.st, idle = emptyControls();
    const tick = () => { run.s.setControls(0, idle); run.s.step(1 / 120); };
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) run.restart();
      let yaw = c.yaw;
      for (let i = 0; i < 600 && run.phase === 'roll'; i++) { yaw = c.yaw; tick(); }
      // A one-frame snap to the right heading would also pass the coast check.
      expect(Math.abs(wrapAngle(c.yaw - yaw))).toBeLessThan(0.005);
      expect(run.phase).toBe('drive');
      expect(run.drives(run.v)).toBe(false);
      expect(Math.abs(c.relYaw)).toBeLessThan(0.01);
      expect(Math.abs(c.r)).toBeLessThan(0.02);
      expect(Math.abs(c.v)).toBeLessThan(0.1);
      expect(Math.abs(c.steerAngle)).toBeLessThan(0.005);
      expect(Math.abs(run.v.ctl.steer)).toBeLessThan(0.02);
      const d = c.d, start = run.p;
      let drift = 0;
      for (let i = 0; i < 120; i++) {
        tick();
        drift = Math.max(drift, Math.abs(c.d - d));
      }
      expect(drift).toBeLessThan(0.5);
      expect(run.p - start).toBeGreaterThan(run.coach.u0 * 0.75);
      expect(run.out).toBe(false);
      expect(run.wall).toBe(0);
    }
  });
  it.each(LESSONS.map((l) => [l.id, l] as const))('%s: gold is within reach of the keys, a beginner gets something, and advice always comes', (id, l) => {
    const run = lessonSession(id), seeds = [11, 77, 5, 31];
    // the instructor himself is clean and uses the whole lesson
    expect(run.coach.trace.time).toBeGreaterThan(5); expect(run.coach.trace.time).toBeLessThan(25);
    for (let k = 0; k <= run.coach.trace.last; k++) expect(Math.abs(run.coach.trace.d[k])).toBeLessThan(schoolTrack().hw[0] + 1);
    const best = seeds.flatMap((seed) => attend(run, { lag: 0.05, sharp: true, pace: 0.96, shift: 0.03, spread: 0.03, seed }));
    const poor = seeds.flatMap((seed) => attend(run, { lag: 0.2, pace: 0.76, shift: 0.3, spread: 0.3, seed }));
    expect(Math.max(...best.map((g) => val(g.medal)))).toBe(3);
    const mean = (a: typeof best) => a.reduce((s, g) => s + val(g.medal), 0) / a.length;
    expect(mean(best)).toBeGreaterThan(mean(poor));
    if (l.kind !== 'pass') expect(mean(poor)).toBeGreaterThan(0);
    for (const g of [...best, ...poor]) { expect(g.advice.length).toBeGreaterThan(0); expect(g.advice.length).toBeLessThan(4); for (const a of g.advice) { expect(a.text).not.toMatch(/NaN|undefined|Infinity/); expect(a.text.endsWith('.')).toBe(false); expect(a.text.length, a.text).toBeLessThan(27); } }
  });
  it('says what went wrong with the brake', () => {
    const run = lessonSession('brake'), say = (early: number) => attend(run, { lag: 0.05, sharp: true, pace: 0.95, shift: 0, early })[0].advice.map((a) => a.text).join(' ');
    expect(say(45)).toMatch(/브레이크 \d+m 빠름/);
    expect(say(-26)).toMatch(/브레이크 \d+m 늦음|km\/h 초과/);
  });
  it('blames only what cost time: soft feet that match the instructor hear no complaint, late throttle is measured', () => {
    // pedals half way down, as on a gamepad: `late` metres of hesitation after the corner
    const soft = (id: string, late: number) => {
      const run = lessonSession(id), v = run.v, c = v.st, t = schoolTrack(), wet = run.s.weather.wetLine; let n = 0;
      while (run.phase !== 'done' && n++ < 9000) {
        const wait = late > 0 && run.p > run.w.apex - 20 && run.p < run.gasP + late, ped = pedalToward(v, run.coach.profile[t.idx(c.s + c.u * 0.06)]); v.ctl.shift = 0; if (!v.assists.autoGear) coachShift(v);
        run.s.setControls(0, { steer: steerToward(v, t, (i) => t.line[i], wet), throttle: Math.max(0, wait ? Math.min(0.15, ped) : ped), brake: Math.max(0, -ped), boost: false, drs: false, shift: v.ctl.shift }); run.s.update(1 / 120);
      }
      return run.result!;
    };
    for (const id of ['brake', 'line', 'exit', 'down', 'wet']) { const q = soft(id, 0); expect(q.medal, id).toBe('gold'); expect(q.advice.filter((a) => !a.good).map((a) => a.text), id).toEqual([]); }
    // whoever hit the wall is never told to go faster
    for (const seed of [11, 77, 5]) { const run = lessonSession('exit'), q = attend(run, { ...STUDENTS.practised, seed }, 1)[0]; if (run.wall || run.out) expect(q.advice.some((a) => a.text.includes('부족'))).toBe(false); }
    const q = soft('exit', 40), m = /가속 (\d+)m 늦음/.exec(q.advice.map((a) => a.text).join(' ')); expect(m).toBeTruthy(); expect(Math.abs(+m![1] - 40)).toBeLessThan(8);
  });
  it('headline, medal and record show the same number', () => {
    for (const seed of [11, 77, 5]) { const q = attend(lessonSession('brake'), { ...STUDENTS.expert, seed }, 1)[0], m = /^\+([\d.]+)$/.exec(q.title); if (m) { expect(q.score.toFixed(2)).toBe(m[1]); expect(q.medal === 'gold').toBe(+m[1] <= LESSONS[0].medals[0]); } }
  });
  it('a run that never touches a pedal ends by itself, and starting again puts everything back', () => {
    const run = lessonSession('brake'), s = run.s, idle = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 };
    for (let i = 0; i < 60 * 60 && run.phase !== 'done'; i++) { s.setControls(0, idle); s.update(1 / 60); }
    expect(run.phase).toBe('done'); expect(run.result!.medal).toBeNull();
    run.restart();
    expect(run.phase).toBe('roll'); expect(run.v.st.battery).toBe(1); expect(run.result).toBeNull(); expect(run.v.st.speed).toBeCloseTo(run.coach.u0, 1);
  });
});

describe('manual gearbox', () => {
  it.each(CIRCUITS.map((c) => [c.id, c] as const))('%s: worth learning, and forgetting it hurts', (_id, def) => {
    const t = new Track(def), auto = gearLap(t, 'auto').lap, good = gearLap(t, 'good'), lazy = gearLap(t, 'careless');
    expect(good.lap).toBeLessThan(auto - 0.2); expect(good.lap).toBeGreaterThan(auto - 0.8);
    expect(lazy.lap).toBeGreaterThan(good.lap + (def.easy ? 0.1 : 0.25)); // late on the way up; the way down looks after itself
    expect(good.clean / good.ups).toBeGreaterThan(0.9); expect(good.off).toBeLessThan(0.3);
  });
});

describe('help levels and the gearbox', () => {
  it('a manual driver keeps the gearbox when changing the level, and gets the automatic back after "everything myself"', () => {
    const auto = { ...PRESET[1].a }, hand = { ...auto, autoGear: false };
    expect(presetOf(hand)).toBe(1); expect(presetAssists(0, hand).autoGear).toBe(false); expect(presetAssists(2, auto).autoGear).toBe(true);
    const all = presetAssists(3, auto); expect(all.autoGear).toBe(false); expect(presetOf(all)).toBe(3); expect(presetAssists(2, all).autoGear).toBe(true);
    expect(presetAssists(1, presetAssists(3, hand)).autoGear).toBe(false);
  });
});

describe('rewinding in free practice', () => {
  it('goes back before the corner, one further when asked twice, and never leaves a lap time behind', () => {
    const t = new Track(circuitById(SCHOOL)), s = new RaceSession(t, { mode: 'practice', circuitId: SCHOOL, laps: 999, difficulty: 1, weather: 'dry', cars: 1, grid: 1, players: [{ ...defaultPlayer(0), assists: { ...PLAYER_ASSISTS } }], seed: 3, tyreWear: 0, damage: false }), rw = new Rewind(s), v = s.playerCar(0)!, c = v.st;
    s.beginStart();
    const drive = (sec: number) => { for (let i = 0; i < sec * 60; i++) { const ped = pedalToward(v, t.vRef[t.idx(c.s + c.u * 0.08)] * 0.95); s.setControls(0, { steer: steerToward(v, t, (k) => t.line[k], 0), throttle: Math.max(0, ped), brake: Math.max(0, -ped), boost: false, drs: false, shift: 0 }); s.update(1 / 60); } };
    drive(30);
    const was = c.dist; expect(rw.back()).toBe(true);
    const one = c.dist; expect(one).toBeLessThan(was - 60); expect(was - one).toBeLessThan(900); expect(Math.abs(c.relYaw)).toBeLessThan(0.05); expect(c.speed).toBeGreaterThan(18);
    for (let x = 0; x < c.u * 2; x += 10) expect(t.vRef[t.idx(c.s + x)]).toBeGreaterThan(c.u * 0.9); // two easy seconds before anything happens
    drive(1); expect(rw.back()).toBe(true); expect(c.dist).toBeLessThan(one - 60);
    const best = s.laps[0].best; drive(75); expect(s.laps[0].best).toBe(best); // the lap it happened in does not count
    drive(100); expect(s.laps[0].best).toBeGreaterThan(60); // the next one does
  });
});

describe('the demonstration', () => {
  it('is shown by the instructor himself, clean and without a mark, as often as one likes', () => {
    for (const l of LESSONS) {
      const run = lessonSession(l.id); let shown = 0, off = 0; run.s.events.on('lesson', (e) => { if (e.phase === 'shown') shown++; });
      for (let turn = 1; turn <= 2; turn++) {
        run.demo(); for (let k = 0; k < 120 * 40 && shown < turn; k++) { run.s.step(1 / 120); if (run.v.st.offTrack) off++; expect(run.act.peak).toBeGreaterThanOrEqual(0); expect(run.act.peak).toBeLessThanOrEqual(1); }
        expect(shown).toBe(turn); expect(run.result).toBeNull();
      }
      expect(off).toBe(0); if (l.kind === 'time') expect(Math.abs(run.t - run.coach.trace.time)).toBeLessThan(0.9);
      if (l.kind === 'pass') { expect(run.touched).toBe(false); expect(run.passed).toBeGreaterThan(0); expect(run.passed).toBeLessThan(run.brakeP); }
      if (l.kind === 'gates') expect(run.gates.every((g) => g.state === 'hit')).toBe(true);
      if (l.kind === 'shift') expect(run.shifts.filter((q) => q.grade === 'clean').length).toBe(run.shifts.length);
      // and then the wheel is the pupil's
      run.restart(); expect(run.show).toBe(false); expect(run.phase).toBe('roll');
    }
  }, 30000);
});
void LessonRun;
