import * as THREE from 'three';
import type { CarState, Compound, QualityTier } from '../../core/types';
export class PitCrew {
  constructor(private parent: THREE.Group, tier: QualityTier) { void tier; }
  lift(_c: CarState) { return 0; }
  wheelOut(_c: CarState, _w: number) { return 0; }
  update(_dt: number, _cars: CarState[], _m: Float32Array) {}
  prepare(_cam: THREE.Vector3, _f: THREE.Frustum, _wheels: unknown, _rgb: Record<Compound, [number, number, number]>) {}
  get stats() { return { tris: 0, calls: 0 }; }
  dispose() { void this.parent; }
}
