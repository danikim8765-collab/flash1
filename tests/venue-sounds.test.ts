import { expect, it, vi } from 'vitest';
import { VenueSounds } from '../src/audio/venues';
import { CIRCUITS } from '../src/track/circuits';
import { readFileSync } from 'node:fs';

it('ships a distinct compact selection cue per circuit', () => {
  const files = CIRCUITS.map(c => readFileSync('public/venues/' + c.id + '.mp3'));
  expect(new Set(files.map(f => f.toString('base64'))).size).toBe(10);
  expect(files.every(f => f.length < 8000)).toBe(true);
});

it('ignores stale loads, reuses decoded clips, fades on yard and cancels on exit', async () => {
  vi.useFakeTimers();
  try {
    const start = vi.fn(), stop = vi.fn(), linearRampToValueAtTime = vi.fn();
    const ctx = {
      currentTime: 1,
      createBufferSource: () => ({ connect: vi.fn(), start, stop }),
      createGain: () => ({ connect: vi.fn(), gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime } }),
    } as unknown as AudioContext;
    let resolve!: (b: AudioBuffer) => void;
    const slow = new Promise<AudioBuffer>(r => { resolve = r; });
    const load = vi.fn((id: string) => id === 'spa' ? slow : Promise.resolve({} as AudioBuffer));
    const sounds = new VenueSounds(ctx, {} as GainNode, load);
    sounds.play('spa');
    await vi.advanceTimersByTimeAsync(100);
    sounds.play('marea');
    // Start cached previews in the same turn as navigation.
    await vi.advanceTimersByTimeAsync(0);
    expect(start).toHaveBeenCalledOnce();
    resolve({} as AudioBuffer);
    await vi.advanceTimersByTimeAsync(100);
    expect(start).toHaveBeenCalledTimes(1);
    sounds.play('yard');
    expect(linearRampToValueAtTime).toHaveBeenCalledWith(0, 1.008);
    expect(stop).toHaveBeenCalledOnce();
    sounds.play('spa');
    sounds.play('marea');
    await vi.advanceTimersByTimeAsync(0);
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenLastCalledWith(1.008);
    sounds.play('spa');
    sounds.play(null);
    await vi.advanceTimersByTimeAsync(200);
    expect(start).toHaveBeenCalledTimes(2);
    expect(load).toHaveBeenCalledTimes(2);
  } finally { vi.useRealTimers(); }
});

it('warms the set once, retries missing clips and skips previews that missed the input', async () => {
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

it('ends the previous clip before the next starts, even during rapid scrolling', async () => {
  const start = vi.fn(), stop = vi.fn();
  const ctx = {
    currentTime: 1,
    createBufferSource: () => ({ connect: vi.fn(), start, stop }),
    createGain: () => ({ connect: vi.fn(), gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() } }),
  };
  const sounds = new VenueSounds(ctx as unknown as AudioContext, {} as GainNode, async () => ({} as AudioBuffer));
  for (const { id } of CIRCUITS) {
    sounds.play(id);
    await Promise.resolve();
    ctx.currentTime += 0.18;
  }
  expect(start).toHaveBeenCalledTimes(10);
  expect(stop).toHaveBeenCalledTimes(9);
  for (const [i, [end]] of stop.mock.calls.entries()) {
    expect(start.mock.calls[i + 1][0]).toBe(end);
    expect(end - (1 + (i + 1) * 0.18)).toBeLessThan(0.01);
  }
});
