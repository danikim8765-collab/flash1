/**
 * Does the wing shut by itself, and when? Every opening and closing of a player's DRS over a few laps.
 *   npx tsx tools/drs.ts [--c beodeul,marea,hanbit,eisental,sarab] [--laps 2] [--v 1]
 * late: metres the wing stayed open past the end of the zone; flaps: times it opened again within the same zone; brake: closed by the brake
 */
import { CIRCUITS } from '../src/track/circuits';
import { mod } from '../src/core/math';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { PRESET } from '../src/ui/settings';
import { trackOf } from './ai-recorder';
import { Novice, SKILL } from './novice';

export function drsLog(circuitId: string, skill: string, preset: number, laps: number) {
  const track = trackOf(circuitId), L = track.length;
  const s = new RaceSession(track, makeRaceConfig({ circuitId, laps: 999, weather: 'dry', seed: 5, cars: 1, grid: 1, mode: 'timetrial', tyreWear: 0, players: [{ name: 'N', code: 'NOV', teamId: 'mirae', seat: 0, compound: 'M', assists: { ...PRESET[preset].a } }] } as never));
  const c = s.playerCar(0)!.st, bot = new Novice(0, SKILL[skill], 5), dt = 1 / 120; let open = false, late = 0, flaps = 0, brake = 0, end = 0, zone = -1, n = 0, times = 0; const said: string[] = [];
  s.events.on('lap', (e) => { if (e.car === c.id) n++; }); s.beginStart();
  for (let i = 0; i < 120 * 60 * 9 && n < laps; i++) {
    bot.step(s, dt); s.step(dt); const z = track.drs.findIndex((q) => mod(c.s - q.s0, L) <= mod(q.s1 - q.s0, L));
    if (c.drsOpen && z < 0) late = Math.max(late, ...track.drs.map((q) => mod(c.s - q.s1, L)).filter((d) => d < 200));
    if (c.lap < 0) { open = c.drsOpen; zone = z; continue; } // the run-up begins in the middle of a zone
    if (c.drsOpen !== open) { open = c.drsOpen; said.push(`${s.time.toFixed(1)}s ${open ? 'open ' : 'close'} zone ${z} ${z >= 0 ? `${Math.round(mod(track.drs[z].s1 - c.s, L))} m left` : 'outside'} ${Math.round(c.u * 3.6)} km/h brake ${c.brake.toFixed(2)}`); if (open) { times++; if (z === zone) flaps++; zone = z; } else if (z >= 0 && c.brake >= 0.05) brake++; else end++; }
    if (z < 0) zone = -1;
  }
  return { times, flaps, brake, end, late: +late.toFixed(1), laps: n, said };
}
if (process.argv[1]?.endsWith('drs.ts')) {
  const a = process.argv.slice(2), opt = (k: string, d: string) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
  for (const id of opt('c', CIRCUITS.map((q) => q.id).join(',')).split(',')) for (const [sk, p] of [['first', 0], ['some', 1], ['good', 1]] as const) {
    const { said, ...r } = drsLog(id, sk, p, +opt('laps', '2')); console.log(id.padEnd(9), sk.padEnd(6), PRESET[p].name, JSON.stringify(r)); if (opt('v', '')) console.log('  ' + said.join('\n  '));
  }
}
