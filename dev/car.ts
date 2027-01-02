/** Car lab: ?view=front|side|top|rear|chase|cockpit|tcam|nose|wheel|pit|grid|atlas|ghost  &team=mirae &seat=0 &tier=high &lod=0 &fit=000000 (parts of the garage) … */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TEAMS, type Compound } from '../src/data/teams';
import { KIT_AT, SLOTS } from '../src/data/parts';
import { HURT } from '../src/sim/damage';
import { makeCarState } from '../src/sim/vehicle';
import type { CarState, CameraMode, QualityTier, WeatherState } from '../src/core/types';
import { CarFleet, createShowroomScene, preloadCars } from '../src/render/car/index';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d);
const tier = (q.get('tier') ?? 'high') as QualityTier, view = q.get('view') ?? 'front', team = q.get('team') ?? 'mirae';
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = num('exp', 1); renderer.shadowMap.enabled = tier !== 'low'; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color('#8fa3b5'); scene.fog = new THREE.FogExp2('#8fa3b5', .0025);
{ // simple outdoor sky env
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(50, 32, 24), m = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = n.y > 0. ? mix(vec3(.95,1.0,1.05), vec3(.16,.32,.70), pow(n.y, .45)) : mix(vec3(.30,.30,.29), vec3(.14,.14,.145), min(1., -n.y*3.)); float cl = smoothstep(.1,.9, sin(n.x*5.+n.z*3.)*sin(n.z*6.-n.x*2.)) * smoothstep(.05,.4,n.y); c = mix(c, vec3(1.25), cl*.7); c += vec3(9.,8.,6.5)*smoothstep(.985,.998, dot(n, normalize(vec3(-.45,.62,.55)))); gl_FragColor = vec4(c,1.); }' });
  s.add(new THREE.Mesh(g, m)); const p = new THREE.PMREMGenerator(renderer); scene.environment = q.has('room') ? p.fromScene(new RoomEnvironment(), .04).texture : p.fromScene(s).texture; scene.environmentIntensity = num('env', .85);
}
const sun = new THREE.DirectionalLight('#fff3df', num('sun', 3.2)); sun.position.set(-9, 12.4, 11); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -8; sc.right = sc.top = 8; sc.near = 1; sc.far = 40; sun.shadow.bias = -.0004; sun.shadow.normalBias = .015; sun.shadow.radius = 3; scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#4a4c4f', roughness: .95 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const wx: WeatherState = { rain: num('rain', 0), cloud: .4, wet: num('rain', 0), wetLine: num('rain', 0), forecast: [], nextChange: Infinity, nextKind: 'none', windX: 0, windZ: 0 };
const cars: CarState[] = []; let id = 0;
const add = (t: string, seat: 0 | 1, x: number, z: number, yaw: number, cmp: Compound = 'S') => { const T = TEAMS.find((e) => e.id === t)!; const c = makeCarState(id++, T.drivers[seat], T, -1, cmp); c.x = x; c.z = z; c.yaw = yaw; cars.push(c); return c; };
if (view === 'grid') TEAMS.forEach((t, i) => { add(t.id, (i % 2) as 0 | 1, (i % 5) * 3.1 - 6.2, i < 5 ? 0 : -7.4, 0); });
else if (view === 'field') for (let i = 0; i < 20; i++) add(TEAMS[i % 10].id, (i / 10) | 0 ? 1 : 0, i % 2 ? 2.2 : -2.2, -i * num('gap', 8), 0, (['S', 'M', 'H', 'I', 'W'] as const)[i % 5]);
else add(team, num('seat', 0) as 0 | 1, 0, 0, 0, (q.get('c') ?? 'S') as Compound);
const c = cars[0]; c.steerAngle = num('steer', 0); const fitOf = (d: string) => [...d].reduce((s, n, i) => s | (parseInt(n, 36) << KIT_AT[SLOTS[i]]), 0); if (q.has('fit')) c.fit = fitOf(q.get('fit')!); Object.assign(window, { kitCodeOf: fitOf }); // number of the engine, front wing, rear wing, brakes, suspension, battery
 c.drsOpen = q.has('drs'); { const d = num('dmg', 0), P = c.dmg.part; P[0] = Math.min(1, d / HURT.end); P[2] = Math.min(1, d / HURT.wing); c.dmg.rev++; } c.pitch = num('pitch', 0); c.roll = num('roll', 0); c.u = c.speed = num('speed', 0); c.brake = num('brake', 0); c.rpm = 11600; c.gear = num('gear', 6); c.battery = .7; c.wheelAngle.fill(num('wa', .3)); c.wear.fill(num('wear', 0)); c.lap = 10;
if (q.has('pit')) { c.pit.phase = 'box'; c.pit.total = 2.4; c.pit.t = num('pit', .5) * 2.4; c.pit.next = 'M'; }

const cam = new THREE.PerspectiveCamera(num('fov', 30), innerWidth / innerHeight, .05, 800); let mode: CameraMode = 'tv', focus = 0;
const V: Record<string, [number, number, number, number, number, number, number]> = { // eye, target, fov
  front: [3.9, 1.35, 6.6, .1, .38, .55, 29], frontlow: [2.4, .55, 6.4, .1, .45, .8, 30], side: [9.5, .9, .3, 0, .46, .3, 26], top: [.01, 11, .3, 0, 0, .3, 30], rear: [-3.7, 1.7, -6.4, 0, .42, -.2, 29], rearlow: [1.6, .55, -5.6, 0, .5, -1, 30], chase: [0, 1.75, -5.75, 0, .78, 7.5, 62],
  wheel: [2.6, .55, 2.9, .75, .36, 1.95, 24], wheelr: [1.5, .8, -4.2, .7, .36, -1.5, 24], mid: [3.2, 1.6, 2.2, 0, .55, .2, 34], nosec: [1.6, 1.0, 5.0, 0, .3, 2.3, 34], tail: [-.9, 1.0, -4.4, 0, .5, -1.9, 34], pit: [5.4, 2.6, 5.2, 0, .5, .1, 44], grid: [9.5, 7.5, 13.5, .2, 0, -3.4, 34], gridrear: [-9, 7.5, -21, 0, 0, -3.4, 34], field: [2, 2.2, 7, 0, .5, -14, 50], helmet: [.7, 1.05, 1.5, 0, .72, .35, 30], underside: [2.6, -.4, 4.5, 0, .2, .4, 40],
};
await document.fonts.ready; await preloadCars(cars, tier);
const t0 = performance.now(), fleet = new CarFleet(scene, cars, tier), ctorMs = performance.now() - t0;
if (view === 'ghost') { fleet.setGhost({ x: 2.4, y: 0, z: 4, yaw: .1, pitch: 0, roll: 0, steer: 0, dist: 0 }); }
const P = new THREE.Vector3(), Q = new THREE.Quaternion(), FLIP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const place = (name: string) => {
  mode = 'tv'; focus = 0;
  if (name === 'cockpit' || name === 'tcam' || name === 'nose') { mode = name; fleet.anchor(0, name === 'cockpit' ? 'eye' : name, P, Q); cam.position.copy(P); cam.quaternion.copy(Q).multiply(FLIP); cam.fov = num('fov', name === 'cockpit' ? 70 : 74); }
  else { const v = V[name] ?? V.front; cam.position.set(num('x', v[0]), num('y', v[1]), num('z', v[2])); cam.lookAt(num('tx', v[3]), num('ty', v[4]), num('tz', v[5])); cam.fov = num('fov', v[6]); if (name === 'chase') mode = 'chase'; }
  cam.updateProjectionMatrix();
};
const draw = (name = view === 'atlas' || view === 'ghost' ? 'front' : view, dt = 1 / 30, steps = 1) => { for (let i = 0; i < steps; i++) fleet.update(dt, wx, false); place(name); fleet.prepareView(cam, focus, mode); renderer.render(scene, cam); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, fleet: fleet.stats }; };
if (view === 'showroom') {
  renderer.toneMappingExposure = 1.05; const room = createShowroomScene(renderer, tier); room.camera.aspect = innerWidth / innerHeight;
  const go = (t: string, seat: 0 | 1 = 0, yaw?: number) => { room.setTeam(t, seat); for (let i = 0; i < 90; i++) room.update(1 / 30); if (yaw !== undefined) { room.scene.children.find((o) => o.type === 'Group')!.rotation.y = yaw; } renderer.render(room.scene, room.camera); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; };
  console.log(JSON.stringify(go(team, num('seat', 0) as 0 | 1))); Object.assign(window, { lab: { room, go, draw: go }, __ready: true }); await new Promise(() => {});
}
// settle damped values (flap, blur, glow)
for (let i = 0; i < 60; i++) fleet.update(.05, wx, false);
if (view === 'atlas') { const { livery } = await import('../src/render/car/assets'); const S = num('size', 1024), T = TEAMS.find((e) => e.id === team)!; const cv = document.createElement('canvas'); cv.width = cv.height = S; const im = new ImageData(new Uint8ClampedArray(livery({ team: T, drivers: [T.drivers[0], T.drivers[1]] }, S)), S, S); cv.getContext('2d')!.putImageData(im, 0, 0); renderer.domElement.replaceWith(cv); }
else { const r = draw(); console.log(JSON.stringify({ ctorMs: Math.round(ctorMs), ...r })); }
Object.assign(window, { lab: { draw, fleet, cars, c, wx, scene, cam, renderer, THREE }, __ready: true });
