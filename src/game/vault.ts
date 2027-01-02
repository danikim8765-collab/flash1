/**
 * A second drawer for the documents, in IndexedDB. Browsers keep what is written to localStorage in memory for a while, and the more is
 * written the longer it takes to reach the disk: a race that is saved every few seconds would be minutes old after a crash or an empty
 * battery. What goes in here is on the disk at once. It cannot be read at once, though, so the game reads it one time, when it opens.
 */
// Absent only on pre-ownership copies. null identifies a guest, never an account.
export interface Ownership { ownerId?: string | null; generation?: number }
export interface Copy extends Ownership { text: string | null; rev: number; at: number }
export interface Vault {
  all(): Promise<[key: string, copy: Copy][]>;
  /** `failed` is told when there was no room after all */
  put(key: string, copy: Copy, failed?: () => void): void;
  /** Resolves only after all copies commit, rejects if the transaction aborts. */
  putMany(entries: [string, Copy][]): Promise<void>;
  clear(keys: string[]): Promise<void>;
}

const NAME = 'flash-one', STORE = 'docs';
/** null when the browser has none, does not allow it or blocks the open request */
export function openVault(): Promise<Vault | null> {
  return new Promise((end) => {
    // A slow open can still hold the only copy of a race. Wait for the actual result.
    try {
      const ask = indexedDB.open(NAME, 1);
      ask.onupgradeneeded = () => { ask.result.createObjectStore(STORE); };
      ask.onerror = ask.onblocked = () => end(null);
      ask.onsuccess = () => {
        const db = ask.result; db.onversionchange = () => db.close();
        // on a busy machine a write can take longer than the time to the next one: then only the newest is worth writing
        type Job = [copy: Copy, failed?: () => void]; const busy = new Map<string, Job | null>();
        const waiting = new Set<() => void>();
        const put = (key: string, ...job: Job) => {
          if (busy.has(key)) { busy.set(key, job); return; } busy.set(key, null);
          const over = (ok: boolean) => {
            const next = busy.get(key); busy.delete(key);
            if (next) put(key, ...next); else if (!ok) job[1]?.();
            if (!busy.size) { for (const resolve of waiting) resolve(); waiting.clear(); }
          };
          try { const t = db.transaction(STORE, 'readwrite'); t.oncomplete = () => over(true); t.onabort = () => over(false); t.objectStore(STORE).put(job[0], key); } catch { over(false); }
        };
        end({
          all: () => new Promise((ok, no) => {
            const s = db.transaction(STORE).objectStore(STORE), keys = s.getAllKeys(), vals = s.getAll();
            vals.onsuccess = () => ok((keys.result as string[]).map((k, i) => [k, vals.result[i] as Copy])); vals.onerror = () => no(vals.error);
          }),
          put,
          putMany: entries => new Promise<void>((resolve, reject) => {
            // Pending transactions finish first. Supersede any queued
            // checkpoint that has not yet been handed to IndexedDB.
            const t = db.transaction(STORE, 'readwrite');
            t.oncomplete = () => resolve();
            t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted'));
            try {
              const store = t.objectStore(STORE);
              for (const [key, copy] of entries) store.put(copy, key);
              for (const [key] of entries) if (busy.has(key)) busy.set(key, null);
            } catch (error) {
              reject(error);
              t.abort();
            }
          }),
          async clear(keys) {
            // A coalesced job has no transaction yet. It must not run after clear.
            while (busy.size) await new Promise<void>(resolve => waiting.add(resolve));
            await new Promise<void>((resolve, reject) => {
              const t = db.transaction(STORE, 'readwrite');
              t.oncomplete = () => resolve(); t.onabort = () => reject(t.error);
              const store = t.objectStore(STORE);
              for (const key of keys) store.delete(key);
            });
          },
        });
      };
    } catch { end(null); }
  });
}
export const memoryVault = (m = new Map<string, Copy>()): Vault => ({ all: async () => [...m], clear: async keys => { for (const key of keys) m.delete(key); }, put: (k, c) => void m.set(k, c), async putMany(entries) { for (const [k,c] of entries) m.set(k,c); } });
