import { mod } from '../../core/math';
import type { ThemeId } from '../../track/circuits';
import { blankSample, Surface, type Track } from '../../track/track';
import { Face } from './geo';
import type { Stage } from './stage';

/**
 * Everything small that streams past next to the road and sells speed: marker posts, distance boards, painted run-off bars,
 * grass and stones on the verge, light studs on the city walls. Nothing here is solid, so it stays low, thin and clear of
 * the kerbs and of the strip where a car may legally put its wheels (white line + one car width).
 */
const LEGAL = 2.7;
interface Look { post: string; band: string[]; h: number; w: number; glow: number; bars: [string, string]; stones: string[]; tuft: [number, number, number][]; dense: number }
const LOOK: Record<ThemeId, Look | null> = {
  river: { post: '#f7f5ee', band: ['#1f8a70', '#e8694a'], h: 0.74, w: 0.15, glow: 0.05, bars: ['#f3eee0', '#1f8a70'], stones: ['#b9b4a6', '#a29e92'], tuft: [[0.74, 0.92, 0.56], [0.6, 0.8, 0.5], [0.92, 1, 0.6]], dense: 1.1 },
  coast: { post: '#f7f5ee', band: ['#d4552f', '#17678a'], h: 0.74, w: 0.15, glow: 0.05, bars: ['#f3eee0', '#d9643c'], stones: ['#cbb894', '#b9a684'], tuft: [[0.92, 0.9, 0.7], [0.78, 0.84, 0.6], [1.12, 1, 0.72]], dense: 1 },
  airfield: { post: '#f4f5f5', band: ['#1f4fa3', '#c5302c'], h: 0.8, w: 0.12, glow: 0.04, bars: ['#eef1f2', '#1f4fa3'], stones: ['#a39d8f', '#8e897c'], tuft: [[0.78, 0.9, 0.54], [0.64, 0.8, 0.46], [1.0, 0.98, 0.64]], dense: 0.8 },
  forest: { post: '#f4f4f2', band: ['#d1291f'], h: 0.92, w: 0.11, glow: 0.04, bars: ['#eef1ee', '#2f8a5b'], stones: ['#8d9089', '#74786f'], tuft: [[0.68, 0.78, 0.62], [0.55, 0.68, 0.52], [0.86, 0.9, 0.66]], dense: 1.25 },
  desert: { post: '#e9d7b4', band: ['#ff9a3c'], h: 0.5, w: 0.17, glow: 1.6, bars: ['#f4ead6', '#e0a63c'], stones: ['#a57f5d', '#8f6b4d', '#b89472'], tuft: [[1.05, 0.95, 0.75], [0.8, 0.75, 0.55]], dense: 0.55 },
  ardennes: { post: '#f2f2ee', band: ['#c5281f'], h: 0.86, w: 0.12, glow: 0.04, bars: ['#eef1ee', '#c5281f'], stones: ['#8d8c84', '#77766e'], tuft: [[0.7, 0.86, 0.56], [0.58, 0.74, 0.48], [0.9, 0.96, 0.62]], dense: 1.3 },
  paulista: { post: '#eeeede', band: ['#0a8857', '#ffcb15'], h: 0.84, w: 0.105, glow: 0.04, bars: ['#008663', '#eebe32'], stones: ['#af9375', '#887363'], tuft: [[0.63, 0.85, 0.38], [0.41, 0.71, 0.25], [0.92, 0.93, 0.53]], dense: 1.35 },
  satoyama: { post: '#f6f6f3', band: ['#c8372f'], h: 0.8, w: 0.11, glow: 0.04, bars: ['#f2f3f1', '#2f7d5a'], stones: ['#a99f8c', '#8f8675'], tuft: [[0.72, 0.8, 0.5], [0.6, 0.72, 0.42], [0.98, 0.92, 0.66]], dense: 1.2 },
  city: null,
};

export function buildRoadside(st: Stage, theme: ThemeId) {
  const look = LOOK[theme]; if (look) verge(st, look); else street(st);
}
const side0 = (t: Track, i: number, side: number) => (side > 0 ? { kerb: t.kerbL[i], run: t.runL[i] as Surface, wall: t.wallL[i] } : { kerb: t.kerbR[i], run: t.runR[i] as Surface, wall: t.wallR[i] });
/** grass starts behind the kerb, or on a measured road where its tarmac really ends */
const apron = (t: Track, i: number, side: number) => (t.survey ? (side > 0 ? t.apronL[i] : t.apronR[i]) : 0);
/** widest kerb within a few metres, so that posts never stand at a kerb's end */
function kerbNear(t: Track, i: number, side: number, m: number) { let k = 0; const q = Math.ceil(m / t.ds); for (let a = -q; a <= q; a += 2) k = Math.max(k, side0(t, (i + a + t.n) % t.n, side).kerb); return Math.max(k, apron(t, i, side)); }

function verge(st: Stage, look: Look) {
  const { track: t, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', L = t.length, p = blankSample();
  const grass = (i: number, side: number) => side0(t, i, side).run === Surface.Grass;
  for (const side of t.sides) {
    // ── marker posts: every 12 m on the straights, every 8 m through fast corners ──
    let n = 0;
    for (let s = 6; s < L - 4;) {
      const i = t.idx(s), k = Math.abs(t.kappa[i]), fast = k > 0.0022 && k < 0.013; const here = s; s += (fast ? 8 : 12) * (low ? 1.5 : 1); n++;
      if (site.pitSide(here, side, 24) || !grass(i, side) || k > 0.02) continue;
      const off = t.hw[i] + kerbNear(t, i, side, 10) + LEGAL; if (off > side0(t, i, side).wall - 2.5) continue;
      t.at(here, side * off, p); const g = st.nearAt(here), yaw = Math.atan2(-p.tx, -p.tz), w = look.w, h = look.h, band = look.band[n % look.band.length];
      g.frame(p.x, p.y, p.z, yaw); g.paint(look.post, 0.6, 0, 0, 0.4).ao(0.7, 1); g.box(0, -0.12, 0, w, h * 0.66 + 0.12, w * 0.55, low ? Face.F | Face.L | Face.R : Face.Sides);
      g.paint(band, 0.45, 0, look.glow, 0.1).ao(1, 1); g.box(0, h * 0.66, 0, w, h * 0.22, w * 0.55, low ? Face.F | Face.L | Face.R : Face.Sides); g.paint(look.post, 0.6, 0, 0, 0.2); g.box(0, h * 0.88, 0, w, h * 0.12, w * 0.55, Face.F | Face.L | Face.R | Face.T);
    }
    // ── painted bars across the run-off outside the corners ──
    let q = 0;
    for (let s = 0; s < L; s += low ? 7 : 4.5, q++) {
      const i = t.idx(s), e = side0(t, i, side); if (t.survey || e.run !== Surface.Runoff || site.pitSide(s, side, 24)) continue;
      const a = t.hw[i] + kerbNear(t, i, side, 4) + 0.7, b = Math.min(a + 3.6, e.wall - 1.6); if (b - a < 1) continue;
      const g = st.nearAt(s), w = 0.55, lean = 1.7, P = (ss: number, d: number): [number, number, number] => { t.at(ss, side * d, p); return [p.x, p.y + 0.028, p.z]; }, c = [P(s, a), P(s + lean, b), P(s + lean + w, b), P(s + w, a)];
      g.frame(0, 0, 0).paint(look.bars[q % 2], 0.75, 0, 0, 1).ao(1, 1); if (side > 0) g.quad(...c[0], ...c[3], ...c[2], ...c[1]); else g.quad(...c[0], ...c[1], ...c[2], ...c[3]);
    }
    // ── grass tussocks and stones between the white line and the barrier, thick near the road where they rush by ──
    const step = (low ? 3.4 : spec.tier === 'medium' ? 0.75 : 0.45) / look.dense;
    for (let s = 0; s < L; s += step) for (let row = 0; row < (low ? 1 : 2); row++) {
      const ss = mod(s + rng.range(-1.2, 1.2), L), i = t.idx(ss); if (!grass(i, side) || site.pitSide(ss, side, 24)) { rng.next(); continue; }
      const e = side0(t, i, side), a = t.hw[i] + kerbNear(t, i, side, 4) + 1.5, span = e.wall - 0.8 - a; if (span < 0.6) continue;
      const d = a + (row ? 3 + rng.next() * Math.max(0, span - 3) : Math.min(span, rng.next() * 3.2)); if (d > e.wall - 0.6) continue;
      t.at(ss, side * d, p); st.tuft(p.x, p.y, p.z, (low ? 0.38 + 0.62 * rng.next() ** 1.7 : 0.26 + 0.6 * rng.next() ** 2.6) * (d > a + 4 ? 1.35 : 1), rng.range(0, 6.28), rng.pick(look.tuft), ss, side * d);
    }
    for (let s = 0; s < L; s += low ? 24 : 9) {
      const ss = mod(s + rng.range(-4, 4), L), i = t.idx(ss); if (!grass(i, side) || site.pitSide(ss, side, 24)) continue;
      const d = t.hw[i] + kerbNear(t, i, side, 4) + LEGAL + rng.next() * 4.5; if (d > side0(t, i, side).wall - 0.9) continue; t.at(ss, side * d, p);
      const g = st.nearAt(ss), r = rng.range(0.14, 0.34), h = r * rng.range(0.5, 0.9), a0 = rng.range(0, 6); g.frame(p.x, p.y, p.z, a0); g.paint(rng.pick(look.stones), 0.95, 0, 0, 1).ao(0.7, 1);
      for (let k = 0; k < 4; k++) { const a = k * 1.5708, b = a + 1.5708, ra = r * (k % 2 ? 0.75 : 1.1), rb = r * (k % 2 ? 1.1 : 0.75); g.tri3(Math.sin(a) * ra, -0.04, Math.cos(a) * ra, Math.sin(b) * rb, -0.04, Math.cos(b) * rb, r * 0.12, h, 0); }
    }
  }
  // ── low distance boards every 100 m, on the side without the pits ──
  for (let s = 100; s < L - 40; s += 100) {
    const i = t.idx(s); let side = (-t.pit.side) as 1 | -1; if (!grass(i, side) || kerbNear(t, i, side, 14) > 0) side = -side as 1 | -1; if (!grass(i, side) || kerbNear(t, i, side, 14) > 0 || site.pitSide(s, side, 24)) continue;
    t.at(s, side * (t.hw[i] + 3.6), p); const g = st.nearAt(s), km = String(Math.round(s / 100)).padStart(2, '0'); g.frame(p.x, p.y, p.z, Math.atan2(-p.tx, -p.tz) + side * 0.12);
    g.paint('#2a2d31', 0.8).ao(1, 1); for (const x of [-0.38, 0.38]) g.box(x, -0.2, -0.03, 0.05, 0.5, 0.05, Face.Sides); g.paint('#f5f5f0', 0.6, 0, 0.05, 0.3); g.box(0, 0.24, 0, 1.0, 0.62, 0.04, Face.All);
    g.paint('#ffffff', 0.6, 0, 0.05, 0.1); g.panel(-0.22, 0.3, 0.026, 0.33, 0.5, atlas.get(`n${km[0]}`)); g.panel(0.22, 0.3, 0.026, 0.33, 0.5, atlas.get(`n${km[1]}`)); g.paint('#14161a', 0.7); g.panel(0, 0.33, 0.027, 0.07, 0.07);
  }
}

/** between the walls of a street circuit: paint on the narrow margin and light studs along the coping */
function street(st: Stage) {
  const { track: t, site, spec } = st, low = spec.tier === 'low', L = t.length, p = blankSample();
  for (const side of [1, -1] as const) {
    let q = 0;
    for (let s = 0; s < L; s += low ? 9 : 6, q++) {
      const i = t.idx(s), e = side0(t, i, side), k = kerbNear(t, i, side, 4); if (k > 0 || site.pitSide(s, side, 24)) continue;
      const a = t.hw[i] + 0.55, b = Math.min(a + 1.25, e.wall - 0.35); if (b - a < 0.5) continue;
      const g = st.nearAt(s), P = (ss: number, d: number): [number, number, number] => { t.at(ss, side * d, p); return [p.x, p.y + 0.028, p.z]; }, c = [P(s, a), P(s + 0.9, b), P(s + 1.35, b), P(s + 0.45, a)];
      g.frame(0, 0, 0).paint(q % 2 ? '#e8ecf2' : '#1fb5b0', 0.6, 0, 0.08, 1).ao(1, 1); if (side > 0) g.quad(...c[0], ...c[3], ...c[2], ...c[1]); else g.quad(...c[0], ...c[1], ...c[2], ...c[3]);
    }
    q = 0;
    for (let s = 3; s < L; s += low ? 14 : 8, q++) {
      const i = t.idx(s), e = side0(t, i, side); if (site.pitSide(s, side, 10)) continue; t.at(s, side * (e.wall + 0.13), p);
      const g = st.nearAt(s); g.frame(p.x, p.y, p.z, Math.atan2(-side * p.lx, -side * p.lz)); g.paint(q % 2 ? '#cfe9ff' : '#ffb056', 0.4, 0, 4.2, 0).ao(1, 1); g.box(0, 1.09, 0, 0.42, 0.07, 0.1, Face.F | Face.L | Face.R | Face.T);
    }
  }
}
