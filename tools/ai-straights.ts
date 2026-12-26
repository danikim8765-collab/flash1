/** What happens on each approach to a heavy braking zone when a car is close behind another. usage: npx tsx tools/ai-straights.ts marea 7 1 */
import { runRace, trackOf, mean } from './ai-recorder';
import { loopDelta } from '../src/core/math';
import type { RaceDriver } from '../src/sim/ai/driver';
import { raceLines } from '../src/sim/ai/lines';
const [, , c = 'marea', seed = '7', d = '1', list = ''] = process.argv;
const t = trackOf(c), L = raceLines(t);
// zones after a long straight only
const zs = L.zones.map((z, i) => ({ z, i, run: loopDelta(z.brakeS, L.zones[(i + L.zones.length - 1) % L.zones.length].apexS, t.length) })).map((q) => ({ ...q, run: q.run < 0 ? q.run + t.length : q.run }));
type R = { z: number; g0: number; gb: number; ga: number; lat: number; drs: boolean; w: number; du: number; who: string };
const out: R[] = [], open = new Map<string, any>();
runRace({ circuitId: c, seed: +seed, difficulty: +d as any }, { before: (s) => {
  if (s.phase !== 'race' || Math.round(s.time * 120) % 6) return;
  for (const q of zs) for (const a of s.cars) {
    const k = q.i + ':' + a.id, rec = open.get(k), into = loopDelta(a.s, q.z.brakeS, t.length);
    if (!rec) {
      if (a.lap < 1 || a.finished || a.pit.phase !== 'none') continue;
      const back = -Math.min(q.run * 0.75, 420);
      if (into > back && into < back + 12) { const st = s.standings, i = st.findIndex((x) => x.car === a.id); if (i > 0) { const o = s.cars[st[i - 1].car], g = (o.dist - a.dist) / Math.max(10, a.u); if (g < 0.8 && o.pit.phase === 'none') open.set(k, { o, g0: g, lat: 0, drs: false, gb: 9 }); } }
    } else {
      const o = rec.o, g = (o.dist - a.dist) / Math.max(10, a.u);
      if (into < 0) { rec.lat = Math.max(rec.lat, Math.abs(o.d - a.d)); rec.drs ||= a.drsOpen; }
      else if (rec.gb === 9) { rec.gb = g; rec.du = a.u - o.u; rec.w = (s.drivers[a.id] as any)?.w; }
      const ap = loopDelta(a.s, q.z.apexS, t.length);
      if (ap > 90 && ap < 200) { out.push({ z: q.i, g0: rec.g0, gb: rec.gb, ga: g, lat: rec.lat, drs: rec.drs, w: rec.w, du: rec.du, who: a.driver.id + '>' + o.driver.id }); open.delete(k); }
    }
  }
} });
void ({} as RaceDriver);
for (const q of zs) { const r = out.filter((x) => x.z === q.i); if (r.length) console.log(`T${q.z.corner + 1} ${q.z.dir > 0 ? 'L' : 'R'} run ${q.run.toFixed(0)}m ${(q.z.vIn * 3.6).toFixed(0)}>${(q.z.vOut * 3.6).toFixed(0)}`.padEnd(30), 'n', String(r.length).padStart(3), 'gap in', mean(r.map((x) => x.g0)).toFixed(2), 'at brake', mean(r.map((x) => x.gb)).toFixed(2), 'after', mean(r.map((x) => x.ga)).toFixed(2), 'du', mean(r.map((x) => x.du)).toFixed(1), 'pulled out', r.filter((x) => x.lat > 2).length, 'alongside', r.filter((x) => x.gb < 0.08).length, 'passed', r.filter((x) => x.ga < 0).length, 'drs', r.filter((x) => x.drs).length); }
if (list) for (const r of out.filter((x) => zs[x.z].run > 300)) console.log(zs[r.z].z.corner + 1, r.who, r.g0.toFixed(2), r.gb.toFixed(2), r.ga.toFixed(2), 'lat', r.lat.toFixed(1), 'du', r.du.toFixed(1), 'w', r.w, r.drs ? 'DRS' : '');
