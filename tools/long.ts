/**
 * Headless long races: is there something going on until the flag?
 *   npx tsx tools/long.ts [--c marea,spa] [--len full|half] [--w dry,dynamic,rain] [--d 1] [--seed 1] [--n 1] [--human f] [--jobs 4] [--cars]
 * One line per tenth of the race: passes on the road, changes of the order, lead changes, how many cars are within a second of the one ahead,
 * how many are on tyres that are done, stops, and what happened round the human (places won and lost, seconds to the nearest car).
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig, tyresFor } from '../src/sim/setup';
import { lapsFor, type RaceLength } from '../src/data/lengths';
import { trackOf } from './ai-recorder';
import { humanHooks, humanPlayers } from './ai-humans';

const args = process.argv.slice(2), opt = (k: string, d: string) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const PARTS = 10;
export function longRace(j: { c: string; len: RaceLength; w: any; d: any; seed: number; h: string; cars?: boolean }) {
  const track = trackOf(j.c), laps = lapsFor(j.len, track.length), players = humanPlayers(j.h), hooks = humanHooks(j.h);
  const cfg = makeRaceConfig({ circuitId: j.c, laps, weather: j.w, difficulty: j.d, seed: j.seed, players, ...tyresFor(laps, track) }), s = new RaceSession(track, cfg), n = s.cars.length;
  const row = () => ({ pass: 0, order: 0, lead: 0, near: 0, worn: 0, stops: 0, dnf: 0, wet: 0, up: 0, down: 0, gap: 0, t: 0, mist: 0 }), R = Array.from({ length: PARTS }, row), at = () => R[Math.min(PARTS - 1, Math.floor((Math.max(0, s.leaderLap) / laps) * PARTS))];
  let me = -1; s.cars.forEach((c, i) => { if (c.player === 0) me = i; });
  s.events.on('overtake', (e) => { const r = at(), a = s.cars[e.car], b = s.cars[e.passed]; if (Math.abs(a.dist - b.dist) > 60) return; r.pass++; if (e.car === me) r.up++; if (e.passed === me) r.down++; });
  s.events.on('pitStop', () => at().stops++); s.events.on('retire', () => at().dnf++); s.events.on('mistake', () => at().mist++);
  s.beginStart(); const t0 = performance.now(), dt = 1 / 120; let steps = 0, was = s.standings.map((q) => q.car), slow = 0;
  while (!s.over && steps < 120 * 12000) {
    hooks.before?.(s, dt); const q0 = performance.now(); s.step(dt); slow = Math.max(slow, performance.now() - q0); steps++;
    if (steps % 120 || s.phase !== 'race') continue;
    const r = at(), st = s.standings; r.t++; r.wet += s.weather.wetLine;
    if (steps % 1200 === 0) { const now = st.map((q) => q.car); for (let i = 0; i < n; i++) if (now[i] !== was[i]) r.order++; if (now[0] !== was[0]) r.lead++; was = now; }
    let near = 0, worn = 0; for (const q of st) { const c = s.cars[q.car]; if (c.retired) continue; if (q.pos > 1 && q.gapAhead < 1.2) near++; if (Math.max(...c.wear) > 0.75) worn++; } r.near += near; r.worn += worn;
    if (me >= 0) { const i = st.findIndex((q) => q.car === me); r.gap += Math.min(i > 0 ? st[i].gapAhead : 99, i < n - 1 ? st[i + 1].gapAhead : 99, 30); }
  }
  const alive = s.standings.filter((q) => !s.cars[q.car].retired);
  return { j, laps, time: s.time, ms: performance.now() - t0, slow, rows: R, over: s.over, spread: alive.slice(-1)[0].gapLeader, top5: alive[4]?.gapLeader ?? 0, lapped: alive.filter((q) => q.lapsDown > 0).length,
    cars: s.standings.map((q) => { const c = s.cars[q.car]; return `${String(q.pos).padStart(2)} ${c.driver.id.padEnd(11)} from ${String(q.startPos).padStart(2)} +${q.gapLeader.toFixed(1).padStart(6)} best ${q.bestLap.toFixed(2)} ${c.pit.history.map((h) => h.compound + h.lap).join(' ')} wear ${Math.max(...c.wear).toFixed(2)}${c.retired ? ' DNF' : ''}${c.player >= 0 ? '  <<<' : ''}`; }) };
}
if (process.send && opt('worker', '') === '1') process.on('message', (m: any) => { process.send!(longRace(m)); });
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = (k: string, d: string) => opt(k, d).split(','), jobs: any[] = [], out: ReturnType<typeof longRace>[] = [];
  for (const c of list('c', 'beodeul,marea,hanbit,eisental,sarab,spa')) for (const w of list('w', 'dry')) for (const d of list('d', '1')) for (let q = 0; q < +opt('n', '1'); q++) jobs.push({ c, w, d: +d, len: opt('len', 'full'), seed: +opt('seed', '1') + q * 17, h: opt('human', '') });
  await Promise.all(Array.from({ length: Math.min(+opt('jobs', '4'), jobs.length) }, () => new Promise<void>((done) => {
    const p = fork(fileURLToPath(import.meta.url), ['--worker', '1'], { execArgv: process.execArgv }), next = () => { const j = jobs.shift(); if (j) p.send(j); else { p.kill(); done(); } };
    p.on('message', (r: any) => { out.push(r); next(); }); p.on('exit', (c) => { if (c) { console.error('worker died'); done(); } }); next();
  })));
  for (const r of out) {
    console.log(`\n${r.j.c} ${r.j.len} ${r.j.w} d${r.j.d} seed ${r.j.seed}: ${r.laps} laps, ${(r.time / 60).toFixed(0)} min, simulated in ${(r.ms / 1000).toFixed(0)} s, slowest step ${r.slow.toFixed(1)} ms${r.over ? '' : ' NOT OVER'} | last +${r.spread.toFixed(0)} 5th +${r.top5.toFixed(0)} lapped ${r.lapped}`);
    const f = (k: string, g: (q: (typeof r.rows)[0]) => string) => console.log(k.padEnd(12) + r.rows.map((q) => g(q).padStart(6)).join(''));
    f('passes', (q) => String(q.pass)); f('order', (q) => String(q.order)); f('lead', (q) => String(q.lead)); f('<1.2s', (q) => (q.near / Math.max(1, q.t)).toFixed(1)); f('worn', (q) => (q.worn / Math.max(1, q.t)).toFixed(1)); f('stops', (q) => String(q.stops)); f('dnf/mist', (q) => q.dnf + '/' + q.mist); f('wet', (q) => (q.wet / Math.max(1, q.t)).toFixed(2));
    if (r.j.h) { f('me +/-', (q) => `+${q.up}-${q.down}`); f('me gap', (q) => (q.gap / Math.max(1, q.t)).toFixed(1)); }
    if (args.includes('--cars')) for (const c of r.cars) console.log(c);
  }
}
