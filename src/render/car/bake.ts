/**
 * Offline ambient-occlusion bake for the car meshes (not part of the game bundle).
 * Re-run after changing geometry:  npx tsx src/render/car/bake.ts > /tmp/ao.ts && mv /tmp/ao.ts src/render/car/ao-data.ts
 */
import { buildBody } from './body';
import { MORPH, type MeshData } from './mesh';
import { WHEEL_HW, buildWheel } from './wheel';

type P3 = [number, number, number];
interface Node { b: number[]; l?: Node; r?: Node; t?: number[] }

/** triangle list, 9 floats each */
function soup(parts: { d: MeshData; m?: (p: P3) => P3 }[]): Float32Array {
  const o: number[] = [];
  for (const { d, m } of parts) for (let i = 0; i < d.index.length; i++) { const v = d.index[i] * 3; let p: P3 = [d.position[v], d.position[v + 1], d.position[v + 2]]; if (m) p = m(p); o.push(p[0], p[1], p[2]); }
  return new Float32Array(o);
}
function build(T: Float32Array): Node {
  const c = (t: number, a: number) => T[t * 9 + a] + T[t * 9 + 3 + a] + T[t * 9 + 6 + a];
  const rec = (ids: number[]): Node => {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const t of ids) for (let k = 0; k < 9; k++) { const a = k % 3, v = T[t * 9 + k]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; }
    if (ids.length <= 6) return { b, t: ids };
    const ax = [0, 1, 2].sort((p, q) => b[q + 3] - b[q] - (b[p + 3] - b[p]))[0]; ids.sort((p, q) => c(p, ax) - c(q, ax)); const m = ids.length >> 1;
    return { b, l: rec(ids.slice(0, m)), r: rec(ids.slice(m)) };
  };
  return rec(Array.from({ length: T.length / 9 }, (_, i) => i));
}
/** nearest hit distance, or max */
function trace(N: Node, T: Float32Array, o: P3, d: P3, max: number): number {
  let best = max; const st: Node[] = [N];
  while (st.length) {
    const n = st.pop()!; let t0 = 0, t1 = best;
    for (let a = 0; a < 3; a++) { const i = 1 / d[a]; let p = (n.b[a] - o[a]) * i, q = (n.b[a + 3] - o[a]) * i; if (p > q) { const s = p; p = q; q = s; } if (p > t0) t0 = p; if (q < t1) t1 = q; }
    if (t0 > t1) continue;
    if (!n.t) { st.push(n.l!, n.r!); continue; }
    for (const t of n.t) {
      const k = t * 9, ax = T[k], ay = T[k + 1], az = T[k + 2], e1x = T[k + 3] - ax, e1y = T[k + 4] - ay, e1z = T[k + 5] - az, e2x = T[k + 6] - ax, e2y = T[k + 7] - ay, e2z = T[k + 8] - az;
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
      const iv = 1 / det, tx = o[0] - ax, ty = o[1] - ay, tz = o[2] - az, u = (tx * px + ty * py + tz * pz) * iv; if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * iv; if (v < 0 || u + v > 1) continue;
      const h = (e2x * qx + e2y * qy + e2z * qz) * iv; if (h > 1e-5 && h < best) best = h;
    }
  }
  return best;
}
export function bakeAO(d: MeshData, T: Float32Array, rays: number, reach: number, ground: number | null, only?: (i: number) => boolean): Uint8Array {
  const N = build(T), n = d.position.length / 3, out = new Uint8Array(n), dirs: P3[] = [], nz1 = (k: number) => (Math.abs(k) < 1e-6 ? 1e-6 : k);
  for (let i = 0; i < rays; i++) { const u = (i + .5) / rays, a = i * 2.399963, r = Math.sqrt(u); dirs.push([Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]); }
  for (let i = 0; i < n; i++) {
    if (only && !only(i)) continue;
    const nx = d.normal[i * 4] / 32767, ny = d.normal[i * 4 + 1] / 32767, nz = d.normal[i * 4 + 2] / 32767, h: P3 = Math.abs(ny) < .9 ? [0, 1, 0] : [1, 0, 0];
    let tx = h[1] * nz - h[2] * ny, ty = h[2] * nx - h[0] * nz, tz = h[0] * ny - h[1] * nx; const L = Math.hypot(tx, ty, tz) || 1; tx /= L; ty /= L; tz /= L;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, o: P3 = [d.position[i * 3] + nx * .003, d.position[i * 3 + 1] + ny * .003, d.position[i * 3 + 2] + nz * .003]; let occ = 0;
    for (const q of dirs) {
      const v: P3 = [nz1(tx * q[0] + bx * q[1] + nx * q[2]), nz1(ty * q[0] + by * q[1] + ny * q[2]), nz1(tz * q[0] + bz * q[1] + nz * q[2])], t = trace(N, T, o, v, reach);
      let w = t < reach ? 1 - (t / reach) ** 1.5 : 0;
      if (ground !== null && v[1] < 0) { const g = (o[1] - ground) / -v[1]; if (g < reach && g < t) w = .55 * (1 - g / reach); }
      occ += w;
    }
    out[i] = Math.round(255 * Math.max(.06, Math.pow(Math.max(0, 1 - occ / rays), 1.15)));
  }
  return out;
}

declare const process: { argv: string[]; stdout: { write(s: string): void } } | undefined;
if (typeof process !== 'undefined' && process.argv[1]?.includes('bake')) {
  const wheel = buildWheel(1), at = (w: number) => (p: P3): P3 => { const f = w < 2, s = w % 2 ? -1 : 1, k = (f ? .30 : .38) / (WHEEL_HW * 2); return [(s * (f ? 1.62 : 1.56)) / 2 + p[0] * k * s, p[1] + .356, (f ? 1.95 : -1.55) + p[2] * s]; };
  const wheels = [0, 1, 2, 3].map((w) => ({ d: wheel, m: at(w) })), lines: string[] = [], b64 = (u: Uint8Array) => btoa(Array.from(u, (c) => String.fromCharCode(c)).join(''));
  /** the car with number `v` of every part on it */
  const fit = (d: MeshData, v: number): MeshData => {
    const q = { ...d, position: d.position.slice(), normal: d.normal.slice() }; if (v) for (let i = 0; i < d.part.length / 4; i++) { const k = place(d, i), m = k < 0 ? undefined : d.morph!.find((e) => e.slot === d.part[i * 4 + 1]); if (m && v <= m.n) { const o = (k * m.n + v - 1) * MORPH; q.position.set(m.data.subarray(o, o + 3), i * 3); for (let c = 0; c < 3; c++) q.normal[i * 4 + c] = m.data[o + 4 + c] * 32767; } } return q;
  }, place = (d: MeshData, i: number) => d.part[i * 4 + 2] + 256 * d.part[i * 4 + 3] - 1;
  for (const l of [0, 1, 2] as const) {
    const d = buildBody(l), mid = buildBody(1), ao = (v: number, only?: (i: number) => boolean) => bakeAO(fit(d, v), soup([{ d: fit(l === 2 ? mid : d, v) }, ...wheels]), l ? 96 : 72, .55, 0, only);
    lines.push(`  body${l}: '${b64(ao(0))}',`);
    const most = Math.max(...d.morph!.map((m) => m.n)), all = d.morph!.map((m) => new Uint8Array(m.data.length / MORPH)), of = (i: number) => d.morph!.findIndex((m) => m.slot === d.part[i * 4 + 1]);
    for (let v = 1; v <= most; v++) { const a = ao(v, (i) => place(d, i) >= 0 && v <= d.morph![of(i)].n); for (let i = 0; i < a.length; i++) { const p = place(d, i), m = p < 0 ? -1 : of(i); if (m >= 0 && v <= d.morph![m].n) all[m][p * d.morph![m].n + v - 1] = a[i]; } }
    lines.push(`  body${l}k: '${b64(Uint8Array.from(all.flatMap((a) => [...a])))}',`);
  }
  for (const l of [0, 1] as const) { const d = buildWheel(l); lines.push(`  wheel${l}: '${b64(bakeAO(d, soup([{ d }]), 64, .12, null))}',`); }
  process.stdout.write(`/* generated by bake.ts */\nexport const AO: Record<string, string> = {\n${lines.join('\n')}\n};\n`);
}
