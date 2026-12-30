import { expect, it, vi } from 'vitest';
import { CanvasTexture, Group, InstancedMesh, Mesh } from 'three';
import { keys, levelsOf } from '../src/data/potential';
import { TEAMS } from '../src/data/teams';
import type { ShowroomCar } from '../src/render/car/showroom';
import { ShotRig } from '../src/render/shot';
import { Training } from '../src/render/workshop/training';

// Only canvas painting needs a browser. Exercise the actual meshes and camera transitions.
vi.mock('../src/render/workshop/displays', async importOriginal => ({
  ...await importOriginal<typeof import('../src/render/workshop/displays')>(),
  displays: () => new CanvasTexture(),
}));
vi.mock('../src/render/car/assets', async importOriginal => ({
  ...await importOriginal<typeof import('../src/render/car/assets')>(),
  wheelTextures: () => ({}),
}));

it('lights and equips the zero-level room, reusing unchanged bays through upgrades', () => {
  const room = new Training({ spare: () => new Group() } as unknown as ShowroomCar, 'low', TEAMS[0]);
  const rig = new ShotRig(), levels = levelsOf();
  const bay = (key: string) => room.group.getObjectByName('training-' + key)!;
  const crew = room.group.getObjectByName('pit-crew') as InstancedMesh;
  const rack = bay('wear').children.find(m => m instanceof InstancedMesh) as InstancedMesh;
  room.look({ levels, focus: null, upgrade: false }, rig);
  expect(room.update(.016, rig)).toBeGreaterThanOrEqual(1);
  expect(crew.visible).toBe(true);
  expect(crew.count).toBe(8);
  expect(rack.count).toBeGreaterThanOrEqual(6);
  for (const k of keys) expect(bay(k).children.some(m => m instanceof Mesh && m.visible)).toBe(true);
  const tools = bay('mistake').children.at(-1);
  for (const wear of [1,2,3,6,9]) {
    const before = bay('wear').children.at(-1);
    room.look({ levels: { ...levels, wear }, focus: 'wear', upgrade: true }, rig);
    room.update(.25, rig);
    expect(crew.visible).toBe(false);
    expect(bay('wear').children.at(-1)).not.toBe(before);
    expect(bay('mistake').children.at(-1)).toBe(tools);
    expect(rack.count).toBe(wear < 3 ? 6 : 8);
  }
  room.look({ levels, focus: null, upgrade: false }, rig);
  room.update(.016, rig);
  expect(crew.visible).toBe(true);
  room.dispose();
});
