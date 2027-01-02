import type * as THREE from 'three';
import type { ThemeId } from '../../track/circuits';
import { Rng, clamp } from '../../core/math';
import { cutoutTexture } from './crowd';
import { Geo, type Rect } from './geo';
import { type Photo, photos } from '../photo';
import type { PlantKind } from './stage';
import type { TierSpec } from './types';

export interface PlantSet { texture: THREE.DataTexture; kinds: Record<string, PlantKind>; /** grass tussock for the verge, unit scale ≈ 0.4 m high */ tuft: THREE.BufferGeometry }

/**
 * Everything that grows. The leaves are photographs (tools/foliage lays them together to sprays, one picture per kind); the trees hung with them are
 * built here. One atlas per circuit holds the sprays and bark it needs (upper part) and, drawn from the near geometry, the cards that stand in far away.
 */
const A = 1024; // the atlas in its own units; high tiers store it at twice the size
type Box = [x: number, y: number, w: number, h: number];
const Q = 300, CARD_Y = 614, CARD_H = 406;
const slot = (k: number): Box => [4 + (k % 3) * 304, 4 + Math.floor(k / 3) * 304, Q, Q];
/** six sprays, three barks. The grass shares the last place with the palm leaf */
const SHEETS: Record<string, { sprays: string[]; barks: string[]; frond?: string; tuft: string }> = {
  wood: { sprays: ['fir-a', 'fir-b', 'birch-a', 'oak-a', 'oak-b'], barks: ['fir', 'birch', 'oak'], tuft: 'tuft' },
  airfield: { sprays: ['oak-a', 'oak-b', 'ash', 'evergreen', 'fir-a'], barks: ['oak', 'grey', 'fir'], tuft: 'tuft' },
  paulista: { sprays: ['evergreen', 'oak-a', 'gum', 'olive-a', 'oak-b'], barks: ['grey', 'gum', 'palm'], frond: 'frond', tuft: 'tuft' },
  satoyama: { sprays: ['cedar', 'oak-a', 'oak-b', 'evergreen', 'bamboo'], barks: ['cedar', 'oak', 'grey'], tuft: 'tuft' },
  river: { sprays: ['willow', 'blossom-a', 'blossom-b', 'oak-a', 'pine-a'], barks: ['cherry', 'pine', 'oak'], tuft: 'tuft' },
  coast: { sprays: ['cypress', 'olive-a', 'olive-b', 'pine-a', 'pine-b'], barks: ['palm', 'grey', 'pine'], frond: 'frond', tuft: 'tuft' },
  desert: { sprays: ['olive-a', 'olive-b'], barks: ['palm', 'grey'], frond: 'frond-dry', tuft: 'tuft-dry' },
  city: { sprays: ['oak-a', 'oak-b', 'birch-a'], barks: ['plane', 'birch'], tuft: 'tuft' },
};
const sheetOf = (t: ThemeId) => SHEETS[t] ?? SHEETS[t === 'forest' || t === 'ardennes' ? 'wood' : 'city'];
/** the pictures a theme's plants are made from (render/photo) */
export const plantPhotos = (t: ThemeId): string[] => { const sh = sheetOf(t); return [...sh.sprays, ...sh.barks.map((n) => 'bark-' + n), sh.tuft, ...(sh.frond ? [sh.frond] : [])]; };
/** colour of the stand-in when a picture did not arrive */
const PLAIN: [RegExp, string][] = [[/^bark/, '#6a5f52'], [/^blossom/, '#e0b8c2'], [/dry/, '#8a7c50'], [/^(fir|cedar|cypress|pine)/, '#33422c'], [/./, '#4c5c30']];

function rect(b: Box): Rect { return { u0: b[0] / A, v0: 1 - (b[1] + b[3]) / A, u1: (b[0] + b[2]) / A, v1: 1 - b[1] / A }; }
type Tiles = Record<string, Rect>;

/** lays the pictures out; without one the place gets spots of a plain colour */
function layTiles(c: CanvasRenderingContext2D, k: number, theme: ThemeId, got: Record<string, Photo | null>): { tiles: Tiles; boxes: Box[] } {
  const sh = sheetOf(theme), tiles: Tiles = {}, boxes: Box[] = [], r = new Rng(5); c.imageSmoothingQuality = 'high';
  const put = (name: string, key: string, b: Box) => {
    const [x, y, w, h] = b.map((v) => v * k), i = got[name]; tiles[key] = rect(b); boxes.push(b);
    const e = name.startsWith('bark') ? 0 : 5 * k; // an empty rim: the neighbour must not show at the edge of a leaf when the picture is made smaller
    if (i) c.drawImage(i, x + e, y + e, w - 2 * e, key === 'tuft' ? h - e : h - 2 * e);
    else { c.fillStyle = PLAIN.find(([q]) => q.test(name))![1]; if (name.startsWith('bark')) c.fillRect(x, y, w, h); else for (let q = 0; q < 260; q++) c.fillRect(x + r.next() * w * 0.94, y + r.next() * h * 0.94, w * 0.05, h * 0.05); }
  };
  sh.sprays.forEach((n, q) => put(n, n, slot(q)));
  const e = slot(5); if (sh.frond) put(sh.frond, 'frond', [e[0], e[1], Q, 116]); put(sh.tuft, 'tuft', [e[0], e[1] + 124, Q, 176]);
  sh.barks.forEach((n, q) => put('bark-' + n, 'bark-' + n, [916, 4 + q * 203, 104, 198]));
  return { tiles, boxes };
}

// ───────────── near geometry; heights in metres at scale 1 ─────────────
/** what a builder draws with */
interface Kit { g: Geo; r: Rng; low: boolean; t: Tiles }
type V3 = [number, number, number];

/** bark runs up the trunk in 3.4 m lengths, every other one upside down so that they join; the foot spreads into the ground */
function trunk({ g, low, t }: Kit, bark: string, r0: number, r1: number, h: number, lean: (y: number) => V3 = (y) => [0, y, 0]) {
  const b = t[bark], seg = low ? 4 : 5, tall = !low && h > 5, L = tall ? 3.4 : Math.max(3.4, h / 0.98), ys = low ? [-0.6, h] : tall ? [-0.6, 0.55, 3.4, h] : [-0.6, 0.55, h]; g.white = { u0: (b.u0 + b.u1) / 2, u1: (b.u0 + b.u1) / 2, v0: (b.v0 + b.v1) / 2, v1: (b.v0 + b.v1) / 2 };
  const rings = ys.map((y) => { const f = clamp(y / h, 0, 1), R = (r0 + (r1 - r0) * f) * (y < 0 ? 1.55 : 1), q = Math.abs(y) / L, v = Math.floor(q) % 2 ? 1 - (q % 1) : q % 1, [cx, cy, cz] = lean(y); g.paint('#ffffff');
    return Array.from({ length: seg + 1 }, (_, i) => { const a = (i / seg) * 6.2832, x = Math.sin(a), z = Math.cos(a); return g.vert(cx + x * R, cy, cz + z * R, x, 0.1, z, b.u0 + ((b.u1 - b.u0) * i) / seg, b.v0 + (b.v1 - b.v0) * v, y < 0 ? 0.62 : 0.98 - 0.3 * f); }); });
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < seg; i++) { const [p, q] = [rings[k], rings[k + 1]]; g.tri(p[i], p[i + 1], q[i + 1]); g.tri(p[i], q[i + 1], q[i]); }
}
/** a bare limb; its colour is that of the bark last used for the trunk */
function limb({ g }: Kit, a: V3, b: V3, w: number) { g.paint('#ffffff').ao(0.8, 0.8); g.beam(...a, ...b, w); g.ao(1, 1); }

/**
 * One bunch of foliage: a few sprays through the same point, turned against each other. Light falls on the bunch as on a ball and on the crown as on a bigger one,
 * and it is dark underneath and towards the trunk: that, not the leaf, is what makes a crown look deep.
 */
function bunch({ g, r, t }: Kit, tiles: string[], c: V3, q: number, n: number, crown: { c: V3; R: number; h: number }, o: { flat?: number; dark?: number; roof?: boolean } = {}) {
  const flat = o.flat ?? 1, dark = o.dark ?? 1, turn = r.range(0, 3.14);
  for (let j = 0; j < n; j++) {
    const b = t[tiles[Math.floor(r.next() * tiles.length)]], lid = o.roof !== false && j === n - 1 && n > 2, a = turn + (j / (lid ? n : Math.max(1, n - (n > 2 ? 1 : 0)))) * 3.1416 + r.range(-0.25, 0.25), tilt = lid ? r.range(0.95, 1.25) : r.range(-0.38, 0.38), s = q * r.range(0.96, 1.28), flip = r.chance(0.5);
    const hx = Math.cos(a) * s, hz = Math.sin(a) * s, vx = Math.sin(a) * Math.sin(tilt) * s, vy = Math.cos(tilt) * s * flat, vz = -Math.cos(a) * Math.sin(tilt) * s, off = lid ? q * 0.18 * flat : 0;
    const P = (e: number, f: number) => {
      const dx = hx * e + vx * f, dy = vy * f + off, dz = hz * e + vz * f, x = c[0] + dx, y = c[1] + dy, z = c[2] + dz;
      const ox = (x - crown.c[0]) / crown.R, oy = (y - crown.c[1]) / (crown.h / 2), oz = (z - crown.c[2]) / crown.R, out = Math.min(1.2, Math.hypot(ox, oy, oz));
      const sh = dark * clamp(0.60 + 0.13 * (dy / (q * flat)) + 0.26 * out * out + 0.10 * oy, 0.5, 1);
      g.paint('#ffffff', 0.8, 0, 0, 1); return g.vert(x, y, z, (dx / q) * 0.6 + ox * 0.7, (dy / q) * 0.5 + oy * 0.6 + 0.32, (dz / q) * 0.6 + oz * 0.7, flip === e > 0 ? b.u0 : b.u1, f > 0 ? b.v1 : b.v0, sh);
    };
    const p = P(-1, -1), q1 = P(1, -1), q2 = P(1, 1), q3 = P(-1, 1); g.tri(p, q1, q2); g.tri(p, q2, q3);
  }
}
interface Broad { H: number; bark: string; tr: number; R: number; h: number; cy: number; tiles: string[]; n: number; q: number; fork: number; flat?: number; low?: number; per?: number }
/** a broad-leaved crown: bunches spread over an egg with gaps between them, a dark one in the middle, limbs that lead to them */
function broad(k: Kit, o: Broad): number {
  const { r, low } = k, crown = { c: [0, o.cy, 0] as V3, R: o.R, h: o.h }, n = low ? Math.max(3, Math.round(o.n * 0.5)) : o.n, per = low ? 3 : o.per ?? 3, flat = o.flat ?? 1, lowest = o.low ?? 1.55;
  trunk(k, o.bark, o.tr, o.tr * 0.45, Math.max(o.fork + 0.4, o.cy - o.h * 0.1)); bunch(k, o.tiles, [0, o.cy + o.h * 0.02, 0], Math.min(o.R, o.h / 2) * 0.68, low ? 2 : 3, crown, { dark: 0.82, flat: Math.min(1, o.h / 2 / o.R + 0.2) });
  for (let i = 0; i < n; i++) {
    const up = 1 - (lowest * (i + 0.5)) / n, a = i * 2.39996 + r.range(-0.3, 0.3), rr = Math.sqrt(1 - up * up), q = (low ? 1.3 : 1) * o.q * r.range(0.72, 1.22), d = r.range(0.80, 1.06), x = Math.sin(a) * rr * (o.R - q * 0.62) * d, z = Math.cos(a) * rr * (o.R - q * 0.62) * d, y = o.cy + up * (o.h / 2 - q * flat * 0.66) * d;
    if (!low && i > 0 && i < 4) limb(k, [0, o.fork + (i - 1) * 0.3, 0], [x * 0.8, y - q * 0.15, z * 0.8], o.tr * 0.62);
    bunch(k, o.tiles, [x, y, z], q, per, crown, { flat });
  }
  return o.H;
}
/** firs and spruces: tiers of boughs that hang from the trunk, each a photograph of its own, smaller and steeper towards the tip, and a leader on top */
function conifer(k: Kit, tiles: string[]): number {
  const { g, r, low, t } = k, H = 15, tiers = low ? 5 : 8, seg = low ? 4 : 5;
  trunk(k, 'bark-fir', 0.24, 0.05, H * 0.9);
  for (let i = 0; i <= tiers; i++) {
    const tip = i === tiers, f = i / tiers, y0 = tip ? H - 2.1 : 0.9 + (H - 2.6) * f ** 0.96, R = tip ? 0.34 : 3.25 * (1 - f) ** 0.92 + 0.42, drop = tip ? 2.1 : (low ? 4.0 : 2.7) * (1 - f * 0.3), n = tip ? 3 : f > 0.7 ? 4 : seg, rot = r.next() * 6.28;
    for (let j = 0; j < n; j++) {
      const a = rot + (j / n) * 6.2832 + r.range(-0.18, 0.18), q = tip ? 1 : r.range(0.78, 1.18), b = t[tiles[(i + j) % tiles.length]], sx = Math.sin(a), cz = Math.cos(a), W = tip ? 0.42 : (R * (n === 4 ? 0.98 : 0.84) + 0.08) * q, y = y0 + (tip ? 0 : (((j * 2) % n) / n - 0.4) * (H / tiers) * 0.9 + r.range(-0.3, 0.3)), flip = r.chance(0.5), deep = 0.88 + 0.12 * f; g.paint('#ffffff', 0.8, 0, 0, 1);
      const P = (e: number, rad: number, yy: number, w: number, top: boolean, s: number) => g.vert(sx * rad + cz * w * e, yy, cz * rad - sx * w * e, sx + cz * e * 0.55, top ? 0.9 : 0.42, cz - sx * e * 0.55, flip === e > 0 ? b.u0 : b.u1, top ? b.v1 : b.v0, s * deep);
      const A0 = P(-1, R * q, y, W, false, 1), B = P(1, R * q, y, W, false, 1), C = P(1, 0.08 * R, y + drop, W * (tip ? 0.12 : 0.6), true, tip ? 0.9 : 0.6), D = P(-1, 0.08 * R, y + drop, W * (tip ? 0.12 : 0.6), true, tip ? 0.9 : 0.6); g.tri(A0, B, C); g.tri(A0, C, D);
    }
  }
  return H;
}
function palm(k: Kit, date: boolean): number {
  const { g, r, low, t } = k, f0 = t.frond, H = 9.2, bend = 0.9, at = (y: number): V3 => [bend * clamp(y / H, 0, 1) ** 2, y, 0]; trunk(k, 'bark-palm', 0.27, 0.18, H, at);
  if (!low) { const [x, y] = at(H), b = t['bark-palm'], rr = date ? 0.42 : 0.3; g.paint('#ffffff').ao(0.5, 0.75).cyl(x, y - 0.75, 0, 0.17, rr, 0.8, 5, false, b).ao(1, 1); }
  const N = low ? 9 : date ? 19 : 16, sg = low ? 2 : 4, [px, py] = at(H);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.2832 * (date ? 2.0 : 1.62) + r.range(-0.15, 0.15), up = i < N * 0.4 ? r.range(0.75, 1.15) : r.range(-0.1, 0.55), L = r.range(3.2, 4.1), sx = Math.sin(a), cz = Math.cos(a), old = i < N * 0.4 ? 1 : 0.86; let x = 0, y = 0, e = up, pa = -1, pb = -1; g.paint('#ffffff');
    for (let q = 0; q <= sg; q++) {
      const u = f0.u0 + ((f0.u1 - f0.u0) * q) / sg, sh = (0.6 + 0.4 * (q / sg)) * old, w = low ? 0.66 : 0.6, v = 0.24 * w, P = (s: number) => g.vert(px + sx * x + cz * w * s, py + y - v, cz * x - sx * w * s, sx * 0.4 + cz * s * 0.35, 0.9, cz * 0.4 - sx * s * 0.35, u, s > 0 ? f0.v0 : f0.v1, sh), a0 = P(1), b0 = P(-1);
      if (q) { g.tri(pa, a0, b0); g.tri(pa, b0, pb); } pa = a0; pb = b0; x += (Math.cos(e) * L) / sg; y += (Math.sin(e) * L) / sg; e -= (date ? 1.5 : 1.85) / sg;
    }
  }
  return H + 2.6;
}
/** the trees of São Paulo: every limb ends in a crown of its own, and between them the sky shows the fork */
function spreading(k: Kit, tiles: string[], h: number, radius: number, width: number, fork: number, bark: string): number {
  const { r, low } = k, top = h * 0.81, crown = { c: [0, h * 0.74, 0] as V3, R: radius, h: h * 0.5 }; trunk(k, bark, width, width * 0.42, top);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, reach = radius * (i === 6 ? 0 : r.range(0.48, 0.79)), x = Math.cos(a) * reach, z = Math.sin(a) * reach, root = fork + i * (top - fork) * 0.12, y = top - (6 - i) * (top - fork) * 0.062;
    if (i < 6) {
      if (low) limb(k, [0, root, 0], [x, y, z], width * 0.54);
      else { const elbow = root + (y - root) * 0.63; limb(k, [0, root, 0], [x * 0.38, elbow, z * 0.38], width * 0.65); limb(k, [x * 0.38, elbow, z * 0.38], [x, y, z], width * 0.4); limb(k, [x * 0.38, elbow, z * 0.38], [x * 0.79 - z * 0.24, y + 0.4, z * 0.79 + x * 0.24], width * 0.26); }
    }
    const q = radius * (low ? 0.52 : 0.5) * r.range(0.85, 1.15), fl = Math.min(1, (h * 0.15) / q + 0.1); if (low) { bunch(k, tiles, [x, y, z], q, 4, crown, { flat: fl }); continue; }
    bunch(k, tiles, [x, y + q * 0.1, z], q * 0.86, 4, crown, { flat: fl }); bunch(k, tiles, [x + r.range(-0.4, 0.4) * q, y - q * 0.1, z + r.range(-0.4, 0.4) * q], q * 0.8, 4, crown, { flat: fl });
  }
  return h;
}
/** a trunk that forks low, a domed crown, and curtains of strands that hang almost to the ground */
function willow(k: Kit): number {
  const { g, r, low, t } = k, b = t.willow, H = 9.4, n = low ? 7 : 11;
  broad(k, { H, bark: 'bark-oak', tr: 0.34, R: 2.5, h: 3.0, cy: 7.6, tiles: ['oak-a'], n: 4, q: 1.3, fork: 2.6, per: 3 });
  for (let i = 0; i < n + (low ? 0 : 6); i++) { // over the crown like hair, then straight down
    const inner = i >= n, a = (i / (inner ? 6 : n)) * 6.2832 + r.range(-0.2, 0.2), R = inner ? r.range(1.5, 2.1) : r.range(2.6, 3.6), W = inner ? 1.2 : low ? 1.9 : 1.35, top = r.range(8.7, 9.5) - (inner ? 0.2 : 0), bot = r.range(0.9, 3.2), sx = Math.sin(a), cz = Math.cos(a), u0 = b.u0 + (b.u1 - b.u0) * 0.5 * r.next(), u1 = u0 + (b.u1 - b.u0) * 0.5;
    g.paint('#ffffff'); const row = ([q, y, w, v, s, ny]: number[]) => [-1, 1].map((e) => g.vert(sx * R * q + cz * W * w * e, y, cz * R * q - sx * W * w * e, sx + cz * e * 0.4, ny, cz - sx * e * 0.4, e < 0 ? u0 : u1, b.v0 + (b.v1 - b.v0) * v, s * (inner ? 0.72 : 1)));
    const rows = (low ? [[0.1, top, 0.4, 1, 0.9, 1.6], [0.86, top - 1.7, 0.95, 0.74, 1, 0.9], [1.06, bot, 0.95, 0, 0.84, 0.6]] : [[0.1, top, 0.35, 1, 0.9, 1.8], [0.62, top - 0.45, 0.8, 0.86, 1, 1.3], [0.96, top - 2.1, 1, 0.68, 0.96, 0.8], [1.06, bot, 0.95, 0, 0.8, 0.6]]).map(row);
    for (let q = 0; q + 1 < rows.length; q++) { const [A0, B] = rows[q], [C, D] = rows[q + 1]; g.tri(C, D, B); g.tri(C, B, A0); }
  }
  return H;
}
/** a closed coat of short sprays around a line: cypress, Japanese cedar. P = [radius, height] from bottom to top */
function coat({ g, r, t }: Kit, tile: string, P: [number, number][], seg: number, rough: number) {
  const b = t[tile], H = P[P.length - 1][1];
  for (let k = 0; k + 1 < P.length; k++) {
    const rot = r.next() * 6.28, [r0, y0] = P[k], [r1, y1] = P[k + 1], foot = y0 - (k ? (y1 - y0) * 0.62 : 0.3);
    for (let i = 0; i < seg; i++) { // every spray a shingle of its own: the edges stand off and break the outline
      const a = rot + (i / seg) * 6.2832 + r.range(-0.1, 0.1), w = (3.1416 / seg) * 1.34, j = r.range(1 - rough, 1 + rough), y = foot + r.range(-0.55, 0.55), flip = r.chance(0.5), f = (y0 + y1) / 2 / H; g.paint('#ffffff');
      const V = (an: number, q: number, yy: number, e: boolean, v: number, s: number, ny: number) => g.vert(Math.sin(an) * q, yy, Math.cos(an) * q, Math.sin(an), ny, Math.cos(an), flip === e ? b.u0 : b.u1, v, s * (0.84 + 0.16 * f));
      const A0 = V(a - w, r0 * 1.1 * j, y, false, b.v0, 0.72, 0.1), B = V(a + w, r0 * 1.1 * j, y, true, b.v0, 0.72, 0.1), C = V(a + w * 0.9, Math.max(r1, 0.09) * 0.86 * j, y1 + 0.25, true, b.v1, 1, 0.7), D = V(a - w * 0.9, Math.max(r1, 0.09) * 0.86 * j, y1 + 0.25, false, b.v1, 1, 0.7); g.tri(A0, B, C); g.tri(A0, C, D);
    }
  }
}
function cypress(k: Kit): number {
  trunk(k, 'bark-grey', 0.18, 0.14, 1.6); coat(k, 'cypress', k.low ? [[0.72, 0.4], [1.12, 2.6], [1.0, 5.6], [0.62, 8.6], [0.03, 11]] : [[0.62, 0.3], [1.02, 1.9], [1.14, 3.9], [1.02, 5.9], [0.8, 7.8], [0.48, 9.5], [0.03, 11.0]], k.low ? 5 : 6, 0.1); return 11.2;
}
/** Japanese cedar: a bare red-brown trunk under a tall, narrow, lumpy crown */
function sugi(k: Kit): number {
  const H = 18, foot = 3.2, tiers = k.low ? 4 : 6, P: [number, number][] = []; trunk(k, 'bark-cedar', 0.34, 0.14, foot + 5);
  for (let i = 0; i <= tiers; i++) { const f = i / tiers; P.push([i === tiers ? 0.04 : (2.55 * (1 - f) ** 0.72 + 0.32) * (i ? 1 : 0.86), foot + f * (H - foot - 0.3)]); } coat(k, 'cedar', P, k.low ? 5 : 7, 0.17); return H;
}
/** a clump of bamboo: thin culms leaning apart, their tops nodding under feathery leaves */
function bamboo(k: Kit): number {
  const { g, r, low, t } = k, b = t.bamboo, H = 12.5, n = low ? 4 : 7, w = t['bark-grey']; g.white = { u0: (w.u0 + w.u1) / 2, u1: (w.u0 + w.u1) / 2, v0: (w.v0 + w.v1) / 2, v1: (w.v0 + w.v1) / 2 };
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + r.range(-0.3, 0.3), R = r.range(0.3, 1.1), lean = r.range(0.8, 2.3), h = r.range(9.6, 12.2), sx = Math.sin(a), cz = Math.cos(a), at = (f: number): V3 => [sx * (R + lean * f * f), h * f - 0.5, cz * (R + lean * f * f)];
    g.paint(i % 3 ? '#b9d46a' : '#e6dc8a').ao(0.8, 1); g.beam(...at(0), ...at(0.55), 0.1); if (!low) g.beam(...at(0.55), ...at(0.95), 0.07);
    for (let q = 0; q < (low ? 3 : 5); q++) { const f = 0.42 + (q / (low ? 3 : 5)) * 0.62, [x, y, z] = at(Math.min(1, f)), s = r.range(2.3, 3.2) * (low ? 1.35 : 1) * (1.1 - f * 0.35), e = r.range(0, 6.28), hx = Math.cos(e) * s * 0.5, hz = Math.sin(e) * s * 0.5, d = 0.64 + f * 0.34; g.paint('#ffffff'); const A0 = g.vert(x - hx, y - s * 0.62, z - hz, sx, 0.6, cz, b.u0, b.v0, d * 0.8), B = g.vert(x + hx, y - s * 0.62, z + hz, sx, 0.6, cz, b.u1, b.v0, d * 0.8), C = g.vert(x + hx, y + s * 0.4, z + hz, sx, 0.9, cz, b.u1, b.v1, d), D = g.vert(x - hx, y + s * 0.4, z - hz, sx, 0.9, cz, b.u0, b.v1, d); g.tri(A0, B, C); g.tri(A0, C, D); }
  }
  return H;
}

/** paint the near geometry into its far card with affine textured triangles, so both match */
function paintCard(c: CanvasRenderingContext2D, src: HTMLCanvasElement, g: Geo, box: Box, H: number, halfW: number) {
  const S = src.width, K = S / A, [X, Y, W, HH] = box.map((v) => v * K), sx = (x: number) => X + W / 2 + (x / halfW) * (W / 2 - 2 * K), sy = (y: number) => Y + HH - (y / H) * (HH - 3 * K), tris: [number, number][] = [];
  for (let i = 0; i < g.ni; i += 3) tris.push([i, g.pos[g.idx[i] * 3 + 2] + g.pos[g.idx[i + 1] * 3 + 2] + g.pos[g.idx[i + 2] * 3 + 2]]);
  tris.sort((p, q) => p[1] - q[1]);
  c.save(); c.beginPath(); c.rect(X, Y, W, HH); c.clip();
  const px = src.getContext('2d')!;
  for (const [i] of tris) {
    const id = [g.idx[i], g.idx[i + 1], g.idx[i + 2]], p = id.map((k) => [sx(g.pos[k * 3]), sy(g.pos[k * 3 + 1])]), uv = id.map((k) => [(g.uv[k * 2] / 65535) * S, (1 - g.uv[k * 2 + 1] / 65535) * S]);
    const mx = (p[0][0] + p[1][0] + p[2][0]) / 3, my = (p[0][1] + p[1][1] + p[2][1]) / 3, col = [0, 1, 2].map((q) => (g.col[id[0] * 4 + q] + g.col[id[1] * 4 + q] + g.col[id[2] * 4 + q]) / 3);
    c.save(); c.beginPath(); for (const q of p) { const dx = q[0] - mx, dy = q[1] - my, l = Math.hypot(dx, dy) || 1; c.lineTo(q[0] + (dx / l) * 0.8, q[1] + (dy / l) * 0.8); } c.closePath(); c.clip();
    {
      const [u0, v0] = uv[0], [u1, v1] = uv[1], [u2, v2] = uv[2], den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(den) < 1e-3) { const q = px.getImageData(u0 | 0, v0 | 0, 1, 1).data; c.fillStyle = `rgb(${(q[0] * col[0]) / 255},${(q[1] * col[1]) / 255},${(q[2] * col[2]) / 255})`; c.fillRect(X, Y, W, HH); } // limbs are one colour of bark
      else {
        const f = (q: 0 | 1) => { const a = ((p[1][q] - p[0][q]) * (v2 - v0) - (p[2][q] - p[0][q]) * (v1 - v0)) / den, e = ((u1 - u0) * (p[2][q] - p[0][q]) - (u2 - u0) * (p[1][q] - p[0][q])) / den; return [a, e, p[0][q] - a * u0 - e * v0]; };
        const A = f(0), B = f(1), un = Math.min(u0, u1, u2), vn = Math.min(v0, v1, v2), uw = Math.max(u0, u1, u2) - un, vw = Math.max(v0, v1, v2) - vn;
        c.save(); c.transform(A[0], B[0], A[1], B[1], A[2], B[2]); c.drawImage(src, un, vn, uw, vw, un, vn, uw, vw); c.restore();
        const k = col[1] / 255; if (k < 0.98) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(8,14,10,${(1 - k) * 0.8})`; c.fillRect(X, Y, W, HH); }
      }
    }
    c.restore();
  }
  c.restore();
}

const OAK = ['oak-a', 'oak-b'], OLIVE = ['olive-a', 'olive-b'], BLOSSOM = ['blossom-a', 'blossom-b'];
/** name, half the width and the space of its far card, and how it is built */
type Entry = [name: string, halfW: number, w: number, build: (k: Kit) => number];
function plantsOf(theme: ThemeId): Entry[] {
  const b = (o: Broad) => (k: Kit) => broad(k, o);
  switch (theme) {
    case 'forest': case 'ardennes': return [
      ['conifer', 4.1, 250, (k) => conifer(k, ['fir-a', 'fir-b'])], ['conifer2', 3.9, 230, (k) => conifer(k, ['fir-b', 'fir-a'])],
      ['birch', 2.9, 220, b({ H: 11.5, bark: 'bark-birch', tr: 0.17, R: 2.4, h: 7.6, cy: 7.5, tiles: ['birch-a'], n: 11, q: 1.25, fork: 4, low: 1.8 })],
      ['leafy', 4.2, 280, b({ H: 10.5, bark: 'bark-oak', tr: 0.3, R: 3.9, h: 7.4, cy: 6.6, tiles: OAK, n: 12, q: 1.65, fork: 2.8 })]];
    case 'airfield': return [ // English field trees: broad oaks, taller ashes, hawthorn in hedges
      ['oak', 5.6, 300, b({ H: 12, bark: 'bark-oak', tr: 0.42, R: 5.2, h: 8.8, cy: 7.3, tiles: OAK, n: 15, q: 1.95, fork: 2.5 })],
      ['ash', 4.2, 220, b({ H: 14, bark: 'bark-grey', tr: 0.32, R: 3.9, h: 10, cy: 8.7, tiles: ['ash'], n: 13, q: 1.7, fork: 3.6, low: 1.7 })],
      ['bush', 2.3, 170, b({ H: 3.6, bark: 'bark-oak', tr: 0.1, R: 2.1, h: 3.4, cy: 1.75, tiles: ['evergreen', 'oak-a'], n: 5, q: 1.05, fork: 0.3, per: 3 })],
      ['conifer', 4.1, 200, (k) => conifer(k, ['fir-a'])],
      ['hedge', 2.3, 100, (k) => { const { g, low } = k; for (let i = 0; i < (low ? 1 : 3); i++) g.sub(low ? 0 : (i - 1) * 1.25, 0, 0, i * 1.3, () => bunch(k, ['evergreen'], [0, 1.1, 0], low ? 1.7 : 1.2, low ? 5 : 7, { c: [0, 1.0, 0], R: 1.5, h: 2.6 }, { flat: low ? 0.75 : 1 })); return 2.5; }]];
    case 'paulista': return [
      ['fig', 7.3, 278, (k) => spreading(k, ['evergreen', 'oak-a'], 12, 5.9, 0.46, 2.1, 'bark-grey')], ['gum', 5.2, 218, (k) => spreading(k, ['gum'], 18, 4.1, 0.32, 6.2, 'bark-gum')], ['ipe', 5.0, 210, (k) => spreading(k, OAK, 9, 4, 0.27, 2.3, 'bark-grey')],
      ['palm', 4.4, 184, (k) => palm(k, false)], ['bush', 2.1, 100, b({ H: 2.7, bark: 'bark-grey', tr: 0.09, R: 1.9, h: 2.6, cy: 1.25, tiles: ['olive-a', 'evergreen'], n: 5, q: 0.95, fork: 0.3, per: 3 })]];
    case 'satoyama': return [ // the wooded hill behind a village: planted cedar, oaks in new leaf, evergreen domes, bamboo
      ['sugi', 3.2, 170, sugi], ['nara', 4.6, 270, b({ H: 11.5, bark: 'bark-oak', tr: 0.26, R: 4.3, h: 8, cy: 7.3, tiles: OAK, n: 13, q: 1.7, fork: 3 })],
      ['kashi', 4.4, 250, b({ H: 10.5, bark: 'bark-grey', tr: 0.32, R: 4.1, h: 8.2, cy: 6.2, tiles: ['evergreen'], n: 13, q: 1.65, fork: 2 })], ['take', 4.6, 230, bamboo],
      ['bush', 1.7, 84, b({ H: 2.2, bark: 'bark-grey', tr: 0.05, R: 1.5, h: 2.1, cy: 1.05, tiles: ['evergreen'], n: 4, q: 0.85, fork: 0.2, per: 3 })]];
    case 'river': return [
      ['willow', 4.3, 300, willow], ['cherry', 3.5, 250, b({ H: 6.8, bark: 'bark-cherry', tr: 0.24, R: 3.3, h: 4.4, cy: 4.5, tiles: BLOSSOM, n: 11, q: 1.3, fork: 1.5 })],
      ['leafy', 3.6, 230, b({ H: 9.4, bark: 'bark-oak', tr: 0.26, R: 3.3, h: 6.4, cy: 6.1, tiles: ['oak-a'], n: 11, q: 1.45, fork: 2.6 })], ['pine', 3.9, 210, b({ H: 10.4, bark: 'bark-pine', tr: 0.27, R: 3.6, h: 3.8, cy: 8.3, tiles: ['pine-a'], n: 9, q: 1.45, fork: 5.4, flat: 0.72, per: 3 })]];
    case 'coast': return [
      ['palm', 4.4, 250, (k) => palm(k, false)], ['cypress', 1.45, 90, cypress], ['olive', 3.3, 200, b({ H: 6.4, bark: 'bark-grey', tr: 0.32, R: 3.0, h: 4.4, cy: 4.0, tiles: OLIVE, n: 10, q: 1.25, fork: 1.3 })],
      ['scrub', 1.5, 170, b({ H: 1.75, bark: 'bark-grey', tr: 0.05, R: 1.4, h: 1.7, cy: 0.75, tiles: OLIVE, n: 4, q: 0.72, fork: 0.15, per: 3 })], ['pine', 4.6, 270, b({ H: 12.4, bark: 'bark-pine', tr: 0.3, R: 4.4, h: 3.9, cy: 10.1, tiles: ['pine-a', 'pine-b'], n: 11, q: 1.5, fork: 7.2, flat: 0.66, low: 1.2, per: 3 })]];
    case 'desert': return [['palm', 4.4, 330, (k) => palm(k, true)], ['shrub', 3.2, 280, b({ H: 5.2, bark: 'bark-grey', tr: 0.2, R: 3.0, h: 3.6, cy: 3.2, tiles: OLIVE, n: 6, q: 1.3, fork: 0.6, per: 3 })]];
    default: return [
      ['plane', 3.5, 300, b({ H: 8.8, bark: 'bark-plane', tr: 0.2, R: 3.2, h: 5.6, cy: 5.9, tiles: OAK, n: 11, q: 1.35, fork: 2.9 })], ['birch', 2.9, 220, b({ H: 10, bark: 'bark-birch', tr: 0.16, R: 2.4, h: 6.4, cy: 6.6, tiles: ['birch-a'], n: 10, q: 1.2, fork: 3.8, low: 1.8 })]];
  }
}

export async function foliageFor(theme: ThemeId, spec: TierSpec): Promise<PlantSet> {
  const low = spec.tier === 'low', K = spec.tier === 'low' || spec.tier === 'medium' ? 1 : 2, sh = sheetOf(theme), canvas = () => { const c = document.createElement('canvas'); c.width = c.height = A * K; return c; };
  const got = await photos(plantPhotos(theme));
  const src = canvas(), { tiles: t, boxes } = layTiles(src.getContext('2d', { willReadFrequently: true })!, K, theme, got), cv = canvas(), c = cv.getContext('2d', { willReadFrequently: true })!; c.drawImage(src, 0, 0);
  const kinds: Record<string, PlantKind> = {}, regions = boxes; let x = 4;
  for (const [name, halfW, w, build] of plantsOf(theme)) {
    const make = (lo: boolean) => { const g = new Geo(400), b = t['bark-' + sh.barks[0]]; g.white = { u0: (b.u0 + b.u1) / 2, u1: (b.u0 + b.u1) / 2, v0: (b.v0 + b.v1) / 2, v1: (b.v0 + b.v1) / 2 }; g.frame(0, 0, 0); return { g, H: build({ g, r: new Rng(77 + x), low: lo, t }) }; };
    const { g, H } = make(low), full = low ? make(false).g : g, b: Box = [x, CARD_Y, w, CARD_H]; // cards always show the full model
    if (theme === 'paulista' && name === 'gum') {
      // The exposed trunk is less than one pixel across on the opposite bank.
      // Give just its distance card a wider tapered base to survive alpha testing.
      const m = (x + w / 2) * K, foot = (CARD_Y + CARD_H) * K, W = w * K, H0 = CARD_H * K;
      c.fillStyle = '#685c49'; c.beginPath(); c.moveTo(m - W * 0.065, foot); c.lineTo(m + W * 0.065, foot); c.lineTo(m + W * 0.035, foot - H0 * 0.6); c.lineTo(m - W * 0.035, foot - H0 * 0.6); c.fill();
    }
    paintCard(c, src, full, b, H, halfW); x += w + 6; regions.push(b);
    kinds[name] = { name, geo: g.build({ aux: false }), card: rect(b), height: H, aspect: (halfW * 2) / H };
  }
  const g = new Geo(24), u = t.tuft; g.frame(0, 0, 0).paint('#ffffff').ao(1, 1);
  for (let k = 0; k < (low ? 2 : 3); k++) { const a = (k / (low ? 2 : 3)) * Math.PI + 0.3, cx = Math.cos(a) * 0.48, cz = Math.sin(a) * 0.48, A0 = g.vert(-cx, -0.03, -cz, 0, 1, 0, u.u0, u.v0, 0.62), B = g.vert(cx, -0.03, cz, 0, 1, 0, u.u1, u.v0, 0.62), C = g.vert(cx, 0.42, cz, 0, 1, 0, u.u1, u.v1, 1), D = g.vert(-cx, 0.42, -cz, 0, 1, 0, u.u0, u.v1, 1); g.tri(A0, B, C); g.tri(A0, C, D); }
  return { texture: cutoutTexture(cv, regions.map((b) => b.map((v) => v * K) as Box), K > 1 ? 8 : 7), kinds, tuft: g.build({ aux: false }) };
}
