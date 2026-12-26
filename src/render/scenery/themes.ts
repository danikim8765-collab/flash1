import type { ThemeId } from '../../track/circuits';
import type { Edge } from './barriers';
import type { PlantSet } from './foliage';
import type { Stage } from './stage';
import { dressHanbit } from './hanbit';
export { foliageFor } from './foliage';
export type { PlantSet } from './foliage';

export async function dressTheme(st: Stage, e: Record<1 | -1, Edge>, theme: ThemeId, p: PlantSet, breathe: () => Promise<void>) {
  if (theme === 'city') await dressHanbit(st, e, p, breathe);
}
