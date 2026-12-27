/**
 * Can a spectator tell the drivers apart? Everything is normalised by opportunity, because bold drivers may start near the front.
 *   npx tsx tools/ai-persona.ts [--c beodeul,marea,hanbit,eisental,sarab] [--n 3] [--from 1] [--d 1] [--jobs 2] [--save file] | --show file   (results pile up in the file so that every run can stay short)
 * passes  : order swaps held for 2 s with the car that was next on the road, nobody in trouble, lap 2 onwards
 * attack  : passes per 10 s spent within 0.7 s of the car ahead
 * concede : passes suffered per 10 s with a car within 0.7 s behind; 'when free' only counts time with nobody within 0.9 s ahead for the last second,
 *           because a driver stuck in a queue cannot use the road or the pace to defend
 * cover   : share of attacked braking zones (run-up > 150 m, attacker 0.05-0.7 s behind, nobody within 0.9 s ahead: attackers use the inside too) reached at least 1.2 m to the inside of the racing line
 * dive    : share of own passes completed between braking point and apex from the inside; weave: second defensive move on one straight
 */
import { fork } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TEAMS } from '../src/data/teams';
import { loopDelta } from '../src/core/math';
import { raceLines } from '../src/sim/ai/lines';
import { runRace } from './ai-recorder';

const args = process.argv.slice(2), opt = (k: string, d: string) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const KEYS = ['tA', 'pA', 'tD', 'pD', 'zones', 'cov', 'dive', 'weave', 'dSum', 'cStr', 'cIn', 'cOut', 'cExit', 'cErr', 'cBack', 'cCov', 'tF', 'pF'] as const;
type Row = Record<(typeof KEYS)[number], number>;
const blank = (): Row => ({ tA: 0, pA: 0, tD: 0, pD: 0, zones: 0, cov: 0, dive: 0, weave: 0, dSum: 0, cStr: 0, cIn: 0, cOut: 0, cExit: 0, cErr: 0, cBack: 0, cCov: 0, tF: 0, pF: 0 });

function measure(c: string, seed: number, d: number) {
  const out: Record<string, Row> = {}; let step = 0;
  let n = 0, prevBrake: Float64Array, conf: Int8Array, since: Float64Array, how: Uint8Array, bad: Float64Array, inT: Float64Array, inSide: Int8Array, moves: Int8Array;
  const busy = new Float64Array(20).fill(-99), free = new Map<number, boolean>(), err = new Float64Array(20).fill(-99), gained = new Map<number, number>(), place = new Map<number, number>();
  const { stats } = runRace({ circuitId: c, laps: 5, seed, difficulty: d as any }, {
    setup: (s) => s.events.on('mistake', (e) => { err[e.car] = s.time; }),
    before: (s) => {
      if (step++ % 6 || s.phase !== 'race' || s.time < 10) return;
      const cars = s.cars, L = s.track.length, rl = raceLines(s.track), dt = 0.05;
      if (!n) { n = cars.length; prevBrake = new Float64Array(n).fill(1e9); conf = new Int8Array(n * n); since = new Float64Array(n * n); how = new Uint8Array(n * n); bad = new Float64Array(n).fill(-99); inT = new Float64Array(n); inSide = new Int8Array(n); moves = new Int8Array(n); cars.forEach((q) => (out[q.driver.id] = blank())); }
      const ok = (q: (typeof cars)[0]) => !q.retired && !q.finished && q.lap >= 1 && q.pit.phase === 'none';
      for (const q of cars) if (q.speed < 14 || Math.abs(q.relYaw) > 0.8 || q.retired || q.pit.phase !== 'none') bad[q.id] = s.time;
      for (const me of cars) {
        if (!ok(me)) continue;
        let back = 1e9; const r = out[me.driver.id];
        for (const o of cars) if (o !== me && ok(o)) { const g = loopDelta(me.s, o.s, L) / Math.max(15, o.u); if (g > 0.03 && g < back) back = g; }
        let front = 1e9; for (const o of cars) if (o !== me && ok(o)) { const g = loopDelta(o.s, me.s, L) / Math.max(15, me.u); if (g > 0.03 && g < front) front = g; }
        if (front < 0.7) r.tA += dt; if (back < 0.7) r.tD += dt;
        if (front < 0.9) busy[me.id] = s.time; else if (back < 0.7 && s.time - busy[me.id] > 1) r.tF += dt;
        // the defender's position at the braking point, and how often it changed sides on the way there
        const i = me.ti, tb = rl.toBrake[i], z = rl.zones[rl.zone[i]], off = (me.d - s.track.line[i]) * z.dir;
        if (tb > prevBrake[me.id] + 40) { moves[me.id] = 0; inSide[me.id] = 0; }
        if (back < 0.7 && tb > 5) { const side = off > 1.6 ? 1 : off < 0.5 ? -1 : 0; if (side && side !== inSide[me.id]) { if (side > 0) moves[me.id]++; inSide[me.id] = side; } }
        inT[me.id] = tb > 5 && Math.abs(rl.curv(i, 0)) < 0.003 ? inT[me.id] + me.u * dt : tb <= 5 ? inT[me.id] : 0;
        if (prevBrake[me.id] > 8 && tb <= 8 && prevBrake[me.id] < 60) { if (inT[me.id] > 150 && back > 0.05 && back < 0.7 && front > 0.9) { r.zones++; r.dSum += off; if (off > 1.2) r.cov++; if (moves[me.id] > 1) r.weave++; } inT[me.id] = 0; }
        prevBrake[me.id] = tb;
      }
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
        const A = cars[a], B = cars[b], k = a * n + b, dd = A.dist - B.dist, sg = dd > 0 ? 1 : -1;
        if (!conf[k]) { conf[k] = sg; continue; }
        if (sg === conf[k]) { since[k] = 0; continue; }
        if (!since[k]) {
          since[k] = s.time; const W = sg > 0 ? A : B, O = sg > 0 ? B : A, i = W.ti, z = rl.zones[rl.zone[i]], at = loopDelta(W.s, z.brakeS, L), ap = loopDelta(z.apexS, W.s, L);
          // the zone index already points to the next corner after the braking point: look one back as well
          const p = rl.zones[(rl.zone[i] + rl.zones.length - 1) % rl.zones.length], at2 = loopDelta(W.s, p.brakeS, L), ap2 = loopDelta(p.apexS, W.s, L);
          const dir = at > -15 && ap > -12 ? z.dir : at2 > -15 && ap2 > -12 ? p.dir : 0;
          const kap = Math.abs(rl.curv(i, 0)) * W.u * W.u;
          // was the loser free to defend, or stuck in a queue himself during the last second?
          free.set(k, s.time - busy[O.id] > 1 || cars.every((q) => q === O || q === W || !ok(q) || loopDelta(q.s, O.s, L) <= 0 || loopDelta(q.s, O.s, L) > O.u * 0.9));
          place.set(k, dir ? ((W.d - O.d) * dir > 0 ? 1 : 2) : kap < 9 ? 0 : 3);
          how[k] = dir && (W.d - O.d) * dir > 0.8 ? 1 : 0;
        }
        if (s.time - since[k] < 2) continue;
        conf[k] = sg; since[k] = 0; const W = sg > 0 ? A : B, O = sg > 0 ? B : A;
        if (!ok(A) || !ok(B) || s.time - bad[O.id] < 6 || Math.abs(dd) > 400) continue;
        const lost = out[O.driver.id], q = place.get(k)!, back = s.time - (gained.get(O.id * n + W.id) ?? -99) < 12; gained.set(W.id * n + O.id, s.time);
        if (free.get(k)) lost.pF++;
        lost[(['cStr', 'cIn', 'cOut', 'cExit'] as const)[q]]++; if (s.time - err[O.id] < 7) lost.cErr++; if (back) lost.cBack++; if (((s.drivers[O.id] as any).covered ?? -1) >= 0) lost.cCov++;
        out[W.driver.id].pA++; out[O.driver.id].pD++; out[W.driver.id].dive += how[k];
      }
    },
  });
  return { out, hard: stats.hard, severe: stats.severe, passes: stats.passes, train: stats.train, contacts: stats.contacts };
}
if (process.send && opt('worker', '') === '1') process.on('message', (m: any) => process.send!(measure(m.c, m.seed, m.d)));
else {
  const jobs: any[] = [], sum: Record<string, Row> = {}, agg = { hard: 0, severe: 0, passes: 0, train: 0, contacts: 0 }; let races = 0;
  const show = opt('show', ''), save = opt('save', ''), add = (m: any) => { races++; for (const k in agg) (agg as any)[k] += m[k]; for (const id in m.out) { const r = (sum[id] ??= blank()); for (const k of KEYS) r[k] += m.out[id][k]; } };
  if (show) for (const l of readFileSync(show, 'utf8').trim().split('\n')) add(JSON.parse(l));
  else for (let q = 0; q < +opt('n', '3'); q++) for (const c of opt('c', 'beodeul,marea,hanbit,eisental,sarab').split(',')) jobs.push({ c, seed: +opt('from', '1') + q * 17, d: +opt('d', '1') });
  await Promise.all(Array.from({ length: Math.min(+opt('jobs', '2'), jobs.length) }, () => new Promise<void>((done) => {
    const p = fork(fileURLToPath(import.meta.url), ['--worker', '1'], { execArgv: process.execArgv }), next = () => { const j = jobs.shift(); if (j) p.send(j); else { p.kill(); done(); } };
    p.on('message', (m: any) => { add(m); if (save) appendFileSync(save, JSON.stringify(m) + '\n'); next(); }); next();
  })));
  if (save) { console.log(races, 'races saved'); process.exit(0); }
  const rows = TEAMS.flatMap((t) => t.drivers).filter((d) => sum[d.id]).map((d) => { const r = sum[d.id]; return { d, r, att: (10 * r.pA) / Math.max(1, r.tA), con: (10 * r.pD) / Math.max(1, r.tD), cov: r.cov / Math.max(1, r.zones), conF: (10 * r.pF) / Math.max(1, r.tF), dive: r.dive / Math.max(1, r.pA), diveRate: (10 * r.dive) / Math.max(1, r.tA) }; });
  for (const q of [...rows].sort((a, b) => b.d.traits.defence - a.d.traits.defence)) console.log(q.d.id.padEnd(13), `def ${q.d.traits.defence.toFixed(2)} att ${q.d.traits.attack.toFixed(2)} | passes/10s ${q.att.toFixed(2)} (${q.r.pA}) dive ${(q.dive * 100).toFixed(0).padStart(3)}% | conceded/10s ${q.con.toFixed(2)} (${q.r.pD}) when free ${q.conF.toFixed(2)} (${q.r.pF}/${q.r.tF.toFixed(0)}s) covered ${(q.cov * 100).toFixed(0).padStart(3)}% of ${q.r.zones} mean ${(q.r.dSum / Math.max(1, q.r.zones)).toFixed(1)}m weave ${q.r.weave}`);
  const grp = (name: string, f: (q: (typeof rows)[0]) => boolean) => { const g = rows.filter(f), t = (k: (typeof KEYS)[number]) => g.reduce((a, q) => a + q.r[k], 0), T = t('tD') / 10; console.log(name.padEnd(26), 'lost/10s: all', (t('pD') / T).toFixed(3), '| straight', (t('cStr') / T).toFixed(3), 'inside', (t('cIn') / T).toFixed(3), 'outside', (t('cOut') / T).toFixed(3), 'mid/exit', (t('cExit') / T).toFixed(3), '| after own mistake', (t('cErr') / T).toFixed(3), 're-passed <12 s', (t('cBack') / T).toFixed(3)); };
  grp('hardest 4 defenders', (q) => q.d.traits.defence >= 0.9); grp('middle', (q) => q.d.traits.defence < 0.9 && q.d.traits.defence > 0.56); grp('softest 6', (q) => q.d.traits.defence <= 0.56); grp('attack > .85', (q) => q.d.traits.attack > 0.85); grp('attack < .65', (q) => q.d.traits.attack < 0.65);
  const corr = (a: number[], b: number[]) => { const m = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length, x = m(a), y = m(b); let p = 0, q = 0, s = 0; a.forEach((v, i) => { p += (v - x) * (b[i] - y); q += (v - x) ** 2; s += (b[i] - y) ** 2; }); return (p / Math.sqrt(q * s)).toFixed(2); };
  const at = rows.map((q) => q.d.traits.attack), df = rows.map((q) => q.d.traits.defence);
  console.log(`${races} races | attack→passes/10s ${corr(at, rows.map((q) => q.att))} | defence→conceded/10s ${corr(df, rows.map((q) => q.con))} | when free to defend ${corr(df, rows.map((q) => q.conF))} | defence→covered ${corr(df, rows.map((q) => q.cov))} | attack→dive share ${corr(at, rows.map((q) => q.dive))} | attack→dives/10s ${corr(at, rows.map((q) => q.diveRate))} | (consistency→conceded ${corr(rows.map((q) => q.d.traits.consistency), rows.map((q) => q.con))}, pace→conceded ${corr(rows.map((q) => q.d.traits.pace), rows.map((q) => q.con))}, pace→passes/10s ${corr(rows.map((q) => q.d.traits.pace), rows.map((q) => q.att))})`);
  console.log(`per race: passes ${(agg.passes / races).toFixed(1)} train ${((agg.train / races) * 100).toFixed(1)}% contacts ${(agg.contacts / races).toFixed(2)} >4 ${(agg.hard / races).toFixed(1)} >8 ${(agg.severe / races).toFixed(1)}`);
}
