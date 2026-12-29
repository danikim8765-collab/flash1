import { describe, expect, it } from 'vitest';
import { TEAMS } from '../src/data/teams';
import { STRIDE, buildSet } from '../src/film/build';
import { Cast } from '../src/film/cast';
import { G, ROW, buildHall } from '../src/film/garage';
import { CATCH, HALL, LAMPS, LIT, Plot, Route, blankSpot, drive, engine, gapOf, hallOf, lamps, pushes, setEnd, spinning, stand, type View } from '../src/film/plot';
import { B, TW } from '../src/render/car/person';
import { CIRCUITS, YARD } from '../src/track/circuits';
import { Track } from '../src/track/track';

const ALL = [...CIRCUITS, YARD], tracks = new Map<string, Track>();
const track = (id: string) => { let t = tracks.get(id); if (!t) tracks.set(id, (t = new Track(ALL.find((c) => c.id === id)!))); return t; };
/** half the width of a car, and how far it reaches ahead of and behind its middle */
const CAR = { w: 1.0, front: 2.9, back: 2.7 };

/** the loading film builds a kilometre and a half of every circuit by itself: whole, small, and with the road where the road is */
describe('the set of the loading film', () => {
  it.each(ALL)('$id', (def) => {
    const t = track(def.id);
    for (const low of [false, true]) {
      const q = buildSet(t, low), n = q.verts.byteLength / STRIDE, f = new Float32Array(q.verts.buffer.slice(q.verts.byteOffset, q.verts.byteOffset + q.verts.byteLength)); let worst = 0, bad = 0;
      for (let i = 0; i < q.index.length; i++) worst = Math.max(worst, q.index[i]); expect(worst).toBeLessThan(n); expect(q.index.length % 3).toBe(0); expect(q.flat).toBeGreaterThan(0); expect(q.flat).toBeLessThan(q.index.length);
      for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) if (!Number.isFinite(f[(i * STRIDE) / 4 + k])) bad++; expect(bad).toBe(0);
      // light enough to be drawn twice a frame while a race is being loaded
      expect(q.index.length / 3).toBeLessThan(low ? 60000 : 110000); expect(q.to - q.from).toBeGreaterThan(900);
    }
  });
});

/** what the car drives on and past, sorted into squares so that one can ask what is at a place */
function survey(t: Track) {
  const q = buildSet(t, false), S = STRIDE / 4, f = new Float32Array(q.verts.buffer.slice(q.verts.byteOffset, q.verts.byteOffset + q.verts.byteLength)), cell = 12, flat = new Map<string, number[]>(), solid = new Map<string, number[]>(), key = (x: number, z: number) => Math.floor(x / cell) + ',' + Math.floor(z / cell);
  for (let i = 0; i < q.index.length; i += 3) {
    const v = [0, 1, 2].map((k) => q.index[i + k] * S), xs = v.map((k) => Math.floor(f[k] / cell)), zs = v.map((k) => Math.floor(f[k + 2] / cell)), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), m = i < q.flat ? flat : solid; if ((x1 - x0) * (z1 - z0) > 400) continue; // the sea
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = x + ',' + z, a = m.get(k); if (a) a.push(i); else m.set(k, [i]); }
  }
  const ground = (x: number, z: number) => { let y = -Infinity; for (const i of flat.get(key(x, z)) ?? []) { const [a, b, c] = [0, 1, 2].map((k) => q.index[i + k] * S), ux = f[b] - f[a], uz = f[b + 2] - f[a + 2], vx = f[c] - f[a], vz = f[c + 2] - f[a + 2], n = ux * vz - uz * vx; if (Math.abs(n) < 1e-9) continue; const px = x - f[a], pz = z - f[a + 2], u = (px * vz - pz * vx) / n, v = (ux * pz - uz * px) / n; if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) y = Math.max(y, f[a + 1] + u * (f[b + 1] - f[a + 1]) + v * (f[c + 1] - f[a + 1])); } return y; };
  /** is there anything between ankle and roll hoop within r metres? */
  const blocked = (x: number, y: number, z: number, r: number) => (solid.get(key(x, z)) ?? []).some((i) => {
    const v = [0, 1, 2].map((k) => q.index[i + k] * S); if (Math.max(...v.map((k) => f[k + 1])) < y + 0.15 || Math.min(...v.map((k) => f[k + 1])) > y + 1.3) return false;
    return v.some((a, k) => { const b = v[(k + 1) % 3], ex = f[b] - f[a], ez = f[b + 2] - f[a + 2], l = ex * ex + ez * ez, u = l ? Math.max(0, Math.min(1, ((x - f[a]) * ex + (z - f[a + 2]) * ez) / l)) : 0; return Math.hypot(x - f[a] - ex * u, z - f[a + 2] - ez * u) < r; });
  });
  return { ground, blocked };
}

/** Out of the door, down the lane, back on the lap: on tarmac that is really there, past everything that stands around */
describe('the way out of the garage', () => {
  it.each(ALL)('$id', (def) => {
    const t = track(def.id), { ground, blocked } = survey(t), p = t.pit;
    for (const team of [0, 4, 9]) for (const bay of [1, -1] as const) {
      const h = hallOf(t, team), r = new Route(t, h, bay), o = blankSpot(), e = blankSpot(), where = `${def.id} team ${team} bay ${bay}`; r.at(0, o);
      expect(o.gz, where).toBeCloseTo(HALL.park, 1); expect(Math.abs(o.gx), where).toBeCloseTo(HALL.bay, 1); expect(r.length - r.free, where).toBeGreaterThan(400);
      // straight in the lane, in its middle, along the race
      r.at(r.lane + 4, o); expect(Math.abs(p.garageD - o.gz - p.laneD), where).toBeLessThan(0.35); expect(Math.sin(o.yaw) * o.tx + Math.cos(o.yaw) * o.tz, where).toBeGreaterThan(0.99);
      let jump = 0, turn = 0, high = 0, low = 0, hits = 0; r.at(0, e);
      for (let m = 0.25; m < r.length - 12; m += 0.25) { r.at(m, o); jump = Math.max(jump, Math.hypot(o.x - e.x, o.y - e.y, o.z - e.z)); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(o.yaw - e.yaw), Math.cos(o.yaw - e.yaw)))); [e.x, e.y, e.z, e.yaw] = [o.x, o.y, o.z, o.yaw]; }
      expect(jump, where).toBeLessThan(0.45); expect(turn, where).toBeLessThan(0.12);
      for (let m = r.door + 3; m < r.length - 12; m += 3) { r.at(m, o); const y = ground(o.x, o.z) - o.y; high = Math.max(high, y); low = Math.min(low, y); if (blocked(o.x, o.y, o.z, 1.2)) hits++; }
      expect(high, where).toBeLessThan(0.32); expect(low, where).toBeGreaterThan(-0.2); expect(hits, where).toBe(0);
      const s = t.rel(o.s); expect(s < 0 ? s + t.length : s, where).toBeLessThan(setEnd(t) - 60);
      // sideways out of the door: all of the car, not only its middle, stays on the tarmac and clear of the wall
      let slide = 0, other = 0, snap = 0, lost = 0; r.car(0, e); expect(e.turn, where).toBeCloseTo(0, 2);
      for (let m = 0.25; m < r.lane + 40; m += 0.25) {
        r.car(m, o); const a = r.slip(m); slide = Math.max(slide, a); if (m > r.bend) other = Math.min(other, a); snap = Math.max(snap, Math.abs(Math.atan2(Math.sin(o.yaw - e.yaw), Math.cos(o.yaw - e.yaw)))); [e.x, e.z, e.yaw] = [o.x, o.z, o.yaw];
        if (m < r.door + 6 || Math.round(m * 4) % 4) continue; const sx = Math.sin(o.yaw), sz = Math.cos(o.yaw); for (const k of [2.5, 0, -2.3]) { const x = o.x + sx * k, z = o.z + sz * k; if (Math.abs(ground(x, z) - o.y) > 0.35) lost++; if (blocked(x, o.y, z, 0.95)) lost++; }
      }
      expect(slide * 57.3, where).toBeGreaterThan(20); expect(slide * 57.3, where).toBeLessThan(35); expect(other * 57.3, where).toBeLessThan(-3); expect(snap, where).toBeLessThan(0.14); expect(lost, where).toBe(0); r.car(r.lane + 30, o); r.at(r.lane + 30, e); expect(o.yaw, where).toBeCloseTo(e.yaw, 3);
      // which way it slides: the tail to the outside, so the nose points past the way it goes, and the front wheels point back
      const m = r.lane - 5; r.at(m, e); r.car(m, o); expect(o.turn, where).toBeGreaterThan(e.turn + 0.2); expect(o.steer * e.steer, where).toBeLessThan(0);
    }
  });
});

const box = (o: { gx: number; gz: number; turn: number }, side: number, x: number, z: number) => { const c = Math.cos(o.turn), s = Math.sin(o.turn) * side, dx = x - o.gx, dz = z - o.gz; return { along: dx * s + dz * c, across: Math.abs(dx * c - dz * s) }; };
/** the hall of every team: whole, small, and with nothing left standing where the cars go */
describe('the garage', () => {
  it.each(TEAMS.map((q, i) => ({ id: q.id, i })))('$id', ({ i }) => {
    for (const id of ['beodeul', 'hanbit', 'spa']) for (const low of [false, true]) {
      const t = track(id), h = hallOf(t, i), s = buildHall(t, h, i, low), f = new Float32Array(s.rows.buffer.slice(s.rows.byteOffset, s.rows.byteOffset + s.rows.byteLength)), R = ROW / 4; let bad = 0; expect(s.n * ROW).toBe(s.rows.byteLength);
      for (let k = 0; k < s.n; k++) for (let c = 0; c < 3; c++) if (!Number.isFinite(f[k * R + c])) bad++; expect(bad).toBe(0); expect(s.n / 3).toBeLessThan(low ? 45000 : 90000);
      const shut: string[] = []; for (const bay of [1, -1] as const) {
        const r = new Route(t, h, bay), way = Array.from({ length: 80 }, (_, k) => r.car((k / 79) * (r.lane + 8), blankSpot()));
        for (let k = 0; k < s.n * R; k += R * 3) if (s.rows[k * 4 + 22] !== G.shut) for (let e = 0; e < 3; e++) { const a = k + e * R, b = k + ((e + 1) % 3) * R; for (const u of [0, 0.5]) { const x = f[a] + (f[b] - f[a]) * u, y = f[a + 1] + (f[b + 1] - f[a + 1]) * u, z = f[a + 2] + (f[b + 2] - f[a + 2]) * u; if (y < 0.16 || y > 0.9 || z < -9 || z > 16 || Math.abs(x) > 24) continue; for (const o of way) { const q = box(o, h.side, x, z); if (q.across < CAR.w - 0.05 && q.along < CAR.front && q.along > -CAR.back) { shut.push([x, y, z].map((v) => v.toFixed(2)).join(' ')); break; } } } }
      }
      expect(shut.slice(0, 5), `${id} low ${low}`).toEqual([]);
      // both shutters hang in the hall's own part, so that they are drawn from both sides, and fill the doors
      for (const x of [-1, 1]) { let y0 = 9, y1 = -9, w = 0; for (let k = 0; k < s.n; k++) if (s.rows[k * ROW + 22] === G.shut && f[k * R] * x > 0) { expect(k).toBeLessThan(s.inside); y0 = Math.min(y0, f[k * R + 1]); y1 = Math.max(y1, f[k * R + 1]); w = Math.max(w, Math.abs(f[k * R])); } expect(y0).toBeCloseTo(0); expect(y1).toBeGreaterThan(HALL.door); expect(w).toBeGreaterThan(HALL.half - 0.3); }
    }
  });
});

/** the whole story as the renderer runs it: `each` sees every step */
function tell(t: Track, team: number, o: { load: number; hint: number; quick?: boolean; duel?: boolean; more?: number }, each: (q: { p: Plot; r: Route[]; run: { m: number; v: number }[]; go2: number; T: number }) => void) {
  const h = hallOf(t, team), r = [new Route(t, h, 1), new Route(t, h, -1)], p = new Plot({ hint: o.hint, quick: !!o.quick, out: r[0].out }), run = [{ m: 0, v: 0 }, { m: 0, v: 0 }], dt = 1 / 30; let go2 = -99;
  for (let T = 0; T < o.load + (o.more ?? 9); T += dt) {
    p.feed(Math.min(1, T / o.load)); p.step(dt); if (pushes(p.go) && drive(run[0], r[0], dt)) p.again();
    if (o.duel && run[0].m > r[0].lane - 4 && go2 < -90) go2 = -2; if (go2 > -90) { go2 += dt; if (pushes(go2)) drive(run[1], r[1], dt, 0.92); } each({ p, r, run, go2, T });
  }
}
const LOADS = [{ load: 0.4, hint: 2, quick: true }, { load: 1.5, hint: 7 }, { load: 3, hint: 3 }, { load: 4, hint: 4 }, { load: 6, hint: 7 }, { load: 9, hint: 9 }, { load: 14, hint: 14 }, { load: 30, hint: 30 }, { load: 45, hint: 12 }];

describe('the people in the garage', () => {
  it.each(LOADS)('let the car go when loading takes $load s after $hint s last time', (l) => {
    for (const id of ['beodeul', 'hanbit', 'spa']) for (const duel of [false, true]) {
      const t = track(id), h = hallOf(t, 2), b = -h.side as 1 | -1, c = new Cast(b, false, duel), o = blankSpot(), near: string[] = [];
      expect(Math.sign(new Route(t, h, 1).at(0, o).gx)).toBe(b);
      tell(t, 2, { ...l, duel }, ({ p, r, run, go2, T }) => {
        c.update({ t: T, fire: p.fire, call: p.call, door: p.door, go: p.go, rpm: engine(p.fire, p.go, 0, p.call).rpm, go2 }); expect(c.data.some((v) => !Number.isFinite(v))).toBe(false);
        run.forEach((q, i) => { if (q.m < 0.05 || q.m > r[i].lane + 20) return; r[i].car(q.m, o); c.actors.forEach((_, row) => { for (const bone of [B.torso, B.head, B.ftL, B.ftR, B.faL, B.faR]) { const a = (row * TW + bone * 3) * 4, x = c.data[a + 3], y = c.data[a + 7], z = c.data[a + 11], d = box(o, h.side, x, z); if (y < 1.0 && d.across < CAR.w + 0.08 && d.along < CAR.front && d.along > -CAR.back) near.push(`${id} duel ${duel} car ${i} at ${q.m.toFixed(1)} m: person ${row} bone ${bone}`); } }); });
      });
      expect([...new Set(near)].slice(0, 6)).toEqual([]);
    }
  });
});

/** dark, the starter, the engine, the lamps, the shutter, and out on smoking tyres: always in this order, however long it takes */
describe('the way out in the dark', () => {
  it('lights the lamps row by row and never dims one again', () => {
    let was = [0, 0, 0]; for (let f = -1; f < 4; f += 1 / 60) { const l = lamps(f); l.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(was[i])); expect(l[0]).toBeGreaterThanOrEqual(l[1]); expect(l[1]).toBeGreaterThanOrEqual(l[2]); if (f < CATCH) expect(l[0]).toBe(0); if (f > LIT) expect(l[2]).toBe(1); was = l; }
  });
  it.each(LOADS)('$load s after $hint s last time', (l) => {
    for (const id of ['beodeul', 'hanbit', 'silverstone']) {
      const t = track(id), h = hallOf(t, 2), b = -h.side, out = t.pit.garageD - t.pit.laneD, order: string[] = [], o = blankSpot(), first = (k: string, yes: boolean) => { if (yes && !order.includes(k)) order.push(k); }; let low = 9, dark = 0, gap = 0, squeal = 0; const hits: string[] = [];
      tell(t, 2, l, ({ p, r, run }) => {
        const e = engine(p.fire, p.go, run[0].v * 3.6, p.call), rows = lamps(p.fire), g = gapOf(p.door); r[0].car(run[0].m, o); expect(g).toBeGreaterThanOrEqual(gap - 1e-9); gap = g; if (rows[0] === 0) dark++;
        first('starter', e.crank > 0.1); first('engine', e.on > 0); first('lamps', rows[0] > 0); first('door', p.door > 0); first('go', run[0].m > 0); expect(e.rpm).toBeLessThanOrEqual(1);
        if (p.door >= 0) expect(rows[1]).toBeGreaterThan(0.9); squeal = Math.max(squeal, spinning(r[0], run[0].m, p.go));
        // the shutter is out of the way of whatever part of the car is under it
        if (o.gz + 2.9 > -0.3 && o.gz - 2.7 < 0) low = Math.min(low, g);
        // the cameras of the broadcast are never inside of the car, nor behind a shutter that is down
        if (p.view !== 'launch' && p.view !== 'trail' && p.view !== 'front') { const s = stand(p.view, p.seen, b, out, o.gx, o.gz, p.shut, p.go), d = box(o, h.side, s.p[0], s.p[2]); if (s.p[1] < 1.2 && d.across < CAR.w + 0.15 && d.along < CAR.front + 0.2 && d.along > -CAR.back - 0.2) hits.push(`${id} ${p.view} at ${run[0].m.toFixed(1)} m`); if (p.shut && !['door', 'burst', 'lane'].includes(p.view)) expect(s.p[2], p.view).toBeLessThan(-0.35); }
      });
      expect(order, id).toEqual(['starter', 'engine', 'lamps', 'door', 'go']); expect(low, id).toBeGreaterThan(1.35); expect(dark, id).toBeGreaterThan(3); expect(squeal, id).toBeGreaterThan(12); expect(hits, id).toEqual([]);
    }
  });
  it('starts the lamps only when the engine runs', () => { expect(LAMPS).toBeGreaterThan(CATCH); });
});

/** Loading takes as long as it takes: short, long, longer than last time, stuck */
describe('the plot', () => {
  const t = track('beodeul'), R = new Route(t, hallOf(t, 2), 1);
  const play = (load: number, hint: number, quick: boolean, share: (k: number) => number = (k) => k) => {
    const p = new Plot({ hint, quick, out: R.out }), r = { m: 0, v: 0 }, dt = 1 / 60, views: View[] = [p.view]; // still: neither has the car moved nor the camera changed (the crew and the engine always do something)
    let still = 0, stillest = 0, part = 0, back = false, wave = -1, cut = -9, shortest = 99;
    for (let T = 0; T < load; T += dt) { p.feed(Math.min(0.999, share(T / load))); const n = p.cuts; p.step(dt); if (pushes(p.go) && drive(r, R, dt)) p.again(); if (p.cuts !== n) { views.push(p.view); if (cut > 0) shortest = Math.min(shortest, T - cut); cut = T; } still = p.cuts !== n || r.v > 0.3 || p.t < 0.6 ? 0 : still + dt; stillest = Math.max(stillest, still); if (p.part < part - 1e-9) back = true; part = p.part; if (wave < 0 && p.go >= 0) wave = T; }
    p.feed(1); return { p, r, views, stillest, back, part, wave, shortest };
  };
  it('never stands still for long and never goes back', () => {
    for (const load of [0.4, 1.5, 3, 5, 7, 10, 14, 20, 30, 60, 120]) for (const hint of [2, 7, 14, 40]) for (const share of [(k: number) => k, (k: number) => Math.min(k, 0.45), (k: number) => k ** 3, (k: number) => Math.sqrt(k)]) {
      const q = play(load, hint, false, share), what = `load ${load} hint ${hint} ${share}`; expect(q.stillest, what).toBeLessThan(6.8); expect(q.back, what).toBe(false); expect(q.part, what).toBeLessThan(1); expect(q.shortest, what).toBeGreaterThan(1); expect(q.p.part).toBe(1);
    }
  });
  it('has the car in the lane when a loading of the usual length ends', () => {
    for (const load of [7, 9, 14, 25, 40]) { const q = play(load, load, false); expect(['launch', 'trail'], `load ${load}`).toContain(q.p.view); expect(q.r.m, `load ${load}`).toBeGreaterThan(R.bend); }
  });
  it('has the car out of the door before a short loading is over', () => {
    for (const load of [4.8, 5.5, 6.5]) { const q = play(load, 7, false); expect(q.views, `load ${load}`).toEqual(['launch']); expect(q.r.m, `load ${load}`).toBeGreaterThan(R.door + CAR.back); }
  });
  it('has the car out of the door even on a machine that loads in three seconds', () => {
    for (const load of [2.8, 3.3, 4, 5]) { const q = play(load, load, false); expect(q.views, `load ${load}`).toEqual(['launch']); expect(q.r.m, `load ${load}`).toBeGreaterThan(R.door + CAR.back); }
  });
  it('stays with one camera when there is hardly anything to load', () => {
    for (const load of [0.3, 0.8, 1.6, 2.4]) { const q = play(load, 2, true); expect(q.views).toEqual(['launch']); }
  });
  it('waves the car out soon where loading was quicker than thought', () => {
    const p = new Plot({ hint: 40, quick: false, out: R.out }); for (let k = 0; k < 180; k++) { p.feed(0.1); p.step(1 / 60); } expect(p.go).toBeLessThan(0); p.feed(1); for (let k = 0; k < 90; k++) p.step(1 / 60); expect(p.go).toBeGreaterThan(0);
  });
});
