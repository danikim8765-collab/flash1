import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { STEER_AXIS } from '../src/render/car/body';
import { handsFor } from '../src/render/car/steer';
import type { Input } from '../src/input/input';
import { trackOf } from '../tools/ai-recorder';
import { CIRCUITS } from '../src/track/circuits';
import { DUEL_KEYS } from '../src/ui/menus';
import { keysOf } from '../src/ui/coach';
import { drsLog } from '../tools/drs';

describe('the steering wheel in the car', () => {
  it('turns the way the car turns, seen from the seat', () => {
    // the driver looks along +z, their left hand is at +x: turning left takes that hand down
    for (const look of [0.2, -0.2]) { const hand = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(...STEER_AXIS), handsFor(look, 20)); expect(Math.sign(-hand.y)).toBe(Math.sign(look)); }
  });
});

/** the page as far as Input needs it */
let input: Input; const page = new EventTarget();
const key = (type: 'keydown' | 'keyup', code: string, more: Record<string, unknown> = {}) => page.dispatchEvent(Object.assign(new Event(type), { code, key: '', repeat: false, shiftKey: false, metaKey: false, ...more }));
beforeAll(async () => {
  const g = globalThis as Record<string, unknown>; g.window = Object.assign(page, { innerWidth: 1280 });
  g.document = Object.assign(new EventTarget(), { pointerLockElement: null, documentElement: { classList: { toggle() {} } }, body: {} });
  const { Input } = await import('../src/input/input'); input = new Input(); input.duel = true; input.driving = true;
});
const poll = () => { for (let i = 0; i < 30; i++) input.poll(1 / 60, [40, 40]); return input.poll(1 / 60, [40, 40]).map((c) => ({ gas: c.throttle, steer: Math.sign(c.steer), boost: c.boost })); };
const CODE: Record<string, string> = { '/': 'Slash', Shift: 'ShiftLeft', '↑': 'ArrowUp', '←': 'ArrowLeft', W: 'KeyW', A: 'KeyA' };

describe('two players on one keyboard', () => {
  it('both keep gas, steering and battery while the other one does the same', () => {
    for (const k of ['KeyW', 'KeyA', 'ArrowUp', 'ArrowLeft']) key('keydown', k);
    expect(poll()).toEqual([{ gas: 1, steer: 1, boost: false }, { gas: 1, steer: 1, boost: false }]);
    for (const s of [0, 1]) { const b = CODE[keysOf(true, s).boost[0]]; key('keydown', b, { shiftKey: !s }); expect(poll().map((q) => q.boost)).toEqual([true, s === 1]); }
    // player one lets go of Shift: whatever the system says about Shift now, player two is not touched
    key('keyup', 'ShiftLeft', { shiftKey: false }); expect(poll().map((q) => q.boost)).toEqual([false, true]);
    key('keyup', 'Slash'); expect(poll()[1].boost).toBe(false);
    for (const k of ['KeyW', 'KeyA', 'ArrowUp', 'ArrowLeft']) key('keyup', k);
  });
  it('the battery works while a Korean input method is on, and without a key code', () => {
    key('keydown', 'Slash', { key: 'Process', keyCode: 229 }); expect(poll()[1].boost).toBe(true); key('keyup', 'Slash', { key: '/' });
    key('keydown', '', { key: '/' }); expect(poll()[1].boost).toBe(true); key('keyup', '', { key: '/' }); expect(poll()[1].boost).toBe(false);
  });
  it('the keys shown before the race are the keys that work', () => {
    for (const s of [0, 1]) expect(DUEL_KEYS[s][1].find(([, t]) => t === '배터리')![0]).toBe(keysOf(true, s).boost[0]);
    expect(keysOf(true, 1).boost.some((k) => /shift/i.test(k))).toBe(false);
  });
});

describe('DRS', () => {
  it.each(CIRCUITS.map((c) => c.id))('%s: opens once a zone and shuts by itself where it ends', (id) => {
    const zones = trackOf(id).drs.length;
    for (const [skill, preset] of [['first', 0], ['good', 1]] as const) {
      const r = drsLog(id, skill, preset, 2);
      expect(r.laps).toBe(2);
      expect(r.times).toBeGreaterThan(0);
      expect(r.times).toBeLessThanOrEqual(zones * 2);
      expect(r.flaps).toBe(0);
      expect(r.late).toBeLessThan(2);
    }
  }, 30_000);
});

it('moves a job to another key, swaps when that one is taken, and finds its way back', async () => {
  const { moveKey, resetKeys } = await import('../src/input/bindings');
  expect(moveKey('p2', 'ArrowUp', 'KeyU')).toBe(true); expect(keysOf(true, 1).thr).toEqual(['U']);
  key('keydown', 'KeyU'); expect(poll()[1].gas).toBe(1); key('keyup', 'KeyU');
  // the other player's key: the two change places
  expect(moveKey('p2', 'KeyU', 'KeyW')).toBe(true); expect(keysOf(true, 1).thr).toEqual(['W']); expect(keysOf(true, 0).thr).toEqual(['U']);
  key('keydown', 'KeyU'); expect(poll().map((q) => q.gas)).toEqual([1, 0]); key('keyup', 'KeyU');
  // both keys of one job, a key that may not be used, and one without a job
  expect(moveKey('solo', 'KeyW', 'ArrowUp')).toBe(true); expect(keysOf(false, 0).thr).toEqual(['↑']); expect(moveKey('solo', 'ArrowUp', 'Escape')).toBe(false); expect(moveKey('solo', 'KeyT', 'KeyY')).toBe(false);
  resetKeys('p2'); resetKeys('solo'); expect(keysOf(true, 1).thr).toEqual(['↑']); expect(keysOf(true, 0).thr).toEqual(['W']); expect(keysOf(false, 0).thr).toEqual(['W']);
});

it('hands a duel from fingers to a connected pad without an extra frame of touch input', () => {
  input.onPads = connected => input.useTouch(!connected);
  try {
    input.useTouch(true);
    Object.assign(input.fingers[0], { wheel: .2, throttle: .42, shift: 1 });
    Object.assign(input.fingers[1], { wheel: .8, brake: .7, boost: true, look: true });
    const read = () => input.poll(.1, [30, 30]);
    const [a, b] = read();
    expect(a.steer).toBeGreaterThan(0);
    expect(a.throttle).toBe(.42);
    expect(a.shift).toBe(1);
    expect(b.steer).toBeLessThan(0);
    expect(b.brake).toBe(.7);
    expect(input.look).toEqual([false, true]);
    expect(input.boost).toEqual([false, true]);
    expect(read()[0].shift).toBe(0);
    const pad = { index: 0, connected: true, axes: [-.8, 0], buttons: Array(16).fill({ pressed: false, value: 0 }) };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
    const [first, second] = read();
    expect(first.throttle).toBe(0);
    expect(second.brake).toBe(0);
    expect(second.steer).toBeGreaterThan(0);
    expect(input.look).toEqual([false, false]);
    pad.connected = false;
    expect(read().map(c => c.steer)).toEqual([0, 0]);
    expect(input.boost).toEqual([false, false]);
  } finally {
    vi.unstubAllGlobals();
    input.onPads = undefined;
    input.useTouch(false);
  }
});
