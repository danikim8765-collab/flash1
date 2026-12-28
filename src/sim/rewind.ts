/** Free practice: go back to just before the last corner and try it again, as often as you like. */
import { clamp, mod } from '../core/math';
import type { RaceSession, Tutor } from './session';
import { pedalToward, steerToward } from './follow';
import type { Vehicle } from './vehicle';

const HZ = 8, KEEP = HZ * 90, W = 19;
/** the car drives itself for this long after a rewind, so that nobody is handed 300 km/h blind */
const HOLD = 1.3;

export class Rewind implements Tutor {
  private readonly q = new Float32Array(KEEP * W); private n = 0; private acc = 0; private hold = 0; private u = 0; private again = 0; private mark = 0; private readonly v: Vehicle;
  /** rewinds so far */
  count = 0;
  constructor(private readonly s: RaceSession) { this.v = s.playerCar(0)!; s.tutor = this; }
  /** seconds until the driver has the car back */
  get wait() { return this.hold; }
  drives(v: Vehicle) { return v === this.v && this.hold > 0; }
  drive(v: Vehicle, _dt: number) {
    if (this.s.track.inner) { const d = this.u - v.st.u; v.ctl.steer = 0; v.ctl.throttle = clamp(d * 0.3 + 0.12, 0, 1); v.ctl.brake = clamp(-d * 0.1, 0, 1); v.ctl.boost = v.ctl.drs = false; return; }
    const t = this.s.track, ped = pedalToward(v, this.u, true);
    v.ctl.steer = steerToward(v, t, (i) => t.line[i], this.s.weather.wetLine); v.ctl.throttle = clamp(ped, 0, 1); v.ctl.brake = clamp(-ped, 0, 1); v.ctl.boost = v.ctl.drs = false;
    if (!v.assists.autoGear) v.ctl.shift = Math.sign(v.autoGearFor(v.st.u) - v.st.gear);
  }
  after(dt: number) {
    if (this.hold > 0) { this.hold -= dt; return; }
    this.again += dt; this.acc += dt; if (this.acc < 1 / HZ) return; this.acc = 0;
    const c = this.v.st, o = (this.n % KEEP) * W, q = this.q;
    q[o] = c.dist; q[o + 1] = c.s; q[o + 2] = c.u; q[o + 3] = c.battery; q[o + 4] = c.lap; q[o + 5] = c.wear[0]; q[o + 6] = c.wear[1]; q[o + 7] = c.wear[2]; q[o + 8] = c.wear[3]; q[o + 9] = c.offTrack || Math.abs(c.relYaw) > 0.35 ? 1 : 0; q[o + 10] = c.wingDamage; q[o + 11] = this.s.time; for (let i = 0; i < 4; i++) q[o + 12 + i] = c.flat[i];
    q[o + 16] = c.x; q[o + 17] = c.z; q[o + 18] = c.yaw; if (this.s.track.inner) q[o + 9] = Math.abs(c.v) > 1.2 || Math.abs(c.r) > 0.25 || c.hitT < 0.6 ? 1 : 0;
    this.n++;
  }
  /** back to a point about four seconds before the corner just driven; pressed again at once, one corner further */
  back(): boolean {
    const s = this.s, t = s.track, L = t.length, c = this.v.st, have = Math.min(this.n, KEEP);
    if (s.phase !== 'race' || have < 2) return false;
    if (t.inner) return this.backInYard(have);
    // which corner: the last one whose braking had begun, or the one before that when the driver asks twice
    const from = this.again < 4 && this.count ? this.mark - 5 : c.dist; let best = -Infinity;
    for (const k of t.corners) {
      const v = t.vRef[t.idx(k.apex)]; if (v > 74) continue; // flat out: nothing to practise
      const back = mod(from - (k.s0 - 40), L), goal = from - back - 150 - 1.4 * t.vRef[t.idx(k.s0 - 220)]; if (goal > best) best = goal;
    }
    // the latest clean moment at or before that point with a couple of easy seconds ahead: nobody wants the car back in the middle of the corner before
    const calm = (at: number, u: number) => { for (let x = 0; x < u * (HOLD + 0.8); x += 8) if (t.vRef[t.idx(at + x)] < u * 0.96) return false; return true; };
    let pick = -1, spare = -1;
    for (let i = 1; i <= have; i++) {
      const o = ((this.n - i) % KEEP) * W; if (this.q[o + 9]) continue;
      if (this.q[o] > best) { spare = i; continue; }
      if (calm(this.q[o + 1], this.q[o + 2])) { pick = i; break; } if (spare < 0 || this.q[o] > best - 900) spare = i;
    }
    if (pick < 0) pick = spare;
    if (pick < 0) return false;
    const q = this.q, o = ((this.n - pick) % KEEP) * W, u = Math.max(18, q[o + 2]), lap = q[o + 4], wear = [q[o + 5], q[o + 6], q[o + 7], q[o + 8]], flat = [q[o + 12], q[o + 13], q[o + 14], q[o + 15]], bat = q[o + 3], wing = q[o + 10], at = q[o + 1], dist = q[o];
    s.setCar(c.id, at, clamp(t.line[t.idx(at)], -6, 6), u, dist); s.damage.rewind(q[o + 11], s.time); c.lap = lap; c.battery = Math.max(bat, 0.3); c.wingDamage = wing; for (let i = 0; i < 4; i++) { c.wear[i] = wear[i]; c.flat[i] = flat[i]; c.dirt[i] = c.pick[i] = 0; }
    return this.done(pick, dist, u);
  }
  /** no corners here: about four seconds, to the last moment the car ran straight with room ahead */
  private backInYard(have: number): boolean {
    const s = this.s, t = s.track, c = this.v.st, q = this.q; let pick = Math.min(have, HZ * 4);
    for (let i = pick; i <= have; i++) { const o = ((this.n - i) % KEEP) * W; if (!q[o + 9] && t.room(q[o + 16], q[o + 17], Math.sin(q[o + 18]), Math.cos(q[o + 18])) > 30 + q[o + 2] * 2.4) { pick = i; break; } }
    const o = ((this.n - pick) % KEEP) * W, u = q[o + 2] < 3 ? 0 : q[o + 2], wear = [0, 1, 2, 3].map((i) => q[o + 5 + i]), flat = [0, 1, 2, 3].map((i) => q[o + 12 + i]), bat = q[o + 3], dist = q[o], x = q[o + 16], z = q[o + 17], yaw = q[o + 18];
    s.setCar(c.id, 0, 0, u, dist); this.v.pose(t, x, z, yaw, u); s.damage.rewind(q[o + 11], s.time); c.battery = Math.max(bat, 0.3); for (let i = 0; i < 4; i++) { c.wear[i] = wear[i]; c.flat[i] = flat[i]; c.dirt[i] = c.pick[i] = 0; }
    return this.done(pick, dist, u);
  }
  private done(pick: number, dist: number, u: number): boolean {
    this.n -= pick; if (this.n < 0) this.n = 0; this.mark = dist; this.u = u; this.hold = HOLD; this.again = 0; this.acc = 0; this.count++;
    this.s.laps[this.v.st.id].valid = false;
    return true;
  }
}
