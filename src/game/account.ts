/**
 * The second copy of the documents on the server, for whoever wants one. See docs/ACCOUNTS.md.
 *
 * For every document this device remembers which version of the server it has last seen and what its own copy looked like then. So it
 * knows who has changed what since: only one side = that side wins; both = the driver is asked (records) or the better one stays
 * (lap times). Nothing is thrown away before the server has it, and nothing here ever makes the game wait.
 */
import { bindDriver, canExchange, clearDriver, forget, load, onWrite, pack, save, unpack, type Doc } from './docs';
import { careerScope, replaceFields } from './careerScope';
import { levelsOf, total } from '../data/potential';
import { legacyTraining, migrateCareer, type Career } from './career';
import { MIN_PASSWORD, newSalt, stretch } from './secret';

interface Seen { /** the server's version */ ver: number; rev: number; at: number }
interface State { locked?: boolean; epoch?: number; /** tells the server which writes were this device's own */ dev: string; id: string; token: string; name: string; /** the first meeting of the two records is over */ ready: boolean; seen: Record<string, Seen> }
export interface Grant { id: string; amount: number; points?: number; part?: string | null }
export type Side = 'device' | 'server';
export interface Summary { potential: number; points: number; credits: number; year: number | null; round: number | null; licenses: number; records: number }
export interface Conflict { first: boolean; device: Summary; server: Summary }
export type Status = 'off' | 'syncing' | 'ok' | 'offline' | 'login' | 'wrong' | 'taken' | 'blocked' | 'slow' | 'error' | 'owner' | 'saveFailed';
export interface AccountHost {
  /** in a menu where the records may be exchanged and the page loaded again */
  idle(): boolean;
  reload(): void;
  /** books the money that is not in the career yet, then fills the purse of a super account or gives a former one its own money back */
  money(list: Grant[], full: boolean): void;
}
interface Reply { epoch: number; scopes: string[]; id: string; token: string; salt: string; name: string; docs: { key: string; ver: number; mine: boolean; data?: unknown }[]; done: Record<string, number>; grants: Grant[]; super: boolean }

const KEY = 'account';
function acknowledged(st: State, docs: Doc[]) {
  return docs.every(d => {
    const seen = st.seen[d.key];
    return seen ? seen.rev === d.rev && seen.at === d.at : d.data === null;
  });
}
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
  return !!(data.credits || data.points || total(levelsOf(data.potential)) || data.refund?.amount || data.grants?.length || Object.keys(data.times ?? {}).length || data.parts?.length || data.owned?.length || Object.values(data.levels ?? {}).some(Boolean) || Object.keys(data.licenses ?? {}).length || Object.keys(data.missions ?? {}).length);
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
  private pending: State | null = null;
  private changing = false;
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
    try { res = await this.send(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body), keepalive: path === '/api/logout', signal: AbortSignal.timeout(15_000) }); }
    catch { throw 'offline' satisfies Status; }
    if (res.ok) return await res.json().catch(() => { throw 'offline' satisfies Status; }) as Reply;
    if (res.status === 409 && path === '/api/sync') throw 'saveFailed';
    if (res.status === 400 && path === '/api/password') throw 'wrong';
    if (res.status === 401) throw (token ? 'login' : 'wrong') satisfies Status;
    throw ({ 409: 'taken', 403: 'blocked', 429: 'slow' } as Record<number, Status>)[res.status] ?? ('error' satisfies Status);
  }

  signup(name: string, password: string) { return this.connect(name, password, true); }
  login(name: string, password: string) { return this.connect(name, password, false); }

  // A revoked or deleted account must not lock everyone else out of the
  // shared computer. Keep its unsent documents under its immutable account ID.
  async park(): Promise<boolean> {
    const st = load<State>(KEY);
    if (!st?.locked || this.changing || this.running || !canExchange() || !this.host.idle()) return false;
    const key = 'parked/' + st.id, docs = pack();
    const copy = { state: { ...st, token:'' }, docs, archive:load('archive') };
    if (!save(key,copy)) return false;
    try {
      if (await clearDriver(() => load<State>(KEY)?.token === st.token &&
          JSON.stringify(pack()) === JSON.stringify(docs))) return true;
    } catch { /* keep the active copy on failure */ }
    forget(key);
    return false;
  }

  async password(old: string, next: string): Promise<Status | null> {
    const st = load<State>(KEY);
    if (!st || this.changing || next.length < MIN_PASSWORD) return 'error';
    this.changing = true;
    try {
      await this.running;
      const current = await stretch(old,(await this.call('/api/login','',{name:st.name})).salt);
      const salt = newSalt();
      await this.call('/api/password',st.token,{ current,salt,key:await stretch(next,salt) });
      return null;
    } catch (e) { return typeof e === 'string' ? e as Status : 'error'; }
    finally { this.changing = false; }
  }

  private async connect(name: string, password: string, signup: boolean): Promise<Status | null> {
    if (this.changing || this.pending || !canExchange()) return 'saveFailed';
    const was = load<State>(KEY);
    if (signup && was) return 'owner';
    if (signup && password.length < MIN_PASSWORD) return 'wrong';
    this.changing = true;
    try {
      await this.running;
      const salt = signup ? newSalt() : (await this.call('/api/login', '', { name })).salt;
      const key = await stretch(password, salt);
      const r = signup ? await this.call('/api/signup', '', { name, salt, key }) : await this.call('/api/login', '', { name, key });
      const current = load<State>(KEY);
      if (!r.token || !r.id || current?.token !== was?.token || !canExchange()) return 'saveFailed';
      // A revoked token is still an ownership claim. A rename is fine, a different id is not.
      if (current && current.id !== r.id) {
        void this.call('/api/logout',r.token,{}).catch(()=>{});
        return 'owner';
      }
      const parkedKey = 'parked/' + r.id;
      const parked = load<{ state: State; docs: Doc[]; archive: Doc[] | null }>(parkedKey);
      if (parked) {
        if (!current && pack().some(d => d.data !== null)) return 'owner';
        const state = { ...parked.state, token:r.token, name:r.name, locked:false };
        if (!bindDriver(state)) return 'saveFailed';
        // Remove the recovery marker only after every document is durable.
        // If space runs out, a reload retries this step before any sync.
        await this.once();
        return this.status === 'ok' ? null : this.status;
      }
      const st: State = current ? { ...current, locked: false, token: r.token, name: r.name }
        : { dev: crypto.randomUUID(), id: r.id, token: r.token, name: r.name, ready: signup, seen: {} };
      // Bind before the first upload (including partial uploads and lost replies).
      // For an existing account, only compare until the driver accepts a side.
      if (!signup && !current) this.pending = st;
      else if (!bindDriver(st,signup)) return 'saveFailed';
      this.conflict = null; this.choice = null; this.putOff = this.full = false;
      await this.once();
      if (this.pending && !this.conflict) {
        void this.call('/api/logout',this.pending.token,{}).catch(()=>{});
        this.pending = null;
      }
      return this.status === 'ok' ? null : this.status;
    } catch (e) { return typeof e === 'string' ? e as Status : 'error'; }
    finally { this.changing = false; }
  }

  /** Background sync, sign-in and sign-out share one writer. Only an explicit
   * logout may retire a driver, and only at a stable, acknowledged revision. */
  async logout(): Promise<Status | null> {
    const owner = load<State>(KEY);
    if (this.changing || !owner || !canExchange() || !this.host.idle()) return 'saveFailed';
    this.changing = true;
    let reload = false;
    const current = () => canExchange() && this.host.idle() && load<State>(KEY)?.token === owner.token;
    try {
      await this.running;
      // A grant, change of super status, or a save during the upload can require another pass.
      for (let attempt = 0; attempt < 3 && !reload && current(); attempt++) {
        await this.once(() => { reload = true; });
        if (!current()) break;
        if (this.status !== 'ok') return this.status;
        const st = load<State>(KEY);
        if (!st?.ready || this.conflict) break;
        const docs = pack();
        if (!acknowledged(st, docs)) {
          if (reload) break; // the live game still has the old objects
          continue;
        }

        // Read back the actual documents, including vault-only races. A 200
        // response by itself doesn't mean a conditional write succeeded.
        this.tell('syncing');
        const check = await this.call('/api/sync', st.token, { known: {}, dev: st.dev, epoch: st.epoch ?? 0 });
        if (check.id !== st.id || !current()) break;
        if (check.epoch !== (st.epoch ?? 0) || check.super !== this.full) continue;
        const paid = load<Purse>('career')?.grants ?? [];
        if (check.grants.some(g => !paid.includes(g.id))) continue;
        const server = new Map(check.docs.map(d => [d.key, d]));
        const confirmed = () => {
          if (!current()) return false;
          const latest = pack();
          return latest.length === docs.length && acknowledged(st, latest) && latest.every(d => {
            const r = server.get(d.key);
            return r ? 'data' in r && r.ver === st.seen[d.key]?.ver && text(d.data) === text(r.data) : d.data === null;
          });
        };
        if (!confirmed()) continue;
        if (!await clearDriver(confirmed)) break;
        // No local credentials remain. Invalidate the server session too.
        void this.call('/api/logout',st.token,{}).catch(() => {});
        this.full = this.putOff = false; this.choice = this.conflict = null;
        this.tell('off'); reload = true;
        return null;
      }
      this.tell('saveFailed'); return 'saveFailed';
    } catch (e) {
      const status = typeof e === 'string' ? e as Status : 'saveFailed';
      this.tell(status); return status;
    } finally {
      this.changing = false;
      if (reload) this.host.reload();
    }
  }

  later() {
    if (this.pending) {
      void this.call('/api/logout',this.pending.token,{}).catch(()=>{});
      this.pending = null; this.choice = this.conflict = null; this.tell('off');
    } else { this.putOff = true; this.conflict = null; this.tell(); }
  }
  choose(side: Side) { this.choice = side; return this.sync(); }

  sync(): Promise<void> {
    // Background events must not answer an outstanding first-login question.
    if (this.changing || (this.pending && !this.choice)) return Promise.resolve();
    if (this.running) { this.again = true; return this.running; }
    return (this.running = (async () => {
      do { this.again = false; await this.once(); } while (this.again);
    })().finally(() => { this.running = null; }));
  }

  private async once(reload = () => this.host.reload()): Promise<void> {
    const st = this.pending ?? load<State>(KEY); if (!st) return;
    if (!canExchange()) { this.tell('saveFailed'); return; }
    const parkedKey = 'parked/' + st.id;
    const parked = load<{ docs: Doc[]; archive: Doc[] | null }>(parkedKey);
    if (parked) {
      unpack(parked.docs);
      const local = new Map(pack().map(d => [d.key,d]));
      if (parked.docs.some(d => JSON.stringify(local.get(d.key)?.data) !== JSON.stringify(d.data)) ||
          (parked.archive && !save('archive',parked.archive)) || !forget(parkedKey)) {
        this.tell('saveFailed'); return;
      }
    }
    /** signed out or in as somebody else while waiting for the server */
    const gone = () => !canExchange() || (st === this.pending ? !!load(KEY) : load<State>(KEY)?.token !== st.token);
    this.tell('syncing');
    try {
      // money and season are always sent in full: a choice may have to go back to them although only this side has changed
      const known = Object.fromEntries(Object.entries(st.ready ? st.seen : {}).filter(([k]) => k !== 'career' && k !== 'story').map(([k, s]) => [k, s.ver]));
      const look = await this.call('/api/sync', st.token, { known, dev: st.dev, epoch: st.epoch ?? 0 }); if (gone()) return;
      if (look.id !== st.id) throw 'owner';
      st.name = look.name;
      st.locked = false;
      const local = new Map<string, Doc>(pack().map((d) => [d.key, d])), server = new Map(look.docs.map((d) => [d.key, d]));
      const keys = [...new Set([...local.keys(), ...server.keys()])];
      const mine = (k: string) => local.get(k)?.data ?? null;
      /** what the server has: where it sends no data, it has what was seen last */
      const theirs = (k: string) => { const s = server.get(k); return !s ? null : 'data' in s ? s.data : mine(k); };
      const changedThere = (k: string) => server.has(k) && server.get(k)!.ver !== st.seen[k]?.ver;
      const changedHere = (k: string) => { const l = local.get(k), s = st.seen[k]; return !!l && (s && server.has(k) ? l.rev !== s.rev || l.at !== s.at : l.data !== null); };
      const note = (k: string, ver: number) => { const l = local.get(k); st.seen[k] = { ver, rev: l?.rev ?? 0, at: l?.at ?? 0 }; };

      // Reset and restore are authoritative even for a faster lap, a newly
      // created offline key, or a client whose last response was lost.
      if (look.epoch !== (st.epoch ?? 0)) {
        if (!this.host.idle()) { this.tell('saveFailed'); return; }
        const matches = (k: string) => look.scopes.some(s => s === 'all' || s === 'doc:' + k ||
          (s === 'season' && (k === 'story' || k === 'race/season')) ||
          (s === 'laps' && k.startsWith('tt/')) ||
          (k === 'career' && careerScope(s)));
        const affected = keys.filter(matches);
        if (this.pending && keys.some(k => worth(k,mine(k))) && !this.choice) {
          this.conflict = { first:true, device:summary(new Map(keys.map(k=>[k,mine(k)]))), server:summary(new Map(keys.map(k=>[k,theirs(k)]))) };
          this.tell('ok'); return;
        }
        if (this.pending) {
          if (!bindDriver(st)) throw 'saveFailed';
          this.pending = null;
          // Promotion can change all local stamps. Read them again before applying.
          return await this.once(reload);
        }
        const backup = affected.filter(k => changedHere(k) && mine(k) !== null && text(mine(k)) !== text(theirs(k)));
        for (const key of backup) {
          const r = await this.call('/api/sync',st.token,{ epoch:look.epoch,dev:st.dev,known,keep:[{ key,data:mine(key) }] });
          if (gone() || r.id !== st.id || r.epoch !== look.epoch) throw 'saveFailed';
        }
        const fresh = new Map(pack().map(d => [d.key,d]));
        if (!this.host.idle() || [...new Set([...fresh.keys(),...affected])].some(k => matches(k) &&
            (fresh.get(k)?.rev !== local.get(k)?.rev || fresh.get(k)?.at !== local.get(k)?.at))) throw 'saveFailed';
        // When the only intervening career write was one scoped operation,
        // keep the driver's other offline edits. A divergent version is kept
        // in history instead of being silently combined with another device.
        const affectedCareer = look.scopes.filter(careerScope);
        const preserve = st.ready && changedHere('career') && mine('career') &&
          affectedCareer.length === 1 && !look.scopes.some(s => s === 'all' || s === 'doc:career') &&
          (server.get('career')?.ver ?? 0) === (st.seen.career?.ver ?? 0) + 1;
        const incoming = preserve ? replaceFields(mine('career') as Career, theirs('career') as Career|null, affectedCareer[0]) : theirs('career');
        const got = unpack(affected.map(key => ({ key,data:key === 'career'? incoming : theirs(key),rev:(local.get(key)?.rev ?? 0)+1,
          at:Math.max(Date.now(),(local.get(key)?.at ?? 0)+1) })));
        if (got.length !== affected.length || (matches('story') && !forget('season')) ||
            (matches('career') && !forget('school'))) throw 'saveFailed';
        for (const d of pack()) if (matches(d.key)) st.seen[d.key] = {ver:server.get(d.key)?.ver ?? 0,rev:d.rev,at:d.at};
        if (preserve) st.seen.career.rev--; // upload the merged local revision on the next pass
        st.epoch = look.epoch;
        this.conflict = null;
        if (st.ready) this.choice = null;
        if (!save(KEY,st)) throw 'saveFailed';
        if (got.length) {
          if (!st.ready) await this.once(() => {});
          else this.tell('ok');
          reload(); return;
        }
      }

      // a first meeting needs every document of the other side, also those already seen before an interrupted try
      if (!st.ready && look.docs.some((d) => !('data' in d))) throw 'saveFailed';

      const push: string[] = [], pull: string[] = [], lost = new Set<string>(), same: string[] = [];
      let asked: string[] = [], first = !st.ready;
      if (first) {
        const differ = keys.filter((k) => text(mine(k)) !== text(theirs(k)));
        same.push(...keys.filter((k) => server.has(k) && !differ.includes(k)));
        const there = keys.some((k) => worth(k, theirs(k))), here = keys.some((k) => worth(k, mine(k)));
        const ask = (here && (there || !!this.pending) && differ.some(isRecord)) ||
          (!!this.pending && differ.some(k => (k === 'player' || k === 'ui') && mine(k) !== null));
        const side: Side | null = this.choice ?? (ask ? null : there || (!here && server.size) ? 'server' : 'device');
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

      const describe = (read: (k: string) => unknown) => summary(new Map(keys.map(k => [k, read(k)])));
      if (asked.length && first) {
        this.conflict = { first, device: describe(mine), server: describe(theirs) };
        this.tell('ok'); return;
      }
      if (this.pending) {
        if (!this.host.idle() || !bindDriver(st)) throw 'saveFailed';
        this.pending = null;
        return await this.once(reload);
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
      if (reconciled !== mine('career') && !this.host.idle()) { this.tell('saveFailed'); return; }
      const put = push.filter((k) => server.has(k) || mine(k) !== null).map((k) => ({ key: k, base: server.get(k)?.ver ?? 0, data: k === 'career' ? reconciled : mine(k), lost: lost.has(k) }));
      // what is about to be replaced here is put away there first
      const keep: { key: string; data: unknown }[] = bring ? pull.filter((k) => (first || changedHere(k)) && mine(k) !== null).map((k) => ({ key: k, data: mine(k) })) : [];
      const archive = load<Doc[]>('archive') ?? [];
      for (const d of archive) keep.push({key:d.key,data:d.data});
      let complete = true, committedCareer = 0;
      // a few at a time, what is kept first
      const send = [...keep.map((d) => ({ keep: d })), ...put.map((d) => ({ put: d }))];
      for (let i = 0; i < send.length;) {
        // Two large race checkpoints can fit individually but exceed the body limit together.
        let end = i + 1;
        while (end < Math.min(i+8,send.length) && JSON.stringify(send.slice(i,end+1)).length < 3_800_000) end++;
        const part = send.slice(i, end), puts = part.flatMap((q) => ('put' in q ? [q.put] : []));
        i = end;
        const r = await this.call('/api/sync', st.token, { known, dev: st.dev, epoch: st.epoch ?? 0, put: puts, keep: part.flatMap((q) => ('keep' in q ? [q.keep] : [])) }); if (gone()) return;
        if (r.id !== st.id) throw 'owner';
        if (r.epoch !== (st.epoch ?? 0)) throw 'saveFailed';
        for (const p of puts) {
          if (r.done[p.key] !== p.base + 1) { complete = false; continue; }
          if (p.key === 'career' && reconciled !== mine('career')) committedCareer = r.done[p.key];
          else note(p.key, r.done[p.key]);
        }
        // a long upload that is cut off goes on where it was
        if (st.ready && !save(KEY, st)) throw 'saveFailed';
      }
      if (archive.length && !forget('archive')) throw 'saveFailed';
      let brought = 0;
      if (committedCareer && this.host.idle()) {
        const fresh = pack().find(d => d.key === 'career');
        if (fresh?.rev === local.get('career')?.rev && fresh?.at === local.get('career')?.at && save('career', reconciled)) {
          local.set('career', pack().find(d => d.key === 'career')!);
          note('career', committedCareer);
          brought++;
        }
      }
      if (bring && this.host.idle()) {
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
        if (got.includes('story')) forget('season');
        if (got.includes('career')) forget('school');
        if (got.length < pull.length) complete = false;
      } else if (pull.length) complete = false;

      if (asked.length) {
        complete = false;
        this.conflict = { first, device: describe(mine), server: describe(theirs) };
      } else { this.conflict = null; if (complete) this.choice = null; }
      if (first && complete) st.ready = true;
      // without this note the next look would do it all over again, so no reload without it
      if (!save(KEY, st)) throw 'saveFailed';
      this.tell(complete || asked.length ? 'ok' : 'saveFailed');
      if (brought) { reload(); return; }
      if (!st.ready) return;
      // money goes into the career only when that is not about to be exchanged
      if (!pull.includes('career') && !asked.includes('career')) { this.full = !!look.super; this.host.money(look.grants, this.full); }
    } catch (e) {
      if (gone()) return;
      if (typeof e !== 'string') console.warn(e);
      if (!this.pending && (e === 'login' || e === 'blocked')) {
        save(KEY, { ...st, locked: true });
        this.full = false;
      }
      this.tell(typeof e === 'string' ? (e as Status) : 'error');
    }
  }
}

/** money from the owner: the numbers of what is booked travel inside the career, so every gift counts once in whichever career survives */
export function bookGrants(career: { credits: number }, list: Grant[]): number {
  const c = career as Purse, had = c.grants ?? [], fresh = list.filter((g) => !had.includes(g.id));
  if (!fresh.length) return 0;
  // A debit cannot take a purse below zero. Process in ledger order so a
  // subsequent credit is never lost. Super accounts keep the real balances.
  const next = { ...c, grants: [...had, ...fresh.map(g => g.id)] };
  const gold = c.superFrom === undefined ? 'credits' : 'superFrom';
  const points = c.superPointsFrom === undefined ? 'points' : 'superPointsFrom';
  for (const g of fresh) {
    next[gold] = Math.max(0, (next[gold] ?? 0) + g.amount);
    if (g.points) next[points] = Math.max(0, (next[points] ?? 0) + g.points);
    if (g.part && !next.parts?.includes(g.part)) next.parts = [...next.parts ?? [], g.part];
  }
  const delta = next[gold]! - c[gold]!;
  const previous = { ...c };
  Object.assign(c,next);
  if (!save('career', c)) {
    for (const k of Object.keys(next)) if (!(k in previous)) delete (c as any)[k];
    Object.assign(c,previous); return 0;
  }
  return delta;
}

export const FULL = 9_999_999;
interface Purse { parts?: string[]; credits: number; points?: number; superPointsFrom?: number; grants?: string[]; /** super account: the money from before, waiting */ superFrom?: number }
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
