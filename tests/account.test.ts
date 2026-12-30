import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it } from 'vitest';
import { TRIES } from '../server/limits';
import worker, { type D1, type Env, type Stmt } from '../server/worker';
import { Account, FULL, bookGrants, setFull } from '../src/game/account';
import { newSalt, stretch } from '../src/game/secret';
import { memoryVault } from '../src/game/vault';
import { recover, saveOften, pack, load, memoryShelf, save, useShelf, forget, type Doc, type Shelf } from '../src/game/docs';

/** D1 as far as the worker uses it, on a real SQLite */
function d1(sql = new DatabaseSync(':memory:')) {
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
      if (body.put || body.known['tt/spa']) return result;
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

  it('asks when both have records, and keeps the side that was not chosen', async () => {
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
      expect(count(`SELECT COUNT(*) AS n FROM history WHERE kept = 1 AND key = 'career' AND data LIKE '%${lost}%'`)).toBeGreaterThan(0);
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
    if (stale.on().conflict) await stale.on().choose('device');
    check(); await stale.on().sync();
    await a.on().sync(); check();
  },30000);
  it('keeps an offline purchase and its receipt when the selected account is still on the old build', async () => {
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
    expect(loadCareer(null)).toMatchObject({ credits:150, points:0, potential:{start:1}, missions:{clean:'silver'} });
    expect(takeRefundNotice(loadCareer(null))).toBe(0);
    await b.on().sync(); await a.on().sync();
    expect(loadCareer(null)).toMatchObject({ credits:150, points:0, potential:{start:1}, refund:{seen:true} });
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

it('reconciles a shared refund without charging gold for later point purchases', async () => {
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
  expect(loadCareer(null)).toMatchObject({ credits: 125, points: 12, potential: { wing: 1, chase: 1 }, missions: { clean: 'silver' } });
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
