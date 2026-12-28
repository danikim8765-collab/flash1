import type { Compound } from '../data/teams';
import { clamp01, smoothstep } from '../core/math';

export interface TyreSpec { base: number; wear: number; warm: number }
/** base grip relative to a fresh medium, wear per unit of work, warm-up speed */
export const TYRES: Record<Compound, TyreSpec> = {
  S: { base: 1.035, wear: 1.55, warm: 1.35 },
  M: { base: 1.0, wear: 1.0, warm: 1.0 },
  H: { base: 0.976, wear: 0.62, warm: 0.75 },
  I: { base: 0.9, wear: 0.9, warm: 1.1 },
  W: { base: 0.85, wear: 0.8, warm: 1.0 },
};

/** Friction factor of a compound on a track with wetness 0..1. */
export function compoundGrip(c: Compound, wet: number): number {
  wet = clamp01(wet);
  if (c === 'I') return 0.9 - 0.01 * wet - 0.21 * smoothstep(0.35, 1, wet);
  if (c === 'W') return 0.85 - 0.08 * wet;
  const w = Math.pow(wet, 1.3);
  return TYRES[c].base * (1 - (0.5 * (1 - Math.exp(-w * 3.2))) / 0.9592);
}
/** with the slicks closer together (gap < 1): what a compound's grip changes by */
export const gapGrip = (c: Compound, gap: number) => (gap === 1 || c === 'I' || c === 'W' ? 1 : (1 + (TYRES[c].base - 1) * gap) / TYRES[c].base);
/** and by what its wear does: a hard that lasts an hour would end the question of when to stop */
export const gapWear = (c: Compound, gap: number) => (gap === 1 || c === 'I' || c === 'W' ? TYRES[c].wear : 1 + (TYRES[c].wear - 1) * (0.75 + 0.25 * gap));
/** The compound with the most grip for a wetness, considering slick life only by `slick`. */
export function idealCompound(wet: number, slick: Compound = 'M'): Compound {
  let best: Compound = slick, g = compoundGrip(slick, wet);
  for (const c of ['I', 'W'] as const) { const q = compoundGrip(c, wet); if (q > g) { g = q; best = c; } }
  return best;
}
/** Wear 0..1 → grip multiplier: gentle fade, then the cliff. */
export function wearGrip(w: number): number {
  w = clamp01(w);
  return 1 - 0.055 * w - 0.135 * smoothstep(0.68, 1, w);
}
export function tempGrip(t: number): number {
  const x = (t - 100) / 60;
  return 1 - 0.085 * Math.min(1.6, x * x);
}
/** Extra wear when a tread is used in the wrong conditions. */
export function wearCondition(c: Compound, wet: number, light = false): number {
  // Keep the dry grip penalty, but let even rain tyres last a sprint.
  if (light && (c === 'I' || c === 'W')) return 1 + 0.4 * (1 - smoothstep(0.03, 0.4, wet));
  if (c === 'I') return 1 + 2.2 * (1 - smoothstep(0.03, 0.16, wet));
  if (c === 'W') return 1 + 4 * (1 - smoothstep(0.1, 0.4, wet));
  return 1 - 0.55 * smoothstep(0.02, 0.3, wet);
}
