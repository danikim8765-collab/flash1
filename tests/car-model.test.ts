import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { PARTS, SLOTS, partsOf } from '../src/data/parts';
import { TEAMS, isKorean } from '../src/data/teams';
import { buildBody } from '../src/render/car/body';
import { FRONT_WINGS } from '../src/render/car/front-wings';
import { ASSEMBLIES, HeroParts, WHEELS, stockFit, type AssemblyId, type Fit } from '../src/render/car/hero';
import { PICKUP, exit } from '../src/render/car/hero/chassis';
import { wheel } from '../src/render/car/hero/wheel';
import { MONO, POD } from '../src/render/car/shape';
import { paintTeam } from '../src/render/car/livery';
import type { MeshData } from '../src/render/car/mesh';

/** vertices, triangles and a fingerprint of the places: models 0, 1, 2 */
const MARKS = ['15007 18084 16d3dcfe56', '5107 5082 a0ef19120b', '785 656 99732eafb2'];
const tris = (d: MeshData) => d.index.length / 3, fit = (q: Partial<Fit> = {}): Fit => ({ ...stockFit(), ...q });
const box = (ds: MeshData[]) => { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const d of ds) for (let i = 0; i < d.position.length; i++) { lo[i % 3] = Math.min(lo[i % 3], d.position[i]); hi[i % 3] = Math.max(hi[i % 3], d.position[i]); } return { lo, hi }; };
const outer = new HeroParts().fit(fit()), all = new HeroParts().fit(fit(), true);

describe('the close-up car', () => {
  it('comes apart into every piece a screen wants to show, each with a name and a way off the car', () => {
    const ids = ASSEMBLIES.map((a) => a.id); expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['frontWing', 'nose', 'cover', 'podL', 'podR', 'floor', 'rearWing', 'armFL', 'armFR', 'armRL', 'armRR', 'engine', 'battery', 'cooling'] as AssemblyId[]) expect(ids).toContain(id);
    for (const a of [...ASSEMBLIES, ...WHEELS]) { expect(a.name).toMatch(/[가-힣]/); expect(a.pull).toHaveLength(3); }
    expect(WHEELS).toHaveLength(4);
  });
  it('makes sound meshes of them', () => {
    for (const [id, d] of [...all, ['wheel', wheel(.15)] as const, ['wheel2', wheel(.19)] as const]) {
      const n = d.position.length / 3; expect(tris(d), id).toBeGreaterThan(500); let bad = 0;
      for (const v of d.position) if (!Number.isFinite(v)) bad++; for (const i of d.index) if (i >= n) bad++;
      for (let i = 0; i < n; i++) { const l = Math.hypot(d.normal[i * 4], d.normal[i * 4 + 1], d.normal[i * 4 + 2]) / 32767; if (l < .97 || l > 1.03) bad++; }
      expect(bad, id).toBe(0);
    }
  });
  it('keeps what the covers hide to itself until they come off', () => {
    const inner = ASSEMBLIES.filter((a) => a.inner).map((a) => a.id); expect(inner).toEqual(['battery', 'engine']);
    for (const id of inner) { expect(outer.has(id)).toBe(false); expect(all.has(id)).toBe(true); }
  });
  it('is as big as the car that races', () => {
    const a = box([...outer].filter(([id]) => !ASSEMBLIES.find((q) => q.id === id)!.hub).map((q) => q[1])), b = box([buildBody(0)]);
    // thin things may stand out a little: the antenna on top, the lip of a wing
    for (let k = 0; k < 3; k++) { expect(Math.abs(a.lo[k] - b.lo[k]), `low ${k}`).toBeLessThan(.04); expect(Math.abs(a.hi[k] - b.hi[k]), `high ${k}`).toBeLessThan(k === 1 ? .12 : .04); }
  });
  it('bolts the arms to the skin of the tub, not to the air beside it', () => {
    for (const [a, c] of PICKUP) { const p = exit(a, c); let near = 1; for (let t = 0; t <= 4; t += .01) for (let z = -.04; z <= .04; z += .002) { const q = MONO.at(p[2] + z, t); near = Math.min(near, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])); } expect(near, `arm at ${a}`).toBeLessThan(.004); }
  });
  it('leaves room under the sidepods for what lies there', () => {
    // half width of the pod, looked up every 4 mm
    const memo = new Map<string, number>(), width = (z0: number, y0: number) => {
      const a = Math.round(z0 * 250), c = Math.round(y0 * 250), key = a + ' ' + c, had = memo.get(key); if (had !== undefined) return had;
      const z = a / 250, y = c / 250; let w = -1, q = POD.at(z, 0); for (let k = 1; k <= 140; k++) { const r = POD.at(z, k / 20); if ((q[1] - y) * (r[1] - y) <= 0 && q[1] !== r[1]) w = Math.max(w, q[0] + (r[0] - q[0]) * (y - q[1]) / (r[1] - q[1])); q = r; } memo.set(key, w); return w;
    };
    const p = new HeroParts(); for (let v = 0; v < 5; v++) for (const [id, d] of p.fit(fit({ battery: v }), true)) if (id === 'cooling' || id === 'battery') {
      let out = 0; for (let i = 0; i < d.position.length; i += 3) { const z = d.position[i + 2], w = width(z, d.position[i + 1]); if (z < 0 && z > -1.4 && w > 0) out = Math.max(out, Math.abs(d.position[i]) - w); } expect(out, `${id} ${v}`).toBeLessThan(.001);
    }
  });
  it('makes again only what a new part changes', () => {
    const p = new HeroParts(); p.fit(fit(), true); expect(p.fit(fit(), true).size).toBe(0);
    for (const s of SLOTS) { const want = ASSEMBLIES.filter((a) => a.slots.includes(s)).map((a) => a.id).sort(); expect(want.length, s).toBeGreaterThan(0); expect([...p.fit(fit({ [s]: 1 }), true).keys()].sort(), s).toEqual(want); p.fit(fit(), true); }
    expect(ASSEMBLIES.filter((a) => a.slots.includes('front')).map((a) => a.id)).toEqual(['frontWing']);
  });
  it('shows every part of the shop in a shape of its own', () => {
    const p = new HeroParts(), seen = new Map<string, Set<string>>();
    for (let v = 0; v < 5; v++) for (const [id, d] of p.fit(fit(Object.fromEntries(SLOTS.map((s) => [s, v]))), true)) { const c = createHash('md5'); for (const a of Object.values(d)) if (ArrayBuffer.isView(a)) c.update(new Uint8Array(a.buffer)); const h = c.digest('hex'); (seen.get(id) ?? seen.set(id, new Set()).get(id)!).add(h); }
    for (const [s, id] of Object.entries({ front: 'frontWing', rear: 'rearWing', susp: 'armFL', engine: 'engine', battery: 'battery', brake: 'brakeFL' })) expect(seen.get(id)!.size, s).toBe(partsOf(s as typeof SLOTS[number]).length);
    expect(PARTS.length).toBe(SLOTS.length * 5);
  });
  it('takes a new front wing from its entry in front-wings.ts alone', () => {
    const have = FRONT_WINGS.length, w = FRONT_WINGS[2]; FRONT_WINGS.push({ ...w, flare: .06, canards: 1 });
    try { const p = new HeroParts(); p.fit(fit()); const got = p.fit(fit({ front: have })); expect([...got.keys()]).toEqual(['frontWing']); const b = box([got.get('frontWing')!]); expect(b.hi[0]).toBeLessThan(1.02); expect(b.lo[1]).toBeGreaterThan(.02); } finally { FRONT_WINGS.length = have; }
  });
  it('stays within what a tablet draws', () => {
    for (let v = 0; v < 5; v++) { const k = new HeroParts().fit(fit(Object.fromEntries(SLOTS.map((s) => [s, v])))); let n = 0; for (const d of k.values()) n += tris(d); expect(n, `kit ${v}`).toBeLessThan(190000); }
    for (const hw of [.15, .19]) expect(tris(wheel(hw))).toBeLessThan(17000);
  }, 20000);
});

describe('the car that races', () => {
  it('has its vertices in the order its light was baked in', () => {
    // ao-data.ts goes by vertex number. Changed on purpose: bake again (bake.ts) and put the new numbers here
    const mark = (l: 0 | 1 | 2) => { const d = buildBody(l); return `${d.position.length / 3} ${tris(d)} ${createHash('md5').update(Int16Array.from(d.position, (v) => Math.round(v * 4000))).digest('hex').slice(0, 10)}`; };
    expect([mark(0), mark(1), mark(2)]).toEqual(MARKS);
  });
});

describe('what is written on the cars', () => {
  it('is in Hangul on the Korean team only', () => {
    vi.stubGlobal('DOMMatrix', class { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; constructor(v?: number[]) { if (v) [this.a, this.b, this.c, this.d, this.e, this.f] = v; } multiply() { return this; } translate() { return this; } scale() { return this; } });
    vi.stubGlobal('Path2D', class {});
    try {
      for (const bare of [false, true]) for (const t of TEAMS) {
        const said: string[] = [], c: unknown = new Proxy({ canvas: { width: 1024, height: 1024 } } as Record<string | symbol, unknown>, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : k === 'fillText' || k === 'strokeText' ? (s: string) => said.push(s) : () => ({ addColorStop() {} })), set: (o, k, v) => { o[k] = v; return true; } });
        paintTeam(c as CanvasRenderingContext2D, 1024, t, [t.drivers[0], t.drivers[1]], bare); expect(said.length, t.id).toBeGreaterThan(5); expect(said.some((s) => /[가-힣]/.test(s)), t.id).toBe(isKorean(t));
      }
    } finally { vi.unstubAllGlobals(); }
    // what every car carries, whoever it belongs to: no Hangul in the strings (the names of the assemblies are for a screen)
    const dir = new URL('../src/render/car/hero/', import.meta.url); for (const f of readdirSync(dir)) if (f !== 'index.ts') expect(readFileSync(new URL(f, dir), 'utf8'), f).not.toMatch(/[가-힣]/);
  });
});
