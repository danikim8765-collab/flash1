/**
 * Students for the driving school: they press keys, look at the road about nine times a second and react late.
 * Shows which medals such people earn and what the instructor tells them. `npx tsx tools/school.ts [lesson]`
 */
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer } from '../src/sim/setup';
import { KeySteer, PLAYER_ASSISTS, Vehicle, makeCarState } from '../src/sim/vehicle';
import { pedalToward, steerToward } from '../src/sim/follow';
import { LESSONS, LessonRun, SCHOOL, lessonById, type LessonResult } from '../src/sim/school';
import { CAR, G } from '../src/sim/spec';
import { clamp } from '../src/core/math';

let road: Track | null = null;
export const schoolTrack = () => (road ??= new Track(circuitById(SCHOOL)));
export function lessonSession(id: string, seed = 5): LessonRun {
  const l = lessonById(id), p = defaultPlayer(0);
  const s = new RaceSession(schoolTrack(), { mode: 'school', circuitId: SCHOOL, laps: 3, difficulty: 1, weather: l.weather, cars: l.kind === 'pass' ? 2 : 1, grid: 1, players: [{ ...p, compound: l.compound, assists: { ...PLAYER_ASSISTS, ...l.assists } }], seed, tyreWear: 0, damage: false, lesson: id });
  s.beginStart(); return new LessonRun(s, l);
}
export interface Student { /** reaction, s */ lag: number; /** quick eyes and calm hands: somebody who has done this for weeks */ sharp?: boolean; /** knows the corner: turns in this many seconds before the eyes would say so */ plan?: number; /** share of the grip they dare to use */ pace: number; /** seconds after the last lamp until the gear goes in, and how loose that is */ shift: number; spread?: number; /** brakes this many metres early (+) or late (-) */ early?: number; seed?: number; /** never pulls the battery / never changes down */ lazy?: boolean }
export function attend(run: LessonRun, o: Student, tries = 1): LessonResult[] {
  const s = run.s, t = s.track, v = run.v, c = v.st, l = run.lesson, wet = s.weather.wetLine, prof = new Float32Array(t.n), dt = 1 / 120;
  t.speedProfile(t.line, (v.maxLat(50, wet) / (CAR.mu * (G + (CAR.kDown * 2500) / CAR.mass))) * o.pace, prof);
  let rs = o.seed ?? 11; const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647), gst = new Vehicle(makeCarState(1, c.driver, c.team, -1, c.compound), v.assists), out: LessonResult[] = [];
  for (let k = 0; k < tries; k++) {
    if (k || run.phase === 'done') run.restart();
    const ks = new KeySteer(), q: { at: number; st: number; ped: number; boost: boolean }[] = []; let L = false, R = false, T = true, B = false, boost = false, next = 0, tm = 0, up = -1, down = 0;
    while (run.phase !== 'done' && tm < 60) {
      if (tm >= next) {
        next = tm + (o.sharp ? 0.055 : 0.09) + rnd() * (o.sharp ? 0.02 : 0.05);
        const la = o.lag * (0.75 + rnd() * 0.4) + 0.05 + (o.plan ?? 0), yaw = c.yaw + c.r * la * 0.5, sy = Math.sin(yaw), cy = Math.cos(yaw), g = gst.st;
        Object.assign(g, { u: c.u, v: c.v, r: c.r, speed: c.speed, yaw: c.yaw + c.r * la, x: c.x + (c.u * sy + c.v * cy) * la, z: c.z + (c.u * cy - c.v * sy) * la, s: c.s + c.u * la, ti: t.idx(c.s + c.u * la), d: c.d, wear: c.wear, temp: c.temp });
        // passing: sit behind until the car ahead is close, then step to the side
        const rv = run.rival?.st, gap = rv ? rv.dist - c.dist : 99, side = rv && gap < 13 && gap > -9 && run.p < run.brakeP + 40 ? (rv.d > 0 ? rv.d - 3.2 : rv.d + 3.2) : null;
        const ahead = o.early ?? 0;
        q.push({ at: tm + o.lag, st: steerToward(gst, t, (i) => (side !== null ? clamp(side, -5.2, 5.2) : t.line[i]), wet) + (rnd() - 0.5) * (o.sharp ? 0.03 : 0.12), ped: l.kind === 'shift' || (l.kind === 'pass' && run.p < run.brakeP - 90) ? 1 : pedalToward(gst, prof[t.idx(g.s + g.u * (0.06 - (o.plan ?? 0)) + (c.u > 45 ? ahead : 0))]), boost: !o.lazy && c.tow > 0.3 && gap < 22 || (boost && gap > -12 && !!rv) });
      }
      while (q.length && q[0].at <= tm) { const a = q.shift()!, e = a.st - ks.value; L = a.st > 0.1 && e > 0; R = a.st < -0.1 && e < 0; T = a.ped > 0.05; B = a.ped < -0.12; boost = a.boost; }
      const shift = ((): number => {
        if (v.assists.autoGear || run.phase !== 'drive') return 0;
        if (up < 0 && c.rpm / CAR.redline > 0.945 && c.throttle > 0.5 && c.gear < 8 && c.shiftT > 0.15) up = Math.max(-0.2, o.shift + (rnd() * 2 - 1) * (o.spread ?? 0.06)) + 1;
        if (up >= 0 && (up -= dt) < 1) { up = -1; return 1; }
        if (!o.lazy && c.brake > 0.3 && c.gear > 1 && (down -= dt) < 0 && v.gearRatio(c.gear - 1) < 0.96) { down = 0.14 + rnd() * 0.12; return -1; }
        return 0;
      })();
      s.setControls(0, { steer: ks.update(L, R, c.u, dt), throttle: T ? 1 : 0, brake: B ? 1 : 0, boost, drs: false, shift }); s.update(dt); tm += dt;
    }
    if (run.result) out.push(run.result);
  }
  return out;
}
export const STUDENTS: Record<string, Student> = {
  expert: { lag: 0.05, sharp: true, pace: 0.93, shift: 0.03, spread: 0.03 },
  practised: { lag: 0.12, pace: 0.93, shift: 0.05, spread: 0.05 }, learner: { lag: 0.18, pace: 0.84, shift: 0.12, spread: 0.12 }, first: { lag: 0.24, pace: 0.7, shift: 0.25, spread: 0.25 },
};
if (typeof process !== 'undefined' && process.argv[1]?.endsWith('school.ts')) for (const l of LESSONS) {
  if (process.argv[2] && process.argv[2] !== l.id) continue;
  const run = lessonSession(l.id), r = run.coach.trace;
  console.log(`\n■ ${l.name}: instructor ${r.time.toFixed(2)}s from ${(run.coach.u0 * 3.6).toFixed(0)}km/h, brake ${run.brakeP} (corner in ${run.w.in.toFixed(0)} apex ${run.w.apex.toFixed(0)} span ${run.w.span.toFixed(0)}), gas ${run.gasP}, end ${(r.u[r.last] * 3.6).toFixed(0)}km/h gear ${r.gear[r.last]}`);
  for (const [n, o] of Object.entries(STUDENTS)) {
    const got = [11, 77, 5].flatMap((seed) => attend(run, { ...o, seed }, 2)), m = (k: string | null) => got.filter((g) => g.medal === k).length;
    console.log(` ${n.padEnd(10)} gold ${m('gold')} silver ${m('silver')} bronze ${m('bronze')} none ${m(null)}   scores ${got.map((g) => g.score.toFixed(2)).join(' ')}`);
    if (process.argv[2] || n === 'learner') for (const g of got.slice(0, process.argv[2] ? 4 : 1)) console.log(`   [${g.medal}] ${g.title}\n${g.advice.map((a) => `      ${a.good ? '○' : '✕'} ${a.text}`).join('\n')}`);
  }
}
