import { expect, it } from 'vitest';
import { Color, Frustum, Group, Vector3 } from 'three';
import { TEAMS } from '../src/data/teams';
import { PitCrew } from '../src/render/car/crew';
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
