/** The small print on the car up close: warnings, marks for the marshals, numbers of parts. Drawn here, nobody's trademark. */
import * as THREE from 'three';

const W = 1024, H = 512;
type Rect = readonly [number, number, number, number];
const at = (x: number, y: number, w: number, h: number): Rect => [x / W, y / H, (x + w) / W, (y + h) / H];
/** place on the sheet: left, top, right, bottom */
export const ST = {
  fire: at(0, 0, 128, 128), spark: at(128, 0, 128, 128), neutral: at(256, 0, 128, 128), volt: at(384, 0, 128, 128), tow: at(512, 0, 128, 128), lift: at(640, 0, 128, 128), code: at(768, 0, 128, 128), target: at(896, 0, 128, 128),
  hv: at(0, 128, 384, 64), step: at(384, 128, 256, 64), plate: at(640, 128, 192, 96), plate2: at(832, 128, 192, 96), jack: at(0, 192, 256, 64), torque: at(256, 192, 256, 64), serial: at(512, 224, 256, 48), serial2: at(768, 224, 256, 48),
  scale: at(0, 256, 512, 48), tyre: at(0, 304, 320, 96), rev: at(320, 304, 192, 48), cell: at(512, 272, 256, 128), coolant: at(768, 272, 256, 64), oil: at(768, 336, 256, 64), arrows: at(320, 352, 192, 48),
} as const;

let sheet: THREE.CanvasTexture | null = null;
export function stickerTexture(): THREE.Texture {
  if (sheet) return sheet;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = '#101214'; g.fillRect(0, 0, W, H);
  const font = (px: number, w = 800) => `${w} ${px}px "Flash Latin", "Archivo Variable", Arial, sans-serif`, px = (r: Rect) => [r[0] * W, r[1] * H, (r[2] - r[0]) * W, (r[3] - r[1]) * H] as const;
  const fill = (r: Rect, col: string) => { const [x, y, w, h] = px(r); g.fillStyle = col; g.fillRect(x, y, w, h); }, text = (r: Rect, t: string, size: number, col: string, dx = 0, dy = 0, align: CanvasTextAlign = 'center') => { const [x, y, w, h] = px(r); g.font = font(size); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = col; const wide = g.measureText(t).width, max = w * .92; g.save(); g.translate(x + (align === 'left' ? 8 : w / 2) + dx, y + h / 2 + dy + size * .05); g.scale(Math.min(1, max / wide), 1); g.fillText(t, 0, 0); g.restore(); };
  const disc = (r: Rect, back: string, rim: string) => { const [x, y, w, h] = px(r); fill(r, rim); g.fillStyle = back; g.beginPath(); g.arc(x + w / 2, y + h / 2, w * .40, 0, 7); g.fill(); };
  const bolt = (r: Rect, col: string, k = 1) => { const [x, y, w, h] = px(r); g.fillStyle = col; g.beginPath(); ([[.56, .14], [.30, .56], [.47, .56], [.40, .88], [.70, .42], [.52, .42]] as const).forEach(([a, b], i) => { const u = x + w * (.5 + (a - .5) * k), v = y + h * (.5 + (b - .5) * k); if (i) g.lineTo(u, v); else g.moveTo(u, v); }); g.fill(); };
  const warn = (r: Rect, col: string, line: string) => { const [x, y, w, h] = px(r); g.fillStyle = col; g.strokeStyle = line; g.lineWidth = w * .045; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x + w * .5, y + h * .09); g.lineTo(x + w * .94, y + h * .86); g.lineTo(x + w * .06, y + h * .86); g.closePath(); g.fill(); g.stroke(); };
  disc(ST.fire, '#f4f4f2', '#c8101a'); text(ST.fire, 'E', 84, '#c8101a'); fill(ST.spark, '#f4f4f2'); warn(ST.spark, '#1450b4', '#f4f4f2'); { const [x, y, w, h] = px(ST.spark); g.save(); g.translate(x, y + h * .12); g.restore(); void w; } bolt(ST.spark, '#e22018', .72);
  disc(ST.neutral, '#f4f4f2', '#1b1d20'); text(ST.neutral, 'N', 78, '#c8101a'); fill(ST.volt, '#f2b705'); warn(ST.volt, '#f2b705', '#101214'); bolt(ST.volt, '#101214', .66);
  fill(ST.tow, '#d8141c'); { const [x, y, w, h] = px(ST.tow); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x + w * .5, y + h * .86); g.lineTo(x + w * .16, y + h * .42); g.lineTo(x + w * .36, y + h * .42); g.lineTo(x + w * .36, y + h * .14); g.lineTo(x + w * .64, y + h * .14); g.lineTo(x + w * .64, y + h * .42); g.lineTo(x + w * .84, y + h * .42); g.fill(); }
  fill(ST.lift, '#15171a'); text(ST.lift, 'LIFT', 34, '#f4f4f2', 0, -26); text(ST.lift, '▲', 50, '#f2b705', 0, 24);
  { fill(ST.code, '#f1f2f2'); const [x, y] = px(ST.code); let s = 7; g.fillStyle = '#0c0d0e'; for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; if (i === 0 || j === 13 || (i === 13 && j % 2) || (j === 0 && i % 2 === 0) || (s >> 12) & 1) g.fillRect(x + 11 + i * 7.6, y + 11 + j * 7.6, 7.7, 7.7); } }
  { const [x, y, w, h] = px(ST.target); fill(ST.target, '#f4f4f2'); g.fillStyle = '#0c0d0e'; for (const [a, b] of [[0, Math.PI / 2], [Math.PI, Math.PI * 1.5]]) { g.beginPath(); g.moveTo(x + w / 2, y + h / 2); g.arc(x + w / 2, y + h / 2, w * .44, a, b); g.fill(); } g.lineWidth = 4; g.strokeStyle = '#0c0d0e'; g.beginPath(); g.arc(x + w / 2, y + h / 2, w * .44, 0, 7); g.stroke(); }
  fill(ST.hv, '#f2b705'); text(ST.hv, 'HIGH VOLTAGE  800 V', 34, '#101214', 0, 0); fill(ST.step, '#15171a'); text(ST.step, 'NO STEP', 40, '#f4f4f2');
  for (const [r, a, b] of [[ST.plate, 'CRASH STRUCTURE', 'FO-26-0417'], [ST.plate2, 'SURVIVAL CELL', 'FO-26-C02']] as const) { fill(r, '#b9bcc0'); const [x, y, w, h] = px(r); g.strokeStyle = '#3a3d41'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, w - 12, h - 12); text(r, a, 19, '#1b1d20', 0, -20); text(r, b, 26, '#1b1d20', 0, 12); }
  fill(ST.jack, '#15171a'); text(ST.jack, 'JACK POINT', 36, '#f4f4f2'); fill(ST.torque, '#e9eaea'); text(ST.torque, 'M8  28 Nm', 36, '#17191c'); for (const [r, t] of [[ST.serial, 'FO26-FW-0311 / B'], [ST.serial2, 'FO26-RW-0174 / D']] as const) { fill(r, '#dfe1e2'); text(r, t, 25, '#17191c'); }
  { const [x, y, w, h] = px(ST.scale); fill(ST.scale, '#e9eaea'); g.fillStyle = '#17191c'; for (let i = 0; i <= 40; i++) g.fillRect(x + 8 + (i / 40) * (w - 18), y + 4, 2.4, h * (i % 10 ? (i % 5 ? .28 : .42) : .62)); g.font = font(16); g.textAlign = 'center'; for (let i = 0; i <= 4; i++) g.fillText(String(i * 5), x + 14 + (i / 4) * (w - 34), y + h - 8); }
  { fill(ST.tyre, '#f4f4f2'); const [x, y, w, h] = px(ST.tyre); let s = 99; g.fillStyle = '#0c0d0e'; for (let q = 12; q < w - 12;) { s = (s * 1103515245 + 12345) & 0x7fffffff; const b = 2 + ((s >> 10) & 3) * 1.5; g.fillRect(x + q, y + 8, b, h - 38); q += b + 2 + ((s >> 14) & 3) * 1.5; } text(ST.tyre, '18-305 720 R26 04417', 19, '#0c0d0e', 0, 34); }
  fill(ST.rev, '#15171a'); text(ST.rev, 'REV C · 02', 24, '#9aa0a6'); fill(ST.cell, '#15171a'); text(ST.cell, 'ENERGY STORE', 30, '#f4f4f2', 0, -34); text(ST.cell, '4.0 MJ   800 V', 30, '#f2b705', 0, 2); text(ST.cell, 'DO NOT OPEN', 24, '#d8141c', 0, 36);
  fill(ST.coolant, '#1450b4'); text(ST.coolant, 'COOLANT  IN →', 30, '#fff'); fill(ST.oil, '#b4560e'); text(ST.oil, 'OIL  OUT →', 30, '#fff'); fill(ST.arrows, '#15171a'); text(ST.arrows, '▶ ▶ ▶', 28, '#f2b705');
  sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.flipY = false; sheet.anisotropy = 8; sheet.generateMipmaps = true; return sheet;
}
