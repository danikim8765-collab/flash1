import { mod } from '../../core/math';
import { TEAMS } from '../../data/teams';
import type { ThemeId } from '../../track/circuits';
import { type Edge, STYLE, Wall } from './barriers';
import { AD_COUNT } from './atlas';
import { Face, type Geo } from './geo';
import { Occ } from './site';
import type { Stage } from './stage';

interface PitLook { wall: string; trim: string; dark: string; roof: string; glassGlow: number; upperH: number }
const LOOK: Record<ThemeId, PitLook> = {
  river: { wall: '#f6f2e7', trim: '#7a4f33', dark: '#5b4636', roof: '#49525a', glassGlow: 0, upperH: 3.6 },
  coast: { wall: '#f3eee3', trim: '#c9693f', dark: '#8d8474', roof: '#c0603a', glassGlow: 0, upperH: 3.6 },
  airfield: { wall: '#e6eaec', trim: '#c3cad0', dark: '#2c3640', roof: '#dfe4e7', glassGlow: 0.08, upperH: 5.2 },
  city: { wall: '#2b2e38', trim: '#e8ecf6', dark: '#15171d', roof: '#1d2028', glassGlow: 0.9, upperH: 4.2 },
  forest: { wall: '#8a6a4a', trim: '#e9e3d4', dark: '#4b3827', roof: '#39423c', glassGlow: 0.12, upperH: 3.6 },
  desert: { wall: '#d6b68a', trim: '#f0e2c6', dark: '#8c6c48', roof: '#c79f6e', glassGlow: 0.55, upperH: 3.8 },
  ardennes: { wall: '#e3e6e6', trim: '#b7bdc1', dark: '#39424a', roof: '#667077', glassGlow: 0.08, upperH: 4.4 },
  paulista: { wall: '#ebece5', trim: '#069675', dark: '#253942', roof: '#eeeede', glassGlow: 0.06, upperH: 5.6 },
  satoyama: { wall: '#eff0ec', trim: '#c9cdcc', dark: '#3b4348', roof: '#dfe2e0', glassGlow: 0.08, upperH: 4.6 },
};

export function buildPit(st: Stage, edges: Record<1 | -1, Edge>, theme: ThemeId) {
  const { track, atlas, spec, site } = st, p = track.pit, L = track.length, side = p.side, e = edges[side], look = LOOK[theme], low = spec.tier === 'low', night = track.def.night, sty = STYLE[theme];
  const boxes = p.boxS, W = mod(boxes[1] - boxes[0], L), DEP = 13.5, H1 = 4.7, HU = look.upperH;
  const { from, to } = track.garageOpening;
  e.set(e.kind, mod(from, L), mod(to, L), Wall.None);
  e.set(e.pad, mod(from - 20, L), mod(to + 20, L), 0);
  e.set(e.fence, mod(from - 40, L), mod(to + 40, L), 0);
  const smp = track.at(0, 0), yawOut = (s: number) => { const q = track.at(s, 0, smp); return Math.atan2(-side * q.lx, -side * q.lz); };
  const lightHex = '#eaf2ff';

  TEAMS.forEach((t, i) => {
    const s = boxes[i], q = track.at(s, side * p.garageD), yaw = yawOut(s), x = q.x, y = track.at(s, side * p.garageD).y, z = q.z;
    let w0 = -W / 2, w1 = W / 2;
    // first and last module are trimmed to the straight part of the garage line; local +X runs against s when the pits are on the left
    const dir = side > 0 ? -1 : 1; // sign of ds per local +X … measured below
    const ahead = track.at(s + 2, side * p.garageD), sx = (ahead.x - x) * Math.cos(yaw) - (ahead.z - z) * Math.sin(yaw) > 0 ? 1 : -1;
    const clampS = (u: number) => { const r = track.rel(s) + u * sx; return (Math.max(from, Math.min(to, r)) - track.rel(s)) * sx; };
    w0 = clampS(w0); w1 = clampS(w1); if (w0 > w1) [w0, w1] = [w1, w0];
    void dir;
    const g = st.cellAt(x, z); g.frame(x, y, z, yaw);
    const cx = (w0 + w1) / 2, w = w1 - w0, OW = 13.6, half = OW / 2, tcol = t.id === 'noctis' ? '#241c33' : t.primary, tacc = t.id === 'noctis' ? t.secondary : t.accent;
    site.claimBox(x - Math.sin(yaw) * (DEP / 2), z - Math.cos(yaw) * (DEP / 2), yaw, W / 2, DEP / 2 + 2);
    // ── garage interior ──
    const iz = -8.2;
    g.paint('#aeb6be', 0.28, 0, night ? 0.05 : 0.02, 0.35).ao(1, 1); g.quad(-half, 0.02, 0, half, 0.02, 0, half, 0.02, iz, -half, 0.02, iz);
    g.paint(tcol, 0.5, 0, 0.02, 0.3).ao(0.95, 0.75); g.quad(-half, 0.022, -0.1, half, 0.022, -0.1, half, 0.022, -0.45, -half, 0.022, -0.45);
    g.paint('#ffffff', 0.7, 0, night ? 0.55 : 0.28, 0.2).ao(0.8, 1);
    for (const k of [-1, 1]) g.panel((k * OW) / 4, 0, iz, OW / 2, 3.7, atlas.get(`bay-${t.id}`));
    g.paint('#dfe4ea', 0.6, 0, night ? 0.3 : 0.12, 0.3).ao(0.7, 1); g.quad(-half, 0, 0, -half, 0, iz, -half, 3.7, iz, -half, 3.7, 0).quad(half, 0, iz, half, 0, 0, half, 3.7, 0, half, 3.7, iz);
    g.paint(tcol, 0.6, 0, night ? 0.25 : 0.1); g.quad(-half + 0.01, 1.1, 0, -half + 0.01, 1.1, iz, -half + 0.01, 1.7, iz, -half + 0.01, 1.7, 0).quad(half - 0.01, 1.1, iz, half - 0.01, 1.1, 0, half - 0.01, 1.7, 0, half - 0.01, 1.7, iz);
    g.paint('#3a3f46', 0.8, 0, 0, 0).ao(1, 1); g.quad(-half, 3.7, iz, half, 3.7, iz, half, 3.7, 0, -half, 3.7, 0);
    g.paint('#f4f8ff', 0.5, 0, night ? 5 : 3, 0); for (const lx of low ? [0] : [-4.6, -1.6, 1.6, 4.6]) g.box(lx, 3.6, iz / 2, 0.22, 0.06, 6.4, Face.D | Face.Sides);
    // centre pillar, tyre racks in blankets, tool carts
    g.paint(look.wall, 0.8).ao(0.7, 1); g.box(0, 0, -0.25, 0.7, 3.7, 0.5);
    if (!low) {
      const ty = atlas.get('tyres'), band = ['#ff3b30', '#ffd60a', '#f2f4f7'];
      for (let k = 0; k < 6; k++) { const X = (k < 3 ? -half + 0.75 + k * 0.78 : half - 0.75 - (k - 3) * 0.78); g.paint('#d0d0d0', 0.8, 0, 0.03, 0.2).ao(0.9, 1); g.cyl(X, 0.02, iz + 1.0, 0.36, 0.36, 1.45, 8, true, ty); g.paint(band[k % 3], 0.6, 0, 0.1); g.cyl(X, 1.47, iz + 1.0, 0.24, 0.24, 0.02, 8); }
      for (const X of [-3.4, 3.4]) { g.paint(tcol, 0.4, 0.1, 0.05, 0.2).ao(0.7, 1); g.box(X, 0.1, iz + 0.7, 1.5, 1.0, 0.7); g.paint('#15181d', 0.4); g.box(X, 1.1, iz + 0.6, 1.4, 0.6, 0.08); g.paint(tacc, 0.4, 0, 2.2, 0); g.panel(X, 1.16, iz + 0.65, 1.28, 0.48); }
    }
    // ── front, ground floor ──
    g.paint(look.wall, 0.8, 0, 0, 0.9).ao(0.72, 1);
    const wallPart = (a: number, b: number) => { if (b - a > 0.05) g.quad(a, -1, 0, b, -1, 0, b, H1, 0, a, H1, 0); };
    const PW = 3.4; // team-colour cheeks beside the doors
    g.quad(-half, 3.7, 0, half, 3.7, 0, half, H1, 0, -half, H1, 0);
    for (const k of [-1, 1]) {
      const a = k < 0 ? -half - PW : half, b = a + PW;
      g.paint(tcol, 0.45, 0.05, night ? 0.04 : 0, 0.4).ao(0.7, 1); g.quad(a, -1, 0.02, b, -1, 0.02, b, H1, 0.02, a, H1, 0.02);
      g.paint(tacc, 0.5, 0, night ? 0.25 : 0, 0.2).ao(1, 1); g.panel(k < 0 ? b - 0.12 : a + 0.12, 0, 0.04, 0.16, H1);
    }
    // glazed workshop / hospitality and shutters fill the rest
    for (const k of [-1, 1]) {
      const a = k < 0 ? w0 : half + PW, b = k < 0 ? -half - PW : w1, n = Math.floor((b - a) / 4.2);
      if (n < 1) { g.paint(look.wall, 0.8).ao(0.72, 1); wallPart(a, b); continue; }
      const m = (b - a) / n;
      for (let c = 0; c < n; c++) {
        const X = a + m * (c + 0.5), glassy = (c + i + (k > 0 ? 1 : 0)) % 3 !== 0;
        g.paint(look.wall, 0.82, 0, 0, 0.9).ao(0.72, 0.95); g.quad(X - m / 2, -1, 0, X + m / 2, -1, 0, X + m / 2, 0.15, 0, X - m / 2, 0.15, 0); g.quad(X - m / 2, 3.35, 0, X + m / 2, 3.35, 0, X + m / 2, H1, 0, X - m / 2, H1, 0);
        g.quad(X - m / 2, 0.15, 0, X - m / 2 + 0.3, 0.15, 0, X - m / 2 + 0.3, 3.35, 0, X - m / 2, 3.35, 0); g.quad(X + m / 2 - 0.3, 0.15, 0, X + m / 2, 0.15, 0, X + m / 2, 3.35, 0, X + m / 2 - 0.3, 3.35, 0);
        if (glassy) { g.paint(night ? '#ffe6bd' : '#ffffff', 0.12, 0.35, look.glassGlow, 0.1).ao(1, 1); g.panel(X, 0.15, -0.12, m - 0.6, 3.2, atlas.get('glass')); }
        else { g.paint('#c9ced4', 0.6, 0.3).ao(0.8, 1); for (let r = 0; r < (low ? 1 : 5); r++) { const hh = 3.2 / (low ? 1 : 5); g.quad(X - m / 2 + 0.3, 0.15 + r * hh, -0.1, X + m / 2 - 0.3, 0.15 + r * hh, -0.1, X + m / 2 - 0.3, 0.15 + (r + 1) * hh, -0.16, X - m / 2 + 0.3, 0.15 + (r + 1) * hh, -0.16); } g.paint(tcol, 0.5); g.panel(X, 0.6, -0.06, m - 1.4, 0.32); }
      }
    }
    // name board over the doors
    const glowT = night ? 0.8 : 0.12;
    g.paint('#ffffff', 0.4, 0, glowT, 0.1).ao(1, 1); g.panel(0, 3.78, 0.16, 12.6, 1.55, atlas.get(`team-${t.id}`));
    g.paint(look.dark, 0.6).ao(1, 1); g.box(0, 3.74, 0.07, 12.8, 1.64, 0.16, Face.Sides | Face.T | Face.D);
    // ── slab, terrace, upper floor ──
    g.paint(look.trim, 0.7, 0, 0, 0.6).ao(1, 1); g.box(cx, H1, -DEP / 2 + 0.9, w, 0.35, DEP + 1.8, Face.F | Face.T | Face.D | Face.L | Face.R);
    const uz = -2.4;
    g.paint(look.wall, 0.8, 0, 0, 0.8).ao(0.8, 1);
    const n2 = Math.max(3, Math.round(w / 5.2)), m2 = w / n2;
    for (let c = 0; c < n2; c++) {
      const X = w0 + m2 * (c + 0.5);
      g.paint(look.wall, 0.8, 0, 0, 0.8).ao(0.8, 1); g.box(X - m2 / 2, H1 + 0.35, uz, 0.45, HU - 0.35, 0.4, Face.F | Face.L | Face.R);
      g.paint(night || theme === 'desert' ? '#ffdca6' : '#ffffff', 0.1, 0.4, look.glassGlow * ((c * 7 + i) % 5 === 0 ? 0.25 : 1), 0.1).ao(1, 1); g.panel(X, H1 + 0.35, uz, m2, HU - 0.6, atlas.get('glass'));
    }
    g.paint(look.wall, 0.8).ao(0.9, 1); g.box(cx, H1 + HU - 0.3, (uz - DEP) / 2, w, 0.5, DEP + uz, Face.Sides);
    // railing
    if (!low) { g.paint('#cfd6dc', 0.35, 0.6).ao(1, 1); g.box(cx, H1 + 1.4, 0.85, w, 0.06, 0.06); for (let X = w0; X < w1; X += 2.6) g.box(X, H1 + 0.35, 0.85, 0.05, 1.08, 0.05, 15); }
    g.paint(tcol, 0.5, 0, night ? 0.12 : 0, 0.2).ao(1, 1); g.panel(cx, H1 - 0.02, 1.81, w - 0.2, 0.36);
    if (theme === 'ardennes' && !low) for (let f = 0; f < 2; f++) for (let c = 0; c < 4; c++) g.sub(cx, 0, 0, Math.PI, () => { g.paint('#ffffff', 0.12, 0.35, 0.05, 0.1).ao(1, 1); g.panel((c - 1.5) * (w / 4), 0.6 + f * H1, DEP + 0.03, w / 4 - 1.4, 2.6, atlas.get('glass')); });
    // back + ends
    g.paint(look.wall, 0.85, 0, 0, 1).ao(0.6, 1); g.quad(w1, -2, -DEP, w0, -2, -DEP, w0, H1 + HU, -DEP, w1, H1 + HU, -DEP);
    if (i === 0 || i === 9 || true) { g.quad(w1, -2, 0, w1, -2, -DEP, w1, H1 + HU, -DEP, w1, H1 + HU, uz); g.quad(w0, -2, -DEP, w0, -2, 0, w0, H1 + HU, uz, w0, H1 + HU, -DEP); }
    roofs(g, theme, look, cx, w, H1 + HU, uz, DEP, tcol, i, low);
    // terrace guests
    if (!low) { const c = Math.cos(yaw), q2 = Math.sin(yaw); for (let k = 0; k < 9 * spec.crowd; k++) { const X = site.rng.range(w0 + 1, w1 - 1), Z = site.rng.range(-1.6, 0.4), br = site.rng.range(0.42, 0.56); st.person(s, x + c * X + q2 * Z, y + H1 + 0.32, z - q2 * X + c * Z, site.rng.range(1.6, 1.85), site.rng.int(0, 31) / 32, 0, 0.5, site.rng.next(), br, br, br, night ? 0.3 : 0.05); } }
    // light spilling onto the apron
    const f = st.track.at(s, side * (p.garageD - 0.8)); st.light(f.x, y + 3.9, f.z, lightHex, night ? 2.4 : 1.1, 15, 'pit');
    if (night || theme === 'desert') for (const k of [-W / 3, W / 3]) { const a = track.at(s + k, side * (p.garageD - 1.2)); st.light(a.x, y + 4.4, a.z, '#ffe3bd', 1.5, 13, 'pit'); }
    // overhead boom with the box number, hanging where the car stops
    if (!low) { g.frame(x, y, z, yaw); g.paint('#c9ced4', 0.4, 0.5).ao(1, 1); g.beam(-4.2, 3.55, 0, -4.2, 3.55, 3.0, 0.1, 0.12); g.paint(tcol, 0.5, 0, night ? 0.5 : 0.05); g.box(-4.2, 3.2, 2.9, 0.9, 0.5, 0.1, Face.All); }
  });

  // ── pit wall: a 0.3 m concrete wall with a screen on top, timing stands for each team ──
  const i0 = track.idx(p.wall0), cnt = Math.round(mod(p.wall1 - p.wall0, L) / track.ds) - (track.survey ? 1 : 0), step = low ? 6 : 4;
  let uu = 0;
  for (let k = 0; k < cnt; k += step) {
    const sa = (i0 + k) * track.ds, sb = (i0 + Math.min(cnt, k + step)) * track.ds, A = track.at(sa, side * track.pitWallD(sa)), a = { ...A }, b = { ...track.at(sb, side * track.pitWallD(sb)) }, g = st.nearAt(sa), len = sb - sa;
    const ox = side * a.lx, oz = side * a.lz, bx = side * b.lx, bz = side * b.lz, T = 0.16;
    const q = (o: number, y0: number, o1: number, y1: number, flip: boolean, r?: Parameters<Geo['quad']>[12]) => { // face toward the road unless flipped
      const P = side > 0 !== flip ? [a, b] : [b, a], N = side > 0 !== flip ? [ox, oz, bx, bz] : [bx, bz, ox, oz];
      g.quad(P[0].x + N[0] * o, P[0].y + y0, P[0].z + N[1] * o, P[1].x + N[2] * o, P[1].y + y0, P[1].z + N[3] * o, P[1].x + N[2] * o1, P[1].y + y1, P[1].z + N[3] * o1, P[0].x + N[0] * o1, P[0].y + y1, P[0].z + N[1] * o1, r);
    };
    g.frame(0, 0, 0);
    const adHere = (k / step) % 5 < 3; g.paint(adHere ? '#ffffff' : sty.concrete, 0.7, 0, 0, 0.6).ao(0.7, 1); q(-T, 0.06, -T, 1.02, false, adHere ? atlas.get(`ad${(Math.floor(k / step / 5) * 3) % AD_COUNT}`) : undefined);
    g.paint(sty.concrete, 0.88, 0, 0, 0.9).ao(0.5, 0.7); q(-T, -0.4, -T, 0.06, false); g.ao(0.7, 1); q(T, -0.4, T, 1.02, true); g.paint(sty.stripe, 0.6); q(-T, 1.02, T, 1.02, false);
    st.fence(sa, a.x, a.y, a.z, b.x, b.y, b.z, 2.5, uu, uu + len, 1.02); uu = (uu + len) % 64;
    g.paint('#6a7077', 0.6, 0.5).ao(1, 1); g.frame(a.x, a.y, a.z, Math.atan2(-ox, -oz)); g.box(0, 1.0, 0, 0.09, 1.56, 0.09, 15);
  }
  boxes.forEach((s, i) => { // timing stands sit on the wall
    const t = TEAMS[i], q = track.at(s, side * (p.wallD + 0.5)), g = st.nearAt(s), y = q.y, tcol = t.id === 'noctis' ? '#241c33' : t.primary;
    g.frame(q.x, y, q.z, yawOut(s));
    g.paint('#22262c', 0.6, 0.3).ao(0.7, 1); g.box(0, 0, 0, 5.4, 0.35, 0.85); g.box(-2.6, 0.35, -0.3, 0.1, 2.35, 0.1, 15); g.box(2.6, 0.35, -0.3, 0.1, 2.35, 0.1, 15);
    g.paint(tcol, 0.4, 0.05, night ? 0.12 : 0, 0.2).ao(1, 1); g.box(0, 2.62, 0.05, 5.8, 0.16, 1.5, Face.All); g.box(0, 2.3, 0.78, 5.8, 0.36, 0.06, Face.All); g.paint('#ffffff', 0.4, 0, night ? 0.8 : 0.1, 0); g.panel(0, 2.33, 0.82, 2.6, 0.3, atlas.get(`team-${t.id}`));
    g.paint('#15181d', 0.5); g.box(0, 1.05, 0.3, 5.0, 0.08, 0.4, Face.All);
    for (let k = -2; k <= 2; k++) { g.paint('#0c0f13', 0.4); g.box(k * 0.95, 1.18, 0.42, 0.82, 0.52, 0.06, Face.All); g.paint(k % 2 ? '#5fc8ff' : '#9dffb0', 0.4, 0, 1.6, 0); g.quad(k * 0.95 + 0.36, 1.22, 0.385, k * 0.95 - 0.36, 1.22, 0.385, k * 0.95 - 0.36, 1.66, 0.385, k * 0.95 + 0.36, 1.66, 0.385); }
    if (!low) { const yaw = yawOut(s), c = Math.cos(yaw), n = Math.sin(yaw); for (let k = -2; k <= 2; k++) { const X = k * 0.95, Z = -0.15; st.person(s, q.x + c * X + n * Z, y + 0.12, q.z - n * X + c * Z, 1.66, (((i + k * 2 + 40) % 10) + 10 * ((k + 2) % 3)) / 32, 0, 0.5, 0.05, 0.5, 0.5, 0.5, night ? 0.25 : 0.03); } }
  });

  // speed-limit line posts and exit light
  const post = (s: number, d: number, fn: (g: Geo) => void) => { const q = track.at(s, d), g = st.nearAt(s); g.frame(q.x, q.y, q.z, Math.atan2(-q.tx, -q.tz)); fn(g); };
  if (track.survey?.id === 'monza') {
    const fork = p.s0 + 34;
    post(fork, -track.wallR[track.idx(fork)], (g) => {
      g.paint('#d6dade', 0.5, 0.4).ao(1, 1);
      g.box(0, 0, 0, 0.12, 3.2, 0.12);
      g.paint('#ffffff', 0.5);
      g.panel(0, 2, 0.08, 3, 1, atlas.get('pitEntry'));
    });
  }
  for (const [s, k] of [[p.s1, 0], [p.s2, 1]] as const) post(s, side * (p.laneD + 4.2), (g) => { g.paint('#d6dade', 0.5, 0.4).ao(1, 1); g.box(0, -0.4, 0, 0.09, 2.5, 0.09); g.paint('#ffffff', 0.5, 0, night ? 0.7 : 0); g.panel(0, 1.65, 0.06, 0.95, 0.95, atlas.get(k ? 'limitEnd' : 'limitStart')); });
  post(p.s2 + 4, side * p.wallD, (g) => { g.paint('#1b1e23', 0.5).ao(1, 1); g.box(0, 1.0, 0, 0.12, 2.0, 0.12); g.box(0, 2.6, 0, 0.5, 1.0, 0.24); g.paint('#23ff7a', 0.5, 0, 6, 0); g.cyl(0, 2.72, 0.14, 0.16, 0.16, 0.02, 10); g.panel(0, 2.7, 0.13, 0.3, 0.3); g.paint('#3a0705', 0.5); g.panel(0, 3.15, 0.13, 0.3, 0.3); });
  const xl = track.at(p.s2 + 4, side * p.wallD); st.halo(xl.x, xl.y + 2.85, xl.z, '#23ff7a', 0.9, 1.2);

  // ── control tower at the exit end of the building ──
  for (const s of theme === 'airfield' || theme === 'satoyama' ? [] : [to + 14, from - 14, to + 26]) {
    const q = track.at(s, side * (p.garageD + 9)), yaw = yawOut(s);
    if (!site.freeBox(q.x, q.z, yaw, 6, 6, Occ.Road | Occ.Built)) continue;
    site.claimBox(q.x, q.z, yaw, 8, 8);
    const g = st.cellAt(q.x, q.z), y = Math.min(q.y, site.ground(q.x, q.z)); g.frame(q.x, y, q.z, yaw);
    g.paint(look.wall, 0.8, 0, 0, 1).ao(0.6, 1); g.box(0, -2, 0, 7.4, 19.5, 7.4, Face.Sides);
    for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) g.sub(0, 0, 0, (k * Math.PI) / 2, () => { g.paint(night ? '#ffe2b0' : '#ffffff', 0.15, 0.3, look.glassGlow * ((f + k) % 3 ? 1 : 0.2), 0.1).ao(1, 1); g.panel(0, 2.6 + f * 3.6, 3.72, 2.6, 2.2, atlas.get('glass')); });
    g.paint(look.trim, 0.7).ao(0.8, 1); g.box(0, 17.2, 0, 11.4, 0.5, 11.4, Face.All);
    for (let k = 0; k < 4; k++) g.sub(0, 0, 0, (k * Math.PI) / 2, () => { g.paint(night ? '#ffe9c4' : '#ffffff', 0.08, 0.5, look.glassGlow * 1.2, 0.05).ao(1, 1); g.quad(-4.9, 17.7, 4.9, 4.9, 17.7, 4.9, 5.5, 21.2, 5.5, -5.5, 21.2, 5.5, atlas.get('glass')); });
    g.paint(look.roof, 0.7).ao(0.9, 1); g.box(0, 21.2, 0, 12.2, 0.6, 12.2, Face.All);
    g.paint('#ffffff', 0.5, 0, night ? 1 : 0.1); for (let k = 0; k < 4; k += 1) g.sub(0, 0, 0, (k * Math.PI) / 2, () => g.panel(0, 21.24, 6.13, 9.6, 1.2, atlas.get('title')));
    g.paint('#c9ced4', 0.4, 0.5); g.cyl(0, 21.8, 0, 0.14, 0.05, 7.5, 6); g.beam(-2, 21.8, 0, 0, 26, 0, 0.05); g.beam(2, 21.8, 0, 0, 26, 0, 0.05);
    st.screen(g, 0, 29.2, 0, 0.4, 0.4, 7, 0.2, 6, '#ff1c10'); st.halo(q.x, y + 29.4, q.z, '#ff2a18', 1.6, 0.8);
    break;
  }
}

function roofs(g: Geo, theme: ThemeId, look: PitLook, cx: number, w: number, y: number, uz: number, DEP: number, tcol: string, i: number, low: boolean) {
  const zc = (uz - DEP) / 2, zd = DEP + uz;
  if (theme === 'coast' || theme === 'river') { // shallow tiled roof with a deep shaded eave
    g.paint(look.roof, 0.9, 0, 0, 1).ao(0.92, 1); g.quad(cx - w / 2, y + 0.1, 1.2, cx + w / 2, y + 0.1, 1.2, cx + w / 2, y + 2.3, zc, cx - w / 2, y + 2.3, zc); g.quad(cx + w / 2, y + 0.1, -DEP - 0.6, cx - w / 2, y + 0.1, -DEP - 0.6, cx - w / 2, y + 2.3, zc, cx + w / 2, y + 2.3, zc);
    g.paint('#efe6d4', 0.9).ao(0.55, 0.7); g.quad(cx + w / 2, y + 0.06, 1.2, cx - w / 2, y + 0.06, 1.2, cx - w / 2, y + 0.2, uz, cx + w / 2, y + 0.2, uz);
    g.paint(look.trim, 0.8).ao(1, 1); g.box(cx, y - 0.05, 1.2, w, 0.2, 0.14, Face.All);
    g.paint(look.wall, 0.8).ao(0.9, 1); for (const k of [-1, 1]) { g.tri3(cx + (k * w) / 2, y, k > 0 ? 1 : -DEP, cx + (k * w) / 2, y, k > 0 ? -DEP : 1, cx + (k * w) / 2, y + 2.25, zc); }
    if (!low) for (let X = cx - w / 2 + 2; X < cx + w / 2; X += 8.4) { g.paint(look.wall, 0.8).ao(0.8, 1); g.cyl(X, y - 3.4, 0.75, 0.2, 0.17, 3.5, 7, false); }
  } else if (theme === 'forest') { // timber beams, dark metal roof tilted to the track
    g.paint(look.roof, 0.6, 0.3, 0, 0.8).ao(0.95, 1); g.quad(cx - w / 2, y + 1.6, 2.2, cx + w / 2, y + 1.6, 2.2, cx + w / 2, y + 0.3, -DEP - 0.5, cx - w / 2, y + 0.3, -DEP - 0.5);
    g.paint('#a97b4c', 0.85).ao(0.6, 0.7); g.quad(cx + w / 2, y + 1.4, 2.2, cx - w / 2, y + 1.4, 2.2, cx - w / 2, y + 0.1, -DEP, cx + w / 2, y + 0.1, -DEP); g.ao(1, 1); g.box(cx, y + 1.38, 2.2, w, 0.3, 0.16, Face.All);
    for (let X = cx - w / 2 + 1.5; X < cx + w / 2; X += low ? 14 : 7) { g.beam(X, y - 3.2, 0.7, X, y + 1.3, 1.9, 0.22, 0.3); g.beam(X, y - 0.6, uz, X, y + 1.25, 1.8, 0.16, 0.22); }
    g.paint('#8a6a4a', 0.85).ao(1, 1); g.box(cx, y - 0.2, (uz - DEP) / 2, w, 1.0, zd, Face.Sides);
  } else if (theme === 'desert') { // parapet with stepped merlons and shade sails
    g.paint(look.roof, 0.9, 0, 0, 1).ao(1, 1); g.box(cx, y, zc, w, 0.2, zd, Face.T); g.paint(look.wall, 0.9, 0, 0, 1).ao(0.95, 1); g.box(cx, y, uz - 0.2, w, 0.9, 0.4, Face.All);
    for (let X = cx - w / 2 + 1; X < cx + w / 2 - 0.5; X += low ? 5 : 2.5) { g.box(X, y + 0.9, uz - 0.2, 1.1, 0.5, 0.4); g.box(X, y + 1.4, uz - 0.2, 0.5, 0.4, 0.4); }
    for (let k = 0; k < 2; k++) { const X = cx - w / 4 + (k * w) / 2, hw = w / 4 - 0.4; g.paint(k ? '#f1e3c6' : tcol, 0.85, 0, 0, 0.3).ao(0.9, 1); g.quad(X - hw, y - 0.3, 2.6, X + hw, y + 0.2, 2.6, X + hw, y + 0.9, uz, X - hw, y + 0.9, uz); g.ao(0.55, 0.5); g.quad(X + hw, y + 0.16, 2.6, X - hw, y - 0.34, 2.6, X - hw, y + 0.86, uz, X + hw, y + 0.86, uz); }
    g.paint('#b08a5c', 0.7).ao(1, 1); for (let X = cx - w / 2; X <= cx + w / 2; X += w / 2) g.box(X, y - 3.5, 2.5, 0.14, 3.7, 0.14);
  } else if (theme === 'airfield' || theme === 'satoyama') { // a flat deck: the hall above it is one piece (silverstone.ts, suzune.ts)
    g.paint(look.roof, 0.6, 0.1, 0, 0.6).ao(1, 1); g.box(cx, y, -DEP / 2 + 0.6, w, 0.4, DEP + 2.4, Face.All);
  } else if (theme === 'paulista') {
    // Cantilevered sun deck, emerald parapet and gold reveal.
    g.paint(look.roof, 0.44, 0.28).ao(0.79, 1).box(cx, y, -DEP / 2 + 1.6, w, 0.52, DEP + 4.8, Face.All);
    g.paint(look.trim, 0.48, 0.25).box(cx, y, 3.98, w, 0.92, 0.18);
    g.paint('#ffd44b', 0.52, 0.27).box(cx, y, 4.09, w, 0.14, 0.07);
    g.paint('#d6ddde', 0.46, 0.56);
    for (let X = cx - w / 2 + 0.9; X < cx + w / 2; X += low ? 12 : 6) {
      g.beam(X, y - 4.1, uz, X, y, 3.5, 0.19);
      if (!low) g.beam(X, y - 2, uz, X, y, 2.85, 0.1);
    }
  } else if (theme === 'ardennes') { // long light metal roof, a thin red edge
    g.paint(look.roof, 0.5, 0.3, 0, 0.6).ao(1, 1); g.box(cx, y + 0.35, -DEP / 2 + 1.6, w, 0.4, DEP + 4.2, Face.All); g.paint('#b8362b', 0.5, 0, 0, 0.3); g.box(cx, y + 0.33, 3.74, w, 0.44, 0.08, Face.F | Face.T | Face.D);
    g.paint('#c3c9cd', 0.4, 0.5).ao(1, 1); for (let X = cx - w / 2 + 1; X < cx + w / 2; X += low ? 15 : 7.5) g.beam(X, y - 3.6, 0.8, X, y + 0.35, 3.0, 0.14);
  } else { // city: floating slab with LED edge
    g.paint(look.roof, 0.5, 0.2, 0, 0.5).ao(1, 1); g.box(cx, y + 0.5, -DEP / 2 + 1.4, w, 0.55, DEP + 3.4, Face.All);
    g.paint(i % 2 ? '#ffb45e' : '#ffe6c4', 0.5, 0, 3.2, 0); g.box(cx, y + 0.62, 3.13, w, 0.16, 0.06, Face.F | Face.T | Face.D);
    g.paint('#fff2dc', 0.5, 0, 2.6, 0); if (!low) for (let X = cx - w / 2 + 3; X < cx + w / 2; X += 5.2) g.box(X, y + 0.47, 1.4, 2.2, 0.03, 0.16, Face.D);
    g.paint('#8d95a3', 0.4, 0.6).ao(1, 1); for (let X = cx - w / 2 + 1; X < cx + w / 2; X += low ? 15 : 10.4) g.box(X, y - 3.8, 2.6, 0.18, 4.3, 0.18);
  }
}

/** Finish structure over s = 0 and the light beam a few metres behind it, one portal frame. */
export function buildGantry(st: Stage, edges: Record<1 | -1, Edge>, theme: ThemeId) {
  const { track, atlas, spec } = st, p = track.pit, low = spec.tier === 'low', main = -p.side as 1 | -1, night = track.def.night || theme === 'desert', accent = { river: '#1f7a63', coast: '#1f7f95', airfield: '#1f4fa3', city: '#ff2f7d', forest: '#d8351f', desert: '#177a7d', ardennes: '#b8302a', paulista: '#057857', satoyama: '#1f8a7a' }[theme];
  const DEPTH = 9, q0 = track.at(0, 0), yaw = Math.atan2(-q0.tx, -q0.tz); // faces the oncoming cars
  const wMain = Math.min(st.site.wall(0, main), st.site.wall(DEPTH, main)) + 0.9 + (edges[main].fence[0] ? 0.6 : 0);
  // local X = left of the facing direction = right-hand side of the track
  const X = (d: number) => -d, xa = X(main * wMain), xb = X(p.side * p.wallD), x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), cx = (x0 + x1) / 2, w = x1 - x0;
  const g = st.geo(4000), y = q0.y;
  g.frame(q0.x, y, q0.z, yaw);
  const steel = theme === 'city' ? '#23262f' : theme === 'coast' || theme === 'river' ? '#f4f0e6' : theme === 'satoyama' ? '#eceeea' : theme === 'ardennes' || theme === 'airfield' ? '#d3d8db' : theme === 'forest' ? '#2f3a35' : '#e6d3ae';
  const truss = (z: number, y0: number, h: number, d: number, hex: string) => {
    g.paint(hex, 0.45, 0.35, 0, 0.3).ao(0.9, 1);
    for (const [yy, zz] of [[y0, z - d / 2], [y0, z + d / 2], [y0 + h, z - d / 2], [y0 + h, z + d / 2]]) g.box(cx, yy - 0.08, zz, w, 0.16, 0.16, Face.All);
    const n = Math.round(w / (low ? 3.4 : 1.7));
    for (let k = 0; k < n; k++) { const a = x0 + (w / n) * k, b = a + w / n, up = k % 2; g.beam(a, y0 + (up ? h : 0), z + d / 2, b, y0 + (up ? 0 : h), z + d / 2, 0.08); if (!low) { g.beam(a, y0 + (up ? h : 0), z - d / 2, b, y0 + (up ? 0 : h), z - d / 2, 0.08); g.beam(a, y0 + h, z - d / 2, b, y0 + h, z + d / 2, 0.07); } }
  };
  const TY = 7.1, LY = 6.15, zL = -DEPTH; // light beam stands further down the road (−Z local = driving direction)
  truss(0, TY, 1.5, 1.0, steel); truss(zL, LY, 1.3, 1.0, steel);
  // legs
  for (const xx of [xa, xb]) for (const [zz, top] of [[0, TY + 1.5], [zL, LY + 1.3]] as const) {
    const s = xx === xb ? 0.14 : 0.24; g.paint(steel, 0.45, 0.35).ao(0.7, 1);
    for (const o of [-0.42, 0.42]) g.box(xx, -0.5, zz + o, s * 2, top + 0.5, 0.2, Face.Sides);
    for (let k = 0; k < 5; k++) g.beam(xx, k * 1.4 + 0.4, zz - 0.42, xx, k * 1.4 + 1.8, zz + 0.42, 0.07);
    g.paint(accent, 0.5); g.box(xx, -0.4, zz, s * 2 + 0.08, 1.7, 1.12, Face.Sides);
  }
  // roof plate between the two trusses
  g.paint(accent, 0.5, 0.1).ao(1, 1); g.quad(x0, TY + 1.62, 0.5, x1, TY + 1.62, 0.5, x1, LY + 1.44, zL - 0.5, x0, LY + 1.44, zL - 0.5);
  g.paint(steel, 0.8).ao(0.6, 0.6); g.quad(x1, TY + 1.58, 0.5, x0, TY + 1.58, 0.5, x0, LY + 1.4, zL - 0.5, x1, LY + 1.4, zL - 0.5);
  // fascia: chequers left and right of the circuit title, readable from both directions
  const face = (z: number, flip: boolean, yy: number, h: number) => g.sub(cx, 0, z, flip ? Math.PI : 0, () => {
    const gw = night ? 1.1 : 0.12, tw = h * 8;
    g.paint('#ffffff', 0.45, 0, gw, 0.1).ao(1, 1); g.panel(0, yy, 0, tw, h, atlas.get('title'));
    const rest = (w - tw) / 2, n = Math.max(1, Math.round(rest / (h * 2)));
    for (const k of [-1, 1]) for (let i = 0; i < n; i++) g.panel(k * (tw / 2 + (rest / n) * (i + 0.5)), yy, 0, rest / n, h, atlas.get('chequer'));
  });
  face(0.62, false, TY - 0.05, 1.62); face(zL - 0.62, true, LY - 0.02, 1.38);
  g.paint(night ? '#e8f0ff' : '#f7f7f2', 0.4, 0, night ? 4 : 0.6, 0); g.box(cx, TY - 0.16, 0.5, w, 0.07, 0.1, Face.F | Face.D);
  // five lamp pods, each with two big reds; mirrored lamps for the marshals behind
  for (let k = 0; k < 5; k++) {
    const x = X(0) + (2 - k) * -1.75;
    g.paint('#0b0c0f', 0.6, 0, 0, 0).ao(1, 1); g.box(x, LY - 1.72, zL + 0.62, 1.12, 1.98, 0.34, Face.All); g.box(x, LY - 0.1, zL + 0.3, 0.12, 0.4, 0.6);
    g.paint('#d9dde2', 0.5, 0.3); g.box(x, LY - 1.76, zL + 0.62, 1.18, 0.05, 0.4, Face.All);
    for (const r of [0, 1]) { st.screen(g, x, LY - 1.66 + r * 0.95, zL + 0.8, 0.86, 0.86, 2, k + 1, 7); }
    if (!low) { g.paint('#0b0c0f', 0.6); for (const r of [0, 1]) for (let a = 0; a < 5; a++) { const t0 = (a / 5) * Math.PI, t1 = ((a + 1) / 5) * Math.PI, c = LY - 1.23 + r * 0.95; g.quad(x + Math.cos(t0) * 0.45, c + Math.sin(t0) * 0.45, zL + 0.79, x + Math.cos(t0) * 0.45, c + Math.sin(t0) * 0.45, zL + 1.12, x + Math.cos(t1) * 0.45, c + Math.sin(t1) * 0.45, zL + 1.12, x + Math.cos(t1) * 0.45, c + Math.sin(t1) * 0.45, zL + 0.79); } }
  }
  // finish post on the grandstand side: flag rostrum + timing pylon
  const mx = xa + Math.sign(xa) * 1.9;
  g.paint(steel, 0.5, 0.2).ao(0.7, 1); g.box(mx, -1.5, 1.6, 1.9, 12, 1.0, Face.NoBottom);
  g.paint('#0a0b0f', 0.5); g.box(mx, 2.6, 1.6, 2.1, 7.6, 1.16, Face.Sides);
  for (let r = 0; r < 10; r++) { const t = TEAMS[r]; g.paint(t.ui, 0.5, 0, 1.4, 0).ao(1, 1); g.panel(mx - 0.72, 2.85 + (9 - r) * 0.72, 2.2, 0.22, 0.5); g.paint('#ffffff', 0.5, 0, 1.2, 0); g.panel(mx + 0.1, 2.93 + (9 - r) * 0.72, 2.2, 1.05, 0.34, atlas.part(`team-${t.id}`, 0.13, 0.12, 0.6, 0.95)); }
  g.paint('#ffffff', 0.5, 0, night ? 0.8 : 0.05).ao(1, 1); g.panel(mx, 0.1, 2.12, 1.8, 0.9, atlas.get('chequer'));
  st.addSolid(g, 0);
}
