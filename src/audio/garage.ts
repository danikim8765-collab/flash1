import { clamp, clamp01 } from '../core/math';
import { CATCH, engine } from '../film/plot';
import type { SampleBank } from './bank';
import type { Mixer } from './mixer';
import { ENGINE_RPM } from './synth/engineLoops';
import { stats } from './nodes';

/** how far ahead the sound knows what comes. The page is busy building the race and may not speak up for a while */
const AHEAD = 1.6, STEP = 0.08;
const USE = [0, 1, 2, 3];

/**
 * The engine in the loading film: the whine of the starter, the bark when it catches, idle, a blip now and then, and away. Goes by the same
 * figures as the picture (film/plot.ts, engine), written into the audio thread more than a second ahead. If nobody speaks for longer, it fades.
 */
export class GarageSound {
  private out: GainNode; private tone: BiquadFilterNode; private on: GainNode; private off: GainNode; private loops: { rate: AudioParam; gain: AudioParam; rpm: number }[] = []; private srcs: AudioBufferSourceNode[] = [];
  private whine: { rate: AudioParam; gain: AudioParam } | null = null; private nodes: AudioNode[] = []; private told = -1; private phase = 0; private dead = false;
  constructor(private ctx: BaseAudioContext, bank: SampleBank, mix: Mixer) {
    const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; this.nodes.push(g); return g; };
    this.out = gain(0); this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 3000; this.nodes.push(this.tone); this.on = gain(0); this.off = gain(0); const split = ctx.createChannelSplitter(2); this.nodes.push(split); split.connect(this.on, 0); split.connect(this.off, 1); this.on.connect(this.tone); this.off.connect(this.tone); this.tone.connect(this.out).connect(mix.hall);
    const t = ctx.currentTime + 0.02, play = (name: string, to: AudioNode) => { const b = bank.get(name); if (!b) return null; const s = ctx.createBufferSource(), g = gain(0); s.buffer = b; s.loop = true; s.connect(g).connect(to); s.start(t); stats.sources++; this.srcs.push(s); return { rate: s.playbackRate, gain: g.gain }; };
    for (const i of USE) { const l = play(`eng${i}`, split); if (l) this.loops.push({ ...l, rpm: bank.rpm(`eng${i}`) }); }
    this.whine = play('mgu', this.tone);
  }
  get ready() { return this.loops.length === USE.length; }
  /** seconds since the starter began to turn and since the car was waved out (negative: not yet), km/h */
  tell(fire: number, go: number, kmh: number) {
    if (this.dead) return; const t0 = this.ctx.currentTime, phase = (fire >= 0 ? 1 : 0) + (go >= 0 ? 1 : 0); if (phase === this.phase && this.told >= 0 && t0 - this.told < 0.24) return; this.phase = phase; this.told = t0; if (!phase) return;
    const all = [this.out.gain, this.tone.frequency, this.on.gain, this.off.gain, ...this.loops.flatMap((l) => [l.rate, l.gain]), ...(this.whine ? [this.whine.rate, this.whine.gain] : [])]; all.forEach((p) => p.cancelScheduledValues(t0));
    let was = 0; for (let d = 0; d <= AHEAD; d += STEP) {
      const t = t0 + d + 0.01, f = fire + d, g = go < 0 ? -1 : go + d, v = go < 0 ? 0 : kmh + Math.max(0, d) * (kmh < 20 ? 3 : 22) * (kmh > 78 && kmh < 84 ? 0 : 1), e = engine(f, g, Math.min(v, 210)), rpm = clamp(3300 + e.rpm * 9200, 3000, 11800), load = clamp01((e.rpm - was) * 5 + (g >= 0 ? 0.35 : 0.08)); was = d ? e.rpm : e.rpm; const to = (p: AudioParam, x: number, tau = 0.045) => p.setTargetAtTime(x, t, tau);
      let i0 = 0; while (i0 < this.loops.length - 2 && rpm > this.loops[i0 + 1].rpm) i0++; const a = this.loops[i0], b = this.loops[i0 + 1], x = a && b ? clamp01(Math.log(rpm / a.rpm) / Math.log(b.rpm / a.rpm)) : 0;
      this.loops.forEach((l, i) => { to(l.rate, rpm / l.rpm, 0.03); to(l.gain, i === i0 ? Math.pow(1 - x, 0.62) : i === i0 + 1 ? Math.pow(x, 0.62) : 0); });
      to(this.on.gain, e.on * Math.pow(load, 0.8)); to(this.off.gain, e.on * Math.pow(1 - load, 0.7) * 1.15); to(this.tone.frequency, 2400 + 7000 * e.rpm + (g > 3 ? 1500 : 0)); to(this.out.gain, 0.85, 0.02);
      if (this.whine) { to(this.whine.rate, 0.34 + 0.52 * clamp01(f / CATCH), 0.05); to(this.whine.gain, e.crank * 0.55, 0.03); }
    }
    this.out.gain.setTargetAtTime(0, t0 + AHEAD + 2.5, 0.5);
  }
  /** the race's own sound takes over */
  stop(fade = 0.16) {
    if (this.dead) return; this.dead = true; const t = this.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, fade);
    for (const s of this.srcs) { s.stop(t + fade * 6); s.onended = () => { stats.sources--; if (!--this.live) this.nodes.forEach((n) => n.disconnect()); }; } this.live = this.srcs.length; if (!this.live) this.nodes.forEach((n) => n.disconnect());
  }
  private live = 0;
}
