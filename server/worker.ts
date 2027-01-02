/**
 * The Cloudflare Worker behind `/api/*` and `/admin*`; everything else is the game's own files. See docs/ACCOUNTS.md.
 *
 * A password arrives already stretched (src/game/secret.ts) and only a hash of that is stored; a device then holds a random token. A document is only replaced by somebody who has seen the version that is
 * there (`base`), and what gets replaced goes to `history`.
 */
import { Fail, epochSQL, inspect, manage, schema } from './admin';
import { travels } from '../src/game/docs';
import { SIGNUPS, TRIES, WINDOW } from './limits';

export interface Stmt { bind(...v: unknown[]): Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; all<T = Record<string, unknown>>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> }
export interface D1 { prepare(sql: string): Stmt; batch(list: Stmt[]): Promise<{ meta: { changes: number } }[]> }
export interface Env { DB?: D1; ADMIN_PASSWORD?: string; ASSETS: { fetch(r: Request): Promise<Response> } }

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE, name TEXT NOT NULL, salt TEXT NOT NULL, pass TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, account TEXT NOT NULL, created INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS docs (account TEXT NOT NULL, key TEXT NOT NULL, ver INTEGER NOT NULL, data TEXT, at INTEGER NOT NULL, dev TEXT NOT NULL, PRIMARY KEY (account, key))',
  // kept = 1: lost in a choice between two records, never thrown away
  'CREATE TABLE IF NOT EXISTS history (n INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, key TEXT NOT NULL, data TEXT, at INTEGER NOT NULL, kept INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS history_doc ON history (account, key, kept, n)',
  // its own table: `accounts` is already out there, and nothing in it has to change for this
  'CREATE TABLE IF NOT EXISTS supers (account TEXT PRIMARY KEY)',
  'CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, account TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, n INTEGER NOT NULL, since INTEGER NOT NULL)',
  ...schema,
];
const MAX_BODY = 4_000_000, MAX_DOC = 1_500_000, MAX_DOCS = 200, HISTORY = 20;
/** D1's free plan allows 50 queries per request, so the game sends a few documents at a time */
const AT_ONCE = 8;
const SESSION_LIFE = 30 * 24 * 60 * 60_000;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const cleanName = (s: unknown) => (typeof s === 'string' ? s.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 16) : '');
/** two names that differ only in capitals are the same name */
const loginOf = (name: string) => name.toLowerCase();
const random = () => [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** salt and stretched password as the browser sends them */
function secret(b: any) {
  if (!/^[0-9a-f]{32}$/.test(b.salt) || !/^[0-9a-f]{64}$/.test(b.key)) throw new Fail(400, 'bad-request');
  return { salt: b.salt as string, key: b.key as string };
}

const ready = new WeakMap<D1, Promise<unknown>>();
function open(env: Env): Promise<D1> {
  const db = env.DB; if (!db) throw new Fail(503, 'no-database');
  let p = ready.get(db);
  if (!p) { p = db.batch(SCHEMA.map((s) => db.prepare(s))); ready.set(db, p); p.catch(() => ready.delete(db)); }
  return p.then(() => db);
}

// ───────────────────────── slowing down whoever keeps guessing
/** counts one more and says how many that makes in the running window */
async function count(db: D1, who: string, now: number) {
  const r = await db.prepare('INSERT INTO tries (who, n, since) VALUES (?1, 1, ?2) ON CONFLICT(who) DO UPDATE SET n = CASE WHEN since < ?3 THEN 1 ELSE n + 1 END, since = CASE WHEN since < ?3 THEN ?2 ELSE since END RETURNING n')
    .bind(who, now, now - WINDOW).first<{ n: number }>();
  return r!.n;
}
const blocked = async (db: D1, who: string, max: number, now: number) => !!(await db.prepare('SELECT 1 FROM tries WHERE who = ? AND n >= ? AND since >= ?').bind(who, max, now - WINDOW).first());
const address = (req: Request) => req.headers.get('cf-connecting-ip') ?? 'local';
const bearer = (req: Request) => req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? '';

async function body(req: Request): Promise<any> {
  if (+(req.headers.get('content-length') ?? 0) > MAX_BODY) throw new Fail(413, 'too-big');
  const text = await req.text(); if (text.length > MAX_BODY) throw new Fail(413, 'too-big');
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object') return v; } catch { /* below */ }
  throw new Fail(400, 'bad-request');
}

// ───────────────────────── the game
async function session(db: D1, id: string, name: string, pass: string) {
  const token = random();
  await db.prepare('DELETE FROM sessions WHERE account=? AND created<=?').bind(id, Date.now() - SESSION_LIFE).run();
  const r = await db.prepare('INSERT INTO sessions SELECT ?,id,? FROM accounts WHERE id=? AND pass=? AND blocked=0 AND id NOT IN (SELECT account FROM trash)').bind(await sha(token), Date.now(), id, pass).run();
  if (!r.meta.changes) throw new Fail(401,'wrong');
  return json({ id, token, name });
}
const byName = (db: D1, name: string) => db.prepare('SELECT id, name, salt, pass, (blocked OR id IN (SELECT account FROM trash)) AS blocked FROM accounts WHERE login = ?').bind(loginOf(name)).first<{ id: string; name: string; salt: string; pass: string; blocked: number }>();

async function signup(req: Request, db: D1) {
  const b = await body(req), name = cleanName(b.name), s = secret(b); if (!name) throw new Fail(400, 'no-name');
  if (await byName(db, name)) throw new Fail(409, 'name-taken');
  const now = Date.now(); if (await count(db, 'new:' + address(req), now) > SIGNUPS) throw new Fail(429, 'slow-down');
  const id = crypto.randomUUID(), pass = await sha(s.key);
  const r = await db.prepare('INSERT INTO accounts (id, login, name, salt, pass, created, seen) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').bind(id, loginOf(name), name, s.salt, pass, now, now).run();
  if (!r.meta.changes) throw new Fail(409, 'name-taken');
  return session(db, id, name, pass);
}

/** the salt of a name, so that the browser can stretch the password; then, with `key`, the login itself */
async function login(req: Request, db: D1) {
  const b = await body(req), name = cleanName(b.name), ip = 'in:' + address(req), by = 'name:' + loginOf(name), now = Date.now();
  if ((await blocked(db, ip, TRIES, now)) || (await blocked(db, by, TRIES, now))) throw new Fail(429, 'slow-down');
  const a = await byName(db, name);
  if (b.key === undefined) {
    if (a) return json({ salt: a.salt });
    await count(db, ip, now); throw new Fail(401, 'wrong');
  }
  // counted before it is compared, so that many tries at once are counted as well
  const n = Math.max(await count(db, ip, now), await count(db, by, now));
  if (n > TRIES || !a || (await sha(String(b.key))) !== a.pass) throw new Fail(401, 'wrong');
  await db.batch([db.prepare('DELETE FROM tries WHERE who = ?').bind(by), db.prepare('UPDATE tries SET n = n - 1 WHERE who = ?').bind(ip)]);
  if (a.blocked) throw new Fail(403, 'blocked');
  return session(db, a.id, a.name, a.pass);
}

async function who(req: Request, db: D1) {
  const a = await db.prepare('SELECT a.id, a.name, (a.blocked OR a.id IN (SELECT account FROM trash)) AS blocked FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.token = ? AND s.created > ?').bind(await sha(bearer(req)), Date.now() - SESSION_LIFE).first<{ id: string; name: string; blocked: number }>();
  if (!a) throw new Fail(401, 'logged-out');
  if (a.blocked) throw new Fail(403, 'blocked');
  await db.prepare('UPDATE accounts SET seen = ? WHERE id = ?').bind(Date.now(), a.id).run();
  return a;
}

interface Put { key: string; base: number; data: unknown; lost?: boolean }
const goodKey = (k: unknown): k is string => typeof k === 'string' && k.length <= 64 && travels(k);
const text = (data: unknown) => { if (data === null || data === undefined) return null; const t = JSON.stringify(data); if (t.length > MAX_DOC) throw new Fail(413, 'too-big'); return t; };
/** race documents change every few seconds and are thrown away after the flag: only what somebody lost is worth keeping */
const archived = (key: string, lost: boolean) => lost || !key.startsWith('race/');

/**
 * One request for everything. `known` = the version of each document this device has seen, `put` = what it wants to replace,
 * `keep` = records it is about to throw away. Back comes every document with its version, with the data where it differs from `known`.
 */
async function sync(req: Request, db: D1) {
  const a = await who(req, db), b = await body(req), now = Date.now();
  const puts: Put[] = Array.isArray(b.put) ? b.put : [], keeps: { key: string; data: unknown }[] = Array.isArray(b.keep) ? b.keep : [];
  if (puts.length + keeps.length > AT_ONCE || puts.some((p) => !goodKey(p?.key)) || keeps.some((p) => !goodKey(p?.key))) throw new Fail(400, 'bad-request');

  // Epoch is read before the documents and checked again after. The SQL guard
  // also covers a reset or revocation between authentication and a write.
  const epoch = async () => (await db.prepare(epochSQL).bind(a.id).first<{epoch:number}>())!.epoch;
  const start = await epoch(), seen = Number.isSafeInteger(b.epoch) ? b.epoch : 0;
  const guard = `(${epochSQL})=? AND EXISTS(SELECT 1 FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.account=? AND s.token=? AND s.created>? AND a.blocked=0)`;
  const args = [a.id, seen, a.id, await sha(bearer(req)), now - SESSION_LIFE];
  for (const k of keeps) await db.prepare(`INSERT INTO history (account,key,data,at,kept) SELECT ?,?,?,?,1 WHERE ${guard}`).bind(a.id,k.key,text(k.data),now,...args).run();

  const dev = String(b.dev ?? '').slice(0, 64);
  const done: Record<string, number> = {};
  if (puts.length) {
    if (new Set(puts.map(p => p.key)).size !== puts.length ||
        puts.some(p => !Number.isSafeInteger(p.base) || p.base < 0)) throw new Fail(400, 'bad-request');

    // D1 batches roll back errors, but a stale UPDATE matching zero rows is
    // successful SQL. Check every base in one predicate and publish all rows
    // with one UPSERT. The history statements see the same pre-write snapshot.
    const checks = [guard, '(SELECT count(*) FROM docs WHERE account=?) + ? <= ?'];
    const values = [...args, a.id, puts.filter(p => !p.base).length, MAX_DOCS];
    for (const p of puts) {
      checks.push('coalesce((SELECT ver FROM docs WHERE account=? AND key=?),0)=?');
      values.push(a.id, p.key, p.base);
      // Reject pre-refund and pre-points writes together with their siblings.
      if (p.key === 'career' && p.base) {
        const c = p.data as { refund?: unknown; points?: number } | null;
        for (const field of ['refund', 'points'] as const) if (c?.[field] == null) {
          checks.push("NOT EXISTS(SELECT 1 FROM docs WHERE account=? AND key='career' AND json_extract(data,?) IS NOT NULL)");
          values.push(a.id, '$.' + field);
        }
      }
    }
    const valid = checks.join(' AND ');
    const history = puts.filter(p => p.base && archived(p.key, !!p.lost));
    const batch = history.map(p => db.prepare(`INSERT INTO history (account,key,data,at,kept)
      SELECT account,key,data,?,? FROM docs WHERE account=? AND key=? AND ${valid}`)
      .bind(now, p.lost ? 1 : 0, a.id, p.key, ...values));
    // D1 limits compound SELECTs to five terms. VALUES keeps the entire
    // request under one version guard, including the season and its reward.
    const rows = puts.map(() => '(?,?,?)').join(',');
    batch.push(db.prepare(`WITH incoming(key,ver,data) AS (VALUES ${rows})
      INSERT INTO docs (account,key,ver,data,at,dev)
      SELECT ?, key, ver, data, ?, ? FROM incoming WHERE ${valid}
      ON CONFLICT(account,key) DO UPDATE SET ver=excluded.ver,data=excluded.data,at=excluded.at,dev=excluded.dev`)
      .bind(...puts.flatMap(p => [p.key, p.base + 1, text(p.data)]), a.id, now, dev, ...values));
    const result = await db.batch(batch);
    if (result[batch.length - 1].meta.changes === puts.length) {
      for (const p of puts) done[p.key] = p.base + 1;
      for (const p of history) await db.prepare('DELETE FROM history WHERE account = ?1 AND key = ?2 AND kept = 0 AND n NOT IN (SELECT n FROM history WHERE account = ?1 AND key = ?2 AND kept = 0 ORDER BY n DESC LIMIT ?3)').bind(a.id, p.key, HISTORY).run();
    }
  }

  const known: Record<string, number> = b.known && typeof b.known === 'object' ? b.known : {};
  // one query for all of them. `mine`: this device wrote what is there, even if the answer to that never arrived
  const rows = (await db.prepare('SELECT key, ver, data, dev FROM docs WHERE account = ?').bind(a.id).all<{ key: string; ver: number; data: string | null; dev: string }>()).results;
  const docs = rows.map((r) => ({ key: r.key, ver: r.ver, mine: !!dev && r.dev === dev, ...(start === seen && (done[r.key] === r.ver || known[r.key] === r.ver) ? {} : { data: r.data === null ? null : JSON.parse(r.data) }) }));
  const grants = (await db.prepare('SELECT id, amount, points, part FROM payouts WHERE account = ? AND (? OR (part IS NULL AND points=0 AND amount>0)) ORDER BY at,id').bind(a.id,Number(b.epoch !== undefined)).all<{ id: string; amount: number }>()).results;
  const full = !!(await db.prepare('SELECT 1 FROM supers WHERE account = ?').bind(a.id).first());
  const scopes = start === seen ? [] : (await db.prepare('SELECT DISTINCT scope FROM audit WHERE account=? AND n>? AND scope IS NOT NULL').bind(a.id,seen).all<{scope:string}>()).results.map(r => r.scope);
  if (await epoch() !== start) throw new Fail(409,'retry');
  return json({ id: a.id, name: a.name, docs, done, grants, super: full, epoch: start, scopes });
}

// ───────────────────────── the owner's page
async function owner(req: Request, env: Env, db: D1) {
  const ip = 'admin:' + address(req), now = Date.now();
  if (await blocked(db, ip, TRIES, now)) throw new Fail(429, 'slow-down');
  // counted before it is compared, so that many tries at once are counted as well
  const n = await count(db, ip, now);
  if (n > TRIES || (await sha(bearer(req))) !== (await sha(env.ADMIN_PASSWORD!))) throw new Fail(401, 'wrong-password');
  await db.prepare('DELETE FROM tries WHERE who = ?').bind(ip).run();
}

async function users(db: D1) {
  const accounts = (await db.prepare('SELECT id, name, created, seen, blocked, (SELECT at FROM trash WHERE account=id) AS deleted FROM accounts ORDER BY seen DESC').all<{ id: string; name: string; created: number; seen: number; blocked: number }>()).results;
  const rows = (await db.prepare("SELECT account, key, CASE WHEN key IN ('career', 'story') THEN data END AS data FROM docs WHERE data IS NOT NULL").all<{ account: string; key: string; data: string | null }>()).results;
  const supers = (await db.prepare('SELECT account FROM supers').all<{ account: string }>()).results.map((r) => r.account);
  const grants = (await db.prepare('SELECT account, id, amount, points, part FROM payouts ORDER BY at,id').all<{ account: string; id: string; amount: number; points:number; part:string|null }>()).results;
  return json({
    users: accounts.map((a) => {
      const mine = rows.filter((r) => r.account === a.id), read = (key: string) => { try { return JSON.parse(mine.find((r) => r.key === key)?.data ?? 'null'); } catch { return null; } };
      const c = read('career'), s = read('story'), got: unknown[] = Array.isArray(c?.grants) ? c.grants : [];
      const pending = grants.filter(g => g.account === a.id && !got.includes(g.id));
      const delta = (key: 'points' | 'amount', balance: number) =>
        pending.reduce((v,g) => Math.max(0,v+g[key]), balance) - balance;
      return {
        ...a, blocked: !!a.blocked, super: supers.includes(a.id),
        credits: c?.superFrom ?? c?.credits ?? null, points: c?.superPointsFrom ?? c?.points ?? 0, parts: c?.parts?.length ?? 0, licenses: Object.keys(c?.licenses ?? {}).length, missions: Object.keys(c?.missions ?? {}).length,
        year: s?.year ?? null, round: s?.season?.round ?? null, rounds: s?.season?.rounds?.length ?? null, records: mine.filter((r) => r.key.startsWith('tt/')).length,
        /** given and not in the driver's account yet */
        pendingPoints: delta('points', c?.superPointsFrom ?? c?.points ?? 0),
        waiting: delta('amount', c?.superFrom ?? c?.credits ?? 0),
      };
    }),
  });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname, post = req.method === 'POST';
    try {
      // without the secret there is no such thing as an admin page
      if (path.startsWith('/admin') || path.startsWith('/api/admin')) {
        if (!env.ADMIN_PASSWORD) return new Response('Not found', { status: 404 });
        if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);
        const db = await open(env); await owner(req, env, db);
        if (path === '/api/admin/users') return await users(db);
        if (path === '/api/admin/act' && post) return json(await manage(db,await body(req),{ cleanName, secret, sha }));
        if (post && (path === '/api/admin/detail' || path === '/api/admin/audit')) {
          const b = await body(req), before = Number.isSafeInteger(b.before) ? b.before : Number.MAX_SAFE_INTEGER;
          if (path.endsWith('/detail')) return json(await inspect(db,String(b.id),before));
          return json(await db.prepare('SELECT n,account,name,act,detail,at FROM audit WHERE n<? ORDER BY n DESC LIMIT 50').bind(before).all());
        }
        throw new Fail(404, 'not-found');
      }
      if (path === '/api/signup' && post) return await signup(req, await open(env));
      if (path === '/api/login' && post) return await login(req, await open(env));
      if (path === '/api/logout' && post) {
        await (await open(env)).prepare('DELETE FROM sessions WHERE token=?').bind(await sha(bearer(req))).run();
        return json({});
      }
      if (path === '/api/password' && post) {
        const db = await open(env), a = await who(req,db), b = await body(req);
        const name = 'change:' + a.id;
        if (await count(db,name,Date.now()) > TRIES) throw new Fail(429,'slow-down');
        const s = secret(b), token = await sha(bearer(req));
        const result = await db.batch([
          db.prepare('UPDATE accounts SET salt=?,pass=? WHERE id=? AND pass=? AND EXISTS(SELECT 1 FROM sessions WHERE token=? AND created>?)')
            .bind(s.salt,await sha(s.key),a.id,await sha(String(b.current)),token,Date.now() - SESSION_LIFE),
          db.prepare('DELETE FROM sessions WHERE account=? AND token<>? AND changes()=1').bind(a.id,token)
        ]);
        if (!result[0].meta.changes) throw new Fail(400,'wrong');
        await db.prepare('DELETE FROM tries WHERE who=?').bind(name).run();
        return json({});
      }
      if (path === '/api/sync' && post) return await sync(req, await open(env));
      if (path.startsWith('/api/')) throw new Fail(404, 'not-found');
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  },
};
