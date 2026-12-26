import { Rng } from '../../core/math';
import { Face, type Geo } from './geo';
import type { Atlas } from './atlas';
import { Occ } from './site';
import type { PlantKind, Stage } from './stage';

/** smooth 0..1 noise for clumping */
export function noise2(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x), iz = Math.floor(z), u = x - ix, v = z - iz, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (i: number, j: number) => { const q = Math.sin((ix + i) * 127.1 + (iz + j) * 311.7 + seed * 74.7) * 43758.5453; return q - Math.floor(q); };
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
}

/** a boulder: squashed sphere with random bulges, flat shaded enough to read as stone */
export function rock(g: Geo, x: number, y: number, z: number, r: number, h: number, hex: string, rng: Rng, seg = 7) {
  const rings = 4, P: [number, number, number][][] = [];
  for (let j = 0; j <= rings; j++) { const a = (j / rings) * 1.75 - 0.28, row: [number, number, number][] = []; for (let i = 0; i < seg; i++) { const q = (i / seg) * 6.2832 + j * 0.4, k = r * Math.cos(a) * rng.range(0.78, 1.18); row.push([x + Math.sin(q) * k, y + Math.max(0, Math.sin(a)) * h * rng.range(0.88, 1.1) - (j ? 0 : 0.8), z + Math.cos(q) * k]); } row.push(row[0]); P.push(row); }
  g.paint(hex, 0.92, 0, 0, 1).ao(0.55, 1);
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i + 1], d = P[j + 1][i]; g.tri3(...a, ...b, ...c); g.tri3(...a, ...c, ...d); }
}

/** scatter plants in bands behind both barriers */
export function band(st: Stage, kinds: PlantKind[], o: { step: number; rows: number; from: number; gap: number; r: number; scale: [number, number]; tint: (k: number) => [number, number, number]; keep: (s: number, side: 1 | -1, row: number, x: number, z: number) => boolean; self?: number; stretch?: [number, number] }) {
  const { track, site } = st, rng = site.rng;
  for (let s = 0; s < track.length; s += o.step) for (const side of [1, -1] as const) for (let row = 0; row < o.rows; row++) {
    const w = site.wall(s, side) + o.from + row * o.gap + rng.range(-0.35, 0.35) * o.gap, q = track.at(s + rng.range(-0.45, 0.45) * o.step, side * w), x = q.x, z = q.z;
    if (site.pitSide(s, side, 12) && w < 90) continue;
    if (!o.keep(s, side, row, x, z) || !site.free(x, z, o.r, Occ.Road | Occ.Built)) continue;
    const k = rng.range(...o.scale); st.plant(rng.pick(kinds), x, site.ground(x, z) - 0.15, z, k, rng.range(0, 6.28), o.tint(rng.range(0.78, 1.16)), o.self ?? 0, o.stretch ? rng.range(...o.stretch) : 1); site.claim(x, z, Math.min(o.r, 2.9));
  }
}
/** scatter over the whole site on a jittered grid */
export function field(st: Stage, kinds: PlantKind[], o: { pitch: number; r: number; scale: [number, number]; tint: (k: number) => [number, number, number]; keep: (x: number, z: number, y: number) => boolean; self?: number; stretch?: [number, number] }) {
  const { site } = st, rng = site.rng, x1 = site.x0 + site.w * 3, z1 = site.z0 + site.h * 3;
  for (let z = site.z0 + 8; z < z1 - 8; z += o.pitch) for (let x = site.x0 + 8; x < x1 - 8; x += o.pitch) {
    const px = x + rng.range(-0.48, 0.48) * o.pitch, pz = z + rng.range(-0.48, 0.48) * o.pitch; if (!site.free(px, pz, o.r)) continue;
    const y = site.ground(px, pz); if (!o.keep(px, pz, y)) continue;
    st.plant(rng.pick(kinds), px, y - 0.2, pz, rng.range(...o.scale), rng.range(0, 6.28), o.tint(rng.range(0.78, 1.16)), o.self ?? 0, o.stretch ? rng.range(...o.stretch) : 1);
  }
}

export interface HouseStyle { walls: string[]; roofs: string[]; wins: string[]; doors: string[]; kind: 'villa' | 'chalet' | 'adobe'; glow: number; plinth: string }
/** a house with real storeys (3.2 m), windows, door, roof; front looks along +Z of yaw */
export function house(st: Stage, g: Geo, a: Atlas, x: number, z: number, yaw: number, w: number, d: number, floors: number, S: HouseStyle, rng: Rng, detail = 1) {
  const [lo, hi] = st.site.footing(x, z, yaw, w / 2, d / 2), y = Math.min(hi, lo + 2.6), wall = rng.pick(S.walls), roof = rng.pick(S.roofs), win = rng.pick(S.wins), H = floors * 3.1 + 0.3, fl = 3.1;
  g.frame(x, y, z, yaw); g.paint(wall, 0.9, 0, 0, 0.7).ao(0.78, 1); g.box(0, 0, 0, w, H, d, Face.Sides);
  g.paint(S.plinth, 0.95, 0, 0, 1).ao(0.6, 0.85); g.box(0, lo - y - 1, 0, w + 0.2, y - lo + 1.35, d + 0.2, Face.Sides | Face.T);
  if (S.kind === 'chalet') { g.paint('#7d5231', 0.85, 0, 0, 0.6).ao(0.8, 1); g.box(0, fl, 0, w + 0.06, H - fl, d + 0.06, Face.Sides, a.get('logs')); }
  const n = Math.max(1, Math.floor(w / 3.1)), m = Math.max(1, Math.floor(d / 3.6)), wallTint = S.kind === 'chalet' ? '#ffffff' : wall;
  const row = (cnt: number, len: number, off: number, face: number, front: boolean) => g.sub(0, 0, 0, face, () => {
    for (let f = 0; f < floors; f++) for (let i = 0; i < cnt; i++) {
      const X = (i - (cnt - 1) / 2) * (len / cnt), door = front && f === 0 && i === (cnt >> 1);
      g.paint(wallTint, 0.7, 0, rng.chance(S.glow) ? 0.7 : 0.03, 0.2).ao(1, 1);
      if (door) g.panel(X, 0.32, off + 0.05, 1.5, 2.3, a.get(rng.pick(S.doors))); else if (rng.chance(0.88)) g.panel(X, f * fl + 0.95, off + 0.05, 1.75, 1.75, a.get(win));
    }
  });
  row(n, w, d / 2, 0, true); if (detail) { row(m, d, w / 2, Math.PI / 2, false); row(m, d, w / 2, -Math.PI / 2, false); if (detail > 1) row(n, w, d / 2, Math.PI, false); }
  if (S.kind === 'villa') {
    g.paint(roof, 0.85, 0, 0, 1).ao(1, 1); if (rng.chance(0.5)) g.hip(0, H, 0, w, d, Math.min(w, d) * 0.24, 0.5); else g.gable(0, H, 0, w, d, d * 0.26, 0.5, wall);
    g.paint(wall, 0.9).ao(1, 1); g.box(w * 0.28, H + d * 0.08, -d * 0.18, 0.7, d * 0.2 + 0.8, 0.7); g.paint(roof, 0.9); g.box(w * 0.28, H + d * 0.28 + 0.8, -d * 0.18, 0.95, 0.16, 0.95);
    if (detail && rng.chance(0.55)) { // terrace with pergola
      const tw = w * 0.7; g.paint(wall, 0.9).ao(0.8, 1); g.box(0, lo - y - 1, d / 2 + 1.7, tw, y - lo + 1.2, 3.4, Face.All); g.paint('#8a5a3a', 0.9); for (const k of [-1, 1]) g.box((k * tw) / 2.2, 0.2, d / 2 + 3.1, 0.18, 2.5, 0.18, 15); g.paint('#ffffff', 0.9).ao(1, 1); g.quad(-tw / 2, 2.55, d / 2 + 3.3, tw / 2, 2.55, d / 2 + 3.3, tw / 2, 2.95, d / 2, -tw / 2, 2.95, d / 2, a.get('awning')); g.quad(tw / 2, 2.53, d / 2 + 3.3, -tw / 2, 2.53, d / 2 + 3.3, -tw / 2, 2.93, d / 2, tw / 2, 2.93, d / 2);
    }
  } else if (S.kind === 'chalet') {
    g.paint(roof, 0.85, 0, 0, 1).ao(1, 1); g.sub(0, 0, 0, Math.PI / 2, () => g.gable(0, H, 0, d, w, w * 0.3, 1.3, '#6b4527'));
    g.paint('#8d8a82', 0.95); g.box(-w * 0.25, H, -d * 0.2, 0.9, w * 0.3 + 0.9, 0.9);
    if (detail) { g.paint('#6b4425', 0.9).ao(0.8, 1); g.box(0, fl - 0.1, d / 2 + 0.75, w + 0.6, 0.18, 1.5, Face.All); g.box(0, fl + 0.85, d / 2 + 1.42, w + 0.6, 0.12, 0.1, Face.All); for (let k = 0; k <= 6; k++) g.box((k / 6 - 0.5) * (w + 0.4), fl, d / 2 + 1.42, 0.12, 0.9, 0.08, 15); g.paint('#d1342b', 0.8); for (let k = 0; k < 4; k++) g.box((k / 3 - 0.5) * w * 0.85, fl + 0.55, d / 2 + 1.55, 1.3, 0.3, 0.24, Face.All); }
  } else {
    g.paint(wall, 0.95, 0, 0, 1).ao(1, 1); g.box(0, H, 0, w, 0.02, d, Face.T); for (const k of [-1, 1]) { g.box(0, H, (k * (d - 0.3)) / 2, w, 0.75, 0.3); g.box((k * (w - 0.3)) / 2, H, 0, 0.3, 0.75, d); }
    if (detail) { g.paint('#6a4a2e', 0.9); for (let k = 0; k < n; k++) g.box((k - (n - 1) / 2) * (w / n) + 0.9, H - 0.55, d / 2 + 0.25, 0.16, 0.16, 0.6, Face.All); }
  }
  return y + H;
}
export { Occ };
