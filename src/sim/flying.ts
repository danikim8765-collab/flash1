/**
 * Where a lap against the clock is begun from: on the move, on the last straight before the line, as fast as a lap comes through there.
 * Read off the road itself, so a new circuit needs nothing: from the place that is chosen a car that nobody steers rolls over the line on asphalt.
 */
import { mod } from '../core/math';
import type { Track } from '../track/track';

/** metres before the line: as far back as this if the road allows; past the line it still has to be good for `past`. `edge` = from the car's centre to the end of the asphalt. `calm` = seconds with free hands there have to be at least */
const RUN = { far: 330, past: 40, edge: 1.6, step: 5, calm: 2.5, search: 2000 };
export interface FlyingStart { s: number; d: number; yaw: number; speed: number; /** metres it rolls straight on before it leaves the road */ free: number }

/** `grip`: what the tyres hold on this road, 1 = dry. `line`: where the line is, for trying out places that have none */
export function flyingStart(t: Track, grip = 1, line = 0): FlyingStart {
  const v = new Float32Array(t.n); t.speedProfile(t.line, grip, v);
  const from = (back: number, enough: number): FlyingStart => {
    const s = mod(line - back, t.length), i = t.idx(s), d = t.line[i], a = t.at(s, d), x = a.x, z = a.z, q = t.idx(s + 12), b = t.at(q * t.ds, t.line[q]), yaw = Math.atan2(b.x - x, b.z - z);
    let free = 0, k = i;
    for (let m = RUN.step; m <= enough; m += RUN.step) {
      const p = t.project(x + Math.sin(yaw) * m, z + Math.cos(yaw) * m, k); k = p.i;
      if (Math.abs(p.d) > t.hw[k] - RUN.edge) break; free = m;
    }
    return { s, d, yaw, speed: v[i], free };
  };
  for (let back = RUN.far; back >= 20; back -= RUN.step) { const f = from(back, RUN.far + RUN.past); if (f.free >= back + RUN.past && f.free / f.speed >= RUN.calm) return f; }
  // the line lies in a bend, or right after one: the nearest piece of road before it that leaves time to take the wheel
  let best = from(20, RUN.far);
  for (let back = 25; back < Math.min(RUN.search, t.length); back += RUN.step) {
    const f = from(back, RUN.far); if (f.free / f.speed > best.free / best.speed) best = f; if (best.free / best.speed >= RUN.calm) break;
  }
  return best;
}
