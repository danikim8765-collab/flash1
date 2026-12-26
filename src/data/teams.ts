/** Entirely fictional teams and drivers of the FLASH ONE World Championship. */
export interface DriverTraits {
  /** 0..1, raw one-lap pace */
  pace: number;
  /** 0..1, how rarely they make mistakes */
  consistency: number;
  /** 0..1, how willing they are to dive for a gap */
  attack: number;
  /** 0..1, how hard they cover the inside */
  defence: number;
  /** 0..1, wet-weather skill */
  wet: number;
  /** 0..1, how gently they treat tyres */
  tyreCare: number;
  /** 0..1, launch quality */
  start: number;
}
export interface DriverDef {
  id: string;
  /** three-letter broadcast code */
  code: string;
  first: string;
  last: string;
  nameKo: string;
  nat: string; // fictional-world nationality label (ISO-like 3 letters)
  number: number;
  /** short personality tag, Korean */
  tag: string;
  bio: string;
  helmet: [string, string];
  traits: DriverTraits;
}
export interface TeamDef {
  id: string;
  name: string; // broadcast name, latin caps
  full: string;
  nameKo: string;
  base: string;
  /** main body colour, secondary, accent (hex) */
  primary: string;
  secondary: string;
  accent: string;
  /** readable colour for UI chips on dark background */
  ui: string;
  /** paint finish hint */
  finish: 'gloss' | 'matte' | 'metallic';
  /** car performance multiplier around 1.0 (engine / aero) */
  power: number;
  aero: number;
  motto: string;
  sponsors: string[]; // fictional
  drivers: [DriverDef, DriverDef];
}

const d = (
  id: string, code: string, first: string, last: string, nameKo: string, nat: string, number: number,
  tag: string, bio: string, helmet: [string, string],
  pace: number, consistency: number, attack: number, defence: number, wet: number, tyreCare: number, start: number,
): DriverDef => ({ id, code, first, last, nameKo, nat, number, tag, bio, helmet, traits: { pace, consistency, attack, defence, wet, tyreCare, start } });

export const TEAMS: TeamDef[] = [
  {
    id: 'vantor', name: 'VANTOR', full: 'Vantor Racing', nameKo: '밴토르', base: 'Halden',
    primary: '#1238e0', secondary: '#f3f5f8', accent: '#ff5a1f', ui: '#3d63ff', finish: 'gloss',
    power: 1.012, aero: 1.012, motto: '계산이 끝난 뒤에 달린다', sponsors: ['HELIX', 'NORDBANK', 'ORBITAL'],
    drivers: [
      d('thorne', 'THO', 'Elias', 'Thorne', '일라이어스 손', 'GBR', 4, '빙하', '실수를 기다리는 챔피언. 틈이 보이면 이미 지나가 있다.', ['#f3f5f8', '#1238e0'], 0.98, 0.96, 0.62, 0.7, 0.8, 0.85, 0.8),
      d('morishita', 'MOR', 'Kaito', 'Morishita', '모리시타 카이토', 'JPN', 21, '타이어 마술사', '남들보다 다섯 바퀴를 더 버틴다. 마지막에 무섭다.', ['#ff5a1f', '#101318'], 0.93, 0.92, 0.5, 0.55, 0.85, 0.99, 0.7),
    ],
  },
  {
    id: 'solveig', name: 'SOLVEIG', full: 'Solveig Grand Prix', nameKo: '솔베이그', base: 'Tromvik',
    primary: '#ffc21a', secondary: '#15171c', accent: '#ffffff', ui: '#ffc21a', finish: 'gloss',
    power: 1.004, aero: 1.012, motto: '해가 지지 않는 팀', sponsors: ['MIDSOL', 'FJORDLINE', 'KVIKK'],
    drivers: [
      d('lindqvist', 'LIN', 'Astrid', 'Lindqvist', '아스트리드 린드크비스트', 'SWE', 9, '레인 마스터', '비가 오면 시상대 자리가 하나 줄어든다.', ['#ffc21a', '#ffffff'], 0.94, 0.9, 0.7, 0.6, 1.0, 0.75, 0.75),
      d('aasen', 'AAS', 'Mikkel', 'Aasen', '미켈 오센', 'NOR', 33, '로켓 스타트', '신호등이 꺼지면 세 자리는 앞에 있다. 지키는 건 다른 문제.', ['#15171c', '#ffc21a'], 0.88, 0.76, 0.8, 0.5, 0.9, 0.55, 1.0),
    ],
  },
  {
    id: 'aurelio', name: 'AURELIO', full: 'Aurelio Corse', nameKo: '아우렐리오', base: 'Montefiore',
    primary: '#8c0d2c', secondary: '#f4e9d8', accent: '#d8a24a', ui: '#d02850', finish: 'metallic',
    power: 1.016, aero: 0.998, motto: '우아하게, 그러나 먼저', sponsors: ['CASA LUME', 'VETTA', 'PIAZZALE'],
    drivers: [
      d('bressan', 'BRE', 'Matteo', 'Bressan', '마테오 브레산', 'ITA', 27, '문 닫는 남자', '안쪽은 항상 잠겨 있다. 백미러를 앞유리만큼 본다.', ['#8c0d2c', '#d8a24a'], 0.92, 0.84, 0.72, 1.0, 0.65, 0.6, 0.72),
      d('ferran', 'FRN', 'Lucía', 'Ferrán', '루시아 페란', 'ESP', 55, '예선의 여왕', '한 바퀴는 누구보다 빠르다. 타이어가 그걸 싫어할 뿐.', ['#f4e9d8', '#8c0d2c'], 0.97, 0.82, 0.66, 0.6, 0.7, 0.42, 0.7),
    ],
  },
  {
    id: 'mirae', name: 'MIRAE', full: 'Mirae Motorsport', nameKo: '미래 모터스포트', base: 'Hanbit',
    primary: '#00a38d', secondary: '#f2f0e8', accent: '#ff4a2b', ui: '#12c9ae', finish: 'gloss',
    power: 1.0, aero: 1.008, motto: '내일을 먼저 달린다', sponsors: ['단청', 'HANEUL AIR', 'NURI'],
    drivers: [
      d('kang', 'KAN', 'Do-yun', 'Kang', '강도윤', 'KOR', 7, '늦은 브레이크', '100미터 표지판은 장식이라고 믿는다.', ['#f2f0e8', '#ff4a2b'], 0.93, 0.78, 0.97, 0.66, 0.76, 0.6, 0.82),
      d('yoon', 'YOO', 'Ha-ram', 'Yoon', '윤하람', 'KOR', 88, '조용한 추격자', '무전에서 제일 말이 없고, 후반 랩타임이 제일 고르다.', ['#00a38d', '#f2f0e8'], 0.9, 0.93, 0.52, 0.58, 0.82, 0.9, 0.66),
    ],
  },
  {
    id: 'noctis', name: 'NOCTIS', full: 'Noctis Engineering', nameKo: '녹티스', base: 'Sibiu Heights',
    primary: '#17131f', secondary: '#8f45ff', accent: '#e6dcff', ui: '#9b5cff', finish: 'matte',
    power: 1.008, aero: 1.0, motto: '어둠이 더 빠르다', sponsors: ['UMBRA', 'VOLTAIC', 'NACHT'],
    drivers: [
      d('dragan', 'DRA', 'Viktor', 'Drăgan', '빅토르 드러간', 'ROU', 66, '악당', '바퀴를 맞대는 걸 인사라고 생각한다.', ['#17131f', '#8f45ff'], 0.91, 0.74, 1.0, 0.95, 0.6, 0.4, 0.8),
      d('wrona', 'WRO', 'Zofia', 'Wrona', '조피아 브로나', 'POL', 13, '야행성', '야간 레이스 승률 1위. 낮에는 졸려 보인다.', ['#8f45ff', '#e6dcff'], 0.89, 0.86, 0.74, 0.7, 0.72, 0.66, 0.76),
    ],
  },
  {
    id: 'kestrel', name: 'KESTREL', full: 'Kestrel Grand Prix', nameKo: '케스트럴', base: 'Dunmore',
    primary: '#ff5c12', secondary: '#f6f1e7', accent: '#23324d', ui: '#ff6d2a', finish: 'gloss',
    power: 0.998, aero: 1.0, motto: '바람을 읽는 새', sponsors: ['ARDENT', 'SKYLARK', 'PEAT & CO'],
    drivers: [
      d('callahan', 'CAL', 'Rory', 'Callahan', '로리 캘러핸', 'IRL', 18, '전부 아니면 전무', '우승 아니면 리타이어. 중계팀이 제일 좋아한다.', ['#ff5c12', '#23324d'], 0.92, 0.58, 0.95, 0.72, 0.85, 0.45, 0.85),
      d('velloor', 'VEL', 'Arjun', 'Velloor', '아르준 벨루르', 'IND', 42, '교과서', '브레이크 지점이 매 바퀴 똑같다. 정말로 똑같다.', ['#f6f1e7', '#ff5c12'], 0.87, 0.97, 0.42, 0.5, 0.68, 0.82, 0.62),
    ],
  },
  {
    id: 'tidewater', name: 'TIDEWATER', full: 'Tidewater Racing', nameKo: '타이드워터', base: 'Port Averley',
    primary: '#37c4f2', secondary: '#0b2540', accent: '#ffffff', ui: '#4accf5', finish: 'gloss',
    power: 1.006, aero: 0.99, motto: '물러났다가, 덮친다', sponsors: ['BLUEFIN', 'AVERLEY', 'SALTWORKS'],
    drivers: [
      d('merriweather', 'MER', 'Jack', 'Merriweather', '잭 메리웨더', 'AUS', 11, '서퍼', '슬립스트림을 파도처럼 탄다. 직선 끝에서 만나지 말 것.', ['#37c4f2', '#ffffff'], 0.89, 0.8, 0.88, 0.52, 0.74, 0.68, 0.78),
      d('kereama', 'KER', 'Tane', 'Kereama', '타네 케레아마', 'NZL', 64, '바위', '밀어도 안 밀린다. 거칠지는 않다. 그냥 안 비킨다.', ['#0b2540', '#37c4f2'], 0.86, 0.9, 0.5, 0.9, 0.8, 0.76, 0.6),
    ],
  },
  {
    id: 'ravenne', name: 'RAVENNE', full: 'Écurie Ravenne', nameKo: '에퀴리 라벤', base: 'Ravenne-sur-Lac',
    primary: '#ff2f7d', secondary: '#141a3a', accent: '#ffd9e6', ui: '#ff4f92', finish: 'gloss',
    power: 0.99, aero: 1.008, motto: '아름답지 않으면 다시', sponsors: ['MAISON LAC', 'FLEURET', 'AÉRIS'],
    drivers: [
      d('castellane', 'CAS', 'Léo', 'Castellane', '레오 카스텔란', 'FRA', 16, '쇼맨', '관중석을 향해 추월한다. 가끔 관중석 쪽으로 나간다.', ['#ff2f7d', '#ffd9e6'], 0.88, 0.62, 0.9, 0.6, 0.7, 0.55, 0.74),
      d('diallo', 'DIA', 'Inès', 'Diallo', '이네스 디알로', 'SEN', 77, '신인', '데뷔 시즌. 겁이 없고, 매 경기 빨라진다.', ['#141a3a', '#ff2f7d'], 0.85, 0.7, 0.82, 0.48, 0.66, 0.62, 0.84),
    ],
  },
  {
    id: 'graphen', name: 'GRAPHEN', full: 'Graphen Werke', nameKo: '그라펜 베르케', base: 'Eisental',
    primary: '#b4bdc7', secondary: '#1c2126', accent: '#b9f227', ui: '#c5ced8', finish: 'metallic',
    power: 1.01, aero: 0.984, motto: '오차 없음', sponsors: ['KOHLE', 'PRÄZIS', 'STROMWERK'],
    drivers: [
      d('reinholt', 'REI', 'Jonas', 'Reinholt', '요나스 라인홀트', 'GER', 31, '전략가', '피트월보다 먼저 피트인을 결정한다.', ['#b4bdc7', '#b9f227'], 0.87, 0.91, 0.55, 0.64, 0.84, 0.88, 0.64),
      d('vandermeer', 'VDM', 'Pieter', 'Vandermeer', '피터르 판데르메이르', 'NED', 72, '고집불통', '레이싱 라인은 하나고, 그건 자기 거라고 생각한다.', ['#b9f227', '#1c2126'], 0.86, 0.75, 0.68, 0.93, 0.78, 0.5, 0.7),
    ],
  },
  {
    id: 'zuri', name: 'ZURI', full: 'Zuri Motorsport', nameKo: '주리 모터스포트', base: 'Naiva',
    primary: '#0d6638', secondary: '#f0b23c', accent: '#f7f3e8', ui: '#27a862', finish: 'gloss',
    power: 0.988, aero: 0.994, motto: '작은 팀, 긴 직선', sponsors: ['SAVANE', 'KILELE', 'RIFT CO'],
    drivers: [
      d('okonjo', 'OKO', 'Amara', 'Okonjo', '아마라 오콘조', 'NGA', 99, '언더독', '최하위 차로 포인트를 따낸다. 매번 기적은 아니다.', ['#f0b23c', '#0d6638'], 0.91, 0.85, 0.78, 0.74, 0.86, 0.8, 0.77),
      d('bandeira', 'BAN', 'Caio', 'Bandeira', '카이우 반데이라', 'BRA', 23, '즉흥곡', '같은 코너를 두 번 똑같이 돈 적이 없다.', ['#0d6638', '#f7f3e8'], 0.84, 0.55, 0.85, 0.55, 0.92, 0.58, 0.8),
    ],
  },
];

export const teamById = (id: string): TeamDef => TEAMS.find((t) => t.id === id) ?? TEAMS[0];

export type Compound = 'S' | 'M' | 'H' | 'I' | 'W';
export interface CompoundDef {
  id: Compound;
  nameKo: string;
  name: string;
  color: string;
}
export const COMPOUNDS: Record<Compound, CompoundDef> = {
  S: { id: 'S', name: 'SOFT', nameKo: '소프트', color: '#ff3b30' },
  M: { id: 'M', name: 'MEDIUM', nameKo: '미디엄', color: '#ffd60a' },
  H: { id: 'H', name: 'HARD', nameKo: '하드', color: '#f2f4f7' },
  I: { id: 'I', name: 'INTER', nameKo: '인터', color: '#34c759' },
  W: { id: 'W', name: 'WET', nameKo: '웨트', color: '#0a84ff' },
};
