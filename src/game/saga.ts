/**
 * The story of a driver: one season after the other from 2027 on, without an end.
 *
 * It is one plain document, 'story'. Everything that moves in it (how the teams develop, who calls, who becomes a rival) follows from the
 * races driven and one seed, so the same results always tell the same story. Nothing in here knows about screens; src/ui/story.ts turns
 * it into words.
 */
import type { Difficulty, PlayerConfig } from '../core/types';
import { Rng, clamp, lerp } from '../core/math';
import { calendar } from '../data/calendar';
import { LIGHT, lapsFor, minutesFor, type RaceLength } from '../data/lengths';
import { buildOf, kitLevel, lapGain, noBuild, roomFor, teamBuild, type Kit } from '../data/parts';
import { TEAMS, teamById, worthOf } from '../data/teams';
import { CIRCUITS } from '../track/circuits';
import type { SeasonState } from '../ui/contract';
import { mapOf } from '../ui/maps';
import { applyRace, createSeason, type Result } from './season';
import { load, loadSeason, save } from './store';

export const FIRST_YEAR = 2027;
/** how good a team's car is: the base car, and the parts it has developed (0 = none, 1 = a full set) */
export interface Strength { power: number; aero: number; level: number }
/** a team that is watching: do this much within the next races and there will be a contract */
export interface Goal { team: string; kind: 'place' | 'points' | 'beat'; /** finish at least here / score this often / ahead of this driver */ pos: number; id?: string; /** how often, how often already */ times: number; done: number; /** rounds left to do it, this one included */ left: number }
export interface Offer { team: string; seat: 0 | 1; /** money on the day it is signed */ fee: number; why: 'renew' | 'goal' | 'form' | 'start' }
export interface Rival { id: string; /** races one of us finished in front of the other */ mine: number; theirs: number; since: number }
export type News =
  | { k: 'aim'; ok: boolean; pos: number; pay: number }
  | { k: 'watch'; team: string; goal: Goal } | { k: 'courted'; team: string } | { k: 'cold'; team: string }
  | { k: 'rival'; id: string } | { k: 'duel'; id: string; won: boolean; mine: number; theirs: number }
  | { k: 'lead' } | { k: 'first'; what: 'win' | 'podium' | 'points' } | { k: 'record'; what: 'wins'; n: number }
  | { k: 'teams'; up: string; down: string };
export interface RoundLog { c: string; /** who won */ w: string; /** where I finished, 0 = not at all */ p: number; l: RaceLength; f?: 1 }
/** one year that is over */
export interface Chapter {
  year: number; champion: { id: string; name: string; team: string; points: number; wins: number }; team: { id: string; points: number };
  me: { team: string; pos: number; points: number; wins: number; teamPos: number }; top: { name: string; team: string; points: number; me?: 1 }[]; rounds: RoundLog[]; difficulty: Difficulty; rival?: { name: string; mine: number; theirs: number };
}
export interface Story {
  resultId?: string;
  v: 1; seed: number; year: number;
  /** 'race': the season is on. 'gala': it is decided and waits to be celebrated. 'sign': which team next year */
  phase: 'race' | 'gala' | 'sign';
  length: RaceLength; light: number;
  season: SeasonState; log: RoundLog[];
  field: Record<string, Strength>; form: Record<string, number>;
  /** the others look closely at whoever drives with better parts than they have: so much have they caught up */
  chase: number;
  /** 0..100: what the paddock thinks of me */
  name: number;
  goal: Goal | null; courted: string[]; rival: Rival | null; offers: Offer[];
  /** what the last race has brought, newest story first */
  news: News[]; history: Chapter[];
  /** what the calendars looked like */
  tours: string[][];
}

const rngFor = (st: Pick<Story, 'seed' | 'year'>, salt: number) => new Rng((st.seed ^ Math.imul(st.year, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0);
const ids = () => CIRCUITS.map((c) => c.id);
export const isMe = (id: string) => id.startsWith('player');

// ───────────────────────── teams
/** how many parts the average team has developed by a year: quickly at first, then towards a full set */
export const levelOf = (year: number) => 1.12 * (1 - Math.exp(-(year - FIRST_YEAR + 0.15) / 3));
/** the cars of the next year: everybody drifts, the far ends are pulled back to the middle, somebody finds something */
export function develop(old: Record<string, Strength> | null, st: Pick<Story, 'seed' | 'year'>): Record<string, Strength> {
  const r = rngFor(st, 1), out: Record<string, Strength> = {}, k = old ? 1 : 0.35;
  for (const t of TEAMS) {
    const a = old?.[t.id] ?? t, pull = old ? 0.84 : 1, shift = r.gauss() * 0.0042 * k, bias = r.gauss() * 0.003 * k;
    out[t.id] = { power: 1 + (a.power - 1) * pull + shift + bias, aero: 1 + (a.aero - 1) * pull + shift - bias, level: Math.max(0, levelOf(st.year) + r.gauss() * 0.07 * Math.min(1, 0.4 + (st.year - FIRST_YEAR) * 0.3)) };
  }
  const n = TEAMS.length, mp = TEAMS.reduce((s, t) => s + out[t.id].power, 0) / n - 1.002, ma = TEAMS.reduce((s, t) => s + out[t.id].aero, 0) / n - 1.0;
  for (const t of TEAMS) { const q = out[t.id]; q.power = clamp(q.power - mp, 0.984, 1.02); q.aero = clamp(q.aero - ma, 0.982, 1.018); }
  return out;
}
/** seconds a lap against the standard car; the less the better */
export function paceOf(circuit: string, t: Strength, kit?: Kit | null): number {
  const b = noBuild(); b.low = b.high = t.power - 1; b.front = b.rear = t.aero - 1;
  return lapGain(circuit, b) + lapGain(circuit, kit === undefined ? teamBuild(t.level) : buildOf(kit, roomFor(t.power, t.aero)));
}
const average = (t: Strength, kit?: Kit | null) => ids().reduce((s, c) => s + paceOf(c, t, kit) / mapOf(c).ref, 0);
/** the teams by the car they have this year, the best first */
export const ranking = (field: Record<string, Strength>): string[] => TEAMS.map((t) => t.id).sort((a, b) => average(field[a]) - average(field[b]));
/** the parts teams bring during a season take them half the way to the next one */
const brought = (st: Story) => (levelOf(st.year + 1) - levelOf(st.year)) * ((0.5 * st.season.round) / Math.max(1, st.season.rounds.length));
export function fieldNow(st: Story): Record<string, Strength> {
  const up = brought(st) + st.chase;
  return Object.fromEntries(Object.entries(st.field).map(([id, t]) => [id, { ...t, level: t.level + up }]));
}
/** where a car like mine should finish: how many quicker ones there are */
export function expected(st: Story, circuit: string, kit: Kit): number {
  const f = fieldNow(st), mine = paceOf(circuit, f[st.season.player.teamId], kit), other = TEAMS.filter((t) => t.id !== st.season.player.teamId).map((t) => paceOf(circuit, f[t.id])); let n = 1.5;
  // how clearly a car is quicker or slower counts: a tenth either way is luck
  for (const o of other) n += 2 / (1 + Math.exp((o - mine) * 9)); return n;
}

/** how much of a lead in parts the others make up for in the end, and how much of that from one race to the next */
const CATCH = 0.6, HASTE = 0.22;
const chaseOf = (st: Story, kit: Kit) => CATCH * Math.max(0, kitLevel(kit) - levelOf(st.year) - brought(st));
/** a Grand Prix on its own: this year's teams, and at least good enough to be a match for these parts */
export function guests(st: Story | null, kit: Kit): Record<string, Strength> {
  const f = st ? fieldNow(st) : Object.fromEntries(TEAMS.map((t) => [t.id, { power: t.power, aero: t.aero, level: 0 }])), least = CATCH * kitLevel(kit);
  return Object.fromEntries(Object.entries(f).map(([id, t]) => [id, { ...t, level: Math.max(t.level, least) }]));
}

// ───────────────────────── a new career
export const strengthBook = (seed: number) => develop(null, { seed, year: FIRST_YEAR });
/** the doors that are open to somebody nobody knows: the four weakest teams, the better of them first */
export function firstOffers(field: Record<string, Strength>): Offer[] { return ranking(field).slice(-4).map((team) => ({ team, seat: weaker(team), fee: 0, why: 'start' })); }
/** the seat that comes free is the one of the slower driver */
const weaker = (team: string): 0 | 1 => { const [a, b] = teamById(team).drivers; return a.traits.pace < b.traits.pace ? 0 : 1; };

const yearOf = (seed: number, year: number, p: PlayerConfig, difficulty: Difficulty, old: { field: Record<string, Strength> | null; tours: string[][] }) => {
  const field = develop(old.field, { seed, year }), rounds = calendar(ids(), year, seed, old.tours), r = rngFor({ seed, year }, 2), form: Record<string, number> = {};
  for (const t of TEAMS) for (const d of t.drivers) form[d.id] = clamp(r.gauss() * 0.022, -0.045, 0.045);
  return { field, form, season: { ...createSeason(p, difficulty, LIGHT[1]), rounds }, tours: [...old.tours, rounds].slice(-6) };
};
/** the calendar of the year that begins with the next contract: the very first one, or the one after this */
export const nextTour = (st: Story | null, seed: number): string[] => (st ? calendar(ids(), st.year + 1, st.seed, st.tours) : calendar(ids(), FIRST_YEAR, seed));
export function newStory(p: PlayerConfig, difficulty: Difficulty, seed = (Math.random() * 2 ** 31) | 0): Story {
  return { v: 1, seed, year: FIRST_YEAR, phase: 'race', length: 'light', light: LIGHT[1], log: [], chase: 0, name: 12, goal: null, courted: [], rival: null, offers: [], news: [], history: [], ...yearOf(seed, FIRST_YEAR, p, difficulty, { field: null, tours: [] }) };
}

// ───────────────────────── a race
/** what my own team hopes for in the next race, and what it is worth to them */
export function aimOf(st: Story, kit: Kit): { pos: number; share: number } {
  const c = st.season.rounds[st.season.round], e = expected(st, c, kit), lately = st.log.slice(-3).map((q) => q.p || 18), mean = lately.length ? lately.reduce((a, b) => a + b, 0) / lately.length : e;
  // who starts in front because of the last race is not asked for less than about that place: over a long distance the car has more of a say
  const slot = lastPlace(st) ? gridOf(st, kit) + (st.length === 'light' ? 1 : 3) : 20;
  return { pos: Math.max(1, Math.min(15, slot, Math.round(e * 0.55 + mean * 0.45 - 0.6))), share: 0.4 };
}
export const aimPay = (laps: number, refLap: number) => Math.round((minutesFor(laps, refLap) * 24 * 0.4) / 5) * 5 + 10;
export const seasonLaps = (st: Story, circuit = st.season.rounds[st.season.round]) => lapsFor(st.length, mapOf(circuit).length, st.light);
/** the race before this one, first to last; null before the first of a year */
const lastOrder = (st: Story): string[] | null => { const r = st.season.results; return st.season.round > 0 && r.length ? r[r.length - 1].order : null; };
/** where I came home in it: what my place on the next grid is made of. null = it does not count (the first race of a year) */
export function lastPlace(st: Story): { pos: number; out: boolean } | null { const at = lastOrder(st)?.findIndex(isMe) ?? -1; return at < 0 ? null : { pos: at + 1, out: st.log[st.log.length - 1]?.p === 0 }; }
/** a win starts about here (by the difficulty of the season: the harder, the further back), a last place about there: whoever did well is in front, but there is always somebody left to overtake */
const GRID = { win: [5, 5, 6, 7], last: 15, luck: 0.7 };
/** how much of a rival's place is the last race, the rest is how quick driver and car are; and the luck in it, in places */
const RIVAL = { last: 0.65, luck: 1.5 };
/** the rivals in the order they start in, from the race before. Before the first of a year there is none: the race draws lots as ever */
export function rivalsOnGrid(st: Story): string[] | undefined {
  const order = lastOrder(st); if (!order || !lastPlace(st)) return undefined;
  const f = fieldNow(st), r = rngFor(st, 300 + st.season.round), all = TEAMS.flatMap((t) => t.drivers.map((d) => ({ id: d.id, worth: worthOf(d, f[t.id], st.form[d.id]) })));
  const quick = all.filter((q) => st.season.drivers.some((d) => d.id === q.id)).sort((a, b) => b.worth - a.worth), n = quick.length;
  return quick.map((q, i) => { const at = order.indexOf(q.id); return { id: q.id, k: lerp(i + 1, at < 0 ? n : at + 1, RIVAL.last) + r.gauss() * RIVAL.luck }; }).sort((a, b) => a.k - b.k).map((q) => q.id);
}
/**
 * where the race starts from. After the first race of a year the last result decides. The first one asks for the car: in a long race it
 * decides alone, in a short one there is always somebody to overtake
 */
export function gridOf(st: Story, kit: Kit): number {
  const last = lastPlace(st); if (last) { const n = st.season.drivers.length, luck = clamp(rngFor(st, 100 + st.season.round).gauss() * GRID.luck, -1.2, 1.2); return Math.round(lerp(GRID.win[st.season.difficulty] ?? 5, GRID.last, (last.pos - 1) / Math.max(1, n - 1)) + luck); }
  const c = st.season.rounds[st.season.round], r = rngFor(st, 100 + st.season.round), e = expected(st, c, kit) + r.gauss() * 2.2;
  return Math.round(clamp(st.length === 'light' ? clamp(e + 3, 7, 14) + r.range(-1, 1) : e + (st.length === 'half' ? 2 : 1), 1, 18));
}
/** the race belongs to this round of this year */
export const tagOf = (st: Story) => `${st.seed}/${st.year}/${st.season.round}`;

const DEMAND = [80, 70, 61, 53, 45, 37, 29, 21, 12, 0];
/** how well known one has to be before a team thinks of one: by the place of its car */
const demand = (st: Story, team: string) => DEMAND[Math.max(0, ranking(st.field).indexOf(team))];

/** books a finished race: points, the duel with the rival, what the teams make of it. Returns what my own team pays on top */
export function raceDone(st: Story, race: Result, kit: Kit): number {
  const s = st.season, at = race.order.findIndex((q) => isMe(q.id)), pos = race.order[at].out ? 0 : at + 1, circuit = s.rounds[s.round];
  const aim = aimOf(st, kit), wish = expected(st, circuit, kit), before = totals(st), lead = table(s)[0].id, fast = isMe(race.fast), news: News[] = [];
  applyRace(s, race);
  const order = s.results[s.results.length - 1].order; st.log.push({ c: circuit, w: order[0], p: pos, l: st.length, ...(fast ? { f: 1 as const } : {}) });
  // ── my own team
  const ok = pos > 0 && pos <= aim.pos, pay = ok ? aimPay(race.laps, race.refLap) : 0; news.push({ k: 'aim', ok, pos: aim.pos, pay });
  // ── first times
  if (pos === 1 && !before.wins) news.unshift({ k: 'first', what: 'win' }); else if (pos > 0 && pos <= 3 && !before.podiums) news.unshift({ k: 'first', what: 'podium' }); else if (pos > 0 && pos <= 10 && !before.scored) news.unshift({ k: 'first', what: 'points' });
  else if (pos === 1 && [5, 10, 25, 50, 100].includes(before.wins + 1)) news.unshift({ k: 'record', what: 'wins', n: before.wins + 1 });
  if (!s.done && table(s)[0].id === 'player0' && lead !== 'player0') news.push({ k: 'lead' });
  // ── what people say: better than the car is worth more than good in a good car
  const p = pos || 19; st.name = clamp(st.name + clamp((wish - p) * 0.55, -2.5, 4.5) + (pos === 1 ? 3 : pos && pos <= 3 ? 1.6 : pos && pos <= 10 ? 0.5 : -0.4), 0, 100);
  // ── the rival
  const v = st.rival;
  if (v) { const his = order.indexOf(v.id), won = pos > 0 && pos - 1 < his; if (won) v.mine++; else v.theirs++; news.push({ k: 'duel', id: v.id, won, mine: v.mine, theirs: v.theirs }); }
  else if (s.round >= 2 && !s.done) { const id = closest(st); if (id) { st.rival = { id, mine: 0, theirs: 0, since: st.year }; for (const q of s.results) { const a = q.order.indexOf('player0'), b = q.order.indexOf(id); if (a < b) st.rival.mine++; else st.rival.theirs++; } news.push({ k: 'rival', id }); } }
  // ── who is watching
  const g = st.goal;
  if (g) {
    const hit = g.kind === 'beat' ? pos > 0 && pos - 1 < order.indexOf(g.id!) : pos > 0 && pos <= g.pos; if (hit) g.done++; g.left--;
    if (g.done >= g.times) { st.courted.push(g.team); st.goal = null; st.name = Math.min(100, st.name + 2); news.unshift({ k: 'courted', team: g.team }); } else if (g.left < g.times - g.done) { st.goal = null; news.push({ k: 'cold', team: g.team }); }
  } else if (!s.done && s.round >= 1) { const next = interest(st, pos, wish); if (next) { st.goal = next; news.unshift({ k: 'watch', team: next.team, goal: next }); } }
  st.chase += (chaseOf(st, kit) - st.chase) * HASTE;
  st.news = news; if (s.done) st.phase = 'gala';
  return pay;
}
const table = (s: SeasonState) => [...s.drivers].sort((a, b) => b.points - a.points || b.wins - a.wins);
export { table as standings };
/** somebody worth fighting: next to me in the table and often near me on the road, not my own team mate if it can be helped */
function closest(st: Story): string | null {
  const s = st.season, t = table(s), me = t.findIndex((d) => isMe(d.id)); let best: string | null = null, bv = 1e9;
  t.forEach((d, i) => {
    if (isMe(d.id)) return; let near = 0; for (const q of s.results) near += Math.abs(q.order.indexOf(d.id) - q.order.indexOf('player0'));
    const v = Math.abs(i - me) * 1.2 + near / Math.max(1, s.results.length) + (d.teamId === s.player.teamId ? 3 : 0) - (i < me ? 1 : 0); if (v < bv) { bv = v; best = d.id; }
  });
  return best;
}
/** does a better team start watching? If so, what do they want to see */
function interest(st: Story, pos: number, wish: number): Goal | null {
  const s = st.season, left = s.rounds.length - s.round, r = rngFor(st, 200 + s.round), rank = ranking(st.field), mine = rank.indexOf(s.player.teamId); if (left < 1 || mine <= 0) return null;
  // the nearest better team that is not won over yet and nearly convinced
  const keen = rank.slice(0, mine).reverse().filter((t) => !st.courted.includes(t) && st.name >= demand(st, t) - 20).slice(0, 3); if (!keen.length) return null;
  const good = pos > 0 && pos <= wish; if (!good && r.next() < 0.45) return null;
  const team = keen[Math.min(keen.length - 1, Math.floor(r.next() * keen.length))], span = Math.min(left, 3), lately = st.log.slice(-3).map((q) => q.p || 17), mean = lately.reduce((a, b) => a + b, 0) / lately.length, d = teamById(team).drivers[weaker(team)];
  const kind = r.next(); if (kind < 0.3) return { team, kind: 'beat', pos: 0, id: d.id, times: 1, done: 0, left: Math.min(left, 2) };
  if (kind < 0.55 && span >= 2 && mean > 5) return { team, kind: 'points', pos: 10, times: Math.max(1, span - 1), done: 0, left: span };
  return { team, kind: 'place', pos: Math.max(1, Math.min(9, Math.round(mean * 0.72))), times: 1, done: 0, left: span };
}

// ───────────────────────── the end of a year
const PRIZE = [1500, 1150, 900, 720, 600, 500, 420, 350, 290, 240], PARTY = 1.25;
export const prizeFor = (pos: number) => PRIZE[pos - 1] ?? 160;
/** what the year is worth as it stands */
export const yearPrize = (st: Story) => { const pos = table(st.season).findIndex((d) => isMe(d.id)) + 1; return Math.round(prizeFor(pos) * (pos === 1 ? PARTY : 1)); };
/** the year goes into the book. Returns the prize money */
export function closeYear(st: Story): number {
  const s = st.season, t = table(s), w = t[0], teams = [...s.teams].sort((a, b) => b.points - a.points), pos = t.findIndex((d) => isMe(d.id)) + 1, me = t[pos - 1], v = st.rival, rv = v && s.drivers.find((d) => d.id === v.id);
  st.history.push({
    year: st.year, champion: { id: w.id, name: w.name, team: w.teamId, points: w.points, wins: w.wins }, team: { id: teams[0].teamId, points: teams[0].points }, difficulty: s.difficulty,
    me: { team: me.teamId, pos, points: me.points, wins: me.wins, teamPos: teams.findIndex((q) => q.teamId === me.teamId) + 1 }, top: t.slice(0, 5).map((d) => ({ name: d.name, team: d.teamId, points: d.points, ...(isMe(d.id) ? { me: 1 as const } : {}) })), rounds: st.log, ...(v && rv ? { rival: { name: rv.name, mine: v.mine, theirs: v.theirs } } : {}),
  });
  st.name = clamp(st.name + (pos === 1 ? 10 : pos <= 3 ? 5 : pos <= 6 ? 2 : 0) + (v && v.mine > v.theirs ? 2 : 0), 0, 100);
  st.phase = 'sign'; st.offers = offersOf(st); st.goal = null; st.news = [];
  return yearPrize(st);
}
/** next year's cars, known to those who sign now */
export const nextField = (st: Story) => develop(st.field, { seed: st.seed, year: st.year + 1 });
function offersOf(st: Story): Offer[] {
  const p = st.season.player, field = nextField(st), rank = ranking(field), now = rank.indexOf(p.teamId), r = rngFor(st, 3), out: Offer[] = [{ team: p.teamId, seat: p.seat, fee: Math.round((120 + st.name * 6) / 10) * 10, why: 'renew' }];
  const ask = (team: string, why: Offer['why']) => { if (out.length < 4 && !out.some((o) => o.team === team)) out.push({ team, seat: weaker(team), fee: Math.round((80 + st.name * (4 + 0.4 * rank.indexOf(team))) / 10) * 10, why }); };
  for (const team of st.courted) ask(team, 'goal');
  for (const team of rank) if (team !== p.teamId && st.name >= DEMAND[rank.indexOf(team)] + r.range(-5, 6)) { ask(team, 'form'); if (out.length > 2 + (st.courted.length ? 1 : 0)) break; }
  // somebody always calls: a team no better, but one with a seat
  if (out.length < 2) ask(rank[Math.min(rank.length - 1, now + 1)] === p.teamId ? rank[now - 1] : rank[Math.min(rank.length - 1, now + 1)] ?? rank[0], 'form');
  return [out[0], ...out.slice(1).sort((a, b) => rank.indexOf(a.team) - rank.indexOf(b.team))];
}
/** the contract is signed and the next year begins. Returns the money that comes with it */
export function sign(st: Story, o: Offer, profile?: Partial<PlayerConfig>): number {
  if (st.phase !== 'sign') return 0;
  const p: PlayerConfig = { ...st.season.player, ...profile, teamId: o.team, seat: o.seat }, was = st.field, rival = st.rival; st.year++;
  Object.assign(st, yearOf(st.seed, st.year, p, st.season.difficulty, { field: was, tours: st.tours })); st.log = []; st.offers = []; st.chase = Math.max(0, st.chase - CATCH * (levelOf(st.year) - levelOf(st.year - 1))); st.courted = []; st.phase = 'race'; st.goal = null;
  // an old rival stays one while it is undecided, unless we now share a garage
  st.rival = rival && Math.abs(rival.mine - rival.theirs) <= 3 && !teamById(o.team).drivers.some((d) => d.id === rival.id) ? { ...rival } : null;
  if (st.rival) st.form[st.rival.id] = clamp(st.form[st.rival.id] + 0.015, -0.03, 0.05);
  const a = ranking(was), b = ranking(st.field), moved = [...a].sort((x, y) => a.indexOf(y) - b.indexOf(y) - (a.indexOf(x) - b.indexOf(x)));
  st.news = a.indexOf(moved[0]) > b.indexOf(moved[0]) ? [{ k: 'teams', up: moved[0], down: moved[moved.length - 1] }] : [];
  return o.fee;
}

// ───────────────────────── looking back
export interface Totals { seasons: number; races: number; wins: number; podiums: number; scored: number; titles: number; teamTitles: number; fastest: number; best: number }
export function totals(st: Story): Totals {
  const all = [...st.history.flatMap((h) => h.rounds), ...(st.phase === 'sign' ? [] : st.log)], n = (f: (q: RoundLog) => boolean) => all.filter(f).length;
  return { seasons: st.history.length, races: all.length, wins: n((q) => q.p === 1), podiums: n((q) => q.p > 0 && q.p <= 3), scored: n((q) => q.p > 0 && q.p <= 10), fastest: n((q) => !!q.f), titles: st.history.filter((h) => h.me.pos === 1).length, teamTitles: st.history.filter((h) => h.team.id === h.me.team).length, best: all.reduce((b, q) => (q.p > 0 && (!b || q.p < b) ? q.p : b), 0) };
}

// ───────────────────────── the document
const sound = (s: Story | null): s is Story => !!s && s.v === 1 && !!s.season && [s.season.rounds, s.season.drivers, s.season.teams, s.season.results, s.log, s.history, s.offers].every(Array.isArray) && !!s.season.player && typeof s.year === 'number' && (s.season.done || !!s.season.rounds[s.season.round]);
/** the story as it was left. A season from before there were years goes on as 2027 with every point it had; one that was over becomes the first page of the book */
export function loadStory(): Story | null {
  const st = load<Story>('story'); if (sound(st)) { for (const t of TEAMS) st.field[t.id] ??= develop(null, st)[t.id]; return st; }
  const old = loadSeason(); if (!old) return null;
  // A driver may sign up and log out before racing another round. The legacy
  // season must already have a travelling copy by then.
  const converted = fromSeason(old);
  keepStory(converted);
  return converted;
}
export const keepStory = (st: Story) => save('story', st);
export function fromSeason(old: SeasonState, seed = 20270): Story {
  const s: SeasonState = JSON.parse(JSON.stringify(old)), known = ids(), log = s.results.map((q): RoundLog => ({ c: q.circuitId, w: q.order[0], p: q.order.indexOf('player0') + 1, l: 'light' }));
  const st = newStory(s.player, s.difficulty, seed), lately = log.slice(-4).reduce((a, q) => a + (q.p || 18), 0) / Math.max(1, Math.min(4, log.length)); st.light = s.laps <= 3 ? 3 : 5; st.name = log.length ? clamp(70 - lately * 4.5, 8, 60) : 12;
  st.season = { ...s, rounds: s.rounds.filter((id, i) => i < s.round || known.includes(id)) }; st.log = log; st.tours = [st.season.rounds];
  if (s.done) { st.year = FIRST_YEAR - 1; st.phase = 'gala'; closeYear(st); }
  else if (!st.season.rounds[st.season.round]) { st.season.done = true; st.phase = 'gala'; }
  return st;
}
