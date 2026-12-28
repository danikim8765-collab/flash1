/**
 * SUZUNE: a circuit laid over wooded hills beside an amusement park. Concrete terraces cut into the slopes, the long grandstand with its
 * glass box, the silver-nosed pit hall, the bridge where the lap runs over itself. Everything stands where the survey found it (src/track/survey.ts).
 * Shapes, colours and boards are our own; nobody's name or logo is copied.
 */
import { clamp, lerp, mod, smoothstep } from '../../core/math';
import { blankSample } from '../../track/track';
import { AD_COUNT } from './atlas';
import { type Edge, Pad, Wall } from './barriers';
import { standing } from './crowd';
import type { PlantSet } from './foliage';
import { Face, type Geo, type Rect } from './geo';
import { bigScreen } from './props';
import { blockOf, face, type V3 } from './silverstone';
import { Occ } from './site';
import type { Stage } from './stage';
import { countryside, park, plants } from './suzuneLand';

type Edges = Record<1 | -1, Edge>;
type Line = [d: number, h: number][];
const STEEL = '#dfe3e2', TEAL = '#1f8a7a', CONCRETE = '#b7b4a9', SLATE = '#3d444a';

/** a long building beside the straight: s along the lap, d outwards on its side, h above a base line that falls with the road */
class Along {
  private readonly p = blankSample();
  constructor(readonly st: Stage, readonly side: 1 | -1, readonly S0: number, readonly S1: number, d: number) {
    const t = st.track, L = t.length; this.y0 = t.at(mod(S0, L), side * d, this.p).y; this.y1 = t.at(mod(S1, L), side * d, this.p).y;
  }
  private readonly y0: number; private readonly y1: number;
  base(s: number) { return lerp(this.y0, this.y1, (s - this.S0) / (this.S1 - this.S0)); }
  at(s: number, d: number, h: number): V3 { const q = this.st.track.at(mod(s, this.st.track.length), this.side * d, this.p); return [q.x, this.base(s) + h, q.z]; }
  /** away from the road / along it */
  out(s: number): V3 { const q = this.st.track.at(mod(s, this.st.track.length), 0, this.p); return [this.side * q.lx, 0, this.side * q.lz]; }
  along(s: number): V3 { const q = this.st.track.at(mod(s, this.st.track.length), 0, this.p); return [q.tx, 0, q.tz]; }
  geo(s: number, d: number): Geo { const q = this.at(s, d, 0), g = this.st.cellAt(q[0], q[2]); g.frame(0, 0, 0); return g; }
  /** a section line pulled from a to b; `up` = +1 when the outside of the shape lies above a line that runs away from the road */
  pull(g: Geo, a: number, b: number, line: Line, up: 1 | -1, r?: Rect) {
    const o = this.out((a + b) / 2);
    for (let i = 0; i + 1 < line.length; i++) { const [d0, h0] = line[i], [d1, h1] = line[i + 1], nd = -(h1 - h0) * up, nh = (d1 - d0) * up; face(g, this.at(a, d0, h0), this.at(b, d0, h0), this.at(b, d1, h1), this.at(a, d1, h1), [o[0] * nd, nh, o[2] * nd], r); }
  }
  /** a flat end wall: the outline as a fan round its middle */
  end(g: Geo, s: number, line: Line, dir: 1 | -1, t = 0) {
    const a = this.along(s), n: V3 = [a[0] * dir, 0, a[2] * dir], c: [number, number] = [0, 0]; for (const [d, h] of line) { c[0] += d / line.length; c[1] += h / line.length; }
    for (let i = 0; i < line.length; i++) { const p = this.at(s + t * dir, ...line[i]), q = this.at(s + t * dir, ...line[(i + 1) % line.length]), m = this.at(s + t * dir, ...c), k = ((q[1] - p[1]) * (m[2] - p[2]) - (q[2] - p[2]) * (m[1] - p[1])) * n[0] + ((q[0] - p[0]) * (m[1] - p[1]) - (q[1] - p[1]) * (m[0] - p[0])) * n[2]; if (k >= 0) g.tri3(...p, ...q, ...m); else g.tri3(...q, ...p, ...m); }
  }
}

// ───────────── before the barriers are built: what protects which stretch, and where people sit
export function planSuzune(st: Stage, edges: Edges) {
  const { track, site, spec } = st, low = spec.tier === 'low', L = edges[1], R = edges[-1], len = track.length;
  // tyres in tarpaulin: red, white and green through the waves, plain white wherever cars arrive fast
  for (const [e, a, b] of [[L, 432, 652], [R, 640, 812], [L, 700, 742], [L, 980, 1152], [R, 852, 980]] as const) e.set(e.pad, a, b, Pad.Wrap);
  for (const [e, a, b] of [[L, 300, 430], [L, 836, 966], [R, 1160, 1230], [R, 1480, 1720], [L, 1930, 2030], [L, 2110, 2180], [R, 2540, 2720], [L, 2596, 2650], [L, 2860, 3060], [R, 3440, 3830], [R, 4660, 4880], [L, 5010, 5212], [R, 5090, 5190], [L, 5290, 5470]] as const) e.set(e.pad, a, b, Pad.Sheet);
  // dark posts with bent tops and steel ropes run round most of the lap
  for (const [e, a, b] of [[L, 5190, len], [L, 0, 1260], [L, 1330, 1420], [R, 1430, 1760], [L, 1900, 2200], [L, 2256, 2360], [R, 2530, 2900], [L, 2940, 3260], [R, 3380, 3900], [L, 4020, 4330], [L, 4560, 4660], [R, 4560, 4930], [L, 4960, 5190]] as const) e.set(e.fence, a, b, 1);
  e2(L, 5480, 5500);
  function e2(e: Edge, a: number, b: number) { e.set(e.pad, a, b, Pad.None); }
  // boards: none where the rail folds round a tight corner, both faces where the road comes back behind them
  for (const e of [L, R]) {
    const n = track.n, bare = (e.bare = new Uint8Array(n));
    for (let i = 0; i < n; i++) {
      const a = (i - 6 + n) % n, b = (i + 6) % n; if (track.onDeck(i) || track.snug(i) > 0.4 || Math.hypot(e.x[b] - e.x[a], e.z[b] - e.z[a]) < 6 * track.ds || e.ox[a] * e.ox[b] + e.oz[a] * e.oz[b] < 0.9) { bare[i] = 1; continue; }
      for (let o = 6; o < 70 && !bare[i]; o += 8) if (!site.free(e.x[i] + e.ox[i] * o, e.z[i] + e.oz[i] * o, 1, Occ.Road)) bare[i] = 2;
    }
  }
  pitHall(st); grandstand(st); steelStand(st, L, 534, 78, true); steelStand(st, L, 462, 46, false); steelStand(st, L, 606, 44, false);
  const G = '#8fc7a8', W = '#e6e5dd', Y = '#d9b63a', B = '#b9b3a4', P = '#c9a596';
  // terraces cut into the slopes: [side, from, to, behind the barrier, rows, benches, share of seats taken]
  for (const [e, a, b, gap, rows, seat, fill] of [
    [L, 62, 232, 7, 15, G, 0.72], [L, 652, 742, 14, 20, B, 0.78], [L, 752, 836, 16, 16, B, 0.7], [L, 846, 985, 22, 15, B, 0.8], [L, 1006, 1160, 7, 22, P, 0.82], [L, 1168, 1250, 5, 12, B, 0.55],
    [R, 1470, 1580, 8, 9, W, 0.5], [L, 1958, 2060, 6, 10, W, 0.66], [R, 2566, 2690, 7, 15, B, 0.8], [R, 3440, 3570, 6, 12, W, 0.66], [R, 3600, 3730, 7, 14, W, 0.6], [R, 4690, 4830, 6, 9, W, 0.6], [L, 4240, 4330, 6, 8, W, 0.4],
    [L, 5012, 5092, 6, 13, W, 0.85], [L, 5100, 5186, 7, 14, W, 0.85], [L, 5204, 5300, 8, 19, Y, 0.75], [L, 5312, 5424, 8, 20, W, 0.72],
  ] as const) terrace(st, e, a, b, gap, low ? Math.ceil(rows * 0.7) : rows, seat, fill);
  // … and everybody else sits on the grass
  if (!low) for (const [side, a, b, off, dens, depth] of [[1, 742, 1000, 6, 0.8, 7], [-1, 1590, 1720, 4, 0.7, 6], [1, 1330, 1440, 4, 0.8, 8], [1, 2068, 2160, 5, 0.7, 8], [-1, 2700, 2860, 4, 0.9, 9], [1, 2960, 3200, 4, 0.6, 8], [-1, 3330, 3430, 4, 0.7, 7], [-1, 3740, 3880, 4, 0.8, 8], [1, 4060, 4230, 4, 0.4, 6], [-1, 4840, 4930, 4, 0.8, 6], [1, 5426, 5464, 6, 1, 10]] as const) standing(st, edges[side], a, b - a, off, dens, depth);
  for (const [e, s, w, o] of [[L, 250, 12, 8], [R, 690, 12, 6], [R, 940, 11, 7], [L, 1290, 12, 6], [R, 1360, 11, 7], [R, 1960, 11, 7], [L, 2560, 12, 6], [L, 3480, 12, 7], [L, 4700, 11, 7], [R, 5060, 12, 6], [R, 5260, 12, 7]] as const) void (bigScreen(st, e, s, w, o) || bigScreen(st, e, s + 24, w, o + 2));
}

/** concrete steps laid on the hillside behind the barrier, benches on them, a green rail in front */
export function terrace(st: Stage, e: Edge, a: number, b: number, gap: number, rows: number, seat: string, fill: number) {
  const { track, site, spec } = st, rng = site.rng, low = spec.tier === 'low', PITCH = 0.92, n = Math.max(2, Math.round((b - a) / (low ? 12 : 10))), depth = rows * PITCH;
  const X = (i: number, o: number): [number, number] => [e.x[i] + e.ox[i] * o, e.z[i] + e.oz[i] * o];
  type Cut = { i: number; s: number; y: number; rise: number; ok: boolean };
  const cut: Cut[] = []; for (let k = 0; k <= n; k++) {
    const s = a + ((b - a) * k) / n, i = track.idx(s), g0 = site.ground(...X(i, gap)), g1 = site.ground(...X(i, gap + depth)), rise = clamp((g1 - g0) / rows, 0.24, 0.52); let y = g0 + 0.5, ok = true;
    for (let r = 0; r <= rows; r += 2) { const [x, z] = X(i, gap + r * PITCH); y = Math.max(y, site.ground(x, z) + 0.25 - rise * r); if (!site.free(x, z, 1, Occ.Road | Occ.Built)) ok = false; }
    cut.push({ i, s, y: Math.min(y, g0 + 4.5), rise, ok });
  }
  for (let q = 0; q < 4; q++) for (let k = 1; k < n; k++) { cut[k].y = (cut[k - 1].y + cut[k].y * 2 + cut[k + 1].y) / 4; cut[k].rise = (cut[k - 1].rise + cut[k].rise * 2 + cut[k + 1].rise) / 4; }
  const at = (c: Cut, r: number, h = 0, f = 0): V3 => { const [x, z] = X(c.i, gap + (r + f) * PITCH); return [x, c.y + c.rise * r + h, z]; };
  for (let k = 0; k < n; k++) {
    const p = cut[k], q = cut[k + 1]; if (!p.ok || !q.ok) continue; const m = at(p, rows / 2), g = st.cellAt(m[0], m[2]), i = p.i, o: V3 = [-e.ox[i], 0, -e.oz[i]], up: V3 = [0, 1, 0], tip: V3 = [o[0] * 0.6, 0.8, o[2] * 0.6], lone = Math.hypot(m[0] - at(q, rows / 2)[0], m[2] - at(q, rows / 2)[2]); g.frame(0, 0, 0);
    const bay = (r0: number, h0: number, f0: number, r1: number, h1: number, f1: number, nrm: V3) => face(g, at(p, r0, h0, f0), at(q, r0, h0, f0), at(q, r1, h1, f1), at(p, r1, h1, f1), nrm);
    const tone = 0.92 + 0.14 * (((k * 37) % 7) / 7); g.paint(CONCRETE, 0.94, 0, 0, 1).tint(tone * 0.9).ao(0.6, 0.95); bay(0, -4.5, 0, 0, 0, 0, o);
    const step = low ? 2 : 1; for (let r = 0; r < rows; r += step) {
      g.paint(CONCRETE, 0.94, 0, 0, 1).tint(tone).ao(0.78, 0.86); if (r) bay(r - step, 0, step, r, 0, 0, o); g.ao(0.95, 0.8); face(g, at(p, r), at(q, r), [at(q, r, 0, step)[0], at(q, r)[1], at(q, r, 0, step)[2]], [at(p, r, 0, step)[0], at(p, r)[1], at(p, r, 0, step)[2]], up);
      // the bench: one plank, tilted a little so that a single face shows both its front and its top in the sun
      if ((k + 1) % 4 || low) { g.paint(seat, 0.6, 0, 0, 0.55).tint(0.94 + 0.1 * ((r * 5 + k) % 3) / 2).ao(0.74, 1); bay(r, 0.14, 0.4, r, 0.42, 0.74, tip); }
    }
    g.paint(CONCRETE, 0.94, 0, 0, 1).ao(0.5, 0.9); bay(rows, -4, 0, rows, 0.1, 0, [-o[0], 0, -o[2]]);
    for (const [c, dir] of [[p, -1], [q, 1]] as const) { const other = cut[k + dir * (dir > 0 ? 2 : 1)]; if (other && other.ok && (dir < 0 ? cut[k - 1] : cut[k + 2])) continue; const t: V3 = [track.tx[c.i] * dir, 0, track.tz[c.i] * dir]; g.paint(CONCRETE, 0.94, 0, 0, 1).ao(0.6, 0.9); face(g, at(c, 0, -4), at(c, rows, -c.rise * rows - 4), at(c, rows), at(c, 0), t); }
    if (!low) { g.paint(TEAL, 0.5, 0.1).ao(1, 1); for (const h of [0.55, 1.0]) { const u = at(p, 0, h, -0.25), v = at(q, 0, h, -0.25); g.beam(...u, ...v, 0.06); } for (let c = 0; c < 3; c++) { const u = at(p, 0, -0.5, -0.25), v = at(q, 0, -0.5, -0.25), f = c / 3; g.box(lerp(u[0], v[0], f), lerp(u[1], v[1], f), lerp(u[2], v[2], f), 0.06, 1.55, 0.06, Face.Sides); } }
    // people, one team's supporters in loose groups
    const seats = lone / (0.62 / Math.min(1, spec.crowd)), hot = rng.int(0, 9); if ((k + 1) % 4 || low) for (let r = 0; r < rows; r++) for (let c = 0; c < seats; c++) {
      if (!rng.chance(fill * (0.72 + 0.4 * Math.sin(k * 0.9 + r * 0.35 + c * 0.13)))) continue; const f = (c + rng.next()) / seats, u = at(p, r, 0, 0.6), v = at(q, r, 0, 0.6), br = rng.range(0.4, 0.6);
      st.person(mod(p.s, track.length), lerp(u[0], v[0], f), lerp(u[1], v[1], f) - 0.26, lerp(u[2], v[2], f), rng.range(1.42, 1.78), (rng.chance(0.3) ? hot + 10 * rng.int(0, 2) : rng.int(0, 31)) / 32, 0, 0.5, rng.next(), br, br, br, 0);
    }
    for (let r = 0; r <= rows; r += 3) for (const f of [0, 0.33, 0.67]) { const u = at(p, r), v = at(q, r); site.claim(lerp(u[0], v[0], f), lerp(u[2], v[2], f), 3.4); }
    e.set(e.fence, p.s - 4, q.s + 4, 1);
  }
}

/** the green steel stand that looks down the straight from outside the second corner: seats under a walkway of boards, more above it */
function steelStand(st: Stage, e: Edge, s: number, w: number, high: boolean) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', i = track.idx(s); let o = 8;
  for (let k = -w / 2; k <= w / 2; k += 4) { const j = track.idx(s + k); o = Math.max(o, 8 + (e.x[j] - e.x[i]) * e.ox[i] + (e.z[j] - e.z[i]) * e.oz[i]); }
  const x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o, yaw = e.yaw(i), r0 = high ? 7 : 12, r1 = high ? 17 : 0, T = 0.84, D = (r0 + r1) * T + 2, y = Math.max(site.ground(x, z), e.y[i] - 0.3), g = st.cellAt(x, z), sw = Math.sin(yaw), cw = Math.cos(yaw); if (!site.freeBox(x - sw * D / 2, z - cw * D / 2, yaw, w / 2, D / 2 - 1, Occ.Road | Occ.Built)) return;
  site.claimBox(x - sw * D / 2, z - cw * D / 2, yaw, w / 2 + 2, D / 2 + 3); g.frame(x, y, z, yaw); const bays = Math.round(w / 9), m = w / bays, step = low ? 2 : 1;
  const rows = (n: number, y0: number, z0: number, rise: number, tier: number) => {
    for (let r = 0; r < n; r += step) { const yy = y0 + r * rise, zz = z0 - r * T; g.paint('#6d7a75', 0.85, 0, 0, 0.6).ao(0.8, 0.7); g.quad(-w / 2, yy, zz, w / 2, yy, zz, w / 2, yy, zz - T * step, -w / 2, yy, zz - T * step); for (let b = 0; b < (low ? 1 : bays); b++) { const X = low ? 0 : (b - (bays - 1) / 2) * m, cw2 = low ? w : m - 1.1; g.paint(r % 5 === 4 ? '#3f9b87' : '#2c6f63', 0.6, 0, 0, 0.5).ao(0.75, 1); g.quad(X - cw2 / 2, yy + 0.05, zz - T * 0.6 * step, X + cw2 / 2, yy + 0.05, zz - T * 0.6 * step, X + cw2 / 2, yy + rise * step + 0.05, zz - T * 0.95 * step, X - cw2 / 2, yy + rise * step + 0.05, zz - T * 0.95 * step); } }
    const seat = 0.58 / Math.min(1, spec.crowd); for (let r = 0; r < n; r++) for (let u = -w / 2 + 0.6; u < w / 2 - 0.4; u += seat) { const q = mod(u + w / 2, m); if (q < 0.7 || q > m - 0.7 || !rng.chance(0.86 * (0.8 + 0.25 * Math.sin(u * 0.4 + r)))) continue; const X = u + rng.range(-0.14, 0.14), Z = z0 - r * T - 0.5, br = rng.range(0.4, 0.6); st.person(s, x + cw * X + sw * Z, y + y0 + r * rise - 0.26, z - sw * X + cw * Z, rng.range(1.42, 1.78), rng.int(0, 31) / 32, 0, 0.5, rng.next(), br, br, br, 0); } void tier;
  };
  g.paint('#cfd3cf', 0.85, 0, 0, 0.8).ao(0.6, 1); g.box(0, -5, -0.1, w, 6.2, 0.25, Face.Sides); rows(r0, 1.2, 0, 0.4, 0);
  if (high) {
    const Y = 6.1, Z = -r0 * T + 1.2; g.paint(TEAL, 0.6, 0.1).ao(1, 1); g.box(0, Y - 0.5, Z, w + 1, 0.5, 1.4, Face.All); for (let k = 0; k < 6; k++) { g.paint('#ffffff', 0.55, 0, 0, 0.3); g.panel((k - 2.5) * (w / 6), Y - 0.05, Z + 0.74, w / 6 - 0.4, 1.5, atlas.get(`ad${(k * 7 + 3) % AD_COUNT}`)); } g.paint(TEAL, 0.6); g.box(0, Y - 0.1, Z + 0.68, w + 0.6, 1.62, 0.08, Face.All);
    rows(r1, Y + 0.2, Z - 0.5, 0.52, 1); const top = Y + 0.2 + r1 * 0.52, zb = Z - 0.5 - r1 * T;
    // the board row on the crest, the raking steel under the seats
    g.paint(TEAL, 0.6, 0.1).ao(1, 1); g.box(0, top + 0.9, zb - 0.2, w + 1, 2.7, 0.3, Face.All); for (let k = 0; k < 7; k++) { g.paint('#ffffff', 0.5, 0, 0.03, 0.3); g.panel((k - 3) * (w / 7), top + 1.15, zb - 0.02, w / 7 - 0.9, 2.2, atlas.get(`ad${(k * 5 + 9) % AD_COUNT}`)); g.paint('#aab4ae', 0.7); g.sub((k - 3) * (w / 7), 0, zb - 0.37, Math.PI, () => g.panel(0, top + 1.0, 0, w / 7 - 0.4, 2.4)); }
    g.paint('#4c7f74', 0.7, 0.1).ao(0.55, 0.8); g.quad(w / 2, Y - 0.6, Z - 0.4, -w / 2, Y - 0.6, Z - 0.4, -w / 2, top - 0.5, zb, w / 2, top - 0.5, zb); for (let b = 0; b <= bays; b += low ? 2 : 1) { const X = -w / 2 + b * m; g.paint(TEAL, 0.6, 0.15).ao(0.7, 1); g.beam(X, Y - 0.7, Z - 0.4, X, top + 0.2, zb - 0.1, 0.35, 0.6); g.box(X, -5, Z - r1 * T * 0.62, 0.7, 5 + (top - Y) * 0.62 + Y - 0.7, 0.7, Face.Sides); g.beam(X, 0.4, Z - r1 * T * 0.62, X, top - 0.8, zb + 0.6, 0.28, 0.34); }
    for (const q of [-1, 1]) { g.paint(TEAL, 0.6).ao(1, 1); g.beam((q * w) / 2 + q * 0.2, Y + 1.2, Z, (q * w) / 2 + q * 0.2, top + 1.2, zb, 0.12, 1.1); }
  } else { const H = 1.2 + r0 * 0.4; g.paint('#5d8f84', 0.7, 0.1).ao(0.5, 0.9); g.box(0, -5, -r0 * T - 0.3, w, H + 5.4, 0.3, Face.All); g.paint(TEAL, 0.6).ao(1, 1); g.box(0, H + 1.2, -r0 * T - 0.3, w, 0.1, 0.1, Face.All); for (const q of [-1, 1]) g.quad(q * w / 2, -5, q > 0 ? 0 : -r0 * T, q * w / 2, -5, q > 0 ? -r0 * T : 0, q * w / 2, q > 0 ? H : 1.2, q > 0 ? -r0 * T : 0, q * w / 2, q > 0 ? 1.2 : H, q > 0 ? 0 : -r0 * T); }
  e.set(e.fence, s - w / 2 - 6, s + w / 2 + 6, 1);
}

/** the grandstand on the straight: pale seats on the bank, dark ones above under one thin white roof, and beside it the glass box on stilts */
function grandstand(st: Stage) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', S0 = 5470, S1 = 5776, V = 5698, A = new Along(st, 1, S0, S1, 20), L = track.length, glass = atlas.get('glass');
  const LO = 14, HI = 18, T = 0.85, d0 = 17.6, d1 = d0 + LO * T + 2.2, h1 = 1.0 + LO * 0.42 + 1.1, dB = d1 + HI * T, hB = h1 + HI * 0.5, box = (s: number) => s > V;
  const step = low ? 25.5 : 12.75, rs = low ? 2 : 1; for (let s = S0, k = 0; s < S1 - 1; s += step, k++) {
    const a = s, b = Math.min(S1, s + step), mid = (a + b) / 2, glazed = box(mid), g = A.geo(mid, 32), o = A.out(mid), n: V3 = [-o[0], 0, -o[2]], hi = glazed ? 9 : HI, gap = 0.7 / (b - a);
    const pull = (l: Line, up: 1 | -1, r?: Rect, a1 = a, b1 = b) => A.pull(g, a1, b1, l, up, r);
    g.paint(CONCRETE, 0.92, 0, 0, 0.9).ao(0.6, 0.95); pull([[d0, -4], [d0, 1.35]], 1); g.paint('#ffffff', 0.55, 0, 0, 0.35).ao(1, 1); if (k % 2) A.pull(g, a + 1, a + 11.5, [[d0 - 0.06, 0.2], [d0 - 0.06, 1.3]], 1, atlas.get(`ad${(k * 3) % AD_COUNT}`));
    for (let r = 0; r < LO; r += rs) { const d = d0 + r * T, h = 1.0 + r * 0.42; g.paint('#a5a49c', 0.92, 0, 0, 0.9).ao(0.8, 0.9); pull([[d, h], [d + T * rs, h], [d + T * rs, h + 0.42 * rs]], 1); g.paint('#e4e6e4', 0.55, 0, 0, 0.4).tint(r % 2 ? 1 : 0.95).ao(0.85, 1); pull([[d + 0.42, h + 0.1], [d + 0.5, h + 0.62]], 1, undefined, a + gap * 12, b - gap * 6); }
    g.paint('#97968e', 0.92, 0, 0, 0.9).ao(1, 1); pull([[d1 - 2.2, h1 - 1.1], [d1, h1 - 1.1], [d1, h1]], 1); g.paint(STEEL, 0.5, 0.2); { const u = A.at(a, d1 - 0.1, h1 + 0.95), v = A.at(b, d1 - 0.1, h1 + 0.95); g.beam(...u, ...v, 0.08); }
    for (let r = 0; r < hi; r += rs) { const d = d1 + r * T, h = h1 + r * 0.5; g.paint('#82827c', 0.92, 0, 0, 0.9).ao(0.75, 0.85); pull([[d, h], [d + T * rs, h], [d + T * rs, h + 0.5 * rs]], 1); g.paint(SLATE, 0.5, 0, 0, 0.3).tint(r % 3 ? 1 : 1.25).ao(0.8, 1); pull([[d + 0.42, h + 0.1], [d + 0.5, h + 0.66]], 1, undefined, a + gap * 12, b - gap * 6); }
    const person = (s2: number, d: number, h: number) => { const q = A.at(s2, d, h - 0.26), br = rng.range(0.4, 0.6); st.person(mod(s2, L), q[0], q[1], q[2], rng.range(1.42, 1.78), rng.int(0, 31) / 32, 0, 0.5, rng.next(), br, br, br, 0); }, seat = 0.56 / Math.min(1, spec.crowd);
    for (let r = 0; r < LO + hi; r++) for (let u = a + 0.8; u < b - 0.5; u += seat) if (rng.chance(0.9 * (0.82 + 0.25 * Math.sin(u * 0.3 + r * 0.5)))) { if (r < LO) person(u, d0 + r * T + 0.55, 1.0 + r * 0.42); else person(u, d1 + (r - LO) * T + 0.55, h1 + (r - LO) * 0.5); }
    // concrete house behind the seats: gallery, shops, offices
    const hb = h1 + hi * 0.5, db = d1 + hi * T; g.paint('#c4c3bb', 0.9, 0, 0, 0.9).ao(0.55, 1); if (!glazed) {
      pull([[db, hb], [57, hb], [57, -5]], 1); g.paint('#59636a', 0.7).ao(0.6, 0.9); for (const h of [1.2, 5.4, 9.6]) A.pull(g, a + 1.2, b - 1.2, [[57.05, h + 2.6], [57.05, h]], 1); g.paint(STEEL, 0.6).ao(1, 1); pull([[57.1, 14.6], [57.1, 13.8]], 1);
      // roof: a thin blade, higher over the seats than at its back
      const top: Line = [[27.5, 23.4], [31, 24.0], [42, 24.0], [59.5, 21.9]], und: Line = [[27.5, 23.2], [42, 22.6], [59.5, 21.6]]; g.paint('#f1f2ef', 0.42, 0.18, 0, 0.4).ao(1, 1); pull(low ? [top[0], top[2], top[3]] : top, 1); g.paint('#d3d5d1', 0.7, 0, 0.05, 0.2).ao(0.86, 0.8); pull(und, -1); g.paint('#fafaf7', 0.4, 0.1).ao(1, 1); pull([[27.5, 23.15], [27.5, 23.45]], 1); g.paint('#aab1b2', 0.5, 0.3); pull([[59.5, 21.95], [59.5, 21.55]], 1);
      g.paint('#eceeeb', 0.45, 0.25).ao(0.8, 1); for (const s2 of low ? [a] : [a, (a + b) / 2]) { const u = A.at(s2, 47.4, hb), v = A.at(s2, 45.6, 22.6), w = A.at(s2, 56.2, -4), x = A.at(s2, 56.2, 25.2), y = A.at(s2, 40, 24.1), zz = A.at(s2, 59, 22.1); g.beam(...u, ...v, 0.5, 0.5); g.beam(...w, ...x, 0.55, 0.55); if (!low) { g.beam(...x, ...y, 0.16, 0.16); g.beam(...x, ...zz, 0.14, 0.14); } }
    } else {
      pull([[db, hb], [50, hb], [50, -5]], 1); g.paint('#8d9290', 0.85).ao(0.5, 0.8); for (const d of [db + 2.6, 47]) for (const s2 of [a, b - 0.6]) { const u = A.at(s2, d, hb - 0.4), v = A.at(s2, d, 14); g.beam(...u, ...v, 0.9, 0.9); }
      // the box: glass front over the seats, a blade of a roof that rises over it and falls to a point behind
      g.paint('#4a5154', 0.7, 0.1).ao(0.7, 0.8); pull([[27, 13.4], [47, 14.4]], -1); g.paint('#cfeae4', 0.1, 0.4, 0.05, 0.1).ao(1, 1); A.pull(g, a, (a + b) / 2, [[27, 13.4], [27, 22.6]], 1, glass); A.pull(g, (a + b) / 2, b, [[27, 13.4], [27, 22.6]], 1, glass); g.paint('#dfe5e3', 0.5, 0.3); pull([[26.9, 17.7], [26.9, 18.2]], 1); pull([[26.9, 13.2], [26.9, 13.75]], 1);
      g.paint('#eff0ed', 0.42, 0.2, 0, 0.4); pull([[17.6, 21.2], [37, 25.4], [60, 19.8]], 1); g.paint('#b9bfbe', 0.7, 0.1).ao(0.85, 0.7); pull([[17.6, 21.0], [27, 22.6]], -1); pull([[47, 14.4], [60, 19.6]], -1); if (!low) { g.paint('#8f989a', 0.6, 0.2).ao(1, 1); for (let u = a; u < b; u += 2.55) { const p = A.at(u, 18.4, 21.1), q = A.at(u, 26.9, 22.5); g.beam(...p, ...q, 0.14, 0.2); } }
      const p = A.at(mid, 41, 24.5), q = A.at(mid, 41, 28); g.paint(STEEL, 0.5, 0.3); g.beam(...p, ...q, 0.5, 0.5);
    }
    for (let d = 17; d < 62; d += 3) for (const s2 of [a, a + 4, a + 8]) { const q = A.at(s2, d, 0); site.claim(q[0], q[2], 3.6); }
  }
  // end walls
  const rake = (hi: number): Line => [[d0, -4], [d0, 1.2], [d1 - 2.2, h1 - 1.1], [d1, h1], [d1 + hi * T, h1 + hi * 0.5], [d1 + hi * T, -4]];
  for (const [s, dir] of [[S0, -1], [S1, 1]] as const) { const g = A.geo(s, 32); g.paint('#bdbcb3', 0.92, 0, 0, 0.9).ao(0.9, 0.9); A.end(g, s, rake(dir < 0 ? HI : 9), dir); A.end(g, s, dir < 0 ? [[dB, -5], [dB, hB], [57, hB], [57, -5]] : [[d1 + 9 * T, -5], [d1 + 9 * T, h1 + 4.5], [50, h1 + 4.5], [50, -5]], dir); }
  for (const [s, dir] of [[V, -1], [S1, 1]] as const) { // the box from the side: white, with half an ellipse of glass
    const g = A.geo(s, 32); g.paint('#eceeec', 0.45, 0.2, 0, 0.35).ao(1, 1); A.end(g, s, [[27, 13.4], [27, 22.6], [17.6, 21.1], [37, 25.4], [60, 19.7], [47, 14.4]], dir); g.paint('#a9d3cb', 0.1, 0.4, 0.05, 0.1); A.end(g, s, [[27.1, 13.9], [27.1, 22.4], [33, 23.0], [38.6, 21.9], [42.4, 19.4], [42.4, 17], [38.6, 14.9], [33, 14.0]], dir, 0.06);
  }
  { // the outside stair at its far end
    const g = A.geo(S1 + 3, 46), t = A.along(S1), o = A.out(S1); g.paint('#6d767b', 0.6, 0.4).ao(0.9, 1); for (const e of [0, 1]) for (const d of [43, 50]) { const u = A.at(S1 + 1 + e * 3, d, -4), v = A.at(S1 + 1 + e * 3, d, 15); g.beam(...u, ...v, 0.22, 0.22); } for (let k = 0; k < 6; k++) { const u = A.at(S1 + 1 + (k % 2) * 2.4, k % 2 ? 50 : 43, k * 2.4), v = A.at(S1 + 1 + (k % 2) * 2.4, k % 2 ? 43 : 50, k * 2.4 + 2.4); g.beam(...u, ...v, 1.2, 0.16); } void t; void o;
  }
}

/** the pit hall over the garages: two storeys of glass and a gallery of seats under one long curved roof, a silver hull at each end */
function pitHall(st: Stage) {
  const { track, site, spec, atlas } = st, rng = site.rng, low = spec.tier === 'low', L = track.length, S0 = 5480, S1 = 5803, N0 = 5442, N1 = L + 27, A = new Along(st, -1, N0, N1, 30), glass = atlas.get('glass'), title = atlas.get('title');
  const G0 = 5483, G1 = 5801; // garages of pit.ts between them
  // where the roof begins and how high it runs: it bows out over the middle and draws in at both ends
  const lip = (s: number) => 19.6 + 5.4 * Math.abs(2 * clamp((s - S0) / (S1 - S0), 0, 1) - 1) ** 3.2, crest = (s: number) => 15.3 - 1.3 * Math.abs(2 * clamp((s - S0) / (S1 - S0), 0, 1) - 1) ** 2.4;
  const step = low ? 23 : 11.55; for (let s = S0, k = 0; s < S1 - 0.5; s += step, k++) {
    const a = s, b = Math.min(S1, s + step), mid = (a + b) / 2, g = A.geo(mid, 40), garage = a >= G0 - 4 && b <= G1 + 4, F = 25.4;
    const pull = (l: Line, up: 1 | -1, r?: Rect) => A.pull(g, a, b, l, up, r);
    if (!garage) { g.paint('#d9dcda', 0.8).ao(0.7, 1); pull([[F, -2], [F, 9.6]], 1); g.paint('#ffffff', 0.12, 0.35, 0.06).ao(1, 1); pull([[F - 0.05, 5], [F - 0.05, 8.4]], 1, glass); }
    // the long white parapet with boards, the gallery behind it
    g.paint('#f1f2ef', 0.5, 0.08, 0, 0.3).ao(0.95, 1); pull([[23.2, 9.1], [23.0, 10.75], [23.5, 10.75], [23.5, 9.75], [40, 9.75]], 1); g.paint('#b8bdbd', 0.7).ao(0.8, 0.8); pull([[23.2, 9.1], [28, 9.1]], -1);
    g.paint('#ffffff', 0.5, 0, 0.03, 0.2).ao(1, 1); if (k % 3 !== 1) A.pull(g, a + 0.8, a + 10.6, [[23.05, 9.25], [22.92, 10.65]], 1, atlas.get(`ad${(k * 11 + 2) % AD_COUNT}`));
    if (!low) for (let r = 0; r < 5; r++) { g.paint('#4d5559', 0.6, 0, 0, 0.3).ao(0.8, 1); pull([[26 + r * 0.9, 9.8 + r * 0.42], [26.1 + r * 0.9, 10.5 + r * 0.42]], 1); }
    g.paint('#ffffff', 0.12, 0.36, 0.05, 0.1).ao(1, 1); pull([[32, 9.75], [32, crest(mid) - 0.3]], 1, glass); g.paint('#9aa3a4', 0.6, 0.2); { const u = A.at(a, 24.2, 9.7), v = A.at(a, 23.4, crest(a) - 0.5), w = A.at(a, 31.8, 9.7), x = A.at(a, 31.8, crest(a) - 0.3); g.beam(...u, ...v, 0.26, 0.26); g.beam(...w, ...x, 0.3, 0.3); }
    if (!low) for (let q = 0; q < 26 * spec.crowd; q++) { const r = rng.int(0, 4), u = rng.range(a, b), w = A.at(u, 26.4 + r * 0.9, 9.55 + r * 0.42), br = rng.range(0.42, 0.58); st.person(mod(u, L), w[0], w[1], w[2], rng.range(1.45, 1.8), rng.int(0, 31) / 32, 0, 0.5, rng.next(), br, br, br, 0.02); }
    // the paddock side: three white galleries, windows between them, lift towers through the roof
    g.paint('#e3e5e2', 0.75, 0, 0, 0.6).ao(0.7, 1); pull([[57, 12.6], [57, 9.2]], 1); pull([[57, 5.6], [57, 4.2]], 1); pull([[38, 12.6], [57, 12.6]], 1); g.paint('#ffffff', 0.13, 0.32, 0.06, 0.1).ao(1, 1); pull([[55.6, 9.2], [55.6, 5.6]], 1, glass); g.paint('#8c9493', 0.85).ao(0.45, 0.7); pull([[55.8, 4.2], [55.8, -3]], 1); g.paint('#f0f1ee', 0.6).ao(1, 1); pull([[55.6, 5.62], [58.6, 5.62], [58.6, 5.1]], 1); pull([[55.6, 9.25], [58.6, 9.25], [58.6, 8.7]], 1);
    if (k % 5 === 2) { const u = A.at(mid, 55, 0), n = A.out(mid); g.frame(u[0], u[1], u[2], Math.atan2(n[0], n[2])); g.paint('#dfe1de', 0.8, 0, 0, 0.6).ao(0.7, 1); g.box(0, -3, 0, 7, 19, 9, Face.NoBottom); g.paint('#59636a', 0.6); g.panel(0, 1, 4.52, 3, 3); g.frame(0, 0, 0); }
    // roof
    const top = (s2: number): Line => [[lip(s2), crest(s2)], [lip(s2) + 2.4, crest(s2) + 0.75], [40, crest(s2) + 0.55], [58.5, crest(s2) - 1.9]], ta = top(a), tb = top(b), up: V3 = [0, 1, 0], dn: V3 = [0, -1, 0]; g.paint('#eceeec', 0.4, 0.22, 0, 0.45).ao(1, 1);
    for (let q = 0; q < 3; q++) face(g, A.at(a, ...ta[q]), A.at(b, ...tb[q]), A.at(b, ...tb[q + 1]), A.at(a, ...ta[q + 1]), up); g.paint('#cfd2cf', 0.7, 0.05, 0.05, 0.2).ao(0.9, 0.85); face(g, A.at(a, lip(a), crest(a) - 0.14), A.at(b, lip(b), crest(b) - 0.14), A.at(b, 58.5, crest(b) - 2.2), A.at(a, 58.5, crest(a) - 2.2), dn); g.paint('#fbfbf9', 0.4, 0.1).ao(1, 1); { const n = A.out(mid); face(g, A.at(a, lip(a), crest(a) - 0.16), A.at(b, lip(b), crest(b) - 0.16), A.at(b, lip(b), crest(b) + 0.02), A.at(a, lip(a), crest(a) + 0.02), [-n[0], 0, -n[2]]); }
    for (let d = 26; d < 62; d += 3) for (const q of [a, a + 4, a + 8]) { const w = A.at(q, d, 0); site.claim(w[0], w[2], 3.6); }
  }
  // three black score boxes on the roof
  for (const s of [5540, 5640, 5738]) { const q = A.at(s, 33, 15.4), g = st.cellAt(q[0], q[2]), n = A.out(s); g.frame(q[0], q[1], q[2], Math.atan2(-n[0], -n[2])); g.paint('#8f979a', 0.5, 0.4).ao(1, 1); for (const k of [-1, 1]) g.box(k * 3, 0, -0.6, 0.4, 2.2, 0.4, Face.Sides); g.paint('#1b1f22', 0.6, 0.2); g.box(0, 2, 0, 10.4, 6.4, 2.6, Face.All); st.screen(g, 0, 2.5, 1.33, 9.6, 5.4, 8, 0, 1.3, '#ffffff', 'live'); }
  // silver hulls: long rounded noses, a dark slot of a window round each
  for (const [from, to] of [[S0, N0], [S1, N1]] as const) {
    const n = low ? 5 : 10, m = low ? 10 : 18, ring = (f: number): V3[] => { const s = lerp(from, to, f), k = Math.sqrt(Math.max(0, 1 - f ** 2.3)), o: V3[] = []; for (let q = 0; q < m; q++) { const a = (q / m) * 6.2832, c = Math.cos(a), h = Math.sin(a), sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.78; o.push(A.at(s, 39 + sq(c) * 14.5 * lerp(0.25, 1, k), 6.1 + sq(h) * 5.2 * k + (1 - k) * 0.8)); } return o; };
    let prev = ring(0); for (let i = 1; i <= n; i++) { const next = ring(Math.sin((i / n) * 1.5708)), g = A.geo(lerp(from, to, i / n), 39); for (let q = 0; q < m; q++) { const r = (q + 1) % m, a = ((q + 0.5) / m) * 6.2832, c = A.out(from), t = A.along(from), dir = to > from ? 1 : -1, nrm: V3 = [c[0] * Math.cos(a) + t[0] * dir * 0.3, Math.sin(a), c[2] * Math.cos(a) + t[2] * dir * 0.3], slot = Math.abs(Math.sin(a)) < 0.2 && i < n - 1; g.paint(slot ? '#1d2529' : '#e2e5e6', slot ? 0.14 : 0.3, slot ? 0.3 : 0.42, 0, 0.25).ao(1, 1); face(g, prev[q], prev[r], next[r], next[q], nrm); } prev = next; }
    const g = A.geo(from, 39); g.paint('#b9bdbb', 0.85).ao(0.5, 0.9); const e = lerp(from, to, 0.62); A.pull(g, Math.min(from, e), Math.max(from, e), [[30, -4], [30, 2.6]], 1); A.pull(g, Math.min(from, e), Math.max(from, e), [[48, 2.6], [48, -4]], 1); A.end(g, e, [[30, -4], [30, 2.6], [48, 2.6], [48, -4]], to > from ? 1 : -1);
    for (let s = Math.min(from, to); s < Math.max(from, to); s += 5) for (let d = 27; d < 54; d += 4) { const w = A.at(s, d, 0); site.claim(w[0], w[2], 3.6); }
  }
  for (const [s, w] of [[5592, 26], [5700, 26]] as const) { const q = A.at(s, 22.9, 9.2), g = st.cellAt(q[0], q[2]), n = A.out(s); g.frame(q[0], q[1], q[2], Math.atan2(-n[0], -n[2])); g.paint('#f4f5f2', 0.5).ao(1, 1); g.box(0, -0.4, 0, w + 1, 2.7, 0.2, Face.All); g.paint('#ffffff', 0.45, 0, 0.06, 0.1); g.panel(0, -0.2, 0.12, w * 0.72, w * 0.09, title); }
}

// ───────────── after them: everything that only stands there
export async function dressSuzune(st: Stage, edges: Edges, P: PlantSet, breathe: () => Promise<void>) {
  crossing(st); portals(st, edges); tower(st); landmarks(st, edges); await breathe();
  park(st); await breathe();
  await countryside(st, blockOf, breathe);
  await plants(st, P, breathe);
}

/** the bridge on which the lap runs over itself: a concrete deck, one long white board on each side of it, abutments and wing walls */
function crossing(st: Stage) {
  const { track, site, spec, atlas } = st, k = track.deck; if (!k) return; const low = spec.tier === 'low', p = blankSample(), up: V3 = [0, 1, 0];
  const dk = (s: number, d: number, h: number): V3 => { track.at(s, d, p); return [p.x, p.y + h, p.z]; }, side = (s: number, q: number) => (q > 0 ? track.wallL : track.wallR)[track.idx(s)], n = low ? 6 : 14, UNDER = -1.55;
  const g = st.cellAt(k.x, k.z); g.frame(0, 0, 0);
  const cut = Array.from({ length: n + 1 }, (_, i) => lerp(k.s0 - 1.5, k.s1 + 1.5, i / n));
  for (let i = 0; i < n; i++) {
    const a = cut[i], b = cut[i + 1]; track.at((a + b) / 2, 0, p); const out: V3 = [p.lx, 0, p.lz];
    g.paint('#8c8a82', 0.9, 0, 0, 0.8).ao(0.55, 0.55); face(g, dk(a, side(a, 1) + 0.7, UNDER), dk(b, side(b, 1) + 0.7, UNDER), dk(b, -side(b, -1) - 0.7, UNDER), dk(a, -side(a, -1) - 0.7, UNDER), [0, -1, 0]);
    for (const q of [1, -1]) {
      const o: V3 = [out[0] * q, 0, out[2] * q], D = (s: number, e: number) => q * (side(s, q) + e);
      g.paint('#c9c7be', 0.9, 0, 0, 0.8).ao(0.95, 1); face(g, dk(a, D(a, -0.1), 0.02), dk(b, D(b, -0.1), 0.02), dk(b, D(b, 0.75), 0.02), dk(a, D(a, 0.75), 0.02), up);
      g.paint('#a5a39a', 0.9, 0, 0, 0.9).ao(0.6, 0.9); face(g, dk(a, D(a, 0.7), UNDER), dk(b, D(b, 0.7), UNDER), dk(b, D(b, 0.7), 0.02), dk(a, D(a, 0.7), 0.02), o);
      // the board
      g.paint('#f3f3ef', 0.55, 0.05, 0, 0.45).ao(0.94, 1); face(g, dk(a, D(a, 0.95), -1.95), dk(b, D(b, 0.95), -1.95), dk(b, D(b, 0.95), 0.35), dk(a, D(a, 0.95), 0.35), o); face(g, dk(a, D(a, 0.82), -1.95), dk(b, D(b, 0.82), -1.95), dk(b, D(b, 0.82), 0.35), dk(a, D(a, 0.82), 0.35), [-o[0], 0, -o[2]]); face(g, dk(a, D(a, 0.82), 0.35), dk(b, D(b, 0.82), 0.35), dk(b, D(b, 0.95), 0.35), dk(a, D(a, 0.95), 0.35), up); face(g, dk(a, D(a, 0.82), -1.95), dk(b, D(b, 0.82), -1.95), dk(b, D(b, 0.95), -1.95), dk(a, D(a, 0.95), -1.95), [0, -1, 0]);
      if (!low) for (let s = a; s < b; s += (b - a) / 2) { const u = dk(s, D(s, 0.7), -1.4), v = dk(s, D(s, 0.84), -0.3); g.paint('#6d767b', 0.6, 0.3).ao(1, 1); g.beam(...u, ...v, 0.09, 0.09); }
    }
  }
  // the circuit's name on the board, over the middle of the road below
  for (const q of [1, -1]) {
    let best = k.above, bd = 1e9; for (let s = k.s0; s < k.s1; s++) { const w = dk(s, q * (side(s, q) + 0.95), 0), r = track.project(w[0], w[2], track.idx(k.below)); if (Math.abs(r.d) < bd) { bd = Math.abs(r.d); best = s; } }
    const R = atlas.get('title'), m = 6, W = 7.5, at = (s: number, h: number) => dk(s, q * (side(s, q) + 1.0), h); g.frame(0, 0, 0); g.paint('#ffffff', 0.5, 0, 0.04, 0.2).ao(1, 1);
    // in pieces along the bend of the parapet, read from outside: the left road side runs forwards from right to left
    for (let i = 0; i < m; i++) { const u = (x: number) => R.u0 + ((R.u1 - R.u0) * x) / m, a = best - q * W * ((2 * i) / m - 1), b = best - q * W * ((2 * (i + 1)) / m - 1); g.quad(...at(a, -1.72), ...at(b, -1.72), ...at(b, 0.155), ...at(a, 0.155), { ...R, u0: u(i), u1: u(i + 1) }); }
  }
  // abutments along the road below: straight up to the deck, wing walls falling away with the bank beyond it
  g.frame(0, 0, 0); const B = track.idx(k.below), reach = Math.round(34 / track.ds), hint = track.idx(k.above), r = blankSample();
  for (const q of [1, -1]) {
    let last: { foot: V3; top: V3; back: V3; o: V3 } | null = null;
    for (let i = -reach; i <= reach; i++) {
      const j = (B + i + track.n) % track.n, s = j * track.ds, d = q * ((q > 0 ? track.wallL : track.wallR)[j] + 1.1), foot = dk(s, d, -0.6), o: V3 = [-q * track.lx[j], 0, -q * track.lz[j]]; track.project(foot[0], foot[2], hint, r, foot[1] + 7);
      const deck = r.s > k.s0 - 6 && r.s < k.s1 + 6 && r.d < side(r.s, 1) + 0.9 && r.d > -side(r.s, -1) - 0.9, y0 = track.y[j]; let y = Math.max(y0 + 0.4, site.ground(foot[0] - o[0] * 2.6, foot[2] - o[2] * 2.6) + 0.3);
      if (deck) y = r.y + UNDER + 0.1; else y = Math.min(y, y0 + 4.6);
      const cur = { foot, top: [foot[0], y, foot[2]] as V3, back: [foot[0] - o[0] * 0.7, y, foot[2] - o[2] * 0.7] as V3, o };
      if (last && Math.max(y, last.top[1]) - y0 > 0.8) { g.paint('#9b988d', 0.92, 0, 0, 1).tint(0.94 + 0.1 * (((i + 40) >> 2) % 2)).ao(0.62, 0.95); face(g, last.foot, foot, cur.top, last.top, o); g.paint('#c4c1b6', 0.9, 0, 0, 0.8).ao(1, 1); face(g, last.top, cur.top, cur.back, last.back, up); }
      last = cur;
    }
  }
}

/** white and green boards on dark steel over the road */
function portals(st: Stage, edges: Edges) {
  const { track, site, atlas } = st, p = track.pit;
  for (const [s, green, pits] of [[5588, true, true], [4962, false, false], [1838, true, false]] as const) {
    const q = { ...track.at(s, 0) }, g = st.cellAt(q.x, q.z), dl = Math.max(site.wall(s - 1, 1), site.wall(s + 1, 1)) + 1.3, dr = pits ? p.wallD : Math.max(site.wall(s - 1, -1), site.wall(s + 1, -1)) + 1.3, w = dl + dr + 1.6, cx = (dr - dl) / 2, H = 7.0; void edges;
    g.frame(q.x, q.y, q.z, Math.atan2(-q.tx, -q.tz)); // local +X = right-hand side of the road
    for (const X of [-dl, dr]) { const t = X === dr && pits ? 0.16 : 0.62; g.paint('#23302c', 0.6, 0.3).ao(0.8, 1); for (const a of [-t, t]) for (const b of [-0.6, 0.6]) g.box(X + a, -1.5, b, 0.13, H + 3.6, 0.13, Face.Sides); for (let k = 0; k < 6; k++) for (const b of [-0.6, 0.6]) g.beam(X - t, k * 1.4 - 0.2, b, X + t, k * 1.4 + 1.2, b, 0.07); }
    g.paint(green ? '#13806f' : '#f3f4f1', 0.5, 0.05, 0.02, 0.3).ao(0.95, 1); g.box(cx, H, 0, w, 2.5, 0.9, Face.All); for (const f of [0, Math.PI]) g.sub(cx, 0, 0, f, () => { g.paint('#ffffff', 0.45, 0, 0.05, 0.1).ao(1, 1); g.panel(0, H + 0.28, 0.47, Math.min(w - 2, 15.5), Math.min(w - 2, 15.5) / 8, atlas.get('title')); });
  }
}

/** the black scoring tower inside the end of the pit straight, lit figures all the way up */
function tower(st: Stage) {
  const { track, site } = st, s = 158, d = site.wall(s, -1) + 5, q = { ...track.at(s, -d) }, y = site.ground(q.x, q.z), g = st.cellAt(q.x, q.z), yaw = Math.atan2(-q.tx, -q.tz) - 0.25; site.claim(q.x, q.z, 5); st.marks.pylon = [q.x, y + 20, q.z];
  g.frame(q.x, y, q.z, yaw); g.paint('#1a1d20', 0.6, 0.3).ao(0.9, 1); const w = 1.7; for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(a * w, -2, b * w, 0.4, 13, 0.4, Face.Sides); for (let k = 0; k < 4; k++) for (let f = 0; f < 4; f++) g.sub(0, 0, 0, (f * Math.PI) / 2, () => { g.beam(-w, k * 2.6, w, w, k * 2.6 + 2.6, w, 0.16); g.beam(w, k * 2.6, w, -w, k * 2.6 + 2.6, w, 0.16); });
  g.box(0, 10.6, 0, 4.4, 17, 3.6, Face.All); g.paint('#24282c', 0.5, 0.3); g.box(0, 27.6, 0, 5.4, 6.4, 4.6, Face.All); g.paint('#f3f3ee', 0.5, 0, 0.1).ao(1, 1);
  for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { g.paint('#ffffff', 0.5, 0, 0.15, 0); g.panel(0, 31.6, 2.33, 4.7, 1.9, st.atlas.part('title', 0.1, 0, 0.9, 1)); for (let r = 0; r < 14; r++) { const n = (r * 7 + 3) % 10, m = (r * 3 + 1) % 10; g.paint('#ffd23f', 0.5, 0, 1.3, 0); g.panel(-1.1, 11.2 + r * 1.13, 1.83, 0.55, 0.8, st.atlas.get(`n${n}`)); g.paint('#f4f6f2', 0.5, 0, 1.1, 0); g.panel(0.7, 11.2 + r * 1.13, 1.83, 0.55, 0.8, st.atlas.get(`n${m}`)); g.panel(1.35, 11.2 + r * 1.13, 1.83, 0.55, 0.8, st.atlas.get(`n${(n + m) % 10}`)); } st.screen(g, 0, 28, 2.34, 4.6, 3.2, 8, 0, 1.4, '#ffffff', 'live'); });
}

/** single things people steer by: the yellow tower in the fan, billboards over the waves, the tall poles of the driving range, pylons, the west control tower */
function landmarks(st: Stage, edges: Edges) {
  const { track, site, spec, atlas } = st, low = spec.tier === 'low', L = edges[1], put = (s: number, d: number, r: number) => { const q = { ...track.at(s, d) }; if (!site.free(q.x, q.z, r, Occ.Road)) return null; site.claim(q.x, q.z, r); return { x: q.x, z: q.z, y: site.ground(q.x, q.z), yaw: Math.atan2(-q.tx, -q.tz) }; };
  { // a slab on end, its letters running down
    const s = 2566, q = put(s, site.wall(s, 1) + 6, 3); if (q) { const g = st.cellAt(q.x, q.z), r = atlas.get('ad1'); g.frame(q.x, q.y, q.z, q.yaw - 0.5); g.paint('#1b1e20', 0.6, 0.2).ao(0.8, 1); for (const a of [-1.2, 1.2]) for (const b of [-0.7, 0.7]) g.box(a, -2, b, 0.3, 7, 0.3, Face.Sides); g.paint('#f2c118', 0.5, 0, 0.02, 0.3).ao(0.95, 1); g.box(0, 4.4, 0, 3.4, 15, 2.2, Face.All); for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { g.paint('#ffffff', 0.5, 0, 0.03, 0.2).ao(1, 1); g.quad(-0.9, 18.6, 1.12, -0.9, 5.2, 1.12, 0.9, 5.2, 1.12, 0.9, 18.6, 1.12, r); }); }
  }
  // billboards on posts along the crest above the first waves
  for (let k = 0; k < 8; k++) { const s = 676 + k * 13, i = track.idx(s), o = 36, x = L.x[i] + L.ox[i] * o, z = L.z[i] + L.oz[i] * o; if (!site.free(x, z, 3, Occ.Road)) continue; site.claim(x, z, 4); const g = st.cellAt(x, z), y = site.ground(x, z), h = k < 3 ? 6.2 : 4, w = k < 3 ? 6.4 : 10.5; g.frame(x, y, z, L.yaw(i)); g.paint('#23493f', 0.6, 0.2).ao(0.8, 1); for (const a of [-1, 1]) g.box((a * w) / 3, -2, -0.2, 0.3, 7 + h, 0.3, Face.Sides); g.paint('#f2f3f0', 0.6, 0, 0.02, 0.3); g.box(0, 4.6, -0.05, w, h, 0.2, Face.All); g.paint('#ffffff', 0.5, 0, 0.03, 0.2).ao(1, 1); g.panel(0, 4.6 + h / 2 - w / 16, 0.07, w - 0.4, w / 8 - 0.05, atlas.get(`ad${(k * 4 + 6) % AD_COUNT}`)); }
  for (const [s, o] of [[884, 40], [900, 40.5], [1060, 46], [1076, 46]] as const) { const i = track.idx(s), x = L.x[i] + L.ox[i] * o, z = L.z[i] + L.oz[i] * o; if (!site.free(x, z, 3, Occ.Road)) continue; const g = st.cellAt(x, z); g.frame(x, site.ground(x, z), z, L.yaw(i)); g.paint('#2a3337', 0.6, 0.2).ao(1, 1); for (const a of [-5, 0, 5]) g.box(a, -2, -0.4, 0.4, 7, 0.4, Face.Sides); g.box(0, 3.6, -0.1, 15.4, 7, 0.3, Face.All); g.paint('#ffffff', 0.5, 0, 0.03, 0.2); for (let r = 0; r < 3; r++) g.panel(0, 4 + r * 2.1, 0.08, 14.6, 1.83, atlas.get(`ad${(s + r * 9) % AD_COUNT}`)); }
  if (!low) for (let k = 0; k < 15; k++) { // poles of the driving range, nets between them
    const s = 900 + (k % 8) * 16, o = 118 + (k >= 8 ? 60 : 0), i = track.idx(s), x = L.x[i] + L.ox[i] * o, z = L.z[i] + L.oz[i] * o; if (!site.free(x, z, 2, Occ.Road)) continue; const g = st.cellAt(x, z), y = site.ground(x, z); g.frame(x, y, z, L.yaw(i)); g.paint('#5d7a70', 0.6, 0.3).ao(0.9, 1); g.box(0, -1, 0, 0.42, 27, 0.42, Face.Sides); if (k % 8 < 7) g.box(8, 25.6, 0, 16, 0.12, 0.12, Face.All);
  }
  // power line over the fields beyond the second corner and one red and white mast on the hill
  let prev: V3[] | null = null; for (let k = 0; k < 5; k++) { const x = 1010 + k * 12 - 95 * k * 0.4, z = 540 - k * 185, y = site.ground(x, z), g = st.cellAt(x, z), H = 44; site.claim(x, z, 5); g.frame(x, y, z, 0.25); g.paint('#8c959a', 0.55, 0.45).ao(1, 1); for (const a of [-1, 1]) for (const b of [-1, 1]) g.beam(a * 3.4, -2, b * 3.4, a * 0.7, H, b * 0.7, 0.24); if (!low) for (let q = 0; q < 7; q++) { const h0 = q * 5.6, h1 = h0 + 5.6, r0 = lerp(3.4, 0.7, h0 / H), r1 = lerp(3.4, 0.7, h1 / H); for (let f = 0; f < 4; f++) g.sub(0, 0, 0, (f * Math.PI) / 2, () => { g.beam(-r0, h0, r0, r1, h1, r1, 0.13); g.beam(r0, h0, r0, -r1, h1, r1, 0.13); }); } const arms: V3[] = []; for (const h of [29, 35, 41]) { g.box(0, h, 0, 13 - (h - 29) * 0.3, 0.5, 0.7, Face.All); for (const a of [-1, 1]) { const X = a * (6 - (h - 29) * 0.15); arms.push([x + Math.cos(0.25) * X, y + h - 1.6, z - Math.sin(0.25) * X]); } }
    if (prev && !low) for (let q = 0; q < 6; q++) { const u = prev[q], v = arms[q], c = st.cellAt((u[0] + v[0]) / 2, (u[2] + v[2]) / 2); c.frame(0, 0, 0).paint('#5a6268', 0.6, 0.3).ao(1, 1); for (let m = 0; m < 6; m++) { const f = m / 6, h = (m + 1) / 6, sag = (t: number) => -4 * 5 * t * (1 - t); c.beam(lerp(u[0], v[0], f), lerp(u[1], v[1], f) + sag(f), lerp(u[2], v[2], f), lerp(u[0], v[0], h), lerp(u[1], v[1], h) + sag(h), lerp(u[2], v[2], h), 0.08); } } prev = arms; }
  { const x = 470, z = -395, y = site.ground(x, z), g = st.cellAt(x, z); if (site.free(x, z, 4, Occ.Road)) { site.claim(x, z, 6); g.frame(x, y, z, 0.4); for (let q = 0; q < 9; q++) { const h0 = q * 5.4, h1 = h0 + 5.4, r0 = lerp(3, 0.5, h0 / 48.6), r1 = lerp(3, 0.5, h1 / 48.6); g.paint(q % 2 ? '#eceeee' : '#c23a2c', 0.55, 0.2).ao(1, 1); for (let f = 0; f < 4; f++) g.sub(0, 0, 0, (f * Math.PI) / 2, () => { g.beam(r0, h0 - (q ? 0 : 2), r0, r1, h1, r1, 0.26); g.beam(-r0, h0, r0, r1, h1, r1, 0.12); }); } g.paint('#e8eaea', 0.5); for (const h of [38, 43]) g.cyl(0, h, 0, 1.3, 1.3, 1.6, 8); } }
  // the west control tower: a square cabin on a shaft where the course can be cut in two
  { const raw = track.survey!.buildings.find((b) => b[0] === 6); if (raw) { const b = blockOf(st, raw), y = site.ground(b.x, b.z), g = st.cellAt(b.x, b.z); site.claim(b.x, b.z, 6); g.frame(b.x, y, b.z, b.yaw); g.paint('#dcddd8', 0.85, 0, 0, 0.7).ao(0.7, 1); g.box(0, -2, 0, 6.2, 9.4, 6.2, Face.Sides); g.paint('#13806f', 0.6).ao(1, 1); g.box(0, 6.9, 0, 7.6, 0.6, 7.6, Face.All); g.paint('#ffffff', 0.12, 0.35, 0.06); g.box(0, 7.5, 0, 7.0, 2.6, 7.0, Face.Sides, atlas.get('glass')); g.paint('#eff0ed', 0.6).ao(1, 1); g.box(0, 10.1, 0, 8.4, 0.5, 8.4, Face.All); g.paint('#c9ced4', 0.4, 0.5); g.cyl(1.6, 10.6, 1.6, 0.1, 0.04, 6, 5); } }
  void smoothstep;
}
