/**
 * The power unit under the engine cover, in car space. Five engines, and from one to the next something you can point at changes:
 *  0  cast black, plain steel pipes, a small turbo
 *  1  the quick turbo: machined heads, a huge polished snail
 *  2  the one that revs: red heads, tall open trumpets, titanium pipes blued by the heat
 *  3  low friction: everything coated blue and polished, gold foil
 *  4  works: carbon airbox, gold heads, everything wrapped, pipes that glow
 */
import * as THREE from 'three';
import { bend, Kit, S, type V3 } from './kit';

const both = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
/** `bare`: off the car, without the tray and the bulkhead */
export function unitGeometry(engine: number, bare = false): THREE.BufferGeometry {
  const k = new Kit(), L = [0, 1, 2, 2, 3][engine], steel = '#8f949b', alu = '#b9bec6', black = '#101216';
  k.shade(.05, .5, .35);
  // tray and bulkhead: what the unit is bolted to
  k.step = 0; if (!bare) k.use('#0c0d10', .55, .1).box(0, .055, -1.0, .60, .02, 1.75, .004).box(0, .38, -.235, .62, .56, .02, .006);
  if (!bare) k.use(L > 1 ? '#d9a441' : '#20242b', L > 1 ? .28 : .5, L > 1 ? 1 : .2); if (!bare) for (let i = 0; i < 5; i++) k.box(-.22 + i * .11, .45, -.252, .102, .36, .012, .005);
  // gearbox: a carbon case with ribs, the pick-ups of the suspension
  k.use('#17191d', .34, .25); const sec = [[-1.0, .165, .44], [-1.25, .135, .38], [-1.55, .105, .33], [-1.92, .085, .30]];
  for (let i = 1; i < sec.length; i++) { const [z0, w0, h0] = sec[i - 1], [z1, w1, h1] = sec[i], y = .13, a: V3[] = [[-w0, y, z0], [w0, y, z0], [w0, y + h0, z0], [-w0, y + h0, z0]], b: V3[] = [[-w1, y, z1], [w1, y, z1], [w1, y + h1, z1], [-w1, y + h1, z1]]; k.quad(a[3], a[2], b[2], b[3]); k.quad(a[2], a[1], b[1], b[2]); k.quad(a[0], a[3], b[3], b[0]); }
  k.use(steel, .32, 1); for (const [z, w, h] of [[-1.13, .152, .41], [-1.4, .12, .355], [-1.72, .096, .316]]) { k.box(0, .13 + h, z, w * 2, .016, .03, .004); both((s) => k.box(s * w, .13 + h / 2, z, .014, h, .03, .004)); }
  k.use('#c98b2d', .3, 1); both((s) => k.at(s * .10, .47, -1.33, 0, 0, Math.PI / 2).lathe([[0, -.035], [.034, -.035], [.034, .035], [0, .035]], 14)); k.at();
  k.use(alu, .3, 1); both((s) => { k.pipe([[s * .10, .50, -1.33], [s * .20, .40, -1.47]], .011, 8); k.pipe([[s * .13, .33, -1.52], [s * .30, .30, -1.56]], .013, 8); k.pipe([[s * .13, .44, -1.18], [s * .34, .37, -1.5]], .012, 8); });

  // ── block: sump, crankcase, two banks at ninety degrees
  k.step = 1; k.use(black, .52, .5).box(0, .17, -.62, .34, .18, .68, .02); k.use('#23262c', .45, .7).box(0, .29, -.62, .30, .10, .66, .012);
  const head = [['#1b1d21', .62, .2], ['#8b919b', .30, 1], engine === 3 ? ['#2f6bff', .24, .55] : ['#c3131f', .34, .15], ['#e0a92e', .2, 1]][L] as [string, number, number];
  both((s) => {
    k.at(s * .155, .40, -.62, 0, 0, -s * Math.PI / 4); k.use('#2a2d33', .5, .75).box(0, -.02, 0, .16, .15, .60, .01);
    k.use(steel, .35, 1); for (let i = 0; i < 4; i++) k.box(0, -.02, -.255 + i * .17, .175, .035, .018, .003);
    // cam cover with its ribs and bolts
    k.use(...head).box(0, .082, 0, .172, .058, .60, .018); for (let i = 0; i < 3; i++) k.box(0, .114, -.19 + i * .19, .098, .014, .13, .005);
    k.use('#dfe3e8', .22, 1); for (let i = 0; i < 5; i++) both((q) => k.at(s * .155, .40, -.62, 0, 0, -s * Math.PI / 4).box(q * .074, .113, -.27 + i * .135, .015, .012, .015, .003));
    k.at();
    // coils and their loom
    k.use(L > 2 ? '#0d0e11' : '#17191d', .4); for (let i = 0; i < 3; i++) k.at(s * .155, .40, -.81 + i * .19, 0, 0, -s * Math.PI / 4).box(0, .133, 0, .034, .034, .05, .008); k.at();
    k.use('#ff7a18', .42).pipe(bend([[s * .245, .50, -.36], [s * .262, .505, -.55], [s * .258, .50, -.78], [s * .2, .47, -.95]], 5), .008, 7);
  });

  // ── intake: a log on the short engine, trumpets, at last one airbox in carbon
  k.step = 2;
  if (L < 3) {
    const top = L === 0 ? .555 : engine === 2 ? .645 : .60; k.use(L === 0 ? '#25282e' : '#d5d9df', L === 0 ? .5 : .16, L === 0 ? .4 : 1);
    both((s) => { for (let i = 0; i < 3; i++) { const z = -.80 + i * .18; k.pipe(bend([[s * .095, .455, z], [s * .085, .50, z], [s * .045, top - .02, z]], 4), L === 0 ? .024 : .029, 10, false); } });
    k.at(0, top, -.62, Math.PI / 2); k.lathe([[0, -.32], [.045, -.32], [.066, -.29], [.066, .27], [.05, .31], [0, .31]], 18); k.at();
    if (L > 0) { k.use('#ff3d14', .3); for (const z of [-.86, -.62, -.38]) k.at(0, top, z, Math.PI / 2).lathe([[.067, -.012], [.073, -.008], [.073, .008], [.067, .012]], 18); k.at(); }
  } else {
    k.use('#0f1114', .22, .35).box(0, .60, -.60, .22, .13, .62, .035); k.use('#e0a92e', .2, 1).box(0, .668, -.60, .15, .006, .50, .002); both((s) => k.box(s * .112, .60, -.60, .006, .05, .46, .002));
    k.use('#17191d', .3, .3); both((s) => { for (let i = 0; i < 3; i++) k.pipe(bend([[s * .10, .46, -.80 + i * .18], [s * .10, .52, -.80 + i * .18], [s * .07, .57, -.80 + i * .18]], 4), .033, 10, false); });
  }
  // the duct from the airbox down to it
  k.use('#0d0e11', .5, .1).pipe(bend([[0, .80, -.262], [0, .77, -.29], [0, .69, -.32], [0, L === 3 ? .63 : .57, -.34]], 4), (q) => .085 - .03 * q, 14); k.use(alu, .25, 1).at(0, .805, -.262, Math.PI / 2 - .5).lathe([[.078, -.008], [.092, -.008], [.092, .008], [.078, .008]], 18); k.at();

  // ── turbo: compressor snail, turbine snail behind it, waste gate
  k.step = 3; const R = [.082, .128, .090, .104, .118][engine], tz = -.99, ty = .505;
  const snail = (z: number, r: number, dir: number, w: number) => {
    const pts: V3[] = Array.from({ length: 25 }, (_, i) => { const a = -.6 + dir * (i / 24) * 5.9, q = r * (.80 + .30 * (i / 24)); return [Math.cos(a) * q, ty + Math.sin(a) * q, z] as V3; });
    k.pipe(pts, (q) => w * (.42 + .58 * q), 12); k.at(0, ty, z, Math.PI / 2).lathe([[0, -.03], [r * .72, -.03], [r * .80, 0], [r * .72, .03], [0, .03]], 22); k.at();
  };
  k.use(L === 0 ? '#54585f' : '#dadee4', L === 0 ? .42 : .15, 1); snail(tz + .055, R, 1, R * .44);
  k.use(['#3b2a22', '#6f6a66', '#8d5a3c', '#a8652e'][L], .42, .9, S.heat); snail(tz - .07, R * .92, -1, R * .46);
  k.use('#0b0c0e', .4, .3).at(0, ty, tz + .09, Math.PI / 2).lathe([[R * .46, 0], [R * .52, .016], [R * .42, .02], [R * .36, 0], [0, -.012]], 20); k.at();
  k.use('#e9ecf0', .2, 1); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; k.at(Math.cos(a) * R * .2, ty + Math.sin(a) * R * .2, tz + .088, 0, 0, a).box(0, 0, 0, R * .34, .004, .012, .001); } k.at();
  // charge pipes down into the pods
  k.use(L < 2 ? '#2a2e35' : '#d5d9df', L < 2 ? .45 : .16, L < 2 ? .3 : 1); both((s) => k.pipe(bend([[s * R * .9, ty - .03, tz + .05], [s * .19, .40, -.95], [s * .27, .33, -.84], [s * .33, .27, -.70]], 5), .031, 12, false));
  k.use(L < 1 ? '#15171b' : '#2f6bff', .4); both((s) => k.pipe([[s * .20, .392, -.94], [s * .23, .368, -.905]], .037, 12, false));

  // ── exhaust: three pipes a side sweep back into the turbine, one goes out
  k.step = 4; const pipe = [['#6d625a', .46], ['#cfd2d6', .55], ['#b08a72', .26], ['#d8a23a', .3]][L] as [string, number];
  both((s) => {
    for (let i = 0; i < 3; i++) {
      const z = -.44 - i * .18, d = i * .021; k.use(pipe[0], pipe[1], .95, S.heat);
      k.pipe(bend([[s * .232, .345, z], [s * (.292 - d * .3), .335 - d, z - .03], [s * (.296 - d), .345 + d * .6, z - .13], [s * (.262 - d), .40 + d * .5, -.93 + d], [s * .13, .47 + d * .3, tz - .05 - d]], 6), .0235, 10, false);
      k.use('#dfe3e8', .25, 1).at(s * .238, .345, z, 0, 0, s * Math.PI / 2).lathe([[0, -.006], [.036, -.006], [.036, .006], [0, .006]], 12); k.at();
    }
  });
  k.use(pipe[0], pipe[1], .95, S.heat).pipe(bend([[0, ty, tz - .11], [0, .485, -1.3], [0, .45, -1.6], [0, .428, -1.93]], 6), (q) => .058 - .008 * q, 16, false);
  k.use('#dfe3e8', .22, 1); for (const z of [-1.2, -1.62]) k.at(0, .428 + (1.93 + z) * .075, z, Math.PI / 2).lathe([[.05, -.014], [.066, -.01], [.066, .01], [.05, .014]], 20); k.at();
  if (L > 1) { k.use('#d9a441', .26, 1); k.at(0, .40, -1.42).box(0, 0, 0, .17, .012, .46, .004); k.at(); }

  // ── looms, battery cable, bottles
  k.step = 5; k.use('#ff7a18', .4); both((s) => k.pipe(bend([[s * .20, .16, -.27], [s * .30, .15, -.42], [s * .305, .16, -.70], [s * .24, .19, -.98], [s * .17, .24, -1.12]], 5), .015, 8));
  k.use('#15171b', .55); k.pipe(bend([[.15, .72, -.27], [.13, .66, -.36], [.135, .56, -.50], [.12, .55, -.75], [.13, .52, -.90]], 5), .010, 7); k.pipe(bend([[-.16, .70, -.27], [-.14, .62, -.36], [-.13, .565, -.52], [-.125, .55, -.78]], 5), .010, 7);
  if (L > 0) { k.use('#2f6bff', .35, .2); k.pipe(bend([[-.20, .58, -.27], [-.22, .55, -.36], [-.235, .535, -.6], [-.2, .5, -.86]], 5), .008, 7); }
  k.use(L > 1 ? '#c3131f' : '#30343b', .35, .4).at(-.255, .30, -1.02).lathe([[0, 0], [.04, .004], [.046, .02], [.046, .13], [.03, .155], [0, .158]], 14, true); k.use(alu, .25, 1).lathe([[0, .158], [.02, .158], [.02, .178], [0, .178]], 10); k.at();
  return k.build();
}
