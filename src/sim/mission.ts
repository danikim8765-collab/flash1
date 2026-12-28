/**
 * A mission: one task in a race that is set up for it. Watches the race, says what the medal would be right now, and ends it.
 * What there is to do and what it takes stands in data/missions.ts. Pure simulation: tests and tools drive it headless.
 */
import { clamp, formatTime, mod } from '../core/math';
import { MISSIONS, missionById, ranks, type Mission, type MissionMedal } from '../data/missions';
import { pedalToward, steerToward } from './follow';
import type { RaceSession, Tutor } from './session';
import type { Vehicle } from './vehicle';

export { MISSIONS, missionById, ranks, type Mission, type MissionMedal };

/** seconds everybody rolls along before a flying start is let go */
export const ROLL_IN = 3;
/** the knockout: first cut, and the time between cuts, s */
export const CUT = { first: 26, every: 20 };

export interface MissionResult { medal: MissionMedal | null; reason: string; time: number; /** what the medal was measured by */ score: number }
/** what the screen shows while it runs: one figure, how much of the task is done, and the medal this is worth at the moment */
export interface MissionLive { medal: MissionMedal | null; figure: string; unit: string; /** things to collect: how many of how many */ pips: [done: number, of: number] | null; /** 0..1 of a bar, and where the mark on it is; -1 = no bar */ bar: number; mark: number; alarm: boolean }

/** lower is better, whatever it is measured by; this is what the record keeps */
export const scoreOf = (m: Mission, r: { time: number; score: number }): number => (m.by === 'time' ? r.time : m.by === 'place' ? r.score : -r.score);
/** a record as it is written on the screen */
export const showScore = (m: Mission, v: number): string => (m.by === 'time' ? formatTime(v) : m.by === 'place' ? v + '위' : m.by === 'count' ? -v + '대' : (-v < 0 ? '−' : '+') + Math.abs(v).toFixed(2));
/** what a medal takes, as short as it goes */
export const showMark = (m: Mission, i: number): string => (m.by === 'time' ? formatTime(m.marks[i], 1) : m.by === 'count' ? m.marks[i] + '대' : m.by === 'gap' ? (m.marks[i] === 0 ? '승리' : Math.abs(m.marks[i]) + (m.marks[i] > 0 ? '초 앞' : '초 뒤')) : m.marks[i] + '위');
/** the medal a figure is worth */
export function medalOf(m: Mission, v: number): MissionMedal | null { const i = m.marks.findIndex((q) => (m.by === 'time' || m.by === 'place' ? v <= q : v >= q)); return i < 0 ? null : ranks[i]; }

const RATE = [1.2, 1.4, 1.7], GRADE = { gold: 1.6, silver: 1.25, bronze: 1 } as const;
/** what is left of the pay for a medal one already has */
export const AGAIN = 0.35;
/** longer and harder pays more, a better medal pays in full once, and driving slowly never pays */
export const payout = (m: Mission, medal: MissionMedal, have?: MissionMedal): number =>
  Math.max(5, Math.round((m.span * RATE[m.tier] * GRADE[medal] * (have && ranks.indexOf(medal) >= ranks.indexOf(have) ? AGAIN : 1)) / 5) * 5);

export class MissionRun implements Tutor {
  readonly car; readonly standing;
  result: MissionResult | null = null;
  /** the knockout: seconds to the next cut, and who is out */
  cut = CUT.first; readonly out = new Set<number>();
  private passed = new Set<number>(); private ahead = new Set<number>(); private boost = 0; private failure = ''; private called = false; private t0 = 0; private said = 9; private hurt = false; private lanes: number[] = [];

  constructor(readonly session: RaceSession, readonly mission: Mission) {
    const s = session, m = mission, me = s.playerCar(0)!; this.car = me.st; this.standing = s.standings.find((q) => q.car === this.car.id)!;
    for (const v of s.vehicles) if (v !== me && m.ease) { v.pace = m.ease.grip; v.perf.power *= m.ease.power; if (m.ease.cap) v.cap = m.ease.cap / 3.6; }
    if (m.drs) s.drsLap = 0;
    if (m.roll) {
      const q = m.roll, L = s.track.length, u = q.kmh / 3.6, others = s.vehicles.filter((v) => v !== me);
      s.roll([{ v: me, dist: q.at }, ...others.map((v, i) => ({ v, dist: q.at + (q.gaps[i] ?? 0) }))].map(({ v, dist }) => ({ id: v.st.id, s: mod(dist, L), d: s.track.line[s.track.idx(dist)], speed: u, dist })));
      this.t0 = s.time + ROLL_IN;
    }
    for (const c of s.cars) { this.lanes[c.id] = c.d; if (c.dist > this.car.dist) this.ahead.add(c.id); }
    const mine = (k: 'trackLimits' | 'wall', why: string) => s.events.on(k, (e) => { if (e.car === this.car.id && this.time >= 0) this.failure = why; });
    if (m.id === 'clean') { mine('trackLimits', '트랙 이탈'); mine('wall', '벽 충돌'); }
    if (m.id === 'pit') s.events.on('pitRequest', (e) => { if (e.car === this.car.id && this.car.pit.stops === 0) this.called = e.on && this.car.lap < 1; });
    s.tutor = this;
  }

  // ───────────────────────── who drives
  /** rolling in, everybody keeps station; afterwards only the car that has finished its job, and those the knockout has taken out */
  drives(v: Vehicle) { return this.time < 0 || (!!this.result && v.st === this.car && !this.car.finished) || this.out.has(v.st.id); }
  drive(v: Vehicle) {
    const t = this.session.track, c = v.st, out = this.out.has(c.id), roll = this.time < 0, side = c.d >= 0 ? 1 : -1;
    v.ctl.steer = steerToward(v, t, (i) => (out ? side * (t.hw[i] - 1.3) : t.line[i]), this.session.weather.wetLine);
    const want = roll ? this.mission.roll!.kmh / 3.6 : Math.min(out ? 34 : 48, t.vRef[t.idx(c.s + c.u * 0.1)] * 0.62), pedal = pedalToward(v, want, roll);
    v.ctl.throttle = clamp(pedal, 0, 1); v.ctl.brake = clamp(-pedal, 0, 1); v.ctl.boost = v.ctl.drs = false; if (!v.assists.autoGear) v.ctl.shift = Math.sign(v.autoGearFor(c.u) - c.gear);
  }

  // ───────────────────────── how it stands
  /** seconds since it was let go, penalties included; negative while rolling in */
  get time() { return (this.standing.finishTime || this.session.time) + this.standing.penalty - this.t0; }
  /** countdown of a flying start: 3, 2, 1, then 0 */
  get count() { return this.time < 0 ? Math.ceil(-this.time) : 0; }
  private get rubber() { return Math.floor(100 * (1 - Math.max(...this.car.wear))); }
  private get place() { return this.standing.pos; }
  /** seconds ahead of the one rival, negative when behind */
  get gap() {
    const s = this.session, r = s.standings.find((q) => q.car !== this.car.id)!, o = s.cars[r.car], c = this.car; if (o.retired) return 9;
    if (c.finished && r.finishTime) return r.finishTime + r.penalty - this.standing.finishTime - this.standing.penalty;
    return (c.dist - o.dist) / Math.max(20, c.dist > o.dist ? o.speed : c.speed) - this.standing.penalty;
  }
  /** cars that were in front and are behind now */
  private get overtaken() { let n = 0; for (const o of this.session.cars) if (o !== this.car && o.dist < this.car.dist - 1) n++; return n; }
  private get score() { const m = this.mission; return m.by === 'time' ? this.time : m.by === 'place' ? this.place : m.by === 'count' ? this.overtaken : this.gap; }
  /** is the task itself done? (being quick enough is another question) */
  private get missing(): string {
    const m = this.mission, c = this.car;
    if (m.id === 'rain' && this.passed.size < m.need!) return '추월 ' + this.passed.size + '대';
    if (m.id === 'battery' && this.boost + 1e-8 < m.need!) return '부스트 ' + this.boost.toFixed(1) + '초';
    if (m.id === 'pit' && c.pit.stops !== 1) return '피트 없음';
    return '';
  }
  get live(): MissionLive {
    const m = this.mission, c = this.car, t = Math.max(0, this.time), o: MissionLive = { medal: medalOf(m, m.by === 'time' ? t : this.score), figure: '', unit: '', pips: null, bar: -1, mark: 0, alarm: false };
    if (m.by === 'time') { const i = o.medal ? ranks.indexOf(o.medal) : 2, left = Math.max(0, m.marks[i] - t); o.figure = left.toFixed(1); o.unit = '초'; o.alarm = left < 5; }
    else if (m.by === 'place') { o.figure = String(this.place); o.unit = '위'; }
    else if (m.by === 'count') { o.figure = String(this.overtaken); o.unit = '대'; }
    else { const g = this.gap; o.figure = (g < 0 ? '−' : '+') + Math.min(99, Math.abs(g)).toFixed(1); o.unit = '초'; o.alarm = g < 0; }
    if (m.id === 'rain') o.pips = [Math.min(m.need!, this.passed.size), m.need!];
    else if (m.id === 'battery') { o.bar = clamp(this.boost / m.need!, 0, 1); o.mark = 1; }
    else if (m.id === 'tyres') { o.bar = this.rubber / 100; o.mark = m.need! / 100; o.alarm ||= this.rubber < m.need! + 6; }
    else if (m.id === 'pit') o.pips = [c.pit.stops ? 1 : 0, 1];
    else if (m.id === 'survive') { o.bar = clamp(this.cut / CUT.every, 0, 1); o.alarm = this.place > this.session.cars.length - this.out.size - 1; }
    else if (m.to) o.bar = clamp(c.dist / m.to, 0, 1);
    return o;
  }

  after(dt: number) {
    const s = this.session, c = this.car, m = this.mission, time = this.time;
    if (this.result) return;
    if (time < 0) {
      if (this.count !== this.said) { this.said = this.count; s.events.emit('lesson', { phase: 'count', n: this.said }); }
      if (m.id === 'wound' && !this.hurt && time > -2.1) { this.hurt = true; s.injure(c.id, 0.8); }
      return;
    }
    if (this.said && m.roll) { this.said = 0; s.events.emit('lesson', { phase: 'drive' }); }
    if (c.boosting) this.boost += dt;
    if (m.id === 'rain') for (const o of s.cars) {
      // A pass made off track can be tried again after giving the place back.
      if (o.dist > c.dist + 1.2 && !this.passed.has(o.id)) this.ahead.add(o.id);
      if (!this.ahead.has(o.id) || o.dist + 1.2 >= c.dist) continue; this.ahead.delete(o.id);
      if (!o.retired && !o.finished && !c.offTrack && [c, o].every((v) => v.pit.phase === 'none' || v.pit.phase === 'requested')) this.passed.add(o.id);
    }
    let done = c.finished || (!!m.to && c.dist >= m.to);
    if (m.id === 'survive') {
      this.cut -= dt; const run = s.standings.filter((q) => !s.cars[q.car].retired);
      if (this.cut <= 0 && run.length > 1) {
        const last = run[run.length - 1].car; this.cut += CUT.every;
        if (last === c.id) done = true; else { this.out.add(last); s.vehicles[last].ghost = 1e9; s.retire(last); if (run.length === 2) done = true; }
      }
      done ||= run.length === 1;
    }
    if (m.id === 'tyres' && (c.pit.stops || this.rubber < m.need!)) this.failure = c.pit.stops ? '타이어 교체' : '타이어 ' + this.rubber + '%';
    if (m.id === 'pit' && (c.pit.stops > 1 || (c.lap >= 1 && !this.called && !c.pit.stops))) this.failure = c.pit.stops > 1 ? '두 번 정차' : '첫 바퀴에 피트 없음';
    if (time > m.limit) this.failure = '시간 초과';
    if (c.retired || (s.over && !c.finished)) this.failure = '리타이어';
    if (done && !this.failure) this.failure = m.id !== 'survive' && !m.to && c.lap < m.laps ? '완주 못 함' : this.missing;
    if (!done && !this.failure) return;
    const score = this.score, medal = this.failure ? null : medalOf(m, score);
    this.result = { medal, reason: this.failure || (medal ? '' : m.by === 'place' ? this.place + '위' : m.by === 'count' ? score + '대 추월' : m.by === 'gap' ? Math.abs(score).toFixed(2) + '초 차 패배' : '시간 초과'), time, score };
  }
}
