import type { SurveyId } from './survey';

export type ThemeId = 'river' | 'coast' | 'airfield' | 'city' | 'forest' | 'desert' | 'ardennes' | 'satoyama' | 'paulista';

/**
 * Circuits are drawn as closed polygons whose vertices are rounded with a fillet radius,
 * then smoothed so curvature ramps in and out like a real clothoid.
 * x → right, z → down when viewed on a map. Metres.
 */
export interface CircuitDef {
  id: string;
  name: string;
  nameKo: string;
  /** in Korea: only here do boards, signs and lettering along the road carry Hangul */
  korean?: true;
  theme: ThemeId;
  verts: [x: number, z: number, radius: number][];
  /** which polygon edge the start line sits on (from verts[i] to verts[i+1]) and how far along it (0..1) */
  startEdge: number;
  startFrac: number;
  halfWidth: number;
  /** [fraction of lap, height m] */
  elevation: [number, number][];
  /** real hills: how far the elevation keys are rounded off, in samples of 2 m (28 = gentle, as everywhere else). Dips press the car down and crests lift it, in the physics too */
  relief?: number;
  /** measured, not drawn: line, widths, heights, run-off, pit lane and land come from the survey of a real place; verts, elevation and the pit distances are not used */
  survey?: SurveyId;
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
  /** cape: the land is drawn by hand, sea all round (cape.ts) */
  terrain: { amp: number; scale: number; seaAngle?: number; seaDist?: number; cape?: boolean };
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
    korean: true,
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
    terrain: { amp: 26, scale: 260, seaAngle: 90, seaDist: 60, cape: true },
    rainChance: 0.4,
    sun: { azimuth: 222, elevation: 28 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    id: 'hanbit',
    name: 'HANBIT CITY',
    nameKo: '한빛 시티',
    korean: true,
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
    // a pass road: it never lies still. Up in steps to the ridge, over blind crests, then down into the valley through one dip after the other
    elevation: [[0, 20], [0.0352, 22.6], [0.067, 19.6], [0.0916, 21.5], [0.1128, 31], [0.1233, 32.2], [0.1392, 30.2], [0.1604, 41.5], [0.1736, 43.6], [0.1912, 37.2], [0.2026, 38.5], [0.2308, 55.5], [0.2396, 56.6], [0.2529, 53.4], [0.2722, 60], [0.289, 65.6], [0.3031, 63.6], [0.3225, 69.6], [0.3436, 76.5], [0.3577, 75.6], [0.393, 53], [0.4053, 50.6], [0.4203, 53.2], [0.4405, 45], [0.4529, 42.4], [0.4643, 43.4], [0.4775, 39.5], [0.5022, 26.5], [0.511, 25.4], [0.5225, 27.6], [0.5436, 17.6], [0.5515, 17], [0.5665, 20.4], [0.5903, 12.4], [0.6132, 6.6], [0.6247, 5.6], [0.6449, 11.2], [0.6564, 12.6], [0.6784, 6.4], [0.6881, 6], [0.7154, 13.2], [0.7278, 12.4], [0.7489, 6], [0.7577, 5.6], [0.7824, 15.4], [0.7947, 16.6], [0.8176, 12.6], [0.8388, 11], [0.8581, 17], [0.8705, 18], [0.8863, 16.4], [0.904, 20.6], [0.9181, 21.6], [0.9392, 19.4], [0.9604, 20]],
    relief: 8,
    pitSide: -1, pitEntry: 300, pitExit: 300,
    street: false,
    cornerNames: ['대장간', '고사리', '바람골', '능선', '독수리', '전망대', '이끼', '바늘귀', '물레방아', '안개', '참나무', '메아리', '사냥꾼', '돌다리', '종탑', '귀환'],
    terrain: { amp: 64, scale: 330 },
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
  {
    // the real lap of Spa-Francorchamps out of open survey data, under a name of our own (tools/spa/README.md)
    id: 'spa',
    name: 'VALFAGNE',
    nameKo: '발파뉴',
    theme: 'ardennes',
    survey: 'spa',
    verts: [], startEdge: 0, startFrac: 0,
    halfWidth: 5,
    elevation: [[0, 57]],
    relief: 3,
    pitSide: -1, pitEntry: 360, pitExit: 552,
    street: false,
    cornerNames: [],
    terrain: { amp: 0, scale: 300 },
    rainChance: 0.7,
    sun: { azimuth: 214, elevation: 33 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    // the real lap of Silverstone out of open survey data, under a name of our own (tools/silverstone/README.md)
    id: 'silverstone',
    name: 'LARKSTONE',
    nameKo: '라크스톤',
    theme: 'airfield',
    survey: 'silverstone',
    verts: [], startEdge: 0, startFrac: 0,
    halfWidth: 6.5,
    elevation: [[0, 3]],
    relief: 3,
    pitSide: -1, pitEntry: 715, pitExit: 468,
    street: false,
    cornerNames: [],
    terrain: { amp: 0, scale: 300 },
    rainChance: 0.6,
    sun: { azimuth: 226, elevation: 41 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    // the real lap of Monza out of open survey data, under a name of our own (tools/monza/README.md)
    id: 'monza',
    name: 'QUERCETO',
    nameKo: '퀘르체토',
    theme: 'ardennes',
    survey: 'monza',
    verts: [], startEdge: 0, startFrac: 0,
    halfWidth: 6,
    elevation: [[0, 0]],
    relief: 3,
    pitSide: -1, pitEntry: 560, pitExit: 420,
    street: false,
    cornerNames: [],
    terrain: { amp: 0, scale: 300 },
    rainChance: 0.24,
    sun: { azimuth: 214, elevation: 33 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    // the real lap of Suzuka out of open survey data, under a name of our own (tools/suzuka/README.md): the one that runs over itself on a bridge
    id: 'suzuka',
    name: 'SUZUNE',
    nameKo: '스즈네',
    theme: 'satoyama',
    survey: 'suzuka',
    verts: [], startEdge: 0, startFrac: 0,
    halfWidth: 5.6,
    elevation: [[0, 15]],
    relief: 3,
    pitSide: -1, pitEntry: 570, pitExit: 185,
    street: false,
    cornerNames: [],
    terrain: { amp: 0, scale: 300 },
    rainChance: 0.45,
    sun: { azimuth: 238, elevation: 47 },
    night: false,
    laps: 5,
    medals: [0, 0, 0],
  },
  {
    id: 'interlagos',
    name: 'LAGOS ALTOS',
    nameKo: '라고스 알토스',
    theme: 'paulista',
    survey: 'interlagos',
    verts: [], startEdge: 0, startFrac: 0,
    halfWidth: 6,
    elevation: [[0, 0]],
    relief: 3,
    pitSide: 1, pitEntry: 460, pitExit: 805,
    street: false,
    cornerNames: [],
    terrain: { amp: 0, scale: 300 },
    rainChance: 0.52,
    sun: { azimuth: 300, elevation: 48 },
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
  korean: true,
  theme: 'river',
  verts: [[-450, 130, 146], [450, 130, 146], [450, -170, 146], [-450, -170, 146]],
  startEdge: 0, startFrac: 0.42,
  halfWidth: 11,
  // the far straight is the hill course, over and over again with every lap: a wall to climb, a blind crest, a plunge into a dip, a hump, a hole in the road and three waves
  elevation: [[0, 2.2], [0.3678, 2.2], [0.3794, 2.4], [0.4213, 13.2], [0.4399, 15], [0.4586, 13.2], [0.4981, 2.6], [0.5074, 2.4], [0.5307, 7.4], [0.5391, 7.8], [0.5484, 6.6], [0.5689, -0.6], [0.5773, -1], [0.5857, 0], [0.6108, 6], [0.6182, 6.2], [0.6369, 2.4], [0.6406, 2.4], [0.6555, 5], [0.6601, 5], [0.676, 2.2], [0.6844, 2.2], [0.9963, 2.2]],
  relief: 5,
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
