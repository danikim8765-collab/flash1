/**
 * Everything the game remembers, as named JSON documents.
 *
 * The game reads and writes at once, on this device, and never waits for anybody. A server can only ever be a second copy of the same
 * documents, so whoever adds one needs nothing but the three functions at the end: `onWrite` tells what has just changed, `pack` hands
 * over documents with their stamps, `unpack` takes documents from elsewhere and keeps the newer of the two. See docs/SAVES.md.
 */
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
export function useShelf(s: Shelf) { shelf = s; }

/** what belongs to the driver and may follow them to another device. The rest (picture quality, camera, keys) belongs to the machine */
export const TRAVELS = ['career', 'story', 'player', 'ui'];
export const travels = (key: string) => TRAVELS.includes(key) || key.startsWith('tt/') || key.startsWith('race/');

export function load<T>(key: string): T | null { try { const v = shelf.get(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; } }
const stamps = () => load<Record<string, Stamp>>(INDEX) ?? {};
const watchers = new Set<(key: string, stamp: Stamp) => void>();
function put(key: string, data: unknown, stamp?: Stamp): boolean {
  try {
    if (data === null || data === undefined) shelf.remove(key); else shelf.set(key, JSON.stringify(data));
    if (!travels(key)) return true;
    const all = stamps(), s = stamp ?? { rev: (all[key]?.rev ?? 0) + 1, at: Date.now() }; all[key] = { rev: s.rev, at: s.at }; shelf.set(INDEX, JSON.stringify(all));
    if (!stamp) for (const f of watchers) f(key, s);
    return true;
  } catch { return false; /* storage full or blocked: play on without saving */ }
}
/** false when there was no room or no permission */
export const save = (key: string, data: unknown) => put(key, data);
export const forget = (key: string) => put(key, null);

// ───────────────────────── for a second copy somewhere else
export function onWrite(f: (key: string, stamp: Stamp) => void): () => void { watchers.add(f); return () => watchers.delete(f); }
/** the documents that travel, or those of them written after `since` (ms) */
export function pack(since = -1): Doc[] {
  const all = stamps(), keys = new Set([...shelf.keys().filter(travels), ...Object.keys(all)]);
  return [...keys].map((key) => ({ key, rev: all[key]?.rev ?? 0, at: all[key]?.at ?? 0, data: load(key) })).filter((d) => d.at > since || (since < 0 && d.data !== null));
}
/** takes over every document that is newer than the one here; returns their names. The caller reloads what it has in memory */
export function unpack(docs: Doc[]): string[] {
  const out: string[] = [];
  for (const d of docs) { const mine = stamps()[d.key]; if (!travels(d.key) || (mine && (mine.at > d.at || (mine.at === d.at && mine.rev >= d.rev)))) continue; if (put(d.key, d.data, d)) out.push(d.key); }
  return out;
}
