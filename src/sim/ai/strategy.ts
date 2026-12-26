import type { Rng } from '../../core/math';
import type { RaceSession } from '../session';
import type { Vehicle } from '../vehicle';
export class PitWall {
  constructor(private session: RaceSession, private veh: Vehicle, private rng: Rng) {}
  think() {}
  onStop() {}
}
