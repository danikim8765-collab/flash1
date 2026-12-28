/**
 * Drives whole races and writes down every pit stop from the turn-in to the merge, of the player's car and of the others:
 *   npx tsx tools/silverstone/pits.ts [--c silverstone] [--laps 3,5,26,52] [--w dry] [--seed 1] [--n 1] [--all] [--human m] [--jobs 4] [--each]
 * Races too short to need a stop get one: the player and five others are called in on their first and second lap (`--all`: everybody at once on the second lap; a long race ends when all are out again).
 * `--human`: how the player drives, as in tools/ai-humans.ts: s slow, f at the limit, m between them.
 * A stop is clean when the car reaches its box, gets the tyres it asked for, touches no wall, never leaves the tarmac, never stands still outside its box and is racing again after it.
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Surface } from '../../src/track/track';
import { RaceSession } from '../../src/sim/session';
import { makeRaceConfig, tyresFor } from '../../src/sim/setup';
import { humanHooks, humanPlayers } from '../ai-humans';
import { trackOf } from '../ai-recorder';

const args = process.argv.slice(2), opt = (k: string, d: string) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
type Stop = { car: string; human: boolean; lap: number; from: string; to: string; asked: string; wear0: number; wear1: number; at: number; road: number; box: number; wall: number; hit: number; stood: number; grass: number; apart: number; top: number; back: number; bad: string };
export function pits(j: { c: string; laps: number; w: any; seed: number; all: boolean; h: string }) {
  const track = trackOf(j.c), hooks = humanHooks(j.h), s = new RaceSession(track, makeRaceConfig({ circuitId: j.c, laps: j.laps, weather: j.w, difficulty: 1, seed: j.seed, players: humanPlayers(j.h), ...tyresFor(j.laps, track) }));
  const stops: Stop[] = [], open = new Map<number, Stop & { t0: number; still: number; after: number }>(), asked = new Set<number>(), R = track.pitRoad, dt = 1 / 120;
  const forced = (id: number, lap: number) => j.all ? lap === 1 : !s.long && (s.cars[id].player === 0 ? lap === 0 : id % 4 === 1 && lap === (id % 8 === 1 ? 0 : 1));
  s.events.on('wall', (e) => { const o = open.get(e.car); if (o) o.wall = Math.max(o.wall, e.force); });
  s.events.on('collision', (e) => { for (const id of [e.a, e.b]) { const o = open.get(id); if (o) o.hit = Math.max(o.hit, e.force); } });
  s.beginStart(); let k = 0;
  for (; !s.over && k < 120 * 12000; k++) {
    hooks.before?.(s, dt);
    for (const c of s.cars) if (!asked.has(c.id) && c.lap >= 0 && c.s > track.length * 0.5 && c.s < track.length * 0.8 && forced(c.id, c.lap) && c.pit.phase === 'none' && !c.retired) { asked.add(c.id); s.requestPit(c.id, true, c.compound === 'M' ? 'S' : 'M'); }
    s.step(dt); if (j.all && s.long && stops.length >= s.cars.length && !open.size) break;
    for (const c of s.cars) {
      const p = c.pit.phase, inside = p !== 'none' && p !== 'requested'; let o = open.get(c.id);
      if (inside && !o && !c.finished) { o = { car: c.driver.id, human: c.player === 0, lap: c.lap + 1, from: c.compound, to: '', asked: c.pit.next, wear0: Math.max(...c.wear), wear1: 1, at: s.time, road: 0, box: 0, wall: 0, hit: 0, stood: 0, grass: 0, apart: 0, top: 0, back: 0, bad: '', t0: s.time, still: 0, after: 0 }; open.set(c.id, o); }
      if (!o) continue;
      if (inside) {
        o.road = s.time - o.t0; if (p === 'box' || p === 'release') o.box += dt; else if (c.speed < 1) { o.still += dt; o.stood = Math.max(o.stood, o.still); } else o.still = 0;
        if (c.surf.includes(Surface.Grass) || c.surf.includes(Surface.Gravel)) o.grass += dt; if (p === 'lane') o.top = Math.max(o.top, c.speed * 3.6); if (p === 'exit') { o.to = c.compound; o.wear1 = Math.max(...c.wear); }
        if (R && k % 12 === 0) { let near = 1e9; for (let q = 0; q < R.n; q++) near = Math.min(near, Math.hypot(R.x[q] - c.x, R.z[q] - c.z)); if (p !== 'box' && p !== 'release') o.apart = Math.max(o.apart, near); }
      } else if ((o.after += dt) > 6 || c.finished || c.retired) {
        o.back = c.speed * 3.6; const { t0, still, after, ...q } = o; void t0; void still; void after;
        q.bad = [!q.to && 'no tyres', q.to && q.to !== q.asked && s.long === false && 'wrong tyres', q.wear1 > 0.05 && 'worn', q.wall > 0.5 && 'wall', q.stood > 3 && 'stood', q.grass > 0.1 && 'grass', c.retired && 'out', q.back < 60 && !c.finished && 'slow'].filter(Boolean).join(' '); stops.push(q); open.delete(c.id);
      }
    }
  }
  return { j, over: s.over, min: s.time / 60, stops, stuck: [...open.values()].map((o) => o.car), dnf: s.cars.filter((c) => c.retired).length };
}
if (process.send && opt('worker', '') === '1') process.on('message', (m: any) => { process.send!(pits(m)); });
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const jobs: any[] = [], out: ReturnType<typeof pits>[] = []; for (const w of opt('w', 'dry').split(',')) for (const l of opt('laps', '3,5').split(',')) for (let q = 0; q < +opt('n', '1'); q++) jobs.push({ c: opt('c', 'silverstone'), laps: +l, w, seed: +opt('seed', '1') + q * 17, all: args.includes('--all'), h: opt('human', 'm') });
  await Promise.all(Array.from({ length: Math.min(+opt('jobs', '4'), jobs.length) }, () => new Promise<void>((done) => { const p = fork(fileURLToPath(import.meta.url), ['--worker', '1'], { execArgv: process.execArgv }), next = () => { const j = jobs.shift(); if (j) p.send(j); else { p.kill(); done(); } }; p.on('message', (r: any) => { out.push(r); next(); }); p.on('exit', (c) => { if (c) { console.error('worker died'); done(); } }); next(); })));
  const m = (l: number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0), x = (l: number[]) => Math.max(0, ...l);
  for (const r of out.sort((a, b) => a.j.laps - b.j.laps || a.j.seed - b.j.seed)) {
    const S = r.stops, h = S.filter((q) => q.human), bad = S.filter((q) => q.bad);
    console.log(`\n${r.j.c} ${r.j.laps} laps ${r.j.w} seed ${r.j.seed}${r.j.all ? ' everybody at once' : ''}: ${r.over ? 'finished' : r.j.all && S.length >= 20 ? 'everybody served' : 'NOT OVER'} after ${r.min.toFixed(0)} min, ${S.length} stops (player ${h.length}), clean ${S.length - bad.length}, never came out ${r.stuck.length}, dnf ${r.dnf}`);
    console.log(`  on the pit road ${m(S.map((q) => q.road)).toFixed(1)} s, in the box ${m(S.map((q) => q.box)).toFixed(1)} s | worst: wall ${x(S.map((q) => q.wall)).toFixed(1)}, contact ${x(S.map((q) => q.hit)).toFixed(1)}, stood ${x(S.map((q) => q.stood)).toFixed(1)} s, off the pit road's middle ${x(S.map((q) => q.apart)).toFixed(1)} m, top in the lane ${x(S.map((q) => q.top)).toFixed(0)} km/h`);
    for (const q of args.includes('--each') ? S : [...h, ...bad.filter((q) => !q.human)]) console.log('  ' + (q.human ? 'PLAYER ' : '') + q.car.padEnd(11), `lap ${q.lap} ${q.from}→${q.to} wear ${(q.wear0 * 100).toFixed(0)}→${(q.wear1 * 100).toFixed(0)} % road ${q.road.toFixed(1)} s box ${q.box.toFixed(1)} s back at ${q.back.toFixed(0)} km/h ${q.bad || 'clean'}`);
  }
}
