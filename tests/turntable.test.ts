import { describe, expect, it, vi } from 'vitest';
import { HeroParts, HUB, stockFit } from '../src/render/car/hero';
import { wheel } from '../src/render/car/hero/wheel';
import { PerspectiveCamera, Vector3 } from 'three';
import { ShotRig, blankShot, mirrorCam, placeShot, type Shot } from '../src/render/shot';
import { LOOK, MENU, Turntable } from '../src/render/turntable';
import { turnable } from '../src/ui/turn';

const shot = (o: Partial<Shot> = {}): Shot => ({ ...blankShot(), az: .857, el: .055, r: 12.2, fov: 26, ty: .8, ...o }), CLOSE = shot({ el: .1, r: 9.4, ty: .6 });
const TAN = Math.tan(13 * Math.PI / 180), ASPECT = 1180 / 820;
const look = (t: Turntable, s = CLOSE) => t.view(s, TAN, ASPECT), run = (t: Turntable, s: number, hz = 60, q = CLOSE) => { for (let i = 0; i < Math.round(s * hz); i++) { t.step(1 / hz); look(t, q); } };
const eye = (s: Shot) => [s.tx + Math.sin(s.az) * Math.cos(s.el) * s.r, s.ty + Math.sin(s.el) * s.r, s.tz + Math.cos(s.az) * Math.cos(s.el) * s.r];
/** where a place on the car is in the picture, and how deep */
const seen = (s: Shot, p: number[]) => {
  const e = eye(s), d = p.map((v, i) => v - e[i]), sa = Math.sin(s.az), ca = Math.cos(s.az), se = Math.sin(s.el), ce = Math.cos(s.el), dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], z = dot([-sa * ce, -se, -ca * ce]);
  return [dot([ca, 0, -sa]) / (z * TAN * ASPECT), dot([-sa * se, ce, -ca * se]) / (z * TAN), z];
};
const held = (reach = LOOK) => { const t = new Turntable(); t.reach = reach; look(t); t.grab(); return t; };

describe('the car under the hand', () => {
  it('follows the finger, goes all the way round, and the near side moves the way the finger does', () => {
    const t = held(MENU), a = look(t, shot()), near = [0, .6, 0], out = [a.az, 0]; let least = 99;
    for (let i = 0; i < 120; i++) { t.drag(.03, 0); t.step(1 / 60); const s = look(t, shot()); out[1] = s.az; least = Math.min(least, s.r); }
    run(t, .5, 60, shot()); expect(Math.abs(out[1] - out[0])).toBeGreaterThan(2 * Math.PI); expect(least).toBeCloseTo(12.2, 6);
    const u = held(MENU), p = look(u, shot({ az: 0 })); near[2] = 2.9; const x0 = seen(p, near)[0]; u.drag(.05, 0); run(u, .5, 60, shot({ az: 0 })); expect(seen(look(u, shot({ az: 0 })), near)[0]).toBeGreaterThan(x0 + .02);
  });
  it('only goes round while the menu is there, and up and down once it is gone', () => {
    const a = held(MENU); a.drag(0, .4); a.pinch(3, 0, 0); run(a, 1, 60, shot()); expect(look(a, shot())).toMatchObject({ el: .055, r: 12.2, ty: .8 });
    const b = held(); b.drag(0, .3); run(b, 1); expect(look(b).el).toBeGreaterThan(.5); b.drag(0, 9); run(b, 1); expect(look(b).el).toBeLessThan(Math.PI / 2 - .1);
    b.drag(0, -.2); run(b, .5); expect(look(b).el, 'answers at once after pushing against the end').toBeLessThan(1.25);
  });
  it('runs on after a flick and comes to rest where it is; laid down gently it stays', () => {
    const t = held(MENU); for (let i = 0; i < 12; i++) { t.drag(.04, 0); t.step(1 / 60); } const at = t.yaw; t.release(2.4, 0); let v = Infinity, last = at;
    for (let i = 0; i < 60 * 4; i++) { t.step(1 / 60); const w = Math.abs(t.yaw - last); expect(w).toBeLessThanOrEqual(v + 1e-9); v = w; last = t.yaw; }
    expect(Math.abs(t.yaw - at)).toBeGreaterThan(.5); expect(Math.abs(t.yaw - at)).toBeLessThan(5); expect(v).toBe(0); expect(t.moving).toBe(false);
    const g = held(MENU); for (let i = 0; i < 20; i++) { g.drag(.02, 0); g.step(1 / 60); } for (let i = 0; i < 24; i++) g.step(1 / 60); const b = g.yaw; g.release(0, 0); run(g, 2); expect(Math.abs(g.yaw - b)).toBeLessThan(.02);
    const c = held(MENU); for (let i = 0; i < 12; i++) { c.drag(.04, 0); c.step(1 / 60); } c.release(2.4, 0); c.step(1 / 60); c.grab(); const d = c.yaw; run(c, 1); expect(c.yaw, 'a finger stops it').toBe(d);
  });
  it('moves the same on a slow and on a fast screen', () => {
    const end = (hz: number) => { const t = held(MENU); for (let i = 0; i < hz * .4; i++) { t.drag(1.2 / hz, 0); t.step(1 / hz); } t.release(1.2, 0); run(t, 4, hz); return t.yaw; };
    const a = end(120); for (const hz of [30, 60]) expect(Math.abs(end(hz) / a - 1), `${hz} Hz`).toBeLessThan(.06);
  });
  it('without a run it ends under the finger', () => { const t = held(MENU), u = held(MENU); for (const q of [t, u]) for (let i = 0; i < 12; i++) { q.drag(.04, 0); q.step(1 / 60); } t.release(0, 0); run(t, 1); run(u, 1); expect(t.yaw).toBe(u.yaw); });
  it('never enters the car or the floor, from any side and however near', () => {
    // the whole car as points, every 7th of them
    const car: number[] = []; for (const [, d] of new HeroParts().fit(stockFit())) for (let i = 0; i < d.position.length; i += 21) car.push(d.position[i], d.position[i + 1], d.position[i + 2]);
    HUB.forEach((H, k) => { const w = wheel(k ? .19 : .15).position; for (const s of [-1, 1]) for (let i = 0; i < w.length; i += 21) car.push(s * (H[0] + w[i]), H[1] + w[i + 1], H[2] + w[i + 2]); });
    let least = 9, low = 9; for (const [x, y] of [[0, 0], [.9, 0], [-.9, .1], [.5, .8], [-.4, -.9]]) for (const el of [-9, .3, .5, 9]) {
      const t = held(); t.drag(0, el); run(t, .6); t.pinch(40, x, y); run(t, .6);
      for (let i = 0; i < 24; i++) { t.drag(.06 * (1 + i % 3), 0); run(t, .1, 30); const e = eye(look(t)); low = Math.min(low, e[1]); for (let k = 0; k < car.length; k += 3) least = Math.min(least, (car[k] - e[0]) ** 2 + (car[k + 1] - e[1]) ** 2 + (car[k + 2] - e[2]) ** 2); }
    }
    expect(Math.sqrt(least)).toBeGreaterThan(.9); expect(Math.sqrt(least)).toBeLessThan(1.2); expect(low).toBeGreaterThan(.12);
  });
  it('goes to what is under the finger, and back to the whole car', () => {
    const t = held(), from = look(t); // a place on the near side of the front wheel
    const w = [.98, .4, 1.9], p = seen(from, w); t.pinch(3, p[0], p[1]); run(t, 1); const q = seen(look(t), w); expect(q[2]).toBeLessThan(p[2] * .5); expect(Math.hypot(q[0] - p[0], q[1] - p[1])).toBeLessThan(.12);
    t.pinch(.01, .8, -.5); run(t, 1); const s = look(t); for (const k of ['r', 'tx', 'ty', 'tz'] as const) expect(s[k], k).toBeCloseTo(from[k], 3);
  });
  it('hits the car, not the air beside it', () => {
    const t = new Turntable(); look(t, shot({ x: .06, y: .34 })); expect(t.hits(.06, .34)).toBe(true); expect(t.hits(.06, -.6)).toBe(false); expect(t.hits(-.95, .9)).toBe(false); expect(t.hits(.95, .3)).toBe(false);
  });
  it('hands its picture over without a jump when a page calls the camera', () => {
    const rig = new ShotRig(), t = new Turntable(); rig.cut(CLOSE); t.reach = LOOK; look(t, rig.now); t.grab(); t.drag(1.1, .3); t.pinch(5, .4, .1); run(t, 1); const a = { ...look(t, rig.now) };
    rig.adopt(a); t.rest(); const b = look(t, rig.now); for (const k of Object.keys(a) as (keyof Shot)[]) expect(b[k], k).toBeCloseTo(a[k], 6);
    // and while it still ran: the picture goes on turning at that speed
    rig.adopt(a, 2); rig.goal.az = a.az + .6; rig.step(1 / 60); expect((rig.now.az - a.az) * 60).toBeGreaterThan(1.6); rig.adopt(a);
    // out of the closest place to the home picture: outward all the way, never through the car
    rig.to({ ...shot(), az: a.az }); let r = b.r; for (let i = 0; i < 120; i++) { rig.step(1 / 60); expect(rig.now.r).toBeGreaterThan(r - 1e-6 - (r > 12 ? .05 : 0)); r = rig.now.r; } expect(rig.now.az).toBeCloseTo(a.az, 5);
  });
});

it('the floor shows the car all over the picture, also when that has been moved up', () => {
  // the home picture: the car stands in the upper half. Every place on the floor has to find itself in the mirrored picture, upside down; past its edge the colours would run down the floor
  const cam = new PerspectiveCamera(26, ASPECT, .3, 80), low = new PerspectiveCamera(); placeShot(cam, shot({ az: 0, x: .06, y: .34 }), 0, 0, 0, 0); cam.updateMatrixWorld(); mirrorCam(cam, low); let n = 0;
  for (let x = -3; x <= 3; x += .5) for (let z = -4; z <= 8; z += .25) { const a = new Vector3(x, 0, z).project(cam), b = new Vector3(x, 0, z).applyMatrix4(low.matrixWorldInverse).applyMatrix4(low.projectionMatrix); if (Math.abs(a.x) > 1 || Math.abs(a.y) > 1) continue; n++; expect(b.x).toBeCloseTo(a.x, 5); expect(b.y).toBeCloseTo(-a.y, 5); } expect(n).toBeGreaterThan(100);
});

/** a page without a browser */
function pageOf(o: { zoom: boolean }) {
  const said: string[] = [], log = (n: string) => (...a: unknown[]) => { said.push([n, ...a.map((v) => (typeof v === 'number' ? +v.toFixed(3) : v))].join(' ')); };
  const hand = { hits: (x: number) => Math.abs(x) < .5, grab: log('grab'), drag: log('drag'), pinch: log('pinch'), slide: log('slide'), release: log('release') }, clock = { t: 0 };
  const el = Object.assign(new EventTarget(), { classList: { toggle() {} }, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 2000, height: 1000 }) }) as unknown as HTMLElement;
  const t = turnable(el, hand, { zoom: o.zoom, glide: () => true, tap: log('tap'), used: log('used') });
  const send = (type: string, x = 1000, y = 500, q: Record<string, unknown> = {}) => { const e = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y, ...q }); Object.defineProperty(e, 'timeStamp', { value: clock.t += 20 }); if (q.on) Object.defineProperty(e, 'target', { value: q.on }); el.dispatchEvent(e); return e; };
  return { said, send, t, take: () => said.splice(0), clock };
}
describe('what a hand on the page means', () => {
  it('a drag turns, and is no press', () => {
    const p = pageOf({ zoom: false }); p.send('pointerdown', 1000, 500); expect(p.take()).toEqual(['grab']); p.send('pointermove', 1003, 500); expect(p.take()).toEqual([]);
    p.send('pointermove', 1040, 500); p.send('pointermove', 1140, 520); expect(p.take()).toEqual(['used', 'drag 0.1 0.02']); p.send('pointerup', 1140, 520); p.send('click', 1140, 520); expect(p.take()).toEqual(['release 2.5 0.5']);
    // one that waits before it lets go has no speed left
    p.send('pointerdown'); p.send('pointermove', 1050); p.send('pointermove', 1150); p.take(); p.clock.t += 200; p.send('pointerup', 1150); expect(p.take()).toEqual(['release 0 0']);
  });
  it('a short press on the car is a press, beside it or held long it is none', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000), p = pageOf({ zoom: false });
    p.send('pointerdown'); p.send('pointerup'); expect(p.take()).toEqual(['grab', 'release 0 0']); p.send('click'); expect(p.take()).toEqual(['tap true']); p.send('click'); expect(p.take()).toEqual([]);
    p.send('pointerdown', 1900, 500); p.send('pointerup', 1900, 500); p.send('click'); expect(p.take()).toContain('tap false');
    p.send('pointerdown'); now.mockReturnValue(2000); p.send('pointerup'); p.send('click'); expect(p.take()).toEqual(['grab', 'release 0 0']); now.mockRestore();
  });
  it('leaves tiles and buttons alone', () => { const p = pageOf({ zoom: true }); p.send('pointerdown', 1000, 900, { on: { closest: () => ({}) } }); p.send('pointermove', 1200, 900); p.send('pointerup', 1200, 900); expect(p.take()).toEqual([]); });
  it('two fingers go nearer and along; lifting one of them does not make the car jump', () => {
    const p = pageOf({ zoom: true }); p.send('pointerdown', 900, 500); p.send('pointerdown', 1100, 500, { pointerId: 2 }); expect(p.take()).toEqual(['grab', 'used']); p.send('pointermove', 1300, 500, { pointerId: 2 });
    expect(p.take()).toEqual(['pinch 2 0.1 0', 'slide 0.1 0']); p.send('pointerup', 1300, 500, { pointerId: 2 }); p.send('pointermove', 910, 500); expect(p.take()).toEqual(['drag 0.01 0']); p.send('pointerup', 910, 500); p.send('click'); expect(p.take()).toEqual(['release 0 0']);
    const m = pageOf({ zoom: false }); m.send('pointerdown', 900, 500); m.send('pointerdown', 1100, 500, { pointerId: 2 }); m.take(); m.send('pointermove', 1300, 500, { pointerId: 2 }); expect(m.take(), 'with the menu there one finger turns').toEqual([]);
  });
  it('the wheel goes nearer without scrolling the page, and only where one may', () => {
    const p = pageOf({ zoom: true }), e = p.send('wheel', 1000, 500, { deltaY: -100, deltaMode: 0 }); expect(e.defaultPrevented).toBe(true); const [, q] = p.take(); expect(+q.split(' ')[1]).toBeGreaterThan(1.05);
    p.send('wheel', 1000, 500, { deltaY: 100, deltaMode: 0 }); expect(+p.take()[1].split(' ')[1]).toBeLessThan(.95);
    const m = pageOf({ zoom: false }); m.send('wheel', 1000, 500, { deltaY: -100, deltaMode: 0 }); expect(m.take()).toEqual([]);
  });
  it('the wheel in the middle of a drag goes nearer and the drag goes on', () => {
    const p = pageOf({ zoom: true }), mouse = { pointerType: 'mouse' }; p.send('pointerdown', 1000, 500, mouse); p.send('pointermove', 1040, 500, mouse); p.take(); p.send('wheel', 1040, 500, { deltaY: -100, deltaMode: 0 }); expect(p.take().some((s) => s.startsWith('release'))).toBe(false);
    p.send('pointermove', 1140, 500, mouse); expect(p.take()).toEqual(['drag 0.1 0']); p.send('pointerup', 1140, 500, mouse); p.send('click'); expect(p.take()).toEqual(['release 1.667 0']);
  });
  it('lets go when the page is left or the system takes the finger', () => {
    const p = pageOf({ zoom: true }); p.send('pointerdown'); p.take(); p.t.drop(); expect(p.take()).toEqual(['release 0 0']); p.send('pointermove', 1300, 500); p.send('pointerup', 1300, 500); expect(p.take()).toEqual([]);
    p.send('pointerdown'); p.send('pointercancel'); p.send('click'); expect(p.take()).toEqual(['grab', 'release 0 0']);
  });
});
