import type { SurveyPlan } from './survey';

/**
 * What was set by hand on the surveyed lap (see tools/suzuka/README.md for what was measured). Metres from the start line.
 * The names are this game's own: the wooded hill the lap is drawn on, the sweets of its village and the wheel over its fair.
 */
export const SUZUKA_PLAN: SurveyPlan = {
  corners: [
    { name: '비탈', s0: 320, apex: 396, s1: 432, dir: -1 },
    { name: '동백', s0: 448, apex: 564, s1: 616, dir: -1 },
    { name: '첫 물결', s0: 740, apex: 788, s1: 844, dir: 1 },
    { name: '둘째 물결', s0: 852, apex: 904, s1: 956, dir: -1 },
    { name: '셋째 물결', s0: 1004, apex: 1032, s1: 1136, dir: 1 },
    { name: '넷째 물결', s0: 1156, apex: 1288, s1: 1328, dir: -1 },
    { name: '등성이', s0: 1372, apex: 1464, s1: 1828, dir: 1 },
    { name: '벼랑', s0: 1952, apex: 1984, s1: 2008, dir: -1 },
    { name: '굴다리', s0: 2104, apex: 2140, s1: 2168, dir: -1 },
    { name: '사슴길', s0: 2416, apex: 2456, s1: 2508, dir: -1 },
    { name: '부채', s0: 2556, apex: 2599, s1: 2663, dir: 1 },
    { name: '대숲', s0: 2763, apex: 2887, s1: 3323, dir: -1 },
    { name: '국자', s0: 3443, apex: 3478, s1: 3560, dir: 1 },
    { name: '손잡이', s0: 3590, apex: 3636, s1: 3783, dir: 1 },
    { name: '바람고개', s0: 4619, apex: 4655, s1: 4791, dir: 1 },
    { name: '징검돌', s0: 5043, apex: 5075, s1: 5103, dir: -1 },
    { name: '징검다리', s0: 5107, apex: 5131, s1: 5163, dir: 1 },
    { name: '관람차', s0: 5167, apex: 5231, s1: 5435, dir: -1 },
  ],
  kerbs: [
    // downhill into the two rights
    [1, 286, 344, 1.2], [-1, 372, 428, 1.5, 0.3], [-1, 528, 602, 1.6, 0.2], [1, 598, 704, 1.9, 0.3],
    // four waves up the hill, narrow stones on both sides, and the long left over its back
    [-1, 700, 748, 1.2], [1, 756, 824, 1.5, 0.4], [-1, 866, 938, 1.5, 0.4], [1, 948, 994, 1.2], [1, 1006, 1094, 1.5, 0.4], [-1, 1104, 1164, 1.3], [-1, 1232, 1318, 1.6, 0.4], [1, 1322, 1384, 1.4],
    [1, 1416, 1522, 1.4, 0.2], [-1, 1534, 1640, 1.9, 0.3], [1, 1652, 1730, 1.2], [-1, 1782, 1880, 1.8, 0.3],
    // two rights before the bridge
    [1, 1892, 1946, 1.2], [-1, 1960, 2004, 1.5, 0.4], [1, 2006, 2072, 1.8, 0.3], [-1, 2120, 2162, 1.6, 0.3], [1, 2160, 2214, 1.8, 0.3],
    // round the fan
    [-1, 2428, 2492, 1.2], [-1, 2510, 2556, 1.2], [1, 2580, 2628, 1.5, 0.2], [-1, 2640, 2724, 2.0, 0.3],
    [-1, 2846, 2922, 1.4], [1, 2930, 3010, 1.3], [-1, 3156, 3262, 1.4], [1, 3286, 3370, 1.4],
    // the spoon, taken twice
    [-1, 3384, 3444, 1.2], [1, 3464, 3530, 1.6, 0.3], [-1, 3548, 3606, 1.7, 0.2], [1, 3614, 3706, 1.6, 0.3], [-1, 3728, 3856, 2.2, 0.4],
    // flat out left behind the bridge, then the last chicane and down to the line
    [1, 4636, 4694, 1.3, 0.3], [-1, 4738, 4866, 2.0, 0.4], [1, 4988, 5040, 1.2], [-1, 5058, 5100, 1.7, 0.4], [1, 5110, 5154, 1.7, 0.4], [-1, 5160, 5214, 1.4], [1, 5304, 5436, 2.0, 0.4],
  ],
  cuts: [[-1, 5046, 5106], [1, 5104, 5160]],
  paint: [[1, 610, 700], [-1, 1540, 1640], [1, 2010, 2070], [-1, 2650, 2724], [-1, 4744, 4860], [1, 5310, 5430]],
  // one only, past the grandstand
  drs: [[4950, 5392, 282]],
  sectors: [0, 1900, 4430],
};
