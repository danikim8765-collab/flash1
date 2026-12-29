import { clamp, clamp01 } from '../core/math';
import { CALL, CATCH, LAMPS, ROW, SHUTTER, engine, pushes, spinning, type Cues } from '../film/plot';
import type { SampleBank } from './bank';
import type { Mixer } from './mixer';
import { stats } from './nodes';

/** how far ahead the sound knows what comes. The page is busy building the race and may not speak up for a while */
const AHEAD = 1.6, STEP = 0.08;
const USE = [0, 1, 2, 3];

/**
 * The loading film: the whine of the starter, the bark when it catches, a clack for every row of lamps, idle, a blip now and then, the
 * shutter, revs, squealing tyres, and away. Goes by the same figures as the picture (film/plot.ts, Cues and engine), written into the audio thread more than a second ahead. If nobody speaks for longer, it fades.
 */
export class GarageSound {
  private out: GainNode; private tone: BiquadFilterNode; private on: GainNode; private off: GainNode; private loops: { rate: AudioParam; gain: AudioParam; rpm: number }[] = []; private srcs: AudioBufferSourceNode[] = [];
  private whine: { rate: AudioParam; gain: AudioParam } | null = null; private squeal: { rate: AudioParam; gain: AudioParam } | null = null; private spray: { rate: AudioParam; gain: AudioParam } | null = null; private shutter: { rate: AudioParam; gain: AudioParam } | null = null; private fx: GainNode; private clack: AudioBuffer | null; private done = new Set<string>(); private nodes: AudioNode[] = []; private told = -1; private phase = 0; private dead = false;
  constructor(private ctx: BaseAudioContext, private bank: SampleBank, mix: Mixer) {
    const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; this.nodes.push(g); return g; };
    this.out = gain(0); this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 3000; this.nodes.push(this.tone); this.on = gain(0); this.off = gain(0); const split = ctx.createChannelSplitter(2); this.nodes.push(split); split.connect(this.on, 0); split.connect(this.off, 1); this.on.connect(this.tone); this.off.connect(this.tone); this.tone.connect(this.out).connect(mix.hall);
    const t = ctx.currentTime + 0.02, play = (name: string, to: AudioNode) => { const b = bank.get(name); if (!b) return null; const s = ctx.createBufferSource(), g = gain(0); s.buffer = b; s.loop = true; s.connect(g).connect(to); s.start(t); stats.sources++; this.srcs.push(s); return { rate: s.playbackRate, gain: g.gain }; };
    for (const i of USE) { const l = play(`eng${i}`, split); if (l) this.loops.push({ ...l, rpm: bank.rpm(`eng${i}`) }); }
    this.whine = play('mgu', this.tone); this.fx = gain(1); this.fx.connect(mix.hallFx); this.clack = bank.get('clunk'); this.squeal = play('squeal', this.fx); this.spray = play('spray', this.fx); this.shutter = play('rattle', this.fx);
  }
  get ready() { return this.loops.length === USE.length; }
  /** one knock at one moment that is still ahead, however often it is announced */
  private knock(key: string, wait: number, gain: number, rate: number) {
    if (!this.clack || wait < -0.05 || wait > AHEAD || this.done.has(key)) return; this.done.add(key); const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.clack; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g).connect(this.fx); s.start(this.ctx.currentTime + Math.max(0, wait)); s.onended = () => g.disconnect();
  }
  tell({ fire, call, door, go, kmh, wet }: Cues) {
    if (this.dead) return; const t0 = this.ctx.currentTime, phase = (fire >= 0 ? 1 : 0) + (call >= 0 ? 1 : 0) + (door >= 0 ? 1 : 0) + (go >= 0 ? 1 : 0);
    // the lamps, and the shutter: a jolt when it starts, a knock when it is up
    if (fire >= 0) for (let i = 0; i < 3; i++) this.knock('lamp' + i, LAMPS + i * ROW - fire, 0.5, 1.5 - i * 0.12); if (door >= 0) { this.knock('up', -door, 0.55, 0.8); this.knock('stop', SHUTTER - door, 0.7, 0.62); } if (phase === this.phase && this.told >= 0 && t0 - this.told < 0.24) return; this.phase = phase; this.told = t0; if (!phase) return;
    const all = [this.out.gain, this.fx.gain, this.tone.frequency, this.on.gain, this.off.gain, ...[this.whine, this.squeal, this.spray, this.shutter].flatMap((l) => (l ? [l.rate, l.gain] : [])), ...this.loops.flatMap((l) => [l.rate, l.gain])]; all.forEach((p) => p.cancelScheduledValues(t0));
    let was = 0; for (let d = 0; d <= AHEAD; d += STEP) {
      // once the car is called out, it is known when the clutch is let go
      const t = t0 + d + 0.01, f = fire + d, c = call < 0 ? -1 : call + d, g = go >= 0 ? go + d : c >= CALL ? c - CALL : -1, w = door < 0 ? -1 : door + d, v = g < 0 ? 0 : Math.min(g < 2.6 ? 31 : 82, kmh + d * 29), e = engine(f, g, kmh > 84 ? kmh + d * 25 : v, c), rpm = clamp(3300 + e.rpm * 9200, 3000, 11800), load = clamp01((e.rpm - was) * 5 + (g >= 0 ? 0.45 : c >= 0 ? 0.3 : 0.08)); was = e.rpm; const to = (p: AudioParam, x: number, tau = 0.045) => p.setTargetAtTime(x, t, tau);
      let i0 = 0; while (i0 < this.loops.length - 2 && rpm > this.loops[i0 + 1].rpm) i0++; const a = this.loops[i0], b = this.loops[i0 + 1], x = a && b ? clamp01(Math.log(rpm / a.rpm) / Math.log(b.rpm / a.rpm)) : 0;
      this.loops.forEach((l, i) => { to(l.rate, rpm / l.rpm, 0.03); to(l.gain, i === i0 ? Math.pow(1 - x, 0.62) : i === i0 + 1 ? Math.pow(x, 0.62) : 0); });
      to(this.on.gain, e.on * Math.pow(load, 0.8)); to(this.off.gain, e.on * Math.pow(1 - load, 0.7) * 1.15); to(this.tone.frequency, 2400 + 7000 * e.rpm + (g > 3 ? 1500 : 0)); to(this.out.gain, 0.85, 0.02); to(this.fx.gain, 1, 0.02);
      if (this.whine) { to(this.whine.rate, 0.34 + 0.52 * clamp01(f / CATCH), 0.05); to(this.whine.gain, e.crank * 0.55, 0.03); }
      // the way from the garage into the lane is as good as the same everywhere: by the clock, the tyres let go at the start and again in the turn
      const slip = g < 0 || !pushes(g + 0.08) ? 0 : (spinning({ lane: 1e9 }, 0, g) / 15) * (1 - clamp01((g - 2.5) / 0.7)), water = wet * clamp01((g - 1.1) / 0.4);
      if (this.squeal) { to(this.squeal.rate, 0.92 + 0.26 * slip + 0.05 * Math.sin(g * 9), 0.04); to(this.squeal.gain, 0.8 * slip * (1 - 0.85 * water), 0.04); }
      if (this.spray) to(this.spray.gain, 1.6 * slip * water, 0.06);
      if (this.shutter) { to(this.shutter.rate, 0.62 + 0.25 * clamp01(w), 0.05); to(this.shutter.gain, w > 0 && w < SHUTTER ? 0.42 : 0, 0.03); }
    }
    // nobody hears tyres squeal for ever because the page is busy
    for (const l of [this.squeal, this.spray, this.shutter]) l?.gain.setTargetAtTime(0, t0 + AHEAD + 0.1, 0.3);
    for (const p of [this.out.gain, this.fx.gain]) p.setTargetAtTime(0, t0 + AHEAD + 2.5, 0.5);
  }
  /** the race's own sound takes over */
  stop(fade = 0.16) {
    if (this.dead) return; this.dead = true; const t = this.ctx.currentTime; for (const p of [this.out.gain, this.fx.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, fade); }
    for (const s of this.srcs) { s.stop(t + fade * 6); s.onended = () => { stats.sources--; if (!--this.live) this.nodes.forEach((n) => n.disconnect()); }; } this.live = this.srcs.length; if (!this.live) this.nodes.forEach((n) => n.disconnect());
  }
  private live = 0;
}
