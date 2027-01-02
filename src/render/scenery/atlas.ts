import * as THREE from 'three';
import { TEAMS, boardNote, isKorean, wallLine } from '../../data/teams';
import { drawLogo } from '../../data/logos';
import type { ThemeId } from '../../track/circuits';
import type { Rect } from './geo';

type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;
interface Tile { name: string; w: number; h: number; draw: Draw; rect: Rect; x: number; y: number }
export const PAD = 5;
export const LATIN = '"Archivo Variable","Archivo","Helvetica Neue",Arial,sans-serif';
export const KO = '"Pretendard Variable","Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

/** Tightly packed canvas atlas, 2048 design pixels wide, height as needed. */
export class Atlas {
  private tiles: Tile[] = [];
  private map = new Map<string, Tile>();
  texture!: THREE.CanvasTexture;
  height = 0;
  constructor(readonly px: number) {
    this.add('white', 24, 24, (c) => bg(c, 24, 24, '#ffffff'));
  }
  add(name: string, w: number, h: number, draw: Draw) {
    const t: Tile = { name, w, h, draw, rect: { u0: 0, v0: 0, u1: 0, v1: 0 }, x: 0, y: 0 };
    this.tiles.push(t); this.map.set(name, t);
  }
  has(name: string) { return this.map.has(name); }
  get(name: string): Rect { return (this.map.get(name) ?? this.map.get('white')!).rect; }
  names(prefix: string) { return this.tiles.filter((t) => t.name.startsWith(prefix)).map((t) => t.name); }
  /** sub-rectangle, fractions with v up */
  part(name: string, a0: number, b0: number, a1: number, b1: number): Rect {
    const r = this.get(name), du = r.u1 - r.u0, dv = r.v1 - r.v0;
    return { u0: r.u0 + du * a0, v0: r.v0 + dv * b0, u1: r.u0 + du * a1, v1: r.v0 + dv * b1 };
  }
  /** pack, then paint in slices */
  async finish(breathe: () => Promise<void>) {
    const W = 2048, orders: ((a: Tile, b: Tile) => number)[] = [(a, b) => b.h - a.h || b.w - a.w, (a, b) => b.w - a.w || b.h - a.h, (a, b) => b.w * b.h - a.w * a.h, (a, b) => Math.max(b.w, b.h * 3) - Math.max(a.w, a.h * 3) || b.w - a.w];
    // skyline: each tile goes where its lower edge comes to lie highest up, so that small ones fill the steps beside the big ones
    const pack = (order: Tile[]) => {
      const sky: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: W }]; let H = 0;
      for (const t of order) {
        const w = t.w + PAD * 2, h = t.h + PAD * 2; let best = -1, by = Infinity;
        for (let i = 0; i < sky.length && sky[i].x + w <= W; i++) { let y = 0; for (let j = i, r = w; r > 0; r -= sky[j++].w) y = Math.max(y, sky[j].y); if (y < by) { by = y; best = i; } }
        const x = sky[best].x; t.x = x + PAD; t.y = by + PAD; H = Math.max(H, by + h);
        let r = w, j = best; while (r > 0 && sky[j].w <= r) r -= sky[j++].w; if (r > 0) { sky[j].x += r; sky[j].w -= r; }
        sky.splice(best, j - best, { x, y: by + h, w });
        for (let i = sky.length - 1; i > 0; i--) if (sky[i].y === sky[i - 1].y) { sky[i - 1].w += sky[i].w; sky.splice(i, 1); }
      }
      return H;
    };
    // the order that needs the least room wins
    let sorted = this.tiles, H = Infinity; for (const o of orders) { const t = this.tiles.slice().sort(o), h = pack(t); if (h < H) { H = h; sorted = t; } } pack(sorted);
    H = Math.ceil(H / 4) * 4;
    this.height = H;
    const k = this.px / 2048;
    const cv = document.createElement('canvas');
    cv.width = this.px; cv.height = Math.ceil(H * k);
    const c = cv.getContext('2d')!;
    c.fillStyle = '#777'; c.fillRect(0, 0, cv.width, cv.height);
    let t0 = performance.now();
    for (const t of sorted) {
      c.save();
      c.setTransform(k, 0, 0, k, t.x * k, t.y * k);
      c.beginPath(); c.rect(-PAD, -PAD, t.w + PAD * 2, t.h + PAD * 2); c.clip();
      t.draw(c, t.w, t.h);
      c.restore();
      const e = 0.6;
      t.rect.u0 = (t.x + e) / W; t.rect.u1 = (t.x + t.w - e) / W; t.rect.v1 = 1 - (t.y + e) / H; t.rect.v0 = 1 - (t.y + t.h - e) / H;
      if (performance.now() - t0 > 12) { await breathe(); t0 = performance.now(); }
    }
    const w = this.map.get('white')!, cx = (w.x + w.w / 2) / W, cy = 1 - (w.y + w.h / 2) / H;
    w.rect.u0 = w.rect.u1 = cx; w.rect.v0 = w.rect.v1 = cy;
    const tx = (this.texture = new THREE.CanvasTexture(cv));
    tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; tx.generateMipmaps = true; tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.needsUpdate = true;
  }
}

export function bg(c: CanvasRenderingContext2D, w: number, h: number, color: string | CanvasGradient) {
  c.fillStyle = color; c.fillRect(-PAD, -PAD, w + PAD * 2, h + PAD * 2);
}
/** Draws text fitted into a box, optional horizontal stretch and slant. */
export function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, color: string, o: { font?: string; weight?: number; stretch?: number; slant?: number; align?: CanvasTextAlign; track?: number } = {}) {
  c.save();
  c.font = `${o.weight ?? 800} ${size}px ${o.font ?? LATIN}`;
  c.textBaseline = 'alphabetic'; c.textAlign = o.align ?? 'center';
  (c as unknown as { letterSpacing: string }).letterSpacing = `${(o.track ?? 0) * size}px`;
  const st = o.stretch ?? 1, w = c.measureText(s).width * st, k = w > maxW ? maxW / w : 1;
  c.translate(x, y); c.transform(st * k, 0, -(o.slant ?? 0), Math.max(k, 0.82), 0, 0);
  c.fillStyle = color; c.fillText(s, 0, size * 0.355);
  c.restore();
}

// ───────────────────────── sponsors ─────────────────────────

type Mark = 'ring' | 'bars' | 'tri' | 'dot' | 'wave' | 'hex' | 'slash' | 'star' | 'none' | 'leaf' | 'arc';
interface Ad { t: string; sub?: string; bg: string; fg: string; ac: string; st?: number; sl?: number; wt?: number; tr?: number; ko?: boolean; /** how a Korean brand signs abroad */ abroad?: [name: string, sub?: string]; serif?: boolean; mark: Mark }
/** Invented brands only. The first block are series partners, the rest come from the teams. */
const ADS: Ad[] = [
  { t: 'FLASH ONE', sub: 'RACING SERIES', bg: '#0c0d12', fg: '#ffffff', ac: '#ff3b1f', st: 1.2, sl: 0.18, wt: 900, mark: 'slash' },
  { t: 'TAVRO', sub: 'TYRES', bg: '#f7c600', fg: '#111111', ac: '#111111', st: 1.35, wt: 900, mark: 'ring' },
  { t: '달빛라면', sub: '밤에 더 맛있다', bg: '#c5121f', fg: '#fff6df', ac: '#ffd23f', wt: 900, ko: true, abroad: ['DALBIT', 'RAMYUN'], mark: 'dot' },
  { t: 'ORRIN', sub: 'CHRONOGRAPH', bg: '#2b1638', fg: '#f4ecff', ac: '#ff9a6b', wt: 500, tr: 0.22, serif: true, mark: 'arc' },
  { t: 'VIREO', sub: 'CLOUD', bg: '#e9eef2', fg: '#123a63', ac: '#19b5a5', st: 1.15, wt: 700, mark: 'leaf' },
  { t: '바람항공', sub: 'BARAM AIR', bg: '#0f4fa8', fg: '#ffffff', ac: '#7fd4ff', wt: 800, ko: true, abroad: ['BARAM', 'AIR'], mark: 'wave' },
  { t: 'KASTELL', sub: 'LOGISTIK', bg: '#f2f0ea', fg: '#b3161b', ac: '#b3161b', st: 1.25, wt: 900, mark: 'bars' },
  { t: 'SOLUNE', bg: '#1a1330', fg: '#ffdca8', ac: '#ff7a4d', wt: 400, tr: 0.3, mark: 'arc' },
  { t: '한빛전자', sub: 'HANBIT ELECTRONICS', bg: '#ffffff', fg: '#15181d', ac: '#e8112d', wt: 900, ko: true, abroad: ['HANBIT', 'ELECTRONICS'], mark: 'hex' },
  { t: 'PETROVA', sub: 'RACING FUELS', bg: '#e4470f', fg: '#ffffff', ac: '#ffd9a0', st: 1.2, sl: 0.2, wt: 900, mark: 'tri' },
];
const TEAM_ADS: { bg: string; fg: string; ac: string; mark: Mark; st?: number; sl?: number; tr?: number; wt?: number; ko?: boolean; abroad?: [string, string?]; serif?: boolean }[] = [
  { bg: '#ffffff', fg: '#1238e0', ac: '#ff5a1f', mark: 'arc', st: 1.2 }, { bg: '#0d1f4d', fg: '#ffffff', ac: '#7da2ff', mark: 'bars', wt: 600, tr: 0.1 }, { bg: '#ff5a1f', fg: '#ffffff', ac: '#101318', mark: 'ring', st: 1.1 },
  { bg: '#ffc21a', fg: '#15171c', ac: '#ffffff', mark: 'dot', st: 1.15 }, { bg: '#143f5c', fg: '#e8f6ff', ac: '#ffc21a', mark: 'wave', sl: 0.15 }, { bg: '#f4f4f0', fg: '#d6331c', ac: '#15171c', mark: 'slash', st: 1.3, sl: 0.2, wt: 900 },
  { bg: '#f4e9d8', fg: '#8c0d2c', ac: '#d8a24a', mark: 'none', serif: true, tr: 0.18, wt: 500 }, { bg: '#8c0d2c', fg: '#ffffff', ac: '#d8a24a', mark: 'tri', st: 1.35, sl: 0.18, wt: 900 }, { bg: '#23150f', fg: '#e9c98a', ac: '#e9c98a', mark: 'arc', serif: true, tr: 0.14, wt: 600 },
  { bg: '#ff4a2b', fg: '#ffffff', ac: '#00a38d', mark: 'star', ko: true, abroad: ['DANCHEONG'], wt: 900 }, { bg: '#e8fbf7', fg: '#00806f', ac: '#ff4a2b', mark: 'wave', sl: 0.14 }, { bg: '#00a38d', fg: '#ffffff', ac: '#f2f0e8', mark: 'ring', st: 1.3 },
  { bg: '#17131f', fg: '#c3a1ff', ac: '#8f45ff', mark: 'dot', tr: 0.24, wt: 500 }, { bg: '#8f45ff', fg: '#ffffff', ac: '#17131f', mark: 'slash', st: 1.2, sl: 0.2, wt: 900 }, { bg: '#0a0a0f', fg: '#ffffff', ac: '#e6dcff', mark: 'arc', st: 1.3, wt: 300 },
  { bg: '#23324d', fg: '#ff8a4d', ac: '#ffffff', mark: 'tri', st: 1.15 }, { bg: '#d8eefb', fg: '#23324d', ac: '#ff5c12', mark: 'wave', sl: 0.18 }, { bg: '#3b2a1c', fg: '#f6f1e7', ac: '#ff5c12', mark: 'none', serif: true, wt: 700 },
  { bg: '#0b2540', fg: '#37c4f2', ac: '#ffffff', mark: 'leaf', st: 1.2, sl: 0.12 }, { bg: '#37c4f2', fg: '#0b2540', ac: '#ffffff', mark: 'bars', wt: 700, tr: 0.1 }, { bg: '#ffffff', fg: '#0b2540', ac: '#37c4f2', mark: 'hex', st: 1.1, wt: 900 },
  { bg: '#ffd9e6', fg: '#d3155b', ac: '#141a3a', mark: 'none', serif: true, tr: 0.12, wt: 600 }, { bg: '#141a3a', fg: '#ff7aac', ac: '#ff7aac', mark: 'leaf', serif: true, wt: 600 }, { bg: '#ff2f7d', fg: '#ffffff', ac: '#141a3a', mark: 'ring', wt: 300, tr: 0.2 },
  { bg: '#1c2126', fg: '#ffffff', ac: '#b9f227', mark: 'hex', st: 1.35, wt: 900 }, { bg: '#b9f227', fg: '#1c2126', ac: '#1c2126', mark: 'slash', sl: 0.12, wt: 800 }, { bg: '#dfe4e8', fg: '#1c2126', ac: '#e8a200', mark: 'tri', st: 1.1, wt: 900 },
  { bg: '#f0b23c', fg: '#0d3d22', ac: '#0d6638', mark: 'arc', st: 1.2 }, { bg: '#0d6638', fg: '#f7f3e8', ac: '#f0b23c', mark: 'star', wt: 700, tr: 0.08 }, { bg: '#7a2f14', fg: '#ffe2b0', ac: '#f0b23c', mark: 'bars', st: 1.15, wt: 800 },
];
TEAMS.forEach((t, i) => t.sponsors.forEach((s, k) => ADS.push({ t: s, ...TEAM_ADS[(i * 3 + k) % TEAM_ADS.length] })));
/** the advertisements as they hang on a circuit: Hangul in Korea, everywhere else the same brands in Latin letters */
const adsFor = (korean: boolean): Ad[] => (korean ? ADS : ADS.map((a) => (a.ko ? { ...a, ko: false, t: a.abroad![0], sub: a.abroad![1], st: 1.2 } : a)));
export const AD_COUNT = ADS.length;
export const HERO_COUNT = 5;

function mark(c: CanvasRenderingContext2D, m: Mark, x: number, y: number, r: number, col: string) {
  c.save(); c.translate(x, y); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = r * 0.36; c.beginPath();
  switch (m) {
    case 'ring': c.arc(0, 0, r * 0.75, 0, 7); c.stroke(); break;
    case 'dot': c.arc(0, 0, r * 0.85, 0, 7); c.fill(); break;
    case 'arc': c.arc(0, r * 0.35, r * 0.9, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(0, r * 0.35, r * 0.3, 0, 7); c.fill(); break;
    case 'bars': for (let i = 0; i < 3; i++) c.fillRect(-r + i * r * 0.72, r * 0.9 - r * (0.8 + i * 0.5), r * 0.5, r * (0.8 + i * 0.5)); break;
    case 'tri': c.moveTo(-r, r * 0.8); c.lineTo(0, -r); c.lineTo(r, r * 0.8); c.lineTo(0, r * 0.25); c.fill(); break;
    case 'wave': for (let k = 0; k < 2; k++) { c.beginPath(); for (let i = 0; i <= 12; i++) { const u = -r + (i / 6) * r; c.lineTo(u, Math.sin((i / 12) * 6.28) * r * 0.35 + (k - 0.5) * r * 0.9); } c.stroke(); } break;
    case 'hex': for (let i = 0; i < 6; i++) c.lineTo(Math.cos(i * 1.047 + 0.52) * r, Math.sin(i * 1.047 + 0.52) * r); c.closePath(); c.fill(); break;
    case 'slash': for (let i = 0; i < 2; i++) { const o = i * r * 0.8 - r * 0.6; c.moveTo(o, r); c.lineTo(o + r * 0.5, r); c.lineTo(o + r * 1.1, -r); c.lineTo(o + r * 0.6, -r); } c.fill(); break;
    case 'star': for (let i = 0; i < 16; i++) { const q = i % 2 ? r * 0.45 : r; c.lineTo(Math.cos(i * 0.3927) * q, Math.sin(i * 0.3927) * q); } c.closePath(); c.fill(); break;
    case 'leaf': c.moveTo(-r, r * 0.8); c.quadraticCurveTo(-r, -r, r, -r * 0.8); c.quadraticCurveTo(r, r, -r, r * 0.8); c.fill(); break;
  }
  c.restore();
}
function paintAd(c: CanvasRenderingContext2D, w: number, h: number, ad: Ad) {
  bg(c, w, h, ad.bg);
  // a quiet diagonal panel gives flat colours some print character
  c.save(); c.globalAlpha = 0.09; c.fillStyle = ad.fg; c.beginPath(); c.moveTo(w * 0.7, -PAD); c.lineTo(w + PAD, -PAD); c.lineTo(w + PAD, h + PAD); c.lineTo(w * 0.7 - h * 0.7, h + PAD); c.fill(); c.restore();
  const font = ad.ko ? KO : ad.serif ? 'Georgia,"Times New Roman",serif' : LATIN;
  const hasMark = ad.mark !== 'none', r = h * 0.27, size = h * (ad.sub ? 0.62 : 0.74);
  c.font = `${ad.wt ?? 800} ${size}px ${font}`;
  const st = ad.st ?? 1, tw = Math.min(c.measureText(ad.t).width * st * (1 + (ad.tr ?? 0)), w * (hasMark ? 0.62 : 0.8));
  let sw = 0;
  const subSize = h * 0.23;
  if (ad.sub) { c.font = `600 ${subSize}px ${/[가-힣]/.test(ad.sub) ? KO : LATIN}`; sw = c.measureText(ad.sub).width * 1.1; }
  const inline = ad.sub && tw + sw + h * 1.6 < w * 0.94;
  const total = (hasMark ? r * 2 + h * 0.24 : 0) + tw + (inline ? sw + h * 0.3 : 0);
  let x = (w - total) / 2;
  if (hasMark) { mark(c, ad.mark, x + r, h * 0.5, r, ad.ac); x += r * 2 + h * 0.24; }
  text(c, ad.t, x + tw / 2, h * (ad.sub && !inline ? 0.42 : 0.5), tw + 2, size, ad.fg, { font, weight: ad.wt, stretch: st, slant: ad.sl, track: ad.tr });
  if (ad.sub) {
    const f = /[가-힣]/.test(ad.sub) ? KO : LATIN;
    if (inline) text(c, ad.sub, x + tw + h * 0.3 + sw / 2, h * 0.64, sw, subSize, ad.ac, { font: f, weight: 600 });
    else text(c, ad.sub, x + tw / 2, h * 0.86, tw, subSize, ad.ac, { font: f, weight: 600 });
  }
}

// ───────────────────────── shared tiles ─────────────────────────

export function addCommonTiles(a: Atlas, corners: { number: number; name: string }[], circuit: { name: string; nameKo: string; korean?: boolean }, pitLimit: number) {
  const korean = !!circuit.korean, ads = adsFor(korean);
  ads.forEach((ad, i) => a.add(`ad${i}`, 512, 64, (c, w, h) => paintAd(c, w, h, ad)));
  for (let i = 0; i < HERO_COUNT; i++) {
    const ad = ads[[0, 2, 5, 9, 8][i]];
    a.add(`hero${i}`, 1024, 128, (c, w, h) => paintAd(c, w, h, ad));
  }
  a.add('title', 1024, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#0a0b10'); g.addColorStop(0.6, '#15171f'); g.addColorStop(1, '#0a0b10'); bg(c, w, h, g);
    c.fillStyle = '#ff3b1f'; c.beginPath(); c.moveTo(-PAD, -PAD); c.lineTo(54, -PAD); c.lineTo(20, h + PAD); c.lineTo(-PAD, h + PAD); c.fill();
    c.beginPath(); c.moveTo(w + PAD, -PAD); c.lineTo(w - 20, -PAD); c.lineTo(w - 54, h + PAD); c.lineTo(w + PAD, h + PAD); c.fill();
    text(c, circuit.name, w * 0.36, h * 0.5, w * 0.5, 84, '#ffffff', { stretch: 1.12, slant: 0.16, weight: 900 });
    if (korean) text(c, circuit.nameKo + ' 그랑프리', w * 0.79, h * 0.5, w * 0.3, 52, '#ffb39f', { font: KO, weight: 800 }); else text(c, 'GRAND PRIX', w * 0.79, h * 0.5, w * 0.3, 48, '#ffb39f', { stretch: 1.1, slant: 0.16, weight: 800 });
  });
  for (const n of [200, 150, 100, 50]) a.add(`brake${n}`, 192, 128, (c, w, h) => {
    bg(c, w, h, '#f7f7f2');
    c.fillStyle = '#101216'; c.fillRect(-PAD, h - 20, w + PAD * 2, 30);
    const bars = n / 50;
    for (let i = 0; i < bars; i++) { c.fillStyle = '#e11d1d'; c.fillRect(w / 2 - bars * 20 + i * 40 + 5, h - 16, 30, 12); }
    text(c, String(n), w / 2, 54, w * 0.92, 104, '#101216', { weight: 900, stretch: 1.02 });
  });
  for (let n = 0; n < 10; n++) a.add(`n${n}`, 40, 60, (c, w, h) => { bg(c, w, h, '#f5f5f0'); text(c, String(n), w / 2, h / 2 + 2, w * 0.94, 58, '#14161a', { weight: 900 }); });
  for (const k of corners) a.add(`corner${k.number}`, 256, 64, (c, w, h) => {
    bg(c, w, h, '#10131a'); c.fillStyle = '#ff3b1f'; c.fillRect(-PAD, -PAD, 62 + PAD, h + PAD * 2);
    text(c, String(k.number), 31, h / 2, 54, 46, '#ffffff', { weight: 900 });
    // the corners have Korean names in this game; abroad the board shows whose corner it is
    if (korean) text(c, k.name.replace(/\(.*\)/, ''), 62 + (w - 62) / 2, h / 2, w - 78, 38, '#ffffff', { font: KO, weight: 800 }); else text(c, circuit.name, 62 + (w - 62) / 2, h / 2, w - 82, 34, '#ffffff', { weight: 900, stretch: 1.1 });
  });
  TEAMS.forEach((t) => {
    a.add(`team-${t.id}`, 512, 64, (c, w, h) => {
      bg(c, w, h, t.primary);
      c.fillStyle = t.accent; c.fillRect(-PAD, h - 6, w + PAD * 2, 6 + PAD);
      const dark = t.id === 'noctis' || t.id === 'valdren' || t.id === 'aurelio' || t.id === 'zuri' || t.id === 'mirae';
      const fg = dark ? '#ffffff' : t.id === 'graphen' ? '#14181c' : t.secondary;
      drawLogo(c, t.id, 14, 7, 46, { primary: fg, secondary: t.secondary, accent: t.accent }, fg);
      text(c, t.name, 74, h * 0.47, 250, 44, fg, { weight: 900, stretch: 1.15, align: 'left' });
      text(c, boardNote(t), w - 16, h * 0.47, 140, isKorean(t) ? 28 : 22, fg, { font: isKorean(t) ? KO : LATIN, weight: 700, align: 'right' });
    });
    a.add(`bay-${t.id}`, 192, 128, (c, w, h) => { // back wall of the garage
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f4f6f8'); g.addColorStop(1, '#c4cad2'); bg(c, w, h, g);
      c.fillStyle = t.primary; c.fillRect(-PAD, -PAD, w + 2 * PAD, 26 + PAD); c.fillRect(w * 0.33, 0, w * 0.34, h + PAD);
      drawLogo(c, t.id, w / 2 - 25, 34, 50, { primary: t.id === 'noctis' ? t.ui : '#ffffff', secondary: t.secondary, accent: t.accent });
      text(c, wallLine(t), w / 2, 13, w * 0.86, 15, t.id === 'solveig' || t.id === 'graphen' || t.id === 'tidewater' ? '#111' : '#fff', { font: isKorean(t) ? KO : LATIN, weight: 700 });
      // monitors and tool cabinets
      for (const x of [6, 134]) {
        c.fillStyle = '#0b1118'; c.fillRect(x, 34, 52, 26);
        for (let i = 0; i < 5; i++) { c.fillStyle = ['#35d07f', '#ffb020', '#4aa8ff', '#ff5a4a', '#e6eef7'][i]; c.fillRect(x + 4, 38 + i * 4, 12 + ((i * 17 + x) % 30), 2); }
        c.fillStyle = t.secondary; c.fillRect(x, 74, 52, 54 + PAD); c.fillStyle = 'rgba(0,0,0,.45)';
        for (let i = 0; i < 4; i++) c.fillRect(x + 3, 84 + i * 11, 46, 2);
      }
    });
  });
  // tyres: 4 stacked, read as a stack from any side
  a.add('tyres', 64, 128, (c, w, h) => {
    bg(c, w, h, '#0d0e10');
    for (let i = 0; i < 4; i++) {
      const y = i * 32, g = c.createLinearGradient(0, y, 0, y + 32);
      g.addColorStop(0, '#08090a'); g.addColorStop(0.2, '#3a3d42'); g.addColorStop(0.5, '#25272b'); g.addColorStop(0.85, '#191b1e'); g.addColorStop(1, '#050506');
      c.fillStyle = g; c.fillRect(-PAD, y, w + PAD * 2, 32);
      c.fillStyle = 'rgba(0,0,0,.5)'; for (let x = 0; x < w; x += 8) c.fillRect(x, y + 8, 2, 16);
    }
  });
  a.add('chequer', 128, 64, (c, w, h) => { bg(c, w, h, '#f5f5f5'); c.fillStyle = '#0c0c0e'; for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) c.fillRect(x * 16, y * 16, 16, 16); });
  a.add('hazard', 128, 32, (c, w, h) => { bg(c, w, h, '#ffcf1a'); c.fillStyle = '#15161a'; for (let x = -32; x < w + 32; x += 32) { c.beginPath(); c.moveTo(x, h + PAD); c.lineTo(x + 16, h + PAD); c.lineTo(x + 16 + h + PAD, -PAD); c.lineTo(x + h + PAD, -PAD); c.fill(); } });
  a.add('live', 512, 256, (c, w, h) => { // big-screen race graphic
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#203a5c'); g.addColorStop(0.55, '#4a5d70'); g.addColorStop(0.56, '#2b2e33'); g.addColorStop(1, '#3c4046'); bg(c, w, h, g);
    c.fillStyle = '#e8e8e8'; c.beginPath(); c.moveTo(250, 142); c.lineTo(262, 142); c.lineTo(120, h + 5); c.lineTo(60, h + 5); c.fill();
    const car = (x: number, y: number, s: number, t: (typeof TEAMS)[number]) => { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = '#0a0a0c'; c.fillRect(-46, -10, 20, 26); c.fillRect(26, -10, 20, 26); c.fillStyle = t.primary; c.beginPath(); c.moveTo(-14, -26); c.lineTo(14, -26); c.lineTo(22, 12); c.lineTo(-22, 12); c.fill(); c.fillStyle = t.accent; c.fillRect(-50, 12, 100, 7); c.fillStyle = t.secondary; c.fillRect(-30, -34, 60, 6); c.restore(); };
    car(300, 160, 0.7, TEAMS[2]); car(210, 196, 1.15, TEAMS[3]); car(380, 206, 1.3, TEAMS[0]);
    c.fillStyle = 'rgba(8,10,16,.82)'; c.fillRect(14, 14, 118, 168); c.fillStyle = '#ff3b1f'; c.fillRect(14, 14, 118, 20);
    text(c, 'LAP 12/30', 73, 24, 100, 14, '#fff', { weight: 900 });
    TEAMS.slice(0, 8).forEach((t, i) => { c.fillStyle = t.ui; c.fillRect(20, 41 + i * 17, 4, 12); text(c, `${i + 1}  ${t.drivers[i % 2].code}`, 30, 47 + i * 17, 60, 13, '#fff', { weight: 800, align: 'left' }); text(c, i ? `+${(i * 1.37).toFixed(1)}` : 'LEAD', 126, 47 + i * 17, 40, 11, '#b9c2cc', { weight: 600, align: 'right' }); });
    c.fillStyle = '#ff3b1f'; c.fillRect(w - 74, 14, 60, 22); text(c, 'LIVE', w - 44, 25, 50, 16, '#fff', { weight: 900 });
  });
  a.add('glass', 128, 64, (c, w, h) => { // office / hospitality glazing
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9fc3d6'); g.addColorStop(0.5, '#4a6c80'); g.addColorStop(1, '#233541'); bg(c, w, h, g);
    c.fillStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.moveTo(20, -5); c.lineTo(52, -5); c.lineTo(20, h + 5); c.lineTo(-12, h + 5); c.fill();
    c.fillStyle = '#e4e8ea'; for (const x of [0, 32, 64, 96, 126]) c.fillRect(x - 1, -PAD, 3, h + 2 * PAD); c.fillRect(-PAD, h * 0.7, w + 10, 2);
  });
  const limit = (name: string, end: boolean) => a.add(name, 96, 96, (c, w, h) => {
    bg(c, w, h, '#ffffff'); c.lineWidth = 11; c.strokeStyle = end ? '#8a8f95' : '#d8121a'; c.beginPath(); c.arc(w / 2, h / 2, 38, 0, 7); c.stroke();
    text(c, String(pitLimit), w / 2, h / 2, 62, 46, end ? '#8a8f95' : '#111318', { weight: 900 });
    if (end) { c.strokeStyle = '#111318'; c.lineWidth = 6; c.beginPath(); c.moveTo(22, 74); c.lineTo(74, 22); c.stroke(); }
  });
  limit('limitStart', false); limit('limitEnd', true);
  a.add('pitEntry', 192, 64, (c, w, h) => {
    bg(c, w, h, '#124893');
    text(c, 'PIT →', w / 2, h / 2, 172, 48, '#ffffff', { weight: 900 });
  });
  a.add('crate', 64, 64, (c, w, h) => { bg(c, w, h, '#2b3038'); c.strokeStyle = '#8b939e'; c.lineWidth = 5; c.strokeRect(3, 3, w - 6, h - 6); c.fillStyle = '#8b939e'; c.fillRect(24, 28, 16, 8); });
}

// ───────────────────────── theme tiles ─────────────────────────

/** Hangul shop signs of Hanbit: name, background, text, accent */
export const SHOPS: [string, string, string, string][] = [
  ['달밤치킨', '#ffcf24', '#b3120e', '#b3120e'], ['노래방', '#241012', '#ff8f78', '#ffd27a'], ['한빛약국', '#0a7a3d', '#ffffff', '#c9ffd9'], ['심야식당', '#1a0f08', '#ffb347', '#ff6a3d'],
  ['만화방', '#0f2d73', '#fff27a', '#ff6a8a'], ['24시 편의점', '#f1f4f0', '#0b57a0', '#0a8a4a'], ['달토끼다방', '#30201a', '#ffe9c9', '#ffe9c9'], ['은하수 PC방', '#0a0d1c', '#8fe6f7', '#ffb45e'],
  ['할매국밥', '#8f1512', '#fff3d6', '#ffd23f'], ['네온오락실', '#0b0f1a', '#7fe4ff', '#ff6a5a'], ['새벽분식', '#eaa53c', '#2a1206', '#8f1512'], ['고래횟집', '#063a55', '#c9f4ff', '#ff7a5a'],
  ['한빛사진관', '#f4f0e6', '#23211e', '#c23a2a'], ['골목포차', '#a23410', '#fff0d2', '#ffd58a'], ['구름안경', '#e8f7ff', '#0f4fa8', '#0f4fa8'], ['남문서점', '#1d3b2a', '#ffe9b0', '#ffe9b0'],
  ['미래전자상가', '#ffffff', '#d3121f', '#1a4fd0'], ['정든세탁', '#e6eeee', '#14658f', '#14658f'], ['소리악기', '#241a12', '#ffd27a', '#ff8a4a'], ['청춘고기집', '#14100e', '#ff5a3a', '#ffd23f'],
  ['라라노래타운', '#f6e7cc', '#b0183a', '#b0183a'], ['한강떡집', '#fff3d6', '#7a1f3a', '#2a7a4a'], ['야시장', '#c5121f', '#ffe36a', '#ffffff'], ['우주당구장', '#073d2a', '#b6ff6a', '#ffffff'],
];
export const VSHOPS: [string, string, string][] = [
  ['치킨', '#ffcf24', '#b3120e'], ['노래방', '#f8e6c6', '#b0183a'], ['24시', '#ecf0ef', '#0b57a0'], ['만화방', '#fff27a', '#0f2d73'], ['약국', '#e8f3e8', '#0a7a3d'], ['PC방', '#0a0a24', '#6ff0ff'], ['심야식당', '#1a0f08', '#ffb347'], ['오락실', '#10131f', '#62dcf5'],
  ['찜질방', '#c04a10', '#ffeccb'], ['당구장', '#0a5a3a', '#d8ff9a'], ['분식', '#ffffff', '#e8330c'], ['횟집', '#053a5c', '#aef0ff'], ['호프', '#f2a516', '#2a1505'], ['학원', '#f4f7fa', '#1a4fd0'], ['사우나', '#b3202c', '#ffeedd'], ['여관', '#1c1c22', '#ff5a4a'],
];

/** tubes behind acrylic: bright in the middle, tired toward the edges, a streak of dirt below the screws */
function lightbox(c: CanvasRenderingContext2D, w: number, h: number, b: string) {
  bg(c, w, h, b); const long = Math.max(w, h), g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, long * 0.62); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,10,0,.42)'); c.fillStyle = g; c.fillRect(-PAD, -PAD, w + 2 * PAD, h + 2 * PAD);
  for (let k = 0; k < 5; k++) { const x = (k + 0.5) * (w / 5), q = c.createLinearGradient(0, 0, 0, h * 0.8); q.addColorStop(0, 'rgba(30,18,6,.32)'); q.addColorStop(1, 'rgba(30,18,6,0)'); c.fillStyle = q; c.fillRect(x, 0, 1.5 + (k % 3), h * 0.8); }
}

export function addThemeTiles(a: Atlas, theme: ThemeId) {
  if (theme === 'paulista') {
    // One tile per facade, downsampled with the sign atlas. No window meshes in the skyline.
    for (let k = 0; k < 3; k++) a.add('bloco' + k, 96, 256, (c, w, h) => {
      bg(c, w, h, ['#e4ded1', '#b9c6c9', '#f5ece1'][k]);
      const dy = k === 2 ? 16 : 12;
      for (let y = 4; y < h; y += dy) {
        c.fillStyle = k === 1 ? '#385263' : '#aaa49c'; c.fillRect(0, y, w, k === 1 ? 9 : 2);
        for (let x = 4; x < w; x += 12) {
          const shade = (x * 19 + y * 37 + x * y) % 11;
          c.fillStyle = shade < 2 ? '#9da8aa' : shade < 7 ? '#445967' : '#28343c';
          c.fillRect(x, y + 1, k === 2 ? 7 : 10, dy * 0.54);
          c.fillStyle = '#ffffff55'; c.fillRect(x, y + 1, 2, dy * 0.5);
        }
        if (k === 0) { c.fillStyle = '#ebe9e1'; c.fillRect(1, y + 6, 35, 3); c.fillRect(60, y + 6, 35, 3); }
      }
      c.fillStyle = ['#c6997c', '#8b989b', '#dad2c8'][k]; c.fillRect(43, 0, 10, h);
    });
    a.add('sobrado', 128, 96, (c, w, h) => {
      bg(c, w, h, '#f7efe0');
      for (const y of [9, 46]) for (const x of [9, 51, 92]) {
        c.fillStyle = '#50483f'; c.fillRect(x, y, 26, 18);
        c.fillStyle = '#869ba4'; c.fillRect(x + 1, y + 2, 11, 14);
        c.fillStyle = '#ffffff'; c.fillRect(x - 1, y + 18, 28, 2);
      }
    });
  } else if (theme === 'city') {
    SHOPS.forEach(([t, b, f, ac], i) => a.add(`shop${i}`, 256, 64, (c, w, h) => {
      lightbox(c, w, h, b);
      const round = i % 3;
      if (round === 0) { c.strokeStyle = ac; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12); }
      if (round === 1) { c.fillStyle = ac; c.fillRect(-PAD, h - 9, w + 10, 5); }
      if (round === 2) { c.fillStyle = ac; c.beginPath(); c.arc(30, h / 2, 15, 0, 7); c.fill(); }
      text(c, t, round === 2 ? w / 2 + 20 : w / 2, h / 2, w - (round === 2 ? 76 : 34), 44, f, { font: KO, weight: 900 });
    }));
    VSHOPS.forEach(([t, b, f], i) => a.add(`vshop${i}`, 56, 200, (c, w, h) => {
      lightbox(c, w, h, b); c.strokeStyle = f; c.globalAlpha = 0.7; c.lineWidth = 3; c.strokeRect(5, 5, w - 10, h - 10); c.globalAlpha = 1;
      const ch = [...t], s = Math.min(44, (h - 24) / ch.length);
      ch.forEach((k, q) => text(c, k, w / 2, 12 + ((h - 24) / ch.length) * (q + 0.5), w - 14, s, f, { font: KO, weight: 900 }));
    }));
    // lit shop fronts
    for (let i = 0; i < 6; i++) a.add(`front${i}`, 256, 128, (c, w, h) => {
      const warm = ['#ffdf9e', '#fff1cf', '#cfeeff', '#ffc27a', '#ffe9c0', '#d8ffe9'][i];
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, warm); g.addColorStop(0.75, '#8a5a30'); g.addColorStop(1, '#23160e'); bg(c, w, h, g);
      // interior: shelves, lamps, silhouettes
      let s = i * 97 + 13; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let k = 0; k < 26; k++) { c.fillStyle = ['#7a2f1a', '#2d5a7a', '#c9962a', '#3a6b3a', '#b33a3a', '#efe6d2'][Math.floor(rnd() * 6)]; c.globalAlpha = 0.55; c.fillRect(rnd() * w, 34 + Math.floor(rnd() * 4) * 17, 6 + rnd() * 14, 13); }
      c.globalAlpha = 1; c.fillStyle = 'rgba(30,16,10,.75)';
      for (let k = 0; k < 4; k++) { const x = 20 + rnd() * (w - 40); c.beginPath(); c.arc(x, 66, 7, 0, 7); c.fill(); c.fillRect(x - 9, 72, 18, 50); }
      c.fillStyle = '#fff'; for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(26 + k * 51, 16, 6, 0, 7); c.fill(); }
      c.fillStyle = '#17181c'; for (const x of [0, 62, 126, 190, w - 3]) c.fillRect(x - 2, -PAD, 6, h + 10); c.fillRect(-PAD, -PAD, w + 10, 8); c.fillRect(-PAD, h - 14, w + 10, 20);
    });
    a.add('shutter', 128, 64, (c, w, h) => { bg(c, w, h, '#6d747c'); for (let y = 0; y < h; y += 5) { c.fillStyle = y % 10 ? '#575d64' : '#828a92'; c.fillRect(-PAD, y, w + 10, 2.4); } });
  } else {
    // windows with shutters for villas / chalets / desert houses
    const win = (name: string, wall: string, frame: string, sh: string | null, lit: string) => a.add(name, 96, 96, (c, w, h) => {
      bg(c, w, h, wall);
      const x = sh ? 28 : 18, ww = w - 2 * x;
      c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x - 4, 12, ww + 10, 76);
      c.fillStyle = frame; c.fillRect(x - 3, 10, ww + 6, 76);
      const g = c.createLinearGradient(0, 14, 0, 82); g.addColorStop(0, lit); g.addColorStop(1, '#1d2a33'); c.fillStyle = g; c.fillRect(x + 2, 14, ww - 4, 68);
      c.fillStyle = frame; c.fillRect(w / 2 - 1.5, 14, 3, 68); c.fillRect(x, 36, ww, 3);
      if (sh) for (const q of [4, w - 26]) { c.fillStyle = sh; c.fillRect(q, 10, 22, 76); c.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 14; y < 82; y += 5) c.fillRect(q + 3, y, 16, 2); }
      c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(x - 5, 86, ww + 10, 4);
    });
    const door = (name: string, wall: string, col: string) => a.add(name, 64, 96, (c, w, h) => {
      bg(c, w, h, wall); c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.arc(w / 2, 30, 22, Math.PI, 0); c.fill(); c.fillRect(10, 30, 44, 70);
      c.fillStyle = col; c.beginPath(); c.arc(w / 2, 31, 18, Math.PI, 0); c.fill(); c.fillRect(14, 31, 36, 70);
      c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(31, 14, 2, 90); for (let y = 40; y < 92; y += 14) c.fillRect(18, y, 28, 1.5);
    });
    if (theme === 'river') {
      // paper windows in a timber lattice, plank doors, paving and quay stone
      const lattice = (name: string, w: number, h: number, bars: number, lit: string) => a.add(name, w, h, (c) => {
        bg(c, w, h, '#6b4830'); const x = 7, y = 7, W = w - 14, H = h - 14, g = c.createLinearGradient(0, y, 0, y + H); g.addColorStop(0, lit); g.addColorStop(1, '#c9bda2'); c.fillStyle = g; c.fillRect(x, y, W, H);
        c.fillStyle = '#7d5638'; for (let k = 1; k < bars; k++) c.fillRect(x + (W * k) / bars - 1, y, 2, H); for (const f of [0.14, 0.2, 0.47, 0.53, 0.8, 0.86]) c.fillRect(x, y + H * f, W, 2); c.fillStyle = '#5a3b26'; c.fillRect(w / 2 - 2.5, 0, 5, h);
      });
      lattice('winA', 96, 96, 9, '#f7edd4'); lattice('winB', 96, 96, 6, '#efe2c4'); lattice('winC', 128, 64, 12, '#f3e7ca');
      a.add('doorA', 64, 96, (c, w, h) => { bg(c, w, h, '#6a4428'); for (let x = 4; x < w; x += 9) { c.fillStyle = x % 2 ? '#7a5234' : '#5c3a22'; c.fillRect(x, 4, 8, h); } c.fillStyle = '#c9a24a'; c.beginPath(); c.arc(w / 2 - 6, 52, 3, 0, 7); c.arc(w / 2 + 6, 52, 3, 0, 7); c.fill(); c.fillStyle = '#2e1c10'; c.fillRect(w / 2 - 1, 4, 2, h); });
      const stone = (name: string, base: string, cw: number, rh: number, lo: number, k: [number, number, number]) => a.add(name, 128, 128, (c, w, h) => { bg(c, w, h, base); let s = 71; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let y = 0; y * rh < h; y++) for (let x = -1; x * cw < w; x++) { const v = lo + r() * 46; c.fillStyle = `rgb(${v * k[0]},${v * k[1]},${v * k[2]})`; c.fillRect(x * cw + (y % 2) * cw * 0.5 + 1.5, y * rh + 1.5, cw - 2.5, rh - 2.5); } });
      a.add('tiles', 128, 64, (c, w, h) => { for (let x = 0; x < w; x += 8) { const g = c.createLinearGradient(x, 0, x + 8, 0); g.addColorStop(0, '#8e8e8e'); g.addColorStop(0.45, '#ffffff'); g.addColorStop(1, '#7c7c7c'); c.fillStyle = g; c.fillRect(x, -PAD, 8, h + 2 * PAD); } c.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < h; y += 8) c.fillRect(-PAD, y, w + 2 * PAD, 1.6); });
      stone('stone', '#8b867a', 26, 16, 165, [1, 0.97, 0.9]); stone('pave', '#a59e8f', 32, 32, 186, [1, 0.96, 0.88]);
    } else if (theme === 'coast') {
      win('winA', '#ffffff', '#f7f3ea', '#2f7f93', '#7fa9bd'); win('winB', '#ffffff', '#efe4d2', '#5e7a4b', '#8fb0bb'); win('winC', '#ffffff', '#fbf7ef', null, '#86a8b8');
      door('doorA', '#ffffff', '#2f6f86'); door('doorB', '#ffffff', '#8a4b2a');
      // whole house fronts for the towns across the water: three bays by four floors, tinted by the plaster colour
      const front = (name: string, sh: string, ground: 'door' | 'arch', seed: number) => a.add(name, 192, 256, (c, w, h) => {
        bg(c, w, h, '#ffffff'); let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        const damp = c.createLinearGradient(0, h - 60, 0, h); damp.addColorStop(0, 'rgba(120,96,70,0)'); damp.addColorStop(1, 'rgba(120,96,70,.34)'); c.fillStyle = damp; c.fillRect(-PAD, h - 60, w + 10, 70);
        for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) {
          const x = 32 + k * 64, y = f * 64;
          if (f === 3 && (ground === 'arch' || k === 1)) { c.fillStyle = 'rgba(70,48,32,.92)'; const R = ground === 'arch' ? 23 : 15; c.beginPath(); c.arc(x, y + 34, R, Math.PI, 0); c.fill(); c.fillRect(x - R, y + 33, R * 2, 40); if (ground === 'door') { c.fillStyle = sh; c.fillRect(x - 11, y + 34, 22, 40); } continue; }
          c.fillStyle = 'rgba(255,255,255,.95)'; c.fillRect(x - 13, y + 11, 26, 40); c.fillStyle = r() < 0.16 ? '#f0cf8c' : '#3a4f5c'; c.fillRect(x - 9, y + 14, 18, 34); c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(x - 1, y + 14, 2, 34);
          const shut = r() < 0.2; c.fillStyle = sh; if (shut) c.fillRect(x - 11, y + 12, 22, 38); else { c.fillRect(x - 23, y + 12, 10, 38); c.fillRect(x + 13, y + 12, 10, 38); }
          c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(x - 15, y + 51, 32, 3);
          if (f && r() < 0.34) { c.fillStyle = 'rgba(40,44,48,.75)'; c.fillRect(x - 24, y + 50, 48, 4); for (let b = -22; b <= 22; b += 6) c.fillRect(x + b, y + 36, 1.6, 16); c.fillRect(x - 24, y + 35, 48, 2); if (r() < 0.6) { c.fillStyle = ['#c8365a', '#5e8a3c', '#d9662e'][Math.floor(r() * 3)]; for (let b = -20; b <= 18; b += 8) { c.beginPath(); c.arc(x + b + 2, y + 48, 5, 0, 7); c.fill(); } } }
        }
        c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(-PAD, 0, w + 10, 5);
      });
      front('frontA', '#3f7a5c', 'door', 11); front('frontB', '#2f6f8c', 'arch', 23); front('frontC', '#7a4a34', 'door', 57);
      a.add('majolica', 128, 64, (c, w, h) => { bg(c, w, h, '#2f8f8a'); const q = ['#e3b23c', '#2f8f8a', '#3aa07a', '#1f6f86', '#e9dfc4']; for (let y = 0; y < 8; y++) for (let x = -1; x < 17; x++) { c.fillStyle = q[(x + y * 2 + 40) % 5]; c.beginPath(); c.arc(x * 8 + (y % 2) * 4 + 4, y * 8 + 3, 4.6, 0, 7); c.fill(); } });
      a.add('tiles', 128, 64, (c, w, h) => { for (let x = 0; x < w; x += 8) { const g = c.createLinearGradient(x, 0, x + 8, 0); g.addColorStop(0, '#a4a4a4'); g.addColorStop(0.45, '#ffffff'); g.addColorStop(1, '#8c8c8c'); c.fillStyle = g; c.fillRect(x, -PAD, 8, h + 2 * PAD); } });
      a.add('pave', 128, 128, (c, w, h) => { bg(c, w, h, '#cbbfa8'); let s = 71; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const v = 206 + r() * 34; c.fillStyle = `rgb(${v},${v * 0.95},${v * 0.85})`; c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14); } });
      a.add('ship', 256, 64, (c, w, h) => { bg(c, w, h, '#ffffff'); c.fillStyle = '#1d3a4c'; for (const y of [8, 26, 44]) for (let x = 6; x < w - 8; x += 15) c.fillRect(x, y, 10, 9); });
      a.add('awning', 128, 32, (c, w, h) => { bg(c, w, h, '#fbf6ea'); c.fillStyle = '#d4552f'; for (let x = 0; x < w; x += 32) c.fillRect(x, -PAD, 16, h + 10); });
    } else if (theme === 'airfield') { // sash windows in brick and render, painted doors
      win('winA', '#ffffff', '#f7f7f3', null, '#8599a6'); win('winB', '#ffffff', '#f1efe8', null, '#93a5ae'); win('winC', '#ffffff', '#4a5158', null, '#a3b3bb');
      door('doorA', '#ffffff', '#1f3f6e'); door('doorB', '#ffffff', '#31543f');
      a.add('awning', 128, 32, (c, w, h) => { bg(c, w, h, '#f3f4f4'); c.fillStyle = '#1f4fa3'; for (let x = 0; x < w; x += 32) c.fillRect(x, -PAD, 16, h + 10); });
    } else if (theme === 'satoyama') { // sliding windows in bronze and silver frames, plain front doors
      win('winA', '#ffffff', '#d5d9da', null, '#9fb0b8'); win('winB', '#ffffff', '#5b5148', null, '#8d9ca3'); win('winC', '#ffffff', '#3a4146', null, '#a9b8be');
      door('doorA', '#ffffff', '#4a382c'); door('doorB', '#ffffff', '#59626a');
    } else if (theme === 'ardennes') {
      win('winA', '#ffffff', '#f4f3ee', null, '#7f95a1'); win('winB', '#ffffff', '#e9e6de', '#5a2f28', '#8799a2'); win('winC', '#ffffff', '#3d444b', null, '#9fb0b8');
      door('doorA', '#ffffff', '#5a2f28'); door('doorB', '#ffffff', '#38424a');
      a.add('awning', 128, 32, (c, w, h) => { bg(c, w, h, '#f1efe8'); c.fillStyle = '#b8362b'; for (let x = 0; x < w; x += 32) c.fillRect(x, -PAD, 16, h + 10); });
    } else if (theme === 'forest') {
      win('winA', '#6b4527', '#f1ece0', '#2f5a3a', '#e8c27a'); win('winB', '#e9e2d2', '#4a2f1a', '#7a2a1f', '#8fa3ad'); win('winC', '#5a3a22', '#efe8d8', null, '#f0cf8a');
      door('doorA', '#e9e2d2', '#4a2f1a'); door('doorB', '#6b4527', '#2f1d10');
      a.add('logs', 128, 64, (c, w, h) => { bg(c, w, h, '#7a5130'); for (let y = 0; y < h; y += 16) { const g = c.createLinearGradient(0, y, 0, y + 16); g.addColorStop(0, '#4d3019'); g.addColorStop(0.35, '#94673f'); g.addColorStop(1, '#3f2714'); c.fillStyle = g; c.fillRect(-PAD, y, w + 10, 16); } });
      a.add('stone', 128, 128, (c, w, h) => { bg(c, w, h, '#77746c'); let s = 71; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let y = 0; y < 8; y++) for (let x = -1; x < 6; x++) { const v = 105 + r() * 60; c.fillStyle = `rgb(${v},${v * 0.97},${v * 0.9})`; c.fillRect(x * 24 + (y % 2) * 12 + 1, y * 16 + 1, 22, 14); } });
    } else {
      win('winA', '#ffffff', '#6b4a2c', null, '#ffcf8a'); win('winC', '#ffffff', '#8a5f38', '#7a5230', '#ffd9a0'); win('winB', '#ffffff', '#5a3d26', null, '#e0a860');
      door('doorA', '#ffffff', '#1f6f73'); door('doorB', '#ffffff', '#6a3f22');
      a.add('lattice', 128, 128, (c, w, h) => { bg(c, w, h, '#ffbe70'); c.strokeStyle = '#6a4427'; c.lineWidth = 5; for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) { c.beginPath(); for (let k = 0; k <= 8; k++) c.lineTo(x * 32 + Math.cos(k * 0.785) * (k % 2 ? 9 : 18), y * 32 + Math.sin(k * 0.785) * (k % 2 ? 9 : 18)); c.stroke(); } });
      a.add('cloth', 128, 64, (c, w, h) => { bg(c, w, h, '#efe2c8'); c.fillStyle = '#a5382a'; for (let x = 0; x < w; x += 32) c.fillRect(x, -PAD, 10, h + 10); c.fillStyle = '#1f6f73'; for (let x = 18; x < w; x += 32) c.fillRect(x, -PAD, 4, h + 10); });
    }
  }
}

/** Chain-link debris fence tile with tension cables; colour in RGB, coverage in A. */
export function fenceTexture(px: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = cv.height = px;
  const c = cv.getContext('2d')!, k = px / 256; c.scale(k, k);
  c.strokeStyle = 'rgba(168,176,184,.95)'; c.lineWidth = 2.6;
  const n = 8, d = 256 / n;
  for (let i = -n; i <= n * 2; i++) { c.beginPath(); c.moveTo(i * d, 0); c.lineTo(i * d + 256, 256); c.stroke(); c.beginPath(); c.moveTo(i * d, 256); c.lineTo(i * d + 256, 0); c.stroke(); }
  c.strokeStyle = 'rgba(205,212,218,1)'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, 128); c.lineTo(256, 128); c.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Tileable value-noise: R = fine grain, G = broad stains */
export function grungeTexture(): THREE.DataTexture {
  const n = 128, d = new Uint8Array(n * n * 4);
  const lattice = (p: number, seed: number) => { const a = new Float32Array(p * p); let s = seed; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; } return a; };
  const oct: [number, Float32Array][] = [4, 8, 16, 32, 64].map((p, i) => [p, lattice(p, 1234 + i * 77)]);
  const smp = (p: number, a: Float32Array, x: number, y: number) => { const fx = (x / n) * p, fy = (y / n) * p, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, g = (i: number, j: number) => a[((j + p) % p) * p + ((i + p) % p)]; const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return (g(ix, iy) * (1 - su) + g(ix + 1, iy) * su) * (1 - sv) + (g(ix, iy + 1) * (1 - su) + g(ix + 1, iy + 1) * su) * sv; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = oct.map(([p, a]) => smp(p, a, x, y)), q = (y * n + x) * 4;
    d[q] = 255 * (o[2] * 0.3 + o[3] * 0.35 + o[4] * 0.35); d[q + 1] = 255 * (o[0] * 0.5 + o[1] * 0.3 + o[2] * 0.2); d[q + 2] = 255 * o[4]; d[q + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
