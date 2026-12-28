/** A fingerprint of every circuit and of a short race on it: run before and after touching the physics; the flat circuits must not change by a digit.  npx tsx tools/digest.ts beodeul,marea,hanbit,sarab [track] */
import { createHash } from 'node:crypto';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
const md = (...a: ArrayBufferView[]) => { const h = createHash('md5'); for (const x of a) h.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)); return h.digest('hex').slice(0, 10); };
for (const id of (process.argv[2] ?? 'beodeul,marea,hanbit,sarab').split(',')) {
  const t = new Track(circuitById(id)); let out = `${id} track ${md(t.x, t.y, t.z, t.kappa, t.bank, t.kerbL, t.kerbR, t.wallL, t.wallR, t.runL, t.runR, t.line, t.vRef, t.vMid, t.terrain.height)} ref ${t.refLap.toFixed(3)}`;
  if (process.argv[3] !== 'track') for (const weather of ['dry', 'rain'] as const) {
    const s = new RaceSession(t, makeRaceConfig({ circuitId: id, laps: 2, cars: 10, seed: 4711, weather, difficulty: 2 })); s.beginStart(); for (let k = 0; k < 75 * 120; k++) s.step(1 / 120);
    out += ` ${weather} ${md(new Float64Array(s.cars.flatMap((c) => [c.x, c.z, c.yaw, c.u, c.v, c.wear[0]])))}`;
  }
  console.log(out);
}
