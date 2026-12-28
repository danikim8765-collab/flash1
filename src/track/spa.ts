import type { SurveyPlan } from './survey';

/**
 * What was set by hand on the surveyed lap (see tools/spa/README.md for what was measured). Metres from the start line.
 * The names are this game's own: what each place is, not what it is called.
 */
export const SPA_PLAN: SurveyPlan = {
  corners: [
    { name: '샘터', s0: 210, apex: 260, s1: 292, dir: -1 },
    { name: '붉은 개울', s0: 894, apex: 912, s1: 940, dir: 1 },
    { name: '된비알', s0: 944, apex: 1000, s1: 1096, dir: -1 },
    { name: '하늘문', s0: 1114, apex: 1150, s1: 1178, dir: 1 },
    { name: '골짜기', s0: 2240, apex: 2286, s1: 2324, dir: -1 },
    { name: '가문비', s0: 2326, apex: 2382, s1: 2406, dir: 1 },
    { name: '방앗간', s0: 2468, apex: 2538, s1: 2562, dir: -1 },
    { name: '강기슭', s0: 2836, apex: 2880, s1: 3028, dir: -1 },
    { name: '돌담', s0: 3116, apex: 3150, s1: 3214, dir: 1 },
    { name: '약수터', s0: 3628, apex: 3750, s1: 3770, dir: 1 },
    { name: '긴 약수터', s0: 3800, apex: 3886, s1: 4024, dir: 1 },
    { name: '갈대늪', s0: 4306, apex: 4412, s1: 4463, dir: -1 },
    { name: '물안개', s0: 4468, apex: 4526, s1: 4600, dir: 1 },
    { name: '종소리', s0: 4772, apex: 4818, s1: 4868, dir: -1 },
    { name: '옛길목', s0: 4964, apex: 5006, s1: 5112, dir: -1 },
    { name: '하얀 언덕', s0: 5670, apex: 5722, s1: 5856, dir: 1 },
    { name: '긴 숨', s0: 5996, apex: 6036, s1: 6118, dir: 1 },
    { name: '버스 정류장', s0: 6584, apex: 6614, s1: 6640, dir: -1 },
    { name: '막차', s0: 6644, apex: 6658, s1: 6702, dir: 1 },
  ],
  kerbs: [
    // the hairpin
    [1, 176, 214, 1.2], [-1, 236, 286, 1.6], [1, 296, 404, 2.2],
    // down over the stream and up the wall: broad, flat, and driven over with all four wheels' worth of trust
    [1, 884, 950, 2.4, 0.9], [-1, 938, 1076, 2.4, 0.9], [1, 1064, 1196, 2.6, 0.9], [-1, 1168, 1270, 2.4, 0.7],
    // top of the hill
    [1, 2196, 2244, 1.2], [-1, 2258, 2314, 1.6], [1, 2344, 2418, 1.7, 0.2], [-1, 2416, 2470, 1.8], [-1, 2502, 2566, 1.7], [1, 2564, 2640, 2.0],
    // down the other side
    [1, 2790, 2836, 1.2], [-1, 2850, 2984, 1.5], [1, 3008, 3086, 2.0], [1, 3122, 3190, 1.6], [-1, 3204, 3284, 2.0],
    [-1, 3580, 3630, 1.2], [1, 3712, 3790, 1.6], [1, 3856, 3926, 1.6], [-1, 4010, 4100, 2.0],
    [1, 4262, 4310, 1.2], [-1, 4378, 4446, 1.7], [1, 4498, 4562, 1.7], [-1, 4592, 4664, 1.9],
    [1, 4730, 4776, 1.2], [-1, 4790, 4846, 1.6], [1, 4862, 4930, 2.0], [-1, 4974, 5058, 1.6], [1, 5108, 5206, 2.0],
    // home through the woods
    [1, 5690, 5764, 1.5], [-1, 5844, 5920, 1.8], [1, 6014, 6086, 1.5], [-1, 6112, 6206, 1.9],
    [1, 6530, 6584, 1.2], [-1, 6596, 6632, 1.7], [1, 6642, 6684, 1.7],
  ],
  // the old pits let cars out on the inside of the climb, behind a wedge of grass
  lanes: [[-1, 908, 1108, 5.6]],
  paint: [[1, 218, 264], [1, 936, 1104], [-1, 1144, 1376], [1, 6540, 6652], [-1, 6588, 6622]],
  // the long climb, and the pits straight
  drs: [[770, 1330, 2196], [6470, 6750, 146]],
  // over the hill, round the valley, home through the woods
  sectors: [0, 2110, 5170],
};
