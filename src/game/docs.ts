/**
 * Everything the game remembers, as named JSON documents.
 *
 * The game reads and writes at once, on this device, and never waits for anybody. A server can only ever be a second copy of the same
 * documents, so whoever adds one needs nothing but the three functions at the end: `onWrite` tells what has just changed, `pack` hands
 * over documents with their stamps, `unpack` takes documents from elsewhere and keeps the newer of the two. See docs/SAVES.md.
 */
import type { Copy, Ownership, Vault } from './vault';

const NS = 'flash-one/', INDEX = 'index';

/** where the texts are kept: the browser, or a Map in tests */
export interface Shelf { get(key: string): string | null; set(key: string, text: string): void; remove(key: string): void; keys(): string[] }
export interface Stamp extends Ownership { /** goes up by one with every write */ rev: number; /** ms since 1970 */ at: number }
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
    if (retired || e.storageArea !== localStorage || (e.key !== null && e.key !== NS + 'account' && e.key !== NS + path(INDEX))) return;
    retire();
    onChange();
  });
}
// A storage event is asynchronous. Recheck the pointer before using an
// in-memory game or a sync response with credentials read from another tab.
function sameDriver() {
  try {
    const st = JSON.parse((guest?.disk ?? shelf).get('account') ?? 'null') as Driver | null;
    return st ? st.id === ownerId && (st.generation ?? 0) === generation : !ownerId;
  } catch { return false; }
}
export function canExchange() { return !retired && !unavailable && sameDriver(); }
export function useShelf(s: Shelf) {
  guest = null; shelf = s; retired = unavailable = false;
  vault = null; recovered.clear(); legacy = false;
  activate(load<Driver>('account'));
  if (!ownerId) {
    const index = storedStamps();
    generation = Object.values(index).find(m => m.ownerId === null)?.generation ?? 0;
    legacy = localKeys().some(k => index[k]?.ownerId === undefined);
  }
}
/** the drawer that survives a crash (vault.ts), and documents that are only in there so far */
let vault: Vault | null = null; const held = new Map<string, Copy>();

/** what belongs to the driver and may follow them to another device. The rest (picture quality, camera, keys) belongs to the machine */
export const TRAVELS = ['career', 'story', 'player', 'ui'];
export const travels = (key: string) => TRAVELS.includes(key) || key.startsWith('tt/') || key.startsWith('race/');

// Only the account pointer is shared. Publish it last, after preparing a complete
// generation. Old clients used unprefixed keys, which are also the guest area.
type Driver = { id: string; generation?: number };
const prefix = (id: string, generation: number) => 'driver/' + id + '/' + generation + '/';
const scoped = (key: string) => travels(key) || [INDEX, 'school', 'season'].includes(key);
let area = '', generation = 0, ownerId: string | null = null;
let recovered = new Map<string, Copy>();
let legacy = false;
export const needsConfirmation = () => guest ? pack().some(d => d.data !== null) : legacy;
export const driverId = () => ownerId;
const path = (key: string) => scoped(key) ? area + key : key;
const localKeys = () => shelf.keys().filter(k => k.startsWith(area)).map(k => k.slice(area.length)).filter(travels);
function activate(st: Driver | null) {
  ownerId = st?.id ?? null;
  generation = st?.generation ?? 0;
  area = st?.generation ? prefix(st.id, st.generation) : '';
  held.clear();
}
function readGuestIndex() {
  generation = Object.values(storedStamps()).find(m => m.ownerId === null)?.generation ?? 0;
  legacy = localKeys().length > 0 || !!shelf.get('school') || !!shelf.get('season');
}
function belongs(s: Ownership) {
  if (s.ownerId === undefined && s.generation === undefined) return !area;
  return s.ownerId === ownerId && s.generation === generation;
}

// A guest plays entirely in memory. A hidden disk save never goes into a
// different driver's history, even if the new guest signs up.
let guest: { disk: Shelf; vault: Vault | null } | null = null;
export function beginGuest() {
  if (guest || load('account')) return;
  const disk = shelf, ram = memoryShelf();
  guest = { disk, vault };
  const store = (k: string) => ['settings','keys','camera','loading'].includes(k) || k.startsWith('parked/') ? disk : ram;
  shelf = {
    get: k => store(k).get(k), set: (k,v) => store(k).set(k,v),
    remove: k => store(k).remove(k), keys: () => ram.keys(),
  };
  activate(null); vault = null;
}

// Called only with the immutable ID returned by a successful login. Never
// mix generations, and never expose a recovered account in the guest drawer.
function latestGeneration(disk: Shelf, id: string) {
  const root = 'driver/' + id + '/';
  const gens = [...disk.keys(), ...recovered.keys()].filter(k => k.startsWith(root))
    .map(k => Number(k.slice(root.length).split('/')[0])).filter(Number.isSafeInteger);
  return Math.max(0, ...gens);
}
export function recoveredDriver(id: string): Doc[] {
  const disk = guest?.disk ?? shelf, gen = latestGeneration(disk, id);
  if (!gen) return [];
  const base = prefix(id, gen);
  rollback(disk, base);
  const index: Record<string, Stamp> = JSON.parse(disk.get(base + INDEX) ?? '{}');
  const docs = new Map<string, Doc>();
  for (const [key, s] of Object.entries(index)) {
    if (travels(key) && s.ownerId === id && s.generation === gen)
      docs.set(key, { key, ...s, data: JSON.parse(disk.get(base + key) ?? 'null') });
  }
  for (const [name, c] of recovered) {
    const key = name.slice(base.length), m = docs.get(key);
    if (!name.startsWith(base) || !travels(key) || c.ownerId !== id || c.generation !== gen) continue;
    if (m && (m.at > c.at || (m.at === c.at && m.rev > c.rev))) continue;
    docs.set(key, { key, rev: c.rev, at: c.at, ownerId: id, generation: gen, data: JSON.parse(c.text ?? 'null') });
  }
  return [...docs.values()];
}

// A guest refund travels with its selected career. Its UUID does not change.
function documentText(key: string, data: unknown, id: string | null) {
  const career = data as { refund?: { id?: string; ownerId?: string | null } } | null;
  if (key === 'career' && id && career?.refund?.id && career.refund.ownerId === null)
    return JSON.stringify({ ...career, refund: { ...career.refund, ownerId: id } });
  return data == null ? null : JSON.stringify(data);
}

export function bindDriver(owner: Driver, docs = pack()): boolean {
  if (!canExchange() || !owner.id || docs.some(d => !travels(d.key) || (d.ownerId && d.ownerId !== owner.id))) return false;
  const disk = guest?.disk ?? shelf;
  try {
    const current = JSON.parse(disk.get('account') ?? 'null') as Driver | null;
    if (current && current.id !== owner.id) return false;
    if (current?.generation) return current.generation === owner.generation && save('account', owner);
    const gen = Math.max(Date.now(), latestGeneration(disk, owner.id) + 1, ...docs.map(d => (d.generation ?? 0) + 1));
    const base = prefix(owner.id, gen), index: Record<string, Stamp> = {};
    const copies = new Map<string, Copy>();
    const before = owner.generation;
    const consume = !guest && (!!current || !legacy || docs.some(d => !d.ownerId));
    const previousKeys = consume ? pack().map(d => d.key) : [];
    const previousCopies = previousKeys.filter(key => !recovered.has(key) || belongs(recovered.get(key)!));
    try {
      for (const { key, data, rev, at } of docs) {
        const stamp = { rev, at, ownerId: owner.id, generation: gen };
        const text = documentText(key, data, owner.id);
        if (text !== null) disk.set(base + key, text);
        index[key] = stamp;
        copies.set(base + key, { text, ...stamp });
      }
      // main.ts still needs these two inputs for legacy career/story conversion.
      if (current) for (const k of ['season', 'school']) {
        const value = disk.get(k);
        if (value !== null) disk.set(base + k, value);
      }
      disk.set(base + INDEX, JSON.stringify(index));
      owner.generation = gen;
      disk.set('account', JSON.stringify(owner));
    } catch {
      owner.generation = before;
      for (const k of [...copies.keys(), base + INDEX, base + 'season', base + 'school']) disk.remove(k);
      return false;
    }
    shelf = disk; vault = guest?.vault ?? vault; guest = null;
    activate(owner); legacy = false;
    for (const [k, c] of copies) vault?.put(k, c);
    if (consume && (previousKeys.length || current)) {
      // Only clean up after committing. A guest hidden behind beginGuest stays put.
      for (const key of [...previousKeys, INDEX, 'school', 'season']) disk.remove(key);
      void vault?.clear(previousCopies).catch(() => {});
    }
    return true;
  } catch { return false; }
}

export function offerLegacy() {
  if (load('account') || !canExchange() || guest) return;
  if (pack().some(d => d.data !== null)) { legacy = true; return; }
  const docs = load<Doc[]>('unclaimed');
  if (!Array.isArray(docs) || docs.some(d => d.ownerId || !travels(d.key))) return;
  legacy = true;
  for (const d of docs) if (!save(d.key,d.data)) return;
  forget('unclaimed');
}

export function load<T>(key: string): T | null { return read<T>(key); }
function read<T>(key: string, index?: Record<string, Stamp>): T | null {
  try {
    const h = held.get(key);
    if (travels(key)) {
      const m = h ?? (index ?? storedStamps())[key];
      if (m ? !belongs(m) : area) return null;
    }
    const value = h ? h.text : shelf.get(path(key));
    return value ? JSON.parse(value) as T : null;
  } catch { return null; }
}
const storedStamps = () => load<Record<string, Stamp>>(INDEX) ?? {};
function stamps(index = storedStamps()) {
  const all = { ...index };
  for (const [k,m] of Object.entries(all)) if (!belongs(m)) delete all[k];
  for (const [k, {rev, at, ownerId, generation}] of held) all[k] = { rev, at, ownerId, generation };
  return all;
}
const watchers = new Set<(key: string, stamp: Stamp) => void>();
function put(key: string, data: unknown, stamp?: Stamp, light = false): boolean {
  if (retired || (unavailable && travels(key))) return false;
  try {
    if (travels(key)) {
      if (!sameDriver()) return false;
      const tx = load<{ transfer?: { side: string; complete: boolean } }>('account')?.transfer;
      if (!stamp && tx?.side === 'server' && !tx.complete) return false;
    }
    const text = documentText(key, data, ownerId);
    const all = storedStamps(), previous = held.get(key) ?? all[key];
    if (travels(key) && !generation) generation = Date.now();
    const s = { rev: stamp?.rev ?? (previous?.rev ?? 0) + 1, at: stamp?.at ?? Date.now(), ownerId, generation };
    const name = path(key);
    // no room in there: then the first drawer has to do, slow as it is
    const lost = () => {
      const h = held.get(key);
      if (retired || !sameDriver() || !belongs(s) || !h || !belongs(h) || h.at !== s.at || h.rev !== s.rev) return;
      try {
        if (text !== null) shelf.set(name, text); else shelf.remove(name);
        shelf.set(path(INDEX), JSON.stringify({ ...storedStamps(), [key]: s }));
      } catch { /* neither has room */ }
    };
    // A failed career transaction must not reappear after recovery. Commit it to
    // the vault only after both the synchronous document and its stamp succeeded.
    const ledger = key === 'career' && !light;
    const prior = ledger ? shelf.get(name) : null;
    if (!ledger && vault && travels(key)) {
      // Until both shelf writes succeed, pack() must use the vault version,
      // including when a large checkpoint won't fit on the shelf.
      const copy = { text, ...s };
      held.set(key, copy);
      vault.put(name, copy, light ? lost : undefined);
      if (light) { for (const f of watchers) f(key, s); return true; }
    }
    if (text === null) shelf.remove(name); else shelf.set(name, text);
    if (!travels(key)) return true;
    // Never stamp a vault-only race as if its older localStorage copy were current.
    all[key] = s;
    try { shelf.set(path(INDEX), JSON.stringify(all)); }
    catch {
      if (ledger) { if (prior === null) shelf.remove(name); else shelf.set(name, prior); }
      return false;
    }
    held.delete(key);
    if (ledger) vault?.put(name, { text, ...s });
    if (!stamp) for (const f of watchers) f(key, s);
    return true;
  } catch { return false; /* storage full or blocked: play on without saving */ }
}
// Only the result ledger and its checkpoint share a commit. Keep the old
// shelf values until publication, including across a reload during a write.
const JOURNAL = 'result-rollback';
const resultKey = (key: string) => ['career', 'story', 'race/gp', 'race/season'].includes(key);
function rollback(disk: Shelf, base: string) {
  const journal = disk.get(base + JOURNAL);
  if (!journal) return;
  const before: [string, string | null][] = JSON.parse(journal);
  for (const [key, text] of before.reverse()) {
    if (key !== INDEX && !resultKey(key)) throw Error('Invalid result journal');
    if (disk.get(base + key) === text) continue;
    if (text === null) disk.remove(base + key); else disk.set(base + key, text);
  }
  disk.remove(base + JOURNAL);
}

// The synchronous shelf commit is authoritative. Report a failed crash
// backup separately: replaying the finish could pay the same reward twice.
async function backupResult(store: Vault, copies: [string, Copy][]) {
  try { await store.putMany(copies); }
  catch (error) { console.warn('IndexedDB result backup failed; the local save is intact', error); }
}

export function saveResult(values: Record<string, unknown>, incoming?: Doc[]): boolean {
  if (!canExchange()) return false;
  const tx = load<{ transfer?: { side: string; complete: boolean } }>('account')?.transfer;
  if (!incoming && tx?.side === 'server' && !tx.complete) return false;
  const keys = Object.keys(values);
  if (!keys.every(resultKey)) return false;
  const index = storedStamps(), copies: [string, Copy][] = [];
  if (!generation) generation = Date.now();
  try {
    for (const key of keys) {
      const prev = held.get(key) ?? index[key], doc = incoming?.find(d => d.key === key);
      const rev = doc?.rev ?? (prev?.rev ?? 0) + 1;
      const at = doc?.at ?? Math.max(Date.now(), (prev?.at ?? 0) + 1);
      index[key] = { rev, at, ownerId, generation };
      copies.push([path(key), { ...index[key], text: documentText(key, values[key], ownerId) }]);
    }
    const before = [...keys, INDEX].map(key => [key, shelf.get(path(key))]);
    shelf.set(area + JOURNAL, JSON.stringify(before));
    for (const [name, { text }] of copies) {
      if (text === null) shelf.remove(name); else shelf.set(name, text);
    }
    shelf.set(path(INDEX), JSON.stringify(index));
    shelf.remove(area + JOURNAL);
  } catch {
    try { rollback(shelf, area); } catch { unavailable = true; }
    return false;
  }
  for (const key of keys) held.delete(key);
  if (vault) void backupResult(vault, copies);
  if (!incoming) for (const key of keys) for (const f of watchers) f(key, index[key]);
  return true;
}

/** false when there was no room or no permission */
export const save = (key: string, data: unknown) => put(key, data);
export const forget = (key: string) => put(key, null);
/** for what is written again and again: straight to the drawer that keeps it, without making the other one slow */
export const saveOften = (key: string, data: unknown) => put(key, data, undefined, true);

/** Once, before anything is read: whatever the vault has that is newer than what lies on the shelf was lost in a crash, and comes back. */
export async function recover(v: Vault | null): Promise<string[]> {
  unavailable = true;
  const out: string[] = [];
  try {
    const st = JSON.parse(shelf.get('account') ?? 'null') as Driver | null;
    if (st && !st.id) return [];
    activate(st);
    rollback(shelf, area);
    if (!v && shelf === browserShelf && typeof indexedDB !== 'undefined') return [];
    recovered = new Map(await v?.all() ?? []); vault = v;
    const index = storedStamps();
    if (!st) readGuestIndex();
    const mine = stamps();
    for (const [name, c] of recovered) {
      const key = name.slice(area.length), m = mine[key];
      if (!name.startsWith(area) || !travels(key) || !belongs(c)) continue;
      // A bare old vault without a corresponding shelf has no provable owner.
      if (!st && !m && !shelf.get(key) && (!generation || c.ownerId !== null)) continue;
      if (!st && index[key] && !belongs(index[key])) continue;
      if (m && (m.at > c.at || (m.at === c.at && m.rev > c.rev))) continue;
      if (m?.at === c.at && m.rev === c.rev && (!key.startsWith('race/') || shelf.get(name) === c.text)) continue;
      held.set(key, c); out.push(key);
    }
    unavailable = false;
    if (st && !st.generation) {
      // Upgrade an intact pre-ownership login, preserving revision numbers and
      // its sync baseline. The old shelf still works if staging runs out of room.
      if (!bindDriver(st)) unavailable = true;
    } else {
      for (const key of localKeys()) {
        const m = mine[key] ?? { rev: 0, at: 0 }, c = recovered.get(path(key));
        if (index[key] && !belongs(index[key])) continue;
        if (!c || (belongs(c) && m.at > c.at)) v?.put(path(key), { text: shelf.get(path(key)), ...m, ownerId, generation });
      }
    }
  } catch { unavailable = true; }
  return out;
}
/** After a verified upload only. Keep the owner until both stores are clean.
 * Removing local documents directly avoids sending deletions to the account. */
export async function clearDriver(confirmed: () => boolean): Promise<boolean> {
  if (!canExchange()) return false;
  const keysInVault = new Set([...pack().map(d => path(d.key)), ...[...recovered.keys()].filter(k => area && k.startsWith(area))]);
  await vault?.clear([...keysInVault]);
  try {
    if (!confirmed()) return false;
    // A queued vault write may have fallen back to the shelf while draining.
    const keys = [...localKeys(), 'season', 'school', INDEX, 'account'].map(path);
    const before = keys.map(key => [key, shelf.get(key)] as const);
    try {
      for (const key of keys) shelf.remove(key);
    } catch {
      for (const [key, value] of before) if (value !== null) shelf.set(key, value);
      return false;
    }
    for (const k of keysInVault) recovered.delete(k);
    activate(null);
    readGuestIndex();
    return true;
  } finally {
    // On a failed cleanup keep the crash copy of any vault-only race.
    if (!retired) for (const [key, copy] of held) vault?.put(path(key), copy);
  }
}

// ───────────────────────── for a second copy somewhere else
export function onWrite(f: (key: string, stamp: Stamp) => void): () => void { watchers.add(f); return () => watchers.delete(f); }
/** the documents that travel, or those of them written after `since` (ms) */
export function pack(since = -1): Doc[] {
  const index = storedStamps(), all = stamps(index);
  const keys = new Set([...localKeys().filter(k => all[k] || (!area && !index[k])), ...Object.keys(all).filter(travels)]);
  return [...keys].map((key) => ({ key, ownerId, generation, rev: all[key]?.rev ?? 0, at: all[key]?.at ?? 0, data: read(key, index) })).filter((d) => d.at > since || (since < 0 && d.data !== null));
}
/** takes over every document that is newer than the one here; returns their names. The caller reloads what it has in memory */
export function unpack(docs: Doc[]): string[] {
  const out: string[] = [], current = stamps();
  const newer = (d: Doc) => {
    const m = current[d.key];
    return (!d.ownerId || d.ownerId === ownerId) && travels(d.key) &&
      (!m || d.at > m.at || (d.at === m.at && d.rev > m.rev));
  };
  // A stale checkpoint must not veto a newer result. Publish all accepted
  // result documents together, with no individual writes after a rollback.
  const accepted = docs.filter(newer);
  const result = accepted.filter(d => resultKey(d.key));
  if (result.length > 1 && saveResult(Object.fromEntries(result.map(d => [d.key, d.data])), result))
    out.push(...result.map(d => d.key));
  for (const d of accepted) {
    if (result.length > 1 && resultKey(d.key)) continue;
    if (put(d.key, d.data, d)) out.push(d.key);
  }
  return out;
}
