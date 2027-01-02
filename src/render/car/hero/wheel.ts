/**
 * Wheel of the close-up car: slick with raised lettering on its flanks, a rim with real spokes one looks through. Axle = X, outer face = +X,
 * like the wheel of the race car (../wheel.ts), whose numbers per instance and heat camera it shares. What stays on the car when the wheel
 * comes off (disc, caliper, drum, cooling duct) is `brake`, one per corner, and looks like the brakes bought in the garage.
 */
import * as THREE from 'three';
import { Fx, add, curve, mul, norm, range, type MeshData, type UV, type V3 } from '../mesh';
import { WK } from '../wheel';
import { H, Hero, flat } from './builder';
import { ST } from './stickers';

const TAU = Math.PI * 2, BLADES = 12, R0 = .350, R1 = .236;
/** surfaces only this wheel has */
export const WH = { Paint: 8, Carbon: 9, Sticker: 15 } as const;
const sideV = (r: number) => Math.max(0, Math.min(1, (R0 - r) / (R0 - R1)));

/** `hw`: half the width of the tyre */
export function wheel(hw: number): MeshData {
  const b = new Hero(), n = 96, O: V3 = [0, 0, 0], X: V3 = [1, 0, 0], at = (d: number) => hw - d;
  const surf = (kind: number, rough: number, metal: number, c: `#${string}` | 'white' = 'white', part = 255) => { b.set({ kind, rough, metal }, c, part); };
  // ── tyre, from the bead on the inside over the tread to the one outside: [from its flank, radius]
  const flank: [number, number][] = [[.0235, .2335], [.0190, .2400], [.0115, .2475], [.0055, .2590], [.0018, .2740], [0, .2900], [.0004, .3060], [.0025, .3200], [.0065, .3330], [.0120, .3430], [.0180, .3495], [.0250, .3540]], top = [[.0330, .3568], [.0450, .3585], [.0800, .3596]] as [number, number][];
  const ring = (p: [number, number][], uv: (i: number, j: number) => UV, group: string) => b.lathe(O, X, p, n, { crease: 75, group, uv });
  surf(WK.Side, .85, 0); ring(flank.map(([d, r]) => [-at(d), r]), (i, j) => [j / n, sideV(flank[i][1])], 'tyre'); ring([...flank].reverse().map(([d, r]) => [at(d), r]), (i, j) => [1 - j / n, sideV(flank[flank.length - 1 - i][1])], 'tyre');
  const tread: [number, number][] = [[-at(flank[11][0]), flank[11][1]], ...top.map(([d, r]): [number, number] => [-at(d), r]), [0, .36], ...[...top].reverse().map(([d, r]): [number, number] => [at(d), r]), [at(flank[11][0]), flank[11][1]]];
  surf(WK.Tread, .86, 0); ring(tread, (i, j) => [1 - j / n, .81 + Math.abs(tread[i][0] / hw) * .18], 'tyre');
  // ── rim: flange, a step in the team's colour, barrel, flange on the inside
  surf(WH.Paint, .30, .85, '#8d9096'); b.lathe(O, X, [[at(.0225), .2325], [at(.0160), .2392], [at(.0130), .2402], [at(.0112), .2388], [at(.0116), .2352], [at(.0150), .2322]], n, { crease: 60, group: 'rim' });
  surf(WK.Nut, .30, .4); b.lathe(O, X, [[at(.0150), .2322], [at(.0178), .2308], [at(.0200), .2302]], n, { crease: 60, group: 'rim' });
  surf(WH.Paint, .36, .8, '#3a3c41'); b.lathe(O, X, [[at(.0200), .2302], [at(.0270), .2288], [at(.0300), .2262], [at(.0330), .2215], [at(.0400), .2192], [at(.0480), .2186]], n, { crease: 40, group: 'rim2' }); b.shade = .55; b.lathe(O, X, [[at(.0480), .2186], [at(.085), .2172], [at(.12), .2160], [.0, .2150], [-at(.075), .2160]], n, { crease: 40, group: 'rim2' }); b.shade = .85; b.lathe(O, X, [[-at(.075), .2160], [-at(.040), .2195], [-at(.030), .2270], [-at(.022), .2320], [-at(.0140), .2352], [-at(.0120), .2390], [-at(.0135), .2402], [-at(.0165), .2392], [-at(.0225), .2325]], n, { crease: 40 }); b.shade = 1;
  // ── spokes: swept, channelled, thicker where they meet
  const sw = curve([[0, 0], [.07, .02], [.12, .075], [.17, .17], [.22, .30]]), face = curve([[.040, .036], [.06, .040], [.085, .0445], [.13, .0465], [.175, .0415], [.205, .0335], [.2290, .0272]]), wide = curve([[.040, .0215], [.06, .0165], [.10, .0150], [.15, .0180], [.19, .0225], [.2215, .0330], [.229, .0370]]), deep = curve([[.040, .034], [.10, .026], [.19, .021], [.2215, .020]]);
  const sec: [number, number][] = [[-.72, -1], [-.96, -.62], [-1, -.14], [-.88, 0], [-.62, .02], [-.44, -.17], [.44, -.17], [.62, .02], [.88, 0], [1, -.14], [.96, -.62], [.72, -1]], rs = [.040, .050, .062, .078, .098, .120, .142, .163, .182, .198, .210, .2290];
  for (let k = 0; k < BLADES; k++) {
    const a0 = (k / BLADES) * TAU, P = (i: number, j: number): V3 => { const r = rs[i], a = a0 + sw(r), [x, y] = sec[j % sec.length], t = x * wide(r) * .5; return [at(face(r)) + y * deep(r), Math.cos(a) * r - Math.sin(a) * t, Math.sin(a) * r + Math.cos(a) * t]; };
    surf(WH.Paint, .33, .82, '#55585e'); b.grid(rs.length, sec.length + 1, P, { from: [at(.055), Math.cos(a0 + .05) * .12, Math.sin(a0 + .05) * .12], crease: 32, fx: undefined });
  }
  // ── centre: hub of the rim with its windows, nut, what keeps the nut on
  surf(WH.Paint, .36, .82, '#4a4d53'); b.lathe(O, X, [[at(.078), .060], [at(.050), .0635], [at(.0385), .0620], [at(.0360), .0585], [at(.0368), .0470], [at(.044), .0440], [at(.060), .0430]], 60, { crease: 30 }); surf(WH.Paint, .3, 1, '#b9bdc4'); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + .26; b.screw([at(.0362), Math.cos(a) * .0528, Math.sin(a) * .0528], X, .0040); }
  surf(WK.Nut, .28, .7); b.lathe(O, X, [[at(.062), .0420], [at(.040), .0420], [at(.0345), .0405], [at(.0330), .0375], [at(.0330), .0345], [at(.0180), .0322], [at(.0095), .0300], [at(.0070), .0278], [at(.0070), .0232], [at(.0100), .0218], [at(.030), .0212]], 48, { crease: 28 }); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU, c = Math.cos(a), s = Math.sin(a); b.block([at(.0225), c * .0350, s * .0350], [.0115, 0, 0], [0, c * .0042, s * .0042], [0, -s * .0066, c * .0066], .0012); }
  surf(WH.Paint, .5, .9, '#1a1b1e'); b.lathe(O, X, [[at(.030), .0212], [at(.030), 0]], 32); surf(WH.Paint, .25, 1, '#c9cdd3'); b.lathe(O, X, [[at(.030), .0135], [at(.0140), .0128], [at(.0120), .0112], [at(.0120), .0070], [at(.0160), .0058], [at(.0160), 0]], 24, { crease: 28 }); surf(WH.Paint, .4, .2, '#d92b1e'); b.lathe(O, X, [[at(.0160), .0050], [at(.0095), .0046], [at(.0085), .0034], [at(.0085), 0]], 16, { crease: 28 });
  // ── valve, balance weights, label of the tyre people
  surf(WH.Paint, .3, 1, '#b9bdc4'); b.lathe([at(.031), Math.cos(2.2) * .2235, Math.sin(2.2) * .2235], [1, -Math.cos(2.2) * .3, -Math.sin(2.2) * .3], [[0, .0034], [.012, .0034], [.014, .0026], [.014, 0]], 10);
  for (const a of [1.1, 1.17, 4.0]) { const p: V3 = [at(.056), Math.cos(a) * .2174, Math.sin(a) * .2174]; b.block(p, [.010, 0, 0], [0, -Math.cos(a) * .0016, -Math.sin(a) * .0016], [0, -Math.sin(a) * .0070, Math.cos(a) * .0070], .0008); }
  surf(WH.Sticker, .5, 0); for (const [a0, s] of [[.62, 1], [3.9, -1]] as const) b.grid(2, 7, (i, j) => { const r = .2520 + i * .0165, a = a0 - s * j * .0125; const d = curve(flank.map(([q, e]): [number, number] => [e, q]))(r); return [s * at(d - .0004), Math.cos(a) * r, Math.sin(a) * r]; }, { dir: [s, 0, 0], uv: (i, j) => [ST.tyre[0] + (ST.tyre[2] - ST.tyre[0]) * (j / 6), ST.tyre[3] + (ST.tyre[1] - ST.tyre[3]) * i] });
  return b.build();
}

/** what the brakes of the garage are made of: disc, whether it is drilled, caliper, size of the duct */
const BRAKES: { disc: `#${string}`; metal: number; drilled: boolean; cal: `#${string}` | 'black'; duct: number; cover: boolean }[] = [
  { disc: '#5a5b5e', metal: .55, drilled: false, cal: '#26282d', duct: 1, cover: true }, { disc: '#9b9da0', metal: .9, drilled: true, cal: '#2f7bea', duct: 1.5, cover: false }, { disc: '#4a4a4c', metal: .35, drilled: false, cal: '#e01d1d', duct: 1, cover: false },
  { disc: '#56585b', metal: .4, drilled: false, cal: '#26c99c', duct: 1, cover: false }, { disc: '#bfb9ad', metal: .2, drilled: true, cal: '#efbd38', duct: 1.28, cover: false },
];
/** the part of a corner that does not turn, in car space; `c`: middle of the wheel on the left, `hw`: half width of its tyre */
export function brake(b: Hero, v: number, c: V3, hw: number, rear: boolean) {
  const B = BRAKES[v] ?? BRAKES[0], A: V3 = [1, 0, 0], x0 = -(hw - .15), P = (x: number, a: number, r: number): V3 => [c[0] + x0 * .55 + x, c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r], O = P(0, 0, 0), back = c[0] - hw + .012, n = 60;
  // disc with holes through its edge, on its bell
  const d0 = -.056, d1 = -.024; b.set({ ...H.steel, rough: .48, metal: B.metal }, B.disc); b.lathe(O, A, [[d0, .090], [d0, .1965], [d0 + .0015, .198], [d1 - .0015, .198], [d1, .1965], [d1, .090]], 72, { crease: 30 });
  b.set(H.satin, '#17181a'); for (const r of [.106, .1925]) b.lathe(P(d1, 0, 0), A, [[.0002, r], [.0006, r + .0010], [.0002, r + .0020]], 72);
  b.set(H.hole, 'black'); for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU; for (const x of [-.047, -.033]) b.screw(P(x, a + (x < -.04 ? .05 : 0), .1982), [0, Math.cos(a), Math.sin(a)], .0042, Fx.None); } if (B.drilled) for (let i = 0; i < 24; i++) for (let k = 0; k < 4; k++) b.screw(P(d1, (i / 24) * TAU + k * .17, .108 + k * .0235), A, .0048, Fx.None);
  b.set({ ...H.titan, rough: .42 }, 'titan'); b.lathe(O, A, [[d0 + .004, .096], [d1 - .004, .096], [d1 + .002, .090], [d1 + .006, .074], [.012, .066], [.020, .058], [.020, 0]], 48, { crease: 30 }); b.set(H.steel, 'steel'); for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; b.nut(P(d1 + .0005, a, .0955), A, .0058, .0045); }
  // hub the wheel sits on, with pegs that drive it
  b.set(H.alu, 'steel'); b.lathe(O, A, [[.020, .050], [.026, .050], [.028, .046], [.028, .034], [hw - .075 - x0 * .55, .032], [hw - .070 - x0 * .55, .029], [hw - .070 - x0 * .55, 0]], 40, { crease: 30 }); for (let i = 0; i < 6; i++) b.pipe([P(.026, (i / 6) * TAU, .0415), P(.046, (i / 6) * TAU, .0415)], .0055, 10, true, [0, 1, 0]);

  // caliper over the top of the disc: two halves joined by a bridge, pistons, pipe between them
  const S: V3[] = ([[-.080, .108], [-.080, .196], [-.072, .2105], [-.012, .2105], [-.002, .198], [-.002, .108], [-.006, .101], [-.018, .101], [-.018, .1995], [-.062, .1995], [-.062, .101], [-.074, .101]] as const).map(([x, r]) => [x, r, 0]), as = [-.86, -.84, -.78, -.60, -.35, 0, .35, .60, .78, .84, .86];
  b.set(B.cal === 'black' ? H.satin : { ...H.gloss, rough: .28 }, B.cal); b.grid(as.length, S.length + 1, (i, j) => { const s = S[j % S.length], e = Math.abs(as[i]), low = s[1] < .15 ? Math.max(0, e - .5) * .09 : 0, k = e > .85 ? .97 : 1; return P(-.041 + (s[0] + .041) * k, as[i], s[1] + low); }, { from: P(-.041, 0, .16), crease: 30 });
  for (const e of [0, as.length - 1]) b.fan(S.slice(0, 6).concat(S[5], S[8], S[9], S[0]).filter((_, i) => i < 6).map((s) => P(-.041 + (s[0] + .041) * .97, as[e], s[1] + (s[1] < .15 ? .0324 : 0))), { dir: [0, Math.cos(as[e] * 1.6) * 0, e ? 1 : -1] });
  for (const a of [-.52, 0, .52]) { b.lathe(P(-.002, a, .150), A, [[0, .0215], [.0045, .0205], [.0065, .0185], [.0065, .0150], [.0045, .0140], [.0045, 0]], 22, { crease: 28 }); } b.set(H.steel, 'steel'); for (const a of [-.74, -.26, .26, .74]) b.nut(P(-.002, a, .190), A, .0062, .0060); b.pipe([P(.000, -.80, .172), P(.012, -.88, .180), P(-.010, -.95, .200), P(-.060, -.92, .2045)], .0026, 8); b.nut(P(-.041, .30, .2105), [0, Math.cos(.3), Math.sin(.3)], .0045, .008);

  // drum round it all, in carbon, open where the heat goes
  b.set(H.carbon, 'carbon'); const rim = back + .012 - O[0]; b.lathe(O, A, [[rim, .2085], [rim + .020, .2110], [-.084, .2110], [-.084, .2088], [rim + .020, .2088]], n, { crease: 30 }); if (B.cover) { b.lathe(O, A, [[.004, .2110], [.0125, .2100], [.0140, .2070], [.0140, .1830], [.0125, .1800], [.0095, .1800], [.0095, .2060], [-.010, .2088], [-.010, .2110], [.004, .2110]], n, { crease: 30 }); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + .2; b.screw(P(.0140, a, .1950), A, .0042); } }
  // the side towards the car: a dished plate, ribs, bolts, the boots the arms go through
  b.set(H.carbon, 'carbon'); const D: [number, number][] = [[0, 0], [0, .034], [-.014, .056], [-.020, .085], [-.022, .150], [-.018, .182], [-.006, .200], [.012, .2085]]; b.lathe([back, c[1], c[2]], A, D, n, { crease: 40, group: 'plate' });
  const onPlate = (a: number, r: number): V3 => { const f = curve(D.map(([x, q]): [number, number] => [q, x])); return [back + f(r), c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r]; }; for (let i = 0; i < 10; i++) b.screw(onPlate((i / 10) * TAU + .3, .172), norm([-1, .15 * Math.cos((i / 10) * TAU + .3), .15 * Math.sin((i / 10) * TAU + .3)]), .0046); b.set(H.titan, 'titan'); b.lathe([back - .0005, c[1], c[2]], [-1, 0, 0], [[0, .034], [.006, .032], [.010, .024], [.010, 0]], 30, { crease: 30 });
  const joints: V3[] = rear ? [[.60, .505, -1.548], [.61, .20, -1.55], [.60, .31, -1.70]] : [[.70, .487, 1.95], [.70, .2235, 1.95], [.655, .405, 2.085]]; for (const j of joints) { const y = j[1] - c[1], z = j[2] - c[2], r = Math.hypot(y, z), a = Math.atan2(z, y), p = onPlate(a, Math.min(.19, r)); b.set(H.titan, 'titan'); if (rear) { for (const s of [-1, 1]) b.block([(p[0] + j[0]) / 2 + .004, j[1] + s * .0155, j[2]], [Math.abs(p[0] - j[0]) / 2 + .016, 0, 0], [0, .0030, 0], [0, 0, .040], .0015); } else { b.set(H.rubber, 'black'); b.sweep([add(p, [.004, 0, 0]), add(p, [-.004, 0, 0]), add(p, [-.0055, 0, 0])], 22, (k, q) => { const e = k > .9 ? .9 : 1; return [Math.cos(q) * .050 * e, Math.sin(q) * .0215 * e]; }, [0, 0, 1], { caps: true, crease: 30 }); } }

  // duct that feeds it: a mouth into the wind, walls, a grille a little way in
  const k = B.duct, w = .0225 * (1 + (k - 1) * .5), h = .050 * k, cy = c[1] - .020 - (k - 1) * .045, path = ([[-.0140 - w, .205], [-.0140 - w, .190], [-.0130 - w, .150], [-.0115 - w, .100], [-.004 - w * .8, .045], [.012 - w * .4, 0], [.020, -.050]] as const).map(([x, z]): V3 => [back + x + .004, cy + Math.max(0, .1 - z) * .10, c[2] + z]), q = (s: number) => Math.sign(s) * Math.pow(Math.abs(s), .62);
  b.set(H.carbon, 'carbon'); b.sweep(path, 28, (t, a) => { const e = t < .02 ? .96 : 1 - .25 * t * t; return [q(Math.cos(a)) * w * e, q(Math.sin(a)) * h * e]; }, [1, 0, 0], { crease: 45 });
  const lip = (e: number, z: number) => (_: number, j: number): V3 => { const a = (j / 28) * TAU; return [path[0][0] + q(Math.cos(a)) * w * e, cy + q(Math.sin(a)) * (h - (1 - e) * w), c[2] + z]; }, L = [lip(.96, .205), lip(.90, .2068), lip(.84, .205), lip(.82, .195), lip(.80, .160)]; b.grid(L.length, 29, (i, j) => L[i](i, j), { dir: [0, 0, 1], crease: 50 }); b.set(H.screen, 'steel'); b.fan(range(0, 27, 27).map((j) => L[4](4, j)), { dir: [0, 0, 1] });
  b.set(H.satin, 'black'); b.block([path[2][0] - w - .001, cy, c[2] + .13], [.001, 0, 0], [0, .012, 0], [0, 0, .020], .0005); b.sticker([path[2][0] - w - .0022, cy, c[2] + .13], [-1, 0, 0], [0, 1, 0], .036, .0068, ST.serial); void mul; void flat; void THREE;
}

/** Flanks of the tyre: what is moulded into them, and the ring in the colour of the compound. R height, G colour. Half a turn wide. */
let side: THREE.Texture | null = null;
export function flankTexture(): THREE.Texture {
  if (side) return side;
  const W = 3072, Hh = 512, cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = Hh; return c.getContext('2d', { willReadFrequently: true })!; }, h = cv(), g = cv(), y = (r: number) => sideV(r) * Hh, X = (deg: number) => (deg / 180) * W, mm = Hh / 114;
  h.fillStyle = 'rgb(90,90,90)'; h.fillRect(0, 0, W, Hh); g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
  const font = (px: number, w = 800, it = '') => `${it} ${w} ${px}px "Flash Latin", "Archivo Variable", Archivo, Arial, sans-serif`, word = (c: CanvasRenderingContext2D, t: string, deg: number, r: number, size: number, wide: number, col: string, w = 800, it = '') => { c.font = font(size * mm, w, it); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = col; const m = c.measureText(t).width; c.save(); c.translate(X(deg), y(r) + size * mm * .06); c.scale(X(wide) / m, 1); c.fillText(t, 0, 0); c.restore(); };
  // rings of the mould, ribs that protect the rim, a band of fine teeth under the shoulder
  for (const [r, w, v] of [[.3465, .7, 170], [.3395, .5, 60], [.3240, .5, 150], [.2605, .5, 150], [.2555, 1.2, 190], [.2500, 1.2, 190], [.2445, .8, 50]] as const) { h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(0, y(r) - (w * mm) / 2, W, w * mm); } for (let i = 0; i < 360; i++) { h.fillStyle = 'rgb(150,150,150)'; h.fillRect((i / 360) * W, y(.3455), W / 760, 5.5 * mm); }
  const a = .318, c = .268, bar = (u: number, w: number, r: number, t: number) => { for (const q of [h, g]) { q.fillStyle = q === h ? 'rgb(150,150,150)' : '#fff'; q.beginPath(); q.roundRect(X(u), y(r), X(w), t * mm, [1.2 * mm]); q.fill(); } }; for (const u of [4, 120]) { bar(u, 56, a, 7.4); bar(u, 56, c + .0074, 7.4); }
  for (const q of [h, g]) { const col = q === h ? 'rgb(165,165,165)' : '#fff'; word(q, 'KORVA', 90, .2930, 56, 46, col, 900, 'italic'); word(q, 'GRAND PRIX  R18', 32, .2930, 19, 42, col); word(q, 'GRAND PRIX  R18', 148, .2930, 19, 42, col); }
  // small print, black on black
  const low = 'rgb(175,175,175)'; word(h, 'FOR COMPETITION USE ONLY', 32, .3315, 6.4, 40, low, 700); word(h, 'ROTATION  >>>', 148, .3315, 6.4, 24, low, 700); word(h, '720 / 18   RADIAL TUBELESS', 90, .3315, 6.4, 38, low, 700); word(h, 'SIDEWALL 2 PLIES   TREAD 3 PLIES', 32, .2645, 4.4, 34, low, 600); word(h, 'KR 0726  F1S  A18', 90, .2500, 4.6, 20, 'rgb(215,215,215)', 700); word(h, 'MAX INFLATION 1.9 BAR COLD', 148, .2645, 4.4, 32, low, 600);
  const A = h.getImageData(0, 0, W, Hh).data, G = g.getImageData(0, 0, W, Hh).data, d = new Uint8Array(W * Hh * 2); for (let i = 0; i < W * Hh; i++) { d[i * 2] = A[i * 4]; d[i * 2 + 1] = G[i * 4]; }
  const t = new THREE.DataTexture(d, W, Hh, THREE.RGFormat); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return (side = t);
}

/** replaces the surfaces of the wheel shader (../material.ts) */
export const HERO_WHEEL = /* glsl */ `
hBase = hCoat = vec2(0.0); vec3 ink = pow(vCol.rgb, vec3(2.2)); float fx = floor(vFx.z * 255.0 + 0.5); vec2 arc = vec2(vT.x * 6.28318 * max(rad, 0.01), rad), ax = dFdx(arc), ay = dFdy(arc);
if (kind == 0.0) {
  vec2 q = vec2(vT.x * 2.2619, vO.x), qx = dFdx(q), qy = dFdy(q); vec4 t = mix(texture2D(uWheel, vec2(vT.x * 2.0, vT.y)), texture2D(uWheelAvg, vec2(0.5, vT.y)), vA.y), g1 = texture2D(uGrain, q * vec2(3.979, 2.4)), g2 = texture2D(uGrain, q * vec2(11.937, 19.0));
  float groove = t.b * step(0.25, tread) * mix(0.75, 1.0, tread), still = 1.0 - vA.y, px = max(length(qx), length(qy)), fine = still * (1.0 - smoothstep(0.0008, 0.0035, px)); vec3 base = mix(vec3(0.0125), vec3(0.030, 0.028, 0.026), 0.25 + 0.6 * vA.w); cRough = mix(0.58, 0.92, 0.35 + 0.65 * vA.w);
  // torn grain in the middle of the band, rubber picked up at its edges, dust
  float band = 1.0 - smoothstep(0.55, 0.95, abs(vO.x) / ${.15.toFixed(3)}); base *= 0.86 + 0.28 * g1.b; base = mix(base, base * (0.72 + 0.7 * g2.r), fine * (0.35 + 0.65 * band)); base = mix(base, vec3(0.11, 0.10, 0.09), (0.10 + 0.25 * g2.b) * smoothstep(0.45, 0.85, g1.b) * 0.35 * uWorn.x);
  vec2 e = vec2(1.0 / 512.0, 0.0), w = q * vec2(11.937, 19.0); hBase += slope(vec2(texture2D(uGrain, w + e.xy).r - g2.r, texture2D(uGrain, w + e.yx).r - g2.r) * 0.9, qx, qy) * fine * (1.0 - groove) * 0.45;
  base *= 1.0 - 0.85 * groove; cAO *= 1.0 - 0.6 * groove; diffuseColor.rgb = base;
} else if (kind == 1.0) {
  vec2 uv = vec2(vT.x * 2.0, vT.y), e = vec2(1.0 / 1024.0, 1.0 / 256.0); vec2 t = texture2D(uSide, uv).rg; float still = 1.0 - vA.y, g = texture2D(uGrain, arc * 6.0).r, soft = texture2D(uGrain, arc * 1.3).b;
  vec2 gr = vec2(texture2D(uSide, uv + vec2(e.x, 0.0)).r - t.r, -(texture2D(uSide, uv + vec2(0.0, e.y)).r - t.r)) / vec2(e.x * 3.14159 * max(rad, 0.01), e.y * 0.114); gr.x *= sign(vO.x) ; hBase += slope(gr * 0.0011, ax, ay) * still;
  vec3 base = vec3(0.0135) * (0.85 + 0.3 * g); float paint = t.g * (1.0 - 0.30 * smoothstep(0.55, 0.8, g + soft * 0.25) * uWorn.y); diffuseColor.rgb = mix(base, vB.rgb * 0.92, paint); cRough = mix(0.60 + 0.16 * g, 0.55, paint);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10, 0.093, 0.084), uWorn.x * (0.05 + 0.22 * smoothstep(0.42, 0.78, soft) * (0.35 + 0.65 * smoothstep(0.29, 0.345, rad)))); cAO *= 0.55 + 0.45 * smoothstep(0.236, 0.250, rad);
} else if (kind == 5.0) { diffuseColor.rgb = vC.rgb * 0.9; }
else if (kind == ${WH.Sticker}.0) { diffuseColor.rgb = texture2D(uSticker, vT).rgb * 0.8; }
else {
  diffuseColor.rgb = ink; vec2 q = vO.yz, qx = dFdx(q), qy = dFdy(q); float d1 = texture2D(uGrain, q * 5.0).b, spot = texture2D(uGrain, q * 9.0 + 0.2).a;
  float grime = uWorn.z * (0.10 + 0.55 * smoothstep(0.45, 0.85, d1)) * smoothstep(0.10, 0.225, rad); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.038, 0.032), grime * 0.55); cRough = mix(cRough, 0.8, grime * 0.6); cMetal *= 1.0 - 0.5 * grime; if (uWorn.y * spot > 0.82) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45), 0.6); cRough = 0.35; }
}
if (fx == ${Fx.Torx}.0) { vec2 p = vFx.xy * 2.0 - 1.0; float r = length(p), w = fwidth(r), a = atan(p.y, p.x), sock = 1.0 - smoothstep(0.0, 0.05 + w, r - (0.36 + 0.055 * cos(a * 6.0))), rg = smoothstep(0.78, 0.84, r); diffuseColor.rgb *= (1.0 - 0.9 * sock) * (1.0 - 0.8 * rg); cMetal *= 1.0 - sock; }
`;
