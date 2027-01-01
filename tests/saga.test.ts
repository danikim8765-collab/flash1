import { beforeEach, describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { MAX, MIN, calendar } from '../src/data/calendar';
import { stockKit, type Kit } from '../src/data/parts';
import { TEAMS } from '../src/data/teams';
import { loadCareer, train } from '../src/game/career';
import { load, memoryShelf, save, useShelf } from '../src/game/docs';
import * as S from '../src/game/saga';
import { createSeason, type Result } from '../src/game/season';
import { POINTS } from '../src/game/store';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, makeRaceConfig } from '../src/sim/setup';
import { CIRCUITS, circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

/** a made-up race: `me` = the place the player comes home in, 0 = retired */
function race(st: S.Story, me: number, r = new Rng(st.year * 100 + st.season.round)): Result {
  const all = st.season.drivers.map((d) => ({ id: d.id, teamId: d.teamId, out: false, points: 0, k: r.next() })).sort((a, b) => a.k - b.k), mine = all.splice(all.findIndex((q) => S.isMe(q.id)), 1)[0];
  mine.out = !me; all.splice(me ? me - 1 : 19, 0, mine); all.forEach((q, i) => { q.points = q.out ? 0 : POINTS[i] ?? 0; });
  return { circuitId: st.season.rounds[st.season.round], laps: 5, refLap: 80, order: all, fast: all[0].id };
}
const play = (st: S.Story, place: (round: number) => number, kit: Kit = stockKit()) => { while (st.phase === 'race') S.raceDone(st, race(st, place(st.season.round)), kit); return S.closeYear(st); };
const start = (seed = 4) => { const o = S.firstOffers(S.strengthBook(seed))[0]; return S.newStory({ ...defaultPlayer(), teamId: o.team, seat: o.seat }, 1, seed); };
beforeEach(() => useShelf(memoryShelf(new Map())));

describe('the calendar', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => 'c' + i);
  it('goes everywhere while there are few circuits, never twice, and never in quite the same order', () => {
    const all = CIRCUITS.slice(0, MIN).map((c) => c.id), past: string[][] = [];
    for (let y = 2027; y < 2035; y++) { const c = calendar(all, y, 7, past); expect([...c].sort()).toEqual([...all].sort()); if (past.length) expect(c).not.toEqual(past[past.length - 1]); past.push(c); }
  });
  it.each([1, 2, 3, 99])('takes eight to ten of twelve and changes one or two a year (seed %i)', (seed) => {
    const past: string[][] = [], seen = new Set<string>();
    for (let y = 2027; y < 2047; y++) {
      const c = calendar(twelve, y, seed, past), last = past[past.length - 1]; expect(c.length).toBeGreaterThanOrEqual(8); expect(c.length).toBeLessThanOrEqual(10); expect(new Set(c).size).toBe(c.length); expect(c).toEqual(calendar(twelve, y, seed, past));
      if (last) { const fresh = c.filter((q) => !last.includes(q)).length; expect(fresh).toBeGreaterThanOrEqual(1); expect(fresh).toBeLessThanOrEqual(4); }
      past.push(c); c.forEach((q) => seen.add(q));
    }
    expect(seen.size).toBe(12);
  });
});

describe('the story', () => {
  it('keeps purchased potential and balance over a new season with another team', () => {
    const st = start(), c = loadCareer(st.season);
    c.points = 50;
    expect(train(c, 'crew')).toBe(true);
    expect(train(c, 'chase')).toBe(true);
    play(st, () => 3);
    S.sign(st, st.offers.find(o => o.team !== st.season.player.teamId)!);
    expect(st.year).toBe(2028);
    expect(loadCareer(st.season)).toMatchObject({points:0, potential:{crew:1, chase:1}});
  });
  it('begins in 2027 with a small team and goes on year after year, without an end', () => {
    const st = start(); expect(st.season.rounds).toEqual(S.nextTour(null, st.seed)); expect(st.year).toBe(2027); expect(S.ranking(st.field).indexOf(st.season.player.teamId)).toBeGreaterThanOrEqual(6);
    for (let y = 0; y < 60; y++) {
      expect(st.year).toBe(2027 + y); expect(st.season.done).toBe(false); expect(st.season.drivers).toHaveLength(20); expect(st.season.drivers.every((d) => d.points === 0)).toBe(true);
      const prize = play(st, (r) => ((r * 7 + y * 3) % 19) + 1); expect(prize).toBeGreaterThan(0); expect(st.phase).toBe('sign'); expect(st.offers.length).toBeGreaterThanOrEqual(2);
      const own = st.offers[0]; expect(own).toMatchObject({ team: st.season.player.teamId, why: 'renew' });
      const tour = S.nextTour(st, 0); S.sign(st, st.offers[y % st.offers.length]); expect(st.season.rounds).toEqual(tour); // the calendar shown before is the one that is driven
      expect(S.sign(st, own)).toBe(0); // one contract a year
      for (const t of TEAMS) { const q = st.field[t.id]; expect(q.power).toBeGreaterThanOrEqual(0.984); expect(q.power).toBeLessThanOrEqual(1.02); expect(q.level).toBeLessThan(1.4); }
    }
    expect(st.history).toHaveLength(60); expect(st.history[0].year).toBe(2027); expect(JSON.stringify(st).length).toBeLessThan(120e3);
    const n = CIRCUITS.length, races = S.totals(st).races; expect(races).toBeGreaterThanOrEqual(60 * Math.min(MIN, n)); expect(races).toBeLessThanOrEqual(60 * Math.min(MAX, n));
  });
  it('lets the teams change places over the years, and all of them get better', () => {
    const st = start(), best = new Set<string>(); let level = 0;
    for (let y = 0; y < 12; y++) { best.add(S.ranking(st.field)[0]); const mean = TEAMS.reduce((a, t) => a + st.field[t.id].level, 0) / 10; expect(mean).toBeGreaterThan(level - 0.06); level = mean; play(st, () => 10); S.sign(st, st.offers[0]); }
    expect(best.size).toBeGreaterThan(2); expect(level).toBeGreaterThan(0.85);
  });
  it('brings better teams to whoever does well, and leaves the others their own', () => {
    const good = start(), poor = start(); play(good, (r) => 1 + (r % 3)); play(poor, (r) => 16 + (r % 4));
    const top = (st: S.Story) => Math.min(...st.offers.map((o) => S.ranking(S.nextField(st)).indexOf(o.team)));
    expect(good.name).toBeGreaterThan(poor.name + 15); expect(top(good)).toBeLessThan(top(poor)); expect(good.offers.length).toBeGreaterThan(2);
    for (let y = 0; y < 4; y++) { const rank = S.ranking(S.nextField(good)); S.sign(good, [...good.offers].sort((a, b) => rank.indexOf(a.team) - rank.indexOf(b.team))[0]); play(good, (r) => 1 + (r % 2)); }
    expect(top(good)).toBe(0);
  });
  it('a team that watches makes an offer once its wish is fulfilled', () => {
    let watched = 0, kept = 0;
    for (let seed = 1; seed < 9; seed++) { const st = start(seed); play(st, (r) => 1 + (r % 2)); for (const team of st.courted) { watched++; if (st.offers.some((o) => o.team === team)) kept++; } }
    expect(watched).toBeGreaterThan(8); expect(kept / watched).toBeGreaterThan(0.75);
  });
  it('finds a rival near me and counts who was in front', () => {
    const st = start(); while (!st.rival) S.raceDone(st, race(st, 6), stockKit()); const v = st.rival, before = v.mine + v.theirs; expect(st.news.some((n) => n.k === 'rival')).toBe(true); expect(before).toBe(st.season.round);
    S.raceDone(st, race(st, 1), stockKit()); expect(st.rival!.mine + st.rival!.theirs).toBe(before + 1); expect(st.news.find((n) => n.k === 'duel')).toMatchObject({ won: true });
  });
  it('a retired car is last, wins nothing and is written down as such', () => {
    const st = start(); S.raceDone(st, race(st, 0), stockKit()); expect(st.log[0].p).toBe(0); expect(S.totals(st)).toMatchObject({ races: 1, wins: 0, podiums: 0, best: 0 });
  });
  it('the others answer to good parts bit by bit, and the same parts are worth less later', () => {
    const st = start(), works = Object.fromEntries(Object.keys(stockKit()).map((s) => [s, s + '4'])) as Kit, level = () => S.fieldNow(st)['valdren'].level, was = level();
    S.raceDone(st, race(st, 3), works); const one = level() - was; expect(one).toBeGreaterThan(0.05); expect(one).toBeLessThan(0.3);
    for (let i = 0; i < 4; i++) S.raceDone(st, race(st, 3), works); expect(level() - was).toBeGreaterThan(one * 2); expect(level()).toBeLessThan(1);
    expect(S.guests(null, stockKit())['zuri'].level).toBe(0); expect(S.guests(st, works)['zuri'].level).toBeGreaterThan(0.4);
  });
  it('remembers champions, places and wins', () => {
    const st = start(); play(st, () => 1); const h = st.history[0]; expect(h.champion.id).toBe('player0'); expect(h.me).toMatchObject({ pos: 1, wins: h.rounds.length }); expect(S.totals(st)).toMatchObject({ titles: 1, wins: h.rounds.length, seasons: 1 }); expect(h.top[0].me).toBe(1);
  });
});

describe('the grid of the next race', () => {
  const after = (place: number, seed: number, rounds = 1) => { const st = start(seed); for (let i = 0; i < rounds; i++) S.raceDone(st, race(st, place, new Rng(seed * 31 + i)), stockKit()); return st; };
  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, seeds = Array.from({ length: 40 }, (_, i) => i + 1);
  it('comes from the last race: about fifth after a win, about fifteenth after a last place, always somebody ahead', () => {
    const at = (place: number) => seeds.map((q) => S.gridOf(after(place, q), stockKit())), win = at(1), mid = at(10), last = at(20), out = at(0);
    expect(mean(win)).toBeGreaterThan(4.4); expect(mean(win)).toBeLessThan(5.6); expect(mean(last)).toBeGreaterThan(14.4); expect(mean(last)).toBeLessThan(15.6); expect(mean(mid)).toBeGreaterThan(9); expect(mean(mid)).toBeLessThan(11);
    for (const [g, to] of [[win, 5], [last, 15], [out, 15]] as const) { for (const q of g) expect(Math.abs(q - to)).toBeLessThanOrEqual(1); expect(new Set(g).size).toBeGreaterThan(1); } // a little luck, no more
    // whoever did better is never sent further back, the luck of the day aside
    for (const q of [3, 8, 21]) for (let p = 1; p < 20; p++) expect(S.gridOf(after(p + 1, q), stockKit())).toBeGreaterThanOrEqual(S.gridOf(after(p, q), stockKit()));
  });
  it('is the same for every length and all parts, and does not change while one looks at it', () => {
    const st = after(4, 5), was = S.gridOf(st, stockKit()), field = S.rivalsOnGrid(st);
    for (const l of ['light', 'half', 'full'] as const) { st.length = l; expect(S.gridOf(st, Object.fromEntries(Object.keys(stockKit()).map((s) => [s, s + '4'])) as Kit)).toBe(was); expect(S.rivalsOnGrid(st)).toEqual(field); }
  });
  it('puts rivals who did well in front as well, but not simply in the order of the last race', () => {
    const front: number[] = [], back: number[] = []; let same = 0;
    for (const q of seeds) { const st = after(10, q), order = st.season.results[0].order.filter((id) => !S.isMe(id)), field = S.rivalsOnGrid(st)!; expect([...field].sort()).toEqual([...order].sort()); front.push(mean(order.slice(0, 5).map((id) => field.indexOf(id) + 1))); back.push(mean(order.slice(-5).map((id) => field.indexOf(id) + 1))); if (field.join() === order.join()) same++; }
    expect(mean(front)).toBeLessThan(8); expect(mean(back)).toBeGreaterThan(12); expect(same).toBe(0);
  });
  it('the first race of every year draws lots as before, and there is nothing to tell', () => {
    const st = start(); expect(S.lastPlace(st)).toBeNull(); expect(S.rivalsOnGrid(st)).toBeUndefined(); expect(S.gridOf(st, stockKit())).toBe(15); // (what it was before the last race counted)
    play(st, () => 1); S.sign(st, st.offers[0]); expect(S.lastPlace(st)).toBeNull(); expect(S.rivalsOnGrid(st)).toBeUndefined();
  });
  it('the difficulty of the season decides how far back a winner starts', () => {
    const at = ([0, 1, 2, 3] as const).map((d) => mean(seeds.map((q) => { const st = after(1, q); st.season.difficulty = d; return S.gridOf(st, stockKit()); })));
    [5, 5, 6, 7].forEach((to, d) => expect(Math.abs(at[d] - to)).toBeLessThan(0.5)); expect(at[3]).toBeGreaterThan(at[2]); expect(at[2]).toBeGreaterThan(at[1]);
    // a last place is the same for everybody
    for (const d of [0, 3] as const) expect(Math.abs(mean(seeds.map((q) => { const st = after(20, q); st.season.difficulty = d; return S.gridOf(st, stockKit()); })) - 15)).toBeLessThan(0.6);
  });
  it('and what the team hopes for fits it: nobody starts fifth and is asked for a tenth place', () => {
    for (const q of seeds) for (const p of [1, 5, 12, 20]) { const st = after(p, q, 3), aim = S.aimOf(st, stockKit()).pos; expect(aim).toBeLessThanOrEqual(S.gridOf(st, stockKit()) + 1); if (p === 20) expect(aim).toBeGreaterThanOrEqual(8); }
  });
  it('says which result it comes from, a retirement included', () => { expect(S.lastPlace(after(3, 2))).toEqual({ pos: 3, out: false }); expect(S.lastPlace(after(0, 2))).toEqual({ pos: 20, out: true }); });
  it('is where the car really stands: the number in the menu, the rivals, for a season that began before this rule as well', () => {
    save('season', (() => { const s = createSeason({ ...defaultPlayer(), teamId: 'mirae', seat: 1 }, 2, 3), st = { year: 2027, season: s } as S.Story, q = race(st, 7); s.results.push({ circuitId: q.circuitId, order: q.order.map((o) => o.id) }); s.round = 1; return s; })());
    const tracks = new Map<string, Track>(), old = S.loadStory()!; expect(S.lastPlace(old)).toEqual({ pos: 7, out: false });
    for (const st of [old, ...[1, 6, 12, 20].map((p, i) => after(p, 11 + i, 1 + i)), start(3)]) {
      const c = st.season.rounds[st.season.round], t = tracks.get(c) ?? new Track(circuitById(c)); tracks.set(c, t); const field = S.rivalsOnGrid(st), grid = S.gridOf(st, stockKit());
      const s = new RaceSession(t, makeRaceConfig({ mode: 'season', circuitId: c, laps: 5, seed: 99, grid, field, teams: S.fieldNow(st), form: { ...st.form }, players: [st.season.player] }));
      expect(s.posOf(s.playerCar(0)!.st.id)).toBe(grid); expect(s.cars).toHaveLength(20); if (field) expect(s.standings.map((q) => s.cars[q.car]).filter((q) => q.player < 0).map((q) => q.driver.id)).toEqual(field);
    }
  }, 60000);
});

describe('what was there before', () => {
  const old = (rounds: number) => {
    const s = createSeason({ ...defaultPlayer(), teamId: 'mirae', seat: 1 }, 2, 3), st = { year: 2027, season: s } as S.Story;
    for (let i = 0; i < rounds; i++) { const q = race(st, 3 + i); s.results.push({ circuitId: q.circuitId, order: q.order.map((o) => o.id) }); q.order.forEach((o, k) => { const d = s.drivers.find((x) => x.id === o.id)!; d.points += o.points; if (!k) d.wins++; }); s.round++; } s.done = s.round >= s.rounds.length; return s;
  };
  it('a season that was under way goes on as 2027 with all its points', () => {
    const s = old(2); save('season', s); const st = S.loadStory()!; expect(st).toMatchObject({ year: 2027, phase: 'race', light: 3 }); expect(st.season.round).toBe(2); expect(st.season.drivers).toEqual(s.drivers); expect(st.season.player.teamId).toBe('mirae'); expect(st.log.map((q) => q.p)).toEqual([3, 4]);
    expect(load('season')).toEqual(s); // the old paper stays where it is
    expect(load('story')).toEqual(JSON.parse(JSON.stringify(st))); // available for sync before the next round
    S.raceDone(st, race(st, 2), stockKit()); S.keepStory(st); expect(S.loadStory()).toEqual(st);
  });
  it('a season that was over is the first page of the book, and 2027 follows', () => {
    save('season', old(CIRCUITS.length)); const st = S.loadStory()!; expect(st.phase).toBe('sign'); expect(st.history).toHaveLength(1); expect(st.history[0].year).toBe(2026); expect(st.offers.length).toBeGreaterThan(1); S.sign(st, st.offers[0]); expect(st.year).toBe(2027);
  });
  it('nothing saved, or something broken, is a new beginning', () => { expect(S.loadStory()).toBeNull(); useShelf(memoryShelf(new Map([['story', '{"v":1,"season":{}}']]))); expect(S.loadStory()).toBeNull(); });
  it('a story saved in the middle of anything comes back the same', () => {
    const st = start(); for (let i = 0; i < 4; i++) { S.keepStory(st); expect(S.loadStory()).toEqual(JSON.parse(JSON.stringify(st))); if (st.phase === 'race') S.raceDone(st, race(st, 4), stockKit()); }
  });
});

it('keeps the previous checkpoint, wallet and season round if booking a finish fails', async () => {
  const { vi } = await import('vitest');
  vi.doMock('../src/ui/index', () => ({ UI: class {} }));
  vi.doMock('../src/film/index', () => ({ Film: class {} }));
  const { Game } = await import('../src/game/game');
  const { Keeper } = await import('../src/game/keep');
  const disk = memoryShelf(); useShelf(disk);
  const st = start(), career = loadCareer(null);
  const result = race(st, 1), tag = S.tagOf(st);
  S.keepStory(st); save('race/season', { lap: 4 });
  const cars = result.order.map((q,i) => ({id:i, team:{id:q.teamId},driver:{id:q.id}, finished:true, lap:5}));
  const session = { cars, track:{ refLap:80 }, fastest:{car:0}, classify(){},
    standings: cars.map(c => ({car:c.id,startPos:c.id+1,pos:c.id+1})),
    playerCar:()=>({st:cars[0],potential:career.potential}),
    config: {mode:'season',players:[{}],laps:5,circuitId:result.circuitId} };
  const g = Object.assign(Object.create(Game.prototype), { career, tale:st, session, inSeason:true, request:{tag},
    orbits:[{to(){}}], ui:{showResults(){},toast(){}}, keeper:new Keeper('season',session as never,[],{tag} as never) });
  useShelf({ ...disk, set(k,v) { if(k==='career') throw Error('quota'); disk.set(k,v); } });
  g.showResults();
  expect(load('race/season')).toEqual({lap:4});
  expect(g.tale.season.round).toBe(0); expect(load<any>('story').season.round).toBe(0);
  expect(career.credits).toBe(0); expect(career.points).toBe(0);
  useShelf(disk);
  g.showResults();
  expect(load('race/season')).toBeNull(); expect(load<any>('story').season.round).toBe(1);
  expect(career.credits).toBeGreaterThan(0);
  const paid = load<any>('career');
  expect(paid.resultId).toBeTruthy(); expect(paid.resultId).toBe(load<any>('story').resultId);
  g.showResults();
  expect(load('career')).toEqual(paid);
  // A replay from the same saved race cannot pay again.
  g.resultsShown = false; g.showResults();
  expect(load('career')).toEqual(paid); expect(g.lastExtra.earned).toBe(0);

  while (g.tale.phase === 'race') S.raceDone(g.tale, race(g.tale, 2), career.kit);
  S.keepStory(g.tale);
  const blocked = { ...disk, set(k: string,v: string) { if (k === 'story') throw Error('quota'); disk.set(k,v); } };
  useShelf(blocked);
  expect(g.closeYear()).toBe(0); expect(g.tale.phase).toBe('gala');
  expect(load('career')).toEqual(paid);
  useShelf(disk);
  const award = g.closeYear(), offer = g.tale.offers[0];
  expect(award).toBeGreaterThan(0); expect(career.credits).toBe(paid.credits + award);
  useShelf(blocked); g.sign(offer);
  expect(g.tale.phase).toBe('sign'); expect(career.credits).toBe(paid.credits + award);
  useShelf(disk); g.sign(offer);
  expect(g.tale.phase).toBe('race'); expect(career.credits).toBe(paid.credits + award + offer.fee);
}, 30000);
