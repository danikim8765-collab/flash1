import type { ThemeId } from '../../track/circuits';
import type * as THREE from 'three';
import type { Edge } from './barriers';
import type { PlantKind, Stage } from './stage';
import type { TierSpec } from './types';

export interface PlantSet { texture: THREE.DataTexture; kinds: Record<string, PlantKind> }
export function foliageFor(_theme: ThemeId, _spec: TierSpec): PlantSet | null { return null; }
export async function dressTheme(_st: Stage, _e: Record<1 | -1, Edge>, _theme: ThemeId, _p: PlantSet | null, _b: () => Promise<void>) {}
