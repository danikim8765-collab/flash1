import type * as THREE from 'three';
import type { ThemeId } from '../../track/circuits';
import { Rng } from '../../core/math';
import { cutoutTexture } from './crowd';
import { Geo, type Rect } from './geo';
import type { PlantKind } from './stage';
import type { TierSpec } from './types';

export interface PlantSet { texture: THREE.DataTexture; kinds: Record<string, PlantKind>; /** grass tussock for the verge, unit scale ≈ 0.4 m high */ tuft: THREE.BufferGeometry }
const S = 1024; // atlas size; leaf tiles in the upper part, far cards below
type Box = [x: number, y: number, w: number, h: number];
const TILES: Record<string, Box> = { fan: [4, 4, 340, 180], frond: [352, 4, 384, 120], leaf: [744, 4, 200, 200], birch: [4, 192, 200, 200], dense: [212, 192, 200, 200], white: [980, 8, 32, 32], olive: [420, 192, 200, 200], tuft: [632, 214, 384, 172] };
const CARD_Y = 404, CARD_H = 612;

function paintTiles(c: CanvasRenderingContext2D, r: Rng, theme: ThemeId) {
  const at = (n: string, fn: (w: number, h: number) => void) => { const b = TILES[n]; c.save(); c.beginPath(); c.rect(b[0] - 2, b[1] - 2, b[2] + 4, b[3] + 4); c.clip(); c.translate(b[0], b[1]); fn(b[2], b[3]); c.restore(); };
  at('white', (w, h) => { c.fillStyle = '#fff'; c.fillRect(-2, -2, w + 4, h + 4); });
  // conifer skirt: branches fan out from the top edge and hang ragged at the bottom
  at('fan', (w, h) => {
    c.fillStyle = '#1e2c1e'; c.fillRect(-2, -2, w + 4, h * 0.34);
    for (let k = 0; k < 46; k++) {
      const x0 = r.range(-10, w + 10), len = h * r.range(0.72, 1.0), dx = r.range(-16, 16), g = 46 + r.next() * 40;
      c.strokeStyle = `rgb(${g * 0.6},${g * 0.92},${g * 0.56})`; c.lineWidth = 3; c.beginPath(); c.moveTo(x0, 0); c.quadraticCurveTo(x0 + dx * 0.3, len * 0.55, x0 + dx, len); c.stroke();
      for (let q = 0.12; q < 1; q += 0.055) { const px = x0 + dx * q, py = len * q, l = 15 * (1 - q * 0.55); c.lineWidth = 2.4; const b = g * (0.75 + q * 0.75); c.strokeStyle = `rgb(${b * 0.64},${b * 0.92},${b * 0.52})`; c.beginPath(); c.moveTo(px - l, py + l * 0.75); c.lineTo(px, py); c.lineTo(px + l, py + l * 0.75); c.stroke(); }
    }
  });
  // willow: strands hang from the top edge, thin out and end at different heights
  if (theme === 'river') at('fan', (w, h) => {
    c.clearRect(-2, -2, w + 4, h + 4); c.fillStyle = 'rgb(66,98,40)'; c.fillRect(-2, -2, w + 4, h * 0.1);
    for (let k = 0; k < 74; k++) {
      const x0 = ((k + r.next()) / 74) * w, len = h * (0.5 + 0.5 * r.next() ** 0.6), dx = r.range(-9, 9), g = 78 + r.next() * 58;
      c.strokeStyle = `rgb(${g * 0.7},${g * 0.88},${g * 0.44})`; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x0, 0); c.quadraticCurveTo(x0 + dx * 0.2, len * 0.6, x0 + dx, len); c.stroke();
      for (let q = 0.06; q < 1; q += 0.045) { const px = x0 + dx * q * q, py = len * q, s = k % 2 ? 1 : -1, b = g * (0.8 + q * 0.5); c.lineWidth = 2.8; c.strokeStyle = `rgb(${b * 0.76},${b * 0.94},${b * 0.46})`; c.beginPath(); c.moveTo(px, py); c.lineTo(px + s * 4.5, py + 8); c.moveTo(px, py + 3); c.lineTo(px - s * 4.5, py + 11); c.stroke(); }
    }
  });
  at('frond', (w, h) => { // base at the left, tip at the right
    const dry = theme === 'desert';
    // a solid heart keeps the frond in one piece when it is only a few pixels wide
    c.fillStyle = dry ? 'rgb(74,86,40)' : 'rgb(62,82,44)'; c.beginPath(); c.moveTo(0, h / 2 - 4); c.quadraticCurveTo(w * 0.22, h * 0.2, w * 0.6, h * 0.3); c.quadraticCurveTo(w * 0.85, h * 0.38, w * 0.985, h / 2); c.quadraticCurveTo(w * 0.85, h * 0.62, w * 0.6, h * 0.7); c.quadraticCurveTo(w * 0.22, h * 0.8, 0, h / 2 + 4); c.fill();
    for (const s of [-1, 1]) for (let q = 0.02; q < 0.99; q += 0.0125) {
      const x = q * w, l = h * 0.5 * Math.sin(Math.min(1, q * 3.2 + 0.18) * 1.57) * (1 - q * q * 0.72), g = 78 + r.next() * 50 + q * 26;
      c.strokeStyle = dry ? `rgb(${g * 0.78},${g * 0.92},${g * 0.42})` : `rgb(${g * 0.66},${g * 0.86},${g * 0.46})`; c.lineWidth = 3.2; c.beginPath(); c.moveTo(x, h / 2); c.quadraticCurveTo(x + l * 0.35, h / 2 + s * l * 0.5, x + l * 0.75, h / 2 + s * l * 0.96); c.stroke();
    }
    c.strokeStyle = dry ? '#9a8a4e' : '#8b9a4e'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w * 0.97, h / 2); c.stroke();
  });
  const lift = theme === 'coast' ? 1.28 : theme === 'river' ? 1.2 : theme === 'satoyama' ? 1.16 : 1;
  const leaves = (n: string, cnt: number, size: number, col: (g: number) => string) => at(n, (w, h) => {
    for (let k = 0; k < cnt; k++) { const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * w * 0.42, x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * 0.92, g = (60 + r.next() * 62 + (1 - y / h) * 44) * lift; c.fillStyle = col(g); c.save(); c.translate(x, y); c.rotate(r.range(0, 6.28)); c.beginPath(); c.ellipse(0, 0, size * r.range(0.7, 1.2), size * 0.52, 0, 0, 7); c.fill(); c.restore(); }
  });
  /** tufts of narrow blades hanging from thin twigs */
  const bambooLeaves = () => at('birch', (w, h) => {
    for (let k = 0; k < 95; k++) { const a = r.range(0, 6.28), d = Math.sqrt(r.next()) * w * 0.4, x = w / 2 + Math.cos(a) * d, y = h * 0.44 + Math.sin(a) * d * 0.9; for (let q = 0; q < 6; q++) { const g = 96 + r.next() * 84 + (1 - y / h) * 40, u = 1.57 + r.range(-0.95, 0.95), l = r.range(13, 24); c.strokeStyle = `rgb(${g * 0.86},${g},${g * 0.4})`; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(u) * l, y + Math.sin(u) * l); c.stroke(); } }
  });
  leaves('leaf', 330, 10, (g) => `rgb(${g * 0.64},${g * 0.9},${g * 0.42})`);
  if (theme === 'river') leaves('birch', 360, 8, (g) => `rgb(${Math.min(255, 150 + g * 0.72)},${96 + g * 0.72},${118 + g * 0.74})`); else if (theme === 'satoyama') bambooLeaves(); else leaves('birch', 230, 7, (g) => `rgb(${g * 0.86},${g * 1.04},${g * 0.38})`);
  leaves('olive', 300, 8, (g) => `rgb(${g * 0.72},${g * 0.86},${g * 0.56})`);
  at('tuft', (w, h) => { // stalks leaning out from the root line
    const c0 = theme === 'desert' ? [168, 138, 84] : theme === 'forest' || theme === 'river' || theme === 'ardennes' || theme === 'airfield' ? [98, 130, 54] : theme === 'satoyama' ? [112, 132, 56] : [126, 130, 66];
    for (let k = 0; k < 150; k++) { const x = w * 0.5 + r.range(-1, 1) * w * 0.3, lean = (x / w - 0.5) * 1.1 + r.range(-0.22, 0.22), l = h * r.range(0.45, 0.98) * (1 - Math.abs(x / w - 0.5) * 0.7), q = r.range(0.55, 1.2); c.strokeStyle = `rgb(${c0[0] * q},${c0[1] * q},${c0[2] * q})`; c.lineWidth = 5.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, h + 2); c.quadraticCurveTo(x + lean * l * 0.25, h - l * 0.6, x + lean * l * 0.9, h - l); c.stroke(); }
  });
  at('dense', (w, h) => { c.fillStyle = `rgb(${34 * lift},${52 * lift},${29 * lift})`; c.fillRect(-2, 20, w + 4, h); for (let k = 0; k < 900; k++) { const x = r.range(8, w - 8), y = 4 + (h - 4) * r.next() ** 0.8, g = (40 + r.next() * 44) * lift; c.strokeStyle = `rgb(${g * 0.6},${g},${g * 0.5})`; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + r.range(-3, 3), y - r.range(9, 20)); c.stroke(); } });
}
const rect = (b: Box): Rect => ({ u0: b[0] / S, v0: 1 - (b[1] + b[3]) / S, u1: (b[0] + b[2]) / S, v1: 1 - b[1] / S });

// ───────────── near geometry; heights in metres at scale 1 ─────────────
function conifer(g: Geo, r: Rng, low: boolean) {
  const t = rect(TILES.fan), H = 15, tiers = low ? 4 : 7, seg = low ? 5 : 7;
  g.paint('#4a3a2c').ao(0.6, 0.9); g.cyl(0, -1, 0, 0.26, 0.05, H * 0.9, 5, false);
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), yb = 1.3 + f * (H - 4.0), R = 3.3 * (1 - f) ** 0.85 + 0.62, drop = 3.3 - f * 0.9, rot = r.next() * 6;
    const pts: number[][] = []; for (let i = 0; i <= seg; i++) { const a = rot + ((i % seg) / seg) * 6.2832, q = i === seg ? pts[0][4] : r.range(0.84, 1.14); pts.push([Math.sin(a), Math.cos(a), yb - (q - 1) * 1.4, R * q, q]); }
    for (let i = 0; i < seg; i++) {
      const a = pts[i], b = pts[i + 1], u0 = t.u0 + ((t.u1 - t.u0) * ((i * 3) % 4)) / 5, u1 = u0 + (t.u1 - t.u0) * 0.42, yt = yb + drop, ny = 0.75;
      g.paint('#ffffff'); const lo = 1.0, hi = 0.5 + f * 0.35;
      const A = g.vert(a[0] * a[3], a[2], a[1] * a[3], a[0], ny, a[1], u0, t.v0, lo), B = g.vert(b[0] * b[3], b[2], b[1] * b[3], b[0], ny, b[1], u1, t.v0, lo), C = g.vert(b[0] * 0.12, yt, b[1] * 0.12, b[0] * 0.6, 1, b[1] * 0.6, u1, t.v1, hi), D = g.vert(a[0] * 0.12, yt, a[1] * 0.12, a[0] * 0.6, 1, a[1] * 0.6, u0, t.v1, hi);
      g.tri(A, B, C); g.tri(A, C, D);
    }
  }
  return H;
}
function palm(g: Geo, r: Rng, low: boolean, date: boolean) {
  const t = rect(TILES.frond), H = 9.2, n = low ? 2 : 5, bend = 0.9; let px = 0, py = -0.6;
  for (let k = 0; k < n; k++) { const f = (k + 1) / n, x = bend * f * f, y = -0.6 + (H + 0.6) * f, r0 = 0.27 - 0.09 * (k / n), r1 = 0.27 - 0.09 * f; g.paint(date ? '#7d6247' : '#8f7b62').ao(0.75, 1.05); for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832, b = ((i + 1) / 6) * 6.2832; const q = (an: number, rr: number, cx: number, cy: number) => g.vert(cx + Math.sin(an) * rr, cy, Math.cos(an) * rr, Math.sin(an), 0.1, Math.cos(an), g.white.u0, g.white.v0, cy === py ? 0.8 : 1.05); const A = q(a, r0 * 1.12, px, py), B = q(b, r0 * 1.12, px, py), C = q(b, r1, x, y), D = q(a, r1, x, y); g.tri(A, B, C); g.tri(A, C, D); } px = x; py = y; }
  const N = low ? 8 : date ? 18 : 15, sg = low ? 2 : 4;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * 6.2832 * (date ? 2.0 : 1.62) + r.range(-0.15, 0.15), up = i < N * 0.4 ? r.range(0.75, 1.15) : r.range(0.05, 0.6), L = r.range(3.2, 4.0), sx = Math.sin(a), cz = Math.cos(a), W = 0.62; let x = 0, y = 0, e = up;
    g.paint('#ffffff');
    let pa = -1, pb = -1;
    for (let k = 0; k <= sg; k++) {
      const u = t.u0 + ((t.u1 - t.u0) * k) / sg, sh = 0.66 + 0.4 * (k / sg), w = W * (0.7 + 0.5 * Math.sin((k / sg) * 2.6));
      const A = g.vert(px + sx * x + cz * w, py + y - w * 0.18, cz * x - sx * w, sx * 0.4, 0.9, cz * 0.4, u, t.v0, sh), B = g.vert(px + sx * x - cz * w, py + y - w * 0.18, cz * x + sx * w, sx * 0.4, 0.9, cz * 0.4, u, t.v1, sh);
      if (k) { g.tri(pa, A, B); g.tri(pa, B, pb); } pa = A; pb = B;
      x += (Math.cos(e) * L) / sg; y += (Math.sin(e) * L) / sg; e -= (date ? 1.5 : 1.75) / sg;
    }
  }
  return H + 2.6;
}
function leafy(g: Geo, r: Rng, low: boolean, tile: string, o: { H: number; trunk: string; tr: number; crownR: number; crownH: number; cy: number; cards: number; size: number; bare: number }) {
  const t = rect(TILES[tile]);
  g.paint(o.trunk).ao(0.7, 0.95); g.cyl(0, -0.8, 0, o.tr, o.tr * 0.5, o.cy + 0.8, low ? 4 : 6, false);
  if (!low) for (let k = 0; k < 3; k++) { const a = k * 2.1 + r.next(); g.beam(0, o.bare, 0, Math.sin(a) * o.crownR * 0.6, o.cy + o.crownH * 0.1, Math.cos(a) * o.crownR * 0.6, o.tr * 0.55); }
  const n = low ? Math.round(o.cards * 0.45) : o.cards, sz = low ? o.size * 1.35 : o.size;
  for (let k = 0; k < n; k++) { // Fibonacci shell plus a few cards inside
    const f = (k + 0.5) / n, ph = k * 2.39996, cy = 1 - 2 * f, rr = Math.sqrt(1 - cy * cy), m = k % 4 === 3 ? 0.45 : r.range(0.72, 0.95), nx = Math.sin(ph) * rr, nz = Math.cos(ph) * rr, cx = nx * o.crownR * m, yy = o.cy + cy * o.crownH * 0.5 * m, zz = nz * o.crownR * m, a = r.range(0, 6.28), tl = r.range(-0.5, 0.5), hx = Math.cos(a) * sz * 0.5, hz = Math.sin(a) * sz * 0.5, vx = Math.sin(a) * Math.sin(tl) * sz * 0.5, vy = Math.cos(tl) * sz * 0.5, vz = -Math.cos(a) * Math.sin(tl) * sz * 0.5;
    const sh = (0.58 + 0.24 * (cy + 1)) * (m < 0.5 ? 0.7 : 1); g.paint('#ffffff'); const ny = cy * 0.8 + 0.55;
    const A = g.vert(cx - hx - vx, yy - vy, zz - hz - vz, nx, ny, nz, t.u0, t.v0, sh * 0.85), B = g.vert(cx + hx - vx, yy - vy, zz + hz - vz, nx, ny, nz, t.u1, t.v0, sh * 0.85), C = g.vert(cx + hx + vx, yy + vy, zz + hz + vz, nx, ny, nz, t.u1, t.v1, sh * 1.1), D = g.vert(cx - hx + vx, yy + vy, zz - hz + vz, nx, ny, nz, t.u0, t.v1, sh * 1.1);
    g.tri(A, B, C); g.tri(A, C, D);
  }
  return o.H;
}
// Each limb reaches a separate tuft. Gaps between them show the fork even
// in the baked distance card. Keep the lower forks on the low tier too.
function spreading(g: Geo, r: Rng, low: boolean, tile: string, h: number, radius: number, width: number, fork: number, bark: string) {
  const top = h * 0.81, t = rect(TILES[tile]);
  g.paint(bark).ao(0.58, 0.93).cyl(0, -0.8, 0, width, width * 0.42, 0.8 + top, low ? 4 : 6, false);
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4, reach = radius * (k === 6 ? 0 : r.range(0.48, 0.79));
    const x = Math.cos(a) * reach, z = Math.sin(a) * reach;
    const root = fork + k * (top - fork) * 0.12, y = top - (6 - k) * (top - fork) * 0.062;
    if (k < 6) {
      g.paint(bark).ao(0.69, 1);
      if (low) g.beam(0, root, 0, x, y, z, width * 0.54);
      else {
        const elbow = root + (y - root) * 0.63;
        g.beam(0, root, 0, x * 0.38, elbow, z * 0.38, width * 0.65);
        g.beam(x * 0.38, elbow, z * 0.38, x, y, z, width * 0.4);
        g.beam(x * 0.38, elbow, z * 0.38, x * 0.79 - z * 0.24, y + 0.4, z * 0.79 + x * 0.24, width * 0.26);
      }
    }
    g.paint('#ffffff');
    for (let j = 0; j < (low ? 4 : 8); j++) {
      const angle = j * 2.4 + a, u = Math.cos(angle), v = Math.sin(angle), f = r.range(-0.6, 0.65);
      const size = radius * (low ? 0.46 : 0.38), height = Math.min(h * 0.145, size * 1.4);
      const cx = x + size * 0.57 * v, cz = z - size * 0.57 * u, cy = y + height * f;
      const A = g.vert(cx - size*u, cy - height, cz - size*v, v, 0.12, -u, t.u0, t.v0, 0.55);
      const B = g.vert(cx + size*u, cy - height, cz + size*v, v, 0.12, -u, t.u1, t.v0, 0.55);
      const C = g.vert(cx + size*u - v*f, cy + height, cz + size*v + u*f, v, 0.94, -u, t.u1, t.v1, 1.08);
      const D = g.vert(cx - size*u - v*f, cy + height, cz - size*v + u*f, v, 0.94, -u, t.u0, t.v1, 1.08);
      g.tri(A, B, C); g.tri(A, C, D);
    }
  }
  return h;
}
/** a trunk that forks low, a domed crown, and curtains of strands that hang almost to the ground */
function willow(g: Geo, r: Rng, low: boolean) {
  const t = rect(TILES.fan), H = 9.4, n = low ? 7 : 12;
  leafy(g, r, low, 'leaf', { H, trunk: '#6a5844', tr: 0.34, crownR: 2.2, crownH: 2.6, cy: 7.4, cards: 8, size: 2.6, bare: 2.6 });
  for (let k = 0; k < n + (low ? 0 : 6); k++) {
    // over the crown like hair, then straight down
    const inner = k >= n, a = (k / (inner ? 6 : n)) * 6.2832 + r.range(-0.2, 0.2), R = inner ? r.range(1.5, 2.1) : r.range(2.6, 3.6), W = inner ? 1.2 : low ? 1.9 : 1.25, top = r.range(8.7, 9.5) - (inner ? 0.2 : 0), bot = r.range(0.9, 3.2), sx = Math.sin(a), cz = Math.cos(a), u0 = t.u0 + ((t.u1 - t.u0) * ((k * 2) % 5)) / 8, u1 = u0 + ((t.u1 - t.u0) * 3) / 8;
    g.paint('#ffffff'); const row = ([q, y, w, v, s, ny]: number[]) => [-1, 1].map((e) => g.vert(sx * R * q + cz * W * w * e, y, cz * R * q - sx * W * w * e, sx, ny, cz, e < 0 ? u0 : u1, t.v0 + (t.v1 - t.v0) * v, s));
    const rows = (low ? [[0.1, top, 0.4, 1, 1, 1.6], [0.86, top - 1.7, 0.95, 0.74, 1.08, 0.9], [1.06, bot, 0.95, 0, 0.86, 0.6]] : [[0.1, top, 0.35, 1, 1, 1.8], [0.62, top - 0.45, 0.8, 0.86, 1.08, 1.3], [0.96, top - 2.1, 1, 0.68, 1.08, 0.8], [1.06, bot, 0.95, 0, 0.84, 0.6]]).map(row);
    for (let q = 0; q + 1 < rows.length; q++) { const [A, B] = rows[q], [C, D] = rows[q + 1]; g.tri(C, D, B); g.tri(C, B, A); }
  }
  return H;
}
function cypress(g: Geo, r: Rng, low: boolean) {
  const t = rect(TILES.dense), H = 11.2, seg = low ? 5 : 7, J = Array.from({ length: 64 }, () => r.range(0.86, 1.14)), P: [number, number][] = low ? [[0.5, 0.3], [1.15, 2.2], [1.1, 5.2], [0.7, 8.4], [0.03, 11]] : [[0.55, 0.3], [1.05, 1.9], [1.2, 3.9], [1.08, 5.9], [0.86, 7.8], [0.52, 9.5], [0.03, 11.2]];
  g.paint('#5a4632'); g.cyl(0, -0.6, 0, 0.18, 0.15, 1.6, 5, false);
  for (let k = 0; k + 1 < P.length; k++) for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 6.2832, b = ((i + 1) / seg) * 6.2832, [r0, y0] = P[k], [r1, y1] = P[k + 1], y00 = y0 - (k ? 0.75 : 0), rr = r0 * (k ? 1.16 : 1), ja = J[(k * 9 + i) % 64], jb = J[(k * 9 + ((i + 1) % seg)) % 64];
    g.paint('#ffffff'); const v = (an: number, q: number, y: number, u: number, w: number, s: number) => g.vert(Math.sin(an) * q, y, Math.cos(an) * q, Math.sin(an), 0.35, Math.cos(an), u, w, s);
    const A = v(a, rr * ja, y00 - (ja - 1) * 2, t.u0, t.v0, 1.05), B = v(b, rr * jb, y00 - (jb - 1) * 2, t.u1, t.v0, 1.05), C = v(b, r1, y1, t.u1, t.v1, 0.68), D = v(a, r1, y1, t.u0, t.v1, 0.68); g.tri(A, B, C); g.tri(A, C, D);
  }
  return H;
}

/** Japanese cedar: a bare red-brown trunk under a tall, narrow, lumpy crown */
function sugi(g: Geo, r: Rng, low: boolean) {
  const t = rect(TILES.dense), H = 18, seg = low ? 5 : 7, tiers = low ? 4 : 6, foot = 3.4;
  g.paint('#6b4a38').ao(0.6, 0.95); g.cyl(0, -1, 0, 0.34, 0.16, foot + 5, 5, false);
  for (let k = 0; k < tiers; k++) {
    const f = k / tiers, y0 = foot + f * (H - foot) - (k ? 1.1 : 0), y1 = foot + ((k + 1) / tiers) * (H - foot), R0 = 2.7 * (1 - f) ** 0.72 + 0.35, R1 = k === tiers - 1 ? 0.05 : R0 * 0.42, rot = r.next() * 6, J = Array.from({ length: seg }, () => r.range(0.8, 1.16));
    for (let i = 0; i < seg; i++) {
      const a = rot + (i / seg) * 6.2832, b = rot + ((i + 1) / seg) * 6.2832, ja = J[i], jb = J[(i + 1) % seg]; g.paint('#ffffff');
      const v = (an: number, q: number, y: number, u: number, w: number, s: number, ny: number) => g.vert(Math.sin(an) * q, y, Math.cos(an) * q, Math.sin(an), ny, Math.cos(an), u, w, s);
      const A = v(a, R0 * ja, y0 - (ja - 1) * 2.4, t.u0, t.v0, 0.62 + f * 0.2, 0.25), B = v(b, R0 * jb, y0 - (jb - 1) * 2.4, t.u1, t.v0, 0.62 + f * 0.2, 0.25), C = v(b, R1, y1, t.u1, t.v1, 1.1, 0.9), D = v(a, R1, y1, t.u0, t.v1, 1.1, 0.9); g.tri(A, B, C); g.tri(A, C, D);
    }
  }
  return H;
}
/** a clump of bamboo: thin culms leaning apart, their tops nodding under feathery leaves */
function bamboo(g: Geo, r: Rng, low: boolean) {
  const t = rect(TILES.birch), H = 12.5, n = low ? 4 : 7;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 6.2832 + r.range(-0.3, 0.3), R = r.range(0.3, 1.1), lean = r.range(0.8, 2.3), h = r.range(9.6, 12.2), sx = Math.sin(a), cz = Math.cos(a), at = (f: number): [number, number, number] => [sx * (R + lean * f * f), h * f - 0.5, cz * (R + lean * f * f)];
    g.paint(k % 3 ? '#8d9a4e' : '#a9a45c').ao(0.7, 1); g.beam(...at(0), ...at(0.55), 0.1); if (!low) g.beam(...at(0.55), ...at(0.95), 0.07);
    for (let q = 0; q < (low ? 3 : 5); q++) { const f = 0.42 + (q / (low ? 3 : 5)) * 0.62, [x, y, z] = at(Math.min(1, f)), s = r.range(2.3, 3.2) * (low ? 1.35 : 1) * (1.1 - f * 0.35), b = r.range(0, 6.28), hx = Math.cos(b) * s * 0.5, hz = Math.sin(b) * s * 0.5, d = 0.72 + f * 0.4; g.paint('#ffffff'); const A = g.vert(x - hx, y - s * 0.62, z - hz, sx, 0.6, cz, t.u0, t.v0, d * 0.82), B = g.vert(x + hx, y - s * 0.62, z + hz, sx, 0.6, cz, t.u1, t.v0, d * 0.82), C = g.vert(x + hx, y + s * 0.4, z + hz, sx, 0.9, cz, t.u1, t.v1, d * 1.1), D = g.vert(x - hx, y + s * 0.4, z - hz, sx, 0.9, cz, t.u0, t.v1, d * 1.1); g.tri(A, B, C); g.tri(A, C, D); }
  }
  return H;
}

/** paint the near geometry into its far card with affine textured triangles, so both match */
function paintCard(c: CanvasRenderingContext2D, src: HTMLCanvasElement, g: Geo, b: Box, H: number, halfW: number) {
  const [X, Y, W, HH] = b, sx = (x: number) => X + W / 2 + (x / halfW) * (W / 2 - 2), sy = (y: number) => Y + HH - (y / H) * (HH - 3), tris: [number, number][] = [];
  for (let i = 0; i < g.ni; i += 3) tris.push([i, g.pos[g.idx[i] * 3 + 2] + g.pos[g.idx[i + 1] * 3 + 2] + g.pos[g.idx[i + 2] * 3 + 2]]);
  tris.sort((p, q) => p[1] - q[1]);
  c.save(); c.beginPath(); c.rect(X, Y, W, HH); c.clip();
  const wu = g.white.u0;
  for (const [i] of tris) {
    const id = [g.idx[i], g.idx[i + 1], g.idx[i + 2]], p = id.map((k) => [sx(g.pos[k * 3]), sy(g.pos[k * 3 + 1])]), uv = id.map((k) => [(g.uv[k * 2] / 65535) * S, (1 - g.uv[k * 2 + 1] / 65535) * S]);
    const mx = (p[0][0] + p[1][0] + p[2][0]) / 3, my = (p[0][1] + p[1][1] + p[2][1]) / 3, col = [0, 1, 2].map((q) => (g.col[id[0] * 4 + q] + g.col[id[1] * 4 + q] + g.col[id[2] * 4 + q]) / 3);
    c.save(); c.beginPath(); for (const q of p) { const dx = q[0] - mx, dy = q[1] - my, l = Math.hypot(dx, dy) || 1; c.lineTo(q[0] + (dx / l) * 0.8, q[1] + (dy / l) * 0.8); } c.closePath(); c.clip();
    if (Math.abs(g.uv[id[0] * 2] / 65535 - wu) < 1e-3) { c.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; c.fillRect(X, Y, W, HH); }
    else {
      const [u0, v0] = uv[0], [u1, v1] = uv[1], [u2, v2] = uv[2], den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(den) > 1e-3) {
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

export function foliageFor(theme: ThemeId, spec: TierSpec): PlantSet {
  const r = new Rng(77), low = spec.tier === 'low', src = document.createElement('canvas'); src.width = src.height = S;
  const sc = src.getContext('2d')!; paintTiles(sc, r, theme);
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d', { willReadFrequently: true })!; c.drawImage(src, 0, 0);
  const kinds: Record<string, PlantKind> = {}, regions: Box[] = Object.values(TILES); let x = 4;
  const add = (name: string, halfW: number, w: number, fn: (g: Geo, low: boolean) => number) => {
    const g = new Geo(400), full = low ? new Geo(400) : g, wr = rect(TILES.white); g.white = { u0: (wr.u0 + wr.u1) / 2, u1: (wr.u0 + wr.u1) / 2, v0: (wr.v0 + wr.v1) / 2, v1: (wr.v0 + wr.v1) / 2 };
    full.white = g.white; g.frame(0, 0, 0); full.frame(0, 0, 0); const H = fn(g, low), b: Box = [x, CARD_Y, w, CARD_H]; if (low) fn(full, false); // cards always show the full model
    if (theme === 'paulista' && name === 'gum') {
      // The exposed trunk is less than one pixel across on the opposite bank.
      // Give just its distance card a wider tapered base to survive alpha testing.
      const m = x + w / 2, foot = CARD_Y + CARD_H;
      c.fillStyle = '#685c49'; c.beginPath();
      c.moveTo(m - w * 0.065, foot); c.lineTo(m + w * 0.065, foot);
      c.lineTo(m + w * 0.035, foot - CARD_H * 0.6); c.lineTo(m - w * 0.035, foot - CARD_H * 0.6); c.fill();
    }
    paintCard(c, src, full, b, H, halfW); x += w + 6; regions.push(b);
    kinds[name] = { name, geo: g.build({ aux: false }), card: rect(b), height: H, aspect: (halfW * 2) / H };
  };
  if (theme === 'forest' || theme === 'ardennes') {
    add('conifer', 4.1, 250, (g, lo) => conifer(g, r, lo)); add('conifer2', 3.9, 230, (g, lo) => conifer(g, r, lo));
    add('birch', 2.9, 220, (g, lo) => leafy(g, r, lo, 'birch', { H: 11.5, trunk: '#e4e2da', tr: 0.17, crownR: 2.3, crownH: 7.2, cy: 7.6, cards: 26, size: 2.5, bare: 4.5 }));
    add('leafy', 4.2, 280, (g, lo) => leafy(g, r, lo, 'leaf', { H: 10.5, trunk: '#5a4734', tr: 0.3, crownR: 3.7, crownH: 7, cy: 6.7, cards: 32, size: 3.4, bare: 3 }));
  } else if (theme === 'airfield') { // English field trees: broad oaks, taller ashes, hawthorn in hedges
    add('oak', 5.6, 300, (g, lo) => leafy(g, r, lo, 'leaf', { H: 12, trunk: '#5b4c3c', tr: 0.42, crownR: 5.0, crownH: 8.6, cy: 7.3, cards: 40, size: 4.1, bare: 2.6 }));
    add('ash', 4.2, 220, (g, lo) => leafy(g, r, lo, 'olive', { H: 14, trunk: '#7a7264', tr: 0.32, crownR: 3.7, crownH: 9.8, cy: 8.7, cards: 36, size: 3.6, bare: 3.6 }));
    add('bush', 2.3, 170, (g, lo) => leafy(g, r, lo, 'leaf', { H: 3.6, trunk: '#5b4c3c', tr: 0.12, crownR: 2.0, crownH: 3.2, cy: 1.75, cards: 18, size: 1.9, bare: 0.4 }));
    add('conifer', 4.1, 200, (g, lo) => conifer(g, r, lo));
    add('hedge', 2.3, 100, (g, lo) => { for (let k = 0; k < (lo ? 1 : 3); k++) g.sub(lo ? 0 : (k - 1) * 1.25, 0, 0, k * 1.3, () => leafy(g, r, lo, 'leaf', { H: 2.5, trunk: '#5b4c3c', tr: 0.05, crownR: lo ? 1.7 : 1.15, crownH: 2.5, cy: 1.15, cards: lo ? 16 : 11, size: 1.5, bare: 0.2 })); return 2.5; });
  } else if (theme === 'paulista') {
    add('fig', 6.8, 278, (g, lo) => spreading(g, r, lo, 'leaf', 12, 5.9, 0.46, 2.1, '#5c4634'));
    add('gum', 4.8, 218, (g, lo) => spreading(g, r, lo, 'olive', 18, 4.1, 0.32, 6.2, '#9c8874'));
    add('ipe', 4.7, 210, (g, lo) => spreading(g, r, lo, 'leaf', 9, 4, 0.27, 2.3, '#574338'));
    add('palm', 4.4, 184, (g, lo) => palm(g, r, lo, false));
    add('bush', 2.1, 100, (g, lo) => leafy(g, r, lo, 'olive', { H: 2.7, trunk: '#594735', tr: 0.1, crownR: 1.8, crownH: 2.5, cy: 1.2, cards: 17, size: 1.5, bare: 0.3 }));
  } else if (theme === 'satoyama') { // the wooded hill behind a village: planted cedar, oaks in new leaf, evergreen domes, bamboo
    add('sugi', 3.2, 170, (g, lo) => sugi(g, r, lo));
    add('nara', 4.6, 270, (g, lo) => leafy(g, r, lo, 'leaf', { H: 11.5, trunk: '#6a5f52', tr: 0.26, crownR: 4.1, crownH: 7.6, cy: 7.3, cards: 34, size: 3.5, bare: 3 }));
    add('kashi', 4.4, 250, (g, lo) => leafy(g, r, lo, 'olive', { H: 10.5, trunk: '#5a5046', tr: 0.32, crownR: 3.9, crownH: 7.8, cy: 6.2, cards: 36, size: 3.3, bare: 2 }));
    add('take', 4.6, 230, (g, lo) => bamboo(g, r, lo));
    add('bush', 1.7, 84, (g, lo) => leafy(g, r, lo, 'olive', { H: 2.2, trunk: '#5a5046', tr: 0.06, crownR: 1.45, crownH: 2.0, cy: 1.05, cards: 14, size: 1.4, bare: 0.2 }));
  } else if (theme === 'river') {
    add('willow', 4.3, 300, (g, lo) => willow(g, r, lo));
    add('cherry', 3.5, 250, (g, lo) => leafy(g, r, lo, 'birch', { H: 6.8, trunk: '#4d3a33', tr: 0.24, crownR: 3.1, crownH: 4.2, cy: 4.5, cards: 28, size: 2.7, bare: 1.8 }));
    add('leafy', 3.6, 230, (g, lo) => leafy(g, r, lo, 'leaf', { H: 9.4, trunk: '#5a4734', tr: 0.26, crownR: 3.1, crownH: 6, cy: 6.1, cards: 28, size: 3.1, bare: 2.8 }));
    add('pine', 3.9, 210, (g, lo) => leafy(g, r, lo, 'olive', { H: 10.4, trunk: '#8a5a44', tr: 0.27, crownR: 3.5, crownH: 3.4, cy: 8.4, cards: 24, size: 2.8, bare: 5.6 }));
  } else if (theme === 'coast') {
    add('palm', 4.4, 250, (g, lo) => palm(g, r, lo, false)); add('cypress', 1.45, 90, (g, lo) => cypress(g, r, lo));
    add('olive', 3.3, 200, (g, lo) => leafy(g, r, lo, 'olive', { H: 6.4, trunk: '#6d5b48', tr: 0.32, crownR: 2.9, crownH: 4.2, cy: 4.0, cards: 26, size: 2.7, bare: 1.6 }));
    add('scrub', 1.5, 170, (g, lo) => leafy(g, r, lo, 'olive', { H: 1.75, trunk: '#6d5b48', tr: 0.06, crownR: 1.35, crownH: 1.5, cy: 0.72, cards: 11, size: 1.35, bare: 0.2 }));
    add('pine', 4.6, 270, (g, lo) => leafy(g, r, lo, 'leaf', { H: 12.4, trunk: '#7a5a44', tr: 0.3, crownR: 4.3, crownH: 4.0, cy: 10.0, cards: 28, size: 3.3, bare: 7 }));
  } else if (theme === 'desert') {
    add('palm', 4.4, 330, (g, lo) => palm(g, r, lo, true)); add('shrub', 3.2, 280, (g, lo) => leafy(g, r, lo, 'olive', { H: 5.2, trunk: '#7a664c', tr: 0.22, crownR: 2.8, crownH: 3.2, cy: 3.3, cards: 20, size: 2.4, bare: 1.0 }));
  } else {
    add('plane', 3.5, 300, (g, lo) => leafy(g, r, lo, 'leaf', { H: 8.8, trunk: '#6d675c', tr: 0.2, crownR: 3.0, crownH: 5.2, cy: 5.9, cards: 28, size: 2.9, bare: 3.2 }));
    add('birch', 2.9, 220, (g, lo) => leafy(g, r, lo, 'birch', { H: 10, trunk: '#8a8478', tr: 0.16, crownR: 2.4, crownH: 6.0, cy: 6.6, cards: 24, size: 2.5, bare: 4 }));
  }
  const g = new Geo(24), t = rect(TILES.tuft); g.frame(0, 0, 0).paint('#ffffff').ao(1, 1);
  for (let k = 0; k < (low ? 2 : 3); k++) { const a = (k / (low ? 2 : 3)) * Math.PI + 0.3, cx = Math.cos(a) * 0.48, cz = Math.sin(a) * 0.48; const A = g.vert(-cx, -0.03, -cz, 0, 1, 0, t.u0, t.v0, 0.7), B = g.vert(cx, -0.03, cz, 0, 1, 0, t.u1, t.v0, 0.7), C = g.vert(cx, 0.42, cz, 0, 1, 0, t.u1, t.v1, 1.15), D = g.vert(-cx, 0.42, -cz, 0, 1, 0, t.u0, t.v1, 1.15); g.tri(A, B, C); g.tri(A, C, D); }
  return { texture: cutoutTexture(cv, regions, 7), kinds, tuft: g.build({ aux: false }) };
}
