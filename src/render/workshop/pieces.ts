/**
 * What the car only shows a glimpse of, built out to be held in the hand: the brake behind the spokes, the corner of the suspension with
 * its spring, the battery under the cover. Sizes, colours and places are the ones on the car (car/material.ts, car/body.ts), so what
 * turns in the garage is what is bolted on.
 */
import * as THREE from 'three';
import { bend, Kit, S, type Rect, type V3 } from './kit';

const TAU = Math.PI * 2, Y = new THREE.Vector3(0, 1, 0), both = (f: (s: 1 | -1) => void) => { f(1); f(-1); };
const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** the labels: one strip of the atlas each */
export const LABEL = { volt: [0, 0, 1, .25], flash: [0, .25, 1, .5], solid: [0, .5, 1, .75], pack: [0, .75, 1, 1] } as const satisfies Record<string, Rect>;
export function labels(font: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!; g.textBaseline = 'middle'; g.textAlign = 'left';
  const line = (y: number, bg: string, fg: string, t: string, size: number, x = 24) => { g.fillStyle = bg; g.fillRect(0, y, 512, 64); g.fillStyle = fg; g.font = `900 ${size}px ${font}`; g.fillText(t, x, y + 34); };
  line(0, '#ffc21a', '#0c0d10', 'HIGH VOLTAGE', 42, 92); g.beginPath(); for (const [x, y] of [[50, 8], [26, 36], [44, 36], [34, 57], [66, 27], [47, 27], [58, 8]]) g.lineTo(x, y); g.fill();
  line(64, '#f7f6f2', '#0c0d10', 'FLASH ONE', 52, 82); line(128, '#0e1013', '#e9ecf0', 'SOLID STATE', 48, 60); line(192, '#17191d', '#e9ecf0', '800V  4 MJ', 50, 92); return c;
}

/** a triangle that sorts out by itself which way it faces */
function tri(k: Kit, a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3) {
  const u = minus(b, a), v = minus(c, a), d = (u[1] * v[2] - u[2] * v[1]) * (na[0] + nb[0] + nc[0]) + (u[2] * v[0] - u[0] * v[2]) * (na[1] + nb[1] + nc[1]) + (u[0] * v[1] - u[1] * v[0]) * (na[2] + nb[2] + nc[2]);
  if (d >= 0) k.tri(a, b, c, na, nb, nc); else k.tri(a, c, b, na, nc, nb);
}
/** a convex outline [x, radius] swept round the axle from angle a0 to a1 (0 = up, a quarter turn = forward), with ends unless it goes all the way */
function sweep(k: Kit, o: [number, number][], a0: number, a1: number, n: number): Kit {
  const full = a1 - a0 > TAU - .001, mx = o.reduce((s, p) => s + p[0], 0) / o.length, mr = o.reduce((s, p) => s + p[1], 0) / o.length;
  const P = (p: readonly number[], a: number): V3 => [p[0], Math.cos(a) * p[1], Math.sin(a) * p[1]];
  o.forEach((p, i) => {
    const q = o[(i + 1) % o.length]; let nx = q[1] - p[1], nr = p[0] - q[0]; const l = Math.hypot(nx, nr) || 1; nx /= l; nr /= l; if (nx * ((p[0] + q[0]) / 2 - mx) + nr * ((p[1] + q[1]) / 2 - mr) < 0) { nx = -nx; nr = -nr; }
    for (let j = 0; j < n; j++) { const a = a0 + ((a1 - a0) * j) / n, b = a0 + ((a1 - a0) * (j + 1)) / n, na = P([nx, nr], a), nb = P([nx, nr], b); tri(k, P(p, a), P(q, a), P(q, b), na, na, nb); tri(k, P(p, a), P(q, b), P(p, b), na, nb, nb); }
  });
  if (!full) for (const [a, s] of [[a0, -1], [a1, 1]]) { const m: V3 = [0, -Math.sin(a) * s, Math.cos(a) * s]; for (let i = 1; i < o.length - 1; i++) tri(k, P(o[0], a), P(o[i], a), P(o[i + 1], a), m, m, m); }
  return k;
}
/** what follows is built along the line from a to c: its foot at a, y pointing at c */
function along(k: Kit, a: V3, c: V3, up = 0): Kit {
  const d = new THREE.Vector3(...minus(c, a)).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d), 'YXZ'); return k.at(a[0] + d.x * up, a[1] + d.y * up, a[2] + d.z * up, e.x, e.y, e.z);
}
/** turned round the axle: [radius, x] */
const axle = (k: Kit, prof: [number, number][], n = 24, y = 0, z = 0, x = 0) => { k.at(x, y, z, 0, 0, -Math.PI / 2).lathe(prof[prof.length - 1][1] < prof[0][1] ? [...prof].reverse() : prof, n).at(); };
const bolt = (k: Kit, x: number, y: number, z: number, r = .006, h = .006) => axle(k, [[0, -.002], [r, -.002], [r, h * .7], [r * .7, h], [0, h]], 6, y, z, x);

const CAL = ['#2b2f36', '#307bee', '#e71d1d', '#26cea2', '#f3c43f'], DISC = ['#34353a', '#959799', '#3e3f43', '#4a4c50', '#bcb7ac'];
/** disc, caliper, pads and the duct that feeds them. The outer face of the wheel is towards +x, the front of the car towards +z */
export function brakeGeometry(n: number): THREE.BufferGeometry {
  const k = new Kit(), full = Math.PI, H = .016, holes = n === 1 || n === 4, rough = n === 4 ? .34 : .46, metal = n === 1 ? .75 : n === 4 ? .35 : .22;
  // ── the disc: two plates with vanes between them, drilled through where it is a drilled one
  for (const s of [1, -1] as const) {
    const X0 = s * .007, X1 = s * H; k.use(DISC[n], rough, metal);
    if (holes) {
      const R = [.090, .117, .144, .171, .198], N = 30, m: V3 = [s, 0, 0], at = (r: number, a: number, x: number): V3 => [x, Math.cos(a) * r, Math.sin(a) * r];
      for (let i = 0; i < 4; i++) for (let j = 0; j < N; j++) {
        const rc = (R[i] + R[i + 1]) / 2, tw = -rc * 26 * TAU / N, a0 = (j / N) * TAU + tw, da = TAU / N, hr = .0070; // the same rows as between the spokes of the car
        const ring = Array.from({ length: 8 }, (_, q) => { const t = (q / 8) * TAU, u = Math.cos(t), v = Math.sin(t), m2 = Math.max(Math.abs(u), Math.abs(v)); return { o: [rc + (v / m2) * (R[i + 1] - R[i]) / 2, a0 + (u / m2) * da / 2] as const, h: [rc + v * hr, a0 + (u * hr) / rc] as const, n: [0, 0, 0] as V3, u, v }; });
        const inn = (q: (typeof ring)[0]): V3 => { const a = q.h[1]; return [0, -(Math.cos(a) * q.v - Math.sin(a) * q.u), -(Math.sin(a) * q.v + Math.cos(a) * q.u)]; };
        for (let q = 0; q < 8; q++) {
          const A = ring[q], B = ring[(q + 1) % 8]; k.use(DISC[n], rough + (i % 2 ? .05 : 0), metal);
          const ao = at(A.o[0], A.o[1], X1), bo = at(B.o[0], B.o[1], X1), ah = at(A.h[0], A.h[1], X1), bh = at(B.h[0], B.h[1], X1); tri(k, ao, bo, bh, m, m, m); tri(k, ao, bh, ah, m, m, m);
          k.use(DISC[n], .7, .1, S.plain, .35); const ai = at(A.h[0], A.h[1], X0), bi = at(B.h[0], B.h[1], X0), na = inn(A), nb = inn(B); tri(k, ah, bh, bi, na, nb, nb); tri(k, ah, bi, ai, na, nb, na);
        }
      }
      k.use(DISC[n], rough, metal); sweep(k, [[X0, .1975], [X1 * .94, .1975], [X1, .198], [X1 * .8, .1995], [X0, .1995]], -full, full, 60); sweep(k, [[X0, .087], [X1, .087], [X1, .0905], [X0, .0905]], -full, full, 48);
    } else {
      // turned, not cast: rings that take the light a little differently
      const R = [.087, .092, .113, .134, .155, .176, .194, .198]; for (let i = 1; i < R.length; i++) { k.use(DISC[n], rough + (i % 2 ? .10 : -.04), metal, S.plain, i % 2 ? .92 : 1.08); const e = i === 1 || i === R.length - 1 ? .0014 : 0; sweep(k, [[X0, R[i - 1]], [X1 - s * (i === 1 ? e : 0), R[i - 1]], [X1 - s * (i === 1 ? 0 : e), R[i]], [X0, R[i]]], -full, full, 60); }
      if (n === 2) { k.use('#0a0a0b', .8); for (let j = 0; j < 12; j++) for (let q = 0; q < 5; q++) { const a = (j / 12) * TAU + q * .055, r = .103 + q * .019; k.at(X1, Math.cos(a) * r, Math.sin(a) * r, a + .36, 0, 0).box(0, 0, 0, .0012, .021, .0042, 0); } k.at(); }
    }
  }
  k.use(DISC[n], .7, .2, S.plain, .5); for (let i = 0; i < 44; i++) k.at(0, 0, 0, (i / 44) * TAU, 0, 0).box(0, .143, .012, .0142, .108, .0042, 0); k.at();
  // ── the bell that carries it: titanium, driven by a ring of bolts
  k.use(n === 4 ? '#d2a94a' : '#8d8f95', .28, 1); axle(k, [[.050, -.004], [.090, -.004], [.090, .004], [.078, .010], [.070, .034], [.050, .040], [.036, .040], [.036, .030], [.046, .028], [.046, -.004]], 44);
  k.use('#dfe3e8', .2, 1); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; bolt(k, .006, Math.cos(a) * .083, Math.sin(a) * .083, .0052, .0075); }
  k.use('#16181c', .5, .3); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + .26; axle(k, [[0, .0385], [.0085, .0385], [.0085, .0412], [0, .0412]], 12, Math.cos(a) * .056, Math.sin(a) * .056); }
  // hub and wheel nut
  k.use('#b9bec6', .25, 1); axle(k, [[0, -.09], [.032, -.09], [.032, .05], [.024, .054], [.024, .088], [.020, .092], [0, .092]], 24); k.use('#ffffff', .35, .5, S.accent); axle(k, [[.024, .054], [.031, .056], [.031, .070], [.024, .073]], 6);

  // ── caliper: two halves over the top of the disc, bridges between them, six pistons
  const cal: [string, number, number] = [CAL[n], .30, n === 0 ? .6 : .12], A = .90; k.use(...cal);
  both((s) => {
    sweep(k, [[s * .0245, .110], [s * .049, .110], [s * .057, .119], [s * .057, .196], [s * .046, .2125], [s * .0245, .2125]], -A, A, 30);
    k.use(cal[0], .42, cal[2], S.plain, .72); for (const a of [-.52, 0, .52]) axle(k, [[0, 0], [.0265, 0], [.0265, .0045], [.0235, .007], [0, .007]].map(([r, x]) => [r, s * x] as [number, number]), 24, Math.cos(a) * .156, Math.sin(a) * .156, s * .057);
    k.use('#dfe3e8', .22, 1); for (const a of [-.52, 0, .52]) { const y = Math.cos(a) * .156, z = Math.sin(a) * .156; axle(k, [[0, 0], [.0135, 0], [.0135, .0025], [.0115, .004], [0, .004]].map(([r, x]) => [r, s * x] as [number, number]), 6, y, z, s * .064); }
    k.use('#dfe3e8', .22, 1); for (const a of [-.80, -.27, .27, .80]) for (const r of [.126, .192]) { const y = Math.cos(a) * r, z = Math.sin(a) * r; axle(k, [[0, 0], [.0052, 0], [.0052, .005], [0, .005]].map(([q, x]) => [q, s * x] as [number, number]), 6, y, z, s * .057); }
    k.use(...cal);
  });
  for (const [a, b] of [[-A, -.62], [-.17, .17], [.62, A]]) sweep(k, [[-.046, .2065], [.046, .2065], [.040, .2215], [-.040, .2215]], a, b, 10);
  k.at(0, .2225, 0, -Math.PI / 2, 0, Math.PI / 2).use('#ffffff', .45, 0, S.print).box(0, 0, 0, .066, .0165, .0008, 0, LABEL.flash).at();
  // pads: thicker and with ears on the hard ones
  const B = n === 2 ? 1.06 : .80; both((s) => { k.use(n === 2 ? '#1a1a1c' : '#232326', .85); sweep(k, [[s * .0164, .114], [s * .0205, .114], [s * .0205, .194], [s * .0164, .194]], -B, B, 24); k.use(n === 2 ? '#c4703a' : n === 4 ? '#c9b26a' : '#7d828a', .35, .9); sweep(k, [[s * .0205, .114], [s * .0243, .114], [s * .0243, n === 2 ? .206 : .2], [s * .0205, n === 2 ? .206 : .2]], -B, B, 24); });
  // the bleed line that joins the halves
  k.use('#cfd4da', .2, 1).pipe(bend([[-.060, .118, -.158], [-.062, .128, -.176], [-.030, .150, -.188], [.030, .150, -.188], [.062, .128, -.176], [.060, .118, -.158]], 6), .0038, 8);

  // ── on the inside: the duct that feeds it, a size of its own per part
  const d = [1, 1.55, 1, .9, 1.3][n]; k.use('#111317', .4, .2);
  if (n !== 3) axle(k, [[.05, -.062], [.128, -.050], [.134, -.046], [.134, -.040], [.05, -.052]], 40);
  k.at(-.092, 0, 0, 0, 0, 0, .62, 1.25, 1).pipe(bend([[.02, 0, .045], [0, 0, .10], [0, 0, .17], [0, 0, .235]], 6), (q) => (.028 + .017 * q) * d, 22, false); k.use('#0a0b0d', .8, 0, S.plain, .5).pipe([[0, 0, .234], [0, 0, .15]], .0435 * d, 22).at();
  k.use('#ffffff', .4, .1, S.accent); { const r = .045 * d; k.at(-.092, 0, .234, Math.PI / 2, 0, 0, .62, 1, 1.25).lathe([[r * .90, -.005], [r * 1.05, -.005], [r * 1.05, .005], [r * .90, .005]], 24).at(); }
  // ── the one that makes current: a generator round the hub, copper in it, an orange lead out
  if (n === 3) {
    k.use('#1a1d22', .35, .6); sweep(k, [[-.080, .096], [-.036, .096], [-.036, .124], [-.044, .131], [-.072, .131], [-.080, .124]], -full, full, 48); k.use('#e07b39', .28, 1); for (let i = 0; i < 24; i++) k.at(0, 0, 0, (i / 24) * TAU, 0, 0).box(-.080, .110, 0, .010, .024, .018, .005); k.at();
    k.use('#31ffc0', .4, 0, S.glow, 1.4); sweep(k, [[-.0845, .1265], [-.081, .1265], [-.081, .1295], [-.0845, .1295]], -full, full, 48);
    k.use('#1a1d22', .35, .6); axle(k, [[.034, -.084], [.094, -.084], [.094, -.078], [.034, -.078]], 36); k.use('#ff7a18', .4); both((s) => k.pipe(bend([[-.066, -.118, s * .022], [-.070, -.155, s * .022], [-.10, -.185, s * .016], [-.15, -.195, s * .012]], 6), .0085, 10)); k.use('#15171b', .5).box(-.160, -.195, 0, .030, .034, .062, .006);
  }
  return k.build();
}

/** what stands round the arms of the front left corner, in car space: the upright with its hub, the plate on the chassis, and the spring in detail */
export const ROD: [V3, V3] = [[.60, .235, 1.95], [.12, .515, 1.87]];
export function cornerGeometry(n: number): THREE.BufferGeometry {
  const k = new Kit(), [a, c] = ROD, len = Math.hypot(...minus(c, a));
  // ── upright and hub
  k.use('#aab0b8', .32, 1); const U: V3[] = [[.700, .205, 1.95], [.708, .30, 1.95], [.708, .42, 1.95], [.700, .505, 1.95]];
  both((s) => k.pipe(bend(U.map(([x, y, z], i) => [x, y, z + s * (i === 0 || i === 3 ? .012 : .042)] as V3), 5), .0125, 10)); k.box(.704, .212, 1.95, .034, .026, .050, .006).box(.704, .498, 1.95, .034, .026, .050, .006); for (const y of [.275, .435]) k.box(.707, y, 1.95, .018, .014, .080, .004);
  k.use('#8d9299', .3, 1); axle(k, [[.030, 0], [.062, 0], [.062, .020], [.052, .034], [.052, .050], [.030, .056]], 32, .356, 1.95, .676); k.use('#1a1c20', .4, .5); axle(k, [[0, .050], [.076, .050], [.079, .053], [.079, .060], [.040, .066], [.036, .110], [0, .110]], 36, .356, 1.95, .676);
  k.use('#dfe3e8', .2, 1); for (let i = 0; i < 8; i++) { const q = (i / 8) * TAU; bolt(k, .738, .356 + Math.cos(q) * .064, 1.95 + Math.sin(q) * .064, .006, .008); } k.use('#ffffff', .35, .5, S.accent); axle(k, [[0, .108], [.034, .108], [.034, .122], [.027, .134], [0, .134]], 6, .356, 1.95, .676);
  k.use('#aab0b8', .32, 1).pipe([[.700, .400, 1.985], [.668, .405, 2.055], [.655, .405, 2.085]], .010, 8); // steering arm
  // ── the side of the chassis: a carbon frame with what the arms are pinned to
  k.at(.137, .372, 1.87, 0, -.060, 0); k.use('#1b1e23', .36, .3); both((s) => k.box(0, s * .150, 0, .016, .044, .800, .006)); k.box(0, 0, -.378, .016, .300, .044, .006).box(0, 0, .312, .016, .300, .176, .006); for (const z of [-.13, .10]) k.box(0, 0, z, .014, .280, .036, .005);
  k.use('#c9ced5', .24, 1); for (const y of [-.150, .150]) for (let i = 0; i < 7; i++) both((s) => k.at(.137 - (i - 3) * .0069 + s * .008, .372 + y, 1.87 + (i - 3) * .115, 0, 0, -s * Math.PI / 2).lathe([[0, 0], [.006, 0], [.006, .003], [0, .004]], 6)); k.at();
  k.use('#c9ced5', .24, 1); for (const [x, y, z] of [[.137, .462, 2.17], [.176, .505, 1.62], [.128, .245, 2.22], [.178, .245, 1.52], [.137, .375, 2.14]] as V3[]) { both((s) => k.box(x + .012, y, z + s * .017, .040, .034, .006, .002)); k.at(x + .018, y, z, Math.PI / 2).lathe([[0, -.026], [.0068, -.026], [.0068, .026], [0, .026]], 10); k.at(); }
  // rod ends
  k.use('#dfe3e8', .18, 1); for (const [x, y, z] of [[.70, .488, 1.95], [.70, .222, 1.95], [.655, .405, 2.085], [...a], [...c]] as V3[]) k.at(x, y, z).lathe([[0, -.015], [.0088, -.0125], [.0148, -.005], [.0148, .005], [.0088, .0125], [0, .015]], 14, true); k.at();
  // the rocker the rod works on
  k.use(n === 3 ? '#b08d4a' : '#aab0b8', .28, 1); k.at(.128, .520, 1.87, 0, 0, .52).box(-.012, .006, 0, .062, .014, .040, .005).at();

  // ── the spring on the rod, as on the car: what it is made of, how thick, how far apart the coils
  const lo = .22 * len, hi = .74 * len, L = hi - lo, coil = (r: number, wire: number, turns: number, y0 = lo + .012, y1 = hi - .012) => { const m = turns * 18; k.pipe(Array.from({ length: m + 1 }, (_, i) => { const q = i / m, e = Math.min(1, Math.min(q, 1 - q) * turns * 1.1), w = q * turns * TAU; return [Math.cos(w) * r, y0 + (y1 - y0) * (q + (e - 1) * .012 * Math.sign(.5 - q)), Math.sin(w) * r] as V3; }), wire, 8); };
  const cap = (y: number, r: number, h = .010) => k.lathe([[0, y - h / 2], [r * .94, y - h / 2], [r, y - h * .2], [r, y + h * .2], [r * .94, y + h / 2], [0, y + h / 2]], 26);
  along(k, a, c);
  if (n === 0) { k.use('#a9afb7', .3, 1); cap(.045, .016, .022); cap(len - .045, .016, .022); }
  else if (n === 1) { // soft: thin blue wire, wide apart, round a slim silver damper
    k.use('#cfd4da', .16, 1).lathe([[.011, lo], [.011, hi]], 18); k.use('#4a4f58', .35, .8).lathe([[0, lo - .004], [.0175, lo], [.0175, lo + L * .55], [.012, lo + L * .58]], 22); k.use('#2f7ef0', .24, .1); coil(.0335, .0043, 6.5); k.use('#c9ced5', .24, 1); cap(lo + .004, .038); cap(hi - .004, .038);
  } else if (n === 2) { // hard: thick red wire, hardly a gap
    k.use('#cfd4da', .16, 1).lathe([[.014, lo], [.014, hi]], 18); k.use('#1a1c20', .35, .6).lathe([[0, lo - .004], [.0215, lo], [.0215, lo + L * .6], [.015, lo + L * .63]], 22); k.use('#e23b2e', .24, .1); coil(.0345, .0086, 9); k.use('#1a1c20', .35, .7); cap(lo + .002, .044, .014); cap(hi - .002, .044, .014); k.use('#c9ced5', .24, 1); cap(lo - .012, .030, .010); cap(hi + .012, .030, .010);
  } else if (n === 3) { // the long-run damper: a gold tube, its gas in a bottle beside it
    k.use('#c79a45', .22, 1).lathe([[0, lo], [.028, lo], [.030, lo + .006], [.030, lo + L * .70], [.026, lo + L * .73], [.0, lo + L * .73]], 30); k.use('#dfe3e8', .10, 1).lathe([[.012, lo + L * .7], [.012, hi]], 20); k.use('#14161a', .4, .4); for (const q of [.10, .60]) k.lathe([[.0302, lo + L * q], [.0322, lo + L * q + .002], [.0322, lo + L * q + .016], [.0302, lo + L * q + .018]], 30); cap(hi, .022, .016);
    k.use('#2f7ef0', .3, .5); k.lathe([[.0302, lo + L * .32], [.0365, lo + L * .32 + .003], [.0365, lo + L * .32 + .013], [.0302, lo + L * .32 + .016]], 14);
    const off = .060; k.use('#c79a45', .22, 1); for (let i = 0; i < 1; i++) { along(k, [a[0] + off * .48, a[1] + off * .84, a[2]], [c[0] + off * .48, c[1] + off * .84, c[2]]).lathe([[0, lo + .02], [.017, lo + .024], [.019, lo + .030], [.019, lo + .150], [.015, lo + .160], [0, lo + .160]], 24); k.use('#14161a', .4, .4).lathe([[.0192, lo + .05], [.021, lo + .052], [.021, lo + .064], [.0192, lo + .066]], 24); k.use('#2f7ef0', .3, .5).lathe([[0, lo + .158], [.011, lo + .158], [.011, lo + .172], [0, lo + .172]], 8); }
    along(k, a, c); k.use('#c9ced5', .2, 1).pipe(bend([[.024, lo + .03, 0], [.036, lo + .015, 0], [.05, lo + .012, 0], [.055, lo + .025, 0]], 5), .005, 8);
  } else { // active: the spring is a computer. A ribbed actuator, two pressure lines, a box that thinks
    k.use('#ffffff', .24, .15, S.accent); const N = 9; for (let i = 0; i < N; i++) { const y = lo + .010 + (i * (L - .02)) / N; k.lathe([[.029, y], [.037, y + .003], [.037, y + (L - .02) / N - .006], [.029, y + (L - .02) / N - .003]], 30); } k.use('#101216', .4, .4).lathe([[0, lo], [.030, lo], [.030, hi], [0, hi]], 26); k.use('#c9ced5', .2, 1); cap(lo, .036, .012); cap(hi, .036, .012);
    k.use('#c9ced5', .16, 1); both((s) => k.pipe(bend([[.028, lo + L * (.5 + s * .3), .010 * s], [.052, lo + L * (.5 + s * .3), .014 * s], [.066, lo + L * .75, .016 * s], [.062, hi + .05, .018 * s], [.022, hi + .115, .018 * s]], 6), .0052, 8));
    k.use('#15171b', .42, .3).at(.176, .352, 1.87, 0, -.060, 0).box(.006, 0, 0, .040, .100, .180, .008); k.use('#3fe6ff', .4, 0, S.glow, 1.3); for (let i = 0; i < 5; i++) k.box(.0265, .026, -.060 + i * .030, .002, .008, .018, 0); k.use('#ff7a18', .4).at().pipe(bend([[.19, .31, 1.80], [.20, .27, 1.78], [.19, .235, 1.74], [.15, .225, 1.70]], 5), .008, 8);
  }
  k.at(); return k.build();
}

/** how the strip of light on the engine cover looks per battery: colour, length, number of cells (car/body.ts CHARGE, car/material.ts) */
const LIT = [null, { c: '#b4ff43', len: .32, n: 8 }, { c: '#3a95ff', len: .86, n: 21 }, { c: '#ff59df', len: .36, n: 9 }, { c: '#61eeff', len: .74, n: 18 }] as const;
/** the battery out of the car, its long side along z, standing on the floor at y = 0 */
export function batteryGeometry(n: number): THREE.BufferGeometry {
  const k = new Kit(), Z = [.56, .46, .86, .62, .74][n], W = .34, h = [.150, .150, .245, .150, .190][n];
  // tray with ribs and feet
  k.use('#14161a', .36, .3).box(0, .030, 0, W + .030, .044, Z + .030, .012); k.use('#c9ced5', .26, 1); both((s) => { for (const z of [-Z / 2 + .06, Z / 2 - .06]) { k.box(s * (W / 2 + .026), .016, z, .034, .012, .052, .003); k.at(s * (W / 2 + .032), .022, z).lathe([[0, 0], [.009, 0], [.009, .009], [0, .009]], 6).at(); } });
  k.use('#1d2026', .5, .3); for (let i = 0; i < Math.round(Z / .07); i++) both((s) => k.box(s * (W / 2 + .016), .032, -Z / 2 + .035 + i * .07, .006, .034, .012, .002));
  const top = .052, lead = (x: number, y: number, z: number, d = 1) => { // orange plug with a cable that leaves over the edge
    k.use('#ff7a18', .38).box(x, y + .018, z, .050, .036, .040, .007); k.use('#15171b', .45, .2).box(x, y + .040, z, .036, .010, .028, .003); k.use('#ff7a18', .38).pipe(bend([[x, y + .018, z + d * .018], [x, y + .020, z + d * .05], [x, y + .004, z + d * .082], [x, y - .050, z + d * .096]], 6), .0125, 12);
  };
  const glow = (y: number, len: number) => { const q = LIT[n]!, p = len / q.n; both((s) => { k.use('#060708', .3).box(s * (W / 2 + .001), y, 0, .010, .024, len + .016, .003); k.use(q.c, .4, 0, S.glow, 1.15); for (let i = 0; i < q.n; i++) k.box(s * (W / 2 + .0062), y, len / 2 - p * (i + .5), .0015, .013, p * .70, 0); }); };
  const strap = (z: number, y: number, col = '#c9ced5') => { k.use(col, .26, 1).box(0, y + .003, z, W + .006, .006, .022, .002); both((s) => { k.box(s * (W / 2 + .002), (y + top) / 2, z, .006, y - top, .022, .002); k.at(s * (W / 2 - .030), y + .006, z).lathe([[0, 0], [.007, 0], [.007, .006], [0, .006]], 6).at(); }); };

  if (n === 0) { // two plain modules side by side under steel straps
    both((s) => { k.use('#2b2f36', .5, .25).box(s * W / 4, top + h / 2, 0, W / 2 - .008, h, Z - .02, .014); k.use('#3a3f48', .45, .3); for (let i = 0; i < 7; i++) k.box(s * W / 4, top + h, -Z / 2 + .075 + i * (Z - .15) / 6, W / 2 - .045, .008, .030, .003); });
    strap(-Z * .27, top + h + .004); strap(Z * .27, top + h + .004); k.use('#b9bec6', .25, 1).box(0, top + h + .006, 0, .040, .008, Z * .40, .003); lead(-.075, top + h, Z / 2 - .06); lead(.075, top + h, Z / 2 - .06);
  } else if (n === 1) { // quick to fill: thin pouches on edge with air between them, copper tabs on every one
    const N = 13; for (let i = 0; i < N; i++) { const z = -Z / 2 + .05 + (i * (Z - .10)) / (N - 1); k.use('#c3c8d0', .30, .85).box(0, top + h / 2, z, W - .040, h, .017, .005); k.use('#17191d', .5).box(0, top + h * .5, z + .010, W - .10, h * .7, .002, 0); k.use(i % 2 ? '#d98242' : '#d9dde2', .25, 1); both((s) => k.box(s * .085, top + h + .008, z, .050, .018, .005, .001)); }
    k.use('#d98242', .22, 1); both((s) => k.box(s * .085, top + h + .019, 0, .026, .006, Z - .085, .002)); k.use('#101216', .4, .3); both((s) => { k.box(0, top + h * .52, s * (Z / 2 - .012), W - .006, h + .012, .018, .006); for (const y of [.22, .80]) k.box(s * (W / 2 - .008), top + h * y, 0, .012, .016, Z - .03, .003); });
    glow(top + h * .52, LIT[1].len); lead(-.085, top + h + .016, Z / 2 - .045); lead(.085, top + h + .016, Z / 2 - .045);
  } else if (n === 2) { // a lot of it: two storeys of round cells behind a clear side, long
    const F = h / 2 - .010, N = 15; for (const f of [0, 1]) {
      const y = top + .004 + f * (h / 2); k.use('#0f1115', .5).box(0, y + F / 2, 0, W - .080, F, Z - .03, .004); for (let i = 0; i < N; i++) both((s) => { const z = -Z / 2 + .045 + (i * (Z - .09)) / (N - 1); k.use(i % 2 ? '#2a5fc4' : '#3472e6', .28, .35).at(s * (W / 2 - .038), y, z).lathe([[.0245, .006], [.0245, F - .010]], 16); k.use('#e2e6eb', .2, 1).lathe([[0, F - .004], [.010, F - .004], [.010, F - .010], [.022, F - .010], [.0245, F - .012]], 14); k.use('#0c0d10', .5).lathe([[0, .002], [.0245, .002], [.0245, .010]], 12).at(); });
      k.use('#15171b', .4, .3); both((s) => { for (const q of [.002, F]) k.box(s * (W / 2 - .034), y + q, 0, .064, .007, Z - .012, .002); });
    }
    k.use('#17191d', .34, .3).box(0, top + h + .008, 0, W + .004, .018, Z + .004, .007); k.use('#22262d', .45, .3); for (let i = 0; i < 9; i++) k.box(0, top + h + .020, -Z / 2 + .09 + i * (Z - .30) / 8, W - .07, .006, .040, .002);
    for (const z of [-Z / 2 + .006, Z / 2 - .006, 0]) strap(z, top + h + .018, '#8d939b'); glow(top + h + .008, LIT[2].len - .04); lead(-.085, top + h + .016, Z / 2 - .062); lead(.085, top + h + .016, Z / 2 - .062);
  } else if (n === 3) { // the inverter on top is the point: fins, copper, three phases out of it
    k.use('#2b2f36', .5, .25).box(0, top + h / 2, 0, W - .008, h, Z - .02, .014); strap(-Z * .34, top + h + .004, '#8d939b'); const y = top + h + .008, z0 = -.045; k.use('#1b1e23', .32, .6).box(0, y + .030, z0, W - .050, .058, .34, .010); k.use('#c5cad1', .24, 1); for (let i = 0; i < 17; i++) k.box(-.128 + i * .016, y + .083, z0 - .02, .0055, .050, .270, .001);
    k.use('#d98242', .20, 1); for (let i = 0; i < 3; i++) { const x = -.075 + i * .075; k.box(x, y + .032, z0 + .195, .030, .010, .070, .002); k.at(x, y + .037, z0 + .212).use('#dfe3e8', .2, 1).lathe([[0, 0], [.008, 0], [.008, .008], [0, .008]], 6).at(); k.use('#ff7a18', .36).pipe(bend([[x, y + .032, z0 + .215], [x, y + .034, z0 + .262], [x, y + .010, z0 + .318], [x, y - .085, z0 + .345], [x, y - .165, z0 + .350]], 6), .0165, 14); k.use('#d98242', .20, 1); }
    glow(top + h * .55, LIT[3].len);
  } else { // solid state: thin plates of ceramic and gold, no liquid, no straps, one block
    const N = 9, p = h / N; for (let i = 0; i < N; i++) { const y = top + p * (i + .5), g = i % 2; k.use(g ? '#d7a43c' : '#eceae4', g ? .20 : .26, g ? 1 : .05).box(0, y, 0, W - (g ? .022 : .006), p * .96, Z - (g ? .034 : .018), g ? .002 : .005); }
    k.use('#eceae4', .22, .05).box(0, top + h + .008, 0, W - .004, .016, Z - .016, .007); k.use('#d7a43c', .18, 1).box(0, top + h + .0165, -.02, W - .09, .003, Z - .26, .001); k.use('#15171b', .35, .3); both((s) => { k.box(0, top + h / 2, s * (Z / 2 - .006), W + .002, h + .020, .022, .007); });
    glow(top + h * .5, LIT[4].len - .08); k.use('#61eeff', .4, 0, S.glow, 1.1); both((s) => k.box(s * (W / 2 - .045), top + h + .017, -.02, .004, .003, Z - .20, 0)); lead(-.095, top + h + .012, Z / 2 - .055); lead(.095, top + h + .012, Z / 2 - .055);
  }
  // what it says on it
  const sign = (r: Rect, y: number, z: number, w: number, hh: number) => k.use('#ffffff', .5, 0, S.print).at(0, y, z, -Math.PI / 2, 0, 0).box(0, 0, 0, w, hh, .0012, 0, r).at();
  if (n === 0) { sign(LABEL.volt, top + h + .0125, -.0, .0, .0); k.use('#ffffff', .5, 0, S.print).at(W / 2 - .0035, top + h * .52, 0, 0, Math.PI / 2, 0).box(0, 0, 0, .240, .060, .0016, 0, LABEL.volt).at(-W / 2 + .0035, top + h * .52, 0, 0, -Math.PI / 2, 0).box(0, 0, 0, .240, .060, .0016, 0, LABEL.volt).at(); }
  else if (n === 2) sign(LABEL.pack, top + h + .0245, -.06, .150, .0375); else if (n === 3) { both((s) => k.use('#ffffff', .5, 0, S.print).at(s * (W / 2 - .0245), top + h + .040, -.045, 0, s * Math.PI / 2, 0).box(0, 0, 0, .150, .0375, .0012, 0, LABEL.volt).at()); }
  else if (n === 4) sign(LABEL.solid, top + h + .0185, -.02, .20, .05);
  return k.build();
}
