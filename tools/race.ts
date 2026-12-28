/**
 * Headless races.
 *   one race:   npx tsx tools/race.ts marea 5 dry 7 [difficulty]
 *   statistics: npx tsx tools/race.ts --stats [--c marea,hanbit] [--w dry,dynamic] [--d 1] [--laps 5] [--n 4] [--from 1] [--jobs 3] [--humans kf] [--traits]
 *     --humans  one letter per simulated human: f fast keys, s slow keys, p parks on the racing line
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TEAMS } from '../src/data/teams';
import { mean, runRace, table, type RaceStats } from './ai-recorder';
import { humanHooks, humanPlayers } from './ai-humans';

const args = process.argv.slice(2), opt = (k: string, d: string) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const one = (circuitId: string, laps: number, weather: any, seed: number, difficulty: any, humans = '') =>
  runRace({ circuitId, laps, weather, seed, difficulty, players: humanPlayers(humans) }, humanHooks(humans));

if (process.send && opt('worker', '') === '1') {
  process.on('message', (m: any) => { process.send!(one(m.c, m.laps, m.w, m.seed, m.d, m.h).stats); });
} else if (args.includes('--stats')) {
  const list = (k: string, d: string) => opt(k, d).split(',');
  const jobs: any[] = [];
  const n = +opt('n', '4'), from = +opt('from', '1');
  for (const w of list('w', 'dry')) for (const d of list('d', '1')) for (const c of list('c', 'beodeul,marea,hanbit,eisental,sarab,spa')) for (let q = 0; q < n; q++) jobs.push({ c, w, d: +d, laps: +opt('laps', '5'), seed: from + q * 17, h: opt('humans', '') });
  const out: RaceStats[] = [], total = jobs.length;
  await Promise.all(Array.from({ length: Math.min(+opt('jobs', '3'), total) }, () => new Promise<void>((done) => {
    const p = fork(fileURLToPath(import.meta.url), ['--worker', '1'], { execArgv: process.execArgv });
    const next = () => { const j = jobs.shift(); if (j) p.send(j); else { p.kill(); done(); } };
    p.on('message', (r: RaceStats) => { out.push(r); next(); });
    p.on('exit', (c) => { if (c) { console.error('worker died'); done(); } });
    next();
  })));
  out.sort((a, b) => a.key.localeCompare(b.key) || a.seed - b.seed);
  table(out);
  const tot = out.map((r) => ({ ...r, key: 'ALL' })); table(tot);
  console.log('pile-ups in', out.filter((r) => r.pile > 0).length, 'of', out.length, 'starts; max stationary', Math.max(...out.map((r) => r.maxStop)).toFixed(1), 's; worst AI frame', Math.max(...out.map((r) => r.aiMax)).toFixed(2), 'ms; human contacts', mean(out.map((r) => r.humanHits)).toFixed(1));
  if (args.includes('--each')) for (const r of out) console.log(r.key, r.seed, 'pass', r.passes, 'spread', r.spread.toFixed(0), 'pile', r.pile, 'cont', r.contacts.toFixed(2), 'hard', r.hard, 'dnf', r.dnf, 'stops', r.stops, 'resp', r.respawns);
  if (args.includes('--traits')) traits(out);
  if (opt('humans', '')) for (const r of out) console.log(r.key, r.seed, r.cars.filter((c) => c.human).map((c) => `${c.id} P${c.start}→P${c.pos} best ${c.best.toFixed(2)} med ${c.med.toFixed(2)}`).join(' | '), 'field best', r.bestLap.toFixed(2), 'med', r.medLap.toFixed(2));
} else {
  const [cid = 'marea', laps = '5', weather = 'dry', seed = '7', diff = '1', humans = ''] = args;
  const { stats: r } = one(cid, +laps, weather, +seed, +diff, humans);
  table([r]);
  for (const c of r.cars) console.log(String(c.pos).padStart(2), c.id.padEnd(13), 'from', String(c.start).padStart(2), 'L1', String(c.l1).padStart(2), 'gap', (c.finish - r.cars[0].finish).toFixed(1).padStart(6), 'best', c.best.toFixed(2), 'med', c.med.toFixed(2), 'passes', c.passes, 'err', c.mistakes, 'wear', c.wear.toFixed(2), c.stops, c.dnf ? 'DNF' : '');
}

/** does personality show? correlation of traits with what happened */
function traits(rs: RaceStats[]) {
  const D = TEAMS.flatMap((t) => t.drivers.map((d) => ({ d, t })));
  const row = D.map(({ d, t }) => {
    const c = rs.flatMap((r) => r.cars.filter((q) => q.id === d.id));
    return { d, t, start: mean(c.map((q) => q.start)), pos: mean(c.map((q) => q.pos)), l1: mean(c.map((q) => q.start - q.l1)), passes: mean(c.map((q) => q.passes)), err: mean(c.map((q) => q.mistakes)), med: mean(c.filter((q) => q.med).map((q) => q.med / rs.find((r) => r.cars.includes(q))!.medLap)), dnf: mean(c.map((q) => (q.dnf ? 1 : 0))), wear: mean(c.map((q) => q.wear)) };
  });
  for (const r of [...row].sort((a, b) => a.pos - b.pos)) console.log(r.d.last.padEnd(13), 'grid', r.start.toFixed(1).padStart(5), 'pos', r.pos.toFixed(1).padStart(5), 'L1 gain', r.l1.toFixed(1).padStart(5), 'passes', r.passes.toFixed(1), 'mistakes', r.err.toFixed(2), 'lap', ((r.med - 1) * 100).toFixed(2).padStart(6) + '%', 'dnf', r.dnf.toFixed(2), 'endwear', r.wear.toFixed(2));
  const corr = (a: number[], b: number[]) => { const x = mean(a), y = mean(b); let p = 0, q = 0, s = 0; a.forEach((v, i) => { p += (v - x) * (b[i] - y); q += (v - x) ** 2; s += (b[i] - y) ** 2; }); return (p / Math.sqrt(q * s)).toFixed(2); };
  const T = (k: string) => row.map((r) => (r.d.traits as any)[k] as number);
  console.log('corr pace→lap', corr(T('pace'), row.map((r) => r.med)), ' pace→pos', corr(T('pace'), row.map((r) => r.pos)), ' consistency→mistakes', corr(T('consistency'), row.map((r) => r.err)), ' attack→passes', corr(T('attack'), row.map((r) => r.passes)), ' start→L1 gain', corr(T('start'), row.map((r) => r.l1)), ' wet→pos', corr(T('wet'), row.map((r) => r.pos)));
}
