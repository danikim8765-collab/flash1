import { clamp, lerp, wrapAngle } from '../core/math';
import type { CarState } from '../core/types';
import type { RaceSession } from '../sim/session';
import type { Track } from '../track/track';

const F = 13, MAX_SECONDS = 3300;
export interface Highlight { t0: number; t1: number; car: number; label: string; cam: 'tv' | 'heli' | 'chase' | 'tcam'; score: number }

/** Records the whole race at 20 Hz (10 Hz for long races, to stay under 40 MB) and plays pieces of it back into the same CarState objects. */
export class Replay {
  /** samples per second */
  private hz = 20;
  private n: number; private buf: Float32Array; frames = 0; private acc = 0;
  readonly highlights: Highlight[] = [];
  private saved: { pit: string; x: number; z: number; yaw: number; u: number }[] = [];
  private lastT = -9;
  constructor(private session: RaceSession, private track: Track) {
    this.n = session.cars.length;
    const est = Math.min(MAX_SECONDS, session.config.laps * track.refLap * 1.45 + 60);
    if (est > 900) this.hz = 10;
    this.buf = new Float32Array(Math.ceil(est * this.hz) * this.n * F);
    this.watch();
  }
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
      const o = this.frames * this.n * F;
      if (o + this.n * F > this.buf.length) return;
      const b = this.buf;
      for (let i = 0; i < this.n; i++) {
        const c = s.cars[i], k = o + i * F;
        b[k] = c.x; b[k + 1] = c.z; b[k + 2] = c.yaw; b[k + 3] = c.steerAngle; b[k + 4] = c.u; b[k + 5] = c.rpm;
        b[k + 6] = c.throttle - c.brake; b[k + 7] = Math.max(c.slip[0], c.slip[1]); b[k + 8] = Math.max(c.slip[2], c.slip[3]);
        b[k + 9] = c.pitch; b[k + 10] = c.roll; b[k + 11] = c.gear + (c.lock[0] > 0.3 ? 16 : 0) + (c.drsOpen ? 32 : 0) + (c.pit.phase === 'box' ? 64 : 0); b[k + 12] = c.v;
      }
      this.frames++;
    }
  }
  get duration() { return this.frames / this.hz; }

  /** best moments in race order without overlaps */
  pick(max = 6): Highlight[] {
    const out: Highlight[] = [];
    for (const h of [...this.highlights].sort((a, b) => b.score - a.score)) {
      if (out.length >= max) break;
      if (h.t1 > this.duration) h.t1 = this.duration - 0.1;
      if (h.t1 - h.t0 < 2) continue;
      if (out.some((q) => h.t0 < q.t1 + 1 && h.t1 > q.t0 - 1)) continue;
      out.push(h);
    }
    return out.sort((a, b) => a.t0 - b.t0);
  }

  /** write the state at time t into session.cars */
  apply(t: number, dt: number) {
    const s = this.session, b = this.buf, n = this.n;
    const f = clamp(t * this.hz, 0, this.frames - 1.001), i0 = Math.floor(f), u = f - i0;
    // a cut to another moment: the cars are somewhere else entirely, so look their track position up from scratch
    const cut = Math.abs(t - this.lastT) > 0.4; this.lastT = t;
    for (let i = 0; i < n; i++) {
      const c = s.cars[i], a = (i0 * n + i) * F, d = a + n * F, v = s.vehicles[i];
      const jump = Math.hypot(b[d] - b[a], b[d + 1] - b[a + 1]) > 12;
      const w = jump ? 0 : u;
      // cubic along the direction of travel keeps fast corners round
      c.yaw = wrapAngle(b[a + 2] + wrapAngle(b[d + 2] - b[a + 2]) * w);
      c.x = lerp(b[a], b[d], w); c.z = lerp(b[a + 1], b[d + 1], w);
      if (!jump) {
        const h = 1 / this.hz, u0 = b[a + 4], bulge = (wrapAngle(b[d + 2] - b[a + 2]) * u0 * h * w * (1 - w)) / 2;
        c.x -= Math.cos(c.yaw) * bulge; c.z += Math.sin(c.yaw) * bulge;
      }
      c.steerAngle = lerp(b[a + 3], b[d + 3], w); c.u = lerp(b[a + 4], b[d + 4], w); c.speed = Math.abs(c.u); c.v = lerp(b[a + 12], b[d + 12], w);
      c.r = (wrapAngle(b[d + 2] - b[a + 2]) * this.hz) || 0; c.ay = c.u * c.r; c.ax = (b[d + 4] - b[a + 4]) * this.hz;
      c.rpm = lerp(b[a + 5], b[d + 5], w);
      const pedal = b[a + 6]; c.throttle = Math.max(0, pedal); c.brake = Math.max(0, -pedal);
      c.slip[0] = c.slip[1] = b[a + 7]; c.slip[2] = c.slip[3] = b[a + 8]; c.pitch = lerp(b[a + 9], b[d + 9], w); c.roll = lerp(b[a + 10], b[d + 10], w);
      const flags = b[a + 11], gear = flags & 15;
      if (gear !== c.gear) { c.shiftDir = gear > c.gear ? 1 : -1; c.shiftT = 0; c.gear = gear; } else c.shiftT += dt;
      c.lock[0] = flags & 16 ? 0.8 : 0; c.drsOpen = !!(flags & 32); c.pit.phase = flags & 64 ? 'box' : 'none';
      c.boosting = false; c.spin = 0;
      for (let q = 0; q < 4; q++) c.wheelAngle[q] += c.lock[0] && q < 2 ? 0 : (c.u / 0.36) * dt;
      if (cut || jump) c.ti = -1;
      v.locate(this.track);
    }
    // bodywork follows the same clock; frame k was taken one interval after k / hz
    s.damage.play(t + 1 / this.hz);
  }
  /** remember what apply() overwrites that the results screen still needs */
  begin() { this.lastT = -9; this.saved = this.session.cars.map((c) => ({ pit: c.pit.phase, x: c.x, z: c.z, yaw: c.yaw, u: c.u })); }
  end() {
    this.lastT = -9;
    this.session.cars.forEach((c, i) => {
      const q = this.saved[i]; if (!q) return;
      c.pit.phase = q.pit as typeof c.pit.phase; c.x = q.x; c.z = q.z; c.yaw = q.yaw; c.u = q.u; c.v = 0; c.r = 0; c.ti = -1;
      this.session.vehicles[i].locate(this.track);
    });
    this.session.damage.seek(this.session.time);
  }
}
