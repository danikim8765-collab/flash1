import type * as THREE from 'three';
import type { CarState, QualityTier, WeatherState } from '../../core/types';

/** The few things scenery reads from the world engine. Everything is optional so dev pages can pass a stand-in. */
export interface WorldLike {
  readonly terrainHeight?: (x: number, z: number) => number;
  /** the land and the verge beside the lap, whichever lies on top */
  readonly surfaceHeight?: (x: number, z: number) => number;
  /** WorldUniforms of the engine; read defensively (uWet, uNight, uTime) */
  readonly uniforms?: object;
  readonly sun?: THREE.DirectionalLight;
  /** what the race has done to the ground (engine/roadState.ts) */
  readonly road?: { readonly uRoad: { value: THREE.Texture }; readonly uRoadK: { value: THREE.Vector2 } };
}

/** A notable light emitter. Colour is linear 0..1, intensity ≈ relative candela (1 = shop sign, 10 = floodlight mast). */
export interface SceneryLight {
  x: number; y: number; z: number;
  color: [number, number, number];
  intensity: number;
  radius: number;
  kind: 'lamp' | 'flood' | 'sign' | 'screen' | 'lantern' | 'pit';
}

export interface Scenery {
  group: THREE.Group;
  /** emitters for wet-road reflections and light pools, sorted by track distance */
  readonly lights: SceneryLight[];
  readonly stats: { buildMs: number; triangles: number; meshes: number };
  /** cars: whoever drives by moves the grass */
  update(dt: number, time: number, weather: WeatherState, cam: THREE.Vector3, cars?: readonly CarState[]): void;
  /** start gantry: 0..5 double red lights */
  setLights(lit: number): void;
  /** marshal panels */
  setFlag(state: 'none' | 'yellow' | 'chequered'): void;
  /** split screen: shorter view distances, fewer trees and people. Cheap, may be switched at any time. */
  setDuel(on: boolean): void;
  dispose(): void;
}

/** what every quality tier is allowed to spend */
export interface TierSpec {
  tier: QualityTier;
  /** multiplies tree / prop counts */
  density: number;
  crowd: number;
  /** view distances (m) for the near-track detail layer, fences and full-geometry trees */
  detailFar: number;
  fenceFar: number;
  treeNear: number;
  /** verge grass */
  tuftFar: number;
  crowdFar: number;
  /** barrier step in metres */
  step: number;
  atlas: number; // pixel size of the sign atlas
  pbr: boolean;
  shadows: boolean;
}
export const TIERS: Record<QualityTier, TierSpec> = {
  low: { tier: 'low', density: 0.75, crowd: 0.42, detailFar: 380, fenceFar: 190, treeNear: 50, tuftFar: 42, crowdFar: 260, step: 8, atlas: 1024, pbr: false, shadows: false },
  medium: { tier: 'medium', density: 0.75, crowd: 0.65, detailFar: 620, fenceFar: 330, treeNear: 78, tuftFar: 70, crowdFar: 480, step: 5, atlas: 2048, pbr: true, shadows: true },
  high: { tier: 'high', density: 1, crowd: 1, detailFar: 850, fenceFar: 480, treeNear: 135, tuftFar: 85, crowdFar: 750, step: 4, atlas: 2048, pbr: true, shadows: true },
  ultra: { tier: 'ultra', density: 1.25, crowd: 1.25, detailFar: 1200, fenceFar: 700, treeNear: 240, tuftFar: 110, crowdFar: 1200, step: 4, atlas: 4096, pbr: true, shadows: true },
};
