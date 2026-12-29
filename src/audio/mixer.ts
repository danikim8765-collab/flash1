import type { Settings } from '../core/types';
import type { SampleBank } from './bank';
import { Param } from './nodes';

/** Output trims of the buses at 100 % volume. The balance of the whole game lives here. */
export const TRIM = { engine: 0.62, sfx: 0.62, ambience: 0.62, music: 0.82, ui: 0.42, master: 1.45, reverb: 0.2 };
/** slider 0..1 → gain that feels linear to the ear */
export const volume = (v: number) => Math.pow(Math.max(0, Math.min(1, v)), 1.7);

/**
 * engine ─┐
 * sfx ────┼→ race (pause, dead-man fade) ─┐
 * ambience┘   └→ open-air reverb ─────────┼→ compressor → master volume → soft clip → speakers
 * music, ui ──────────────────────────────┘
 */
export class Mixer {
  readonly engine: GainNode; readonly sfx: GainNode; readonly ambience: GainNode; readonly music: GainNode; readonly ui: GainNode; /** the engine in the loading film, and everything else that sounds there: heard while the race is still silent */ readonly hall: GainNode; readonly hallFx: GainNode;
  readonly race: GainNode;
  private out: GainNode; private comp: DynamicsCompressorNode;
  private pEngine: Param; private pSfx: Param; private pAmb: Param; private pMusic: Param; private pUi: Param; private pOut: Param; private pHall: Param; private pHallFx: Param;
  private send: GainNode | null = null; private conv: ConvolverNode | null = null; private pSend: Param | null = null;
  private vol = { master: 1, engine: 1, sfx: 1, ambience: 1, music: 1 };
  private duckTo = 1;
  private raceOn = false;

  constructor(readonly ctx: BaseAudioContext, private bank: SampleBank, dest: AudioNode, private reverb: boolean) {
    const g = () => ctx.createGain();
    const comp = (this.comp = ctx.createDynamicsCompressor());
    comp.threshold.value = -17; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.out = g();
    const clip = ctx.createWaveShaper();
    clip.curve = softCurve();
    comp.connect(this.out).connect(clip).connect(dest);
    this.race = g(); this.race.gain.value = 0; this.race.connect(comp);
    this.engine = g(); this.engine.connect(this.race);
    this.sfx = g(); this.sfx.connect(this.race);
    this.ambience = g(); this.ambience.connect(this.race);
    this.music = g(); this.music.connect(comp);
    this.ui = g(); this.ui.connect(comp);
    this.hall = g(); this.hall.connect(comp); this.hallFx = g(); this.hallFx.connect(comp);
    this.pEngine = new Param(this.engine.gain, 0); this.pSfx = new Param(this.sfx.gain, 0); this.pAmb = new Param(this.ambience.gain, 0);
    this.pMusic = new Param(this.music.gain, 0); this.pUi = new Param(this.ui.gain, 0); this.pOut = new Param(this.out.gain, 0); this.pHall = new Param(this.hall.gain, 0); this.pHallFx = new Param(this.hallFx.gain, 0);
  }
  /** built once the impulse response exists */
  enableReverb() {
    if (!this.reverb || this.conv) return;
    const ir = this.bank.get('ir');
    if (!ir) return;
    const c = this.ctx, s = (this.send = c.createGain()), v = (this.conv = c.createConvolver());
    v.buffer = ir; this.pSend = new Param(s.gain, TRIM.reverb);
    this.engine.connect(s); this.sfx.connect(s); s.connect(v).connect(this.race);
  }
  /** how much the surroundings answer: more next to stands and walls, less in the cockpit */
  setSpace(k: number, t: number) { this.pSend?.to(TRIM.reverb * k, t, 0.25); }

  apply(s: Settings) {
    const v = this.vol;
    v.master = volume(s.master); v.engine = volume(s.engine); v.sfx = volume(s.sfx); v.ambience = volume(s.ambience); v.music = volume(s.music);
    this.refresh(0.03);
  }
  /** lower the engine under the radio; 1 = off */
  duck(k: number) { if (k !== this.duckTo) { this.duckTo = k; this.refresh(k < 1 ? 0.05 : 0.22); } }
  private refresh(tau: number) {
    const t = this.ctx.currentTime, v = this.vol, d = this.duckTo;
    this.pEngine.to(v.engine * TRIM.engine * d, t, tau); this.pSfx.to(v.sfx * TRIM.sfx * (0.4 + 0.6 * d), t, tau);
    this.pAmb.to(v.ambience * TRIM.ambience * (0.4 + 0.6 * d), t, tau); this.pMusic.to(v.music * TRIM.music, t, tau);
    this.pUi.to(v.sfx * TRIM.ui, t, tau); this.pHall.to(v.engine * TRIM.engine, t, tau); this.pHallFx.to(v.sfx * TRIM.sfx, t, tau); this.pOut.to(v.master * TRIM.master, t, tau);
  }
  /**
   * Open the race buses and re-arm the dead-man switch: if the game stops calling (long hitch, crash, frozen tab)
   * the engine fades instead of droning on one note.
   */
  keepAlive(level = 1) {
    const p = this.race.gain, t = this.ctx.currentTime;
    p.cancelScheduledValues(t); p.setTargetAtTime(level, t, this.raceOn ? 0.03 : 0.15); p.setTargetAtTime(0, t + 1.1, 0.15);
    this.raceOn = true;
  }
  silenceRace(tau = 0.07) {
    const p = this.race.gain, t = this.ctx.currentTime;
    p.cancelScheduledValues(t); p.setTargetAtTime(0, t, tau); this.raceOn = false;
  }
  /** dB the compressor is pulling right now, for the dev page */
  get reduction() { return this.comp.reduction; }
}

/** straight up to ±0.7, then bends and never exceeds 0.98 */
function softCurve() {
  const n = 2049, c = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
  return c;
}
