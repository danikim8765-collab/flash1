import { PART, type CameraMode, type CarState, type WeatherState } from '../core/types';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math';
import { looseness } from '../sim/damage';
import { CAR, G } from '../sim/spec';
import { Surface } from '../track/track';
import type { SampleBank } from './bank';
import { airCut, falloff, type Heard } from './listener';
import type { Mixer } from './mixer';
import { LOOKAHEAD, LoopLayer, Param, stats, type Shots } from './nodes';
import { ENGINE_RPM } from './synth/engineLoops';
import { REF } from './synth/carFx';

interface Mix { low: number; mid: number; midF: number; cut: number; gain: number; turbo: number; gear: number; mgu: number; wind: number; tyre: number; body: number; inside: boolean }
/** Microphone character per camera: dB for the EQ bands, Hz for the low-pass, factors for the layers. */
const MIX: Record<CameraMode, Mix> = {
  chase: { low: 3.5, mid: 1.5, midF: 1150, cut: 13500, gain: 1, turbo: 0.6, gear: 0.45, mgu: 0.7, wind: 0.62, tyre: 1, body: 1, inside: false },
  far: { low: 2.5, mid: 0.5, midF: 1150, cut: 11000, gain: 0.8, turbo: 0.45, gear: 0.3, mgu: 0.5, wind: 0.5, tyre: 0.85, body: 0.85, inside: false },
  tcam: { low: 0.5, mid: 4, midF: 1650, cut: 10500, gain: 1, turbo: 1, gear: 0.8, mgu: 1, wind: 0.95, tyre: 0.75, body: 0.9, inside: true },
  cockpit: { low: 4.5, mid: 2.5, midF: 640, cut: 5600, gain: 0.9, turbo: 0.8, gear: 1.15, mgu: 1, wind: 0.8, tyre: 0.8, body: 1.15, inside: true },
  nose: { low: 0, mid: 1, midF: 900, cut: 6800, gain: 0.66, turbo: 0.35, gear: 0.6, mgu: 0.6, wind: 1.3, tyre: 1.15, body: 1.1, inside: false },
  tv: { low: 3, mid: 1.5, midF: 1000, cut: 13000, gain: 1.15, turbo: 0.55, gear: 0.25, mgu: 0.4, wind: 0, tyre: 1, body: 1, inside: false },
};
/** Loudness of the layers around the engine at full tilt (before the per-camera factors). The engine loops are ≈ 1. */
export const LAYERS = { turbo: 0.1, gear: 0.085, mguBoost: 0.27, mguHarvest: 0.12, wind: 0.85, buffet: 0.5, squeal: 0.62, lock: 0.6, scrub: 0.42, spray: 0.4, kerb: 0.76, gravel: 0.95, grass: 0.8, swish: 0.42, tear: 0.85, mud: 0.8, crumbs: 0.5, flat: 0.75, rattle: 1.7, drag: 0.55, grind: 0.95 };

/** Everything one followed car makes: the engine from crank-locked loops plus whines, tyres, surfaces and air. */
export class CarVoice {
  car: CarState | null = null;
  private srcs: AudioBufferSourceNode[] = [];
  private rates: Param[] = []; private weights: Param[] = []; private rpms: number[] = [];
  private on: Param; private off: Param; private cut: GainNode;
  private low: Param; private mid: Param; private midF: Param; private top: Param; private out: Param; private panE: Param; private panS: Param;
  private engineOut: StereoPannerNode; private sfxOut: StereoPannerNode;
  private turbo: LoopLayer; private gearL: LoopLayer; private mgu: LoopLayer;
  private wind: LoopLayer; private buffet: LoopLayer; private squeal: LoopLayer; private lock: LoopLayer; private scrub: LoopLayer; private spray: LoopLayer; private kerb: LoopLayer; private gravel: LoopLayer; private grass: LoopLayer; private swish: LoopLayer; private tear: LoopLayer; private mud: LoopLayer; private crumbs: LoopLayer; private flat: LoopLayer; private rattle: LoopLayer; private drag: LoopLayer; private grind: LoopLayer;
  private limRev: LoopLayer; private limPit: LoopLayer;
  private nodes: AudioNode[] = [];

  // running state
  private load = 0; private spool = 0; private lastGear = 1; private liftT = 9; private blip = 0; private slope = 0; private sunk = false; private scrapeT = 0; private clock = Math.random() * 100; private boxT = -1; private wing = false; private boxStep = 0; private wasThrottle = 0; private rpm: number = CAR.idle; private popT = 0;

  constructor(private ctx: BaseAudioContext, private bank: SampleBank, private mix: Mixer, private shots: Shots) {
    const gain = (v: number) => { const g = ctx.createGain(); g.gain.value = v; this.nodes.push(g); return g; };
    const filt = (type: BiquadFilterType, f: number, q: number) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; this.nodes.push(b); return b; };
    const pan = (dest: AudioNode) => { const p = ctx.createStereoPanner(); p.connect(dest); this.nodes.push(p); return p; };
    this.engineOut = pan(mix.engine); this.sfxOut = pan(mix.sfx);
    this.panE = new Param(this.engineOut.pan, 0); this.panS = new Param(this.sfxOut.pan, 0);
    const split = ctx.createChannelSplitter(2); this.nodes.push(split);
    const on = gain(0), off = gain(0.3); this.cut = gain(1);
    split.connect(on, 0); split.connect(off, 1); on.connect(this.cut); off.connect(this.cut);
    this.on = new Param(on.gain, 0); this.off = new Param(off.gain, 0.3);
    const low = filt('lowshelf', 320, 0.7), mid = filt('peaking', 1100, 0.8), top = filt('lowpass', 13000, 0.6), out = gain(0);
    this.low = new Param(low.gain, 0, 0.02); this.mid = new Param(mid.gain, 0, 0.02); this.midF = new Param(mid.frequency, 1100); this.top = new Param(top.frequency, 13000, 0.01); this.out = new Param(out.gain, 0);
    this.cut.connect(low).connect(mid).connect(top).connect(out).connect(this.engineOut);

    const t = ctx.currentTime + 0.02;
    ENGINE_RPM.forEach((_, i) => {
      const b = bank.get(`eng${i}`); if (!b) return;
      const rpm = bank.rpm(`eng${i}`), s = ctx.createBufferSource(), g = gain(0);
      s.buffer = b; s.loop = true; s.connect(g).connect(split);
      this.rates.push(new Param(s.playbackRate, CAR.idle / rpm, 0.0008)); this.weights.push(new Param(g.gain, 0)); this.rpms.push(rpm); this.srcs.push(s);
      s.start(t); stats.sources++; // all at once: every loop holds whole engine cycles, so the crank phases match for ever
    });
    const eng = (n: string) => new LoopLayer(ctx, bank, n, out), sfx = (n: string) => new LoopLayer(ctx, bank, n, this.sfxOut);
    this.turbo = eng('turbo'); this.gearL = eng('gear'); this.mgu = eng('mgu');
    this.wind = sfx('wind'); this.buffet = sfx('buffet'); this.squeal = sfx('squeal'); this.lock = sfx('lock'); this.scrub = sfx('scrub'); this.spray = sfx('spray'); this.kerb = sfx('kerb'); this.gravel = sfx('gravel'); this.grass = sfx('grass'); this.swish = sfx('swish'); this.tear = sfx('tear'); this.mud = sfx('mud'); this.crumbs = sfx('crumbs'); this.flat = sfx('flat'); this.rattle = sfx('rattle'); this.drag = sfx('drag'); this.grind = sfx('grind');
    this.limRev = new LoopLayer(ctx, bank, 'cutRev', this.cut.gain); this.limPit = new LoopLayer(ctx, bank, 'cutPit', this.cut.gain);
  }

  private lastDeny = 9;
  /** follow another car (or the same car after a camera cut) without carrying old events over */
  attach(c: CarState) {
    if (this.car === c) return;
    this.car = c; this.lastDeny = c.denyT; this.lastGear = c.gear; this.rpm = c.rpm; this.load = c.throttle; this.slope = c.roadPitch; this.boxT = -1; this.liftT = 9; this.wasThrottle = c.throttle;
  }

  /** heard = null when riding with the car, else position of the car relative to a trackside microphone */
  update(dt: number, mode: CameraMode, basePan: number, heard: Heard | null, weather: WeatherState, held: boolean, pitLimit: number, share: number) {
    const c = this.car; if (!c) return;
    const M = MIX[mode], t = this.ctx.currentTime + LOOKAHEAD, u = Math.abs(c.u), v = c.speed;
    this.clock += dt;
    const near = heard ? falloff(heard.dist * 0.6) : 1, dop = heard ? heard.doppler : 1;
    const alive = c.retired && v < 1 ? 0 : 1;

    // ── gearbox events
    const pedal = c.throttle;
    if (c.gear !== this.lastGear) {
      if (c.gear > this.lastGear) this.upshift(t, near, M.gain); else this.downshift(t, near, pedal);
      this.lastGear = c.gear;
    }
    // the box refuses a gear: a dry tick, and the lever is back where it was
    if (c.denyT < this.lastDeny) this.shots.play('clunk', this.engineOut, { gain: 0.26 * near, rate: 1.9, at: t });
    this.lastDeny = c.denyT;
    if (pedal < 0.12 && this.wasThrottle >= 0.12) this.liftT = 0;
    this.wasThrottle = pedal; this.liftT += dt; this.blip = Math.max(0, this.blip - dt);

    // ── crank speed: sim value, a hint of life, and the little over/undershoot of a shift
    const idle = 1 - smoothstep(4300, 6500, c.rpm), k = this.clock;
    // over a crest the rear wheels lose their load and the engine races for a moment
    const heft = clamp((c.press[0] + c.press[1]) / 2, 0, 2.2), light = clamp01(1 - heft);
    const life = 1 + 0.02 * light * c.throttle + idle * (0.011 * Math.sin(k * 11.3) + 0.014 * Math.sin(k * 4.7 + 1.3)) + 0.0025 * Math.sin(k * 31) * smoothstep(20, 60, v) + (c.surf[2] === Surface.Kerb ? 0.006 * Math.sin(k * 57) : 0);
    const shift = c.shiftDir > 0 ? 1 - 0.03 * Math.exp(-c.shiftT * 20) : 1 + 0.03 * Math.exp(-c.shiftT * 17);
    const jump = Math.abs(c.rpm - this.rpm) > 5000; // replay cut or reset
    this.rpm = jump ? c.rpm : damp(this.rpm, c.rpm, 70, dt);
    const rpm = clamp(this.rpm * life * shift, 3600, CAR.redline * 1.03), eff = rpm * dop;
    const n = this.rpms.length;
    let i0 = 0; while (i0 < n - 2 && rpm > this.rpms[i0 + 1]) i0++;
    const x = clamp01(Math.log(rpm / this.rpms[i0]) / Math.log(this.rpms[i0 + 1] / this.rpms[i0])), x2 = x * x * (3 - 2 * x);
    for (let i = 0; i < n; i++) {
      // neighbouring loops share the crank phase, so they add almost like one signal: between linear and equal power
      const w = i === i0 ? Math.pow(1 - x2, 0.62) : i === i0 + 1 ? Math.pow(x2, 0.62) : 0;
      this.rates[i].to(eff / this.rpms[i], t, 0.012);
      this.weights[i].to(w, t, 0.018);
    }

    // ── load
    const want = this.blip > 0 ? Math.max(0.6, pedal) : pedal < 0.02 ? 0 : 0.18 + 0.82 * pedal;
    this.load = damp(this.load, want, want > this.load ? 26 : 15, dt);
    const L = this.load, revs = clamp01((rpm - CAR.idle) / (CAR.redline - CAR.idle));
    this.on.to(Math.pow(L, 0.8), t, 0.015);
    this.off.to(Math.pow(1 - L, 0.7) * (1 + 0.25 * smoothstep(1.6, 0.2, this.liftT)), t, 0.02);
    const body = M.gain * near * share * alive * (0.82 + 0.18 * revs) * (1 - 0.25 * idle);
    this.out.to(body, t, heard ? 0.03 : 0.05);
    const cutF = heard ? Math.min(M.cut, airCut(heard.dist * 0.8) * (heard.tail > 0 ? 1 : 0.8)) : M.cut;
    this.low.to(M.low + 5 * clamp(heft - 1, -0.6, 0.9), t, 0.05); this.mid.to(M.mid + (L > 0.9 ? 0.8 : 0), t, 0.08); this.midF.to(M.midF, t, 0.08); this.top.to(lerp(cutF * 0.62, cutF, L), t, 0.03);
    const pan = clamp(basePan + (heard ? heard.pan * 0.85 : 0), -1, 1);
    this.panE.to(pan, t, 0.03); this.panS.to(pan, t, 0.03);

    // ── limiters
    const revLim = alive && rpm > CAR.redline * 0.985 && pedal > 0.4 && c.shiftT > 0.12;
    const inLane = pitLimit > 0 && (c.pit.phase === 'lane' || c.pit.phase === 'exit' || c.pit.phase === 'entry') && u > pitLimit - 2.2 && u < pitLimit + 1.2;
    this.limRev.set(revLim ? 0.8 : 0, 1, t, 0.006); this.limPit.set(inLane ? 0.85 : 0, 1, t, 0.02);

    // ── turbo, electric machine, final drive
    this.spool = damp(this.spool, clamp01(0.12 + L * (0.35 + 0.55 * revs) + (c.boosting ? 0.12 : 0)), L > this.spool ? 4.2 : 1.7, dt);
    const S = this.spool;
    this.turbo.set(LAYERS.turbo * M.turbo * (0.12 + S * S * 1.1), ((2300 + 4700 * S) / REF.turbo) * dop, t, 0.05);
    const harvest = c.brake > 0.1 && u > 14 ? 0.35 + 0.65 * c.brake : pedal < 0.1 && u > 22 ? 0.35 : 0;
    this.mgu.set((c.boosting ? LAYERS.mguBoost : LAYERS.mguHarvest * harvest) * M.mgu, ((c.boosting ? 620 + 15.5 * u : 380 + 13 * u) / REF.mgu) * dop, t, 0.045);
    this.gearL.set(LAYERS.gear * M.gear * Math.pow(Math.min(1, u / 85), 1.2) * (0.62 + 0.38 * L), Math.max(0.12, (190 + 20.5 * u) / REF.gear) * dop, t, 0.04);
    this.pops(dt, rpm, L, near, t);

    this.road(c, dt, M, near, dop, weather, t, held);
    this.pit(c, dt, near, pan, t);
  }

  private upshift(t: number, near: number, gain: number) {
    const g = this.cut.gain;
    // timed by hand to the last lamp: the drive never breaks, only a hard dry crack
    if (this.car?.shiftGrade === 'clean') {
      g.setTargetAtTime(0.55, t, 0.002); g.setTargetAtTime(1.22, t + 0.016, 0.004); g.setTargetAtTime(1, t + 0.07, 0.03);
      this.shots.play(`crack${(Math.random() * 3) | 0}`, this.engineOut, { gain: 0.46 * near * gain * (0.55 + 0.45 * this.load), rate: 1.12 + Math.random() * 0.06, at: t + 0.004 });
      return;
    }
    // ignition cut 35 ms, then the charge lights again
    g.setTargetAtTime(0.14, t, 0.0025); g.setTargetAtTime(1.16, t + 0.034, 0.005); g.setTargetAtTime(1, t + 0.075, 0.03);
    this.shots.play(`crack${(Math.random() * 3) | 0}`, this.engineOut, { gain: 0.34 * near * gain * (0.55 + 0.45 * this.load), rate: 0.94 + Math.random() * 0.12, at: t + 0.012 });
  }
  private downshift(t: number, near: number, pedal: number) {
    if (pedal < 0.5) this.blip = 0.085;
    const g = this.cut.gain;
    g.setTargetAtTime(0.4, t, 0.003); g.setTargetAtTime(1.12, t + 0.022, 0.006); g.setTargetAtTime(1, t + 0.09, 0.03);
    this.shots.play('clunk', this.engineOut, { gain: 0.3 * near, rate: 0.95 + Math.random() * 0.1, at: t });
    if (Math.random() < 0.62) this.shots.play(`pop${(Math.random() * 4) | 0}`, this.engineOut, { gain: (0.14 + Math.random() * 0.16) * near, rate: 0.9 + Math.random() * 0.3, at: t + 0.05 + Math.random() * 0.05 });
  }
  /** unburnt fuel crackling on the overrun, thickest right after lifting at high revs */
  private pops(dt: number, rpm: number, load: number, near: number, t: number) {
    if (load > 0.12 || rpm < 7000 || !this.car || this.car.speed < 12) return;
    const rate = 13 * smoothstep(7000, 11500, rpm) * Math.exp(-this.liftT / 0.7) + 1.1;
    this.popT -= dt * rate;
    if (this.popT <= 0) {
      this.popT = -Math.log(1 - Math.random() * 0.98);
      this.shots.play(`pop${(Math.random() * 4) | 0}`, this.engineOut, { gain: (0.06 + 0.2 * Math.random() * Math.random()) * near, rate: 0.85 + Math.random() * 0.5, at: t + Math.random() * 0.02 });
    }
  }

  private road(c: CarState, dt: number, M: Mix, near: number, dop: number, w: WeatherState, t: number, held: boolean) {
    // hills: a tyre that is pressed into the road roars, one that hardly touches it falls silent and leaves the wind
    const heft = clamp((c.press[0] + c.press[1]) / 2, 0, 2.2), light = clamp01(1 - heft), deep = smoothstep(1.18, 1.8, heft);
    const v = c.speed, tyre = LAYERS, gT = M.tyre * near * (heft < 1 ? 0.2 + 0.8 * heft : 1 + 0.35 * deep), q = Math.min(1.25, v / 88), move = smoothstep(4, 16, v);
    let kerb = 0, gravel = 0, grass = 0, hard = 0;
    for (let i = 0; i < 4; i++) { const s = c.surf[i]; if (s === Surface.Kerb) kerb++; else if (s === Surface.Gravel) gravel++; else if (s === Surface.Grass) grass++; else hard++; }
    const wet = lerp(w.wetLine, w.wet, 0.5), dry = 1 - 0.82 * smoothstep(0.05, 0.4, wet), grip = clamp01((hard + kerb) / 4);
    // sliding: front and rear differ in pitch; locking has its own harsher voice
    const front = Math.max(c.slip[0], c.slip[1]), rear = Math.max(c.slip[2], c.slip[3]), lockA = Math.max(c.lock[0], c.lock[1]);
    const slide = clamp01(Math.max(front, rear) - lockA * 0.8), sq = Math.pow(smoothstep(0.03, 0.75, slide), 0.8) * dry * grip * move;
    this.squeal.set(tyre.squeal * sq * gT, (0.86 + 0.16 * slide + 0.1 * Math.min(1, v / 60) - (rear > front ? 0.12 : 0) - 0.16 * c.spin) * dop, t, 0.04);
    const lk = smoothstep(0.1, 0.6, lockA) * dry * grip * move;
    this.lock.set(tyre.lock * lk * gT, (0.8 + 0.28 * Math.min(1, v / 70)) * dop, t, 0.025);
    // at the limit but not over it: the tyre talks before it slides
    const maxA = CAR.mu * Math.max(0.3, c.grip) * (G + (CAR.kDown * v * v) / CAR.mass), use = clamp01(Math.hypot(c.ay, Math.min(0, c.ax) * 0.8) / maxA);
    const sc = held ? 0 : Math.max(0.85 * deep * smoothstep(25, 60, v), smoothstep(0.68, 1, use) * grip * move * (0.35 + 0.65 * Math.min(1, v / 70)));
    this.scrub.set(tyre.scrub * sc * gT * (1 - 0.3 * wet), (0.8 + 0.45 * use * Math.min(1, v / 70)) * (1 - 0.22 * deep) * dop, t, 0.06);
    const pool = (c.pool[0] + c.pool[1] + c.pool[2] + c.pool[3]) / 4;
    this.spray.set(tyre.spray * smoothstep(0.06, 0.6, wet) * (1 + 0.9 * pool) * Math.pow(q, 1.25) * gT, (0.72 + 0.4 * q) * dop, t, 0.09);
    // surfaces
    this.kerb.set(kerb ? tyre.kerb * (0.55 + 0.2 * kerb) * smoothstep(3, 25, v) * M.body * near : 0, clamp(v / REF.kerb, 0.15, 1.7) * dop, t, 0.016);
    // loose ground: how it is driven over matters more than what it is. Rolling is a rumble, speed is blades and flying stones, a sliding or spinning wheel tears, and wet earth smacks
    const work = clamp01(Math.max(slide, lockA * smoothstep(1, 6, v), c.spin)), fast = Math.min(1, v / 55), go = Math.max(smoothstep(1, 18, v), 0.8 * c.spin), body = M.body * near, soft = grass + gravel, soak = smoothstep(0.12, 0.5, w.wet);
    this.gravel.set(gravel ? tyre.gravel * (0.5 + 0.125 * gravel) * go * (0.62 + 0.38 * Math.max(fast, work)) * body : 0, (0.62 + 0.42 * fast + 0.2 * work) * dop, t, 0.03);
    this.grass.set(grass ? tyre.grass * (0.5 + 0.125 * grass) * smoothstep(1, 22, v) * (0.7 + 0.3 * fast) * body : 0, (0.62 + 0.6 * fast) * dop, t, 0.03);
    this.swish.set(grass ? tyre.swish * (0.4 + 0.15 * grass) * smoothstep(14, 52, v) * (1 - 0.6 * soak) * body : 0, (0.75 + 0.4 * fast) * dop, t, 0.04);
    this.tear.set(soft && work > 0.05 ? tyre.tear * (0.4 + 0.15 * soft) * work * Math.max(smoothstep(1, 10, v), c.spin) * body : 0, (0.78 + 0.3 * fast + (gravel > grass ? 0.25 : 0)) * dop, t, 0.03);
    this.mud.set(soft && soak > 0 ? tyre.mud * (0.4 + 0.15 * soft) * soak * (0.35 + 0.65 * Math.max(work, fast)) * go * body : 0, (0.75 + 0.45 * fast) * dop, t, 0.04);
    // back on the road: bits on the tread and crumbs under it patter on the floor, a flat knocks once a turn
    const bits = Math.max((c.crumbs[0] + c.crumbs[1] + c.crumbs[2] + c.crumbs[3]) * 0.4 * dry, Math.max(c.dirt[0], c.dirt[1], c.dirt[2], c.dirt[3]) * (soft ? 0 : 0.9));
    this.crumbs.set(bits > 0.05 ? tyre.crumbs * Math.min(1, bits) * smoothstep(5, 32, v) * body : 0, (0.72 + 0.5 * fast) * dop, t, 0.05);
    const flat = Math.max(c.flat[0], c.flat[1], c.flat[2], c.flat[3]);
    this.flat.set(flat > 0.04 && lockA < 0.4 ? tyre.flat * Math.min(1, flat * 1.3) * smoothstep(2, 14, v) * (1 - 0.35 * smoothstep(45, 85, v)) * body : 0, clamp(v / (0.36 * 6.283) / REF.flat, 0.12, 4) * dop, t, 0.03);
    // what the crashes left behind: loose parts beat in the wind and over bumps, a hanging wing rasps along the road, a barrier grinds
    const m = c.dmg, slack = Math.pow(looseness(m), 0.6), shake = 0.2 + 0.7 * Math.pow(Math.min(1, v / 80), 1.3) + (kerb || gravel || grass ? 0.5 * smoothstep(3, 25, v) : 0) + 0.02 * Math.min(12, Math.abs(c.ay) * 0.3), bang = m.jolt > 2 ? Math.exp(-(m.joltT < 0 ? 9 : Math.max(0, this.joltAge(dt, m.joltT))) * 3.2) : 0;
    this.rattle.set(slack > 0 && !held ? tyre.rattle * slack * Math.min(1.15, (shake + 0.7 * bang) * Math.min(1, 0.25 + v / 12)) * M.body * near : 0, (0.72 + 0.5 * Math.min(1, v / 80) + 0.12 * (1 - slack)) * dop, t, 0.05);
    const l = m.part[PART.WingL], r = m.part[PART.WingR], hang = Math.max(l < 1 ? l : 0, r < 1 ? r : 0), low = smoothstep(0.35, 0.8, hang) * smoothstep(4, 40, v);
    this.drag.set(low > 0 ? tyre.drag * low * M.body * near * (1 - 0.4 * wet) : 0, (0.62 + 0.6 * Math.min(1, v / 75)) * dop, t, 0.05);
    const plank = 0.34 * smoothstep(1.32, 1.8, heft) * smoothstep(42, 62, v) * (1 - 0.6 * wet);
    this.grind.set(m.rub > 0 && v > 3 ? tyre.grind * (0.3 + 0.7 * m.rub) * smoothstep(3, 14, v) * M.body * near : tyre.grind * plank * M.body * near, (0.6 + 0.62 * Math.min(1, v / 65)) * dop, t, m.rub > 0 ? 0.02 : 0.07);
    // the wing: a rush of air as it lies down, a dull latch as it shuts by itself
    if (c.drsOpen !== this.wing) {
      this.wing = c.drsOpen;
      if (this.wing) { this.shots.play('ui:sweep', this.sfxOut, { gain: 0.9 * near, rate: 1.3, at: t, keep: true }); this.shots.play('clunk', this.sfxOut, { gain: 0.3 * near, rate: 1.5, at: t }); }
      else if (!held && v > 8) { this.shots.play('ui:sweep', this.sfxOut, { gain: 0.6 * near, rate: 0.72, at: t, keep: true }); this.shots.play('clunk', this.sfxOut, { gain: 0.5 * near, rate: 0.8, at: t + 0.06 }); }
    }
    // air
    this.wind.set(tyre.wind * M.wind * q * q * (c.drsOpen ? 1.08 : 1) * (1 - 0.35 * c.tow) * (1 + 0.45 * light), 0.62 + 0.62 * q, t, 0.08);
    this.buffet.set(M.wind > 0 ? tyre.buffet * M.wind * Math.max(c.tow * 0.8, c.dirty, 0.7 * light) * q * q : 0, 0.8 + 0.4 * q, t, 0.1);
    // skid blocks touching down where the road rises under a car at speed
    const comp = dt > 0 ? ((c.roadPitch - this.slope) / dt) * v : 0; this.slope = c.roadPitch;
    this.scrapeT -= dt;
    // the bottom of a dip: springs home, floor on the road. Once per dip, as hard as it was
    if (heft > 1.3 && !this.sunk && v > 30 && !held) { this.sunk = true; this.shots.play('bottom', this.sfxOut, { gain: Math.min(0.75, 0.2 + 0.75 * (heft - 1.2)) * M.body * near, rate: 0.62 + 0.12 * Math.random(), at: t }); } else if (heft < 1.1) this.sunk = false;
    if (this.scrapeT <= 0 && v > 52 && !held && (comp > 7 || (kerb > 1 && v > 60)) && Math.random() < 0.5) {
      this.scrapeT = 0.25 + Math.random() * 0.8;
      this.shots.play('bottom', this.sfxOut, { gain: (0.1 + 0.14 * Math.random()) * M.body * near, rate: 0.85 + Math.random() * 0.4 });
    }
  }

  /** seconds since the blow that happened at race time `at` */
  private joltAt = -1; private joltT = 9;
  private joltAge(dt: number, at: number) { if (at !== this.joltAt) { this.joltAt = at; this.joltT = 0; } else this.joltT += dt; return this.joltT; }

  /** the crew: jack, four guns off, four wheels, four guns on, drop */
  private pit(c: CarState, dt: number, near: number, pan: number, t: number) {
    if (c.pit.phase !== 'box') { this.boxT = -1; return; }
    if (this.boxT < 0) { this.boxT = 0; this.boxStep = 0; }
    this.boxT += dt;
    const total = Math.max(1.6, c.pit.total || 2.3), S = this.mix.sfx, side = (k: number) => clamp(pan + [-0.55, 0.5, -0.35, 0.6][k], -1, 1);
    const plan = PIT_PLAN;
    while (this.boxStep < plan.length) {
      const p = plan[this.boxStep], at = p.end ? total - p.t : p.t < 0.6 ? p.t : lerp(0.6, total - 0.3, (p.t - 0.6) / 1.4);
      if (this.boxT < at) break;
      this.shots.play(p.s, S, { gain: p.g * near, rate: 0.93 + Math.random() * 0.14, pan: p.w < 0 ? pan : side(p.w), at: t, keep: true });
      this.boxStep++;
    }
  }

  /** nodes the audio thread is really computing for this car */
  get activeNodes() { let n = 0; for (const l of this.layers()) if (l.running) n += 2; return n + 10 + this.srcs.length * 2; }
  mute(t: number) { this.out.to(0, t, 0.06); for (const l of this.layers()) l.set(0, 1, t, 0.05); }
  private layers() { return [this.turbo, this.gearL, this.mgu, this.wind, this.buffet, this.squeal, this.lock, this.scrub, this.spray, this.kerb, this.gravel, this.grass, this.swish, this.tear, this.mud, this.crumbs, this.flat, this.rattle, this.drag, this.grind, this.limRev, this.limPit]; }
  dispose() {
    for (const s of this.srcs) { s.stop(); s.disconnect(); stats.sources--; }
    for (const l of this.layers()) l.dispose();
    for (const n of this.nodes) n.disconnect();
    this.srcs = [];
  }
}

const PIT_PLAN: { t: number; s: string; g: number; w: number; end?: boolean }[] = [
  { t: 0.02, s: 'jackUp', g: 0.4, w: -1 },
  { t: 0.08, s: 'gunOff', g: 0.55, w: 0 }, { t: 0.19, s: 'gunOff', g: 0.5, w: 1 }, { t: 0.33, s: 'gunOff', g: 0.45, w: 2 }, { t: 0.47, s: 'gunOff', g: 0.45, w: 3 },
  { t: 0.7, s: 'tyreThump', g: 0.4, w: 0 }, { t: 0.82, s: 'tyreThump', g: 0.36, w: 3 }, { t: 0.95, s: 'tyreThump', g: 0.36, w: 1 }, { t: 1.08, s: 'tyreThump', g: 0.32, w: 2 },
  { t: 1.14, s: 'gunOn', g: 0.6, w: 0 }, { t: 1.29, s: 'gunOn', g: 0.52, w: 1 }, { t: 1.47, s: 'gunOn', g: 0.47, w: 3 }, { t: 1.66, s: 'gunOn', g: 0.52, w: 2 },
  { t: 0.1, s: 'jackDrop', g: 0.7, w: -1, end: true },
];
