import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEAMS } from '../src/data/teams';
import { paintPrints } from '../src/film/garage';
import { DecalAtlas } from '../src/render/engine/decals';
import { type Atlas, addCommonTiles, addThemeTiles } from '../src/render/scenery/atlas';
import { CIRCUITS, YARD } from '../src/track/circuits';
import { Track } from '../src/track/track';

const HANGUL = /[\u3131-\u318e\uac00-\ud7a3]/;
/** a canvas that draws nothing and remembers what was written */
function paper() {
  const said: string[] = [], g: Record<string, unknown> = {};
  const ctx = new Proxy(g, { get: (o, k: string) => (k in o ? o[k] : k === 'fillText' || k === 'strokeText' ? (s: string) => { said.push(s); } : k === 'measureText' ? () => ({ width: 1 }) : /^create|^getImageData/.test(k) ? () => ({ addColorStop() {}, data: [] }) : () => {}), set: (o, k: string, v) => { o[k] = v; return true; } });
  return { said, ctx: ctx as unknown as CanvasRenderingContext2D };
}

beforeAll(() => { vi.stubGlobal('Path2D', class {}); });
afterAll(() => { vi.unstubAllGlobals(); });

/** Hangul where it belongs: on the boards of circuits in Korea, and on what belongs to the team from Korea */
describe('what is written along the road', () => {
  const docs: ReturnType<typeof paper>[] = [];
  beforeAll(() => { vi.stubGlobal('document', { createElement: () => { const p = paper(); docs.push(p); return { width: 0, height: 0, getContext: () => p.ctx, addEventListener() {} }; } }); });
  it.each([...CIRCUITS, YARD])('$id', (def) => {
    const tiles = new Map<string, string[]>(), a = { add: (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => { const p = paper(); draw(p.ctx, w, h); tiles.set(key, p.said); } } as unknown as Atlas, t = new Track(def);
    addCommonTiles(a, t.corners, def, t.pitLimitKmh); addThemeTiles(a, def.theme); docs.length = 0; new DecalAtlas(t, 1); expect(docs.length).toBeGreaterThan(0); tiles.set('road', docs.flatMap((d) => d.said));
    const ko = [...tiles].filter(([, said]) => said.some((s) => HANGUL.test(s))).map(([k]) => k), own = ['team-mirae', 'bay-mirae'], korea = ['beodeul', 'hanbit', 'yard'].includes(def.id);
    expect([...tiles.values()].flat().length).toBeGreaterThan(60); expect(tiles.get('title')!.length).toBe(2); expect(tiles.get('ad2')!.length).toBeGreaterThan(1);
    if (korea) for (const k of ['ad2', 'title', 'road', ...own]) expect(ko, k).toContain(k); else expect(ko.sort()).toEqual([...own].sort());
  });
});

describe('what is written in the garage of the loading film', () => {
  it.each(TEAMS)('$id', (team) => {
    const t = new Track(CIRCUITS.find((c) => c.id === 'beodeul')!), p = paper(); paintPrints(p.ctx as unknown as OffscreenCanvasRenderingContext2D, 1, [{ team, seat: 0 }, { team, seat: 1 }], team, t);
    const ko = p.said.filter((s) => HANGUL.test(s)), mirae = TEAMS.find((q) => q.id === 'mirae')!; expect(p.said.length).toBeGreaterThan(20); expect(p.said.join(' ')).toContain(team.name);
    // the other teams' garages have the board of the Korean team down the lane, and nothing else in Hangul
    if (team === mirae) { for (const d of team.drivers) expect(ko.some((s) => s.includes(d.nameKo))).toBe(true); expect(ko).toContain(team.motto); } else expect([...new Set(ko)]).toEqual([mirae.nameKo]);
  });
});
