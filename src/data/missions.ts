import type { Compound, Difficulty, WeatherMode } from '../core/types';

export type MissionId = 'clean' | 'launch' | 'traffic' | 'battery' | 'rival' | 'rain' | 'defend' | 'survive' | 'tyres' | 'wound' | 'pit' | 'podium' | 'shower' | 'last' | 'ace';
/** what the medal is measured by: seconds, place at the end, cars passed, or seconds ahead of the one rival */
export type Measure = 'time' | 'place' | 'count' | 'gap';

export interface Mission {
  id: MissionId; name: string;
  /** what to do, in a few words */
  goal: string;
  /** 0 a first drive is enough, 1 takes some tries, 2 takes all there is */
  tier: 0 | 1 | 2;
  circuitId: string; weather: WeatherMode; compound: Compound; laps: number; grid: number; cars: number; difficulty: Difficulty;
  by: Measure;
  /** gold, silver, bronze */
  marks: [number, number, number];
  /** over after this many seconds, whatever happens */
  limit: number;
  /** how long it keeps somebody busy: what the pay is worked out from */
  span: number;
  /** how much of the task: seconds of boost, cars, per cent of rubber */
  need?: number;
  /** the sky and the luck of the others are the same on every try */
  seed?: number;
  /** who is there, in the order of the grid (driver ids); otherwise a mix */
  field?: string[];
  /** on the move from the first moment: metres to the line, speed, and how far the others are ahead (+) or behind (-) */
  roll?: { at: number; kmh: number; gaps: number[]; lanes?: boolean };
  /** the others: share of the grip they use and of their power; a cap on their speed in km/h */
  ease?: { grip: number; power: number; cap?: number };
  /** the flap may open from the first lap on */
  drs?: boolean;
  /** ends here, metres after the line */
  to?: number;
}

export const MISSIONS: Mission[] = [
  // ── a first drive is enough
  { id: 'clean', name: '흠 없는 한 바퀴', goal: '벽도 이탈도 없이 완주', tier: 0, circuitId: 'beodeul', weather: 'dry', compound: 'S', laps: 1, grid: 1, cars: 1, difficulty: 0, by: 'time', marks: [52, 59, 72], limit: 72, span: 58 },
  { id: 'launch', name: '스타트 대시', goal: '1번 코너까지 앞으로', tier: 0, circuitId: 'marea', weather: 'dry', compound: 'S', laps: 1, grid: 10, cars: 12, difficulty: 0, by: 'place', marks: [2, 5, 8], limit: 40, span: 40, to: 800 },
  { id: 'traffic', name: '추월 본능', goal: '한 바퀴 동안 추월', tier: 0, circuitId: 'beodeul', weather: 'dry', compound: 'S', laps: 1, grid: 17, cars: 17, difficulty: 0, by: 'count', marks: [14, 10, 6], limit: 90, span: 58, roll: { at: -330, kmh: 210, gaps: [110, 170, 230, 300, 370, 440, 510, 590, 670, 750, 830, 920, 1010, 1100, 1200, 1300] }, ease: { grip: 0.62, power: 0.6, cap: 205 } },
  { id: 'battery', name: '전력 질주', goal: '배터리 부스트 12초', tier: 0, circuitId: 'marea', weather: 'dry', compound: 'S', laps: 1, grid: 1, cars: 1, difficulty: 0, by: 'time', marks: [88, 99, 118], limit: 118, span: 96, need: 12 },
  { id: 'rival', name: '첫 라이벌', goal: '1대1, 먼저 결승선으로', tier: 0, circuitId: 'sarab', weather: 'dry', compound: 'S', laps: 1, grid: 2, cars: 2, difficulty: 0, by: 'gap', marks: [8, 0, -4], limit: 160, span: 112, field: ['merriweather'], ease: { grip: 0.9, power: 0.95 } },
  // ── some tries
  { id: 'rain', name: '빗속의 추월', goal: '빗길에서 3대 추월', tier: 1, circuitId: 'beodeul', weather: 'rain', compound: 'I', laps: 1, grid: 9, cars: 9, difficulty: 1, by: 'time', marks: [62, 67, 80], limit: 90, span: 70, need: 3 },
  { id: 'defend', name: '선두 방어', goal: '두 바퀴 동안 1위 지키기', tier: 1, circuitId: 'marea', weather: 'dry', compound: 'M', laps: 2, grid: 1, cars: 8, difficulty: 2, by: 'place', marks: [1, 2, 3], limit: 240, span: 185 },
  { id: 'survive', name: '서바이벌', goal: '20초마다 꼴찌 탈락', tier: 1, circuitId: 'sarab', weather: 'dry', compound: 'M', laps: 3, grid: 6, cars: 8, difficulty: 1, by: 'place', marks: [1, 2, 3], limit: 200, span: 150 },
  { id: 'tyres', name: '한 세트의 한계', goal: '타이어 54% 남기고 완주', tier: 1, circuitId: 'hanbit', weather: 'dry', compound: 'M', laps: 2, grid: 1, cars: 1, difficulty: 1, by: 'time', marks: [161, 174, 195], limit: 195, span: 172, need: 54 },
  { id: 'wound', name: '부러진 날개', goal: '부서진 차로 선두 지키기', tier: 1, circuitId: 'eisental', weather: 'dry', compound: 'M', laps: 1, grid: 1, cars: 7, difficulty: 2, by: 'place', marks: [1, 2, 3], limit: 150, span: 105, roll: { at: -300, kmh: 220, gaps: [-190, -215, -240, -265, -290, -315] } },
  // ── all there is
  { id: 'pit', name: '피트 스프린트', goal: '첫 바퀴에 피트, 한 번만 정차', tier: 2, circuitId: 'sarab', weather: 'dry', compound: 'S', laps: 2, grid: 1, cars: 1, difficulty: 2, by: 'time', marks: [233, 240, 250], limit: 250, span: 246 },
  { id: 'podium', name: '포디움 추격전', goal: '6위에서 포디움으로', tier: 2, circuitId: 'marea', weather: 'dry', compound: 'S', laps: 2, grid: 6, cars: 10, difficulty: 2, by: 'place', marks: [1, 2, 3], limit: 230, span: 185, ease: { grip: 0.972, power: 1 } },
  { id: 'shower', name: '소나기', goal: '비가 오면 타이어 교체', tier: 2, circuitId: 'beodeul', weather: 'dynamic', compound: 'S', laps: 5, grid: 10, cars: 12, difficulty: 3, by: 'place', marks: [1, 2, 3], limit: 420, span: 290, seed: 274 },
  { id: 'last', name: '마지막 한 바퀴', goal: '6위에서 역전 우승', tier: 2, circuitId: 'spa', weather: 'dry', compound: 'S', laps: 1, grid: 6, cars: 6, difficulty: 2, by: 'place', marks: [1, 2, 3], limit: 170, span: 125, roll: { at: -260, kmh: 200, gaps: [30, 62, 96, 132, 170] }, drs: true, ease: { grip: 0.91, power: 0.96, cap: 275 }, field: ['kereama', 'castellane', 'callahan', 'dragan', 'kang'] },
  { id: 'ace', name: '에이스', goal: '최강자와 1대1', tier: 2, circuitId: 'hanbit', weather: 'dry', compound: 'S', laps: 2, grid: 2, cars: 2, difficulty: 3, by: 'gap', marks: [3, 0, -0.7], limit: 230, span: 170, field: ['thorne'] },
];
export const missionById = (id: string | undefined): Mission => MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
export const ranks = ['gold', 'silver', 'bronze'] as const;
export type MissionMedal = (typeof ranks)[number];
