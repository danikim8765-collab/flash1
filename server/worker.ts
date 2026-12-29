/**
 * The Cloudflare Worker behind `/api/*` and `/admin*`; everything else is the game's own files. See docs/ACCOUNTS.md.
 *
 * A code is 100 random bits and only its SHA-256 is stored. A document is only replaced by somebody who has seen the version that is
 * there (`base`), and what gets replaced goes to `history`.
 */
import { travels } from '../src/game/docs';

export interface Stmt { bind(...v: unknown[]): Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; all<T = Record<string, unknown>>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> }
export interface D1 { prepare(sql: string): Stmt; batch(list: Stmt[]): Promise<{ meta: { changes: number } }[]> }
export interface Env { DB?: D1; ADMIN_PASSWORD?: string; ASSETS: { fetch(r: Request): Promise<Response> } }

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created INTEGER NOT NULL, seen INTEGER NOT NULL, blocked INTEGER NOT NULL DEFAULT 0)',
  'CREATE TABLE IF NOT EXISTS docs (account TEXT NOT NULL, key TEXT NOT NULL, ver INTEGER NOT NULL, data TEXT, at INTEGER NOT NULL, PRIMARY KEY (account, key))',
  // kept = 1: lost in a choice between two records, never thrown away
  'CREATE TABLE IF NOT EXISTS history (n INTEGER PRIMARY KEY AUTOINCREMENT, account TEXT NOT NULL, key TEXT NOT NULL, data TEXT, at INTEGER NOT NULL, kept INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS history_doc ON history (account, key, kept, n)',
  'CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, account TEXT NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS tries (who TEXT PRIMARY KEY, n INTEGER NOT NULL, since INTEGER NOT NULL)',
];
const MAX_BODY = 4_000_000, MAX_DOC = 1_500_000, MAX_DOCS = 200, HISTORY = 20;
/** wrong codes or passwords before an address has to wait, and new accounts per address, within WINDOW */
export const TRIES = 10, SIGNUPS = 5, WINDOW = 10 * 60_000;

class Fail extends Error { constructor(readonly status: number, message: string) { super(message); } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const sha = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** 32 signs without the ones that look alike (no I, L, O, U) */
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function newCode() { const r = crypto.getRandomValues(new Uint8Array(20)); return [...r].map((v, i) => (i && i % 5 === 0 ? '-' : '') + ABC[v & 31]).join(''); }
/** as typed: any case, with or without dashes and spaces */
export const normalCode = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
export const cleanName = (s: unknown) => (typeof s === 'string' ? s.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 16) : '');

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
const bearer = (req: Request) => req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';

async function body(req: Request): Promise<any> {
  if (+(req.headers.get('content-length') ?? 0) > MAX_BODY) throw new Fail(413, 'too-big');
  const text = await req.text(); if (text.length > MAX_BODY) throw new Fail(413, 'too-big');
  try { const v = JSON.parse(text || '{}'); if (v && typeof v === 'object') return v; } catch { /* below */ }
  throw new Fail(400, 'bad-request');
}

// ───────────────────────── the game
async function signup(req: Request, db: D1) {
  const name = cleanName((await body(req)).name); if (!name) throw new Fail(400, 'no-name');
  const now = Date.now(); if (await count(db, 'new:' + address(req), now) > SIGNUPS) throw new Fail(429, 'slow-down');
  const id = crypto.randomUUID(), code = newCode();
  await db.prepare('INSERT INTO accounts (id, code, name, created, seen) VALUES (?, ?, ?, ?, ?)').bind(id, await sha(normalCode(code)), name, now, now).run();
  return json({ id, code, name });
}

async function who(req: Request, db: D1) {
  const ip = 'code:' + address(req), now = Date.now();
  if (await blocked(db, ip, TRIES, now)) throw new Fail(429, 'slow-down');
  const a = await db.prepare('SELECT id, name, blocked FROM accounts WHERE code = ?').bind(await sha(normalCode(bearer(req)))).first<{ id: string; name: string; blocked: number }>();
  if (!a) { await count(db, ip, now); throw new Fail(401, 'wrong-code'); }
  if (a.blocked) throw new Fail(403, 'blocked');
  await db.prepare('UPDATE accounts SET seen = ? WHERE id = ?').bind(now, a.id).run();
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
  if (puts.length > MAX_DOCS || keeps.length > MAX_DOCS || puts.some((p) => !goodKey(p?.key)) || keeps.some((p) => !goodKey(p?.key))) throw new Fail(400, 'bad-request');

  for (const k of keeps) await db.prepare('INSERT INTO history (account, key, data, at, kept) VALUES (?, ?, ?, ?, 1)').bind(a.id, k.key, text(k.data), now).run();

  const done: Record<string, number> = {};
  const room = puts.length ? MAX_DOCS - (await db.prepare('SELECT COUNT(*) AS n FROM docs WHERE account = ?').bind(a.id).first<{ n: number }>())!.n : 0;
  let added = 0;
  for (const p of puts) {
    const data = text(p.data), base = Number(p.base) || 0;
    if (base === 0) {
      if (added >= room) continue;
      const r = await db.prepare('INSERT INTO docs (account, key, ver, data, at) VALUES (?, ?, 1, ?, ?) ON CONFLICT DO NOTHING').bind(a.id, p.key, data, now).run();
      if (r.meta.changes) { done[p.key] = 1; added++; }
      continue;
    }
    // both or neither: a batch is one transaction
    const list = [db.prepare('UPDATE docs SET ver = ver + 1, data = ?, at = ? WHERE account = ? AND key = ? AND ver = ?').bind(data, now, a.id, p.key, base)];
    if (archived(p.key, !!p.lost)) list.unshift(db.prepare('INSERT INTO history (account, key, data, at, kept) SELECT account, key, data, ?, ? FROM docs WHERE account = ? AND key = ? AND ver = ?').bind(now, p.lost ? 1 : 0, a.id, p.key, base));
    const r = await db.batch(list);
    if (r[r.length - 1].meta.changes) {
      done[p.key] = base + 1;
      await db.prepare('DELETE FROM history WHERE account = ?1 AND key = ?2 AND kept = 0 AND n NOT IN (SELECT n FROM history WHERE account = ?1 AND key = ?2 AND kept = 0 ORDER BY n DESC LIMIT ?3)').bind(a.id, p.key, HISTORY).run();
    }
  }

  const known: Record<string, number> = b.known && typeof b.known === 'object' ? b.known : {};
  const heads = (await db.prepare('SELECT key, ver FROM docs WHERE account = ?').bind(a.id).all<{ key: string; ver: number }>()).results;
  const docs: { key: string; ver: number; data?: unknown }[] = [];
  for (const h of heads) {
    if (done[h.key] === h.ver || known[h.key] === h.ver) { docs.push(h); continue; }
    const r = await db.prepare('SELECT ver, data FROM docs WHERE account = ? AND key = ?').bind(a.id, h.key).first<{ ver: number; data: string | null }>();
    docs.push({ key: h.key, ver: r!.ver, data: r!.data === null ? null : JSON.parse(r!.data) });
  }
  const grants = (await db.prepare('SELECT id, amount FROM grants WHERE account = ? ORDER BY at').bind(a.id).all<{ id: string; amount: number }>()).results;
  return json({ id: a.id, name: a.name, docs, done, grants });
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
  const accounts = (await db.prepare('SELECT id, name, created, seen, blocked FROM accounts ORDER BY seen DESC').all<{ id: string; name: string; created: number; seen: number; blocked: number }>()).results;
  const rows = (await db.prepare("SELECT account, key, CASE WHEN key IN ('career', 'story') THEN data END AS data FROM docs WHERE data IS NOT NULL").all<{ account: string; key: string; data: string | null }>()).results;
  const grants = (await db.prepare('SELECT account, id, amount FROM grants').all<{ account: string; id: string; amount: number }>()).results;
  return json({
    users: accounts.map((a) => {
      const mine = rows.filter((r) => r.account === a.id), read = (key: string) => { try { return JSON.parse(mine.find((r) => r.key === key)?.data ?? 'null'); } catch { return null; } };
      const c = read('career'), s = read('story'), got: unknown[] = Array.isArray(c?.grants) ? c.grants : [];
      return {
        ...a, blocked: !!a.blocked,
        credits: c?.credits ?? null, parts: c?.parts?.length ?? 0, licenses: Object.keys(c?.licenses ?? {}).length, missions: Object.keys(c?.missions ?? {}).length,
        year: s?.year ?? null, round: s?.season?.round ?? null, rounds: s?.season?.rounds?.length ?? null, records: mine.filter((r) => r.key.startsWith('tt/')).length,
        /** given and not in the driver's account yet */
        waiting: grants.filter((g) => g.account === a.id && !got.includes(g.id)).reduce((t, g) => t + g.amount, 0),
      };
    }),
  });
}

async function act(req: Request, db: D1) {
  const b = await body(req), id = String(b.id ?? '');
  if (!(await db.prepare('SELECT 1 FROM accounts WHERE id = ?').bind(id).first())) throw new Fail(404, 'no-account');
  if (b.act === 'grant') {
    const amount = Number(b.amount), grant = String(b.grant ?? '');
    if (!Number.isInteger(amount) || amount < 1 || amount > 1_000_000 || grant.length < 8 || grant.length > 64) throw new Fail(400, 'bad-request');
    // the page makes up the number, so the same press sent twice pays once
    await db.prepare('INSERT OR IGNORE INTO grants (id, account, amount, at) VALUES (?, ?, ?, ?)').bind(grant, id, amount, Date.now()).run();
  } else if (b.act === 'rename') {
    const name = cleanName(b.name); if (!name) throw new Fail(400, 'no-name');
    await db.prepare('UPDATE accounts SET name = ? WHERE id = ?').bind(name, id).run();
  } else if (b.act === 'code') {
    const code = newCode();
    await db.prepare('UPDATE accounts SET code = ? WHERE id = ?').bind(await sha(normalCode(code)), id).run();
    return json({ code });
  } else if (b.act === 'block' || b.act === 'unblock') {
    await db.prepare('UPDATE accounts SET blocked = ? WHERE id = ?').bind(b.act === 'block' ? 1 : 0, id).run();
  } else throw new Fail(400, 'bad-request');
  return json({});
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
        if (path === '/api/admin/act' && post) return await act(req, db);
        throw new Fail(404, 'not-found');
      }
      if (path === '/api/signup' && post) return await signup(req, await open(env));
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
