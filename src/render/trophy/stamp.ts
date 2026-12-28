/** What is engraved: lettering round the ring and fine lines in the field, drawn flat, then turned into slopes. */
import * as THREE from 'three';

/** letters along a circle, reading clockwise over the top (or counter-clockwise along the bottom) */
function around(g: CanvasRenderingContext2D, text: string, c: number, r: number, mid: number, gap: number, below = false) {
  const w = [...text].map((q) => g.measureText(q).width + gap), all = w.reduce((a, b) => a + b, 0), way = below ? -1 : 1;
  let a = mid - (way * all) / 2 / r;
  [...text].forEach((q, i) => { a += (way * w[i]) / 2 / r; g.save(); g.translate(c + Math.sin(a) * r, c - Math.cos(a) * r); g.rotate(below ? a + Math.PI : a); g.fillText(q, 0, 0); g.restore(); a += (way * w[i]) / 2 / r; });
}
function boxBlur(src: Float32Array, n: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), k = 1 / (2 * r + 1);
  for (let y = 0; y < n; y++) { let s = 0; const o = y * n; for (let x = -r; x <= r; x++) s += src[o + Math.max(0, x)]; for (let x = 0; x < n; x++) { tmp[o + x] = s * k; s += src[o + Math.min(n - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; } }
  for (let x = 0; x < n; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.max(0, y) * n + x]; for (let y = 0; y < n; y++) { out[y * n + x] = s * k; s += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x]; } }
  return out;
}

/** RG = slope, B = raised (polished) or not, A = how open to the light. Covers the square round the coin */
export function engrave(top: string, bottom: string, size: number): THREE.DataTexture {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true })!, m = size / 2, u = (v: number) => v * m;
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  // the ring: lettering above and below, a row of ticks in between like the marks on a dial
  g.font = `900 ${u(0.125)}px 'Flash Latin', Arial, sans-serif`; around(g, top, m, u(0.757), 0, u(0.012)); around(g, bottom, m, u(0.757), Math.PI, u(0.012), true);
  const w1 = ([...top].reduce((a, q) => a + g.measureText(q).width + u(0.012), 0) / 2 + u(0.1)) / u(0.757), w2 = Math.PI - ([...bottom].reduce((a, q) => a + g.measureText(q).width + u(0.012), 0) / 2 + u(0.1)) / u(0.757);
  for (const s of [1, -1]) for (let i = 0, n = Math.max(3, Math.round((w2 - w1) / 0.062)); i <= n; i++) { const a = s * (w1 + ((w2 - w1) * i) / n); g.save(); g.translate(m, m); g.rotate(a); const long = i % 5 === 0; g.fillRect(-u(long ? 0.011 : 0.006), -u(long ? 0.8 : 0.785), u(long ? 0.022 : 0.012), u(long ? 0.086 : 0.055)); g.restore(); }
  const px = g.getImageData(0, 0, size, size).data, N = size * size, raw = new Float32Array(N); for (let i = 0; i < N; i++) raw[i] = px[i * 4] / 255;
  const near = boxBlur(boxBlur(raw, size, Math.max(1, Math.round(size / 700))), size, 1), wide = boxBlur(boxBlur(raw, size, Math.round(size / 90)), size, Math.round(size / 90));
  const out = new Uint8Array(N * 4), k = 0.9;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, dx = (near[y * size + Math.min(size - 1, x + 1)] - near[y * size + Math.max(0, x - 1)]) * k, dy = (near[Math.min(size - 1, y + 1) * size + x] - near[Math.max(0, y - 1) * size + x]) * k;
    // rows run downwards in a picture and upwards on the medal
    const o = ((size - 1 - y) * size + x) * 4;
    out[o] = 128 - Math.max(-1, Math.min(1, dx)) * 127; out[o + 1] = 128 + Math.max(-1, Math.min(1, dy)) * 127; out[o + 2] = near[i] * 255; out[o + 3] = 255 * Math.max(0, Math.min(1, 1 - Math.max(0, wide[i] - near[i]) * 1.5));
  }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; t.name = 'flash-medal'; return t;
}
