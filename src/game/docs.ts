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
let retired = false, unavailable = false;
/** Fence late pagehide, async race saves and sync replies from an old Game. */
export function retire() { retired = true; }
export function watchDriver(onChange: () => void) {
  // Also catches older clients and browsers without Web Locks.
  window.addEventListener('storage', e => {
    if (retired || e.storageArea !== localStorage || (e.key !== null && e.key !== NS + 'account' && e.key !== NS + INDEX)) return;
    retire();
    onChange();
  });
}
export function canExchange() { return !retired && !unavailable; }
export function useShelf(s: Shelf) { guest = null; shelf = s; retired = unavailable = false; vault = null; held.clear(); }
/** the drawer that survives a crash (vault.ts), and documents that are only in there so far */
let vault: Vault | null = null; const held = new Map<string, Copy>();

/** what belongs to the driver and may follow them to another device. The rest (picture quality, camera, keys) belongs to the machine */
export const TRAVELS = ['career', 'story', 'player', 'ui'];
export const travels = (key: string) => TRAVELS.includes(key) || key.startsWith('tt/') || key.startsWith('race/');

// A guest has no crash drawer. Even deleted documents and their stamps stay
// in memory. Keep any pre-account save untouched until an owner is chosen.
let guest: { disk: Shelf; vault: Vault | null; old: Doc[] } | null = null;
const deviceKey = (k: string) => ['settings','keys','camera','loading'].includes(k);
export function beginGuest() {
  if (guest || load('account')) return;
  const disk = shelf, ram = memoryShelf();
  guest = { disk, vault, old: canExchange() ? pack() : [] };
  const store = (k: string) => deviceKey(k) ? disk : ram;
  shelf = {
    get: k => store(k).get(k), set: (k,v) => store(k).set(k,v),
    remove: k => store(k).remove(k), keys: () => ram.keys(),
  };
  held.clear(); vault = null;
}

export function bindDriver(owner: object, signup = false): boolean {
  if (!guest) return save('account', owner);
  if (!canExchange()) return false;
  const { disk, old } = guest;
  const backup = signup ? 'archive' : 'unclaimed';
  const docs = pack(), keys = new Set([...old,...docs].map(d => d.key));
  // A new guest can have started beside an unclaimed legacy career. Its
  // original documents become kept history, never part of the new balance.
  const copies = [...keys].map(key => {
    const previous = old.find(d => d.key === key);
    const next = docs.find(d => d.key === key);
    return { key, data: next?.data ?? null, rev: (previous?.rev ?? 0)+1, at: Math.max(Date.now(), (previous?.at ?? 0)+1) };
  });
  try {
    if (disk.get('account')) return false;
    const before = [...keys, INDEX, 'season','school',backup,'account'].map(k => [k,disk.get(k)] as const);
    try {
      if (old.length) disk.set(backup, JSON.stringify(old.filter(d => d.data !== null)));
      for (const d of copies) {
        if (d.data === null) disk.remove(d.key); else disk.set(d.key,JSON.stringify(d.data));
      }
      disk.remove('season'); disk.remove('school');
      disk.set(INDEX,JSON.stringify(Object.fromEntries(copies.map(d => [d.key,{rev:d.rev,at:d.at}]))));
      disk.set('account',JSON.stringify(owner));
    } catch {
      for (const [k,v] of before) if (v === null) disk.remove(k);
      for (const [k,v] of before) if (v !== null) disk.set(k,v);
      return false;
    }
    shelf = disk; vault = guest.vault; guest = null;
    for (const d of copies) vault?.put(d.key,{text:disk.get(d.key),rev:d.rev,at:d.at});
    return true;
  } catch { return false; }
}

// A guest login must not silently upload a pre-existing, hidden legacy
// career into someone else's account. Offer it again after that login ends.
export function offerLegacy() {
  if (load('account') || !canExchange()) return;
  const docs = load<Doc[]>('unclaimed');
  if (!docs) return;
  for (const d of docs) if (!save(d.key,d.data)) return;
  forget('unclaimed');
}

export function load<T>(key: string): T | null { try { const h = held.get(key), v = h ? h.text : shelf.get(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; } }
const storedStamps = () => load<Record<string, Stamp>>(INDEX) ?? {};
const stamps = () => { const all = storedStamps(); for (const [k, h] of held) all[k] = { rev: h.rev, at: h.at }; return all; };
const watchers = new Set<(key: string, stamp: Stamp) => void>();
function put(key: string, data: unknown, stamp?: Stamp, light = false): boolean {
  if (retired) return false;
  try {
    const text = data === null || data === undefined ? null : JSON.stringify(data);
    const all = storedStamps(), previous = held.get(key) ?? all[key];
    const s = stamp ?? { rev: (previous?.rev ?? 0) + 1, at: Date.now() };
    // no room in there: then the first drawer has to do, slow as it is
    const lost = () => {
      const h = held.get(key);
      if (retired || h?.at !== s.at || h.rev !== s.rev) return;
      try {
        if (text !== null) shelf.set(key, text); else shelf.remove(key);
        shelf.set(INDEX, JSON.stringify({ ...storedStamps(), [key]: s }));
      } catch { /* neither has room */ }
    };
    // A failed career transaction must not reappear after recovery. Commit it to
    // the vault only after both the synchronous document and its stamp succeeded.
    const ledger = key === 'career' && !light;
    const prior = ledger ? shelf.get(key) : null;
    if (!ledger && vault && travels(key)) {
      // Until both shelf writes succeed, pack() must use the vault version,
      // including when a large checkpoint won't fit on the shelf.
      const copy = { text, rev: s.rev, at: s.at };
      held.set(key, copy);
      vault.put(key, copy, light ? lost : undefined);
      if (light) { for (const f of watchers) f(key, s); return true; }
    }
    if (text === null) shelf.remove(key); else shelf.set(key, text);
    if (!travels(key)) return true;
    // Never stamp a vault-only race as if its older localStorage copy were current.
    all[key] = { rev: s.rev, at: s.at };
    try { shelf.set(INDEX, JSON.stringify(all)); }
    catch {
      if (ledger) { if (prior === null) shelf.remove(key); else shelf.set(key, prior); }
      return false;
    }
    held.delete(key);
    if (ledger) vault?.put(key, { text, rev: s.rev, at: s.at });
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
  // An inaccessible vault might still contain the latest lap of an owned race.
  unavailable = true;
  if (!v) { unavailable = shelf === browserShelf && typeof indexedDB !== 'undefined'; return []; }
  const out: string[] = [];
  try {
    const mine = stamps(), there = new Map(await v.all()); vault = v;
    for (const [key, c] of there) {
      const m = mine[key];
      if (!travels(key) || (m && (m.at > c.at || (m.at === c.at && m.rev > c.rev)))) continue;
      // Older builds sometimes wrote the stamp of a vault-only checkpoint
      // alongside an older race. On an exact tie the vault has that checkpoint.
      if (m?.at === c.at && m.rev === c.rev && (!key.startsWith('race/') || shelf.get(key) === c.text)) continue;
      held.set(key, c); out.push(key);
    }
    // and the other way round, for everything from the time before there was a vault
    for (const key of shelf.keys().filter(travels)) { const m = mine[key] ?? { rev: 0, at: 0 }, c = there.get(key); if (!c || m.at > c.at) v.put(key, { text: shelf.get(key), rev: m.rev, at: m.at }); }
    unavailable = false;
  } catch { /* play from the shelf, but do not transfer ownership */ }
  return out;
}

/** After a verified upload only. Keep the owner until both stores are clean.
 * Removing local documents directly avoids sending deletions to the account. */
export async function clearDriver(confirmed: () => boolean): Promise<boolean> {
  if (!canExchange()) return false;
  await vault?.clear();
  try {
    if (!confirmed()) return false;
    // A queued vault write may have fallen back to the shelf while draining.
    const keys = [...shelf.keys().filter(travels), 'season', 'school', 'archive', INDEX, 'account'];
    const before = keys.map(key => [key, shelf.get(key)] as const);
    try {
      for (const key of keys) shelf.remove(key);
    } catch {
      for (const [key, value] of before) if (value !== null) shelf.set(key, value);
      return false;
    }
    held.clear();
    return true;
  } finally {
    // On a failed cleanup keep the crash copy of any vault-only race.
    if (!retired) for (const [key, copy] of held) vault?.put(key, copy);
  }
}

// ───────────────────────── for a second copy somewhere else
export function onWrite(f: (key: string, stamp: Stamp) => void): () => void { watchers.add(f); return () => watchers.delete(f); }
/** the documents that travel, or those of them written after `since` (ms) */
export function pack(since = -1): Doc[] {
  const all = stamps(), keys = new Set([...shelf.keys().filter(travels), ...held.keys(), ...Object.keys(all).filter(travels)]);
  return [...keys].map((key) => ({ key, rev: all[key]?.rev ?? 0, at: all[key]?.at ?? 0, data: load(key) })).filter((d) => d.at > since || (since < 0 && d.data !== null));
}
/** takes over every document that is newer than the one here; returns their names. The caller reloads what it has in memory */
export function unpack(docs: Doc[]): string[] {
  const out: string[] = [];
  for (const d of docs) { const mine = stamps()[d.key]; if (!travels(d.key) || (mine && (mine.at > d.at || (mine.at === d.at && mine.rev >= d.rev)))) continue; if (put(d.key, d.data, d)) out.push(d.key); }
  return out;
}
