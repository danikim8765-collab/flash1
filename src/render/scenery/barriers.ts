import { loopDelta, mod } from '../../core/math';
import type { Track } from '../../track/track';
import type { ThemeId } from '../../track/circuits';
import { AD_COUNT } from './atlas';
import { Face, type Geo, type Rect } from './geo';
import type { Stage } from './stage';

export const enum Wall { None = 0, Armco = 1, Concrete = 2, /** a knee-high wall of pale stone along a shore: the water stays in view */ Parapet = 3 }
export const enum Pad { None = 0, TecPro = 1, Tyres = 2, /** tyres wrapped in tarpaulin: `wrap` paints the blocks, Sheet leaves them white */ Wrap = 3, Sheet = 4 }

/** a barrier as a row of points; `ox oz` points away from the road */
export interface Line { side: 1 | -1; x: Float32Array; y: Float32Array; z: Float32Array; ox: Float32Array; oz: Float32Array }
/** Barrier line of one side, sampled like the track. Everything that hangs on or stands behind the barrier uses it. */
export class Edge {
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  /** outward unit normal */
  readonly ox: Float32Array; readonly oz: Float32Array;
  readonly kind: Uint8Array; readonly pad: Uint8Array; readonly fence: Uint8Array;
  /** sponsor boards here: 1 none, 2 on both faces, because another piece of road sees the back */
  bare: Uint8Array | null = null;
  readonly n: number;
  constructor(readonly track: Track, readonly side: 1 | -1) {
    const n = (this.n = track.n), w = side > 0 ? track.wallL : track.wallR;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.ox = new Float32Array(n); this.oz = new Float32Array(n);
    this.kind = new Uint8Array(n).fill(track.def.street ? Wall.Concrete : Wall.Armco); this.pad = new Uint8Array(n); this.fence = new Uint8Array(n).fill(track.def.street ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const d = side * w[i];
      this.x[i] = track.x[i] + track.lx[i] * d; this.z[i] = track.z[i] + track.lz[i] * d;
      this.y[i] = track.survey ? track.topAt(i, d) : track.y[i] + track.bankOffset(track.bank[i], d);
    }
    for (let i = 0; i < n; i++) { // normal of the barrier line itself (it is not parallel to the road where run-off opens up)
      const a = (i + n - 1) % n, b = (i + 1) % n;
      let tx = this.x[b] - this.x[a], tz = this.z[b] - this.z[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      this.ox[i] = side * tz; this.oz[i] = -side * tx;
      if (l < 0.6) { this.ox[i] = side * track.lx[i]; this.oz[i] = side * track.lz[i]; }
    }
  }
  /** yaw of something standing here and looking at the road */
  yaw(i: number) { return Math.atan2(-this.ox[i], -this.oz[i]); }
  set(arr: Uint8Array, s0: number, s1: number, v: number) { const t = this.track, c = Math.round(mod(s1 - s0, t.length) / t.ds), a = t.idx(s0); for (let k = 0; k <= c; k++) arr[(a + k) % this.n] = v; }
}

/** quad strip segment i→j on an edge between two profile points (outward offset, height) */
function seg(g: Geo, e: Line, i: number, j: number, o0: number, y0: number, o1: number, y1: number, t?: Rect) {
  const a = e.side > 0 ? i : j, b = e.side > 0 ? j : i;
  g.quad(e.x[a] + e.ox[a] * o0, e.y[a] + y0, e.z[a] + e.oz[a] * o0, e.x[b] + e.ox[b] * o0, e.y[b] + y0, e.z[b] + e.oz[b] * o0,
    e.x[b] + e.ox[b] * o1, e.y[b] + y1, e.z[b] + e.oz[b] * o1, e.x[a] + e.ox[a] * o1, e.y[a] + y1, e.z[a] + e.oz[a] * o1, t);
}
const back = (g: Geo, e: Line, i: number, j: number, o: number, y0: number, y1: number, o1 = o) => {
  const a = e.side > 0 ? j : i, b = e.side > 0 ? i : j;
  g.quad(e.x[a] + e.ox[a] * o, e.y[a] + y0, e.z[a] + e.oz[a] * o, e.x[b] + e.ox[b] * o, e.y[b] + y0, e.z[b] + e.oz[b] * o,
    e.x[b] + e.ox[b] * o1, e.y[b] + y1, e.z[b] + e.oz[b] * o1, e.x[a] + e.ox[a] * o1, e.y[a] + y1, e.z[a] + e.oz[a] * o1);
};

export interface BarrierStyle { concrete: string; stripe: string; belt: string; belt2: string; armco: string; /** painted rail instead of bare zinc */ painted?: boolean; /** posts of the catch fence */ post?: string; /** colours of wrapped tyre walls, block by block */ wrap?: string[] }
export const STYLE: Record<ThemeId, BarrierStyle> = {
  river: { concrete: '#ddd8cb', stripe: '#1f7a63', belt: '#e8694a', belt2: '#f7f4ea', armco: '#c0c8c4' },
  coast: { concrete: '#e9e4d8', stripe: '#1f7f95', belt: '#e2572b', belt2: '#f7f3ea', armco: '#c3c8cb', wrap: ['#17789a', '#f7f3ea', '#e2572b', '#f7f3ea'] },
  airfield: { concrete: '#d3d5d2', stripe: '#1f4fa3', belt: '#1f4fa3', belt2: '#f2f4f5', armco: '#b6bcc0' },
  city: { concrete: '#b9bcc4', stripe: '#c93a30', belt: '#1d54ff', belt2: '#f4f6ff', armco: '#b7bcc4' },
  forest: { concrete: '#c9cac4', stripe: '#d8351f', belt: '#d8351f', belt2: '#f3f3ee', armco: '#aeb4b2' },
  desert: { concrete: '#d9c3a0', stripe: '#177a7d', belt: '#177a7d', belt2: '#f1e3c6', armco: '#c4b8a6' },
  ardennes: { concrete: '#cfd0cb', stripe: '#c5281f', belt: '#c5281f', belt2: '#e8b41e', armco: '#b3b8b8' },
  paulista: { concrete: '#c3c4bc', stripe: '#e8e8df', belt: '#038460', belt2: '#08745c', armco: '#aab6b6', painted: true, post: '#293937', wrap: ['#077959', '#f8f4e9', '#eab92a', '#f8f4e9'] },
  satoyama: { concrete: '#d6d5ce', stripe: '#eeeee9', belt: '#f4f4f0', belt2: '#ece9df', armco: '#e6e9e8', painted: true, post: '#26332f', wrap: ['#c2352c', '#f1f1ec', '#1f7a4c', '#f1f1ec'] },
};

/** one length of steel rail, i → j, with the post it starts at */
export function armco(g: Geo, e: Line, i: number, j: number, off: number, sty: BarrierStyle, low: boolean) {
  const beams = low ? 2 : 3, h = low ? 0.42 : 0.29;
  for (let b = 0; b < beams; b++) {
    const y = 0.16 + b * (h + 0.015);
    if (low) { g.paint(sty.armco, 0.5, sty.painted ? 0.08 : 0.55, 0, 0.5).ao(0.55, 1); seg(g, e, i, j, off + 0.03, y, off + 0.03, y + h); }
    else {
      g.paint(sty.armco, 0.42, sty.painted ? 0.08 : 0.6, 0, 0.6).ao(0.6, 0.95); seg(g, e, i, j, off + 0.09, y, off + 0.02, y + h * 0.36);
      g.ao(1, 0.72); seg(g, e, i, j, off + 0.02, y + h * 0.36, off + 0.06, y + h * 0.55);
      g.ao(0.8, 1.05); seg(g, e, i, j, off + 0.06, y + h * 0.55, off + 0.04, y + h);
    }
  }
  g.paint('#7d8284', 0.7, 0.3).ao(0.6, 0.9); back(g, e, i, j, off + 0.12, 0.1, 1.06);
  // post
  g.paint('#6c7173', 0.7, 0.4).ao(0.7, 1);
  g.frame(e.x[i], e.y[i], e.z[i], Math.atan2(-e.ox[i], -e.oz[i])); g.box(0, -0.5, -off - 0.17, 0.12, 1.62, 0.12, low ? 7 : 31); g.frame(0, 0, 0);
}

/** which stretches get which protection: tyres / TecPro where cars arrive fast */
export function planPads(edges: Record<1 | -1, Edge>, track: Track) {
  if (track.survey) return;
  let q = 0;
  for (const z of track.brakeZones) {
    const c = track.corners[z.corner], e = edges[-c.dir as 1 | -1];
    const drop = z.vIn - z.vOut;
    if (drop < 16) continue;
    e.set(e.pad, c.s0 - 14, c.s0 + Math.min(80, loopDelta(c.s1, c.s0, track.length) + 12), q++ % 2 ? Pad.Tyres : Pad.TecPro);
  }
}

export async function buildBarriers(st: Stage, edges: Record<1 | -1, Edge>, theme: ThemeId, breathe: () => Promise<void>) {
  const { track, spec, atlas } = st, n = track.n, sty = STYLE[theme], base = Math.max(1, Math.round(spec.step / track.ds)), low = spec.tier === 'low', rng = st.site.rng;
  const white = atlas.get('white');
  for (const side of track.sides) {
    const e = edges[side];
    // curvature of the barrier line decides the segment length
    let i = 0, uFence = 0, sinceAd = 0, ad = rng.int(0, AD_COUNT - 1), adRun = 0, adTotal = 0;
    while (i < n) {
      let step = base;
      const c0 = (i + n - 1) % n, c1 = (i + base * 2) % n, bend = Math.abs(e.ox[c0] * e.oz[c1] - e.oz[c0] * e.ox[c1]);
      if (bend < 0.012 && !e.pad[i]) step = base * 2; else if (bend > 0.35) step = Math.max(1, base >> 1);
      step = Math.min(step, n - i);
      for (let k = 1; k <= step; k++) { const q = (i + k) % n; if (e.kind[q] !== e.kind[i] || e.pad[q] !== e.pad[i]) { step = k; break; } }
      const j = (i + step) % n, kind = e.kind[i], len = Math.hypot(e.x[j] - e.x[i], e.z[j] - e.z[i]), g = st.nearAt(i * track.ds);
      g.frame(0, 0, 0);
      const pad = e.pad[i], off = pad ? 1.35 : 0;
      if (kind === Wall.Armco) {
        armco(g, e, i, j, off, sty, low);
        sinceAd += len;
      } else if (kind === Wall.Parapet) {
        const H = 0.32, q = Math.floor((i * track.ds) / 6) % 2;
        g.paint('#d9ccb2', 0.92, 0, 0, 1).tint(q ? 1 : 0.95).ao(0.62, 0.98); seg(g, e, i, j, 0, -0.4, 0, H);
        g.paint('#f4eee0', 0.8, 0, 0, 0.5).ao(1, 1); seg(g, e, i, j, -0.05, H, -0.05, H + 0.08); seg(g, e, i, j, -0.05, H + 0.08, 0.42, H + 0.08);
        g.paint('#cfc1a5', 0.92).ao(0.5, 0.9); back(g, e, i, j, 0.38, -1.4, H + 0.08);
        // whitewashed stones on the coping, the rhythm of a corniche road
        if (!low || (i / step) % 2 < 1) { g.frame(e.x[i], e.y[i], e.z[i], e.yaw(i)); g.paint('#fbf8f0', 0.75, 0, 0, 0.5).ao(0.9, 1); g.box(0, H + 0.05, -0.18, 0.5, 0.2, 0.42, low ? Face.F | Face.L | Face.R | Face.T : Face.NoBottom); g.frame(0, 0, 0); }
        sinceAd += len;
      } else if (kind === Wall.Concrete) {
        const H = 1.08;
        // painted face: runs of boards of the same sponsor, bare concrete between
        const adLen = 8;
        let rect: Rect = white, painted = false;
        if (adRun > 0 && !pad) { painted = true; }
        else if (sinceAd > (theme === 'city' ? 14 : 22) && !pad && len > 3) { adRun = adTotal = rng.int(3, 6) * adLen; ad = (ad + rng.int(1, 9)) % AD_COUNT; sinceAd = 0; painted = true; }
        if (painted) {
          // cut the segment at board edges so that every board shows its sponsor exactly once, also through corners
          const p0 = adTotal - adRun, L = (f: number, arr: Float32Array) => arr[i] + (arr[j] - arr[i]) * f;
          for (let p = p0; p < p0 + len - 1e-3;) {
            const edge = Math.min(p0 + len, (Math.floor(p / adLen + 1e-4) + 1) * adLen), f0 = (p - p0) / len, f1 = (edge - p0) / len, q0 = Math.max(0, p / adLen - Math.floor(p / adLen + 1e-4)), q1 = Math.min(1, q0 + (edge - p) / adLen), a = side > 0 ? f0 : f1, b = side > 0 ? f1 : f0;
            const over = p >= adTotal - 1e-3;
            if (over) { rect = white; g.paint(sty.concrete, 0.88, 0, 0, 1).ao(0.7, 0.95); }
            else { rect = side > 0 ? atlas.part(`ad${ad}`, q0, 0, q1, 1) : atlas.part(`ad${ad}`, 1 - q1, 0, 1 - q0, 1); g.paint('#ffffff', 0.55, 0, 0, 0.55).ao(0.82, 1); }
            g.quad(L(a, e.x), L(a, e.y) + 0.1, L(a, e.z), L(b, e.x), L(b, e.y) + 0.1, L(b, e.z), L(b, e.x), L(b, e.y) + H - 0.02, L(b, e.z), L(a, e.x), L(a, e.y) + H - 0.02, L(a, e.z), rect);
            p = edge;
          }
          g.paint(sty.concrete, 0.85).ao(0.5, 0.7); seg(g, e, i, j, 0, -0.5, 0, 0.1);
          adRun -= len; if (adRun <= 0) sinceAd = 0;
        } else {
          g.paint(sty.concrete, 0.88, 0, 0, 1).ao(0.5, 0.95); seg(g, e, i, j, off, -0.5, off, 0.72);
          g.paint(sty.stripe, 0.6, 0, 0, 0.6).ao(1, 1); seg(g, e, i, j, off, 0.72, off, 0.88);
          g.paint(sty.concrete, 0.88, 0, 0, 0.9); seg(g, e, i, j, off, 0.88, off, H);
          sinceAd += len;
        }
        g.paint(sty.concrete, 0.9, 0, 0, 0.8).tint(1.06).ao(1, 1); seg(g, e, i, j, off, H, off + 0.32, H);
        g.paint(sty.concrete, 0.9).ao(0.55, 0.9); back(g, e, i, j, off + 0.32, -0.5, H);
      }
      if (pad === Pad.TecPro && kind) {
        const cnt = Math.max(1, Math.round(len / 1.5));
        for (let k = 0; k < cnt; k++) for (const row of low ? [0] : [0, 1]) {
          const f = (k + 0.5 + row * 0.5) / cnt; if (f > 1) continue;
          const x = e.x[i] + (e.x[j] - e.x[i]) * f, y = e.y[i] + (e.y[j] - e.y[i]) * f, z = e.z[i] + (e.z[j] - e.z[i]) * f;
          g.frame(x, y, z, e.yaw(i)); g.paint((k + row) % 2 ? sty.belt2 : sty.belt, 0.62, 0, 0, 0.6).ao(0.62, 1.02);
          g.box(0, -0.3, -0.36 - row * 0.66, len / cnt * 0.97, 1.42, 0.6, row ? 16 : 23);
        }
        g.frame(0, 0, 0);
      } else if (pad === Pad.Tyres && kind) {
        const w = low ? 1.3 : 0.66, cnt = Math.max(1, Math.round(len / w)), ty = atlas.get('tyres');
        for (let k = 0; k < cnt; k++) for (const row of low ? [0] : [0, 1]) {
          const f = (k + 0.5) / cnt, x = e.x[i] + (e.x[j] - e.x[i]) * f, y = e.y[i] + (e.y[j] - e.y[i]) * f, z = e.z[i] + (e.z[j] - e.z[i]) * f;
          g.frame(x, y, z, e.yaw(i)); g.paint((k + row) % 7 === 3 ? '#ffffff' : '#c8c8c8', 0.9, 0, 0, 0.4).ao(0.75, 1);
          g.cyl(0, 0, -0.42 - row * 0.64, w / 2, w / 2, 1.16, low ? 5 : 6, true, ty);
        }
        // conveyor belt in front, alternating colours
        g.frame(0, 0, 0); g.paint((i >> 2) % 2 ? sty.belt : sty.belt2, 0.6, 0, 0, 0.8).ao(0.8, 1); seg(g, e, i, j, 0.05, 0.25, 0.05, 1.05);
        g.tint(0.7); seg(g, e, i, j, 0.05, 1.05, 0.12, 1.07);
      }
      if (pad >= Pad.Wrap && kind) { // stacks of tyres under tarpaulin: one soft block after the other, a little uneven, tied down at the foot
        const blk = 2.4, q0 = Math.floor((i * track.ds) / blk), cnt = Math.max(1, Math.round(len / blk));
        for (let k = 0; k < cnt; k++) {
          const c = q0 + k, f = (k + 0.5) / cnt, sag = ((c * 7919) % 5) * 0.03, x = e.x[i] + (e.x[j] - e.x[i]) * f, y = e.y[i] + (e.y[j] - e.y[i]) * f, z = e.z[i] + (e.z[j] - e.z[i]) * f, h = (kind === Wall.Parapet ? 0.7 : 1.24) - sag, wd = (len / cnt) * 0.5 - 0.02;
          g.frame(x, y, z, e.yaw(i)); g.paint(pad === Pad.Wrap && sty.wrap ? sty.wrap[(c >> 1) % sty.wrap.length] : (c * 31) % 4 ? '#e9e8e2' : '#d5d5cf', 0.66, 0, 0, 0.9).ao(0.66, 1);
          g.quad(-wd, -0.25, 0.02, wd, -0.25, 0.02, wd - 0.05, h - 0.22, -0.02 - sag, -wd + 0.05, h - 0.22, -0.02 - sag); g.ao(1, 1.04); g.quad(-wd + 0.05, h - 0.22, -0.02 - sag, wd - 0.05, h - 0.22, -0.02 - sag, wd - 0.12, h, -0.3, -wd + 0.12, h, -0.3); g.quad(-wd + 0.12, h, -0.3, wd - 0.12, h, -0.3, wd - 0.1, h - 0.06, -1.2, -wd + 0.1, h - 0.06, -1.2);
        }
        g.frame(0, 0, 0);
      }
      if (e.fence[i] && kind) {
        const o = off + 0.2, top = 3.9, y0 = kind === Wall.Concrete ? 1.05 : 1.0, u1 = uFence + len, X = (q: number) => e.x[q] + e.ox[q] * o, Z = (q: number) => e.z[q] + e.oz[q] * o;
        st.fence(i * track.ds, X(i), e.y[i], Z(i), X(j), e.y[j], Z(j), top, uFence, u1, y0);
        uFence = u1 % 64;
        // posts: the rhythm that makes speed visible
        const posts = Math.max(1, Math.round(len / 5));
        for (let k = 0; k < posts; k++) {
          const f = k / posts, x = X(i) + (X(j) - X(i)) * f, y = e.y[i] + (e.y[j] - e.y[i]) * f, z = Z(i) + (Z(j) - Z(i)) * f;
          g.frame(x, y, z, e.yaw(i)); g.paint(sty.post ?? '#5f666e', 0.6, sty.post ? 0.15 : 0.5, 0, 0.4).ao(0.8, 1);
          g.box(0, 0.2, -0.08, 0.1, top - 0.1, 0.12, 15);
          if (!low) g.quad(0.04, top + 0.05, -0.05, -0.04, top + 0.05, -0.05, -0.04, top + 0.55, -0.42, 0.04, top + 0.55, -0.42).quad(-0.04, top + 0.05, -0.05, 0.04, top + 0.05, -0.05, 0.04, top + 0.55, -0.42, -0.04, top + 0.55, -0.42);
        }
        g.frame(0, 0, 0); g.paint(sty.post ?? '#8b929a', 0.5, sty.post ? 0.15 : 0.5, 0, 0.3).ao(1, 1);
        const lo = side > 0 ? i : j, hi = side > 0 ? j : i;
        g.quad(X(lo), e.y[lo] + top, Z(lo), X(hi), e.y[hi] + top, Z(hi), X(hi), e.y[hi] + top + 0.07, Z(hi), X(lo), e.y[lo] + top + 0.07, Z(lo));
      }
      i += step;
      if ((i & 255) < step) await breathe();
    }
  }
}

/** free-standing sponsor boards behind Armco, in groups */
export function buildBoards(st: Stage, edges: Record<1 | -1, Edge>, theme: ThemeId) {
  const { track, spec, atlas } = st, rng = st.site.rng, L = track.length, low = spec.tier === 'low';
  if (track.def.street) return;
  for (const side of track.sides) {
    const e = edges[side];
    let s = rng.range(0, 30);
    while (s < L - 12) {
      const i0 = track.idx(s), bend = Math.abs(track.kappa[i0]), group = rng.int(2, bend > 0.004 ? 6 : 4), ad = rng.int(0, AD_COUNT - 1), alt = (ad + rng.int(1, 12)) % AD_COUNT, len = bend > 0.012 ? 5.6 : 8;
      for (let q = 0; q < group; q++) {
        const i = track.idx(s), j = track.idx(s + len);
        if (e.kind[i] && e.kind[j] && !e.fence[i] && j > i && !(e.bare && (e.bare[i] === 1 || e.bare[j] === 1))) {
          const o = (e.pad[i] ? 1.35 : 0) + 0.75, a = side > 0 ? i : j, b = side > 0 ? j : i, g = st.nearAt(s), y0 = e.pad[i] ? 1.25 : 1.02, h = 0.96;
          const ax = e.x[a] + e.ox[a] * o, az = e.z[a] + e.oz[a] * o, bx = e.x[b] + e.ox[b] * o, bz = e.z[b] + e.oz[b] * o, ay = e.y[a], by = e.y[b];
          g.frame(0, 0, 0).paint('#ffffff', 0.5, 0, 0, 0.35).ao(0.92, 1);
          g.quad(ax, ay + y0, az, bx, by + y0, bz, bx, by + y0 + h, bz, ax, ay + y0 + h, az, atlas.get(`ad${q % 2 ? alt : ad}`));
          g.paint('#8f9598', 0.8).ao(0.5, 0.9);
          const k = 0.1, ox = e.ox[a] * k, oz = e.oz[a] * k;
          g.quad(bx + ox, by - 0.4, bz + oz, ax + ox, ay - 0.4, az + oz, ax + ox, ay + y0 + h, az + oz, bx + ox, by + y0 + h, bz + oz);
          if (e.bare?.[i]) { g.paint('#ffffff', 0.5, 0, 0, 0.35).ao(0.92, 1); g.quad(bx + ox * 1.2, by + y0, bz + oz * 1.2, ax + ox * 1.2, ay + y0, az + oz * 1.2, ax + ox * 1.2, ay + y0 + h, az + oz * 1.2, bx + ox * 1.2, by + y0 + h, bz + oz * 1.2, atlas.get(`ad${q % 2 ? alt : ad}`)); }
          if (!low) { g.paint('#e9ecee', 0.6).ao(1, 1); g.quad(ax, ay + y0 + h, az, bx, by + y0 + h, bz, bx + ox, by + y0 + h, bz + oz, ax + ox, ay + y0 + h, az + oz); }
          g.paint('#8f9598', 0.8).ao(0.4, 0.6); g.quad(ax, ay - 0.3, az, bx, by - 0.3, bz, bx, by + y0, bz, ax, ay + y0, az);
        }
        s += len + 0.35;
      }
      s += rng.range(low ? 40 : 18, low ? 110 : 70) * (bend > 0.004 ? 0.5 : 1);
    }
  }
}
