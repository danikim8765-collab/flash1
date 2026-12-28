import { dress, rim } from '../../data/look';
import type { Look } from '../../game/career';
/** Menu hero: one car at full detail, a polished studio floor, softboxes, and five light tubes that come on like the start lights. */
import * as THREE from 'three';
import { clamp01, damp, smoothstep } from '../../core/math';
import { teamById } from '../../data/teams';
import type { QualityTier } from '../../core/types';
import { CAR } from '../../sim/spec';
import { blobTexture, bodyData, dashTexture, finishOf, livery, loadFonts, wheelData, wheelTextures } from './assets';
import { bodyMaterial, streetUniforms, toGeometry, wheelMaterial, type CarUniforms } from './material';
import { WHEEL_HW } from './wheel';
import { CircuitLight, type CircuitShape } from './circuit3d';
import { ShotRig, blankShot, placeShot, type Shot } from '../shot';

const one = (v: number[]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(v), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };

export class ShowroomCar {
  readonly group = new THREE.Group();
  /** livery colour used for accents in the set */
  readonly color = new THREE.Color('#ffffff');
  private body: THREE.InstancedMesh; private wheels: THREE.InstancedMesh; private a: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private wc: THREE.InstancedBufferAttribute;
  private array: THREE.DataArrayTexture; private u: CarUniforms; private disposables: { dispose(): void }[] = []; private team = ''; private t = 0; private size: number;
  /** steering offset in radians, for a little life on the turntable */
  steer = .20;
  constructor(tier: QualityTier = 'high') {
    const S = (this.size = tier === 'low' ? 1024 : 1536);
    this.array = new THREE.DataArrayTexture(new Uint8Array(S * S * 4), S, S, 1); const t = this.array; t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8;
    this.u = { uLivery: { value: t }, uFinish: { value: Array.from({ length: 12 }, () => new THREE.Vector4(.26, 0, 1, 0)) }, uDash: { value: dashTexture() }, uTime: { value: 0 }, uDrops: { value: 0 }, ...streetUniforms() };
    const bm = bodyMaterial(tier === 'low' ? 'medium' : 'ultra', this.u, { coat: tier !== 'low' }), wt = wheelTextures(tier === 'low' ? 'medium' : 'high'), wm = wheelMaterial({ uWheel: { value: wt.map }, uWheelAvg: { value: wt.avg } });
    const bg = toGeometry(bodyData(0)), wg = toGeometry(wheelData(0));
    bg.setAttribute('iA', (this.a = one([0, 0, 0, 0]))); bg.setAttribute('iB', one([0, 0, 0, 0])); bg.setAttribute('iC', (this.c = one([.55, .8, 1, .86])));
    const cc = new THREE.Color('#ff3b30'), w4 = (v: number[]) => [...v, ...v, ...v, ...v];
    wg.setAttribute('iA', one([.35, 0, 0, .05, -.9, 0, 0, .05, 1.2, 0, 0, .05, -.2, 0, 0, .05])); wg.setAttribute('iB', one(w4([cc.r, cc.g, cc.b, 0]))); wg.setAttribute('iC', (this.wc = one(w4([1, 1, 1, 0]))));
    this.body = new THREE.InstancedMesh(bg, bm, 1); this.wheels = new THREE.InstancedMesh(wg, wm, 4); this.body.setMatrixAt(0, new THREE.Matrix4());
    for (const m of [this.body, this.wheels]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.disposables.push(m); }
    this.disposables.push(bg, wg, bm, wm, t); this.placeWheels();
  }
  private placeWheels() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (let w = 0; w < 4; w++) { const f = w < 2, sg = w % 2 ? -1 : 1; e.set(0, (f ? this.steer : 0) + (sg < 0 ? Math.PI : 0), sg * (f ? .045 : .018)); this.wheels.setMatrixAt(w, m.compose(p.set((sg * (f ? CAR.trackF : CAR.trackR)) / 2, .356, f ? CAR.a : -CAR.b), q.setFromEuler(e), s.set((f ? .30 : .38) / (WHEEL_HW * 2), 1, 1))); }
    this.wheels.instanceMatrix.needsUpdate = true; this.a.setW(0, this.steer * 5); this.a.needsUpdate = true;
  }
  setTeam(teamId: string, seat: 0 | 1, look?:Look): void {
    const t = dress(teamById(teamId),look), key=teamId+JSON.stringify(look);
    if (key !== this.team) {
      this.team = key; (this.array.image as { data: Uint8Array }).data = livery({ team: t, drivers: [t.drivers[0], t.drivers[1]] }, this.size, false); this.array.needsUpdate = true;
      this.u.uFinish.value[0].copy(finishOf(t)); this.color.set(t.ui);
      const ac = new THREE.Color(rim(t,look)); for (let i = 0; i < 4; i++) this.wc.setXYZ(i, ac.r, ac.g, ac.b); this.wc.needsUpdate = true;
    }
    this.a.setY(0, seat); this.a.needsUpdate = true;
  }
  update(dt: number): void {
    this.t += dt; this.u.uTime.value = this.t;
    this.c.setX(0, .12 + .10 * Math.sin(this.t * 1.6)); this.c.needsUpdate = true;
  }
  dispose(): void { this.group.removeFromParent(); for (const d of this.disposables) d.dispose(); }
}

const TUBES = [-5.6, -2.8, 0, 2.8, 5.6];

/** softbox set rendered once into the scene's environment */
function studioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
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
  setTeam(teamId: string, seat: 0 | 1, look?:Look): void;
  /** the camera swings round the car to a new place; `cut` = be there already */
  setShot(s: Shot, cut?: boolean, w?: number): void;
  /** what the camera shows right now */
  readonly shot: Shot;
  /** how fast the picture sweeps sideways, screen widths per second */
  readonly sweep: number;
  /** hang a circuit in the light, null takes it down */
  setCircuit(c: CircuitShape | null): void;
  /** a push through the lights: start pressed, team changed */
  surge(k: number): void;
  update(dt: number): void;
  dispose(): void;
}
/** the picture nobody asked for anything yet */
export const HOME: Shot = { ...blankShot(), az: .82, el: .05, r: 11.95, fov: 26, ty: .8, x: .375 };

export function createShowroomScene(renderer: THREE.WebGLRenderer, tier: QualityTier = 'high'): ShowroomScene {
  void loadFonts();
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#050608'); scene.name = 'showroom';
  scene.userData = { exposure: 1.05, bloom: .07, vignette: .30, contrast: 1.05, saturation: 1.03 };
  const env = studioEnv(renderer); scene.environment = env.texture;
  const camera = new THREE.PerspectiveCamera(26, 16 / 9, .3, 80), car = new ShowroomCar(tier), pivot = new THREE.Group(); pivot.add(car.group); scene.add(pivot);
  // hard lights only add sparkle and self-shadowing, the softboxes do the work
  const key = new THREE.DirectionalLight('#fff6ea', 1.5); key.position.set(-3.4, 7, 4.6); key.castShadow = tier !== 'low'; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006; key.shadow.normalBias = .02; key.shadow.radius = 4; const k = key.shadow.camera; k.left = k.bottom = -3.4; k.right = k.top = 3.4; k.near = 2; k.far = 14;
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
  const refl = tier !== 'low', rt = new THREE.WebGLRenderTarget(refl ? 960 : 4, refl ? 540 : 4, { type: THREE.HalfFloatType, samples: refl ? 2 : 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const vcam = new THREE.PerspectiveCamera(), tm = new THREE.Matrix4();
  const floorU = { tR: { value: rt.texture }, tB: { value: blobTexture() }, uTM: { value: tm }, uYaw: { value: new THREE.Vector2(0, 1) }, uCol: wallU.uCol, uOn: { value: 0 }, uRefl: { value: refl ? 1 : 0 }, uCam: { value: new THREE.Vector3() }, uLit: wallU.uLit };
  const floorM = new THREE.ShaderMaterial({ uniforms: floorU, vertexShader: 'uniform mat4 uTM; varying vec4 vR; varying vec3 p; void main(){ p = (modelMatrix * vec4(position, 1.0)).xyz; vR = uTM * vec4(p, 1.0); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }', fragmentShader: `uniform sampler2D tR; uniform sampler2D tB; uniform vec2 uYaw; uniform vec3 uCol; uniform vec3 uCam; uniform float uOn; uniform float uRefl; varying vec4 vR; varying vec3 p;
    float ring(float r, float a, float w){ return 1.0 - smoothstep(w, w + fwidth(r) * 1.5 + 1e-5, abs(r - a)); }
    void main(){ float r = length(p.xz);
      vec2 q = vec2(p.x * uYaw.y - p.z * uYaw.x, p.x * uYaw.x + p.z * uYaw.y); // into car space
      float ang = r > 0.01 ? atan(q.y, q.x) : 0.0;
      vec2 bu = vec2((q.x + 1.35) / 2.7, (3.35 - q.y) / 6.1); float sh = all(greaterThan(bu, vec2(0.0))) && all(lessThan(bu, vec2(1.0))) ? texture2D(tB, bu).r : 0.0;
      float disc = 1.0 - smoothstep(3.35, 3.37, r), grain = 0.5 + 0.5 * sin(r * 420.0) * (1.0 - smoothstep(0.3, 0.9, fwidth(r * 420.0) / 3.1416));
      vec3 c = mix(vec3(0.012, 0.0125, 0.014), vec3(0.020, 0.0205, 0.022) * (0.85 + 0.15 * grain), disc); c += vec3(0.055, 0.056, 0.060) * exp(-r * r * 0.085) * uOn;
      c *= 1.0 - 0.93 * smoothstep(0.02, 0.85, sh);
      vec3 V = normalize(uCam - p); float f = 0.05 + 0.75 * pow(clamp(1.0 - V.y, 0.0, 1.0), 4.0);
      if (uRefl > 0.5) { vec2 uv = vR.xy / max(vR.w, 1e-4); float b = mix(1.1, 2.6, 1.0 - disc); vec3 s = vec3(0.0); 
        for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + 0.4; s += textureLod(tR, uv + vec2(cos(a) * 0.0016, sin(a) * 0.0042) * b, b * 0.55).rgb; } c += min(s / 6.0, vec3(6.0)) * f * mix(0.72, 0.5, 1.0 - disc); }
      float seg = 1.0 - smoothstep(0.10, 0.14, abs(fract(ang * 11.4591559) - 0.5));
      c += mix(vec3(1.0), uCol, 0.92) * uOn * (ring(r, 3.36, 0.006) * 1.3 + ring(r, 3.52, 0.035) * seg * 0.10);
      c = mix(c, vec3(0.0045, 0.0052, 0.0065), smoothstep(7.5, 16.0, r)); gl_FragColor = vec4(c, 1.0); ${outChunk} }` });
  const floorG = new THREE.CircleGeometry(30, 64); floorG.rotateX(-Math.PI / 2); const floor = new THREE.Mesh(floorG, floorM); scene.add(floor);
  const clip = new THREE.Vector4(), plane = new THREE.Plane(), qv = new THREE.Vector4(), flipY = new THREE.Matrix4().makeScale(1, -1, 1);
  if (refl) floor.onBeforeRender = (r, _s, cam) => {
    const pc = cam as THREE.PerspectiveCamera; floorU.uCam.value.setFromMatrixPosition(pc.matrixWorld);
    // mirror the camera across y = 0; mirroring its own y too keeps the handedness (and face winding) intact
    vcam.matrixAutoUpdate = false; vcam.matrixWorldAutoUpdate = false; vcam.matrixWorld.copy(pc.matrixWorld).premultiply(flipY).multiply(flipY); vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert(); vcam.projectionMatrix.copy(pc.projectionMatrix);
    tm.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    // oblique near plane on the floor
    plane.normal.set(0, 1, 0); plane.constant = 0; plane.applyMatrix4(vcam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = vcam.projectionMatrix.elements;
    qv.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(qv)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1 - .003; P[14] = clip.w; vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
    const old = r.getRenderTarget(), au = r.shadowMap.autoUpdate, tone = r.toneMapping; floor.visible = false; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.state.buffers.depth.setMask(true); r.clear(); r.render(scene, vcam); r.setRenderTarget(old); r.shadowMap.autoUpdate = au; r.toneMapping = tone; floor.visible = true;
  }; else floor.onBeforeRender = (_r, _s, cam) => { floorU.uCam.value.setFromMatrixPosition(cam.matrixWorld); };

  let t = 0, since = 0, dim = 0, pend: [string, 0 | 1, Look?] | null = null, cur = '', surge = 0;
  const rig = new ShotRig(), eye = blankShot(); rig.cut(HOME);
  const pose = () => {
    // the camera stays on its axis and the room turns under it: the soft lights keep following the camera, so the paint is always lit at its best
    const a = camera.aspect, wide = smoothstep(1.2, 1.6, a), now = rig.now;
    Object.assign(eye, now, { az: 0, x: now.x * wide, fov: a > 1.5 ? now.fov : now.fov * Math.min(2, 1.5 / Math.max(a, .5)), el: now.el + .012 * Math.sin(t * .17), r: now.r * (1 - .05 * surge) });
    const yaw = -now.az, sy = Math.sin(yaw), cy = Math.cos(yaw); eye.tx = now.tx * cy + now.tz * sy; eye.tz = now.tz * cy - now.tx * sy;
    placeShot(camera, eye, 0, 0, 0, 0);
    pivot.rotation.y = yaw; floorU.uYaw.value.set(sy, cy); wallU.uSpin.value = yaw;
  };
  const setTeam = (id: string, seat: 0 | 1, look?:Look) => { if (id === cur && !pend) { car.setTeam(id, seat,look); return; } if (cur && !pend) rig.push('az', 1.5); pend = [id, seat,look]; if (!cur) dim = 0; };
  const update = (dt: number) => {
    t += dt; since += dt; surge = damp(surge, 0, 3.2, dt);
    // never quite still: a slow walk round the subject, less when standing close
    rig.step(dt, Math.sin(t * .16) * .16 * clamp01((rig.goal.r - 2) / 9));
    if (pend) { dim = Math.max(0, dim - dt * 6.5); if (dim <= 0) { car.setTeam(...pend); cur = pend[0]; pend = null; since = 0; } }
    else if (cur) dim = damp(dim, since > .16 ? 1 : 0, 6.5, dt);
    for (let i = 0; i < 5; i++) { const v = pend ? wallU.uLit.value[i] * Math.exp(-dt * 14) : cur ? clamp01((since - i * .055) * 16) : 0; wallU.uLit.value[i] = v; }
    light.update(dt); const k = light.level; wallU.uTube.value = 1 - .88 * k; wallU.uGlow.value = .75 * k + .5 * surge; wallU.uCol.value.copy(car.color).lerp(light.color, k);
    const flick = dim * (since < .45 ? .55 + .45 * Math.sin(since * 90) ** 2 : 1); scene.environmentIntensity = 0.02 + (1.18 + .5 * surge) * dim; key.intensity = 2.0 * flick; rimL.intensity = .3 + 1.9 * dim; rimR.intensity = .2 + 1.3 * dim; floorU.uOn.value = dim;
    car.update(dt); pose();
  };
  pose();
  return {
    scene, camera, car, setTeam, update, setShot: (s, cut, w) => { if (cut) rig.cut(s); else rig.to(s, w ?? 6.4); }, shot: rig.now,
    get sweep() { return rig.spin / (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect)); },
    setCircuit: (c) => light.show(c), surge: (k) => { surge = Math.max(surge, k); },
    dispose() { car.dispose(); env.dispose(); rt.dispose(); wallG.dispose(); wallM.dispose(); floorG.dispose(); floorM.dispose(); light.dispose(); key.shadow.map?.dispose(); },
  };
}
