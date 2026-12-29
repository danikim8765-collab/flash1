/**
 * VALFAGNE: the woods, buildings, stands and lanes of the Ardennes valley, each where the survey found it (src/track/survey.ts).
 * Shapes and colours are our own; nobody's name or logo is copied.
 */
import { clamp, lerp, mod } from '../../core/math';
import { blankSample, type Track } from '../../track/track';
import type { Survey } from '../../track/survey';
import { armco, type Edge, type Line, Pad, STYLE, Wall } from './barriers';
import { grandstand, standing } from './crowd';
import type { PlantSet } from './foliage';
import { Face } from './geo';
import { house, noise2, type HouseStyle } from './kit';
import { bigScreen, vehicle } from './props';
import { Occ } from './site';
import type { Stage } from './stage';
import { ROOF_FROM } from '../engine/landmask';

type Edges = Record<1 | -1, Edge>;
/** slate, whitewash and grey stone */
const ARDENNES: HouseStyle = { kind: 'villa', walls: ['#e6e3dc', '#d5d2c9', '#b9b2a6', '#e9e7e2', '#a8745a'], roofs: ['#3b4249', '#454c53', '#33393f', '#514a45'], wins: ['winA', 'winB', 'winC'], doors: ['doorA', 'doorB'], glow: 0.35, plinth: '#8b8880' };

interface Block { x: number; z: number; yaw: number; w: number; d: number; y: number; kind: number; h: number }
/** a surveyed outline as the smallest rectangle round it, its front (+Z) turned to the road */
function blockOf(st: Stage, b: readonly number[]): Block {
  const P: [number, number][] = []; for (let i = 3; i < b.length; i += 2) P.push([b[i] / 10, b[i + 1] / 10]);
  let best = { A: 1e12, x: 0, z: 0, a: 0, w: 0, d: 0 };
  for (let q = 0; q < 90; q++) {
    const a = (q * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x, z] of P) { const u = x * c - z * s, v = x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0); if (A < best.A - 0.5) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { A, x: u * c + v * s, z: -u * s + v * c, a, w: u1 - u0, d: v1 - v0 }; }
  }
  // the long side is the front, and it looks at the lap
  let { a: yaw, w, d } = best; if (d > w) { yaw += Math.PI / 2; [w, d] = [d, w]; }
  const p = st.track.project(best.x, best.z, -1), i = p.i, tx = st.track.x[i] - best.x, tz = st.track.z[i] - best.z; if (Math.sin(yaw) * tx + Math.cos(yaw) * tz < 0) yaw += Math.PI;
  return { x: best.x, z: best.z, yaw, w, d, y: b[2] / 10, kind: b[0], h: b[1] / 10 };
}

/** the big stand on the climb sits on two floors of glass */
function lounge(st: Stage, b: Block, _seats: void) {
  const { atlas, site } = st, g = st.cellAt(b.x, b.z), fx = b.x + Math.sin(b.yaw) * b.d / 2, fz = b.z + Math.cos(b.yaw) * b.d / 2, [lo] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2), y = b.y; g.frame(fx, y, fz, b.yaw); const h = 5.2, n = Math.round(b.w / 6), m = b.w / n;
  g.paint('#8f979d', 0.8, 0, 0, 1).ao(0.7, 1); g.box(0, lo - y - 1, -b.d / 2, b.w, h + y - lo + 1, b.d, Face.Sides); g.paint('#d9dcde', 0.6).ao(1, 1); g.box(0, 2.5, 0.9, b.w, 0.22, 2.0, Face.All); g.box(0, h - 0.1, 0.9, b.w, 0.24, 2.0, Face.All);
  for (let k = 0; k < n; k++) { const x = (k - (n - 1) / 2) * m; g.paint('#ffffff', 0.12, 0.35, 0.05, 0.1).ao(1, 1); g.panel(x, 2.75, 0.04, m - 0.3, 2.2, atlas.get('glass')); g.panel(x, 0.15, 0.04, m - 0.3, 2.2, atlas.get('glass')); g.paint('#596068', 0.5, 0.4); g.box(x + m / 2, lo - y - 1, 1.7, 0.2, h + y - lo + 1, 0.2, Face.Sides); }
}

/** a long open bank of seats, empty this weekend but for a few */
function terrace(st: Stage, b: Block) {
  const { site } = st, g = st.cellAt(b.x, b.z), n = st.spec.tier === 'low' ? 8 : 20, D = Math.min(b.d, 26), [lo, hi] = site.footing(b.x, b.z, b.yaw, b.w / 2, D / 2), y = lo + Math.min(1.5, (hi - lo) * 0.4), c = Math.cos(b.yaw), q = Math.sin(b.yaw); site.claimBox(b.x, b.z, b.yaw, b.w / 2 + 2, b.d / 2 + 2); g.frame(b.x + q * D / 2, y, b.z + c * D / 2, b.yaw);
  for (let k = 0; k < n; k++) { const z = (-k * D) / n, h = 0.6 + (k * 9) / n, t = D / n, u = 9 / n; g.paint('#9b9f9f', 0.9, 0, 0, 1).ao(0.8, 1); g.quad(-b.w / 2, h, z, b.w / 2, h, z, b.w / 2, h, z - t, -b.w / 2, h, z - t); g.paint('#41597a', 0.7, 0, 0, 0.5).ao(0.7, 1); g.quad(-b.w / 2, h, z - t, b.w / 2, h, z - t, b.w / 2, h + u, z - t, -b.w / 2, h + u, z - t); }
  g.paint('#a9adac', 0.9, 0, 0, 1).ao(0.6, 1); g.quad(-b.w / 2, lo - y - 1, 0, b.w / 2, lo - y - 1, 0, b.w / 2, 0.6, 0, -b.w / 2, 0.6, 0); g.quad(b.w / 2, lo - y - 1, -D, -b.w / 2, lo - y - 1, -D, -b.w / 2, 9.6, -D, b.w / 2, 9.6, -D); for (const e of [-1, 1]) { const X = (e * b.w) / 2, f = e > 0; g.quad(X, lo - y - 1, f ? 0 : -D, X, lo - y - 1, f ? -D : 0, X, f ? 9.6 : 0.6, f ? -D : 0, X, f ? 0.6 : 9.6, f ? 0 : -D); }
  for (let k = 0; k < 160 * st.spec.crowd; k++) { const r = site.rng.next(), X = site.rng.range(-0.48, 0.48) * b.w, Z = -r * D; st.person(700, b.x + q * D / 2 + c * X + q * Z, y + 0.6 + r * 9 - 0.2, b.z + c * D / 2 - q * X + c * Z, 1.5, site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), 0.5, 0.5, 0.5, 0); }
}

/** what protects which stretch, and where people sit: before the barriers are built */
export function planValfagne(st: Stage, edges: Edges) {
  const { track, site, spec } = st, sv = track.survey!, low = spec.tier === 'low', L = edges[1], R = edges[-1];
  const seats = (x: number, z: number, yaw: number, w: number, rows: number, roof: boolean, s: number, y0?: number, fill = 0.86) => {
    const n = Math.max(1, Math.round(w / 32)), bw = w / n, D = rows * 0.86;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) * bw - w / 2, X = x + Math.cos(yaw) * u, Z = z - Math.sin(yaw) * u, cx = X - Math.sin(yaw) * D / 2, cz = Z - Math.cos(yaw) * D / 2; if (!site.freeBox(cx, cz, yaw, bw / 2 - 1, D / 2 - 1, Occ.Road)) continue;
      const [lo, hi] = site.footing(cx, cz, yaw, bw / 2, D / 2), y = y0 ?? clamp(lerp(lo, hi, 0.62), hi - 3, lo + 4); site.claimBox(cx, cz, yaw, bw / 2 + 1, D / 2 + 3); grandstand(st, X, y, Z, yaw, bw - 0.3, rows, 'ardennes', roof, fill, mod(s + u, track.length));
    }
  };
  if (sv.id === 'monza') {
    for (const [e, a, b] of [[L, 535, 635], [R, 610, 720], [R, 1760, 1840], [L, 1840, 1930], [L, 2140, 2320], [L, 2510, 2630], [R, 3580, 3650], [R, 3790, 3880], [L, 4750, 5040]] as const) {
      e.set(e.pad, a, b, Pad.Tyres);
      e.set(e.fence, a - 75, b + 75, 1);
    }
    for (const [a, b] of [[5150, 5793], [0, 560]]) {
      L.set(L.kind, a, b, Wall.Concrete);
      L.set(L.fence, a, b, 1);
    }
    for (const [s, side, width, rows, roof] of [
      [5500, 1, 144, 18, false], [5700, 1, 216, 24, true], [135, 1, 204, 22, true],
      [437, 1, 130, 16, false], [492, -1, 74, 16, false], [748, -1, 60, 14, false],
      [1730, -1, 72, 14, false], [1960, 1, 65, 16, false], [2340, 1, 56, 12, false],
      [2670, 1, 62, 14, false], [3520, -1, 80, 16, false], [3900, -1, 96, 14, false],
      [4650, 1, 112, 18, true], [5020, 1, 96, 16, false], [5180, 1, 110, 17, false],
    ] as const) {
      if (low && rows < 15) continue;
      const e = edges[side], i = track.idx(s);
      seats(e.x[i] + e.ox[i] * 9, e.z[i] + e.oz[i] * 9, e.yaw(i), width, low ? 12 : rows, roof, s);
    }
    bigScreen(st, L, 310, 12, 7);
    bigScreen(st, R, 4570, 12, 7);
    return;
  }
  // tyre walls with a painted belt where cars arrive fast; concrete along the pits, both old and new
  for (const [e, a, b] of [[L, 236, 318], [L, 1066, 1236], [R, 1172, 1330], [L, 2284, 2372], [R, 2388, 2452], [L, 2510, 2590], [L, 2860, 2990], [R, 3140, 3230], [R, 3760, 4020], [L, 4376, 4452], [R, 4520, 4604], [L, 4800, 4886], [L, 5030, 5230], [R, 5700, 5890], [R, 6010, 6140], [L, 6592, 6650]] as const) e.set(e.pad, a, b, Pad.Tyres);
  R.set(R.kind, 556, 880, Wall.Concrete); L.set(L.kind, 6700, 7004, Wall.Concrete); L.set(L.kind, 0, 190, Wall.Concrete); R.set(R.kind, 150, 214, Wall.Concrete);
  exitGaps(track, R);
  for (const [e, a, b] of [[L, 6680, 7004], [L, 0, 330], [L, 420, 820], [R, 556, 900], [L, 960, 1340], [R, 1040, 1500], [L, 2180, 2600], [R, 2520, 2700], [L, 2840, 3020], [R, 3700, 4060], [L, 6500, 6620]] as const) e.set(e.fence, a, b, 1); L.set(L.fence, 6620, 6690, 0);
  for (const raw of sv.buildings) {
    const b = blockOf(st, raw), s = track.project(b.x, b.z, -1).s, fx = b.x + Math.sin(b.yaw) * b.d / 2, fz = b.z + Math.cos(b.yaw) * b.d / 2;
    if (b.kind === 3) seats(fx, fz, b.yaw, b.w, 21, true, s); else if (b.kind === 4) seats(fx, fz, b.yaw, b.w, low ? 16 : 26, true, s);
    else if (b.kind === 5) seats(fx, fz, b.yaw, b.w, 18, false, s); else if (b.kind === 6) lounge(st, b, seats(fx, fz, b.yaw, b.w, 22, true, s, b.y + 5.2)); else if (b.kind === 9) terrace(st, b);
  }
  // race-weekend stands on scaffolding: [from the start line, side, metres behind the barrier, width, rows]
  for (const [s, side, o, w, rows] of [[236, 1, 7, 34, 12], [6590, 1, 7, 56, 14], [6770, 1, 6, 62, 14], [2312, 1, 8, 50, 12], [2404, 1, 8, 34, 12], [2912, 1, 8, 58, 11], [3850, -1, 9, 60, 11], [3960, -1, 9, 58, 11], [4826, 1, 8, 32, 9], [1010, 1, 9, 44, 12], [1086, -1, 7, 30, 9]] as const) {
    if (low && rows < 12) continue; const e = edges[side], i = track.idx(s); let far = 0; for (let k = -w / 2; k <= w / 2; k += 4) { const j = track.idx(s + k); far = Math.max(far, (e.x[j] - e.x[i]) * e.ox[i] + (e.z[j] - e.z[i]) * e.oz[i]); }
    if (far < 9) seats(e.x[i] + e.ox[i] * (o + far), e.z[i] + e.oz[i] * (o + far), e.yaw(i), w, rows, s === 1086, s);
  }
  // … and everybody else stands on the banks
  if (!low) for (const [side, a, b, off, dens, depth] of [[1, 1000, 1230, 3, 2.2, 13], [-1, 1200, 1420, 3, 1.4, 9], [1, 1300, 1720, 4, 0.9, 7], [-1, 1500, 2150, 4, 0.5, 5], [1, 420, 540, 3, 1.4, 6], [1, 2180, 2290, 3, 1.4, 8], [-1, 2420, 2560, 3, 1.4, 8], [1, 2840, 3060, 3, 1.6, 10], [-1, 3640, 4040, 3, 1.8, 13], [1, 4360, 4470, 3, 1.0, 6], [-1, 5700, 5860, 4, 0.5, 5], [1, 6460, 6560, 3, 1.4, 7]] as const) standing(st, edges[side], a, b - a, off, dens, depth);
  bigScreen(st, L, 6830, 12, 7); bigScreen(st, L, 1330, 12, 7); bigScreen(st, R, 420, 12, 9) || bigScreen(st, L, 860, 12, 6); bigScreen(st, L, 2470, 11, 7); bigScreen(st, R, 4060, 11, 7); bigScreen(st, L, 6500, 11, 6);
}

export async function dressValfagne(st: Stage, _edges: Edges, P: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, sv = track.survey!, rng = site.rng, low = spec.tier === 'low', K = P.kinds;
  const park = sv.id === 'monza';
  if (park) { banking(st); portal(st, 1520); portal(st, 4300); }
  else { exitLane(st, sv); oldPits(st, sv); carParks(st, sv); }
  await breathe();
  // ── buildings ──
  for (const raw of sv.buildings) {
    const b = blockOf(st, raw); if ((b.kind >= 1 && b.kind <= 6) || b.kind === 9) continue; const y = site.ground(b.x, b.z);
    if (b.kind === 7) { inn(st, b); continue; }
    if (b.kind === 8) { house(st, st.cellAt(b.x, b.z), atlas, b.x, b.z, b.yaw, b.w, b.d, 2, { ...ARDENNES, walls: ['#a29b8d'] }, rng, low ? 0 : 1); site.claimBox(b.x, b.z, b.yaw, b.w / 2 + 1, b.d / 2 + 1); continue; }
    if (b.w * b.d < 24 || !site.freeBox(b.x, b.z, b.yaw, b.w / 2, b.d / 2, Occ.Road)) continue;
    site.claimBox(b.x, b.z, b.yaw, b.w / 2 + 1.5, b.d / 2 + 1.5);
    if (b.w > 17 || b.d > 15) shed(st, b, y); else house(st, st.cellAt(b.x, b.z), atlas, b.x, b.z, b.yaw, b.w, b.d, b.w > 9 ? 2 : 1, ARDENNES, rng, low ? 0 : 1);
  }
  await breathe();
  if (!park) paddock(st); for (const r of sv.roads) lane(st, r);
  if (!park) portal(st, 604);
  // ── the woods: spruce in dark blocks, beech and birch along their edges, as high as they were measured ──
  const W = sv.wood, C = W.cell, at = (ix: number, iz: number) => (ix < 0 || iz < 0 || ix >= W.w || iz >= W.h ? 0 : W.tall[iz * W.w + ix]), con = [K.conifer, K.conifer2], p = blankSample(); let n = 0;
  for (let iz = 0; iz < W.h; iz++) {
    if (iz % 24 === 0) await breathe();
    for (let ix = 0; ix < W.w; ix++) {
      const t = at(ix, iz); if (!t) continue;
      const x0 = W.x0 + (ix + 0.5) * C, z0 = W.z0 + (iz + 0.5) * C; track.project(x0, z0, -1, p); const out = Math.hypot(x0 - track.x[p.i], z0 - track.z[p.i]) - (p.d > 0 ? track.wallL[p.i] : track.wallR[p.i]);
      const rim = !at(ix - 1, iz) || !at(ix + 1, iz) || !at(ix, iz - 1) || !at(ix, iz + 1), odd = (ix + iz * 2) % 5, climb = park ? 0 : p.s > 930 && p.s < 1460 && out < 190 ? (p.d < 0 ? 0.9 : 0.72) : p.s >= 1460 && p.s < 2240 && out < 150 ? 0.5 : 0.07;
      // every tree where cars pass, the edges of every wood, and further in only what holds the canopy together
      const want = out < 26 ? (low ? 1.4 : 3.8) : out < ROOF_FROM + 24 ? (low ? 0.8 : 2.6) : rim ? (low ? 0.8 : out < 400 ? 2 : 1.1) : out < 330 ? (odd < 3 ? 0 : low ? 0.6 : 0.9) : 0;
      for (let k = park ? want * 0.43 : want; k > 0; k--) {
        if (k < 1 && !rng.chance(k)) break; const x = x0 + rng.range(-0.5, 0.5) * C, z = z0 + rng.range(-0.5, 0.5) * C; if (!site.free(x, z, 1.4, Occ.Road | Occ.Verge | Occ.Built)) continue;
        const spruce = W.spruce[iz * W.w + ix] ? !rng.chance(0.05) : rng.chance(climb), inner = out > 90 && !rim ? 1.25 : 1, h = clamp((t - rng.next() * 0.75) * 5, 3, 32), y = site.ground(x, z) - 0.2, g = rng.range(0.74, 1.12), yaw = rng.range(0, 6.28);
        if (spruce) { const s = Math.max(0.5, (h / 15) * 0.8); st.plant(rng.pick(con), x, y, z, s * inner, yaw, [g * 0.86, g * 0.93, g * 0.86], 0, 1.25 / inner); }
        else if (rng.chance(0.26)) { const s = h / 11.5 * 0.86; st.plant(K.birch, x, y, z, s, yaw, [g * 1.0, g * 1.02, g * 0.9], 0, 1.16); }
        else { const s = h / 10.5 * 0.92; st.plant(K.leafy, x, y, z, s * inner, yaw, [g * 0.98, g * 1.02, g * 0.86], 0, 1.08 / inner); }
        n++;
      }
    }
  }
  st.marks.trees = [n, 0, 0];
  // scrub and young birch on the banks that were too low to count as wood
  for (let q = 0; q < (low ? 120 : 520); q++) { const s = rng.next() * track.length, side = rng.chance(0.5) ? 1 : -1, d = site.wall(s, side) + rng.range(4, 26); track.at(s, side * d, p); if (site.pitSide(s, side, 20) || !site.free(p.x, p.z, 2) || noise2(p.x / 60, p.z / 60, 9) < 0.45) continue; const k = rng.range(0.22, 0.5); st.plant(rng.pick([K.leafy, K.birch, K.leafy]), p.x, site.ground(p.x, p.z) - 0.3, p.z, k, rng.range(0, 6.28), [0.92, 1, 0.8]); }
}

/** the way out of the pits: cut through the inside of the hairpin on its own strip of tarmac between rails, then along the road, first beside it and then behind its barrier, and in the end back onto it */
function exitLane(st: Stage, sv: Survey) {
  const { track, site } = st, E = track.exit!, W = E.way, X = sv.exit.x, Z = sv.exit.z, n = X.length, p = blankSample(), low = st.spec.tier === 'low', sty = STYLE.ardennes, first = 33, side = track.pit.side;
  const row = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1; return [(Z[b] - Z[a]) / l, -(X[b] - X[a]) / l]; };
  // the ground under a point `o` metres left of node i: the lane's own inside the hairpin, the road's before that
  const top = (i: number, o: number) => { const k = i - first; if (k >= 0) return W.y[Math.min(k, W.n - 1)] + W.lean![Math.min(k, W.n - 1)] * o; const [ax, az] = row(i); return track.project(X[i] + ax * o, Z[i] + az * o, track.idx(104 + 2 * i), p).y; };
  // the tarmac lies on whatever the ground does there: the bank of the first leg reaches into the lane, and so does that of the second
  const lay = (i: number, o: number) => { let y = top(i, o); if (i < first) return y + 0.05; const [ax, az] = row(i), x = X[i] + ax * o, z = Z[i] + az * o; for (const s of [i < 50 ? 104 + 2 * i : -1, i > 44 ? 306 + 2 * (i - 52) : -1]) if (s >= 0) { let k = track.idx(s), bd = 1e18; for (let j = k - 12; j < k + 12; j++) { const q = (track.x[j] - x) ** 2 + (track.z[j] - z) ** 2; if (q < bd) { bd = q; k = j; } } const d = (x - track.x[k]) * track.lx[k] + (z - track.z[k]) * track.lz[k]; if (Math.abs(d) < 26) y = Math.max(y, Math.min(track.topAt(k, d), top(i, o) + 0.9)); } return y + 0.09; }, flat = new Map<number, number>();
  const col = (i: number, q: number) => { const k = i * 8 + q; let y = flat.get(k); if (y === undefined) flat.set(k, (y = lay(i, q * 2.2 - 4.4))); return y; }, on = (i: number, o: number) => { const f = (o + 4.4) / 2.2, q = Math.min(3, Math.max(0, Math.floor(f + 1e-6))); return lerp(col(i, q), col(i, q + 1), f - q); };
  for (let i = 14; i < first + W.n - 1; i++) {
    const g = st.nearAt(i < 45 ? 104 + 2 * i : E.gate0), [ax, az] = row(i), [bx, bz] = row(i + 1), up = 0.035;
    const strip = (d0: number, d1: number, h: number, hex: string) => { g.frame(0, 0, 0).paint(hex, 0.9, 0, 0, 1).ao(1, 1); g.quad(X[i] + ax * d0, on(i, d0) + h, Z[i] + az * d0, X[i + 1] + bx * d0, on(i + 1, d0) + h, Z[i + 1] + bz * d0, X[i + 1] + bx * d1, on(i + 1, d1) + h, Z[i + 1] + bz * d1, X[i] + ax * d1, on(i, d1) + h, Z[i] + az * d1); };
    for (let q = -2; q < 2; q++) strip(q * 2.2, q * 2.2 + 2.2, up, '#5d5e60'); for (const e of [-1, 1]) if (i < first + E.open || e === side) strip(e * 3.2 - 0.07, e * 3.2 + 0.07, up + 0.03, '#dcdcd6');
    site.claim(X[i], Z[i], 5);
  }
  const rail = (pts: [number, number, number][], sd: 1 | -1, s0: number, s1: number) => {
    const m = pts.length, e: Line = { side: sd, x: new Float32Array(m), y: new Float32Array(m), z: new Float32Array(m), ox: new Float32Array(m), oz: new Float32Array(m) };
    pts.forEach((q, i) => { [e.x[i], e.y[i], e.z[i]] = q; }); for (let i = 0; i < m; i++) { const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1), dx = e.x[b] - e.x[a], dz = e.z[b] - e.z[a], l = Math.hypot(dx, dz) || 1; e.ox[i] = sd * dz / l; e.oz[i] = -sd * dx / l; }
    for (let i = 0; i < m - 1; i += 2) armco(st.nearAt(lerp(s0, s1, i / m)), e, i, Math.min(m - 1, i + 2), 0, sty, low);
  };
  const road = (s: number, w: number): [number, number, number] => { const i = track.idx(s), d = side * w; return [track.x[i] + track.lx[i] * d, track.topAt(i, d), track.z[i] + track.lz[i] * d]; }, edge = side > 0 ? track.wallL : track.wallR;
  for (const e of [1, -1] as const) {
    const end = e === side ? first + W.n - 5 : Math.floor(first + E.open), pts: [number, number, number][] = [];
    for (let i = 21; i <= end; i++) { const [ax, az] = row(i), o = e * 4.7; if (e === side && i > first + E.shut) break; pts.push([X[i] + ax * o, top(i, o), Z[i] + az * o]); }
    const s = e === side ? Math.ceil(E.gate1 / track.ds) * track.ds : Math.floor(E.gate0 / track.ds) * track.ds; pts.push(road(s, edge[track.idx(s)])); rail(pts, e, 146, s);
  }
  const outer: [number, number, number][] = []; for (let s = Math.floor(E.run0 / track.ds) * track.ds; s <= E.run1 + track.ds; s += track.ds) outer.push(road(s, track.exitRail(s))); rail(outer, side, E.run0, E.run1); for (const q of outer) site.claim(q[0], q[2], 3.5);
  // its tarmac behind the barrier of the road, white lines on both sides
  for (let s = Math.floor(E.run0 / track.ds) * track.ds - 6; s < E.wall1 + 18; s += track.ds) {
    const i = track.idx(s), t = s + track.ds, j = track.idx(t), g = st.nearAt(s); g.frame(0, 0, 0);
    const band = (a: number, b: number, c: number, d: number, h: number, hex: string) => { g.paint(hex, 0.9, 0, 0, 1).ao(1, 1); const [p0, p1, p2, p3] = side < 0 ? [road(s, c), road(t, d), road(t, b), road(s, a)] : [road(s, a), road(t, b), road(t, d), road(s, c)]; g.quad(p0[0], p0[1] + h, p0[2], p1[0], p1[1] + h, p1[2], p2[0], p2[1] + h, p2[2], p3[0], p3[1] + h, p3[2]); };
    const a0 = Math.min(edge[i], track.pitD[i] - 1) + 0.15, a1 = Math.min(edge[j], track.pitD[j] - 1) + 0.15, b0 = track.pitD[i] + 3.6, b1 = track.pitD[j] + 3.6; for (let q = 0; q < 3; q++) band(lerp(a0, b0, q / 3), lerp(a1, b1, q / 3), lerp(a0, b0, (q + 1) / 3), lerp(a1, b1, (q + 1) / 3), 0.065, '#5d5e60');
    band(track.pitD[i] + 3.13, track.pitD[j] + 3.13, track.pitD[i] + 3.27, track.pitD[j] + 3.27, 0.085, '#dcdcd6');
  }
  // cushions on both ends of the rail between road and lane
  for (const [s, way] of [[E.wall0, -1], [E.wall1, 1]] as const) for (let q = 0; q < 3; q++) { const i = track.idx(s), a = way * (0.5 + q * 0.85), d = side * (edge[i] + 0.1), g = st.nearAt(s); g.frame(track.x[i] + track.lx[i] * d + track.tx[i] * a, track.topAt(i, d), track.z[i] + track.lz[i] * d + track.tz[i] * a, Math.atan2(track.tx[i], track.tz[i])); g.paint(q % 2 ? '#e8e6dd' : '#c5281f', 0.6, 0, 0, 0.6).ao(0.7, 1); g.box(0, 0, 0, 0.62 - q * 0.08, 0.95, 0.8); g.frame(0, 0, 0); }
}
/** … and the gaps it needs in the barrier of the road */
export function exitGaps(track: Track, R: Edge) {
  const E = track.exit; if (!E) return; const ds = track.ds;
  for (const [a, b] of [[Math.floor(E.gate0 / ds), Math.ceil(E.gate1 / ds)], [Math.floor(E.run0 / ds), Math.round(E.wall0 / ds)], [Math.round(E.wall1 / ds), Math.floor(E.run1 / ds) + 1]]) for (let i = a; i < b; i++) R.kind[i] = Wall.None;
  // nobody could read a board on the lane's side of the rail, and it would stand in the way
  R.bare = new Uint8Array(track.n); for (let i = Math.floor(E.run0 / ds) - 5; i < E.run1 / ds + 1; i++) R.bare[i] = 1;
}

/** the pits of the long-distance races: small white bays stepping down the hill in a red steel frame, their own lane in front with the red stripe down its middle */
function oldPits(st: Stage, sv: Survey) {
  const { track, site, spec, atlas } = st, low = spec.tier === 'low', raw = sv.buildings.find((b) => b[0] === 2); if (!raw) return; const b = blockOf(st, raw), s0 = track.project(b.x, b.z, -1).s, n = low ? 14 : 28, w = b.w / n, p = blankSample(), from = s0 - b.w / 2, D = 14;
  // the lane, laid over the ground strip by strip
  const strip = (sa: number, sb: number, d0: number, d1: number, up: number, hex: string) => {
    const P = (s: number, o: number) => { track.at(s, -(site.wall(s, -1) + o), p); return [p.x, site.ground(p.x, p.z) + up, p.z]; }, A = P(sa, d0), B = P(sb, d0), C = P(sb, d1), E = P(sa, d1), g = st.nearAt(sa);
    g.frame(0, 0, 0).paint(hex, 0.88, 0, 0, 1).ao(1, 1); g.quad(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2], E[0], E[1], E[2]);
  };
  for (let s = from - 26; s < s0 + b.w / 2 + 16; s += 4) { strip(s, s + 4, 0.35, 10.4, 0.10, '#606368'); strip(s, s + 4, 3.0, 5.2, 0.13, '#b52a22'); strip(s, s + 4, 2.72, 2.94, 0.135, '#e6e6e0'); strip(s, s + 4, 5.26, 5.48, 0.135, '#e6e6e0'); }
  for (let k = 0; k < n; k++) {
    const s = from + (k + 0.5) * w; track.at(s, -(site.wall(s, -1) + 10.5), p); const x = p.x, z = p.z, yaw = Math.atan2(p.lx, p.lz), y = site.ground(x + Math.sin(yaw) * 1.5, z + Math.cos(yaw) * 1.5) + 0.05, g = st.cellAt(x, z), H1 = 3.7, H2 = 6.7;
    site.claimBox(x - Math.sin(yaw) * D / 2, z - Math.cos(yaw) * D / 2, yaw, w / 2 + 1, D / 2 + 2); g.frame(x, y, z, yaw);
    g.paint('#e9eaea', 0.75, 0, 0, 1).ao(0.7, 1); g.box(0, -3.5, -D / 2, w, 3.5 + H1, D, Face.L | Face.R | Face.B); g.quad(-w / 2, 3.05, 0, w / 2, 3.05, 0, w / 2, H1, 0, -w / 2, H1, 0); for (const e of [-1, 1]) g.box(e * (w / 2 - 0.35), -1, -0.2, 0.7, 4.1, 0.42, Face.F | Face.L | Face.R);
    // the open bay: dark inside, one in three with its shutter down
    if (k % 3 === 1) { g.paint('#c4cace', 0.5, 0.3).ao(0.75, 1); for (let r = 0; r < (low ? 1 : 4); r++) { const h = 3.05 / (low ? 1 : 4); g.quad(-w / 2 + 0.7, r * h, -0.06, w / 2 - 0.7, r * h, -0.06, w / 2 - 0.7, (r + 1) * h, -0.12, -w / 2 + 0.7, (r + 1) * h, -0.12); } }
    else { g.paint('#5b6065', 0.8).ao(0.25, 0.6); g.quad(-w / 2 + 0.7, 0.03, -7, w / 2 - 0.7, 0.03, -7, w / 2 - 0.7, 3.05, -7, -w / 2 + 0.7, 3.05, -7); g.quad(-w / 2 + 0.7, 0.02, 0, w / 2 - 0.7, 0.02, 0, w / 2 - 0.7, 0.02, -7, -w / 2 + 0.7, 0.02, -7); g.quad(-w / 2 + 0.7, 0, 0, -w / 2 + 0.7, 0, -7, -w / 2 + 0.7, 3.05, -7, -w / 2 + 0.7, 3.05, 0).quad(w / 2 - 0.7, 0, -7, w / 2 - 0.7, 0, 0, w / 2 - 0.7, 3.05, 0, w / 2 - 0.7, 3.05, -7); }
    g.paint('#d3d7d9', 0.7).ao(1, 1); g.box(0, H1, -D / 2 + 1.1, w, 0.28, D + 2.2, Face.All); g.paint('#1f2a33', 0.5); g.panel(0, 3.12, 0.03, 2.2, 0.46);
    // glass boxes behind the terrace
    g.paint('#ffffff', 0.12, 0.35, 0.05, 0.1).ao(1, 1); g.panel(0, H1 + 0.28, -3.2, w - 0.3, 2.5, atlas.get('glass')); g.paint('#dfe3e4', 0.7).ao(0.8, 1); g.box(0, H1 + 0.28, -3.2 - (D - 3.2) / 2 - 0.05, w, H2 - H1 - 0.28, D - 3.2, Face.Sides); g.paint('#59616a', 0.55, 0.2).ao(0.95, 1); g.box(0, H2, -D / 2 - 0.2, w, 0.26, D + 2.6, Face.All);
    // the red frame that carries stairs and terraces
    g.paint('#b5291f', 0.5, 0.2).ao(0.8, 1); for (const e of low ? [-1] : [-1, 1]) { g.box(e * (w / 2 - 0.09), -0.5, 1.95, 0.18, H2 + 0.6, 0.18, Face.Sides); } g.box(0, H1 + 0.02, 2.14, w, 0.3, 0.12, Face.Sides | Face.D); g.box(0, H2 - 0.05, 1.98, w, 0.2, 0.14, Face.Sides | Face.D);
    if (k % 5 === 2) { g.beam(-w / 2, 0.1, 2.5, w / 2, H1 + 0.2, 2.5, 0.16, 0.24); g.beam(-w / 2, 0.1, 3.5, w / 2, H1 + 0.2, 3.5, 0.16, 0.24); g.paint('#8c9196', 0.8); for (let q = 1; q < 12; q++) g.box(-w / 2 + (w * q) / 12, (H1 * q) / 12, 3.0, w / 12, 0.05, 0.95, Face.All); }
    if (!low) { g.paint('#cfd6dc', 0.35, 0.6).ao(1, 1); g.box(0, H1 + 1.34, 2.0, w, 0.06, 0.06); g.box(0, H1 + 0.8, 2.0, w, 0.04, 0.04); const c = Math.cos(yaw), q = Math.sin(yaw); for (let i = 0; i < 4 * spec.crowd; i++) { const X = site.rng.range(-w / 2, w / 2), Z = site.rng.range(-2.2, 1.6); st.person(s, x + c * X + q * Z, y + H1 + 0.26, z - q * X + c * Z, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), 0.5, 0.5, 0.5, 0); } }
  }
}

/** the inn by the stream: whitewash and black beams under a steep slate roof, a low glazed hall beside it */
function inn(st: Stage, b: Block) {
  const { site, atlas } = st, g = st.cellAt(b.x, b.z), low = st.spec.tier === 'low', big = b.w > 25, w = big ? 34 : 17, d = big ? 24 : 12, [lo, hi] = site.footing(b.x, b.z, b.yaw, w / 2, d / 2), y = Math.min(hi, lo + 3); site.claimBox(b.x, b.z, b.yaw, w / 2 + 2, d / 2 + 2); g.frame(b.x, y, b.z, b.yaw);
  g.paint('#7d7a72', 0.95, 0, 0, 1).ao(0.6, 0.9); g.box(0, lo - y - 1.5, 0, w + 0.3, y - lo + 1.7, d + 0.3, Face.Sides | Face.T);
  if (big) {
    g.paint('#2f3338', 0.7).ao(0.8, 1); g.box(0, 0.2, 0, w, 3.6, d, Face.Sides); const n = 9; for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => { for (let k = 0; k < n; k++) { g.paint('#ffffff', 0.12, 0.3, 0.25, 0.1).ao(1, 1); g.panel((k - (n - 1) / 2) * (w / n), 0.5, d / 2 + 0.03, w / n - 0.35, 2.7, atlas.get('glass')); } });
    g.paint('#3b4046', 0.8, 0, 0, 1).ao(1, 1); g.box(0, 3.8, 0, w + 2.6, 0.45, d + 2.6, Face.All); g.hip(0, 4.25, 0, w - 7, d - 6, 2.4, 0.2); return;
  }
  const H = 6.2; g.paint('#eeebe3', 0.9, 0, 0, 0.8).ao(0.75, 1); g.box(0, 0.2, 0, w, H, d, Face.Sides); g.paint('#33383e', 0.85, 0, 0, 1).ao(1, 1); g.gable(0, H + 0.2, 0, w, d, 6.8, 0.7, '#eeebe3');
  for (const f of [0, Math.PI]) g.sub(0, 0, 0, f, () => {
    g.paint('#23201d', 0.9).ao(1, 1); const z = d / 2 + 0.03; for (const yy of [0.2, 3.1, H]) g.box(0, yy, z, w + 0.1, 0.24, 0.08, Face.F | Face.T | Face.D); for (let k = 0; k <= 8; k++) g.box(-w / 2 + (w * k) / 8, 0.2, z, 0.22, H, 0.08, Face.F | Face.L | Face.R); if (!low) for (let k = 0; k < 8; k += 7) { g.beam(-w / 2 + (w * k) / 8, 3.2, z, -w / 2 + (w * (k + 1)) / 8, H, z, 0.2, 0.06); g.beam(-w / 2 + (w * k) / 8, 3.0, z, -w / 2 + (w * (k + 1)) / 8, 0.3, z, 0.2, 0.06); }
    for (let r = 0; r < 2; r++) for (let k = 1; k < 7; k++) { g.paint('#ffffff', 0.5, 0, 0.25, 0.2); g.panel(-w / 2 + (w * (k + 0.5)) / 8, 0.75 + r * 2.95, d / 2 + 0.02, 1.25, 1.55, atlas.get('winA')); }
    if (!low) for (let k = -1; k <= 1; k++) g.sub(k * 4.6, H + 1.0, d / 2 - 1.9, 0, () => { g.paint('#eeebe3', 0.9); g.box(0, 0, 0, 1.9, 2.0, 1.6, Face.Sides); g.paint('#ffffff', 0.5, 0, 0.3); g.panel(0, 0.4, 0.82, 1.1, 1.2, atlas.get('winA')); g.paint('#33383e', 0.85); g.gable(0, 2.0, 0, 2.1, 1.7, 0.9, 0.2); });
  });
  g.paint('#8a5a48', 0.9).ao(1, 1); for (const e of [-1, 1]) g.box(e * w * 0.3, H + 4, -0.8, 1.1, 5.0, 0.9);
}

/** a plain steel portal over the road with the circuit's name on it, where the long-distance races start */
function portal(st: Stage, s: number) {
  const { track, site, atlas } = st, p = track.at(s, 0), g = st.nearAt(s), a = -(site.wall(s, 1) * 0.42 + 4), b = site.wall(s, -1) + 0.9, cx = (a + b) / 2, w = b - a, H = 6.4; g.frame(p.x, p.y, p.z, Math.atan2(-p.tx, -p.tz)); g.paint('#23282d', 0.5, 0.4).ao(0.9, 1);
  for (const x of [a, b]) for (const z of [-0.45, 0.45]) g.box(x, -1.5, z, 0.26, H + 2.9, 0.26, Face.Sides); for (const yy of [H, H + 1.3]) for (const z of [-0.45, 0.45]) g.box(cx, yy, z, w, 0.14, 0.14, Face.All); const n = Math.round(w / 2); for (let k = 0; k < n; k++) g.beam(a + (w * k) / n, H + (k % 2 ? 1.3 : 0.1), 0.45, a + (w * (k + 1)) / n, H + (k % 2 ? 0.1 : 1.3), 0.45, 0.07);
  for (const f of [0, Math.PI]) g.sub(cx, 0, 0, f, () => { g.paint('#10151a', 0.5); g.box(0, H - 0.1, 0.6, 12.6, 1.7, 0.12, Face.All); g.paint('#ffffff', 0.45, 0, 0.12, 0.1).ao(1, 1); g.panel(0, H - 0.02, 0.67, 12.2, 1.52, atlas.get('title')); });
}

const PAINTS: [string, string][] = [['car0', '#c9cdd1'], ['car1', '#23272c'], ['car2', '#9c2720'], ['car3', '#2c4a73']];
/** rows of parked cars, as many as people who came to watch */
function carParks(st: Stage, sv: Survey) {
  const { site, spec, track } = st, rng = site.rng, low = spec.tier === 'low', p = blankSample(); if (low) return;
  for (const [n, hex] of PAINTS) st.propKind(n, 620, (g) => { g.paint(hex, 0.3, 0.3, 0, 0.1).ao(0.55, 1); g.box(0, 0.32, 0, 1.76, 0.56, 4.4); g.paint('#10151a', 0.12, 0.4).ao(1, 1); const a = 0.86, h = 1.42; g.quad(-0.8, a, 1.0, 0.8, a, 1.0, 0.64, h, 0.3, -0.64, h, 0.3).quad(0.8, a, -1.9, -0.8, a, -1.9, -0.64, h, -1.3, 0.64, h, -1.3).quad(0.8, a, 1.0, 0.8, a, -1.9, 0.64, h, -1.3, 0.64, h, 0.3).quad(-0.8, a, -1.9, -0.8, a, 1.0, -0.64, h, 0.3, -0.64, h, -1.3); g.paint(hex, 0.3, 0.3); g.quad(-0.64, h, 0.3, 0.64, h, 0.3, 0.64, h, -1.3, -0.64, h, -1.3); });
  const busy = (l: readonly number[]) => { let x = 0, z = 0; for (let i = 0; i < l.length; i += 2) { x += l[i]; z += l[i + 1]; } x /= l.length * 5; z /= l.length * 5; return x > -190 && x < 175 && z > -905 && z < -545; };
  for (const lot of sv.lots) {
    if (lot.length < 6 || busy(lot)) continue; let left = spec.tier === 'medium' ? 150 : 260;
    const n = lot.length / 2; let k = 0, best = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(lot[j * 2] - lot[i * 2], lot[j * 2 + 1] - lot[i * 2 + 1]); if (l > best) { best = l; k = i; } x0 = Math.min(x0, lot[i * 2] / 10); x1 = Math.max(x1, lot[i * 2] / 10); z0 = Math.min(z0, lot[i * 2 + 1] / 10); z1 = Math.max(z1, lot[i * 2 + 1] / 10); }
    const j = (k + 1) % n, ux = (lot[j * 2] - lot[k * 2]) / best, uz = (lot[j * 2 + 1] - lot[k * 2 + 1]) / best, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.hypot(x1 - x0, z1 - z0) / 2, near = track.project(cx, cz, -1, p), full = Math.hypot(cx - track.x[near.i], cz - track.z[near.i]) < 420 ? 0.62 : 0.3, yaw = Math.atan2(-uz, ux);
    const inside = (x: number, z: number) => { let c = false; for (let i = 0, q = n - 1; i < n; q = i++) { const ax = lot[i * 2] / 10, az = lot[i * 2 + 1] / 10, bx = lot[q * 2] / 10, bz = lot[q * 2 + 1] / 10; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; };
    for (let v = -R, r = 0; v < R; v += r++ % 2 ? 11.2 : 5.2) for (let u = -R; u < R && left > 0; u += 2.75) { const x = cx + ux * u - uz * v, z = cz + uz * u + ux * v; if (!inside(x, z) || !rng.chance(full * (0.6 + 0.5 * Math.sin(u * 0.13 + r))) || !site.free(x, z, 2, Occ.Road | Occ.Built)) continue; st.prop(PAINTS[rng.chance(0.42) ? 0 : rng.int(1, 3)][0], x, site.ground(x, z) + 0.03, z, yaw + (rng.chance(0.5) ? Math.PI : 0) + rng.range(-0.04, 0.04), 1, rng.range(0.95, 1.16), rng.range(0.92, 1.06), rng.range(0.75, 1.1)); left--; }
    site.claim(cx, cz, 4);
  }
}
/** halls and stores: metal walls, flat pitch */
function shed(st: Stage, b: Block, y: number) {
  const { site } = st, g = st.cellAt(b.x, b.z), h = b.w > 30 ? 6.2 : 4.6, [lo] = site.footing(b.x, b.z, b.yaw, b.w / 2, b.d / 2); g.frame(b.x, y, b.z, b.yaw); const c = site.rng.pick(['#c9cdcd', '#b9bfbd', '#d8d6cf', '#9aa6a0']);
  g.paint(c, 0.7, 0.1, 0, 1).ao(0.7, 1); g.box(0, lo - y - 1, 0, b.w, h + y - lo + 1, b.d, Face.Sides); g.paint('#565e63', 0.7, 0.2, 0, 1).ao(1, 1); g.gable(0, h, 0, b.w, b.d, b.d * 0.09, 0.4, c); g.paint('#e8ebea', 0.6, 0.1).ao(0.9, 1); const n = Math.floor(b.w / 7); for (let k = 0; k < n; k++) g.panel((k - (n - 1) / 2) * 7, 0, b.d / 2 + 0.03, 4.4, 3.6);
}
/** nothing is planted on a public lane (the ground itself shows it: engine/landmask.ts) */
function lane(st: Stage, r: readonly number[]) {
  const w = Math.max(2.4, r[0] / 10) / 2; for (let i = 2; i + 3 < r.length; i += 2) { const ax = r[i] / 10, az = r[i + 1] / 10, bx = r[i + 2] / 10, bz = r[i + 3] / 10, n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 4)); for (let k = 0; k <= n; k++) st.site.claim(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, w + 1.4); }
}
/** the working yard between the two pit lanes: lorries, motorhomes and white marquees in rows wherever the ground is bare and free */
function paddock(st: Stage) {
  const { track, site, spec } = st, rng = site.rng, v = track.survey!, W = v.wood, low = spec.tier === 'low', q = track.at(720, 0), tx = q.tx, tz = q.tz, lx = q.lx, lz = q.lz, yaw = Math.atan2(tx, tz), cols = ['#e8eaec', '#c5281f', '#1f2a33', '#dfe3e6', '#e6b823', '#2d6fb0', '#e8eaec'];
  const bare = (x: number, z: number) => { const ix = Math.floor((x - W.x0) / W.cell), iz = Math.floor((z - W.z0) / W.cell); return ix >= 0 && iz >= 0 && ix < W.w && iz < W.h ? v.cover[iz * W.w + ix] : 0; };
  for (let row = 0; row < 24; row++) for (let a = -330; a < 230; a += low ? 14 : 5.5) { // a along the hill, b away from it toward the other lane: three rows, a lane, three rows
    const across = row % 3, b = 25 + Math.floor(row / 3) * 31 + across * 11, x = q.x + tx * a - lx * b, z = q.z + tz * a - lz * b; if (bare(x, z) < 5 || noise2(a * 0.02, b * 0.05, 12) < -0.4) continue; const p = track.project(x, z, -1); if (Math.abs(p.d) < 30 || (p.d > 0 && (p.s > 6300 || p.s < 280))) continue;
    const turn = yaw + Math.PI / 2 + (across ? Math.PI : 0), tent = noise2(a * 0.031 + 7, b * 0.04, 13) > 0.5; if (!site.freeBox(x, z, turn, tent ? 3.2 : 1.6, 5, Occ.Built)) continue; const y = site.ground(x, z), g = st.cellAt(x, z);
    if (tent) { site.claimBox(x, z, turn, 3.2, 5); g.frame(x, y, z, turn); g.paint('#f0f1ef', 0.8, 0, 0, 0.4).ao(0.75, 1); g.box(0, -0.6, 0, 6.0, 3.1, 9.6, Face.Sides); g.paint('#fbfbf8', 0.8, 0, 0, 0.3).ao(1, 1); g.gable(0, 2.5, 0, 6.2, 9.8, 1.7, 0.1, '#f0f1ef'); }
    else { site.claimBox(x, z, turn, 1.6, 5); vehicle(g, x, y + 0.08, z, turn, rng.chance(0.8) ? 'truck' : 'bus', rng.pick(cols)); }
  }
}

/** Surviving north bend of the speed oval. The back straight passes under its concrete deck. */
function banking(st: Stage) {
  const point = (a: number, d: number, h = 0): [number, number, number] => {
    const fade = clamp(Math.min(a - .43, 3.22 - a) * 3, 0, 1);
    return [-170 - (300 + d) * Math.cos(a), 6.9 + (d + 7) * .65 * fade + h, -120 - (300 + d) * Math.sin(a)];
  };
  for (let i = 0; i < 137; i++) {
    const a = .46 + i * .02, b = a + .02, [x, y, z] = point(a, 0);
    const g = st.cellAt(x, z).frame(0, 0, 0);
    st.site.claimBox(x, z, -a, 10, 5);
    g.paint(i % 4 ? '#a5a293' : '#979589', .95).ao(.7, 1);
    g.quad(...point(a,-7), ...point(b,-7), ...point(b,7), ...point(a,7));
    g.paint('#79796e', .96);
    g.quad(...point(a,7,-.9), ...point(b,7,-.9), ...point(b,-7,-.9), ...point(a,-7,-.9));
    for (const d of [-7, 7]) {
      g.beam(...point(a,d,-.43), ...point(b,d,-.43), .48, 1);
      const [px, py, pz] = point(a,d);
      const p = st.track.project(px, pz, -1);
      if (Math.abs(p.d) > st.site.wall(p.s, p.d > 0 ? 1 : -1) + 6) {
        g.box(px, -6, pz, 1.3, py + 5.7, 1.3, Face.Sides);
        g.beam(px, py - 4, pz, x, y - .6, z, .86);
      }
    }
    g.paint('#d2cdb9', .8);
    g.beam(...point(a,7,.6), ...point(b,7,.6), .16);
    g.beam(...point(a,7), ...point(a,7,.75), .14);
  }
}
