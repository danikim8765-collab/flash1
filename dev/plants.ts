/** Plant bench. ?t=ardennes|airfield|… &q=low|medium|high &el=35 (sun) &d=18 (metres to the camera) &atlas=1 (the texture instead). Left of each pair: the near tree; right: its far card. */
import * as THREE from 'three';
import type { QualityTier } from '../src/core/types';
import type { ThemeId } from '../src/track/circuits';
import { Mats } from '../src/render/scenery/materials';
import { foliageFor } from '../src/render/scenery/foliage';
import { TIERS } from '../src/render/scenery/types';
const qs = new URLSearchParams(location.search), spec = TIERS[(qs.get('q') ?? 'medium') as QualityTier], canvas = document.getElementById('c') as HTMLCanvasElement;
const r = new THREE.WebGLRenderer({ canvas, antialias: true }); r.setSize(innerWidth, innerHeight, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.9;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#9db4cc');
const el = (+(qs.get('el') ?? 38) * Math.PI) / 180, az = (+(qs.get('az') ?? 130) * Math.PI) / 180, sun = new THREE.DirectionalLight('#fff0d8', 3.2); sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(50); scene.add(sun, new THREE.HemisphereLight('#b8cfe8', '#5a5a40', 1.5));
const P = await foliageFor((qs.get('t') ?? 'ardennes') as ThemeId, spec), none = {} as never, near = new Mats(spec, none, {}, 0, '#ffffff'), far = new Mats(spec, none, {}, 0, '#ffffff'); near.u.uNear.value = 1e6; far.u.uNear.value = 0.001;
const ks = Object.values(P.kinds), gap = 3, W = ks.reduce((s, k) => s + k.height * k.aspect * 2 + gap * 2, 0); let x = -W / 2;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: '#5d6b3a' })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
if (qs.get('atlas')) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: P.texture, alphaTest: 0.42, toneMapped: false })); scene.clear(); scene.add(m); const c = new THREE.OrthographicCamera(-innerWidth / innerHeight, innerWidth / innerHeight, 1, -1, -1, 1); r.render(scene, c); }
else {
  const card = new THREE.InstancedBufferGeometry(); card.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); card.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); card.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2)); card.setIndex([0, 1, 2, 0, 2, 3]);
  const pos: number[] = [], spr: number[] = [], tin: number[] = [], tri: Record<string, number> = {};
  for (const k of ks) {
    const w = k.height * k.aspect, im = new THREE.InstancedMesh(k.geo, near.foliage(P.texture), 1); im.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x + w / 2, 0, 0)); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.frustumCulled = false; scene.add(im); x += w + gap;
    pos.push(x + w / 2, 0, 0, k.height); spr.push(k.card.u0, k.card.v0, k.aspect, k.card.u1 - k.card.u0); tin.push(0.5, 0.5, 0.5, 0); x += w + gap; tri[k.name] = k.geo.index!.count / 3;
  }
  for (let i = 0; i < 9; i++) { const im = new THREE.InstancedMesh(P.tuft, near.foliage(P.texture), 1); im.setMatrixAt(0, new THREE.Matrix4().makeRotationY(i).setPosition(-4 + i, 0, 6 + (i % 3))); im.setColorAt(0, new THREE.Color(1, 1, 1)); im.frustumCulled = false; scene.add(im); }
  card.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4)); card.setAttribute('aSpr', new THREE.InstancedBufferAttribute(new Float32Array(spr), 4)); card.setAttribute('aTin', new THREE.InstancedBufferAttribute(new Float32Array(tin), 4)); card.instanceCount = ks.length;
  const r0 = ks[0].card, m = new THREE.Mesh(card, far.cards(P.texture, 'tree', new THREE.Vector4(0, r0.v1 - r0.v0, 0, 0))); m.frustumCulled = false; scene.add(m);
  const D = +(qs.get('d') ?? 0) || W / 2 / Math.tan(0.5) / 1.02, cam = new THREE.PerspectiveCamera((2 * Math.atan(Math.tan(0.5) / (innerWidth / innerHeight)) * 180) / Math.PI, innerWidth / innerHeight, 0.1, 900); cam.position.set(+(qs.get('x') ?? 0), +(qs.get('h') ?? 2.2), D); cam.lookAt(+(qs.get('x') ?? 0), qs.get('d') ? 4 : 6, 0);
  r.render(scene, cam); console.log('TRI', JSON.stringify(tri));
}
(window as unknown as Record<string, unknown>).__ready = true;
