import type { SampleBank } from './bank';

/** scheduling margin: every parameter of a voice is told "from this moment", so parallel loops stay sample-locked */
export const LOOKAHEAD = 0.008;

/** An AudioParam that remembers its goal and ignores changes nobody could hear. */
export class Param {
  private goal: number;
  constructor(readonly p: AudioParam, value: number, private eps = 0.002) { this.goal = value; p.value = value; }
  /** glide to v with time constant tau (s), starting at time t */
  to(v: number, t: number, tau: number) {
    const d = Math.abs(v - this.goal);
    if (d === 0 || (d < this.eps * Math.max(Math.abs(v), 0.05) && v !== 0)) return;
    this.goal = v;
    this.p.setTargetAtTime(v, t, tau);
  }
  /** jump (used while silent) */
  set(v: number, t: number) { this.goal = v; this.p.cancelScheduledValues(t); this.p.setValueAtTime(v, t); }
  get target() { return this.goal; }
}

/** running sources, for diagnostics */
export const stats = { sources: 0, shots: 0 };

/** Looping layer that only exists in the audio thread while it is audible. */
export class LoopLayer {
  readonly gain: GainNode;
  private g: Param;
  private src: AudioBufferSourceNode | null = null;
  private rate: Param | null = null;
  private quietAt = -1;
  constructor(private ctx: BaseAudioContext, private bank: SampleBank, private name: string, dest: AudioNode | AudioParam, private always = false) {
    this.gain = ctx.createGain();
    this.g = new Param(this.gain.gain, 0);
    if (dest instanceof AudioNode) this.gain.connect(dest); else this.gain.connect(dest);
  }
  set(level: number, rate: number, t: number, tau = 0.04) {
    if (level < 0.0006) {
      level = 0;
      if (!this.src) return;
      if (this.quietAt < 0) this.quietAt = t;
      else if (!this.always && t - this.quietAt > 0.4 + tau * 6) { this.stop(); return; }
    } else {
      this.quietAt = -1;
      if (!this.src) this.start(rate, t);
    }
    this.g.to(level, t, tau);
    this.rate?.to(rate, t, tau);
  }
  private start(rate: number, t: number) {
    const b = this.bank.get(this.name);
    if (!b) return;
    const s = (this.src = this.ctx.createBufferSource());
    s.buffer = b; s.loop = true; s.connect(this.gain);
    this.rate = new Param(s.playbackRate, rate, 0.0015);
    s.start(t, Math.random() * b.duration);
    stats.sources++;
  }
  get running() { return !!this.src; }
  stop() {
    if (!this.src) return;
    this.src.stop(); this.src.disconnect(); this.src = null; this.rate = null; this.quietAt = -1;
    stats.sources--;
  }
  dispose() { this.stop(); this.gain.disconnect(); }
}

export interface ShotOpts { gain?: number; rate?: number; pan?: number; at?: number; /** 0 = may be dropped when busy */ keep?: boolean }
/** Fire-and-forget samples with a voice limit. */
export class Shots {
  private live = 0;
  constructor(private ctx: BaseAudioContext, private bank: SampleBank, private max = 18) {}
  play(name: string, dest: AudioNode, o: ShotOpts = {}) {
    const gain = o.gain ?? 1;
    if (gain < 0.004 || (!o.keep && this.live >= this.max)) return;
    const b = this.bank.get(name);
    if (!b) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = o.rate ?? 1; g.gain.value = gain; s.connect(g);
    let last: AudioNode = g;
    if (o.pan) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(p); last = p; }
    last.connect(dest);
    this.live++; stats.shots++;
    s.onended = () => { this.live--; stats.shots--; s.disconnect(); g.disconnect(); last.disconnect(); };
    s.start(Math.max(c.currentTime, o.at ?? 0));
  }
}
