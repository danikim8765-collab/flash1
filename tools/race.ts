/** Headless race report. usage: npx tsx tools/race.ts [circuit] [laps] [weather] [seed] */
import { Track } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
const [, , cid = 'marea', laps = '3', weather = 'dry', seed = '7'] = process.argv;
const t = new Track(circuitById(cid));
const cfg = makeRaceConfig({ circuitId: cid, laps: +laps, weather: weather as any, seed: +seed, players: [] });
const s = new RaceSession(t, cfg);
const cnt: Record<string, number> = {};
for (const k of ['overtake', 'collision', 'wall', 'lockup', 'spinout', 'mistake', 'pitStop', 'retire', 'weather', 'penalty', 'yellow'] as const) s.events.on(k, () => { cnt[k] = (cnt[k] ?? 0) + 1; });
s.beginStart();
const t0 = performance.now(); let steps = 0;
while (!s.over && steps < 120 * 1500) { s.step(1 / 120); steps++; }
const ms = performance.now() - t0;
console.log(cid, `laps ${laps} ${weather} time ${s.time.toFixed(1)} sim ${ms.toFixed(0)}ms (${((ms / steps) * 1000).toFixed(0)}us/step)`, cnt);
for (const st of s.standings) { const c = s.cars[st.car], l = s.laps[st.car]; console.log(String(st.pos).padStart(2), c.driver.code, 'from', String(st.startPos).padStart(2), 'gap', st.gapLeader.toFixed(1).padStart(6), 'best', l.best.toFixed(2), 'wear', Math.max(...c.wear).toFixed(2), c.pit.history.map((h) => h.compound + h.lap).join('-'), c.retired ? 'DNF' : ''); }
