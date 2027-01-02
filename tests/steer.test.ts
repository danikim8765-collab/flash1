import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams';
import { Replay } from '../src/game/replay';
import { buildBody } from '../src/render/car/body';
import { LOCK, followLook, handsFor, wheelYaw } from '../src/render/car/steer';
import { HURT } from '../src/sim/damage';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { CAR } from '../src/sim/spec';
import { PLAYER_ASSISTS, Vehicle, makeCarState, type StepEnv } from '../src/sim/vehicle';
import { circuitById } from '../src/track/circuits';
import { Track } from '../src/track/track';

const DEG = Math.PI / 180, track = new Track(circuitById('marea'));
const straight = (() => { let at = 0, best = 9; for (let i = 0; i < track.n; i += 5) { let k = 0; for (let j = 0; j < 60; j++) k = Math.max(k, Math.abs(track.kappa[(i + j) % track.n])); if (k < best) { best = k; at = i * track.ds; } } return at; })();
/** a player who holds the key down for 1.2 s, on endless tarmac */
function hold(kmh: number, dir: number) {
  const v = new Vehicle(makeCarState(0, TEAMS[0].drivers[0], TEAMS[0], 0, 'S'), PLAYER_ASSISTS), c = v.st, env: StepEnv = { track, wet: 0, wetLine: 0, tyreWear: 0, damage: false };
  v.place(track, straight, 0, kmh / 3.6); const x = c.x, z = c.z, seen: number[] = [], real: number[] = []; let look = 0;
  for (let i = 0; i < 144; i++) { v.ctl.steer = dir * Math.min(1, (i + 1) / 24); v.ctl.throttle = 0.5; v.step(1 / 120, env); c.x = x; c.z = z; if (i % 2) { look = followLook(look, c, 1 / 60); seen.push(look); real.push(c.steerAngle); } }
  return { seen, real, c };
}

describe('front wheels follow the steering wheel', () => {
  for (const kmh of [80, 140, 200, 280]) it(`turn visibly at ${kmh} km/h, and stay turned for as long as the driver holds it`, () => {
    for (const dir of [1, -1]) {
      const { seen } = hold(kmh, dir); for (const a of seen.slice(20)) expect(a * dir).toBeGreaterThan(11 * DEG);
      seen.forEach((a, i) => { expect(Math.abs(a)).toBeLessThanOrEqual(LOCK); if (i) expect(Math.abs(a - seen[i - 1])).toBeLessThan(3 * DEG); });
      expect(handsFor(seen[40], kmh / 3.6) * dir).toBeGreaterThan(0.5);
    }
  });
  it('do not overdo it at walking pace', () => { const { seen, real } = hold(12, 1); seen.forEach((a, i) => { if (i > 20) expect(a).toBeLessThanOrEqual(real[i]); }); expect(seen[60]).toBeGreaterThan(12 * DEG); });
  it('stand straight for the pit crew', () => { const { c } = hold(20, 1); c.pit.phase = 'box'; let look = LOCK; for (let i = 0; i < 24; i++) look = followLook(look, c, 1 / 60); expect(Math.abs(look)).toBeLessThan(0.2 * DEG); });

  it('look the same in a replay', () => {
    const s = new RaceSession(track, makeRaceConfig({ circuitId: 'marea', laps: 2, weather: 'dry', seed: 7, players: [] })), rep = new Replay(s, track); s.beginStart();
    for (let i = 0; i < 120 * 30 && s.phase !== 'race'; i++) s.step(1 / 120);
    expect(s.phase).toBe('race');
    const live = s.cars.map(() => 0), log: number[][] = []; for (let i = 0; i < 60 * 25; i++) { s.step(1 / 120); s.step(1 / 120); rep.capture(1 / 60); log.push(s.cars.map((c, k) => (live[k] = followLook(live[k], c, 1 / 60)))); }
    const back = s.cars.map(() => 0); let sum = 0, n = 0; rep.begin();
    for (let i = 0; i < log.length - 30; i++) { rep.apply(i / 60, 1 / 60); s.cars.forEach((c, k) => { back[k] = followLook(back[k], c, 1 / 60); if (i > 30) { sum += Math.abs(back[k] - log[i + 3][k]); n++; } }); }
    expect(sum / n).toBeLessThan(0.6 * DEG);
  }, 30_000);
});

describe('a wheel at full lock', () => {
  // half width of the tyre by radius, and every bit of body near the left front wheel
  const T = [[0.216, 0.132], [0.236, 0.132], [0.262, 0.148], [0.30, 0.15], [0.335, 0.145], [0.3535, 0.13], [0.36, 0.09]], half = (r: number) => { for (let i = 1; i < T.length; i++) if (r <= T[i][0]) return T[i - 1][1] + ((T[i][1] - T[i - 1][1]) * (r - T[i - 1][0])) / (T[i][0] - T[i - 1][0]); return 0; };
  const d = buildBody(1), pts: number[] = [], P = (i: number, k: number) => d.position[d.index[i] * 3 + k];
  for (let i = 0; i < d.index.length; i += 3) {
    if (Math.max(P(i, 0), P(i + 1, 0), P(i + 2, 0)) < 0.3 || Math.max(P(i, 2), P(i + 1, 2), P(i + 2, 2)) < 1.5) continue;
    const long = Math.max(...[0, 1, 2].map((a) => Math.hypot(...[0, 1, 2].map((k) => P(i + a, k) - P(i + ((a + 1) % 3), k))))), n = Math.ceil(long / 0.015);
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) for (let k = 0; k < 3; k++) pts.push((P(i, k) * a + P(i + 1, k) * b + P(i + 2, k) * (n - a - b)) / n);
  }
  const deepest = (yaw: number, lean: number, tilt: number) => {
    const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, yaw, lean, 'YXZ')).setPosition(CAR.trackF / 2, 0.356, CAR.a).invert(), v = new THREE.Vector3(); let deep = 0;
    for (let i = 0; i < pts.length; i += 3) { v.set(pts[i], pts[i + 1], pts[i + 2]).applyMatrix4(M); const r = Math.hypot(v.y, v.z); if (r > 0.216 && r < 0.36) deep = Math.max(deep, Math.min(half(r) - Math.abs(v.x), 0.36 - r)); }
    return deep;
  };
  // the same lean and wobble as CarFleet.pose()
  for (const bent of [0, HURT.wheelMax / 2, HURT.wheelMax]) it(`touches neither the bodywork nor the suspension, knocked out of true by ${(bent / DEG).toFixed(1)}°`, () => {
    for (const side of [LOCK, -LOCK]) for (const spin of [0, 1.57, 3.14, 4.71]) { const yaw = wheelYaw(side, 1, bent, spin); expect(Math.abs(yaw)).toBeLessThanOrEqual(LOCK + 1e-9); expect(deepest(yaw, 0.045 + bent * 0.9, bent * 0.35 * Math.sin(spin))).toBeLessThan(0.002); }
  });
  it('would touch if it went much further', () => { expect(deepest(-26 * DEG, 0.045, 0)).toBeGreaterThan(0.01); });
});
