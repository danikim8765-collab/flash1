import { expect, it } from 'vitest';
import { Color, Frustum, Group, Vector3 } from 'three';
import { TEAMS } from '../src/data/teams';
import { PitCrew } from '../src/render/car/crew';
import { B, TW } from '../src/render/car/person';
import { makeCarState } from '../src/sim/vehicle';

const colours: Parameters<PitCrew['prepare']>[3] = { S: [1,0,0], M: [1,1,0], H: [1,1,1], I: [0,1,0], W: [0,0,1] };
const camera = new Vector3(0, 1, 4);
const frustum = new Frustum();
frustum.planes.forEach(p => p.constant = 100);

it('uses the same three team colours in training and in one instanced pit crew', () => {
  const crew = new PitCrew(new Group(), 'low');
  for (const team of TEAMS) {
    crew.lineup(9, team.primary, team.accent, team.secondary);
    const check = () => {
      expect(crew.stats.calls).toBe(1);
      expect(crew.mesh.count).toBe(14);
      for (const [channel, paint] of [['iA',team.primary],['iB',team.secondary],['iC',team.accent]]) {
        const a = crew.mesh.geometry.getAttribute(channel);
        const rgb = new Color(paint);
        for (let i = 0; i < 14; i++) {
          expect(a.getX(i)).toBeCloseTo(rgb.r);
          expect(a.getY(i)).toBeCloseTo(rgb.g);
          expect(a.getZ(i)).toBeCloseTo(rgb.b);
        }
      }
    };
    check();
    const car = makeCarState(0, team.drivers[0], team, -1, 'S');
    Object.assign(car.pit, { phase: 'box', total: 1.7, next: 'M' });
    crew.reset();
    for (const fraction of [0,.13,.30,.37,.55,.7,.99]) {
      car.pit.t = fraction*car.pit.total;
      crew.update(1/60,[car]);
      let wheels = 0;
      crew.prepare(camera, frustum, { push(m, offset) {
        expect(m.subarray(offset,offset+16).every(Number.isFinite)).toBe(true);
        wheels++;
      } }, colours);
      expect(wheels).toBe(4);
      const out = new Vector3();
      expect(crew.wheelOffset(car,0,out)).toBe(fraction >= .30 && fraction <= .55);
      if (fraction === .13) check();
      if (fraction === .99) expect(crew.lift(car)).toBe(0);
    }
  }
  crew.dispose();
});

it('clears the car on arrival and release and puts the jacks under both ends during service', () => {
  const team = TEAMS[0], car = makeCarState(0, team.drivers[0], team, -1, 'S');
  const crew = new PitCrew(new Group(), 'low');
  const geo = crew.mesh.geometry, pos = geo.getAttribute('position'), part = geo.getAttribute('aPart');
  // Read the same three affine rows per bone as the instanced vertex shader.
  const bones = crew['data'];
  const offset = (row: number, bone: number) => 4 * (row * TW + bone * 3);
  Object.assign(car.pit, { phase: 'box', total: 2.3, next: 'M' });
  for (const p of [0, .32, 1]) {
    car.pit.t = p * car.pit.total;
    crew.update(1/60, [car]);
    crew.prepare(camera, frustum, { push() {} }, colours);
    if (p === .32) {
      const front = offset(12,B.jack), rear = offset(13,B.jack);
      expect(bones[front+3]).toBeCloseTo(0);
      expect(bones[rear+3]).toBeCloseTo(0);
      expect(bones[front+11]).toBeCloseTo(2.92);
      expect(bones[rear+11]).toBeCloseTo(-2.32);
      expect(crew.lift(car)).toBeGreaterThan(0);
      continue;
    }
    let clearance = Infinity;
    for (let row = 0; row < crew.mesh.count; row++) {
      for (let i = 0; i < pos.count; i++) {
        const j = offset(row, Math.round(part.getX(i)*255));
        if (!bones[j] && !bones[j+1] && !bones[j+2]) continue; // hidden tools
        const x = bones[j]*pos.getX(i) + bones[j+1]*pos.getY(i) + bones[j+2]*pos.getZ(i) + bones[j+3];
        clearance = Math.min(clearance, Math.abs(x));
      }
    }
    expect(clearance).toBeGreaterThan(1.1);
    expect(crew.lift(car)).toBe(0);
  }
  crew.dispose();
});

it('surrounds the car from the first visit and expands at each crew milestone in one draw', () => {
  const crew = new PitCrew(new Group(), 'low'), t = TEAMS[0];
  for (const [level, count] of [[0,8],[2,8],[3,10],[6,12],[9,14]]) {
    const feet = crew.lineup(level, t.primary, t.accent, t.secondary);
    expect(feet).toHaveLength(count);
    expect(crew.stats.calls).toBe(1);
    expect(new Set(feet.filter(([x]) => x !== 0).map(([x,z]) => Math.sign(x) + '/' + Math.sign(z))).size).toBe(4);
  }
  crew.dispose();
});
