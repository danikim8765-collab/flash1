import { Rng, clamp } from '../../core/math';
import type { RaceSession } from '../session';
import type { Vehicle } from '../vehicle';
import { pedalToward, steerToward } from '../follow';

/** What the session needs from a computer driver. */
export interface AiDriver {
  /** seconds between lights-out and throttle, and traction multiplier of the launch */
  launch(): { reaction: number; grip: number };
  /** called every fixed step; must write veh.ctl. dt ≈ 1/120 */
  update(dt: number): void;
  /** tyre choice when a stop happens */
  onPitStop?(): void;
}

/** Baseline: follows the racing line. Replaced by the race-craft brain. */
class LineDriver implements AiDriver {
  private rng: Rng;
  constructor(private session: RaceSession, private veh: Vehicle) { this.rng = new Rng(session.config.seed * 31 + veh.st.id); }
  launch() { return { reaction: this.rng.range(0.2, 0.45), grip: this.rng.range(0.92, 1.02) }; }
  update() {
    const { track, weather } = this.session, v = this.veh, c = v.st;
    const pace = 0.88 + 0.08 * c.driver.traits.pace;
    let want = track.vRef[track.idx(c.s + c.u * 0.06)] * Math.sqrt(v.maxLat(50, weather.wetLine) / v.maxLat(50, 0)) * pace;
    v.ctl.steer = steerToward(v, track, (i) => track.line[i], weather.wetLine);
    const p = pedalToward(v, want);
    v.ctl.throttle = clamp(p, 0, 1); v.ctl.brake = clamp(-p, 0, 1); v.ctl.boost = false; v.ctl.drs = c.drsAllowed;
  }
}

export function createAiDriver(session: RaceSession, veh: Vehicle): AiDriver {
  return new LineDriver(session, veh);
}
