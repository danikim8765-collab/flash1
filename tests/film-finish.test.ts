import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../src/film/tyre', () => ({ tyrePicture: () => ({ data: new Uint8Array() }) }));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

async function playing() {
  vi.useFakeTimers();
  const events = new EventTarget(), el = { replaceChildren() {}, getAnimations: () => [], remove() {}, transferControlToOffscreen: () => ({}) };
  let report!: (msg: object) => void;
  class Worker {
    constructor() { report = data => this.onmessage({ data }); }
    onmessage = (_event: object) => {};
    postMessage() {}
    terminate() {}
  }
  const globals = { window: events, location: { search: '' }, document: { createElement: () => el, addEventListener() {} },
    Worker, OffscreenCanvas: class {}, HTMLCanvasElement: class { transferControlToOffscreen() {} },
    innerWidth: 1024, innerHeight: 768, devicePixelRatio: 2, matchMedia: () => ({ matches: false }) };
  for (const [k, v] of Object.entries(globals)) vi.stubGlobal(k, v);
  const { Film } = await import('../src/film');
  const film = new Film(() => 'high'), hint = vi.fn();
  film.want('spa', []); film.play(0, null, false, 7);
  const press = (type: string, repeat = false) => events.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { repeat, code: 'KeyW' }));
  return { film, hint, press, report };
}

it.each(['pointerdown', 'keydown'])('consumes only a fresh %s while waiting for the exit', async type => {
  const { film, hint, press } = await playing();
  expect(press(type)).toBe(true);
  expect(hint).not.toHaveBeenCalled();
  const wait = film.finish(hint);
  press('keydown', true);
  expect(hint.mock.calls).toEqual([[true]]);
  expect(press(type)).toBe(false);
  await wait;
  expect(hint.mock.calls).toEqual([[true], [false]]);
  expect(press(type)).toBe(true);
});

it('waits for the exit and keeps the actual handover shot', async () => {
  const { film, hint, report } = await playing();
  const wait = film.finish(hint);
  report({ t: 'out', shot: { az: 3 } });
  await wait;
  expect(film.shot?.az).toBe(3);
  await film.finish(hint);
  expect(hint.mock.calls).toEqual([[true], [false]]);
});

it.each(['drop', 'stall'])('releases a ready race on worker %s', async cause => {
  const { film, hint } = await playing();
  const wait = film.finish(hint);
  if (cause === 'drop') film.drop(); else await vi.advanceTimersByTimeAsync(4100);
  await wait;
  expect(hint.mock.calls).toEqual([[true], [false]]);
});

it('holding the skip key cannot open the throttle until a fresh press', async () => {
  const { film, hint, press } = await playing();
  const { Input } = await import('../src/input/input');
  // Even a press already observed by the input handler must be cleared.
  const input = new Input();
  const wait = film.finish(hint);
  press('keydown');
  await wait;
  input.leaveFilm(); input.driving = true;
  press('keydown', true);
  expect(input.poll(1 / 60, [0, 0])[0].throttle).toBe(0);
  press('keyup'); press('keydown');
  expect(input.poll(1 / 60, [0, 0])[0].throttle).toBe(1);
});

it('does not mistake a long race rehearsal for a lost visible film', async () => {
  const { film, hint, report } = await playing();
  film.el.hidden = false;
  const wait = film.finish(hint);
  await vi.advanceTimersByTimeAsync(12000);
  expect(hint.mock.calls).toEqual([[true]]);
  report({ t: 'out', shot: { az: 3 } });
  await wait;
  expect(hint.mock.calls).toEqual([[true], [false]]);
});
