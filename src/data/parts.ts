/**
 * The parts of the garage. A team lends the car; what is bolted onto it belongs to the driver and moves along to the next team.
 * Every part is a handful of physical numbers, so what it does on the road, what the garage says about it and what the computer
 * thinks of it come from one place. A dear part is good everywhere, a cheap one is better in its own corner of the world.
 */
import { CIRCUIT_FIT } from './gen/fit';

export const SLOTS = ['engine', 'front', 'rear', 'brake', 'susp', 'battery'] as const;
export type Slot = (typeof SLOTS)[number];

/** What a set of parts changes, as shares of the standard car (0.03 = 3 % more) */
export interface Build {
  /** engine power below about 200 km/h, and above */
  low: number; high: number;
  /** downforce of the front and the rear wing, air resistance, and how much more the open rear wing takes away */
  front: number; rear: number; drag: number; drs: number;
  /** braking */
  stop: number;
  /** tyre grip in slow and in fast corners, tyre wear */
  slow: number; fast: number; wear: number;
  /** battery: thrust, how much it holds, how quickly it fills under braking */
  push: number; hold: number; fill: number;
}
export const FACTORS = ['low', 'high', 'front', 'rear', 'drag', 'drs', 'stop', 'slow', 'fast', 'wear', 'push', 'hold', 'fill'] as const satisfies readonly (keyof Build)[];
export const noBuild = (): Build => ({ low: 0, high: 0, front: 0, rear: 0, drag: 0, drs: 0, stop: 0, slow: 0, fast: 0, wear: 0, push: 0, hold: 0, fill: 0 });
/** how much of the wings' work is done by the one in front */
export const FRONT_SHARE = 0.45;
export const downOf = (b: Build) => FRONT_SHARE * b.front + (1 - FRONT_SHARE) * b.rear;

export interface Part {
  id: string; slot: Slot; name: string;
  /** what it is good for, in a few words */
  tag: string;
  /** what it is, one sentence */
  text: string;
  price: number;
  /** in per cent */
  does: Partial<Build>;
}
const p = (id: string, slot: Slot, name: string, price: number, tag: string, text: string, does: Partial<Build>): Part => ({ id, slot, name, price, tag, text, does });

export const PARTS: Part[] = [
  p('engine0', 'engine', '순정 엔진', 0, '기본', '팀이 차와 함께 내주는 엔진.', {}),
  p('engine1', 'engine', '가속형 터보', 320, '코너 탈출', '작은 터보가 빨리 돈다. 느린 코너가 많은 곳에서 산다.', { low: 6.5, high: -1 }),
  p('engine2', 'engine', '고회전 엔진', 340, '긴 직선', '200km/h를 넘으면 살아난다. 그 아래에서는 조금 굼뜨다.', { low: -1.5, high: 3.2 }),
  p('engine3', 'engine', '저마찰 엔진', 780, '두루두루', '매끈하게 돌아 어디서나 조금씩 낫고 타이어도 덜 닳는다.', { low: 1.7, high: 1.7, wear: -4 }),
  p('engine4', 'engine', '워크스 엔진', 1600, '강력한 힘', '공장 팀의 엔진. 힘은 최고지만 흡기구가 커서 바람을 더 맞는다.', { low: 4.4, high: 2.8, drag: 0.6 }),

  p('front0', 'front', '순정 앞날개', 0, '기본', '어디에나 맞는 보통 날개.', {}),
  p('front1', 'front', '슬림 앞날개', 260, '긴 직선', '판을 두 장으로 줄였다. 곧게 갈 때 빠르고 코너에서는 밀린다.', { front: -3.5, drag: -3.8 }),
  p('front2', 'front', '5단 앞날개', 320, '빠른 코너', '판이 다섯 장. 앞이 바닥에 붙지만 바람을 많이 맞는다.', { front: 5.5, drag: 3.4 }),
  p('front3', 'front', '아웃워시 앞날개', 700, '두루두루', '바람을 바퀴 밖으로 돌려보낸다. 저항 없이 앞이 단단해진다.', { front: 1.6, drag: -0.2 }),
  p('front4', 'front', '워크스 앞날개', 1300, '빠른 코너', '풍동에서 깎은 곡면. 많이 누르고 적게 막는다.', { front: 2.8, drag: -0.2 }),

  p('rear0', 'rear', '순정 뒷날개', 0, '기본', '어디에나 맞는 보통 날개.', {}),
  p('rear1', 'rear', '저항 감소 뒷날개', 280, '긴 직선', '얇고 납작하다. 최고 속도가 오르고 코너에서 가벼워진다.', { rear: -5, drag: -5.5 }),
  p('rear2', 'rear', '하이 다운포스 뒷날개', 340, '빠른 코너', '높고 깊다. 코너에서 눌러 주고 직선에서 붙잡는다.', { rear: 5, drag: 4 }),
  p('rear3', 'rear', '롱 플랩 뒷날개', 760, 'DRS', '플랩이 길어 DRS가 열리면 더 크게 비운다. 추월용.', { rear: 0.3, drs: 6 }),
  p('rear4', 'rear', '워크스 뒷날개', 1400, '두루두루', '빔 윙을 더한 공장 날개. 누르는 만큼 막지 않는다.', { rear: 3.2, drag: 1 }),

  p('brake0', 'brake', '순정 브레이크', 0, '기본', '카본 디스크 한 벌.', {}),
  p('brake1', 'brake', '냉각 디스크', 240, '안정된 제동', '구멍이 많아 식혀 가며 쓴다. 덕트가 바람을 조금 맞는다.', { stop: 4, drag: 0.2 }),
  p('brake2', 'brake', '하드 패드', 420, '짧은 제동', '세게 문다. 대신 타이어를 갉아먹는다.', { stop: 8, wear: 8 }),
  p('brake3', 'brake', '회생 브레이크', 460, '배터리 충전', '멈추는 힘을 전기로 모은다. 디스크는 순정보다 조금 무디다.', { stop: -0.5, fill: 28 }),
  p('brake4', 'brake', '세라믹 브레이크', 1150, '짧은 제동', '식지도 타지도 않는다. 타이어에 부담도 없다.', { stop: 9, fill: 5 }),

  p('susp0', 'susp', '순정 서스펜션', 0, '기본', '어느 노면에서나 무난하다.', {}),
  p('susp1', 'susp', '소프트 스프링', 260, '느린 코너', '노면을 따라 눕는다. 타이어가 오래 가고 빠른 코너에서 출렁인다.', { slow: 1.2, fast: -0.9, wear: -8 }),
  p('susp2', 'susp', '하드 스프링', 300, '빠른 코너', '차가 눕지 않는다. 빠른 코너에서 날카롭고 타이어가 빨리 닳는다.', { slow: -0.7, fast: 1.3, wear: 6 }),
  p('susp3', 'susp', '롱런 댐퍼', 620, '타이어 보호', '바퀴를 고르게 눌러 타이어를 아낀다. 긴 경기에서 이긴다.', { slow: 0.2, fast: 0.2, wear: -18 }),
  p('susp4', 'susp', '액티브 서스펜션', 1500, '두루두루', '코너마다 스스로 단단해진다. 다만 타이어를 조금 더 쓴다.', { slow: 0.55, fast: 0.55, wear: 3 }),

  p('battery0', 'battery', '순정 배터리', 0, '기본', '한 바퀴에 한 번 넉넉히 쓴다.', {}),
  p('battery1', 'battery', '급속 충전 셀', 240, '자주 쓰기', '금방 차고 금방 빈다. 브레이크가 많은 곳에 맞다.', { fill: 34, hold: -20 }),
  p('battery2', 'battery', '대용량 팩', 360, '길게 쓰기', '한 번에 오래 쓴다. 무거워서 출발이 조금 늦다.', { hold: 60, fill: 15, low: -0.5 }),
  p('battery3', 'battery', '고출력 인버터', 680, '세게 쓰기', '누르는 순간이 다르다. 그만큼 빨리 빈다.', { push: 35, fill: 15 }),
  p('battery4', 'battery', '전고체 배터리', 1100, '두루두루', '크고 세고 빨리 찬다.', { hold: 40, push: 25, fill: 40 }),
];
const byId = new Map(PARTS.map((q) => [q.id, q]));
export const partById = (id: string | undefined): Part | null => byId.get(id ?? '') ?? null;
export const partsOf = (slot: Slot) => PARTS.filter((q) => q.slot === slot);
export const SLOT_NAME: Record<Slot, string> = { engine: '엔진', front: '앞날개', rear: '뒷날개', brake: '브레이크', susp: '서스펜션', battery: '배터리' };

/** what is bolted on, per slot */
export type Kit = Record<Slot, string>;
/**
 * The kit as one number for the model of the car: how many bits each slot has in it and where they start. There is room for 32 front
 * wings. All of it has to stay below 2^23: it travels to the graphics card in a float together with one more bit. Nothing saves it.
 */
export const KIT_BITS: Record<Slot, number> = { engine: 3, front: 5, rear: 3, brake: 3, susp: 3, battery: 3 };
export const KIT_AT = Object.fromEntries(SLOTS.map((s, i) => [s, SLOTS.slice(0, i).reduce((n, q) => n + KIT_BITS[q], 0)])) as Record<Slot, number>;
export const kitCode = (kit: Partial<Kit> | null | undefined): number => SLOTS.reduce((s, k) => s | ((partById(kit?.[k]) ? +kit![k]!.slice(k.length) : 0) << KIT_AT[k]), 0);
/** number of the part in a slot of such a code */
export const fittedOf = (code: number, slot: Slot): number => (code >> KIT_AT[slot]) & ((1 << KIT_BITS[slot]) - 1);
export const brakesOf = (code: number) => fittedOf(code, 'brake');
export const stockKit = (): Kit => ({ engine: 'engine0', front: 'front0', rear: 'rear0', brake: 'brake0', susp: 'susp0', battery: 'battery0' });
/** the numbers of a whole kit on a car that leaves `room` of their effect */
export function buildOf(kit: Partial<Kit> | null | undefined, room = 1): Build {
  const b = noBuild(); if (!kit) return b;
  for (const s of SLOTS) { const does = partById(kit[s])?.does; if (does) for (const k of FACTORS) b[k] += ((does[k] ?? 0) / 100) * room; }
  return b;
}

/**
 * How much of a part's effect is left on this team's car. On a car that is good already the same part finds less to improve: the
 * weakest car takes all of it, the best a little more than half.
 */
export function roomFor(power: number, aero: number): number {
  const strength = (power + aero - 2) / 2; // about -0.012 … 0.014
  return Math.max(0.5, Math.min(1, 0.79 - strength * 16));
}

/** the parts a computer team has found for itself, 0 = none, 1 = as good as a full set of well-chosen ones */
export function teamBuild(level: number): Build {
  const b = noBuild(), k = level; b.low = b.high = 0.022 * k; b.front = b.rear = 0.02 * k; b.stop = 0.05 * k; b.slow = b.fast = 0.005 * k; b.hold = 0.2 * k; b.push = 0.1 * k; b.fill = 0.1 * k; return b;
}

/** what a computer team bolts on for this circuit once it is that far: it only shows, `teamBuild` has the numbers */
export const teamKit = (circuit: string, level: number): Kit => bestKit(circuit, PARTS.filter((q) => q.price <= 1500 * level).map((q) => q.id));

/** seconds a lap of this circuit gets longer (+) or shorter (-) with a build, against the standard car */
export function lapGain(circuit: string, b: Build): number {
  const f = CIRCUIT_FIT[circuit]; if (!f) return 0;
  let t = 0; for (const k of FACTORS) t += f[k] * b[k]; return t;
}
/** the same for a race: worn tyres cost time too, a little for every lap they are older */
export function raceGain(circuit: string, b: Build, stintLaps: number): number {
  const f = CIRCUIT_FIT[circuit]; if (!f) return 0;
  return lapGain(circuit, b) + f.worn * b.wear * Math.max(0, stintLaps);
}
/** how far a kit is developed on the scale of `teamBuild`: 0 = the free parts, 1 = what a computer team has when it is finished */
export function kitLevel(kit: Partial<Kit> | null | undefined): number {
  const all = Object.keys(CIRCUIT_FIT), mean = (b: Build) => all.reduce((s, c) => s + lapGain(c, b) / CIRCUIT_FIT[c].lap, 0); return Math.max(0, mean(buildOf(kit)) / mean(teamBuild(1)));
}
/** the kit out of these parts that is quickest here */
export function bestKit(circuit: string, owned: readonly string[], stintLaps = 5): Kit {
  const kit = stockKit();
  for (const s of SLOTS) { let best = 0; for (const q of partsOf(s)) { if (q.price && !owned.includes(q.id)) continue; const g = raceGain(circuit, buildOf({ [s]: q.id }), stintLaps); if (g < best - 1e-6) { best = g; kit[s] = q.id; } } }
  return kit;
}
