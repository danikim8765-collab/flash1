/** Ground colours per theme, shared by the race and the loading film. */
import type { ThemeId } from '../../track/circuits';

export type RGB = [number, number, number];
/** linear albedos per theme */
export interface Palette { grassA: RGB; grassB: RGB; soil: RGB; rock: RGB; gravel: RGB; bandA: RGB; bandB: RGB; kerbA: RGB; kerbB: RGB; tar: RGB; patchy: number; cracks: number; dust: number; canyon: number; /** film of moisture that never dries off the racing line */ damp?: number;
  /** strength of the rubbered-in groove, sheen of dry asphalt toward the light, softness of puddle edges, sheen of grass and soil, length of mirrored tail lights */
  groove?: number; sheen?: number; puddle?: number; turf?: number; streak?: number }
export const PALETTES: Record<ThemeId, Palette> = {
  river: { grassA: [0.058, 0.112, 0.024], grassB: [0.128, 0.168, 0.045], soil: [0.17, 0.125, 0.075], rock: [0.24, 0.225, 0.19], gravel: [0.42, 0.38, 0.31], bandA: [0.012, 0.20, 0.15], bandB: [0.66, 0.15, 0.075], kerbA: [0.62, 0.035, 0.026], kerbB: [0.72, 0.71, 0.68], tar: [0.138, 0.141, 0.145], patchy: 0.55, cracks: 0.12, dust: 0.05, canyon: 28, groove: 1.2, sheen: 1.7, puddle: 0.26, turf: 0.6, streak: 1.6 },
  coast: { grassA: [0.102, 0.122, 0.040], grassB: [0.245, 0.205, 0.092], soil: [0.33, 0.235, 0.14], rock: [0.40, 0.345, 0.27], gravel: [0.50, 0.42, 0.30], bandA: [0.008, 0.155, 0.235], bandB: [0.62, 0.115, 0.055], kerbA: [0.62, 0.028, 0.022], kerbB: [0.70, 0.69, 0.66], tar: [0.138, 0.142, 0.149], patchy: 0.8, cracks: 0.25, dust: 0.07, canyon: 24, groove: 1.4, sheen: 2.3, puddle: 0.3, streak: 1.8 },
  forest: { grassA: [0.043, 0.079, 0.024], grassB: [0.092, 0.118, 0.040], soil: [0.085, 0.070, 0.045], rock: [0.165, 0.165, 0.155], gravel: [0.34, 0.325, 0.30], bandA: [0.012, 0.12, 0.07], bandB: [0.55, 0.53, 0.47], kerbA: [0.60, 0.022, 0.022], kerbB: [0.70, 0.70, 0.68], tar: [0.122, 0.126, 0.13], patchy: 0.72, cracks: 0.22, dust: 0.08, canyon: 26, puddle: 0.24, turf: 0.35, streak: 1.6 },
  desert: { grassA: [0.46, 0.335, 0.215], grassB: [0.37, 0.25, 0.15], soil: [0.44, 0.325, 0.215], rock: [0.27, 0.165, 0.11], gravel: [0.55, 0.37, 0.22], bandA: [0.028, 0.055, 0.21], bandB: [0.66, 0.33, 0.05], kerbA: [0.028, 0.055, 0.24], kerbB: [0.72, 0.68, 0.60], tar: [0.165, 0.157, 0.15], patchy: 0.86, cracks: 0.12, dust: 0.4, canyon: 22 },
  city: { grassA: [0.082, 0.083, 0.09], grassB: [0.115, 0.113, 0.112], soil: [0.10, 0.10, 0.105], rock: [0.14, 0.14, 0.15], gravel: [0.25, 0.25, 0.25], bandA: [0.0, 0.34, 0.33], bandB: [0.52, 0.03, 0.22], kerbA: [0.62, 0.022, 0.05], kerbB: [0.72, 0.72, 0.72], tar: [0.128, 0.129, 0.134], patchy: 0.58, cracks: 0.22, dust: 0.08, canyon: 13, damp: 0.34 },
  ardennes: { grassA: [0.046, 0.093, 0.021], grassB: [0.105, 0.150, 0.040], soil: [0.115, 0.088, 0.055], rock: [0.17, 0.165, 0.15], gravel: [0.47, 0.42, 0.34], bandA: [0.50, 0.026, 0.022], bandB: [0.68, 0.47, 0.022], kerbA: [0.58, 0.026, 0.022], kerbB: [0.72, 0.50, 0.030], tar: [0.112, 0.115, 0.120], patchy: 0.8, cracks: 0.16, dust: 0.05, canyon: 26, groove: 1.25, sheen: 1.5, puddle: 0.26, turf: 0.45, streak: 1.7 },
};
