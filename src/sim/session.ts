import { Emitter } from '../core/events';
import { Rng, clamp, clamp01, damp, lerp, loopDelta, mod, smoothstep } from '../core/math';
import type { CarState, Compound, Controls, LapInfo, RaceConfig, RaceEvents, RacePhase, SessionLike, Standing } from '../core/types';
import { eligible, errorChance, errorLoss, factor, levelsOf, service } from '../data/potential';
import { CREW, cleanStop } from '../data/crew';
import { buildOf, kitCode, roomFor, teamBuild, teamKit } from '../data/parts';
import { CAR, TYRE_LIFE_PERCENT } from './spec';
import { TEAMS, teamById, worthOf } from '../data/teams';
import { Surface, blankSample, type Track } from '../track/track';
import { isLong, isLightRace, LIGHT_PIT_SPEED } from '../data/lengths';
import { createAiDriver, type AiDriver } from './ai/driver';
import { StintMath, type PitOptions } from './ai/strategy';
import { solveCarContacts } from './collision';
import { DamageModel, carTouch, noseFirst, spotOf, wallTouch } from './damage';
import { flyingStart } from './flying';
import { pedalToward, steerAt, steerToward } from './follow';
import { Ground } from './ground';
import { idealCompound } from './tyres';
import { AI_ASSISTS, Vehicle, makeCarState, type StepEnv } from './vehicle';
import { Weather } from './weather';

const MARK = 40; // metres between gap-timing marks
/** a car put back on the road cannot be hit for `ghost` seconds, counted from the moment it is `rolling` (m/s); it may take `wait` seconds to get there */
const RESCUE = { ghost: 2.5, rolling: 12, wait: 8 };

/** Somebody who can take the wheel from the player for a moment, and who watches every step: the driving school, and rewinding in free practice. */
export interface Tutor {
  drives(v: Vehicle): boolean;
  drive(v: Vehicle, dt: number): void;
  after(dt: number): void;
}

/** One race (or time trial) from grid to flag. Pure simulation: no rendering, no DOM, runs headless. */
/** pedal help: how far ahead it looks (s), the share of the safe speed it brakes down to, where the safety net catches, how close the gas goes, and when it starts by itself */
export const HELP = { look: 0.14, mid: 0.9, full: 0.94, net: 1.25, gas: 0.95, line: 1, bend: 0.8, start: 0.45, ahead: 0.8 };

export class RaceSession implements SessionLike {
  readonly events = new Emitter<RaceEvents>();
  readonly track: Track;
  readonly config: RaceConfig;
  readonly vehicles: Vehicle[] = [];
  readonly cars: CarState[] = [];
  readonly drivers: (AiDriver | null)[] = [];
  readonly weather: Weather;
  readonly standings: Standing[] = [];
  readonly laps: LapInfo[] = [];
  phase: RacePhase = 'intro';
  /** race clock: negative before lights-out */
  time = 0;
  phaseT = 0;
  lightsLit = 0;
  leaderLap = 0;
  finishedCount = 0;
  over = false;
  fastest = { car: -1, time: 0 };
  sectorBest: [number, number, number] = [0, 0, 0];
  readonly rng: Rng;
  readonly env: StepEnv;
  /** rubber, crumbs, water, soil: what this race has done to the circuit */
  readonly ground: Ground;
  tutor: Tutor | null = null;
  /** the flap may be used once the leader has done this many laps */
  drsLap = 1;
  /** a flying start: no grid, no lights */
  rolling = false;
  /** alone against the clock: time trial and free practice */
  readonly solo: boolean;
  /** what the player has bought counts: wherever one drives alone against the computer. Duels, time trials and lessons are the same for everybody */
  get garage() { return eligible(this.config.mode, this.config.players.length); }
  /** grid, start lights, pit stops and a flag at the end */
  readonly racing: boolean;
  /** a race that is decided in the pits as well */
  readonly long: boolean;
  readonly light: boolean;
  readonly pitSpeed: number;
  readonly wingTime: number;

  private lightHold = 1;
  private react: number[] = [];
  private launchGrip: number[] = [];
  private heldEarly: number[] = [];
  private launchDone: boolean[] = [];
  private marks: Float32Array[] = [];
  private lapStart: number[] = [];
  private secStart: number[] = [];
  private refLap: (Float32Array | null)[] = [];
  private curLap: Float32Array[] = [];
  private offT: number[] = [];
  private offCount: number[] = [];
  private order: number[] = [];
  private drsArm: boolean[] = [];
  private stuckT: number[] = [];
  private spinT: number[] = [];
  private yellowT = 0;
  private yellowOn = false;
  private smp = blankSample();
  private endT = 0; private lateT = 0;
  /** what crashes have done to the cars, for the eye and the ear */
  readonly damage: DamageModel;

  constructor(track: Track, config: RaceConfig) {
    this.track = track; this.config = config;
    this.solo = config.mode === 'timetrial' || config.mode === 'practice'; this.racing = !this.solo && config.mode !== 'school';
    this.light = isLightRace(config);
    this.pitSpeed = this.light ? LIGHT_PIT_SPEED : track.pit.speedLimit;
    this.wingTime = this.light ? 1.5 : 4.2;
    this.rng = new Rng(config.seed); this.long = this.racing && isLong(config.laps, track.length);
    // a time trial has no distance (laps = 999): plan the sky for ten minutes
    const est = !this.racing ? 600 : Math.max(60, config.laps * track.refLap * 1.07);
    this.weather = new Weather(config.weather, track.def.rainChance, est, config.seed);
    this.weather.onEvent = (e) => this.events.emit('weather', e);
    const gr = (this.ground = new Ground(track));
    // a lesson finds the same road every time; beginners feel half of it. A short race must show as much in the end as a long one
    gr.bite = config.mode === 'school' ? 0 : this.solo ? 1 : [0.6, 0.9, 1, 1][config.difficulty]; gr.evolve = config.mode !== 'timetrial' && config.mode !== 'school';
    gr.rain=this.weather.rain; gr.wet=this.weather.wet; gr.wetLine=this.weather.wetLine;
    gr.rate = this.racing ? clamp(2.2 / Math.max(1, config.cars * config.laps), 0.02, 0.06) : 0.05;
    this.env = {
      ground: gr,
      track, wet: this.weather.wet, wetLine: this.weather.wetLine, tyreWear: config.tyreWear, light: this.light, damage: config.damage,
      onWall: (v, force) => { const c = v.st; this.events.emit('wall', { car: c.id, force, x: c.x, y: c.y + 0.4, z: c.z }); },
      onLockup: (v) => this.events.emit('lockup', { car: v.st.id }),
      onTouch: (v, nx, nz, force, slide) => {
        const t = wallTouch(v.st, nx, nz, 0), nose = noseFirst(t); t.protection = v.protection; if (nose) t.wing = Math.max(0, force - 7) * 0.035 * v.protection;
        this.damage.contact(this.time, v.st.id, -1, force, slide, () => ({ force, slide, ...spotOf(t), a: t, b: null, rub: false }));
        return nose;
      },
    };
    this.buildField(); this.damage = new DamageModel(track, this.cars, this.events);
    this.placeGrid();
    this.updateStandings(0);
  }

  // ───────────────────────── set-up
  private buildField() {
    const cfg = this.config, entries: { team: number; seat: number; player: number }[] = [];
    TEAMS.forEach((_, ti) => { for (let s = 0; s < 2; s++) entries.push({ team: ti, seat: s, player: -1 }); });
    cfg.players.forEach((p, slot) => {
      const ti = Math.max(0, TEAMS.findIndex((t) => t.id === p.teamId));
      let e = entries.find((q) => q.team === ti && q.seat === p.seat && q.player < 0) ?? entries.find((q) => q.team === ti && q.player < 0) ?? entries.find((q) => q.player < 0)!;
      e.player = slot;
    });
    // qualifying order: pace with a little luck
    const score = (e: (typeof entries)[0]) => {
      const t = TEAMS[e.team], d = t.drivers[e.seat], now = cfg.teams?.[t.id] ?? t;
      return worthOf(d, now, cfg.form?.[d.id]) + this.rng.gauss() * 0.2; // enough luck that quick cars start behind slow ones
    };
    const ai = entries.filter((e) => e.player < 0).map((e) => ({ e, q: score(e) })).sort((a, b) => b.q - a.q).map((x) => x.e);
    const humans = entries.filter((e) => e.player >= 0).sort((a, b) => a.player - b.player);
    const count = clamp(cfg.cars, Math.max(1, humans.length), 20);
    // when the grid is small keep a spread of quick and slow AI cars
    let grid = cfg.field ? cfg.field.map((id) => ai.find((e) => TEAMS[e.team].drivers[e.seat].id === id)).filter((e) => !!e).concat(ai).filter((e, i, q) => q.indexOf(e) === i).slice(0, count - humans.length) : ai.slice(0, 20);
    while (grid.length > count - humans.length) grid.splice(this.rng.int(0, grid.length - 1), 1);
    let slot = cfg.grid > 0 ? cfg.grid - 1 : this.rng.int(Math.floor(count * 0.45), Math.floor(count * 0.7));
    for (const h of humans) { grid.splice(clamp(slot, 0, grid.length), 0, h); slot = Math.min(slot + 1, grid.length); }

    const fits: Record<string, number> = {};
    grid.forEach((e, i) => {
      const team = teamById(TEAMS[e.team].id);
      let driver = team.drivers[e.seat];
      const p = e.player >= 0 ? cfg.players[e.player] : null;
      if (p) driver = { ...driver, id: `player${e.player}`, code: p.code.toUpperCase().slice(0, 3), first: '', last: p.name, nameKo: p.name };
      else if (cfg.form?.[driver.id]) driver = { ...driver, traits: { ...driver.traits, pace: driver.traits.pace + cfg.form[driver.id] } };
      const st = makeCarState(i, driver, team, e.player, p ? p.compound : 'M');
      const v = new Vehicle(st, p ? { ...p.assists } : { ...AI_ASSISTS });
      const now = cfg.teams?.[team.id], power = now?.power ?? team.power, aero = now?.aero ?? team.aero;
      v.perf.power = power; v.perf.aero = aero; v.tyreGap = cfg.tyreGap ?? 1;
      if (cfg.mode === 'duel' || !this.racing) { if (p) { v.perf.power = 1; v.perf.aero = 1; } }
      if (!p && now && now.level > 0) { v.build = teamBuild(now.level); st.fit = fits[team.id] ??= kitCode(teamKit(cfg.circuitId, now.level)); }
      if (p && this.garage) {
        v.build = buildOf(p.kit, roomFor(power, aero)); st.fit = kitCode(p.kit);
        v.potential = levelsOf(p.potential);
        v.wearRate = p.potential ? factor('wear', v.potential.wear) : 1 - TYRE_LIFE_PERCENT / 100 * clamp(p.tyres ?? 0, 0, 3);
      }
      this.vehicles.push(v); this.cars.push(st);
      this.laps.push({ cur: 0, last: 0, best: 0, sectors: [0, 0, 0], lastSectors: [0, 0, 0], bestSectors: [0, 0, 0], sector: 0, valid: true, delta: NaN });
      this.standings.push({ car: i, pos: i + 1, gapLeader: 0, gapAhead: 0, lapsDown: 0, startPos: i + 1, bestLap: 0, penalty: 0, finishTime: 0, delta: 0 });
      const marks = Math.ceil(((cfg.laps + 2) * this.track.length) / MARK) + 8;
      this.marks.push(new Float32Array(this.solo ? 8 : marks));
      this.lapStart.push(0); this.secStart.push(0); this.refLap.push(null); this.curLap.push(new Float32Array(Math.ceil(this.track.length / 20) + 2));
      this.offT.push(0); this.offCount.push(0); this.order.push(i); this.drsArm.push(false); this.stuckT.push(0); this.spinT.push(0);
      this.react.push(0.3); this.launchGrip.push(1); this.heldEarly.push(0); this.launchDone.push(false);
    });
    this.vehicles.forEach((v) => {
      // sensible AI starting rubber
      if (v.st.player < 0) {
        const w = this.weather.wetLine, r = this.rng.next();
        v.st.compound = w > 0.68 ? 'W' : w > 0.14 ? 'I' : r < 0.42 ? 'S' : r < 0.86 ? 'M' : 'H';
      }
      // nobody can see a changeable race's first minutes in the menu: on a wet grid the crew swaps the player's slicks (and the other way round)
      else if (this.config.weather === 'dynamic') {
        const best = idealCompound(this.weather.wetLine, 'M'), wetNow = best === 'I' || best === 'W', wetOn = v.st.compound === 'I' || v.st.compound === 'W';
        if (wetNow !== wetOn || (wetNow && best !== v.st.compound)) { v.st.compound = best; this.startSwap = best; }
      }
      // the AI's pit wall may overrule the starting tyre, so note it afterwards
      this.drivers.push(v.st.player >= 0 ? null : createAiDriver(this, v));
      v.st.pit.history.push({ lap: 0, compound: v.st.compound });
    });
  }

  /** grid slot geometry, also used by the scenery to paint boxes */
  static gridSlot(track: Track, i: number) {
    return { s: mod(-(9 + 8 * i), track.length), d: i % 2 === 0 ? 3.1 : -3.1 };
  }
  /** alone against the clock: over the line as a lap comes over it, the wing open like on every other one */
  private fly(v: Vehicle) {
    const w = this.weather.wetLine, f = flyingStart(this.track, v.maxLat(50, w) / v.maxLat(50, 0)); v.place(this.track, f.s, f.d, f.speed, f.yaw); this.drsArm[v.st.id] = true;
    // whoever leaves the brake to the car never goes faster than the car lets them: no start with a foot on it
    if (v.assists.autoBrake) for (let q = 0; q < 4; q++) v.place(this.track, f.s, f.d, Math.min(f.speed, this.safeSpeed(v) * HELP.full - 0.3), f.yaw);
  }
  private placeGrid() {
    this.vehicles.forEach((v, i) => {
      const g = RaceSession.gridSlot(this.track, i);
      if (!this.racing) {
        // a flying start; in the yard one sets off when one likes
        if (this.track.inner) v.place(this.track, this.track.length - 30, 0, 0); else if (this.solo) this.fly(v);
        else v.place(this.track, this.track.length - 330, this.track.line[this.track.idx(this.track.length - 330)], 62);
      } else v.place(this.track, g.s, g.d, 0);
      v.st.dist = loopDelta(v.st.s, 0, this.track.length); v.st.lap = -1;
      v.hold = this.racing;
    });
  }

  /** leave the intro and start the procedure */
  beginStart() {
    if (this.phase !== 'intro') return;
    if (!this.racing || this.rolling) { this.setPhase('race'); if (!this.rolling) this.time = 0; return; }
    this.setPhase('grid');
  }
  /** everybody is on the move already when it begins */
  roll(cars: { id: number; s: number; d: number; speed: number; dist: number }[]) {
    this.rolling = true; this.time = 30; // no first-lap manners
    for (const q of cars) { this.setCar(q.id, q.s, q.d, q.speed, q.dist); this.cars[q.id].lap = Math.floor(q.dist / this.track.length); this.launchDone[q.id] = true; this.lapStart[q.id] = this.secStart[q.id] = this.time; }
    this.updateStandings(0); this.standings.forEach((q) => (q.startPos = q.pos));
  }
  /** something flies into the nose: bodywork off, and a wing that only does part of its work */
  injure(id: number, much: number) {
    const c = this.cars[id], sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), a = 0.28, t = wallTouch(c, -sy * Math.cos(a) + cy * Math.sin(a), -cy * Math.cos(a) - sy * Math.sin(a), 1);
    c.wingDamage = clamp01(Math.max(c.wingDamage, much)); this.damage.contact(this.time, id, -1, 13, 5, () => ({ force: 13, slide: 5, ...spotOf(t), a: t, b: null, rub: false }));
  }
  private setPhase(p: RacePhase) { this.phase = p; this.phaseT = 0; this.events.emit('phase', { phase: p }); }

  // ───────────────────────── input
  /** copy human controls into the car; ignored while the pit autopilot or cool-down is driving */
  setControls(slot: number, c: Controls) {
    const v = this.vehicles.find((q) => q.st.player === slot);
    if (!v) return;
    if (this.autopiloted(v) || this.tutor?.drives(v)) { v.ctl.boost = false; return; }
    v.ctl.steer = this.steerIn[v.st.id] = c.steer; v.ctl.throttle = this.gasIn[v.st.id] = c.throttle; v.ctl.brake = this.brakeIn[v.st.id] = c.brake; v.ctl.boost = c.boost; v.ctl.drs = c.drs;
    if (c.shift) v.ctl.shift = c.shift;
  }
  /** a fresh start for one car anywhere on the track, as the driving school needs it */
  setCar(id: number, s: number, d: number, speed: number, dist: number) {
    const v = this.vehicles[id], c = v.st;
    v.fitTyres(c.compound); c.temp.fill(98); v.place(this.track, s, d, speed); v.ghost = v.parked = 0; v.hold = false; v.limiter = Infinity;
    c.dist = dist; c.lap = 0; c.battery = 1; c.hit = 0; c.hitT = 9; c.tow = c.dirty = 0; c.boosting = c.drsOpen = false; c.shiftT = 9; c.shiftGrade = ''; c.denyT = 9; c.throttle = c.brake = 0;
    this.damage.fix(id, this.time);
    c.pit.phase = 'none'; this.marks[id].fill(0); this.offT[id] = this.stuckT[id] = this.spinT[id] = 0; this.drsArm[id] = false;
    if (this.drivers[id]) this.drivers[id] = createAiDriver(this, v);
  }
  playerCar(slot: number): Vehicle | undefined { return this.vehicles.find((q) => q.st.player === slot); }
  autopiloted(v: Vehicle) {
    const p = v.st.pit.phase;
    return v.st.finished || (p !== 'none' && p !== 'requested');
  }
  /** the tyre for a stop at the next opportunity: judged by the road the car will find half a lap after it, not by the road now */
  adviseTyre(id: number): Compound {
    const c = this.cars[id], t = this.track, w = this.weather, ref = t.refLap * 1.1, inLane = c.pit.phase === 'lane' || c.pit.phase === 'box';
    const toBox = inLane ? 5 : (mod(t.pit.s0 - c.s, t.length) / t.length) * ref + 12;
    const wet = (w.expectLine(this.time, toBox + 0.3 * ref) + w.expectLine(this.time, toBox + 0.75 * ref)) / 2;
    const left = (this.config.laps - Math.max(0, c.lap)) / this.config.laps;
    // with a second stop still to come the distance decides, not the taste for softs
    if (this.long && c.lap < this.config.laps - 1) { const o = this.pitPlan(id); if (wet < 0.08 && o.nowCmp !== 'I' && o.nowCmp !== 'W') return o.nowCmp; }
    return idealCompound(wet, left < 0.45 ? 'S' : left < 0.75 ? 'M' : 'H');
  }
  private math: StintMath | null = null;
  /** the crew's arithmetic for one car: when to stop, for what, and what each choice costs. The object is reused: read it at once */
  pitPlan(id: number, trust = 0.9): PitOptions {
    const v = this.vehicles[id], c = v.st, m = (this.math ??= new StintMath(this)), wl = this.weather.wetLine, run = c.tyreLaps + clamp01(c.s / this.track.length);
    // how hard this driver really is on their tyres shows after two laps
    const rate = run > 2 && wl < 0.03 ? clamp(Math.max(...c.wear) / (run * m.wearPerLap(c.compound, wl)), 0.6, 1.7) : 1;
    return m.options(v, trust, lerp(1, rate, smoothstep(2, 6, run)));
  }
  private adviseT: number[] = [];
  /** cars whose driver chose the next tyre by hand */
  private picked: boolean[] = [];
  /** toggle / change a pit request */
  requestPit(id: number, on: boolean, compound?: Compound) {
    const p = this.cars[id].pit;
    if (compound) { p.next = compound; this.picked[id] = true; }
    else if (on && this.cars[id].player >= 0 && !this.picked[id]) p.next = this.adviseTyre(id);
    if (p.phase !== 'none' && p.phase !== 'requested') return;
    const was = p.phase === 'requested', last = this.racing && this.cars[id].lap >= this.config.laps - 1;
    if (last) on = false;
    p.phase = on ? 'requested' : 'none';
    if (was !== on || compound || last) this.events.emit('pitRequest', { car: id, on, compound: p.next });
  }
  /** put a stranded car back on the road, facing the right way */
  resetCar(id: number) {
    const v = this.vehicles[id], c = v.st;
    if ((this.phase !== 'race' && this.phase !== 'finished') || c.finished || this.autopiloted(v)) return;
    // a rescue, not a teleport: only for cars that are off, turned round or crawling, and never off the grid
    if (this.time < 5 || (c.speed > 10 && !c.offTrack && Math.abs(c.relYaw) < 1)) return;
    const keep = c.dist, lap = c.lap;
    const d = clamp(this.track.line[c.ti], -5, 5);
    v.place(this.track, c.s, d, 0);
    // from a standstill: whoever comes from behind passes through until the car is rolling, and then for as long as ever
    c.dist = keep; c.lap = lap; v.ghost = RESCUE.ghost; v.parked = RESCUE.wait; c.hit = 0;
    if (!this.racing) this.damage.fix(id, this.time);
    this.laps[id].valid = false;
    this.events.emit('rescue', { car: id });
  }

  // ───────────────────────── stepping
  /** Advance by a frame; splits into even sub-steps no longer than 1/110 s. */
  update(frameDt: number) {
    const dtF = Math.min(frameDt, 0.1);
    const n = Math.max(1, Math.ceil(dtF * 110));
    for (let i = 0; i < n; i++) this.step(dtF / n);
  }

  step(dt: number) {
    this.phaseT += dt;
    if (this.phase === 'intro') { this.idle(dt); return; }
    if (this.phase === 'grid') {
      this.idle(dt);
      if (this.phaseT > 2.2) { this.setPhase('lights'); this.lightHold = this.rng.range(0.5, 2.6); }
      return;
    }
    if (this.phase === 'lights') {
      this.idle(dt);
      const lit = Math.min(5, Math.floor(this.phaseT / 0.95));
      while (this.lightsLit < lit) { this.lightsLit++; this.events.emit('light', { n: this.lightsLit }); }
      this.vehicles.forEach((v, i) => { if (v.st.player >= 0) this.heldEarly[i] = v.ctl.throttle > 0.4 ? this.heldEarly[i] + dt : 0; });
      if (this.lightsLit === 5 && this.phaseT > 4.75 + this.lightHold) this.lightsOut();
      return;
    }
    this.time += dt;
    if (this.config.mode !== 'school') this.weather.update(dt, this.time); // every try at a lesson finds the same road
    this.env.wet = this.ground.wet = this.weather.wet; this.env.wetLine = this.ground.wetLine = this.weather.wetLine; this.ground.rain = this.weather.rain; this.ground.relax(dt);
    this.airflow();
    for (let i = 0; i < this.vehicles.length; i++) this.stepCar(i, dt);
    solveCarContacts(this.vehicles, this.track.length, (k) => {
      const a = k.a.st, b = k.b.st, ta = carTouch(a, k.px, k.pz, -k.nx, -k.nz, k.flatA, 0), tb = carTouch(b, k.px, k.pz, k.nx, k.nz, k.flatB, 0);
      if (k.force > 2) { a.hit = Math.max(a.hitT < 0.3 ? a.hit : 0, k.force); a.hitT = 0; b.hit = Math.max(b.hitT < 0.3 ? b.hit : 0, k.force); b.hitT = 0; }
      if (this.config.damage && k.force > 6) {
        // whoever ran into the back pays with the nose
        const behind = loopDelta(a.s, b.s, this.track.length) < 0 ? a : b;
        if (noseFirst(behind === a ? ta : tb))
        // a rub in the first corner must not ruin a keyboard driver's race: only real shunts bend a human's wing
        behind.wingDamage = clamp01(behind.wingDamage + Math.max(0, k.force - (behind.player >= 0 ? 8 : 5)) * 0.05 * this.vehicles[behind.id].protection);
      }
      this.events.emit('collision', { a: a.id, b: b.id, force: k.force, x: k.x, y: a.y + 0.4, z: k.z });
      for (const t of [ta, tb]) {
        t.protection = this.vehicles[t.car].protection;
        if (noseFirst(t)) t.wing = Math.max(0, k.force - (this.cars[t.car].player >= 0 ? 8 : 5)) * 0.05 * t.protection;
      }
      this.damage.contact(this.time, a.id, b.id, k.force, k.slide, () => ({ force: k.force, slide: k.slide, x: k.px, y: (a.y + b.y) / 2 + 0.35, z: k.pz, a: ta, b: tb, rub: false }));
    });
    this.damage.sweep(this.time); this.damage.advance(this.time);
    this.updateStandings(dt);
    this.flags(dt);
    if (this.phase === 'finished') this.endCheck(dt);
    this.tutor?.after(dt);
  }

  private idle(dt: number) {
    for (const v of this.vehicles) { v.hold = this.racing; if (v.st.player < 0) v.ctl.throttle = this.phase === 'lights' && this.lightsLit >= 3 ? 0.75 + 0.25 * Math.sin(this.phaseT * 5 + v.st.id) : 0.05; if (v.hold) v.step(dt, this.env); }
  }

  private lightsOut() {
    this.lightsLit = 0; this.time = 0;
    this.events.emit('lightsOut', {});
    this.setPhase('race');
    this.vehicles.forEach((v, i) => {
      const drv = this.drivers[i];
      if (drv) { const l = drv.launch(); this.react[i] = l.reaction; this.launchGrip[i] = l.grip; }
      else this.react[i] = -1;
    });
  }

  private launchCar(i: number) {
    const v = this.vehicles[i], c = v.st;
    if (this.launchDone[i]) return;
    if (c.player >= 0) {
      if (this.react[i] < 0) {
        // with the gas on automatic the car leaves by itself; a well-timed press still beats it, a key held on the grid costs nothing
        if (v.assists.autoGas && (this.heldEarly[i] > 0.12 || v.ctl.throttle <= 0.3)) {
          if (this.time < HELP.start) return;
          this.launchGrip[i] = 0.94; this.react[i] = this.time;
        } else if (v.ctl.throttle > 0.3) {
          const early = this.heldEarly[i] > 0.12, rt = early ? 0 : this.time;
          const quality = early ? 'early' : rt < 0.24 ? 'perfect' : rt < 0.38 ? 'good' : rt < 0.6 ? 'ok' : 'slow';
          this.launchGrip[i] = { early: 0.8, perfect: 1.05, good: 1, ok: 0.94, slow: 0.92 }[quality];
          this.react[i] = this.time + (early ? 0.16 : 0);
          this.events.emit('launch', { car: i, reaction: rt, quality });
        } else return;
      }
    }
    if (this.time >= this.react[i]) v.hold = false;
    if (!v.hold) {
      const k = smoothstep(1.4, 2.8, this.time - this.react[i]);
      v.launchSpin = factor('start', v.potential.start * (1 - k));
      const grip = this.launchGrip[i];
      v.launch = lerp(grip + Math.max(0, 1 - grip) * (1 - v.launchSpin) + v.potential.start * .01, 1, k);
      if (k >= 1) { v.launch = 1; this.launchDone[i] = true; }
    }
  }

  private stepCar(i: number, dt: number) {
    const v = this.vehicles[i], c = v.st, L = this.track.length;
    if (c.retired && !this.tutor?.drives(v)) { this.retiredStep(v, dt); return; }
    if (this.racing) this.launchCar(i);
    if (v.parked > 0) v.parked = c.speed < RESCUE.rolling && v.ghost > 0 ? v.parked - dt : 0;
    if (v.ghost > 0 && v.parked <= 0) v.ghost -= dt;
    v.pitHeading = null;
    this.pitLogic(v, dt);
    if (this.autopiloted(v)) this.autopilot(v, dt);
    else if (this.tutor?.drives(v)) this.tutor.drive(v, dt);
    else if (c.player >= 0) this.help(v);
    else this.drivers[i]?.update(dt);
    // AI planning excludes cars already under pit control. Follow the queue
    // before the handover too, while keeping normal steering on the approach.
    if (c.player < 0 && c.pit.phase === 'requested' && mod(this.track.pit.s0 - c.s, L) < 330) {
      const target = this.queueSpeed(c, Infinity, false, Infinity);
      const pedal = pedalToward(v, target);
      if (pedal < 0) { v.ctl.throttle = 0; v.ctl.brake = Math.max(v.ctl.brake, -pedal); }
    }
    const s0 = c.s, wingWasOpen = c.drsOpen;
    v.step(dt, this.env);
    // The Lagos Altos run-up starts inside a zone that spans the timing line.
    // Braking consumes the flying start's automatic grant. Only the next detection line re-arms it.
    if (wingWasOpen && !c.drsOpen && c.lap < 0 && v.assists.autoDrs &&
        this.config.mode === 'timetrial' && this.track.def.id === 'interlagos') this.drsArm[i] = false;
    let ds = loopDelta(c.s, s0, L);
    // (a pit exit that cuts a corner takes the car from one side of it to the other)
    if (Math.abs(ds) > (this.track.pitRoad && c.pit.phase === 'exit' ? 160 : 40)) ds = 0;
    const before = c.dist;
    c.dist += ds;
    this.timing(i, before, c.dist, dt);
    this.limits(i, dt);
    this.recover(i, dt);
  }

  /** what the player's own feet do; the helpers below write over the car's pedals */
  private gasIn = new Float32Array(32); private brakeIn = new Float32Array(32); private steerIn = new Float32Array(32);
  /** how far off the racing line, 0..1 */
  private away(v: Vehicle) { const c = v.st; return clamp01(Math.abs(c.d - this.track.line[c.ti]) / 3); }
  /** what the road ahead allows, seen from where the car is */
  private safeSpeed(v: Vehicle) {
    const c = v.st, t = this.track, i = t.idx(c.s + c.u * HELP.look), k = Math.sqrt((v.maxLat(50, this.weather.wetLine) / v.maxLat(50, 0)) * v.footing(this.ground.ahead(t.idx(c.s + c.u * 0.5), c.d)) * v.cornering(t.vRef[i]));
    return Math.cos(c.relYaw) < 0 ? 12 : lerp(t.vRef[i], t.vMid[i] * HELP.mid, this.away(v)) * k;
  }
  /**
   * Optional help with the pedals. The safe speed belongs to where the car really is: the racing line is wide and quick,
   * the middle of the road is a good deal tighter, and that is where people who are new to this drive.
   */
  private help(v: Vehicle) {
    if (this.track.inner) { this.helpInYard(v); return; }
    const c = v.st, a = v.assists, t = this.track, q = v.ctl; if (a.guide > 0) this.keepOn(v, a.guide); if (!a.autoGas && !a.autoBrake) return;
    const gas = this.gasIn[c.id], brake = this.brakeIn[c.id]; q.throttle = gas; q.brake = brake;
    if (v.hold) return; // still on the grid
    const away = this.away(v), safe = this.safeSpeed(v), over = c.u - safe * (a.autoBrake ? HELP.full : HELP.net);
    // braking all the way, or only catching what was missed
    if (over > 0) q.brake = Math.max(brake, clamp01(over * 0.3));
    if (a.autoGas) {
      const room = safe * lerp(HELP.line, HELP.gas, away) - c.u, bend = Math.abs(c.ay) / v.maxLat(Math.max(8, c.u), this.weather.wetLine);
      q.throttle = Math.max(gas, clamp01(0.3 + room * 0.5) * (1 - 0.85 * smoothstep(HELP.bend, 0.98, bend)));
    }
    if (q.brake > 0.05) q.throttle = 0;
  }

  /** no road, no corner: go as fast as there is room to stop, slower the more the wheel is turned */
  private helpInYard(v: Vehicle) {
    const c = v.st, a = v.assists, q = v.ctl, t = this.track; if (c.pit.phase !== 'none' && c.pit.phase !== 'requested') return;
    const gas = this.gasIn[c.id], brake = this.brakeIn[c.id], hand = this.steerIn[c.id], dir = c.yaw + Math.atan2(c.v, Math.max(4, c.u)), room = t.room(c.x, c.z, Math.sin(dir), Math.cos(dir)), grip = v.maxLat(30, this.weather.wetLine) / v.maxLat(30, 0);
    q.steer = hand;
    // nobody at the wheel and the barrier coming: turn to where there is more room
    const near = a.guide * (1 - smoothstep(0.15, 0.5, Math.abs(hand))) * (1 - smoothstep(24 + c.u * 1.1, 44 + c.u * 1.6, room));
    if (near > 0) { const l = t.room(c.x, c.z, Math.sin(dir + 0.7), Math.cos(dir + 0.7)), r = t.room(c.x, c.z, Math.sin(dir - 0.7), Math.cos(dir - 0.7)); q.steer = lerp(hand, l >= r ? 1 : -1, near); }
    if (!a.autoGas && !a.autoBrake) return;
    // on the road over the hills: no faster than the next crest allows
    const crest = t.relief && Math.abs(c.d) < t.hw[c.ti] + 6 && Math.abs(c.relYaw) < 0.9 ? t.vRef[t.idx(c.s + c.u * 0.45)] * 0.8 * Math.sqrt(grip) : 99;
    const turn = Math.abs(q.steer), free = Math.min(crest, 9 + Math.sqrt(2 * 13 * grip * Math.max(0, room - 34))), safe = lerp(free, Math.min(free, 30 * Math.sqrt(grip)), smoothstep(0.25, 0.9, turn)), over = c.u - safe * (a.autoBrake ? 1 : 1.25);
    q.throttle = gas; q.brake = over > 0 ? Math.max(brake, clamp01(over * 0.22)) : brake;
    if (a.autoGas) q.throttle = Math.max(gas, clamp01((safe - c.u) * 0.25));
    if (q.brake > 0.05) q.throttle = 0;
  }

  private guideD = 0; private guideAt = () => this.guideD;
  /** the player steers; only when the car is about to run off the road does the wheel lean back towards it */
  private keepOn(v: Vehicle, much: number) {
    const c = v.st, t = this.track, i = c.ti, u = c.speed; if (u < 12 || c.pit.phase !== 'none' && c.pit.phase !== 'requested' || Math.abs(c.relYaw) > 1) return;
    const a = c.yaw + Math.atan2(c.v, Math.max(4, c.u)), T = HELP.ahead, steer = this.steerIn[c.id];
    const to = c.d + u * (Math.sin(a) * t.tz[i] - Math.cos(a) * t.tx[i]) * T + 0.5 * (c.ay - u * u * t.kappa[t.idx(c.s + u * T * 0.5)]) * T * T, side = Math.sign(to), hw = t.hw[i];
    v.ctl.steer = steer; const need = smoothstep(hw - 2.4, hw + 0.6, Math.abs(to)) * much; if (need <= 0) return;
    this.guideD = side * Math.min(Math.abs(c.d), hw - 2.6);
    const back = steerToward(v, t, this.guideAt, this.weather.wetLine);
    if ((back - steer) * side < 0) v.ctl.steer = lerp(steer, back, need);
  }

  // ───────────────────────── air
  private airflow() {
    const L = this.track.length, n = this.cars.length;
    const drsOn = !this.racing || (this.leaderLap >= this.drsLap && this.weather.wetLine < 0.12);
    for (let i = 0; i < n; i++) {
      const c = this.cars[i];
      const p = this.vehicles[i].potential;
      const bend = smoothstep(.001, .005, Math.abs(this.track.kappa[this.track.idx(c.s)]));
      let tow = 0, dirty = 0;
      if (c.speed > 25 && !c.retired) for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const o = this.cars[j];
        if (o.retired || o.speed < 20) continue;
        const gap = loopDelta(o.s, c.s, L);
        if (gap < 4 || gap > 75) continue;
        const lat = Math.abs(o.d - c.d);
        const w = 1 - smoothstep(1.1, 3.1, lat);
        if (w <= 0) continue;
        const draft = factor('chase', p.chase * (1 - bend)) * factor('defence', this.vehicles[j].potential.defence * (1 - bend));
        tow = Math.max(tow, draft * w * (1 + 0.3 * (1 - smoothstep(10, 26, gap))) * (1 - smoothstep(24, 75, gap))); // up to 1.3 when tucked right in
        // turbulence costs grip but must not hold followers half a second back, or nobody can ever attack
        dirty = Math.max(dirty, factor('wake', p.wake * bend) * 0.5 * w * (1 - smoothstep(6, 26, gap)));
      }
      // the hole in the air closes slowly: a car that swings out keeps its run for about a second (the slingshot)
      c.tow = damp(c.tow, tow, tow > c.tow ? 5 : 0.9, 1 / 120); c.dirty = damp(c.dirty, dirty, 5, 1 / 120);
      let left = 0;
      if (drsOn) for (const z of this.track.drs) {
        const into = mod(c.s - z.detect, L), zoneIn = mod(z.s0 - z.detect, L), zoneOut = mod(z.s1 - z.detect, L);
        if (into < 25) this.drsArm[i] = this.solo || (this.gapAheadOf(i) < 1.0);
        // in the yard one may turn into the straight from anywhere
        const on = this.track.inner ? Math.abs(c.d) < this.track.hw[c.ti] + 1 && Math.abs(c.relYaw) < 0.4 : this.drsArm[i];
        if (into >= zoneIn && into <= zoneOut && on) left = Math.max(left, zoneOut - into, 0.1);
      }
      c.drsLeft = c.pit.phase === 'lane' ? 0 : left; c.drsAllowed = c.drsLeft > 0;
    }
  }
  /** as if the car had just crossed the detection line close behind another one */
  armDrs(i: number, on: boolean) { this.drsArm[i] = on; }
  private gapAheadOf(i: number) { const s = this.standings.find((q) => q.car === i); return s && s.pos > 1 && s.lapsDown === 0 ? s.gapAhead : 99; }

  // ───────────────────────── pit lane
  private pitLogic(v: Vehicle, dt: number) {
    const c = v.st, p = c.pit, t = this.track, L = t.length, pl = t.pit;
    if (c.player >= 0 && !this.picked[c.id] && !c.finished && this.racing && (p.phase === 'none' || p.phase === 'requested' || p.phase === 'entry' || p.phase === 'lane')
      && (this.adviseT[c.id] = (this.adviseT[c.id] ?? 0) - dt) <= 0) {
      this.adviseT[c.id] = this.long ? 2 : 0.5;
      // until the driver picks a tyre, the crew has the sensible one ready: P alone must never fit slicks just before the rain
      const best = this.adviseTyre(c.id);
      if (best !== p.next) { p.next = best; if (p.phase !== 'none') this.events.emit('pitRequest', { car: c.id, on: true, compound: best }); }
    }
    if (p.phase === 'none') return;
    if (p.phase === 'requested' && c.finished) { p.phase = 'none'; return; }
    if (p.phase === 'requested') {
      const to = mod(pl.s0 - c.s, L);
      const lastLap = c.lap >= this.config.laps - 1 && this.racing;
      if (lastLap) { p.phase = 'none'; return; }
      // The chicane can bring a queued AI below the normal handover speed.
      const queued = t.exit && c.player < 0 && !c.offTrack;
      if (to < pl.approach && (c.speed > 8 || queued)) { p.phase = 'entry'; v.ghost = v.parked = 0; this.events.emit('pitEntry', { car: c.id }); }
      return;
    }
    const boxS = pl.boxS[TEAMS.findIndex((q) => q.id === c.team.id)];
    if (p.phase === 'entry' && t.inPitRange(c.s, pl.s1, pl.s2)) p.phase = 'lane';
    if (p.phase === 'lane') {
      const to = loopDelta(boxS, c.s, L);
      if (to < 0.35 && c.u < 2.4) {
        p.phase = 'box'; p.t = 0; v.hold = true;
        const skill = v.potential;
        const slow = this.rng.chance(errorChance(skill.mistake)) ? this.rng.range(1.2, 3.4) * errorLoss(skill.mistake) : 0;
        const player = this.garage && c.player >= 0 ? this.config.players[c.player] : null;
        const legacy = player && !player.potential ? clamp(player.crew ?? 0, 0, 4) : 0;
        p.total = cleanStop(this.rng.range(CREW.stop[0], CREW.stop[1]), legacy) + service(skill.crew) + slow + (c.wingDamage > 0.12 ? this.wingTime * factor('wing', skill.wing) : 0);
      }
    } else if (p.phase === 'box') {
      v.hold = true; p.t += dt;
      if (p.t > p.total * 0.45) this.damage.fix(c.id, this.time); // new bodywork goes on while the car is up in the air
      if (p.t >= p.total) {
        v.fitTyres(p.next); this.picked[c.id] = false;
        p.stops++; p.history.push({ lap: Math.max(0, c.lap), compound: p.next });
        this.events.emit('pitStop', { car: c.id, compound: p.next, time: p.t });
        p.phase = 'release'; this.drivers[c.id]?.onPitStop?.();
      }
    } else if (p.phase === 'release') {
      // Boxes right behind the entry: the second car of a team may not stop in time and end up on top of the first.
      // The one further back then cannot leave before the other, and the queue behind it cannot move either.
      const caught = this.cars.some(o => o !== c && !o.retired && o.team.id === c.team.id && o.pit.phase === 'exit' && o.speed < 1
        && loopDelta(c.s, o.s, L) > 0 && loopDelta(c.s, o.s, L) < 10);
      // wait for a gap in the fast lane
      const busy = this.cars.some(o => {
        if (o === c || o.retired || (o.pit.phase !== 'lane' && o.pit.phase !== 'exit')) return false;
        // A teammate queuing for this box cannot go until we leave.
        if (o.team.id === c.team.id && o.pit.phase === 'lane') return false;
        const behind = loopDelta(c.s, o.s, L);
        // A stopped follower can be braking for this very car. Give the car
        // ahead priority, while still yielding to moving traffic and cars alongside.
        if (o.speed < 1 && behind > CAR.noseX + CAR.tailX) return false;
        // Whoever stands behind a teammate that is caught behind us waits for us in the end.
        if (caught && o.speed < 1 && behind > 0) return false;
        // A car turning into an earlier stall will never reach our merge.
        if (o.pit.phase === 'lane' && behind > 8) {
          const target = pl.boxS[TEAMS.findIndex(team => team.id === o.team.id)];
          if (loopDelta(c.s, target, L) > 8) return false;
        }
        // A fast car already beside the stall will have cleared the
        // merge by the time we reach it. Its driver keeps right of way.
        if (o.speed > 14 && behind + 18 < o.speed * 1.35) return false;
        // Allow for the time to accelerate across the service lane. At
        // walking pace reserve one car length instead of 24 m of empty road.
        return behind > -8 && behind < Math.max(8, o.speed * 1.8);
      });
      if (!busy) { v.hold = false; p.phase = 'exit'; } else v.hold = true;
    } else if (p.phase === 'exit') {
      if (loopDelta(c.s, pl.s3, L) > -14 && Math.abs(loopDelta(c.s, pl.s3, L)) < 200 && Math.abs(c.d) < t.half(t.idx(c.s))) {
        p.phase = 'none'; v.limiter = Infinity; v.ghost = 1.2;
        this.events.emit('pitExit', { car: c.id, pos: this.posOf(c.id) });
      }
    }
  }
  posOf(id: number) { return this.standings.findIndex((q) => q.car === id) + 1; }

  // Blend to a straight final run, leaving room for the rear jack.
  private boxBlend(distance: number) { return 1 - smoothstep(4, 25, distance); }

  private guidePit(v: Vehicle, remaining: number, entering: boolean, dt: number) {
    const c = v.st, t = this.track, p = t.pit;
    const dock = c.pit.phase === 'lane';
    const ahead = Math.max(.03, c.u * dt);
    const lateral = (step: number) => {
      const s = c.s + step;
      if (entering) {
        // Keep the last bend inside the white lines before crossing to pit side.
        const left = loopDelta(p.s0, s, t.length);
        return p.side * lerp(t.pitPathD(s), 0, smoothstep(0, 130, left));
      }
      return p.side * lerp(t.pitDriveD(s), p.boxD, this.boxBlend(dock ? remaining - step : step - remaining));
    };
    const here = lateral(0), slope = (lateral(ahead) - here) / ahead;
    const correction = (here - c.d) / (entering ? 32 : 2);
    v.pitHeading = c.yaw - c.relYaw + Math.atan(slope + clamp(correction, -.24, .24));
  }

  /** steers along the pit road of a measured circuit; returns the speed it allows here */
  private roadAt = new Int16Array(32);
  private alongPitRoad(v: Vehicle, toBox: number, boxing: boolean): number {
    const c = v.st, t = this.track, R = t.pitRoad!, u = Math.max(c.u, 4), pl = t.pit;
    let k = this.roadAt[c.id], bd = 1e18; const entry = c.pit.phase === 'entry', from = entry ? 0 : Math.max(0, k - 10), to = entry ? R.s1 + 20 : Math.min(R.n, k + 30);
    for (let q = from; q < to; q++) { const e = (R.x[q] - c.x) ** 2 + (R.z[q] - c.z) ** 2; if (e < bd) { bd = e; k = q; } } this.roadAt[c.id] = k;
    const La = (4.5 + 0.24 * u) * (u < 25 ? 0.62 : 0.85), q = Math.min(R.n - 2, k + Math.max(2, Math.round(La / 2))), tx = R.x[q + 1] - R.x[q - 1], tz = R.z[q + 1] - R.z[q - 1], l = Math.hypot(tx, tz) || 1;
    // out of the fast lane to the box and back
    const rel = toBox - La, off = (pl.boxD - pl.laneD) * pl.side * (boxing ? this.boxBlend(rel) : this.boxBlend(-rel)) * (Math.abs(toBox) < 200 ? 1 : 0);
    v.ctl.steer = steerAt(v, R.x[q] + (tz / l) * off, R.z[q] - (tx / l) * off, this.weather.wet);
    const V = this.light ? R.light : R.v;
    if (t.cut) { // a long road of its own with tight bends between walls: in the wet the brakes need far more room, on slicks most of all
      const wet = Math.min(1, this.weather.wet * 1.7), slick = c.compound !== 'I' && c.compound !== 'W', hold = lerp(1, slick ? 0.4 : 0.6, wet), stop = 22 * lerp(1, slick ? 0.28 : 0.5, wet); let want = 1e9;
      for (let j = k + 2; j < Math.min(R.n, k + 140); j++) want = Math.min(want, V[j] ** 2 * hold + 2 * stop * 2 * (j - k - 2)); want = Math.sqrt(want);
      return !boxing && toBox < 0 && toBox > -60 ? Math.min(want, lerp(40, 8.5 + Math.max(0, -toBox - 14) * 0.3, wet)) : want; // … and cold rain tyres swing wide out of the box
    }
    // Both exits have a tight bend just beyond the limiter. On cold
    // tyres in rain, brake for the bend before leaving the straight.
    if ((t.exit || t.def.id === 'interlagos') && this.weather.wet > 0 && k >= R.s2 - 40 && k < R.s2 + 100) {
      const wet = Math.min(1, this.weather.wet * 1.7);
      const grip = lerp(1, .45, wet), brake = lerp(22, 8, wet);
      let speed2 = Infinity;
      for (let j = k + 2; j < Math.min(R.n, k + 48); j++)
        speed2 = Math.min(speed2, V[j] ** 2 * grip + 4 * brake * (j - k - 2));
      return Math.sqrt(speed2);
    }
    const grip = lerp(1, 0.72, this.weather.wet); return V[Math.min(R.n - 1, k + 2)] * Math.sqrt(grip);
  }

  private queueSpeed(c: CarState, want: number, boxing: boolean, toBox: number) {
    const t = this.track, L = t.length, p = c.pit;
    // The tail of a wet queue can be stationary before the limiter.
    // Reserve braking distance as well as time to react to the next stop.
    // The tight entry shortcut needs a braking margin even on dry tyres.
    const caution = t.cut ? 1 : clamp01(this.weather.wet * 1.7);
    const decel = lerp(15, 9, caution);
    // Follow a moving queue at its own speed, including the braking zone before
    // the limiter. Leave cars already parked off the fast lane room to be passed.
    for (const o of this.cars) {
      if (o === c || o.retired || o.pit.phase === 'none' || (o.pit.phase === 'requested' && p.phase !== 'requested')) continue;
      let gap = loopDelta(o.s, c.s, L);
      if (gap > 0 && (t.cut || t.exit)) gap = Math.min(gap, Math.hypot(o.x - c.x, o.z - c.z)); // a way in of its own is shorter than the lap beside it
      if (gap <= 0 || gap > 120) continue;
      // On the chicane approach, cars can hand over inside braking distance.
      // Contacts are disabled during entry, so cap the closing speed here.
      if (t.exit && (p.phase === 'entry' || p.phase === 'requested') && gap < CAR.noseX + CAR.tailX + 1.5) {
        c.u = Math.min(c.u, Math.max(0, o.u - 1));
      }
      const sameBox = boxing && o.team.id === c.team.id && (o.pit.phase === 'lane' || o.pit.phase === 'box' || o.pit.phase === 'release');
      if (o.pit.phase === 'exit' && Math.abs(o.d - c.d) > 2.6 &&
          c.speed > 14 && gap + 18 < c.speed * 1.35) continue;
      // As we pull out, keep following a passing car even before the
      // lateral gap closes. It can be braking for the very next box.
      const merging = p.phase === 'exit' && toBox > -25 && o.pit.phase === 'lane';
      // Across a bend the two track offsets can differ even on the same path.
      const followingBend = (t.cut || t.exit) && p.phase === 'lane' && o.pit.phase === 'lane';
      if (!sameBox && !merging && !followingBend && o.pit.phase !== 'exit' && p.phase !== 'entry' && p.phase !== 'requested' && Math.abs(o.d - c.d) > 2.6) continue;
      // Pace the approach to an occupied stall instead of braking to
      // zero at the back of the queue and blocking the through lane.
      const room = gap - (sameBox ? 9 : 8) - caution - lerp(.18, .38, caution) * c.speed;
      want = Math.min(want, Math.sqrt(o.u * o.u + 2 * decel * Math.max(0, room)));
      if (sameBox && o.pit.phase === 'box') {
        want = Math.min(want, Math.max(0,room) / Math.max(.9, o.pit.total-o.pit.t+.8));
        continue;
      }
      want = Math.min(want, Math.max(0, o.u + room * 1.25));
    }
    return want;
  }

  /** drives cars in the pit lane and after the flag */
  private autopilot(v: Vehicle, dt: number) {
    const c = v.st, t = this.track, L = t.length, pl = t.pit, p = c.pit;
    v.ctl.boost = false; v.ctl.drs = false;
    // with a manual gearbox nobody is shifting while the car drives itself
    if (!v.assists.autoGear) v.ctl.shift = Math.sign(v.autoGearFor(c.u) - c.gear);
    if (p.phase !== 'none' && p.phase !== 'requested') {
      const boxS = pl.boxS[TEAMS.findIndex((q) => q.id === c.team.id)];
      const side = pl.side, lim = this.pitSpeed - 0.4;
      const toBox = loopDelta(boxS, c.s, L);
      const boxing = p.phase === 'lane' || p.phase === 'box';
      const off = (i: number) => {
        const s = i * t.ds;
        let d = t.pitPathD(s);
        const rel = loopDelta(boxS, s, L);
        if (boxing) d = lerp(d, pl.boxD, this.boxBlend(rel));
        else if (p.phase === 'exit' || p.phase === 'release') d = lerp(pl.boxD, d, 1 - this.boxBlend(-rel));
        return d * side;
      };
      v.limiter = t.inPitRange(c.s, pl.s1, pl.s2) ? this.pitSpeed : Infinity;
      let want = 90;
      if (p.phase === 'entry') { const to = Math.max(0, mod(pl.s1 - c.s, L) - 3); want = Math.min(Math.sqrt(lim * lim + 2 * 26 * to), 66); }
      else if (boxing) {
        want = Math.min(lim, Math.sqrt(Math.max(0, 2 * 7.5 * Math.max(0, toBox - 0.2))) + 0.6);
      } else want = t.inPitRange(c.s, pl.s1, pl.s2) ? lim : 90;
      v.ctl.steer = steerToward(v, t, off, this.weather.wet, c.u < 25 ? 0.62 : 0.85);
      if (t.pitRoad) want = Math.min(want, this.alongPitRoad(v, boxing || p.phase === 'exit' || p.phase === 'release' ? toBox : 1e9, boxing));
      if (p.phase === 'entry' && t.def.id === 'monza' && loopDelta(pl.s0, c.s, L) > 0)
        this.guidePit(v, toBox, true, dt);
      else if ((p.phase === 'lane' || p.phase === 'exit') && Math.abs(toBox) < 28)
        this.guidePit(v, toBox, false, dt);
      want = this.queueSpeed(c, want, boxing, toBox);
      const ped = pedalToward(v, want);
      v.ctl.throttle = clamp(ped, 0, 1) * (p.phase === 'exit' ? 0.9 : 1); v.ctl.brake = clamp(-ped, 0, 1);
      if (want < 0.4 || (boxing && toBox < 0.35)) { v.ctl.brake = 1; v.ctl.throttle = 0; }
      return;
    }
    // cool-down lap: off the line, steady
    const want = Math.min(t.vRef[t.idx(c.s + c.u * 0.1)] * 0.62, 48);
    let w = want;
    for (const o of this.cars) if (o !== c && !o.retired) { const g = loopDelta(o.s, c.s, L); if (g > 0 && g < 22 && Math.abs(o.d - c.d) < 2.2) w = Math.min(w, o.u * 0.95 + (g - 9) * 0.5); }
    v.ctl.steer = steerToward(v, t, (i) => t.line[i] * 0.55 + (c.id % 2 ? 1.6 : -1.6), this.weather.wet);
    const ped = pedalToward(v, Math.max(8, w), true);
    v.ctl.throttle = clamp(ped, 0, 0.7); v.ctl.brake = clamp(-ped, 0, 0.6);
    void dt;
  }

  // ───────────────────────── timing
  private timing(i: number, a: number, b: number, dt: number) {
    const c = this.cars[i], L = this.track.length, lp = this.laps[i];
    if (this.track.inner) return; // nobody keeps the time in the yard
    if (b <= a) { lp.cur = c.lap >= 0 && !c.finished ? this.time - this.lapStart[i] : lp.cur; return; }
    const f = (x: number) => this.time - dt * ((b - x) / (b - a)); // time at distance x
    // gap marks
    if (!this.solo) {
      const m0 = Math.floor(Math.max(0, a) / MARK), m1 = Math.floor(b / MARK), arr = this.marks[i];
      if (b > 0) for (let m = a < 0 ? 0 : m0 + 1; m <= m1 && m < arr.length; m++) if (!arr[m]) arr[m] = f(m * MARK);
    }
    if (this.config.mode === 'school') return; // a lesson keeps its own time
    // delta trace every 20 m
    if (c.lap >= 0 && !c.finished) {
      const inLap = b - c.lap * L, k = Math.floor(inLap / 20);
      if (k >= 0 && k < this.curLap[i].length) {
        const t = this.time - this.lapStart[i];
        this.curLap[i][k] = t;
        const ref = this.refLap[i];
        lp.delta = ref && ref[k] > 0 ? t - ref[k] : NaN;
      }
    }
    const lapNow = Math.floor(b / L);
    if (c.lap >= 0) {
      // sector splits
      for (let q = 1; q < 3; q++) {
        const x = c.lap * L + this.track.sectors[q];
        if (a < x && b >= x) this.split(i, q - 1, f(x));
      }
    }
    if (lapNow > c.lap && !c.finished) {
      const x = lapNow * L, tx = f(x);
      if (c.lap >= 0) {
        this.split(i, 2, tx);
        const time = tx - this.lapStart[i], first = c.lap === 0 && this.racing;
        lp.last = time; lp.lastSectors = [...lp.sectors];
        const valid = lp.valid;
        const best = valid && (lp.best === 0 || time < lp.best);
        if (best) { lp.best = time; this.refLap[i] = this.curLap[i].slice(); this.standings.find((q) => q.car === i)!.bestLap = time; }
        const fastest = valid && !first && (this.fastest.time === 0 || time < this.fastest.time);
        if (fastest) { this.fastest = { car: i, time }; if (this.leaderLap >= 2 || c.lap >= 2) this.events.emit('fastestLap', { car: i, time }); }
        c.tyreLaps++;
        c.lap = lapNow;
        this.events.emit('lap', { car: i, lap: lapNow, time, best, fastest, valid });
      } else c.lap = lapNow;
      this.lapStart[i] = tx; this.secStart[i] = tx;
      // against the clock every lap begins alike, whatever the one before was worth
      if (this.config.mode === 'timetrial') c.battery = 1;
      lp.sectors = [0, 0, 0]; lp.sector = 0; lp.valid = !c.offTrack; this.curLap[i].fill(0);
      if (this.racing) {
        if (c.lap > this.leaderLap) { this.leaderLap = c.lap; if (c.lap === this.config.laps - 1) this.events.emit('finalLap', {}); }
        const chequered = this.phase === 'finished' || c.lap >= this.config.laps;
        if (chequered && c.lap >= 1) this.finishCar(i, tx);
      }
    }
    if (!c.finished) lp.cur = c.lap >= 0 ? this.time - this.lapStart[i] : 0;
  }
  private split(i: number, sec: number, t: number) {
    const lp = this.laps[i], time = t - this.secStart[i];
    this.secStart[i] = t;
    if (lp.sectors[sec]) return;
    lp.sectors[sec] = time; lp.sector = Math.min(2, sec + 1) as 0 | 1 | 2;
    let color: 'purple' | 'green' | 'yellow' = 'yellow';
    if (lp.valid && (lp.bestSectors[sec] === 0 || time < lp.bestSectors[sec])) { lp.bestSectors[sec] = time; color = 'green'; }
    if (lp.valid && (this.sectorBest[sec] === 0 || time < this.sectorBest[sec])) { this.sectorBest[sec] = time; color = 'purple'; }
    this.events.emit('sector', { car: i, sector: sec, time, color });
  }

  private finishCar(i: number, t: number) {
    const c = this.cars[i], st = this.standings.find((q) => q.car === i)!;
    c.finished = true; c.boosting = false; this.finishedCount++;
    if (!this.classified) st.finishTime = t;
    if (this.phase !== 'finished') { this.setPhase('finished'); this.events.emit('chequered', { car: i }); }
    this.updateStandings(0);
    this.events.emit('finish', { car: i, pos: this.posOf(i) });
  }

  private endCheck(dt: number) {
    if (this.over) return;
    const humansDone = this.cars.every((c) => c.player < 0 || c.finished || c.retired);
    if (humansDone) this.endT += dt; else this.lateT += dt;
    const all = this.cars.every((c) => c.finished || c.retired);
    if (all || this.endT > 26 || this.lateT > this.track.refLap * 2) { this.over = true; this.classify(); this.events.emit('sessionEnd', {}); }
  }
  /** estimate a finishing time for cars still running so the results are complete */
  classify() {
    if (this.classified) return;
    const L = this.track.length;
    for (const s of this.standings) {
      const c = this.cars[s.car];
      if (!s.finishTime && !c.retired) s.finishTime = this.time + Math.max(0, (c.lap + 1) * L - c.dist) / Math.max(40, L / (this.laps[s.car].best || this.track.refLap * 1.1));
    }
    this.updateStandings(0);
    this.classified = true;
  }
  /** the crew changed the player's starting tyre to suit a grid nobody could foresee */
  startSwap: Compound | null = null;
  /** the result is final: cars still rolling in no longer change it */
  private classified = false;

  private swapT = 0;
  private updateStandings(dt: number) {
    if (this.classified) return;
    const st = this.standings, L = this.track.length;
    const key = (s: Standing) => {
      const c = this.cars[s.car];
      if (c.retired) return -1e7 + c.dist;
      if (this.phase !== 'finished') return c.dist;
      // after the chequered flag everybody completes the lap they are on: full laps first, then time
      const laps = c.finished ? c.lap : c.lap + 1;
      return laps * 1e7 - (s.finishTime ? (s.finishTime + s.penalty) * 100 : 1e6 - c.dist);
    };
    for (let i = 1; i < st.length; i++) {
      const cur = st[i], k = key(cur);
      let j = i - 1;
      while (j >= 0 && key(st[j]) < k - (dt > 0 && !this.cars[cur.car].finished ? 1.2 : 0)) {
        const other = st[j], a = this.cars[cur.car], b = this.cars[other.car];
        if (dt > 0 && this.phase === 'race' && this.time > 7 && !a.finished && !b.finished && !b.retired) {
          const pits = a.pit.phase !== 'none' && a.pit.phase !== 'requested' || b.pit.phase !== 'none' && b.pit.phase !== 'requested';
          cur.delta = 3; other.delta = -3;
          if (!pits) this.events.emit('overtake', { car: a.id, passed: b.id, pos: j + 1, corner: this.cornerNear(a.s) });
        }
        st[j + 1] = other; j--;
      }
      st[j + 1] = cur;
    }
    this.swapT += dt;
    const lead = this.cars[st[0].car];
    for (let i = 0; i < st.length; i++) {
      const s = st[i], c = this.cars[s.car];
      s.pos = i + 1;
      s.delta = Math.abs(s.delta) < dt ? 0 : s.delta - Math.sign(s.delta) * dt;
      if (i === 0) { s.gapLeader = 0; s.gapAhead = 0; s.lapsDown = 0; continue; }
      if (this.solo) continue;
      s.lapsDown = Math.max(0, Math.floor((lead.dist - c.dist) / L));
      const ah = st[i - 1];
      if (s.finishTime && st[0].finishTime) {
        s.gapLeader = s.finishTime + s.penalty - st[0].finishTime - st[0].penalty; s.gapAhead = s.gapLeader - ah.gapLeader; continue;
      }
      s.gapLeader = damp(s.gapLeader, this.gapTime(s.car, st[0].car), dt > 0 ? 6 : 1e6, dt || 1);
      s.gapAhead = damp(s.gapAhead, this.gapTime(s.car, ah.car), dt > 0 ? 6 : 1e6, dt || 1);
    }
  }
  /** the parts of the timing sheets that are still needed, for a snapshot: the times behind the leader up to the last car, and the laps the players compare with */
  book() {
    const on = this.cars.filter((c) => !c.retired && c.dist > 0), from = Math.max(0, Math.floor(Math.min(1e9, ...on.map((c) => c.dist)) / MARK) - 2), to = Math.ceil(Math.max(0, ...on.map((c) => c.dist)) / MARK) + 2;
    const mine = <T>(a: T[]) => a.map((q, i) => (this.cars[i].player >= 0 ? q : null));
    return { from, marks: this.marks.map((m) => (on.length ? m.slice(from, to) : null)), ref: mine(this.refLap), cur: mine(this.curLap) };
  }
  reopen(b: ReturnType<RaceSession['book']>) {
    b.marks.forEach((m, i) => { if (m) this.marks[i].set(m.subarray(0, Math.max(0, this.marks[i].length - b.from)), b.from); });
    b.ref.forEach((r, i) => { if (r) this.refLap[i] = r; }); b.cur.forEach((r, i) => { if (r && r.length === this.curLap[i].length) this.curLap[i].set(r); });
  }
  private gapTime(back: number, front: number) {
    const b = this.cars[back], f = this.cars[front];
    if (b.dist < MARK) return Math.max(0, f.dist - b.dist) / Math.max(20, b.speed);
    const m = Math.floor(b.dist / MARK), arr = this.marks[front], mine = this.marks[back];
    if (m < arr.length && arr[m] > 0 && mine[m] > 0) return Math.max(0, mine[m] - arr[m]);
    return Math.max(0, f.dist - b.dist) / Math.max(20, b.speed);
  }
  private cornerNear(s: number): number | null {
    for (const c of this.track.corners) if (Math.abs(loopDelta(s, c.apex, this.track.length)) < 90) return c.index;
    return null;
  }

  // ───────────────────────── rules
  private limits(i: number, dt: number) {
    const c = this.cars[i];
    if (c.player < 0 || c.finished || this.config.mode === 'school' || this.track.inner) return;
    const off = (c.offTrack || (Math.abs(c.d) > 48 && (this.track.onCut(c.s, c.d) || this.track.onWay(c.s, c.d)))) && (c.pit.phase === 'none' || c.pit.phase === 'requested');
    // A short straight across a chicane can be over before the usual grace period.
    // Count it once per excursion. Riding the kerb is still legal.
    if (off && this.offT[i] < 0) return;
    if (off && c.speed > 10 && this.track.survey?.plan.cuts?.some(([side, a, b, beyond = 0]) =>
      c.s >= a && c.s <= b && c.d * side > beyond && c.d * side > this.track.hw[c.ti] + (side > 0 ? this.track.kerbL : this.track.kerbR)[c.ti])) {
      this.offT[i] = -1;
      this.laps[i].valid = false;
      if (this.racing) this.penalise(i, 5, '시케인 지름길');
      return;
    }
    if (off && c.speed > 20) {
      this.offT[i] += dt;
      if (this.offT[i] > 0.28 && this.offT[i] - dt <= 0.28) {
        this.laps[i].valid = false; this.offCount[i]++;
        this.events.emit('trackLimits', { car: i, count: this.offCount[i] });
        if (this.racing && this.offCount[i] >= 4) { this.penalise(i, 5, '트랙 이탈 반복'); this.offCount[i] = 0; }
      }
    } else if (!off) this.offT[i] = 0;
  }
  penalise(i: number, seconds: number, reason: string) {
    this.standings.find((q) => q.car === i)!.penalty += seconds;
    this.events.emit('penalty', { car: i, seconds, reason });
  }

  private recover(i: number, dt: number) {
    const v = this.vehicles[i], c = v.st;
    if (this.phase === 'race' || this.phase === 'finished') {
      const spun = Math.abs(c.relYaw) > 1.45 && c.speed > 4;
      if (spun && this.spinT[i] <= 0) { this.spinT[i] = 6; this.events.emit('spinout', { car: i }); }
      this.spinT[i] -= dt;
      // A stranded car gets a progressive push on the way in. Keep
      // integrating its position and lap distance, even on wet gravel.
      // A car braking for the queue never receives this assistance.
      if (c.pit.phase === 'entry') {
        const pushing = this.stuckT[i] > 4.5;
        if (this.isLoose(c) && c.throttle > .5 && (pushing || c.speed < 2)) {
          this.stuckT[i] += dt;
          if (pushing) c.u = Math.max(c.u, Math.min(6, (this.stuckT[i] - 4.5) * 3));
        } else this.stuckT[i] = 0;
      } else if (c.player < 0 && this.time > 6) {
        // (who has asked for the pits may stand in the queue in front of them, but not in the gravel)
        const slow = c.speed < 5 && !v.hold && (c.pit.phase === 'none' || (c.pit.phase === 'requested' && c.offTrack));
        this.stuckT[i] = slow || Math.abs(c.relYaw) > 2 ? this.stuckT[i] + dt : 0;
        // drivers sort out their own spins; the marshals only help when that has clearly failed
        if (this.stuckT[i] > 4.6) { this.stuckT[i] = 0; const keep = c.dist; v.place(this.track, c.s, clamp(this.track.line[c.ti], -5, 5), 14); c.dist = keep; v.ghost = 2.5; }
      } else this.stuckT[i] = 0;
    }
  }
  /** take a car out of the race; it rolls to the side and disappears from play */
  retire(i: number) {
    const c = this.cars[i];
    if (c.retired) return;
    c.retired = true; this.events.emit('retire', { car: i });
  }
  private retiredStep(v: Vehicle, dt: number) {
    const c = v.st;
    v.ctl.throttle = 0; v.ctl.brake = c.speed > 3 ? 0.35 : 1; v.ctl.steer = 0; v.ctl.boost = false;
    if (c.speed > 0.5) v.step(dt, this.env); else { c.u = c.v = c.r = c.speed = 0; }
  }

  private flags(dt: number) {
    if (!this.racing && this.config.mode !== 'timetrial') return; // nobody to warn
    let trouble = -1;
    for (const c of this.cars) if (!c.finished && (c.pit.phase === 'none' || c.pit.phase === 'requested') && this.time > 8 && c.speed < 14 && (!c.retired || c.speed > 0.5)) trouble = c.s;
    this.yellowT = trouble >= 0 ? 3 : this.yellowT - dt;
    const on = this.yellowT > 0;
    if (on !== this.yellowOn) { this.yellowOn = on; const L = this.track.length; this.events.emit('yellow', { on, sector: trouble >= 0 ? Math.min(2, Math.floor((trouble / L) * 3)) : 0 }); }
  }
  get yellow() { return this.yellowOn; }
  /** penalty / warning bookkeeping for the HUD */
  trackLimitCount(i: number) { return this.offCount[i]; }
  /** surface under a car is a slick, useful to effects */
  isLoose(c: CarState) { return c.surf[0] === Surface.Grass || c.surf[0] === Surface.Gravel || c.surf[1] === Surface.Grass || c.surf[1] === Surface.Gravel; }
}
