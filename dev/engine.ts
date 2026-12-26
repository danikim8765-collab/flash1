/**
 * World-engine test page.  ?c=marea|hanbit|eisental|sarab &s=metres &cam=chase|high|top|wall|sky &wet= &line= &rain= &cloud= &q=tier
 * &split=h|v &d=lateral &yaw=deg &speed=m/s &lens=0..1 &loop=1 (keep running) &scale=0.55..1 &cars=1 (box stand-ins)
 */
import * as THREE from 'three';
import '@fontsource-variable/archivo/wght-italic.css';
import { Engine, type ViewSpec, type World } from '../src/render/engine/engine';
import { Track } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import type { Settings, WeatherState } from '../src/core/types';

const qs = new URLSearchParams(location.search), num = (k: string, d: number) => (qs.has(k) ? +qs.get(k)! : d);
const settings: Settings = {
  quality: 'high', renderScale: 1, dynamicRes: false, targetFps: 60, shadows: qs.get('shadows') !== '0', postfx: true, motionBlur: num('blur', 0.6), cameraShake: 0, fov: 70,
  master: 0, engine: 0, sfx: 0, ambience: 0, music: 0, radioVoice: false, units: 'kmh', racingLine: 'off', hud: 'off', splitDir: 'horizontal',
  assists: { steer: 1, abs: true, tc: 2, stability: 1, autoGear: true, autoBrake: false, autoDrs: true }, difficulty: 1,
};
const engine = new Engine(document.getElementById('c') as HTMLCanvasElement, settings);
engine.lockScale = num('scale', 0);
const weather: WeatherState = { rain: num('rain', 0), cloud: num('cloud', num('rain', 0) > 0 ? 0.95 : 0.25), wet: num('wet', 0), wetLine: num('line', num('wet', 0) * 0.92), forecast: [], nextChange: Infinity, nextKind: 'none', windX: 2, windZ: 1 };
let track = new Track(circuitById(qs.get('c') ?? 'marea'));
let world: World;
const focus = new THREE.Vector3(), cams = [new THREE.PerspectiveCamera(70, 1, 0.25, 4000), new THREE.PerspectiveCamera(70, 1, 0.25, 4000)];
const boxes = new THREE.Group();
if (qs.get('cars') === '1') for (let i = 0; i < 6; i++) {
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
  else put(0, 2, 30, 14);
  cam.updateMatrixWorld();
}
const view = { s: num('s', 200), d: num('d', NaN), cam: qs.get('cam') ?? 'chase', yaw: num('yaw', 0) };
let t = num('t', 12);
function frame(dt: number) {
  t += dt;
  const line = track.line[track.idx(view.s)], d = isNaN(view.d) ? line : view.d, split = qs.get('split');
  boxes.children.forEach((m, i) => { const a = track.at(view.s + (i === 0 ? 0 : 12 + i * 11), i % 2 ? 2.4 : -2.2), k = i === 0 ? track.at(view.s, d) : a; m.position.set(k.x, k.y + 0.5, k.z); m.rotation.y = Math.atan2(k.tx, k.tz); });
  if (qs.get('cars') === '1') { world.carLightCount.value = 5; for (let i = 1; i < 6; i++) { const m = boxes.children[i].position, a = track.at(view.s + 12 + i * 11 - 2.5, i % 2 ? 2.4 : -2.2); world.carLights[i - 1].set(a.x, m.y - 0.1, a.z, 1); } }
  const views: ViewSpec[] = [];
  place(cams[0], view.s, d, view.cam, view.yaw);
  const f = [focus.clone()], base = { focusCar: -1, speed: num('speed', 60), wetLens: num('lens', 0) };
  if (split) {
    place(cams[1], view.s + 700, track.line[track.idx(view.s + 700)], view.cam, view.yaw); f.push(focus.clone());
    const h = split === 'h';
    views.push({ camera: cams[0], rect: h ? { x: 0, y: 0, w: 1, h: 0.5 } : { x: 0, y: 0, w: 0.5, h: 1 }, ...base }, { camera: cams[1], rect: h ? { x: 0, y: 0.5, w: 1, h: 0.5 } : { x: 0.5, y: 0, w: 0.5, h: 1 }, ...base });
  } else views.push({ camera: cams[0], rect: { x: 0, y: 0, w: 1, h: 1 }, ...base });
  world.update(dt, t, weather, f);
  engine.render(views, dt);
  document.getElementById('o')!.textContent = `${track.def.id} s=${view.s} ${engine.tier} calls ${engine.stats.calls} tris ${(engine.stats.triangles / 1000).toFixed(0)}k tex ${engine.renderer.info.memory.textures} geo ${engine.renderer.info.memory.geometries}`;
}
async function load(id: string) { track = new Track(circuitById(id)); world = await engine.loadWorld(track); }
const api = { engine, weather, view, frame, load, get world() { return world; }, get track() { return track; }, go(s: number, cam?: string, o: Partial<WeatherState> = {}) { view.s = s; if (cam) view.cam = cam; Object.assign(weather, o); frame(0.016); frame(0.016); return { ...engine.stats }; } };
(window as unknown as { api: typeof api }).api = api;
(async () => {
  await document.fonts.load('italic 900 40px "Archivo Variable"').catch(() => undefined);
  const t0 = performance.now();
  if (qs.get('split')) { engine.setSplit(2); settings.splitDir = qs.get('split') === 'h' ? 'horizontal' : 'vertical'; engine.applySettings(settings); }
  world = await engine.loadWorld(track);
  console.log('world ms', Math.round(performance.now() - t0), JSON.stringify(world.stats));
  if (qs.get('split')) engine.setSplit(2);
  frame(0.016); frame(0.016);
  (window as unknown as { __ready: boolean }).__ready = true;
  if (qs.get('loop')) { let last = performance.now(); const tick = () => { const n = performance.now(); view.s += 60 * Math.min(0.1, (n - last) / 1000); frame(Math.min(0.1, (n - last) / 1000)); last = n; requestAnimationFrame(tick); }; tick(); }
})();
