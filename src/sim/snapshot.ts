/**
 * A running race as text, and back again. The race is a web of plain objects, so nobody has to list what belongs to it: `capture` walks
 * through everything that can be reached from the roots, `restore` walks through a race freshly built from the same configuration in the
 * same order and writes the old values over the new ones. What never changes (the track, the configuration, drivers) is known by name.
 */
import { aiField } from './ai/field';
import { StintMath } from './ai/strategy';
import { DamageModel } from './damage';
import { GW, type Ground } from './ground';
import { RaceSession } from './session';

/** goes up when an old snapshot can no longer be continued */
export const SNAP = 1;
type Shape = string[];
export interface Snapshot { v: number; shapes: Shape[]; roots: unknown[]; }
/** how a value is written: numbers, strings, booleans, null as they are; everything else as a list that starts with what it is */
type Coded = number | string | boolean | null | [tag: string | number, ...rest: unknown[]];

const ARRAYS = { f4: Float32Array, f8: Float64Array, i1: Int8Array, i2: Int16Array, i4: Int32Array, u1: Uint8Array, u2: Uint16Array, u4: Uint32Array } as const;
type Typed = InstanceType<(typeof ARRAYS)[keyof typeof ARRAYS]>;
const tagOf = (a: Typed) => (Object.keys(ARRAYS) as (keyof typeof ARRAYS)[]).find((k) => a instanceof ARRAYS[k])!;

export const toText = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x6000) s += String.fromCharCode(...b.subarray(i, i + 0x6000)); return btoa(s); };
export const toBytes = (s: string) => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return b; };

/** objects both races have anyway */
function known(s: RaceSession): object[] {
  return [s, s.track, s.config, s.events, aiField(s).lines, s.ground, ...s.cars.flatMap((c) => [c.driver, c.team])];
}
/** what is left out is either worked out anew at every step or kept elsewhere */
const LEFT_OUT: [new (...a: never[]) => object, Set<string>][] = [
  [RaceSession, new Set(['events', 'track', 'config', 'ground', 'env', 'damage', 'marks', 'refLap', 'curLap', 'math', 'smp', 'tutor', 'weather'])],
  [DamageModel, new Set(['log', 'next', 'base', 'smp', 'cor', 'events', 'track', 'cars'])],
];
const CAR = new Set(['driver', 'team', 'rim', 'fit']), NONE = new Set<string>();
const omit = (o: object) => LEFT_OUT.find(([c]) => o instanceof c)?.[1] ?? ('wingDamage' in o && 'driver' in o ? CAR : NONE);
const still = (o: object) => o instanceof StintMath;
const roots = (s: RaceSession, more: object[]): object[] => [...s.cars, ...s.vehicles, ...s.drivers.filter((d) => !!d), aiField(s), s.weather, s.damage, ...more];

export function capture(s: RaceSession, more: object[] = []): Snapshot {
  const shapes: Shape[] = [], index = new Map<string, number>(), ids = new Map<object, number>(); let count = 0;
  known(s).forEach((o, i) => ids.set(o, -1 - i));
  const write = (v: unknown): Coded | undefined => {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : ['#', String(v)];
    if (typeof v !== 'object') return v === undefined ? ['?'] : undefined;
    const id = ids.get(v); if (id !== undefined) return ['=', id];
    if (still(v)) return undefined;
    ids.set(v, count++);
    if (ArrayBuffer.isView(v)) { const a = v as Typed; return ['b', tagOf(a), toText(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))]; }
    if (Array.isArray(v)) return ['a', ...v.map(write)];
    if (v instanceof Map) return ['m', ...[...v].map(([k, q]) => [k, write(q)])];
    return ['', ...fields(v as Record<string, unknown>)];
  };
  // [number of its shape, value, value, ...]
  const fields = (o: Record<string, unknown>): unknown[] => {
    const skip = omit(o), keys: string[] = [], vals: unknown[] = [];
    for (const k of Object.keys(o)) { if (skip.has(k)) continue; const v = write(o[k]); if (v !== undefined) { keys.push(k); vals.push(v); } }
    const key = keys.join(); let i = index.get(key); if (i === undefined) { index.set(key, (i = shapes.length)); shapes.push(keys); }
    return [i, ...vals];
  };
  const list = roots(s, more).map((o) => write(o)), own = fields(s as unknown as Record<string, unknown>);
  return { v: SNAP, shapes, roots: [...list, own, write(s.book())] };
}

/** `s` and `more` have just been built from the same configuration. Throws when the two do not fit together. */
export function restore(s: RaceSession, snap: Snapshot, more: object[] = []) {
  if (snap.v !== SNAP) throw new Error('snapshot of another version');
  const ids = new Map<number, object>(); let count = 0; known(s).forEach((o, i) => ids.set(-1 - i, o));
  const read = (c: Coded, live: unknown): unknown => {
    if (!Array.isArray(c)) return c;
    const [tag, ...q] = c;
    if (tag === '#') return Number(q[0]);
    if (tag === '?') return undefined;
    if (tag === '=') { const o = ids.get(q[0] as number); if (!o) throw new Error('snapshot: lost reference'); return o; }
    const id = count++;
    if (tag === 'b') {
      const T = ARRAYS[q[0] as keyof typeof ARRAYS], b = toBytes(q[1] as string), a = new T(b.buffer);
      if (live instanceof T && live.length === a.length) { (live as Float32Array).set(a as Float32Array); ids.set(id, live); return live; }
      ids.set(id, a); return a;
    }
    if (tag === 'a') {
      const a = Array.isArray(live) ? live : []; ids.set(id, a);
      const was = a.slice(); a.length = q.length; for (let i = 0; i < q.length; i++) a[i] = read(q[i] as Coded, was[i]); return a;
    }
    if (tag === 'm') { const m = live instanceof Map ? live : new Map(); ids.set(id, m); m.clear(); for (const [k, v] of q as [unknown, Coded][]) m.set(k, read(v, undefined)); return m; }
    const o = live && typeof live === 'object' && !Array.isArray(live) ? live : {};
    ids.set(id, o); fill(o as Record<string, unknown>, q); return o;
  };
  const fill = (o: Record<string, unknown>, q: unknown[]) => {
    const keys = snap.shapes[q[0] as number];
    keys.forEach((k, i) => {
      const was = o[k], now = read(q[i + 1] as Coded, was);
      if (now !== was) o[k] = now;
    });
  };
  const list = roots(s, more), n = snap.roots.length - 2; if (list.length !== n) throw new Error('snapshot of another field');
  list.forEach((o, i) => { if (read(snap.roots[i] as Coded, o) !== o) throw new Error('snapshot: shape'); });
  fill(s as unknown as Record<string, unknown>, snap.roots[n] as unknown[]);
  s.reopen(read(snap.roots[n + 1] as Coded, undefined) as ReturnType<RaceSession['book']>);
  s.damage.settle();
}

// ───────────────────────── the ground: a big picture, so it is kept apart, coarser and squeezed
/** rubber, crumbs, soil and swept water, one after the other, every second row; 0..63 */
function groundBytes(g: Ground): Uint8Array {
  const rows = Math.ceil(g.n / 2), out = new Uint8Array(rows * GW * 4); let p = 0;
  for (const a of [g.rub, g.crumb, g.soil, g.swept]) for (let i = 0; i < g.n; i += 2) for (let k = 0, o = i * GW, e = Math.min(i + 1, g.n - 1) * GW; k < GW; k++) out[p++] = Math.round(((a[o + k] + a[e + k]) / 2) * 63);
  return out;
}
const pipe = async (b: Uint8Array, t: GenericTransformStream) => new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(t as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
export const packGround = async (g: Ground) => toText(await pipe(groundBytes(g), new CompressionStream('deflate-raw')));
export async function unpackGround(g: Ground, text: string) {
  const b = await pipe(toBytes(text), new DecompressionStream('deflate-raw')), rows = Math.ceil(g.n / 2); if (b.length !== rows * GW * 4) return false;
  let p = 0; for (const a of [g.rub, g.crumb, g.soil, g.swept]) for (let i = 0; i < g.n; i += 2, p += GW) for (let k = 0; k < GW; k++) { const v = b[p + k] / 63; a[i * GW + k] = v; if (i + 1 < g.n) a[(i + 1) * GW + k] = v; }
  g.rev++; return true;
}
