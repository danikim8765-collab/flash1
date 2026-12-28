/** Crash damage: where, how much, on whom, and that a replay shows the very same wreck. */
import { describe, expect, it } from 'vitest';
import type { Controls, RaceConfig } from '../src/core/types';
import { PART } from '../src/core/types';
import { Replay } from '../src/game/replay';
import { HURT, isWhole, looseness } from '../src/sim/damage';
import { Rewind } from '../src/sim/rewind';
import { RaceSession } from '../src/sim/session';
import { defaultPlayer, wearForLaps } from '../src/sim/setup';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const track = new Track(circuitById('hanbit'));
/** a straight piece of road away from the pits */
const S = (() => { for (let i = 200; i < track.n; i++) { const s = i * track.ds; if (track.inPitRange(s, track.pit.s0 - 100, track.pit.s3 + 200)) continue; let k = 0; for (let j = -10; j < 40; j++) k = Math.max(k, Math.abs(track.kappa[(i + j + track.n) % track.n])); if (k < 1e-3) return s; } return 0; })();
const race = (o: Partial<RaceConfig> = {}) => {
  const s = new RaceSession(track, { mode: 'gp', circuitId: 'hanbit', laps: 3, difficulty: 1, weather: 'dry', cars: 4, grid: 4, seed: 7, tyreWear: wearForLaps(3), damage: true, players: [defaultPlayer()], ...o } as RaceConfig);
  s.beginStart(); for (let k = 0; k < 1200 && s.phase !== 'race'; k++) s.update(1 / 60); return s;
};
const ctl: Controls = { steer: 0, throttle: 0, brake: 0, boost: false, drs: false, shift: 0 };
const run = (s: RaceSession, sec: number, each?: () => void) => { for (let t = 0; t < sec - 1e-6; t += 1 / 60) { s.setControls(0, ctl); s.update(1 / 60); each?.(); } };
const alone = (s: RaceSession) => { for (const v of s.vehicles) if (v !== s.playerCar(0)) { v.place(track, S + 600 + v.st.id * 15, 0, 0); v.ghost = 1e9; v.st.retired = true; } return s; };
/** into the left barrier at f m/s, with the nose, the tail or the whole flank */
const hit = (s: RaceSession, how: 'nose' | 'tail' | 'flank', f: number, along = 0) => {
  const v = s.playerCar(0)!, c = v.st, i = track.idx(S); v.place(track, S, track.wallL[i] - (how === 'flank' ? 1 : 3), 0); v.ghost = 0; v.hold = false;
  if (how === 'nose') { c.yaw += Math.PI / 2; c.u = f; } else if (how === 'tail') { c.yaw -= Math.PI / 2; c.u = -f; } else { c.u = along; c.v = f; }
  c.speed = Math.hypot(c.u, c.v); v.locate(track); const was = c.dmg.rev;
  for (let k = 0; k < 90 && c.dmg.rev === was; k++) run(s, 1 / 60); return c;
};
const deepest = (d: Float32Array, n: number) => { let b = 0; for (let i = 0; i < n; i++) b = Math.max(b, d[i * 8 + 6]); return b; };

describe('crash damage', { timeout: 60000 }, () => {
  it('a light scrape costs paint and nothing else', () => {
    const c = hit(alone(race()), 'flank', 2, 40);
    expect(c.dmg.nScuffs).toBeGreaterThan(0); expect(c.dmg.nDents).toBe(0); expect([...c.dmg.part].every((p) => p === 0)).toBe(true); expect(c.wingDamage).toBe(0);
    expect(c.dmg.scuffs[0]).toBeGreaterThan(0.5); // on the side that touched
  });
  it('the dent is where the blow was, and grows with it', () => {
    for (const how of ['nose', 'tail', 'flank'] as const) {
      const depth = [6, 12, 22].map((f) => { const c = hit(alone(race()), how, f), D = c.dmg.dents; expect(c.dmg.nDents).toBeGreaterThan(0);
        for (let i = 0; i < c.dmg.nDents; i++) { const x = D[i * 8], z = D[i * 8 + 2]; if (how === 'nose') expect(z).toBeGreaterThan(2.5); if (how === 'tail') expect(z).toBeLessThan(-2); if (how === 'flank') expect(x).toBeGreaterThan(0.4); }
        return deepest(D, c.dmg.nDents); });
      expect(depth[1]).toBeGreaterThan(depth[0] * 1.3); expect(depth[2]).toBeGreaterThan(depth[1] * 1.1);
    }
  });
  it('parts hang loose first and come off when it gets worse', () => {
    const soft = hit(alone(race()), 'nose', 9).dmg; expect(soft.part[PART.EndL]).toBeGreaterThan(0.1); expect(soft.part[PART.EndL]).toBeLessThan(1); expect(looseness(soft)).toBeGreaterThan(0);
    const s = alone(race()), c = hit(s, 'nose', 25); expect(c.dmg.part[PART.WingL]).toBe(1); expect(c.dmg.part[PART.WingR]).toBe(1); expect(s.damage.pieces.length).toBe(2);
    const t = alone(race()), d = hit(t, 'tail', 11); expect(d.dmg.part[PART.Rear]).toBeGreaterThan(0.1); expect(d.dmg.part[PART.Rear]).toBeLessThan(1); expect(d.dmg.part[PART.WingL]).toBe(0);
    hit(t, 'tail', 14); expect(d.dmg.part[PART.Rear]).toBe(1); expect(t.damage.pieces.some((p) => p.mask === 1 << PART.Rear)).toBe(true);
    const m = hit(alone(race()), 'flank', 19).dmg; expect(m.part[PART.MirrorL]).toBe(1); expect(m.part[PART.MirrorR]).toBeLessThan(1);
  });
  it('the front wing costs what it always did, and only when the front was hit', () => {
    let force = 0; const s = alone(race()); s.events.on('wall', (e) => { force = Math.max(force, e.force); }); const c = hit(s, 'nose', 14);
    expect(c.wingDamage).toBeCloseTo((force - 7) * 0.035, 5);
    expect(hit(alone(race()), 'tail', 20).wingDamage).toBe(0);
    expect(hit(alone(race({ damage: false })), 'nose', 20).wingDamage).toBe(0);
  });
  it('only the cars that touched are marked', () => {
    const s = race(), me = s.playerCar(0)!, o = s.vehicles.find((v) => v !== me)!; alone(s); o.st.retired = false; o.ghost = 0; s.drivers[o.st.id] = null; o.ctl.throttle = o.ctl.brake = 0; me.hold = o.hold = false;
    o.place(track, S, 0, 8); me.place(track, S - 6.4, 0.2, 21); run(s, 0.6);
    expect(isWhole(me.st.dmg)).toBe(false); expect(isWhole(o.st.dmg)).toBe(false); expect(me.st.dmg.dents[2]).toBeGreaterThan(2); expect(o.st.dmg.dents[2]).toBeLessThan(-2);
    for (const c of s.cars) if (c !== me.st && c !== o.st) expect(isWhole(c.dmg)).toBe(true);
  });
  it('what comes off tumbles, stays on this side of the barriers and comes to rest on the ground', () => {
    const s = alone(race()); hit(s, 'nose', 26); run(s, 0.5); hit(s, 'tail', 24); s.playerCar(0)!.place(track, S + 300, 0, 0); run(s, 14); const P = s.damage.pieces; expect(P.length).toBeGreaterThan(2);
    for (const p of P) { const g = track.project(p.x, p.z, -1), i = track.idx(g.s); expect(p.rest).toBe(true); 
      const [x, y, z, w] = p.q, low: number[] = []; for (let k = 0; k < p.feet.length; k += 3) low.push(p.y + 2 * (x * y + w * z) * p.feet[k] + (1 - 2 * (x * x + z * z)) * p.feet[k + 1] + 2 * (y * z - w * x) * p.feet[k + 2] - g.y);
      low.sort((a, b) => a - b); expect(low[0]).toBeGreaterThan(-0.05); expect(low[2]).toBeLessThan(0.08); // on three feet
      expect(g.d).toBeLessThan(track.wallL[i] + 0.3); expect(g.d).toBeGreaterThan(-track.wallR[i] - 0.3); }
  });
  it('a part on the road is kicked about by the cars and ends in splinters', () => {
    const s = alone(race()); hit(s, 'nose', 26); run(s, 6); const v = s.playerCar(0)!, n = s.damage.pieces.length; let clat = 0, broken = 0; s.events.on('clatter', (e) => { clat++; if (e.broken) broken++; });
    for (let k = 0; k < HURT.kicks + 2 && s.damage.pieces.length === n; k++) { const p = s.damage.pieces[0], g = { ...track.project(p.x, p.z, -1) }; v.place(track, g.s - 7, Math.min(g.d, track.wallL[g.i] - 1.4), 30); run(s, 1.2); }
    expect(clat).toBeGreaterThan(0); expect(broken).toBe(1); expect(s.damage.pieces.length).toBe(n - 1);
  });
  it('a pit stop, a fresh start of the lap and a new race make the car whole', () => {
    const s = alone(race()), c = hit(s, 'nose', 18), p = c.pit; expect(isWhole(c.dmg)).toBe(false); expect(c.wingDamage).toBeGreaterThan(0.3);
    p.phase = 'box'; p.t = 0; p.total = 3; run(s, 3.2); expect(isWhole(c.dmg)).toBe(true); expect(c.wingDamage).toBe(0);
    hit(s, 'flank', 12); expect(isWhole(c.dmg)).toBe(false); s.setCar(c.id, S, 0, 20, c.dist); run(s, 1 / 60); expect(isWhole(c.dmg)).toBe(true);
    expect(race().cars.every((q) => isWhole(q.dmg))).toBe(true);
  });
  it('going back in free practice also undoes the crash', () => {
    const s = race({ mode: 'practice', cars: 1, damage: false }), r = new Rewind(s), v = s.playerCar(0)!, c = v.st; c.dist = 5000; v.place(track, 40, 0, 50); run(s, 3, () => { c.u = 45; c.relYaw = 0; });
    const was = JSON.stringify(s.damage.brief(c.id)); hit(s, 'nose', 24); run(s, 0.5); expect(s.damage.pieces.length).toBeGreaterThan(0);
    expect(r.back()).toBe(true); run(s, 1 / 60); expect(s.damage.pieces.length).toBe(0); expect(JSON.stringify(s.damage.brief(c.id))).toBe(was);
  });
  it('a replay shows the same dents and the same tumbling parts, and is heard again', () => {
    const s = race({ cars: 10, grid: 5 }), rep = new Replay(s, track), shots: { t: number; all: string }[] = [], live = { crash: 0, partOff: 0 };
    const all = () => JSON.stringify([s.cars.map((c) => s.damage.brief(c.id)), s.damage.pieces.map((p) => [p.id, p.x, p.y, p.z, ...p.q])]);
    s.events.on('crash', () => { live.crash++; }); s.events.on('partOff', () => { live.partOff++; }); let k = 0; const step = () => { rep.capture(1 / 60); if (++k % 23 === 0) shots.push({ t: s.time, all: all() }); };
    run(s, 3, step); for (const [how, f] of [['nose', 12], ['flank', 16], ['tail', 19], ['nose', 24]] as const) { hit(s, how, f); run(s, 2.2, step); }
    const end = all(), n = { ...live }; expect(n.partOff).toBeGreaterThan(3);
    // there and back in any order
    for (const i of [40, 5, 20, shots.length - 1, 12, 33]) { const q = shots[Math.min(i, shots.length - 1)]; s.damage.seek(q.t); expect(all()).toBe(q.all); }
    expect(live).toEqual(n); // jumping is silent
    // running through it at another frame rate
    s.damage.seek(0); let j = 0; for (let t = 0; j < shots.length; t += 1 / 37) { while (j < shots.length && shots[j].t < t) { s.damage.play(shots[j].t); expect(all()).toBe(shots[j].all); j++; } s.damage.play(t); }
    s.damage.play(s.time); // a part may come off after the last picture
    expect(live.partOff).toBe(n.partOff * 2);
    rep.begin(); rep.apply(4, 1 / 60); rep.apply(4 + 1 / 60, 1 / 60); expect(all()).not.toBe(end); rep.end(); expect(all()).toBe(end);
  });
});

it('restarting a lesson resets part IDs so subsequent seek and kick events agree',()=>{
  const s=alone(race());
  hit(s,'nose',26); expect(s.damage.pieces.length).toBeGreaterThan(0);
  s.damage.reset(); hit(s,'nose',26);
  const ids=s.damage.pieces.map(p=>p.id);
  expect(ids.length).toBeGreaterThan(0);
  s.damage.seek(s.time);
  expect(s.damage.pieces.map(p=>p.id)).toEqual(ids);
});

it('replays the rain and surface from that frame, then restores weather and DRS',()=>{
  const s=alone(race({weather:'rain'})), r=new Replay(s,track), c=s.playerCar(0)!.st;
  s.weather.rain=.6; s.weather.wet=.51; s.weather.wetLine=.42; c.drsOpen=true;
  r.capture(.1); s.weather.rain=0; s.weather.wet=.02; s.weather.wetLine=.01; c.drsOpen=false;
  r.capture(.1); r.begin(); r.apply(0,.05);
  expect(s.weather.rain).toBeCloseTo(.6); expect(s.ground.wet).toBeCloseTo(.51); expect(s.env.wetLine).toBeCloseTo(.42); expect(c.drsOpen).toBe(true);
  r.end(); expect(s.ground.wetLine).toBe(.01); expect(s.weather.rain).toBe(0); expect(c.drsOpen).toBe(false);
});
