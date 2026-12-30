import { VenueSounds } from './venues';
import type { Settings } from '../core/types';
import { SampleBank } from './bank';
import type { Cues } from '../film/plot';
import { GarageSound } from './garage';
import type { Listener } from './listener';
import { Mixer } from './mixer';
import { Music } from './music';
import { stats, Shots } from './nodes';
import { RaceAudio, type RaceSessionLike } from './race';

export type { Listener } from './listener';
export type UiSound = 'move' | 'select' | 'back' | 'start' | 'toggle' | 'error' | 'count' | 'slam' | 'sweep' | 'gain' | 'loss' | 'medal' | 'lamp' | 'out' | 'best' | 'coin';

/** interface sounds that the race already has: the start lamps, the drop when they go out, the chime of a record */
const SHARED: Partial<Record<UiSound, string>> = { lamp: 'light', out: 'lightsOut', best: 'purple' };

/**
 * Front door of the sound system. Works in three stages that may happen in any order: samples are synthesised in a
 * worker from construction on, the AudioContext is born on the first user gesture, and a race attaches to whatever exists.
 * If the browser has no Web Audio at all, every call is a quiet no-op.
 */
export class AudioEngine {
  private readonly bank = new SampleBank();
  private ctx: AudioContext | null = null;
  private mix: Mixer | null = null;
  private shots: Shots | null = null;
  private score: Music | null = null;
  private race: RaceAudio | null = null;
  private venues?: VenueSounds;
  private hall: GarageSound | null = null;
  private settings: Settings;
  private wanted: 'none' | 'menu' | 'results' = 'none';
  private paused = false; private hidden = false; private aliveT = 0; private quietT = 0;
  private readonly weak: boolean;
  private readonly supported: boolean;

  constructor(settings: Settings) {
    this.settings = settings;
    const nav = typeof navigator === 'undefined' ? null : (navigator as Navigator & { deviceMemory?: number });
    this.weak = settings.quality === 'low' || (nav?.hardwareConcurrency ?? 8) <= 4 || (nav?.deviceMemory ?? 8) <= 4;
    this.supported = typeof window !== 'undefined' && typeof AudioContext !== 'undefined' && typeof AudioBuffer !== 'undefined';
    if (!this.supported) return;
    this.bank.start();
    void this.bank.ready.then(() => this.guard(() => this.mix?.enableReverb()));
    document.addEventListener('visibilitychange', () => this.guard(() => this.visibility(document.hidden)));
    // the system may take the audio device away (phone call, sleep); any later gesture brings it back
    const wake = () => { const s = this.ctx?.state as string | undefined; if (s && s !== 'running' && s !== 'closed' && !this.hidden) void this.ctx!.resume().catch(() => {}); };
    for (const e of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(e, wake, { passive: true });
  }
  /** nothing in here may ever take the game down */
  private guard<T>(f: () => T): T | undefined { try { return f(); } catch (e) { if (!this.warned) { this.warned = true; console.warn('audio disabled for this call', e); } return undefined; } }
  private warned = false;

  /** call from a user gesture */
  async unlock(): Promise<void> {
    if (!this.supported) return;
    this.guard(() => {
      if (this.ctx) return;
      const ctx = new AudioContext({ latencyHint: this.weak ? 'balanced' : 'interactive' });
      this.mix = new Mixer(ctx, this.bank, ctx.destination, !this.weak);
      this.venues = new VenueSounds(ctx, this.mix.ui);
      void this.venues.preload();
      this.shots = new Shots(ctx, this.bank, this.weak ? 12 : 20);
      this.score = new Music(ctx, this.bank, this.mix.music);
      this.ctx = ctx;
      this.mix.apply(this.settings); this.mix.enableReverb();
    });
    if (!this.ctx) return;
    // resume() can stay pending for ever without a gesture: do not wait on it
    if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
    this.playWanted();
  }
  private playWanted() {
    if (!this.score) return;
    // the instruments are among the first samples made, but a quick player may be faster
    if (this.wanted !== 'none' && !this.bank.has('m:riser') && !this.bank.complete) { setTimeout(() => this.playWanted(), 120); return; }
    this.guard(() => this.score!.play(this.wanted));
  }

  /** builds the race graph; resolves when every sample is ready (normally at once) */
  async startRace(session: RaceSessionLike): Promise<void> {
    this.venue(null);
    this.stopRace();
    if (!this.supported) return;
    const token = (this.raceToken = {});
    this.pending = session;
    await Promise.race([this.bank.ready, new Promise((r) => setTimeout(r, 9000))]);
    if (token === this.raceToken) this.attach();
  }
  private raceToken: object = {}; private pending: RaceSessionLike | null = null;
  /** the race may begin before the context exists (no gesture yet), so this is retried from update */
  private attach() {
    if (this.race || !this.pending || !this.ctx || !this.mix || !this.shots) return;
    this.guard(() => {
      this.race = new RaceAudio(this.ctx!, this.bank, this.mix!, this.shots!, this.pending!, this.weak || this.settings.quality === 'low' ? 3 : this.pending!.config.players.length > 1 ? 3 : 5);
      this.race.applySettings(this.settings); this.pending = null; this.aliveT = 0;
    });
  }

  /** once per frame; an empty list of listeners fades the race out (menus, loading) */
  update(dt: number, listeners: Listener[]): void {
    if (!this.ctx || !this.mix) return;
    if (!this.race) { if (this.pending && listeners.length) this.attach(); if (!this.race) return; }
    if (this.ctx.state !== 'running') return;
    this.guard(() => {
      const on = listeners.length > 0 && !this.paused && !this.hidden;
      if (!on) { if (this.aliveT >= 0) { this.aliveT = -1; this.mix!.silenceRace(); this.quietT = 0; } this.quietT += dt; if (this.quietT < 0.5 || this.paused) return; }
      else {
        // keep the dead-man switch armed without touching the parameter every frame
        this.aliveT -= dt; if (this.aliveT <= 0) { this.aliveT = 0.3; this.mix!.keepAlive(this.wanted === 'none' ? 1 : 0.4); }
      }
      this.race!.update(Math.min(dt, 0.1), listeners);
    });
  }
  stopRace(): void {
    this.raceToken = {}; this.pending = null;
    const r = this.race; if (!r) return;
    this.race = null;
    this.guard(() => { this.mix?.silenceRace(0.04); this.aliveT = -1; r.silence(); r.unhook(); setTimeout(() => this.guard(() => r.dispose()), 260); });
  }
  /** what sounds in the loading film; said again and again while it plays */
  garage(c: Cues): void {
    if (!this.ctx || !this.mix || this.hidden || this.ctx.state !== 'running' || (c.fire < 0 && !this.hall)) return;
    this.guard(() => { if (!this.hall) { if (!this.bank.has('eng3') || !this.bank.has('mgu')) return; this.hall = new GarageSound(this.ctx!, this.bank, this.mix!); } this.hall.tell(c); });
  }
  leaveGarage(fade = 0.16): void { const h = this.hall; if (!h) return; this.hall = null; this.guard(() => h.stop(fade)); }
  setPaused(p: boolean): void {
    if (p === this.paused) return;
    this.paused = p;
    this.guard(() => { if (p) { this.mix?.silenceRace(0.06); this.aliveT = -1; this.race?.silence(); } else this.aliveT = 0; });
  }
  applySettings(s: Settings): void { this.settings = s; this.guard(() => { this.mix?.apply(s); this.race?.applySettings(s); }); }
  venue(id: string | null) { this.guard(() => this.venues?.play(id)); }
  ui(kind: UiSound, rate = 1): void { this.guard(() => { if (this.mix) this.shots?.play(SHARED[kind] ?? `ui:${kind}`, this.mix.ui, { gain: 1, rate: rate * (kind === 'move' || kind === 'count' || kind === 'coin' ? 0.97 + Math.random() * 0.06 : 1), keep: true }); }); }
  music(which: 'none' | 'menu' | 'results'): void { this.wanted = which; if (this.score) this.playWanted(); if (this.aliveT > 0) this.aliveT = 0; }

  private visibility(hidden: boolean) {
    if (hidden) this.venue(null);
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) {
      this.leaveGarage(0.03); this.mix?.silenceRace(0.04); this.aliveT = -1; this.race?.silence();
      setTimeout(() => { if (this.hidden && this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {}); }, 220);
    } else { void this.ctx.resume().catch(() => {}); this.aliveT = 0; }
  }

  /** numbers for the dev page and the performance overlay */
  get debug() { return { state: this.ctx?.state ?? 'none', sources: stats.sources, shots: stats.shots, nodes: 11 + (this.race?.activeNodes ?? 0) + Math.round(stats.shots * 2.4), synthMs: Math.round(this.bank.cpuMs), latencyMs: Math.round((this.ctx?.baseLatency ?? 0) * 1000), weak: this.weak, reduction: this.mix?.reduction ?? 0 }; }
}
