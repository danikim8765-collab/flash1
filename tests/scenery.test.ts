import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PALETTES } from '../src/render/engine/palette';
import { racePalette, SKY_OF } from '../src/render/engine/raceLook';
import { buildRibbon, prepareRibbon, vergeHeight } from '../src/render/engine/ribbon';
import { photo, relief } from '../src/render/photo';
import { Atlas, PAD, addCommonTiles, addThemeTiles } from '../src/render/scenery/atlas';
import { plantPhotos } from '../src/render/scenery/foliage';
import { Surf, surfaceTexture } from '../src/render/scenery/surface';
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';

const root = fileURLToPath(new URL('..', import.meta.url)), shots = root + 'src/render/photo/', kb = (n: string) => statSync(`${shots}${n}.webp`).size / 1024;

/** a canvas that draws nothing */
const ctx = new Proxy({} as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 1 }) : /^create|^getImageData/.test(k) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: (o, k: string, v) => { o[k] = v; return true; } });
beforeAll(() => { vi.stubGlobal('Path2D', class {}); vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, addEventListener() {} }) }); });
afterAll(() => { vi.unstubAllGlobals(); });

describe('the sheet all signs of a circuit are printed on', () => {
  it.each(CIRCUITS)('$id: nothing overlaps and little is left empty', async (def) => {
    const t = new Track(def), a = new Atlas(2048), size = new Map<string, [number, number]>(), add = a.add.bind(a); a.add = (n, w, h, draw) => { size.set(n, [w, h]); add(n, w, h, draw); };
    addCommonTiles(a, t.corners, def, t.pitLimitKmh); addThemeTiles(a, def.theme); await a.finish(async () => {});
    const box = [...size].map(([n, [w, h]]) => { const r = a.get(n); return { n, x0: r.u0 * 2048 - 0.6, y0: (1 - r.v1) * a.height - 0.6, w, h }; }); let used = 0;
    for (const p of box) { used += (p.w + PAD * 2) * (p.h + PAD * 2); expect(p.x0, p.n).toBeGreaterThan(PAD - 0.1); expect(p.x0 + p.w, p.n).toBeLessThan(2048 - PAD + 0.1); expect(p.y0 + p.h, p.n).toBeLessThan(a.height - PAD + 0.1); }
    for (let i = 0; i < box.length; i++) for (let j = 0; j < i; j++) { const p = box[i], q = box[j], apart = Math.max(p.x0 - q.x0 - q.w, q.x0 - p.x0 - p.w, p.y0 - q.y0 - q.h, q.y0 - p.y0 - p.h); if (apart < PAD * 2 - 0.1) expect.fail(`${p.n} touches ${q.n}`); }
    expect(used / (2048 * a.height)).toBeGreaterThan(0.9);
  });
});

describe('where spectators stand', () => {
  // the verge behind the barrier is drawn in a few rows: whoever stands by the formula of the land stands in it or above it
  it.each(CIRCUITS)('$id: on the verge as it is drawn', (def) => {
    const t = new Track(def), data = prepareRibbon(t); let n = 0, worst = 0;
    for (const c of buildRibbon(t, data, 400, 2)) {
      const p = c.geometry.getAttribute('position'), sd = c.geometry.getAttribute('aSD');
      for (let k = 0; k < p.count; k += 2) {
        const s = sd.getX(k), d = sd.getY(k), i = t.idx(s), r = Math.abs(d) - (d > 0 ? t.wallL[i] : t.wallR[i]); if (r < 1 || r > 9) continue;
        const q = t.project(p.getX(k), p.getZ(k)); if (Math.abs(q.s - s) > 4 || Math.abs(q.d - d) > 0.5) continue; // another stretch of the lap is nearer
        const y = vergeHeight(t, data, p.getX(k), p.getZ(k)); if (y < -1e8) continue; n++; worst = Math.max(worst, Math.abs(y - p.getY(k)));
      }
    }
    expect(n).toBeGreaterThan(100); expect(worst).toBeLessThan(0.5);
  });
});

describe('the photographs the scenery is made of', () => {
  const names = () => readdirSync(shots).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));
  it('are all there, all used, and light enough to load', () => {
    const used = new Set(['ground', 'walls', 'crowd', 'crowd-dye']);
    for (const def of CIRCUITS) { const all = new Set(['ground', 'walls', 'crowd', 'crowd-dye', SKY_OF[def.theme] ?? 'sky-fair', ...plantPhotos(def.theme)]); let sum = 0; for (const n of all) { expect(existsSync(`${shots}${n}.webp`), n).toBe(true); sum += kb(n); used.add(n); } expect(sum, def.id).toBeLessThan(2048); }
    expect(names().filter((n) => !used.has(n))).toEqual([]);
  });
  it('are credited, every one of them', () => {
    const list = readFileSync(root + 'tools/photo/fetch.py', 'utf8').split('"""')[3].trim().split('\n').map((l) => l.split(' ')[0]), page = readFileSync(root + 'public/credits.html', 'utf8');
    expect(list.length).toBeGreaterThan(20); for (const a of list) expect(page, a).toContain(`polyhaven.com/a/${a}"`);
  });
  it('may fail to load without the race failing with them', async () => {
    vi.stubGlobal('Image', class { onerror?: () => void; set src(_: string) { queueMicrotask(() => this.onerror?.()); } });
    expect(await photo('ground')).toBeNull(); expect(await relief('walls', 3, 8)).toBeNull();
    const t = await surfaceTexture(64), d = t.image.data as Uint8Array; for (const l of [Surf.Brick, Surf.Concrete, Surf.Metal]) expect(new Set(d.subarray(l * 64 * 64 * 4, (l + 1) * 64 * 64 * 4)).size, `layer ${l}`).toBeGreaterThan(4);
  });
});

describe('the colours of the race', () => {
  const luma = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  it('leave what the loading film shares with it alone', () => {
    const before = JSON.stringify(PALETTES); for (const def of CIRCUITS) { const r = racePalette(def.theme), p = PALETTES[def.theme]; expect(luma(r.grassA)).toBeCloseTo(luma(p.grassA), 5); expect(luma(r.grassB)).toBeCloseTo(luma(p.grassB), 5); }
    expect(JSON.stringify(PALETTES)).toBe(before);
    for (const f of readdirSync(root + 'src/film', { recursive: true }) as string[]) if (f.endsWith('.ts')) expect(readFileSync(`${root}src/film/${f}`, 'utf8'), f).not.toMatch(/raceLook|render\/photo/);
  });
});
