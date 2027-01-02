import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { TRIES } from '../server/limits';
import worker, { type D1, type Env, type Stmt } from '../server/worker';
import { Account, FULL, bookGrants, setFull } from '../src/game/account';
import { newSalt, stretch } from '../src/game/secret';
import { memoryVault } from '../src/game/vault';
import { beginGuest, recover, saveOften, pack, load, memoryShelf, save, useShelf, forget, type Doc, type Shelf } from '../src/game/docs';

/** D1 as far as the worker uses it, on a real SQLite */
function d1() {
  // Use SQLite's parser limit, not a string check on generated SQL.
  const sql = new DatabaseSync(':memory:', { limits: { compoundSelect: 5, variableNumber: 100 } });
  const prepare = (q: string, v: unknown[] = []): Stmt & { exec(): { results: any[]; meta: { changes: number } } } => {
    const exec = () => {
      const s = sql.prepare(q), a = v as any[];
      // numbered parameters (?1) are bound by name in node:sqlite, plain ones by position
      const args = /\?\d/.test(q) ? [Object.fromEntries(a.map((x, i) => ['?' + (i + 1), x]))] : a;
      if (/^\s*SELECT|RETURNING/i.test(q)) return { results: s.all(...(args as any[])), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(...(args as any[])).changes) } };
    };
    return { exec, bind: (...w) => prepare(q, w), first: async () => (exec().results[0] ?? null) as any, all: async () => exec() as any, run: async () => exec() };
  };
  const db: D1 = { prepare: (q) => prepare(q), batch: async (l) => { sql.exec('BEGIN'); try { const r = (l as ReturnType<typeof prepare>[]).map((s) => s.exec()); sql.exec('COMMIT'); return r; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
  return { db, sql };
}

let env: Env, sql: DatabaseSync, online = true;
const PASS = 'test-only-password', PW = 'friend-password';
const post = (path: string, body: object, ip?: string, token?: string) => call(path, { method: 'POST', body: JSON.stringify(body), headers: token ? { authorization: 'Bearer ' + token } : {}, ip });
const call = async (path: string, o: RequestInit & { ip?: string } = {}) => {
  const req = new Request('https://game.test' + path, o); if (o.ip) req.headers.set('cf-connecting-ip', o.ip);
  return worker.fetch(req, env);
};
const net: typeof fetch = async (path, o) => { if (!online) throw new TypeError('offline'); return call(String(path), o); };
const admin = async (path: string, body?: object, password = PASS, ip?: string) => call('/api/admin/' + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + password }, body: body && JSON.stringify(body), ip });

function device() {
  const shelf: Shelf = memoryShelf(); let reloads = 0, idle = true;
  const account = new Account({ idle: () => idle, reload: () => void reloads++, money: (l, full) => { const c = load<any>('career'); if (!c) return; bookGrants(c, l); setFull(c, full); } }, net);
  const on = () => { useShelf(shelf); return account; };
  return { on, shelf, busy: (b: boolean) => (idle = !b), get reloads() { return reloads; } };
}
const career = (credits: number, extra: object = {}) => ({ credits, levels: { crew: 0, tyres: 0 }, parts: [] as string[], owned: [] as string[], licenses: {}, missions: {}, ...extra });
const credits = () => load<any>('career').credits as number;
const count = (q: string) => (sql.prepare(q).get() as { n: number }).n;

/** device A with records and an account, device B still empty */
async function pair(name = '하나') {
  const a = device(), b = device();
  a.on(); save('career', career(500, { parts: ['engine1'] })); save('story', { year: 2028, season: { round: 3 } }); save('tt/spa', { best: 100 });
  expect(await a.on().signup(name, PW)).toBeNull();
  return { a, b };
}

beforeEach(() => { const made = d1(); sql = made.sql; env = { DB: made.db, ADMIN_PASSWORD: PASS, ASSETS: { fetch: async () => new Response('page') } }; online = true; });

describe('account', () => {
  it('moves a guest once, flushes the final race and never seeds subsequent accounts, even after crash recovery', async () => {
    const shelf = memoryShelf(), vault = memoryVault();
    useShelf(shelf); await recover(vault);
    const a = new Account({ idle: () => true, reload() {}, money() {} }, net);
    const gold = career(870, { points: 90, potential: { wing: 3 }, parts: ['engine1'] });
    save('career', gold); save('story', { year: 2030 }); save('school', { passed: true }); save('season', { round: 3 });
    save('player', { seat: 1 }); save('ui', { circuit: 'spa' }); save('settings', { master: .3 }); save('keys', ['P']);
    save('race/season', { lap: 5 }); save('race/gp', { lap: 1 });
    expect(await a.signup('처음', PW)).toBeNull();
    saveOften('race/gp', { lap: 7 }); save('tt/spa/rain', { best: 100, ghost: { q: [1, 2] } });
    for (const name of ['둘째', '셋째', '넷째']) {
      expect(await a.logout()).toBeNull();
      expect(a.user).toBeNull();
      expect(await vault.all()).toEqual([]);
      expect(load('index')).toBeNull();
      expect(pack()).toEqual([]);
      expect(load('school')).toBeNull(); expect(load('season')).toBeNull();
      expect(load('settings')).toEqual({ master: .3 }); expect(load('keys')).toEqual(['P']);
      useShelf(shelf); await recover(vault); expect(pack()).toEqual([]);
      expect(await a.signup(name, PW)).toBeNull();
      expect(count("SELECT COUNT(*) AS n FROM docs d JOIN accounts a ON d.account=a.id WHERE a.name <> '처음'")).toBe(0);
    }
    expect(await a.logout()).toBeNull();
    expect(await a.login('처음', PW)).toBeNull();
    expect(load('career')).toEqual(gold);
    expect(load('story')).toEqual({ year: 2030 });
    expect(load('race/gp')).toEqual({ lap: 7 });
    expect(load('race/season')).toEqual({ lap: 5 });
    expect(load('tt/spa/rain')).toEqual({ best: 100, ghost: { q: [1, 2] } });
    expect(load('player')).toEqual({ seat: 1 }); expect(load('ui')).toEqual({ circuit: 'spa' });
  });

  it('cancelling a first comparison leaves the guest and the account untouched, even on reload', async () => {
    const { b } = await pair();
    b.on(); save('career', career(40)); save('race/season', { lap: 2 });
    const guest = pack(), server = () => sql.prepare('SELECT * FROM docs ORDER BY key').all(), before = server();
    await b.on().login('하나', PW);
    expect(b.on().conflict?.first).toBe(true);
    await b.on().sync();
    expect(load('account')).toBeNull();
    b.on().later(); await b.on().sync();
    expect(b.on().user).toBeNull(); expect(pack()).toEqual(guest); expect(server()).toEqual(before);
    expect(count('SELECT COUNT(*) AS n FROM history')).toBe(0);
    expect(await b.on().signup('다른이', PW)).toBeNull();
    expect(credits()).toBe(40);
  });

  it('keeps the owner and unsent records offline, blocked or revoked, until the same id returns', async () => {
    const { a, b } = await pair();
    await b.on().signup('다른이', PW);
    const acc = a.on(), { id } = load<any>('account');
    save('career', career(975)); save('race/gp', { lap: 12 });
    online = false;
    expect(await acc.logout()).toBe('offline');
    online = true;
    await admin('act', { id, act: 'block' });
    expect(await acc.logout()).toBe('blocked');
    expect(await acc.login('다른이', PW)).toBe('owner');
    await admin('act', { id, act: 'unblock' });
    sql.exec('DELETE FROM sessions');
    expect(await acc.logout()).toBe('login');
    expect(await acc.signup('새계정', PW)).toBe('owner');
    expect(await acc.login('다른이', PW)).toBe('owner');
    expect(load<any>('account').id).toBe(id);
    expect(credits()).toBe(975); expect(load('race/gp')).toEqual({ lap: 12 });
    expect(count("SELECT COUNT(*) AS n FROM docs WHERE data LIKE '%975%'")).toBe(0);
    await acc.login('하나', PW); expect(await acc.logout()).toBeNull();
    await device().on().login('하나', PW);
    expect(credits()).toBe(975); expect(load('race/gp')).toEqual({ lap: 12 });
  });

  it('does not clear a rejected batch, an unresolved conflict or a failed vault', async () => {
    const { a, b } = await pair();
    const host = { idle: () => true, reload() {}, money() {} };
    const refused = new Account(host, (path, opts) => net(path, { ...opts, body: JSON.stringify({ ...JSON.parse(String(opts?.body)), put: [] }) }));
    a.on(); save('career', career(901));
    expect(await refused.logout()).toBe('saveFailed');
    expect(credits()).toBe(901); expect(refused.user?.name).toBe('하나');
    await b.on().login('하나', PW); save('career', career(888)); await b.on().sync();
    expect(await a.on().logout()).toBe('saveFailed');
    expect(a.on().conflict?.first).toBe(false); expect(credits()).toBe(901);
    await a.on().choose('device');
    await recover({ ...memoryVault(), clear: async () => { throw Error('blocked'); } });
    expect(await refused.logout()).toBe('saveFailed');
    expect(credits()).toBe(901); expect(refused.user?.name).toBe('하나');
  });

  it('flushes edits made in flight, including a grant, and waits for a background sync', async () => {
    const { a } = await pair();
    a.on(); const { id } = load<any>('account');
    await admin('act', { id, act: 'grant', grant: 'gift-1234', amount: 65 });
    save('career', career(601));
    let changed = false;
    const acc = new Account({ idle: () => true, reload() {}, money(list) { bookGrants(load<any>('career'), list); } },
      async (path, opts) => {
        const result = await net(path, opts);
        if (!changed && JSON.parse(String(opts?.body)).put) {
          changed = true; save('career', career(602)); save('race/gp', { lap: 11 });
        }
        return result;
      });
    const background = acc.sync();
    expect(await acc.logout()).toBeNull(); await background;
    expect(pack()).toEqual([]);
    await device().on().login('하나', PW);
    expect(load('career')).toMatchObject({ credits: 667, grants: ['gift-1234'] });
    expect(load('race/gp')).toEqual({ lap: 11 });
  });

  it('never treats a partially uploaded signup as a guest', async () => {
    useShelf(memoryShelf());
    for (let i = 0; i < 10; i++) save('tt/' + i, { best: 90 + i });
    const acc = new Account({ idle: () => true, reload() {}, money() {} }, async (path, opts) => {
      const result = await net(path, opts);
      if (JSON.parse(String(opts?.body)).put) throw Error('lost reply');
      return result;
    });
    expect(await acc.signup('처음', PW)).toBe('offline');
    expect(await acc.signup('두번', PW)).toBe('owner');
    expect(await acc.logout()).toBe('offline');
    expect(pack()).toHaveLength(10);
    expect(count('SELECT COUNT(*) AS n FROM accounts')).toBe(1);
    expect(await acc.logout()).toBeNull();
    expect(count('SELECT COUNT(*) AS n FROM docs')).toBe(10);
  });

  it('requires a matching read-back, and sends the newest checkpoint if it changes during verification', async () => {
    const { a } = await pair();
    a.on(); save('race/gp', { lap: 5 });
    const host = { idle: () => true, reload() {}, money() {} };
    let mismatch = true, changed = false;
    const acc = new Account(host, async (path, opts) => {
      const result = await net(path, opts);
      const body = JSON.parse(String(opts?.body));
      if (path !== '/api/sync' || body.put || body.known['tt/spa']) return result;
      if (mismatch) {
        const snapshot = await result.json() as any;
        snapshot.docs.find((d: Doc) => d.key === 'race/gp').data = { lap: 1 };
        return Response.json(snapshot);
      }
      if (!changed) { changed = true; save('race/gp', { lap: 6 }); }
      return result;
    });
    expect(await acc.logout()).toBe('saveFailed');
    expect(acc.user?.name).toBe('하나'); expect(load('race/gp')).toEqual({ lap: 5 });
    mismatch = false;
    expect(await acc.logout()).toBeNull();
    await device().on().login('하나', PW);
    expect(load('race/gp')).toEqual({ lap: 6 });
  });

  it('keeps a previous session intact if the owner changes during logout', async () => {
    const { a, b } = await pair();
    await b.on().signup('친구', PW);
    save('career', career(75));
    const friend = load('account');
    a.on(); save('career', career(999));
    const stale = new Account({ idle: () => true, reload() {}, money() {} }, async (path, opts) => {
      const response = await net(path, opts);
      b.on();
      return response;
    });
    expect(await stale.logout()).not.toBeNull();
    expect(load('account')).toEqual(friend); expect(credits()).toBe(75);
    expect(a.on().user?.name).toBe('하나'); expect(credits()).toBe(999);
  });

  it('a nickname and password bring everything to another device', async () => {
    const { b } = await pair();
    b.on(); save('career', career(0)); // what the game writes by itself at the first start
    expect(await b.on().login('하나', PW)).toBeNull();
    expect(b.on().conflict).toBeNull();
    expect(credits()).toBe(500); expect(load<any>('story').year).toBe(2028); expect(load<any>('tt/spa').best).toBe(100); expect(b.reloads).toBe(1);
  });

  it('archives a replaced server record but never uploads a rejected guest', async () => {
    for (const side of ['device', 'server'] as const) {
      const { a, b } = await pair(side);
      b.on(); save('career', career(70)); save('tt/monza', { best: 80 });
      await b.on().login(side, PW);
      expect(b.on().conflict).toMatchObject({ first: true, device: { credits: 70 }, server: { credits: 500 } });
      expect(credits()).toBe(70); // nothing moves before the answer
      a.on(); await a.on().sync(); expect(credits()).toBe(500);
      await b.on().choose(side);
      expect(b.on().conflict).toBeNull();
      expect(credits()).toBe(side === 'device' ? 70 : 500);
      await a.on().sync(); expect(credits()).toBe(side === 'device' ? 70 : 500);
      const lost = side === 'device' ? '"credits":500' : '"credits":70';
      expect(count(`SELECT COUNT(*) AS n FROM history WHERE kept = 1 AND key = 'career' AND data LIKE '%${lost}%'`)).toBe(side === 'device' ? 1 : 0);
    }
  });

  it('asks when two devices went their own ways, and takes the faster lap without asking', async () => {
    const { a, b } = await pair();
    b.on(); await b.on().login('하나', PW);
    online = false;
    b.on(); save('career', career(900)); save('tt/spa', { best: 90 }); await b.on().sync();
    expect(b.on().status).toBe('offline'); expect(credits()).toBe(900);
    a.on(); save('career', career(600)); save('tt/spa', { best: 95 });
    online = true;
    await a.on().sync(); await b.on().sync();
    expect(b.on().conflict).toMatchObject({ first: false }); expect(credits()).toBe(900); expect(load<any>('tt/spa').best).toBe(90);
    await b.on().choose('server'); expect(credits()).toBe(600); expect(load<any>('story').year).toBe(2028);
    await a.on().sync(); expect(load<any>('tt/spa').best).toBe(90); expect(a.on().conflict).toBeNull();
  });

  it('enforces the D1 five-term compound SELECT limit in the test database', () => {
    const five = Array(5).fill('SELECT 1').join(' UNION ALL ');
    expect(sql.prepare(five).all()).toHaveLength(5);
    expect(() => sql.prepare(five + ' UNION ALL SELECT 1')).toThrow(/too many terms in compound SELECT/);
  });

  it.each([6, 7, 8, 22, 200])('uploads %i guest records on signup and reopens the account', async n => {
    const d = device(), a = d.on();
    beginGuest();
    save('career', career(800)); save('story', { year: 2028 });
    for (let i = 2; i < n; i++) save('tt/' + i, { best: i + 50 });
    expect(await a.signup('가입', PW)).toBeNull();
    expect(a.conflict?.first).toBe(true);
    await a.choose('device');
    expect(a.status).toBe('ok');
    expect(count('SELECT COUNT(*) n FROM docs WHERE ver=1')).toBe(n);
    useShelf(d.shelf);
    await new Account({ idle: () => true, reload() {}, money() {} }, net).sync();
    expect(load('account')).toMatchObject({ ready: true, transfer: { complete: true } });
    expect(pack()).toHaveLength(n);
  });

  it('saves offline edits and flushes another full batch before logout', async () => {
    const a = device().on();
    expect(await a.signup('복귀', PW)).toBeNull();
    const laps = (best: number) => { for (let i = 0; i < 16; i++) save('tt/' + i, { best: best + i }); };
    online = false;
    laps(100); await a.sync(); expect(a.status).toBe('offline');
    online = true;
    await a.sync(); expect(a.status).toBe('ok');
    expect(count('SELECT COUNT(*) n FROM docs WHERE ver=1')).toBe(16);
    laps(90);
    expect(await a.logout()).toBeNull();
    expect(count('SELECT COUNT(*) n FROM docs WHERE ver=2')).toBe(16);
    expect(count('SELECT COUNT(*) n FROM history')).toBe(16);
    expect(await a.login('복귀', PW)).toBeNull();
    expect(load('tt/15')).toEqual({ best: 105 });
  });

  it('uploads many records a few at a time', async () => {
    const a = device(); a.on(); for (let i = 0; i < 30; i++) save(`tt/c${i}`, { best: 60 + i });
    await a.on().signup('많음', PW); expect(a.on().status).toBe('ok'); expect(count('SELECT COUNT(*) AS n FROM docs')).toBe(30);
  });

  it('does not ask about its own write when only the answer was lost', async () => {
    const { a } = await pair();
    a.on(); save('career', career(510));
    let cut = true;
    const flaky: typeof fetch = async (p, o) => { const r = await net(p, o); if (cut && String(o!.body).includes('"put":[{')) { cut = false; throw new TypeError('lost'); } return r; };
    const same = new Account({ idle: () => true, reload: () => {}, money: () => {} }, flaky);
    await same.sync(); expect(same.status).toBe('offline');
    save('career', career(520)); await same.sync();
    expect(same.conflict).toBeNull(); expect(count("SELECT COUNT(*) AS n FROM docs WHERE data LIKE '%520%'")).toBe(1);
  });

  it('does not exchange records in the middle of a race, and keeps what is written meanwhile', async () => {
    const { a, b } = await pair();
    b.on(); await b.on().login('하나', PW);
    a.on(); save('career', career(800)); save('race/season', { lap: 4 }); await a.on().sync();
    b.busy(true); await b.on().sync(); expect(credits()).toBe(500);
    b.busy(false); await b.on().sync(); expect(credits()).toBe(800); expect(load<any>('race/season').lap).toBe(4);
    a.on(); forget('race/season'); await a.on().sync(); await b.on().sync(); expect(load('race/season')).toBeNull();
  });

  it('pays money once, whatever happens to the records', async () => {
    const { a, b } = await pair();
    const id = (sql.prepare('SELECT id FROM accounts').get() as { id: string }).id;
    const gift = { id, act: 'grant', amount: 1000, grant: 'gift-0001' };
    await admin('act', gift); await admin('act', gift); // the same press twice
    a.on(); save('career', career(520)); // earned while the gift was on its way
    await a.on().sync(); await a.on().sync(); await a.on().sync();
    expect(credits()).toBe(1520);
    b.on(); await b.on().login('하나', PW); await b.on().sync(); expect(credits()).toBe(1520);
    // a device with records of its own takes over the account: its career gets the gift, once
    const c = device(); c.on(); save('career', career(10)); await c.on().login('하나', PW); await c.on().choose('device'); await c.on().sync();
    expect(credits()).toBe(1010);
    await a.on().sync(); expect(credits()).toBe(1010);
    expect((await (await admin('users')).json() as any).users[0]).toMatchObject({ credits: 1010, waiting: 0, year: null });
  });

  it('saves the fourth consecutive potential upgrade with a full super account balance', async () => {
    const { loadCareer, train } = await import('../src/game/career');
    useShelf(memoryShelf());
    const c = loadCareer(null);
    const account = new Account({ idle: () => true, reload: () => {}, money: (_, full) => { setFull(c, full); } }, net);
    await account.signup('훈련', PW);
    await admin('act', { id: load<{ id: string }>('account')!.id, act: 'super' });
    await account.sync();
    const stop = account.watch();
    try {
      for (let i = 0; i < 4; i++) expect(train(c, 'start')).toBe(true);
      expect(loadCareer(null)).toMatchObject({ potential: { start: 4 }, credits: FULL, points: FULL });
      expect(c.points).toBe(FULL);
    } finally { stop(); }
  });

  it('keeps a super account full, and gives its own money back afterwards', async () => {
    const { a, b } = await pair();
    const friend = device(); friend.on(); save('career', career(40)); await friend.on().signup('친구', PW);
    const id = (name: string) => (sql.prepare('SELECT id FROM accounts WHERE name = ?').get(name) as { id: string }).id;
    const theirs = () => JSON.stringify(sql.prepare('SELECT * FROM docs WHERE account = ? ORDER BY key').all(id('친구')));
    const before = theirs();
    expect((await admin('act', { id: id('하나'), act: 'super' }, 'guess')).status).toBe(401);
    await admin('act', { id: id('하나'), act: 'super' });

    const stop = a.on().watch(); await a.on().sync(); expect(credits()).toBe(FULL);
    // spent the way the garage spends: taken off and saved
    const c = load<any>('career'); c.credits -= 300; c.parts.push('wing1'); save('career', c); expect(credits()).toBe(FULL);
    await admin('act', { id: id('하나'), act: 'grant', amount: 1000, grant: 'gift-0002' });
    await a.on().sync(); await a.on().sync(); expect(credits()).toBe(FULL);
    b.on(); await b.on().login('하나', PW); await b.on().sync(); expect(credits()).toBe(FULL); expect(b.on().conflict).toBeNull();

    await admin('act', { id: id('하나'), act: 'unsuper' });
    a.on(); await a.on().sync(); expect(credits()).toBe(1500); expect(load<any>('career').parts).toEqual(['engine1', 'wing1']);
    await a.on().sync(); b.on(); await b.on().sync(); expect(credits()).toBe(1500); expect(b.on().conflict).toBeNull();
    stop();
    friend.on(); await friend.on().sync(); expect(credits()).toBe(40); expect(theirs()).toBe(before);
  });

  it('does not leave the full purse behind on logout, and nothing on the device makes a super account', async () => {
    const { a } = await pair();
    const id = (sql.prepare('SELECT id FROM accounts').get() as { id: string }).id;
    await admin('act', { id, act: 'super' });
    a.on(); await a.on().sync(); expect(credits()).toBe(FULL);
    expect(await a.on().logout()).toBeNull(); expect(load('career')).toBeNull();
    expect(await a.on().login('하나', PW)).toBeNull(); expect(a.on().conflict).toBeNull(); expect(credits()).toBe(FULL);

    await admin('act', { id, act: 'unsuper' }); await a.on().sync();
    const stop = a.on().watch(), state = load<any>('account'); save('account', { ...state, super: true, full: true });
    save('career', { ...load<any>('career'), credits: 3 }); await a.on().sync(); expect(credits()).toBe(3); stop();
  });

  it('keeps others out', async () => {
    const { a, b } = await pair();
    const row = sql.prepare('SELECT * FROM accounts').get() as { id: string; salt: string };
    const stored = JSON.stringify([row, sql.prepare('SELECT * FROM sessions').all()]);
    expect(stored).not.toContain(PW); expect(stored).not.toContain(await stretch(PW, row.salt));
    expect(await b.on().signup('하나', 'another-password')).toBe('taken');
    expect(await b.on().login('하나', 'not-the-password')).toBe('wrong');
    expect(await b.on().login('없는사람', PW)).toBe('wrong'); expect(b.on().user).toBeNull();
    // guessing one name is slowed down from wherever it comes, and the right password has to wait too
    const guess = (key: string, ip: string) => post('/api/login', { name: '하나', key }, ip);
    for (let i = 0; i < TRIES; i++) await guess('0'.repeat(64), `9.9.9.${i}`);
    expect((await guess(await stretch(PW, row.salt), '8.8.8.8')).status).toBe(429);
    a.on(); await a.on().sync(); expect(a.on().status).toBe('ok'); // whoever is in stays in
    // another account sees only its own, and no token is no way in
    const salt = newSalt(), other = await (await post('/api/signup', { name: '둘', salt, key: await stretch(PW, salt) })).json() as any;
    expect((await (await post('/api/sync', {}, undefined, other.token)).json() as any).docs).toEqual([]);
    expect((await post('/api/sync', {}, undefined, 'guess')).status).toBe(401);

    await admin('act', { id: row.id, act: 'block' }); await a.on().sync(); expect(a.on().status).toBe('blocked');
    await admin('act', { id: row.id, act: 'unblock' });
    expect((await admin('act', { id: row.id, act: 'rename', name: '둘' })).status).toBe(409);
    await admin('act', { id: row.id, act: 'rename', name: '새이름' }); await a.on().sync(); expect(a.on().user!.name).toBe('새이름');
    // a new password: every device logs in again, and nothing is lost on the way
    const fresh = newSalt(); await admin('act', { id: row.id, act: 'password', salt: fresh, key: await stretch('brand-new-password', fresh) });
    save('career', career(777)); await a.on().sync(); expect(a.on().status).toBe('login'); expect(credits()).toBe(777);
    expect(await a.on().login('새이름', PW)).toBe('wrong');
    expect(await a.on().login('새이름', 'brand-new-password')).toBeNull(); expect(a.on().conflict).toBeNull();
    expect(count("SELECT COUNT(*) AS n FROM docs WHERE key = 'career' AND data LIKE '%777%'")).toBe(1);
  });

  it('opens no admin page without the secret, and slows down guessing', async () => {
    env.ADMIN_PASSWORD = undefined;
    for (const path of ['/admin', '/admin.html', '/api/admin/users']) expect((await call(path)).status).toBe(404);
    env.ADMIN_PASSWORD = PASS;
    expect(await (await call('/admin')).text()).toBe('page');
    for (let i = 0; i < TRIES; i++) expect((await admin('users', undefined, 'no' + i, '3.3.3.3')).status).toBe(401);
    expect((await admin('users', undefined, PASS, '3.3.3.3')).status).toBe(429);
    expect((await admin('users', undefined, PASS, '4.4.4.4')).status).toBe(200);
  });

  it('starts on Cloudflare: the worker exports nothing but its handler', async () => {
    for (const v of Object.values(await import('../server/worker'))) expect(['function', 'object']).toContain(typeof v);
  });

  it('leaves the game alone without an account or without a database', async () => {
    const a = device(); a.on(); save('career', career(5)); await a.on().sync(); expect(a.on().status).toBe('off');
    env.DB = undefined;
    expect(await a.on().signup('셋', PW)).toBe('error'); expect(a.on().user).toBeNull(); expect(credits()).toBe(5);
  });
});

describe('nickname account and potential', () => {
  it('transfers the retired levels, money, notice and purchases as one document', async () => {
    const { loadCareer, newCareer, train, takeRefundNotice } = await import('../src/game/career');
    const a = device(), b = device(), stale = device();
    const { refund, potential, points, ...before } = newCareer(null, {});
    const old = { ...before, credits:10, levels:{crew:4,tyres:3}, grants:['gift'], missions:{clean:'gold'} };
    a.on(); save('career',old); save('race/gp',{lap:4}); save('story',{year:2029});
    await a.on().signup('레이스', PW);
    await stale.on().login('레이스', PW);
    a.on();
    const c = loadCareer(null);
    expect(takeRefundNotice(c)).toBe(1960);
    c.points = 44;
    expect(train(c,'rescue')).toBe(true);
    await a.on().sync();
    await b.on().login('레이스',PW);
    const check = () => {
      const copy = loadCareer(null);
      expect(copy).toMatchObject({ credits:1970, points:19, potential:{rescue:1}, grants:['gift'], missions:{clean:'gold'} });
      expect(takeRefundNotice(copy)).toBe(0);
      expect(load('race/gp')).toEqual({lap:4}); expect(load('story')).toEqual({year:2029});
    };
    check();
    // Even a cached pre-upgrade client which has seen the latest version can't restore retired levels.
    const { token, seen } = load<any>('account');
    const r = await post('/api/sync',{ known:{}, put:[{key:'career',data:old,base:seen.career.ver}] },undefined,token);
    expect((await r.json() as any).done.career).toBeUndefined();
    stale.on(); loadCareer(null);
    await stale.on().sync();
    if (stale.on().conflict) await stale.on().choose('server');
    check(); await stale.on().sync();
    await a.on().sync(); check();
  },30000);
  it('migrates only the selected account when it is still on the old build', async () => {
    const { loadCareer, newCareer, train, takeRefundNotice } = await import('../src/game/career');
    const a = device(), b = device();
    const { refund, potential, points, ...before } = newCareer(null, {});
    const old = { ...before, credits:10, levels:{crew:1,tyres:0} };
    a.on(); save('career', { ...old, missions:{ clean:'silver' } });
    await a.on().signup('구버전',PW);
    b.on(); save('career',old);
    const c = loadCareer(null);
    expect(takeRefundNotice(c)).toBe(140);
    c.points = 25;
    expect(train(c,'start')).toBe(true);
    await b.on().login('구버전',PW); await b.on().choose('server');
    expect(loadCareer(null)).toMatchObject({ credits:150, points:0, potential:{start:0}, missions:{clean:'silver'} });
    expect(takeRefundNotice(loadCareer(null))).toBe(140);
    await b.on().sync(); await a.on().sync();
    expect(loadCareer(null)).toMatchObject({ credits:150, points:0, potential:{start:0}, refund:{seen:true} });
  },30000);
  it('recognises potential alone at zero balance as worth keeping on first login',async()=>{
    const { newCareer,train,loadCareer } = await import('../src/game/career');
    const a = device(), b = device(); a.on();
    const c = newCareer(null,{}); c.points = 25; train(c,'wing');
    await a.on().signup('날개',PW);
    b.on(); loadCareer(null);
    await b.on().login('날개', PW);
    expect(loadCareer(null).potential.wing).toBe(1);
    expect(credits()).toBe(0);
  },30000);
});

it('syncs points-only careers, protects them from old writes and restores both balances after super', async () => {
  const { newCareer } = await import('../src/game/career');
  const a = device(), b = device();
  a.on(); save('career', { ...newCareer(null, {}), points: 61 });
  await a.on().signup('연습', PW);
  const { token, seen, id } = load<any>('account');
  const { points, ...old } = load<any>('career');
  const r = await post('/api/sync', { known:{}, put:[{ key:'career', data:old, base:seen.career.ver }] }, undefined, token);
  expect((await r.json() as any).done.career).toBeUndefined();
  b.on(); save('career', { ...newCareer(null, {}), points: 5 });
  await b.on().login('연습',PW);
  expect(b.on().conflict).toMatchObject({ device:{ points:5 }, server:{ points:61 } });
  await b.on().choose('server');
  expect(load('career')).toMatchObject({ points:61, credits:0 });
  await admin('act', { id, act:'super' });
  await b.on().sync();
  expect(load('career')).toMatchObject({ points:FULL, credits:FULL });
  await admin('act', { id, act:'grant', grant:'gift-0091', amount:300 });
  await b.on().sync(); await b.on().sync();
  expect(await b.on().logout()).toBeNull();
  expect(load('career')).toBeNull();
  await admin('act', { id, act:'unsuper' });
  await b.on().login('연습', PW); await b.on().sync();
  expect(load('career')).toMatchObject({ points:61, credits:300 });
});

it('never carries unverified legacy training or a super balance into the chosen server career', async () => {
  const { newCareer, loadCareer, train } = await import('../src/game/career');
  const { refund, potential, points, ...base } = newCareer(null, {});
  const old = { ...base, levels: { crew: 1, tyres: 0 }, credits: 10 };
  const a = device(), b = device();
  a.on(); save('career', { ...old, missions: { clean: 'silver' } });
  await a.on().signup('이전', PW);
  b.on(); save('career', old);
  const migrated = loadCareer(null);
  // A previous release spent 25 of 150 before points existed.
  save('career', { ...migrated, credits: 125, points: undefined, potential: { ...migrated.potential, wing: 1 } });
  const c = loadCareer(null);
  c.points = 37;
  expect(train(c, 'chase')).toBe(true);
  expect(setFull(c, true)).toBe(true);
  await b.on().login('이전', PW);
  await b.on().choose('server');
  expect(loadCareer(null)).toMatchObject({ credits: 150, points: 0, potential: { wing: 0, chase: 0 }, missions: { clean: 'silver' } });
});

it('can explicitly choose an older device career over an account with points', async () => {
  const { newCareer, loadCareer } = await import('../src/game/career');
  const a = device(), b = device();
  a.on(); save('career', { ...newCareer(null, {}), points: 42 });
  await a.on().signup('기기', PW);
  const { points, ...legacy } = newCareer(null, {});
  b.on(); save('career', { ...legacy, credits: 910, parts: ['engine1'] });
  loadCareer(null);
  await b.on().login('기기', PW);
  expect(b.on().conflict).toBeTruthy();
  await b.on().choose('device');
  await a.on().sync();
  expect(load('career')).toMatchObject({ credits: 910, points: 0, parts: ['engine1'] });
});

describe('admin changes on a running game', () => {
  it('fences stale writes, including new keys, fast laps and a deferred in-race save', async () => {
    const { a, b } = await pair();
    await b.on().login('하나', PW);
    const { id, token } = load<any>('account');
    b.busy(true); save('tt/spa', { best: 50 }); save('race/gp', { lap: 2 });
    expect((await admin('act', { id, act: 'reset', scope: 'all', confirm: '하나' })).status).toBe(200);
    await b.on().sync();
    expect(credits()).toBe(500);
    const stale = await post('/api/sync', { put: [{ key: 'tt/new', base: 0, data: { best: 20 } }] }, undefined, token);
    expect((await stale.json() as any).done).toEqual({});
    b.busy(false); await b.on().sync(); await a.on().sync();
    for (const k of ['race/gp', 'tt/spa', 'story', 'tt/new']) expect(load(k)).toBeNull();
    expect(load<any>('career')?.credits ?? 0).toBe(0);
    expect(a.on().conflict).toBeNull();
    expect(count("SELECT COUNT(*) n FROM history WHERE key='race/gp' AND kept=1")).toBe(1);
    const { snapshots } = await (await admin('detail', { id })).json() as any;
    expect((await admin('act', { id, act: 'undo', n: snapshots[0].n, confirm: '하나' })).status).toBe(200);
    await a.on().sync(); expect(credits()).toBe(500); expect(load('tt/spa')).toEqual({ best: 100 });
  });

  it('deletes reversibly, revokes sessions and requires explicit confirmation', async () => {
    const { a } = await pair(), { id, token } = load<any>('account');
    for (const act of ['delete','reset']) expect((await admin('act', { id, act, scope: 'all' })).ok).toBe(false);
    expect((await admin('act', { id, act: 'delete', confirm: '하나' })).ok).toBe(true);
    expect((await post('/api/sync', {}, undefined, token)).status).toBe(401);
    expect(await device().on().login('하나', PW)).toBe('blocked');
    expect((await admin('act', { id, act: 'undelete' })).ok).toBe(true);
    expect(await a.on().login('하나', PW)).toBeNull(); expect(credits()).toBe(500);
  });
});

describe('storage, rewards and recovery', () => {
  it('keeps the guest in memory, then promotes every save including an in-progress checkpoint', async () => {
    const { beginGuest } = await import('../src/game/docs');
    const disk = memoryShelf(), vault = memoryVault();
    useShelf(disk); await recover(vault);
    beginGuest(); save('career',career(350)); save('school',{ passed:true }); save('settings',{ master:0 });
    saveOften('race/gp',{ lap:4 }); save('tt/spa',{ best:88 }); save('ui',{ name:'Guest' });
    expect(disk.keys()).toEqual(['settings']); expect(await vault.all()).toEqual([]);
    const a = new Account({ idle:()=>true, reload(){}, money(){} },net);
    expect(await a.signup('Guest',PW)).toBeNull();
    expect(a.conflict?.first).toBe(true);
    expect(count('SELECT COUNT(*) n FROM docs')).toBe(0);
    await a.choose('device');
    useShelf(disk); await recover(vault);
    expect(credits()).toBe(350); expect(load('race/gp')).toEqual({lap:4});
    expect(await a.logout()).toBeNull(); expect(pack()).toEqual([]);
    expect(await device().on().login('Guest',PW)).toBeNull(); expect(credits()).toBe(350);
  });

  it('honours an explicit server choice when an existing account is empty',async()=>{
    await device().on().signup('empty',PW);
    const a = device().on();save('career',career(33));await a.login('empty',PW);
    expect(a.conflict?.first).toBe(true);
    await a.choose('server'); expect(load('career')).toBeNull();
    expect(count("SELECT count(*) n FROM history WHERE kept=1")).toBe(0);
  });

  it('requires the previous password and revokes all other sessions',async()=>{
    const { a,b }=await pair();
    await b.on().login('하나',PW);
    expect(await a.on().password('incorrect',PW+'2')).toBe('wrong');
    expect(await a.on().password(PW,PW+'2')).toBeNull();
    await b.on().sync(); expect(b.on().status).toBe('login');
    await a.on().sync(); expect(a.on().status).toBe('ok');
    expect(await b.on().login('하나',PW+'2')).toBeNull();
    const { id }=load<any>('account'); await admin('act',{id,act:'revoke'});
    await a.on().sync(); expect(a.on().status).toBe('login');
    await b.on().sync(); expect(b.on().status).toBe('login');
  });

  it('books bulk awards once, validates parts and never replays removed grants',async()=>{
    const { a,b }=await pair(),{id}=load<any>('account');
    b.on(); save('career',career(20)); await b.on().signup('둘',PW);
    const give=(who:string,kind:string,amount:number,grant:string,part?:string)=>admin('act',{act:'grant',id:who,kind,amount,part,grant});
    for (let i=0;i<2;i++) {
      expect((await give('*','points',60,'points-01')).ok).toBe(true);
      expect((await give('*','part',0,'part-0001','front2')).ok).toBe(true);
    }
    expect((await give(id,'part',0,'invalid-1','nope')).ok).toBe(false);
    await give(id,'gold',-800,'debit-01'); await give(id,'points',-15,'debit-02');
    await b.on().sync(); expect(load('career')).toMatchObject({credits:20,points:60,parts:['front2']});
    await a.on().sync(); await a.on().sync();
    expect(load('career')).toMatchObject({credits:0,points:45,parts:['engine1','front2']});
    expect(count('SELECT count(*) n FROM audit')).toBe(4);
    for (const scope of ['parts','money']) {
      expect((await admin('act',{act:'reset',id,scope,confirm:'하나'})).ok).toBe(true);
      await a.on().sync(); await a.on().sync();
      expect(load('career')).toMatchObject({ credits:0,points:scope==='parts'?45:0,parts:[],kit:{engine:'engine0'} });
    }
    await give(id,'gold',100,'cash-new');
    await a.on().sync(); expect(credits()).toBe(100);
  });

  it('isolates scoped resets and prevents an old client writing with a freshly read base',async()=>{
    const {a}=await pair(),{id,token}=load<any>('account');
    save('career',career(750,{points:34,parts:['engine1'],potential:{wing:5}})); save('race/gp',{lap:4});save('race/season',{lap:7});
    await a.on().sync();
    for(const scope of ['season','laps','potential']){
      expect((await admin('act',{act:'reset',id,scope,confirm:'하나'})).ok).toBe(true);
      await a.on().sync();
      expect(load('story')).toBeNull();expect(load('race/season')).toBeNull();expect(load('race/gp')).toEqual({lap:4});
      expect(load('career')).toMatchObject({credits:750,points:34,parts:['engine1'],potential:{wing:scope==='potential'?0:5}});
      if (scope!=='season') expect(load('tt/spa')).toBeNull();
    }
    const base=count("SELECT ver n FROM docs WHERE key='career'");
    const stale=await post('/api/sync',{ put:[{key:'career',base,data:career(2)}]},undefined,token);
    expect((await stale.json() as any).done).toEqual({});
  });

  it('restores an owned history entry only, and all admin endpoints require authentication',async()=>{
    const {a,b}=await pair(),{id}=load<any>('account');
    save('career',career(990)); await a.on().sync();
    const {history}=await (await admin('detail',{id})).json() as any;
    const n=history.find((r:any)=>r.key==='career').n;
    for(const path of ['act','detail','audit','users']) expect((await admin(path,{id},'bad')).status).toBe(401);
    await b.on().signup('다른',PW);
    expect((await admin('act',{id:load<any>('account').id,act:'restore',n,confirm:'다른'})).ok).toBe(false);
    await admin('act',{id,act:'restore',n,confirm:'하나'});
    await a.on().sync(); expect(credits()).toBe(500);
    expect(JSON.stringify(await (await admin('audit',{})).json())).not.toContain('pass');
  });
});

it('preserves offline purchases across a money reset and subsequent training across its undo',async()=>{
  const {a}=await pair(),{id}=load<any>('account');
  save('career',career(190,{parts:['engine1','front1'],points:17}));
  await admin('act',{act:'reset',id,scope:'money',confirm:'하나'});
  await a.on().sync();
  expect(load('career')).toMatchObject({credits:0,points:0,parts:['engine1','front1']});
  save('career',{...load<any>('career'),potential:{start:2}});
  await a.on().sync();
  const n=count("SELECT n FROM audit WHERE act='reset'");
  await admin('act',{act:'undo',id,n,confirm:'하나'});
  await a.on().sync();
  expect(load('career')).toMatchObject({credits:500,potential:{start:2},parts:['engine1','front1']});
});

it('rejects an upload overtaken by an admin reset between comparison and commit',async()=>{
  await pair();
  const {id}=load<any>('account');
  save('career',career(999)); save('tt/new',{best:40});
  let fired=false;
  const a=new Account({idle:()=>true,reload(){},money(){}},async (path,opts)=>{
    if (!fired && JSON.parse(String(opts?.body)).put) {
      fired=true;
      await admin('act',{act:'reset',scope:'all',id,confirm:'하나'});
    }
    return net(path,opts);
  });
  await a.sync(); expect(a.status).toBe('saveFailed');
  await a.sync(); expect(load('tt/new')).toBeNull();
  expect(count('SELECT COUNT(*) n FROM docs WHERE data IS NOT NULL')).toBe(0);
});

it('parks a revoked device without exposing its unuploaded race to a different driver',async()=>{
  const {a}=await pair();
  const id=load<any>('account').id;
  save('career',career(876));save('race/gp',{lap:2});
  await admin('act',{act:'revoke',id});
  await a.on().sync();
  expect(await a.on().park()).toBe(true);
  expect(pack()).toEqual([]);expect(load('account')).toBeNull();
  expect(await a.on().signup('새친구',PW)).toBeNull();
  expect(load('career')).toBeNull(); expect(load('race/gp')).toBeNull();
  expect(await a.on().logout()).toBeNull();
  expect(await a.on().login('하나',PW)).toBeNull();
  expect(credits()).toBe(876); expect(load('race/gp')).toEqual({lap:2});
});

it('does not give a hidden old guest record to a different existing login',async()=>{
  const {beginGuest,offerLegacy}=await import('../src/game/docs');
  await pair();
  const a=device().on();
  save('career',career(812)); beginGuest();
  await a.login('하나',PW);
  expect(credits()).toBe(500);expect(await a.logout()).toBeNull();
  offerLegacy();
  expect(credits()).toBe(812);
  await a.signup('옛친구',PW);
  expect(a.conflict?.first).toBe(true);
  await a.choose('device');
  await a.logout();offerLegacy();
  expect(pack()).toEqual([]);
  expect(count("SELECT COUNT(*) n FROM history WHERE data LIKE '%812%'")).toBe(0);
});

it('restores gift eligibility with the snapshot, including undo of an undo',async()=>{
  const {a}=await pair(), {id}=load<any>('account');
  await admin('act',{act:'grant',id,grant:'gift-pending',amount:100});
  await admin('act',{act:'reset',id,scope:'money',confirm:'하나'});
  await a.on().sync();await a.on().sync();expect(credits()).toBe(0);
  for(const amount of [600,0]) {
    const n=count('SELECT MAX(n) n FROM audit');
    expect((await admin('act',{act:'undo',id,n,confirm:'하나'})).ok).toBe(true);
    await a.on().sync(); await a.on().sync(); await a.on().sync();
    expect(credits()).toBe(amount);
  }
});

describe('account transfer regressions', () => {
  const host = { idle: () => true, reload() {}, money() {} };
  it('never copies A to B after losing only localStorage', async () => {
    const vault = memoryVault(), disk = new Map<string, string>();
    useShelf(memoryShelf(disk)); await recover(vault);
    save('career', career(812, { points: 24 })); saveOften('race/gp', { lap: 7 });
    expect(await new Account(host, net).signup('계정A', PW)).toBeNull();
    const { id, generation } = load<{ id: string; generation: number }>('account')!;
    expect(generation).toBeGreaterThan(0);
    for (const [,copy] of await vault.all()) expect(copy).toMatchObject({ ownerId: id, generation });
    saveOften('race/gp', { lap: 8 }); // not on the server yet
    disk.clear();
    useShelf(memoryShelf(disk)); await recover(vault);
    const b = new Account(host, net);
    expect(await b.signup('계정B', PW)).toBeNull();
    await b.sync();
    for (const table of ['docs', 'history'])
      expect(count(`SELECT COUNT(*) n FROM ${table} d JOIN accounts a ON d.account=a.id WHERE a.name='계정B'`)).toBe(0);
    expect(pack()).toEqual([]);
    expect(await b.logout()).toBeNull();
    expect(await b.login('계정A', 'invalid-pw')).toBe('wrong');
    expect(pack()).toEqual([]);
    expect(await b.login('계정A', PW)).toBeNull();
    expect(b.conflict?.first).toBe(true);
    await b.choose('device');
    expect(load('career')).toMatchObject({ credits: 812, points: 24 });
    expect(load('race/gp')).toEqual({ lap: 8 });
  });

  it('resumes server choice after the first post-bind sync fails with an empty account', async () => {
    const { beginGuest } = await import('../src/game/docs');
    await device().on().signup('빈계정', PW);
    const disk = memoryShelf(), vault = memoryVault();
    useShelf(disk); await recover(vault); beginGuest(); save('career', career(531));
    const a = new Account(host, async (path, opts) => {
      if (path === '/api/sync' && disk.get('account')) throw Error('offline after bind');
      return net(path, opts);
    });
    expect(await a.login('빈계정', PW)).toBeNull();
    expect(a.conflict?.first).toBe(true);
    await a.choose('server');
    expect(a.status).toBe('offline');
    const { id } = load<{ id: string }>('account')!;
    expect(load('account')).toMatchObject({ ready: false, transfer: { accountId: id, side: 'server', versions: {}, complete: false } });
    expect(save('career', career(531))).toBe(false); // stale game while reloading
    useShelf(disk); await recover(vault);
    const restarted = new Account(host, net);
    await restarted.sync(); await restarted.sync();
    expect(count("SELECT COUNT(*) n FROM docs WHERE data LIKE '%531%'")).toBe(0);
    expect(count("SELECT COUNT(*) n FROM history WHERE data LIKE '%531%'")).toBe(0);
    expect(load('career')).toBeNull();
    expect(load('account')).toMatchObject({ ready: true, transfer: { complete: true } });
  });

  it('keeps the chosen 300 points and zero start after a matching legacy refund', async () => {
    const { newCareer, loadCareer, train } = await import('../src/game/career');
    const { refund, potential, ...base } = newCareer(null, {});
    const old = { ...base, levels: { crew: 1, tyres: 0 }, credits: 10 };
    const a = device().on();
    save('career', { ...old, points: 300 }); loadCareer(null);
    expect(await a.signup('환불', PW)).toBeNull();
    const receipt = loadCareer(null).refund;
    expect(receipt).toMatchObject({ id: expect.any(String), ownerId: load<any>('account').id });
    const b = device().on();
    save('career', { ...old, points: 32 }); expect(train(loadCareer(null), 'start')).toBe(true);
    expect(loadCareer(null).refund.id).not.toBe(receipt.id);
    await b.login('환불', PW);
    expect(b.conflict).toMatchObject({ device: { points: 7 }, server: { points: 300 } });
    await b.choose('server'); await b.sync();
    expect(loadCareer(null)).toMatchObject({ points: 300, potential: { start: 0 } });
    expect(JSON.parse(String(sql.prepare("SELECT data FROM docs WHERE key='career'").get()?.data)))
      .toMatchObject({ points: 300, potential: { start: 0 } });
  });

  it('rechecks the displayed server versions before replacing them and resumes the new choice', async () => {
    const { a, b } = await pair();
    const account = b.on();
    save('career', career(88));
    await account.login('하나', PW);
    expect(account.conflict?.server.credits).toBe(500);
    a.on(); save('career', career(900)); await a.on().sync();
    b.on(); await account.choose('device');
    expect(account.conflict?.server.credits).toBe(900);
    expect(load('account')).toMatchObject({ ready: false, transfer: { side: 'device', versions: { career: 1 } } });
    expect(count("SELECT COUNT(*) n FROM docs WHERE data LIKE '%900%'")).toBe(1);
    online = false;
    await account.choose('server');
    expect(account.status).toBe('offline');
    expect(load('account')).toMatchObject({ ready: false, transfer: { side: 'server', versions: { career: 2 } } });
    online = true;
    useShelf(b.shelf); await new Account(host, net).sync();
    expect(credits()).toBe(900);
    expect(count("SELECT COUNT(*) n FROM history WHERE data LIKE '%88%'")).toBe(0);
  });

  it('retries a device choice after the first upload reply is lost', async () => {
    const { b } = await pair();
    b.on(); save('career', career(73));
    for (let i = 0; i < 10; i++) save('tt/' + i, { best: 100 + i });
    const acc = new Account(host, async (path, opts) => {
      const res = await net(path, opts);
      if (JSON.parse(String(opts?.body)).put?.length) throw Error('lost batch');
      return res;
    });
    await acc.login('하나', PW); await acc.choose('device');
    expect(acc.status).toBe('offline');
    useShelf(b.shelf);
    const retry = new Account(host, net);
    await retry.sync();
    expect(retry.conflict).toBeNull();
    expect(load('account')).toMatchObject({ ready: true, transfer: { side: 'device', complete: true } });
    expect(count("SELECT COUNT(*) n FROM docs WHERE key LIKE 'tt/%' AND data IS NOT NULL")).toBe(10);
    expect(credits()).toBe(73);
  });

  it('asks before a legacy signup and never sends a hidden archive or an unowned vault', async () => {
    const { offerLegacy } = await import('../src/game/docs');
    const disk = memoryShelf();
    disk.set('career', JSON.stringify(career(47)));
    disk.set('archive', JSON.stringify([{ key: 'career', data: career(807) }]));
    const vault = memoryVault(new Map([['race/gp', { text: '{"lap":14}', rev: 2, at: 40 }]]));
    useShelf(disk); await recover(vault); offerLegacy();
    const acc = new Account(host, net);
    expect(await acc.signup('옛기록', PW)).toBeNull();
    expect(acc.conflict?.device.credits).toBe(47);
    expect(count('SELECT COUNT(*) n FROM docs')).toBe(0);
    await acc.choose('device'); await acc.sync();
    expect(credits()).toBe(47);
    expect(count('SELECT COUNT(*) n FROM docs')).toBe(1);
    expect(count('SELECT COUNT(*) n FROM history')).toBe(0);
    expect(load('race/gp')).toBeNull();
    expect(await vault.all()).toContainEqual(['race/gp', expect.objectContaining({ rev: 2 })]);
  });

  it('fails closed on an old interrupted binding without a persisted choice', async () => {
    const a = device().on();
    await a.signup('중단', PW);
    save('career', career(531));
    save('account', { ...load<any>('account'), ready: false });
    const retry = new Account(host, net);
    await retry.sync(); await retry.sync();
    expect(retry.conflict?.first).toBe(true);
    expect(count('SELECT COUNT(*) n FROM docs')).toBe(0);
    await retry.choose('server');
    expect(load('career')).toBeNull();
    expect(count('SELECT COUNT(*) n FROM history')).toBe(0);
  });
});

it('keeps the selected device balance even for two versions of the same refund receipt', async () => {
  const { newCareer, loadCareer, train } = await import('../src/game/career');
  const { refund, potential, ...base } = newCareer(null, {});
  const a = device(), b = device();
  a.on(); save('career', { ...base, levels: { crew: 1, tyres: 0 }, credits: 10, points: 32 });
  loadCareer(null);
  await a.on().signup('같은영수증', PW);
  await b.on().login('같은영수증', PW);
  const chosen = { ...loadCareer(null), points: 300 };
  save('career', chosen);
  a.on(); expect(train(loadCareer(null), 'start')).toBe(true); await a.on().sync();
  await b.on().sync();
  expect(b.on().conflict).toMatchObject({ device: { points: 300 }, server: { points: 7 } });
  await b.on().choose('device'); await b.on().sync(); await a.on().sync();
  expect(loadCareer(null)).toEqual(chosen);
});

it('refuses to use an account pointer changed before the storage event arrives', async () => {
  const { a, b } = await pair();
  await b.on().signup('공용', PW);
  const other = b.shelf.get('account')!;
  const acc = a.on();
  save('career', career(812, { points: 24 }));
  a.shelf.set('account', other);
  expect(saveOften('race/gp', { lap: 3 })).toBe(false);
  await acc.sync();
  expect(acc.status).toBe('saveFailed');
  expect(count("SELECT COUNT(*) n FROM docs WHERE data LIKE '%812%'")).toBe(0);
});

it('retains the ownership claim if just the token disappears', async () => {
  const { a, b } = await pair();
  await b.on().signup('공용', PW);
  const acc = a.on();
  save('career', career(812, { points: 24 }));
  save('account', { ...load<any>('account'), token: '' });
  await acc.sync();
  expect(acc.status).toBe('login');
  expect(acc.user?.name).toBe('하나');
  expect(await acc.login('공용', PW)).toBe('owner');
  expect(await acc.login('하나', PW)).toBeNull();
  expect(credits()).toBe(812);
});

it('quarantines pre-upgrade parked guest archives instead of sending or deleting them', async () => {
  const { a } = await pair();
  const state = load<any>('account');
  const archive = [{ key: 'career', data: career(812), rev: 1, at: 100 }];
  const parked = { state: { ...state, token: '' }, docs: pack(), archive };
  await a.on().logout();
  save('parked/' + state.id, parked);
  expect(await a.on().login('하나', PW)).toBeNull();
  const gen = load<any>('account').generation;
  expect(load('quarantine/' + state.id + '/' + gen)).toEqual(archive);
  expect(credits()).toBe(500);
  expect(count("SELECT COUNT(*) n FROM history WHERE data LIKE '%812%'")).toBe(0);
});

describe('durable account changes', () => {
  const host = { idle: () => true, reload() {}, money() {} };
  it('rejects the whole result if only the season base is stale and retries once', async () => {
    const { a } = await pair();
    a.on(); save('race/season', { lap: 5 }); await a.on().sync();
    const before = sql.prepare('SELECT * FROM docs ORDER BY key').all();
    const history = count('SELECT COUNT(*) n FROM history');
    save('career', career(800)); save('story', { year: 2028, season: { round: 4 } }); forget('race/season');
    for (let i = 0; i < 5; i++) save('tt/extra' + i, { best: i + 80 });
    const stale = new Account(host, (path, opts) => {
      const body = JSON.parse(String(opts?.body));
      for (const p of body.put ?? []) if (p.key === 'story') p.base++;
      return net(path, { ...opts, body: JSON.stringify(body) });
    });
    await stale.sync();
    expect(stale.status).toBe('saveFailed');
    expect(sql.prepare('SELECT * FROM docs ORDER BY key').all()).toEqual(before);
    expect(count('SELECT COUNT(*) n FROM history')).toBe(history);
    await a.on().sync(); await a.on().sync();
    expect(count("SELECT COUNT(*) n FROM docs WHERE key LIKE 'tt/extra%' AND ver=1")).toBe(5);
    expect(count("SELECT COUNT(*) n FROM docs WHERE key IN ('career','story','race/season') AND ver=2")).toBe(3);
    expect(count("SELECT COUNT(*) n FROM docs WHERE key='race/season' AND data IS NULL")).toBe(1);
  });

  it('keeps career, season and checkpoint together across a batch boundary', async () => {
    const a = device().on();
    for (let i=0;i<7;i++) save('tt/'+i,{best:100});
    save('career',career(10)); save('story',{year:2027}); save('race/season',{lap:2});
    await a.signup('묶음', PW);
    for (let i=0;i<7;i++) save('tt/'+i,{best:90});
    save('career',career(50)); save('story',{year:2028}); forget('race/season');
    const batches: string[][] = [];
    const acc = new Account(host, (path, opts) => {
      const { put } = JSON.parse(String(opts?.body));
      if (put) batches.push(put.map((p:Doc) => p.key));
      return net(path, opts);
    });
    await acc.sync();
    expect(batches).toContainEqual(expect.arrayContaining(['career','story','race/season']));
  });

  it('does not report logout until revocation is confirmed', async () => {
    await pair();
    const acc = new Account(host, async (path, opts) => {
      if (path === '/api/logout') throw Error('lost request');
      return net(path, opts);
    });
    expect(await acc.logout()).toBe('offline');
    expect(acc.user?.name).toBe('하나');
    expect(credits()).toBe(500);
    expect(await new Account(host, net).logout()).toBeNull();
    expect(count('SELECT COUNT(*) n FROM sessions')).toBe(0);
  });

  it('expires abandoned sessions even if the logout request never reaches the server', async () => {
    const { a } = await pair();
    sql.exec('UPDATE sessions SET created=1');
    await a.on().sync();
    expect(a.on().status).toBe('login');
    expect(credits()).toBe(500);
  });

  it('revokes the new session when its local account pointer cannot be saved', async () => {
    const disk = memoryShelf();
    useShelf({ ...disk, set(k,v) { if(k==='account') throw Error('full'); disk.set(k,v); } });
    const acc = new Account(host, net);
    expect(await acc.signup('저장실패', PW)).toBe('saveFailed');
    expect(count('SELECT COUNT(*) n FROM sessions')).toBe(0);
  });

  it('honours a confirmed 300 gold device choice after a past reset', async () => {
    const { b } = await pair();
    const { id } = load<any>('account');
    await admin('act', { act:'reset', id, scope:'money', confirm:'하나' });
    const acc = b.on(); save('career', career(300, {points:0}));
    await acc.login('하나',PW);
    expect(acc.conflict?.device.credits).toBe(300);
    await acc.choose('device'); await acc.sync();
    expect(acc.status).toBe('ok');
    expect(credits()).toBe(300);
    expect(count("SELECT COUNT(*) n FROM docs WHERE key='career' AND json_extract(data,'$.credits')=300")).toBe(1);
  });
});

it('keeps a checkpoint until a disputed result is resolved, and restores it with the server choice', async () => {
  const { a, b } = await pair();
  save('race/season', {lap:5}); await a.on().sync();
  await b.on().login('하나', PW);
  save('career', career(700)); await b.on().sync();
  a.on(); save('career', career(900,{resultId:'race1'}));
  save('story',{year:2028,season:{round:4},resultId:'race1'}); forget('race/season');
  await a.on().sync();
  expect(a.on().conflict).toBeTruthy();
  expect(count("SELECT COUNT(*) n FROM docs WHERE key='race/season' AND data IS NOT NULL")).toBe(1);
  await a.on().choose('server');
  expect(load('race/season')).toEqual({lap:5});
  expect(credits()).toBe(700); expect(load<any>('story').season.round).toBe(3);
});

it('surrenders a parked login token when another career is already present', async () => {
  const {a} = await pair();
  await admin('act',{act:'revoke',id:load<any>('account').id});
  await a.on().sync(); expect(await a.on().park()).toBe(true);
  save('career',career(812));
  expect(await a.on().login('하나',PW)).toBe('owner');
  expect(count('SELECT COUNT(*) n FROM sessions')).toBe(0);
  expect(credits()).toBe(812);
});

it('requires a fresh decision if the reset happens after the initial comparison', async () => {
  const {b} = await pair(), id = load<any>('account').id;
  const acc = b.on(); save('career',career(300));
  await acc.login('하나',PW);
  await admin('act',{act:'reset',id,scope:'money',confirm:'하나'});
  await acc.choose('device');
  expect(acc.conflict?.server.credits).toBe(0);
  expect(count("SELECT COUNT(*) n FROM docs WHERE key='career' AND json_extract(data,'$.credits')=300")).toBe(0);
});

it('retries revocation with the same token if only the logout reply is lost', async () => {
  await pair();
  let replies = 0;
  const acc = new Account({ idle: () => true, reload() {}, money() {} }, async (path, opts) => {
    const response = await net(path, opts);
    if (path === '/api/logout' && !replies++) throw Error('lost reply');
    return response;
  });
  expect(await acc.logout()).toBeNull();
  expect(replies).toBe(2);
  expect(acc.user).toBeNull();
  expect(count('SELECT COUNT(*) n FROM sessions')).toBe(0);
});

it('rejects an oversized season without publishing its reward in an earlier request', async () => {
  const {a} = await pair();
  save('career',career(800)); save('story',{log:'x'.repeat(3_800_000)});
  await a.on().sync();
  expect(a.on().status).not.toBe('ok');
  expect(count("SELECT COUNT(*) n FROM docs WHERE key='career' AND ver=1")).toBe(1);
});
