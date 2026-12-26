import type { Engine, ViewSpec } from '../render/engine/engine';
/** placeholder until the car module lands */
export class Showroom {
  constructor(private engine: Engine) {}
  show(_team: string | null, _seat: 0 | 1) {}
  update(_dt: number): ViewSpec { throw new Error('not ready'); }
}
