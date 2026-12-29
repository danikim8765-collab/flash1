/**
 * Everything the game remembers, as named JSON documents.
 *
 * The game reads and writes at once, on this device, and never waits for anybody. A server can only ever be a second copy of the same
 * documents, so whoever adds one needs nothing but the three functions at the end: `onWrite` tells what has just changed, `pack` hands
 * over documents with their stamps, `unpack` takes documents from elsewhere and keeps the newer of the two. See docs/SAVES.md.
 */
import type { Copy, Vault } from './vault';

const NS = 'flash-one/', INDEX = 'index';

/** where the texts are kept: the browser, or a Map in tests */
export interface Shelf { get(key: string): string | null; set(key: string, text: string): void; remove(key: string): void; keys(): string[] }
export interface Stamp { /** goes up by one with every write */ rev: number; /** ms since 1970 */ at: number }
export interface Doc extends Stamp { key: string; /** null = deleted */ data: unknown }

export const browserShelf: Shelf = {
  get: (k) => localStorage.getItem(NS + k), set: (k, t) => localStorage.setItem(NS + k, t), remove: (k) => localStorage.removeItem(NS + k),
  keys: () => Object.keys(localStorage).filter((k) => k.startsWith(NS)).map((k) => k.slice(NS.length)),
};
export const memoryShelf = (m = new Map<string, string>()): Shelf => ({ get: (k) => m.get(k) ?? null, set: (k, t) => void m.set(k, t), remove: (k) => void m.delete(k), keys: () => [...m.keys()] });
let shelf = browserShelf;
export function useShelf(s: Shelf) { shelf = s; vault = null; held.clear(); }
/** the drawer that survives a crash (vault.ts), and documents that are only in there so far */
let vault: Vault | null = null; const held = new Map<string, Copy>();

/** what belongs to the driver and may follow them to another device. The rest (picture quality, camera, keys) belongs to the machine */
export const TRAVELS = ['career', 'story', 'player', 'ui'];
export const travels = (key: string) => TRAVELS.includes(key) || key.startsWith('tt/') || key.startsWith('race/');

export function load<T>(key: string): T | null { try { const h = held.get(key), v = h ? h.text : shelf.get(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; } }
const stamps = () => { const all = load<Record<string, Stamp>>(INDEX) ?? {}; for (const [k, h] of held) all[k] = { rev: h.rev, at: h.at }; return all; };
const watchers = new Set<(key: string, stamp: Stamp) => void>();
function put(key: string, data: unknown, stamp?: Stamp, light = false): boolean {
  try {
    const text = data === null || data === undefined ? null : JSON.stringify(data), all = stamps(), s = stamp ?? { rev: (all[key]?.rev ?? 0) + 1, at: Date.now() };
    // no room in there: then the first drawer has to do, slow as it is
    const lost = () => { if (held.get(key)?.at === s.at) try { if (text !== null) shelf.set(key, text); shelf.set(INDEX, JSON.stringify(stamps())); } catch { /* neither has room */ } };
    // A failed career transaction must not reappear after recovery. Commit it to
    // the vault only after both the synchronous document and its stamp succeeded.
    const ledger = key === 'career' && !light;
    const prior = ledger ? shelf.get(key) : null;
    if (!ledger && travels(key)) vault?.put(key, { text, rev: s.rev, at: s.at }, light ? lost : undefined);
    if (light && vault) { held.set(key, { text, rev: s.rev, at: s.at }); for (const f of watchers) f(key, s); return true; }
    if (!ledger) held.delete(key);
    if (text === null) shelf.remove(key); else shelf.set(key, text);
    if (!travels(key)) return true;
    all[key] = { rev: s.rev, at: s.at };
    try { shelf.set(INDEX, JSON.stringify(all)); }
    catch {
      if (ledger) { if (prior === null) shelf.remove(key); else shelf.set(key, prior); }
      return false;
    }
    if (ledger) { held.delete(key); vault?.put(key, { text, rev: s.rev, at: s.at }); }
    if (!stamp) for (const f of watchers) f(key, s);
    return true;
  } catch { return false; /* storage full or blocked: play on without saving */ }
}
/** false when there was no room or no permission */
export const save = (key: string, data: unknown) => put(key, data);
export const forget = (key: string) => put(key, null);
/** for what is written again and again: straight to the drawer that keeps it, without making the other one slow */
export const saveOften = (key: string, data: unknown) => put(key, data, undefined, true);

/** Once, before anything is read: whatever the vault has that is newer than what lies on the shelf was lost in a crash, and comes back. */
export async function recover(v: Vault | null): Promise<string[]> {
  if (!v) return []; const out: string[] = [];
  try {
    const mine = stamps(), there = new Map(await v.all()); vault = v;
    for (const [key, c] of there) { const m = mine[key]; if (!travels(key) || (m && (m.at > c.at || (m.at === c.at && m.rev >= c.rev)))) continue; held.set(key, c); out.push(key); }
    // and the other way round, for everything from the time before there was a vault
    for (const key of shelf.keys().filter(travels)) { const m = mine[key] ?? { rev: 0, at: 0 }, c = there.get(key); if (!c || m.at > c.at) v.put(key, { text: shelf.get(key), rev: m.rev, at: m.at }); }
  } catch { /* unreadable: the shelf has its own copy */ }
  return out;
}

// ───────────────────────── for a second copy somewhere else
export function onWrite(f: (key: string, stamp: Stamp) => void): () => void { watchers.add(f); return () => watchers.delete(f); }
/** the documents that travel, or those of them written after `since` (ms) */
export function pack(since = -1): Doc[] {
  const all = stamps(), keys = new Set([...shelf.keys().filter(travels), ...held.keys(), ...Object.keys(all)]);
  return [...keys].map((key) => ({ key, rev: all[key]?.rev ?? 0, at: all[key]?.at ?? 0, data: load(key) })).filter((d) => d.at > since || (since < 0 && d.data !== null));
}
/** takes over every document that is newer than the one here; returns their names. The caller reloads what it has in memory */
export function unpack(docs: Doc[]): string[] {
  const out: string[] = [];
  for (const d of docs) { const mine = stamps()[d.key]; if (!travels(d.key) || (mine && (mine.at > d.at || (mine.at === d.at && mine.rev >= d.rev)))) continue; if (put(d.key, d.data, d)) out.push(d.key); }
  return out;
}
