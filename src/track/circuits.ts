export type ThemeId = 'coast' | 'city' | 'forest' | 'desert';

/**
 * Circuits are drawn as closed polygons whose vertices are rounded with a fillet radius,
 * then smoothed so curvature ramps in and out like a real clothoid.
 * x → right, z → down when viewed on a map. Metres.
 */
export interface CircuitDef {
  id: string;
  name: string;
  nameKo: string;
  place: string;
  theme: ThemeId;
  blurb: string;
  /** what the corners reward, used in menus */
  character: string;
  verts: [x: number, z: number, radius: number][];
  /** which polygon edge the start line sits on (from verts[i] to verts[i+1]) and how far along it (0..1) */
  startEdge: number;
  startFrac: number;
  halfWidth: number;
  /** [fraction of lap, height m] */
  elevation: [number, number][];
  /** degrees of banking per corner strength; keyed overrides [frac0, frac1, deg] */
  bankOverrides?: [number, number, number][];
  /** side of the pit lane, +1 = left of the driving direction */
  pitSide: 1 | -1;
  /** metres before/after the start line */
  pitEntry: number;
  pitExit: number;
  /** wall-lined street circuit */
  street: boolean;
  cornerNames: string[];
  terrain: { amp: number; scale: number; seaAngle?: number; seaDist?: number };
  /** probability that a 'dynamic' weather race sees rain */
  rainChance: number;
  sun: { azimuth: number; elevation: number };
  night: boolean;
  laps: number;
  /** medal lap times (s) for time trial: gold, silver, bronze; filled after tuning */
  medals: [number, number, number];
  smooth?: number;
  /** mirror the map east-west (turns a left-hand circuit into a right-hand one) */
  mirror?: boolean;
}

export const CIRCUITS: CircuitDef[] = [
  {
    id: 'marea',
    name: 'PUNTA MAREA',
    nameKo: '푼타 마레아',
    place: '남쪽 해안 · 늦은 오후',
    theme: 'coast',
    blurb: '항구를 끼고 도는 5킬로미터. 긴 직선 끝의 1번 코너는 브레이크를 늦게 밟는 사람의 것.',
    character: '슬립스트림 · 늦은 브레이크',
    verts: [
      [-560, 300, 0],
      [640, 300, 24],
      [600, 110, 40],
      [850, 20, 85],
      [830, -360, 95],
      [470, -440, 70],
      [400, -230, 38],
      [120, -200, 42],
      [70, -450, 30],
      [-180, -440, 42],
      [-220, -190, 60],
      [-480, -110, 36],
      [-540, -370, 34],
      [-880, -330, 90],
      [-900, 40, 190],
      [-760, 300, 62],
    ],
    startEdge: 0, startFrac: 0.4,
    halfWidth: 7,
    elevation: [[0, 4], [0.12, 4], [0.2, 9], [0.3, 17], [0.4, 14], [0.5, 8], [0.6, 11], [0.72, 15], [0.82, 8], [0.92, 4]],
    pitSide: -1, pitEntry: 330, pitExit: 330,
    street: false,
    cornerNames: ['방파제', '등대', '하버 스위퍼', '절벽', '올리브', '테라스', '마리나', '시에스타', '솔트', '갈매기', '선셋', '소금밭', '종탑', '포구', '라스트 콜'],
    terrain: { amp: 26, scale: 260, seaAngle: 90, seaDist: 60 },
    rainChance: 0.4,
    sun: { azimuth: 215, elevation: 24 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    id: 'hanbit',
    name: 'HANBIT CITY',
    nameKo: '한빛 시티',
    place: '도심 스트리트 · 밤',
    theme: 'city',
    blurb: '간판 불빛 사이, 벽까지 30센티. 비가 오면 도시 전체가 거울이 된다.',
    character: '벽에 붙는 배짱 · 트랙션',
    verts: [
      [-520, 260, 0],
      [560, 260, 26],
      [560, 90, 24],
      [760, 90, 30],
      [760, -260, 40],
      [560, -400, 70],
      [250, -360, 55],
      [210, -120, 26],
      [0, -110, 28],
      [-30, -400, 34],
      [-300, -430, 160],
      [-640, -330, 60],
      [-600, -130, 45],
      [-780, -20, 50],
      [-760, 260, 42],
    ],
    startEdge: 0, startFrac: 0.42,
    halfWidth: 6.4,
    elevation: [[0, 2], [0.15, 2], [0.3, 6], [0.42, 9], [0.55, 5], [0.7, 2], [0.85, 3]],
    mirror: true, pitSide: 1, pitEntry: 320, pitExit: 300,
    street: true,
    cornerNames: ['네온 게이트', '육교', '광장', '강변로', '야시장', '터미널', '골목', '시청', '전광판', '롱 브리지', '환승역', '남문', '첫차', '새벽'],
    terrain: { amp: 0, scale: 200 },
    rainChance: 0.55,
    sun: { azimuth: 140, elevation: 40 },
    night: true,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    id: 'eisental',
    name: 'EISENTAL',
    nameKo: '아이젠탈',
    place: '산악 숲 · 흐린 아침',
    theme: 'forest',
    blurb: '고저차 58미터. 다운포스를 믿고 발을 떼지 않는 사람만 아는 S자가 있다.',
    character: '고속 코너 · 다운포스',
    verts: [
      [-420, 420, 0],
      [500, 420, 42],
      [590, 220, 95],
      [380, 60, 90],
      [560, -140, 95],
      [860, -230, 60],
      [890, -570, 75],
      [560, -660, 120],
      [300, -470, 110],
      [130, -660, 20],
      [-120, -340, 120],
      [-430, -350, 75],
      [-560, -600, 90],
      [-900, -500, 95],
      [-850, -130, 200],
      [-560, 20, 26],
      [-700, 420, 60],
    ],
    startEdge: 0, startFrac: 0.45,
    halfWidth: 6.8,
    elevation: [[0, 20], [0.08, 20], [0.17, 38], [0.26, 58], [0.36, 62], [0.46, 44], [0.55, 26], [0.64, 12], [0.74, 6], [0.84, 14], [0.93, 20]],
    pitSide: -1, pitEntry: 300, pitExit: 300,
    street: false,
    cornerNames: ['대장간', '고사리', '바람골', '능선', '독수리', '전망대', '이끼', '바늘귀', '물레방아', '안개', '참나무', '메아리', '사냥꾼', '돌다리', '종탑', '귀환'],
    terrain: { amp: 55, scale: 330 },
    rainChance: 0.75,
    sun: { azimuth: 60, elevation: 34 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    id: 'sarab',
    name: 'SARAB',
    nameKo: '사라브',
    place: '사막 · 해 질 녘',
    theme: 'desert',
    blurb: '신기루라는 이름의 서킷. 노을과 조명이 교대하는 시간에 달린다.',
    character: '긴 직선 · 트레일 브레이킹',
    verts: [
      [-640, 380, 0],
      [660, 380, 28],
      [520, 190, 30],
      [780, 60, 55],
      [920, -280, 150],
      [640, -500, 48],
      [400, -240, 60],
      [200, -290, 26],
      [190, -590, 48],
      [-230, -560, 100],
      [-330, -260, 40],
      [-70, -40, 22],
      [-300, 130, 48],
      [-600, -70, 55],
      [-560, -430, 70],
      [-910, -440, 85],
      [-910, 380, 58],
    ],
    startEdge: 0, startFrac: 0.42,
    halfWidth: 7.4,
    elevation: [[0, 6], [0.12, 6], [0.22, 14], [0.33, 20], [0.45, 12], [0.55, 7], [0.65, 11], [0.78, 5], [0.9, 6]],
    mirror: true, pitSide: 1, pitEntry: 340, pitExit: 330,
    street: false,
    cornerNames: ['오아시스', '초승달', '대상 행렬', '모래폭풍', '낙타 등', '우물', '별자리', '천막', '신기루', '전갈', '향신료', '석양', '사구', '등불', '성벽', '귀로'],
    terrain: { amp: 18, scale: 300 },
    rainChance: 0.12,
    sun: { azimuth: 250, elevation: 7 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
];

export const circuitById = (id: string) => CIRCUITS.find((c) => c.id === id) ?? CIRCUITS[0];
