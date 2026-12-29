/**
 * The garage of the loading film and the pit building it stands in, in the garage's own space (plot.ts, HALL): x along the lane, y up, z out of the door.
 * Built from the blocks of the workshop (render/workshop/kit.ts), with the measures and colours the race's pit building has (scenery/pit.ts), so
 * that the door one leaves in the film is the door one comes back to at the stop. Everything printed is on one sheet (paintPrints).
 */
import { drawLogo } from '../data/logos';
import { TEAMS, boardNote, isKorean, wallLine } from '../data/teams';
import type { TeamDef } from '../core/types';
import { LATIN } from '../render/car/livery';
import { PIT_LOOK } from '../render/scenery/pitLook';
import { Kit, S, bend, type Rect, type V3 } from '../render/workshop/kit';
import type { Track } from '../track/track';
import { HALL, type Hall } from './plot';

/** surfaces the workshop does not have: the polished floor, what stands in daylight, its panes, rooms that light themselves, the shutters: those go up with uGap, and the picture on them says how high each point hung when they were down */
export const G = { ...S, floor: 8, facade: 9, glass: 10, lit: 11, day: 12, shut: 13 } as const;
export const ROW = 28;
/** `inside`, `row`: corners up to here are the hall, then the building in front of it; the rest stands on the lane and throws a shadow */
export interface HallSet { rows: Uint8Array; inside: number; row: number; n: number; /** boxes on the floor that take its light: x, z, half width, half depth */ feet: number[]; /** the building along the lane, x from, to; its height */ x0: number; x1: number; top: number }

const A = 1024, at = (x: number, y: number, w: number, h: number): Rect => [x / A, y / A, (x + w) / A, (y + h) / A];
export const PRINT = { board: (i: number) => at((i % 2) * 512, Math.floor(i / 2) * 64, 512, 64), sign: [at(0, 324, 512, 96), at(512, 324, 512, 96)], plate: [at(0, 424, 512, 88), at(512, 424, 512, 88)], mark: [at(0, 516, 200, 200), at(204, 516, 200, 200)], map: at(408, 516, 300, 200), wave: at(712, 516, 300, 200), time: at(0, 720, 300, 200), sky: at(304, 720, 300, 200), tools: at(608, 720, 416, 200), haz: at(0, 924, 512, 24), motto: at(0, 952, 512, 48), label: at(516, 924, 200, 40), ads: at(516, 968, 508, 56) };
/** Noctis is black, and black walls would be holes */
export const wallOf = (t: TeamDef) => (t.id === 'noctis' ? '#241c33' : t.primary);
export const trimOf = (t: TeamDef) => (t.id === 'noctis' ? t.secondary : t.accent);
const inkOf = (t: TeamDef) => (['noctis', 'valdren', 'aurelio', 'zuri', 'mirae'].includes(t.id) ? '#ffffff' : t.id === 'graphen' ? '#14181c' : t.secondary);

/** packs the rows of the kit: place, normal, colour, surface, picture */
function pack(d: Float32Array): Uint8Array {
  const n = d.length / 16, out = new Uint8Array(n * ROW), f = new Float32Array(out.buffer), i8 = new Int8Array(out.buffer), u16 = new Uint16Array(out.buffer);
  for (let i = 0; i < n; i++) {
    const s = i * 16, o = i * ROW, w = o / 4; f[w] = d[s]; f[w + 1] = d[s + 1]; f[w + 2] = d[s + 2]; for (let k = 0; k < 3; k++) i8[o + 12 + k] = Math.round(d[s + 3 + k] * 127); i8[o + 15] = d[s + 15];
    // colours keep their light above one in the fourth byte of the colour: how many times
    const m = Math.max(1, d[s + 6], d[s + 7], d[s + 8]); for (let k = 0; k < 3; k++) out[o + 16 + k] = Math.round(Math.sqrt(Math.max(0, d[s + 6 + k] / m)) * 255); out[o + 19] = Math.min(255, Math.round(m * 16));
    out[o + 20] = Math.round(d[s + 9] * 255); out[o + 21] = Math.round(Math.min(1, d[s + 10]) * 255); out[o + 22] = d[s + 11]; out[o + 23] = Math.round(d[s + 12] * 255); u16[(o + 24) / 2] = Math.round(d[s + 13] * 65535); u16[(o + 26) / 2] = Math.round(d[s + 14] * 65535);
  }
  return out;
}

export function buildHall(t: Track, hall: Hall, team: number, low: boolean): HallSet {
  const k = new Kit(), theme = t.def.theme, look = PIT_LOOK[theme], night = t.def.night, { half: X, door: DO, h: H, depth: D, bay: BAY, slab: H1 } = HALL, feet: number[] = [], both = [-1, 1] as const;
  // ─────────────── the hall
  k.use('#ffffff', .16, 0, G.floor); k.quad([-X, 0, .02], [X, 0, .02], [X, 0, -D], [-X, 0, -D]);
  // its front edge goes down to the lane, which never lies quite as level as the floor
  k.use('#2b2e33', .8, 0, G.facade); k.quad([-X, -.4, .02], [X, -.4, .02], [X, 0, .02], [-X, 0, .02]);
  // side walls: a dark foot, the team's colour above it, a line of light, black up to the ceiling
  for (const s of both) {
    const n = 7, w = (D - .3) / n, on = (z: number, y: number, d = 0) => k.at(s * (X - d), y, z, 0, (-s * Math.PI) / 2); k.shade(0, .6, .5); k.wall = true;
    for (let i = 0; i < n; i++) { const z = -.3 - w * (i + .5); on(z, 0); k.use('#0b0c0e', .5).box(0, .07, 0, w, .14, .08, .01); k.use('#2b2f35', .42, .1).box(0, .66, 0, w - .012, 1.02, .06, .01); k.use('#ffffff', .34, .05, S.team, .9).box(0, 2.26, 0, w - .012, 2.16, .07, .012); k.use('#14161a', .6).box(0, 3.84, 0, w - .012, .90, .05, .01); }
    k.wall = false; k.shade(0, 0, 1); on(-D / 2, 3.37, .05); k.use('#ffffff', .4, 0, S.accent).box(0, 0, 0, D - .4, .035, .05, .006); k.use('#ffffff', .4, 0, S.glow, 1).box(0, -.030, .012, D - .4, .014, .03, .004);
    // the mark of the team, as high as the wall lets it, and the name of whoever drives this car
    const b = s < 0 ? 0 : 1; on(-11.9, 2.26, .042); k.use('#ffffff', .34, .05, S.print); k.quad([-.98, -.98, 0], [.98, -.98, 0], [.98, .98, 0], [-.98, .98, 0], PRINT.mark[b]);
    on(-6.6, 2.62, .042); k.quad([-2.75, -.47, 0], [2.75, -.47, 0], [2.75, .47, 0], [-2.75, .47, 0], PRINT.plate[b]); on(-2.0, 2.62, .042); if (!low) k.quad([-1.3, -.145, 0], [1.3, -.145, 0], [1.3, .145, 0], [-1.3, .145, 0], PRINT.motto);
    // cabinets with a steel top along the back half
    const nC = low ? 5 : 7, cw = 1.0; k.shade(0, .5, .4);
    for (let i = 0; i < nC; i++) { on(-D + 1.25 + i * cw, 0, .34); k.use('#0b0c0e', .6).box(0, .05, -.02, cw - .04, .1, .52, .004); k.use('#e9ecef', .3, .1).box(0, .49, 0, cw - .01, .78, .56, .014); const m = i % 3 === 1 ? 2 : 4; for (let j = 0; j < m; j++) { const h = .72 / m, y = .135 + h * (j + .5); k.use('#ffffff', .26, 0, S.team).box(0, y, .284, cw - .07, h - .018, .02, .006); if (!low) k.use('#c6cbd2', .24, 1).box(0, y + h * .5 - .03, .30, cw - .16, .016, .02, .005); } }
    const cz = -D + 1.25 + (nC - 1) * cw * .5; on(cz, .905, .35); k.use('#b3b9c1', .26, 1).box(0, 0, 0, nC * cw + .06, .04, .62, .01); feet.push(s * (X - .33), cz, .33, (nC * cw) / 2);
    // on it: screens on arms, a case, guns in their cradles, the tool board above
    k.shade(0, 0, 1); for (let i = 0; i < 3; i++) { on(-D + 2.2 + i * 1.05, 1.36, .30); k.use('#0c0d10', .3, .2).box(0, 0, 0, .84, .52, .035, .01); k.use('#ffffff', .2, 0, S.screen).box(0, .002, .019, .80, .48, .003, .001, [PRINT.wave, PRINT.time, PRINT.map][i]); k.use('#3a3f47', .4, .8).box(0, -.34, -.03, .05, .2, .04, .006); }
    on(-D + 6.0, 1.02, .34); k.use('#c3131f', .3, .2).box(0, .02, 0, .46, .22, .28, .03); k.use('#c9ced6', .25, 1).box(0, .15, 0, .24, .03, .03, .008); if (!low) for (let i = 0; i < 3; i++) { on(-D + 6.75 + i * .26, .96, .36); k.use('#17191d', .5).box(0, 0, 0, .15, .07, .26, .012); k.use('#c9ced6', .22, 1).at(s * (X - .36), 1.05, -D + 6.75 + i * .26, 0, 0, (s * Math.PI) / 2).lathe([[0, -.13], [.045, -.13], [.05, .02], [.03, .05], [.03, .13], [0, .13]], 10); }
    // wheels in their blankets, two floors, ready to go on
    const rz = -4.15, nW = 5; k.shade(0, .5, .5); k.at(); k.use('#7b828b', .32, .9); for (const z of [rz - 1.95, rz, rz + 1.95]) { k.box(s * (X - .10), .86, z, .05, 1.7, .05, .006).box(s * (X - .56), .86, z, .05, 1.7, .05, .006); }
    for (const y of [.13, .98]) for (const q of [.16, .50]) k.pipe([[s * (X - q), y, rz - 1.95], [s * (X - q), y, rz + 1.95]], .02, 6); feet.push(s * (X - .33), rz, .31, 1.98);
    for (let f = 0; f < 2; f++) for (let i = 0; i < nW; i++) wheel(k, s * (X - .33), .13 + .36 + .02 + f * .85, rz - 1.56 + i * .78, -s, f ? 1 : (i + (s > 0 ? 1 : 0)) % 3, low);
  }
  // back wall: under each bay its team in lights, cabinets, a rack of electronics, a spare wing on its stand
  k.at(); k.shade(0, .6, .5); k.wall = true; for (let i = 0; i < 6; i++) { const w = (X * 2) / 6, x = -X + w * (i + .5); k.use('#0b0c0e', .5).box(x, .07, -D, w, .14, .10, .01); k.use('#23262c', .42, .1).box(x, 1.75, -D, w - .012, 3.2, .06, .01); k.use('#ffffff', .34, .05, S.team, .9).box(x, 3.82, -D, w - .012, .92, .075, .012); } k.wall = false;
  for (const s of both) {
    const b = s < 0 ? 0 : 1, x = s * BAY; k.shade(0, 0, 1); k.use('#07080a', .25, .4).box(x, 2.55, -D + .07, 5.7, 1.16, .10, .02); k.use('#ffffff', .3, 0, S.screen).box(x, 2.55, -D + .125, 5.56, 1.04, .006, .002, PRINT.sign[b]);
    k.shade(0, .5, .4); for (let i = 0; i < 5; i++) { const cx = x + (i - 2) * 1.02; k.use('#0b0c0e', .6).box(cx, .05, -D + .36, .98, .1, .52, .004); k.use('#e9ecef', .3, .1).box(cx, .49, -D + .38, 1.0, .78, .56, .014); for (let j = 0; j < 4; j++) k.use('#ffffff', .26, 0, S.team).box(cx, .135 + .18 * (j + .5), -D + .665, .94, .16, .02, .006); } k.use('#b3b9c1', .26, 1).box(x, .905, -D + .39, 5.16, .04, .62, .01); feet.push(x, -D + .38, 2.56, .32);
    k.shade(0, 0, 1); k.use('#ffffff', .35, .3, S.print).box(x + s * 1.2, 1.44, -D + .06, 2.1, .92, .02, .004, PRINT.tools); for (let i = 0; i < 2; i++) { k.at(x - s * (.9 + i * .95), 1.32, -D + .5, 0, 0); k.use('#0c0d10', .3, .2).box(0, 0, 0, .84, .52, .035, .01); k.use('#ffffff', .2, 0, S.screen).box(0, .002, .019, .80, .48, .003, .001, i ? PRINT.map : PRINT.time); } k.at();
  }
  // the island between the bays: engineers stand on both sides of it
  k.shade(0, .6, .45); const iz = -10.6, il = 4.6; k.use('#0b0c0e', .5).box(0, .05, iz, .96, .1, il - .1, .006); k.use('#1d2025', .36, .2).box(0, .52, iz, 1.04, .84, il, .02); for (const s of both) k.use('#ffffff', .3, 0, S.team).box(s * .525, .62, iz, .012, .34, il - .3, .004); k.use('#b3b9c1', .24, 1).box(0, .965, iz, 1.12, .045, il + .06, .012); feet.push(0, iz, .54, il / 2);
  k.shade(0, 0, 1); k.use('#3a3f47', .4, .8).box(0, 1.52, iz, .05, 1.1, il - .5, .01); for (const s of both) for (let i = 0; i < 4; i++) { k.at(s * .10, 1.46, iz - 1.65 + i * 1.1, 0, (s * Math.PI) / 2); k.use('#0c0d10', .3, .2).box(0, 0, 0, .98, .6, .04, .01); k.use('#ffffff', .2, 0, S.screen).box(0, 0, .022, .94, .56, .003, .001, [PRINT.wave, PRINT.map, PRINT.time, PRINT.sky][(i + (s > 0 ? 2 : 0)) % 4]); }
  k.at(); for (const s of both) for (let i = 0; i < 4; i++) k.use('#15171b', .5).box(s * .36, 1.0, iz - 1.65 + i * 1.1, .16, .022, .42, .006);
  k.use('#ffffff', .3, .05, S.team).box(0, 2.16, iz, .10, .34, il - .3, .02); for (const s of both) { k.at(s * .055, 2.16, iz, 0, (s * Math.PI) / 2); k.use('#ffffff', .35, 0, S.print); k.quad([-1.4, -.155, 0], [1.4, -.155, 0], [1.4, .155, 0], [-1.4, .155, 0], PRINT.board(team)); } k.at();
  // stacks beside the pillar
  if (!low) { k.shade(0, .5, .5); for (const s of both) for (let i = 0; i < 4; i++) { k.at(s * .40, .2 + i * .385, -1.55, 0, 0, 0); k.use('#ffffff', .75, 0, S.team, .55).lathe([[0, -.19], [.33, -.19], [.365, -.15], [.365, .15], [.33, .19], [0, .19]], 14); k.use('#ffffff', .6, 0, S.accent).lathe([[.366, -.02], [.369, -.02], [.369, .02], [.366, .02]], 14); } k.at(); feet.push(0, -1.55, .76, .36); }
  // ceiling: black, two lines of light over each car, trusses, the boom with its air lines
  k.shade(0, 0, 1); k.use('#0d0f12', .8); k.quad([-X, H, -D], [X, H, -D], [X, H, 0], [-X, H, 0]);
  for (const s of both) for (const q of both) { const x = s * BAY + q * 1.62; k.use('#4a4f57', .4, .8).box(x, 4.13, -7.85, .30, .10, 13.9, .012); k.use('#ffffff', .5, 0, S.lamp); k.quad([x - .11, 4.075, -.95], [x - .11, 4.075, -14.75], [x + .11, 4.075, -14.75], [x + .11, 4.075, -.95]); }
  k.use('#2b2e34', .45, .8); for (const z of low ? [-9, -3.6] : [-12.6, -9, -5.4, -2]) { k.box(0, 4.02, z, X * 2, .06, .07, .01).box(0, 4.24, z, X * 2, .06, .07, .01); if (!low) for (let i = 0; i < 15; i++) k.box(-X + .45 + i * .9, 4.13, z, .035, .2, .03, .004); }
  for (const s of both) {
    const x = s * BAY, P = HALL.park; k.use('#a4aab2', .3, 1); for (const q of both) k.box(x + q * 1.62, 3.3, P + .2, .08, .12, 5.4, .012); for (const z of [-2.2, 2.6]) k.box(x, 3.3, P + z, 3.24, .08, .08, .01); k.use('#3a3f47', .4, .8); for (const q of both) for (const z of [-2.0, 2.4]) k.box(x + q * 1.62, 3.7, P + z, .03, .72, .03, .004);
    for (const q of both) for (const z of [-1.55, 1.95]) { const gx = x + q * 1.62, gz = P + z; k.use('#15171b', .4).box(gx, 3.19, gz, .15, .13, .18, .02); k.use('#ff3a1c', .35); const turns = low ? 7 : 11, m = turns * 8; k.pipe(Array.from({ length: m + 1 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [gx + Math.cos(a) * .06, 3.12 - (i / m) * .55, gz + Math.sin(a) * .06] as V3; }), .0105, 4, false); k.use('#c9ced6', .25, 1).box(gx, 2.47, gz, .09, .20, .09, .02); k.use('#0f1114', .4).box(gx, 2.42, gz + .10, .045, .05, .16, .01).box(gx, 2.34, gz + .15, .04, .14, .05, .01); }
    // power and data for the car, pulled up when the engine runs
    k.step = 1; k.use('#101216', .5); k.pipe(bend([[x, 3.26, P - .1], [x + .10, 2.6, P - .25], [x - .06, 1.75, P - .15], [x, 1.02, P - .42]], 6), .022, 6); k.use('#ffffff', .4, 0, S.team).box(x, 1.02, P - .42, .07, .14, .07, .012); k.step = 0;
  }
  // a stand with a spare nose on the far side of the island, a jack, an extinguisher, cones of cable
  if (!low) for (const s of both) { const x = s * 1.35, z = -14.0; k.shade(0, .6, .5); k.use('#2c3037', .4, .7); for (const q of both) k.pipe([[x + q * .5, .06, z - .4], [x + q * .3, .66, z], [x + q * .5, .06, z + .4]], .02, 6); k.shade(0, 0, 1); k.use('#ffffff', .24, .1, S.team).box(x, .80, z, 1.76, .02, .30, .006).box(x, .87, z - .10, 1.70, .016, .20, .005); for (const q of both) k.use('#ffffff', .3, 0, S.accent).box(x + q * .89, .87, z, .018, .22, .42, .006); k.use('#ffffff', .24, .1, S.team); k.at(x, .92, z - .5, Math.PI / 2, 0, 0).lathe([[0, .72], [.06, .66], [.11, .4], [.15, 0], [.17, -.35], [0, -.35]], 12, true); k.at(); feet.push(x, z, .8, .4); }
  for (const s of both) { k.shade(0, .5, .5); k.use('#c3131f', .3, .1).at(s * .52, .03, -.72).lathe([[0, 0], [.085, 0], [.09, .03], [.09, .42], [.05, .5], [.022, .52], [.022, .58], [0, .58]], 12); k.at(); }
  // the door from inside: lintel with the shutter rolled up in it, jambs, the pillar
  k.shade(0, .8, .6); k.use('#1a1d22', .5, .2).box(0, (DO + H) / 2, -.22, X * 2, H - DO, .44, .02); k.use('#ffffff', .35, .05, S.team).box(0, DO + .03, -.46, X * 2, .10, .06, .01); k.use('#30343a', .4, .6).box(0, 4.0, -.70, X * 2 - .1, .46, .42, .10);
  k.use('#ffffff', .35, .05, S.team).box(0, 1.94, -.25, .72, 3.52, .52, .03); k.use('#101216', .5).box(0, .09, -.25, .76, .18, .56, .02); k.use('#ffffff', .4, 0, S.print); for (const s of both) { k.at(s * .364, .55, -.25, 0, (s * Math.PI) / 2); k.quad([-.24, -.05, 0], [.24, -.05, 0], [.24, .05, 0], [-.24, .05, 0], PRINT.haz); } k.at(); k.at(0, 2.7, -.514, 0, Math.PI); k.quad([-.3, -.3, 0], [.3, -.3, 0], [.3, .3, 0], [-.3, .3, 0], PRINT.mark[0]); k.at();
  for (const s of both) k.use('#ffffff', .35, .05, S.team).box(s * (X - .07), DO / 2, -.16, .16, DO, .32, .02);
  // a shutter in each door, and beside it the box with the buttons
  k.shade(0, 0, 1); for (const s of both) { const a = s * .34, b = s * (X - .10), l = Math.min(a, b), r = Math.max(a, b); k.use('#ffffff', .42, .35, G.shut); k.quad([l, 0, -.20], [r, 0, -.20], [r, DO + .04, -.20], [l, DO + .04, -.20], [0, 1, 1, 0]); }
  for (const s of both) { k.use('#e2b714', .4, .1).box(s * (X - .10), 1.24, -1.0, .10, .26, .16, .015); for (const [y, c] of [[1.30, '#2fbf5a'], [1.18, '#d8281c']] as const) k.use(c, .3).box(s * (X - .16), y, -1.0, .03, .055, .055, .01); }
  const inside = k.tris * 3;

  // ─────────────── the building in front of it: the doors of all ten, with their names over them
  const p = t.pit, L = t.length, rel = (s: number) => (s - hall.s + L * 1.5) % L - L / 2, W = rel(p.boxS[1]) - rel(p.boxS[0]), HU = look.upperH, r0 = t.garageOpening.from - t.rel(hall.s), r1 = t.garageOpening.to - t.rel(hall.s), g = hall.side, far: number[] = [];
  const lay = (x: number) => { const q = t.at((hall.s + x * 1 + L) % L, p.side * p.garageD); return ((q.x - hall.x) * hall.lx + (q.z - hall.z) * hall.lz) * g; };
  TEAMS.forEach((q, i) => {
    const u = rel(p.boxS[i]), mid = lay(u), y0 = t.at(p.boxS[i], p.side * p.garageD).y - (hall.y + hall.slope * mid * g), own = i === team, lo = Math.max(r0, u - W / 2) - u, hi = Math.min(r1, u + W / 2) - u, a = g > 0 ? lo : -hi, b = g > 0 ? hi : -lo, wall = wallOf(q), trim = trimOf(q), PW = 3.4; far.push(mid);
    k.at(mid, y0, 0); k.shade(0, 2.2, .72); const f = (x: number, y: number, w: number, h: number, z = 0) => k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]);
    // cheeks in the colour of the team, the wall of the country beyond them, glass in it
    k.use(look.wall, .8, 0, G.facade); f(0, DO, X * 2, H1 - DO); for (const s of both) { k.use(wall, .45, .05, G.facade); f(s * (X + PW / 2), -1, PW, H1 + 1, .02); k.use(trim, .5, 0, G.facade); f(s * (X + .12), -1, .16, H1 + 1, .04); const e = s < 0 ? a : b, w = Math.abs(e) - X - PW; if (w > .2) { const c = s * (X + PW + w / 2), n = Math.max(1, Math.floor(w / 4.2)), m = w / n; k.use(look.wall, .82, 0, G.facade); f(c, -1, w, 1.15); f(c, 3.35, w, H1 - 3.35); for (let j = 0; j < n; j++) { const cx = s * (X + PW + m * (j + .5)); k.use(look.wall, .82, 0, G.facade); for (const z of both) f(cx + z * (m / 2 - .15), .15, .3, 3.2); k.use('#8fa4b4', .1, .2, G.glass); f(cx, .15, m - .6, 3.2, -.12); if (!low) { k.use('#3b4148', .5, .4, G.facade); for (const z of [-.25, 0, .25]) f(cx + z * (m - .6), .15, .05, 3.2, -.10); } } } }
    // name over the door
    k.shade(0, 0, 1); k.use(look.dark, .6, 0, G.facade).box(0, 4.56, .08, 12.8, 1.64, .14, .0); k.use('#ffffff', .4, 0, G.day); k.quad([-6.3, 3.78, .16], [6.3, 3.78, .16], [6.3, 5.33, .16], [-6.3, 5.33, .16], PRINT.board(i));
    // slab, terrace, rooms above, rail
    const w = b - a, c = (a + b) / 2; k.use(look.trim, .7, 0, G.facade).box(c, H1 + .175 + .66, -.9, w, .35, 5.4, 0); k.use(wall, .5, 0, G.facade); f(c, H1 + .62, w - .2, .42, 1.81);
    const n2 = Math.max(3, Math.round(w / (low ? 9 : 5.2))), m2 = w / n2, up = H1 + 1.0; k.use(look.wall, .8, 0, G.facade); for (let j = 0; j <= n2; j++) k.box(a + m2 * j, up + (HU - .6) / 2, -2.4, .45, HU - .6, .4, 0); k.use(night || theme === 'desert' ? '#ffdca6' : '#9fb4c4', .1, .3, G.glass); f(c, up, w, HU - .6, -2.5); k.use(look.wall, .8, 0, G.facade).box(c, H1 + HU - .05, -4.4, w, .9, 4.4, 0); k.use(look.roof, .7, 0, G.facade).box(c, H1 + HU + .62, -3.4, w, .28, 8.2, 0); k.use('#cfd6dc', .35, .6, G.facade).box(c, H1 + 2.05, .85, w, .05, .05, 0); if (!low) for (let v = a + 1.3; v < b; v += 2.6) k.box(v, H1 + 1.5, .85, .05, 1.08, .05, 0);
    if (own) return;
    // the others are open too: bright rooms, nobody has to look into them for long
    const B = -6.4; k.use('#70767e', .3, 0, G.lit, .55); k.quad([-X, .02, 0], [X, .02, 0], [X, .02, B], [-X, .02, B]); k.use('#30353b', .5, 0, G.lit, .9); f(0, 0, X * 2, DO, B); k.use(wall, .5, 0, G.lit, .9); f(0, 1.2, X * 2, 2.5, B + .02); for (const s of both) { k.use(wall, .5, 0, G.lit, .7); const A0: V3 = [s * X, 0, s < 0 ? 0 : B], A1: V3 = [s * X, 0, s < 0 ? B : 0]; k.quad(A0, A1, [A1[0], DO, A1[2]], [A0[0], DO, A0[2]]); k.use('#1a1d22', .5, 0, G.lit, .8).box(s * 3.4, .6, B + .5, 4.6, 1.1, .7, 0); k.use('#ffffff', .2, 0, S.screen); f(s * 3.4, 1.7, 1.6, .9, B + .1); k.use('#ffffff', .5, 0, S.lamp); k.quad([s * 3.4 - .1, DO - .05, -.4], [s * 3.4 - .1, DO - .05, B + .3], [s * 3.4 + .1, DO - .05, B + .3], [s * 3.4 + .1, DO - .05, -.4]); }
    k.use('#14161a', .7, 0, G.lit); k.quad([-X, DO, B], [X, DO, B], [X, DO, 0], [-X, DO, 0]); k.use(look.wall, .8, 0, G.facade).box(0, DO / 2, -.25, .7, DO, .5, 0);
  });
  k.at(); const row = k.tris * 3;

  // ─────────────── on the pit wall: a stand for each team, its people with their backs to us
  const zs = p.garageD - p.wallD - .5; TEAMS.forEach((q, i) => {
    const mid = far[i], y0 = t.at(p.boxS[i], p.side * (p.wallD + .5)).y - (hall.y + hall.slope * mid * g), near = Math.abs(i - team) < 2, wall = wallOf(q); if (low && Math.abs(i - team) > 3) return; k.at(mid, y0, zs); k.shade(0, .5, .7);
    k.use('#22262c', .6, .3, G.facade).box(0, .17, 0, 5.4, .35, .85, .0); for (const s of both) k.box(s * 2.6, 1.5, -.3, .1, 2.35, .1, 0); k.use(wall, .4, .05, G.facade).box(0, 2.7, .05, 5.8, .16, 1.5, near ? .03 : 0).box(0, 2.48, -.68, 5.8, .36, .06, 0); k.use('#ffffff', .4, 0, G.day); k.quad([1.3, 2.33, -.72], [-1.3, 2.33, -.72], [-1.3, 2.63, -.72], [1.3, 2.63, -.72], PRINT.board(i));
    k.shade(0, 0, 1); k.use('#15181d', .5, 0, G.facade).box(0, 1.09, .3, 5.0, .08, .4, 0); for (let j = -2; j <= 2; j++) { const x = j * .95; k.use('#0c0f13', .4, 0, G.facade).box(x, 1.5, .46, .86, .56, .06, near ? .01 : 0); k.use('#ffffff', .2, 0, S.screen); const r = [PRINT.wave, PRINT.time, PRINT.map, PRINT.sky][(j + 4) % 4]; k.quad([x + .39, 1.25, .425], [x - .39, 1.25, .425], [x - .39, 1.75, .425], [x + .39, 1.75, .425], r); }
    if (!low || near) for (let j = -2; j <= 2; j++) { const x = j * .95 + .06 * ((i * 3 + j * 5) % 3), z = -.16; k.use('#101216', .6, 0, G.facade).box(x, .82, z, .36, .06, .34, .01).box(x, .56, z, .06, .5, .06, 0); k.use(j % 2 ? '#e9ecef' : wall, .8, 0, G.facade); k.at(mid + x, y0 + .84, zs + z).lathe([[.10, 0], [.17, .06], [.17, .22], [.205, .44], [.12, .54], [.05, .57]], near ? 10 : 7, true); k.use(['#8d5b3f', '#c68c68', '#e0ac86'][(i + j + 6) % 3], .7, 0, G.facade).lathe([[.05, .56], [.095, .66], [.09, .76], [.04, .82]], near ? 9 : 6, true); k.use('#14161a', .5, 0, G.facade).lathe([[.10, .70], [.105, .75], [.075, .83], [0, .85]], near ? 9 : 6, true); for (const s of both) k.use(j % 2 ? '#e9ecef' : wall, .8, 0, G.facade).at(mid + x + s * .2, y0 + 1.22, zs + z + .08, 1.0).box(0, -.1, .1, .085, .3, .09, .03); k.at(mid, y0, zs); }
  });
  // cones and a barrier post where the lane is painted
  k.at(); const all = pack(k.rows()); return { rows: all, inside, row, n: k.tris * 3, feet: feet.slice(0, 48), x0: g > 0 ? r0 : -r1, x1: g > 0 ? r1 : -r0, top: H1 + HU + .6 };
}
/** a wheel under its electric blanket, its face to the room */
function wheel(k: Kit, x: number, y: number, z: number, face: number, comp: number, low: boolean) {
  k.at(x, y, z, 0, 0, (-face * Math.PI) / 2); const n = low ? 12 : 18; k.use('#ffffff', .8, 0, S.team, .62).lathe([[.30, -.2], [.355, -.19], [.365, -.13], [.365, .13], [.345, .185]], n, true); k.use('#0c0d0f', .6).lathe([[.345, .186], [.30, .195], [.235, .175]], n); k.use(['#ff3b30', '#ffd60a', '#f2f4f7'][comp], .55, 0, S.plain, .8).lathe([[.315, .196], [.285, .197]], n); k.use('#33373d', .35, .8).lathe([[.235, .176], [.21, .12], [.06, .10], [.05, .15], [0, .15]], n); k.use('#ffffff', .4, 0, S.accent).lathe([[.05, .152], [0, .156]], 10); k.at();
}

/** everything printed or shown on a screen in this garage and along the lane. `teams`: whose bays, by the sides x < 0 and x > 0 of the hall; with the drivers */
export function paintPrints(c: OffscreenCanvasRenderingContext2D, k: number, teams: { team: TeamDef; seat: number }[], own: TeamDef, t: Track) {
  const KO = '"Flash Korean", "Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#0a0b0d'; c.fillRect(0, 0, A, A); c.textBaseline = 'middle';
  const box = (r: Rect, f: (w: number, h: number) => void) => { c.save(); c.translate(r[0] * A, r[1] * A); const w = (r[2] - r[0]) * A, h = (r[3] - r[1]) * A; c.beginPath(); c.rect(0, 0, w, h); c.clip(); f(w, h); c.restore(); };
  const text = (s: string, x: number, y: number, max: number, px: number, col: string, o: { font?: string; w?: number; align?: CanvasTextAlign; stretch?: string } = {}) => { c.fillStyle = col; c.textAlign = o.align ?? 'left'; (c as unknown as { fontStretch: string }).fontStretch = o.stretch ?? 'normal'; do c.font = `${o.w ?? 900} ${px}px ${o.font ?? LATIN}`; while (c.measureText(s).width > max && --px > 8); c.fillText(s, x, y); };
  TEAMS.forEach((q, i) => box(PRINT.board(i), (w, h) => { const fg = inkOf(q); c.fillStyle = wallOf(q); c.fillRect(0, 0, w, h); c.fillStyle = trimOf(q); c.fillRect(0, h - 5, w, 5); drawLogo(c as unknown as CanvasRenderingContext2D, q.id, 14, 7, 46, { primary: fg, secondary: q.secondary, accent: q.accent }, fg); text(q.name, 74, h * .47, 250, 44, fg, { stretch: 'expanded' }); const ko = isKorean(q); text(boardNote(q), w - 16, h * .47, 140, ko ? 27 : 21, fg, { font: ko ? KO : LATIN, w: 800, align: 'right' }); }));
  teams.forEach(({ team: q, seat }, b) => {
    const d = q.drivers[seat] ?? q.drivers[0], dark = wallOf(q), fg = inkOf(q);
    box(PRINT.sign[b], (w, h) => { c.fillStyle = '#060709'; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, q.ui + '66'); g.addColorStop(.55, q.ui + '18'); g.addColorStop(1, q.ui + '00'); c.fillStyle = g; c.fillRect(0, 0, w, h); drawLogo(c as unknown as CanvasRenderingContext2D, q.id, 22, 14, 68, { primary: q.ui, secondary: q.secondary === '#15171c' ? '#f7f6f2' : q.secondary, accent: q.accent }); text(q.name, 108, h * .53, 380, 62, '#f7f6f2', { stretch: 'expanded' }); });
    // the wall itself is painted in the shade of the team; this is only what is printed on it
    box(PRINT.mark[b], (w, h) => { c.fillStyle = dark; c.fillRect(0, 0, w, h); drawLogo(c as unknown as CanvasRenderingContext2D, q.id, 14, 14, w - 28, { primary: fg, secondary: fg, accent: trimOf(q) === dark ? fg : trimOf(q) }); });
    box(PRINT.plate[b], (w, h) => { c.fillStyle = dark; c.fillRect(0, 0, w, h); text(String(d.number), 8, h * .55, 150, 84, trimOf(q) === dark ? fg : trimOf(q), { stretch: 'expanded' }); const x = String(d.number).length > 1 ? 168 : 96; text(d.last.toUpperCase(), x, h * .40, w - x - 8, 46, fg, { stretch: 'expanded' }); text(`${d.first}  ·  ${isKorean(q) ? d.nameKo : d.nat}`, x + 2, h * .80, w - x - 8, 20, fg, { w: 700 }); });
  });
  const line = (y: number, h: number, col: string, s: number, W: number) => { c.strokeStyle = col; c.lineWidth = 2.2; c.beginPath(); for (let x = 0; x <= W; x += 3) { const q = (x / W) * 17 + s, v = Math.max(0, Math.min(1, .5 + .42 * Math.sin(q) + .3 * Math.sin(q * 2.7 + s) + .12 * Math.sin(q * 7))); if (x) c.lineTo(x, y + h * (1 - v)); else c.moveTo(x, y + h * (1 - v)); } c.stroke(); };
  box(PRINT.map, (w, h) => { // the circuit that waits outside
    c.fillStyle = '#081019'; c.fillRect(0, 0, w, h); let a = 1e9, b = -1e9, e = 1e9, f = -1e9; for (let i = 0; i < t.n; i += 8) { a = Math.min(a, t.x[i]); b = Math.max(b, t.x[i]); e = Math.min(e, t.z[i]); f = Math.max(f, t.z[i]); }
    const turn = f - e > (b - a) * 1.05, sw = turn ? f - e : b - a, sh = turn ? b - a : f - e, q = Math.min((w - 40) / sw, (h - 62) / sh); c.beginPath(); for (let i = 0; i <= t.n; i += 6) { const j = i % t.n, u = turn ? t.z[j] - (e + f) / 2 : t.x[j] - (a + b) / 2, v = turn ? t.x[j] - (a + b) / 2 : -(t.z[j] - (e + f) / 2); c.lineTo(w / 2 + u * q, h / 2 + 14 + v * q); } c.closePath(); c.lineJoin = 'round'; c.strokeStyle = '#25405c'; c.lineWidth = 9; c.stroke(); c.strokeStyle = '#eef3f8'; c.lineWidth = 3.4; c.stroke(); c.fillStyle = own.ui; c.beginPath(); c.arc(w / 2 + (turn ? t.z[0] - (e + f) / 2 : t.x[0] - (a + b) / 2) * q, h / 2 + 14 + (turn ? t.x[0] - (a + b) / 2 : -(t.z[0] - (e + f) / 2)) * q, 7, 0, 7); c.fill(); text(t.def.name, 12, 20, w - 24, 22, '#f7f6f2');
  });
  box(PRINT.wave, (w, h) => { c.fillStyle = '#070b12'; c.fillRect(0, 0, w, h); c.strokeStyle = '#152033'; c.lineWidth = 1; for (let x = 0; x < w; x += 25) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } line(10, 58, '#f7f6f2', 1, w); line(76, 50, own.ui, 4, w); line(134, 50, '#ff3d14', 9, w); });
  box(PRINT.time, (w, h) => { c.fillStyle = '#060a10'; c.fillRect(0, 0, w, h); TEAMS.slice(0, 8).forEach((q, i) => { const me = q.id === own.id; c.fillStyle = me ? '#f7f6f2' : '#101a2a'; c.fillRect(8, 8 + i * 23.4, w - 16, 21); c.fillStyle = q.ui; c.fillRect(8, 8 + i * 23.4, 6, 21); text(String(i + 1), 22, 19.5 + i * 23.4, 24, 15, me ? '#0b0d11' : '#c9d3e2'); text(q.drivers[0].code, 50, 19.5 + i * 23.4, 60, 15, me ? '#0b0d11' : '#eef3f8'); text(i ? '+' + (i * .412).toFixed(3) : '1:18.402', w - 16, 19.5 + i * 23.4, 90, 15, me ? '#0b0d11' : '#c9d3e2', { align: 'right' }); }); });
  box(PRINT.sky, (w, h) => { c.fillStyle = '#071018'; c.fillRect(0, 0, w, h); for (let r = 3; r > 0; r--) { c.strokeStyle = '#17324a'; c.lineWidth = 1.5; c.beginPath(); c.arc(w / 2, h / 2, r * 30, 0, 7); c.stroke(); } for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 16 + ((i * 37) % 76); c.fillStyle = ['#1f7fd0', '#25c46a', '#f0c21a'][i % 3] + 'aa'; c.beginPath(); c.arc(w / 2 + Math.cos(a) * r * 1.4, h / 2 + Math.sin(a) * r * .9, 6 + (i % 4) * 3, 0, 7); c.fill(); } text('RADAR', 12, 20, 120, 18, '#c9d3e2'); });
  box(PRINT.tools, (w, h) => {
    c.fillStyle = '#1d2026'; c.fillRect(0, 0, w, h); c.fillStyle = '#0d0f12'; for (let y = 9; y < h; y += 13) for (let x = 9; x < w; x += 13) c.fillRect(x - 1.4, y - 1.4, 2.8, 2.8);
    const steel = ['#eef1f5', '#aab0b9', '#cfd4da']; for (let i = 0; i < 9; i++) { const x = 26 + i * 20, l = 160 - i * 11, r = 9 - i * .5; c.fillStyle = steel[i % 3]; c.fillRect(x - r * .36, 20, r * .72, l - 18); c.beginPath(); c.arc(x, 20, r, 0, 7); c.arc(x, 20, r * .5, 0, 7, true); c.fill(); c.beginPath(); c.arc(x, l, r * 1.1, 2.3, 7.1); c.fill(); }
    for (let i = 0; i < 6; i++) { const x = 226 + i * 20; c.fillStyle = i % 2 ? '#ff3d14' : own.ui; c.fillRect(x - 6, 16, 12, 52); c.fillStyle = steel[1]; c.fillRect(x - 2, 68, 4, 56 - i * 5); } for (let i = 0; i < 2; i++) { const x = 362 + i * 30; c.fillStyle = steel[0]; c.fillRect(x - 3, 30, 6, 130); c.fillRect(x - 13, 18, 26, 20); } c.strokeStyle = steel[2]; c.lineWidth = 4; for (let i = 0; i < 6; i++) { const x = 222 + i * 20; c.beginPath(); c.moveTo(x, 142); c.lineTo(x, 184 - i * 3); c.lineTo(x + 10, 184 - i * 3); c.stroke(); }
  });
  box(PRINT.haz, (w, h) => { c.fillStyle = '#f2c417'; c.fillRect(0, 0, w, h); c.fillStyle = '#14161a'; for (let x = -h; x < w; x += 24) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + h, 0); c.lineTo(x + h + 12, 0); c.lineTo(x + 12, h); c.fill(); } });
  box(PRINT.motto, (w, h) => { c.fillStyle = wallOf(own); c.fillRect(0, 0, w, h); text(wallLine(own), w / 2, h * .54, w - 20, 32, inkOf(own), { font: isKorean(own) ? KO : LATIN, w: 800, align: 'center' }); });
  box(PRINT.label, (w, h) => { c.fillStyle = '#e8ebef'; c.fillRect(0, 0, w, h); text('F1-07', 10, h * .54, 100, 26, '#15171b'); });
  box(PRINT.ads, (w, h) => { c.fillStyle = '#f7f6f2'; c.fillRect(0, 0, w, h); text('FLASH ONE', w / 2, h * .55, w - 20, 44, '#15171b', { align: 'center', stretch: 'expanded' }); });
}
