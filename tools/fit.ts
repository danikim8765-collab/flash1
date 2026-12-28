/**
 * Works out what every property of a part is worth on every circuit and writes src/data/gen/fit.ts. Run it after a circuit has been
 * added or changed, or when the numbers of the car change:   npx tsx tools/fit.ts [--table]
 */
import { writeFileSync } from 'node:fs';
import { FACTORS, PARTS, SLOTS, SLOT_NAME, bestKit, buildOf, noBuild, partsOf, roomFor, stockKit, teamBuild } from '../src/data/parts';
import { tyresFor } from '../src/sim/setup';
import { wearGrip } from '../src/sim/tyres';
import { fullLaps } from '../src/data/lengths';
import { lapOnPaper } from '../src/sim/lap';
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';

const STEP: Record<string, number> = { low: 0.03, high: 0.03, front: 0.06, rear: 0.06, drag: 0.03, drs: 0.06, stop: 0.05, slow: 0.015, fast: 0.015, wear: 0.1, push: 0.25, hold: 0.35, fill: 0.3 };
const rows: string[] = [], tracks = CIRCUITS.map((c) => new Track(c)), time = (t: Track, b = noBuild()) => lapOnPaper(t, b).time;
for (const t of tracks) {
  const f: Record<string, number> = {}, base = time(t);
  for (const k of FACTORS) { const h = STEP[k], a = noBuild(), b = noBuild(); a[k] = h; b[k] = -h; f[k] = (time(t, a) - time(t, b)) / (2 * h); }
  // seconds a lap for every lap the tyres are older, per share of wear: how much grip a lap of wear costs, halfway through a stint
  const w = 0.094 * tyresFor(fullLaps(t.length), t).tyreWear * (t.refLap / 81); f.worn = t.refLap * 0.55 * ((1 / wearGrip(0.35 + w) - 1 / wearGrip(0.35)) );
  rows.push(`  ${t.def.id}: { ${[...FACTORS, 'worn'].map((k) => `${k}: ${+f[k].toFixed(k === 'worn' ? 4 : 2)}`).join(', ')}, lap: ${base.toFixed(1)} },`);
}
writeFileSync(new URL('../src/data/gen/fit.ts', import.meta.url), `/** Written by tools/fit.ts: seconds a lap changes when a property of the car grows by 100 %, per circuit. Do not edit. */\nexport const CIRCUIT_FIT: Record<string, Record<string, number>> = {\n${rows.join('\n')}\n};\n`);
console.log(rows.join('\n'));
if (process.argv.includes('--table')) {
  console.log('\nseconds a lap, measured directly'); console.log('part'.padEnd(26) + 'price'.padStart(6) + CIRCUITS.map((c) => c.id.padStart(10)).join(''));
  for (const s of SLOTS) for (const p of partsOf(s)) if (p.price) console.log((SLOT_NAME[s] + ' ' + p.id).padEnd(24) + String(p.price).padStart(6) + tracks.map((t) => (time(t, buildOf({ ...stockKit(), [s]: p.id })) - time(t)).toFixed(3).padStart(10)).join(''));
  const line = (n: string, f: (t: Track) => number) => console.log(n.padEnd(30) + tracks.map((t) => f(t).toFixed(3).padStart(10)).join(''));
  line('all the dearest', (t) => time(t, buildOf(Object.fromEntries(SLOTS.map((s) => [s, s + '4'])))) - time(t));
  line('power 1.012 aero 1.012', (t) => lapOnPaper(t, noBuild(), { power: 1.012, aero: 1.012 }).time - time(t)); line('power .988 aero .994', (t) => lapOnPaper(t, noBuild(), { power: 0.988, aero: 0.994 }).time - time(t));
  line('best kit of all, 5 laps', (t) => time(t, buildOf(bestKit(t.def.id, PARTS.map((p) => p.id)))) - time(t)); line('best cheap kit', (t) => time(t, buildOf(bestKit(t.def.id, PARTS.filter((p) => p.price < 500).map((p) => p.id)))) - time(t)); line('a team at level 1', (t) => time(t, teamBuild(1)) - time(t));
  line('best team, every part', (t) => lapOnPaper(t, buildOf(bestKit(t.def.id, PARTS.map((p) => p.id)), roomFor(1.012, 1.012)), { power: 1.012, aero: 1.012 }).time - time(t)); line('weakest team, every part', (t) => lapOnPaper(t, buildOf(bestKit(t.def.id, PARTS.map((p) => p.id)), roomFor(0.988, 0.994)), { power: 0.988, aero: 0.994 }).time - time(t));
  for (const t of tracks) console.log(t.def.id.padEnd(10), SLOTS.map((s) => bestKit(t.def.id, PARTS.map((p) => p.id))[s]).join(' '), '| cheap', SLOTS.map((s) => bestKit(t.def.id, PARTS.filter((p) => p.price < 500).map((p) => p.id))[s]).join(' '));
  line('lap on paper - refLap', (t) => time(t) - t.refLap); line('top speed km/h', (t) => lapOnPaper(t, noBuild()).top * 3.6);
}
