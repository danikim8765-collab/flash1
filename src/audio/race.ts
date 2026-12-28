import type { Emitter } from '../core/events';
import type { CarState, Crash, RaceEvents, SessionLike, Settings } from '../core/types';
import { clamp01, damp, smoothstep } from '../core/math';
import type { SampleBank } from './bank';
import { CarVoice } from './carVoice';
import { Ears, falloff, type Heard, type Listener } from './listener';
import type { Mixer } from './mixer';
import { LOOKAHEAD, LoopLayer, type Shots } from './nodes';
import { Radio } from './radio';
import { Rivals } from './rivals';

export type RaceSessionLike = SessionLike & { events: Emitter<RaceEvents> };

/** Ambience loudness at full tilt. */
export const AMB = { crowd: 0.75, rainOut: 0.5, rainIn: 0.6, thunder: 0.8 };

/** The sound of one session: followed cars, rivals, weather, crowd and everything that happens. */
export class RaceAudio {
  readonly radio: Radio;
  private voices: CarVoice[] = [];
  private ears = [new Ears(), new Ears()];
  private pans = [0, 0]; private live = 0;
  private rivals: Rivals;
  private crowd: LoopLayer; private rainOut: LoopLayer; private rainIn: LoopLayer;
  private off: (() => void)[] = [];
  private stands: { x: number; z: number }[] = [];
  private excite = 0.35; private thunderT = 6 + Math.random() * 10; private lastHit = -9; private lastForce = 0;
  private heard: Heard[] = [{ dist: 0, pan: 0, doppler: 1, tail: 0 }, { dist: 0, pan: 0, doppler: 1, tail: 0 }];

  constructor(private ctx: BaseAudioContext, private bank: SampleBank, private mix: Mixer, private shots: Shots, readonly session: RaceSessionLike, rivals: number) {
    this.rivals = new Rivals(ctx, bank, mix, shots, session.cars, session.cars.length > 1 ? rivals : 0);
    const amb = (n: string) => new LoopLayer(ctx, bank, n, mix.ambience);
    this.crowd = amb('crowd'); this.rainOut = amb('rainOut'); this.rainIn = amb('rainIn');
    this.radio = new Radio(ctx, mix, shots, session.config.players.length > 1);
    for (let k = -2; k <= 2; k++) { const p = session.track.at(k * 90, 0); this.stands.push({ x: p.x, z: p.z }); }
    this.wire();
  }
  applySettings(s: Settings) { this.radio.settings(s.radioVoice, s.master, s.sfx); }

  /** race-control sounds are only for people driving */
  private human(car: number) { return (this.session.cars[car]?.player ?? -1) >= 0; }
  private wire() {
    const on = <K extends keyof RaceEvents>(k: K, f: (e: RaceEvents[K]) => void) => { this.off.push(this.session.events.on(k, f)); };
    const S = this.shots, ui = this.mix.ui, fx = this.mix.sfx;
    on('light', () => { S.play('light', ui, { gain: 0.95, keep: true }); this.excite = Math.max(this.excite, 0.5); });
    on('lightsOut', () => { S.play('lightsOut', ui, { gain: 1.05, keep: true }); this.excite = 1.25; });
    on('overtake', (e) => { if (this.human(e.car)) this.excite = Math.min(1.25, this.excite + 0.55); else if (this.human(e.passed)) this.excite = Math.min(1, this.excite + 0.25); });
    let told = 0;
    on('fastestLap', (e) => { told = e.time; if (this.human(e.car)) S.play('purple', ui, { gain: 0.55, keep: true }); this.excite = Math.min(1.1, this.excite + 0.2); });
    on('lap', (e) => { if (!this.human(e.car) || !e.best || e.lap < 2 || (e.fastest && told === e.time)) return; if (e.fastest) S.play('purple', ui, { gain: 0.55, keep: true }); else S.play('good', ui, { gain: 0.42 }); });
    on('launch', (e) => { if (this.human(e.car) && e.quality === 'perfect') S.play('good', ui, { gain: 0.4 }); });
    on('trackLimits', (e) => { if (this.human(e.car)) S.play('warn', ui, { gain: 0.42 }); });
    on('penalty', (e) => { if (this.human(e.car)) S.play('warn', ui, { gain: 0.62, keep: true }); });
    on('pitRequest', (e) => { if (this.human(e.car)) S.play('info', ui, { gain: e.on ? 0.4 : 0.26, rate: e.on ? 1 : 0.75 }); });
    on('lesson', (e) => {
      if (e.phase === 'count') S.play('light', ui, { gain: 0.7, keep: true });
      else if (e.phase === 'drive') S.play('light', ui, { gain: 0.9, rate: 1.5, keep: true });
      else if (e.phase === 'done' && !e.medal) S.play('info', ui, { gain: 0.55, keep: true });
    });
    on('gate', (e) => S.play(e.ok ? 'good' : 'warn', ui, { gain: 0.34 }));
    on('finalLap', () => { S.play('st:final', ui, { gain: 0.62, keep: true }); this.excite = Math.min(1.1, this.excite + 0.4); });
    on('finish', (e) => {
      if (this.session.config.mode === 'mission') return; // A finish can still miss the objective.
      this.excite = Math.min(1.3, this.excite + (e.pos === 1 ? 0.9 : 0.12));
      if (this.human(e.car)) S.play(e.pos <= 3 ? 'st:win' : 'st:finish', ui, { gain: e.pos <= 3 ? 0.85 : 0.7, keep: true });
    });
    on('radio', (e) => this.radio.push(e));
    on('crash', (e) => this.impact(e, fx)); on('partOff', (e) => this.torn(e, fx)); on('clatter', (e) => this.clatter(e, fx)); on('cone', (e) => this.cone(e, fx));
  }

  /** how loud and from which side a place on the track is heard; a followed car's own noises are right here */
  private near = 0; private side = 0;
  private listen(x: number, y: number, z: number, a: number, b: number) {
    this.near = this.side = 0;
    for (let k = 0; k < this.live; k++) {
      const v = this.voices[k], e = this.ears[k], mine = !!v.car && (v.car.id === a || v.car.id === b);
      const d = Math.hypot(x - e.x, y - e.y, z - e.z), own = mine && e.mode !== 'tv', g = own ? 1 : falloff(d) * 0.8;
      if (g > this.near) { this.near = g; this.side = this.pans[k]; }
    }
    return this.near > 0.03;
  }
  /** closing speed in m/s: 1 = a knock on the bodywork, 5 = bang, 10 = something breaks, 15+ = wreck. Grinding along something has its own voice (carVoice) */
  private impact(e: Crash, dest: AudioNode) {
    if (e.rub || !this.listen(e.x, e.y, e.z, e.a.car, e.b ? e.b.car : -1)) return;
    const t = this.ctx.currentTime, S = this.shots, f = e.force, near = this.near, pan = this.side, r = (v = 1) => v * (0.92 + Math.random() * 0.16), strong = clamp01(f / 18);
    // a pile-up is many blows at once: only a harder one may talk over the last
    if (t - this.lastHit < 0.09 && f < this.lastForce * 1.2) return;
    this.lastHit = t; this.lastForce = f;
    if (f < 3.2) S.play(`tap${Math.random() < 0.5 ? 0 : 1}`, dest, { gain: near * (0.48 + 0.1 * f), rate: r(1.15 - 0.07 * f), pan });
    else S.play(`thud${f > 11 ? 2 : f > 5.5 ? 1 : 0}`, dest, { gain: near * (0.24 + 0.62 * Math.pow(strong, 0.7)), rate: r(1.1 - 0.22 * strong), pan, keep: f > 6 });
    if (f > 4.5) S.play(`crunch${Math.random() < 0.5 ? 0 : 1}`, dest, { gain: near * (0.1 + 0.62 * strong), rate: r(1.18 - 0.3 * strong), pan, at: t + 0.012, keep: f > 8 });
    if (f > 13) S.play('wreck', dest, { gain: near * (0.35 + 0.5 * clamp01((f - 13) / 14)), rate: r(1.06 - 0.16 * clamp01((f - 13) / 16)), pan, keep: true });
    if (f > 9) this.excite = Math.min(1.1, this.excite + 0.02 * f);
  }
  private torn(e: RaceEvents['partOff'], dest: AudioNode) {
    const p = e.piece; if (!this.listen(p.x, p.y, p.z, p.car, -1)) return; const mirror = (p.mask & 96) !== 0, big = (p.mask & 16) !== 0;
    this.shots.play('snap', dest, { gain: this.near * (mirror ? 0.3 : big ? 0.72 : 0.55), rate: (mirror ? 1.7 : big ? 0.78 : 1.05) * (0.95 + Math.random() * 0.1), pan: this.side, at: this.ctx.currentTime + 0.03, keep: !mirror });
  }
  /** hollow plastic: a light knock, higher than anything that falls off a car */
  private cone(e: RaceEvents['cone'], dest: AudioNode) {
    if (!this.listen(e.x, e.y, e.z, e.car, -1)) return; const v = Math.min(1, e.speed / 40);
    this.shots.play('clat2', dest, { gain: this.near * (0.28 + 0.4 * v), rate: 0.62 + 0.12 * Math.random(), pan: this.side });
    this.shots.play(`tap${Math.random() < 0.5 ? 0 : 1}`, dest, { gain: this.near * (0.15 + 0.4 * v), rate: 1.5 + 0.2 * Math.random(), pan: this.side });
  }
  private clatter(e: RaceEvents['clatter'], dest: AudioNode) {
    const p = e.piece, v = Math.min(1, e.speed / 8); if (!this.listen(p.x, p.y, p.z, -1, -1)) return; const mirror = (p.mask & 96) !== 0, big = (p.mask & 16) !== 0;
    this.shots.play(`clat${mirror ? 2 : big ? 0 : 1}`, dest, { gain: Math.min(1, this.near * 1.25) * (0.05 + 0.5 * v) * (mirror ? 0.55 : 1), rate: (1.12 - 0.16 * v) * (0.9 + Math.random() * 0.22), pan: this.side });
    if (e.broken) this.shots.play(`crunch${Math.random() < 0.5 ? 0 : 1}`, dest, { gain: this.near * 0.4, rate: 1.25, pan: this.side });
  }

  update(dt: number, listeners: readonly Listener[]) {
    const s = this.session, t = this.ctx.currentTime + LOOKAHEAD, n = Math.min(2, listeners.length), w = s.weather;
    // a session that jumped back (replay) or moved on to fewer listeners keeps the graph, silent voices cost next to nothing
    while (this.voices.length < n) this.voices.push(new CarVoice(this.ctx, this.bank, this.mix, this.shots));
    for (let k = n; k < this.live; k++) this.voices[k].mute(t);
    this.live = n;
    const held = s.phase === 'intro' || s.phase === 'grid' || s.phase === 'lights', limit = s.track.pit.speedLimit;
    let crowdNear = 0, inside = 0, wind = 0;
    for (let k = 0; k < n; k++) {
      const l = listeners[k], own = s.cars[l.carId] as CarState | undefined, e = this.ears[k], v = this.voices[k];
      e.update(l, own, dt); this.pans[k] = l.pan;
      if (own) {
        v.attach(own);
        let h: Heard | null = null;
        if (l.mode === 'tv') h = Object.assign(this.heard[k], e.hear(own));
        v.update(dt, l.mode, l.pan * 1.35, h, w, held, limit, n > 1 ? 0.78 : 1);
      } else v.mute(t);
      let d2 = 1e9; for (const p of this.stands) d2 = Math.min(d2, (p.x - e.x) ** 2 + (p.z - e.z) ** 2);
      crowdNear = Math.max(crowdNear, 1 / (1 + d2 / (85 * 85)));
      inside = Math.max(inside, l.mode === 'cockpit' || l.mode === 'tcam' ? 1 : 0); wind = Math.max(wind, own && l.mode !== 'tv' ? own.speed / 88 : 0);
    }
    this.rivals.update(dt, this.ears, this.pans, n, this.voices, 1 - 0.8 * smoothstep(0.05, 0.4, w.wet));

    // crowd: always a murmur near the stands, a roar when something happens
    const calm = held ? 0.42 : s.phase === 'finished' ? 0.55 : 0.3;
    this.excite = damp(this.excite, calm, this.excite > calm ? 0.24 : 0.5, dt);
    const x = this.excite, crowd = AMB.crowd * (crowdNear * (0.25 + 0.85 * x) + 0.12 * Math.max(0, x - 0.55)) * (1 - 0.35 * inside) * (1 - 0.25 * Math.min(1, w.rain));
    this.crowd.set(n ? crowd : 0, 0.94 + 0.1 * x, t, 0.16);
    const rain = Math.pow(clamp01(w.rain), 0.7), fast = Math.min(1, wind);
    this.rainOut.set(n ? AMB.rainOut * rain * (1 - 0.45 * inside) : 0, 1, t, 0.3);
    this.rainIn.set(n ? AMB.rainIn * rain * (inside ? 0.65 + 0.5 * fast : 0.16) : 0, 0.92 + 0.22 * fast, t, 0.2);
    if (n && w.rain > 0.55 && (s.config.weather === 'storm' || w.cloud > 0.93)) {
      this.thunderT -= dt;
      if (this.thunderT <= 0) { this.thunderT = 11 + Math.random() * 24; this.shots.play(`thunder${Math.random() < 0.5 ? 0 : 1}`, this.mix.ambience, { gain: AMB.thunder * (0.45 + Math.random() * 0.55), rate: 0.85 + Math.random() * 0.3, pan: Math.random() - 0.5 }); }
    }
    this.mix.setSpace(0.7 + 0.9 * crowdNear - 0.3 * inside, t);
    this.radio.update();
  }
  silence() { this.radio.hush(); }
  /** live nodes of the race graph, without the 11 of the mixing desk and 2-3 per one-shot */
  get activeNodes() { let n = this.rivals.activeNodes; for (let k = 0; k < this.live; k++) n += this.voices[k].activeNodes; for (const l of [this.crowd, this.rainOut, this.rainIn]) if (l.running) n += 2; return n; }

  /** stop listening to the session (it may already be replaced) */
  unhook() { for (const f of this.off) f(); this.off = []; }
  dispose() {
    this.unhook(); this.radio.hush();
    for (const v of this.voices) v.dispose();
    this.rivals.dispose(); this.crowd.dispose(); this.rainOut.dispose(); this.rainIn.dispose(); this.live = 0;
  }
}
