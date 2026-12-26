/**
 * Contact sheet of a race: top view following a car, one panel every `step` seconds.
 * usage: npx tsx tools/ai-film.ts marea dry 7 1 <carIndex|driverId> <t0> <panels> <step> [humans]  → shots/ai-film.svg
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { trackOf } from './ai-recorder';
import { humanHooks, humanPlayers } from './ai-humans';
import type { RaceDriver } from '../src/sim/ai/driver';
const [, , cid = 'marea', w = 'dry', seed = '7', diff = '1', who = '0', t0 = '5', panels = '12', step = '0.7', humans = ''] = process.argv;
const track = trackOf(cid), s = new RaceSession(track, makeRaceConfig({ circuitId: cid, weather: w as any, seed: +seed, difficulty: +diff as any, players: humanPlayers(humans) }));
const hooks = humanHooks(humans);
const car = isNaN(+who) ? s.cars.find((c) => c.driver.id === who)! : s.cars[+who];
s.events.on('collision', (e) => { if (s.time > +t0 - 1 && s.time < +t0 + +panels * +step) console.log(s.time.toFixed(2), 'hit', s.cars[e.a].driver.code, s.cars[e.b].driver.code, e.force.toFixed(1)); });
s.events.on('mistake', (e) => { if (s.time > +t0 - 1 && s.time < +t0 + +panels * +step) console.log(s.time.toFixed(2), 'mistake', s.cars[e.car].driver.code, e.kind); });
s.beginStart();
const W = 470, H = 400, cols = 4, scale = 4.2;
let out = '', q = 0;
while (q < +panels && s.time < 1400) {
  hooks.before?.(s, 1 / 120); s.step(1 / 120);
  if (s.phase !== 'race' && s.phase !== 'finished') continue;
  if (s.time < +t0 + q * +step) continue;
  const ox = (q % cols) * W, oy = Math.floor(q / cols) * H, yaw = Math.atan2(track.tx[car.ti], track.tz[car.ti]);
  // heading up, left on the left
  const P = (x: number, z: number) => { const dx = x - car.x, dz = z - car.z, f = dx * Math.sin(yaw) + dz * Math.cos(yaw), l = dx * Math.cos(yaw) - dz * Math.sin(yaw); return [ox + W / 2 - l * scale, oy + H * 0.62 - f * scale] as const; };
  let g = `<clipPath id="c${q}"><rect x="${ox}" y="${oy}" width="${W - 4}" height="${H - 4}"/></clipPath><g clip-path="url(#c${q})"><rect x="${ox}" y="${oy}" width="${W}" height="${H}" fill="#e9efe6"/>`;
  const line = (off: (i: number) => number, col: string, wd: number) => { let p = ''; for (let k = -35; k <= 45; k++) { const i = (car.ti + k + track.n) % track.n, o = off(i), [a, b] = P(track.x[i] + track.lx[i] * o, track.z[i] + track.lz[i] * o); p += `${a.toFixed(1)},${b.toFixed(1)} `; } g += `<polyline points="${p}" fill="none" stroke="${col}" stroke-width="${wd}"/>`; };
  line(() => 0, '#c9ccd2', 14 * scale); line((i) => track.hw[i], '#fff', 2); line((i) => -track.hw[i], '#fff', 2); line((i) => track.line[i], '#7a9', 1.2);
  line((i) => track.wallL[i], '#a33', 2); line((i) => -track.wallR[i], '#a33', 2);
  for (const c of s.cars) {
    if (Math.hypot(c.x - car.x, c.z - car.z) > 90) continue;
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), pt = (f: number, l: number) => P(c.x + sy * f + cy * l, c.z + cy * f - sy * l).map((v) => v.toFixed(1)).join(',');
    const drv = s.drivers[c.id] as RaceDriver | null, col = c.player >= 0 ? '#111' : c.team.ui;
    g += `<polygon points="${pt(2.95, 0.5)} ${pt(2.95, -0.5)} ${pt(0, -0.98)} ${pt(-2.35, -0.98)} ${pt(-2.35, 0.98)} ${pt(0, 0.98)}" fill="${col}" stroke="${c.brake > 0.2 ? '#f00' : '#222'}" stroke-width="${c.brake > 0.2 ? 2 : 0.7}"/>`;
    const [a, b] = P(c.x + cy * -1.6, c.z + sy * 1.6);
    g += `<text x="${a + 3}" y="${b + 3}" font-size="10" font-family="monospace">${c.driver.code} ${(c.u * 3.6).toFixed(0)}${drv ? ' ' + drv.mood[0] : ''}</text>`;
  }
  g += `<text x="${ox + 6}" y="${oy + 14}" font-size="13" font-family="monospace">t ${s.time.toFixed(2)} s ${car.s.toFixed(0)} lap ${car.lap} P${s.posOf(car.id)}</text></g>`;
  out += g; q++;
}
mkdirSync('shots', { recursive: true });
const h = Math.ceil(q / cols) * H;
writeFileSync('shots/ai-film.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="${cols * W}" height="${h}"><rect width="100%" height="100%" fill="#fff"/>${out}</svg>`);
console.log(`${cols * W}x${h}`);
