/**
 * Scenery test bench. ?c=marea|hanbit|eisental|sarab &q=low|medium|high|ultra &cam=s,d,h[,yawOffsetDeg,pitchDeg] or &air=x,y,z,tx,ty,tz
 * &engine=1 renders with the real world engine. window.shot(cam) moves the camera and renders one frame.
 */
import * as THREE from 'three';
import 'pretendard/dist/web/variable/pretendardvariable.css';
import '@fontsource-variable/archivo/index.css';
import { Track } from '../src/track/track';
import { circuitById } from '../src/track/circuits';
import { buildScenery, type Scenery } from '../src/render/scenery';
import type { QualityTier, WeatherState } from '../src/core/types';
const qs = new URLSearchParams(location.search), tier = (qs.get('q') ?? 'medium') as QualityTier;
const track = new Track(circuitById(qs.get('c') ?? 'marea')), def = track.def;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const wet = +(qs.get('wet') ?? 0);
const weather: WeatherState = { rain: wet, cloud: wet ? 1 : 0.3, wet, wetLine: wet, forecast: [wet], nextChange: Infinity, nextKind: 'none', windX: 3, windZ: 1 };
const cam = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, 6000);
let scenery: Scenery, draw: () => { calls: number; tris: number };

function place(q: string) {
  const v = q.split(',').map(Number); cam.fov = v.length === 7 ? v[6] : 62; cam.updateProjectionMatrix();
  if (q[0] === '@') { // @mark,dx,dy,dz: look at a named place from an offset
    const [n, ...o] = q.slice(1).split(','), marks = (scenery?.group.userData.marks ?? {}) as Record<string, number[]>, m = marks[n] ?? [0, 0, 0], e = o.map(Number); cam.position.set(m[0] + e[0], m[1] + e[1], m[2] + e[2]); cam.lookAt(m[0], m[1] + (e[3] ?? 0), m[2]); cam.updateMatrixWorld(); return;
  }
  if (v.length >= 6) { cam.position.set(v[0], v[1], v[2]); cam.lookAt(v[3], v[4], v[5]); }
  else {
    const p = track.at(v[0], v[1]), yaw = Math.atan2(p.tx, p.tz) + ((v[3] ?? 0) * Math.PI) / 180, pit = ((v[4] ?? -1.5) * Math.PI) / 180;
    cam.position.set(p.x, p.y + v[2], p.z); cam.lookAt(p.x + Math.sin(yaw) * Math.cos(pit), p.y + v[2] + Math.sin(pit) + p.slope * Math.cos((v[3] ?? 0) * Math.PI / 180), p.z + Math.cos(yaw) * Math.cos(pit));
  }
  cam.updateMatrixWorld();
}
async function standIn() {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true }); r.setPixelRatio(1); r.setSize(innerWidth, innerHeight, false); r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), C = { coast: ['#8fb7d8', '#ffd9a0', 0.00035], airfield: ['#a9b9c6', '#fff1d8', 0.0004], city: ['#0d1220', '#cfd8ff', 0.0007], forest: ['#aab8c0', '#eef2f4', 0.0011], desert: ['#e09a66', '#ffb070', 0.0005], river: ['#9cc4dc', '#ffe9c4', 0.0004], ardennes: ['#aab8c0', '#eef2f4', 0.0008], paulista: ['#92b8ce', '#fff2d6', 0.00059], satoyama: ['#b9cbd6', '#fff6e4', 0.0004] }[def.theme] as [string, string, number];
  scene.background = new THREE.Color(C[0]); scene.fog = new THREE.FogExp2(C[0], C[2]);
  const env = new THREE.Scene(); env.background = new THREE.Color(C[0]).multiplyScalar(def.night ? 1.4 : 1.1); const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(env).texture;
  const sun = new THREE.DirectionalLight(C[1], def.night ? 0.5 : 3); const el = (def.sun.elevation * Math.PI) / 180, az = (def.sun.azimuth * Math.PI) / 180; sun.position.set(Math.sin(az) * Math.cos(el) * 500, Math.sin(el) * 500, Math.cos(az) * Math.cos(el) * 500); scene.add(sun);
  const t = track.terrain, g = new THREE.PlaneGeometry(1, 1, t.w - 1, t.h - 1), pos = g.attributes.position as THREE.BufferAttribute; for (let z = 0; z < t.h; z++) for (let x = 0; x < t.w; x++) pos.setXYZ(z * t.w + x, t.x0 + x * t.cell, t.height[z * t.w + x], t.z0 + z * t.cell); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: { coast: '#6f7a45', airfield: '#64803c', city: '#1c1e24', forest: '#4d6a35', desert: '#b98a58', river: '#5f8a3a', ardennes: '#4d6a35', paulista: '#396c36', satoyama: '#7a8a44' }[def.theme] })));
  if (def.theme === 'coast') { const s = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshStandardMaterial({ color: '#1d5a78', roughness: 0.25 })); s.rotation.x = -Math.PI / 2; scene.add(s); }
  const strip = (a: (i: number) => number, b: (i: number) => number, col: string, dy: number) => { const p: number[] = [], ix: number[] = []; for (let i = 0; i <= track.n; i++) { const j = i % track.n; for (const d of [a(j), b(j)]) p.push(track.x[j] + track.lx[j] * d, track.y[j] + track.bankOffset(track.bank[j], d) + dy, track.z[j] + track.lz[j] * d); if (i < track.n) ix.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setIndex(ix); q.computeVertexNormals(); scene.add(new THREE.Mesh(q, new THREE.MeshLambertMaterial({ color: col, side: THREE.DoubleSide }))); };
  strip((i) => track.wallL[i] + 4, (i) => -track.wallR[i] - 4, def.street ? '#3a3c42' : { coast: '#7d8a4e', airfield: '#6f8c46', city: '#333', forest: '#5a7a3d', desert: '#c49a68', river: '#6a9444', ardennes: '#5a7a3d', paulista: '#538132', satoyama: '#8a964e' }[def.theme], -0.05); strip((i) => track.hw[i], (i) => -track.hw[i], '#3c3d40', 0); strip((i) => track.hw[i], (i) => track.hw[i] - 0.15, '#eee', 0.01); strip((i) => -track.hw[i] + 0.15, (i) => -track.hw[i], '#eee', 0.01);
  scenery = await buildScenery(track, tier, {}, () => {}); scene.add(scenery.group);
  draw = () => { scenery.update(0.016, 12.3, weather, cam.position); r.info.reset(); r.render(scene, cam); return { calls: r.info.render.calls, tris: r.info.render.triangles }; };
}
async function real() {
  const path = '../src/render/engine/engine.ts';
  const { Engine } = (await import(/* @vite-ignore */ path)) as typeof import('../src/render/engine/engine');
  const { defaultSettings } = (await import(/* @vite-ignore */ '../src/core/' + 'settings.ts').catch(() => ({ defaultSettings: null }))) as { defaultSettings: null | (() => import('../src/core/types').Settings) };
  const s = (defaultSettings?.() ?? { quality: tier, spec: null, renderScale: 1, dynamicRes: false, targetFps: 60, shadows: true, postfx: true, motionBlur: 0, cameraShake: 0, fov: 75 }) as import('../src/core/types').Settings;
  s.quality = tier; s.dynamicRes = false; s.motionBlur = 0; s.renderScale = 1;
  const eng = new Engine(canvas, s); (window as unknown as Record<string, unknown>).ENG = eng; eng.resize(); const world = await eng.loadWorld(track);
  scenery = await buildScenery(track, tier, world); eng.scene.add(scenery.group);
  (world as unknown as { setReflectedLights?: (l: unknown) => void }).setReflectedLights?.(scenery.lights);
  const view = { camera: cam, rect: { x: 0, y: 0, w: 1, h: 1 }, focusCar: -1, speed: 0, wetLens: 0 };
  draw = () => { scenery.group.visible = false; world.update(0.016, 12.3, weather, [cam.position]); eng.render([view], 0.016); const c0 = eng.stats.calls, t0 = eng.stats.triangles; scenery.group.visible = true; scenery.update(0.016, 12.3, weather, cam.position); world.update(0.016, 12.3, weather, [cam.position]); eng.render([view], 0.016); return { calls: eng.stats.calls - c0, tris: eng.stats.triangles - t0 }; };
}
const w = window as unknown as Record<string, unknown>;
await (qs.get('engine') ? real() : standIn());
w.shot = (q: string) => { place(q); return draw(); };
w.S = scenery!; w.T = track;
if (qs.get('lights')) scenery!.setLights(+qs.get('lights')!);
if (qs.get('flag')) scenery!.setFlag(qs.get('flag') as 'none' | 'yellow' | 'chequered');
/** every static vertex and plant must stay out of the corridor: lists what intrudes below `h` metres above the road */
w.audit = (h = 5) => {
  const bad: Record<string, number> = {}, where: string[] = [], v = new THREE.Vector3(), m4 = new THREE.Matrix4(), smp = track.at(0, 0);
  const test = (name: string) => { const p = track.project(v.x, v.z, -1, smp), wl = p.d > 0 ? track.wallL[p.i] : track.wallR[p.i], over = v.y - track.y[p.i]; const side = Math.sign(p.d), pt = track.pit; if (side === pt.side && track.inPitRange(p.i * track.ds, pt.s0 - 20, pt.s3 + 20)) return; if (Math.abs(p.d) < wl - 0.75 && over > 0.12 && over < h) { const s = p.i * track.ds; bad[name] = (bad[name] ?? 0) + 1; if (where.length < 40 && bad[name] % 6 === 1) where.push(`${name} s${s.toFixed(0)} d${p.d.toFixed(1)}/${wl.toFixed(1)} h${over.toFixed(1)}`); } };
  scenery!.group.traverse((o) => { const me = o as THREE.Mesh; if (!me.isMesh || (me.material as THREE.Material).blending === THREE.AdditiveBlending) return; const g = me.geometry, P = g.attributes.position, inst = me as THREE.InstancedMesh; if (inst.isInstancedMesh) { for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, m4); v.setFromMatrixPosition(m4); test('inst:' + me.name); } } else if (g.attributes.aA) { const A = g.attributes.aA, B = g.attributes.aB; for (let i = 0; i < A.count; i++) for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) { const c = Math.cos(A.getW(i)), s = Math.sin(A.getW(i)), X = (a / 8) * B.getX(i), Z = (b / 8) * B.getZ(i); v.set(A.getX(i) + c * X + s * Z, A.getY(i) + 0.5, A.getZ(i) - s * X + c * Z); if (v.y - track.y[0] < 30) { v.y = track.y[track.project(v.x, v.z, -1, smp).i] + 1; if (A.getY(i) < v.y + h) test('tower'); } } } else if (!(g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) for (let i = 0; i < P.count; i += 2) { v.fromBufferAttribute(P, i).applyMatrix4(me.matrixWorld); test('mesh:' + me.name); } });
  return { bad, where };
};
/** build + dispose must give every GPU geometry and texture back */
w.disposeTest = () => { const all = new Map<unknown, string>(), add = (x: unknown, n: string) => { if (x && !all.has(x)) { all.set(x, n); (x as THREE.BufferGeometry).addEventListener('dispose', () => all.delete(x)); } };
  scenery!.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; add(m.geometry, 'geometry ' + m.name); const mt = m.material as THREE.Material; add(mt, 'material ' + mt.type); for (const v of Object.values(mt)) if ((v as THREE.Texture)?.isTexture && v !== eng0()) add(v, 'texture'); });
  const n = all.size; scenery!.dispose(); return { tracked: n, left: [...new Set(all.values())], attached: !!scenery!.group.parent }; };
const eng0 = () => null;
/** worst case and mean over a lap from the driver's eye */
w.lap = (step = 120) => { let c = 0, t = 0, n = 0, mc = 0, mt = 0, at = 0; for (let s = 0; s < track.length; s += step) { place(`${s},0,1.2`); const r = draw(); c += r.calls; t += r.tris; n++; mc = Math.max(mc, r.calls); if (r.tris > mt) { mt = r.tris; at = s; } } return { calls: Math.round(c / n), tris: Math.round(t / n), maxCalls: mc, maxTris: mt, at }; };
place(qs.get('cam') ?? qs.get('air') ?? '-60,0,1.2'); draw!();
console.log('STATS', JSON.stringify(scenery!.stats), 'lights', scenery!.lights.length);
w.__ready = true;
