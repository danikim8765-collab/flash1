import type { ThemeId } from '../../track/circuits';
import type { Edge } from './barriers';
import type { PlantSet } from './foliage';
import type { Stage } from './stage';
import { dressEisental } from './eisental';
import { dressHanbit } from './hanbit';
import { dressMarea } from './marea';
import { dressRiver } from './river';
import { dressSarab } from './sarab';
import { dressSilverstone } from './silverstone';
import { dressLagos } from './lagos';
import { dressSuzune } from './suzune';
import { dressValfagne } from './valfagne';
export { foliageFor } from './foliage';
export type { PlantSet } from './foliage';

export async function dressTheme(st: Stage, e: Record<1 | -1, Edge>, theme: ThemeId, p: PlantSet, breathe: () => Promise<void>) {
  await { river: dressRiver, city: dressHanbit, coast: dressMarea, airfield: dressSilverstone, forest: dressEisental, desert: dressSarab, ardennes: dressValfagne, paulista: dressLagos, satoyama: dressSuzune }[theme](st, e, p, breathe);
}
