/** Road ribbon geometry: asphalt, kerbs, run-off and verge up to and beyond the barrier, cut into chunks along the lap. */
import * as THREE from 'three';
import { clamp, clamp01, lerp, loopDelta, mod, smoothstep } from '../../core/math';
import { BERM, blankSample, Surface, type Track } from '../../track/track';

export const KERB_H = 0.05;

/** Per-sample helpers derived once from the track. */
export interface RibbonData {
  /** how far the flat verge may continue past the barrier before it would run into another part of the lap, per side [L, R] */
  ext: [Float32Array, Float32Array];
  /** 0..1 how hard cars brake / accelerate at each sample, for rubber and skid marks */
  brake: Float32Array; drive: Float32Array;
  /** kerb width per side, widened and smoothed along the lap: painted lines ease around a kerb instead of jumping to its edge [L, R] */
  skirt: [Float32Array, Float32Array];
}

export function prepareRibbon(track: Track): RibbonData {
  const { n, ds, length: L } = track;
  const ext: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  // coarse free-space test against the centre line of other sections
  const step = 3, pts: number[] = [];
  for (let i = 0; i < n; i += step) pts.push(i);
  for (let side = 0; side < 2; side++) {
    const wall = side === 0 ? track.wallL : track.wallR, sg = side === 0 ? 1 : -1, out = ext[side];
    for (let i = 0; i < n; i += 2) {
      let e = 24;
      const k = track.kappa[i] * sg;
      if (k > 1e-4) e = Math.min(e, 0.93 / k - wall[i]);
      const cx = track.x[i], cz = track.z[i], nx = track.lx[i] * sg, nz = track.lz[i] * sg;
      const reach = wall[i] + 24;
      for (const j of pts) {
        if (Math.abs(loopDelta(j * ds, i * ds, L)) < 60 || track.apart(i, j)) continue;
        const rx = track.x[j] - cx, rz = track.z[j] - cz, lat = rx * nx + rz * nz;
        if (lat <= 0 || lat > reach * 2) continue;
        if (Math.abs(rx * track.tx[i] + rz * track.tz[i]) > 16) continue;
        e = Math.min(e, lat / 2 - wall[i] - 0.15);
      }
      // the verge stops at the quay, and on a bridge right behind the barrier
      if (track.def.water && track.waterAt(cx + nx * wall[i], cz + nz * wall[i]) < 60) for (let q = 0; q < e; q += 1.5) if (track.waterAt(cx + nx * (wall[i] + q), cz + nz * (wall[i] + q)) < track.def.water.half + 9) { e = q; break; }
      // … and short of a pit entry that runs outside the lap on its own strip
      if (track.cut && sg === track.pit.side && i * ds > track.cut.s0 - 60 && i * ds < track.cut.s1 + 60) { const c = track.cut; for (let q = 0; q < e; q++) { const px = cx + nx * (wall[i] + q), pz = cz + nz * (wall[i] + q); let near = 1e9; for (let k = 0; k < c.n; k++) near = Math.min(near, Math.hypot(c.x[k] - px, c.z[k] - pz)); if (near < 6) { e = q; break; } } }
      // where the lap runs over itself the land comes right up to the barrier; on the bridge there is none
      if (track.deck) e = track.onDeck(i) ? 0.4 : Math.min(e, lerp(24, 2.6, track.snug(i)));
      out[i] = track.inner === sg ? 0 : Math.max(0.4, e); out[(i + 1) % n] = out[i];
    }
    // keep neighbours close so the edge does not zigzag (minimum wins)
    for (let pass = 0; pass < 2; pass++) {
      for (let q = 0; q < 2 * n; q++) { const i = q % n, j = (i + 1) % n; out[j] = Math.min(out[j], out[i] + 1.2); }
      for (let q = 2 * n; q > 0; q--) { const i = q % n, j = (i + n - 1) % n; out[j] = Math.min(out[j], out[i] + 1.2); }
    }
  }
  const brake = new Float32Array(n), drive = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = track.vRef[i], w = track.vRef[(i + 3) % n], a = (w * w - v * v) / (2 * 3 * ds);
    brake[i] = clamp01((-a - 6) / 28); drive[i] = clamp01((a - 4) / 9) * clamp01((70 - v) / 35);
  }
  for (const a of [brake, drive]) { const src = a.slice(); for (let i = 0; i < n; i++) { let s = 0; for (let k = -6; k <= 6; k++) s += src[mod(i + k, n)]; a[i] = s / 13; } }
  const reach = Math.max(1, Math.round(16 / ds));
  const skirt = [track.kerbL, track.kerbR].map((k) => {
    // the maximum over ±reach, then two averages that together stay inside it: never narrower than the kerb itself
    const wide = new Float32Array(n), out = new Float32Array(n), h = reach >> 1;
    for (let i = 0; i < n; i++) { let m = 0; for (let q = -reach; q <= reach; q++) m = Math.max(m, k[mod(i + q, n)]); wide[i] = m; }
    for (let i = 0; i < n; i++) { let s = 0; for (let q = -h; q <= h; q++) s += wide[mod(i + q, n)]; out[i] = s / (2 * h + 1); }
    for (let i = 0; i < n; i++) { let s = 0; for (let q = -h; q <= h; q++) s += out[mod(i + q, n)]; wide[i] = s / (2 * h + 1); }
    return wide;
  }) as [Float32Array, Float32Array];
  return { ext, brake, drive, skirt };
}

/** Everything the ground shader wants to know at a vertex. */
export class RibbonBuffers {
  pos: number[] = []; nor: number[] = []; sd: number[] = []; surf: number[] = []; misc: number[] = []; ref: number[] = []; idx: number[] = [];
  uv: number[] = []; col: number[] = [];
  /** measured circuits: half width of the road, tarmac beyond the white line, how much of that is painted */
  wide: number[] = [];
  /** … and where the gravel begins behind a strip of lawn */
  strip: number[] = [];
  get count(): number { return this.pos.length / 3; }
  toGeometry(decal: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.count;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    const nn = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) { nn[i * 4] = Math.round(this.nor[i * 3] * 127); nn[i * 4 + 1] = Math.round(this.nor[i * 3 + 1] * 127); nn[i * 4 + 2] = Math.round(this.nor[i * 3 + 2] * 127); }
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 4, true));
    g.setAttribute('aSD', new THREE.Float32BufferAttribute(this.sd, 4));
    g.setAttribute('aRef', new THREE.Float32BufferAttribute(this.ref, 4));
    const u8 = (a: number[]) => { const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) o[i] = clamp(Math.round(a[i] * 255), 0, 255); return o; };
    g.setAttribute('aSurf', new THREE.BufferAttribute(u8(this.surf), 4, true));
    g.setAttribute('aMisc', new THREE.BufferAttribute(u8(this.misc), 4, true));
    if (this.wide.length) g.setAttribute('aWide', new THREE.Float32BufferAttribute(this.wide, 4));
    if (this.strip.length) g.setAttribute('aStrip', new THREE.Float32BufferAttribute(this.strip, 1));
    if (decal) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('aCol', new THREE.BufferAttribute(u8(this.col), 4, true));
    }
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Shared per-vertex attributes at track sample i, lateral d. */
export function pushAttribs(b: RibbonBuffers, track: Track, data: RibbonData, i: number, s: number, d: number, natural: number): void {
  const left = d > 0, k = left ? track.kerbL[i] : track.kerbR[i], run = (left ? track.runL[i] : track.runR[i]) as Surface;
  const sv = track.survey, pd = sv ? track.pitD[i] : 0, ad = Math.abs(d);
  const pit = sv ? pd > 0 && d * track.pit.side > 0 && ad < Math.max(pd + (track.isle(i) ? 9 : 4.2), track.pitW[i] ? track.pitW[i] + 14 : 0) : track.inPitRange(s, track.pit.s0 - 20, track.pit.s3 + 20) && d * track.pit.side > 0;
  if (sv) b.wide.push(track.hw[i], left ? track.apronL[i] : track.apronR[i], left ? track.paintL[i] : track.paintR[i], left ? track.laneL[i] : track.laneR[i]);
  b.sd.push(s, d, track.line[i], k);
  // grass · gravel · painted band · pit apron (plain asphalt)
  const open = track.inner !== 0 && d * track.inner > 0, bank = open && track.knoll(i) && Math.abs(d) < track.hw[i] + BERM * 0.79 && Math.abs(d) > track.hw[i] + 0.2;
  b.surf.push(run === Surface.Grass || bank ? 1 : 0, run === Surface.Gravel ? 1 : 0, run === Surface.Runoff && !pit ? 1 : 0, pit && track.isle(i) ? 0.5 : pit || (open && !bank) ? 1 : 0);
  b.misc.push(data.brake[i], data.drive[i], natural, data.skirt[left ? 0 : 1][i] / 3);
  // direction of the lap, interpolated between samples: reflections must turn smoothly through a bend
  // (its length carries the curvature: 1 + 8 κ, left bends longer)
  const j = (i + 1) % track.n, f = clamp01(s / track.ds - i), kl = 1 + 8 * clamp(lerp(track.kappa[i], track.kappa[j], f), -0.06, 0.06);
  b.ref.push(sv ? (pd || lane(track, i)) * track.pit.side : pit && track.inPitRange(s) ? track.pitPathD(s) * track.pit.side : 0, open ? 1e3 : left ? track.wallL[i] : track.wallR[i], lerp(track.tx[i], track.tx[j], f) * kl, lerp(track.tz[i], track.tz[j], f) * kl);
}

/** the verge `r` metres behind the barrier, on its way from the level of the road to the landscape */
function bankAt(track: Track, r: number, flat: number, g: number, last: boolean, ext: number): number {
  const y = lerp(flat, track.survey ? g : Math.max(g, flat - 12), smoothstep(3, 21, r)); return last ? Math.min(y, g) - (ext < 20 ? lerp(0.05, 0.4, clamp01(ext / 20)) : 0.4) : y;
}
const spot = blankSample();
/** how high the verge behind the barrier is drawn at a place, between the rows buildRibbon gives it; far below where there is none */
export function vergeHeight(track: Track, data: RibbonData, x: number, z: number): number {
  const p = track.project(x, z, -1, spot), sg = p.d > 0 ? 1 : -1, d = Math.abs(p.d), f = clamp01(p.s / track.ds - p.i), i = p.i; if (track.inner === sg) return -1e9;
  // the mesh runs straight from one sample of the lap to the next: so does this
  const a = vergeAt(track, data, i, sg, d), b = f > 0.01 ? vergeAt(track, data, (i + 1) % track.n, sg, d) : a; return a < -1e8 || b < -1e8 ? Math.max(a, b) : lerp(a, b, f);
}
/** ... straight out from one sample of the lap, `ad` metres from its middle */
function vergeAt(track: Track, data: RibbonData, i: number, sg: 1 | -1, ad: number): number {
  const wall = sg > 0 ? track.wallL[i] : track.wallR[i], r = ad - wall, ext = data.ext[sg > 0 ? 0 : 1][i]; if (r > Math.min(21, ext) + 0.05 || track.onDeck(i)) return -1e9;
  const at = (q: number, k: number) => { const d = sg * (wall + q), flat = track.inner || track.survey ? track.topAt(i, d) : track.y[i] + track.bankOffset(track.bank[i], d); return k < 2 ? flat : bankAt(track, q, flat, track.groundHeight(track.x[i] + track.lx[i] * d, track.z[i] + track.lz[i] * d), k === 3, ext); };
  const e = [0, Math.min(3.6, ext * 0.45), Math.min(10, ext * 0.72), Math.min(21, ext)], k = r < e[1] ? 0 : r < e[2] ? 1 : 2; return lerp(at(e[k], k), at(e[k + 1], k + 1), clamp01((r - e[k]) / Math.max(0.01, e[k + 1] - e[k])));
}

export interface RoadChunk { geometry: THREE.BufferGeometry; s0: number; s1: number }

export function buildRibbon(track: Track, data: RibbonData, chunkLen: number, straightStep: number): RoadChunk[] {
  const { n, ds, length: L } = track, chunks: RoadChunk[] = [];
  const count = Math.max(8, Math.round(L / chunkLen)), kink = track.def.halfWidth + 4;
  const D: number[] = [], H: number[] = [], M: number[] = [], sv = track.survey, strip = track.survey?.strip ? true : false;
  for (let c = 0; c < count; c++) {
    const i0 = Math.round((c * n) / count), i1 = Math.round(((c + 1) * n) / count);
    // rows: every 2 m where it bends or has a kerb, coarser on plain straights
    const rows: number[] = [];
    let kerbL = false, kerbR = false;
    for (let i = i0; i <= i1; i++) { const j = i % n; if (track.kerbL[j] > 0.05) kerbL = true; if (track.kerbR[j] > 0.05) kerbR = true; }
    for (let i = i0; i < i1;) {
      rows.push(i);
      const j = i % n, bend = Math.max(Math.abs(track.kappa[j]), Math.abs(track.kappa[(j + 2) % n]));
      const wmax = Math.max(track.wallL[j], track.wallR[j]);
      const plain = !(track.deck && (track.snug(j) > 0.9)) && bend * wmax < 0.05 && bend < 1 / 260 && Math.abs(track.wallL[j] - track.wallL[(j + 2) % n]) + Math.abs(track.wallR[j] - track.wallR[(j + 2) % n]) < 0.6;
      i += Math.min(i1 - i, plain ? straightStep : bend < 1 / 90 ? Math.min(2, straightStep) : 1);
    }
    rows.push(i1);
    const b = new RibbonBuffers();
    let cols = 0;
    for (const r of rows) {
      const i = r % n, s = r * ds; // s keeps running past L in the last row of the lap
      D.length = H.length = M.length = 0;
      const y0 = track.y[i], bank = track.bank[i];
      const side = (left: boolean) => {
        const sg = left ? 1 : -1, hw = track.hw[i], k = left ? track.kerbL[i] : track.kerbR[i], wall = left ? track.wallL[i] : track.wallR[i], ext = data.ext[left ? 0 : 1][i];
        const put = (ad: number, h: number, nat: number) => { D.push(sg * ad); H.push(h); M.push(nat); };
        put(hw, 0, 0);
        if (left ? kerbL : kerbR) {
          const f = Math.min(1, k / 0.5);
          put(hw + k * 0.14, KERB_H * 0.55 * f, 0);
          put(hw + k * 0.6, KERB_H * f, 0);
          put(hw + k * 0.97, KERB_H * 0.8 * f, 0);
          put(hw + k * 1.0 + 0.03, 0, 0);
        }
        const e1 = Math.min(3.6, ext * 0.45), e2 = Math.min(10, ext * 0.72), e3 = Math.min(21, ext);
        const inner = hw + k + 0.04;
        if (sv) for (let q = 0; q < sv.offs.length && sv.offs[q] < 30; q++) put(Math.max(inner, Math.min(hw + sv.offs[q], wall)), 0, 0);
        else put(Math.max(inner, Math.min(kink, wall)), 0, 0);
        put(Math.max(inner, wall), 0, 0);
        // the yard is one sheet, but the bank of a hill needs its own rows
        if (track.inner === sg) { if (track.relief) { D.pop(); H.pop(); M.pop(); for (const f of [0.28, 0.52, 0.78, 0.8, 1]) put(hw + BERM * f, 0, 0); put(wall, 0, 0); } else for (let q = 0; q < 3; q++) put(wall, 0, 0); return; }
        put(wall + e1, 0, 0.5);
        put(wall + e2, NaN, 1);
        put(wall + e3, NaN, 1);
      };
      side(false); D.reverse(); H.reverse(); M.reverse();
      side(true);
      cols = D.length;
      for (let q = 0; q < cols; q++) {
        const d = D[q], x = track.x[i] + track.lx[i] * d, z = track.z[i] + track.lz[i] * d;
        const flat = track.inner || sv ? track.topAt(i, d) : y0 + track.bankOffset(bank, d);
        let y: number;
        if (isNaN(H[q]) && track.onDeck(i)) y = flat - (q === 0 || q === cols - 1 ? 0.12 : 0);
        else if (isNaN(H[q])) {
          // the last row dives under the terrain skin
          const left = d > 0; y = bankAt(track, Math.abs(d) - (left ? track.wallL[i] : track.wallR[i]), flat, track.groundHeight(x, z), q === 0 || q === cols - 1, data.ext[left ? 0 : 1][i]);
        } else y = flat + H[q];
        b.pos.push(x, y, z);
        pushAttribs(b, track, data, i, s, d, track.onDeck(i) ? 0 : M[q]);
        if (strip) b.strip.push(d > 0 ? track.stripL[i] : track.stripR[i]);
      }
    }
    // normals from the finished grid
    const R = rows.length, P = b.pos;
    for (let r = 0; r < R; r++) for (let q = 0; q < cols; q++) {
      const a = (Math.max(0, r - 1) * cols + q) * 3, e = (Math.min(R - 1, r + 1) * cols + q) * 3;
      // lateral difference: skip coincident neighbours (collapsed kerb columns)
      let l = q, m = q;
      while (l > 0 && dist2(P, r * cols + q, r * cols + l) < 0.0025) l--;
      while (m < cols - 1 && dist2(P, r * cols + q, r * cols + m) < 0.0025) m++;
      const lo = (r * cols + l) * 3, hi = (r * cols + m) * 3;
      const tx = P[e] - P[a], ty = P[e + 1] - P[a + 1], tz = P[e + 2] - P[a + 2];
      const ux = P[hi] - P[lo], uy = P[hi + 1] - P[lo + 1], uz = P[hi + 2] - P[lo + 2];
      let nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux;
      const len = Math.hypot(nx, ny, nz) || 1, sg = ny < 0 ? -1 : 1;
      nx *= sg / len; ny *= sg / len; nz *= sg / len;
      b.nor.push(nx, ny, nz);
    }
    // columns run from right (negative d) to left, rows forward: (a, a+1, b) is counter-clockwise from above when left = +X, fwd = +Z
    for (let r = 0; r + 1 < R; r++) for (let q = 0; q + 1 < cols; q++) {
      const a = r * cols + q, c1 = a + 1, d1 = a + cols, e = d1 + 1;
      const w0 = dist2(P, a, c1), w1 = dist2(P, d1, e);
      if (w0 < 1e-6 && w1 < 1e-6) continue; // collapsed kerb strip
      if ((r + q) & 1) b.idx.push(a, d1, c1, c1, d1, e); else b.idx.push(a, d1, e, a, e, c1);
    }
    chunks.push({ geometry: b.toGeometry(false), s0: i0 * ds, s1: i1 * ds });
  }
  return chunks;
}
/** where a pit lane that ends beside the lap (track.cut) was last, for the rows just past its end: the shader's lane must stop there, not swing across the grass */
const lane = (t: Track, i: number) => { if (t.cut) for (let q = 1; q < 6; q++) { const v = t.pitD[(i + t.n - q) % t.n] || t.pitD[(i + q) % t.n]; if (v) return v; } return 0; };
/** the pit entry that leaves the lap altogether (track.cut), as a ribbon of its own in the same tarmac */
export function buildCut(track: Track): THREE.BufferGeometry | null {
  const c = track.cut; if (!c) return null; const b = new RibbonBuffers(), V = [-4.4, -2.2, 0, 2.2, 4.4], D = 25, cols = V.length;
  for (let k = 0; k < c.n; k++) for (const v of V) {
    b.pos.push(c.x[k] + c.tz[k] * v, c.y[k] + 0.02, c.z[k] - c.tx[k] * v); b.nor.push(0, 1, 0);
    b.sd.push(lerp(c.s0, c.s1, k / (c.n - 1)), track.pit.side * D + v, 0, 0); b.surf.push(0, 0, 0, 1); b.misc.push(0, 0, 0, 0); b.ref.push(track.pit.side * D, D + 10, c.tx[k], c.tz[k]); b.wide.push(track.def.halfWidth, D + 20, 0, 99);
  }
  for (let r = 0; r + 1 < c.n; r++) for (let q = 0; q + 1 < cols; q++) { const a = r * cols + q, d1 = a + cols; b.idx.push(a, d1, d1 + 1, a, d1 + 1, a + 1); }
  return b.toGeometry(false);
}
function dist2(P: number[], a: number, b: number): number {
  a *= 3; b *= 3;
  return (P[a] - P[b]) ** 2 + (P[a + 1] - P[b + 1]) ** 2 + (P[a + 2] - P[b + 2]) ** 2;
}
