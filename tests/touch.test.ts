import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyControls } from '../src/core/types';
import { requestTilt, rollDegrees, Tilt } from '../src/input/tilt';
import { pedalAt, ThumbWheel, TouchInput, touchDevice, wheelAt } from '../src/input/touch';

describe('two thumbs', () => {
  it('leaves room to rest in the middle and reaches both locks before the edge', () => {
    expect(Math.abs(wheelAt(.52))).toBe(0);
    expect(wheelAt(.1)).toBeGreaterThan(wheelAt(.3));
    expect(wheelAt(.3)).toBeGreaterThan(0);
    expect(wheelAt(.3)).toBeCloseTo(-wheelAt(.7));
    expect(wheelAt(.04)).toBe(1);
    expect(wheelAt(1.2)).toBe(-1);
    expect(pedalAt(-.1)).toBe(0);
    expect(pedalAt(.41)).toBeCloseTo(.5);
    expect(pedalAt(.9)).toBe(1);
  });

  it('ramps steering, samples holds together, consumes one shift and clears everything on interruption', () => {
    const touch = new TouchInput(), controls = emptyControls();
    Object.assign(touch, { wheel: 0, throttle: .4, brake: .3, boost: true, drs: true, look: true, shift: -1 });
    touch.read(controls, 1 / 60, 85);
    expect(controls).toEqual({ steer: 5 / 60, throttle: .4, brake: .3, boost: true, drs: true, shift: -1 });
    touch.read(controls, 1 / 60, 85);
    expect(controls.shift).toBe(0);
    expect(controls.boost).toBe(true);
    touch.clear();
    touch.read(controls, 1 / 60, 85);
    expect(controls).toEqual(emptyControls());
    expect(touch.look).toBe(false);
  });
});

describe('tablet detection', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    ['Linux', 5, true, false, true],
    ['MacIntel', 5, true, true, true],
    ['MacIntel', 0, false, true, false],
    ['Win32', 10, false, true, false],
  ] as const)('%s with %i contact points', (platform, maxTouchPoints, coarse, fine, expected) => {
    vi.stubGlobal('navigator', { platform, maxTouchPoints });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') ? coarse : fine }));
    expect(touchDevice()).toBe(expected);
  });
});

describe('thumb wheel', () => {
  it('starts at neutral wherever grabbed and turns through the angle seam', () => {
    const rim = new ThumbWheel();
    expect(rim.move(-1, .1)).toBe(0);
    expect(rim.move(-1, -.1)).toBeCloseTo(.199, 2);
    rim.reset();
    expect(rim.move(0, -1)).toBe(0);
    expect(rim.move(-1, 0)).toBeCloseTo(-Math.PI / 2);
    expect(rim.move(0, 1)).toBeCloseTo(-Math.PI / 2);
    expect(rim.move(-1, 1)).toBeCloseTo(-Math.PI / 4);
    expect(rim.move(0, 0)).toBeCloseTo(-Math.PI / 4);
    expect(rim.move(-1, 0)).toBeCloseTo(-Math.PI / 4);
  });
});

describe('tilt steering', () => {
  it.each([[0, 15, 0], [15, 0, 90], [0, -15, 180], [-15, 0, 270]])(
    'maps beta %d and gamma %d at screen angle %d to the same right turn', (beta, gamma, angle) => {
      expect(rollDegrees(beta, gamma, angle)).toBeCloseTo(15);
      expect(wheelAt(.5 + rollDegrees(beta, gamma, angle) / 60)).toBeLessThan(0);
    });
  it('recalibrates on demand, after rotation or stale samples and rejects invalid readings', () => {
    const tilt = new Tilt();
    tilt.sample(0, NaN, 0, 1);
    expect(tilt.read(2)).toBeUndefined();
    tilt.sample(0, 6, 0, 3);
    expect(tilt.read(4)).toBe(.5);
    tilt.sample(0, -24, 0, 5);
    expect(tilt.read(6)).toBeCloseTo(0);
    tilt.sample(10, 0, 90, 7);
    expect(tilt.read(8)).toBe(.5);
    tilt.sample(50, 0, 90, 9);
    expect(tilt.read(10)).toBe(1);
    expect(tilt.read(1100)).toBeUndefined();
    tilt.sample(25, 0, 90, 1200);
    expect(tilt.read(1201)).toBe(.5);
    tilt.reset();
    expect(tilt.read(1202)).toBeUndefined();
  });
  afterEach(() => vi.unstubAllGlobals());
  it('handles an iOS permission denial or an insecure page without blocking touch', async () => {
    const ask = vi.fn().mockResolvedValueOnce('denied').mockRejectedValueOnce(new Error()).mockResolvedValueOnce('granted');
    const w = { isSecureContext: false, DeviceOrientationEvent: { requestPermission: ask } };
    vi.stubGlobal('window', w);
    expect(await requestTilt()).toBe(false);
    expect(ask).not.toHaveBeenCalled();
    w.isSecureContext = true;
    expect(await requestTilt()).toBe(false);
    expect(await requestTilt()).toBe(false);
    expect(await requestTilt()).toBe(true);
  });
});
