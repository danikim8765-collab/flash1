/**
 * Effects lab. ?scene=start|lock|wet|wetside|sparks|skid|gravel|grass|hit|confetti|rain  &c=circuit &w=weather &q=tier
 * &t=seconds to run before the shot  &real=1 uses the real engine and cars when they exist
 */
import * as THREE from 'three';
import { devSession, qs } from './harness';
import { RaceFx, type FxWorld } from '../src/render/fx';
import { Engine, type ViewSpec } from '../src/render/engine/engine';
import { CarFleet } from '../src/render/car';
import type { Settings } from '../src/core/types';
import { FOG } from '../src/render/engine/shared';
import type { CarState, QualityTier } from '../src/core/types';
import { blankSample, type Track } from '../src/track/track';
import { clamp, damp } from '../src/core/math';
import { spotOf, wallTouch } from '../src/sim/damage';

const scene = qs.get('scene') ?? 'start', tier = (qs.get('q') ?? 'medium') as QualityTier;
const canvas = document.getElementById('c') as HTMLCanvasElement, info = document.getElementById('i')!;
const wetScene = /^(wet|rain)/.test(scene);
if (!qs.get('w') && wetScene) qs.set('w', scene === 'rain' ? 'rain' : 'storm');
if (!qs.get('c') && scene === 'sparks') qs.set('c', 'hanbit');
const { track, session, skip } = devSession();
const W = window as unknown as Record<string, unknown>;

let S = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 4000);
const night = track.def.night;

// ── stand-ins
interface Stage { world: FxWorld; renderer: THREE.WebGLRenderer; draw(): void; cars(): void }
/** the real thing; ?split=1 adds a second view that chases another car */
async function real(focusOf: () => number, hook: { fx: RaceFx | null }): Promise<Stage> {
  const settings: Settings = {
    quality: tier, spec: null, renderScale: 1, dynamicRes: false, targetFps: 60, shadows: true, postfx: true, motionBlur: +(qs.get('blur') ?? 0.4), cameraShake: 0, fov: 70,
    master: 0, engine: 0, sfx: 0, ambience: 0, music: 0, radioVoice: false, units: 'kmh', racingLine: 'off', hud: 'off', splitDir: 'horizontal',
    assists: { steer: 1, abs: true, tc: 2, stability: 1, autoGear: true, guide: 0, autoGas: false, autoBrake: false, autoDrs: true }, keySteer: 1, steerBy: 'keys', touchSteer: 'bar', mouseSteer: 1, difficulty: 1,
  };
  const eng = new Engine(canvas, settings); eng.lockScale = 1; S = eng.scene;
  const split = qs.has('split'); if (split) eng.setSplit(2);
  const world = await eng.loadWorld(track); if (split) eng.setSplit(2);
  const fleet = new CarFleet(S, session.cars, eng.tier), cam2 = new THREE.PerspectiveCamera(66, 1, 0.1, 4000), at = [new THREE.Vector3(), new THREE.Vector3()];
  const views: ViewSpec[] = [{ camera: cam, rect: { x: 0, y: 0, w: 1, h: split ? 0.5 : 1 }, focusCar: 0, speed: 0, wetLens: 0 }];
  if (split) views.push({ camera: cam2, rect: { x: 0, y: 0.5, w: 1, h: 0.5 }, focusCar: 0, speed: 0, wetLens: 0 });
  eng.beforeView.add((c, v, i) => { fleet.prepareView(c, v.focusCar, 'chase'); if (!qs.has('nofx')) hook.fx?.prepareView(c, v, i); });
  const calls = { with: 0 };
  return {
    world, renderer: eng.renderer, cars() {},
    draw() {
      views[0].focusCar = focusOf(); views[0].speed = session.cars[focusOf()].speed;
      if (split) { const o = (focusOf() + 3) % session.cars.length, c = session.cars[o], a = Math.sin(c.yaw), k = Math.cos(c.yaw); cam2.position.set(c.x - a * 6.4, c.y + 2.1, c.z - k * 6.4); cam2.lookAt(c.x + a * 9, c.y + 0.9, c.z + k * 9); views[1].focusCar = o; views[1].speed = c.speed; }
      views.forEach((v, i) => { const c = session.cars[v.focusCar]; at[i].set(c.x, c.y, c.z); });
      fleet.update(1 / 60, session.weather, night); world.update(1 / 60, session.time, session.weather, split ? at : at.slice(0, 1));
      eng.render(views, 1 / 60); calls.with = eng.stats.calls;
    },
  };
}
function standIn(): Stage {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true });
  r.setSize(innerWidth, innerHeight, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = night ? 1.1 : 0.85;
  const wetK = session.weather.wet, cloudy = session.weather.cloud > 0.6;
  const haze = night ? [0.018, 0.022, 0.035] : cloudy ? [0.42, 0.46, 0.5] : [0.55, 0.66, 0.8];
  FOG.set([haze[0], haze[1], haze[2], cloudy ? 0.0022 : 0.0006, haze[0] * 1.1, haze[1] * 1.05, haze[2], 0.002, 0, 1, 0, 0]);
  S.background = new THREE.Color(haze[0], haze[1], haze[2]); S.fog = new THREE.FogExp2(0xffffff, 0.001);
  const az = (track.def.sun.azimuth * Math.PI) / 180, el = (track.def.sun.elevation * Math.PI) / 180;
  const sun = new THREE.DirectionalLight(night ? 0xdfe8ff : 0xfff0dc, night ? 1.6 : cloudy ? 0.7 : 3.4);
  sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(100);
  S.add(sun, sun.target, new THREE.HemisphereLight(night ? 0x30384a : 0xbcd4f0, 0x55504a, night ? 1.2 : cloudy ? 2.6 : 1.6));
  // road + verge ribbon
  const strip = (d0: (i: number) => number, d1: (i: number) => number, col: number, lift: number, rough = 1) => {
    const n = track.n, p = new Float32Array(n * 6), sm = blankSample(), idx: number[] = [];
    for (let i = 0; i < n; i++) { let q = track.at(i * track.ds, d0(i), sm); p.set([q.x, q.y + lift, q.z], i * 6); q = track.at(i * track.ds, d1(i), sm); p.set([q.x, q.y + lift, q.z], i * 6 + 3); const a = i * 2, b = ((i + 1) % n) * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    S.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: rough, side: THREE.DoubleSide })));
  };
  const theme = track.def.theme, grass = theme === 'desert' ? 0x9a7a4e : theme === 'city' ? 0x3a3a3a : 0x47602c;
  strip((i) => Math.min(track.wallL[i] + 60, track.kappa[i] > 1e-4 ? 0.8 / track.kappa[i] : 999), (i) => -Math.min(track.wallR[i] + 60, track.kappa[i] < -1e-4 ? -0.8 / track.kappa[i] : 999), grass, -0.06);
  const runs = (i: number, s: number) => (s > 0 ? track.runL[i] : track.runR[i]) === 4;
  strip((i) => (runs(i, 1) ? track.wallL[i] : track.hw[i]), (i) => track.hw[i], 0xb3a184, -0.04);
  strip((i) => -track.hw[i], (i) => (runs(i, -1) ? -track.wallR[i] : -track.hw[i]), 0xb3a184, -0.04);
  strip((i) => track.hw[i], (i) => -track.hw[i], wetK > 0.2 ? 0x1b1d20 : 0x3b3c3f, 0, wetK > 0.2 ? 0.35 : 0.95);
  strip((i) => track.hw[i], (i) => track.hw[i] - 0.16, 0xe8e8e8, 0.006); strip((i) => -track.hw[i] + 0.16, (i) => -track.hw[i], 0xe8e8e8, 0.006);
  strip((i) => track.hw[i] + track.kerbL[i], (i) => track.hw[i], 0xb03028, 0.004); strip((i) => -track.hw[i], (i) => -track.hw[i] - track.kerbR[i], 0xb03028, 0.004);
  // box cars
  const parts: [number, number, number, number, number, number, 0 | 1][] = [[0.75, 0.42, 4.6, 0, 0.42, 0.3, 0], [1.5, 0.35, 1.7, 0, 0.35, -0.5, 0], [0.32, 0.5, 1.5, 0, 0.75, -0.9, 0], [1.9, 0.06, 0.5, 0, 0.16, 2.7, 1], [1.0, 0.35, 0.35, 0, 0.88, -2.1, 1], [0.3, 0.72, 0.72, 0.82, 0.36, 1.95, 1], [0.3, 0.72, 0.72, -0.82, 0.36, 1.95, 1], [0.4, 0.72, 0.72, 0.78, 0.36, -1.55, 1], [0.4, 0.72, 0.72, -0.78, 0.36, -1.55, 1]];
  const groups = session.cars.map((c) => {
    const g = new THREE.Group(); g.rotation.order = 'YXZ';
    for (const [w, h, l, x, y, z, dark] of parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshStandardMaterial({ color: dark ? 0x121214 : c.team.primary, roughness: 0.45 })); m.position.set(x, y, z); g.add(m); }
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.03), new THREE.MeshBasicMaterial({ color: new THREE.Color(12, 0.4, 0.3) })); lamp.position.set(0, 0.36, -2.36); g.add(lamp);
    S.add(g); return g;
  });
  return {
    world: { sun }, renderer: r,
    cars() { session.cars.forEach((c, i) => { const g = groups[i]; g.position.set(c.x, c.y, c.z); g.rotation.set(-c.roadPitch, c.yaw, -c.roadRoll); }); },
    draw() { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); r.info.reset(); r.render(S, cam); },
  };
}

// ── cameras
const look = new THREE.Vector3(), smp = blankSample();
function chase(c: CarState, back = 6.4, up = 2.15, dt = 0) {
  void dt;
  const s = Math.sin(c.yaw), k = Math.cos(c.yaw);
  cam.position.set(c.x - s * back, c.y + up, c.z - k * back);
  look.set(c.x + s * 9, c.y + 0.9, c.z + k * 9); cam.lookAt(look);
}
/** a fixed trackside camera that follows a car */
function trackside(s: number, d: number, h: number, c: CarState, fov: number) {
  const p = track.at(s, d, smp); cam.position.set(p.x, p.y + h, p.z); cam.fov = fov; look.set(c.x, c.y + 0.8, c.z); cam.lookAt(look);
}

async function main() {
  const T = (d: number) => +(qs.get('t') ?? d);
  const id = +(qs.get('car') ?? -1);
  let focus = 0;
  const hook: { fx: RaceFx | null } = { fx: null };
  const st = qs.get('real') === '0' ? standIn() : await real(() => focus, hook);
  const fx = (hook.fx = new RaceFx(S, track, session.cars, tier, st.world));
  let aim: () => void = () => {};
  const pick = (score: (c: CarState) => number) => { let b = 0, bs = -1e9; session.cars.forEach((c, i) => { const v = score(c); if (v > bs) { bs = v; b = i; } }); return b; };
  const DT = 1 / 60;
  let each: (k: number) => void = () => {};
  let run = 2.5;

  if (scene === 'start') { skip(2.2 + 4.75 + 2.6 - T(0) * 0); run = T(2.6); focus = 11; const v = qs.get('v') ?? 'front'; aim = () => { const c = session.cars[focus]; if (v === 'front') { trackside(42, 5.2, 3.4, session.cars[2], 48); } else if (v === 'low') trackside(8, -9.2, 1.1, session.cars[5], 58); else chase(c); }; }
  else if (scene === 'lock') { skip(38); focus = id < 0 ? 0 : id; run = T(0.55); let n = 0; while (n++ < 4000 && !(session.cars[focus].speed > 74 && session.cars[focus].brake < 0.05 && track.nextCorner(session.cars[focus].s) && nearBrake(track, session.cars[focus].s))) session.step(1 / 120); each = (k) => { const c = session.cars[focus]; const a = clamp(k * DT * 6, 0, 1); c.lock[0] = 0.85 * a; c.slip[0] = 0.95 * a; c.slip[1] = 0.6 * a; c.brake = a; }; const v = qs.get('v') ?? 'chase'; const s0 = session.cars[focus].s; aim = () => { const c = session.cars[focus]; if (v === 'chase') chase(c); else trackside(s0 + 60, 8, 1.2, c, 40); }; }
  else if (scene === 'wet') {
    skip(T(40)); run = 2.6; const vmin = +(qs.get('kmh') ?? 270) / 3.6; let n = 0;
    const ok = () => session.cars.findIndex((c) => c.speed > vmin && ahead(c));
    // find somebody flat out behind another car, then rewind is impossible: just let it run into the shot
    while (n++ < 40000 && (focus = ok()) < 0) session.step(1 / 120);
    run = 1.6; aim = () => chase(session.cars[focus]); }
  else if (scene === 'wetside') { skip(T(40)); { let n = 0; while (n++ < 40000 && (focus = session.cars.findIndex((c) => c.speed > 72 && ahead(c) && session.cars.some((o) => o.dist < c.dist - 10 && o.dist > c.dist - 60))) < 0) session.step(1 / 120); } run = 1.8; const c0 = session.cars[focus], s1 = c0.s + c0.speed * 1.8 + 34; const v = qs.get('v') ?? 'front'; aim = () => trackside(v === 'back' ? s1 - 70 : s1, v === 'pan' ? 13 : 8.5, v === 'pan' ? 1.6 : 2.6, session.cars[focus], v === 'pan' ? 50 : 34); }
  else if (scene === 'rain') { skip(T(40)); focus = id < 0 ? 12 : id; run = 1.2; const v = qs.get('v') ?? 'chase'; aim = () => { const c = session.cars[focus]; if (v === 'still') trackside(c.s + 40, 9, 1.8, c, 50); else chase(c); }; }
  else if (scene === 'sparks') { skip(T(40)); focus = id < 0 ? pick((c) => c.speed) : id; run = 0.8; each = () => { (fx as unknown as { cf: { hot: number }[] }).cf[focus].hot = 1; }; const v = qs.get('v') ?? 'side', c0 = session.cars[focus], s1 = c0.s + c0.speed * 0.8; aim = () => { const c = session.cars[focus]; if (v === 'side') trackside(s1 - 14, 9.5, 1.0, c, 55); else if (v === 'front') trackside(s1 + 16, 4, 1.0, c, 50); else chase(c); }; }
  else if (scene === 'skid') {
    skip(6); const cr = track.corners[0]; focus = 0; let n = 0;
    while (n++ < 40000 && !(session.cars.filter((c) => c.lap === 0 && c.s > cr.s0 - 110 && c.s < cr.s1).length > 2)) session.step(1 / 120);
    run = T(5); each = () => { for (const c of session.cars) { const x = c.s - (cr.s0 - 70); if (x > 0 && x < 60 && c.id % 3 === 0) { c.lock[0] = 0.8; c.slip[0] = 0.8; c.slip[1] = 0.4; } if (c.s > cr.apex + 2 && c.s < cr.apex + 60 && c.id % 2 === 0) { c.slip[2] = 0.75; c.slip[3] = 0.6; } } };
    aim = () => { const back = qs.get('v') === 'exit', p = track.at(back ? cr.apex - 8 : cr.s0 - 84, back ? 0 : 1.5, smp); cam.position.set(p.x, p.y + 3.4, p.z); const q = track.at(back ? cr.apex + 24 : cr.s0 - 30, 0, smp); look.set(q.x, q.y, q.z); cam.lookAt(look); };
  }
  else if (scene === 'gravel' || scene === 'grass') {
    skip(30); focus = 4; run = T(1.3); const c = session.cars[focus], cr = track.corners.find((q) => (q.dir > 0 ? track.runR : track.runL)[track.idx(q.s0 + 20)] === (scene === 'gravel' ? 4 : 3)) ?? track.corners[0];
    const v = session.vehicles[focus], side = -cr.dir, i0 = track.idx(scene === 'gravel' ? cr.s0 + 6 : cr.s0 - 130), dd = (track.hw[i0] + (scene === 'gravel' ? 7 : 5)) * side;
    v.place(track, i0 * track.ds - 40, dd * 0.75, 46); each = () => { const d = track.at(c.s, 0, smp); void d; for (let j = 0; j < 4; j++) c.surf[j] = scene === 'gravel' ? 4 : 3; c.slip[2] = c.slip[3] = 0.6; c.speed = Math.max(c.speed, 26); };
    const w = qs.get('v') ?? 'side'; aim = () => { if (w === 'side') { const sx = Math.sin(c.yaw), k = Math.cos(c.yaw), sg = cr.dir; cam.position.set(c.x + sx * 6 + k * 7 * sg, c.y + 1.3, c.z + k * 6 - sx * 7 * sg); look.set(c.x - sx * 4, c.y + 0.9, c.z - k * 4); cam.lookAt(look); } else chase(c); };
  }
  else if (scene === 'hit') { skip(40); focus = id < 0 ? pick((c) => c.speed) : id; run = T(0.22); each = (k) => { const c = session.cars[focus]; if (k % 4 === 0 && k < 12) { const a = wallTouch(c, -Math.cos(c.yaw), Math.sin(c.yaw), 0); fx.crash({ force: +(qs.get('f') ?? 11), slide: c.speed, ...spotOf(a), a, b: null, rub: false }); } }; const c0 = session.cars[focus], s1 = c0.s + c0.speed * run; aim = () => trackside(s1 + 12, -5, 1.5, session.cars[focus], 55); }
  else if (scene === 'vortex') { skip(T(40)); let n = 0; session.weather.cloud = 1; while (n++ < 40000 && (focus = session.cars.findIndex((c) => c.speed > 58 && Math.abs(c.ay) > 30)) < 0) session.step(1 / 120); run = 0.3; each = () => { session.cars[focus].ay = 38; (session.weather as { cloud: number }).cloud = 1; (session.weather as { rain: number }).rain = Math.max(session.weather.rain, +(qs.get('hum') ?? 0.4)); }; aim = () => chase(session.cars[focus], 5.5, 1.9); }
  else if (scene === 'flame') { skip(T(40)); focus = 3; run = 0.5; aim = () => { const c = session.cars[focus], sx = Math.sin(c.yaw), k = Math.cos(c.yaw); cam.position.set(c.x - sx * 5 + k * 2.4, c.y + 1, c.z - k * 5 - sx * 2.4); look.set(c.x, c.y + 0.5, c.z); cam.lookAt(look); }; each = () => { const f = (fx as unknown as { cf: { gear: number }[] }).cf[focus]; f.gear = session.cars[focus].gear + 1; }; }
  else if (scene === 'confetti') { skip(1); run = T(1.6); focus = 0; each = (k) => { if (k === 0) for (const d of [-6, 6]) { const p = track.at(-20, d, smp); fx.confetti(p.x, p.y + 1, p.z); } }; aim = () => { const p = track.at(-38, 0, smp); cam.position.set(p.x, p.y + 1.8, p.z); const q = track.at(-8, 0, smp); look.set(q.x, q.y + 4, q.z); cam.lookAt(look); }; }

  let cpu = 0, frames = 0;
  const frame = (k: number) => {
    session.update(DT); each(k);
    st.cars(); aim();
    const a = performance.now(); fx.update(DT, session.time, session.weather); cpu += performance.now() - a; frames++;
    fx.prepareView(cam, { focusCar: focus, speed: session.cars[focus].speed }, 0);
  };
  const N = Math.round(run / DT); for (let k = 0; k < N; k++) frame(k);
  const layer = S.getObjectByName('fx')!; layer.visible = false; st.draw(); const callsOff = st.renderer.info.render.calls; layer.visible = true;
  st.draw(); st.draw();
  // average number of particle layers per pixel (coverage meter)
  let over = 0;
  if (!qs.has('noover')) {
    const g = S.getObjectByName('fx-particles') as THREE.Mesh, m = g.material as THREE.ShaderMaterial;
    const flat = m.clone(); flat.uniforms = m.uniforms; flat.fragmentShader = 'void main(){ gl_FragColor = vec4(1.0 / 128.0); }'; flat.blendDst = THREE.OneFactor; flat.needsUpdate = true;
    const rt = new THREE.WebGLRenderTarget(320, 180, { type: THREE.HalfFloatType }), only = new THREE.Scene(), par = g.parent!; const buf = new Uint16Array(320 * 180 * 4);
    only.add(g); g.material = flat; st.renderer.setRenderTarget(rt); st.renderer.setClearColor(0, 0); st.renderer.clear(); st.renderer.render(only, cam);
    st.renderer.readRenderTargetPixels(rt, 0, 0, 320, 180, buf); for (let i = 0; i < buf.length; i += 4) over += THREE.DataUtils.fromHalfFloat(buf[i]); over = (over * 128) / (320 * 180);
    st.renderer.setRenderTarget(null); g.material = m; par.add(g); st.draw();
  }
  const c = session.cars[focus], q = fx.stats;
  info.textContent = `${scene} ${tier} car ${focus} ${(c.speed * 3.6).toFixed(0)}km/h wet ${session.weather.wet.toFixed(2)}/${session.weather.wetLine.toFixed(2)} rain ${session.weather.rain.toFixed(2)} | parts ${q.parts} sparks ${q.sparks} skids ${q.skids} rain ${q.rain} scale ${q.scale.toFixed(2)} dem ${q.demand.toFixed(0)}/s | cpu ${(cpu / frames).toFixed(3)}ms | overdraw ${over.toFixed(2)} | calls ${st.renderer.info.render.calls} (${callsOff} without fx)`;
  console.log('INFO ' + info.textContent);
  /** long run: CPU cost of update() and pool pressure with every camera chasing one car */
  W.__bench = (sec = 20) => {
    const ms: number[] = [];
    for (let k = 0; k < sec * 60; k++) { session.update(DT); st.cars(); chase(session.cars[focus]); const a = performance.now(); fx.update(DT, session.time, session.weather); fx.prepareView(cam, { focusCar: focus, speed: 60 }, 0); ms.push(performance.now() - a); }
    ms.sort((a, b) => a - b); const f = (q: number) => +ms[Math.floor(ms.length * q)].toFixed(3);
    return { avg: +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(3), p50: f(0.5), p95: f(0.95), p99: f(0.99), ...fx.stats };
  };
  W.__tier = (t: QualityTier) => { fx.setTier(t); return fx.stats; };
  W.__done = () => { fx.dispose(); return { geo: st.renderer.info.memory.geometries, tex: st.renderer.info.memory.textures }; };
  W.fx = fx; W.__step = (n = 1) => { for (let k = 0; k < n; k++) frame(1000 + k); st.draw(); };
  W.__ready = true;
}
function nearBrake(t: Track, s: number) { return t.brakeZones.some((z) => { const d = z.s - s; return d > -20 && d < 30; }); }
function ahead(c: CarState) { return session.cars.some((o) => o !== c && o.dist - c.dist > 12 && o.dist - c.dist < 45); }
void damp;
main().catch((e) => { console.error(e); W.__ready = true; });
