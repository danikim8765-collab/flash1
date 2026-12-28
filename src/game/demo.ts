/** The instructor shows a lesson: his run on the real road, filmed the way television would, slow where it matters, over and over until somebody takes the wheel. */
import type { PerspectiveCamera } from 'three';
import { damp } from '../core/math';
import type { CarState, CameraMode, Settings } from '../core/types';
import type { CarFleet } from '../render/car/index';
import type { Shot } from '../render/shot';
import type { LessonRun } from '../sim/school';
import { CameraRig, OrbitView } from './cameras';

/** from this many metres on: where the camera stands and where it drifts to; without a shot one looks out of the cockpit. The lettering has the left half */
interface Cut { from: number; a: Partial<Shot> | null; b?: Partial<Shot> }
const CHASE: Cut = { from: -999, a: { az: 2.9, el: 0.17, r: 9.4, fov: 50, x: 0.3, y: -0.02 }, b: { az: 2.72, el: 0.12, r: 8, fov: 48, x: 0.32, y: 0 } };
const WHEEL = (from: number): Cut => ({ from, a: { az: 0.86, el: 0.08, r: 6.6, fov: 42, tz: 0.6, x: 0.32, y: 0.1 }, b: { az: 1.3, el: 0.1, r: 6.6, fov: 40, tz: 0.6, x: 0.32, y: 0.1 } });
const HELI = (from: number, r = 17): Cut => ({ from, a: { az: 2.9, el: 0.62, r, fov: 46, x: 0.24, y: 0 }, b: { az: 2.66, el: 0.5, r: r * 0.86, fov: 46, x: 0.28, y: 0 } });
const TAIL = (from: number): Cut => ({ from, a: { az: 2.42, el: 0.07, r: 6.2, fov: 46, x: 0.32, y: 0.04 }, b: { az: 2.05, el: 0.09, r: 8.4, fov: 42, x: 0.32, y: 0.04 } });
function cutsFor(run: LessonRun): Cut[] {
  const { w, brakeP, gasP } = run;
  switch (run.lesson.id) {
    case 'line': return [{ ...HELI(-999, 20) }, HELI(w.in - 24, 15), TAIL(w.out + 12)];
    case 'exit': return [CHASE, HELI(w.in - 20, 15), WHEEL(gasP - 14), TAIL(gasP + 70)];
    case 'up': return [{ from: -999, a: null }, { from: 118, a: { az: 1.9, el: 0.08, r: 6.6, fov: 44, x: 0.32, y: 0.02 }, b: { az: 1.2, el: 0.1, r: 7.4, fov: 42, x: 0.32, y: 0.02 } }, { ...CHASE, from: 330 }];
    case 'pass': return [{ from: -999, a: { az: 2.96, el: 0.16, r: 10, fov: 48, x: 0.36, y: -0.04 }, b: { az: 2.86, el: 0.13, r: 9, fov: 46, x: 0.38, y: 0 } }, { from: 150, a: { az: 2.6, el: 0.2, r: 13, fov: 44, x: 0.32, y: 0.08 }, b: { az: 2.34, el: 0.18, r: 14, fov: 44, x: 0.22, y: 0.1 } }, { from: 470, a: { az: 0.5, el: 0.24, r: 14, fov: 40, x: 0.26, y: 0.16 }, b: { az: 0.7, el: 0.2, r: 13.5, fov: 40, x: 0.2, y: 0.14 } }, HELI(brakeP + 40)];
    default: return [CHASE, WHEEL(brakeP - 46), HELI(w.in - 14), TAIL(w.out + 4)];
  }
}

export class DemoFilm {
  private cuts: Cut[]; private k = -1; private orbit: OrbitView; private rig: CameraRig; private slow = 0;
  /** seconds since the run was over */
  over = -1; cam: PerspectiveCamera; mode: CameraMode = 'tv';
  constructor(readonly run: LessonRun, settings: () => Settings) {
    this.cuts = cutsFor(run); this.orbit = new OrbitView(run.s.track); this.rig = new CameraRig(run.s.track, settings); this.rig.mode = 'cockpit'; this.cam = this.orbit.cam;
  }
  again() { this.k = -1; this.over = -1; this.slow = 0; this.run.demo(); }
  /** how fast the world runs: the moment the lesson is about gets time to be seen */
  rate(dt: number) { this.slow = damp(this.slow, this.run.act.peak, 11, dt); return 1 - 0.78 * this.slow; }
  update(c: CarState, dt: number, real: number, fleet: CarFleet) {
    if (this.over >= 0) this.over += real; const p = this.run.p; let i = 0; while (i < this.cuts.length - 1 && p >= this.cuts[i + 1].from) i++;
    if (i !== this.k) {
      this.k = i; const q = this.cuts[i]; this.mode = q.a ? 'tv' : 'cockpit'; if (q.a) { this.orbit.cut(q.a, c); if (q.b) this.orbit.to(q.b, 0.8); } else this.rig.reset();
    }
    if (this.mode === 'tv') { this.orbit.update(c, Math.max(dt, real * 0.4)); this.cam = this.orbit.cam; } else { this.rig.update(c, dt, fleet, false); this.cam = this.rig.cam; }
  }
}
