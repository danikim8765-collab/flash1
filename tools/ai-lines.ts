/** Shows the three AI lines of each circuit: lap time per grip level and build cost. usage: npx tsx tools/ai-lines.ts */
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { RaceLines } from '../src/sim/ai/lines';
for (const c of CIRCUITS) {
  const t = new Track(c), t0 = performance.now(), l = new RaceLines(t), ms = performance.now() - t0;
  const lap = (w: number, g: number) => { let s = 0; for (let i = 0; i < t.n; i++) s += t.ds / Math.min(85, l.speed(i, w, g)); return s.toFixed(1); };
  console.log(c.id, `${ms.toFixed(0)}ms`, 'grip1 I/L/R', lap(0, 1), lap(1, 1), lap(-1, 1), 'half', lap(0.5, 1), lap(-0.5, 1), 'grip.8', lap(0, 0.8), 'wet .5', lap(0, 0.5));
  for (const z of l.zones) {
    const i = t.idx(z.apexS);
    console.log(`  T${z.corner + 1}${z.dir > 0 ? 'L' : 'R'} brake@${z.brakeS.toFixed(0)} ${(z.vIn * 3.6).toFixed(0)}>${(z.vOut * 3.6).toFixed(0)}  apex d I ${t.line[i].toFixed(1)} L ${l.left[i].toFixed(1)} R ${l.right[i].toFixed(1)}  v I ${(l.speed(i, 0, 1) * 3.6).toFixed(0)} L ${(l.speed(i, 1, 1) * 3.6).toFixed(0)} R ${(l.speed(i, -1, 1) * 3.6).toFixed(0)}  d@brake ${t.line[z.brake].toFixed(1)}`);
  }
}
