/** Anatomy of every hit above 4 m/s: what both cars were doing 0.4 s earlier. usage: npx tsx tools/ai-impact.ts sarab 1 1 5 [list] */
import { runRace } from './ai-recorder';
import { loopDelta } from '../src/core/math';
const [, , cid = 'sarab', seed = '1', diff = '1', laps = '5', list = ''] = process.argv;
const H = 48, hist: any[][] = []; const seen = new Map<string, number>(), rows: string[] = [], tally: Record<string, number> = {};
runRace({ circuitId: cid, seed: +seed, difficulty: +diff as any, laps: +laps }, {
  setup: (s) => s.events.on('collision', (e) => {
    if (e.force < 4) return; const key = e.a + '-' + e.b; if (s.time - (seen.get(key) ?? -9) < 0.8) return; seen.set(key, s.time);
    const h = hist[0]; if (!h) return; const L = s.track.length;
    const [r, f] = loopDelta(s.cars[e.a].s, s.cars[e.b].s, L) < 0 ? [e.a, e.b] : [e.b, e.a]; // r = rear car, f = front car
    const R = h[r], F = h[f], ds = loopDelta(F.s, R.s, L), dd = F.d - R.d, now = loopDelta(s.cars[f].s, s.cars[r].s, L);
    const latR = (s.cars[r].d - R.d) / 0.4, latF = (s.cars[f].d - F.d) / 0.4, sg = Math.sign(dd) || 1;
    const who = latR * sg > 1.2 && latR * sg > -latF * sg ? 'rearMovesIn' : -latF * sg > 1.2 ? 'frontMovesIn' : F.u < R.u - 2.5 ? 'rearTooFast' : 'other';
    const k = (now > 4.4 ? 'nose-tail ' : 'side ') + (Math.abs(s.cars[f].ay) > 12 ? 'corner ' : 'straight ') + who + (s.time < 30 ? ' (start)' : ''); tally[k] = (tally[k] ?? 0) + 1;
    rows.push(`${s.time.toFixed(1)} f${e.force.toFixed(0)} ${k} | -0.4s ds${ds.toFixed(1)} dd${dd.toFixed(1)} uR${R.u.toFixed(0)} uF${F.u.toFixed(0)} | now ds${now.toFixed(1)} latR${(latR * sg).toFixed(1)} latF${(latF * sg).toFixed(1)} yawR${R.yaw.toFixed(2)} yawF${F.yaw.toFixed(2)} | R ${R.m} w${R.w.toFixed(1)} aim${((R.aim - R.d) * sg).toFixed(1)} slip:${R.slip} th${R.th.toFixed(1)}/${R.br.toFixed(1)} | F ${F.m} w${F.w.toFixed(1)} aim${((F.aim - F.d) * sg).toFixed(1)} slip:${F.slip} th${F.th.toFixed(1)}/${F.br.toFixed(1)}`);
  }),
  before: (s) => { hist.push(s.cars.map((c, i) => { const d = s.drivers[i] as any; return { s: c.s, d: c.d, u: c.u, yaw: c.relYaw, m: d.mood, w: d.w, aim: d.aimD, slip: d.slipOn ? d.slip : '-', th: c.throttle, br: c.brake }; })); if (hist.length > H) hist.shift(); },
});
if (list) console.log(rows.join('\n')); console.log(cid, seed, rows.length, Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join(', '));
