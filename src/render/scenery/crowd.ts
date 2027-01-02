import * as THREE from 'three';
import { TEAMS } from '../../data/teams';
import type { ThemeId } from '../../track/circuits';
import { mod } from '../../core/math';
import type { QualityTier } from '../../core/types';
import { Occ } from './site';
import type { Stage } from './stage';
import { type Edge, Wall } from './barriers';
import { photos, pixels } from '../photo';
import { AD_COUNT, HERO_COUNT } from './atlas';
import { Face, type Geo } from './geo';

const COLS = 32;
/** width and height of one picture, and how much higher the cheering one lies */
export const CROWD_FRAME = new THREE.Vector4(1 / COLS, 0.25, 0, 0.25);

/**
 * Cut-out texture with its own mip chain. Invisible texels take the colour of the nearest leaves (no dark fringe), and every level is
 * scaled so that as much of each region passes the alpha test as at full size: crowns keep their shape far away without stray specks.
 */
export function cutoutTexture(cv: HTMLCanvasElement, regions: [x: number, y: number, w: number, h: number][], levels: number, cut = 0.42): THREE.DataTexture {
  const W = cv.width, H = cv.height, src = cv.getContext('2d')!.getImageData(0, 0, W, H).data, base = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) base.set(src.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  for (let i = 3; i < base.length; i += 4) if (base[i] < 12) base[i] = 0;
  const mips: { data: Uint8Array; width: number; height: number }[] = [{ data: base, width: W, height: H }];
  for (let l = 1; l < levels; l++) {
    const p = mips[l - 1], w = Math.max(1, p.width >> 1), h = Math.max(1, p.height >> 1), d = new Uint8Array(w * h * 4), q = p.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = (y * 2 * p.width + x * 2) * 4, b = a + 4, c = a + p.width * 4, e = c + 4, A = q[a + 3], B = q[b + 3], C = q[c + 3], E = q[e + 3], t = A + B + C + E, o = (y * w + x) * 4;
      if (!t) continue;
      d[o] = (q[a] * A + q[b] * B + q[c] * C + q[e] * E) / t; d[o + 1] = (q[a + 1] * A + q[b + 1] * B + q[c + 1] * C + q[e + 1] * E) / t; d[o + 2] = (q[a + 2] * A + q[b + 2] * B + q[c + 2] * C + q[e + 2] * E) / t; d[o + 3] = Math.max(1, t / 4);
    }
    mips.push({ data: d, width: w, height: h });
  }
  { const d = mips[levels - 1].data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } if (n) for (let i = 0; i < d.length; i += 4) if (!d[i + 3]) { d[i] = r / n; d[i + 1] = g / n; d[i + 2] = b / n; } }
  for (let l = levels - 2; l >= 0; l--) { // hand leaf colour down into the holes
    const m = mips[l], p = mips[l + 1], d = m.data, q = p.data;
    for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) { const o = (y * m.width + x) * 4; if (d[o + 3]) continue; const a = (Math.min(p.height - 1, y >> 1) * p.width + Math.min(p.width - 1, x >> 1)) * 4; d[o] = q[a]; d[o + 1] = q[a + 1]; d[o + 2] = q[a + 2]; }
  }
  const hist = new Uint32Array(256), lim = cut * 255, lone: number[] = [];
  for (const [rx, ry, rw, rh] of regions) {
    let want = 0;
    for (let l = 0; l < levels; l++) {
      const m = mips[l], k = 1 / (1 << l), x0 = Math.floor(rx * k), x1 = Math.max(x0 + 1, Math.floor((rx + rw) * k)), y0 = Math.floor((H - ry - rh) * k), y1 = Math.max(y0 + 1, Math.floor((H - ry) * k)), n = (x1 - x0) * (y1 - y0);
      hist.fill(0); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hist[m.data[(y * m.width + x) * 4 + 3]]++;
      if (!l) { for (let a = Math.ceil(lim); a < 256; a++) want += hist[a]; want /= n; continue; }
      let t = 255, c = 0; while (t > 1 && c + hist[t] < want * n) c += hist[t--];
      const s = Math.min(1.7, Math.max(0.8, lim / t)); // capped: thin tips may fade, they must not turn into dots
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * m.width + x) * 4 + 3; m.data[o] = Math.min(255, m.data[o] * s); }
      // a lone texel above the cut is a black dot against the sky: only texels with company may stay
      if (l > 0) for (let pass = 0; pass < 2; pass++) { lone.length = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * m.width + x) * 4 + 3; if (m.data[o] < lim * 0.8) continue; let c = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if ((i || j) && x + i >= x0 && x + i < x1 && y + j >= y0 && y + j < y1 && m.data[((y + j) * m.width + x + i) * 4 + 3] >= lim * 0.8) c++; if (c < 3) lone.push(o); } for (const o of lone) m.data[o] = Math.min(m.data[o], lim * 0.45); }
    }
  }
  const t = new THREE.DataTexture(base, W, H); t.mipmaps = mips as unknown as ImageData[];
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** what the people of a country wear when it is not their team's shirt: mostly white, black, grey, blue, and a little of the local colour */
const WEAR: Partial<Record<ThemeId, string[]>> = {
  desert: ['#f4efe4', '#ffffff', '#e8dcc4', '#c9b48e', '#1f6f73', '#2b2f38'], city: ['#1b1d26', '#e9ecf2', '#3a4152', '#8d95a8', '#57606f', '#22304a'], airfield: ['#24477f', '#f2f4f5', '#8f2b2a', '#3f5a4a', '#2b2f36', '#9aa0a6'],
  forest: ['#a33024', '#2b4a38', '#f2efe6', '#24282e', '#274a7a', '#8b8f92'], ardennes: ['#f2efe6', '#24282e', '#a33024', '#274a7a', '#8b8f92', '#c99a2c'], paulista: ['#f2c81e', '#0a7a51', '#f6f3e2', '#24282e', '#1e4f9a', '#f2f2ee'], satoyama: ['#f4f4f0', '#2b2f38', '#b23a32', '#e9e4d6', '#33507a', '#8e959b'],
};
const PLAIN = ['#f4f4f2', '#23272d', '#8c9196', '#2f4b6b', '#d9d2c4', '#a8553c'];
/**
 * 64 people, two poses each: watching (the lower row of a pair) and cheering. They are figures of our own, rendered by tools/photo/crowd.py with white shirts;
 * here the shirts, caps and flags take the colours of the teams and of the country. Without the picture there are dark shapes, enough for a stand in the distance.
 */
export async function crowdTexture(theme: ThemeId, tier: QualityTier): Promise<THREE.DataTexture> {
  const w = tier === 'low' ? 32 : tier === 'medium' ? 48 : 64, h = w * 2, W = w * COLS, H = h * 4, got = await photos(['crowd', 'crowd-dye'] as const);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true })!; c.imageSmoothingQuality = 'high';
  if (!got.crowd || !got['crowd-dye']) {
    for (let i = 0; i < COLS * 4; i++) { const x = (i % COLS) * w, y = Math.floor(i / COLS) * h; c.fillStyle = PLAIN[(i * 5) % 6]; c.beginPath(); c.roundRect(x + w * 0.3, y + h * 0.26, w * 0.4, h * 0.34, w * 0.1); c.fill(); c.fillStyle = '#2b2f38'; c.fillRect(x + w * 0.33, y + h * 0.56, w * 0.34, h * 0.44); c.fillStyle = '#9c6f52'; c.beginPath(); c.arc(x + w / 2, y + h * 0.19, w * 0.1, 0, 7); c.fill(); }
    return cutoutTexture(cv, [[0, 0, W, H]], 5);
  }
  c.drawImage(got.crowd, 0, 0, W, H); const px = c.getImageData(0, 0, W, H), d = px.data, dye = pixels(got['crowd-dye'], W, H);
  // cloth in a crowd is worn and washed: colours lose a little of their purity
  const lin = (hex: string, dull: number) => { const n = parseInt(hex.slice(1), 16), v = [n >> 16, (n >> 8) & 255, n & 255].map((q) => (q / 255) ** 2.2), l = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11; return v.map((q) => 0.02 + 0.93 * (q + (l - q) * dull)); };
  const wear = (WEAR[theme] ?? PLAIN).map((q) => lin(q, 0.12)), fan = TEAMS.map((t) => [t.id === 'noctis' ? t.secondary : t.primary, t.secondary, t.accent].map((q) => lin(q, 0.22))), out = (v: number) => 255 * Math.min(1, v) ** (1 / 2.2);
  for (let i = 0; i < COLS * 2; i++) {
    const team = fan[i % 10], isFan = i % 5 === 0 || i % 5 === 3, a = i === 11 ? [1, 1, 1] : isFan ? team[0] : wear[(i * 7 + (i >> 3)) % wear.length], b = isFan ? team[(i >> 1) % 2 ? 1 : 2] : i % 3 ? wear[(i * 5 + 1) % wear.length] : team[0];
    for (let up = 0; up < 2; up++) { const x0 = (i % COLS) * w, y0 = (3 - Math.floor(i / COLS) * 2 - up) * h; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const o = (y * W + x) * 4; if (!d[o + 3]) continue; const m = Math.min(1, dye[o] / 255), n = Math.min(1 - m, dye[o + 1] / 255); if (m + n < 0.03) continue;
      for (let q = 0; q < 3; q++) { const v = (d[o + q] / 255) ** 2.2; d[o + q] = out(v * (1 - m - n) + (v / 0.8) * (m * a[q] + n * b[q])); }
    } }
  }
  c.putImageData(px, 0, 0); return cutoutTexture(cv, [[0, 0, W, H]], 5);
}

export interface StandPalette { frame: string; roof: string; roofUnder: string; seatA: string; seatB: string; back: string; fascia: string; canvas: boolean }
export const STANDS: Record<ThemeId, StandPalette> = {
  river: { frame: '#f4efe4', roof: '#4b545c', roofUnder: '#a9825c', seatA: '#1f8a70', seatB: '#f2a3b0', back: '#e9dfcb', fascia: '#e8694a', canvas: false },
  coast: { frame: '#f2ede2', roof: '#f7f3ea', roofUnder: '#d8cbb2', seatA: '#1f7f95', seatB: '#f0b24a', back: '#e6dcc8', fascia: '#e2572b', canvas: true },
  airfield: { frame: '#c4cad0', roof: '#e9ecee', roofUnder: '#939ca5', seatA: '#24508f', seatB: '#dfe4e8', back: '#9aa3ab', fascia: '#1c3a6b', canvas: false },
  city: { frame: '#3a3e49', roof: '#22252e', roofUnder: '#4a4f5e', seatA: '#26345a', seatB: '#4d2f38', back: '#2a2d37', fascia: '#ffb056', canvas: false },
  forest: { frame: '#5a4634', roof: '#3f4a42', roofUnder: '#8a6a48', seatA: '#b8301e', seatB: '#e8e4d8', back: '#6b5238', fascia: '#d8351f', canvas: false },
  desert: { frame: '#d8bf98', roof: '#efe2c8', roofUnder: '#c9a878', seatA: '#177a7d', seatB: '#c8752e', back: '#cfae80', fascia: '#177a7d', canvas: true },
  ardennes: { frame: '#c9ced2', roof: '#e6e9ea', roofUnder: '#99a2a9', seatA: '#b8302a', seatB: '#d9ab2c', back: '#a6adb2', fascia: '#28323b', canvas: false },
  paulista: { frame: '#edece8', roof: '#fffdf3', roofUnder: '#c3bcb2', seatA: '#126449', seatB: '#f9c339', back: '#b0aca1', fascia: '#007451', canvas: true },
  satoyama: { frame: '#d4d8d9', roof: '#f0f1ef', roofUnder: '#a4abae', seatA: '#2f6fb3', seatB: '#e9ebea', back: '#c3c7c6', fascia: '#c8372f', canvas: false },
};

let ring = 0;
/** One grandstand block. Frame: +Z toward the track, origin at ground under the front edge centre. */
export function grandstand(st: Stage, x: number, y: number, z: number, yaw: number, w: number, rows: number, theme: ThemeId, roof: boolean, fill: number, sIdx: number) {
  const { spec, atlas, site } = st, rng = site.rng, p = STANDS[theme], low = spec.tier === 'low', g = st.cellAt(x, z), night = st.track.def.night || theme === 'desert';
  const RISE = 0.44, TREAD = 0.86, y0 = 1.5, D = rows * TREAD, H = y0 + rows * RISE, id = ring++;
  g.frame(x, y, z, yaw);
  // front wall with a banner
  g.paint(p.back, 0.85).ao(0.6, 1); g.box(0, -2.5, -0.1, w, y0 + 2.5 + 0.5, 0.2, Face.F | Face.L | Face.R);
  g.paint('#ffffff', 0.55, 0, 0, 0.4).ao(1, 1);
  const bw = Math.min(w * 0.92, 27), nb = Math.max(1, Math.round(bw / 9));
  for (let i = 0; i < nb; i++) g.panel(-bw / 2 + (bw / nb) * (i + 0.5), 0.72, 0.03, bw / nb - 0.12, 1.08, atlas.get(`ad${(id * 5 + i * (id % 2 ? 1 : 0)) % AD_COUNT}`));
  // seating bowl
  const bays = Math.max(2, Math.round(w / 12)), bwid = w / bays, step = low ? 2 : 1;
  for (let r = 0; r < rows; r += step) {
    const yy = y0 + r * RISE, zz = -r * TREAD - 0.2, rh = RISE * step, td = TREAD * step;
    g.paint('#8d9096', 0.9, 0, 0, 0.7).ao(0.7, 0.85); g.quad(-w / 2, yy, zz, w / 2, yy, zz, w / 2, yy, zz - td, -w / 2, yy, zz - td);
    for (let b = 0; b < (low ? 1 : bays); b++) {
      const cw = low ? w : bwid - 1.2, cx = low ? 0 : -w / 2 + bwid * (b + 0.5);
      g.paint(((b + id) % 2 ? p.seatA : p.seatB), 0.6, 0, 0, 0.3).ao(0.75, 1);
      // seat backs of this row
      g.quad(cx - cw / 2, yy + 0.08, zz - td * 0.72, cx + cw / 2, yy + 0.08, zz - td * 0.72, cx + cw / 2, yy + 0.08 + rh * 0.95, zz - td * 0.86, cx - cw / 2, yy + 0.08 + rh * 0.95, zz - td * 0.86);
    }
    g.paint('#74777d', 0.9).ao(0.6, 0.9); g.quad(-w / 2, yy, zz - td + 0.001, w / 2, yy, zz - td, w / 2, yy + rh, zz - td, -w / 2, yy + rh, zz - td + 0.001);
  }
  // sides, back
  for (const q of [-1, 1]) {
    const X = (q * w) / 2; g.paint(p.back, 0.88).ao(0.55, 1);
    if (q > 0) { g.quad(X, -2.5, 0, X, -2.5, -D - 0.2, X, H + 0.9, -D - 0.2, X, y0 + 0.5, 0); } else g.quad(X, -2.5, -D - 0.2, X, -2.5, 0, X, y0 + 0.5, 0, X, H + 0.9, -D - 0.2);
  }
  g.paint(p.back, 0.88).ao(0.45, 1); g.quad(w / 2, -2.5, -D - 0.2, -w / 2, -2.5, -D - 0.2, -w / 2, H + (roof ? 4.4 : 1), -D - 0.2, w / 2, H + (roof ? 4.4 : 1), -D - 0.2);
  if (!low) { // structural ribs + a stripe on the back so it does not read as a plain wall
    g.paint(p.frame, 0.7).ao(0.6, 1); for (let b = 0; b <= bays; b++) g.box(-w / 2 + b * bwid, -2, -D - 0.45, 0.35, H + (roof ? 6.4 : 3), 0.5, Face.Sides);
    g.paint(p.fascia, 0.6).ao(1, 1); g.quad(w / 2, H * 0.62, -D - 0.24, -w / 2, H * 0.62, -D - 0.24, -w / 2, H * 0.62 + 0.9, -D - 0.24, w / 2, H * 0.62 + 0.9, -D - 0.24);
  }
  if (roof) {
    const ry = H + 4.3, rf = ry + 1.7, zb = -D - 0.6, zf = 1.2;
    g.paint(p.roof, 0.55, 0, 0, 0.5).ao(0.92, 1);
    if (p.canvas && !low) { // sail roof: each bay sags between ribs
      for (let b = 0; b < bays; b++) for (let k = 0; k < 4; k++) {
        const xa = -w / 2 + bwid * b, u0 = k / 4, u1 = (k + 1) / 4, sag = (u: number) => 0.9 * Math.sin(u * Math.PI);
        g.ao(0.86 + 0.14 * u0, 0.86 + 0.14 * u1);
        g.quad(xa + bwid * u0, rf + sag(u0) - 0.2, zf + 0.6 * Math.sin(u0 * 3.14), xa + bwid * u1, rf + sag(u1) - 0.2, zf + 0.6 * Math.sin(u1 * 3.14), xa + bwid * u1, ry + sag(u1) * 0.6, zb, xa + bwid * u0, ry + sag(u0) * 0.6, zb);
        g.paint(p.roofUnder, 0.9).ao(0.7, 0.62);
        g.quad(xa + bwid * u1, rf + sag(u1) - 0.22, zf + 0.6 * Math.sin(u1 * 3.14), xa + bwid * u0, rf + sag(u0) - 0.22, zf + 0.6 * Math.sin(u0 * 3.14), xa + bwid * u0, ry + sag(u0) * 0.6 - 0.02, zb, xa + bwid * u1, ry + sag(u1) * 0.6 - 0.02, zb);
        g.paint(p.roof, 0.55, 0, 0, 0.5);
      }
    } else {
      g.quad(-w / 2, rf, zf, w / 2, rf, zf, w / 2, ry, zb, -w / 2, ry, zb);
      g.paint(p.roofUnder, 0.85).ao(0.6, 0.5); g.quad(w / 2, rf - 0.3, zf, -w / 2, rf - 0.3, zf, -w / 2, ry - 0.3, zb, w / 2, ry - 0.3, zb);
    }
    g.paint(p.fascia, 0.5).ao(1, 1); g.box(0, rf - 0.42, zf, w, 0.62, 0.12, Face.Sides | Face.D);
    if (id % 3 === 0) { g.paint('#ffffff', 0.5); g.panel(0, rf - 0.36, zf + 0.09, Math.min(w * 0.6, 14), 0.5, atlas.part(`hero${id % HERO_COUNT}`, 0, 0.1, 1, 0.9)); }
    g.paint(p.frame, 0.6, 0.2).ao(0.8, 1);
    for (let b = 0; b <= bays; b++) {
      const X = -w / 2 + b * bwid; g.beam(X, H - 0.4, -D - 0.2, X, rf - 0.35, zf - 0.1, 0.16, 0.28); g.beam(X, H + 0.4, -D * 0.72, X, ry + 0.9, -D * 0.42, 0.14);
      if (!low) g.beam(X, ry + 2.2, zb - 0.1, X, rf - 0.2, zf - 1.2, 0.06);
      g.box(X, ry - 0.5, zb - 0.05, 0.3, 2.9, 0.3);
    }
    if (night) { // light strips under the roof
      g.paint(theme === 'desert' ? '#ffd9a0' : '#dfe9ff', 0.5, 0, 3, 0).ao(1, 1);
      for (let b = 0; b < bays; b++) { const X = -w / 2 + bwid * (b + 0.5); g.box(X, rf - 0.55, zf - 2.2, bwid * 0.6, 0.08, 0.2, Face.D | Face.F | Face.B); }
    }
    // flags along the front edge
    if (!low) for (let b = 0; b <= bays; b++) { const X = -w / 2 + b * bwid, t = TEAMS[(b + id * 3) % 10]; g.paint('#d8dadd', 0.5, 0.4).ao(1, 1); g.box(X, rf, zf - 0.2, 0.06, 3.1, 0.06, 15); g.paint(t.id === 'noctis' ? t.secondary : t.primary, 0.8, 0, 0, 0).ao(0.85, 1); cloth(g, X, rf + 1.75, zf - 0.2, 1.7, 1.12, t.id === 'noctis' ? t.secondary : t.primary, t.accent); }
  }
  // people
  const c = Math.cos(yaw), s = Math.sin(yaw), seat = 0.56 / Math.min(1, spec.crowd + (theme === 'paulista' && roof ? 0.25 : 0)), self = st.track.def.night ? 0.16 : theme === 'desert' ? 0.1 : 0;
  const hot = rng.int(0, 9); // a block of fans of one team
  for (let r = 0; r < rows; r++) {
    const yy = y0 + r * RISE + 0.02, zz = -r * TREAD - 0.48;
    for (let u = -w / 2 + 0.6; u < w / 2 - 0.4; u += seat) {
      const m = mod(u + w / 2, bwid); if (m < 0.75 || m > bwid - 0.75) continue; // aisles
      if (!rng.chance(fill * (0.82 + 0.3 * Math.sin(u * 0.35 + id + r * 0.4)))) continue;
      const px = u + rng.range(-0.14, 0.14), k = rng.chance(0.35) ? hot + 10 * rng.int(0, 2) : rng.int(0, 31), br = rng.range(0.38, 0.6), h = rng.range(1.42, 1.78);
      st.person(sIdx, x + c * px + s * zz, y + yy - 0.28, z - s * px + c * zz, h, (k % 32) / 32, 0, 0.5, rng.next(), br, br, br, self);
    }
  }
}

/** a flag on its pole at (x,y,z): five strips the wind can run through, seen from both sides */
function cloth(g: Geo, x: number, y: number, z: number, w: number, h: number, a: string, b: string) {
  for (const dir of [1, -1]) for (let k = 0; k < 5; k++) {
    const x0 = x + (w * k) / 5, x1 = x + (w * (k + 1)) / 5, put = (px: number, py: number, f: number) => { g.flag = Math.max(0.004, f); return g.vert(px, py, z, 0, 0, dir, g.white.u0, g.white.v0); };
    g.paint(k < 3 ? a : b, 0.8, 0, 0, 0);
    const p = put(x0, y, k / 5), q = put(x1, y, (k + 1) / 5), r = put(x1, y + h, (k + 1) / 5), s = put(x0, y + h, k / 5);
    if (dir > 0) { g.tri(p, q, r); g.tri(p, r, s); } else { g.tri(p, r, q); g.tri(p, s, r); }
  }
  g.flag = 0;
}

/** Standing spectators behind the barrier: cheap life on otherwise empty stretches. */
export function standing(st: Stage, e: Edge, s0: number, len: number, off: number, density: number, depth = 2.6) {
  const t = st.track, rng = st.site.rng, self = t.def.night ? 0.2 : 0.02;
  const n = Math.round(len * density * st.spec.crowd);
  for (let q = 0; q < n; q++) {
    // people come with somebody: four of five gather round the places where others stand
    const g = 1 + Math.floor(q / 4.3) * 1.618, near = q % 5 ? 0.12 : 1, u = rng.next(), v = rng.next(), s = mod(s0 + (near < 1 ? (g * 7.31 % 1) * (1 - 2.2 / len) + (u * 2.2) / len : u) * len, t.length), i = t.idx(s), o = off + (near < 1 ? (g * 3.77 % 1) * 0.86 + v * Math.min(0.14, 1.6 / depth) : v) * depth, x = e.x[i] + e.ox[i] * o + t.tx[i] * (rng.range(-1, 1) * near), z = e.z[i] + e.oz[i] * o + t.tz[i] * (rng.range(-1, 1) * near);
    if (!st.site.free(x, z, 0.5, Occ.Road | Occ.Built)) continue;
    const y = st.site.drawn(x, z), br = rng.range(0.38, 0.58);
    st.person(s, x, y - 0.05, z, rng.range(1.55, 1.85), rng.int(0, 31) / 32, 0, 0.5, rng.next(), br, br, br, self);
  }
}

/** choose places for stands; returns the stretches that need a catch fence */
export type StandPut = (s: number, side: 1 | -1, w: number, rows: number, roof: boolean, gap: number, fill: number) => boolean;
export function placeStands(st: Stage, edges: Record<1 | -1, Edge>, theme: ThemeId, bridges: number[], plan?: (put: StandPut, nearBridge: (s: number, m: number) => boolean) => void) {
  const { track, site, spec } = st, street = track.def.street, L = track.length, main = -track.pit.side as 1 | -1, low = spec.tier === 'low';
  const nearBridge = (s: number, m: number) => bridges.some((b) => Math.abs(mod(s - b + L / 2, L) - L / 2) < m);
  const put = (s: number, side: 1 | -1, w: number, rows: number, roof: boolean, gap: number, fill: number): boolean => {
    const e = edges[side], i = track.idx(s), D = rows * 0.86 + 0.8;
    // furthest barrier point under the block keeps curved walls clear of it
    let o = gap;
    for (let k = -w / 2; k <= w / 2; k += 3) { const j = track.idx(s + k), q = -((e.x[j] - e.x[i]) * e.ox[i] + (e.z[j] - e.z[i]) * e.oz[i]); o = Math.max(o, gap - q); }
    if (o > gap + 6) return false;
    const x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o, cx = x + e.ox[i] * (D / 2 + 1), cz = z + e.oz[i] * (D / 2 + 1), yaw = e.yaw(i);
    if (!site.freeBox(cx, cz, yaw, w / 2 + 0.8, D / 2, Occ.Road | Occ.Built)) return false;
    const [lo, hi] = site.footing(cx, cz, yaw, w / 2, D / 2);
    if (hi - lo > 9) return false;
    const y = Math.max(e.y[i] - 0.15, Math.min(hi, e.y[i] + 1.2));
    site.claimBox(cx, cz, yaw, w / 2 + 1.5, D / 2 + 2.5);
    grandstand(st, x, y, z, yaw, w, rows, theme, roof, fill, s);
    e.set(e.fence, s - w / 2 - 6, s + w / 2 + 6, 1);
    if (!street) e.set(e.kind, s - w / 2 - 6, s + w / 2 + 6, Wall.Concrete);
    return true;
  };
  if (plan) return plan(put, nearBridge);
  // the big one opposite the pits
  const rowsMain = street ? 13 : 17;
  for (let k = -5; k <= 3; k++) { const s = mod(k * 37 + 12, L); if (!nearBridge(s, 24)) put(s, main, 35, k === -1 || k === 0 ? rowsMain + 3 : rowsMain, true, street ? 2.2 : 5, 0.9); }
  // braking zones: outside before the corner, then the exit
  const zones = track.brakeZones.slice().sort((a, b) => b.vIn - b.vOut - (a.vIn - a.vOut)).slice(0, low ? 4 : 7);
  zones.forEach((zz, q) => {
    const c = track.corners[zz.corner], out = -c.dir as 1 | -1, rows = q < 2 ? 14 : 10;
    for (const k of q < 3 ? [-1, 0, 1] : [0, 1]) { const s = mod(c.s0 - 60 - k * 33, L); if (!nearBridge(s, 26)) put(s, out, 31, rows, q < 4 && theme !== 'forest', street ? 2.2 : 4.5, 0.85); }
    const sx = mod(c.s1 + 40, L); if (!nearBridge(sx, 26)) put(sx, out, 31, rows, q < 3, street ? 2.2 : 4.5, 0.8);
    if (q < 3) put(mod((c.s0 + c.s1) / 2, L), out, 26, rows, false, street ? 2.2 : 5.5, 0.85);
  });
}
