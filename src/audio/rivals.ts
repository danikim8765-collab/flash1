import type { CarState } from '../core/types';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math';
import { CAR } from '../sim/spec';
import type { SampleBank } from './bank';
import { airCut, falloff, type Ears } from './listener';
import type { Mixer } from './mixer';
import { LOOKAHEAD, LoopLayer, Param, stats, type Shots } from './nodes';

/** loudness of a rival 6 m away compared with the player's own engine */
const RIVAL_GAIN = { chase: 1.1, far: 1.05, tcam: 0.9, cockpit: 0.85, nose: 1, tv: 1.35 } as const;

/** One rival: a load loop and an overrun loop → air → pan. Six nodes, only while audible. */
class RivalVoice {
  car = -1;
  /** fading out before it can be given to another car */
  leaving = false; private leaveAt = 0;
  private a: AudioBufferSourceNode | null = null; private b: AudioBufferSourceNode | null = null;
  private ra: Param | null = null; private rb: Param | null = null; private ga: Param; private gb: Param; private lp: Param; private pan: Param;
  private gA: GainNode; private gB: GainNode; private filt: BiquadFilterNode; readonly out: StereoPannerNode;
  private load = 0; private rpm: number = CAR.idle; private gear = 1; private onRpm: number; private offRpm: number;

  constructor(private ctx: BaseAudioContext, private bank: SampleBank, dest: AudioNode) {
    this.gA = ctx.createGain(); this.gB = ctx.createGain(); this.filt = ctx.createBiquadFilter(); this.out = ctx.createStereoPanner();
    this.filt.type = 'lowpass'; this.filt.Q.value = 0.5;
    this.gA.connect(this.filt); this.gB.connect(this.filt); this.filt.connect(this.out).connect(dest);
    this.ga = new Param(this.gA.gain, 0); this.gb = new Param(this.gB.gain, 0); this.lp = new Param(this.filt.frequency, 4000, 0.02); this.pan = new Param(this.out.pan, 0);
    bank.get('eng4'); bank.get('eng2');
    this.onRpm = bank.rpm('eng4'); this.offRpm = bank.rpm('eng2');
  }
  take(c: CarState, t: number) {
    this.car = c.id; this.leaving = false; this.load = c.throttle; this.rpm = c.rpm; this.gear = c.gear;
    if (this.a) return;
    const mk = (name: string, g: GainNode) => { const b = this.bank.get(name); if (!b) return null; const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(g); s.start(t, Math.random() * b.duration); stats.sources++; return s; };
    this.a = mk('rivalOn', this.gA); this.b = mk('rivalOff', this.gB);
    this.ra = this.a && new Param(this.a.playbackRate, 1, 0.001); this.rb = this.b && new Param(this.b.playbackRate, 1, 0.001);
  }
  leave(t: number) { if (this.leaving) return; this.leaving = true; this.leaveAt = t; this.ga.to(0, t, 0.03); this.gb.to(0, t, 0.03); }
  /** true once silent and free */
  tryFree(t: number, keepRunning: boolean): boolean {
    if (!this.leaving || t - this.leaveAt < 0.16) return false;
    if (!keepRunning) this.stop();
    this.leaving = false; this.car = -1; return true;
  }
  update(c: CarState, dt: number, t: number, gain: number, cut: number, pan: number, doppler: number, shots: Shots) {
    const want = c.throttle < 0.02 ? 0 : 0.2 + 0.8 * c.throttle;
    this.load = damp(this.load, want, 18, dt);
    this.rpm = Math.abs(c.rpm - this.rpm) > 5000 ? c.rpm : damp(this.rpm, c.rpm, 60, dt);
    const own = 1 + (((c.id * 7919) % 17) / 17 - 0.5) * 0.034; // no two power units run on the same note
    const idle = 1 - smoothstep(4300, 6200, this.rpm), wob = 1 + idle * 0.02 * Math.sin(t * (8 + (c.id % 5)) + c.id);
    const f = this.rpm * own * wob * doppler, revs = clamp01((this.rpm - CAR.idle) / (CAR.redline - CAR.idle));
    this.ra?.to(clamp(f / this.onRpm, 0.25, 2.4), t, 0.016); this.rb?.to(clamp(f / this.offRpm, 0.3, 3), t, 0.016);
    const shifting = c.shiftDir > 0 && c.shiftT < 0.05 ? 0.35 : 1, g = gain * (0.72 + 0.28 * revs);
    this.ga.to(g * Math.pow(this.load, 0.8) * shifting, t, 0.02); this.gb.to(g * Math.pow(1 - this.load, 0.7) * 1.25, t, 0.03);
    this.lp.to(cut * lerp(0.6, 1, this.load), t, 0.04); this.pan.to(pan, t, 0.03);
    if (c.gear !== this.gear) {
      const up = c.gear > this.gear; this.gear = c.gear;
      if (gain > 0.16 && Math.random() < 0.75) shots.play(up ? `crack${(Math.random() * 3) | 0}` : `pop${(Math.random() * 4) | 0}`, this.out, { gain: gain * (up ? 0.26 : 0.22), rate: (0.9 + Math.random() * 0.2) * doppler, at: t + 0.015 });
    }
  }
  private stop() { for (const s of [this.a, this.b]) if (s) { s.stop(); s.disconnect(); stats.sources--; } this.a = this.b = null; this.ra = this.rb = null; }
  dispose() { this.stop(); for (const n of [this.gA, this.gB, this.filt, this.out]) n.disconnect(); }
}

/** Gives the few voices to the cars that matter most and lets one bed speak for all the others. */
export class Rivals {
  private voices: RivalVoice[] = [];
  private loud: Float32Array; private cut: Float32Array; private pan: Float32Array; private dop: Float32Array; private voiced: Uint8Array;
  private pack: LoopLayer; private slide: LoopLayer;

  constructor(private ctx: BaseAudioContext, private bank: SampleBank, private mix: Mixer, private shots: Shots, private cars: CarState[], count: number) {
    for (let i = 0; i < Math.min(count, cars.length); i++) this.voices.push(new RivalVoice(ctx, bank, mix.engine));
    const n = cars.length; this.loud = new Float32Array(n); this.cut = new Float32Array(n); this.pan = new Float32Array(n); this.dop = new Float32Array(n); this.voiced = new Uint8Array(n);
    this.pack = new LoopLayer(ctx, bank, 'pack', mix.engine); this.slide = new LoopLayer(ctx, bank, 'squeal', mix.sfx);
  }

  update(dt: number, ears: readonly Ears[], pans: readonly number[], count: number, own: readonly (CarVoiceOwner | null)[], dry: number) {
    const t = this.ctx.currentTime + LOOKAHEAD, cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; this.loud[i] = 0; this.voiced[i] = 0;
      let mine = c.retired && c.speed < 1;
      for (let k = 0; k < count; k++) if (own[k]?.car === c) mine = true;
      if (mine) { this.voiced[i] = 1; continue; }
      for (let k = 0; k < count; k++) {
        const e = ears[k], h = e.hear(c);
        const g = falloff(h.dist) * RIVAL_GAIN[e.mode] * (0.86 + 0.14 * h.tail) * (count > 1 ? 0.75 : 1);
        if (g <= this.loud[i]) continue;
        // behind the car you hear the exhaust, ahead of it the intake and turbo
        this.loud[i] = g; this.cut[i] = airCut(h.dist) * (h.tail > 0 ? 1 : 0.72) * (e.mode === 'cockpit' ? 0.5 : 1); this.dop[i] = h.doppler;
        this.pan[i] = clamp(pans[k] + h.pan * (count > 1 ? 0.4 : 0.9), -1, 1);
      }
    }
    // who keeps, who loses a voice
    const V = this.voices;
    for (const v of V) {
      if (v.car >= 0 && !v.leaving) { if (this.loud[v.car] < 0.012 || this.voiced[v.car]) v.leave(t); else this.voiced[v.car] = 2; }
      v.tryFree(t, false);
    }
    for (let guard = 0; guard < V.length; guard++) {
      let best = -1; for (let i = 0; i < cars.length; i++) if (!this.voiced[i] && this.loud[i] > 0.02 && (best < 0 || this.loud[i] > this.loud[best])) best = i;
      if (best < 0) break;
      let free: RivalVoice | null = null, weak: RivalVoice | null = null;
      for (const v of V) { if (v.car < 0) { free = v; break; } if (!v.leaving && (!weak || this.loud[v.car] < this.loud[weak.car])) weak = v; }
      if (free) { free.take(cars[best], t); this.voiced[best] = 2; continue; }
      // swap only for a clearly louder car, otherwise voices would flutter in a pack
      if (weak && this.loud[best] > this.loud[weak.car] * 1.3) { this.voiced[weak.car] = 0; weak.leave(t); }
      break;
    }
    let rest = 0, rpm = 0, rw = 0, sl = 0, slG = 0, slD = 1;
    for (const v of V) if (v.car >= 0 && !v.leaving) { const i = v.car; v.update(cars[i], dt, t, this.loud[i], this.cut[i], this.pan[i], this.dop[i], this.shots); }
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i], g = this.loud[i];
      if (!g) continue;
      const s = Math.max(c.slip[0], c.slip[1], c.slip[2], c.slip[3]) * g; if (s > sl && c.speed > 6) { sl = s; slG = g * smoothstep(0.08, 0.7, s / g); slD = this.dop[i]; }
      if (this.voiced[i] === 2) continue;
      const e = g * g * (0.15 + 0.85 * c.throttle); rest += e; rpm += c.rpm * this.dop[i] * e; rw += e;
    }
    this.pack.set(Math.min(0.75, Math.sqrt(rest) * 1.1), rw > 0 ? clamp(rpm / rw / 10500, 0.4, 1.5) : 1, t, 0.08);
    this.slide.set(slG * 0.55 * dry, 1.04 * slD, t, 0.05);
  }
  get activeNodes() { let n = 0; for (const v of this.voices) if (v.car >= 0) n += 6; return n + (this.pack.running ? 2 : 0) + (this.slide.running ? 2 : 0); }
  silence(t: number) { for (const v of this.voices) { if (v.car >= 0) v.leave(t); v.tryFree(t, false); } this.pack.set(0, 1, t, 0.1); this.slide.set(0, 1, t, 0.05); }
  dispose() { for (const v of this.voices) v.dispose(); this.pack.dispose(); this.slide.dispose(); }
}
export interface CarVoiceOwner { car: CarState | null }
