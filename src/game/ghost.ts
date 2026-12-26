import { lerp, wrapAngle } from '../core/math';
import type { CarState } from '../core/types';
import type { GhostTrace } from './store';

const HZ = 12;
/** Records the running lap and replays the best one in time trial. */
export class GhostRecorder {
  private cur: number[] = []; private acc = 0;
  best: GhostTrace | null = null;
  pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, dist: 0 };
  startLap() { this.cur = []; this.acc = 1; }
  capture(c: CarState, dt: number) {
    this.acc += dt;
    if (this.acc >= 1 / HZ) { this.acc = this.acc > 0.5 ? 0 : this.acc - 1 / HZ; this.cur.push(Math.round(c.x * 20), Math.round(c.z * 20), Math.round(c.yaw * 1000)); }
  }
  take(): GhostTrace { return { hz: HZ, q: this.cur.slice() }; }
  /** ghost pose at lap time t; null when the lap is over */
  at(t: number): typeof this.pose | null {
    const g = this.best; if (!g) return null;
    const f = t * g.hz, i = Math.floor(f), u = f - i, q = g.q;
    if (i < 0 || (i + 1) * 3 + 2 >= q.length) return null;
    const p = this.pose, a = i * 3, b = a + 3;
    p.x = lerp(q[a], q[b], u) / 20; p.z = lerp(q[a + 1], q[b + 1], u) / 20;
    p.yaw = q[a + 2] / 1000 + wrapAngle((q[b + 2] - q[a + 2]) / 1000) * u;
    p.dist += Math.hypot(q[b] - q[a], q[b + 1] - q[a + 1]) / 20 * g.hz / 60;
    return p;
  }
}
