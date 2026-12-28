import { clamp, lerp, wrapAngle } from '../core/math';
import type { CarState } from '../core/types';
import { Ground } from '../sim/ground';
import type { RaceSession } from '../sim/session';
import type { Track } from '../track/track';

/** numbers per car and frame, seconds per piece of tape, and how much tape there is (bytes). What is left out when it runs out: the pieces with the least to see */
const F = 13, PIECE = 30, TAPE = 42e6;
/** pictures kept of the ground during a race, and rows of one saved per capture */
const GROUNDS = 10, ROWS = 220;
export interface Highlight { t0: number; t1: number; car: number; label: string; cam: 'tv' | 'heli' | 'chase' | 'tcam'; score: number }

/** Records the race at 20 Hz (10 Hz for long ones) and plays pieces of it back into the same CarState objects. The clock of the tape is the race clock, also when a race was picked up again in the middle. */
export class Replay {
  /** samples per second */
  private hz = 20;
  private n: number; frames = 0; private acc = 0;
  /** the tape in pieces of `per` frames, each with the cars and the weather; null = never recorded or thrown away */
  private readonly tape: (Float32Array | null)[] = []; private readonly per: number; private readonly step: number; private held = 0;
  readonly highlights: Highlight[] = [];
  private liveWeather=new Float64Array(4);
  private saved: { drsOpen:boolean; dirt: number[]; pick: number[]; pit: string; x: number; z: number; yaw: number; u: number; ti: number }[] = [];
  private lastT = -9;
  /** the ground every so many seconds; a clip starts from the last one before it and the wheels add their marks again */
  private readonly grounds: (Uint8Array | null)[] = []; private readonly live: Uint8Array; private every = 45; private at = 0; private row = 0;
  constructor(private session: RaceSession, private track: Track) {
    this.n = session.cars.length;
    const est = session.config.laps * track.refLap * 1.45 + 60;
    if (est > 900) this.hz = 10;
    this.per = PIECE * this.hz; this.step = this.n * F + 4;
    // picked up in the middle: what came before is not on the tape
    this.frames = Math.max(0, Math.floor(session.time * this.hz)); this.first = this.frames;
    this.every = Math.max(45, est / GROUNDS); const m = session.ground.n; this.live = Ground.snap(m);
    this.slots = Math.min(GROUNDS, Math.ceil(est / this.every)); this.at = Math.min(this.slots, Math.ceil(this.frames / this.hz / this.every));
    this.watch();
  }
  private first = 0; private slots = 0;
  /** room for one more piece: whatever has the dullest pictures goes, never the last two minutes */
  private piece(k: number): Float32Array {
    const size = this.per * this.step;
    if ((this.held + 1) * size * 4 > TAPE) {
      const worth = new Float32Array(k); for (const h of this.highlights) for (let q = Math.max(0, Math.floor(h.t0 / PIECE)); q <= Math.min(k - 1, Math.floor(h.t1 / PIECE)); q++) worth[q] = Math.max(worth[q], h.score);
      let low = -1; for (let q = 0; q < k - 4; q++) if (this.tape[q] && (low < 0 || worth[q] < worth[low])) low = q;
      if (low >= 0) { this.tape[low] = null; this.held--; }
    }
    this.held++; return (this.tape[k] = new Float32Array(size));
  }
  /** are these seconds still there? */
  private kept(t0: number, t1: number) { for (let q = Math.floor(t0 / PIECE); q <= Math.floor(t1 / PIECE); q++) if (!this.tape[q]) return false; return t0 * this.hz >= this.first; }
  private add(car: number, a: number, b: number, label: string, score: number, cam: Highlight['cam'] = 'tv') {
    this.highlights.push({ t0: Math.max(0, a), t1: b, car, label, cam, score });
  }
  private watch() {
    const s = this.session, ev = s.events, name = (i: number) => s.cars[i].driver.nameKo;
    ev.on('lightsOut', () => { const p = s.cars.find((c) => c.player === 0) ?? s.cars[0]; this.add(p.id, 0, 9, '출발', 9, 'heli'); });
    ev.on('overtake', (e) => {
      const player = s.cars[e.car].player >= 0, t = s.time;
      const score = (player ? 6 : s.cars[e.passed].player >= 0 ? 3.4 : 2) + Math.max(0, 5 - e.pos) * 0.8 + (e.pos === 1 ? 2.5 : 0);
      this.add(e.car, t - 5.2, t + 2.6, `${name(e.car)} · ${e.pos}위로`, score);
    });
    ev.on('collision', (e) => { if (e.force > 7) this.add(e.a, s.time - 3.2, s.time + 2.8, `접촉 · ${name(e.a)} / ${name(e.b)}`, 3 + Math.min(3, e.force * 0.15)); });
    ev.on('wall', (e) => { if (e.force > 8) this.add(e.car, s.time - 3.2, s.time + 3.4, `접촉 · ${name(e.car)}`, 3 + Math.min(3, e.force * 0.15) + (s.cars[e.car].player >= 0 ? 1.5 : 0)); });
    ev.on('spinout', (e) => this.add(e.car, s.time - 3.5, s.time + 2.8, `스핀 · ${name(e.car)}`, 4));
    ev.on('finish', (e) => { if (e.pos === 1) this.add(e.car, s.time - 6, s.time + 2.2, `우승 · ${name(e.car)}`, 8); else if (s.cars[e.car].player >= 0) this.add(e.car, s.time - 5, s.time + 2, `완주 · ${name(e.car)}`, 7); });
  }
  capture(dt: number) {
    const s = this.session;
    if (s.phase !== 'race' && s.phase !== 'finished') return;
    this.acc += dt;
    while (this.acc >= 1 / this.hz) {
      this.acc -= 1 / this.hz;
      const q = Math.floor(this.frames / this.per), b = this.tape[q] ?? this.piece(q), o = (this.frames - q * this.per) * this.step;
      for (let i = 0; i < this.n; i++) {
        const c = s.cars[i], k = o + i * F;
        b[k] = c.x; b[k + 1] = c.z; b[k + 2] = c.yaw; b[k + 3] = c.steerAngle; b[k + 4] = c.u; b[k + 5] = c.rpm;
        b[k + 6] = c.throttle - c.brake; b[k + 7] = Math.max(c.slip[0], c.slip[1]); b[k + 8] = Math.max(c.slip[2], c.slip[3]);
        b[k + 9] = c.pitch; b[k + 10] = c.roll; b[k + 11] = c.gear + (c.lock[0] > 0.3 ? 16 : 0) + (c.drsOpen ? 32 : 0) + (c.pit.phase === 'box' ? 64 : 0) + (c.spin > 0.3 ? 128 : 0) + (c.lock[1] > 0.3 ? 256 : 0) + (this.track.onDeck(c.ti) ? 512 : 0); b[k + 12] = c.v;
      }
      this.recordWeather(b,o+this.n*F);
      this.frames++;
      const g = s.ground; if (this.at < this.slots && this.frames / this.hz >= this.at * this.every) { g.save((this.grounds[this.at] ??= Ground.snap(g.n)), this.row, ROWS); this.row += ROWS; if (this.row >= g.n) { this.row = 0; this.at++; } }
    }
  }
  get duration() { return this.frames / this.hz; }

  /** best moments in race order without overlaps */
  pick(max = 6): Highlight[] {
    const out: Highlight[] = [];
    for (const h of [...this.highlights].sort((a, b) => b.score - a.score)) {
      if (out.length >= max) break;
      if (h.t1 > this.duration) h.t1 = this.duration - 0.1;
      if (h.t1 - h.t0 < 2 || !this.kept(h.t0, h.t1 + 0.2)) continue;
      if (out.some((q) => h.t0 < q.t1 + 1 && h.t1 > q.t0 - 1)) continue;
      out.push(h);
    }
    return out.sort((a, b) => a.t0 - b.t0);
  }

  private recordWeather(dst:Float32Array|Float64Array,i:number) {
    const w=this.session.weather;
    dst[i]=w.rain; dst[i+1]=w.cloud; dst[i+2]=w.wet; dst[i+3]=w.wetLine;
  }
  private restoreWeather(src:Float32Array|Float64Array,i:number) {
    const {weather:w,ground,env}=this.session;
    w.rain=ground.rain=src[i]; w.cloud=src[i+1];
    w.wet=env.wet=ground.wet=src[i+2]; w.wetLine=env.wetLine=ground.wetLine=src[i+3];
  }
  /** write the state at time t into session.cars */
  apply(t: number, dt: number) {
    const s = this.session, n = this.n;
    if (this.frames<2) return;
    const f = clamp(t * this.hz, 0, this.frames - 1.001), i0 = Math.floor(f), u = f - i0;
    const qa = Math.floor(i0 / this.per), qb = Math.floor((i0 + 1) / this.per), b = this.tape[qa], e = this.tape[qb], oa = (i0 - qa * this.per) * this.step, ob = (i0 + 1 - qb * this.per) * this.step; if (!b || !e) return;
    // a cut to another moment: the cars are somewhere else entirely, so look their track position up from scratch
    const cut = Math.abs(t - this.lastT) > 0.4; this.lastT = t;
    this.restoreWeather(b,oa+n*F);
    const floor = cut && this.at > 0 ? this.grounds[clamp(Math.floor((t - 1) / this.every), 0, this.at - 1)] : null; if (floor) s.ground.load(floor); else s.ground.relax(dt);
    for (let i = 0; i < n; i++) {
      const c = s.cars[i], a = oa + i * F, d = ob + i * F, v = s.vehicles[i];
      const jump = Math.hypot(e[d] - b[a], e[d + 1] - b[a + 1]) > 12;
      const w = jump ? 0 : u;
      // cubic along the direction of travel keeps fast corners round
      c.yaw = wrapAngle(b[a + 2] + wrapAngle(e[d + 2] - b[a + 2]) * w);
      c.x = lerp(b[a], e[d], w); c.z = lerp(b[a + 1], e[d + 1], w);
      if (!jump) {
        const h = 1 / this.hz, u0 = b[a + 4], bulge = (wrapAngle(e[d + 2] - b[a + 2]) * u0 * h * w * (1 - w)) / 2;
        c.x -= Math.cos(c.yaw) * bulge; c.z += Math.sin(c.yaw) * bulge;
      }
      c.steerAngle = lerp(b[a + 3], e[d + 3], w); c.u = lerp(b[a + 4], e[d + 4], w); c.speed = Math.abs(c.u); c.v = lerp(b[a + 12], e[d + 12], w);
      c.r = (wrapAngle(e[d + 2] - b[a + 2]) * this.hz) || 0; c.ay = c.u * c.r; c.ax = (e[d + 4] - b[a + 4]) * this.hz;
      c.rpm = lerp(b[a + 5], e[d + 5], w);
      const pedal = b[a + 6]; c.throttle = Math.max(0, pedal); c.brake = Math.max(0, -pedal);
      c.slip[0] = c.slip[1] = b[a + 7]; c.slip[2] = c.slip[3] = b[a + 8]; c.pitch = lerp(b[a + 9], e[d + 9], w); c.roll = lerp(b[a + 10], e[d + 10], w);
      const flags = b[a + 11], gear = flags & 15;
      if (gear !== c.gear) { c.shiftDir = gear > c.gear ? 1 : -1; c.shiftT = 0; c.gear = gear; } else c.shiftT += dt;
      c.lock[0] = flags & 16 ? 0.8 : 0; c.lock[1] = flags & 256 ? 0.8 : 0; c.drsOpen = !!(flags & 32); c.pit.phase = flags & 64 ? 'box' : 'none';
      c.boosting = false; c.spin = flags & 128 ? 0.7 : 0; if (cut) { c.dirt.fill(0); c.pick.fill(0); }
      for (let q = 0; q < 4; q++) c.wheelAngle[q] += c.lock[q<2?0:1] ? 0 : (c.u / 0.36) * dt;
      if (cut || jump) c.ti = flags & 512 ? this.track.deck!.i0 : -1; // up on the bridge or on the road below it: the place on the map alone does not tell
      v.locate(this.track); if (!cut && !jump) { v.feel(dt, s.env); v.replay(dt, this.track); }
    }
    // bodywork follows the same clock; frame k was taken one interval after k / hz
    s.damage.play(t + 1 / this.hz);
  }
  /** remember what apply() overwrites that the results screen still needs */
  begin() { this.recordWeather(this.liveWeather,0); this.lastT = -9; this.session.ground.save(this.live); this.saved = this.session.cars.map((c) => ({ drsOpen:c.drsOpen,dirt: [...c.dirt], pick: [...c.pick], pit: c.pit.phase, x: c.x, z: c.z, yaw: c.yaw, u: c.u, ti: this.track.deck ? c.ti : -1 })); }
  end() {
    this.lastT = -9; this.restoreWeather(this.liveWeather,0); this.session.ground.load(this.live);
    this.session.cars.forEach((c, i) => {
      const q = this.saved[i]; if (!q) return;
      c.drsOpen=q.drsOpen; c.pit.phase = q.pit as typeof c.pit.phase; c.x = q.x; c.z = q.z; c.yaw = q.yaw; c.u = q.u; c.v = 0; c.r = 0; c.spin = 0; c.ti = q.ti; for (let k = 0; k < 4; k++) { c.dirt[k] = q.dirt[k]; c.pick[k] = q.pick[k]; }
      this.session.vehicles[i].locate(this.track);
    });
    this.session.damage.seek(this.session.time);
  }
}
