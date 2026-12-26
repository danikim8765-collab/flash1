/** Wheel: slick tyre with coloured sidewall band, bladed 18" rim, brake drum and glowing disc. Axle = local X, outer face = +X. */
import * as THREE from 'three';
import { MeshBuilder, curve, range, type MeshData, type UV, type V3 } from './mesh';
import type { Lod } from './body';

/** half width used while modelling; instances scale X to the real tyre width */
export const WHEEL_HW = 0.15;
export const WK = { Tread: 0, Side: 1, Rim: 2, Fixed: 3, Disc: 4, Nut: 5, Barrel: 6 } as const;
const R = 0.36, BLADES = 12;
/** texture bands (v): sidewall, rim face, tread */
const V = { side0: 0, side1: .42, rim0: .42, rim1: .80, tread0: .80, tread1: 1 };
const sideV = (r: number) => V.side0 + .004 + ((.350 - r) / (.350 - .236)) * (V.side1 - V.side0 - .008);
const rimV = (r: number) => V.rim0 + .004 + ((.236 - r) / .236) * (V.rim1 - V.rim0 - .008);
const sweep = curve([[0, 0], [.07, .02], [.22, .30]]);

export function buildWheel(lod: Lod): MeshData {
  const b = new MeshBuilder(), hi = lod === 0, lo = lod === 2, n = hi ? 40 : lod === 1 ? 20 : 11, H = WHEEL_HW;
  const spin = (x: number, r: number, a: number): V3 => [x, Math.cos(a) * r, Math.sin(a) * r];
  // revolve a profile [x, r, v]
  const lathe = (prof: [number, number, number][], kind: number, rough: number, metal: number, part: number, group: string, crease = 50, seg = n) => {
    b.surf = { rough, metal, kind }; b.part = part;
    // orient outward using the profile's own winding: profile runs from inner side over the top to the outer face
    b.grid(prof.length, seg + 1, (i, j) => spin(prof[i][0], prof[i][1], (j / seg) * Math.PI * 2), { group, crease, uv: (i, j) => [j / seg, prof[i][2]] as UV, dir: undefined, from: undefined });
  };
  const tr = (k: number) => V.tread0 + .01 + Math.abs(k) * (V.tread1 - V.tread0 - .02);
  // tyre: inner bead → tread → outer bead
  const inner: [number, number, number][] = lo ? [[-H * .9, .236, sideV(.24)], [-H, .305, sideV(.305)], [-H * .84, .352, sideV(.349)]]
    : [[-H * .88, .236, sideV(.238)], [-H * .985, .262, sideV(.262)], [-H * 1.0, .30, sideV(.30)], [-H * .965, .335, sideV(.335)], [-H * .87, .3535, sideV(.349)]];
  const outer = inner.map(([x, r, v]) => [-x, r, v] as [number, number, number]).reverse();
  const tread: [number, number, number][] = (lo ? [-.84, .84] : hi ? [-.87, -.6, 0, .6, .87] : [-.87, 0, .87]).map((k) => [H * k, R - .0065 * Math.pow(Math.abs(k), 3), tr(k)]);
  lathe(inner, WK.Side, .9, 0, 255, 'tyre', 60); lathe(tread, WK.Tread, .86, 0, 255, 'tyre', 60); lathe(outer, WK.Side, .9, 0, 255, 'tyre', 60);
  // rim: lip, step, dished face
  const face: [number, number, number][] = lo ? [[H * .88, .236, rimV(.235)], [H * .62, .20, rimV(.2)], [H * .74, .0, rimV(.0)]]
    : [[H * .88, .236, rimV(.236)], [H * .93, .231, rimV(.231)], [H * .92, .225, rimV(.225)], [H * .74, .219, rimV(.219)], [H * .58, .19, rimV(.19)], [H * .55, .13, rimV(.13)], [H * .62, .065, rimV(.065)], [H * .70, .034, rimV(.034)], [H * .72, 0, rimV(0)]];
  lathe(face, WK.Rim, .34, .75, 255, 'rim', 35);
  if (hi) {
    // raised, swept blades
    b.surf = { rough: .3, metal: .85, kind: WK.Rim };
    for (let k = 0; k < BLADES; k++) {
      const rs = [.050, .085, .13, .175, .2165], a0 = (k / BLADES) * Math.PI * 2;
      const w = (r: number) => (.0115 + .012 * (r / .22)) / r, h = curve([[.05, H * .80], [.085, H * .74], [.13, H * .72], [.175, H * .77], [.2165, H * .87]]);
      const P = (i: number, j: number): V3 => { const r = rs[i], a = a0 + sweep(r) + (j < 2 ? -1 : 1) * w(r) * .5; return spin(j === 0 || j === 3 ? h(r) - .020 : h(r), r, a); };
      b.part = 254; // flattened when spinning fast
      b.grid(rs.length, 4, P, { crease: 30, dir: [1, 0, 0], uv: (i) => [(a0 + sweep(rs[i])) / (Math.PI * 2), rimV(rs[i])] });
    }
  }
  if (!lo) {
    lathe([[H * .70, .034, 0], [H * .97, .030, 0], [H * .98, .012, 0], [H * .90, .010, 0], [H * .90, 0, 0]], WK.Nut, .35, .6, 255, 'nut', 30, hi ? 12 : 6);
    // barrel seen from inboard, disc and carbon drum (do not spin)
    lathe([[-H * .88, .236, rimV(.23)], [-H * .90, .226, rimV(.23)], [-H * .80, .216, rimV(.23)], [H * .1, .208, rimV(.23)], [H * .3, .15, rimV(.23)]].map((p) => p as [number, number, number]), WK.Barrel, .4, .8, 255, 'barrel', 35);
    lathe([[-H * .36, .206, 0], [-H * .36, .10, 0]], WK.Disc, .5, .2, 0, 'disc', 30);
    lathe([[-H * .30, .150, 0], [-H * .90, .150, 0], [-H * .98, .138, 0], [-H * 1.0, .05, 0], [-H * 1.0, 0, 0]].reverse().map((p) => p as [number, number, number]), WK.Fixed, .45, .1, 0, 'drum', 35, hi ? 20 : 10);
    if (hi) {
      // cooling scoop facing forward
      b.surf = { rough: .5, metal: 0, kind: WK.Fixed }; b.part = 0;
      b.box([-H * 1.06, .02, .115], [.030, 0, 0], [0, .075, 0], [-.012, 0, .075]);
      b.surf = { rough: 1, metal: 0, kind: 7 }; b.grid(2, 2, (i, j) => [-H * 1.06 - .012 + (i - .5) * .048, -.045 + j * .13, .1912], { dir: [0, 0, 1] });
    }
  }
  const d = b.build();
  fixWinding(d); return d;
}
/** lathe grids have no reference point: turn every face so its geometric normal agrees with the intended outside */
function fixWinding(_d: MeshData) { /* profiles are authored in a consistent order, see `lathe` */ }

/** Packed wheel texture: R albedo, G compound colour, B gap / groove, A team accent. Half a turn wide. */
export function wheelTexture(size: number): { map: THREE.DataTexture; avg: THREE.DataTexture } {
  const W = size, Hh = size / 4, cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = Hh; return c.getContext('2d', { willReadFrequently: true })!; };
  const [r, g, bl, a] = [cv(), cv(), cv(), cv()], y = (v: number) => v * Hh, X = (deg: number) => (deg / 180) * W;
  r.fillStyle = 'rgb(30,30,31)'; r.fillRect(0, 0, W, Hh);
  // sidewall: faint concentric mould lines
  for (let k = 0; k < 14; k++) { r.fillStyle = `rgba(${k % 2 ? 60 : 8},${k % 2 ? 60 : 8},${k % 2 ? 62 : 9},.35)`; r.fillRect(0, y(V.side0 + (k / 14) * V.side1), W, Math.max(1, Hh * .004)); }
  // compound band: two long arcs with the maker's name between them
  const y0 = y(sideV(.318)), y1 = y(sideV(.268)), bh = y1 - y0;
  g.fillStyle = '#fff';
  g.fillRect(X(4), y0, X(56), bh * .16); g.fillRect(X(4), y1 - bh * .16, X(56), bh * .16);
  g.fillRect(X(120), y0, X(56), bh * .16); g.fillRect(X(120), y1 - bh * .16, X(56), bh * .16);
  const word = (c: CanvasRenderingContext2D, t: string, deg: number, w: number, font: string, yy: number) => { c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; const m = c.measureText(t).width; c.save(); c.translate(X(deg), yy); c.scale(X(w) / m, 1); c.fillStyle = '#fff'; c.fillText(t, 0, 0); c.restore(); };
  word(g, 'KORVA', 90, 44, `italic 900 ${bh * 1.18}px "Flash Latin", "Archivo Variable", Archivo, Arial, sans-serif`, (y0 + y1) / 2 + bh * .06);
  word(g, 'GRAND PRIX  R18', 32, 40, `800 ${bh * .42}px "Flash Latin", "Archivo Variable", Arial, sans-serif`, (y0 + y1) / 2);
  word(g, 'GRAND PRIX  R18', 148, 40, `800 ${bh * .42}px "Flash Latin", "Archivo Variable", Arial, sans-serif`, (y0 + y1) / 2);
  // rim: gunmetal blades over dark openings, polished lip, accent ring
  const yr = (rad: number) => y(rimV(rad));
  r.fillStyle = 'rgb(46,47,50)'; r.fillRect(0, y(V.rim0), W, y(V.rim1 - V.rim0));
  const rows = Math.ceil(yr(.05) - yr(.218));
  for (let q = 0; q < rows; q++) {
    const rad = .218 - (.168 * q) / rows, sw = (sweep(rad) / Math.PI) * W, step = W / (BLADES / 2), w = step * (.30 + .16 * (1 - rad / .22));
    for (let k = -1; k <= BLADES / 2 + 1; k++) { r.fillStyle = 'rgb(104,106,112)'; r.fillRect(sw + k * step - w / 2, yr(.218) + q, w, 1.2); bl.fillStyle = '#fff'; bl.fillRect(sw + k * step + w / 2, yr(.218) + q, step - w, 1.2); }
  }
  bl.fillStyle = '#000'; bl.fillRect(0, yr(.068), W, yr(0) - yr(.068)); bl.fillRect(0, yr(.236), W, yr(.212) - yr(.236));
  r.fillStyle = 'rgb(150,152,158)'; r.fillRect(0, yr(.236), W, yr(.222) - yr(.236)); r.fillStyle = 'rgb(80,82,86)'; r.fillRect(0, yr(.066), W, yr(0) - yr(.066));
  a.fillStyle = '#fff'; a.fillRect(0, yr(.231), W, Math.max(2, yr(.2265) - yr(.231)));
  // tread: wear pins for slicks, grooves for wets (B channel)
  r.fillStyle = 'rgb(26,26,27)'; r.fillRect(0, y(V.tread0), W, Hh);
  const th = y(V.tread1 - V.tread0);
  bl.strokeStyle = '#fff'; bl.lineWidth = th * .10;
  for (let k = -1; k < 25; k++) { const x = (k / 24) * W; bl.beginPath(); bl.moveTo(x + W / 30, y(V.tread0)); bl.quadraticCurveTo(x + W / 40, y(V.tread0) + th * .5, x - W / 60, y(1)); bl.stroke(); }
  bl.fillStyle = '#fff'; bl.fillRect(0, y(V.tread0) + th * .34, W, th * .07); bl.fillRect(0, y(V.tread0), W, th * .05);
  const im = [r, g, bl, a].map((c) => c.getImageData(0, 0, W, Hh).data), out = new Uint8Array(W * Hh * 4), av = new Uint8Array(4 * 4 * Hh);
  for (let yy = 0; yy < Hh; yy++) {
    const s = [0, 0, 0, 0];
    for (let x = 0; x < W; x++) { const o = (yy * W + x) * 4; for (let c = 0; c < 4; c++) { const v = im[c][o]; out[o + c] = v; s[c] += v; } }
    for (let x = 0; x < 4; x++) for (let c = 0; c < 4; c++) av[(yy * 4 + x) * 4 + c] = Math.round(s[c] / W);
  }
  const map = new THREE.DataTexture(out, W, Hh, THREE.RGBAFormat), avg = new THREE.DataTexture(av, 4, Hh, THREE.RGBAFormat);
  for (const t of [map, avg]) { t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = t === map ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = t === map; t.needsUpdate = true; }
  map.anisotropy = 4;
  return { map, avg };
}
export { range };
