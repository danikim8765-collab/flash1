/**
 * What stands and what is painted in the practice ground. Everything is given in the frame of its front straight: s along it from the
 * start line, d to the left into the yard, in metres.
 */
import type { Track } from './track';

export interface YardPlan {
  /** where a cone stands */
  cones: [s: number, d: number][];
  /** words on the tarmac, read by whoever drives up to them */
  words: { name: string; s: number; d: number; w: number }[];
  /** painted lines from point to point, w wide */
  lines: [s0: number, d0: number, s1: number, d1: number, w: number][];
  rings: { s: number; d: number; r: number; w: number }[];
  arrows: [s: number, d: number][];
}

/** the hill course on the far straight: where it begins and ends along the lap (the heights are in circuits.ts), and its name on the road */
export const HILLS = { name: '언덕길', s0: 800, s1: 1470 } as const;
export const YARD_WORDS = ['슬라롬', '원 돌기', 'S자', '급제동', '100', '50'] as const;

function plan(): YardPlan {
  const cones: YardPlan['cones'] = [], lines: YardPlan['lines'] = [], rings: YardPlan['rings'] = [], arrows: YardPlan['arrows'] = [], words: YardPlan['words'] = [];
  const start = (name: string, s: number, d: number) => { words.push({ name, s, d, w: 15 }); arrows.push([s + 9, d]); };
  // in and out between single cones
  start('슬라롬', -232, 46); for (let k = 0; k < 13; k++) cones.push([-190 + k * 32, 46]);
  // round and round: the grip a tyre has, felt in peace
  words.push({ name: '원 돌기', s: -150, d: 160, w: 17 });
  rings.push({ s: -147, d: 160, r: 29, w: 0.35 });
  for (let k = 0; k < 12; k++) cones.push([-147 + 21 * Math.cos((k / 12) * Math.PI * 2), 160 + 21 * Math.sin((k / 12) * Math.PI * 2)]);
  for (let k = 0; k < 22; k++) { const a = (k / 22) * Math.PI * 2; if (Math.abs(Math.sin(a)) < 0.2 && Math.cos(a) < 0) continue; cones.push([-147 + 38 * Math.cos(a), 160 + 38 * Math.sin(a)]); }
  // gates that swing from side to side
  start('S자', -78, 104); for (let k = 0; k < 8; k++) { const s = -30 + k * 42, d = 104 + (k === 0 ? 0 : k % 2 ? 11 : -11); for (const e of [-5.5, 5.5]) cones.push([s, d + e]); lines.push([s - 0.2, d - 4.9, s + 0.2, d + 4.9, 0]); }
  // full speed, then stop inside the box
  start('급제동', -72, 192);
  for (const [name, m] of [['100', 100], ['50', 50]] as const) { const s = 250 - m; words.push({ name, s, d: 192, w: 7 }); lines.push([s - 6.4, 186, s - 6, 198, 0]); }
  for (const s of [250, 262]) lines.push([s, 187, s + 0.45, 197, 0]); for (const d of [187, 197]) lines.push([250, d - 0.22, 262.45, d + 0.22, 0]);
  for (let k = 0; k <= 7; k++) for (const e of [-7, 7]) cones.push([152 + k * 14, 192 + e]); for (const e of [-3.5, 0, 3.5]) cones.push([268, 192 + e]);
  return { cones, words, lines, rings, arrows };
}
let made: YardPlan | null = null;
export const yardPlan = (): YardPlan => (made ??= plan());
/** the cones in the world */
export const yardCones = (t: Track): { x: number; y: number; z: number }[] => (t.inner ? yardPlan().cones.map(([s, d]) => { const p = t.at(s, d * t.inner); return { x: p.x, y: p.y, z: p.z }; }) : []);
