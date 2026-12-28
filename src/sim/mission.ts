import type { Compound, Difficulty, WeatherMode } from '../core/types';
import { pedalToward, steerToward } from './follow';
import type { RaceSession } from './session';
import type { Vehicle } from './vehicle';

export interface Mission {
  id: 'clean' | 'battery' | 'rain' | 'tyres' | 'pit' | 'podium';
  name: string;
  goal: string;
  hint: string;
  tier: number;
  circuitId: string;
  weather: WeatherMode;
  compound: Compound;
  laps: number;
  grid: number;
  cars: number;
  difficulty: Difficulty;
  times: [number, number, number];
}
export const MISSIONS: Mission[] = [
  {
    id: 'clean',
    name: '흠 없는 한 바퀴',
    goal: '벽 충돌과 트랙 이탈 경고 없이 완주',
    hint: '직선에서 미리 감속하고 코너 안쪽을 보세요.',
    tier: 0,
    circuitId: 'beodeul',
    weather: 'dry',
    compound: 'S',
    laps: 1,
    grid: 1,
    cars: 1,
    difficulty: 0,
    times: [52, 59, 72],
  },
  {
    id: 'battery',
    name: '전력 질주',
    goal: '배터리 부스트를 총 12초 이상 사용',
    hint: '직선에서 가속하면서 배터리를 쓰고 제동하며 충전하세요.',
    tier: 0,
    circuitId: 'marea',
    weather: 'dry',
    compound: 'S',
    laps: 1,
    grid: 1,
    cars: 1,
    difficulty: 0,
    times: [88, 99, 118],
  },
  {
    id: 'rain',
    name: '빗속의 추월',
    goal: '빗길에서 서로 다른 차 3대 추월 후 완주',
    hint: '출발부터 추월이 인정돼요. 피트에 있는 차는 제외됩니다.',
    tier: 1,
    circuitId: 'beodeul',
    weather: 'rain',
    compound: 'I',
    laps: 1,
    grid: 9,
    cars: 9,
    difficulty: 1,
    times: [73, 84, 102],
  },
  {
    id: 'tyres',
    name: '한 세트의 한계',
    goal: '피트 없이 네 타이어 모두 잔량 54% 이상',
    hint: '급제동과 휠 스핀을 줄이세요. 가장 많이 닳은 타이어가 기준입니다.',
    tier: 1,
    circuitId: 'hanbit',
    weather: 'dry',
    compound: 'M',
    laps: 2,
    grid: 1,
    cars: 1,
    difficulty: 1,
    times: [161, 174, 195],
  },
  {
    id: 'pit',
    name: '피트 스프린트',
    goal: '첫 랩에 피트 요청 후 한 번만 정차해 완주',
    hint: '첫 랩에 피트를 요청하세요. 새 타이어로 두 번째 랩을 공략하세요.',
    tier: 2,
    circuitId: 'sarab',
    weather: 'dry',
    compound: 'S',
    laps: 2,
    grid: 1,
    cars: 1,
    difficulty: 2,
    times: [235, 249, 270],
  },
  {
    id: 'podium',
    name: '포디움 추격전',
    goal: '6위에서 출발해 3위 안에 완주',
    hint: '두 번째 랩부터 앞차와 1초 안에 붙어 DRS를 노리세요.',
    tier: 2,
    circuitId: 'marea',
    weather: 'dry',
    compound: 'S',
    laps: 2,
    grid: 6,
    cars: 10,
    difficulty: 2,
    times: [181, 191, 208],
  },
];
export const ranks = ['gold', 'silver', 'bronze'] as const;
export type MissionMedal = (typeof ranks)[number];
// Fixed target time rewards longer events without rewarding slow driving.
export function payout(m: Mission, medal: MissionMedal, lastWin?: string) {
  const rate = [1.2, 1.35, 1.5][m.tier];
  const grade = [1.5, 1.25, 1][ranks.indexOf(medal)];
  return Math.round(m.times[1] * rate * grade * (lastWin === m.id ? 0.25 : 1));
}
export interface MissionResult {
  medal: MissionMedal | null;
  reason: string;
  time: number;
  summary: string;
}

export class MissionRun {
  readonly car;
  readonly standing;
  private passed = new Set<number>();
  private ahead = new Set<number>();
  private boost = 0;
  private failure = '';
  private called = false;
  result: MissionResult | null = null;
  constructor(
    readonly session: RaceSession,
    readonly mission: Mission,
  ) {
    this.car = session.playerCar(0)!.st;
    this.standing = session.standings.find((s) => s.car === this.car.id)!;
    for (const c of session.cars) if (c.dist > this.car.dist) this.ahead.add(c.id);
    if (mission.id === 'clean') {
      session.events.on('trackLimits', (e) => {
        if (e.car === this.car.id) this.failure = '트랙 이탈 경고';
      });
      session.events.on('wall', (e) => {
        if (e.car === this.car.id) this.failure = '벽 충돌';
      });
    }
    if (mission.id === 'pit')
      session.events.on('pitRequest', (e) => {
        if (e.car === this.car.id && this.car.pit.stops === 0) this.called = e.on && this.car.lap < 1;
      });
    session.tutor = this;
  }
  /** over before the line: somebody has to take the car home while the verdict is on the screen */
  drives(v: Vehicle) {
    return !!this.result && v.st === this.car && !this.car.finished;
  }
  drive(v: Vehicle) {
    const t = this.session.track, wet = this.session.weather.wetLine;
    v.ctl.steer = steerToward(v, t, (i) => t.line[i], wet);
    const pedal = pedalToward(v, Math.min(48, t.vRef[t.idx(v.st.s + v.st.u * 0.1)] * 0.62));
    v.ctl.throttle = Math.max(0, Math.min(1, pedal)); v.ctl.brake = Math.max(0, Math.min(1, -pedal)); v.ctl.boost = false;
  }
  private get rubber() {
    return Math.floor(100 * (1 - Math.max(...this.car.wear)));
  }
  get status() {
    const c = this.car;
    switch (this.mission.id) {
      case 'rain':
        return '추월 ' + this.passed.size + (this.passed.size >= 3 ? '대 · 목표 달성' : ' / 3대');
      case 'battery':
        return '부스트 ' + (Math.floor((this.boost + 1e-8) * 10) / 10).toFixed(1) + (this.boost + 1e-8 >= 12 ? '초 · 목표 달성' : ' / 12초');
      case 'clean':
        return '무사고 · 이탈 경고 없음';
      case 'tyres':
        return '잔량 ' + this.rubber + '% / 54% · 무정차';
      case 'pit':
        return '피트 ' + c.pit.stops + ' / 1회' + (this.called ? '' : ' · 첫 랩에 요청');
      case 'podium':
        return this.standing.pos + '위 / 목표 3위';
    }
  }
  get time() {
    return (this.standing.finishTime || this.session.time) + this.standing.penalty;
  }
  after(dt: number) {
    if (this.result) return;
    const c = this.car,
      m = this.mission,
      time = this.time;
    if (c.boosting) this.boost += dt;
    if (m.id === 'rain')
      for (const other of this.session.cars) {
        // A pass made off track can be tried again after giving the place back.
        if (other.dist > c.dist + 1.2 && !this.passed.has(other.id)) this.ahead.add(other.id);
        if (!this.ahead.has(other.id) || other.dist + 1.2 >= c.dist) continue;
        this.ahead.delete(other.id);
        if (
          !other.retired &&
          !other.finished &&
          !c.offTrack &&
          [c, other].every((v) => v.pit.phase === 'none' || v.pit.phase === 'requested')
        )
          this.passed.add(other.id);
      }
    if (m.id === 'tyres' && (c.pit.stops || this.rubber < 54)) this.failure = c.pit.stops ? '타이어 교체' : '타이어 잔량 부족';
    if (m.id === 'pit' && (c.pit.stops > 1 || (c.lap >= 1 && !this.called))) this.failure = '첫 랩에 요청하고 한 번만 정차하세요';
    if (time > m.times[2]) this.failure = '제한 시간 초과';
    if (c.retired || (this.session.over && !c.finished)) this.failure = '완주 실패';
    if (c.finished && !this.failure) {
      if (c.lap < m.laps) this.failure = '랩 수 부족';
      else if (m.id === 'rain' && this.passed.size < 3) this.failure = '추월 횟수 부족';
      else if (m.id === 'battery' && this.boost + 1e-8 < 12) this.failure = '부스트 사용 시간 부족';
      else if (m.id === 'pit' && c.pit.stops !== 1) this.failure = '피트 정차 누락';
      else if (m.id === 'podium' && this.standing.pos > 3) this.failure = '포디움 진입 실패';
    }
    if (c.finished || this.failure)
      this.result = {
        medal: this.failure ? null : ranks[m.times.findIndex((t) => time <= t)],
        reason: this.failure,
        time,
        summary: this.status,
      };
  }
}
