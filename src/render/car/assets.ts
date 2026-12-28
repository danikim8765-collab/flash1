/** Geometry, liveries and textures shared by the fleet, the ghost and the showroom. Built once, kept between races. */
import * as THREE from 'three';
import type { DriverDef, QualityTier, TeamDef } from '../../core/types';
import { bakedAO } from './ao';
import { buildBody, type Lod } from './body';
import { LATIN, FINISH, dashCanvas, paintTeam } from './livery';
import { MORPH, SHAPES, type MeshData } from './mesh';
import { buildWheel, wheelTexture } from './wheel';

const bodies: (MeshData | undefined)[] = [], wheels: (MeshData | undefined)[] = [];
export function bodyData(l: Lod): MeshData {
  if (bodies[l]) return bodies[l]; const d = (bodies[l] = bakedAO('body' + l, buildBody(l))), q = d.part, base = l ? shapeBase(l) : 0;
  // from its place in the model to its place in the table of all models
  if (base) for (let i = 2; i < q.length; i += 4) { const k = q[i] + 256 * q[i + 1]; if (k) { q[i] = (k + base) & 255; q[i + 1] = (k + base) >> 8; } }
  return d;
}
export function wheelData(l: Lod): MeshData { return (wheels[l] ??= bakedAO('wheel' + l, buildWheel(l))); }

/**
 * The shapes of the parts of the garage, for the vertices of all three models: where each of them is, its shade, its normal and its surface.
 * A car says in iB.y which parts it has on; everything is still one mesh and one draw call for the whole field.
 */
let shapes: THREE.DataTexture | null = null;
export const SHAPE_W = 512;
export function shapeTexture(): THREE.DataTexture {
  if (shapes) return shapes;
  const all = ([0, 1, 2] as Lod[]).map(bodyData), n = all.reduce((s, d) => s + d.morph!.length, 0), h = Math.ceil(n / 4 / SHAPE_W), data = new Float32Array(SHAPE_W * h * 4); let at = 0;
  for (const d of all) { data.set(d.morph!, at * SHAPES * MORPH); at += d.morph!.length / (SHAPES * MORPH); }
  shapes = new THREE.DataTexture(data, SHAPE_W, h, THREE.RGBAFormat, THREE.FloatType); shapes.needsUpdate = true; return shapes;
}
/** how many vertices of the finer models come before this one in the table */
export const shapeBase = (l: Lod): number => ([0, 1, 2] as Lod[]).slice(0, l).reduce<number>((s, q) => s + bodyData(q).morph!.length / (SHAPES * MORPH), 0);

export const atlasSize = (tier: QualityTier) => (tier === 'low' ? 512 : tier === 'medium' ? 768 : 1024);

export interface TeamSlot { team: TeamDef; drivers: DriverDef[] }
const painted = new Map<string, Uint8Array>();
let paintCtx: CanvasRenderingContext2D | null = null;
const liveryKey = (s: TeamSlot, size: number, fonts: boolean) => `${s.team.id}|${s.team.primary}|${size}|${fonts ? 1 : 0}|${s.drivers.map((d) => d.code + d.number + d.helmet.join('')).join('|')}`;
export const fontsReady = () => { try { return document.fonts.check('900 20px "Flash Latin"') && document.fonts.check('800 20px "Flash Korean"', '미래단청'); } catch { return true; } };
export async function loadFonts(): Promise<void> {
  try { await Promise.race([Promise.all([document.fonts.load('900 20px "Flash Latin"'), document.fonts.load('italic 900 20px "Flash Latin"'), document.fonts.load('800 20px "Flash Korean"', '미래단청')]), new Promise((r) => setTimeout(r, 1500))]); } catch { /* system fonts will do */ }
}
/** RGBA pixels of one team's atlas. Keeps only the current set in memory. */
export function livery(slot: TeamSlot, size: number, keep = true): Uint8Array {
  const k = liveryKey(slot, size, fontsReady()); let d = painted.get(k);
  if (d) return d;
  if (!paintCtx || paintCtx.canvas.width !== size) { const c = document.createElement('canvas'); c.width = c.height = size; paintCtx = c.getContext('2d', { willReadFrequently: true, alpha: false })!; }
  paintTeam(paintCtx, size, slot.team, slot.drivers);
  const im = paintCtx.getImageData(0, 0, size, size).data; d = new Uint8Array(im.buffer, 0, im.length);
  if (keep) { if (painted.size > 24) painted.clear(); painted.set(k, d); }
  return d;
}
export function liveryArray(slots: TeamSlot[], size: number, anisotropy = 4): THREE.DataArrayTexture {
  const n = slots.length, layer = size * size * 4, data = new Uint8Array(layer * n);
  slots.forEach((s, i) => data.set(livery(s, size), i * layer));
  const t = new THREE.DataArrayTexture(data, size, size, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy; t.needsUpdate = true;
  // the CPU copies are only needed for the first upload: hand 25-50 MB back
  t.onUpdate = () => { painted.clear(); (t.image as { data: Uint8Array | null }).data = null; t.onUpdate = null; };
  return t;
}
export const finishOf = (t: TeamDef) => { const f = FINISH[t.finish]; return new THREE.Vector4(f[0], f[1], f[2], 0); };

let dash: THREE.CanvasTexture | null = null;
export function dashTexture(): THREE.Texture { if (!dash) { dash = new THREE.CanvasTexture(dashCanvas()); dash.colorSpace = THREE.SRGBColorSpace; dash.flipY = false; dash.anisotropy = 4; } return dash; }
const wt = new Map<number, ReturnType<typeof wheelTexture>>();
export function wheelTextures(tier: QualityTier) { const s = tier === 'low' ? 512 : tier === 'medium' ? 1024 : 2048; let t = wt.get(s); if (!t) wt.set(s, (t = wheelTexture(s))); return t; }

/** soft contact shadow of the whole car seen from above: u across, v along */
let blob: THREE.CanvasTexture | null = null;
export function blobTexture(): THREE.Texture {
  if (blob) return blob;
  const W = 128, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  // metres → px: x ±1.35, z from +3.35 (top) to −2.75
  const X = (x: number) => ((x + 1.35) / 2.7) * W, Y = (z: number) => ((3.35 - z) / 6.1) * H;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
  const blur = (px: number, a: number, f: () => void) => { g.filter = `blur(${px}px)`; g.fillStyle = `rgba(255,255,255,${a})`; f(); };
  const poly = (p: [number, number][]) => { g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z)))); g.closePath(); g.fill(); };
  blur(7, .42, () => poly([[-.95, 2.8], [.95, 2.8], [.95, 2.35], [.35, 2.2], [.35, 1.1], [.85, .9], [.9, -2.1], [-.9, -2.1], [-.85, .9], [-.35, 1.1], [-.35, 2.2], [-.95, 2.35]]));
  blur(3, .40, () => poly([[-.5, 1.0], [.5, 1.0], [.8, .6], [.8, -1.1], [.55, -1.25], [.52, -1.9], [-.52, -1.9], [-.55, -1.25], [-.8, -1.1], [-.8, .6]]));
  blur(2, .30, () => poly([[-.95, 2.85], [.95, 2.85], [.95, 2.42], [-.95, 2.42]]));
  blur(2, .8, () => { for (const [x, z, w] of [[.81, 1.95, .15], [-.81, 1.95, .15], [.78, -1.55, .19], [-.78, -1.55, .19]]) poly([[x - w, z + .17], [x + w, z + .17], [x + w, z - .17], [x - w, z - .17]]); });
  g.filter = 'none'; g.globalCompositeOperation = 'source-over';
  // clean border so clamping never leaves an edge
  const im = g.getImageData(0, 0, W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const e = Math.min(x, y, W - 1 - x, H - 1 - y); if (e < 6) { const o = (y * W + x) * 4; for (let k = 0; k < 3; k++) im.data[o + k] *= e / 6; } } g.putImageData(im, 0, 0);
  blob = new THREE.CanvasTexture(c); blob.colorSpace = THREE.NoColorSpace; blob.flipY = false; blob.generateMipmaps = true; return blob;
}
void LATIN;
