/**
 * The second copy of the documents on the server, for whoever wants one. See docs/ACCOUNTS.md.
 *
 * For every document this device remembers which version of the server it has last seen and what its own copy looked like then. So it
 * knows who has changed what since: only one side = that side wins; both = the driver is asked (records) or the better one stays
 * (lap times). Nothing is thrown away before the server has it, and nothing here ever makes the game wait.
 */
import { forget, load, onWrite, pack, save, unpack, type Doc } from './docs';
import { levelsOf, total } from '../data/potential';
import { legacyTraining, migrateCareer, type Career } from './career';
import { newSalt, stretch } from './secret';

interface Seen { /** the server's version */ ver: number; rev: number; at: number }
interface State { /** tells the server which writes were this device's own */ dev: string; id: string; token: string; name: string; /** the first meeting of the two records is over */ ready: boolean; seen: Record<string, Seen> }
export interface Grant { id: string; amount: number }
export type Side = 'device' | 'server';
export interface Summary { potential: number; points: number; credits: number; year: number | null; round: number | null; licenses: number; records: number }
export interface Conflict { first: boolean; device: Summary; server: Summary }
export type Status = 'off' | 'syncing' | 'ok' | 'offline' | 'login' | 'wrong' | 'taken' | 'blocked' | 'slow' | 'error';
export interface AccountHost {
  /** in a menu where the records may be exchanged and the page loaded again */
  idle(): boolean;
  reload(): void;
  /** books the money that is not in the career yet, then fills the purse of a super account or gives a former one its own money back */
  money(list: Grant[], full: boolean): void;
}
interface Reply { id: string; token: string; salt: string; name: string; docs: { key: string; ver: number; mine: boolean; data?: unknown }[]; done: Record<string, number>; grants: Grant[]; super: boolean }

const KEY = 'account';
/** two careers that differ only in whether the purse of a super account has been filled are the same record: no question about that */
function text(d: any) {
  if (d?.credits === undefined) return JSON.stringify(d ?? null);
  // Omitted zero points on older devices and temporary super balances compare equal.
  const { superFrom, superPointsFrom, points = 0, ...rest } = d;
  return JSON.stringify({ ...rest, credits: superFrom ?? d.credits, points: superPointsFrom ?? points });
}
/** documents a driver would be sorry to lose; only these are worth a question */
const isRecord = (key: string) => key === 'career' || key === 'story' || key.startsWith('race/') || key.startsWith('tt/');
function worth(key: string, data: any): boolean {
  if (data === null || data === undefined || !isRecord(key)) return false;
  if (key !== 'career') return true;
  return !!(data.credits || data.points || total(levelsOf(data.potential)) || data.refund?.amount || data.parts?.length || data.owned?.length || Object.values(data.levels ?? {}).some(Boolean) || Object.keys(data.licenses ?? {}).length || Object.keys(data.missions ?? {}).length);
}
function summary(docs: Map<string, unknown>): Summary {
  const c = docs.get('career') as any, s = docs.get('story') as any;
  return { potential: total(levelsOf(c?.potential)), credits: c?.credits ?? 0, points: c?.points ?? 0, year: s?.year ?? null, round: s?.season?.round ?? null, licenses: Object.keys(c?.licenses ?? {}).length, records: [...docs].filter(([k, d]) => d && k.startsWith('tt/')).length };
}

/** A second device may independently convert the very same pre-upgrade balance.
 * In that case keep the purchases and receipt even if the driver selects its other
 * records. Never add two balances or apply a refund to an already converted copy. */
function sameRefundCopy(chosen: unknown, previous: unknown) {
  const raw = chosen as (Career & Purse) | null, old = previous as (Career & Purse) | null;
  // The account itself may still be on the previous release when an already
  // converted offline device signs in and chooses the account's other records.
  const c: (Career & Purse) | null = old?.refund?.amount && raw?.levels && !raw.refund && raw.look && raw.licenses
    ? migrateCareer(raw) : raw;
  if (!c?.refund?.amount || c.refund.amount !== old?.refund?.amount || !old.potential || !c.potential) return chosen;
  // Only carry training to a matching conversion, not to an unrelated balance.
  const sameSource = !!c.refund.source && c.refund.source === old.refund.source;
  const trained = levelsOf(old.potential);
  const goldSpent = legacyTraining(old);
  const gold = c.superFrom ?? c.credits;
  const stale = sameSource && !total(c.potential) && total(trained) > 0 && gold >= goldSpent;
  if (!stale && (c.refund.seen || !old.refund.seen)) return chosen;
  const refund = { ...c.refund, seen: c.refund.seen || old.refund.seen };
  if (!stale) return { ...c, refund };
  if (goldSpent) refund.legacyTraining = goldSpent;
  // Carry the training and its unspent points together, never the temporary super balance.
  const points = old.superPointsFrom ?? old.points ?? 0;
  const balance = c.superFrom === undefined
    ? { credits: gold - goldSpent, points }
    : { superFrom: gold - goldSpent, superPointsFrom: points };
  return { ...c, ...balance, potential: trained, refund };
}

export class Account {
  status: Status = 'off';
  conflict: Conflict | null = null;
  /** the driver has put the question off: do not push it in front of them again until the game is opened anew */
  putOff = false;
  /** a super account. Only the server's answer sets it, and it is never written down here */
  private full = false;
  private choice: Side | null = null;
  private running: Promise<void> | null = null; private again = false; private timer = 0; private due = Infinity;
  private listeners = new Set<() => void>();
  constructor(private host: AccountHost, private send: typeof fetch = (...a) => fetch(...a)) {}

  get user() { const s = load<State>(KEY); return s?.token ? { name: s.name } : null; }
  onChange(f: () => void): () => void { this.listeners.add(f); return () => this.listeners.delete(f); }
  private tell(status = this.status) { this.status = status; for (const f of this.listeners) f(); }

  /** in the browser: send what is written, and look now and then for what has happened elsewhere */
  start() {
    this.watch();
    onWrite((key) => this.soon(key.startsWith('race/') ? 30_000 : 3000));
    window.addEventListener('online', () => void this.sync());
    document.addEventListener('visibilitychange', () => void this.sync());
    setInterval(() => void this.sync(), 60_000);
    void this.sync();
  }
  /** whatever a super account has just spent is there again at once */
  watch(): () => void { return onWrite((key) => { if (key === 'career' && this.full) this.host.money([], true); }); }
  private soon(ms: number) {
    const at = Date.now() + ms; if (at >= this.due) return;
    clearTimeout(this.timer); this.due = at; this.timer = setTimeout(() => { this.due = Infinity; void this.sync(); }, ms) as unknown as number;
  }

  private async call(path: string, token: string, body: object): Promise<Reply> {
    let res: Response;
    try { res = await this.send(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }); }
    catch { throw 'offline' satisfies Status; }
    if (res.ok) return await res.json().catch(() => { throw 'offline' satisfies Status; }) as Reply;
    if (res.status === 401) throw (token ? 'login' : 'wrong') satisfies Status;
    throw ({ 409: 'taken', 403: 'blocked', 429: 'slow' } as Record<number, Status>)[res.status] ?? ('error' satisfies Status);
  }

  /** a new account for the records on this device; null = done, otherwise what went wrong */
  async signup(name: string, password: string): Promise<Status | null> {
    try {
      const salt = newSalt(), r = await this.call('/api/signup', '', { name, salt, key: await stretch(password, salt) });
      if (!save(KEY, { dev: crypto.randomUUID(), id: r.id, token: r.token, name: r.name, ready: false, seen: {} } satisfies State)) return 'error';
      this.full = false; await this.sync(); return null;
    } catch (e) { return e as Status; }
  }
  async login(name: string, password: string): Promise<Status | null> {
    try {
      const { salt } = await this.call('/api/login', '', { name });
      const r = await this.call('/api/login', '', { name, key: await stretch(password, salt) }), was = load<State>(KEY);
      // logging in again to the same account: what has been seen still holds
      if (!save(KEY, was?.id === r.id ? { ...was, token: r.token, name: r.name } : ({ dev: crypto.randomUUID(), id: r.id, token: r.token, name: r.name, ready: false, seen: {} } satisfies State))) return 'error';
      this.conflict = null; this.choice = null; this.full = false;
      await this.sync(); return null;
    } catch (e) { return e as Status; }
  }
  /** the records stay on this device */
  logout() { this.full = false; this.host.money([], false); forget(KEY); this.conflict = null; this.choice = null; this.tell('off'); }
  /** a first meeting that is put off is called off: the account is left, the records stay as they are */
  later() { if (this.conflict?.first) this.logout(); else { this.putOff = true; this.conflict = null; this.tell(); } }
  choose(side: Side) { this.choice = side; return this.sync(); }

  sync(): Promise<void> {
    if (this.running) { this.again = true; return this.running; }
    return (this.running = (async () => {
      do { this.again = false; await this.once(); } while (this.again);
    })().finally(() => { this.running = null; }));
  }

  private async once() {
    const st = load<State>(KEY); if (!st) return;
    /** signed out or in as somebody else while waiting for the server */
    const gone = () => load<State>(KEY)?.token !== st.token;
    this.tell('syncing');
    try {
      // money and season are always sent in full: a choice may have to go back to them although only this side has changed
      const known = Object.fromEntries(Object.entries(st.seen).filter(([k]) => k !== 'career' && k !== 'story').map(([k, s]) => [k, s.ver]));
      const look = await this.call('/api/sync', st.token, { known, dev: st.dev }); if (gone()) return;
      st.name = look.name;
      const local = new Map<string, Doc>(pack().map((d) => [d.key, d])), server = new Map(look.docs.map((d) => [d.key, d]));
      const keys = [...new Set([...local.keys(), ...server.keys()])];
      const mine = (k: string) => local.get(k)?.data ?? null;
      /** what the server has: where it sends no data, it has what was seen last */
      const theirs = (k: string) => { const s = server.get(k); return !s ? null : 'data' in s ? s.data : mine(k); };
      const changedThere = (k: string) => server.has(k) && server.get(k)!.ver !== st.seen[k]?.ver;
      const changedHere = (k: string) => { const l = local.get(k), s = st.seen[k]; return !!l && (s && server.has(k) ? l.rev !== s.rev || l.at !== s.at : l.data !== null); };
      const note = (k: string, ver: number) => { const l = local.get(k); st.seen[k] = { ver, rev: l?.rev ?? 0, at: l?.at ?? 0 }; };

      // a first meeting needs every document of the other side, also those already seen before an interrupted try
      if (!st.ready && look.docs.some((d) => !('data' in d))) { st.seen = {}; save(KEY, st); this.again = true; return; }

      const push: string[] = [], pull: string[] = [], lost = new Set<string>(), same: string[] = [];
      let asked: string[] = [], first = !st.ready;
      if (first) {
        const differ = keys.filter((k) => text(mine(k)) !== text(theirs(k)));
        same.push(...keys.filter((k) => server.has(k) && !differ.includes(k)));
        const there = keys.some((k) => worth(k, theirs(k))), here = keys.some((k) => worth(k, mine(k)));
        const side: Side | null = !there ? 'device' : !here ? 'server' : differ.some((k) => isRecord(k)) ? this.choice : 'server';
        if (side === 'device') for (const k of differ) { push.push(k); lost.add(k); }
        else if (side === 'server') pull.push(...differ);
        else asked = differ;
      } else {
        const both: string[] = [];
        for (const k of keys) {
          const t = changedThere(k), h = changedHere(k);
          if (t && text(mine(k)) === text(theirs(k))) same.push(k);
          // what is there came from here (the answer got lost): this device is simply further on
          else if (t && h && server.get(k)!.mine) push.push(k);
          else if (t && h) both.push(k);
          else if (t) pull.push(k);
          else if (h) push.push(k);
        }
        // money and season belong together
        if (both.includes('career') || both.includes('story')) for (const k of ['career', 'story']) {
          if (both.includes(k) || text(mine(k)) === text(theirs(k))) continue;
          for (const list of [push, pull]) { const i = list.indexOf(k); if (i >= 0) { list.splice(i, 1); both.push(k); } }
        }
        for (const k of both) {
          // the faster lap, and for menu choices whatever was picked here: no question for those
          const side: Side | null = k.startsWith('tt/') ? (((mine(k) as any)?.best ?? Infinity) <= ((theirs(k) as any)?.best ?? Infinity) ? 'device' : 'server') : !isRecord(k) ? 'device' : this.choice;
          if (side === 'device') { push.push(k); lost.add(k); } else if (side === 'server') pull.push(k); else asked.push(k);
        }
      }

      // the server's side only comes in while nobody is in the middle of something
      const bring = pull.length > 0 && this.host.idle();
      for (const k of same) note(k, server.get(k)!.ver);
      // loadCareer migrates old balances in memory. Upgrade the selected document on upload
      // too, without marking a read-only visit as a conflicting edit on this device.
      const career = mine('career') as Career | null;
      const outgoing = push.includes('career') && career?.points === undefined && career?.refund && career.levels
        ? migrateCareer(career) : career;
      const reconciled = push.includes('career') ? sameRefundCopy(outgoing, theirs('career')) : career;
      // Reconciliation changes the career on this device too. Defer it until the menu.
      if (reconciled !== mine('career') && !this.host.idle()) { this.tell('ok'); return; }
      const put = push.filter((k) => server.has(k) || mine(k) !== null).map((k) => ({ key: k, base: server.get(k)?.ver ?? 0, data: k === 'career' ? reconciled : mine(k), lost: lost.has(k) }));
      // what is about to be replaced here is put away there first
      const keep = bring ? pull.filter((k) => (first || changedHere(k)) && mine(k) !== null).map((k) => ({ key: k, data: mine(k) })) : [];
      let complete = true, committedCareer = 0;
      // a few at a time, what is kept first
      const send = [...keep.map((d) => ({ keep: d })), ...put.map((d) => ({ put: d }))];
      for (let i = 0; i < send.length; i += 8) {
        const part = send.slice(i, i + 8), puts = part.flatMap((q) => ('put' in q ? [q.put] : []));
        const r = await this.call('/api/sync', st.token, { known, dev: st.dev, put: puts, keep: part.flatMap((q) => ('keep' in q ? [q.keep] : [])) }); if (gone()) return;
        for (const p of puts) {
          if (!r.done[p.key]) { complete = false; continue; }
          if (p.key === 'career' && reconciled !== mine('career')) committedCareer = r.done[p.key];
          else note(p.key, r.done[p.key]);
        }
        // a long upload that is cut off goes on where it was
        if (st.ready) save(KEY, st);
      }
      let brought = 0;
      if (committedCareer && this.host.idle()) {
        const fresh = pack().find(d => d.key === 'career');
        if (fresh?.rev === local.get('career')?.rev && fresh?.at === local.get('career')?.at && save('career', reconciled)) {
          local.set('career', pack().find(d => d.key === 'career')!);
          note('career', committedCareer);
          brought++;
        }
      }
      if (bring) {
        const now = Date.now(), fresh = new Map(pack().map((d) => [d.key, d]));
        // whatever was written while the server was answering stays, and is looked at again next time
        const take = pull.filter((k) => fresh.get(k)?.rev === local.get(k)?.rev && fresh.get(k)?.at === local.get(k)?.at);
        const incoming = take.includes('career') ? sameRefundCopy(theirs('career'), mine('career')) : theirs('career');
        const got = unpack(take.map((k) => ({ key: k, data: k === 'career' ? incoming : theirs(k), rev: (local.get(k)?.rev ?? 0) + 1, at: Math.max(now, (local.get(k)?.at ?? 0) + 1) })));
        const after = new Map(pack().map((d) => [d.key, d]));
        for (const k of got) {
          // A combined career is one atomic write. Only the server version is
          // acknowledged so the next sync uploads the combined local revision.
          const combined = k === 'career' && incoming !== theirs(k);
          const d = combined ? local.get(k) : after.get(k);
          st.seen[k] = { ver: server.get(k)?.ver ?? 0, rev: d?.rev ?? 0, at: d?.at ?? 0 };
        }
        brought += got.length;
        if (got.length < pull.length) complete = false;
      } else if (pull.length) complete = false;

      if (asked.length) {
        complete = false;
        const theirDocs = new Map(keys.map((k) => [k, theirs(k)])), myDocs = new Map(keys.map((k) => [k, mine(k)]));
        this.conflict = { first, device: summary(myDocs), server: summary(theirDocs) };
      } else { this.conflict = null; if (complete) this.choice = null; }
      if (first && complete) st.ready = true;
      // without this note the next look would do it all over again, so no reload without it
      const noted = save(KEY, st);
      this.tell('ok');
      if (brought) { if (noted) this.host.reload(); return; }
      if (!st.ready) return;
      // money goes into the career only when that is not about to be exchanged
      if (!pull.includes('career') && !asked.includes('career')) { this.full = !!look.super; this.host.money(look.grants, this.full); }
    } catch (e) {
      if (typeof e !== 'string') console.warn(e);
      this.tell(typeof e === 'string' ? (e as Status) : 'error');
    }
  }
}

/** money from the owner: the numbers of what is booked travel inside the career, so every gift counts once in whichever career survives */
export function bookGrants(career: { credits: number }, list: Grant[]): number {
  const c = career as Purse, had = c.grants ?? [], fresh = list.filter((g) => !had.includes(g.id));
  if (!fresh.length) return 0;
  const sum = fresh.reduce((t, g) => t + g.amount, 0), was = { credits: c.credits, superFrom: c.superFrom };
  // a full purse has no room: the gift joins the money that comes back later
  if (c.superFrom === undefined) c.credits += sum; else c.superFrom += sum;
  c.grants = [...had, ...fresh.map((g) => g.id)];
  if (save('career', c)) return sum;
  // no room to write it down: then it has not happened
  Object.assign(c, was); c.grants = had; return 0;
}

export const FULL = 9_999_999;
interface Purse { credits: number; points?: number; superPointsFrom?: number; grants?: string[]; /** super account: the money from before, waiting */ superFrom?: number }
/** fills the purse, or puts back what was in it before; true when something changed */
export function setFull(career: { credits: number }, full: boolean): boolean {
  const c = career as Purse;
  const was = { credits: c.credits, points: c.points, superFrom: c.superFrom, superPointsFrom: c.superPointsFrom };
  if (full) {
    if (c.superFrom !== undefined && c.superPointsFrom !== undefined && c.credits === FULL && c.points === FULL) return false;
    c.superFrom ??= c.credits;
    c.superPointsFrom ??= c.points ?? 0;
    c.credits = c.points = FULL;
  } else {
    if (c.superFrom === undefined && c.superPointsFrom === undefined) return false;
    c.credits = c.superFrom ?? c.credits;
    c.points = c.superPointsFrom ?? c.points ?? 0;
    c.superFrom = c.superPointsFrom = undefined;
  }
  if (save('career', c)) return true;
  Object.assign(c, was); return false;
}
