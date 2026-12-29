/** Everything painted on the ground: start line, grid slots, timing lines, pit boxes, big run-off lettering. */
import * as THREE from 'three';
import { mod } from '../../core/math';
import { TEAMS } from '../../data/teams';
import { RaceSession } from '../../sim/session';
import { Surface, type Track } from '../../track/track';
import { HILLS, YARD_WORDS, yardPlan } from '../../track/yard';
import { pushAttribs, RibbonBuffers, type RibbonData } from './ribbon';

const AW = 2048, AH = 1024;
type Rect = { x: number; y: number; w: number; h: number };

/** Single-channel mask atlas: solid block, chequer, words, arrows. */
export class DecalAtlas {
  readonly texture: THREE.DataTexture;
  readonly rects: Record<string, Rect> = {};
  constructor(track: Track, anisotropy: number) {
    const c = document.createElement('canvas');
    c.width = AW; c.height = AH;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#000'; g.fillRect(0, 0, AW, AH); g.fillStyle = '#fff'; g.strokeStyle = '#fff';
    const put = (name: string, x: number, y: number, w: number, h: number, draw: () => void) => {
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(); g.restore();
      this.rects[name] = { x, y, w, h };
    };
    const text = (s: string, w: number, h: number, weight = 900, stretch = 1) => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      let px = h * 0.98;
      g.font = `italic ${weight} ${px}px "Archivo Variable","Archivo","Pretendard Variable","Arial Black",sans-serif`;
      const m = g.measureText(s).width * stretch;
      g.save(); g.translate(w / 2, h * 0.54); g.scale(Math.min(1, (w * 0.95) / m) * stretch, 1); g.fillText(s, 0, 0); g.restore();
      px = 0;
    };
    put('solid', 4, 4, 56, 56, () => g.fillRect(-4, -4, 80, 80));
    put('chequer', 80, 4, 256, 64, () => { for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) if ((x + y) & 1) g.fillRect(x * 32, y * 32, 32, 32); });
    put('arrow', 352, 4, 120, 120, () => { g.beginPath(); g.moveTo(60, 4); g.lineTo(114, 62); g.lineTo(78, 62); g.lineTo(78, 116); g.lineTo(42, 116); g.lineTo(42, 62); g.lineTo(6, 62); g.fill(); });
    put('slot', 488, 4, 240, 160, () => { g.lineWidth = 14; g.beginPath(); g.moveTo(9, 156); g.lineTo(9, 9); g.lineTo(231, 9); g.lineTo(231, 156); g.stroke(); });
    put('box', 744, 4, 240, 160, () => { g.lineWidth = 9; g.strokeRect(6, 6, 228, 148); g.fillRect(108, 6, 24, 40); });
    put('hatch', 1000, 4, 240, 160, () => { g.lineWidth = 16; for (let x = -200; x < 300; x += 44) { g.beginPath(); g.moveTo(x, 170); g.lineTo(x + 170, -10); g.stroke(); } });
    put('limit', 1256, 4, 200, 160, () => text(String(track.pitLimitKmh), 200, 160));
    put('PIT', 1472, 4, 280, 160, () => text('PIT', 280, 160));
    for (let i = 0; i < 24; i++) put('n' + (i + 1), 4 + (i % 12) * 100, 180 + Math.floor(i / 12) * 84, 92, 76, () => text(String(i + 1), 92, 76));
    put('FLASH', 4, 360, 1400, 200, () => text('FLASH ONE', 1400, 200, 900, 1.25));
    put('circuit', 4, 580, 1400, 200, () => text(track.def.name, 1400, 200, 900, 1.15));
    put('nameKo', 4, 800, 1000, 200, () => text(track.def.korean ? track.def.nameKo : 'GRAND PRIX', 1000, 200, 800, track.def.korean ? 1.1 : 1));
    // speed slashes: the championship's own mark, five bars that lean forward
    put('slashes', 1430, 360, 600, 200, () => { for (let i = 0; i < 5; i++) { const x = 20 + i * 112, w = 30 + i * 13; g.beginPath(); g.moveTo(x, 200); g.lineTo(x + 70, 0); g.lineTo(x + 70 + w, 0); g.lineTo(x + w, 200); g.fill(); } });
    if (track.inner) { YARD_WORDS.forEach((w, i) => put('yard:' + w, 1430 + (i % 2) * 304, 580 + (i >> 1) * 136, 296, 130, () => text(w, 296, 130, 800))); put('yard:' + HILLS.name, 1040, 806, 296, 130, () => text(HILLS.name, 296, 130, 800)); }
    const px = g.getImageData(0, 0, AW, AH).data, d = new Uint8Array(AW * AH);
    for (let i = 0; i < d.length; i++) d[i] = px[i * 4];
    const t = (this.texture = new THREE.DataTexture(d, AW, AH, THREE.RedFormat, THREE.UnsignedByteType));
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
    t.name = 'flash-decals'; t.needsUpdate = true;
  }
}

/**
 * Paint a rectangle in track space. `s0` is the end the driver reaches first, text reads for the approaching driver.
 * flip = +1: top of the image points along the driving direction; along = image x runs along the track (for lettering read from the side).
 */
export function buildDecals(track: Track, data: RibbonData, atlas: DecalAtlas, spanLen: number): THREE.BufferGeometry[] {
  const L = track.length, spans = Math.max(4, Math.round(L / spanLen)), bufs = Array.from({ length: spans }, () => new RibbonBuffers());
  const smp = track.at(0, 0);
  const quad = (name: string, s0: number, s1: number, d0: number, d1: number, color: string | [number, number, number], alpha = 1, along: 0 | 1 | -1 = 0) => {
    const r = atlas.rects[name] ?? atlas.rects.solid, inset = name === 'solid' ? 12 : 0.5;
    const col = typeof color === 'string' ? hex(color) : color;
    const b = bufs[Math.floor(mod(s0, L) / L * spans) % spans];
    const rows = Math.max(1, Math.ceil((s1 - s0) / 2)), cols = Math.max(1, Math.ceil(Math.abs(d1 - d0) / 5)), base = b.count;
    const u0 = (r.x + inset) / AW, u1 = (r.x + r.w - inset) / AW, v0 = (r.y + inset) / AH, v1 = (r.y + r.h - inset) / AH;
    for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) {
      const fs = y / rows, fd = x / cols, s = s0 + (s1 - s0) * fs, d = d0 + (d1 - d0) * fd; // d0 = left edge of the image
      track.at(s, d, smp);
      b.pos.push(smp.x, smp.y + 0.008, smp.z);
      const nx = -smp.slope * smp.tx + Math.sin(smp.bank) * smp.lx, nz = -smp.slope * smp.tz + Math.sin(smp.bank) * smp.lz, nl = 1 / Math.hypot(nx, 1, nz);
      b.nor.push(nx * nl, nl, nz * nl);
      pushAttribs(b, track, data, smp.i, mod(s, L), d, 0);
      if (s >= L && mod(s0, L) > L / 2) b.sd[b.sd.length - 4] = mod(s, L) + L; // stay continuous across the line
      if (along === 0) b.uv.push(u0 + (u1 - u0) * fd, v1 + (v0 - v1) * fs);
      else if (along === 1) b.uv.push(u0 + (u1 - u0) * fs, v0 + (v1 - v0) * fd);
      else b.uv.push(u1 + (u0 - u1) * fs, v0 + (v1 - v0) * fd);
      b.col.push(col[0], col[1], col[2], alpha);
    }
    const w = cols + 1, flipW = d1 > d0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const a = base + y * w + x, c = a + 1, e = a + w, f = e + 1;
      if (flipW) b.idx.push(a, e, c, c, e, f); else b.idx.push(a, c, e, c, f, e);
    }
  };
  let hw = track.def.halfWidth; const at = (s: number) => { if (track.survey) hw = track.hw[track.idx(s)]; }, W: [number, number, number] = [0.86, 0.86, 0.84];

  at(0);
  // start / finish: chequered band, solid line on the timing beam
  for (let q = 0; q < 2; q++) quad('chequer', 0.15 + q * 0.0, 1.35, hw - 0.2, -hw + 0.2, q ? W : [0.12, 0.12, 0.13], 1);
  quad('solid', -0.35, 0.1, hw - 0.2, -hw + 0.2, W);
  // grid
  const slots = 22;
  for (let i = 0; i < slots; i++) {
    const g = RaceSession.gridSlot(track, i), front = g.s + 3.35;
    quad('slot', front - 1.9, front, g.d + 1.35, g.d - 1.35, W, 0.95);
    quad('n' + (i + 1), front - 7.6, front - 6.2, g.d + 0.62 + 1.5, g.d - 0.62 + 1.5, W, 0.55);
  }
  // timing sectors and drag-reduction zones
  track.sectors.forEach((s, i) => { at(s); if (i) quad('solid', s, s + 0.3, hw - 0.2, -hw + 0.2, [0.95, 0.78, 0.2], 0.8); });
  for (const z of track.drs) {
    at(z.detect); quad('solid', z.detect, z.detect + 0.25, hw - 0.2, -hw + 0.2, [0.35, 0.85, 0.95], 0.75);
    at(z.s0); for (let q = 0; q < 2; q++) quad('solid', z.s0 + q * 0.7, z.s0 + q * 0.7 + 0.35, hw - 0.2, -hw + 0.2, [0.25, 0.95, 0.55], 0.85);
    for (const sg of [1, -1]) quad('arrow', z.s0 + 4, z.s0 + 9, sg * 2.6 + 1.1, sg * 2.6 - 1.1, [0.25, 0.95, 0.55], 0.55);
  }
  // braking references: short ticks on the outside edge 200/150/100/50 m before the corner's turn-in
  for (const z of track.brakeZones) {
    const c = track.corners[z.corner], out = c ? -c.dir : 1;
    for (let q = 1; q <= 4; q++) { const s = (c ? c.s0 : z.s) - q * 50; at(s); for (let t = 0; t < q; t++) quad('solid', s + t * 0.75, s + t * 0.75 + 0.35, out * (hw - 0.25), out * (hw - 1.35), W, 0.8); }
  }
  // pit lane
  const p = track.pit, sg = p.side, cross = (s: number, a: number, b: number, w: number, c: [number, number, number]) => quad('solid', s, s + w, sg * a, sg * b, c, 0.95);
  for (const [s, dir] of [[p.s1, 1], [p.s2, -1]] as const) {
    cross(s, p.laneD - 2.9, p.laneD + 3.2, 0.45, [0.95, 0.2, 0.12]);
    cross(s + 0.7 * dir, p.laneD - 2.9, p.laneD + 3.2, 0.45, W);
  }
  quad('limit', p.s1 + 5, p.s1 + 10.5, sg * p.laneD + 1.7, sg * p.laneD - 1.7, W, 0.85);
  const arrows = track.survey?.id === 'monza' || track.survey?.id === 'interlagos';
  if (arrows) {
    for (const s of [p.s0 + 58, p.s0 + 97, p.s0 + 130, p.s3 - 105, p.s3 - 56]) {
      const d = sg * track.pitPathD(s + 3);
      quad('arrow', s, s + 6, d + 1.15, d - 1.15, W, 0.92);
    }
  }
  const label = p.s0 + (arrows ? 80 : 37);
  quad('PIT', label - 3, label + 3, sg * track.pitPathD(label) + 1.8, sg * track.pitPathD(label) - 1.8, W, 0.8);
  {
    // line between fast lane and boxes, dashed on the release side
    const len = mod(p.s2 - p.s1, L), dd = (p.laneD + p.boxD) / 2 - 0.2;
    for (let q = 0; q < len - 8; q += 24) quad('solid', p.s1 + q, p.s1 + Math.min(q + 24, len - 8), sg * (dd - 0.08), sg * (dd + 0.08), W, 0.85);
  }
  p.boxS.forEach((s, i) => {
    const t = TEAMS[i]; if (!t) return;
    const c = hex(t.ui), a = sg * (p.boxD + 1.75), b = sg * (p.boxD - 1.75), hi = Math.max(a, b), lo = Math.min(a, b);
    quad('hatch', s - 5.2, s + 2.4, hi, lo, c, 0.35);
    quad('box', s - 5.4, s + 2.6, hi + 0.1, lo - 0.1, c, 1);
    quad('solid', s + 1.7, s + 2.05, hi - 0.4, lo + 0.4, [0.98, 0.98, 0.95], 0.95);
  });
  // lettering on wide run-off, read by the car that is about to use it
  const names = ['FLASH', 'circuit', 'slashes', 'FLASH', 'nameKo'];
  let k = 0;
  for (const c of track.corners) {
    const left = c.dir < 0, s = c.s1 + 6, i = (at(s), track.idx(s)), wall = left ? track.wallL[i] : track.wallR[i], kb = left ? track.kerbL[i] : track.kerbR[i];
    const run = (left ? track.runL[i] : track.runR[i]) as Surface, room = wall - hw - kb;
    if (run !== Surface.Runoff || track.inPitRange(s) || room < 9 || track.def.street || track.survey) continue;
    const nm = names[k++ % names.length], r = atlas.rects[nm], h = Math.min(5, room - 6.4), len = Math.min(34, (h * r.w) / r.h), d0 = hw + kb + 5.7, sgn = left ? 1 : -1;
    // image x along the track: for a run-off on the left the letters' top points away from the road
    quad(nm, s - len / 2, s + len / 2, sgn * (d0 + h), sgn * d0, W, 0.82, left ? -1 : 1);
  }
  if (track.inner) {
    const y = yardPlan(), side = track.inner, YEL: [number, number, number] = [0.98, 0.74, 0.12];
    for (const w of y.words) quad('yard:' + w.name, w.s, w.s + w.w * 0.44, w.d * side + w.w / 2, w.d * side - w.w / 2, W, 0.92);
    for (const [s, d] of y.arrows) quad('arrow', s, s + 6.5, d * side + 1.9, d * side - 1.9, YEL, 0.92);
    for (const [s0, d0, s1, d1] of y.lines) quad('solid', s0, s1, Math.max(d0 * side, d1 * side), Math.min(d0 * side, d1 * side), W, 0.9);
    // where an exercise begins there is a bright bar, and the two ends of the yard carry the championship's own signs
    for (const [s, d] of y.arrows) { quad('solid', s + 8.4, s + 9.6, d * side + 6, d * side - 6, [1, 0.24, 0.06], 0.92); quad('solid', s + 10, s + 10.3, d * side + 6, d * side - 6, W, 0.9); }
    quad('FLASH', 292, 322, 125 * side + 105, 125 * side - 105, W, 0.2); quad('slashes', -330, -290, 128 * side + 60, 128 * side - 60, [0.16, 0.72, 0.52], 0.5);
    const h = HILLS.s0; quad('yard:' + HILLS.name, h - 48, h - 41.4, 7.5, -7.5, W, 0.92); quad('arrow', h - 36, h - 29.5, 1.9, -1.9, YEL, 0.92); quad('solid', h - 24, h - 22.8, hw - 0.6, 0.6 - hw, [1, 0.24, 0.06], 0.92); quad('solid', h - 22.4, h - 22.1, hw - 0.6, 0.6 - hw, W, 0.9);
    for (const r of y.rings) {
      const n = 72, b = bufs[0], base = b.count, q = atlas.rects.solid, u = (q.x + q.w / 2) / AW, v = (q.y + q.h / 2) / AH;
      for (let i = 0; i <= n; i++) for (const e of [-0.5, 0.5]) {
        const a = (i / n) * Math.PI * 2, s = r.s + Math.cos(a) * (r.r + e * r.w), d = (r.d + Math.sin(a) * (r.r + e * r.w)) * side; track.at(s, d, smp);
        b.pos.push(smp.x, smp.y + 0.008, smp.z); b.nor.push(0, 1, 0); pushAttribs(b, track, data, smp.i, mod(s, L), d, 0); b.uv.push(u, v); b.col.push(...YEL, 0.9);
      }
      for (let i = 0; i < n; i++) { const a = base + i * 2; if (side > 0) b.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else b.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
  // the title across the front straight
  at(49); if (!track.def.street) quad('FLASH', 40, 58, hw - 1.2, -hw + 1.2, W, 0.16);
  return bufs.filter((b) => b.count > 0).map((b) => b.toGeometry(true));
}
function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
