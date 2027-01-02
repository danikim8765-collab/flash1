/**
 * What the race changes about the shared colours (palette.ts, looks.ts). The loading film reads those two as well and keeps its own look,
 * so whatever should look different on the circuit only belongs here.
 */
import type { ThemeId } from '../../track/circuits';
import { PALETTES, type Palette, type RGB } from './palette';

const luma = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
/** grass under daylight is an olive green, far less pure than one remembers it: the hue moves towards what cameras record, the brightness stays */
function meadow(c: RGB, k: number): RGB {
  const g = c[1], t: RGB = [c[0] + (Math.max(c[0], 0.80 * g) - c[0]) * k, g, c[2] + (Math.max(c[2], 0.37 * g) - c[2]) * k], q = luma(c) / luma(t);
  return [t[0] * q, t[1] * q, t[2] * q];
}
const GREEN: ThemeId[] = ['river', 'coast', 'airfield', 'forest', 'ardennes', 'paulista', 'satoyama'];
export function racePalette(theme: ThemeId): Palette {
  const p = PALETTES[theme]; return GREEN.includes(theme) ? { ...p, grassA: meadow(p.grassA, 0.9), grassB: meadow(p.grassB, 0.9) } : p;
}

/** which photographed clouds stand over a circuit: a few fair-weather ones unless it says otherwise */
export const SKY_OF: Partial<Record<ThemeId, 'sky-fair' | 'sky-broken'>> = { airfield: 'sky-broken', ardennes: 'sky-broken', paulista: 'sky-broken', city: 'sky-broken' };
