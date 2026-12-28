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
  bloom: number; bloomTint: RGB;
  /** lens and film: darkening of the corners, grain; strength of contact shade */
  vignette: number; grain: number; shade: number;
  /** light standing in the air: under street lamps (night circuits), as shafts from the sun */
  mist: number; shafts: number;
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
  // a clear spring morning over the water
  river: {
    minCover: 0.28, stars: 0, night: 0,
    clear: {
      zenith: [0.078, 0.172, 0.36], haze: [0.44, 0.53, 0.61], hazeSun: [1.35, 1.12, 0.82],
      sun: [5.1, 4.25, 3.05], cloudLit: [1.6, 1.44, 1.26], cloudShade: [0.52, 0.56, 0.65],
      ground: [0.15, 0.165, 0.1], fogDensity: 0.00032, fogFalloff: 0.012, fogBase: 0,
      exposure: 0.98, shadowTint: [0.94, 1.0, 1.05], lightTint: [1.04, 1.0, 0.94], saturation: 1.0, contrast: 1.1, bloom: 0.048, bloomTint: [1.0, 0.96, 0.9], vignette: 0.24, grain: 0.012, shade: 0.75, mist: 0, shafts: 0.34, flood: 0,
    },
    rain: {
      zenith: [0.205, 0.23, 0.255], haze: [0.365, 0.415, 0.445], hazeSun: [0.43, 0.465, 0.485],
      sun: [0.52, 0.53, 0.52], cloudLit: [0.49, 0.525, 0.56], cloudShade: [0.2, 0.225, 0.25],
      ground: [0.08, 0.09, 0.075], fogDensity: 0.0016, fogFalloff: 0.008, fogBase: 0,
      exposure: 1.34, shadowTint: [0.94, 1.0, 1.05], lightTint: [0.98, 1.0, 1.02], saturation: 0.9, contrast: 1.16, bloom: 0.055, bloomTint: [1.0, 0.95, 0.9], vignette: 0.34, grain: 0.016, shade: 0.8, mist: 0, shafts: 0, flood: 0,
    },
  },
  // golden late afternoon over the sea
  coast: {
    minCover: 0.3, stars: 0, night: 0,
    clear: {
      zenith: [0.050, 0.150, 0.365], haze: [0.36, 0.475, 0.585], hazeSun: [1.22, 0.92, 0.62],
      sun: [5.4, 3.75, 2.15], cloudLit: [1.65, 1.22, 0.86], cloudShade: [0.5, 0.52, 0.62],
      ground: [0.2, 0.17, 0.12], fogDensity: 0.00015, fogFalloff: 0.006, fogBase: 0,
      exposure: 0.98, shadowTint: [0.93, 1.0, 1.07], lightTint: [1.05, 1.0, 0.92], saturation: 0.97, contrast: 1.12, bloom: 0.05, bloomTint: [1.0, 0.94, 0.86], vignette: 0.26, grain: 0.012, shade: 0.75, mist: 0, shafts: 0.36, flood: 0,
    },
    rain: {
      zenith: [0.215, 0.235, 0.26], haze: [0.37, 0.42, 0.46], hazeSun: [0.44, 0.47, 0.49],
      sun: [0.55, 0.55, 0.54], cloudLit: [0.5, 0.53, 0.57], cloudShade: [0.2, 0.225, 0.255],
      ground: [0.09, 0.095, 0.095], fogDensity: 0.00125, fogFalloff: 0.004, fogBase: 0,
      exposure: 1.32, shadowTint: [0.95, 1.0, 1.06], lightTint: [0.98, 1.0, 1.02], saturation: 0.9, contrast: 1.16, bloom: 0.055, bloomTint: [1.0, 0.95, 0.9], vignette: 0.34, grain: 0.016, shade: 0.8, mist: 0, shafts: 0, flood: 0,
    },
  },
  // an English summer Sunday: a big sky with heavy-bottomed clouds and the sun coming and going between them
  airfield: {
    minCover: 0.8, stars: 0, night: 0,
    clear: {
      zenith: [0.105, 0.182, 0.318], haze: [0.43, 0.495, 0.555], hazeSun: [1.02, 0.98, 0.88],
      sun: [4.3, 4.0, 3.45], cloudLit: [1.10, 1.09, 1.07], cloudShade: [0.205, 0.235, 0.285],
      ground: [0.135, 0.155, 0.088], fogDensity: 0.00030, fogFalloff: 0.010, fogBase: 0,
      exposure: 0.99, shadowTint: [0.94, 1.0, 1.06], lightTint: [1.03, 1.0, 0.95], saturation: 0.98, contrast: 1.12, bloom: 0.045, bloomTint: [1.0, 0.96, 0.9], vignette: 0.24, grain: 0.012, shade: 0.78, mist: 0, shafts: 0.38, flood: 0,
    },
    rain: {
      zenith: [0.185, 0.212, 0.238], haze: [0.34, 0.385, 0.415], hazeSun: [0.39, 0.425, 0.445],
      sun: [0.45, 0.46, 0.46], cloudLit: [0.45, 0.485, 0.515], cloudShade: [0.172, 0.197, 0.222],
      ground: [0.065, 0.078, 0.058], fogDensity: 0.0019, fogFalloff: 0.006, fogBase: 0,
      exposure: 1.37, shadowTint: [0.93, 1.0, 1.05], lightTint: [0.98, 1.0, 1.02], saturation: 0.88, contrast: 1.17, bloom: 0.055, bloomTint: [1.0, 0.95, 0.9], vignette: 0.35, grain: 0.017, shade: 0.82, mist: 0, shafts: 0, flood: 0,
    },
  },
  // crisp alpine morning after the clouds broke, mist left only on the valley floor
  forest: {
    minCover: 0.35, stars: 0, night: 0,
    clear: {
      zenith: [0.072, 0.155, 0.325], haze: [0.38, 0.475, 0.58], hazeSun: [1.12, 1.0, 0.8],
      sun: [4.55, 4.0, 3.2], cloudLit: [1.4, 1.33, 1.22], cloudShade: [0.46, 0.52, 0.63],
      ground: [0.12, 0.14, 0.085], fogDensity: 0.00066, fogFalloff: 0.036, fogBase: 14,
      exposure: 0.98, shadowTint: [0.93, 1.0, 1.06], lightTint: [1.04, 1.0, 0.94], saturation: 0.94, contrast: 1.12, bloom: 0.045, bloomTint: [1.0, 0.96, 0.9], vignette: 0.26, grain: 0.012, shade: 0.8, mist: 0, shafts: 0.4, flood: 0,
    },
    rain: {
      zenith: [0.19, 0.22, 0.25], haze: [0.35, 0.395, 0.42], hazeSun: [0.4, 0.44, 0.46],
      sun: [0.45, 0.46, 0.46], cloudLit: [0.46, 0.5, 0.53], cloudShade: [0.19, 0.215, 0.24],
      ground: [0.06, 0.07, 0.055], fogDensity: 0.003, fogFalloff: 0.013, fogBase: 10,
      exposure: 1.4, shadowTint: [0.93, 1.0, 1.05], lightTint: [0.98, 1.0, 1.01], saturation: 0.88, contrast: 1.16, bloom: 0.055, bloomTint: [1.0, 0.95, 0.9], vignette: 0.34, grain: 0.016, shade: 0.85, mist: 0, shafts: 0, flood: 0,
    },
  },
  // high Ardennes in late August: big clouds, sun between them, moisture hanging over the valley floor
  ardennes: {
    minCover: 0.46, stars: 0, night: 0,
    clear: {
      zenith: [0.082, 0.172, 0.345], haze: [0.42, 0.50, 0.58], hazeSun: [1.12, 1.02, 0.86],
      sun: [4.7, 4.25, 3.5], cloudLit: [1.42, 1.37, 1.28], cloudShade: [0.44, 0.49, 0.58],
      ground: [0.12, 0.145, 0.082], fogDensity: 0.00044, fogFalloff: 0.022, fogBase: 12,
      exposure: 0.98, shadowTint: [0.94, 1.0, 1.05], lightTint: [1.03, 1.0, 0.95], saturation: 0.98, contrast: 1.12, bloom: 0.045, bloomTint: [1.0, 0.96, 0.9], vignette: 0.25, grain: 0.012, shade: 0.8, mist: 0, shafts: 0.36, flood: 0,
    },
    rain: {
      zenith: [0.165, 0.192, 0.218], haze: [0.31, 0.352, 0.376], hazeSun: [0.35, 0.385, 0.40],
      sun: [0.38, 0.39, 0.39], cloudLit: [0.41, 0.445, 0.47], cloudShade: [0.155, 0.178, 0.20],
      ground: [0.055, 0.065, 0.05], fogDensity: 0.0037, fogFalloff: 0.0085, fogBase: 16,
      exposure: 1.42, shadowTint: [0.93, 1.0, 1.05], lightTint: [0.98, 1.0, 1.01], saturation: 0.86, contrast: 1.18, bloom: 0.055, bloomTint: [1.0, 0.95, 0.9], vignette: 0.38, grain: 0.018, shade: 0.85, mist: 0, shafts: 0, flood: 0,
    },
  },
  // an April afternoon on the Pacific side of Japan: a high white sun, thin cloud, and a spring haze that turns every further ridge a paler blue
  satoyama: {
    minCover: 0.2, stars: 0, night: 0,
    clear: {
      zenith: [0.118, 0.232, 0.432], haze: [0.56, 0.64, 0.70], hazeSun: [1.16, 1.10, 0.98],
      sun: [5.25, 4.75, 3.95], cloudLit: [1.50, 1.47, 1.42], cloudShade: [0.66, 0.70, 0.77],
      ground: [0.17, 0.17, 0.095], fogDensity: 0.00052, fogFalloff: 0.0075, fogBase: 4,
      exposure: 0.94, shadowTint: [0.95, 1.0, 1.05], lightTint: [1.03, 1.0, 0.96], saturation: 1.0, contrast: 1.1, bloom: 0.045, bloomTint: [1.0, 0.98, 0.95], vignette: 0.22, grain: 0.011, shade: 0.74, mist: 0, shafts: 0.26, flood: 0,
    },
    rain: {
      zenith: [0.196, 0.222, 0.246], haze: [0.352, 0.402, 0.424], hazeSun: [0.405, 0.442, 0.458],
      sun: [0.47, 0.48, 0.47], cloudLit: [0.465, 0.50, 0.525], cloudShade: [0.185, 0.21, 0.235],
      ground: [0.072, 0.082, 0.058], fogDensity: 0.0024, fogFalloff: 0.0085, fogBase: 6,
      exposure: 1.36, shadowTint: [0.93, 1.0, 1.04], lightTint: [0.99, 1.0, 1.01], saturation: 0.9, contrast: 1.16, bloom: 0.055, bloomTint: [1.0, 0.96, 0.92], vignette: 0.34, grain: 0.016, shade: 0.82, mist: 0, shafts: 0, flood: 0,
    },
  },
  // Afternoon heat on the plateau. Warm sun, cool shade and a humid blue distance.
  paulista: {
    minCover: 0.34, stars: 0, night: 0,
    clear: {
      zenith: [0.071, 0.218, 0.422], haze: [0.52, 0.635, 0.685], hazeSun: [1.27, 1.14, 0.90],
      sun: [5.64, 4.92, 3.89], cloudLit: [1.74, 1.62, 1.45], cloudShade: [0.45, 0.53, 0.62],
      ground: [0.14, 0.162, 0.081], fogDensity: 0.00062, fogFalloff: 0.006, fogBase: 10,
      exposure: 0.95, shadowTint: [0.90, 1.01, 1.065], lightTint: [1.055, 1.01, 0.94], saturation: 1.08, contrast: 1.12, bloom: 0.068, bloomTint: [1.0, 0.96, 0.86], vignette: 0.25, grain: 0.012, shade: 0.77, mist: 0.04, shafts: 0.39, flood: 0,
    },
    rain: {
      zenith: [0.105, 0.149, 0.208], haze: [0.308, 0.377, 0.408], hazeSun: [0.54, 0.54, 0.49],
      sun: [0.62, 0.60, 0.558], cloudLit: [0.57, 0.58, 0.56], cloudShade: [0.112, 0.146, 0.184],
      ground: [0.057, 0.074, 0.044], fogDensity: 0.0021, fogFalloff: 0.007, fogBase: 11,
      exposure: 1.32, shadowTint: [0.90, 1.0, 1.085], lightTint: [1.015, 1.0, 0.988], saturation: 0.96, contrast: 1.15, bloom: 0.071, bloomTint: [0.92, 0.97, 1.0], vignette: 0.32, grain: 0.015, shade: 0.84, mist: 0.11, shafts: 0.07, flood: 0,
    },
  },
  // the last minutes of a desert sunset, floodlights already on
  desert: {
    minCover: 0.3, stars: 0.8, night: 0.5, lightElevation: 13,
    clear: {
      zenith: [0.027, 0.052, 0.115], haze: [0.185, 0.155, 0.185], hazeSun: [1.45, 0.62, 0.25],
      sun: [5.0, 2.85, 1.5], cloudLit: [1.35, 0.6, 0.36], cloudShade: [0.12, 0.105, 0.15],
      ground: [0.17, 0.1, 0.07], fogDensity: 0.00036, fogFalloff: 0.007, fogBase: 0,
      exposure: 1.32, shadowTint: [0.93, 0.99, 1.07], lightTint: [1.02, 1.0, 0.96], saturation: 1.0, contrast: 1.12, bloom: 0.07, bloomTint: [1.0, 0.9, 0.78], vignette: 0.3, grain: 0.014, shade: 0.75, mist: 0.12, shafts: 0.3, flood: 0.85,
    },
    rain: {
      zenith: [0.085, 0.09, 0.13], haze: [0.19, 0.17, 0.2], hazeSun: [0.33, 0.23, 0.2],
      sun: [0.6, 0.46, 0.4], cloudLit: [0.3, 0.24, 0.25], cloudShade: [0.095, 0.09, 0.12],
      ground: [0.05, 0.042, 0.038], fogDensity: 0.0017, fogFalloff: 0.004, fogBase: 0,
      exposure: 1.75, shadowTint: [0.94, 0.97, 1.1], lightTint: [1.02, 1.0, 0.98], saturation: 0.95, contrast: 1.16, bloom: 0.075, bloomTint: [1.0, 0.9, 0.78], vignette: 0.36, grain: 0.018, shade: 0.8, mist: 0.6, shafts: 0, flood: 0.85,
    },
  },
  // street circuit at night: the lamps, shop windows and signs do the lighting, the sky gives next to nothing
  city: {
    minCover: 0.42, stars: 0, night: 1, lightElevation: 62,
    clear: {
      zenith: [0.0055, 0.0095, 0.0165], haze: [0.022, 0.028, 0.038], hazeSun: [0.052, 0.042, 0.036],
      sun: [0.44, 0.49, 0.56], cloudLit: [0.050, 0.043, 0.038], cloudShade: [0.012, 0.016, 0.022],
      ground: [0.034, 0.031, 0.030], fogDensity: 0.0006, fogFalloff: 0.008, fogBase: 0,
      exposure: 1.62, shadowTint: [0.88, 1.0, 1.10], lightTint: [1.04, 1.0, 0.94], saturation: 1.0, contrast: 1.13, bloom: 0.095, bloomTint: [1.0, 0.90, 0.78], vignette: 0.36, grain: 0.02, shade: 0.8, mist: 0.5, shafts: 0, flood: 0.92, mirror: 1.45,
    },
    rain: {
      zenith: [0.0085, 0.0165, 0.0215], haze: [0.024, 0.033, 0.038], hazeSun: [0.046, 0.041, 0.035],
      sun: [0.34, 0.385, 0.43], cloudLit: [0.029, 0.036, 0.040], cloudShade: [0.0115, 0.0195, 0.0245],
      ground: [0.026, 0.024, 0.023], fogDensity: 0.0015, fogFalloff: 0.006, fogBase: 0,
      exposure: 1.75, shadowTint: [0.86, 1.0, 1.10], lightTint: [1.05, 1.0, 0.93], saturation: 0.98, contrast: 1.16, bloom: 0.11, bloomTint: [1.0, 0.89, 0.75], vignette: 0.42, grain: 0.022, shade: 0.85, mist: 1.02, shafts: 0, flood: 1.2, mirror: 1.15,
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
