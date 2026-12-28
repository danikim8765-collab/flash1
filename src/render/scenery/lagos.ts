/** Lagos Altos. Art-directed districts in local metres (east, south), independent of the surveyed road. */
import { Rng } from '../../core/math';
import { type Edge, Pad, Wall } from './barriers';
import { grandstand, standing } from './crowd';
import type { PlantSet } from './foliage';
import { Face } from './geo';
import { bigScreen, cameraTower } from './props';
import { Occ } from './site';
import type { Stage } from './stage';

type Edges = Record<1 | -1, Edge>;

export function planLagos(st: Stage, edges: Edges) {
  const { track, site } = st, L = edges[1], R = edges[-1];
  R.fence.fill(1);
  L.set(L.fence, track.garageOpening.to + 40, track.garageOpening.from - 40, 1);
  R.set(R.kind, 3760, 395, Wall.Concrete);
  for (const [e, a, b] of [[R, 230, 360], [R, 570, 720], [R, 1190, 1450], [L, 1800, 2000], [L, 2440, 2650], [R, 3040, 3260]] as const)
    e.set(e.pad, a, b, Pad.Wrap);
  for (const [e, a, b] of [[R, 365, 425], [L, 2080, 2180], [R, 2280, 2370], [R, 2810, 2920], [L, 3340, 3420]] as const)
    e.set(e.pad, a, b, Pad.Tyres);

  // The garages are on the driver's left. The canopy on the opposite bank
  // follows the changing wall tangent in short, individually supported bays.
  function stand(e: Edge, s: number, width: number, rows: number, cover: boolean, gap: number) {
    const i = track.idx(s), yaw = e.yaw(i), depth = rows * 0.86;
    const x = e.x[i] + e.ox[i] * gap, z = e.z[i] + e.oz[i] * gap;
    const cx = x + e.ox[i] * depth / 2, cz = z + e.oz[i] * depth / 2;
    if (!site.freeBox(cx, cz, yaw, width / 2, depth / 2, Occ.Road)) return;
    const y = e.y[i] - 0.35;
    site.claimBox(cx, cz, yaw, width / 2 + 1, depth / 2 + 1);
    grandstand(st, x, y, z, yaw, width, rows, 'paulista', cover, cover ? 1.55 : 1.16, s);
    const g = st.cellAt(x, z);
    g.frame(x, y, z, yaw);
    g.paint('#8b8980', 0.94).ao(0.48, 0.88).box(0, -8, -depth / 2, width, 8.4, depth, Face.Sides);
    if (cover) {
      g.paint('#ffcf32', 0.52).ao(1).box(0, 1.76, 0.05, width, 0.26, 0.15);
      g.paint('#006b4f', 0.59).box(0, 1.44, 0.05, width, 0.32, 0.15);
    }
  }
  for (let i = 0; i < 10; i++) stand(R, -171 + i * 34, 33.6, 28, true, 4.6);
  for (const [s, w, rows, roof] of [
    [202, 52, 21, false], [274, 60, 22, true], [364, 54, 20, true], [492, 60, 17, false],
    [698, 66, 15, false], [898, 77, 14, false], [1065, 86, 17, true], [1170, 70, 16, true],
    [1320, 68, 16, false], [3130, 48, 12, false], [3580, 68, 15, false], [3870, 78, 19, false], [3960, 80, 20, false],
  ] as const) stand(R, s, w, rows, roof, 9);
  for (const [e, s] of [[L, 207], [R, 427], [L, 1025], [R, 1438], [L, 2080], [R, 2930], [L, 3710], [R, 4028]] as const)
    bigScreen(st, e, s, 13, 6);
  for (const s of [545, 1245, 1820, 2760, 3280]) cameraTower(st, R, s);
  if (st.spec.tier !== 'low') for (const s of [560, 752, 950, 1510, 2870, 3400, 3670])
    standing(st, R, s, 52, 6, 0.67, 6);
}

function skyline(st: Stage) {
  const r = new Rng(417), low = st.spec.tier === 'low';
  for (let k = 0; k < 3; k++) st.propKind('tower' + k, 4700, g => {
    g.paint('#ffffff', k === 1 ? 0.31 : 0.78, k === 1 ? 0.35 : 0.04).ao(0.51, 1);
    g.box(0, -12, 0, 21, 78, 18, Face.Sides, st.atlas.get('bloco' + k));
    g.paint('#c6bcb1').box(0, 66, 0, 21, 0, 18, Face.T);
    if (!low || k === 0) g.box(-2, 66, 1, 10, 4, 8);
  });
  // Groups of apartment slabs share a street grid and a building type. Vary
  // their heights together to give the more distant districts a distinct profile.
  for (let i = 0; i < 92; i++) {
    const a = i * 2.4, radius = r.range(760, 1690), yaw = r.range(-0.7, 0.7);
    const x0 = 270 + radius * Math.sin(a), z0 = -200 + (radius + 145) * Math.cos(a);
    const k = r.int(0, 2), h = r.range(0.48, 1.65), w = r.range(0.76, 1.48);
    for (let j = 0; j < 9; j++) {
      const dx = (j % 3 - 1) * 40, dz = (Math.floor(j / 3) - 1) * 38;
      const x = x0 + dx * Math.cos(yaw) + dz * Math.sin(yaw), z = z0 - dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const y = st.site.ground(x, z), scale = h * r.range(0.7, 1.16), shade = r.range(0.74, 1.16);
      if (y < 18 || (low && j % 3 === 2)) continue;
      st.prop('tower' + k, x, y, z, yaw, w, scale, 1, shade);
    }
  }
}

function neighbourhoods(st: Stage) {
  const { site } = st, low = st.spec.tier === 'low', r = new Rng(927);
  const stucco = ['#f0d4b1', '#d29679', '#ecede1', '#aac8c5'];
  stucco.forEach((colour, k) => st.propKind('casa' + k, low ? 585 : 1640, g => {
    g.paint(colour, 0.93).ao(0.56, 1).box(0, -3, 0, 10, 9, 9, Face.Sides, st.atlas.get('sobrado'));
    if (k < 3) g.paint(k === 1 ? '#954e35' : '#c87249').gable(0, 6, 0, 10, 9, 1.5, 0.35, colour);
    else g.paint('#c8bbae').box(0, 6, 0, 10.4, 0.4, 9.4);
    if (!low && k % 2) g.paint('#455769').cyl(-2, 6.3, 1, 0.89, 1, 1.35, 7);
  }));
  for (const [cx, cz, yaw, cols, rows] of [
    [-200, 174, 0.34, 20, 9], [127, 542, -0.16, 27, 8], [486, 480, 0.54, 24, 8],
    [739, 274, 0.31, 16, 9], [755, -552, -0.55, 17, 9], [482, -860, 0.27, 15, 7],
    [139, -923, -0.38, 25, 8], [-185, -705, 0.81, 16, 9], [-253, -262, 0.21, 11, 22],
  ]) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const dx = (i - cols / 2) * 15, dz = (j - rows / 2) * 18 + 8 * Math.sin(i / 4);
    const x = cx + dx * Math.cos(yaw) + dz * Math.sin(yaw), z = cz - dx * Math.sin(yaw) + dz * Math.cos(yaw);
    const y = site.ground(x, z);
    if (y < 4 || !site.free(x, z, 8) || r.chance(low ? 0.49 : 0.22)) continue;
    site.claim(x, z, 6);
    st.prop('casa' + r.int(0, 3), x, y, z, yaw, r.range(0.88, 1.28), r.range(0.71, 1.72), r.range(0.86, 1.32), r.range(0.72, 1.09));
  }
}

export async function dressLagos(st: Stage, edges: Edges, plants: PlantSet, breathe: () => Promise<void>) {
  skyline(st); await breathe();
  neighbourhoods(st); await breathe();
  const { site } = st, r = new Rng(3250), density = st.spec.density;
  function tree(x: number, z: number, species: string) {
    const y = site.ground(x, z), scale = r.range(0.66, 1.38), v = r.range(0.68, 1.1);
    const radius = species === 'bush' ? 1.6 : 4.3 * scale;
    if (y < 0.6 || !site.free(x, z, radius)) return;
    site.claim(x, z, radius * 0.73);
    st.plant(plants.kinds[species], x, y - 0.24, z, scale, r.range(0, 6.28), [v * r.range(0.61, 1.09), v, v * 0.81], 0, r.range(0.91, 1.18));
  }
  // Keep the middle of the bowl open. Tall groves on the banks and behind
  // the stands, with low scrub along the downhill sight lines.
  for (let i = 0; i < 220; i++) {
    const a = r.range(0, Math.PI * 2), d = r.range(0.85, 1.53);
    const cx = 270 + 416 * d * Math.sin(a), cz = -200 + 561 * d * Math.cos(a);
    const kind = r.pick(['fig', 'fig', 'gum', 'ipe']);
    for (let j = 0; j < 27 * density; j++) tree(cx + r.range(-43, 43), cz + r.range(-35, 35), r.chance(0.72) ? kind : 'bush');
    if (i % 50 === 0) await breathe();
  }
  for (const [side, start, end, kind] of [
    [-1, 315, 530, 'gum'], [-1, 802, 984, 'palm'], [1, 1110, 1280, 'bush'], [-1, 1490, 1630, 'fig'],
    [1, 1770, 1880, 'ipe'], [-1, 1980, 2160, 'bush'], [1, 2460, 2590, 'fig'], [-1, 2860, 2980, 'gum'],
    [-1, 3220, 3415, 'ipe'], [-1, 3650, 3870, 'fig'], [1, 3930, 4070, 'palm'],
  ] as const) {
    const e = edges[side];
    for (let s = start; s < end; s += r.range(3, 7)) {
      const i = st.track.idx(s), d = r.range(10, 31);
      tree(e.x[i] + d * e.ox[i], e.z[i] + d * e.oz[i], kind);
    }
  }
}
