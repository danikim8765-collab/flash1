import { dress } from '../../data/look';
import type { Look } from '../../game/career';
import { stockKit, type Kit } from '../../data/parts';
/** Menu hero: one car at full detail, a polished studio floor, softboxes, and five light tubes that come on like the start lights. */
import * as THREE from 'three';
import { clamp01, damp, smoothstep } from '../../core/math';
import { teamById } from '../../data/teams';
import type { QualityTier } from '../../core/types';
import { HEAD } from './shape';
import { blobTexture, loadFonts } from './assets';
import { ShowroomCar } from './showroom-car';
import { CircuitLight, type CircuitShape } from './circuit3d';
import { ShotRig, blankShot, mirrorCam, placeShot, type Shot } from '../shot';
import { Watch, type Pace } from '../glance';
import { Turntable } from '../turntable';
import { FOOT, LAMPS, ROOM } from '../workshop/set';
import { Training, type Visit } from '../workshop/training';
import { Workshop, type ShopLevels, type ShopPart } from '../workshop/workshop';

export { ShowroomCar };

const TUBES = [-5.6, -2.8, 0, 2.8, 5.6];

/** softbox set rendered once into the scene's environment */
export function studioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const s = new THREE.Scene(), geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [];
  const box = (w: number, h: number, p: [number, number, number], look: [number, number, number], c: [number, number, number]) => { const g = new THREE.PlaneGeometry(w, h), m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); m.color.setRGB(...c); const q = new THREE.Mesh(g, m); q.position.set(...p); q.lookAt(...look); s.add(q); geos.push(g); mats.push(m); };
  const room = new THREE.SphereGeometry(40, 24, 16), rm = new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); float up = clamp(n.y, 0.0, 1.0), dn = clamp(-n.y, 0.0, 1.0); gl_FragColor = vec4(mix(vec3(0.050, 0.056, 0.068), vec3(0.018), up) * (1.0 - 0.6 * dn), 1.0); }' });
  s.add(new THREE.Mesh(room, rm)); geos.push(room); mats.push(rm);
  box(1.5, 9, [-1.6, 6, 0], [0, 0, 0], [15, 15.3, 16]); // long key strip over the spine, a touch off centre
  box(.55, 9, [3.4, 5.2, 0], [0, .4, 0], [11, 11, 11.4]);
  box(8, 1.5, [0, 2.6, 10], [0, .6, 0], [3.2, 3.2, 3.35]); // fill from the camera side
  box(.8, 5, [-9, 2.4, 3.5], [0, .6, 0], [9, 9.4, 10.4]); box(.7, 5, [9, 2.6, 1], [0, .6, 0], [10, 9.6, 9.0]);
  for (const x of TUBES) box(.35, 5.5, [x, 3, -11], [x, 3, 0], [14, 14, 14.5]);
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(s, 0, .1, 80); p.dispose(); for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); return rt;
}

export interface ShowroomScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  car: ShowroomCar;
  /** `brush`: painted on while you watch */
  setTeam(teamId: string, seat: 0 | 1, look?: Look, brush?: boolean): void;
  /** into the workshop and out again: the tubes go off, the ceiling lamps come on. `part` is what we came to see */
  setTraining(visit: Visit | null): void;
  setShop(on: boolean, part?: ShopPart | null, lv?: ShopLevels, kit?: Kit): void;
  /** parts on the car, `live`: while one looks at them */
  setKit(code: number, live: boolean): void;
  /** build it while nobody is waiting */
  prepareShop(): void;
  readonly shop: Workshop | null;
  /** the camera swings round the car to a new place; `cut` = be there already, `keep` = but stay on this side of the car */
  setShot(s: Shot, cut?: boolean, w?: number, keep?: boolean): void;
  /** the side from which one sees the car, if somebody has turned it by hand */
  readonly turned: number | null;
  /** what the camera shows right now */
  readonly shot: Shot;
  /** how fast the picture sweeps sideways, screen widths per second */
  readonly sweep: number;
  /** hang a circuit in the light, null takes it down */
  setCircuit(c: CircuitShape | null): void;
  /** a push through the lights: start pressed, team changed */
  surge(k: number): void;
  /** the driver before a studio wall: the picture on the licence. null until somebody sits in the car */
  portrait(): { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null;
  update(dt: number): void;
  /**
   * Is there anything new to see since the last picture? Ask only when a picture is taken if the answer is yes. `h`: height of the
   * picture in CSS pixels, `dt`: time since the last question, `all`: something outside has changed, draw everything.
   */
  news(h: number, dt: number, all?: boolean): boolean;
  readonly pace: Pace;
  dispose(): void;
}
/** the sun of the garage draws its shadow on squares of this size, m */
const SQUARE = 6.8 / 1024;
/** places on the car that tell how far it has moved in the picture: nose, rear wing, wheels */
const MARKS = [[0, .25, 3], [.5, .95, -2.4], [-.5, .95, -2.4], [1, .36, 1.7], [-1, .36, 1.7], [1, .36, -1.7], [-1, .36, -1.7]].map(([x, y, z]) => new THREE.Vector3(x, y, z));
/** a narrow picture needs a wider lens */
export const lens = (fov: number, aspect: number) => (aspect > 1.5 ? fov : fov * Math.min(2, 1.5 / Math.max(aspect, .5)));
/** the picture nobody asked for anything yet */
export const HOME: Shot = { ...blankShot(), az: .82, el: .05, r: 11.95, fov: 26, ty: .8, x: .375 };

export function createShowroomScene(renderer: THREE.WebGLRenderer, tier: QualityTier = 'high', hand = new Turntable()): ShowroomScene {
  void loadFonts();
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#050608'); scene.name = 'showroom';
  scene.userData = { exposure: 1.05, bloom: .07, vignette: .30, contrast: 1.05, saturation: 1.03 };
  const env = studioEnv(renderer); scene.environment = env.texture;
  const camera = new THREE.PerspectiveCamera(26, 16 / 9, .3, 80), car = new ShowroomCar(tier), pivot = new THREE.Group(); pivot.add(car.group); scene.add(pivot);
  // hard lights only add sparkle and self-shadowing, the softboxes do the work
  const key = new THREE.DirectionalLight('#fff6ea', 1.5); key.position.set(-3.4, 7, 4.6); key.castShadow = tier !== 'low'; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006; key.shadow.normalBias = .02; key.shadow.radius = 4; key.shadow.autoUpdate = false; const k = key.shadow.camera; k.left = k.bottom = -3.4; k.right = k.top = 3.4; k.near = 2; k.far = 14;
  const rimL = new THREE.DirectionalLight('#cfe2ff', 2.2), rimR = new THREE.DirectionalLight('#ffe2c4', 1.5); rimL.position.set(-6, 3.2, -7); rimR.position.set(7, 2.6, -5); scene.add(key, rimL, rimR);

  // ── a ring of light tubes round the car, five to a group like the start lights: wherever the camera swings, it looks into them
  const wallU = { uLit: { value: new Float32Array(5) }, uCol: { value: new THREE.Color() }, uSpin: { value: 0 }, uTube: { value: 1 }, uGlow: { value: 0 } };
  const outChunk = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
  const wallM = new THREE.ShaderMaterial({ uniforms: wallU, vertexShader: 'varying vec3 p; void main(){ p = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }', fragmentShader: `uniform float uLit[5]; uniform vec3 uCol; uniform float uSpin, uTube, uGlow; varying vec3 p;
    void main(){ vec3 c = vec3(0.0045, 0.0052, 0.0065); float fl = exp(-max(p.y, 0.0) * 0.55), sum = uLit[0] + uLit[1] + uLit[2] + uLit[3] + uLit[4];
      const float GAP = 0.285599; float b = atan(p.x, -p.z), n = (b + uSpin) / GAP, n0 = floor(n + 0.5), side = b * 10.0, dy = max(max(0.45 - p.y, p.y - 5.4), 0.0); // metres round the wall from the middle of the picture
      float far = 0.35 + 0.65 * exp(-side * side * 0.012);
      for (int i = 0; i < 5; i++) { float q = n0 + float(i) - 2.0, x = (n - q) * GAP * 10.0, d = length(vec2(max(abs(x) - 0.045, 0.0), dy)); float l = uLit[int(mod(q + 2.0, 5.0))] * far * uTube;
        c += vec3(0.95, 0.98, 1.05) * l * (0.017 / (0.09 + d * d * 2.4)); float core = (1.0 - smoothstep(0.035, 0.06, abs(x))) * (1.0 - smoothstep(0.0, 0.03, dy)); c = mix(c, vec3(3.0, 3.1, 3.35) * l + vec3(0.015), core); }
      c += uCol * sum * (0.2 + uGlow) * (0.012 + 0.11 * fl) * exp(-side * side * 0.010); c *= 0.25 + 0.75 * exp(-side * side * 0.004);
      gl_FragColor = vec4(c, 1.0); ${outChunk} }` });
  wallM.side = THREE.BackSide;
  const wallG = new THREE.CylinderGeometry(10, 10, 26, 72, 1, true), wall = new THREE.Mesh(wallG, wallM); wall.position.set(0, 12.9, 0); scene.add(wall);
  const light = new CircuitLight(); light.group.position.set(0, 3.3, -1.2); scene.add(light.group);

  // ── floor: planar reflection, contact shadow, turntable ring
  const refl = tier !== 'low', rt = new THREE.WebGLRenderTarget(refl ? 960 : 4, refl ? 540 : 4, { type: THREE.HalfFloatType, samples: refl ? 2 : 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, resolveDepthBuffer: false });
  const vcam = new THREE.PerspectiveCamera(), tm = new THREE.Matrix4();
  const floorU = { tR: { value: rt.texture }, tB: { value: blobTexture() }, uTM: { value: tm }, uYaw: { value: new THREE.Vector2(0, 1) }, uCol: wallU.uCol, uOn: { value: 0 }, uRefl: { value: refl ? 1 : 0 }, uCam: { value: new THREE.Vector3() }, uLit: { value: new Float32Array(5) }, uShop: { value: 0 }, uFoot: { value: FOOT.map((f) => new THREE.Vector4(...f)) } };
  const floorM = new THREE.ShaderMaterial({ uniforms: floorU, vertexShader: 'uniform mat4 uTM; varying vec4 vR; varying vec3 p; void main(){ p = (modelMatrix * vec4(position, 1.0)).xyz; vR = uTM * vec4(p, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }', fragmentShader: `uniform sampler2D tR; uniform sampler2D tB; uniform vec2 uYaw; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uRefl; uniform float uShop; uniform float uLit[5]; uniform vec4 uFoot[4]; varying vec4 vR; varying vec3 p; ${LAMPS}
    float ring(float r, float a, float w){ return 1.0 - smoothstep(w, w + fwidth(r) * 1.5 + 1e-5, abs(r - a)); }
    void main(){ float r = length(p.xz);
      vec2 q = vec2(p.x * uYaw.y - p.z * uYaw.x, p.x * uYaw.x + p.z * uYaw.y); // into car space
      float ang = r > 0.01 ? atan(q.y, q.x) : 0.0;
      vec2 bu = vec2((q.x + 1.35) / 2.7, (3.35 - q.y) / 6.1); float sh = all(greaterThan(bu, vec2(0.0))) && all(lessThan(bu, vec2(1.0))) ? texture2D(tB, bu).r : 0.0;
      float disc = 1.0 - smoothstep(3.35, 3.37, r), grain = 0.5 + 0.5 * sin(r * 420.0) * (1.0 - smoothstep(0.3, 0.9, fwidth(r * 420.0) / 3.1416));
      vec3 c = mix(vec3(0.012, 0.0125, 0.014), vec3(0.020, 0.0205, 0.022) * (0.85 + 0.15 * grain), disc); c += vec3(0.055, 0.056, 0.060) * exp(-r * r * 0.085) * uOn;
      float gloss = disc;
      if (uShop > 0.5) { // painted concrete under lacquer, in car space: the bay in white, the team's colour outside it
        vec2 a = abs(q); vec3 al = vec3(0.125, 0.130, 0.140); vec2 px = fwidth(q) + 1e-5; float n = fract(sin(dot(floor(q * 3.0), vec2(12.9898, 78.233))) * 43758.5453); al *= 0.97 + 0.05 * n;
        float bay = max(a.x - 1.75, abs(q.y - 0.15) - 3.45), fe = fwidth(bay) + 1e-5; float line = 1.0 - smoothstep(0.045, 0.045 + fe, abs(bay)); float side = smoothstep(4.05 - px.x, 4.05, a.x);
        vec2 st = abs(fract(q / 1.5) - 0.5) * 1.5; al *= 1.0 - 0.35 * (1.0 - smoothstep(0.006, 0.006 + px.x, min(st.x, st.y))) * (1.0 - smoothstep(0.02, 0.2, px.x)); al = mix(al, uCol * uCol * 0.42 + 0.01, side * 0.85); al = mix(al, vec3(0.62), line);
        float e = shopLight(vec3(q.x, 0.0, q.y), vec3(0.0, 1.0, 0.0)), k = 1.0; for (int i = 0; i < 4; i++) { vec2 d = abs(q - uFoot[i].xy) - uFoot[i].zw; k *= 1.0 - 0.72 * (1.0 - smoothstep(-0.05, 0.55, length(max(d, 0.0)))); }
        k *= smoothstep(-0.1, 0.7, ${ROOM.x.toFixed(1)} - a.x) * smoothstep(-0.1, 0.7, q.y - ${ROOM.back.toFixed(1)}) * smoothstep(-0.1, 0.7, ${ROOM.front.toFixed(1)} - q.y); c = al * e * k; gloss = 1.0 - 0.35 * line; }
      c *= 1.0 - 0.93 * smoothstep(0.02, 0.85, sh);
      vec3 V = normalize(uCam - p); float f = 0.05 + 0.75 * pow(clamp(1.0 - V.y, 0.0, 1.0), 4.0);
      if (uRefl > 0.5) { vec2 uv = vR.xy / max(vR.w, 1e-4); float b = mix(mix(1.1, 2.6, 1.0 - disc), 3.4, uShop); vec3 s = vec3(0.0); 
        for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.4; s += textureLod(tR, uv + vec2(cos(a) * 0.0016, sin(a) * 0.0042) * b, b * 0.55).rgb; } c += min(s / 6.0, vec3(mix(6.0, 1.6, uShop))) * f * mix(0.72, 0.5, 1.0 - gloss); }
      float seg = 1.0 - smoothstep(0.10, 0.14, abs(fract(ang * 11.4591559) - 0.5));
      if (uShop < 0.5) c += mix(vec3(1.0), uCol, 0.92) * uOn * (ring(r, 3.36, 0.006) * 1.3 + ring(r, 3.52, 0.035) * seg * 0.10);
      c = mix(c, vec3(0.0045, 0.0052, 0.0065), smoothstep(7.5, 16.0, r) * (1.0 - uShop)); gl_FragColor = vec4(c, 1.0); ${outChunk} }` });
  const floorG = new THREE.CircleGeometry(30, 64); floorG.rotateX(-Math.PI / 2); const floor = new THREE.Mesh(floorG, floorM); scene.add(floor);
  let shop: Workshop | null = null, training: Training | null = null, active = false;
  /** the picture in the floor has to be drawn again. Like the shadow, it always is unless `news` has just found that nobody could tell */
  let polish = true;
  const clip = new THREE.Vector4(), plane = new THREE.Plane(), qv = new THREE.Vector4();
  if (refl) floor.onBeforeRender = (r, _s, cam) => {
    const pc = cam as THREE.PerspectiveCamera; floorU.uCam.value.setFromMatrixPosition(pc.matrixWorld);
    key.shadow.needsUpdate = true; if (!polish) { polish = true; return; }
    mirrorCam(pc, vcam);
    tm.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    // oblique near plane on the floor
    plane.normal.set(0, 1, 0); plane.constant = 0; plane.applyMatrix4(vcam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = vcam.projectionMatrix.elements;
    qv.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(qv)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - .003; P[14] = clip.w; vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
    const old = r.getRenderTarget(), au = r.shadowMap.autoUpdate, tone = r.toneMapping; floor.visible = false; shop?.mirror(true); car.mirror(true); r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); r.clear(); r.render(scene, vcam); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; r.toneMapping = tone; floor.visible = true; shop?.mirror(false); car.mirror(false);
  }; else floor.onBeforeRender = (_r, _s, cam) => { key.shadow.needsUpdate = true; floorU.uCam.value.setFromMatrixPosition(cam.matrixWorld); };

  let t = 0, since = 0, dim = 0, pend: [string, 0 | 1, Look?] | null = null, cur = '', surge = 0, want = false, inside = false, turn = 1, part: ShopPart | null = null, lv: ShopLevels = { tyres: 0, crew: 0, stop: 2.35 }, kit: Kit = stockKit(), look: Look | undefined;
  const build = () => { if (shop) return shop; shop = new Workshop(renderer, tier, car, env.texture); pivot.add(shop.group); if (cur) shop.setTeam(dress(teamById(cur), look)); shop.show(part, lv, kit); return shop; };
  const rig = new ShotRig(), eye = blankShot(), own = blankShot(); let seen: Shot = own; rig.cut(HOME);
  // once somebody has turned the car by hand it stands where they left it: the slow walk round it stops, until another screen calls the camera
  let still = false, alive = 1; const freeze = () => { if (still) return; still = true; rig.stay(); };
  const setShot = (s: Shot, cut = false, w = 6.4, keep = false) => {
    if (hand.touched) { freeze(); const spin = hand.spin; rig.adopt({ ...seen, x: rig.now.x, fov: rig.now.fov }, spin); rig.goal.az = rig.now.az + spin * .3; hand.rest(); }
    if (!keep) still = false; if (cut) rig.cut(s); else rig.to(keep ? { ...s, az: rig.goal.az } : s, w);
  };
  const pose = () => {
    // the camera stays on its axis and the room turns under it: the soft lights keep following the camera, so the paint is always lit at its best
    const a = camera.aspect, wide = smoothstep(1.2, 1.6, a); Object.assign(own, rig.now, { x: rig.now.x * wide, fov: lens(rig.now.fov, a) });
    const now = hand.view(own, Math.tan(own.fov * Math.PI / 360), a); seen = now; Object.assign(eye, now, { az: 0, el: now.el + .012 * Math.sin(t * .17) * alive, r: now.r * (1 - .05 * surge) });
    const yaw = -now.az, sy = Math.sin(yaw), cy = Math.cos(yaw); eye.tx = now.tx * cy + now.tz * sy; eye.tz = now.tz * cy - now.tx * sy;
    placeShot(camera, eye, 0, 0, 0, 0);
    pivot.rotation.y = yaw; floorU.uYaw.value.set(sy, cy); wallU.uSpin.value = yaw; if (inside) scene.environmentRotation.set(0, yaw, 0);
  };
  const setTeam = (id: string, seat: 0 | 1, l?: Look, brush = false) => { look = l; if (id === cur && !pend) { car.setTeam(id, seat, l, brush); return; } if (cur && !pend) rig.push('az', 1.5); pend = [id, seat, l]; if (!cur) dim = 0; };
  const update = (dt: number) => {
    t += dt; since += dt; surge = damp(surge, 0, 3.2, dt); if (!dim && !car.ready) since = 0; // the lights come on when the car is there
    // never quite still: a slow walk round the subject, less when standing close
    const power = active ? training!.update(dt,rig) : 1;
    hand.step(dt); if (hand.touched) freeze(); alive = damp(alive, still ? 0 : 1, 2.5, dt);
    rig.step(dt, active || still ? 0 : Math.sin(t * .16) * .16 * clamp01((rig.goal.r - 2) / 9));
    if (pend) { dim = Math.max(0, dim - dt * 6.5); if (dim <= 0) { car.setTeam(...pend); cur = pend[0]; shop?.setTeam(dress(teamById(cur), pend[2])); training?.setTeam(teamById(cur)); pend = null; since = 0; } }
    else if (cur) dim = damp(dim, since > .16 ? 1 : 0, 6.5, dt);
    for (let i = 0; i < 5; i++) { const v = pend ? wallU.uLit.value[i] * Math.exp(-dt * 14) : cur ? clamp01((since - i * .055) * 16) : 0; wallU.uLit.value[i] = v; }
    // from one place to the other through the dark: everything goes out, and what comes on is somewhere else
    if (want !== inside) { turn = Math.max(0, turn - dt * 6.5); if (turn <= 0) { inside = want; since = 0; const s = inside ? build() : null; wall.visible = light.group.visible = !inside; floorU.uShop.value = inside ? 1 : 0; scene.environment = s ? s.env.texture : env.texture; if (!inside) { scene.environmentRotation.set(0, 0, 0); shop?.update(0, 0, 0); car.cover = 0; car.heat(0, 0, 0); car.pose(0, null); } } }
    else turn = Math.min(1, turn + dt * 5);
    if (inside && shop) { shop.update(dt, 1, since); floorU.uLit.value.set(shop.lit); for (let i = 0; i < 5; i++) floorU.uLit.value[i] *= turn; }
    if (active) {
      wall.visible = light.group.visible = false;
      if (shop) shop.group.visible = false;
      floorU.uShop.value = 1; floorU.uLit.value.fill(power);
      scene.environmentRotation.set(0,-rig.now.az,0);
    }
    light.update(dt); const k = light.level; wallU.uTube.value = 1 - .88 * k; wallU.uGlow.value = .75 * k + .5 * surge; wallU.uCol.value.copy(car.color).lerp(light.color, k);
    let on = dim * turn * power; if (inside && shop) { let l = 0; for (const v of shop.lit) l += v / 5; on *= l; }
    const flick = on * (since < .45 ? .55 + .45 * Math.sin(since * 90) ** 2 : 1); for (let i = 0; i < 5; i++) wallU.uLit.value[i] *= turn; scene.environmentIntensity = 0.02 + ((inside ? 1.5 : 1.18) + .5 * surge) * on; key.intensity = 2.0 * flick; rimL.intensity = (.3 + 1.9 * dim) * (inside ? .5 * on : 1); rimR.intensity = (.2 + 1.3 * dim) * (inside ? .5 * on : 1); floorU.uOn.value = on;
    car.update(dt); pose();
  };
  pose();
  const watch = new Watch(), at = new THREE.Vector3();
  const news = (h: number, dt: number, all = false): boolean => {
    pivot.updateMatrixWorld(); camera.updateMatrixWorld();
    const places = MARKS.flatMap((q) => { at.copy(q).applyMatrix4(pivot.matrixWorld).project(camera); return [at.x * camera.aspect * h / 2, at.y * h / 2]; }), c = wallU.uCol.value;
    // the tubes on the wall go the other way round, and further than the car
    places.push(seen.az * 10 * h / (2 * Math.tan(camera.fov * Math.PI / 360) * (10 + seen.r)));
    const yes = watch.look({ places, h, rev: car.rev, sun: seen.az * 2.8 / SQUARE, ribbon: light.level > 0,
      lights: [scene.environmentIntensity, key.intensity, rimL.intensity, rimR.intensity, floorU.uOn.value, wallU.uTube.value, wallU.uGlow.value, c.r, c.g, c.b, ...wallU.uLit.value, Math.cos(seen.az) < .3 ? car.lamp : 0],
      stir: all || active || inside || want !== inside || !!pend || car.stirring }, dt);
    if (yes) { polish = watch.floor; key.shadow.needsUpdate = watch.shadow; } return yes;
  };
  let studio: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; wall: THREE.CanvasTexture } | null = null;
  const portrait = () => {
    if (!cur || pend || !car.ready) return null;
    if (!studio) {
      const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16.5, 16 / 9, .1, 20), c = document.createElement('canvas'); c.width = 512; c.height = 288; const wallT = new THREE.CanvasTexture(c); wallT.colorSpace = THREE.SRGBColorSpace;
      const a = new THREE.DirectionalLight('#fff4e4', 2.6), b = new THREE.DirectionalLight('#d8e6ff', 5), d = new THREE.DirectionalLight('#ffffff', 2.4); a.position.set(2.2, 1.9, 3); b.position.set(-2.6, 1.6, -1.6); d.position.set(2.8, 1.2, -2); a.target.position.set(...HEAD); b.target.position.set(...HEAD); d.target.position.set(...HEAD);
      s.add(car.driver(), a, b, d, a.target, b.target, d.target); s.background = wallT; s.environment = env.texture; s.environmentIntensity = 1.05; s.userData = { exposure: .8, bloom: .03, vignette: 0, contrast: 1.04, saturation: 1.02 };
      cam.position.set(HEAD[0] + .74, HEAD[1] + .05, HEAD[2] + 1.36); cam.lookAt(HEAD[0], HEAD[1] - .03, HEAD[2]); cam.updateMatrixWorld(); studio = { scene: s, camera: cam, wall: wallT };
    }
    const c = studio.wall.image as HTMLCanvasElement, g = c.getContext('2d')!, k = '#' + car.color.getHexString(), f = g.createRadialGradient(256, 120, 10, 256, 140, 260); g.fillStyle = '#10141a'; g.fillRect(0, 0, 512, 288); f.addColorStop(0, k); f.addColorStop(1, 'rgba(12,15,20,1)'); g.globalAlpha = .82; g.fillStyle = f; g.fillRect(0, 0, 512, 288); g.globalAlpha = 1;
    studio.wall.needsUpdate = true; studio.camera.aspect = camera.aspect; studio.camera.updateProjectionMatrix(); return studio;
  };
  return {
    scene, camera, car, setTeam, update, news, get pace() { return watch.pace; }, setKit: (code, live) => car.setKit(code, live),
    setTraining(visit) {
      if (visit) {
        if (!training) {
          training = new Training(car,tier,teamById(pend?.[0] ?? (cur || 'mirae')));
          pivot.add(training.group);
        }
        active = training.group.visible = true;
        training.look(visit,rig);
      } else if (active) {
        active = training!.group.visible = false;
        floorU.uShop.value = inside ? 1 : 0;
        wall.visible = light.group.visible = !inside;
        scene.environmentRotation.set(0,0,0);
      }
    },
    setShop(on, p = null, l, k) { want = on; part = p; if (l) lv = l; if (k) kit = k; if (shop) shop.show(part, lv, kit); else if (on && inside) build(); }, prepareShop() { build(); }, get shop() { return shop; }, setShot, get shot() { return hand.touched ? seen : rig.now; }, get turned() { return still ? seen.az : null; },
    get sweep() { return rig.spin / (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect)); },
    portrait, setCircuit: (c) => light.show(c), surge: (k) => { surge = Math.max(surge, k); },
    dispose() { studio?.wall.dispose(); training?.dispose(); shop?.dispose(); car.dispose(); env.dispose(); rt.dispose(); wallG.dispose(); wallM.dispose(); floorG.dispose(); floorM.dispose(); light.dispose(); key.shadow.map?.dispose(); },
  };
}
