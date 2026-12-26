/** Light, sky and grade per theme: a clear-weather look and a rain look, blended live by cloud cover. */
import type { ThemeId } from '../../track/circuits';

type RGB = [number, number, number];
export interface Look {
  /** sky overhead and the two horizon colours (away from / toward the sun), linear radiance */
  zenith: RGB; haze: RGB; hazeSun: RGB;
  /** key light colour × intensity as three's DirectionalLight sees it */
  sun: RGB;
  /** cloud colours: lit side, shaded base */
  cloudLit: RGB; cloudShade: RGB;
  /** what the ground bounces back into the environment map */
  ground: RGB;
  fogDensity: number; fogFalloff: number; fogBase: number;
  exposure: number;
  /** grade: tint of shadows / highlights, saturation, contrast */
  shadowTint: RGB; lightTint: RGB; saturation: number; contrast: number;
  bloom: number;
  /** brightness of the trackside floodlights painted on road + ground, and (up to 1) of the soft boxes seen in reflections */
  flood: number;
  /** strength of the lights mirrored in a wet or damp road; as `flood` when left out */
  mirror?: number;
}
export interface ThemeLook {
  clear: Look; rain: Look;
  /** cloud cover the theme never goes below (0..1) */
  minCover: number;
  stars: number; night: number;
  /** elevation used for shading; low suns are lifted a little so the road is not lit edge-on */
  lightElevation?: number; lightAzimuth?: number;
}

export const LOOKS: Record<ThemeId, ThemeLook> = {
  // golden late afternoon over the sea
  coast: {
    minCover: 0.3, stars: 0, night: 0,
    clear: {
      zenith: [0.085, 0.2, 0.46], haze: [0.5, 0.56, 0.64], hazeSun: [1.75, 1.12, 0.56],
      sun: [5.4, 3.75, 2.15], cloudLit: [1.65, 1.22, 0.86], cloudShade: [0.5, 0.52, 0.62],
      ground: [0.2, 0.17, 0.12], fogDensity: 0.00026, fogFalloff: 0.006, fogBase: 0,
      exposure: 1.02, shadowTint: [0.95, 1.0, 1.08], lightTint: [1.04, 1.0, 0.94], saturation: 1.12, contrast: 1.05, bloom: 0.055, flood: 0,
    },
    rain: {
      zenith: [0.215, 0.235, 0.26], haze: [0.37, 0.42, 0.46], hazeSun: [0.44, 0.47, 0.49],
      sun: [0.55, 0.55, 0.54], cloudLit: [0.5, 0.53, 0.57], cloudShade: [0.2, 0.225, 0.255],
      ground: [0.09, 0.095, 0.095], fogDensity: 0.00125, fogFalloff: 0.004, fogBase: 0,
      exposure: 1.32, shadowTint: [0.95, 1.0, 1.06], lightTint: [0.98, 1.0, 1.02], saturation: 0.93, contrast: 1.07, bloom: 0.06, flood: 0,
    },
  },
  // crisp alpine morning after the clouds broke, mist left only on the valley floor
  forest: {
    minCover: 0.35, stars: 0, night: 0,
    clear: {
      zenith: [0.1, 0.225, 0.5], haze: [0.47, 0.6, 0.76], hazeSun: [1.12, 1.0, 0.8],
      sun: [4.55, 4.0, 3.2], cloudLit: [1.4, 1.33, 1.22], cloudShade: [0.46, 0.52, 0.63],
      ground: [0.12, 0.14, 0.085], fogDensity: 0.00066, fogFalloff: 0.036, fogBase: 14,
      exposure: 1.0, shadowTint: [0.95, 1.0, 1.07], lightTint: [1.02, 1.0, 0.96], saturation: 1.1, contrast: 1.06, bloom: 0.05, flood: 0,
    },
    rain: {
      zenith: [0.19, 0.22, 0.25], haze: [0.35, 0.395, 0.42], hazeSun: [0.4, 0.44, 0.46],
      sun: [0.45, 0.46, 0.46], cloudLit: [0.46, 0.5, 0.53], cloudShade: [0.19, 0.215, 0.24],
      ground: [0.06, 0.07, 0.055], fogDensity: 0.003, fogFalloff: 0.013, fogBase: 10,
      exposure: 1.4, shadowTint: [0.93, 1.0, 1.05], lightTint: [0.98, 1.0, 1.01], saturation: 0.94, contrast: 1.07, bloom: 0.06, flood: 0,
    },
  },
  // the last minutes of a desert sunset, floodlights already on
  desert: {
    minCover: 0.3, stars: 0.8, night: 0.5, lightElevation: 13,
    clear: {
      zenith: [0.04, 0.075, 0.19], haze: [0.235, 0.2, 0.27], hazeSun: [1.45, 0.62, 0.25],
      sun: [5.0, 2.85, 1.5], cloudLit: [1.35, 0.6, 0.36], cloudShade: [0.15, 0.13, 0.21],
      ground: [0.17, 0.1, 0.07], fogDensity: 0.00036, fogFalloff: 0.007, fogBase: 0,
      exposure: 1.36, shadowTint: [0.97, 0.98, 1.05], lightTint: [1.02, 1.0, 0.96], saturation: 1.0, contrast: 1.04, bloom: 0.075, flood: 0.85,
    },
    rain: {
      zenith: [0.085, 0.09, 0.13], haze: [0.19, 0.17, 0.2], hazeSun: [0.33, 0.23, 0.2],
      sun: [0.6, 0.46, 0.4], cloudLit: [0.3, 0.24, 0.25], cloudShade: [0.095, 0.09, 0.12],
      ground: [0.05, 0.042, 0.038], fogDensity: 0.0017, fogFalloff: 0.004, fogBase: 0,
      exposure: 1.75, shadowTint: [0.94, 0.97, 1.1], lightTint: [1.02, 1.0, 0.98], saturation: 1.0, contrast: 1.06, bloom: 0.08, flood: 0.85,
    },
  },
  // floodlit street circuit under a light-polluted sky
  city: {
    minCover: 0.42, stars: 0, night: 1, lightElevation: 62,
    clear: {
      zenith: [0.006, 0.011, 0.021], haze: [0.036, 0.046, 0.066], hazeSun: [0.082, 0.066, 0.064],
      sun: [1.22, 1.27, 1.38], cloudLit: [0.085, 0.07, 0.064], cloudShade: [0.018, 0.022, 0.03],
      ground: [0.06, 0.058, 0.062], fogDensity: 0.00055, fogFalloff: 0.008, fogBase: 0,
      exposure: 1.42, shadowTint: [0.95, 1.0, 1.07], lightTint: [1.0, 1.0, 1.0], saturation: 1.1, contrast: 1.07, bloom: 0.1, flood: 1.65, mirror: 1.25,
    },
    rain: {
      zenith: [0.016, 0.02, 0.029], haze: [0.05, 0.058, 0.073], hazeSun: [0.08, 0.073, 0.074],
      sun: [1.95, 2.05, 2.2], cloudLit: [0.078, 0.072, 0.072], cloudShade: [0.03, 0.033, 0.041],
      ground: [0.05, 0.05, 0.056], fogDensity: 0.0014, fogFalloff: 0.005, fogBase: 0,
      exposure: 1.5, shadowTint: [0.94, 0.98, 1.12], lightTint: [0.99, 1.0, 1.02], saturation: 1.16, contrast: 1.07, bloom: 0.11, flood: 1.1, mirror: 1.1,
    },
  },
};
export const cloneLook = (l: Look): Look => JSON.parse(JSON.stringify(l)) as Look;
/** out = a → b by t, without allocating */
export function mixLook(a: Look, b: Look, t: number, out: Look): Look {
  const A = a as unknown as Record<string, number | RGB>, B = b as unknown as Record<string, number | RGB>, O = out as unknown as Record<string, number | RGB>;
  for (const k in A) {
    const p = A[k], q = B[k];
    if (typeof p === 'number') O[k] = p + ((q as number) - p) * t;
    else { const o = O[k] as RGB, r = q as RGB; o[0] = p[0] + (r[0] - p[0]) * t; o[1] = p[1] + (r[1] - p[1]) * t; o[2] = p[2] + (r[2] - p[2]) * t; }
  }
  return out;
}
