/** Watches a headless race and measures how good the racing is. Used by tools/race.ts and tools/ai-*.ts. */
import { RaceSession } from '../src/sim/session';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { makeRaceConfig } from '../src/sim/setup';
import { loopDelta } from '../src/core/math';
import type { RaceConfig } from '../src/core/types';

const tracks = new Map<string, Track>();
export const trackOf = (id: string) => { let t = tracks.get(id); if (!t) tracks.set(id, (t = new Track(circuitById(id)))); return t; };

export interface RaceStats {
  key: string; circuit: string; seed: number; weather: string; difficulty: number;
  /** confirmed on-track passes after lap 1 (held > 2 s); on cars that were in trouble; on lap 1 */
  passes: number; gifts: number; lap1: number; leads: number;
  spread: number; spread10: number;
  /** share of racing time spent 0.25–0.6 s behind a car on the same line; share in chains of four or more */
  train: number; chain: number;
  /** car-seconds side by side per car and lap; side-by-side fights longer than 1.5 s */
  beside: number; duels: number;
  /** |offset from the racing line| percentiles and share of time more than 1.5 m off it */
  off50: number; off90: number; offShare: number;
  /** contacts per car and lap, and how many were harder than 4 / 8 m/s */
  contacts: number; hard: number; severe: number; humanHits: number;
  walls: number; wallHard: number; offs: number; lockups: number; wides: number; spins: number; dnf: number; stops: number;
  pile: number; stuck: number; respawns: number; pitCrash: number; maxStop: number;
  bestLap: number; medLap: number; aiMs: number; aiMax: number; simMs: number; time: number;
  cars: { id: string; start: number; pos: number; best: number; med: number; stops: string; mistakes: number; passes: number; wear: number; dnf: boolean; human: boolean; finish: number; l1: number }[];
}

export interface Hooks { before?: (s: RaceSession, dt: number) => void; setup?: (s: RaceSession) => void }

export function runRace(o: Partial<RaceConfig> & { circuitId: string }, hooks: Hooks = {}, maxT = 1500): { stats: RaceStats; session: RaceSession } {
  const track = trackOf(o.circuitId), cfg = makeRaceConfig({ players: [], weather: 'dry', seed: 7, ...o }), s = new RaceSession(track, cfg);
  hooks.setup?.(s);
  const n = s.cars.length, L = track.length, dt = 1 / 120;
  let ai = 0, aiMax = 0, aiFrame = 0;
  s.drivers.forEach((d) => { if (!d) return; const up = d.update.bind(d); d.update = (q) => { const t = performance.now(); up(q); aiFrame += performance.now() - t; }; });
  const cnt = { lockup: 0, wide: 0, spin: 0 } as Record<string, number>;
  const carMis = new Array(n).fill(0), carPass = new Array(n).fill(0);
  s.events.on('mistake', (e) => { cnt[e.kind]++; carMis[e.car]++; });
  let dnf = 0, stops = 0; s.events.on('retire', () => dnf++); s.events.on('pitStop', () => stops++);
  // contacts, merged per pair
  const last = new Float64Array(n * n).fill(-9), force = new Float64Array(n * n);
  let contacts = 0, hard = 0, severe = 0, humanHits = 0, l1hard = 0, pitCrash = 0;
  s.events.on('collision', (e) => {
    const k = e.a * n + e.b, fresh = s.time - last[k] > 0.7;
    if (fresh) { contacts++; force[k] = 0; if (s.cars[e.a].player >= 0 || s.cars[e.b].player >= 0) humanHits++; }
    const was = force[k]; force[k] = Math.max(was, e.force);
    if (was < 4 && e.force >= 4) { hard++; if (s.cars[e.a].lap < 1) l1hard++; }
    if (was < 8 && e.force >= 8) severe++;
    if (track.inPitRange(s.cars[e.a].s) && Math.abs(s.cars[e.a].d) > track.hw[0] + 1) pitCrash++;
    last[k] = s.time;
  });
  const wl = new Float64Array(n).fill(-9); let walls = 0, wallHard = 0;
  s.events.on('wall', (e) => { if (s.cars[e.car].retired) return; if (s.time - wl[e.car] > 0.7) walls++; wl[e.car] = s.time; if (e.force > 7) wallHard++; });
  const lapT: number[][] = Array.from({ length: n }, () => []);
  let l1pos = new Array(n).fill(0);
  s.events.on('lap', (e) => { lapT[e.car].push(e.time); if (e.lap === 1) l1pos[e.car] = s.posOf(e.car); });
  let respawns = 0; const reset = s.vehicles.map(() => 0);

  const conf = new Int8Array(n * n), since = new Float64Array(n * n), dirty = new Uint8Array(n);
  let passes = 0, gifts = 0, lap1 = 0, leads = 0, leader = -1, leaderSince = 0, leadCand = -1;
  let train = 0, chain = 0, racing = 0, beside = 0, duels = 0, pile = 0, stuck = 0, maxStop = 0, offs = 0;
  const duelT = new Float64Array(n * n), slowT = new Float64Array(n), offT = new Float64Array(n), troubled = new Float64Array(n).fill(-99);
  const hist = new Float64Array(200); let histN = 0;
  s.beginStart();
  const t0 = performance.now(); let steps = 0, frames = 0;
  const order = s.cars.map((_, i) => i);
  while (!s.over && s.time < maxT && steps < 120 * (maxT + 20)) {
    hooks.before?.(s, dt);
    s.step(dt); steps++;
    if (steps % 2 === 0) { ai += aiFrame; aiMax = Math.max(aiMax, aiFrame); aiFrame = 0; frames++; }
    if (s.phase !== 'race' && s.phase !== 'finished') continue;
    s.vehicles.forEach((v, i) => { if (v.ghost > reset[i] + 1.5) respawns++; reset[i] = Math.max(0, v.ghost); });
    if (steps % 6) continue;
    const dT = 0.05, cars = s.cars;
    let trouble = 0;
    for (let i = 0; i < n; i++) {
      const c = cars[i], v = s.vehicles[i], pit = c.pit.phase !== 'none' && c.pit.phase !== 'requested';
      if (c.finished) continue;
      if (pit) dirty[i] = 1;
      if (!c.retired && !pit && s.time > 6) {
        slowT[i] = c.speed < 5 && !v.hold ? slowT[i] + dT : 0;
        if (c.player < 0) { maxStop = Math.max(maxStop, slowT[i]); if (Math.abs(slowT[i] - 6) < dT / 2) stuck++; }
        if (c.speed < 8 || Math.abs(c.relYaw) > 1) trouble++;
        if (c.speed < 14 || Math.abs(c.relYaw) > 0.8) troubled[i] = s.time;
        offT[i] = c.offTrack ? offT[i] + dT : 0; if (Math.abs(offT[i] - 0.3) < dT / 2) offs++;
      }
      if (c.retired) troubled[i] = s.time + 1e6;
    }
    if (s.time < 45 && trouble >= 3) pile = Math.max(pile, trouble);
    // racing metrics
    order.sort((a, b) => cars[b].dist - cars[a].dist);
    let run = 1;
    for (let q = 0; q < n; q++) {
      const i = order[q], c = cars[i];
      if (c.retired || c.finished || c.lap < 1 || (c.pit.phase !== 'none' && c.pit.phase !== 'requested')) { run = 1; continue; }
      racing += dT;
      const oo = Math.abs(c.d - track.line[c.ti]); hist[Math.min(199, Math.floor(oo * 20))]++; histN++;
      let nose = false;
      if (q > 0) {
        const o = cars[order[q - 1]], gap = (o.dist - c.dist) / Math.max(12, c.u);
        const lat = Math.abs(o.d - track.line[o.ti] - (c.d - track.line[c.ti]));
        nose = !o.finished && gap > 0.2 && gap < 0.6 && lat < 0.7;
      }
      if (nose) { train += dT; run++; if (run === 4) chain += 4 * dT; else if (run > 4) chain += dT; } else run = 1;
    }
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const A = cars[a], B = cars[b], k = a * n + b;
      if (A.finished || B.finished) continue;
      const dd = A.dist - B.dist, sg = dd > 0 ? 1 : -1;
      if (!conf[k]) { conf[k] = sg; continue; }
      const near = Math.abs(loopDelta(A.s, B.s, L)) < 5.3 && Math.abs(A.d - B.d) < 9 && !A.retired && !B.retired && !dirtyNow(A) && !dirtyNow(B);
      if (near && A.lap >= 1) { beside += 2 * dT; duelT[k] += dT; if (Math.abs(duelT[k] - 1.5) < dT / 2) duels++; } else duelT[k] = Math.max(0, duelT[k] - dT * 0.5);
      if (sg === conf[k]) { since[k] = s.time; continue; }
      if (dirty[a] || dirty[b] || dirtyNow(A) || dirtyNow(B) || Math.abs(dd) > 500) { conf[k] = sg; continue; }
      if (s.time - since[k] < 2) continue;
      conf[k] = sg;
      const loser = sg > 0 ? b : a, winner = sg > 0 ? a : b;
      if (A.retired || B.retired || s.time - troubled[loser] < 6) { gifts++; continue; }
      if (Math.min(A.lap, B.lap) < 1) lap1++; else { passes++; carPass[winner]++; }
    }
    for (let i = 0; i < n; i++) if (!dirtyNow(cars[i])) dirty[i] = 0;
    const p1 = s.standings[0].car;
    if (p1 !== leadCand) { leadCand = p1; leaderSince = s.time; }
    if (leadCand !== leader && s.time - leaderSince > 2) { if (leader >= 0 && s.leaderLap >= 1 && s.phase === 'race') leads++; leader = leadCand; }
  }
  const simMs = performance.now() - t0;
  const fin = s.standings.filter((q) => !s.cars[q.car].retired && s.cars[q.car].player < 0);
  const pct = (p: number) => { let a = 0; for (let i = 0; i < 200; i++) { a += hist[i]; if (a >= histN * p) return i / 20; } return 10; };
  let offN = 0; for (let i = 30; i < 200; i++) offN += hist[i];
  const med = (a: number[]) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
  const carLaps = n * cfg.laps, all = lapT.flatMap((l, i) => (s.cars[i].player < 0 ? l.slice(1) : []));
  const stats: RaceStats = {
    key: `${o.circuitId}/${cfg.weather}/${cfg.difficulty}`, circuit: o.circuitId, seed: cfg.seed, weather: cfg.weather, difficulty: cfg.difficulty,
    passes, gifts, lap1, leads, spread: fin.length ? fin[fin.length - 1].gapLeader - fin[0].gapLeader : 0, spread10: fin.length > 9 ? fin[9].gapLeader - fin[0].gapLeader : 0,
    train: train / racing, chain: chain / racing, beside: beside / carLaps, duels, off50: pct(0.5), off90: pct(0.9), offShare: offN / histN,
    contacts: (2 * contacts) / carLaps, hard, severe, humanHits, walls, wallHard, offs, lockups: cnt.lockup, wides: cnt.wide, spins: cnt.spin, dnf, stops,
    pile, stuck, respawns, pitCrash, maxStop, bestLap: Math.min(...all), medLap: med(all), aiMs: ai / frames, aiMax, simMs, time: s.time,
    cars: s.standings.map((q) => { const c = s.cars[q.car]; return { id: c.driver.id, start: q.startPos, pos: q.pos, best: q.bestLap, med: med(lapT[q.car].slice(1)), stops: c.pit.history.map((h) => h.compound + h.lap).join('-'), mistakes: carMis[q.car], passes: carPass[q.car], wear: Math.max(...c.wear), dnf: c.retired, human: c.player >= 0, finish: q.finishTime, l1: l1pos[q.car] }; }),
  };
  void l1hard;
  return { stats, session: s };
}
const dirtyNow = (c: { pit: { phase: string } }) => c.pit.phase !== 'none' && c.pit.phase !== 'requested';

export const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export function table(rows: RaceStats[]) {
  const by = new Map<string, RaceStats[]>();
  for (const r of rows) { const k = r.key; (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
  const cols: [string, (r: RaceStats) => number, number][] = [
    ['pass', (r) => r.passes, 1], ['gift', (r) => r.gifts, 1], ['L1', (r) => r.lap1, 0], ['lead', (r) => r.leads, 1], ['shuf', (r) => mean(r.cars.filter((c) => !c.dnf).map((c) => Math.abs(c.start - c.pos))), 1], ['sprd', (r) => r.spread, 0], ['top10', (r) => r.spread10, 0],
    ['train%', (r) => r.train * 100, 1], ['chain%', (r) => r.chain * 100, 1], ['side s', (r) => r.beside, 2], ['duel', (r) => r.duels, 0], ['off50', (r) => r.off50, 2], ['off90', (r) => r.off90, 1], ['off%', (r) => r.offShare * 100, 0],
    ['cont', (r) => r.contacts, 2], ['>4', (r) => r.hard, 1], ['>8', (r) => r.severe, 1], ['wall', (r) => r.walls, 1], ['offs', (r) => r.offs, 1], ['lock', (r) => r.lockups, 1], ['wide', (r) => r.wides, 1], ['spin', (r) => r.spins, 1],
    ['dnf', (r) => r.dnf, 1], ['stop', (r) => r.stops, 1], ['pile', (r) => r.pile, 1], ['stuck', (r) => r.stuck, 1], ['resp', (r) => r.respawns, 1], ['pitX', (r) => r.pitCrash, 0], ['best', (r) => r.bestLap, 1], ['med', (r) => r.medLap, 1], ['ai ms', (r) => r.aiMs, 2],
  ];
  console.log('n  '.padEnd(24) + cols.map((c) => c[0].padStart(6)).join(' '));
  for (const [k, rs] of by) console.log(`${rs.length} ${k}`.padEnd(24) + cols.map((c) => mean(rs.map(c[1])).toFixed(c[2]).padStart(6)).join(' '));
}
