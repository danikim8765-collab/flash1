/**
 * How much light reaches every place of the close-up car. The parts on it change, and there will be many more of them, so nothing is
 * baked: the car is filled into a grid of 2 cm cells (one half, it is the same on both sides) and every vertex looks out through a few
 * cones. Takes some tens of milliseconds, does not need the graphics card.
 */
import type { MeshData } from '../mesh';

const C = .02, NX = 54, NY = 60, NZ = 284, X0 = 0, Y0 = -.10, Z0 = -2.52, LEVELS = 4;
export class Shade {
  private g: Float32Array[] = []; private n: [number, number, number][] = [];
  constructor() { for (let l = 0, x = NX, y = NY, z = NZ; l < LEVELS; l++, x = Math.ceil(x / 2), y = Math.ceil(y / 2), z = Math.ceil(z / 2)) { this.n.push([x, y, z]); this.g.push(new Float32Array(x * y * z)); } }
  clear() { this.g[0].fill(0); }
  /** these surfaces are in the way */
  add(d: MeshData, m?: (p: [number, number, number]) => void) {
    const P = d.position, I = d.index, g = this.g[0], v: [number, number, number] = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], get = (i: number, o: number[]) => { v[0] = P[i * 3]; v[1] = P[i * 3 + 1]; v[2] = P[i * 3 + 2]; m?.(v); o[0] = v[0]; o[1] = v[1]; o[2] = v[2]; };
    for (let t = 0; t < I.length; t += 3) {
      get(I[t], a); get(I[t + 1], b); get(I[t + 2], c); if (a[0] < -.01 && b[0] < -.01 && c[0] < -.01) continue;
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], e = Math.max(Math.hypot(ux, uy, uz), Math.hypot(wx, wy, wz), Math.hypot(ux - wx, uy - wy, uz - wz)), n = Math.max(1, Math.ceil(e / (C * .8)));
      for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) { const s = (i + .01) / (n + .03), r = (j + .01) / (n + .03); this.put(g, a[0] + ux * s + wx * r, a[1] + uy * s + wy * r, a[2] + uz * s + wz * r); }
    }
  }
  private put(g: Float32Array, x: number, y: number, z: number) { const i = (Math.abs(x) - X0) / C | 0, j = (y - Y0) / C | 0, k = (z - Z0) / C | 0; if (i < NX && j >= 0 && j < NY && k >= 0 && k < NZ) g[(k * NY + j) * NX + i] = 1; }
  /** a wheel: axle at x, y, z, half width, radius; solid but for the rim */
  wheel(x: number, y: number, z: number, hw: number, r: number) { const g = this.g[0]; for (let k = -r; k <= r; k += C) for (let j = -r; j <= r; j += C) { const d = Math.hypot(j, k); if (d <= r && d > .20) for (let i = -hw + .01; i <= hw; i += C) this.put(g, x + i, y + j, z + k); else if (d <= .2) this.put(g, x + hw * .3, y + j, z + k); } }
  /** ready to be looked at */
  done() {
    const [nx, ny] = this.n[0]; const g = this.g[0]; for (let k = 0; k < NZ; k++) for (let j = 0; j < Math.round(-Y0 / C); j++) for (let i = 0; i < nx; i++) g[(k * ny + j) * nx + i] = .55; // the floor gives some of its light back
    for (let l = 1; l < LEVELS; l++) { const a = this.g[l - 1], [ax, ay, az] = this.n[l - 1], b = this.g[l], [bx, by, bz] = this.n[l]; for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) { let s = 0; for (let q = 0; q < 8; q++) { const u = Math.min(ax - 1, i * 2 + (q & 1)), v = Math.min(ay - 1, j * 2 + ((q >> 1) & 1)), w = Math.min(az - 1, k * 2 + (q >> 2)); s += a[(w * ay + v) * ax + u]; } b[(k * by + j) * bx + i] = Math.min(1, s * (l === 1 ? .22 : .15)); } }
  }
  private look(l: number, x: number, y: number, z: number): number {
    const c = C * (1 << l), g = this.g[l], [nx, ny, nz] = this.n[l]; const u = Math.abs(x) / c - .5, v = (y - Y0) / c - .5, w = (z - Z0) / c - .5; let i = Math.floor(u); const j = Math.floor(v), k = Math.floor(w); if (j < 0 || j > ny - 2 || k < 0 || k > nz - 2 || i > nx - 2) return 0;
    let fx = u - i; const fy = v - j, fz = w - k; let i1 = i + 1; if (i < 0) { i = 0; i1 = 0; fx = 0; } const o = (k * ny + j) * nx, p = o + nx, q = o + ny * nx, r = q + nx;
    return ((g[o + i] * (1 - fx) + g[o + i1] * fx) * (1 - fy) + (g[p + i] * (1 - fx) + g[p + i1] * fx) * fy) * (1 - fz) + ((g[q + i] * (1 - fx) + g[q + i1] * fx) * (1 - fy) + (g[r + i] * (1 - fx) + g[r + i1] * fx) * fy) * fz;
  }
  /** writes the shade of a mesh into its fourth number of `mat`, times what the modeller said (`own`: that, kept from the first time) */
  light(d: MeshData, own: Uint8Array) {
    const P = d.position, N = d.normal, n = P.length / 3, at = [[2.1 * C, 0, 1], [4.6 * C, 1, .9], [9 * C, 2, .7], [17 * C, 3, .42]];
    // left and right, and the two sides of a crease, see the same: look once (4 mm, 1/32 of a normal)
    const seen = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const key = (((((Math.round(Math.abs(P[i * 3]) * 250) * 400 + Math.round((P[i * 3 + 1] + .2) * 250)) * 1600 + Math.round((P[i * 3 + 2] + 3) * 250)) * 33 + ((P[i * 3] < 0 ? -N[i * 4] : N[i * 4]) >> 11) + 16) * 33 + (N[i * 4 + 1] >> 11) + 16) * 2 + +(N[i * 4 + 2] > 0)); const was = seen.get(key); if (was !== undefined) { d.mat[i * 4 + 3] = Math.round(own[i] * was); continue; }
      const nx = N[i * 4] / 32767, ny = N[i * 4 + 1] / 32767, nz = N[i * 4 + 2] / 32767, hx = Math.abs(ny) < .9 ? 0 : 1, hy = 1 - hx; let tx = hy * nz, ty = -hx * nz, tz = hx * ny - hy * nx; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L; const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2]; let open = 0;
      for (let q = 0; q < 6; q++) {
        const a = q ? (q - 1) * 1.2566 + .3 : 0, k = q ? .80 : 0, m = q ? .60 : 1, ca = Math.cos(a) * k, sa = Math.sin(a) * k, dx = nx * m + tx * ca + bx * sa, dy = ny * m + ty * ca + by * sa, dz = nz * m + tz * ca + bz * sa; let t = 1;
        for (const [r, l, w] of at) { t *= 1 - w * Math.min(1, this.look(l, px + dx * r, py + dy * r, pz + dz * r)); if (t < .04) break; } open += t * (q ? .155 : .225);
      }
      const light = Math.max(.05, Math.min(1, Math.pow(open * 1.05, 1.1))); seen.set(key, light); d.mat[i * 4 + 3] = Math.round(own[i] * light);
    }
  }
}
