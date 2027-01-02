import type { Compound, DriverDef, TeamDef } from '../data/teams';
import type { Track } from '../track/track';
export type { Compound, DriverDef, TeamDef } from '../data/teams';

// ───────────────────────── controls & car ─────────────────────────

/** Driver inputs, already filtered to a car. steer: +1 = full LEFT. */
export interface Controls {
  steer: number; // -1..1, + = left
  throttle: number; // 0..1
  brake: number; // 0..1
  boost: boolean; // battery deployment
  drs: boolean; // request open wing (only works when eligible)
  /** gear shift requests, only used with manual gearbox: +1 / -1 / 0 */
  shift: number;
}
export type ShiftGrade = '' | 'early' | 'ok' | 'clean' | 'late';
export const emptyControls = (): Controls => ({ steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 });

export interface Assists {
  /** 0 = raw wheel angle, 1 = full slip-aware steering */
  steer: number;
  abs: boolean;
  /** 0 off, 1 light, 2 full */
  tc: 0 | 1 | 2;
  /** yaw damping 0..1 */
  stability: number;
  autoGear: boolean;
  /** gears by hand: false = not even down by itself. Only the lessons about changing gear ask for that */
  autoDown?: boolean;
  /** 0..1 how firmly the car keeps itself on the road when it is about to run off */
  guide: number;
  /** the car accelerates by itself; the player only brakes and steers */
  autoGas: boolean;
  /** brakes for corners automatically */
  autoBrake: boolean;
  /** opens the drag-reduction wing automatically when allowed */
  autoDrs: boolean;
}

/** wheel order everywhere: 0 = FL, 1 = FR, 2 = RL, 3 = RR */
export interface CarState {
  /** stable index in session.cars */
  id: number;
  driver: DriverDef;
  team: TeamDef;
  rim?:string;
  /** parts of the garage on this car, to be seen (data/parts.ts, kitCode) */
  fit?: number;
  /** 0 or 1 = human player slot, -1 = AI */
  player: number;

  // pose (world). y is the road height under the car's CG.
  x: number; y: number; z: number;
  yaw: number; // forward = (sin yaw, 0, cos yaw)
  /** visual body attitude relative to the road, radians: pitch + = nose down, roll + = leans left; heave in m */
  pitch: number; roll: number; heave: number;
  /** road attitude under the car: slope along heading (+ = uphill), bank across heading (+ = left side lower) */
  roadPitch: number; roadRoll: number;
  /** what the hills do to the front and the rear axle: load against the same speed on level ground (1 = level, 2 = twice as heavy, 0 = nothing left), and metres of air under the wheels */
  press: [number, number]; air: [number, number];

  // motion
  u: number; // forward speed m/s
  v: number; // leftward speed m/s
  r: number; // yaw rate rad/s, + = left
  speed: number; // |velocity|
  /** accelerations in car frame, m/s² (ax + = accelerating, ay + = to the left) */
  ax: number; ay: number;

  // running gear
  steerAngle: number; // front wheel angle rad, + = left
  wheelAngle: [number, number, number, number]; // accumulated spin for visuals
  /** 0..1 how much each tyre is sliding (smoke, squeal, marks) */
  slip: [number, number, number, number];
  /** 0..1 locked-wheel amount, front / rear; 0..1 wheelspin */
  lock: [number, number];
  spin: number;
  /** Surface enum under each wheel */
  surf: [number, number, number, number];
  gear: number; // 1..8, 0 = neutral
  rpm: number;
  /** counts up from 0 after a shift, s; direction of the last shift */
  shiftT: number; shiftDir: number;
  /** manual gearbox: how the last upshift was timed ('' = automatic or a downshift), and seconds since a downshift was refused */
  shiftGrade: ShiftGrade; denyT: number;
  throttle: number; brake: number; // applied values 0..1
  boosting: boolean;
  battery: number; // 0..1
  drsOpen: boolean; drsAllowed: boolean;
  /** metres to the end of the zone, where the wing shuts by itself; 0 when it may not open */
  drsLeft: number;
  /** 0..1 strength of the tow from the car ahead */
  tow: number;
  /** 0..1 loss of downforce in dirty air */
  dirty: number;

  // tyres
  compound: Compound;
  /** 0 = new, 1 = dead, per wheel */
  wear: [number, number, number, number];
  /** surface temperature °C per wheel; ideal ≈ 100 */
  temp: [number, number, number, number];
  tyreLaps: number;
  /** 0..1 per wheel: soil from the verge and crumbs of rubber stuck to the tread (they come off again within a few corners), flat worn by a locked wheel (stays) */
  dirt: [number, number, number, number]; pick: [number, number, number, number]; flat: [number, number, number, number];
  /** 0..1 per wheel, what it is rolling over right now: loose crumbs, standing water (sim/ground.ts) */
  crumbs: [number, number, number, number]; pool: [number, number, number, number];
  /** 0..1 current overall grip factor for UI/audio */
  grip: number;

  // damage 0..1 (front wing): what it costs in downforce
  wingDamage: number;
  /** what the crashes so far look like (sim/damage.ts); never touches the physics */
  dmg: CarDamage;

  // track position
  ti: number; // sample index hint
  s: number; d: number; // track space
  lap: number; // completed laps; -1 before first crossing of the line
  /** monotonically increasing race distance in m (lap*L + s) */
  dist: number;
  offTrack: boolean; // all four wheels beyond the white line
  /** heading relative to the track direction, rad, + = pointing left of it */
  relYaw: number;

  // status
  pit: PitState;
  retired: boolean;
  finished: boolean;
  /** last impact strength (m/s) and seconds since */
  hit: number; hitT: number;
}

/** pieces of bodywork that work loose and come off; order of CarDamage.part */
export const PART = { EndL: 0, EndR: 1, WingL: 2, WingR: 3, Rear: 4, MirrorL: 5, MirrorR: 6 } as const;
export const PARTS = 7;
/** how many dents and scratched areas one car can carry; further ones deepen what is there */
export const MARKS = 8;
export interface CarDamage {
  /** goes up with every change, so that a renderer knows when to look again */
  rev: number;
  /** 8 numbers each, in car space (left, up, forward): x y z radius | direction it was pushed (x, z), depth, half length along the surface */
  dents: Float32Array; nDents: number;
  /** x y z radius | outward direction (x, z), amount 0..1, half length; `runs` 0 = chipped, 1 = long streaks */
  scuffs: Float32Array; runs: Float32Array; nScuffs: number;
  /** 0 = firm, below 1 = hanging loose, 1 = gone */
  part: Float32Array;
  /** wheels knocked out of true, rad */
  wheel: Float32Array;
  /** strength (m/s) and race clock of the last blow, and which side it came from (+ = left) */
  jolt: number; joltT: number; joltSide: number;
  /** 0..1 grinding along a barrier right now, and where on the car (left, forward) */
  rub: number; rubX: number; rubZ: number;
}
/** one car's half of a contact */
export interface Touch {
  protection?: number;
  car: number;
  /** where on the car (left, forward), and the push it got: unit vector in the car's frame */
  px: number; pz: number; nx: number; nz: number;
  /** 1 = a whole flank or the whole nose against something flat, 0 = a corner */
  flat: number;
  /** share of the front wing this blow costs */
  wing: number;
  /** pose and velocity just after the blow */
  x: number; y: number; z: number; yaw: number; vx: number; vz: number;
}
/** a blow, or a stretch of grinding along something (`rub`) */
export interface Crash {
  /** closing speed and sliding speed, m/s */
  force: number; slide: number;
  x: number; y: number; z: number;
  a: Touch; b: Touch | null; rub: boolean;
}
/** bodywork on its own: a box that tumbles over the road */
export interface Piece {
  id: number; car: number;
  /** bit per PART it is made of */
  mask: number;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  q: [number, number, number, number]; wx: number; wy: number; wz: number;
  /** half sizes, and its middle in car space */
  h: [number, number, number]; c: [number, number, number];
  /** the points it can stand on, seen from its middle */
  feet: Float32Array;
  t0: number; steps: number; rest: boolean;
  /** the pose half a second ago: once that is where it still lies, it has come to rest */
  was: Float64Array;
  /** place on the track */
  ti: number; s: number; d: number;
  kicks: number; kickT: number; soundT: number;
  /** the marks the car had when this came off */
  marks: { dents: Float32Array; scuffs: Float32Array; runs: Float32Array };
}

export type PitPhase = 'none' | 'requested' | 'entry' | 'lane' | 'box' | 'release' | 'exit';
export interface PitState {
  phase: PitPhase;
  /** compound to fit at the next stop */
  next: Compound;
  /** seconds stationary so far / total for this stop */
  t: number; total: number;
  stops: number;
  history: { lap: number; compound: Compound }[];
}

// ───────────────────────── race ─────────────────────────

/** practice: alone on any circuit, with rewind. school: one short lesson (sim/school.ts) */
export type GameMode = 'gp' | 'season' | 'timetrial' | 'duel' | 'practice' | 'school' | 'mission';
export type Difficulty = 0 | 1 | 2 | 3; // 입문 / 보통 / 프로 / 레전드
export type WeatherMode = 'dry' | 'dynamic' | 'rain' | 'storm';

export interface PlayerConfig {
  name: string;
  code: string; // 3 letters
  teamId: string;
  /** which seat of the team (0/1) the player takes over */
  seat: 0 | 1;
  assists: Assists;
  compound: Compound;
  potential?: import('../data/potential').Potential;
  /** Legacy tyre and crew levels for races already under way. */
  tyres?: number;
  /** the parts bolted onto the car, by slot (src/data/parts.ts). They count where one races alone: season, Grand Prix, missions */
  kit?: Record<string, string>;
  crew?: number;
}
/** a race with a grid, rivals, pit stops and a flag, as opposed to driving alone or in a lesson */
export const isRace = (m: GameMode) => m !== 'timetrial' && m !== 'practice' && m !== 'school';
export interface RaceConfig {
  mode: GameMode;
  circuitId: string;
  laps: number;
  difficulty: Difficulty;
  weather: WeatherMode;
  /** number of cars on the grid including players */
  cars: number;
  /** 1-based grid slot of player 1; 0 = random mid-field */
  grid: number;
  players: PlayerConfig[];
  seed: number;
  /** tyre wear multiplier already scaled so a stint feels right for the race length */
  tyreWear: number;
  /** how far apart the slicks are in grip, 1 = as in a sprint */
  tyreGap?: number;
  /** how strong the teams are in the year this race belongs to; without it as they are in src/data/teams.ts */
  teams?: Record<string, { power: number; aero: number; level: number }>;
  /** how well a driver is going this year, on top of the pace they were born with */
  form?: Record<string, number>;
  damage: boolean;
  /** who else is there: driver ids in the order of the grid. Otherwise a mix of quick and slow */
  field?: string[];
  /** driving school: which lesson */
  lesson?: string;
}

export type RacePhase = 'intro' | 'grid' | 'lights' | 'race' | 'finished';

export interface WeatherState {
  /** 0..1 rainfall right now */
  rain: number;
  /** 0..1 cloud cover */
  cloud: number;
  /** 0..1 standing water away from / on the racing line */
  wet: number; wetLine: number;
  /** upcoming rain values, one per 30 s, for the forecast widget (index 0 = now) */
  forecast: number[];
  /** seconds until the next notable change (rain starts/stops), Infinity if none; and what it is */
  nextChange: number;
  nextKind: 'rain' | 'dry' | 'none';
  /** wind, m/s-ish, for particles */
  windX: number; windZ: number;
}

export interface LapInfo {
  /** running lap time */
  cur: number;
  last: number; // 0 = none
  best: number; // 0 = none
  /** splits of the running lap and of last lap: [s1, s2, s3], 0 = not set */
  sectors: [number, number, number];
  lastSectors: [number, number, number];
  bestSectors: [number, number, number];
  sector: 0 | 1 | 2;
  valid: boolean;
  /** live delta to own best lap (s, + = slower), NaN if unknown */
  delta: number;
}

export interface Standing {
  car: number; // car id
  pos: number; // 1-based
  gapLeader: number; // seconds; laps down encoded by lapsDown
  gapAhead: number;
  lapsDown: number;
  startPos: number;
  bestLap: number;
  penalty: number; // seconds to add
  finishTime: number; // total race time, 0 = not finished
  /** recent position change for arrows, decays: + = gained */
  delta: number;
}

export interface RaceEvents {
  phase: { phase: RacePhase };
  /** start light number 1..5 lit */
  light: { n: number };
  lightsOut: object;
  /** player launch quality after the start */
  launch: { car: number; reaction: number; quality: 'perfect' | 'good' | 'ok' | 'slow' | 'early' };
  lap: { car: number; lap: number; time: number; best: boolean; fastest: boolean; valid: boolean };
  sector: { car: number; sector: number; time: number; color: 'purple' | 'green' | 'yellow' };
  overtake: { car: number; passed: number; pos: number; corner: number | null };
  fastestLap: { car: number; time: number };
  collision: { a: number; b: number; force: number; x: number; y: number; z: number };
  wall: { car: number; force: number; x: number; y: number; z: number };
  /** everything seen and heard of a contact; a replay sends these again (collision and wall are for the rules of the race) */
  crash: Crash;
  partOff: { piece: Piece; force: number };
  /** a loose part hits the road or a car (speed in m/s); broken = there is nothing left of it */
  /** a cone of the practice ground was run over */
  cone: { x: number; y: number; z: number; car: number; speed: number };
  clatter: { piece: Piece; speed: number; broken: boolean };
  lockup: { car: number };
  spinout: { car: number };
  /** the player had the car put back on the road */
  rescue: { car: number };
  mistake: { car: number; kind: 'lockup' | 'wide' | 'spin' };
  penalty: { car: number; seconds: number; reason: string };
  trackLimits: { car: number; count: number };
  pitRequest: { car: number; on: boolean; compound: Compound };
  pitEntry: { car: number };
  pitStop: { car: number; compound: Compound; time: number };
  pitExit: { car: number; pos: number };
  weather: { kind: 'forecast' | 'start' | 'heavier' | 'easing' | 'stop' | 'dryline'; inSeconds?: number };
  /** race-engineer message for a player. Text is Korean. tone picks the card colour / chirp */
  radio: { player: number; text: string; tone: 'info' | 'warn' | 'good' | 'box' };
  yellow: { on: boolean; sector: number };
  retire: { car: number };
  finalLap: object;
  chequered: { car: number };
  finish: { car: number; pos: number };
  sessionEnd: object;
  /** driving school: the instructor rolls in, hands over, takes the car back */
  lesson: { phase: 'roll' | 'count' | 'drive' | 'done' | 'shown'; n?: number; medal?: 'gold' | 'silver' | 'bronze' | null };
  gate: { index: number; ok: boolean };
}

// ───────────────────────── settings ─────────────────────────

export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type DeviceSpec = 'low' | 'medium' | 'high';
export interface Settings {
  quality: QualityTier | 'auto';
  /** what the player has said about this machine (ui/spec.ts): where "auto" begins. null = not asked yet */
  spec: DeviceSpec | null;
  /** 0.5..1 render scale upper bound; dynamic resolution may go lower when `dynamicRes` */
  renderScale: number;
  dynamicRes: boolean;
  targetFps: 30 | 60 | 120;
  shadows: boolean;
  postfx: boolean;
  motionBlur: number; // 0..1
  cameraShake: number; // 0..1
  fov: number; // 60..100 base chase fov
  master: number; engine: number; sfx: number; ambience: number; music: number; // 0..1
  radioVoice: boolean; // speechSynthesis
  units: 'kmh' | 'mph';
  racingLine: 'off' | 'corners' | 'full';
  hud: 'full' | 'minimal' | 'off';
  splitDir: 'horizontal' | 'vertical';
  assists: Assists;
  /** how eagerly the wheel follows on/off keys, 1 = as designed */
  keySteer: number;
  /** what turns the wheel when driving alone; the steering keys work either way */
  steerBy: 'keys' | 'mouse';
  touchSteer: 'bar' | 'wheel' | 'tilt';
  /** the same taste for the mouse, 1 = as designed */
  mouseSteer: number;
  difficulty: Difficulty;
}

export type CameraMode = 'chase' | 'far' | 'tcam' | 'cockpit' | 'nose' | 'tv';

export interface SessionLike {
  readonly track: Track;
  readonly cars: CarState[];
  readonly weather: WeatherState;
  readonly config: RaceConfig;
  readonly pitSpeed: number;
  readonly phase: RacePhase;
  readonly time: number; // race clock, 0 at lights out
  readonly standings: Standing[]; // sorted by position
  readonly laps: LapInfo[]; // by car id
  readonly lightsLit: number; // 0..5
  /** the tyre to fit at the next stop, judged by the road that is coming */
  adviseTyre?(car: number): Compound;
}
