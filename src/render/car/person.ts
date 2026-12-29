/**
 * One mechanic: a low-poly body in fifteen stiff pieces and the sums that put hands and feet where they are wanted (two-bone IK).
 * Free of three.js, so the race's pit crew (crew.ts) and the garage of the loading film (film/cast.ts) move the same people.
 */
import { MeshBuilder, type MeshData, type V3 } from './mesh';

/** pieces of a body, and texels a row of them takes */
export const B = { torso: 0, head: 1, uaL: 2, faL: 3, uaR: 4, faR: 5, thL: 6, shL: 7, thR: 8, shR: 9, ftL: 10, ftR: 11, gun: 12, jack: 13, stand: 14 };
const UA = .29, FA = .27, TH = .43, SH = .42;
export const BONES = 15, TW = BONES * 3;

/** `bare`: no helmet, but a face, a cap and a headset: the people who do not work at the car. `fine`: for a camera that stands among them, round shoulders, elbows and knees and a collar */
export function personMesh(bare = false, fine = false): MeshData {
  const b = new MeshBuilder(), k = (kind: number, rough = .8, metal = 0) => { b.surf = { rough, metal, kind }; };
  const rings = (bone: number, r: [number, number, number, number, number][], n: number, kind: (i: number) => number, rough = .8) => { // [y, rx, rz, dz, dx]
    b.part = bone; if (fine) n = Math.round(n * 1.6);
    for (let i = 0; i < r.length - 1; i++) { k(kind(i), rough); b.grid(2, n + 1, (q, j) => { const s = r[i + q], a = (j / n) * Math.PI * 2; return [s[4] + Math.cos(a) * s[1], s[0], s[3] + Math.sin(a) * s[2]]; }, { group: 'b' + bone, crease: 75, from: [(r[i][4] + r[i + 1][4]) / 2, (r[i][0] + r[i + 1][0]) / 2, (r[i][3] + r[i + 1][3]) / 2] }); }
  };
  if (fine) limbs(rings); else {
  // torso with a coloured yoke, belt line and hip block
  rings(B.torso, [[-.13, .03, .03, 0, 0], [-.11, .135, .10, 0, 0], [.02, .150, .110, 0, 0], [.06, .148, .108, 0, 0], [.24, .168, .118, .01, 0], [.36, .195, .118, .005, 0], [.45, .165, .095, -.005, 0], [.50, .075, .075, 0, 0], [.55, .06, .06, .01, 0]], 10, (i) => (i === 2 ? 3 : i >= 5 ? 1 : 0));
  for (const [u, f] of [[B.uaL, B.faL], [B.uaR, B.faR]]) {
    rings(u, [[-.055, .02, .02, 0, 0], [-.03, .055, .055, 0, 0], [.05, .062, .060, 0, 0], [.20, .050, .050, 0, 0], [UA + .02, .043, .043, 0, 0]], 7, (i) => (i < 2 ? 1 : 0));
    rings(f, [[-.02, .043, .043, 0, 0], [.06, .046, .046, 0, 0], [.19, .034, .034, 0, 0], [.20, .044, .044, 0, 0], [.235, .046, .040, 0, 0], [.31, .042, .032, 0, 0], [.345, .015, .015, 0, 0]], 7, (i) => (i > 1 ? 3 : 0));
  }
  for (const [t, s] of [[B.thL, B.shL], [B.thR, B.shR]]) {
    rings(t, [[-.06, .03, .03, 0, 0], [-.03, .085, .088, 0, 0], [.10, .088, .092, 0, 0], [.32, .064, .066, 0, 0], [TH + .02, .056, .058, 0, 0]], 8, () => 0);
    rings(s, [[-.05, .02, .02, .01, 0], [-.03, .060, .066, .012, 0], [.05, .062, .070, .012, 0], [.07, .056, .058, 0, 0], [.16, .056, .060, -.008, 0], [SH, .042, .044, 0, 0]], 8, (i) => (i < 2 ? 3 : i === 3 ? 0 : 0));
  } }
  for (const ft of [B.ftL, B.ftR]) { b.part = ft; k(3, .7); b.ellipsoid([0, -.015, .055], [.050, .060, .135], fine ? 6 : 4, fine ? 12 : 8, { e: .7 }); }
  b.part = B.head; if (bare) headset(b, k); else {
    // helmet: shell, visor band, chin
    k(2, .3); b.ellipsoid([0, .135, .01], [.122, .142, .148], fine ? 11 : 7, fine ? 18 : 11, {});
    k(4, .1); b.ellipsoid([0, .135, .015], [.125, .140, .151], fine ? 4 : 2, fine ? 12 : 7, { range: [-.22, .42, -1.15, 1.15] });
  }
  // wheel gun: axis +Y points at the nut
  b.part = B.gun; k(7, .35, .8); b.tube([[0, -.06, 0], [0, -.04, 0], [0, .15, 0], [0, .17, 0]], 8, (t) => (t < .1 || t > .9 ? .030 : .048), (t) => (t < .1 || t > .9 ? .030 : .048), [1, 0, 0], { cap: true });
  k(3, .5); b.tube([[0, .16, 0], [0, .27, 0]], 8, .034, .034, [1, 0, 0], { cap: true }); b.box([0, .0, -.085], [.020, 0, 0], [0, .026, 0], [0, 0, .060]); k(1, .6); b.box([0, .06, .052], [.018, 0, 0], [0, .06, 0], [0, 0, .008]);
  // lever jack: rails from the lifting pad to the handle
  b.part = B.jack; k(7, .4, .7); for (const s of [-1, 1]) b.tube([[s * .07, 0, 0], [s * .11, .35, 0], [s * .16, .93, 0]], 6, .015, .015, [1, 0, 0]);
  b.tube([[-.19, .93, 0], [.19, .93, 0]], 6, .017, .017, [0, 1, 0], { cap: true }); b.tube([[-.10, .30, 0], [.10, .30, 0]], 6, .012, .012, [0, 1, 0]); k(1, .5); b.box([0, .0, .03], [.12, 0, 0], [0, .05, 0], [0, 0, .035]);
  k(3, .7); for (const s of [-1, 1]) b.tube([[s * .13, .20, -.03], [s * .165, .20, -.03]], 10, .075, .075, [0, 1, 0], { cap: true });
  // release light on a stand, facing the driver
  b.part = B.stand; k(3, .5); b.tube([[0, 0, 0], [0, 1.45, 0]], 6, .022, .022, [1, 0, 0]); b.box([0, .02, 0], [.20, 0, 0], [0, .02, 0], [0, 0, .20]); b.box([0, 1.50, 0], [.105, 0, 0], [0, .20, 0], [0, 0, .045]);
  const lens = (y: number, kind: number) => { k(kind, .3); b.fan(Array.from({ length: 12 }, (_, i): V3 => [Math.cos((i / 12) * 6.2832) * .072, y + Math.sin((i / 12) * 6.2832) * .072, -.047]), { dir: [0, 0, -1] }); }; lens(1.595, 5); lens(1.41, 6);
  return b.build();
}
/** the body for close views: the same measures, but joints that stay round however far they bend, a collar and cuffs */
function limbs(rings: (bone: number, r: [number, number, number, number, number][], n: number, kind: (i: number) => number, rough?: number) => void) {
  rings(B.torso, [[-.15, .04, .04, 0, 0], [-.13, .118, .092, 0, 0], [-.07, .152, .112, -.004, 0], [.02, .150, .110, 0, 0], [.024, .154, .114, 0, 0], [.056, .154, .114, 0, 0], [.06, .148, .108, 0, 0], [.16, .160, .114, .008, 0], [.27, .176, .121, .012, 0], [.36, .188, .118, .006, 0], [.41, .184, .108, 0, 0], [.45, .160, .094, -.005, 0], [.48, .118, .082, -.004, 0], [.50, .076, .074, 0, 0], [.505, .068, .068, .004, 0], [.545, .064, .064, .010, 0], [.56, .05, .05, .012, 0]], 12, (i) => (i >= 3 && i <= 5 ? 3 : i >= 14 ? 3 : i >= 9 ? 1 : 0));
  for (const [u, f] of [[B.uaL, B.faL], [B.uaR, B.faR]]) {
    rings(u, [[-.066, .006, .006, 0, 0], [-.058, .034, .034, 0, 0], [-.038, .054, .054, 0, 0], [-.008, .065, .065, 0, 0], [.03, .066, .065, 0, 0], [.09, .060, .059, 0, 0], [.12, .058, .057, 0, 0], [.22, .050, .051, -.002, 0], [UA, .046, .047, 0, 0], [UA + .025, .036, .037, 0, 0], [UA + .04, .012, .012, 0, 0]], 9, (i) => (i < 5 ? 1 : 0));
    rings(f, [[-.040, .012, .012, 0, 0], [-.025, .036, .037, 0, 0], [0, .046, .047, 0, 0], [.07, .047, .048, 0, 0], [.17, .037, .038, 0, 0], [.185, .036, .036, 0, 0], [.19, .042, .042, 0, 0], [.225, .043, .038, 0, 0], [.26, .046, .032, 0, 0], [.31, .042, .028, .004, 0], [.345, .026, .020, .010, 0], [.355, .006, .006, .012, 0]], 9, (i) => (i > 4 ? 3 : 0));
  }
  for (const [t, s] of [[B.thL, B.shL], [B.thR, B.shR]]) {
    rings(t, [[-.085, .01, .01, 0, 0], [-.07, .052, .054, 0, 0], [-.03, .086, .090, 0, 0], [.04, .091, .096, 0, 0], [.14, .084, .089, 0, 0], [.30, .066, .070, 0, 0], [TH - .02, .058, .062, 0, 0], [TH + .02, .053, .056, 0, 0], [TH + .045, .030, .032, 0, 0]], 10, () => 0);
    rings(s, [[-.055, .015, .015, .01, 0], [-.04, .046, .050, .011, 0], [-.01, .061, .067, .012, 0], [.05, .062, .069, .012, 0], [.065, .058, .064, .008, 0], [.075, .055, .058, 0, 0], [.17, .057, .062, -.010, 0], [.30, .049, .052, -.004, 0], [SH - .05, .046, .048, 0, 0], [SH - .045, .050, .052, 0, 0], [SH + .01, .046, .050, 0, 0]], 10, (i) => (i < 4 ? 3 : i > 8 ? 3 : 0));
  }
}
/** kinds 8 skin, 9 the cap in the team's colour, 3 the headset */
function headset(b: MeshBuilder, k: (kind: number, rough?: number, metal?: number) => void) {
  k(8, .6); b.ellipsoid([0, .115, .008], [.078, .112, .094], 7, 10, {}); b.ellipsoid([0, .095, .098], [.013, .022, .018], 3, 5, {}); k(9, .8); b.ellipsoid([0, .150, -.002], [.087, .092, .102], 5, 10, { range: [.12, 1.57, -3.1416, 3.1416] });
  b.grid(2, 7, (i, j) => { const a = (j / 6 - .5) * 1.7; return [Math.sin(a) * (.084 + i * .012), .166 - i * .014, .082 + Math.cos(a) * (.012 + i * .078)]; }, { dir: [0, 1, 0] }); b.grid(2, 7, (i, j) => { const a = (j / 6 - .5) * 1.7; return [Math.sin(a) * (.084 + i * .012), .163 - i * .014, .082 + Math.cos(a) * (.012 + i * .078)]; }, { dir: [0, -1, 0] });
  k(3, .5); for (const s of [-1, 1]) b.tube([[s * .070, .105, -.004], [s * .108, .105, -.004]], 9, .040, .046, [0, 1, 0], { cap: true }); b.tube(Array.from({ length: 9 }, (_, i): V3 => { const a = (i / 8 - .5) * 2.9; return [Math.sin(a) * .098, .125 + Math.cos(a) * .118, -.004]; }), 5, .010, .014, [0, 0, 1]); b.tube([[.096, .085, .01], [.080, .045, .085], [.030, .035, .112]], 4, .006, .006, [0, 1, 0], { cap: true });
}

/** rows of bone matrices, one row per person: what the shaders read */
export class Poser {
  constructor(readonly data: Float32Array) {}
  bone(row: number, b: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, fx: number, fy: number, fz: number) {
    let yx = bx - ax, yy = by - ay, yz = bz - az; const l = Math.hypot(yx, yy, yz) || 1; yx /= l; yy /= l; yz /= l;
    let k = fx * yx + fy * yy + fz * yz, zx = fx - yx * k, zy = fy - yy * k, zz = fz - yz * k, m = Math.hypot(zx, zy, zz); if (m < 1e-3) { zx = 1 - yx * yx; zy = -yx * yy; zz = -yx * yz; m = Math.hypot(zx, zy, zz) || 1; } zx /= m; zy /= m; zz /= m; k = 0;
    const o = (row * TW + b * 3) * 4, d = this.data; d[o] = yy * zz - yz * zy; d[o + 1] = yx; d[o + 2] = zx; d[o + 3] = ax; d[o + 4] = yz * zx - yx * zz; d[o + 5] = yy; d[o + 6] = zy; d[o + 7] = ay; d[o + 8] = yx * zy - yy * zx; d[o + 9] = yz; d[o + 10] = zz; d[o + 11] = az;
  }
  hide(row: number, b: number) { const o = (row * TW + b * 3) * 4; this.data.fill(0, o, o + 12); }
  /** two-bone chain from a to t; (px,py,pz) = direction the joint bends to */
  limb(row: number, b1: number, b2: number, ax: number, ay: number, az: number, tx: number, ty: number, tz: number, l1: number, l2: number, px: number, py: number, pz: number) {
    let dx = tx - ax, dy = ty - ay, dz = tz - az; const r = Math.hypot(dx, dy, dz) || 1e-3, d = Math.min(r, l1 + l2 - .004); dx /= r; dy /= r; dz /= r;
    const k = px * dx + py * dy + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; const pl = Math.hypot(px, py, pz) || 1, co = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), si = Math.sqrt(Math.max(0, 1 - co * co));
    const jx = ax + dx * l1 * co + (px / pl) * l1 * si, jy = ay + dy * l1 * co + (py / pl) * l1 * si, jz = az + dz * l1 * co + (pz / pl) * l1 * si, ex = ax + dx * d, ey = ay + dy * d, ez = az + dz * d;
    this.bone(row, b1, ax, ay, az, jx, jy, jz, px, py, pz); this.bone(row, b2, jx, jy, jz, ex, ey, ez, px, py, pz);
  }
  /** feet are local (left, forward, height of the heel); hands are in car space */
  person(row: number, bx: number, bz: number, yaw: number, h: number, lean: number, fl: number, ff: number, fh: number, gl: number, gf: number, gh: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, look: number) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sl = Math.sin(lean), cl = Math.cos(lean), hy = h, nx = bx + sy * sl * .5, ny = hy + cl * .5, nz = bz + cy * sl * .5;
    this.bone(row, B.torso, bx, hy, bz, nx, ny, nz, sy, 0, cy); const hl = lean * .35 + look; this.bone(row, B.head, nx, ny, nz, nx + sy * Math.sin(hl), ny + Math.cos(hl), nz + cy * Math.sin(hl), sy, 0, cy);
    const ox = cy, oz = -sy, sx = nx - sy * sl * .07, syy = ny - cl * .07, sz = nz - cy * sl * .07;
    this.limb(row, B.uaL, B.faL, sx + ox * .19, syy, sz + oz * .19, lx, ly, lz, UA, FA, ox * .7 - sy * .35, -.75, oz * .7 - cy * .35); this.limb(row, B.uaR, B.faR, sx - ox * .19, syy, sz - oz * .19, rx, ry, rz, UA, FA, -ox * .7 - sy * .35, -.75, -oz * .7 - cy * .35);
    const leg = (s: number, l: number, f: number, y: number, t: number, q: number, ft: number) => { const ax = bx + ox * l + sy * f, az = bz + oz * l + cy * f, ay = y + .075; this.limb(row, t, q, bx + ox * .092 * s, hy - .05, bz + oz * .092 * s, ax, ay, az, TH, SH, sy + ox * s * .25, .15, cy + oz * s * .25); const tip = y > .02 ? .9 : 0; this.bone(row, ft, ax, ay, az, ax + sy * tip, ay + 1 - tip * .4, az + cy * tip, sy, -tip, cy); };
    leg(1, fl, ff, fh, B.thL, B.shL, B.ftL); leg(-1, gl, gf, gh, B.thR, B.shR, B.ftR); this.hide(row, B.gun); this.hide(row, B.jack); this.hide(row, B.stand);
  }
}
