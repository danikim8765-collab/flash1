import * as THREE from 'three';
import { loopDelta, mod } from '../../core/math';
import type { ThemeId } from '../../track/circuits';
import { type Edge, STYLE } from './barriers';
import { HERO_COUNT } from './atlas';
import { Face, type Geo } from './geo';
import { Occ } from './site';
import type { Stage } from './stage';

type Edges = Record<1 | -1, Edge>;
/** frame at the barrier: origin o metres behind it, +Z looking at oncoming traffic, turned `toe` radians toward the road */
function facing(g: Geo, st: Stage, e: Edge, i: number, o: number, toe = 0.18) {
  const t = st.track; g.frame(e.x[i] + e.ox[i] * o, e.y[i], e.z[i] + e.oz[i] * o, Math.atan2(-t.tx[i], -t.tz[i]) + e.side * toe);
}

/** 200/150/100/50 before the corner that ends each braking zone, on the outside, plus number + name boards */
export function buildSignage(st: Stage, edges: Edges) {
  const { track, atlas } = st, L = track.length, night = track.def.night, street = track.def.street;
  const done = new Set<number>();
  for (const z of track.brakeZones) {
    const c = track.corners[z.corner]; if (done.has(c.index) || z.vIn - z.vOut < 12) continue; done.add(c.index);
    const prev = track.corners[(c.index + track.corners.length - 1) % track.corners.length], room = mod(c.s0 - prev.s1, L), side = -c.dir as 1 | -1;
    for (const m of [200, 150, 100, 50]) {
      if (m > room - 12) continue;
      const s = mod(c.s0 - m, L), i = track.idx(s), e = edges[side]; if (st.site.pitSide(s, side, 10)) continue;
      const g = st.nearAt(s), k = street ? 0.78 : 1.15, y0 = 2.05, o = (e.pad[i] ? 1.4 : 0) + (street ? 0.02 : 1.0);
      facing(g, st, e, i, o, street ? 0.32 : 0.24);
      g.paint('#23262b', 0.7).ao(0.8, 1); if (street) g.box(0, 1.05, -0.05, 0.1, y0 - 0.95, 0.1, 15); else { g.box(-0.6 * k, -0.4, -0.05, 0.09, y0 + 0.5, 0.09, 15); g.box(0.6 * k, -0.4, -0.05, 0.09, y0 + 0.5, 0.09, 15); }
      g.box(0, y0 - 0.04, -0.05, 1.95 * k, 1.34 * k, 0.07, Face.Sides | Face.T);
      g.paint('#ffffff', 0.5, 0, night ? 1.0 : 0.12, 0.1).ao(1, 1); g.panel(0, y0, 0, 1.86 * k, 1.24 * k, atlas.get(`brake${m}`));
    }
  }
  for (const c of track.corners) {
    const s = mod(c.s0 - 14, L); let side = (track.inner ? -track.inner : c.dir) as 1 | -1; if (st.site.pitSide(s, side, 6)) side = -side as 1 | -1;
    const i = track.idx(s), e = edges[side], g = st.nearAt(s), y0 = 2.05; facing(g, st, e, i, (e.pad[i] ? 1.4 : 0) + (street ? 0.02 : 1.45), 0.3);
    g.paint('#23262b', 0.7).ao(0.8, 1); if (street) g.box(0, 1.05, -0.06, 0.1, y0 - 0.9, 0.1, 15); else for (const x of [-1.1, 1.1]) g.box(x, -0.4, -0.06, 0.08, y0 + 0.6, 0.08, 15); g.box(0, y0 - 0.03, -0.05, 2.9, 0.78, 0.06, Face.Sides | Face.T);
    g.paint('#ffffff', 0.5, 0, night ? 0.9 : 0.1, 0.1).ao(1, 1); g.panel(0, y0, 0, 2.84, 0.71, atlas.get(`corner${c.number}`));
  }
}

/** marshal posts: hut, two marshals, LED panel that faces the traffic */
export function buildMarshals(st: Stage, edges: Edges) {
  const { track, spec } = st, L = track.length, low = spec.tier === 'low', gap = low ? 420 : 300, spots: [number, 1 | -1][] = [];
  for (const c of track.corners) spots.push([mod(c.s0 - 40, L), -c.dir as 1 | -1]);
  for (let s = 60; s < L; s += gap) if (!spots.some((q) => Math.abs(loopDelta(q[0], s, L)) < gap * 0.45)) spots.push([s, (Math.round(s / gap) % 2 ? 1 : -1) as 1 | -1]);
  spots.forEach(([s, sd], q) => {
    let side = sd; if (st.site.pitSide(s, side, 14)) side = -side as 1 | -1;
    const e = edges[side], i = track.idx(s), g = st.nearAt(s), y0 = 2.0;
    facing(g, st, e, i, e.fence[i] ? 0.06 : 0.7, 0.26);
    g.paint('#2a2e34', 0.6, 0.2).ao(0.8, 1); g.box(0, -0.4, -0.12, 0.14, y0 + 0.6, 0.14); g.box(0, y0 - 0.06, -0.1, 1.62, 1.22, 0.16, Face.Sides | Face.T | Face.D);
    st.screen(g, 0, y0, 0, 1.5, 1.1, 1, (q % 2) * 0.5, 2.6);
    if (st.track.def.street) return;
    const ox = e.x[i] + e.ox[i] * 4.2, oz = e.z[i] + e.oz[i] * 4.2, yaw = e.yaw(i);
    if (!st.site.freeBox(ox, oz, yaw, 1.5, 1.2, Occ.Road | Occ.Built)) return;
    st.site.claimBox(ox, oz, yaw, 2, 1.6);
    g.frame(ox, Math.min(e.y[i], st.site.ground(ox, oz) + 0.3), oz, yaw);
    g.paint('#f2f2ee', 0.8).ao(0.6, 1); g.box(0, -0.8, 0, 2.6, 3.1, 1.9, Face.Sides); g.paint('#ff7a1a', 0.6).ao(1, 1); g.box(0, 2.3, 0.15, 3.0, 0.16, 2.6, Face.All); g.box(0, 0.75, 0.96, 2.62, 0.28, 0.03, Face.F);
    g.paint('#1d2329', 0.3); g.panel(0, 1.15, 0.97, 2.1, 0.85);
    for (const k of [-1, 1]) { const c = Math.cos(yaw), n = Math.sin(yaw), X = k * 1.9, Z = 0.9, px = ox + c * X + n * Z, pz = oz - n * X + c * Z; st.person(s, px, st.site.drawn(px, pz) - 0.05, pz, 1.78, 11 / 32, 0, 0.5, 0.05, 0.62, 0.36, 0.16, 0); }
  });
}

/** positions for bridges: straight, away from the pits and from corners */
export function planBridges(st: Stage, want: number): number[] {
  const { track, site } = st, L = track.length, out: number[] = [];
  const score = (s: number) => {
    let bend = 0; for (let k = -36; k <= 36; k += 6) bend = Math.max(bend, Math.abs(track.kappa[track.idx(s + k)]));
    const w = Math.max(site.wall(s, 1), site.wall(s, -1));
    const q = track.at(s, 0); if (track.def.water && track.waterAt(q.x, q.z) < track.def.water.half + 60) return -1; // not on top of a canal bridge
    return bend > 0.0035 || w > track.half(track.idx(s)) + 16 || Math.abs(track.rel(s)) < 420 ? -1 : 1 - bend * 100 - w * 0.01 + st.site.rng.next() * 0.12;
  };
  for (let q = 0; q < want; q++) {
    let best = 0, bs = -1;
    for (let s = 0; s < L; s += 12) {
      if (out.some((b) => Math.abs(loopDelta(b, s, L)) < L / (want + 1.6))) continue;
      const v = score(s); if (v > best) { best = v; bs = s; }
    }
    if (bs >= 0) out.push(bs);
  }
  return out;
}

export function buildBridge(st: Stage, s: number, theme: ThemeId, n: number) {
  const { track, atlas, site, spec } = st, q = track.at(s, 0), yaw = Math.atan2(-q.tx, -q.tz), low = spec.tier === 'low', night = track.def.night || theme === 'desert', sty = STYLE[theme];
  const wl = site.wall(s, 1) + 3.2, wr = site.wall(s, -1) + 3.2, x0 = -wl, x1 = wr, cx = (x0 + x1) / 2, w = x1 - x0, H = 6.9, W = 4.4; // local +X = right of the road
  const g = st.cellAt(q.x, q.z); g.frame(q.x, q.y, q.z, yaw);
  for (const x of [x0, x1]) { const c = Math.cos(yaw), n2 = Math.sin(yaw); site.claimBox(q.x + c * x, q.z - n2 * x, yaw, 5, 7); }
  const C = { river: ['#f1ece0', '#e8694a', '#b9b2a2'], coast: ['#f3eee3', '#e2572b', '#d9cfbb'], airfield: ['#dde1e3', '#1f4fa3', '#4a535c'], city: ['#2a2e3a', '#38c8ff', '#1b1e27'], forest: ['#7a5634', '#d8351f', '#4b3420'], desert: ['#d4b283', '#177a7d', '#a98456'], ardennes: ['#d9dcdc', '#b8362b', '#4a5157'], paulista: ['#eeefe6', '#00a372', '#34474c'], satoyama: ['#eceeec', '#c8372f', '#596066'] }[theme];
  // deck
  g.paint(C[0], 0.75, 0, 0, 0.7).ao(0.85, 1); g.box(cx, H, 0, w + 2, 0.55, W, Face.All);
  g.paint(C[2], 0.8).ao(0.9, 1);
  // long hero boards on both faces
  const gw = night ? 1.0 : 0.1, bh = 2.1, nb = Math.max(1, Math.round(w / (bh * 8)));
  for (const f of [0, Math.PI]) g.sub(cx, 0, 0, f, () => {
    g.paint('#ffffff', 0.45, 0, gw, 0.15).ao(1, 1); for (let k = 0; k < nb; k++) g.panel(-w / 2 + (w / nb) * (k + 0.5), H - 0.2, W / 2 + 0.06, w / nb, bh, atlas.get((k + n) % 2 ? 'title' : `hero${(n * 2 + k) % HERO_COUNT}`));
    g.paint(C[1], 0.5, 0, night ? 2 : 0, 0); g.box(0, H - 0.34, W / 2 + 0.05, w + 2, 0.13, 0.08, Face.F | Face.D | Face.T); g.box(0, H + 1.92, W / 2 + 0.05, w + 2, 0.1, 0.08, Face.F | Face.D | Face.T);
  });
  // supports
  for (const x of [x0, x1]) {
    const sgn = Math.sign(x);
    if (theme === 'coast' || theme === 'desert' || theme === 'river') { // arched masonry pier
      g.paint(C[0], 0.85, 0, 0, 1).ao(0.6, 1); g.box(x + sgn * 1.1, -3, 0, 3.0, H + 3, W + 0.8, Face.Sides);
      g.paint(C[2], 0.85, 0, 0, 1).ao(1, 1); g.box(x + sgn * 1.1, H - 0.35, 0, 3.5, 0.4, W + 1.3, Face.All); g.box(x + sgn * 1.1, 0, 0, 3.3, 0.9, W + 1.1);
      g.paint(theme === 'river' ? '#49525a' : theme === 'coast' ? '#c0603a' : '#c79f6e', 0.9, 0, 0, 1); g.hip(x + sgn * 1.1, H + 4.6, 0, 3.4, W + 1, 1.5, 0.4); g.paint(C[0], 0.85); for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(x + sgn * 1.1 + a * 1.35, H + 0.5, b * 2.2, 0.35, 4.1, 0.35, 15);
    } else {
      g.paint(C[0], 0.7, theme === 'city' ? 0.4 : 0).ao(0.7, 1); for (const b of [-1, 1]) { g.box(x, -3, b * (W / 2 - 0.3), 0.6, H + 3, 0.5, Face.Sides); g.beam(x, H - 2.8, b * (W / 2 - 0.3), x - sgn * 2.6, H, b * (W / 2 - 0.3), 0.3); }
      g.box(x + sgn * 1.6, -3, 0, 2.4, H + 5.6, W, Face.NoBottom); // stair tower
      g.paint(theme === 'city' ? '#cfe8ff' : '#ffffff', 0.2, 0.2, night ? 0.5 : 0, 0.1).ao(1, 1); for (const b of [0, Math.PI]) g.sub(x + sgn * 1.6, 0, 0, b, () => { for (let k = 0; k < 3; k++) g.panel(0, 1 + k * 2.6, W / 2 + 0.01, 1.7, 1.7, atlas.get('glass')); });
    }
  }
  if (theme === 'forest') { // covered wooden bridge
    g.paint('#39423c', 0.75, 0.1, 0, 0.9).ao(1, 1); g.gable(cx, H + 4.3, 0, w + 1, W + 0.4, 1.5, 0.5); g.paint(C[0], 0.85).ao(0.9, 1); for (let x = x0; x <= x1 + 0.1; x += w / (low ? 4 : 9)) for (const b of [-1, 1]) g.box(x, H + 0.5, b * (W / 2 - 0.1), 0.24, 3.9, 0.24, 15);
  } else if (theme === 'city') { g.paint('#1b1e27', 0.5, 0.3).ao(1, 1); g.box(cx, H + 4.2, 0, w + 1, 0.2, W + 0.6, Face.All); g.paint('#dff0ff', 0.4, 0, 3.2, 0); g.box(cx, H + 4.12, 0, w, 0.06, 0.3, Face.D); g.paint('#8d95a3', 0.4, 0.5); for (let x = x0; x <= x1 + 0.1; x += w / 6) for (const b of [-1, 1]) g.box(x, H + 0.5, b * (W / 2 - 0.1), 0.12, 3.8, 0.12, 15); }
  // people watching from the deck
  if (!low) { const c = Math.cos(yaw), sn = Math.sin(yaw); for (let k = 0; k < w * 0.9 * spec.crowd; k++) { const x = site.rng.range(x0, x1), z = (site.rng.chance(0.5) ? 1 : -1) * (W / 2 - 0.35), br = site.rng.range(0.4, 0.56); st.person(s, q.x + c * x + sn * z, q.y + H + 0.95, q.z - sn * x + c * z, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), br, br, br, night ? 0.35 : 0); } }
  if (night) st.light(q.x, q.y + H - 0.4, q.z, theme === 'city' ? '#8fd0ff' : '#ffd9a0', 1.6, 16, 'sign');
  void sty;
}

/** big screen on legs looking at the road / the stand opposite */
export function bigScreen(st: Stage, e: Edge, s: number, w = 11, gap = 4) {
  const { track, site } = st, i = track.idx(s), h = w * 0.56, x = e.x[i] + e.ox[i] * gap, z = e.z[i] + e.oz[i] * gap, yaw = e.yaw(i) + 0.0, y = Math.min(e.y[i], site.ground(x, z) + 0.4);
  if (!site.freeBox(x, z, yaw, w / 2 + 0.5, 1.4, Occ.Road | Occ.Built)) return false;
  site.claimBox(x, z, yaw, w / 2 + 1, 2);
  const g = st.cellAt(x, z); g.frame(x, y, z, yaw);
  g.paint('#1b1e24', 0.6, 0.3).ao(0.8, 1); for (const k of [-1, 1]) { g.box((k * w) / 2.6, -2, -0.3, 0.5, 6, 0.5, Face.Sides); g.beam((k * w) / 2.6, 0, -2.2, (k * w) / 2.6, 4, -0.3, 0.25); }
  g.box(0, 3.6, -0.35, w + 0.7, h + 0.7, 0.6, Face.All);
  st.screen(g, 0, 3.95, 0, w, h, 8, i % 3, 1.5, '#ffffff', 'live');
  g.paint('#ffffff', 0.5, 0, 0.5, 0).ao(1, 1); g.panel(0, 3.95 + h + 0.4, -0.02, w * 0.72, w * 0.09, st.atlas.get('title'));
  st.light(x, y + 6, z, '#a9c8ff', 1.2, 18, 'screen');
  return true;
}

/** scaffold tower with a TV camera */
export function cameraTower(st: Stage, e: Edge, s: number, h = 5.2) {
  const { track, site } = st, i = track.idx(s), o = 2.6 + (e.pad[i] ? 1.4 : 0), x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o, yaw = e.yaw(i);
  if (!site.freeBox(x, z, yaw, 1.2, 1.2, Occ.Road | Occ.Built)) return;
  site.claimBox(x, z, yaw, 1.4, 1.4);
  const g = st.nearAt(s), y = Math.min(e.y[i], site.ground(x, z)); g.frame(x, y, z, yaw);
  g.paint('#a7adb3', 0.5, 0.5).ao(0.8, 1);
  for (const a of [-1, 1]) for (const b of [-1, 1]) g.box(a, -1, b, 0.08, h + 2.1, 0.08, 15);
  for (let k = 0; k * 1.7 < h - 0.5; k++) for (const b of [-1, 1]) { g.beam(-1, k * 1.7, b, 1, k * 1.7 + 1.7, b, 0.05); g.beam(b, k * 1.7, -1, b, k * 1.7 + 1.7, 1, 0.05); }
  g.paint('#5a4a38', 0.9); g.box(0, h, 0, 2.2, 0.1, 2.2, Face.All); g.paint('#1f2933', 0.8).ao(1, 1); g.box(0, h + 0.1, 1.02, 2.1, 0.95, 0.04, Face.All);
  g.paint('#15181c', 0.4); g.box(0.1, h + 1.15, 0.7, 0.34, 0.4, 0.9, Face.All); g.cyl(0.1, h + 0.1, 0.6, 0.05, 0.05, 1.1, 5, false); g.box(0.1, h + 1.2, 1.2, 0.22, 0.24, 0.3, Face.All);
  g.paint('#ff2a18', 0.5, 0, 4, 0); g.box(0.1, h + 1.58, 0.9, 0.06, 0.06, 0.06, Face.All);
  st.person(s, x - e.ox[i] * -0.1, y + h + 0.1, z, 1.75, 24 / 32, 0, 0.5, 0.05, 0.5, 0.5, 0.5, 0);
  g.paint('#f1e3c6', 0.8); if (h > 6) g.box(0, h + 2.6, -0.1, 2.4, 0.08, 2.4, Face.All);
}

type Veh = 'truck' | 'ambulance' | 'crane' | 'van' | 'car' | 'bus';
/** service vehicle; +Z = nose */
export function vehicle(g: Geo, x: number, y: number, z: number, yaw: number, kind: Veh, hex: string, night = false) {
  g.frame(x, y, z, yaw);
  const [L, W, H, cab] = { truck: [8.6, 2.5, 3.3, 2.1], ambulance: [5.8, 2.1, 2.6, 1.7], crane: [7.4, 2.5, 2.2, 2.2], van: [5.2, 2.0, 2.2, 1.5], car: [4.5, 1.8, 1.42, 0], bus: [11, 2.5, 3.2, 0] }[kind];
  for (const a of [-1, 1]) for (const b of [-1, 1]) { g.paint('#101114', 0.9, 0, 0, 0.2).ao(1, 1); g.sub((a * W) / 2 - a * 0.12, 0.4, b * L * 0.31, 0, () => { g.box(0, -0.4, 0, 0.26, 0.8, 0.8, Face.Sides | Face.T); }); }
  if (kind === 'car') {
    g.paint(hex, 0.25, 0.3, 0, 0.1).ao(0.7, 1); g.box(0, 0.28, 0, W, 0.58, L);
    g.paint('#0e1318', 0.1, 0.4).ao(1, 1); const a = 0.86, b = H; g.quad(-W / 2 + 0.1, a, 1.0, W / 2 - 0.1, a, 1.0, W / 2 - 0.3, b, 0.3, -W / 2 + 0.3, b, 0.3).quad(W / 2 - 0.1, a, -1.9, -W / 2 + 0.1, a, -1.9, -W / 2 + 0.3, b, -1.2, W / 2 - 0.3, b, -1.2);
    g.quad(W / 2 - 0.1, a, 1.0, W / 2 - 0.1, a, -1.9, W / 2 - 0.3, b, -1.2, W / 2 - 0.3, b, 0.3).quad(-W / 2 + 0.1, a, -1.9, -W / 2 + 0.1, a, 1.0, -W / 2 + 0.3, b, 0.3, -W / 2 + 0.3, b, -1.2); g.paint(hex, 0.25, 0.3); g.quad(-W / 2 + 0.3, b, 0.3, W / 2 - 0.3, b, 0.3, W / 2 - 0.3, b, -1.2, -W / 2 + 0.3, b, -1.2);
  } else {
    if (cab) { g.paint(kind === 'truck' ? '#f4f5f7' : hex, 0.35, 0.1, 0, 0.3).ao(0.75, 1); g.box(0, 0.5, L / 2 - cab / 2, W, Math.min(H - 0.6, 2.2), cab); g.paint('#0e1318', 0.1, 0.4).ao(1, 1); g.quad(-W / 2 + 0.12, 1.5, L / 2 + 0.01, W / 2 - 0.12, 1.5, L / 2 + 0.01, W / 2 - 0.12, 2.35, L / 2 + 0.01, -W / 2 + 0.12, 2.35, L / 2 + 0.01); for (const k of [-1, 1]) g.sub((k * W) / 2 + k * 0.01, 0, L / 2 - cab / 2, (k * Math.PI) / 2, () => g.panel(0, 1.5, 0, cab * 0.6, 0.8)); }
    g.paint(hex, 0.4, 0.05, 0, 0.4).ao(0.75, 1);
    if (kind === 'crane') { g.box(0, 0.6, -cab / 2, W, 0.7, L - cab); g.paint('#ffb21a', 0.5).ao(1, 1); g.box(0, 1.3, -1.6, 1.4, 1.3, 1.6); g.beam(0, 2.2, -1.8, 0, 5.6, 2.8, 0.45, 0.5); g.beam(0, 5.6, 2.8, 0, 3.4, 3.2, 0.06); }
    else {
      g.box(0, 0.55, -cab / 2, W, H - 0.55, L - cab - 0.1);
      if (kind === 'bus') { g.paint('#10161c', 0.1, 0.4, night ? 0.5 : 0).ao(1, 1); for (const k of [-1, 1]) g.sub((k * W) / 2 + k * 0.012, 0, 0, (k * Math.PI) / 2, () => g.panel(0, 1.5, 0, L - 0.6, 1.1)); g.panel(0, 1.2, L / 2 - 0.04, W - 0.3, 1.6); }
      if (kind === 'ambulance') { g.paint('#e02020', 0.5).ao(1, 1); for (const k of [-1, 1]) g.sub((k * W) / 2 + k * 0.012, 0, -cab / 2, (k * Math.PI) / 2, () => { g.panel(0, 1.1, 0, L - cab - 0.2, 0.3); g.panel(0, 1.5, 0.002, 0.22, 0.8); g.panel(0, 1.79, 0.004, 0.8, 0.22); }); g.paint('#2a6bff', 0.4, 0, 3, 0); g.box(0, H - 0.02, L / 2 - cab - 0.3, 1.4, 0.16, 0.3); }
    }
  }
  g.paint('#fff7e6', 0.3, 0, night ? 6 : 0.8, 0).ao(1, 1); for (const k of [-1, 1]) g.quad(k * W * 0.36 - 0.16, 0.62, L / 2 + 0.02, k * W * 0.36 + 0.16, 0.62, L / 2 + 0.02, k * W * 0.36 + 0.16, 0.82, L / 2 + 0.02, k * W * 0.36 - 0.16, 0.82, L / 2 + 0.02);
  g.paint('#ff1a10', 0.3, 0, night ? 4 : 0.4, 0); for (const k of [-1, 1]) g.quad(k * W * 0.38 + 0.16, 0.7, -L / 2 - 0.06, k * W * 0.38 - 0.16, 0.7, -L / 2 - 0.06, k * W * 0.38 - 0.16, 0.9, -L / 2 - 0.06, k * W * 0.38 + 0.16, 0.9, -L / 2 - 0.06);
}

/** recovery vehicles and camera towers at the corners, screens where people sit */
export function buildService(st: Stage, edges: Edges, theme: ThemeId, screens = true) {
  const { track, site, spec } = st, L = track.length, street = track.def.street, night = track.def.night;
  track.corners.forEach((c, q) => {
    const e = edges[-c.dir as 1 | -1];
    cameraTower(st, e, mod(c.s0 + (c.s1 - c.s0) * 0.4 + (street ? 18 : 0), L), 4.6 + (q % 3) * 1.4);
    if (q % 2 === 0 && !street && spec.tier !== 'low') {
      const s = mod(c.s1 + 22, L), i = track.idx(s), o = 6.5, x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o, yaw = Math.atan2(track.tx[i], track.tz[i]);
      if (site.freeBox(x, z, yaw, 2, 5, Occ.Road | Occ.Built)) { site.claimBox(x, z, yaw, 2.4, 5.5); vehicle(st.nearAt(s), x, site.ground(x, z) + 0.05, z, yaw, (['crane', 'ambulance', 'truck'] as const)[(q >> 1) % 3], ['#ff8a1a', '#f6f7f8', '#d8351f'][(q >> 1) % 3], night); }
    }
  });
  if (!screens) return;
  const main = -track.pit.side as 1 | -1;
  bigScreen(st, edges[main], mod(-250, L), 12, street ? 2.4 : 7) || bigScreen(st, edges[main], mod(-280, L), 12, street ? 2.4 : 7);
  const zones = track.brakeZones.slice().sort((a, b) => b.vIn - b.vOut - (a.vIn - a.vOut)).slice(0, 5);
  for (const z of zones) { const c = track.corners[z.corner]; for (const d of [c.s1 + 85, c.s1 + 120, c.s0 - 175]) if (bigScreen(st, edges[(track.def.terrain.cape ? 1 : -c.dir) as 1 | -1], mod(d, L), 10, street ? 2.4 : 6)) break; }
  void theme;
}

/** one slowly moving thing in the sky */
export class Flyer {
  readonly mesh: THREE.Mesh; private rotor: THREE.Mesh | null = null;
  readonly geos: THREE.BufferGeometry[] = [];
  constructor(st: Stage, private airship: boolean) {
    const g = st.geo(1500); g.frame(0, 0, 0);
    if (airship) {
      const p: [number, number][] = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; p.push([Math.max(0.05, Math.sin(a) ** 0.72 * 7.2), -Math.cos(a) * 26]); }
      const h = st.geo(1500); h.frame(0, 0, 0); h.paint('#dfe6f2', 0.45, 0.1, 0.16, 0.3).lathe(0, 0, 0, p, 16, (i) => { h.paint(i === 5 || i === 6 ? '#ff2f7d' : '#dfe6f2', 0.45, 0.1, i === 5 || i === 6 ? 0.6 : 0.14, 0.2); });
      // lay it on its side: y → z
      for (let i = 0; i < h.nv; i++) { const y = h.pos[i * 3 + 1], z = h.pos[i * 3 + 2]; h.pos[i * 3 + 1] = -z; h.pos[i * 3 + 2] = y; const ny = h.nrm[i * 4 + 1], nz = h.nrm[i * 4 + 2]; h.nrm[i * 4 + 1] = -nz; h.nrm[i * 4 + 2] = ny; }
      g.append(h);
      g.paint('#ffffff', 0.4, 0, 1.7, 0); for (const k of [-1, 1]) g.sub(k * 7.15, -1.6, 0, (k * Math.PI) / 2, () => g.panel(0, 0, 0, 27, 3.4, st.atlas.get('title')));
      g.paint('#2a2e3a', 0.5); g.box(0, -9.2, 4, 2.6, 2.4, 9, Face.All); g.paint('#ffe6b0', 0.4, 0, 2.5, 0); g.box(0, -8.4, 4, 2.7, 0.8, 8, Face.Sides);
      g.paint('#c9d2e2', 0.5).ao(1, 1); for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 + Math.PI / 4, c = Math.cos(a), s = Math.sin(a); g.quad(c * 3, s * 3, -18, c * 10, s * 10, -23, c * 10, s * 10, -27, c * 1, s * 1, -26).quad(c * 10, s * 10, -23, c * 3, s * 3, -18, c * 1, s * 1, -26, c * 10, s * 10, -27); }
    } else {
      g.paint('#f3f5f7', 0.35, 0.1, 0, 0.2).ao(0.8, 1); g.dome(0, 0, 0.4, 1.15, 1.2, 10, 4); g.box(0, -0.9, 0.2, 2.1, 1.1, 3.2, Face.All); g.paint('#10161c', 0.08, 0.5); g.box(0, -0.35, 1.25, 1.9, 0.9, 1.4, Face.All); g.paint('#ff3b1f', 0.4); g.box(0, -0.55, 0.0, 2.14, 0.3, 3.3, Face.All);
      g.paint('#f3f5f7', 0.4); g.beam(0, 0.3, -1, 0, 0.8, -6.2, 0.4, 0.5); g.box(0, 0.5, -6.3, 0.12, 1.9, 0.9, Face.All); g.box(0, 0.7, -5.6, 2.2, 0.08, 0.6, Face.All); g.paint('#33383f', 0.5); for (const k of [-1, 1]) g.box(k * 0.95, -1.5, 0.2, 0.1, 0.1, 3.2, Face.All); g.cyl(0, 1.1, 0.1, 0.12, 0.12, 0.6, 6);
      g.paint('#101318', 0.2); g.cyl(0.0, -1.35, 1.9, 0.25, 0.25, 0.4, 8);
      const r = st.geo(64); r.frame(0, 0, 0).paint('#2a2d31', 0.6); for (let k = 0; k < 3; k++) r.sub(0, 1.72, 0.1, (k * Math.PI * 2) / 3, () => r.box(2.6, 0, 0, 5.2, 0.05, 0.28, Face.All));
      const rg = r.build(); this.geos.push(rg); this.rotor = new THREE.Mesh(rg, st.mats.solid);
    }
    const geo = g.build(); this.geos.push(geo);
    this.mesh = new THREE.Mesh(geo, st.mats.solid); if (this.rotor) this.mesh.add(this.rotor);
    const b = st.track.bounds; this.cx = (b.minX + b.maxX) / 2; this.cz = (b.minZ + b.maxZ) / 2; this.rx = (b.maxX - b.minX) * 0.32; this.rz = (b.maxZ - b.minZ) * 0.36;
  }
  private cx: number; private cz: number; private rx: number; private rz: number;
  update(t: number) {
    const w = this.airship ? 0.012 : 0.055, a = t * w + 1.2, m = this.mesh;
    m.position.set(this.cx + Math.cos(a) * this.rx, this.airship ? 135 : 72 + Math.sin(t * 0.21) * 8, this.cz + Math.sin(a) * this.rz);
    const dx = -Math.sin(a) * this.rx, dz = Math.cos(a) * this.rz;
    m.rotation.set(this.airship ? 0 : 0.12, Math.atan2(dx, dz), this.airship ? 0 : -0.16);
    if (this.rotor) this.rotor.rotation.y = t * 26;
  }
}

/** hot-air balloons, far enough to be silhouettes */
export function balloons(st: Stage, n: number, palettes: [string, string][]) {
  const { track, site } = st, b = track.bounds, rng = site.rng;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + rng.range(-0.3, 0.3), x = (b.minX + b.maxX) / 2 + Math.cos(a) * (b.maxX - b.minX) * rng.range(0.5, 0.72), z = (b.minZ + b.maxZ) / 2 + Math.sin(a) * (b.maxZ - b.minZ) * rng.range(0.4, 0.75), y = rng.range(70, 170), [c1, c2] = palettes[i % palettes.length], s = rng.range(0.85, 1.2);
    const g = st.cellAt(x, z), prof: [number, number][] = [[0.9, 0], [2.6, 3.2], [5.6, 7.5], [7.3, 11.5], [7.2, 14.6], [5.6, 17.6], [3, 19.4], [0.05, 20]];
    g.frame(x, y, z, rng.range(0, 6), s);
    // vertical gores: one lathe per colour would double geometry, so paint bands instead
    g.lathe(0, 0, 0, prof, 14, (k) => { g.paint(k % 2 ? c1 : c2, 0.75, 0, 0.03, 0); });
    g.paint('#6b4526', 0.9); g.box(0, -3.4, 0, 1.4, 1.1, 1.4, Face.All); g.paint('#2a2a2a', 0.9); for (const p of [-1, 1]) for (const q of [-1, 1]) g.beam(p * 0.6, -2.3, q * 0.6, p * 0.6, 0, q * 0.6, 0.05); g.paint('#ffb04a', 0.5, 0, 5, 0); g.cyl(0, -1.6, 0, 0.16, 0.02, 1.1, 5, false);
  }
}
