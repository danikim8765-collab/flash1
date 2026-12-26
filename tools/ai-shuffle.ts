/** Who should move up and does not? Prints every car's true speed (style), grid slot and result. usage: npx tsx tools/ai-shuffle.ts marea 7 1 5 dry */
import { runRace } from './ai-recorder';
const [, , cid = 'marea', seed = '7', diff = '1', laps = '5', weather = 'dry'] = process.argv;
const { stats, session: s } = runRace({ circuitId: cid, weather: weather as any, seed: +seed, difficulty: +diff as any, laps: +laps });
const paceOf = (i: number) => (s.drivers[i] as any).style.pace as number, idOf = (d: string) => s.cars.findIndex((q) => q.driver.id === d);
const rank = s.cars.map((_, i) => i).sort((a, b) => paceOf(b) - paceOf(a));
for (const c of stats.cars) { const i = idOf(c.id); console.log(`${String(c.pos).padStart(2)} ${c.id.padEnd(13)} grid ${String(c.start).padStart(2)} L1 ${String(c.l1).padStart(2)} speedRank ${String(rank.indexOf(i) + 1).padStart(2)} pace ${paceOf(i).toFixed(3)} best ${c.best.toFixed(1)} med ${c.med.toFixed(1)} pass ${c.passes} ${c.stops} wear ${c.wear.toFixed(2)}${c.dnf ? ' DNF' : ''}`); }
const corr = (a: number[], b: number[]) => { const m = (x: number[]) => x.reduce((p, q) => p + q, 0) / x.length, ma = m(a), mb = m(b); let n = 0, u = 0, v = 0; a.forEach((x, i) => { n += (x - ma) * (b[i] - mb); u += (x - ma) ** 2; v += (b[i] - mb) ** 2; }); return n / Math.sqrt(u * v); };
const g = stats.cars.map((c) => c.start), f = stats.cars.map((c) => c.pos), p = stats.cars.map((c) => rank.indexOf(idOf(c.id)) + 1);
console.log(`corr grid-speed ${corr(g, p).toFixed(2)} finish-speed ${corr(f, p).toFixed(2)} finish-grid ${corr(f, g).toFixed(2)}`);
