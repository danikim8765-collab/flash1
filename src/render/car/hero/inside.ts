/** What shows when the covers are off: radiators and their pipes, battery, power unit. The last two are the ones of the workshop, as bought. */
import * as THREE from 'three';
import { batteryGeometry } from '../../workshop/pieces';
import { S } from '../../workshop/kit';
import { unitGeometry } from '../../workshop/unit';
import { sw } from '../layout';
import { Kind, add, curve, mix3, mul, norm, range, type V3 } from '../mesh';
import { smooth } from '../shape';
import { H, Hero, flat } from './builder';
import { ST } from './stickers';

/** radiators: stay on the car when the sidepods come off, one looks at them through the intakes */
export function cooling(b: Hero) {
  b.both((L) => {
    const C = (u: number, v: number, d = 0): V3 => { const y = .315 + .262 * v, x0 = .352, x1 = .600 + .135 * Math.min(1, v * 1.6); return [x0 + (x1 - x0) * u, y, .325 - (y - .315) * .72 - d]; }, n = norm([0, .58, .81] as V3), T = .050;
    b.set(H.core, 'steel'); b.grid(7, 7, (i, j) => C(i / 6, j / 6), { dir: n }); b.grid(3, 3, (i, j) => C(i / 2, j / 2, T), { dir: mul(n, -1) }); b.set(H.alu, 'steel'); for (const u of [0, 1]) b.grid(2, 7, (i, j) => C(u, j / 6, i * T), { dir: [u ? 1 : -1, 0, 0] });
    for (const v of [0, 1]) { const a = C(0, v, T / 2), c = C(1, v, T / 2); b.pipe([add(a, [-.010, 0, 0]), mix3(a, c, .5), add(c, [.006, 0, 0])], .027, 16, true); b.set(H.titan, 'titan'); for (const u of [.2, .8]) b.block(add(mix3(a, c, u), [0, v ? .028 : -.028, 0]), [.012, 0, 0], [0, .003, 0], [0, 0, .018], .0015); b.set(H.alu, 'steel'); }
    // hoses with their clamps, to the engine
    const hose = (p: V3[], r: number, c: '#1a1b1e' | '#23262c' | '#3b3f46') => { const s = smooth(p, 4); b.set(H.rubber, c); b.pipe(s, r, 12); b.set(H.steel, 'steel'); for (const k of [1, s.length - 3]) { const d = norm([s[k + 1][0] - s[k][0], s[k + 1][1] - s[k][1], s[k + 1][2] - s[k][2]]); b.lathe(s[k], d, [[0, r], [0, r + .0022], [.010, r + .0022], [.010, r]], 14); } };
    hose([[.40, .572, .080], [.37, .600, -.03], [.345, .545, -.14], [.315, .49, -.26], [.285, .47, -.37]], .021, '#1a1b1e'); hose([[.42, .305, .26], [.42, .245, .16], [.41, .195, .02], [.37, .165, -.14], [.30, .17, -.30]], .019, '#1a1b1e');
    if (!L) { // on the right: cooler for the oil behind the one for the water, and the box that runs the electric side
      b.set(H.core, 'steel'); const D = (u: number, v: number, d = 0): V3 => [.39 + .235 * u, .235 + .205 * v, -.34 - .10 * v - d]; b.grid(5, 5, (i, j) => D(i / 4, j / 4), { dir: [0, .3, 1] }); b.grid(3, 3, (i, j) => D(i / 2, j / 2, .045), { dir: [0, -.3, -1] }); b.set(H.alu, 'steel'); for (const v of [0, 1]) b.pipe([D(-.03, v, .022), D(1.03, v, .022)], .026, 14, true); hose([[.44, .42, -.47], [.40, .44, -.56], [.34, .40, -.66], [.27, .36, -.74]], .015, '#23262c');
      b.set(H.satin, '#16181c'); b.block([.540, .240, -.68], [.095, 0, 0], [0, .065, 0], [0, 0, .135], .010); b.set(H.alu, 'steel'); for (let i = 0; i < 9; i++) b.block([.540, .309, -.79 + i * .0275], [.080, 0, 0], [0, .0050, 0], [0, 0, .0045], .001); b.sticker([.636, .240, -.68], [1, 0, 0], [0, 1, 0], .16, .027, ST.hv); b.set(H.gloss, '#ff7a18'); for (const y of [.205, .25]) b.pipe(smooth([[.46, y, -.66], [.42, y + .02, -.66], [.37, y + .07, -.62], [.32, y + .09, -.58]], 5), .0095, 10);
    }
  });
}

const C = new THREE.Color();
/** takes over a shape of the workshop: same triangles, surfaces of this model */
function adopt(b: Hero, g: THREE.BufferGeometry, m: THREE.Matrix4, skip?: (p: V3) => boolean) {
  const at = (k: string) => g.attributes[k] as THREE.InterleavedBufferAttribute, P = at('position'), K = at('aC'), Q = at('aM'), U = at('aT'), v = new THREE.Vector3(), hv = ST.hv;
  for (let i = 0; i < P.count; i += 3) {
    const p = [0, 1, 2].map((k): V3 => { v.set(P.getX(i + k), P.getY(i + k), P.getZ(i + k)).applyMatrix4(m); return [v.x, v.y, v.z]; }); if (skip?.(mul(add(add(p[0], p[1]), p[2]), 1 / 3))) continue;
    const kind = Math.round(Q.getZ(i)), rough = Q.getX(i), metal = Q.getY(i); C.setRGB(Math.min(1, K.getX(i)), Math.min(1, K.getY(i)), Math.min(1, K.getZ(i))); const c = C.getHexString();
    b.set(kind === S.glow ? H.lens : kind === S.print ? H.sticker : { rough, metal, kind: Kind.Plain }, kind === S.team ? 'primary' : kind === S.accent ? 'accent' : `#${c}`); if (kind === S.print) b.ink = null; b.weather = .35;
    const r = kind === S.print ? [0, 1, 2].map((k) => [U.getX(i + k), U.getY(i + k)]) : null, y0 = r ? Math.floor(Math.min(...r.map((q) => q[1])) * 4 + .01) / 4 : 0; b.fan(p, { group: 'adopt' + kind + c, crease: 38, uv: r ? (k) => [hv[0] + (hv[2] - hv[0]) * r[k][0], hv[1] + (hv[3] - hv[1]) * (r[k][1] - y0) * 4] : undefined });
  }
  b.weather = 1; void sw; void curve; void range; void flat;
}
/** the pack sits beside the engine in the left sidepod, above the undercut, where one finds it when that is off: on a tray with its legs on the floor */
export function battery(b: Hero, n: number) {
  const long = [.56, .46, .86, .62, .74][n] ?? .6, k = Math.min(.70, .54 / long), x = .505, y = .222, z = -.335, L = long * k / 2;
  adopt(b, batteryGeometry(n), new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(.64, .66, k)));
  b.set(H.carbon, 'carbon'); b.block([x, y - .003, z], [.125, 0, 0], [0, .004, 0], [0, 0, L + .012], .002); b.set(H.titan, 'titan');
  for (const s of [-1, 1]) for (const u of [-.095, .01]) { const t = z + s * (L - .07); b.pipe([[x + u, y - .006, t], [x + u - .03, .060, t]], .007, 10); b.nut([x + u - .03, .052, t], [0, 1, 0], .011, .010); }
}
export function engine(b: Hero, n: number) { adopt(b, unitGeometry(n), new THREE.Matrix4(), (p) => p[1] < .075 && Math.abs(p[2] + 1) < .9); }
