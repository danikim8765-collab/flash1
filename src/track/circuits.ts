export type ThemeId = 'river' | 'coast' | 'city' | 'forest' | 'desert';

/**
 * Circuits are drawn as closed polygons whose vertices are rounded with a fillet radius,
 * then smoothed so curvature ramps in and out like a real clothoid.
 * x → right, z → down when viewed on a map. Metres.
 */
export interface CircuitDef {
  id: string;
  name: string;
  nameKo: string;
  theme: ThemeId;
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
  /** canals at height 0: centre lines and half the width of the water; the lap crosses them on stone bridges */
  water?: { half: number; bank: number; lines: [x: number, z: number][][] };
  /** made for a first drive: no gravel, paved run-off on both sides of every corner */
  easy?: boolean;
  /** a practice ground: everything inside the loop is tarmac to drive on as one likes, nothing is timed or counted */
  open?: boolean;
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
    // the first circuit everybody sees: a wide road through a willow village on the water, nothing tighter than a long bend
    id: 'beodeul',
    name: 'BEODEULLAE',
    nameKo: '버들내',
    theme: 'river',
    verts: [
      [-470, 350, 0],
      [570, 350, 84],
      [630, 40, 140],
      [560, -200, 92],
      [250, -120, 170],
      [40, -390, 96],
      [-330, -360, 120],
      [-430, -110, 190],
      [-740, -60, 78],
      [-760, 350, 90],
    ],
    startEdge: 0, startFrac: 0.4,
    halfWidth: 10,
    elevation: [[0, 2.4], [0.13, 2.2], [0.212, 4.6], [0.29, 2.1], [0.37, 2.1], [0.434, 4.8], [0.5, 2.3], [0.6, 2.9], [0.71, 2.1], [0.784, 4.6], [0.86, 2.4]],
    pitSide: -1, pitEntry: 300, pitExit: 300,
    street: false, easy: true,
    cornerNames: ['물레방아', '버들길', '돌다리', '나루터', '꽃그늘', '기와골', '징검다리', '노을목', '등불', '마중'],
    terrain: { amp: 9, scale: 300 },
    water: { half: 17, bank: 1.1, lines: [
      // follows the road from one side to the other …
      [[-1060, 150], [-940, 185], [-830, 186], [-751, 180], [-702, 146], [-694, 60], [-688, 0], [-650, -28], [-577, -34], [-490, -44], [-411, -80], [-354, -158], [-336, -218], [-310, -275], [-270, -312], [-200, -326], [-120, -330], [-50, -296], [20, -232], [95, -215], [146, -254], [190, -290], [240, -288], [300, -245], [390, -226], [490, -244], [570, -236], [628, -190], [655, -100], [685, -20], [694, 60], [690, 165]],
      // … and through the village inside the lap
      [[960, 215], [800, 185], [690, 168], [601, 190], [520, 208], [420, 228], [220, 238], [0, 228], [-200, 238], [-400, 218], [-560, 160], [-696, 108]],
    ] },
    rainChance: 0.25,
    sun: { azimuth: 128, elevation: 36 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    id: 'marea',
    name: 'PUNTA MAREA',
    nameKo: '푼타 마레아',
    theme: 'coast',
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
    theme: 'city',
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
    theme: 'forest',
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
    theme: 'desert',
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

/** the practice ground beside the village: a loop of road round a yard as big as an airfield. Not a circuit to race on, so it is in no list */
export const YARD: CircuitDef = {
  id: 'yard',
  name: 'YARD',
  nameKo: '훈련장',
  theme: 'river',
  verts: [[-450, 130, 126], [450, 130, 126], [450, -130, 126], [-450, -130, 126]],
  startEdge: 0, startFrac: 0.42,
  halfWidth: 11,
  elevation: [[0, 2.2]],
  pitSide: -1, pitEntry: 250, pitExit: 270,
  street: false, easy: true, open: true,
  cornerNames: ['앞마당', '뒷마당'],
  terrain: { amp: 10, scale: 280 },
  rainChance: 0,
  sun: { azimuth: 128, elevation: 40 },
  night: false,
  laps: 5,
  medals: [0, 0, 0],
};
export const circuitById = (id: string) => CIRCUITS.find((c) => c.id === id) ?? (id === YARD.id ? YARD : CIRCUITS[0]);
