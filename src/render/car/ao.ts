/** Baked per-vertex ambient occlusion (see bake.ts). Falls back to unoccluded when the geometry has changed since the bake. */
import { MORPH, type MeshData } from './mesh';
import { AO } from './ao-data';
export function bakedAO(name: string, d: MeshData): MeshData {
  const s = AO[name], n = d.position.length / 3; if (!s) return d;
  const raw = atob(s); if (raw.length !== n) return d;
  for (let i = 0; i < n; i++) d.mat[i * 4 + 3] = raw.charCodeAt(i);
  const m = d.morph, k = AO[name + 'k'] && atob(AO[name + 'k']); if (m && k && k.length === m.length / MORPH) for (let i = 0; i < k.length; i++) m[i * MORPH + 3] = k.charCodeAt(i) / 255;
  return d;
}
