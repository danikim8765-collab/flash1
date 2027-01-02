/**
 * Livery painter. Works in metres on the unrolled bodywork: (z, g) with z along the car and g the distance from the
 * centre line over the surface (negative g = shark fin). Shapes run nose → tail on both sides, text always reads left → right.
 */
import type { DriverDef, TeamDef } from '../../core/types';
import { drawLogo } from '../../data/logos';
import { ATLAS, ISL, SW, SWATCHES, swatchXY, type Island, type IslandName, type Swatch } from './layout';

export const LATIN = '"Flash Latin", "Archivo Variable", Archivo, "Helvetica Neue", Arial, "Flash Korean", "Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
export const CARBON = '#0f1012';
type P2 = [number, number];
export interface TextOpt { /** standing on its head in the picture, for a surface whose picture runs upwards */ flip?: boolean; color: string; align?: 'nose' | 'center' | 'tail'; weight?: number; italic?: boolean; stretch?: number; font?: string; rot?: number; maxW?: number; spacing?: number; alpha?: number; stroke?: string; skew?: number }

export class Pen {
  constructor(readonly c: CanvasRenderingContext2D, readonly name: string, readonly left: boolean, private m: DOMMatrix, private rect: [number, number, number, number], readonly text2: boolean, readonly seat: 0 | 1 | -1 = -1) {}
  run(f: (p: Pen) => void) {
    const c = this.c; c.save(); c.beginPath(); c.rect(this.rect[0] - 2, this.rect[1] - 2, this.rect[2] + 4, this.rect[3] + 4); c.clip(); c.setTransform(this.m); f(this); c.restore();
  }
  private get kx() { return Math.hypot(this.m.a, this.m.b); } private get ky() { return Math.hypot(this.m.c, this.m.d); }
  px(u: number, v: number): P2 { return [this.m.a * u + this.m.c * v + this.m.e, this.m.b * u + this.m.d * v + this.m.f]; }
  all(color: string | CanvasGradient) { this.c.save(); this.c.resetTransform(); this.c.fillStyle = color; if (typeof color !== 'string') this.c.setTransform(this.m); this.c.fillRect(-50, -50, 5000, 5000); this.c.restore(); }
  poly(color: string | CanvasGradient, pts: P2[]) { const c = this.c; c.fillStyle = color; c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.fill(); }
  rect2(color: string | CanvasGradient, u0: number, u1: number, v0: number, v1: number) { this.poly(color, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]); }
  line(color: string, w: number, pts: P2[]) { const c = this.c; c.strokeStyle = color; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'butt'; c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.stroke(); }
  /** fill between two curves v = a(u), v = b(u) */
  band(color: string | CanvasGradient, u0: number, u1: number, a: (u: number) => number, b: (u: number) => number, n = 40) {
    const pts: P2[] = []; for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n; pts.push([u, a(u)]); } for (let i = n; i >= 0; i--) { const u = u0 + ((u1 - u0) * i) / n; pts.push([u, b(u)]); } this.poly(color, pts);
  }
  curve(color: string, w: number, u0: number, u1: number, a: (u: number) => number, n = 40) { const pts: P2[] = []; for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n; pts.push([u, a(u)]); } this.line(color, w, pts); }
  circle(color: string | CanvasGradient, u: number, v: number, r: number) { const c = this.c; c.fillStyle = color; c.beginPath(); c.arc(u, v, r, 0, 7); c.fill(); }
  ring(color: string, w: number, u: number, v: number, r: number, a0 = 0, a1 = Math.PI * 2) { const c = this.c; c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(u, v, r, a0, a1); c.stroke(); }
  lin(u0: number, v0: number, u1: number, v1: number, stops: [number, string][]) { const g = this.c.createLinearGradient(u0, v0, u1, v1); stops.forEach((s) => g.addColorStop(s[0], s[1])); return g; }
  /** text of cap-height ≈ h metres centred vertically at v */
  text(t: string, u: number, v: number, h: number, o: TextOpt) {
    if (!this.text2) return;
    const c = this.c, [x, y] = this.px(u, v); c.save(); c.resetTransform(); c.translate(x, y); if (o.rot) c.rotate(o.rot * (this.left ? 1 : -1));
    const px = (h / .7) * this.ky; c.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 800} ${px.toFixed(1)}px ${o.font ?? LATIN}`;
    if (o.spacing && 'letterSpacing' in c) (c as unknown as { letterSpacing: string }).letterSpacing = `${(o.spacing * px).toFixed(2)}px`;
    let k = o.stretch ?? 1; const w = c.measureText(t).width * k; if (o.maxW && w > o.maxW * this.kx) k *= (o.maxW * this.kx) / w;
    const al = o.align ?? 'center'; c.textAlign = al === 'center' ? 'center' : (al === 'nose') === this.left ? 'left' : 'right'; c.textBaseline = 'alphabetic';
    if (o.flip) c.scale(1, -1);
    c.transform(k, 0, o.skew ? -o.skew : 0, 1, 0, 0); c.globalAlpha = o.alpha ?? 1; c.fillStyle = o.color;
    if (o.stroke) { c.strokeStyle = o.stroke; c.lineWidth = px * .09; c.lineJoin = 'round'; c.strokeText(t, 0, px * .35); }
    c.fillText(t, 0, px * .35); c.restore();
  }
  logo(id: string, u: number, v: number, size: number, col: { primary: string; secondary: string; accent: string }, mono?: string, alpha = 1, rot = 0) {
    if (!this.text2) return;
    const [x, y] = this.px(u, v), s = size * this.ky; this.c.save(); this.c.resetTransform(); this.c.globalAlpha = alpha; this.c.translate(x, y); if (rot) this.c.rotate(rot * (this.left ? 1 : -1)); drawLogo(this.c, id, -s / 2, -s / 2, s, col, mono); this.c.restore();
  }
}

export class Painter {
  readonly k: number;
  constructor(readonly c: CanvasRenderingContext2D, readonly size: number, readonly t: TeamDef, readonly drivers: DriverDef[], readonly bare = false) { this.k = size / ATLAS; }
  private pen(name: IslandName, left = true, text = true, seat: 0 | 1 | -1 = -1): Pen {
    const i = ISL[name] as Island, k = this.k, a = (i.w * k) / (i.u1 - i.u0), d = (i.h * k) / (i.v1 - i.v0);
    return new Pen(this.c, name, left, new DOMMatrix([a, 0, 0, d, i.x * k - a * i.u0, i.y * k - d * i.v0]), [i.x * k, i.y * k, i.w * k, i.h * k], text, seat);
  }
  /** nose + cockpit sides, in (z, g); also paints the background of the number panels */
  mono(f: (p: Pen) => void) {
    this.pen('monoL').run(f); this.pen('monoR', false).run(f);
    for (const s of [0, 1] as const) for (const side of [1, -1]) {
      const i = ISL[s ? 'num1' : 'num0'] as Island, k = this.k, kx = (i.w * k) / (i.u1 - i.u0), ky = (i.h * k) / (i.v1 - i.v0), cx = (i.x + i.w / 2) * k;
      new Pen(this.c, 'num', side > 0, new DOMMatrix([0, ky, side * kx, 0, cx, i.y * k - ky * i.v0]), [side > 0 ? cx + 2 : i.x * k, i.y * k, (i.w * k) / 2 - 2, i.h * k], false, s).run(f);
    }
  }
  cover(f: (p: Pen) => void) {
    this.pen('coverL').run(f); this.pen('coverR', false).run(f);
    for (const s of [0, 1] as const) { this.pen(s ? 'finL1' : 'finL0', true, true, s).run(f); this.pen(s ? 'finR1' : 'finR0', false, true, s).run(f); }
  }
  pod(f: (p: Pen) => void) { this.pen('podL').run(f); this.pen('podR', false).run(f); }
  wing(f: (p: Pen) => void) { this.pen('fwing').run(f); }
  rearFront(f: (p: Pen) => void) { this.pen('rwFront').run(f); }
  rearBack(f: (p: Pen) => void) { this.pen('rwBack').run(f); }
  rearEnd(f: (p: Pen) => void) { this.pen('rwEndL').run(f); this.pen('rwEndR', false).run(f); }
  frontEnd(f: (p: Pen) => void) { this.pen('fwEndL').run(f); this.pen('fwEndR', false).run(f); }
  halo(f: (p: Pen) => void) { this.pen('halo').run(f); }
  helmet(s: 0 | 1, f: (p: Pen) => void) { this.pen(s ? 'helmet1' : 'helmet0').run(f); }
  /** start numbers: nose panel and shark fin */
  numbers(nose: TextOpt & { h?: number; z?: number }, fin: TextOpt & { h?: number; z?: number; v?: number }) {
    for (const s of [0, 1] as const) {
      const n = String(this.drivers[s]?.number ?? 0);
      this.pen(s ? 'num1' : 'num0', true, true, s).run((p) => p.text(n, 0, nose.z ?? 2.30, nose.h ?? .135, { stretch: .92, maxW: .2, weight: 900, ...nose }));
      for (const L of [true, false]) this.pen(((L ? 'finL' : 'finR') + s) as IslandName, L, true, s).run((p) => p.text(n, fin.z ?? -1.41, fin.v ?? -.12, fin.h ?? .125, { weight: 900, maxW: .4, ...fin }));
    }
  }
  swatches(o: Partial<Record<Swatch, string>>) {
    const k = this.k, base: Record<Swatch, string> = {
      primary: this.t.primary, secondary: this.t.secondary, accent: this.t.accent, carbon: '#1b1c1f', black: '#0b0b0c', steel: '#b9bcc2', titan: '#8d8880', white: '#f4f4f2', red: '#d3121b',
      suit: this.t.primary, glove: '#2b2e34', mirror: '#9fb0bd', visor: '#0c0d12', interior: '#2a2d32', headrest: '#17181b', halo: '#1b1c1f', camA: '#101113', camB: '#e8ff2a', hot: '#6d5a4c', belt: this.t.accent,
      btn1: '#e23b2e', btn2: '#2fc25b', btn3: '#2f7ef0', light: '#3a0505', rubber: '#1a1a1a', brass: '#b08d4a', mount: '#222', floor: '#151619',
    };
    for (const s of SWATCHES) { const [x, y] = swatchXY(s); this.c.fillStyle = o[s] ?? base[s]; this.c.fillRect(x * k, y * k, SW.size * k, SW.size * k); }
  }
}

// ───────────────────────── common finishing ─────────────────────────

/** shut lines, louvres, tiny scrutineering marks: identical hardware under every paint job */
function hardware(P: Painter, ink: string, o: { louvre?: string } = {}) {
  const lo = 'rgba(0,0,0,.42)', hi = 'rgba(255,255,255,.16)';
  const seam = (p: Pen, pts: P2[]) => { p.line(hi, .006, pts.map(([u, v]) => [u - .004, v + .003])); p.line(lo, .0045, pts); };
  P.mono((p) => {
    seam(p, [[2.36, 0], [2.36, .62]]); // nose cone joint
    seam(p, [[1.18, 0], [1.14, .12], [1.10, .17]]); seam(p, [[1.62, .0], [1.62, .10], [1.44, .10], [1.44, 0]]);
    for (const [z, g] of [[2.33, .09], [2.39, .09], [2.33, .2], [2.39, .2], [1.2, .15], [1.6, .085], [1.46, .085]]) p.circle('rgba(10,10,12,.55)', z, g, .0055);
    if (p.name !== 'num') { p.poly('#101113', [[1.04, -.01], [1.10, -.01], [1.0, .085], [.96, .085]]); }
  });
  P.cover((p) => {
    seam(p, [[-.20, 0], [-.21, .3], [-.27, .62]]); seam(p, [[-.27, .40], [-1.3, .36], [-1.9, .27]]);
    if (p.name.startsWith('cover')) {
      // cooling louvres low on the cover
      for (let i = 0; i < 9; i++) { const z = -.66 - i * .062, g = .43 - i * .010; p.poly(o.louvre ?? 'rgba(8,8,10,.86)', [[z, g], [z - .020, g], [z - .052, g + .095], [z - .032, g + .095]]); p.line('rgba(255,255,255,.20)', .003, [[z - .021, g], [z - .053, g + .095]]); }
      for (let i = 0; i < 8; i++) p.circle('rgba(10,10,12,.5)', -.32 - i * .2, .385 - i * .012, .005);
    }
  });
  P.pod((p) => {
    seam(p, [[.50, .0], [.50, .47], [.46, .80]]); seam(p, [[-.70, .0], [-.74, .60]]);
    for (let i = 0; i < 7; i++) p.circle('rgba(10,10,12,.5)', .36 - i * .17, .035, .005);
  });
  void ink;
}
const FL = { primary: '#ff2a2a', secondary: '#ffffff', accent: '#ff2a2a' };
function series(P: Painter, ink: string, red = '#ff2a2a') {
  P.rearEnd((p) => { p.logo('series', -1.98, .355, .055, { primary: red, secondary: ink, accent: ink }); p.text('FLASH ONE', -2.03, .355, .024, { color: ink, align: 'nose', weight: 800, italic: true }); });
  P.halo((p) => { if (p.name) p.text('FLASH ONE RACING SERIES', .55, .5, .10, { color: ink, weight: 700, maxW: .5, flip: P.bare }); });
}

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function mixHex(a: string, b: string, t: number): string { const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); }

/** centre-aligned sponsor on the pod flank */
const FLANK = .60;

// ───────────────────────── the ten designs ─────────────────────────
type Design = (P: Painter, t: TeamDef) => void;

/** VALDREN — measured: one dead-straight datum line, a ruler, and a V blade cut across the car */
const valdren: Design = (P, t) => {
  const B = t.primary, W = t.secondary, O = t.accent, D = '#0a1e8f';
  P.swatches({ halo: W, suit: B, glove: W, camB: O });
  P.mono((p) => {
    p.all(B);
    p.poly(W, [[3.1, -.01], [2.62, -.01], [2.40, .4], [3.1, .4]]); p.poly(O, [[2.62, -.01], [2.585, -.01], [2.365, .4], [2.40, .4]]);
    // white keel wedge
    p.poly(W, [[2.3, .7], [1.62, .30], [.40, .30], [.62, .7]]);
    p.rect2(O, 1.62, -.4, .285, .300);
    // ruler on the shoulder
    for (let i = 0; i <= 44; i++) { const z = 2.32 - i * .04, L = i % 5 === 0 ? .042 : .02; p.rect2(W, z, z - .006, .205, .205 + L); }
    p.text(t.sponsors[1], .95, .245, .05, { color: W, weight: 800 });
    p.text(t.sponsors[0], 1.25, .40, .075, { color: B, weight: 900, italic: true });
  });
  P.cover((p) => {
    p.all(B);
    p.poly(W, [[-.62, -.4], [-.98, -.4], [-1.36, .7], [-1.0, .7]]);
    p.poly(D, [[-1.04, -.4], [-2.2, -.4], [-2.2, .7], [-1.42, .7]]);
    p.poly(O, [[-.98, -.4], [-1.04, -.4], [-1.42, .7], [-1.36, .7]]);
    p.text('VALDREN', -.485, .20, .095, { color: W, weight: 900, italic: true, maxW: .40 });
    p.logo('valdren', -1.10, .15, .22, { primary: B, secondary: W, accent: O });
  });
  P.pod((p) => {
    p.all(B);
    p.poly(W, [[-.16, -.02], [-.60, -.02], [-1.12, .95], [-.60, .95]]); p.poly(O, [[-.60, -.02], [-.645, -.02], [-1.165, .95], [-1.12, .95]]); p.poly(D, [[-.645, -.02], [-1.7, -.02], [-1.7, .95], [-1.165, .95]]);
    p.text(t.sponsors[0], .15, FLANK, .125, { color: W, weight: 900, italic: true, stretch: 1.15, maxW: .56 });
    p.text(t.sponsors[1], .14, .24, .075, { color: W, weight: 800, stretch: 1.1 });
    p.text(t.sponsors[2], -.93, .22, .06, { color: W, weight: 800, rot: 0 });
  });
  P.wing((p) => { p.all(B); p.rect2(W, -1, 1, 2.72, 3); for (const s of [1, -1]) { p.poly(O, [[s * .97, 2.3], [s * .80, 2.3], [s * .72, 3], [s * .97, 3]]); p.text('VALDREN', s * .48, 2.80, .062, { color: B, weight: 900, italic: true }); } });
  P.rearFront((p) => { p.all(B); p.rect2(W, -1, 1, .2, .5); p.text(t.sponsors[1], 0, .31, .09, { color: B, weight: 900 }); });
  P.rearBack((p) => { p.all(W); p.rect2(B, -1, 1, .205, .5); p.rect2(O, -1, 1, .19, .205); p.text('VALDREN', 0, .095, .115, { color: B, weight: 900, italic: true, stretch: 1.25 }); p.text(t.sponsors[0], 0, .31, .07, { color: W, weight: 800 }); });
  P.rearEnd((p) => { p.all(B); p.poly(W, [[-1.6, 1.1], [-2.05, 1.1], [-2.4, .2], [-1.95, .2]]); p.poly(O, [[-2.05, 1.1], [-2.085, 1.1], [-2.435, .2], [-2.4, .2]]); p.logo('valdren', -2.08, .72, .19, { primary: B, secondary: W, accent: O }); });
  P.frontEnd((p) => { p.all(W); p.poly(B, [[2.62, .4], [2.2, .4], [2.2, 0], [2.52, 0]]); });
  P.halo((p) => { p.all(B); });
  series(P, W, W);
  P.numbers({ color: W, italic: true, z: 2.27 }, { color: W, italic: true });
};

/** SOLVEIG — the sun that never sets: rings of light rising out of a black horizon */
const solveig: Design = (P, t) => {
  const Y = t.primary, K = '#131419', W = t.accent;
  P.swatches({ halo: K, suit: K, glove: Y, secondary: K, camB: W, belt: Y });
  P.mono((p) => {
    p.all(Y);
    p.band(K, 3, -.3, (z) => .20 + .20 * Math.min(1, Math.max(0, (2.9 - z) / 1.6)) - .10 * Math.max(0, (1.1 - z)), () => .7);
    // low sun stripes across the nose
    for (let i = 0; i < 6; i++) { const z = 2.86 - i * .085; p.rect2(K, z, z - .055 + i * .0075, -.01, .3); }
    p.text(t.sponsors[0], .98, .235, .06, { color: K, weight: 900, spacing: .06 }); p.text(t.sponsors[1], 1.0, .43, .05, { color: Y, weight: 800 });
  });
  P.cover((p) => {
    p.all(Y);
    // stripes that thin out as they climb: reflections on water
    for (let i = 0; i < 9; i++) { const g = .60 - i * .068, w = .052 - i * .0052; p.poly(K, [[-.30 - i * .13, g], [-2.1, g], [-2.1, g + w], [-.26 - i * .13, g + w]]); }
    p.logo('solveig', -.55, .22, .20, { primary: K, secondary: K, accent: K });
  });
  P.pod((p) => {
    p.all(Y);
    const cz = -.34, cg = .98;
    for (let i = 7; i >= 0; i--) { const r = .20 + i * .125; p.circle(i % 2 ? Y : K, cz, cg, r + (i % 2 ? 0 : .055 - i * .004)); }
    p.circle(Y, cz, cg, .22);
    p.rect2(K, 1, -1.7, .735, 1);
    p.text(t.sponsors[1], .30, FLANK - .02, .085, { color: K, weight: 900, maxW: .5 });
    p.text(t.sponsors[2], -1.0, .2, .08, { color: K, weight: 900, italic: true });
  });
  P.wing((p) => { p.all(K); for (const s of [1, -1]) { p.poly(Y, [[s * .97, 2.3], [s * .62, 2.3], [s * .62, 3], [s * .97, 3]]); p.text('SOLVEIG', s * .38, 2.79, .05, { color: Y, weight: 900, spacing: .05 }); } });
  P.rearFront((p) => { p.all(K); p.text(t.sponsors[0], 0, .1, .1, { color: Y, weight: 900 }); p.text(t.sponsors[0], 0, .32, .09, { color: Y, weight: 900 }); });
  P.rearBack((p) => { p.all(K); p.text('SOLVEIG', 0, .095, .115, { color: Y, weight: 900, stretch: 1.2, spacing: .04 }); p.rect2(Y, -1, 1, .215, .5); p.text(t.sponsors[1], 0, .32, .075, { color: K, weight: 900 }); });
  P.rearEnd((p) => { p.all(K); p.circle(Y, -2.09, .56, .20); for (let i = 0; i < 4; i++) p.rect2(K, -1.7, -2.5, .555 - i * .055, .535 - i * .055 + .004 * i); p.text('S', -5, 0, .1, { color: Y }); });
  P.frontEnd((p) => { p.all(Y); p.rect2(K, 3, 2, 0, .12); });
  P.halo((p) => { p.all(K); p.rect2(Y, 0, .12, 0, 1); });
  series(P, W, Y);
  P.numbers({ color: K, z: 2.20, h: .12 }, { color: K, stretch: 1.05 });
};

/** AURELIO — grand touring: cream spine between gold coachlines, a crescent brushed over the flanks */
const aurelio: Design = (P, t) => {
  const R = t.primary, C = t.secondary, G = t.accent, D = '#4f0619', serif = 'Didot, "Bodoni MT", "Playfair Display", Georgia, "Times New Roman", serif';
  P.swatches({ halo: R, suit: C, glove: R, belt: D, camB: C });
  P.mono((p) => {
    p.all(R);
    p.band(C, 3, -.3, () => -.01, (z) => .030 + .022 * Math.max(0, 2.9 - z)); p.curve(G, .007, 3, -.3, (z) => .043 + .022 * Math.max(0, 2.9 - z));
    p.band(D, 3, -.3, (z) => .33 - .05 * z + .03, () => .7); p.curve(G, .006, 3, -.3, (z) => .352 - .05 * z);
    if (p.name === 'num') p.circle(C, 2.30, 0, .118); if (p.name === 'num') p.ring(G, .006, 2.30, 0, .127);
    p.text('Aurelio', .92, .235, .070, { color: C, font: serif, weight: 700, italic: true });
  });
  P.cover((p) => {
    p.all(R);
    p.band(C, .1, -2.1, () => -.4, (z) => .030 + .006 * z); p.curve(G, .006, .1, -2.1, (z) => .043 + .006 * z);
    p.band(D, -.2, -2.1, (z) => .60 + .22 * (z + .3), () => .7); p.curve(G, .006, -.2, -2.1, (z) => .592 + .22 * (z + .3));
    p.text(t.sponsors[1], -.55, .25, .085, { color: C, font: serif, weight: 700, spacing: .12, maxW: .5 });
    p.logo('aurelio', -1.18, .17, .17, { primary: C, secondary: C, accent: G });
  });
  P.pod((p) => {
    p.all(R);
    const top = (z: number) => .80 - .62 * Math.pow(Math.max(0, (.72 - z) / 2.2), .62), bot = (z: number) => .98 - .55 * Math.pow(Math.max(0, (.72 - z) / 2.2), 1.5);
    p.band(C, .76, -1.55, top, bot, 60); p.curve(G, .009, .76, -1.55, (z) => top(z) - .022, 60); p.curve(G, .006, .76, -1.55, (z) => bot(z) + .018, 60);
    p.band(D, .76, -1.55, (z) => bot(z) + .035, () => 1);
    p.text(t.sponsors[0], .22, .30, .085, { color: C, font: serif, weight: 700, spacing: .10, maxW: .62 });
    p.text('Aurelio', -.36, .60, .135, { color: R, font: serif, weight: 700, italic: true });
  });
  P.wing((p) => { p.all(R); p.rect2(C, -.2, .2, 2.3, 3); for (const s of [1, -1]) { p.rect2(G, s * .2, s * .21, 2.3, 3); p.poly(C, [[s * .97, 2.3], [s * .86, 2.3], [s * .86, 3], [s * .97, 3]]); p.rect2(G, s * .845, s * .855, 2.3, 3); p.text(t.sponsors[1], s * .53, 2.79, .05, { color: C, font: serif, weight: 700, spacing: .1 }); } });
  P.rearFront((p) => { p.all(R); p.text(t.sponsors[2], 0, .10, .085, { color: C, font: serif, weight: 700, spacing: .1 }); p.text(t.sponsors[0], 0, .32, .08, { color: C, font: serif, weight: 700, spacing: .1 }); });
  P.rearBack((p) => { p.all(C); p.text('AURELIO', 0, .095, .10, { color: R, font: serif, weight: 700, spacing: .16 }); p.rect2(G, -1, 1, .19, .2); p.rect2(R, -1, 1, .2, .5); p.text(t.sponsors[0], 0, .32, .065, { color: C, font: serif, weight: 700, spacing: .1 }); });
  P.rearEnd((p) => { p.all(R); p.rect2(C, -1.7, -2.5, .90, 1); p.rect2(G, -1.7, -2.5, .885, .893); p.logo('aurelio', -2.09, .65, .20, { primary: C, secondary: C, accent: G }); });
  P.frontEnd((p) => { p.all(R); p.line(G, .008, [[2.9, .075], [2.3, .075]]); });
  P.halo((p) => { p.all(R); p.rect2(G, 0, 1, .86, 1); });
  series(P, C, G);
  P.numbers({ color: R, font: serif, weight: 700, h: .125 }, { color: R, font: serif, weight: 700 });
};

/** MIRAE — dancheong: painted-eaves lotus rings and lozenge bands in jade, vermilion, ochre and ink blue */
const mirae: Design = (P, t) => {
  const J = t.primary, C = t.secondary, V = t.accent, O = '#f3b02c', N = '#15295a', JD = '#04695f', KR = '"Flash Korean", "Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  P.swatches({ halo: N, suit: C, glove: V, belt: J, camB: V });
  /** meoricho: nested petals, drawn as rings of half discs */
  const lotus = (p: Pen, z: number, g: number, R: number) => {
    const ring = (r: number, n: number, s: number, cols: string[], off = 0) => { for (let i = 0; i < n; i++) { const a = ((i + off) / n) * Math.PI * 2, u = z + Math.cos(a) * r, v = g + Math.sin(a) * r; cols.forEach((c, k) => p.circle(c, u, v, s * (1 - k * .24))); } };
    p.circle(N, z, g, R * 1.02); ring(R * .82, 16, R * .175, [C, V, O]); p.circle(JD, z, g, R * .74); ring(R * .56, 12, R * .165, [C, J, N], .5); p.circle(V, z, g, R * .46); ring(R * .30, 8, R * .13, [C, O, V]); p.circle(N, z, g, R * .22); p.circle(C, z, g, R * .15); p.circle(V, z, g, R * .09);
  };
  /** lozenge ribbon between g0 and g1 */
  const ribbon = (p: Pen, z0: number, z1: number, g0: number, g1: number) => {
    const h = g1 - g0, w = h * 1.1, n = Math.ceil(Math.abs(z1 - z0) / w), d = Math.sign(z1 - z0), m = (g0 + g1) / 2;
    p.rect2(N, z0, z1, g0 - h * .16, g1 + h * .16); p.rect2(C, z0, z1, g0 - h * .06, g1 + h * .06); p.rect2(JD, z0, z1, g0, g1);
    for (let i = 0; i < n; i++) { const a = z0 + d * w * i, b = a + d * w, c = (a + b) / 2, col = [V, O, V, J][i % 4]; const loz = (k: number, q: string) => p.poly(q, [[c + (a - c) * k, m], [c, m - (h / 2) * k], [c + (b - c) * k, m], [c, m + (h / 2) * k]]); loz(1, C); loz(.84, col); loz(.50, N); loz(.26, C); }
  };
  P.mono((p) => {
    p.all(J);
    p.band(C, 3, -.3, (z) => .30 + .02 * (2 - z), () => .7); ribbon(p, 2.52, -.3, .272, .318);
    p.rect2(C, 3, 2.72, -.01, .5); for (let i = 0; i < 3; i++) p.rect2([V, O, N][i], 2.72 + .035 * i, 2.755 + .035 * i, -.01, .5);
    p.text('미래', .92, .235, .062, { color: C, font: KR, weight: 800 }); p.text(t.sponsors[1], 1.0, .43, .046, { color: JD, weight: 800 });
  });
  P.cover((p) => {
    p.all(J);
    lotus(p, -1.36, .10, .46); p.rect2(V, -1.86, -1.90, -.4, .7); p.rect2(C, -1.90, -1.915, -.4, .7); p.rect2(N, -1.915, -2.2, -.4, .7);
    p.text('미래', -.50, .23, .15, { color: C, font: KR, weight: 800 });
  });
  P.pod((p) => {
    p.all(J);
    p.band(C, .8, -1.6, (z) => .50 - .05 * z, () => 1); ribbon(p, .8, -1.6, .425, .475);
    lotus(p, -.92, .36, .44);
    p.text(t.sponsors[1], .06, FLANK + .02, .098, { color: JD, weight: 900, maxW: .84 });
    p.text(t.sponsors[2], .08, .22, .10, { color: C, weight: 900, stretch: 1.15 });
  });
  P.wing((p) => { p.all(J); p.rect2(C, -1, 1, 2.74, 3); for (const s of [1, -1]) { for (let i = 0; i < 5; i++) p.rect2([N, V, O, C, JD][i], s * (.97 - i * .035), s * (.935 - i * .035), 2.3, 3); p.text('MIRAE', s * .46, 2.80, .058, { color: JD, weight: 900, stretch: 1.15 }); } });
  P.rearFront((p) => { p.all(C); p.text(t.sponsors[0], 0, .10, .12, { color: V, font: KR, weight: 800, spacing: .3 }); p.text(t.sponsors[1], 0, .32, .085, { color: JD, weight: 900 }); });
  P.rearBack((p) => { p.all(C); p.text('MIRAE', 0, .095, .115, { color: JD, weight: 900, stretch: 1.3 }); p.rect2(V, -1, 1, .19, .205); p.rect2(J, -1, 1, .205, .5); p.text(t.sponsors[0], 0, .32, .09, { color: C, font: KR, weight: 800, spacing: .3 }); });
  P.rearEnd((p) => { p.all(J); lotus(p, -2.08, .62, .23); p.rect2(N, -1.6, -2.5, .93, 1); });
  P.frontEnd((p) => { p.all(C); for (let i = 0; i < 3; i++) p.rect2([V, O, N][i], 2.40 + i * .035, 2.435 + i * .035, 0, .4); p.rect2(J, 2.40, 2.2, 0, .4); });
  P.halo((p) => { p.all(N); for (let i = 0; i < 40; i++) p.rect2([V, O, C, J][i % 4], .02 + i * .0045, .02 + i * .0045 + .003, 0, 1); });
  series(P, C, V);
  P.numbers({ color: C }, { color: C, stroke: N, h: .13 });
};

/** NOCTIS — matte night: violet light leaking around an eclipse, dissolving into halftone */
const noctis: Design = (P, t) => {
  const K = t.primary, V = t.secondary, L = t.accent;
  P.swatches({ halo: K, suit: K, glove: V, belt: V, secondary: V, camB: V, primary: K });
  const dots = (p: Pen, z0: number, z1: number, g0: number, g1: number, f: (k: number) => number, col: string) => { const s = .036; let row = 0; for (let g = g0; g < g1; g += s * .866, row++) for (let z = z0; z > z1; z -= s) { const u = z - (row % 2 ? s / 2 : 0), r = f((z0 - u) / (z0 - z1)) * s * .62; if (r > .0016) p.circle(col, u, g, r); } };
  P.mono((p) => {
    p.all(p.lin(3, 0, 1.9, 0, [[0, V], [.30, '#5a22c4'], [1, K]]));
    dots(p, 2.62, 1.5, -.02, .6, (k) => .75 * (1 - k), V);
    p.curve(V, .008, 1.9, -.3, () => .30); p.text(t.sponsors[1], .95, .235, .055, { color: L, weight: 900, italic: true, spacing: .06 }); p.text(t.sponsors[2], 1.05, .42, .05, { color: V, weight: 900, spacing: .1 });
  });
  P.cover((p) => {
    p.all(K); dots(p, -.75, -2.05, -.32, .66, (k) => Math.pow(k, 1.1), V);
    // eclipse
    p.circle('#0b0911', -.62, .24, .235); p.ring(V, .012, -.62, .24, .235); p.circle(L, -.60, .235, .198); p.circle('#0b0911', -.575, .222, .186);
  });
  P.pod((p) => {
    p.all(K); dots(p, -.25, -1.5, -.02, .96, (k) => Math.pow(k, .9), V);
    p.curve(V, .010, .8, -1.6, (z) => .455 + .03 * z); p.poly(V, [[.8, .80], [-1.6, .74], [-1.6, .76], [.8, .83]]);
    p.text(t.sponsors[0], .16, FLANK + .01, .12, { color: L, weight: 900, stretch: 1.2, spacing: .10, maxW: .66 });
    p.text('NOCTIS', .10, .22, .085, { color: V, weight: 900, stretch: 1.2, spacing: .08 });
  });
  P.wing((p) => { p.all(K); for (const s of [1, -1]) { p.poly(p.lin(s * .6, 0, s * .97, 0, [[0, K], [1, V]]), [[s * .97, 2.3], [s * .5, 2.3], [s * .5, 3], [s * .97, 3]]); p.text(t.sponsors[1], s * .45, 2.79, .05, { color: L, weight: 900, italic: true }); } });
  P.rearFront((p) => { p.all(K); p.text(t.sponsors[1], 0, .1, .10, { color: V, weight: 900, italic: true }); p.text(t.sponsors[0], 0, .32, .09, { color: L, weight: 900, spacing: .1 }); });
  P.rearBack((p) => { p.all(p.lin(-.5, 0, .5, 0, [[0, V], [.5, '#5a22c4'], [1, V]])); p.text('NOCTIS', 0, .095, .115, { color: L, weight: 900, stretch: 1.25, spacing: .06 }); p.rect2(K, -1, 1, .2, .5); p.text(t.sponsors[0], 0, .32, .07, { color: V, weight: 900, spacing: .1 }); });
  P.rearEnd((p) => { p.all(K); dots(p, -1.75, -2.45, .26, 1, (k) => k, V); p.circle(K, -2.06, .66, .16); p.logo('noctis', -2.06, .66, .22, { primary: K, secondary: V, accent: L }); });
  P.frontEnd((p) => { p.all(p.lin(2.88, 0, 2.34, 0, [[0, K], [1, V]])); });
  P.halo((p) => { p.all(K); p.rect2(V, 0, 1, .82, 1); });
  series(P, L, V);
  P.numbers({ color: L, italic: true }, { color: L, italic: true, stroke: K });
};

/** KESTREL — plumage: overlapping barred feathers sweep back over the pods, a falcon's dark moustache on the nose */
const kestrel: Design = (P, t) => {
  const O = t.primary, C = t.secondary, N = t.accent, D = '#c93c00';
  P.swatches({ halo: N, suit: N, glove: O, belt: C, camB: C });
  const feather = (p: Pen, z: number, g: number, L: number, w: number, a: number, col: string, tip: string) => {
    const c = p.c; c.save(); c.translate(z, g); c.rotate(a); // blade along -z
    const blade = (l: number, k: number, q: string) => { c.fillStyle = q; c.beginPath(); c.moveTo(.02, 0); c.bezierCurveTo(-l * .25, -w * k, -l * .8, -w * k, -l, -w * .10); c.bezierCurveTo(-l * .9, w * k * .55, -l * .35, w * k * .7, .02, 0); c.fill(); };
    blade(L * 1.03, 1.10, N); blade(L, 1, tip); blade(L * .84, .92, col); c.strokeStyle = N; c.lineWidth = .005; c.beginPath(); c.moveTo(0, 0); c.lineTo(-L * .95, -w * .06); c.stroke(); c.restore();
  };
  P.mono((p) => {
    p.all(O);
    p.band(C, 3, 2.35, () => -.01, (z) => .42 * Math.pow(Math.max(0, (z - 2.35) / .5), .5) + .0); p.band(C, 3, -.3, (z) => .36 + .02 * (2 - z), () => .7);
    p.poly(N, [[2.44, .10], [2.10, .16], [1.55, .235], [1.10, .27], [1.45, .33], [1.95, .305], [2.28, .22]]); p.line(N, .010, [[1.2, .275], [-.3, .33]]);
    p.text(t.sponsors[0], .93, .225, .058, { color: C, weight: 900, italic: true }); p.text(t.sponsors[2], .95, .44, .05, { color: N, weight: 800 });
  });
  P.cover((p) => {
    p.all(O);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) feather(p, -.72 - i * .20 - (r % 2) * .1, .56 - r * .19, .46, .085, .34, [O, N, D][(r + i) % 3], C);
    p.logo('kestrel', -.46, .24, .22, { primary: C, secondary: N, accent: N });
  });
  P.pod((p) => {
    p.all(O); p.band(N, .8, -1.6, (z) => .78 + .04 * z, () => 1); p.curve(C, .012, .8, -1.6, (z) => .772 + .04 * z);
    for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) feather(p, -.36 - i * .24 - (r % 2) * .12, .60 - r * .17, .52, .095, .22, [O, N, D][(r + i) % 3], C);
    p.text(t.sponsors[1], .20, FLANK, .105, { color: C, weight: 900, italic: true, maxW: .60 }); p.text('KESTREL', .20, .22, .085, { color: N, weight: 900, italic: true });
  });
  P.wing((p) => { p.all(O); p.rect2(C, -1, 1, 2.76, 3); for (const s of [1, -1]) { for (let i = 0; i < 4; i++) p.poly(i % 2 ? C : N, [[s * (.97 - i * .06), 2.3], [s * (.91 - i * .06), 2.3], [s * (.84 - i * .06), 3], [s * (.90 - i * .06), 3]]); p.text('KESTREL', s * .42, 2.805, .05, { color: N, weight: 900, italic: true }); } });
  P.rearFront((p) => { p.all(N); p.text(t.sponsors[1], 0, .10, .10, { color: C, weight: 900, italic: true }); p.text(t.sponsors[0], 0, .32, .09, { color: O, weight: 900, italic: true }); });
  P.rearBack((p) => { p.all(N); p.text('KESTREL', 0, .095, .115, { color: C, weight: 900, italic: true, stretch: 1.15 }); p.rect2(O, -1, 1, .2, .5); p.text(t.sponsors[0], 0, .32, .075, { color: C, weight: 900, italic: true }); });
  P.rearEnd((p) => { p.all(N); for (let i = 0; i < 4; i++) feather(p, -1.72, .90 - i * .16, .62, .10, .18, i % 2 ? O : D, C); });
  P.frontEnd((p) => { p.all(N); p.poly(O, [[2.9, .4], [2.55, .4], [2.70, 0], [2.9, 0]]); });
  P.halo((p) => { p.all(N); p.rect2(O, 0, .14, 0, 1); });
  series(P, C, O);
  P.numbers({ color: N, italic: true, z: 2.44, h: .12 }, { color: C, italic: true, stroke: N });
};

/** TIDEWATER — a set rolling in: stacked swells that grow from nose to tail, foam on the crests */
const tidewater: Design = (P, t) => {
  const S = t.primary, N = t.secondary, W = t.accent, M = '#1384cf', D = '#0d4f8f';
  P.swatches({ halo: W, suit: W, glove: S, belt: N, camB: W, accent: S });
  const swell = (a: number, k: number, ph: number, base: number, slope: number) => (z: number) => { const x = z * k + ph, s = Math.sin(x), q = s + .32 * Math.sin(2 * x + .9); return base + slope * z - a * (.35 + .65 * Math.min(1, Math.max(0, (1.6 - z) / 2.6))) * q; };
  const sea = (p: Pen, u0: number, u1: number, off: number, amp: number) => {
    const cols: [string, number, number][] = [[M, 0, 0], [D, .12, 1.3], [N, .24, 2.7]];
    for (const [c, o, ph] of cols) { const f = swell(amp, 4.2, ph, off + o, .03); p.band(W, u0, u1, (z) => f(z) - .014, () => 1.2, 90); p.band(c, u0, u1, f, () => 1.2, 90); }
  };
  P.mono((p) => { p.all(S); p.rect2(W, 3, 2.70, -.01, .7); p.band(N, 3, 2.80, () => -.01, () => .7); sea(p, 3, -.3, .28, .045); p.text(t.sponsors[1], .90, .20, .055, { color: N, weight: 800, stretch: 1.1 }); });
  P.cover((p) => { p.all(S); sea(p, .1, -2.2, .28, .11); p.logo('tidewater', -.50, .18, .20, { primary: N, secondary: N, accent: N }); p.text(t.sponsors[1], -.50, .52, .05, { color: W, weight: 800 }); });
  P.pod((p) => {
    p.all(S); sea(p, .8, -1.6, .34, .10);
    p.text(t.sponsors[0], .10, FLANK + .07, .115, { color: W, weight: 900, italic: true, stretch: 1.1, maxW: .7 }); p.text('TIDEWATER', .12, .17, .075, { color: N, weight: 900, italic: true });
  });
  P.wing((p) => { p.all(N); p.rect2(S, -1, 1, 2.3, 2.56); for (const s of [1, -1]) { p.poly(W, [[s * .97, 2.3], [s * .88, 2.3], [s * .88, 3], [s * .97, 3]]); p.text('TIDEWATER', s * .48, 2.80, .048, { color: W, weight: 900, italic: true }); } });
  P.rearFront((p) => { p.all(S); p.text(t.sponsors[0], 0, .10, .10, { color: N, weight: 900, italic: true }); p.rect2(N, -1, 1, .2, .5); p.text(t.sponsors[2], 0, .32, .08, { color: W, weight: 900 }); });
  P.rearBack((p) => { p.all(N); p.text('TIDEWATER', 0, .098, .10, { color: W, weight: 900, italic: true, maxW: .88 }); p.rect2(W, -1, 1, .19, .205); p.rect2(S, -1, 1, .205, .5); p.text(t.sponsors[0], 0, .32, .075, { color: N, weight: 900, italic: true }); });
  P.rearEnd((p) => { p.all(S); const f = (o: number, ph: number) => (z: number) => .66 - o + .05 * Math.sin(z * 9 + ph); for (const [c, o, ph] of [[M, 0, 0], [D, .12, 1.4], [N, .24, 2.8]] as [string, number, number][]) { p.band(W, -1.6, -2.5, (z) => f(o, ph)(z) + .012, () => 0); p.band(c, -1.6, -2.5, f(o, ph), () => 0); } });
  P.frontEnd((p) => { p.all(N); p.band(S, 2.9, 2.3, (z) => .16 + .03 * Math.sin(z * 14), () => .4); });
  P.halo((p) => { p.all(N); p.rect2(S, 0, 1, .8, 1); });
  series(P, W, S);
  P.numbers({ color: N, italic: true }, { color: N, italic: true, v: -.13 });
};

/** RAVENNE — couture mosaic: pink dissolves into navy through hand-set triangular tesserae */
const ravenne: Design = (P, t) => {
  const F = t.primary, N = t.secondary, B = t.accent, M = '#c4125a', fr = 'Didot, "Bodoni MT", "Playfair Display", Georgia, serif';
  P.swatches({ halo: N, suit: B, glove: F, belt: N, camB: F });
  /** density 0..1 of navy along z */
  const mosaic = (p: Pen, z0: number, z1: number, g0: number, g1: number, dens: (z: number, g: number) => number, seed: number) => {
    const s = .062, h = s * .866, R = rng(seed); let row = 0;
    for (let g = g0; g < g1; g += h, row++) for (let i = 0; ; i++) {
      const z = z0 - (i * s) / 2 - (row % 2 ? s / 4 : 0); if (z < z1) break;
      const up = (i + row) % 2 === 0, d = dens(z, g), r = R(), q = R(); if (r > d * 1.12) continue;
      const k = .93, c: P2 = [z, up ? g + h * .62 : g + h * .38], tri: P2[] = up ? [[z - s / 2, g + h], [z + s / 2, g + h], [z, g]] : [[z - s / 2, g], [z + s / 2, g], [z, g + h]];
      const col = d > .97 ? N : q < .70 ? N : q < .82 ? M : q < .93 ? B : '#2a3472';
      p.poly(col, tri.map(([a, b]) => [c[0] + (a - c[0]) * k, c[1] + (b - c[1]) * k] as P2));
    }
  };
  const ramp = (z: number, a: number, b: number) => Math.min(1, Math.max(0, (a - z) / (a - b)));
  P.mono((p) => { p.all(F); mosaic(p, 3.02, 2.3, -.03, .6, (z) => 1.15 - ramp(z, 2.95, 2.38) * 1.3, 11); p.rect2(N, 3.1, 2.93, -.1, .7); p.band(N, 3, -.3, (z) => .40 + .015 * z, () => .7); p.curve(B, .006, 2.4, -.3, (z) => .388 + .015 * z); p.text('Ravenne', .95, .235, .066, { color: B, font: fr, weight: 700, italic: true }); p.text(t.sponsors[1], 1.0, .47, .045, { color: F, weight: 800, spacing: .12 }); });
  P.cover((p) => { p.all(F); mosaic(p, -.45, -1.5, -.34, .70, (z, g) => ramp(z + g * .25, -.45, -1.25), 23); p.rect2(N, -1.46, -2.2, -.4, .8); mosaic(p, -1.4, -1.55, -.34, .70, () => 1, 3); p.logo('ravenne', -.42, .24, .17, { primary: B, secondary: B, accent: N }); });
  P.pod((p) => {
    p.all(F); mosaic(p, .05, -1.15, -.04, .98, (z, g) => ramp(z + g * .3, .10, -.75), 37); p.rect2(N, -1.12, -1.7, -.1, 1); p.band(N, .8, -1.6, () => .80, () => 1);
    p.text(t.sponsors[0], .27, FLANK, .085, { color: B, weight: 800, spacing: .06, maxW: .60 }); p.text('RAVENNE', .27, .21, .07, { color: N, font: fr, weight: 700, spacing: .1, maxW: .5 }); p.text(t.sponsors[2], -1.02, .22, .06, { color: B, font: fr, weight: 700, spacing: .1 });
  });
  P.wing((p) => { p.all(N); for (const s of [1, -1]) { p.poly(F, [[s * .97, 2.3], [s * .7, 2.3], [s * .7, 3], [s * .97, 3]]); mosaic(p, s > 0 ? .74 : -.5, s > 0 ? .5 : -.74, 2.36, 2.98, () => .5, 51); p.text('RAVENNE', s * .33, 2.79, .045, { color: B, font: fr, weight: 700, spacing: .1 }); } });
  P.rearFront((p) => { p.all(F); p.text(t.sponsors[0], 0, .10, .08, { color: N, weight: 800, spacing: .06 }); p.rect2(N, -1, 1, .2, .5); p.text(t.sponsors[1], 0, .32, .08, { color: F, weight: 800, spacing: .1 }); });
  P.rearBack((p) => { p.all(F); p.text('RAVENNE', 0, .095, .10, { color: '#ffffff', font: fr, weight: 700, spacing: .16 }); p.rect2(N, -1, 1, .2, .5); p.text(t.sponsors[0], 0, .32, .065, { color: B, weight: 800, spacing: .1 }); });
  P.rearEnd((p) => { p.all(N); mosaic(p, -1.7, -2.45, .26, .98, (z, g) => (Math.hypot(z + 2.08, g - .62) < .24 ? 0 : .9), 5); p.poly(N, [[-1.8, 1], [-1.8, 1], [-1.8, 1]]); p.circle(F, -2.08, .64, .17); p.logo('ravenne', -2.08, .64, .17, { primary: '#fff', secondary: '#fff', accent: N }); });
  P.frontEnd((p) => { p.all(F); p.rect2(N, 3, 2, 0, .1); });
  P.halo((p) => { p.all(N); p.rect2(F, 0, .16, 0, 1); });
  series(P, B, F);
  P.numbers({ color: '#ffffff', font: fr, weight: 700, z: 2.17, h: .12 }, { color: '#ffffff', font: fr, weight: 700 });
};

/** GRAPHEN — bare metal: brushed silver over exposed carbon, a hexagonal lattice coming apart, one live green edge */
const graphen: Design = (P, t) => {
  const S = t.primary, K = CARBON, G = t.accent, D = '#3a4148';
  P.swatches({ halo: K, suit: D, glove: G, belt: G, camB: G, primary: S, headrest: K });
  const hex = (p: Pen, z: number, g: number, r: number, col: string, line?: string) => { const pts: P2[] = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; pts.push([z + Math.cos(a) * r, g + Math.sin(a) * r]); } if (line) { pts.push(pts[0], pts[1]); p.line(line, .006, pts); } else p.poly(col, pts); };
  const lattice = (p: Pen, z0: number, z1: number, g0: number, g1: number, dens: (z: number, g: number) => number, seed: number) => { const r = .052, w = r * Math.sqrt(3), R = rng(seed); let row = 0; for (let g = g0; g < g1; g += r * 1.5, row++) for (let z = z0 - (row % 2 ? w / 2 : 0); z > z1; z -= w) { const d = dens(z, g), q = R(); if (q < d) hex(p, z, g, r * .93, K); else if (q < d + .16 && d > .02) hex(p, z, g, r * .80, '', D); else if (q > .992 && d > .05) hex(p, z, g, r * .8, G); } };
  const brush = (p: Pen) => { const R = rng(9); for (let i = 0; i < 120; i++) { p.rect2(`rgba(${i % 2 ? '255,255,255' : '40,46,54'},.05)`, 3, -2.2, -.35 + R() * 1.4, -.35 + R() * 1.4); if (i > 40) break; } };
  P.mono((p) => { p.all(S); brush(p); p.band(K, 3, -.3, (z) => .24 + .05 * Math.max(0, 1.8 - z), () => .7); p.curve(G, .012, 3, -.3, (z) => .234 + .05 * Math.max(0, 1.8 - z)); p.rect2(K, 3, 2.80, -.01, .7); p.rect2(G, 2.80, 2.775, -.01, .24); p.text(t.sponsors[0], .92, .215, .05, { color: '#14171b', weight: 900, spacing: .12 }); p.text(t.sponsors[1], 1.0, .43, .05, { color: S, weight: 800, spacing: .06 }); });
  P.cover((p) => { p.all(S); brush(p); lattice(p, -.40, -2.1, -.34, .72, (z, g) => Math.min(1, Math.max(0, (-.62 - z + (g - .2) * .5) / .95)), 71); p.text('GRAPHEN', -.52, .20, .075, { color: '#14171b', weight: 900, spacing: .04, maxW: .52 }); });
  P.pod((p) => { p.all(S); brush(p); lattice(p, .1, -1.55, -.05, 1, (z, g) => Math.min(1, Math.max(0, (-.10 - z + (g - .45) * .7) / .95)), 73); p.band(K, .8, -1.6, () => .765, () => 1); p.rect2(G, .8, -1.6, .752, .766); p.text(t.sponsors[2], .20, FLANK + .005, .095, { color: '#14171b', weight: 900, stretch: 1.05, maxW: .76 }); p.logo('graphen', .22, .22, .17, { primary: '#14171b', secondary: K, accent: '#14171b' }); });
  P.wing((p) => { p.all(K); for (const s of [1, -1]) { p.rect2(G, s * .97, s * .90, 2.3, 3); p.rect2(S, s * .88, s * .62, 2.3, 3); p.text('GRAPHEN', s * .37, 2.79, .05, { color: S, weight: 900, spacing: .05 }); } });
  P.rearFront((p) => { p.all(S); p.text(t.sponsors[2], 0, .10, .085, { color: '#14171b', weight: 900 }); p.rect2(K, -1, 1, .2, .5); p.text(t.sponsors[0], 0, .32, .09, { color: G, weight: 900, spacing: .1 }); });
  P.rearBack((p) => { p.all(K); p.text('GRAPHEN', 0, .095, .115, { color: S, weight: 900, stretch: 1.1, spacing: .05 }); p.rect2(G, -1, 1, .188, .204); p.rect2(S, -1, 1, .204, .5); p.text(t.sponsors[2], 0, .32, .07, { color: '#14171b', weight: 900 }); });
  P.rearEnd((p) => { p.all(S); lattice(p, -1.7, -2.5, .24, 1, (z) => Math.min(1, Math.max(0, (-1.9 - z) / .4)), 75); p.rect2(G, -1.6, -2.5, .955, 1); });
  P.frontEnd((p) => { p.all(K); p.rect2(G, 3, 2, .0, .075); });
  P.halo((p) => { p.all(K); p.rect2(G, 0, 1, .88, 1); });
  series(P, S, G);
  P.numbers({ color: '#14171b' }, { color: G });
};

/** ZURI — a long straight in woven gold: road down the spine, stepped cloth pattern along the sill */
const zuri: Design = (P, t) => {
  const E = t.primary, G = t.secondary, C = t.accent, K = '#0d1512', D = '#073d21', T = '#b8431c';
  P.swatches({ halo: G, suit: E, glove: G, belt: G, camB: G, accent: G });
  /** kente-like stepped weave */
  const weave = (p: Pen, z0: number, z1: number, g0: number, g1: number) => {
    const h = g1 - g0, w = h * .95, d = Math.sign(z1 - z0), n = Math.ceil(Math.abs(z1 - z0) / w);
    p.rect2(K, z0, z1, g0 - .012, g1 + .012);
    for (let i = 0; i < n; i++) { const a = z0 + d * w * i, cell = (x0: number, x1: number, y0: number, y1: number, c: string) => p.rect2(c, a + d * w * x0, a + d * w * x1, g0 + h * y0, g0 + h * y1);
      if (i % 2) { cell(0, 1, 0, 1, G); for (let k = 0; k < 4; k++) cell(k * .125, 1 - k * .125, k * .125, 1 - k * .125, [G, K, C, T][k]); } else { for (let k = 0; k < 5; k++) cell(.04, .96, k * .2 + .02, k * .2 + .18, [G, E, C, E, G][k]); cell(.42, .58, 0, 1, K); } }
  };
  P.mono((p) => {
    p.all(E); p.band(K, 3, -.3, () => -.01, (z) => .012 + .040 * Math.max(0, 2.95 - z)); p.band(G, 3, -.3, (z) => .012 + .040 * Math.max(0, 2.95 - z), (z) => .026 + .058 * Math.max(0, 2.95 - z));
    if (p.name !== 'num') for (let i = 0; i < 12; i++) p.rect2(C, 1.98 - i * .13, 1.91 - i * .13, -.01, .004);
    weave(p, 2.62, -.3, .315, .375); p.rect2(D, 3, -.3, .40, .7); p.text('ZURI', .92, .24, .060, { color: C, weight: 900, stretch: 1.3 }); p.text(t.sponsors[1], 1.0, .48, .05, { color: G, weight: 900, spacing: .06 });
  });
  P.cover((p) => {
    p.all(E); p.band(K, .1, -2.1, () => -.4, (z) => .055 - .03 * z); p.band(G, .1, -2.1, (z) => .055 - .03 * z, (z) => .085 - .045 * z);
    p.poly(G, [[-1.05, .7], [-1.42, .1], [-1.72, .1], [-1.35, .7]]); p.poly(C, [[-1.38, .7], [-1.75, .1], [-1.80, .1], [-1.43, .7]]);
    p.logo('zuri', -.52, .30, .20, { primary: C, secondary: G, accent: G });
  });
  P.pod((p) => {
    p.all(E); p.poly(G, [[-.34, -.02], [-.72, -.02], [-1.28, 1], [-.90, 1]]); p.poly(C, [[-.75, -.02], [-.81, -.02], [-1.37, 1], [-1.31, 1]]); p.poly(D, [[-.81, -.02], [-1.7, -.02], [-1.7, 1], [-1.37, 1]]);
    weave(p, .8, -1.6, .70, .775); p.rect2(K, .8, -1.6, .79, 1);
    p.text(t.sponsors[0], .16, FLANK - .03, .115, { color: C, weight: 900, stretch: 1.1, maxW: .66 }); p.text(t.sponsors[2], .14, .22, .085, { color: G, weight: 900 });
  });
  P.wing((p) => { p.all(E); p.rect2(K, -.22, .22, 2.3, 3); for (const s of [1, -1]) { p.rect2(G, s * .22, s * .25, 2.3, 3); weave(p, s * .97, s * .82, 2.4, 2.95); p.text('ZURI', s * .52, 2.80, .062, { color: C, weight: 900, stretch: 1.4 }); } });
  P.rearFront((p) => { p.all(G); p.text(t.sponsors[1], 0, .10, .10, { color: D, weight: 900 }); p.rect2(E, -1, 1, .2, .5); p.text(t.sponsors[0], 0, .32, .09, { color: G, weight: 900 }); });
  P.rearBack((p) => { p.all(G); p.text('ZURI', 0, .095, .12, { color: D, weight: 900, stretch: 1.7, spacing: .06 }); p.rect2(E, -1, 1, .2, .5); weave(p, -.5, .5, .39, .44); p.text(t.sponsors[0], 0, .29, .07, { color: C, weight: 900 }); });
  P.rearEnd((p) => { p.all(E); p.poly(G, [[-1.86, .2], [-2.12, 1.1], [-2.30, 1.1], [-2.04, .2]]); p.poly(C, [[-2.07, .2], [-2.33, 1.1], [-2.36, 1.1], [-2.10, .2]]); weave(p, -1.7, -2.5, .40, .455); });
  P.frontEnd((p) => { p.all(G); weave(p, 2.9, 2.3, .06, .12); });
  P.halo((p) => { p.all(K); p.rect2(G, 0, 1, .84, 1); });
  series(P, C, G);
  P.numbers({ color: C, z: 2.28 }, { color: G });
};

const DESIGNS: Record<string, Design> = { valdren, solveig, aurelio, mirae, noctis, kestrel, tidewater, ravenne, graphen, zuri };

/** roughness, metalness, clearcoat per paint finish */
export const FINISH: Record<TeamDef['finish'], [number, number, number]> = { gloss: [.26, .0, 1], matte: [.50, .12, .12], metallic: [.32, .62, 1], chrome: [.10, .90, 1] };

/** helmets: five layouts, picked by driver, in the driver's two colours */
function helmet(P: Painter, s: 0 | 1, d: DriverDef, t: TeamDef) {
  const [A, B] = d.helmet, k = (d.number * 7 + d.code.charCodeAt(0)) % 5, ink = mixHex(A, '#101216', .82);
  P.helmet(s, (p) => {
    p.all(A);
    if (k === 0) { p.rect2(B, -.34, .34, 2, -2); p.rect2(ink, -.42, -.34, 2, -2); p.rect2(ink, .34, .42, 2, -2); p.rect2(B, -4, 4, -.55, -2); }
    else if (k === 1) for (let i = -4; i < 5; i++) p.poly(i % 2 ? B : A, [[i * .8, -1.2], [i * .8 + .8, -1.2], [i * .8 + 1.5, 1.6], [i * .8 + .7, 1.6]]);
    else if (k === 2) { p.rect2(B, -4, 4, .72, .30); p.rect2(ink, -4, 4, .30, .22); p.rect2(B, -4, 4, -.62, -2); for (let i = 0; i < 12; i++) p.poly(B, [[-Math.PI + i * .5236, 1.6], [-Math.PI + i * .5236 + .26, 1.6], [-Math.PI + i * .5236 + .13, .95]]); }
    else if (k === 3) { p.poly(B, [[-4, 1.0], [0, .55], [4, 1.0], [4, 2], [-4, 2]]); p.poly(B, [[-4, -.1], [0, -.75], [4, -.1], [4, -2], [-4, -2]]); p.line(ink, .05, [[-4, .92], [0, .47], [4, .92]]); }
    else { p.rect2(p.lin(0, 1.6, 0, -1.2, [[0, B], [.45, A], [.7, A], [1, B]]), -4, 4, 2, -2); for (const q of [-1, 1]) p.poly(ink, [[q * 1.2, .9], [q * 2.5, .5], [q * 3.2, .5], [q * 2.2, .95]]); }
    const c = k === 0 || k === 2 ? ink : B; // code + number on the sides
    for (const q of [-1, 1]) { p.text(String(d.number), q * 2.05, .02, .42, { color: k === 1 ? ink : c, weight: 900, italic: true, stroke: A }); }
    p.text(d.code, Math.PI - .55, -.1, .28, { color: c, weight: 900, stroke: A }); p.logo(t.id, 0, .98, .5, { primary: t.ui, secondary: t.secondary, accent: t.accent }, ink);
  });
}

/** paints one team atlas; `drivers` are the two seats (names on the car follow the session, not the table) */
/** `bare`: without the painted joints, screws and louvres, for the model that really has them (hero/) */
export function paintTeam(c: CanvasRenderingContext2D, size: number, t: TeamDef, drivers: DriverDef[], bare = false) {
  c.save(); c.fillStyle = t.primary; c.fillRect(0, 0, size, size);
  const P = new Painter(c, size, t, drivers, bare);
  (DESIGNS[t.id] ?? valdren)(P, t);
  if (!bare) hardware(P, t.secondary);
  helmet(P, 0, drivers[0] ?? t.drivers[0], t); helmet(P, 1, drivers[1] ?? t.drivers[1], t);
  c.restore();
}

/** steering-wheel display: static frame (top half) plus the digit strip "N1234567890" that the shader picks live values from */
export function dashCanvas(): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256; const c = cv.getContext('2d')!;
  c.fillStyle = '#04060a'; c.fillRect(0, 0, 1024, 256);
  const F = (w: number, s: number) => `${w} ${s}px ${LATIN}`;
  c.fillStyle = '#0c1826'; c.fillRect(8, 24, 132, 180 - 76); c.fillRect(272, 24, 132, 180 - 76);
  c.fillStyle = '#8fdcff'; c.font = F(800, 17); c.textAlign = 'left'; c.fillText('KM/H', 16, 122); c.fillText('LAP', 280, 46); c.fillText('BATT %', 280, 122);
  c.strokeStyle = '#2f5476'; c.lineWidth = 3; c.strokeRect(148, 24, 116, 104);
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = F(900, 92); 'N1234567890'.split('').forEach((s, i) => c.fillText(s, 72 * i + 36, 196));
  return cv;
}
void FL;
