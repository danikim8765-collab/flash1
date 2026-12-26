import type { RaceEvents } from '../core/types';
import type { Mixer } from './mixer';
import { volume } from './mixer';
import type { Shots } from './nodes';

type Line = RaceEvents['radio'];

/** Team radio: squelch chirps, engine ducking and, if the player wants it, a spoken Korean voice. */
export class Radio {
  private queue: Line[] = [];
  private busy = false; private until = 0; private chirpAt = -9;
  private voice: SpeechSynthesisVoice | null = null;
  private token = 0;
  voiced = false; level = 0.8;

  constructor(private ctx: BaseAudioContext, private mix: Mixer, private shots: Shots, private split: boolean) {
    try {
      const pick = () => { const all = speechSynthesis.getVoices().filter((v) => /^ko/i.test(v.lang)); this.voice = all.find((v) => /natural|online|google/i.test(v.name)) ?? all[0] ?? null; };
      pick(); speechSynthesis.addEventListener?.('voiceschanged', pick, { once: true });
    } catch { /* no speech on this browser */ }
  }
  settings(on: boolean, master: number, sfx: number) { this.voiced = on; this.level = volume(master) * Math.min(1, volume(sfx) * 1.25); if (!on) this.hush(); }

  push(l: Line) {
    if (!this.voiced || typeof speechSynthesis === 'undefined') { this.chirp(true, l); this.mix.duck(0.62); this.until = this.ctx.currentTime + 0.9; this.busy = false; return; }
    // stale chatter is worse than none: keep the line on air plus at most one waiting, urgent ones first
    if (this.busy) { if (l.tone === 'info' && this.queue.length) return; this.queue = [l]; return; }
    this.speak(l);
  }
  private chirp(open: boolean, l: Line) {
    const t = this.ctx.currentTime;
    if (open && t - this.chirpAt < 0.7) return;
    this.chirpAt = t;
    this.shots.play(open ? 'radioOn' : 'radioOff', this.mix.ui, { gain: open ? 0.62 : 0.45, rate: l.tone === 'warn' || l.tone === 'box' ? 1.06 : 1, pan: this.split ? (l.player ? 0.5 : -0.5) : 0, keep: true });
  }
  private speak(l: Line) {
    const text = l.text.replace(/[^\p{L}\p{N}\p{P}\s%+]/gu, ' ').trim();
    if (!text) return;
    const token = ++this.token;
    this.busy = true; this.chirp(true, l); this.mix.duck(0.45);
    // browsers sometimes never report the end of a line
    this.until = this.ctx.currentTime + 2.5 + text.length * 0.2;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; if (this.voice) u.voice = this.voice;
      u.rate = 1.16; u.pitch = 0.92; u.volume = Math.max(0.05, Math.min(1, this.level * 1.3));
      const end = () => { if (token === this.token) this.end(l); };
      u.onend = end; u.onerror = end;
      setTimeout(() => { if (token === this.token) try { speechSynthesis.speak(u); } catch { end(); } }, 230);
    } catch { this.end(l); }
  }
  private end(l: Line) {
    this.token++; this.busy = false; this.chirp(false, l); this.mix.duck(1);
    const next = this.queue.shift(); if (next) this.speak(next);
  }
  update() {
    if (!this.until || this.ctx.currentTime < this.until) return;
    this.until = 0;
    if (this.busy) { this.hush(); } else this.mix.duck(1);
  }
  hush() {
    this.token++; this.queue.length = 0; this.busy = false; this.until = 0; this.mix.duck(1);
    try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}
