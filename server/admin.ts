import type { D1, Stmt } from './worker';
import { partById } from '../src/data/parts';
import { careerScope, replaceFields } from '../src/game/careerScope';

export class Fail extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const schema = [
  'CREATE TABLE IF NOT EXISTS trash (account TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS audit (n INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT UNIQUE NOT NULL, account TEXT NOT NULL, name TEXT NOT NULL, act TEXT NOT NULL, detail TEXT NOT NULL, at INTEGER NOT NULL, scope TEXT)',
  'CREATE INDEX IF NOT EXISTS audit_account ON audit(account,n)',
  'CREATE TABLE IF NOT EXISTS snapshots (op TEXT NOT NULL, key TEXT NOT NULL, data TEXT, PRIMARY KEY(op,key))',
  'CREATE TABLE IF NOT EXISTS rewards (id TEXT NOT NULL, account TEXT NOT NULL, amount INTEGER NOT NULL, points INTEGER NOT NULL, part TEXT, at INTEGER NOT NULL, PRIMARY KEY(account,id))',
  'CREATE TABLE IF NOT EXISTS retired (account TEXT NOT NULL, id TEXT NOT NULL, op TEXT NOT NULL, PRIMARY KEY(account,id))',
  `CREATE VIEW IF NOT EXISTS payouts AS SELECT * FROM (
    SELECT id,account,amount,0 AS points,NULL AS part,at FROM grants UNION ALL SELECT * FROM rewards
  ) g WHERE NOT EXISTS (SELECT 1 FROM retired r WHERE r.account=g.account AND r.id=g.id)`,
];
export const epochSQL = 'SELECT coalesce(max(n),0) AS epoch FROM audit WHERE account=? AND scope IS NOT NULL';
interface Entry {
  n: number;
  op: string;
  act: string;
  scope: string;
  at: number;
}
interface Row {
  key: string;
  data: string | null;
}
const decode = (row: Row) => ({ ...row, data: row.data == null ? null : JSON.parse(row.data) });

export async function inspect(db: D1, id: string, before: number) {
  // Never send full checkpoints or ghost samples to the directory.
  const docs = (await db.prepare(`SELECT key,json_remove(data,'$.ghost') AS data,ver,at FROM docs
    WHERE account=? AND (key IN ('career','story') OR key LIKE 'tt/%') AND data IS NOT NULL`).bind(id).all<Row>()).results;
  const history = (
    await db
      .prepare(
        `SELECT n,key,at,kept,
    CASE WHEN key LIKE 'race/%' THEN json_extract(data,'$.info') ELSE json_remove(data,'$.ghost') END AS data
    FROM history WHERE account=? AND n<? ORDER BY n DESC LIMIT 30`,
      )
      .bind(id, before)
      .all<Row>()
  ).results;
  const snapshots = (await db.prepare('SELECT n,scope,act,at FROM audit WHERE account=? AND scope IS NOT NULL ORDER BY n DESC').bind(id).all())
    .results;
  const payouts = (await db.prepare('SELECT id,amount,points,part FROM payouts WHERE account=? ORDER BY at').bind(id).all()).results;
  return { docs: docs.map(decode), history: history.map(decode), snapshots, payouts };
}

const targets = (scope: string) => {
  switch (scope) {
    case 'all':
      return '1';
    case 'money':
    case 'potential':
    case 'parts':
      return "key='career'";
    case 'season':
      return "key IN ('story','race/season')";
    case 'laps':
      return "key LIKE 'tt/%'";
    default:
      throw new Fail(400, 'bad-scope');
  }
};

export async function manage(
  db: D1,
  b: any,
  auth: { cleanName(s: unknown): string; secret(b: any): { salt: string; key: string }; sha(s: string): Promise<string> },
) {
  const { act } = b,
    id = String(b.id ?? ''),
    now = Date.now();
  const bulk = id === '*' && act === 'grant';
  const a = bulk
    ? { name: '전체', deleted: 0 }
    : await db
        .prepare('SELECT name, EXISTS(SELECT 1 FROM trash WHERE account=id) AS deleted FROM accounts WHERE id=?')
        .bind(id)
        .first<{ name: string; deleted: number }>();
  if (!a) throw new Fail(404, 'no-account');
  if (!!a.deleted !== (act === 'undelete')) throw new Fail(409, 'deleted');
  const op = act === 'grant' ? b.grant : crypto.randomUUID();
  const list: Stmt[] = [];
  const add = (sql: string, ...values: unknown[]) => list.push(db.prepare(sql).bind(...values));
  let detail = '',
    scope: string | null = null;
  // Recheck the account and the revision inside the same transaction as the audit entry.
  let guard = bulk ? '1' : `EXISTS(SELECT 1 FROM accounts WHERE id=? AND name=? AND EXISTS(SELECT 1 FROM trash WHERE account=id)=?)`;
  const args: unknown[] = bulk ? [] : [id, a.name, a.deleted];
  if (act === 'grant') {
    const kind = b.kind ?? 'gold',
      part = kind === 'part' ? b.part : null;
    const amount = kind === 'part' ? 0 : b.amount;
    if (
      typeof op !== 'string' ||
      !/^[\w-]{8,64}$/.test(op) ||
      !['gold', 'points', 'part'].includes(kind) ||
      (kind === 'part'
        ? typeof part !== 'string' || !partById(part)?.price
        : !Number.isInteger(amount) || !amount || Math.abs(amount) > 1_000_000 || (bulk && amount < 0))
    )
      throw new Fail(400, 'bad-request');
    detail = part ? partById(part)!.name : (amount > 0 ? '+' : '') + amount + (kind === 'gold' ? ' 골드' : ' 포인트');
    add(
      `INSERT INTO rewards SELECT ?,id,?,?,?,? FROM accounts WHERE (id=? OR ?='*') AND id NOT IN (SELECT account FROM trash)`,
      op,
      kind === 'gold' ? amount : 0,
      kind === 'points' ? amount : 0,
      part,
      now,
      id,
      id,
    );
  } else if (act === 'rename') {
    detail = auth.cleanName(b.name);
    if (!detail) throw new Fail(400, 'no-name');
    add('UPDATE accounts SET name=?,login=? WHERE id=?', detail, detail.toLowerCase(), id);
  } else if (act === 'password') {
    const s = auth.secret(b);
    add("DELETE FROM tries WHERE who=(SELECT 'name:'||login FROM accounts WHERE id=?)", id);
    add('UPDATE accounts SET salt=?,pass=? WHERE id=?', s.salt, await auth.sha(s.key), id);
  } else if (act === 'super') add('INSERT OR IGNORE INTO supers VALUES (?)', id);
  else if (act === 'unsuper') add('DELETE FROM supers WHERE account=?', id);
  else if (act === 'block' || act === 'unblock') add('UPDATE accounts SET blocked=? WHERE id=?', act === 'block' ? 1 : 0, id);
  else if (act === 'undelete') add('DELETE FROM trash WHERE account=?', id);
  else if (act === 'delete') {
    if (b.confirm !== a.name) throw new Fail(400, 'confirm');
    add('INSERT INTO trash VALUES (?,?)', id, now);
  } else if (act === 'reset' || act === 'restore' || act === 'undo') {
    if (b.confirm !== a.name) throw new Fail(400, 'confirm');
    const prior =
      act === 'undo' && Number.isSafeInteger(b.n)
        ? await db.prepare('SELECT op,scope FROM audit WHERE account=? AND n=? AND scope IS NOT NULL').bind(id, b.n).first<Entry>()
        : null;
    const old =
      act === 'restore' && Number.isSafeInteger(b.n)
        ? await db.prepare('SELECT key,data FROM history WHERE account=? AND n=?').bind(id, b.n).first<Row>()
        : null;
    if ((act === 'restore' && !old) || (act === 'undo' && !prior)) throw new Fail(404, 'not-found');
    scope = prior?.scope ?? (old ? 'doc:' + old.key : b.scope);
    if (typeof scope !== 'string' || (act === 'reset' && scope.startsWith('doc:'))) throw new Fail(400, 'bad-scope');
    const single = scope.startsWith('doc:'),
      filter = single ? 'key=?' : targets(scope);
    const params = single ? [id, scope.slice(4)] : [id];
    detail = scope + (act === 'reset' ? '' : ' #' + b.n);
    add(`INSERT INTO snapshots SELECT ?,key,data FROM docs WHERE account=? AND ${filter}`, op, ...params);
    // Every key retains a monotonic version, even a deleted record.
    if (prior && !careerScope(scope)) {
      add(
        `UPDATE docs SET data=(SELECT s.data FROM snapshots s WHERE s.op=? AND s.key=docs.key),ver=ver+1,at=?,dev='admin' WHERE account=? AND ${filter}`,
        prior.op,
        now,
        ...params,
      );
    } else if (old) {
      add(
        `INSERT INTO docs VALUES (?,?,1,?,?,'admin') ON CONFLICT(account,key) DO UPDATE SET data=excluded.data,ver=ver+1,at=excluded.at,dev='admin'`,
        id,
        old.key,
        old.data,
        now,
      );
    } else if (careerScope(scope)) {
      const row = await db
        .prepare("SELECT ver,data FROM docs WHERE account=? AND key='career'")
        .bind(id)
        .first<{ ver: number; data: string | null }>();
      guard += " AND coalesce((SELECT ver FROM docs WHERE account=? AND key='career'),0)=?";
      args.push(id, row?.ver ?? 0);
      const saved = prior ? await db.prepare("SELECT data FROM snapshots WHERE op=? AND key='career'").bind(prior.op).first<Row>() : null;
      if (row?.data || saved?.data) {
        const from = saved?.data ? JSON.parse(saved.data) : null;
        const c = replaceFields(JSON.parse(row?.data ?? '{}'), from, scope);
        if (from?.grants) c.grants = [...new Set([...(c.grants ?? []), ...from.grants])];
        add("UPDATE docs SET data=?,ver=ver+1,at=?,dev='admin' WHERE account=? AND key='career'", JSON.stringify(c), now, id);
      }
    } else add(`UPDATE docs SET data=NULL,ver=ver+1,at=?,dev='admin' WHERE account=? AND ${filter}`, now, ...params);

    // A rollback must restore gift eligibility as well as the balance, even
    // when undoing another undo. Partition receipts by the selected scope.
    if (['all', 'money', 'parts', 'doc:career'].includes(scope)) {
      const where = scope === 'money' ? 'part IS NULL' : scope === 'parts' ? 'part IS NOT NULL' : '1';
      add(`INSERT INTO snapshots SELECT ?,'$active',json_group_array(id) FROM payouts WHERE account=? AND ${where}`, op, id);
      add(`INSERT INTO retired SELECT account,id,? FROM payouts WHERE account=? AND ${where}`, op, id);
      if (prior) add(`DELETE FROM retired WHERE account=? AND id IN
        (SELECT value FROM json_each((SELECT data FROM snapshots WHERE op=? AND key='$active')))`, id, prior.op);
    }
  } else if (act !== 'revoke') throw new Fail(400, 'bad-request');
  if (['delete', 'password', 'revoke'].includes(act)) add('DELETE FROM sessions WHERE account=?', id);

  // The NOT NULL constraint aborts the entire D1 batch on a concurrent change.
  list.unshift(
    db
      .prepare(`INSERT INTO audit(op,account,name,act,detail,at,scope) VALUES(?,?,CASE WHEN ${guard} THEN ? END,?,?,?,?)`)
      .bind(op, id, ...args, a.name, act, detail, now, scope),
  );
  try {
    await db.batch(list);
  } catch (e) {
    if (act === 'grant' && (await db.prepare('SELECT 1 FROM audit WHERE op=? AND account=? AND detail=?').bind(op, id, detail).first())) return {};
    if (String(e).includes('accounts.login')) throw new Fail(409, 'name-taken');
    if (String(e).includes('constraint')) throw new Fail(409, 'changed');
    throw e;
  }
  return {};
}
