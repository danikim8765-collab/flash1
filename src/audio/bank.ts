import type { Sample } from './synth/dsp';

/**
 * Synthesises all samples once, in a worker so that nothing hitches; if workers are not available the same jobs run
 * on the main thread in slices. Buffers are created with a fixed sample rate, so this can start long before an
 * AudioContext exists (that needs a user gesture).
 */
export class SampleBank {
  private raw = new Map<string, Sample>();
  private bufs = new Map<string, AudioBuffer>();
  private worker: Worker | null = null;
  private finish!: () => void;
  private done = false;
  private started = false;
  /** resolves when every sample exists */
  readonly ready: Promise<void> = new Promise((r) => (this.finish = r));
  /** CPU milliseconds spent synthesising, for diagnostics */
  cpuMs = 0;

  start(useWorker = true) {
    if (this.started) return;
    this.started = true;
    if (!useWorker || typeof Worker === 'undefined') { void this.slices(); return; }
    try {
      const w = (this.worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' }));
      // a worker that never answers (blocked by an extension, odd host) must not leave the game silent
      const dog = setTimeout(() => { if (!this.raw.size && !this.bufs.size) this.fallback(); }, 6000);
      w.onmessage = (e: MessageEvent<{ sample?: Sample; done?: number }>) => {
        if (this.worker !== w) return;
        if (e.data.sample) this.add(e.data.sample);
        if (e.data.done !== undefined) { this.cpuMs = e.data.done; clearTimeout(dog); w.terminate(); this.worker = null; this.finishUp(); }
      };
      w.onerror = (e) => { e.preventDefault?.(); clearTimeout(dog); if (this.worker === w) this.fallback(); };
    } catch { this.fallback(); }
  }
  private fallback() { this.worker?.terminate(); this.worker = null; if (!this.done) void this.slices(); }
  private async slices() {
    try {
      const { makeJobs } = await import('./synth/jobs');
      for (const job of makeJobs()) {
        const t = performance.now(), r = job();
        for (const s of Array.isArray(r) ? r : [r]) if (!this.has(s.name)) this.add(s);
        this.cpuMs += performance.now() - t;
        await new Promise((res) => setTimeout(res, 0));
      }
    } catch (err) { console.warn('audio synthesis failed', err); }
    this.finishUp();
  }
  private add(s: Sample) { this.raw.set(s.name, s); }
  private finishUp() { if (!this.done) { this.done = true; this.finish(); } }
  /** true when nothing more will arrive */
  get complete() { return this.done; }
  has(name: string) { return this.raw.has(name) || this.bufs.has(name); }

  /** playable buffer, or null while it is still being made */
  get(name: string): AudioBuffer | null {
    const have = this.bufs.get(name);
    if (have) return have;
    const s = this.raw.get(name);
    if (!s) return null;
    const b = toBuffer(s.data, s.rate);
    this.bufs.set(name, b);
    if (s.rpm) this.rpms.set(name, s.rpm);
    // rival cars need single-channel versions of two engine loops
    if (name === 'eng4') this.bufs.set('rivalOn', toBuffer([s.data[0]], s.rate));
    if (name === 'eng2') this.bufs.set('rivalOff', toBuffer([s.data[1]], s.rate));
    this.raw.delete(name);
    return b;
  }
  private rpms = new Map<string, number>();
  /** crank speed an engine loop was recorded at (after get) */
  rpm(name: string): number { return this.rpms.get(name) ?? 10000; }
}

function toBuffer(ch: Float32Array[], rate: number): AudioBuffer {
  const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: rate });
  ch.forEach((c, i) => b.getChannelData(i).set(c));
  return b;
}
