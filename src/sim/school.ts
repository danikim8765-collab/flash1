/**
 * Driving school: short lessons on one stretch of road. The instructor (a bot in the same car on the same road) drives it first;
 * the player's run is laid over that one every two metres, which is where the medals and the advice come from.
 * Pure simulation, no rendering: tests drive it headless.
 */
import { clamp, lerp, loopDelta, mod, smoothstep, wrapAngle } from '../core/math';
import type { Assists, CarState, Compound, ShiftGrade, WeatherMode } from '../core/types';
import type { Corner, Track } from '../track/track';
import { TEAMS } from '../data/teams';
import { pedalToward, steerToward } from './follow';
import type { RaceSession, Tutor } from './session';
import { CAR, G } from './spec';
import { PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from './vehicle';

export type LessonId = 'brake' | 'line' | 'exit' | 'pass' | 'up' | 'down' | 'wet';
export type LessonMedal = 'gold' | 'silver' | 'bronze' | null;
export interface Lesson {
  id: LessonId; name: string;
  /** what to do, in a few words */
  goal: string;
  /** what the instructor says as the car rolls in */
  say: string;
  /** time: gap to the instructor. gates: the same, plus three gates on the line. shift: clean upshifts. pass: get by the car ahead */
  kind: 'time' | 'gates' | 'shift' | 'pass';
  /** corner number the lesson is about, or 0 */
  corner: number;
  /** where the driver takes over and where it ends: metres before the corner / after it, or absolute positions */
  from: number; to: number; abs?: boolean;
  /** speed at the hand-over; otherwise what the instructor would be doing there */
  kmh?: number;
  weather: WeatherMode; compound: Compound;
  /** help that has to be on or off for the lesson to make sense */
  assists: Partial<Assists>;
  /** gold, silver, bronze: seconds behind the instructor, or clean shifts */
  medals: [number, number, number];
}
export const SCHOOL = 'hanbit';
export const LESSONS: Lesson[] = [
  {
    id: 'brake', name: '브레이킹', kind: 'time', corner: 1, from: 330, to: 70, weather: 'dry', compound: 'M', assists: { autoBrake: false }, medals: [0.35, 0.8, 2],
    goal: '주황 선에서 풀 브레이크', say: '주황색 선이 보이면 준비해. 선을 밟는 순간 브레이크를 끝까지.',
  },
  {
    id: 'line', name: '코너링', kind: 'gates', corner: 6, from: 210, to: 75, weather: 'dry', compound: 'M', assists: { autoBrake: false }, medals: [0.45, 1, 2.2],
    goal: '바깥, 안쪽, 바깥', say: '바깥에서 들어가서 안쪽 연석을 스치고, 다시 바깥으로 나와.',
  },
  {
    id: 'exit', name: '코너 탈출', kind: 'time', corner: 14, from: 170, to: 330, weather: 'dry', compound: 'M', assists: { autoBrake: false }, medals: [0.35, 0.8, 1.8],
    goal: '초록 선부터 풀 가속', say: '들어갈 때는 욕심내지 마. 안쪽 연석을 지나면 끝까지 밟고, 떼지 마.',
  },
  {
    id: 'pass', name: '추월', kind: 'pass', corner: 1, from: 4115, to: 720, abs: true, kmh: 210, weather: 'dry', compound: 'M', assists: { autoBrake: false }, medals: [3, 2, 1],
    goal: '1번 코너 전에 추월', say: '앞차 바로 뒤에 붙어서 바람을 피해. 속도가 붙으면 배터리를 켜고 옆으로 빠져나가.',
  },
  {
    id: 'up', name: '시프트 업', kind: 'shift', corner: 0, from: 3932, to: 300, abs: true, kmh: 48, weather: 'dry', compound: 'M', assists: { autoGear: false, autoDown: false }, medals: [7, 5, 3],
    goal: '램프 다섯 개에 기어 업', say: '1단부터 8단까지 간다. 램프 다섯 개가 다 켜지면 바로 올려.',
  },
  {
    id: 'down', name: '시프트 다운', kind: 'time', corner: 1, from: 330, to: 120, weather: 'dry', compound: 'M', assists: { autoGear: false, autoDown: false, autoBrake: false }, medals: [0.4, 0.9, 2.2],
    goal: '8단에서 2단까지', say: '브레이크부터 밟고, 속도가 줄어드는 대로 하나씩 내려. 너무 빠르면 기어가 안 들어가.',
  },
  {
    id: 'wet', name: '빗길', kind: 'time', corner: 11, from: 235, to: 240, weather: 'rain', compound: 'I', assists: { autoBrake: false }, medals: [0.7, 1.5, 3.2],
    goal: '브레이크는 더 일찍', say: '젖었으니까 평소보다 일찍 밟아. 급하게 꺾지 말고 천천히.',
  },
];
export const lessonById = (id: string | undefined): Lesson => LESSONS.find((l) => l.id === id) ?? LESSONS[0];
/** how long the instructor has the wheel before he hands it over, s */
export const ROLL = 3;

const GAP = 2; // metres between samples
/** one run through the lesson, sampled along the road */
export class Trace {
  readonly n: number; last = -1; time = 0;
  readonly t: Float32Array; readonly u: Float32Array; readonly d: Float32Array; readonly thr: Float32Array; readonly brk: Float32Array; readonly gear: Uint8Array;
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array; readonly yaw: Float32Array;
  constructor(readonly span: number) {
    const n = (this.n = Math.ceil(span / GAP) + 2), f = () => new Float32Array(n);
    this.t = f(); this.u = f(); this.d = f(); this.thr = f(); this.brk = f(); this.gear = new Uint8Array(n); this.x = f(); this.y = f(); this.z = f(); this.yaw = f();
  }
  clear() { this.last = -1; this.time = 0; }
  /** `p`: metres since the hand-over, `t`: seconds since */
  put(p: number, t: number, c: CarState) {
    const k = Math.min(this.n - 1, Math.floor(p / GAP)); if (k <= this.last) return;
    const from = this.last, t0 = from >= 0 ? this.t[from] : 0;
    for (let i = from + 1; i <= k; i++) {
      this.t[i] = lerp(t0, t, (i - from) / (k - from)); this.u[i] = c.u; this.d[i] = c.d; this.thr[i] = c.throttle; this.brk[i] = c.brake; this.gear[i] = c.gear;
      this.x[i] = c.x; this.y[i] = c.y; this.z[i] = c.z; this.yaw[i] = c.yaw;
    }
    this.last = k;
  }
  timeAt(p: number) { const f = clamp(p / GAP, 0, Math.max(0, this.last)), i = Math.floor(f), j = Math.min(this.last, i + 1); return lerp(this.t[i], this.t[j], f - i); }
  k(p: number) { return clamp(Math.round(p / GAP), 0, Math.max(0, this.last)); }
  private seek = 0;
  /** where this run was after t seconds; null once it is over */
  pose(t: number, out: { x: number; y: number; z: number; yaw: number }): typeof out | null {
    if (this.last < 1 || t < 0 || t >= this.t[this.last]) return null;
    let i = this.t[this.seek] <= t ? this.seek : 0; while (i < this.last - 1 && this.t[i + 1] < t) i++; this.seek = i;
    const f = clamp((t - this.t[i]) / Math.max(1e-4, this.t[i + 1] - this.t[i]), 0, 1), j = i + 1;
    out.x = lerp(this.x[i], this.x[j], f); out.y = lerp(this.y[i], this.y[j], f); out.z = lerp(this.z[i], this.z[j], f); out.yaw = this.yaw[i] + wrapAngle(this.yaw[j] - this.yaw[i]) * f;
    return out;
  }
  /** first place from `a` to `b` (metres) where a pedal goes down and stays down for a car length or two; -1 if it never does */
  press(which: 'thr' | 'brk', a: number, b: number, level: number, hold = 12): number {
    const q = this[which], n = Math.round(hold / GAP);
    for (let k = this.k(a); k <= this.k(b); k++) { let ok = true; for (let i = k; i <= Math.min(this.last, k + n) && ok; i++) ok = q[i] > level; if (ok) return k * GAP; }
    return -1;
  }
  slowest(a: number, b: number): number { let m = this.k(a); for (let k = m; k <= this.k(b); k++) if (this.u[k] < this.u[m]) m = k; return m * GAP; }
}

/** the stretch of road a lesson uses */
export interface Stretch { s0: number; span: number; corner: Corner | null; /** corner entry, apex and exit in metres since the hand-over */ in: number; apex: number; out: number }
export function stretchOf(track: Track, l: Lesson): Stretch {
  const L = track.length, c = l.corner ? track.corners[l.corner - 1] : null, s0 = mod(l.abs ? l.from : c!.s0 - l.from, L), end = l.abs ? l.to : c!.s1 + l.to, at = (s: number) => mod(s - s0, L);
  return { s0, span: at(end), corner: c, in: c ? at(c.s0) : 0, apex: c ? at(c.apex) : 0, out: c ? at(c.s1) : 0 };
}

/** gears by hand, the way the instructor does it */
export function coachShift(v: Vehicle) {
  const c = v.st;
  if (c.gear < 8 && c.throttle > 0.5 && v.gearRatio(c.gear) > 0.975) v.ctl.shift = 1;
  else if (c.gear > 1 && v.gearRatio(c.gear - 1) < 0.9 && c.shiftT > 0.1) v.ctl.shift = -1;
}
export interface Coach { trace: Trace; /** speed at the hand-over */ u0: number; profile: Float32Array }
/** the instructor's own run; also the yardstick */
export function coachRun(track: Track, l: Lesson, wet: number, wetLine: number, pace = 0.965): Coach {
  const w = stretchOf(track, l), v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, l.compound), { ...PLAYER_ASSISTS, ...l.assists }), c = v.st;
  const env: StepEnv = { track, wet, wetLine, tyreWear: 0, damage: false }, trace = new Trace(w.span), profile = new Float32Array(track.n);
  c.temp.fill(98); v.fitTyres(l.compound); c.temp.fill(98);
  track.speedProfile(track.line, (v.maxLat(50, wetLine) / (CAR.mu * (G + (CAR.kDown * 2500) / CAR.mass))) * pace, profile);
  const u0 = l.kmh ? l.kmh / 3.6 : Math.min(profile[track.idx(w.s0)], 84), dt = 1 / 120;
  v.place(track, w.s0, track.line[track.idx(w.s0)], u0); c.dist = 0;
  let t = 0, s = c.s; trace.put(0, 0, c);
  while (c.dist < w.span && t < 90) {
    v.ctl.steer = steerToward(v, track, (i) => track.line[i], wetLine);
    const ped = pedalToward(v, l.kind === 'shift' ? 120 : profile[track.idx(c.s + c.u * 0.06)]); v.ctl.throttle = Math.max(0, ped); v.ctl.brake = Math.max(0, -ped);
    if (!v.assists.autoGear) coachShift(v);
    v.step(dt, env); t += dt;
    c.dist += loopDelta(c.s, s, track.length); s = c.s;
    trace.put(c.dist, t, c); trace.time = t - Math.max(0, c.dist - w.span) / Math.max(5, c.u);
  }
  return { trace, u0, profile };
}

export interface Plan { w: Stretch; coach: Coach; /** where the instructor brakes and gets back on the throttle, metres since the hand-over; -1 = nowhere */ brakeP: number; gasP: number; gates: { p: number; d: number; half: number }[] }
/** everything about a lesson that is known before anybody drives */
export function planOf(track: Track, l: Lesson, wet: number, wetLine: number): Plan {
  const w = stretchOf(track, l), coach = coachRun(track, l, wet, wetLine), r = coach.trace, corner = !!w.corner && l.kind !== 'shift';
  const brakeP = corner ? r.press('brk', 0, w.apex, 0.3) : -1;
  return {
    w, coach, brakeP, gasP: corner ? r.press('thr', r.slowest(Math.max(0, brakeP), w.out), Math.min(w.span, w.out + 60), 0.85) : -1,
    gates: l.kind === 'gates' ? [w.in - 6, w.apex, w.out + 34].map((p) => ({ p, d: r.d[r.k(p)], half: 1.7 })) : [],
  };
}

export interface Advice { good: boolean; text: string }
export interface LessonResult {
  medal: LessonMedal;
  /** the figure the medal is about: seconds behind the instructor, clean shifts, or steps of a pass */
  score: number; time: number;
  /** short headline: what happened */
  title: string; advice: Advice[];
}
export interface Gate { p: number; d: number; half: number; state: 'open' | 'hit' | 'miss' }
export interface RoadMark { p: number; kind: 'brake' | 'gas' | 'end' }
export type Cue = '' | 'brake' | 'gas' | 'down' | 'boost';

/** One lesson being driven. Restarting is instant: only the cars go back. */
export class LessonRun implements Tutor {
  phase: 'roll' | 'drive' | 'done' = 'roll';
  /** seconds since the hand-over, metres since the hand-over, seconds behind the instructor */
  t = 0; p = 0; delta = NaN; tries = 0; cue: Cue = '';
  readonly w: Stretch; readonly coach: Coach; readonly me: Trace; readonly gates: Gate[] = []; readonly marks: RoadMark[] = [];
  /** where the instructor brakes and gets back on the throttle, metres since the hand-over; -1 = nowhere */
  readonly brakeP: number; readonly gasP: number;
  readonly shifts: { gear: number; grade: ShiftGrade }[] = [];
  denied = 0; out = false; touched = false; /** hardest knock against a wall, m/s */ wall = 0; passed = -1; private inTow = 0; private boosted = 0;
  result: LessonResult | null = null;
  /** the pointers on screen help until the first medal, then the road has to do */
  help = true;
  readonly v: Vehicle; readonly rival: Vehicle | null;
  private lastGear = 1; private wasDeny = 9; private stuck = 0; private off: (() => void)[] = [];

  constructor(readonly s: RaceSession, readonly lesson: Lesson) {
    const t = s.track; this.v = s.playerCar(0)!; this.rival = s.vehicles.find((q) => q.st.player < 0) ?? null;
    const plan = planOf(t, lesson, s.weather.wet, s.weather.wetLine), w = (this.w = plan.w); this.coach = plan.coach; this.brakeP = plan.brakeP; this.gasP = plan.gasP; this.me = new Trace(w.span);
    for (const g of plan.gates) this.gates.push({ ...g, state: 'open' });
    if (this.brakeP > 0 && lesson.id !== 'exit') this.marks.push({ p: this.brakeP, kind: 'brake' });
    if (this.gasP > 0 && lesson.id === 'exit') this.marks.push({ p: this.gasP, kind: 'gas' });
    this.marks.push({ p: w.span, kind: 'end' });
    this.off.push(s.events.on('wall', (e) => { if (e.car === this.v.st.id && this.phase === 'drive' && e.force > 1.5) this.wall = Math.max(this.wall, e.force); }));
    this.off.push(s.events.on('collision', (e) => { if (this.phase === 'drive' && e.force > 1.5) this.touched = true; }));
    s.tutor = this; this.reset();
  }
  dispose() { this.off.forEach((f) => f()); if (this.s.tutor === this) this.s.tutor = null; }
  /** countdown to the hand-over: 3, 2, 1, then 0 */
  get count() { return this.phase === 'roll' ? Math.max(1, Math.ceil(-this.p / Math.max(1, this.coach.u0))) : 0; }
  /** road position of a point of the lesson */
  at(p: number) { return mod(this.w.s0 + p, this.s.track.length); }

  /** the instructor drives it all himself, before the pupil's eyes; over and over, until somebody takes the wheel */
  show = false;
  demo() { this.show = true; this.reset(this.lesson.kind === 'shift' ? 0.6 : 1.4); this.s.events.emit('lesson', { phase: 'roll' }); }
  /** what he is doing right now, and how close it is to the moment that matters (0..1): there the picture slows down */
  get act(): { kind: Cue | 'turn' | 'up'; peak: number } {
    const c = this.v.st, p = this.p, id = this.lesson.id, o = this.doing; o.kind = ''; o.peak = 0; if (this.phase === 'done') return o;
    if (this.lesson.kind === 'shift') { const g = this.t - this.shiftAt; if (g < 0.42) o.kind = 'up'; if (this.shifts.length < 4 && g < 0.2) o.peak = 0.8; return o; }
    if (id === 'pass' && c.boosting) { o.kind = 'boost'; if (this.boosted < 0.4) o.peak = 0.8; return o; }
    if (c.brake > 0.2) o.kind = 'brake';
    if (id === 'line') { for (const g of this.gates) o.peak = Math.max(o.peak, this.close(g.p, 7, 7)); if (o.peak && !o.kind) o.kind = 'turn'; o.peak *= 0.8; return o; }
    if (id === 'exit') { if (p >= this.gasP && this.gasP > 0) o.kind = 'gas'; o.peak = this.close(this.gasP, 7, 12); return o; }
    if (id === 'down' && this.t - this.shiftAt < 0.3 && c.gear < 8) o.kind = 'down'; o.peak = this.close(this.brakeP, 8, 14); return o;
  }
  private doing: { kind: Cue | 'turn' | 'up'; peak: number } = { kind: '', peak: 0 };
  /** 1 at that place on the road, falling to 0 `a` metres before and `b` metres after it */
  private close(at: number, a: number, b: number) { return at < 0 ? 0 : clamp(Math.min((this.p - at + a) / 6, (at + b - this.p) / 8), 0, 1); }
  private shiftAt = -9;

  /** try again (or for the first time): instant, nothing is loaded */
  restart() {
    const judged = !!this.result; this.show = false; this.reset(); this.tries++; this.said = 0;
    this.s.events.emit('lesson', { phase: 'roll' });
    this.s.events.emit('radio', { player: 0, text: this.tries === 1 ? this.lesson.say : !judged ? '처음부터 다시.' : AGAIN[(this.tries - 2) % AGAIN.length], tone: 'info' });
  }
  private said = 0;
  private reset(roll = ROLL) {
    const s = this.s, t = s.track, u = this.coach.u0, back = u * roll, s0 = this.at(-back), base = 10 * t.length;
    s.time = 30; // no first-lap manners from the other car
    s.damage.reset();
    s.setCar(this.v.st.id, s0, t.line[t.idx(s0)], u, base - back);
    if (this.rival) { const r = this.rival, q = this.at(-back + (this.show ? 24.5 : PREY.gap)); r.st.compound = 'M'; r.perf.power = PREY.power; s.setCar(r.st.id, q, t.line[t.idx(q)], u, base - back + (this.show ? 24.5 : PREY.gap)); r.st.battery = 0.04; s.armDrs(this.v.st.id, true); }
    this.base = base; this.phase = 'roll'; this.t = 0; this.p = -back; this.delta = NaN; this.cue = ''; this.result = null; this.me.clear();
    this.shifts.length = 0; this.denied = 0; this.out = this.touched = false; this.wall = 0; this.passed = -1; this.inTow = this.boosted = 0; this.stuck = 0; this.lastGear = this.v.st.gear; this.wasDeny = 9;
    for (const g of this.gates) g.state = 'open'; this.shiftAt = -9; this.aside = 0;
  }
  private aside = 0; private way = 0;
  private base = 0;

  drives(v: Vehicle) { return this.phase === 'roll' || (v === this.v && this.show) || (v === this.v && this.phase === 'done'); }
  /** the instructor at the wheel: rolling in, and taking the car home afterwards */
  drive(v: Vehicle, _dt: number) {
    const c = v.st, t = this.s.track, wet = this.s.weather.wetLine;
    if (this.show && this.phase === 'drive') { this.teach(v); return; }
    v.ctl.steer = steerToward(v, t, (i) => t.line[i], wet); v.ctl.boost = false; v.ctl.drs = false;
    if (this.phase === 'roll' && v === this.v) v.ctl.steer *= this.rollWeight(this.p);
    const home = this.phase === 'done', want = home ? Math.min(this.coach.profile[t.idx(c.s + c.u * 0.12)] * 0.8, 62) : this.coach.u0, ped = pedalToward(v, want, true);
    v.ctl.throttle = clamp(ped, 0, home ? 0.8 : 1); v.ctl.brake = clamp(-ped, 0, 1);
    if (!v.assists.autoGear) v.ctl.shift = Math.sign(v.autoGearFor(c.u) - c.gear);
  }

  /** the lesson, the way it is meant */
  private teach(v: Vehicle) {
    const c = v.st, t = this.s.track, l = this.lesson, prof = this.coach.profile, wet = this.s.weather.wetLine; let on = false;
    if (this.rival) {
      // into the slipstream, then the battery and out to the side; back on the line once past
      const gap = this.rival.st.dist - c.dist, near = gap < 11.5 && gap > -9, r = this.rival.st; if (!near) this.way = 0; else if (!this.way) this.way = r.d > 0 ? -1 : 1;
      const want = near ? r.d + 3.3 * this.way - t.line[t.idx(c.s)] : 0; on = gap < 24 && this.p < this.brakeP - 30; this.aside += clamp(want - this.aside, -0.036, 0.036);
    }
    v.ctl.steer = steerToward(v, t, (i) => clamp(t.line[i] + this.aside, -t.hw[i] + 1.3, t.hw[i] - 1.3), wet); v.ctl.boost = on; v.ctl.drs = on;
    const ped = pedalToward(v, l.kind === 'shift' ? 120 : prof[t.idx(c.s + c.u * 0.06)]); v.ctl.throttle = Math.max(0, ped); v.ctl.brake = Math.max(0, -ped);
    if (!v.assists.autoGear) coachShift(v);
  }

  // The racing line can still be crossing the straight. Unwind the wheel over
  // the last 0.3 s of roll-in and match the coach's initial road heading.
  private rollWeight(p: number) { return smoothstep(0, 0.3 * this.coach.u0, -p); }

  private settle(previousP: number) {
    const weight = this.rollWeight(this.p);
    if (weight === 1) return;
    // Apply only this step's share of the fade, independent of frame rate.
    const keep = weight === 0 ? 0 : weight / this.rollWeight(previousP), c = this.v.st;
    c.yaw += wrapAngle(this.coach.trace.yaw[0] - c.yaw) * (1 - keep);
    c.r *= keep; c.v *= keep; c.speed = Math.hypot(c.u, c.v);
    c.steerAngle *= keep; this.v.ctl.steer *= keep;
    this.v.locate(this.s.track);
  }

  after(dt: number) {
    const c = this.v.st, w = this.w, previousP = this.p;
    this.p = c.dist - this.base;
    if (this.phase === 'roll') {
      this.settle(previousP);
      const n = this.count;
      if (n !== this.said) { this.said = n; this.s.events.emit('lesson', { phase: 'count', n }); }
      if (this.p >= 0) {
        this.phase = 'drive'; this.t = this.p / Math.max(5, c.u); this.lastGear = c.gear;
        this.s.events.emit('lesson', { phase: 'drive' });
      }
      return;
    }
    if (this.phase === 'done') {
      // nobody waits in a wall for the results
      this.stuck = c.speed < 4 || Math.abs(c.relYaw) > 1.6 ? this.stuck + dt : 0;
      if (this.stuck > 1.6) { this.stuck = 0; const t = this.s.track, d = c.dist; this.v.place(t, c.s, t.line[c.ti], 14); c.dist = d; }
      return;
    }
    this.t += dt; const p = this.p, r = this.coach.trace;
    this.me.put(p, this.t, c); this.delta = p > 0 ? this.t - r.timeAt(p) : NaN;
    if (c.offTrack) this.out = true;
    for (let i = 0; i < this.gates.length; i++) { const g = this.gates[i]; if (g.state === 'open' && p >= g.p) { g.state = Math.abs(c.d - g.d) < g.half ? 'hit' : 'miss'; this.s.events.emit('gate', { index: i, ok: g.state === 'hit' }); } }
    if (c.gear !== this.lastGear) this.shiftAt = this.t; if (c.gear > this.lastGear) this.shifts.push({ gear: this.lastGear, grade: c.shiftGrade }); this.lastGear = c.gear;
    if (c.denyT < this.wasDeny) this.denied++; this.wasDeny = c.denyT;
    if (this.rival) {
      if (this.passed < 0 && c.dist > this.rival.st.dist + 1) this.passed = p; else if (this.passed >= 0 && c.dist < this.rival.st.dist - 2) this.passed = -1;
      if (c.tow > 0.45) this.inTow += dt; if (c.boosting) this.boosted += dt;
    }
    if (this.show) { this.cue = ''; if (p >= w.span) { this.phase = 'done'; this.s.events.emit('lesson', { phase: 'shown' }); } return; }
    this.cue = this.pointer();
    if (p >= w.span) { this.t -= (p - w.span) / Math.max(5, c.u); this.finish(true); } else if (this.t > r.time * 1.8 + 9) this.finish(false);
  }
  /** what a learner should be doing this very moment */
  private pointer(): Cue {
    const c = this.v.st, p = this.p, l = this.lesson, id = l.id;
    if (!this.help) return '';
    if (this.brakeP > 0 && id !== 'exit' && id !== 'line' && p > this.brakeP - c.u * 0.16 && p < this.w.in && c.brake < 0.3 && c.u > this.coach.trace.u[this.coach.trace.k(p)] - 2) return 'brake';
    if (id === 'exit' && this.gasP > 0 && p > this.gasP - c.u * 0.12 && p < this.w.span - 40 && c.throttle < 0.7) return 'gas';
    if (id === 'down' && c.brake > 0.2 && c.gear > 1 && this.v.gearRatio(c.gear - 1) < 1 && c.shiftT > 0.08) return 'down';
    if (id === 'pass' && c.tow > 0.4 && !c.boosting && c.battery > 0.2 && this.passed < 0 && this.rival!.st.dist - c.dist < 16 && p < this.brakeP - 200) return 'boost';
    return '';
  }

  private finish(there: boolean) {
    this.me.time = this.t; this.phase = 'done'; this.cue = '';
    this.result = there ? grade(this) : { medal: null, score: NaN, time: this.t, title: '타임 아웃', advice: [{ good: false, text: '너무 느림' }] };
    if (this.result.medal) this.help = false;
    this.s.events.emit('lesson', { phase: 'done', medal: this.result.medal });
  }
  /** for the pass: how the run was put together */
  get tally() { return { tow: this.inTow, boost: this.boosted }; }
}
/** the car to pass: an empty battery, a little stronger than ours so that its slipstream alone is not enough */
export const PREY = { gap: 28, power: 1.05 };
const AGAIN = ['다시 가자. 방금 말한 것만 고쳐 봐.', '한 번 더. 서두르지 말고.', '좋아, 다시. 하나씩만 바꿔 보자.'];

const kmh = (u: number) => Math.round(u * 3.6);
/** the board to look for, "100 m": the boards stand 200/150/100/50 m before the corner */
export function boardText(track: Track, corner: Corner, before: number): string {
  const prev = track.corners[(corner.index + track.corners.length - 1) % track.corners.length], room = mod(corner.s0 - prev.s1, track.length) - 12, boards = [200, 150, 100, 50].filter((b) => b <= room);
  const near = boards.find((b) => Math.abs(b - before) <= 9); if (near) return `${near}m 판`;
  const hi = [...boards].reverse().find((b) => b > before), lo = boards.find((b) => b < before);
  return hi && lo ? `${hi}~${lo}m 판` : hi ? `${hi}m 판 뒤` : lo ? `${lo}m 판 앞` : '';
}

/** Medal and advice: what cost the most comes first, and there is always something that went right if anything did. */
function grade(run: LessonRun): LessonResult {
  // hundredths, like every place that shows it: the medal, the headline and the record must never disagree
  const { lesson: l, me, w } = run, r = run.coach.trace, time = run.t, gap = Math.round((time - r.time) * 100) / 100 + 0, bad: { w: number; text: string }[] = [], good: string[] = [];
  const tier = (v: number, m: [number, number, number], up = false): LessonMedal => { const i = m.findIndex((q) => (up ? v >= q : v <= q)); return i < 0 ? null : (['gold', 'silver', 'bronze'] as const)[i]; };
  const done = (medal: LessonMedal, score: number, title: string): LessonResult => {
    bad.sort((a, b) => b.w - a.w);
    const fixes = bad.slice(0, medal === 'gold' ? 1 : 2).map((q) => ({ good: false, text: q.text })), praise = good.slice(0, 3 - fixes.length).map((text) => ({ good: true, text }));
    return { medal, score, time, title, advice: [...praise.slice(0, 1), ...fixes, ...praise.slice(1)] };
  };

  if (l.kind === 'shift') {
    const n = run.shifts.length, by = (g: ShiftGrade) => run.shifts.filter((q) => q.grade === g), clean = by('clean').length, early = [...by('early'), ...by('ok')], late = by('late'), list = (a: typeof early) => [...new Set(a.map((q) => `${q.gear}단`))].join(', ');
    if (late.length) bad.push({ w: late.length + 0.5, text: `${list(late)} 늦음` });
    if (early.length) bad.push({ w: early.length, text: `${list(early)} 빠름` });
    if (n < 7) bad.push({ w: 9, text: `변속 ${n} / 7` });
    if (clean) good.push(`퍼펙트 ${clean} / ${n}`);
    if (gap < 0.25) good.push('가속 퍼펙트');
    return done(tier(clean, l.medals, true), clean, clean >= 7 ? '퍼펙트 시프트' : `시프트 ${clean} / 7`);
  }
  if (l.kind === 'pass') {
    const ahead = run.passed >= 0, clear = ahead && run.passed < run.brakeP, { tow, boost } = run.tally, touched = run.touched || run.wall || run.out, score = !ahead ? 0 : touched ? 1 : clear ? 3 : 2;
    if (!ahead) {
      if (boost < 1.5) bad.push({ w: 3, text: boost < 0.2 ? '배터리 안 씀' : `배터리 ${boost.toFixed(1)}초뿐` });
      if (tow < 1.5) bad.push({ w: 2, text: `슬립스트림 ${tow.toFixed(1)}초뿐` });
      if (!bad.length) bad.push({ w: 1, text: '더 일찍 옆으로' });
    } else if (!clear) bad.push({ w: 1, text: '배터리 더 일찍' });
    if (run.touched) bad.push({ w: 4, text: '접촉' });
    if (run.out || run.wall) bad.push({ w: ahead ? 4 : 2.5, text: '코너 이탈, 브레이크 더 일찍' });
    if (tow >= 1.5) good.push(`슬립스트림 ${tow.toFixed(1)}초`); if (clear) good.push('브레이크 전에 추월');
    return done((['bronze', 'silver', 'gold'] as const)[score - 1] ?? null, score, !ahead ? '추월 실패' : clear ? '직선 추월' : '코너 추월');
  }

  // a corner, against the instructor's
  const dir = w.corner!.dir, bMe = me.press('brk', 0, w.apex, 0.3), bRef = run.brakeP, late = bMe < 0 ? 99 : bMe - bRef, kIn = me.k(w.in), kA = me.k(w.apex), hot = kmh(me.u[kIn] - r.u[r.k(w.in)]);
  // half a pedal counts as being on it: a trigger is not a key. In the exit lesson the green line is the promise, elsewhere his own foot
  const gas = (q: Trace, from: number) => q.press('thr', q.slowest(Math.max(0, from), w.out), w.span - 14, 0.5), gMe = gas(me, bMe), gRef = l.id === 'exit' ? run.gasP : gas(r, bRef), gLate = gMe < 0 ? 0 : gMe - gRef, wide = (r.d[r.k(w.apex)] - me.d[kA]) * dir, tight = (me.d[kIn] - r.d[r.k(w.in)]) * dir;
  const D = (p: number) => me.timeAt(p) - r.timeAt(p), dIn = D(w.in), dMid = D(w.apex + 16) - dIn, dOut = gap - D(w.apex + 16), slow = kmh(Math.min(...r.u.slice(r.k(w.in), r.k(w.out) + 1)) - Math.min(...me.u.slice(kIn, me.k(w.out) + 1)));
  const rolling = (q: Trace) => { let m = 0; for (let k = Math.max(0, q.k(bRef - 60)); k < q.k(w.out); k++) if (q.thr[k] < 0.05 && q.brk[k] < 0.05) m += GAP; return m; }, coast = rolling(me);
  const ran = run.out || run.wall > 0, lost = run.wall > 7 || (ran && gap > l.medals[2]), where = w.corner ? boardText(run.s.track, w.corner, w.in - bRef) : '';
  if (ran) {
    const what = run.wall > 7 ? '벽 충돌' : run.wall ? '벽 접촉' : '코스 이탈';
    bad.push({ w: 99, text: hot > 7 ? `${what}, 진입 ${hot} km/h 초과` : wide < -1.4 ? `${what}, 너무 일찍 꺾음` : gLate < -14 ? `${what}, 가속 ${Math.round(-gLate)}m 빠름` : wide > 1.4 ? `${what}, 너무 늦게 꺾음` : what });
  }
  if (bMe < 0) bad.push({ w: 9, text: '브레이크 안 밟음' });
  else if (late < -7) bad.push({ w: 0.15 + dIn, text: `브레이크 ${Math.round(-late)}m 빠름${where && `, 기준 ${where}`}` });
  else if (late > 7 && !ran && dIn + dMid < 0) good.push(`레이트 브레이킹 ${Math.round(late)}m`);
  else if (late > 7) bad.push({ w: 0.2 + dMid, text: `브레이크 ${Math.round(late)}m 늦음${where && `, 기준 ${where}`}` });
  else good.push(Math.abs(late) < 1.5 ? '브레이크 퍼펙트' : `브레이크 오차 ${Math.abs(late).toFixed(0)}m`);
  if (wide > 1.1 && dMid > 0 && !bad.some((b) => b.text.includes('늦게 꺾음'))) bad.push({ w: 0.1 + dMid * 0.9, text: `안쪽 ${wide.toFixed(1)}m 빔` }); else if (Math.abs(wide) < 0.7 && !ran) good.push('안쪽 라인 퍼펙트');
  if (tight > 1.8 && dMid > 0.03) bad.push({ w: dMid * 0.7, text: `바깥쪽 ${tight.toFixed(1)}m 빔` });
  if (slow > 7 && Math.abs(late) <= 7 && !ran) bad.push({ w: 0.05 + dMid, text: `코너 속도 ${slow} km/h 부족` });
  // only what cost time is worth a red lamp
  if (gMe < 0 && dOut > 0.05) bad.push({ w: 0.2 + dOut, text: '탈출 가속 부족' });
  else if (gLate > 9 && dOut > 0.03) bad.push({ w: 0.1 + dOut + (l.id === 'exit' ? 0.4 : 0), text: `가속 ${Math.round(gLate)}m 늦음` });
  else if (gMe >= 0 && gLate <= 9 && dOut < 0.15 && !ran) good.push('가속 퍼펙트');
  if (coast > 34 && coast > rolling(r) + 20) bad.push({ w: 0.12 + coast * 0.004, text: `페달 공백 ${Math.round(coast)}m` });
  let medal = tier(gap, l.medals);
  if (l.kind === 'gates') {
    const hit = run.gates.filter((g) => g.state === 'hit').length, miss = run.gates.findIndex((g) => g.state !== 'hit');
    if (hit < 3) { bad.push({ w: 5, text: ['진입', '안쪽', '탈출'][miss] + ' 게이트 놓침' }); medal = hit === 2 && medal ? 'bronze' : null; }
    else good.unshift('게이트 3 / 3');
  }
  if (l.id === 'down') {
    const ga = me.gear[me.k(Math.max(w.apex, run.gasP))], gr = r.gear[r.k(Math.max(w.apex, run.gasP))];
    if (ga > gr) bad.push({ w: 0.6 + (ga - gr) * 0.4, text: `${ga}단 탈출, 기준 ${gr}단` }); else good.unshift(`${gr}단 퍼펙트`);
    if (run.denied > 1) bad.push({ w: 0.3 + run.denied * 0.1, text: `시프트 다운 빠름 ${run.denied}회` });
  }
  // a brush with the wall costs the shine, a real crash the medal
  if (lost) medal = null; else if (ran && medal) medal = 'bronze';
  return done(medal, gap, lost ? '코너 이탈' : `${gap < 0 ? '−' : '+'}${Math.abs(gap).toFixed(2)}`);
}
/** is a new result better than the one on record? */
export const beats = (l: Lesson, a: { medal: LessonMedal; score: number }, b: { medal: LessonMedal; score: number } | null): boolean => {
  const v = (m: LessonMedal) => (m === 'gold' ? 3 : m === 'silver' ? 2 : m === 'bronze' ? 1 : 0);
  return !b || v(a.medal) > v(b.medal) || (v(a.medal) === v(b.medal) && (l.kind === 'shift' || l.kind === 'pass' ? a.score > b.score : a.score < b.score));
};
