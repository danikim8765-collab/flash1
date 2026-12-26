/** Analysis helpers for the audio checks: FFT, spectrogram PNGs, level and pitch measurements. Node only. */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
/** Hann-windowed magnitude spectrum (amplitude of a full-scale sine = 1) */
export function spectrum(x: Float32Array, at: number, n: number): Float64Array {
  const re = new Float64Array(n), im = new Float64Array(n), m = new Float64Array(n / 2);
  for (let i = 0; i < n; i++) re[i] = (x[at + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  fft(re, im);
  for (let i = 0; i < n / 2; i++) m[i] = (Math.hypot(re[i], im[i]) * 4) / n;
  return m;
}
export const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));
export function rmsOf(x: Float32Array, a = 0, b = x.length) { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); }
export function stats(x: Float32Array) {
  let pk = 0, dc = 0, bad = 0, over = 0;
  for (const v of x) { if (!Number.isFinite(v)) bad++; const a = Math.abs(v); if (a > pk) pk = a; if (a >= 0.999) over++; dc += v; }
  return { peak: db(pk), rms: db(rmsOf(x)), dc: dc / x.length, bad, over };
}
export function centroid(x: Float32Array, at: number, n: number, rate: number) {
  const m = spectrum(x, at, n); let a = 0, b = 0;
  for (let i = 1; i < m.length; i++) { const p = m[i] * m[i]; a += p * ((i * rate) / n); b += p; }
  return a / b;
}
/** energy fractions: tonal peaks at multiples of f0 against everything between them */
export function harmonics(x: Float32Array, rate: number, f0: number, count: number, n = 16384) {
  const at = Math.max(0, (x.length - n) >> 1), m = spectrum(x, at, n), bin = rate / n, out: number[] = [];
  for (let h = 1; h <= count; h++) {
    const c = Math.round((h * f0) / bin); let p = 0;
    for (let k = c - 3; k <= c + 3; k++) p = Math.max(p, m[k] ?? 0);
    out.push(db(p));
  }
  return out;
}
/** strongest periodicity near an expected frequency, by scanning a comb of harmonics */
export function fitPitch(x: Float32Array, at: number, n: number, rate: number, lo: number, hi: number, harm = 6) {
  const m = spectrum(x, at, n), bin = rate / n; let best = 0, bf = 0;
  for (let f = lo; f <= hi; f += bin * 0.25) {
    let s = 0;
    for (let h = 1; h <= harm; h++) { const p = (f * h) / bin, i = Math.floor(p), t = p - i; s += Math.log(1e-6 + (m[i] ?? 0) * (1 - t) + (m[i + 1] ?? 0) * t); }
    if (s > best || bf === 0) { best = s; bf = f; }
  }
  return bf;
}

// ───────────── PNG
const CRC = new Uint32Array(256);
for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[i] = c >>> 0; }
function chunk(type: string, data: Buffer) {
  const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8);
  let c = 0xffffffff; for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length); return b;
}
export class Canvas {
  readonly px: Uint8Array;
  constructor(readonly w: number, readonly h: number) { this.px = new Uint8Array(w * h * 3).fill(12); }
  set(x: number, y: number, r: number, g: number, b: number) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y * this.w + x) * 3; this.px[i] = r; this.px[i + 1] = g; this.px[i + 2] = b; }
  save(path: string) {
    const raw = Buffer.alloc(this.h * (this.w * 3 + 1));
    for (let y = 0; y < this.h; y++) Buffer.from(this.px.buffer, y * this.w * 3, this.w * 3).copy(raw, y * (this.w * 3 + 1) + 1);
    const hd = Buffer.alloc(13); hd.writeUInt32BE(this.w, 0); hd.writeUInt32BE(this.h, 4); hd[8] = 8; hd[9] = 2;
    writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  }
  /** 3x5 digits for axis labels */
  text(x: number, y: number, s: string) {
    const G: Record<string, number[]> = { '0': [7, 5, 5, 5, 7], '1': [2, 6, 2, 2, 7], '2': [7, 1, 7, 4, 7], '3': [7, 1, 7, 1, 7], '4': [5, 5, 7, 1, 1], '5': [7, 4, 7, 1, 7], '6': [7, 4, 7, 5, 7], '7': [7, 1, 2, 2, 2], '8': [7, 5, 7, 5, 7], '9': [7, 5, 7, 1, 7], k: [4, 5, 6, 5, 5], '.': [0, 0, 0, 0, 2], s: [3, 4, 2, 1, 6], '-': [0, 0, 7, 0, 0] };
    for (const ch of s) { const g = G[ch]; if (g) for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r] & (4 >> c)) for (let a = 0; a < 4; a++) this.set(x + c * 2 + (a & 1), y + r * 2 + (a >> 1), 235, 235, 235); x += 8; }
  }
}
function heat(t: number): [number, number, number] {
  t = Math.min(1, Math.max(0, t));
  const s = [[4, 4, 20], [48, 12, 94], [140, 34, 110], [222, 82, 62], [252, 176, 50], [252, 252, 190]], p = t * 5, i = Math.min(4, Math.floor(p)), f = p - i;
  return [0, 1, 2].map((k) => s[i][k] + (s[i + 1][k] - s[i][k]) * f) as [number, number, number];
}
export interface SpecOpts { fMax?: number; n?: number; width?: number; height?: number; floor?: number; top?: number; marks?: (t: number) => number[]; log?: boolean }
/** linear-frequency spectrogram with a level strip underneath */
export function spectrogram(path: string, x: Float32Array, rate: number, o: SpecOpts = {}) {
  const n = o.n ?? 2048, w = o.width ?? 1200, h = o.height ?? 520, fMax = o.fMax ?? 12000, floor = o.floor ?? -96, top = o.top ?? -22, strip = 90;
  const L = 40, cv = new Canvas(w + L, h + strip + 22), dur = x.length / rate, fMin = 40;
  const fy = (f: number) => (o.log ? h - (Math.log(f / fMin) / Math.log(fMax / fMin)) * h : h - (f / fMax) * h);
  for (let c = 0; c < w; c++) {
    const at = Math.floor((c / w) * Math.max(1, x.length - n)), m = spectrum(x, at, n);
    for (let y = 0; y < h; y++) {
      const f = o.log ? fMin * Math.pow(fMax / fMin, 1 - y / h) : ((h - y) / h) * fMax, p = (f / rate) * n, i = Math.floor(p), t = p - i;
      const [r, g, b] = heat((db((m[i] ?? 0) * (1 - t) + (m[i + 1] ?? 0) * t) - floor) / (top - floor));
      cv.set(L + c, y, r, g, b);
    }
    if (o.marks) for (const f of o.marks((at + n / 2) / rate)) { if (c % 6 < 2) cv.set(L + c, fy(f), 90, 255, 160); }
    const a = Math.floor((c / w) * x.length), b = Math.floor(((c + 1) / w) * x.length); let pk = 0;
    for (let i = a; i < b; i++) pk = Math.max(pk, Math.abs(x[i]));
    const rm = rmsOf(x, a, b);
    for (let y = 0; y < Math.min(1, pk) * strip; y++) cv.set(L + c, h + strip + 4 - y, 60, 90, 130);
    for (let y = 0; y < Math.min(1, rm) * strip; y++) cv.set(L + c, h + strip + 4 - y, 120, 210, 255);
  }
  const ticks = o.log ? [50, 100, 200, 500, 1000, 2000, 5000, 10000] : Array.from({ length: Math.floor(fMax / 1000) }, (_, i) => (i + 1) * 1000);
  for (const f of ticks) { if (f > fMax) continue; const y = fy(f); cv.text(2, Math.min(h - 12, Math.max(0, y - 5)), f >= 1000 ? `${f / 1000}k` : `${f}`); for (let c = 0; c < 6; c++) cv.set(L - 6 + c, y, 255, 255, 255); }
  const st = dur > 12 ? 2 : dur > 5 ? 1 : dur > 2 ? 0.5 : 0.2;
  for (let t = 0; t <= dur; t += st) { const c = L + (t / dur) * w; for (let k = 0; k < 5; k++) cv.set(c, h + strip + 5 + k, 255, 255, 255); cv.text(c + 2, h + strip + 9, t.toFixed(st < 1 ? 1 : 0)); }
  cv.save(path);
}
/** line spectra of several signals stacked, for comparing loops */
export function spectraPlot(path: string, list: { x: Float32Array; rate: number }[], fMax = 12000, n = 16384) {
  const w = 1200, each = 130, cv = new Canvas(w, each * list.length);
  list.forEach(({ x, rate }, k) => {
    const m = spectrum(x, Math.max(0, (x.length - n) >> 1), n); let last = -1;
    for (let c = 0; c < w; c++) {
      const a = Math.floor(((c / w) * fMax * n) / rate), b = Math.max(a + 1, Math.floor((((c + 1) / w) * fMax * n) / rate)); let v = 0;
      for (let i = a; i < b; i++) v = Math.max(v, m[i] ?? 0);
      const y = Math.round(each * (k + 1) - 4 - (Math.max(0, db(v) + 100) / 90) * (each - 8));
      const y0 = last < 0 ? y : last; for (let q = Math.min(y, y0); q <= Math.max(y, y0); q++) cv.set(c, q, 255, 190, 80);
      last = y;
    }
    for (let f = 1000; f < fMax; f += 1000) for (let q = 0; q < each; q += 6) cv.set((f / fMax) * w, each * k + q, 70, 70, 80);
    for (let c = 0; c < w; c++) cv.set(c, each * (k + 1) - 1, 90, 90, 100);
  });
  cv.save(path);
}
export function wav(path: string, ch: Float32Array[], rate: number) {
  const n = ch[0].length, b = Buffer.alloc(44 + n * ch.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch.length, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * ch.length * 2, 28); b.writeUInt16LE(ch.length * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * ch.length * 2, 40);
  let o = 44; for (let i = 0; i < n; i++) for (const c of ch) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, c[i])) * 32767), o); o += 2; }
  writeFileSync(path, b);
}
