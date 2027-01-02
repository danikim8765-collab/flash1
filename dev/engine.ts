/**
 * World-engine test page.  ?c=marea|hanbit|eisental|sarab &s=metres &cam=chase|high|top|wall|sky &wet= &line= &rain= &cloud= &q=tier
 * &full=1 real cars + scenery + fx (cars strung out ahead of the camera, s0 on the grid with &grid=1) &nofx=1
 * &split=h|v &d=lateral &yaw=deg &speed=m/s &lens=0..1 &loop=1 (keep running) &scale=0.55..1 &cars=1 (box stand-ins)
 */
import * as THREE from 'three';
import '@fontsource-variable/archivo/wght-italic.css';
import { Engine, type ViewSpec, type World } from '../src/render/engine/engine';
import { Track } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import type { CameraMode, QualityTier, Settings, WeatherState } from '../src/core/types';
import { buildScenery, type Scenery } from '../src/render/scenery';
import { CarFleet, preloadCars } from '../src/render/car';
import { RaceFx } from '../src/render/fx';
import { RaceSession } from '../src/sim/session';
import { makeRaceConfig } from '../src/sim/setup';
import { mod } from '../src/core/math';

const qs = new URLSearchParams(location.search), num = (k: string, d: number) => (qs.has(k) ? +qs.get(k)! : d);
const settings: Settings = {
  quality: 'high', spec: null, renderScale: 1, dynamicRes: false, targetFps: 60, shadows: qs.get('shadows') !== '0', postfx: true, motionBlur: num('blur', 0.6), cameraShake: 0, fov: 70,
  master: 0, engine: 0, sfx: 0, ambience: 0, music: 0, radioVoice: false, units: 'kmh', racingLine: 'off', hud: 'off', splitDir: 'horizontal',
  assists: { steer: 1, abs: true, tc: 2, stability: 1, autoGear: true, guide: 0, autoGas: false, autoBrake: false, autoDrs: true }, keySteer: 1, steerBy: 'keys', touchSteer: 'bar', mouseSteer: 1, difficulty: 1,
};
const engine = new Engine(document.getElementById('c') as HTMLCanvasElement, settings);
engine.lockScale = num('scale', 0);
const weather: WeatherState = { rain: num('rain', 0), cloud: num('cloud', num('rain', 0) > 0 ? 0.95 : 0.25), wet: num('wet', 0), wetLine: num('line', num('wet', 0) * 0.92), forecast: [], nextChange: Infinity, nextKind: 'none', windX: 2, windZ: 1 };
let track = new Track(circuitById(qs.get('c') ?? 'marea'));
let world: World;
const focus = new THREE.Vector3(), cams = [new THREE.PerspectiveCamera(70, 1, 0.25, 4000), new THREE.PerspectiveCamera(70, 1, 0.25, 4000)];
const full = qs.get('full') === '1';
let scenery: Scenery | null = null, fleet: CarFleet | null = null, fx: RaceFx | null = null, session: RaceSession | null = null;
async function stage() {
  scenery?.dispose(); fleet?.dispose(); fx?.dispose();
  scenery = await buildScenery(track, engine.tier as QualityTier, world); engine.scene.add(scenery.group); world.setLights(scenery.lights);
  session = new RaceSession(track, makeRaceConfig({ circuitId: track.def.id, laps: 5, weather: 'dry', seed: 7, players: [] }));
  await preloadCars(session.cars, engine.tier); fleet = new CarFleet(engine.scene, session.cars, engine.tier); fleet.attachTrack(track, world.street);
  if (qs.get('nofx') !== '1') fx = new RaceFx(engine.scene, track, session.cars, engine.tier, world);
}
/** onboard cameras (need &full=1): metres of own car in front of them */
const ONBOARD: Record<string, number> = { tcam: 3.7, cockpit: 3.2, nose: 1.4 }, FLIP = new THREE.Quaternion(0, 1, 0, 0);
engine.beforeView.add((cam, v, i) => { fleet?.prepareView(cam, v.focusCar, (ONBOARD[view.cam] ? view.cam : 'chase') as CameraMode); fx?.prepareView(cam, v, i); });
/** car 0 at s; the rest ahead of it (or everybody on the grid) */
function parkCars(s0: number, d0: number, speed: number) {
  if (!session) return;
  session.cars.forEach((c, i) => {
    if (qs.get('grid') === '1') return;
    const s = mod(i === 0 ? s0 : i % 5 === 4 ? s0 - 6 - i * 2 : s0 + 4 + i * 8.5, track.length), a = track.at(s, i === 0 ? d0 : track.line[track.idx(s)] * 0.7 + (i % 2 ? 1.7 : -1.7));
    c.x = a.x; c.y = a.y; c.z = a.z; c.s = s; c.d = a.d; c.ti = a.i; c.yaw = Math.atan2(a.tx, a.tz); c.roadPitch = a.slope; c.roadRoll = a.bank; c.u = c.speed = speed;
  });
}
const boxes = new THREE.Group();
if (!full && qs.get('cars') === '1') for (let i = 0; i < 6; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.8, 5), new THREE.MeshStandardMaterial({ color: [0x1238e0, 0xffc21a, 0x8c0d2c, 0x00a38d, 0xff5c12, 0xb4bdc7][i], roughness: 0.3, metalness: 0.2 }));
  m.castShadow = m.receiveShadow = true; boxes.add(m);
}
engine.scene.add(boxes);

function place(cam: THREE.PerspectiveCamera, s: number, d: number, mode: string, yawOff: number) {
  const a = track.at(s, d), yaw = Math.atan2(a.tx, a.tz) + (yawOff * Math.PI) / 180, fx = Math.sin(yaw), fz = Math.cos(yaw);
  focus.set(a.x, a.y, a.z);
  const put = (back: number, up: number, ahead: number, h: number) => { cam.position.set(a.x - fx * back, a.y + up, a.z - fz * back); cam.lookAt(a.x + fx * ahead, a.y + h, a.z + fz * ahead); };
  if (mode === 'chase') put(6.2, num('h', 1.9), 14, 0.9);
  else if (mode === 'eye') put(0, 1.0, 30, 0.9);
  else if (mode === 'high') put(40, 30, 60, 0);
  else if (mode === 'top') { cam.position.set(a.x, a.y + num('h', 70), a.z); cam.up.set(fx, 0, fz); cam.lookAt(a.x, a.y, a.z); cam.up.set(0, 1, 0); }
  else if (mode === 'wall') { const w = track.at(s, d > 0 ? 9 : -9); cam.position.set(w.x, w.y + 1.4, w.z); cam.lookAt(a.x + fx * 25, a.y, a.z + fz * 25); }
  else if (mode === 'air') put(260, 190, 300, 0);
  else if (ONBOARD[mode] && fleet) { fleet.anchor(0, mode === 'cockpit' ? 'eye' : (mode as 'tcam' | 'nose'), cam.position, cam.quaternion); cam.quaternion.multiply(FLIP); cam.near = 0.05; cam.fov = 80; }
  else put(0, 2, 30, 14);
  cam.updateMatrixWorld();
}
const view = { s: num('s', 200), d: num('d', NaN), cam: qs.get('cam') ?? 'chase', yaw: num('yaw', 0), lens: num('lens', 0), own: undefined as number | undefined };
let t = num('t', 12);
function frame(dt: number) {
  t += dt;
  const line = track.line[track.idx(view.s)], d = isNaN(view.d) ? line : view.d, split = qs.get('split');
  boxes.children.forEach((m, i) => { const a = track.at(view.s + (i === 0 ? 0 : 12 + i * 11), i % 2 ? 2.4 : -2.2), k = i === 0 ? track.at(view.s, d) : a; m.position.set(k.x, k.y + 0.5, k.z); m.rotation.y = Math.atan2(k.tx, k.tz); });
  if (!full && qs.get('cars') === '1') { world.carLightCount.value = 5; for (let i = 1; i < 6; i++) { const m = boxes.children[i].position, a = track.at(view.s + 12 + i * 11 - 2.5, i % 2 ? 2.4 : -2.2); world.carLights[i - 1].set(a.x, m.y - 0.1, a.z, 1); } }
  if (session) {
    parkCars(view.s, d, num('speed', 60));
    world.carLightCount.value = 0;
    if (weather.rain > 0.05) for (const c of session.cars.slice(1, 8)) { const n = world.carLightCount.value++; world.carLights[n].set(c.x - Math.sin(c.yaw) * 2.4, c.y + 0.35, c.z - Math.cos(c.yaw) * 2.4, 1); }
    fleet!.update(dt, weather, track.def.night); fx?.update(dt, t, weather); scenery!.update(dt, t, weather, cams[0].position);
  }
  const views: ViewSpec[] = [];
  place(cams[0], view.s, d, view.cam, view.yaw);
  const f = [focus.clone()], base = { focusCar: full ? 0 : -1, speed: num('speed', 60), wetLens: view.lens, ownCar: view.own ?? ONBOARD[view.cam] ?? 0 };
  if (split) {
    place(cams[1], view.s + 700, track.line[track.idx(view.s + 700)], view.cam, view.yaw); f.push(focus.clone());
    const h = split === 'h';
    views.push({ camera: cams[0], rect: h ? { x: 0, y: 0, w: 1, h: 0.5 } : { x: 0, y: 0, w: 0.5, h: 1 }, ...base }, { camera: cams[1], rect: h ? { x: 0, y: 0.5, w: 1, h: 0.5 } : { x: 0.5, y: 0, w: 0.5, h: 1 }, ...base });
  } else views.push({ camera: cams[0], rect: { x: 0, y: 0, w: 1, h: 1 }, ...base });
  world.update(dt, t, weather, f);
  engine.render(views, dt);
  document.getElementById('o')!.textContent = `${track.def.id} s=${view.s} ${engine.tier} calls ${engine.stats.calls} tris ${(engine.stats.triangles / 1000).toFixed(0)}k tex ${engine.renderer.info.memory.textures} geo ${engine.renderer.info.memory.geometries}`;
}
async function load(id: string) { track = new Track(circuitById(id)); world = await engine.loadWorld(track); if (full) await stage(); frame(0.016); frame(0.016); return { ...engine.renderer.info.memory, programs: engine.renderer.info.programs?.length }; }
const api = { engine, get fleet() { return fleet; }, get scenery() { return scenery; }, weather, view, frame, load, get world() { return world; }, get track() { return track; }, go(s: number, cam?: string, o: Partial<WeatherState> = {}) { view.s = s; if (cam) view.cam = cam; Object.assign(weather, o); frame(0.016); frame(0.016); return { ...engine.stats }; } };
(window as unknown as { api: typeof api }).api = api;
(async () => {
  await document.fonts.load('italic 900 40px "Archivo Variable"').catch(() => undefined);
  const t0 = performance.now();
  if (qs.get('split')) { engine.setSplit(2); settings.splitDir = qs.get('split') === 'h' ? 'horizontal' : 'vertical'; engine.applySettings(settings); }
  world = await engine.loadWorld(track);
  console.log('world ms', Math.round(performance.now() - t0), JSON.stringify(world.stats));
  if (qs.get('split')) engine.setSplit(2);
  if (full) await stage();
  frame(0.016); frame(0.016);
  (window as unknown as { __ready: boolean }).__ready = true;
  if (qs.get('loop')) { let last = performance.now(); const tick = () => { const n = performance.now(); view.s += 60 * Math.min(0.1, (n - last) / 1000); frame(Math.min(0.1, (n - last) / 1000)); last = n; requestAnimationFrame(tick); }; tick(); }
})();
