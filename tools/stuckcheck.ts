/** Finds sudden stops of human-driven cars: npx tsx tools/stuckcheck.ts <circuit> <fromSeed> <toSeed> [humans kk] [cars 8] [laps 1] */
import { runRace } from './ai-recorder';
import { humanHooks, humanPlayers } from './ai-humans';
const [cid = 'eisental', from = '1', to = '6', humans = 'kk', cars = '8', laps = '1'] = process.argv.slice(2);
for (let seed = +from; seed <= +to; seed++) {
  const H = humanHooks(humans); const last: number[] = [], ring: string[][] = []; const out: string[] = []; let hooked = false; let stopT = 0;
  runRace({ circuitId: cid, laps: +laps, weather: 'dry', seed: seed * 104729, difficulty: 1, cars: +cars, players: humanPlayers(humans) } as any, {
    ...H, before: (s: any, dt: number) => {
      H.before?.(s, dt);
      if (!hooked) { hooked = true; s.events.on('wall', (e: any) => { const c = s.cars[e.car]; if (c.player >= 0 && e.force > 3) out.push(`  wall P${c.player + 1} t${s.time.toFixed(1)} f${e.force.toFixed(1)} s${c.s.toFixed(0)} d${c.d.toFixed(1)} u${c.u.toFixed(0)} yaw${c.relYaw.toFixed(2)} :: ${ring[c.id].slice(-5).join(' | ')}`); });
        s.events.on('collision', (e: any) => { for (const id of [e.a, e.b]) if (s.cars[id].player >= 0 && e.force > 5) (ring[id] ??= []).push(`HIT f${e.force.toFixed(0)} with ${s.cars[id === e.a ? e.b : e.a].driver.code} ${Math.round(s.cars[id === e.a ? e.b : e.a].speed * 3.6)}km/h`); }); }
      for (const c of s.cars) if (c.player >= 0 && s.phase === 'race') {
        const r = (ring[c.id] ??= []), p = last[c.id] ?? c.speed; last[c.id] = c.speed;
        if (p - c.speed > 4) out.push(`  DROP P${c.player + 1} t${s.time.toFixed(2)} ${(p * 3.6).toFixed(0)}→${(c.speed * 3.6).toFixed(0)} s${c.s.toFixed(0)} d${c.d.toFixed(1)} pit ${c.pit.phase} :: ${r.slice(-3).join(' | ')}`);
        if (Math.floor(s.time * 4) !== Math.floor((s.time - dt) * 4)) { r.push(`${s.time.toFixed(1)} ${Math.round(c.speed * 3.6)}km/h s${c.s.toFixed(0)} d${c.d.toFixed(1)}`); if (r.length > 12) r.shift(); }
        if (s.time > 9 && c.speed < 2 && !c.finished) stopT += dt;
      }
    },
  } as any, 200);
  console.log(`${cid} seed ${seed}: stopped ${stopT.toFixed(1)}s`, out.length ? '\n' + out.slice(0, 6).join('\n') : 'clean');
}
