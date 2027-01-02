/**
 * Audio lab. By hand: buttons for every sound, a real race to listen to from any camera, a rev bench.
 * By machine: window.lab.render(scene) renders a scene through the real graph with an OfflineAudioContext (tools/audio-check.ts).
 */
import * as THREE from 'three';
import type { Piece } from '../src/core/types';
import { wallTouch } from '../src/sim/damage';
import { AudioEngine, type Listener } from '../src/audio/index';
import { SampleBank } from '../src/audio/bank';
import { Mixer } from '../src/audio/mixer';
import { Music } from '../src/audio/music';
import { Shots, stats } from '../src/audio/nodes';
import { RaceAudio } from '../src/audio/race';
import type { CameraMode, RaceConfig, Settings } from '../src/core/types';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { PLAYER_ASSISTS } from '../src/sim/vehicle';
import { Track } from '../src/track/track';
import { CIRCUITS, circuitById } from '../src/track/circuits';

export const settings: Settings = {
  quality: 'high', spec: null, renderScale: 1, dynamicRes: true, targetFps: 60, shadows: true, postfx: true, motionBlur: 0.5, cameraShake: 0.5, fov: 75,
  master: 0.8, engine: 0.85, sfx: 0.85, ambience: 0.7, music: 0.55, radioVoice: false, units: 'kmh', racingLine: 'corners', hud: 'full', splitDir: 'horizontal', assists: { ...PLAYER_ASSISTS }, keySteer: 1, steerBy: 'keys', touchSteer: 'bar', mouseSteer: 1, difficulty: 1,
};
const makeSession = (over: Partial<RaceConfig>) => { const c = over.circuitId ?? CIRCUITS[0].id; return new RaceSession(new Track(circuitById(c)), makeRaceConfig({ circuitId: c, laps: 5, weather: 'dry', seed: 7, players: [], ...over })); };
const mkListener = (carId: number, mode: CameraMode, pan = 0): Listener => ({ carId, mode, pan, pos: new THREE.Vector3(), forward: new THREE.Vector3(0, 0, 1) });
/** crude stand-in for the game cameras */
function place(l: Listener, s: RaceSession, tv?: { x: number; y: number; z: number }) {
  const c = s.cars[l.carId], sn = Math.sin(c.yaw), cs = Math.cos(c.yaw);
  if (tv) { l.pos.set(tv.x, tv.y, tv.z); l.forward.set(c.x - tv.x, 0, c.z - tv.z).normalize(); return; }
  const back = l.mode === 'chase' ? 6.2 : l.mode === 'far' ? 9 : 0;
  l.pos.set(c.x - sn * back, c.y + (back ? 2.2 : 0.9), c.z - cs * back); l.forward.set(sn, -0.1, cs);
}

// ───────────────────────── offline scenes
interface Scene { seconds: number; settings?: Partial<Settings>; reverb?: boolean; setup: (k: Kit) => (t: number, dt: number) => void }
const cost = { ms: 0 };
const timed = (f: () => void) => { const a = performance.now(); f(); cost.ms += performance.now() - a; };
interface Kit { ctx: OfflineAudioContext; bank: SampleBank; mix: Mixer; shots: Shots; log: Record<string, number[]> }
const FPS = 60;
const drive = (k: Kit, s: RaceSession, ls: Listener[], tv?: (t: number) => { x: number; y: number; z: number } | undefined, after?: (t: number, dt: number) => void) => {
  const race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, ls.length > 1 ? 3 : 5), log = (n: string, v: number) => (k.log[n] ??= []).push(v);
  race.applySettings(settings);
  return (t: number, dt: number) => {
    s.update(dt); for (const l of ls) place(l, s, tv?.(t)); after?.(t, dt);
    timed(() => { k.mix.keepAlive(); race.update(dt, ls); });
    const c = s.cars[ls[0].carId]; log('t', t); log('rpm', c.rpm); log('gear', c.gear); log('kmh', c.speed * 3.6); log('thr', c.throttle); log('brk', c.brake); log('slip', Math.max(...c.slip)); log('sources', stats.sources + stats.shots); log('nodes', 11 + race.activeNodes + stats.shots * 2.4);
  };
};
const solo = (mode: CameraMode, over: Partial<RaceConfig> = {}): Scene => ({ seconds: 26, setup: (k) => { const s = makeSession({ cars: 1, ...over }); s.beginStart(); while (s.lightsLit < 5) s.update(1 / 60); return drive(k, s, [mkListener(0, mode)]); } });
const scenes: Record<string, Scene> = {
  run: solo('chase'), runCockpit: solo('cockpit'), runTcam: solo('tcam'),
  wet: { ...solo('chase', { weather: 'storm' }), seconds: 20 },
  start: { seconds: 14, setup: (k) => { const s = makeSession({ cars: 20 }); s.beginStart(); while (s.lightsLit < 4) s.update(1 / 60); return drive(k, s, [mkListener(9, 'chase')]); } },
  startLoud: { seconds: 12, settings: { master: 1, engine: 1, sfx: 1, ambience: 1, music: 1 }, setup: (k) => { const s = makeSession({ cars: 20 }); s.beginStart(); while (s.lightsLit < 4) s.update(1 / 60); return drive(k, s, [mkListener(9, 'chase')]); } },
  split: { seconds: 14, setup: (k) => { const s = makeSession({ cars: 20 }); s.beginStart(); while (s.lightsLit < 4) s.update(1 / 60); return drive(k, s, [mkListener(8, 'chase', -0.45), mkListener(9, 'chase', 0.45)]); } },
  lap: { seconds: 60, setup: (k) => { const s = makeSession({ cars: 20 }); s.beginStart(); for (let i = 0; i < 60 * 20; i++) s.update(1 / 60); return drive(k, s, [mkListener(9, 'chase')]); } },
  // one car flat out past a microphone 11 m from its line
  passby: { seconds: 7, setup: (k) => {
    const s = makeSession({ cars: 1 }), v = s.vehicles[0], c = v.st, tr = s.track; s.beginStart(); while (s.phase !== 'race') s.update(1 / 60);
    const mic = tr.at(0, 0), p = { x: mic.x + mic.lx * 12, y: mic.y + 1.6, z: mic.z + mic.lz * 12 }, tx = mic.tx, tz = mic.tz, x0 = mic.x, z0 = mic.z, y0 = mic.y; let d = -300; const U = 86;
    const l = mkListener(0, 'tv'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 6);
    return (t, dt) => { d += U * dt; c.x = x0 + tx * d; c.z = z0 + tz * d; c.y = y0; c.yaw = Math.atan2(tx, tz); c.u = U; c.speed = U; c.v = 0; c.rpm = 11600; c.gear = 8; c.shiftT = 5; c.throttle = 1; c.brake = 0; place(l, s, p); k.mix.keepAlive(); race.update(dt, [l]); (k.log.d ??= []).push(d); (k.log.t ??= []).push(t); };
  } },
  // the same pass as a rival would sound from the player's parked car
  passbyRival: { seconds: 7, setup: (k) => {
    const s = makeSession({ cars: 2 }), c = s.cars[1], me = s.cars[0], tr = s.track; s.beginStart(); while (s.phase !== 'race') s.update(1 / 60);
    const m = tr.at(0, 0), tx = m.tx, tz = m.tz, x0 = m.x, z0 = m.z, y0 = m.y, lx = m.lx, lz = m.lz; let d = -300; const U = 86, l = mkListener(0, 'chase'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 6);
    return (_t, dt) => { d += U * dt; me.x = x0 + lx * 6; me.z = z0 + lz * 6; me.y = y0; me.u = me.v = me.speed = 0; me.rpm = 4200; me.throttle = 0; me.yaw = Math.atan2(tx, tz); c.x = x0 + tx * d; c.z = z0 + tz * d; c.y = y0; c.yaw = me.yaw; c.u = c.speed = U; c.v = 0; c.rpm = 11600; c.gear = 8; c.shiftT = 5; c.throttle = 1; c.brake = 0; place(l, s); k.mix.keepAlive(); race.update(dt, [l]); };
  } },
  // slow sweep at full load: exposes cross-fade dips between neighbouring loops
  sweep: { seconds: 16, reverb: false, setup: (k) => {
    const s = makeSession({ cars: 1 }), c = s.cars[0], l = mkListener(0, 'chase'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 0);
    return (t, dt) => { c.rpm = 4200 + (8350 * t) / 16; c.gear = 5; c.shiftT = 5; c.throttle = 1; c.brake = 0; c.u = c.speed = 6; place(l, s); k.mix.keepAlive(); race.update(dt, [l]); (k.log.rpm ??= []).push(c.rpm); };
  } },
  // layers one after the other at a steady 200 km/h: engine only, squeal, lock-up, scrub, kerb, gravel, grass
  layers: { seconds: 18, reverb: false, setup: (k) => {
    const s = makeSession({ cars: 1 }); s.phase = 'race'; const c = s.cars[0], l = mkListener(0, 'chase'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 0);
    return (t, dt) => {
      const p = Math.floor(t / 2), on = t % 2 > 0.5; c.rpm = 9800; c.gear = 5; c.shiftT = 5; c.throttle = 0.6; c.brake = 0; c.u = c.speed = 55; c.slip.fill(0); c.lock[0] = 0; c.surf.fill(0); c.ay = 0; c.ax = 0; c.grip = 1;
      if (on) { if (p === 1) c.slip[2] = c.slip[3] = 0.7; if (p === 2) { c.lock[0] = 0.8; c.slip[0] = c.slip[1] = 0.9; c.throttle = 0; c.brake = 1; } if (p === 3) c.ay = 33; if (p === 4) c.surf[0] = c.surf[2] = 1; if (p === 5) c.surf.fill(4); if (p === 6) c.surf.fill(3); if (p === 7) c.boosting = true; else c.boosting = false; if (p === 8) { c.u = c.speed = 90; } }
      place(l, s); k.mix.keepAlive(); race.update(dt, [l]);
    };
  } },
  pit: { seconds: 9, setup: (k) => {
    const s = makeSession({ cars: 1 }), c = s.cars[0], l = mkListener(0, 'chase'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 0); c.pit.total = 2.4;
    return (t, dt) => { c.gear = 1; c.shiftT = 5; if (t < 3) { c.pit.phase = 'lane'; c.u = c.speed = 22.1; c.rpm = 10200; c.throttle = 0.4; } else if (t < 5.4) { c.pit.phase = 'box'; c.u = c.speed = 0; c.rpm = 4200; c.throttle = 0; } else { c.pit.phase = 'exit'; c.throttle = 1; c.u = c.speed = Math.min(22.1, (t - 5.4) * 14); c.rpm = 9800; } place(l, s); k.mix.keepAlive(); race.update(dt, [l]); };
  } },
  ui: { seconds: 8, setup: (k) => { const seq = ['ui:move', 'ui:select', 'ui:back', 'ui:toggle', 'ui:error', 'ui:start']; let i = 0; return (t) => { if (i < seq.length && t >= i * 1.1 + 0.1) k.shots.play(seq[i++], k.mix.ui, { keep: true }); }; } },
  events: { seconds: 24, setup: (k) => { const seq: [string, number][] = [['light', 0.95], ['lightsOut', 1.05], ['radioOn', 0.62], ['radioOff', 0.45], ['good', 0.42], ['warn', 0.6], ['purple', 0.55], ['st:final', 0.62], ['st:win', 0.85], ['st:finish', 0.7]], at = [0, 1, 3.4, 4.4, 5.4, 6.6, 7.8, 9.2, 12.4, 18]; let i = 0; return (t) => { if (i < seq.length && t >= at[i] + 0.05) { k.shots.play(seq[i][0], k.mix.ui, { gain: seq[i][1], keep: true }); i++; } }; } },
  impacts: { seconds: 11, setup: (k) => {
    const s = makeSession({ cars: 2 }), l = mkListener(0, 'chase'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 0), F = [1, 2.5, 5, 8, 12, 17, 25]; let i = 0;
    return (t, dt) => { const c = s.cars[0]; c.u = c.speed = 12; c.rpm = 5500; c.throttle = 0.2; place(l, s); k.mix.keepAlive(); race.update(dt, [l]); if (i < F.length && t > i * 1.4 + 0.4) { const a = wallTouch(c, 0, 1, 0); s.events.emit('crash', { force: F[i++], slide: 5, x: c.x, y: c.y, z: c.z, a, b: null, rub: false }); } };
  } },
  // a hanging wing, first slow, then fast, over a kerb, along a wall; then it goes and tumbles
  loose: { seconds: 14, setup: (k) => {
    const s = makeSession({ cars: 1 }), c = s.cars[0], l = mkListener(0, 'chase'), race = new RaceAudio(k.ctx, k.bank, k.mix, k.shots, s, 0), P = c.dmg.part; let gone = 0; s.phase = 'race';
    const piece = () => ({ id: 0, car: 0, mask: 5, x: c.x, y: c.y, z: c.z, vx: 0, vy: 0, vz: 0 }) as unknown as Piece;
    return (t, dt) => {
      const p = Math.floor(t / 2); c.rpm = 7000; c.gear = 5; c.shiftT = 5; c.throttle = 0.4; c.surf.fill(0); c.dmg.rub = 0; P.fill(0); c.u = c.speed = p === 1 ? 18 : 62;
      if (p === 1 || p === 2) P[2] = P[0] = 0.3; if (p === 3) P[2] = P[0] = 0.85; if (p === 4) { P[2] = P[0] = 0.85; c.surf[0] = c.surf[2] = 1; } if (p === 5) c.dmg.rub = 0.9;
      place(l, s); k.mix.keepAlive(); race.update(dt, [l]);
      if (p === 6 && gone < 6 && t > 12.1 + gone * 0.28) { if (!gone) s.events.emit('partOff', { piece: piece(), force: 16 }); else s.events.emit('clatter', { piece: piece(), speed: 8 - gone, broken: gone === 5 }); gone++; }
    };
  } },
  menu: { seconds: 75, setup: (k) => { const m = new Music(k.ctx, k.bank, k.mix.music); m.manual = true; m.play('menu'); return () => m.pump(); } },
  results: { seconds: 28, setup: (k) => { const m = new Music(k.ctx, k.bank, k.mix.music); m.manual = true; m.play('results'); return () => m.pump(); } },
};
const bank = new SampleBank();
async function render(name: string, patch: Partial<Settings> = {}) {
  bank.start(); await bank.ready;
  const sc = scenes[name], rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil(sc.seconds * rate), rate), mix = new Mixer(ctx, bank, ctx.destination, sc.reverb !== false), k: Kit = { ctx, bank, mix, shots: new Shots(ctx, bank, 20), log: {} };
  mix.apply({ ...settings, ...sc.settings, ...patch }); mix.enableReverb();
  const base = stats.sources; let max = 0, simMs = 0; cost.ms = 0;
  const step = sc.setup(k); let last = 0;
  const frame = (t: number) => { const a = performance.now(); step(t, t - last || 1 / FPS); simMs += performance.now() - a; last = t; max = Math.max(max, stats.sources - base + stats.shots); };
  frame(0);
  for (let i = 1; i < sc.seconds * FPS; i++) { const at = (Math.round((i / FPS) * rate / 128) * 128) / rate; if (at > last && at < sc.seconds) void ctx.suspend(at).then(() => { frame(ctx.currentTime); void ctx.resume(); }); }
  const t0 = performance.now(), b = await ctx.startRendering(), ms = performance.now() - t0;
  const enc = (x: Float32Array) => { const u = new Uint8Array(x.buffer, x.byteOffset, x.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  stats.sources = 0; stats.shots = 0;
  return { rate, seconds: sc.seconds, renderMs: ms - simMs, updateMs: cost.ms || simMs, maxSources: max, log: k.log, ch: [enc(b.getChannelData(0)), enc(b.getChannelData(1))] };
}
(window as unknown as { lab: unknown }).lab = { render, scenes: Object.keys(scenes), bank, settings };

// ───────────────────────── by hand
const engine = new AudioEngine(settings), ui = document.getElementById('ui')!, out = document.getElementById('out')!;
const group = (t: string) => { const h = document.createElement('h2'); h.textContent = t; const d = document.createElement('div'); ui.append(h, d); return d; };
const btn = (d: HTMLElement, t: string, f: () => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { void engine.unlock().then(f); }; d.append(b); };
const gm = group('음악'); btn(gm, '메뉴', () => engine.music('menu')); btn(gm, '결과', () => engine.music('results')); btn(gm, '끄기', () => engine.music('none'));
const gu = group('인터페이스'); for (const k of ['move', 'select', 'back', 'toggle', 'error', 'start'] as const) btn(gu, k, () => engine.ui(k));
const gr = group('레이스 듣기'); let live: RaceSession | null = null, mode: CameraMode = 'chase', carId = 9, tvAt = { x: 0, y: 0, z: 0 };
const begin = (o: Partial<RaceConfig>, skip = 0) => { engine.music('none'); live = makeSession({ seed: (Math.random() * 1e6) | 0, ...o }); live.beginStart(); for (let i = 0; i < skip * 60; i++) live.update(1 / 60); carId = Math.min(carId, live.cars.length - 1); void engine.startRace(live); };
btn(gr, '20대 출발', () => begin({ cars: 20 })); btn(gr, '혼자 달리기', () => begin({ cars: 1 })); btn(gr, '폭풍우 레이스', () => begin({ cars: 20, weather: 'storm' }, 12)); btn(gr, '멈추기', () => { engine.stopRace(); live = null; }); btn(gr, '일시정지', () => engine.setPaused(true)); btn(gr, '계속', () => engine.setPaused(false));
const gc = group('카메라'); for (const m of ['chase', 'far', 'tcam', 'cockpit', 'nose', 'tv'] as CameraMode[]) btn(gc, m, () => { mode = m; }); btn(gc, '다른 차', () => { if (live) carId = (carId + 1) % live.cars.length; });
const gv = group('볼륨'); for (const k of ['master', 'engine', 'sfx', 'ambience', 'music'] as const) { const l = document.createElement('label'), r = document.createElement('input'); r.type = 'range'; r.min = '0'; r.max = '1'; r.step = '0.01'; r.value = String(settings[k]); r.oninput = () => { settings[k] = +r.value; engine.applySettings(settings); }; l.append(k, r); gv.append(l); }
const gx = group('라디오 음성'); btn(gx, '켜고 말하기', () => { settings.radioVoice = true; engine.applySettings(settings); live?.events.emit('radio', { player: 0, text: '비가 3분 뒤에 시작돼. 인터미디어트를 준비할게.', tone: 'warn' }); });
const L = mkListener(0, 'chase'); let last = performance.now(), ms = 0;
const loop = (now: number) => {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (live) {
    live.update(dt); const c = live.cars[carId]; L.carId = carId; L.mode = mode;
    if (mode === 'tv' && Math.hypot(c.x - tvAt.x, c.z - tvAt.z) > 170) { const p = live.track.at(c.s + 130, 13); tvAt = { x: p.x, y: p.y + 4, z: p.z }; }
    place(L, live, mode === 'tv' ? tvAt : undefined); const a = performance.now(); engine.update(dt, [L]); ms = ms * 0.95 + (performance.now() - a) * 0.05;
    out.textContent = `${c.driver.code}  ${(c.speed * 3.6).toFixed(0)} km/h  ${c.gear}단  ${c.rpm.toFixed(0)} rpm  스로틀 ${c.throttle.toFixed(2)}\nupdate ${ms.toFixed(2)} ms   ${JSON.stringify(engine.debug)}`;
  } else { engine.update(dt, []); out.textContent = JSON.stringify(engine.debug); }
};
requestAnimationFrame(loop);
(window as unknown as { engine: unknown; begin: unknown }).engine = engine; (window as unknown as { begin: unknown }).begin = begin;
(window as unknown as { live_: unknown }).live_ = () => live;
(window as unknown as { __ready: boolean }).__ready = true;
