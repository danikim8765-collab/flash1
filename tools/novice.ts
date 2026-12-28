/**
 * Somebody who has never played: on/off keys, eyes a quarter of a second behind, brakes at the wrong place, aims at the middle of the road.
 * How badly does the game treat them?   npx tsx tools/novice.ts [--c beodeul,marea,hanbit,eisental,sarab] [--laps 3] [--seeds 3] [--race 0|1] [--p 0,1] [--set guide=0,autoGas=false] [--mouse 1]
 * off/lap: times the car left the road, off%: share of the time spent out there, spin, stop: standing still, wall: hard hits (> 4 m/s)
 */
import { Rng, clamp, loopDelta } from '../src/core/math';
import { emptyControls, type Assists, type Difficulty } from '../src/core/types';
import { HELP, RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { steerToward } from '../src/sim/follow';
import { KeySteer } from '../src/sim/vehicle';
import { MouseWheel } from '../src/input/mouse';
import { PRESET } from '../src/ui/settings';
import { trackOf } from './ai-recorder';

export interface Skill { lag: number; look: number; wander: number; late: number; misjudge: number; nobrake?: boolean }
/** first: the first ten minutes; some: an evening of practice */
export const SKILL: Record<string, Skill> = {
  first: { lag: 0.25, look: 1.5, wander: 1.8, late: 0.4, misjudge: 0.15 },
  some: { lag: 0.17, look: 1.35, wander: 1.1, late: 0.2, misjudge: 0.08 },
  /** never touches the brake; and somebody who has the hang of it */
  never: { lag: 0.17, look: 1.35, wander: 1.1, late: 0.2, misjudge: 0.08, nobrake: true },
  good: { lag: 0.1, look: 1.1, wander: 0.4, late: 0.06, misjudge: 0.03 },
};
export class Novice {
  private ks = new KeySteer(); private ctl = emptyControls(); private rng: Rng; private hist: number[] = []; private acc = 0; private aim = 0; private aimTo = 0; private aimT = 0;
  private l = false; private r = false; private t = true; private b = false; private corner = -1; private err = 0; private spd = 1; private lost = 0;
  /** with the mouse: where the hand is, where it wants to be (px from the middle), on a 1280 px window */
  private wheel = new MouseWheel(); private hand = 0; private reach = 0;
  constructor(private slot: number, private q: Skill, seed: number, private quick = 0, /** knows what the battery and the flap are for */ private fight = false) { this.rng = new Rng(seed * 77 + 5); }
  step(s: RaceSession, dt: number) {
    const v = s.playerCar(this.slot)!, c = v.st, tr = s.track, o = this.ctl, g = this.rng, L = tr.length;
    if (s.phase !== 'race' && s.phase !== 'finished') { o.throttle = 0; o.brake = 0; o.steer = 0; s.setControls(this.slot, o); return; }
    this.lost = c.speed < 4 && s.time > 6 ? this.lost + dt : 0; if (this.lost > 3) { this.lost = 0; s.resetCar(c.id); }
    this.acc += dt; this.aimT -= dt; if (this.aimT <= 0) { this.aimT = 1 + g.next() * 2; this.aimTo = (g.next() * 2 - 1) * this.q.wander; } this.aim += (this.aimTo - this.aim) * dt * 1.5;
    if (this.acc > 1 / 12) {
      this.acc = 0;
      // the middle of the road, nudged towards the inside the way everybody does it
      // people steer for where the car will be: most of their own delay is taken into account, not all of it
      const lead = this.q.lag * 0.7, x = c.x, z = c.z, yaw = c.yaw, ti = c.ti, s0 = c.s, a = c.yaw + Math.atan2(c.v, Math.max(4, c.u));
      c.x += Math.sin(a) * c.speed * lead; c.z += Math.cos(a) * c.speed * lead; c.yaw += c.r * lead; c.s = (c.s + c.speed * lead) % L;
      // go round a slower car, on the side with more room
      let dodge = 0; for (const q of s.cars) if (q !== c && !q.retired) { const d = loopDelta(q.s, s0, L); if (d > -4 && d < 45 && Math.abs(q.d - c.d) < 2.6) dodge = (q.d > 0 ? q.d - 3.4 : q.d + 3.4) - this.aim; }
      const st = steerToward(v, tr, () => this.aim + dodge, s.weather.wetLine, this.q.look); c.x = x; c.z = z; c.yaw = yaw; c.ti = ti; c.s = s0;
      const k = tr.corners.find((q) => { const d = loopDelta(q.apex, c.s, L); return d > -10 && d < 420; });
      if (k && k.index !== this.corner) { this.corner = k.index; this.err = (g.next() * 1.35 - 1) * this.q.late; this.spd = 1 + (g.next() * 2 - 0.9) * this.q.misjudge; }
      // the braking point comes from the coloured line on the road, seen late and with the wrong speed in mind
      const see = tr.vRef[tr.idx(c.s + c.u * (0.12 + this.err))] * this.spd * 0.94 * Math.sqrt(v.maxLat(50, s.weather.wetLine) / v.maxLat(50, 0));
      this.hist.push(st, c.u - see, c.offTrack ? 1 : 0);
    }
    const n = Math.max(1, Math.round(this.q.lag * 12)) * 3;
    while (this.hist.length > n) {
      const [st, over, off] = this.hist.splice(0, 3);
      const e = st - this.ks.value; this.l = st > 0.14 && e > -0.05; this.r = st < -0.14 && e < 0.05;
      this.reach = -Math.sign(st) * Math.min(1, Math.abs(st)) * 333 / (this.quick || 1) * (1 + (this.rng.next() - 0.5) * this.q.misjudge * 2);
      this.b = over > (this.b ? -1 : 2.5); this.t = !this.b && over < 0.5 && !(off && c.u > 45);
    }
    if (this.quick) { // a hand gets there within a fifth of a second or so, never exactly
      const d = Math.max(-1600 * dt, Math.min(1600 * dt, (this.reach - this.hand) * dt * 14)); this.hand += d; this.wheel.move(d, 1280); o.steer = this.wheel.update(dt, c.u, this.quick);
    } else o.steer = this.ks.update(this.l, this.r, c.u, dt); o.throttle = this.t ? 1 : 0; o.brake = this.b && !this.q.nobrake ? 1 : 0; if (v.assists.autoGas) o.throttle = 0; if (v.assists.autoBrake) { o.brake = 0; o.throttle = v.assists.autoGas ? 0 : 1; }
    if (this.fight) { const far = tr.vRef[tr.idx(c.s + c.u * 1.3)]; o.boost = o.throttle > 0.5 || v.assists.autoGas ? far > c.u + 6 && c.battery > (o.boost ? 0.02 : 0.25) && c.speed > 20 : false; o.drs = c.drsAllowed; }
    s.setControls(this.slot, o);
  }
}
export function drive(circuitId: string, skill: string, assists: Assists, laps: number, seed: number, race: number, mouse = 0) {
  const track = trackOf(circuitId), solo = race < 0;
  const cfg = makeRaceConfig({ circuitId, laps: solo ? 999 : laps, difficulty: Math.max(0, race) as Difficulty, weather: 'dry', seed, cars: solo ? 1 : 20, grid: solo ? 1 : 12, mode: solo ? 'timetrial' : 'gp', ...(solo ? { tyreWear: 0 } : {}), players: [{ name: 'N', code: 'NOV', teamId: 'mirae', seat: 0, compound: 'M', assists: { ...assists } }] } as any);
  const s = new RaceSession(track, cfg), me = s.playerCar(0)!, c = me.st, bot = new Novice(0, SKILL[skill], seed, mouse), dt = 1 / 120;
  let k0 = 0, best = 99, offs = 0, offT = 0, out = 0, spins = 0, walls = 0, stop = 0, run = 0, hits = 0, lastWall = -9; const times: number[] = [];
  s.events.on('spinout', (e) => { if (e.car === c.id) spins++; }); s.events.on('wall', (e) => { if (e.car === c.id && e.force > 4 && s.time - lastWall > 1) { walls++; lastWall = s.time; } });
  s.events.on('lap', (e) => { if (e.car === c.id) times.push(e.time); }); s.events.on('collision', (e) => { if ((e.a === c.id || e.b === c.id) && e.force > 4) hits++; });
  s.beginStart();
  for (let i = 0; i < 120 * 60 * (race < 0 ? 14 : 5) && !c.finished && !(solo && times.length >= laps) && !c.retired; i++) {
    bot.step(s, dt); s.step(dt); if (s.phase !== 'race') continue; run += dt;
    if (s.time > 20 && !(k0++ % 60)) best = Math.min(best, s.posOf(c.id));
    if (c.offTrack) { offT += dt; if ((out += dt) > 0.28 && out - dt <= 0.28) offs++; } else out = 0;
    if (c.speed < 5 && s.time > 5) stop += dt;
  }
  const lapN = Math.max(0.2, solo ? times.length : c.dist / track.length);
  return { offs: offs / lapN, offP: (100 * offT) / run, spins: spins / lapN, walls: walls / lapN, stop: stop / lapN, lap: times.length ? times.reduce((a, b) => a + b) / times.length : NaN, ref: track.refLap, pos: s.standings.findIndex((q) => q.car === c.id) + 1, hits, dnf: c.retired ? 1 : 0, best, gap: (Math.max(...s.cars.map((q) => q.dist)) - c.dist) / track.length * track.refLap };
}
if (process.argv[1]?.endsWith('novice.ts')) {
  const a = process.argv.slice(2), opt = (k: string, d: string) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
  for (const q of opt('help', '').split(',').filter(Boolean)) { const [k, v] = q.split('='); (HELP as any)[k] = +v; }
  const seeds = +opt('seeds', '3'), laps = +opt('laps', '3'), race = +opt('race', '-1'), only = opt('p', '0,1').split(',').map(Number), set = Object.fromEntries(opt('set', '').split(',').filter(Boolean).map((q) => { const [k, v] = q.split('='); return [k, v === 'true' ? true : v === 'false' ? false : +v]; }));
  for (const cid of opt('c', 'beodeul,marea,hanbit,eisental,sarab').split(',')) for (const sk of opt('skill', 'first,some').split(',')) for (const p of only) {
    const R = Array.from({ length: seeds }, (_, i) => drive(cid, sk, { ...PRESET[p].a, ...set }, laps, i + 1, race, +opt('mouse', '0'))), m = (k: keyof (typeof R)[0]) => R.reduce((x, r) => x + (r[k] || 0), 0) / R.length;
    console.log(`${cid.padEnd(9)} ${sk.padEnd(5)} ${PRESET[p].name.padEnd(6)} | off ${m('offs').toFixed(1).padStart(4)}/lap ${m('offP').toFixed(0).padStart(3)}% | spin ${m('spins').toFixed(1)} wall ${m('walls').toFixed(1)} stop ${m('stop').toFixed(1).padStart(4)} s | lap ${m('lap').toFixed(1)} (ideal ${m('ref').toFixed(1)})${race >= 0 ? ` | place ${m('pos').toFixed(1)} (best ${m('best').toFixed(0)}) behind leader ${m('gap').toFixed(0)} s hits ${m('hits').toFixed(1)} dnf ${m('dnf').toFixed(1)}` : ''}`);
  }
}
