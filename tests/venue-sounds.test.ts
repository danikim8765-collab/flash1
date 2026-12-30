import { expect, it, vi } from 'vitest';
import { VenueSounds } from '../src/audio/venues';
import { CIRCUITS } from '../src/track/circuits';
import { readFileSync } from 'node:fs';

it('ships a distinct small sample per circuit', () => {
  const files = CIRCUITS.map(c => readFileSync('public/venues/' + c.id + '.mp3'));
  expect(new Set(files.map(f => f.toString('base64'))).size).toBe(10);
  expect(files.every(f => f.length < 13000)).toBe(true);
});

it('ignores stale loads, reuses decoded clips, fades on yard and cancels on exit', async () => {
  vi.useFakeTimers();
  try {
    const start = vi.fn(), stop = vi.fn(), setTargetAtTime = vi.fn();
    const ctx = {
      currentTime: 1,
      createBufferSource: () => ({ connect: vi.fn(), start, stop }),
      createGain: () => ({ connect: vi.fn(), gain: { setTargetAtTime } }),
    } as unknown as AudioContext;
    let resolve!: (b: AudioBuffer) => void;
    const slow = new Promise<AudioBuffer>(r => { resolve = r; });
    const load = vi.fn((id: string) => id === 'spa' ? slow : Promise.resolve({} as AudioBuffer));
    const sounds = new VenueSounds(ctx, {} as GainNode, load);
    sounds.play('spa');
    await vi.advanceTimersByTimeAsync(100);
    sounds.play('marea');
    // The location and the 90 ms UI click must start in the same turn.
    await vi.advanceTimersByTimeAsync(0);
    expect(start).toHaveBeenCalledOnce();
    resolve({} as AudioBuffer);
    await vi.advanceTimersByTimeAsync(100);
    expect(start).toHaveBeenCalledTimes(1);
    sounds.play('yard');
    expect(setTargetAtTime).toHaveBeenCalledWith(0, 1, expect.any(Number));
    expect(stop).toHaveBeenCalledOnce();
    sounds.play('spa');
    sounds.play('marea');
    await vi.advanceTimersByTimeAsync(0);
    expect(start).toHaveBeenCalledTimes(2);
    sounds.play('spa');
    sounds.play(null);
    await vi.advanceTimersByTimeAsync(200);
    expect(start).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it('warms the set once, retries missing clips and skips hits that missed the click', async () => {
  const start = vi.fn(), ctx = {
    currentTime: 1,
    createBufferSource: () => ({ connect: vi.fn(), start }),
    createGain: () => ({ connect: vi.fn(), gain: {} }),
  };
  const load = vi.fn(async (_id: string) => ({} as AudioBuffer)).mockRejectedValueOnce(new Error('offline'));
  const sounds = new VenueSounds(ctx as unknown as AudioContext, {} as GainNode, load);
  await sounds.preload();
  expect(load.mock.calls.map(([id]) => id)).toEqual(CIRCUITS.map(c => c.id));
  sounds.play(CIRCUITS[0].id);
  ctx.currentTime += 0.1;
  await Promise.resolve();
  expect(start).not.toHaveBeenCalled();
  sounds.play(CIRCUITS[0].id);
  await Promise.resolve();
  expect(start).toHaveBeenCalledOnce();
  expect(load).toHaveBeenCalledTimes(CIRCUITS.length + 1);
});
