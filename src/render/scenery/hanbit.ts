import { mod } from '../../core/math';
import type { Edge } from './barriers';
import { HERO_COUNT, SHOPS, VSHOPS } from './atlas';
import type { PlantSet } from './foliage';
import { clutterKinds, dressFacade, overheadCables } from './clutter';
import { Face, type Geo } from './geo';
import { Occ } from './site';
import type { Stage } from './stage';
import { Fac, Towers } from './towers';
import { vehicle } from './props';

type Edges = Record<1 | -1, Edge>;
const NEON = ['#ff3b5c', '#4fc4e8', '#ffb020', '#ffd9a0', '#3fd9a8', '#ff5a2a'];
/** light strips along roofs and corners: mostly the white and amber of real buildings, colour is left to the signs */
const STRIP = ['#ffd3a0', '#fff0d8', '#ffb45e', '#ffe2bc', '#8fd4ea', '#ff6a48'];
const WALLS = ['#3b3d47', '#4a4440', '#2f3440', '#544b45', '#3a4350', '#5a5550', '#2b2d36', '#46424c'];
const TOWN = ['#2a2e3a', '#343843', '#23262f', '#3a3733', '#2c3440', '#41414a'];

export async function dressHanbit(st: Stage, edges: Edges, plants: PlantSet, breathe: () => Promise<void>) {
  const { track, site, spec, atlas } = st, L = track.length, rng = site.rng, low = spec.tier === 'low', tw = new Towers();
  let seed = 0; const nextSeed = () => (seed = (seed + 0.6180339) % 1) * 7 + rng.next();

  if (!low) { clutterKinds(st); overheadCables(st, edges); }
  landmark(st, tw);
  flyover(st, edges);
  await breathe();

  // ── pavements ──
  const step = Math.max(2, Math.round((low ? 12 : 6) / track.ds));
  for (const side of [1, -1] as const) {
    const e = edges[side];
    for (let i = 0; i < track.n; i += step) {
      const j = (i + Math.min(step, track.n - i)) % track.n; if (!e.kind[i] || !e.kind[j] || site.pitSide(i * track.ds, side, -20)) continue;
      const g = st.nearAt(i * track.ds), a = side > 0 ? i : j, b = side > 0 ? j : i, P = (q: number, o: number, y: number): [number, number, number] => [e.x[q] + e.ox[q] * o, e.y[q] + y, e.z[q] + e.oz[q] * o];
      g.frame(0, 0, 0).ao(1, 1);
      const cols = low ? [0.33, 7.6] : [0.33, 2.6, 5, 7.6];
      for (let c = 0; c + 1 < cols.length; c++) { const p = P(a, cols[c], 0.14), q = P(b, cols[c], 0.14), r = P(b, cols[c + 1], 0.14), s = P(a, cols[c + 1], 0.14); g.paint(c === 1 ? '#6d6a66' : '#5a5b60', 0.55, 0, 0, 1); g.quad(...p, ...q, ...r, ...s); }
    }
  }

  // ── street lamps: overhanging heads, warm on one side, white on the other ──
  let li = 0;
  for (let s = 9; s < L; s += low ? 40 : 26) {
    const side = (li++ % 2 ? 1 : -1) as 1 | -1, e = edges[side], i = track.idx(s); if (site.pitSide(s, side, 0) || !e.kind[i]) continue;
    const x = e.x[i] + e.ox[i] * 0.75, z = e.z[i] + e.oz[i] * 0.75, y = e.y[i], g = st.nearAt(s), hex = side > 0 ? '#ffcb86' : '#ffdcab', H = 9;
    if (!site.free(x + e.ox[i], z + e.oz[i], 1, Occ.Built)) continue;
    g.frame(x, y, z, e.yaw(i)); g.paint('#30343d', 0.5, 0.5, 0, 0.3).ao(0.8, 1); g.cyl(0, 0, 0, 0.14, 0.07, H, low ? 4 : 6, false); g.box(0, 0, 0, 0.42, 0.9, 0.42);
    g.beam(0, H - 0.05, 0, 0, H + 0.75, 3.4, 0.09, 0.12); g.box(0, H + 0.62, 3.7, 0.36, 0.14, 1.3, Face.All);
    g.paint(hex, 0.4, 0, 9, 0); g.quad(-0.15, H + 0.61, 3.1, 0.15, H + 0.61, 3.1, 0.15, H + 0.61, 4.3, -0.15, H + 0.61, 4.3); g.quad(-0.15, H + 0.61, 4.3, 0.15, H + 0.61, 4.3, 0.15, H + 0.61, 3.1, -0.15, H + 0.61, 3.1);
    const lx = x - e.ox[i] * 3.7, lz = z - e.oz[i] * 3.7;
    st.light(lx, y + H + 0.4, lz, hex, 2.6, 24, 'lamp'); st.halo(lx, y + H + 0.45, lz, hex, 1.5, 0.75); if (!low) st.cone(lx, y + H + 0.5, lz, hex, H, 0.25, 3.8, 0.12);
    // banner on the pole
    if (!low && li % 3) { const n = NEON[li % NEON.length]; g.paint(n, 0.6, 0, 0.35, 0.1).ao(1, 1); for (const f of [Math.PI / 2, -Math.PI / 2]) g.sub(0, 0, 0, f, () => g.panel(0.62, 5.1, 0.02, 0.85, 2.2)); }
  }
  await breathe();

  // ── the street front ──
  let bi = 0;
  for (const side of [1, -1] as const) {
    const e = edges[side]; let s = rng.range(2, 8);
    while (s < L - 8) {
      const w = rng.range(12, 23), sc = s + w / 2, i = track.idx(sc); s += w + (rng.chance(0.16) ? rng.range(5, 9) : 0.6);
      if (!e.kind[i] && !site.pitSide(sc, side)) continue;
      if (site.pitSide(sc, side, -10)) continue;
      const d = rng.range(12, 17), yaw = e.yaw(i); let ok = false, x = 0, z = 0;
      for (const o of [8.2, 10.5, 13.5]) { x = e.x[i] + e.ox[i] * (o + d / 2); z = e.z[i] + e.oz[i] * (o + d / 2); if (site.freeBox(x, z, yaw, w / 2 - 0.4, d / 2, Occ.Road | Occ.Built) && site.behind(x + e.ox[i] * -d * 0.5, z + e.oz[i] * -d * 0.5) > 4) { ok = true; break; } }
      if (!ok) continue;
      site.claimBox(x, z, yaw, w / 2 - 0.8, d / 2); bi++;
      frontBuilding(st, tw, x, e.y[i] + 0.1, z, yaw, w, d, bi, sc, nextSeed(), low);
    }
    await breathe();
  }

  // ── trees with string lights, people, stalls, small street furniture ──
  for (const side of [1, -1] as const) {
    const e = edges[side];
    for (let s = side > 0 ? 6 : 14; s < L; s += (low ? 24 : 15) + rng.range(0, 5)) {
      const i = track.idx(s), x = e.x[i] + e.ox[i] * 4.6, z = e.z[i] + e.oz[i] * 4.6; if (!e.kind[i] || site.pitSide(s, side, 6) || !site.free(x, z, 1.2, Occ.Road | Occ.Built)) continue;
      const k = rng.range(0.72, 0.98), y = e.y[i] + 0.14, f = rng.range(0.85, 1.15);
      st.plant(rng.chance(0.8) ? plants.kinds.plane : plants.kinds.birch, x, y, z, k, rng.range(0, 6.28), [0.40 * f, 0.33 * f, 0.27 * f], 0.05);
      site.claim(x, z, 1);
      const g = st.nearAt(s); g.frame(x, y, z, yawOf(e, i)); g.paint('#3a3c42', 0.8).ao(0.8, 1); g.box(0, -0.2, 0, 1.5, 0.4, 1.5);
      if (!low) for (let q = 0; q < 7; q++) { const a = q * 2.4 + rng.next(), r = 2.1 * k * Math.sqrt(rng.next()), h = y + k * rng.range(3.9, 8.0); st.halo(x + Math.sin(a) * r, h, z + Math.cos(a) * r, q % 3 ? '#ffc277' : '#ffe9c4', 0.2, 1.5); }
      if (rng.chance(0.3)) st.light(x, y + 5, z, '#ffc277', 0.45, 9, 'lamp');
    }
  }
  if (!low) { // the night market lives around corner 5
    const c = track.corners[4] ?? track.corners[0], e = edges[-c.dir as 1 | -1], e2 = edges[c.dir as 1 | -1];
    for (const ed of [e, e2]) for (let k = 0; k < 16; k++) {
      const s = mod(c.s0 - 90 + k * 13, L), i = track.idx(s), x = ed.x[i] + ed.ox[i] * 3.9, z = ed.z[i] + ed.oz[i] * 3.9; if (!site.free(x, z, 1.5, Occ.Road | Occ.Built) || !ed.kind[i]) continue; site.claimBox(x, z, ed.yaw(i), 1.7, 1.2);
      const g = st.nearAt(s), hex = ['#ff5a2a', '#ffb020', '#e8330c', '#ff7a3a'][k % 4], y = ed.y[i] + 0.14; g.frame(x, y, z, ed.yaw(i));
      g.paint(hex, 0.8, 0, 0.75, 0.2).ao(0.7, 1); g.box(0, 1.0, -0.95, 3.2, 1.2, 0.04, Face.All); g.hip(0, 2.25, 0, 3.2, 2.2, 0.75, 0.2);
      g.paint('#c9b18a', 0.8, 0, 0.25).ao(0.7, 1); g.box(0, 0, 0.55, 3.0, 1.0, 0.7); g.paint('#8f959c', 0.5, 0.5); for (const a of [-1.55, 1.55]) for (const b of [-1, 1]) g.box(a, 0, b, 0.06, 2.3, 0.06, 15);
      g.paint('#ffffff', 0.6, 0, 1.1, 0).ao(1, 1); g.panel(0, 1.75, 1.08, 2.4, 0.52, atlas.get(`shop${[22, 13, 10, 0, 21, 8][k % 6]}`)); g.paint('#fff0cf', 0.5, 0, 8, 0); g.box(0, 2.1, 0.2, 0.2, 0.2, 0.2, Face.All);
      st.light(x, y + 2, z, '#ff9a4a', 1.1, 11, 'lantern'); st.halo(x, y + 2.15, z, '#ffb060', 0.9, 0.7);
      for (let q = 0; q < 3; q++) st.person(s, x + ed.ox[i] * -1.2 + rng.range(-1.4, 1.4), y, z + ed.oz[i] * -1.2 + rng.range(-1.4, 1.4), rng.range(1.6, 1.82), rng.int(0, 31) / 32, 0, 0.5, 0.05, 0.5, 0.46, 0.42, 0.35);
    }
  }
  // signals at the corners, buses and taxis waiting in the side streets
  track.corners.forEach((c, q) => {
    const e = edges[-c.dir as 1 | -1], s = mod(c.s0 - 6, L), i = track.idx(s), g = st.nearAt(s), x = e.x[i] + e.ox[i] * 0.7, z = e.z[i] + e.oz[i] * 0.7; if (site.pitSide(s, e.side, 5)) return;
    g.frame(x, e.y[i], z, Math.atan2(-track.tx[i], -track.tz[i])); g.paint('#2c3038', 0.5, 0.4).ao(0.8, 1); g.cyl(0, 0, 0, 0.13, 0.1, 6.6, 6, false); g.beam(0, 6.4, 0, e.side * 4.2, 6.6, 0, 0.1); g.box(e.side * 3.4, 6.1, 0.05, 1.7, 0.56, 0.3, Face.All);
    for (let k = 0; k < 3; k++) { g.paint(['#ff2a18', '#4a3508', '#0a3a18'][(k + q) % 3], 0.4, 0, (k + q) % 3 === 0 ? 5 : 0.2, 0); g.panel(e.side * 3.4 + (k - 1) * 0.5, 6.2, 0.21, 0.36, 0.36); }
  });
  for (let k = 0, tries = 0; k < (low ? 8 : 34) && tries < 400; tries++) {
    const s = rng.next() * L, side = rng.chance(0.5) ? 1 : -1, e = edges[side as 1 | -1], i = track.idx(s), o = rng.range(9, 22), x = e.x[i] + e.ox[i] * o, z = e.z[i] + e.oz[i] * o, bus = rng.chance(0.25), yaw = e.yaw(i) + (rng.chance(0.5) ? 0 : Math.PI);
    if (!e.kind[i] || !site.freeBox(x, z, yaw, 1.6, bus ? 6 : 3)) continue; site.claimBox(x, z, yaw, 1.8, bus ? 6 : 3); k++;
    vehicle(st.nearAt(s), x, site.ground(x, z) + 0.05, z, yaw, bus ? 'bus' : 'car', bus ? ['#1a5fd0', '#2a9d4a', '#c5121f'][k % 3] : ['#ff8a1a', '#e9ecf2', '#1a1c22', '#8d95a8'][k % 4], true);
  }
  await breathe();

  // ── the city behind: jittered blocks, taller toward two downtown clusters ──
  const b = track.bounds, pitch = low ? 74 : 52, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, down: [number, number, number][] = [[cx + 180, cz + 40, 210], [b.maxX + 210, b.minZ - 60, 300], [b.minX - 160, b.maxZ + 170, 260], [cx - 260, b.minZ - 240, 260]];
  const x0 = site.x0 + 20, x1 = site.clampX(1e9) - 20, z0 = site.z0 + 20, z1 = site.z0 + site.h * 3 - 24;
  let row = 0;
  for (let z = z0; z < z1; z += pitch, row++) {
    for (let x = x0 + (row % 2) * pitch * 0.5; x < x1; x += pitch) {
      const px = x + rng.range(-7, 7), pz = z + rng.range(-7, 7), w = rng.range(18, 34), d = rng.range(18, 32), yaw = rng.chance(0.8) ? 0 : 0.42;
      if (rng.chance(0.07) || !site.freeBox(px, pz, yaw, w / 2 + 2, d / 2 + 2, Occ.Road | Occ.Verge | Occ.Built)) continue;
      const near = site.behind(px, pz) - Math.max(w, d) / 2; if (near < 5) continue;
      let boost = 0; for (const q of down) boost = Math.max(boost, 1 - Math.hypot(px - q[0], pz - q[1]) / q[2]);
      const h = (boost > 0 ? 40 + boost * 165 * rng.range(0.55, 1.15) : rng.range(16, 58)) * (near < 25 ? 0.75 : 1);
      tower(tw, px, site.ground(px, pz) - 1, pz, yaw, w, d, h, nextSeed(), rng.next(), rng.int(0, 5), low);
      if (h > 95) { st.halo(px, h + 6, pz, '#ff2a18', 2.4, 0.7); if (!low && near < 170 && rng.chance(0.6)) facadeScreen(st, px, pz, yaw, w, d, h, row + bi++); }
    }
    if (row % 6 === 0) await breathe();
  }
  tw.build(st);
}
const yawOf = (e: Edge, i: number) => e.yaw(i);

function tower(tw: Towers, x: number, y: number, z: number, yaw: number, w: number, d: number, h: number, seed: number, r: number, c: number, low: boolean) {
  const wall = TOWN[c % TOWN.length], neon = STRIP[(c * 7 + Math.floor(r * 13)) % STRIP.length], style = h > 85 ? (r < 0.55 ? Fac.Glass : Fac.Office) : r < 0.5 ? Fac.Flats : r < 0.85 ? Fac.Office : Fac.Dark, edge = h > 100 ? (r < 0.4 ? 0 : 1 + Math.floor(r * 2.99)) : r > 0.88 ? 3 : 0;
  if (low || h < 34) { tw.box(x, y, z, yaw, w, h, d, style, wall, neon, seed, edge); if (!low) tw.box(x + 2, y + h, z - 1, yaw, w * 0.3, 3, d * 0.35, Fac.Dark, '#1c1e25', neon, seed); return; }
  const h1 = h * (r < 0.4 ? 0.62 : 0.8);
  tw.box(x, y, z, yaw, w * 1.12, Math.min(16, h * 0.2), d * 1.12, Fac.Office, wall, neon, seed + 3, r > 0.55 ? 3 : 0);
  tw.box(x, y, z, yaw, w, h1, d, style, wall, neon, seed, edge === 1 ? 1 : 0);
  tw.box(x + (r - 0.5) * 3, y + h1, z, yaw, w * 0.76, h - h1, d * 0.76, style, wall, neon, seed + 1, edge);
  if (h > 100) { tw.box(x, y + h, z, yaw, w * 0.34, h * 0.07, d * 0.34, Fac.Dark, '#1c1e25', neon, seed, 3); tw.box(x, y + h * 1.07, z, yaw, 0.7, h * 0.12, 0.7, Fac.Dark, '#5a5e6a', neon, seed); }
}
/** LED wall on the side of a tower that looks at the circuit */
function facadeScreen(st: Stage, x: number, z: number, yaw: number, w: number, d: number, h: number, k: number) {
  const p = st.track.project(x, z, -1), dx = st.track.x[p.i] - x, dz = st.track.z[p.i] - z, a = Math.atan2(dx, dz) - yaw, q = Math.round(a / (Math.PI / 2)), f = yaw + (q * Math.PI) / 2, off = (q % 2 ? w : d) / 2 + 0.5, wid = (q % 2 ? d : w) * 0.78, g = st.geo(16);
  g.frame(x + Math.sin(f) * off, st.site.ground(x, z), z + Math.cos(f) * off, f);
  const y0 = h * 0.34, hh = Math.min(wid * 1.5, h * 0.34), kind = k % 4;
  if (kind === 0) st.screen(g, 0, y0, 0, wid, wid / 2, 8, k % 3, 1.5, '#ffffff', 'live');
  else if (kind === 3) st.screen(g, 0, y0, 0, wid * 0.8, hh, 6, 3, 1.6, NEON[k % NEON.length]);
  else st.screen(g, 0, y0, 0, wid, hh, 3, (k * 0.37) % 1, 1.15, NEON[(k * 5) % NEON.length]);
  st.screen(g, 0, y0 - 3.4, 0, wid, 2.6, 4, 1.1, 1.5, '#ffffff', k % 2 ? 'title' : `hero${k % HERO_COUNT}`);
}

/** a building on the race route: shop floor, stacked signs, windows above, clutter on the roof */
function frontBuilding(st: Stage, tw: Towers, x: number, y: number, z: number, yaw: number, w: number, d: number, k: number, s: number, seed: number, low: boolean) {
  const { atlas, site } = st, rng = site.rng, tall = rng.chance(0.2), floors = tall ? rng.int(11, 21) : rng.int(3, 8), h = 4.4 + floors * 3.2, wall = WALLS[k % WALLS.length], g = st.nearAt(s), neon = NEON[(k * 5) % NEON.length], strip = STRIP[(k * 5) % STRIP.length];
  // the window shader draws the upper storeys; two-step massing for the tall ones
  if (tall) { tw.box(x, y + 4.4, z, yaw, w, 13, d, Fac.Flats, wall, strip, seed, 0); tw.box(x, y + 17.4, z, yaw, w * 0.84, h - 17.4, d * 0.84, k % 2 ? Fac.Glass : Fac.Office, wall, strip, seed + 1, 1 + (k % 3)); }
  const office = !tall && !rng.chance(0.65);
  if (!tall) tw.box(x, y + 4.4, z, yaw, w, h - 4.4, d, office ? Fac.Office : Fac.Flats, wall, strip, seed, k % 9 === 4 ? 1 : k % 7 === 0 ? 3 : 0);
  g.frame(x, y, z, yaw); const zf = d / 2;
  g.paint(wall, 0.8, 0, 0, 1).ao(0.7, 1); g.box(0, -1.5, 0, w, 5.9, d, Face.L | Face.R | Face.B); g.quad(-w / 2, -1.5, zf, w / 2, -1.5, zf, w / 2, 0.02, zf, -w / 2, 0.02, zf); g.quad(-w / 2, 3.1, zf, w / 2, 3.1, zf, w / 2, 4.45, zf, -w / 2, 4.45, zf);
  const n = Math.max(2, Math.round(w / 5.4)), m = w / n, deep = st.spec.pbr;
  // shop windows you can look into: one box of the tower mesh behind the pillars
  if (deep) tw.box(x, y + 0.02, z, yaw, w - 0.04, 3.1, d - 0.1, Fac.Shop, wall, neon, seed + 5);
  for (let u = 0; u < n; u++) {
    const X = -w / 2 + m * (u + 0.5), shut = rng.chance(0.13), si = (k * 5 + u * 7) % SHOPS.length;
    if (shut) { g.paint('#a8adb4', 0.6, 0.2).ao(0.8, 1); g.panel(X, 0.02, zf - 0.05, m - 0.25, 3.1, atlas.get('shutter')); }
    else if (!deep) { g.paint('#ffffff', 0.4, 0, 1.55, 0.05).ao(1, 1); g.panel(X, 0.02, zf - 0.05, m - 0.25, 3.1, atlas.get(`front${(k + u * 2) % 6}`)); }
    g.paint(wall, 0.8).ao(0.8, 1); g.box(X - m / 2, 0, zf, 0.28, 3.2, 0.22, Face.F | Face.L | Face.R);
    // sign box
    g.paint('#17181d', 0.6).ao(1, 1); g.box(X, 3.12, zf + 0.12, m - 0.3, 1.22, 0.26, Face.L | Face.R | Face.T | Face.D);
    g.paint('#ffffff', 0.4, 0, shut ? 0.1 : 0.98, 0).ao(1, 1); g.panel(X, 3.12, zf + 0.26, m - 0.3, 1.22, atlas.get(`shop${si}`));
    if (!low && !shut && (u + k) % 3 === 0) { const a = SHOPS[si][1]; g.paint(a, 0.8, 0, 0.12, 0.3).ao(0.8, 1); g.quad(X - m / 2 + 0.2, 2.5, zf + 1.35, X + m / 2 - 0.2, 2.5, zf + 1.35, X + m / 2 - 0.2, 3.1, zf + 0.1, X - m / 2 + 0.2, 3.1, zf + 0.1); g.paint('#ffe2b0', 0.8, 0, 0.35).ao(1, 1); g.quad(X + m / 2 - 0.2, 2.48, zf + 1.35, X - m / 2 + 0.2, 2.48, zf + 1.35, X - m / 2 + 0.2, 3.08, zf + 0.1, X + m / 2 - 0.2, 3.08, zf + 0.1); }
  }
  const c = Math.cos(yaw), q = Math.sin(yaw), W = (lx: number, lz: number): [number, number] => [x + c * lx + q * lz, z - q * lx + c * lz];
  { const [lx, lz] = W(0, zf + 1.6), sh = SHOPS[(k * 5) % SHOPS.length]; st.light(lx, y + 3.4, lz, '#ffd6a0', 1.5, 13, 'sign'); st.light(...((): [number, number, number] => { const [a, b] = W(w * 0.3, zf + 1.2); return [a, y + 5, b]; })(), sh[1] === '#ffffff' ? sh[3] : sh[1], 1.3, 14, 'sign'); }
  if (!low) {
    dressFacade(st, W, y, yaw, w, zf, 4.4, tall ? 4 : floors, !office, k);
    // ledges give the front a profile when it is seen along the street
    g.paint(wall, 0.85, 0, 0, 1).ao(0.75, 1); for (let v = k % 2; v < (tall ? 4 : floors); v += k % 3 ? 2 : 1) g.box(0, 4.4 + v * 3.2 - 0.1, zf + 0.14, w + 0.1, 0.2, 0.3, Face.F | Face.T | Face.D | Face.L | Face.R);
    if (rng.chance(0.55)) { const [a, b] = W(rng.range(-w / 3, w / 3), rng.range(-d / 4, d / 4)); st.prop('aerial', a, y + h + 0.5, b, rng.range(0, 6)); }
  }
  // projecting vertical signs, read from both directions of the street
  const cols = low ? 1 : rng.int(1, 3);
  for (let v = 0; v < cols; v++) {
    const X = v === 0 ? -w / 2 + 0.5 : v === 1 ? w / 2 - 0.5 : 0, name = (k * 3 + v * 5) % VSHOPS.length, hh = Math.min(h - 6, rng.range(3.6, 5.6)), y0 = 4.9 + (v === 2 ? hh * 0.3 : rng.range(0, Math.max(0, Math.min(6, h - hh - 6)))), ww = hh * 0.28;
    g.paint('#14151a', 0.6).ao(1, 1); g.box(X, y0 - 0.05, zf + 0.35 + ww / 2, 0.3, hh + 0.1, ww + 0.12, Face.F | Face.T | Face.D);
    g.paint('#ffffff', 0.4, 0, 1.12, 0); for (const f of [1, -1]) g.sub(X + f * 0.16, 0, zf + 0.35 + ww / 2, (f * Math.PI) / 2, () => g.panel(0, y0, 0, ww, hh, atlas.get(`vshop${name}`)));
    if (v === 0) { const [a, b] = W(X, zf + 1.4), col = VSHOPS[name][1] === '#ffffff' || VSHOPS[name][1] === '#f4f7fa' ? VSHOPS[name][2] : VSHOPS[name][1]; st.light(a, y + y0 + hh / 2, b, col, 1.0, 13, 'sign'); if (!low) st.halo(a, y + y0 + hh / 2, b, col, 2.4, 0.16); }
  }
  // flat signs on upper floors
  if (!low) for (let v = 0; v < Math.min(3, floors - 1); v++) if (rng.chance(0.6)) { const X = rng.range(-w / 4, w / 4), y0 = 4.4 + 3.2 * (v + 0.86) + 0.05; g.paint('#ffffff', 0.4, 0, 1.0, 0).ao(1, 1); g.panel(X, y0, zf + 0.1, Math.min(w * 0.62, 6.4), 1.0, atlas.get(`shop${(k * 7 + v * 11 + 3) % SHOPS.length}`)); }
  // LED wall on some corner buildings
  if (k % 6 === 2 && h > 16) { const sw = Math.min(w * 0.8, 13), sh = Math.min(h - 12, sw * 0.62); st.screen(g, 0, 9.2, zf + 0.35, sw, sh, k % 12 === 2 ? 8 : 3, (k * 0.31) % 1, 1.4, neon, 'live'); g.paint('#15171c', 0.6).ao(1, 1); g.box(0, 8.95, zf + 0.12, sw + 0.5, sh + 0.5, 0.3, Face.Sides | Face.T | Face.D); const [a, b] = W(0, zf + 2); st.light(a, y + 10, b, neon, 2.2, 20, 'screen'); }
  // roof: parapet, tank, air conditioners, sometimes a billboard
  g.paint(wall, 0.85).ao(1, 1); g.box(0, h - 0.05, 0, w + 0.3, 0.6, d + 0.3, Face.Sides | Face.T);
  if (!low) {
    g.paint('#8a9098', 0.6, 0.3).ao(0.8, 1); for (let v = 0; v < 3; v++) g.box(rng.range(-w / 3, w / 3), h + 0.5, rng.range(-d / 3, d / 3), 1.4, 1.1, 1.0);
    if (k % 3 === 0) { g.paint('#f2c51a', 0.7); g.cyl(w * 0.22, h + 0.5, -d * 0.2, 1.1, 1.1, 1.9, 8); }
    if (k % 5 === 1 && !tall) { const bw = Math.min(w * 0.9, 14), bh = bw / 7; g.paint('#3a3f48', 0.6, 0.4).ao(1, 1); for (const a of [-1, 0, 1]) g.box((a * bw) / 2.4, h + 0.5, zf - 1.2, 0.18, bh + 2, 0.18, 15); g.paint('#ffffff', 0.4, 0, 1.5, 0); g.panel(0, h + 2.1, zf - 1.05, bw, bh, atlas.get(`shop${(k * 11) % SHOPS.length}`)); g.paint('#23262e', 0.7); g.sub(0, 0, zf - 1.1, Math.PI, () => g.panel(0, h + 2.1, 0, bw, bh)); }
  }
}

/** Hanbit Tower: slim shaft, lantern-shaped deck, lit by rising LED ribbons */
function landmark(st: Stage, tw: Towers) {
  const { track, site } = st, b = track.bounds; let x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2 + 30;
  for (let k = 0; k < 60 && !site.free(x, z, 22, Occ.Road | Occ.Verge | Occ.Built); k++) { x += Math.cos(k * 2.4) * k * 3; z += Math.sin(k * 2.4) * k * 3; }
  site.claimBox(x, z, 0, 26, 26);
  const g = st.cellAt(x, z), y = site.ground(x, z); g.frame(x, y, z, 0.3); st.marks.tower = [x, y, z];
  g.paint('#c9ced8', 0.5, 0.2, 0.05, 0.4).ao(0.9, 1);
  g.lathe(0, 0, 0, [[9, -2], [6.2, 14], [4.4, 60], [3.6, 150]], 16);
  g.paint('#22252e', 0.4, 0.3); g.lathe(0, 0, 0, [[3.6, 148], [11, 158], [13.5, 163], [13.5, 170], [9, 176], [5, 181], [1.6, 190]], 24, (i) => { if (i === 2) g.paint('#ffe2b4', 0.3, 0, 2.4, 0); else if (i === 1) g.paint('#38c8ff', 0.4, 0, 2.2, 0); else if (i === 4) g.paint('#ff2f7d', 0.4, 0, 1.6, 0); else g.paint('#3a3f4c', 0.4, 0.3, 0.05); });
  g.paint('#dfe4ee', 0.4, 0.4, 0.1); g.lathe(0, 0, 0, [[1.4, 188], [0.9, 214], [0.25, 244]], 8, (i) => g.paint(i ? '#ff5a4a' : '#ffffff', 0.4, 0, i ? 1.2 : 0.4, 0));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832; g.sub(0, 0, 0, a, () => { for (let q = 0; q < 6; q++) st.led.quad(...ledQuad(g, 0.62 - q * 0.05, 14 + q * 22.3, 36.3 + q * 22.3, 6.35 - (q ? 1.55 + q * 0.17 : 0), 6.35 - (1.55 + (q + 1) * 0.17)), k % 2 ? '#9fd8ff' : '#ffb056', st.atlas.get('white'), 6, 2.2, 1.5); }); }
  st.halo(x, y + 167, z, '#ffd9a0', 30, 0.16); st.halo(x, y + 244, z, '#ff2a18', 4, 1.1);
  tw.box(x, y - 1, z, 0.3, 34, 9, 34, Fac.Glass, '#2a2e3a', '#38c8ff', 0.4, 3);
}
type P3 = [number, number, number];
function ledQuad(g: Geo, hw: number, y0: number, y1: number, r0: number, r1: number): [P3, P3, P3, P3] {
  const v = g.nv, t = g.ni; g.quad(-hw, y0, r0 + 0.12, hw, y0, r0 + 0.12, hw, y1, r1 + 0.12, -hw, y1, r1 + 0.12);
  const q = (i: number): P3 => [g.pos[(v + i) * 3], g.pos[(v + i) * 3 + 1], g.pos[(v + i) * 3 + 2]], o: [P3, P3, P3, P3] = [q(0), q(1), q(2), q(3)]; g.nv = v; g.ni = t; return o;
}

/** elevated expressway with a cable-stayed crossing over the circuit and traffic that never stops */
function flyover(st: Stage, edges: Edges) {
  const { track, site, spec } = st, L = track.length, low = spec.tier === 'low';
  // the straightest stretch away from the pits whose perpendicular stays clear the longest
  let bs = -1, bv = -1;
  for (let s = 420; s < L - 420; s += 14) {
    let bend = 0; for (let k = -50; k <= 50; k += 10) bend = Math.max(bend, Math.abs(track.kappa[track.idx(s + k)])); if (bend > 0.003) continue;
    const p = track.at(s, 0); let v = 0; for (let k = 1; k < 40; k++) for (const q of [1, -1]) if (!site.free(p.x + p.lx * q * (k * 10 + 14), p.z + p.lz * q * (k * 10 + 14), 3, Occ.Road)) { v -= 0.5; } else v += 1;
    if (!site.freeBox(p.x, p.z, Math.atan2(p.tx, p.tz), 24, 9, Occ.Built)) v -= 60;
    if (v > bv) { bv = v; bs = s; }
  }
  if (bs < 0) return;
  const p = track.at(bs, 0), H = 10.5, W = 13, yaw = Math.atan2(p.lx, p.lz), R = 440, x0 = p.x, z0 = p.z, y = p.y; // deck runs along local Z
  const P = (u: number, a: number): [number, number] => [x0 + p.lx * u + p.tx * a, z0 + p.lz * u + p.tz * a];
  for (let u = -R; u < R; u += 20) {
    const [cx, cz] = P(u + 10, 0), g = st.cellAt(cx, cz); g.frame(cx, y, cz, yaw);
    g.paint('#7d828c', 0.8, 0, 0, 0.9).ao(0.7, 0.9); g.box(0, H, 0, W, 1.1, 20.05, Face.L | Face.R); g.paint('#4a4d55', 0.9).ao(0.5, 0.5); g.box(0, H, 0, W, 1.1, 20.05, Face.D); g.paint('#33353b', 0.7).ao(1, 1); g.box(0, H, 0, W, 1.1, 20.05, Face.T);
    g.paint('#9aa0aa', 0.7).ao(1, 1); for (const a of [-1, 1]) { g.box((a * (W - 0.4)) / 2, H + 1.1, 0, 0.3, 0.9, 20.05); g.paint(a > 0 ? '#bfe4ff' : '#ffab52', 0.5, 0, 3, 0); g.box((a * (W + 0.12)) / 2, H + 0.42, 0, 0.1, 0.16, 20.05, Face.L | Face.R); g.paint('#9aa0aa', 0.7); }
    if (Math.abs(u + 10) > 34) { const [px, pz] = P(u + 10, 0); if (site.freeBox(px, pz, yaw, 2.4, 1.6, Occ.Road | Occ.Built)) { g.paint('#7d828c', 0.85, 0, 0, 1).ao(0.55, 0.9); g.box(0, -3, 0, 4.4, H + 3, 2.2, Face.Sides); g.box(0, H - 1.6, 0, W * 0.82, 1.6, 2.4, Face.Sides | Face.D); } }
    site.claimBox(cx, cz, yaw, W / 2 + 1, 10.5);
  }
  // twin pylons beside the road and a fan of lit cables
  for (const a of [-1, 1]) {
    const u = a * (Math.max(site.wall(bs, 1), site.wall(bs, -1)) + 9), [cx, cz] = P(u, 0), g = st.cellAt(cx, cz), T = 62; g.frame(cx, y, cz, yaw);
    g.paint('#cfd4de', 0.6, 0.1, 0.1, 0.5).ao(0.85, 1); for (const q of [-1, 1]) { g.beam(q * (W / 2 + 1.4), -3, 0, q * 1.2, T, 0, 1.5, 2.2); }
    g.box(0, T - 1, 0, 4, 5, 2.4, Face.All); g.box(0, H - 1.8, 0, W + 4, 1.4, 2.0, Face.All);
    g.paint('#ffb46a', 0.4, 0, 3.2, 0); g.box(0, T + 4, 0, 4.1, 0.4, 2.5, Face.Sides); const n = low ? 5 : 9;
    for (let k = 1; k <= n; k++) for (const q of [-1, 1]) for (const f of [-1, 1]) { g.paint(k % 2 ? '#bfe6ff' : '#ffe2bd', 0.4, 0, 0.9, 0); const zz = f * (k / n) * 74; g.beam(q * 1.4, T - (k - 1) * 0.9 * (10 / n), 0, q * (W / 2 - 0.2), H + 1.2, zz, 0.11); }
    st.halo(cx, y + T + 5, cz, '#ff2a18', 2.4, 1); st.light(cx, y + H - 1, cz, '#9fdcff', 2, 22, 'sign'); site.claimBox(cx, cz, yaw, W / 2 + 3, 3);
  }
  st.marks.flyover = [p.x, y, p.z];
  const n = low ? 14 : 46;
  for (let k = 0; k < n; k++) for (const [a, dir, hex] of [[-3.4, 1, '#fff0d8'], [3.4, -1, '#ff2a1c']] as const) {
    const lane = a + (k % 2 ? 1.6 : -1.6), ph = (k + st.site.rng.next() * 0.6) / n; for (const o of [-0.65, 0.65]) { const [ax, az] = P(-R * dir, lane + o), [bx, bz] = P(R * dir, lane + o); st.mover([ax, y + H + 1.8, az], [bx, y + H + 1.8, bz], hex, dir > 0 ? 0.75 : 0.5, 1.1, ph); }
  }
  void edges;
}
