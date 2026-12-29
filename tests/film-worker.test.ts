import { afterEach, expect, it, vi } from 'vitest';

// Run the actual worker loop on a 60 Hz clock. The menu is fast, then the race
// starts taking GPU time. A fence signals only after the specified number of refreshes.
const stage = vi.hoisted(() => ({ lite: false, economy: false, out: false, size: vi.fn(), draw: vi.fn(), step: vi.fn(), tier: 'high',
  ready: true, compiled: () => true, trial: vi.fn(), loadCar() {}, place() {}, paint() {}, furnish() {}, start() {} }));
vi.mock('../src/film/film', () => ({ FilmStage: class { constructor() { return stage; } } }));

afterEach(() => {
  vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); vi.clearAllMocks();
});

async function playback(duration: (width: number) => number, stamp = 0) {
  vi.useFakeTimers(); stage.economy = stage.out = false; stage.step.mockReset();
  let elapsed = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
  stage.trial.mockImplementation(() => { if (stage.trial.mock.calls.length === 2) elapsed += stamp; });
  let frame!: (now: number) => void, tick = 0, pending = 0;
  const draws: number[] = [], news = vi.fn();
  const scope = { fonts: { add() {} }, postMessage: news, requestAnimationFrame: (f: typeof frame) => { frame = f; }, onmessage: (_: { data: object }) => {} };
  vi.stubGlobal('self', scope);
  vi.stubGlobal('FontFace', class { async load() {} });
  const gl = {
    TIMEOUT_EXPIRED: 1, flush() {}, deleteSync() { pending--; },
    fenceSync() { expect(pending++).toBe(0); return tick ? tick + duration(canvas.width) : 0; },
    clientWaitSync: (end: number) => tick < end ? 1 : 0,
  };
  const canvas = { width: 0, height: 0, getContext: () => gl, addEventListener() {} };
  await import('../src/film/worker');
  const send = (data: object) => scope.onmessage({ data });
  send({ t: 'open', canvas, w: 2048, h: 1536, tier: 'high' });
  send({ t: 'want', circuit: 'spa', cars: [] });
  await vi.advanceTimersByTimeAsync(50);
  expect(news).toHaveBeenCalledWith({ t: 'ready' });
  expect(stage.lite).toBe(stamp >= 14);
  send({ t: 'play', hint: 8, rain: 0, shot: null, quick: false });
  stage.draw.mockImplementation(() => { draws.push(tick); });
  return { canvas, draws, send, news, run(n: number) { for (let i = 0; i < n; i++) frame(++tick * 1000 / 60); } };
}

it('sheds passes and pixels under sustained contention and resumes smooth playback', async () => {
  const { run, canvas, draws } = await playback(w => !stage.lite ? 3 : w > 850 ? 2 : 1);
  run(360);
  expect(stage.economy).toBe(true);
  expect(stage.lite).toBe(true);
  expect([canvas.width, canvas.height]).toEqual([800, 600]);
  expect(stage.size).toHaveBeenCalledWith(1120, 840, true);
  expect(draws.filter(t => t > 60)).toHaveLength(300);
  expect(stage.size.mock.calls.length).toBeLessThan(10);
});

it('keeps full quality through an isolated stall', async () => {
  let first = true;
  const { run, canvas, draws } = await playback(() => { if (first) { first = false; return 5; } return 1; });
  run(120);
  expect([stage.lite, canvas.width, draws.length]).toEqual([false, 1600, 116]);
});

it('never queues another frame behind a stuck fence', async () => {
  let delay = 36;
  const { run, draws } = await playback(() => delay);
  run(35);
  expect(draws).toEqual([1]);
  delay = 1; run(120);
  expect(draws.filter(t => t > 95)).toHaveLength(60);
});

it('gives time back to the race only at the floor and promptly recovers', async () => {
  let delay = 4;
  const { run, canvas, draws } = await playback(() => delay);
  run(120);
  expect([canvas.width, canvas.height]).toEqual([600, 450]);
  const slow = draws.filter(t => t > 60);
  expect(slow.length).toBeGreaterThanOrEqual(6);
  expect(slow.length).toBeLessThan(10);
  delay = 1; run(120);
  expect(draws.filter(t => t > 135)).toHaveLength(105);
});

it('finishes after the last skid frame clears its fence, not at 100% loading', async () => {
  const { run, news, send } = await playback(() => 2);
  const out = () => news.mock.calls.filter(([message]) => message.t === 'out');
  send({ t: 'x', x: 1 });
  run(10);
  expect(out()).toHaveLength(0);
  const shot = { az: 3.14 };
  stage.step.mockImplementation((_dt, tick) => { stage.out = true; tick.shot = shot; });
  run(2);
  expect(out()).toHaveLength(0);
  run(1);
  expect(out()).toEqual([[{ t: 'out', shot }]]);
  run(30);
  expect(out()).toHaveLength(1);
});

it('starts at the floor when even the tiny menu trial is slow, then ignores cooldown once ready', async () => {
  let delay = 90;
  const { run, draws, send, canvas } = await playback(() => delay, 100);
  expect([stage.economy, canvas.width]).toEqual([true, 600]);
  run(92);
  expect(draws).toEqual([1]);
  delay = 1; send({ t: 'x', x: 1 }); run(3);
  expect(draws).toEqual([1, 93, 94, 95]);
});
