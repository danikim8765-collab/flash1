import { Rng, clamp, lerp } from '../core/math';
import type { SampleBank } from './bank';
import { ROOT, hz } from './synth/instruments';
import { BPM } from './synth/jobs';

/** seconds per sixteenth / per bar */
const S16 = 60 / BPM / 4, BAR = S16 * 16;
/** how far ahead notes are handed to the audio thread; long enough to survive a slow frame or a throttled timer */
const AHEAD = 0.45;

interface Chord { bass: number; pad: number[]; arp: number[] }
// notes in semitones from D4. Two bars each.
const DM: Chord = { bass: -24, pad: [-12, -5, 0, 3], arp: [0, 3, 7, 12, 14] };
const BB: Chord = { bass: -28, pad: [-16, -9, 0, 7], arp: [-4, 0, 3, 7, 12] };
const F: Chord = { bass: -21, pad: [-9, -5, 3, 5], arp: [3, 5, 7, 10, 15] };
const C: Chord = { bass: -26, pad: [-14, -7, 2, 5], arp: [-2, 2, 5, 10, 14] };
const GM: Chord = { bass: -31, pad: [-19, -7, 0, 3], arp: [-7, 0, 3, 5, 10] };
const A4: Chord = { bass: -29, pad: [-17, -10, -5, 0], arp: [-5, 0, 2, 7, 12] };
const A3: Chord = { bass: -29, pad: [-17, -10, -5, -1], arp: [-5, -1, 2, 7, 11] };
const DD: Chord = { bass: -24, pad: [-12, -5, 0, 4], arp: [0, 4, 7, 12, 16] };
/** 16-bar harmonic cycle of the menu theme: i VI III VII | iv i VI V */
const CYCLE: Chord[] = [DM, BB, F, C, GM, DM, BB, A4];
/** results: the same material turned towards the light */
const RESULT: Chord[] = [BB, C, DM, F, BB, C, DD, DD];

/** What plays in each 8-bar section; the menu walks through them and then loops from `LOOP`. */
interface Section { pad: number; padCut: number; bass: number; bassCut: number; arp: number; arpCut: number; drums: 0 | 1 | 2; hats: number; bell: number; riser?: boolean; boom?: boolean }
const SONG: Section[] = [
  { pad: 1.25, padCut: 1500, bass: 0.35, bassCut: 300, arp: 0.42, arpCut: 1500, drums: 0, hats: 0, bell: 0.85, boom: true, riser: true },
  { pad: 1.0, padCut: 2300, bass: 0.62, bassCut: 600, arp: 0.8, arpCut: 2600, drums: 1, hats: 0.6, bell: 0 },
  { pad: 0.95, padCut: 3000, bass: 0.8, bassCut: 1000, arp: 0.9, arpCut: 4200, drums: 2, hats: 0.9, bell: 0, boom: true },
  { pad: 1.05, padCut: 4200, bass: 0.85, bassCut: 1500, arp: 1, arpCut: 6000, drums: 2, hats: 1, bell: 0.9, boom: true },
  { pad: 1.35, padCut: 2200, bass: 0.3, bassCut: 320, arp: 0.5, arpCut: 2400, drums: 0, hats: 0, bell: 1, boom: true, riser: true },
  { pad: 1.05, padCut: 4800, bass: 0.9, bassCut: 1800, arp: 1, arpCut: 7000, drums: 2, hats: 1, bell: 0.55, boom: true },
  { pad: 1.0, padCut: 2000, bass: 0.6, bassCut: 600, arp: 0.75, arpCut: 2200, drums: 1, hats: 0.6, bell: 0 },
];
const LOOP = 1;
/** melody over the 16-bar cycle: [bar, sixteenth, note, loudness] */
const TUNE: [number, number, number, number][] = [
  [0, 0, 19, 1], [0, 12, 15, 0.7], [1, 4, 14, 0.8], [2, 0, 12, 1], [2, 12, 14, 0.6], [3, 4, 15, 0.8], [4, 0, 19, 1], [4, 12, 22, 0.8], [5, 4, 19, 0.7], [6, 0, 17, 1], [6, 12, 14, 0.7], [7, 4, 10, 0.7],
  [8, 0, 15, 1], [8, 12, 17, 0.7], [9, 4, 22, 0.8], [10, 0, 19, 1], [10, 12, 15, 0.7], [11, 4, 12, 0.7], [12, 0, 14, 0.9], [12, 12, 15, 0.7], [13, 4, 19, 0.8], [14, 0, 14, 1], [15, 0, 12, 0.6],
];
const ARP = [0, 2, 4, 1, 3, 2, 4, 1, 0, 3, 2, 4, 1, 3, 4, 2];
const ACCENT = [1, 0.45, 0.6, 0.9, 0.45, 0.6, 0.95, 0.5, 0.75, 0.9, 0.45, 0.6, 1, 0.5, 0.8, 0.55];

/** Generative score: a step sequencer that writes notes slightly ahead of time into a small mixing desk. */
export class Music {
  private which: 'none' | 'menu' | 'results' = 'none';
  private step = 0; private next = 0; private timer: ReturnType<typeof setInterval> | null = null;
  private desk: Desk | null = null;
  private rng = new Rng((Date.now() & 0xffff) + 1);
  /** offline rendering drives the clock itself */
  manual = false;

  constructor(private ctx: BaseAudioContext, private bank: SampleBank, private dest: AudioNode) {}
  get playing() { return this.which !== 'none'; }

  play(which: 'none' | 'menu' | 'results') {
    if (which === this.which) return;
    this.which = which;
    if (this.timer !== null) { clearInterval(this.timer); this.timer = null; }
    const old = this.desk; this.desk = null; old?.fade(which === 'none' ? 0.5 : 0.35);
    if (which === 'none') return;
    this.desk = new Desk(this.ctx, this.dest); this.step = 0; this.next = this.ctx.currentTime + (old ? 0.35 : 0.08);
    this.pump();
    if (!this.manual) this.timer = setInterval(() => this.pump(), 110);
  }
  /** schedule everything that is due */
  pump() {
    if (!this.desk) return;
    const now = this.ctx.currentTime;
    // after a throttled background tab: do not machine-gun the missed notes
    if (this.next < now - 0.2) { const miss = Math.ceil((now - this.next) / S16); this.step += miss; this.next += miss * S16; }
    while (this.next < now + AHEAD) {
      if (this.which === 'menu') this.menuStep(this.desk, this.step, this.next); else this.resultStep(this.desk, this.step, this.next);
      this.step++; this.next += S16;
    }
  }
  private hit(d: Desk, name: string, to: AudioNode, t: number, gain: number, rate = 1, pan = 0) { const b = this.bank.get(name); if (b && gain > 0.003) d.note(b, to, t, gain, rate, pan); }

  private menuStep(d: Desk, step: number, t: number) {
    const bar = Math.floor(step / 16), q = step % 16, sec = Math.floor(bar / 8), len = SONG.length - LOOP;
    const idx = sec < SONG.length ? sec : LOOP + ((sec - LOOP) % len), nextIdx = idx + 1 < SONG.length ? idx + 1 : LOOP, s = SONG[idx], s2 = SONG[nextIdx], inSec = bar % 8, cyc = bar % 16;
    let chord = CYCLE[Math.floor(cyc / 2)]; if (cyc === 15) chord = A3;
    if (q === 0) {
      // filters travel towards the next section over the whole eight bars
      const u = (inSec + 1) / 8, e = u * u;
      d.sweep(t, lerp(s.padCut, s2.padCut, e), lerp(s.bassCut, s2.bassCut, e), lerp(s.arpCut, s2.arpCut, e), BAR);
      if (bar % 2 === 0 || cyc === 15) this.chord(d, chord, t, s.pad * 0.36, (cyc >= 14 ? 1 : 2) * BAR);
      if (s.boom && inSec === 0) this.hit(d, 'm:boom', d.dry, t, 0.6);
      if (s.riser && inSec === 7) this.hit(d, 'm:riser', d.dry, t, 0.24);
    }
    const drop = s.drums && inSec === 7 && q >= 12 && s2.drums === 0; // leave a hole before the quiet part
    // bass: driving sixteenths with an octave kick on the off-beats
    if (s.bass > 0.4 ? q % 4 !== 0 || !s.drums : q % 8 === 0) {
      const oct = q % 8 === 6 || (q === 14 && bar % 2 === 1) ? 12 : 0, g = s.bass * (q % 4 === 2 ? 0.44 : 0.32) * (s.drums ? 1 : 0.9);
      if (!drop) this.hit(d, 'm:bass', d.bass, t, g, note(chord.bass + oct + (chord.bass < -30 ? 12 : 0), ROOT.bass));
    }
    if (s.arp && !drop) {
      const k = ARP[(q + (bar % 4 === 3 ? 5 : 0)) % 16], play = s.arp > 0.5 || q % 2 === 0 || this.rng.chance(0.25);
      if (play && !(this.rng.chance(0.07) && q % 4)) this.hit(d, 'm:pluck', d.arp, t + this.rng.range(0, 0.004), s.arp * 0.34 * ACCENT[q] * this.rng.range(0.85, 1.1), note(chord.arp[k] + (bar % 8 >= 6 && q >= 8 ? 12 : 0), ROOT.pluck), Math.sin(step * 0.61) * 0.55);
    }
    if (s.drums && !drop) {
      const kick = s.drums === 2 ? q % 4 === 0 || (q === 14 && bar % 4 === 3) : q === 0 || q === 8 || (q === 11 && bar % 2 === 1);
      if (kick) { this.hit(d, 'm:kick', d.dry, t, 0.5); d.pump(t); }
      if (q === 4 || q === 12) this.hit(d, 'm:clap', d.dry, t, s.drums === 2 ? 0.42 : 0.26);
      if (inSec === 7 && s.drums === 2 && q >= 10 && q % 2 === 0) this.hit(d, 'm:boom', d.dry, t, 0.12 + (q - 10) * 0.03, 1.9 - (q - 10) * 0.12, (q - 13) * 0.15);
    }
    if (s.hats && !drop) {
      if (q % 4 === 2) this.hit(d, s.drums === 2 ? 'm:hatO' : 'm:hatC', d.dry, t, s.hats * 0.3, 1, 0.2);
      else if (s.hats > 0.5) this.hit(d, 'm:hatC', d.dry, t, s.hats * (q % 2 ? 0.1 : 0.17) * this.rng.range(0.7, 1.2), 1.04, -0.2);
    }
    if (s.bell) for (const n of TUNE) if (n[0] === cyc && n[1] === q) this.hit(d, 'm:bell', d.arp, t, s.bell * 0.36 * n[3], note(n[2], ROOT.bell), n[1] ? 0.25 : -0.2);
  }

  /** eight bars of arrival, then a calm bed that can stay under the results table */
  private resultStep(d: Desk, step: number, t: number) {
    const bar = Math.floor(step / 16), q = step % 16, show = bar < 8, chord = RESULT[Math.floor(bar / 2) % 8], c = show ? RESULT[bar % 8] : chord;
    if (q === 0) {
      if (bar === 0) { d.sweep(t, 4200, 1100, 5200, 0.05); this.hit(d, 'm:boom', d.dry, t, 0.7); }
      if (bar === 6) this.hit(d, 'm:boom', d.dry, t, 0.75);
      if (bar === 8) d.sweep(t, 1900, 420, 2400, BAR * 2);
      if (show ? bar !== 7 : bar % 2 === 0) this.chord(d, c, t, show ? 0.4 : 0.38, (show ? (bar === 6 ? 2 : 1) : 2) * BAR);
    }
    if (show) {
      if (q % 2 === 0 && bar < 6) this.hit(d, 'm:bass', d.bass, t, q % 4 === 0 ? 0.4 : 0.26, note(c.bass, ROOT.bass));
      if (q === 0 || (q === 10 && bar < 6)) { this.hit(d, 'm:kick', d.dry, t, 0.46); d.pump(t); }
      if (q === 8 && bar < 6) this.hit(d, 'm:clap', d.dry, t, 0.32);
      if (bar < 7) this.hit(d, 'm:pluck', d.arp, t, 0.27 * ACCENT[q], note(c.arp[ARP[q]] + 12, ROOT.pluck), Math.sin(step * 0.61) * 0.6);
      const tune = [12, 14, 15, 17, 19, 22, 24, 0][bar];
      if (q === 0 && tune) this.hit(d, 'm:bell', d.arp, t, 0.34, note(tune, ROOT.bell));
      if (q === 6 && bar < 6) this.hit(d, 'm:bell', d.arp, t, 0.2, note(c.arp[3] + 7 - ((c.arp[3] + 7) % 12 === 1 ? 1 : 0) - 7, ROOT.bell), 0.3);
    } else {
      if (q % 4 === 0) this.hit(d, 'm:pluck', d.arp, t, 0.2 * (q % 8 ? 0.7 : 1), note(chord.arp[ARP[(q + bar) % 16]], ROOT.pluck), Math.sin(step * 0.4) * 0.5);
      if (q === 0 && bar % 2 === 0) this.hit(d, 'm:bass', d.bass, t, 0.34, note(chord.bass, ROOT.bass));
      if (q === 0 && bar % 4 === 2) this.hit(d, 'm:bell', d.arp, t, 0.22, note(chord.arp[3] + 12, ROOT.bell), 0.3);
    }
  }
  private chord(d: Desk, c: Chord, t: number, gain: number, len: number) {
    const b = this.bank.get('m:pad'); if (!b) return;
    for (let i = 0; i < c.pad.length; i++) d.held(b, t, len, gain * (i === 0 ? 0.85 : 0.62), note(c.pad[i], ROOT.pad), this.rng.next() * b.duration);
  }
  /** let everything ring out and stop the clock */
  dispose() { this.play('none'); }
}
/** playback rate that moves a sample recorded at `root` to `semi` */
const note = (semi: number, root: number) => hz(semi) / hz(root);

/** pad, bass and arp each have a filter; pad and bass breathe with the kick; the arp has a dotted-eighth echo */
class Desk {
  readonly out: GainNode; readonly dry: GainNode; readonly bass: BiquadFilterNode; readonly arp: BiquadFilterNode;
  private padF: BiquadFilterNode; private duckG: GainNode; private echo: DelayNode; private fb: GainNode; private wet: GainNode;
  private live = new Set<AudioBufferSourceNode>();
  constructor(private ctx: BaseAudioContext, dest: AudioNode) {
    const g = (v: number) => { const n = ctx.createGain(); n.gain.value = v; return n; }, f = (hzv: number, q: number) => { const n = ctx.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = hzv; n.Q.value = q; return n; };
    this.out = g(1); this.out.connect(dest); this.dry = g(1); this.dry.connect(this.out); this.duckG = g(1); this.duckG.connect(this.out);
    this.padF = f(900, 0.8); this.padF.connect(this.duckG); this.bass = f(240, 2.5); this.bass.connect(this.duckG); this.arp = f(1200, 1.2); this.arp.connect(this.out);
    this.echo = ctx.createDelay(1); this.echo.delayTime.value = S16 * 3; this.fb = g(0.42); this.wet = g(0.34);
    this.arp.connect(this.echo); this.echo.connect(this.fb).connect(this.echo); this.echo.connect(this.wet).connect(this.out);
  }
  sweep(t: number, pad: number, bass: number, arp: number, over: number) {
    const k = Math.max(0.05, over / 3);
    this.padF.frequency.setTargetAtTime(pad, t, k); this.bass.frequency.setTargetAtTime(bass, t, k); this.arp.frequency.setTargetAtTime(arp, t, k);
  }
  pump(t: number) { const p = this.duckG.gain; p.setTargetAtTime(0.42, t, 0.008); p.setTargetAtTime(1, t + 0.06, 0.09); }
  private track(s: AudioBufferSourceNode, ...n: AudioNode[]) { this.live.add(s); s.onended = () => { this.live.delete(s); s.disconnect(); for (const q of n) q.disconnect(); }; }
  note(b: AudioBuffer, to: AudioNode, t: number, gain: number, rate: number, pan: number) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.playbackRate.value = rate; g.gain.value = gain; s.connect(g);
    if (pan) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p).connect(to); this.track(s, g, p); } else { g.connect(to); this.track(s, g); }
    s.start(Math.max(t, c.currentTime));
  }
  held(b: AudioBuffer, t: number, len: number, gain: number, rate: number, offset: number) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), at = Math.max(t, c.currentTime);
    s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(g).connect(this.padF); this.track(s, g);
    g.gain.setValueAtTime(0, at); g.gain.setTargetAtTime(gain, at, 0.22); g.gain.setTargetAtTime(0, at + len - 0.12, 0.28);
    s.start(at, offset); s.stop(at + len + 1.4);
  }
  /** fade and tear down */
  fade(tau: number) {
    const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(0, t, tau / 3);
    for (const s of this.live) try { s.stop(t + tau * 2); } catch { /* already over */ }
    setTimeout(() => { for (const n of [this.out, this.dry, this.bass, this.arp, this.padF, this.duckG, this.echo, this.fb, this.wet]) n.disconnect(); }, tau * 2500 + 400);
  }
}
