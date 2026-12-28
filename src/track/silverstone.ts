import type { SurveyPlan } from './survey';

/**
 * What was set by hand on the surveyed lap (see tools/silverstone/README.md for what was measured). Metres from the start line.
 * The names are this game's own: an old airfield, its birds and its weather.
 */
export const SILVERSTONE_PLAN: SurveyPlan = {
  corners: [
    { name: '활주로', s0: 236, apex: 266, s1: 330, dir: -1 },
    { name: '목장', s0: 430, apex: 506, s1: 556, dir: 1 },
    { name: '우물', s0: 718, apex: 758, s1: 800, dir: -1 },
    { name: '고리길', s0: 866, apex: 910, s1: 974, dir: 1 },
    { name: '울타리', s0: 982, apex: 1100, s1: 1156, dir: 1 },
    { name: '찻집', s0: 1754, apex: 1866, s1: 1914, dir: 1 },
    { name: '말발굽', s0: 1950, apex: 2054, s1: 2170, dir: -1 },
    { name: '옛 관제탑', s0: 2286, apex: 2412, s1: 2494, dir: -1 },
    { name: '종달새', s0: 2878, apex: 2990, s1: 3040, dir: -1 },
    { name: '돌풍', s0: 3446, apex: 3480, s1: 3546, dir: 1 },
    { name: '왼날개', s0: 3550, apex: 3589, s1: 3626, dir: -1 },
    { name: '오른날개', s0: 3682, apex: 3756, s1: 3812, dir: 1 },
    { name: '꼬리날개', s0: 3818, apex: 3900, s1: 3984, dir: -1 },
    { name: '이륙', s0: 4018, apex: 4058, s1: 4096, dir: 1 },
    { name: '먹구름', s0: 4822, apex: 4940, s1: 5036, dir: -1 },
    { name: '낮은 들', s0: 5358, apex: 5384, s1: 5420, dir: 1 },
    { name: '소나기', s0: 5424, apex: 5476, s1: 5560, dir: -1 },
    { name: '착륙', s0: 5562, apex: 5610, s1: 5672, dir: -1 },
  ],
  kerbs: [
    // the two flat-out bends after the start, then the tight pair
    [1, 186, 236, 1.2], [-1, 246, 300, 1.8, 0.4], [1, 300, 384, 2.0, 0.4], [1, 466, 540, 1.6], [-1, 548, 640, 1.9],
    [1, 672, 722, 1.2], [-1, 736, 790, 1.7, 0.2], [-1, 834, 872, 1.2], [1, 880, 944, 1.7, 0.2], [-1, 952, 1040, 2.0], [1, 1070, 1136, 1.6], [-1, 1148, 1252, 2.1, 0.3],
    // round the old infield
    [-1, 1706, 1762, 1.2], [1, 1834, 1900, 1.8, 0.5], [-1, 1908, 1950, 1.5], [-1, 2014, 2128, 1.7, 0.3], [1, 2150, 2270, 2.2, 0.3], [-1, 2384, 2442, 1.5], [1, 2482, 2590, 2.0],
    // the fast one
    [1, 2826, 2884, 1.2], [-1, 2944, 3016, 2.0, 0.6], [1, 3028, 3166, 2.3, 0.5],
    // left, right, left, right, left: flat, low, and driven over on both sides
    [-1, 3408, 3450, 1.2], [1, 3456, 3520, 1.9, 0.6], [-1, 3556, 3624, 2.4, 0.9], [1, 3626, 3676, 1.6, 0.4], [1, 3712, 3790, 2.4, 0.9], [-1, 3796, 3846, 2.0, 0.6], [-1, 3862, 3946, 2.4, 0.9], [1, 4026, 4088, 2.2, 0.8], [-1, 4088, 4196, 2.4, 0.7],
    // down to the far corner and home past the pit entry
    [1, 4766, 4826, 1.2], [-1, 4890, 4978, 2.2, 0.7], [1, 5014, 5136, 2.4, 0.6], [-1, 5322, 5358, 1.1], [1, 5364, 5406, 1.7, 0.3], [-1, 5446, 5528, 1.8, 0.3], [1, 5566, 5716, 2.3, 0.4],
  ],
  // straight on over the grass of the last chicane is not a way home
  cuts: [[1, 5356, 5410], [-1, 5380, 5660, 48]],   // the second: the way into the pits, taken without stopping
  paint: [[1, 296, 380], [-1, 950, 1036], [1, 2170, 2262], [1, 3044, 3170], [1, 3806, 3880], [1, 5030, 5136], [1, 5566, 5690]],
  // between the hedges past the old village, and down the hangars
  drs: [[694, 1210, 1748], [3524, 4130, 4826]],
  // where the clocks stand: before the tea house, after the last wing
  sectors: [0, 1705, 4155],
};
