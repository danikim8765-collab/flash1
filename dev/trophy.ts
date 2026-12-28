/** Medal lab: ?tier=gold|silver|bronze&t=2 (seconds after the blow) &c=circuit &night=1 &back (a picture to stand in for the race: ?back=/path) */
import * as THREE from 'three';
import { mapOf } from '../src/ui/maps';
import { fit, type Tier } from '../src/render/trophy/shape';
import { Trophy } from '../src/render/trophy/medal';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => +(q.get(k) ?? d);
const r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(innerWidth, innerHeight); r.outputColorSpace = THREE.SRGBColorSpace; document.body.append(r.domElement);
await Promise.all([document.fonts.load("900 40px 'Flash Latin'"), document.fonts.ready]);
const back = new THREE.TextureLoader().load(q.get('back') ?? '', () => draw()); back.colorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(); scene.background = back; const cam = new THREE.PerspectiveCamera();
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType });
const T = new Trophy(), id = q.get('c') ?? 'marea'; T.night = num('night', 0);
const t0 = performance.now(); T.prepare(r, fit(mapOf(id).p, true), true, 'FLASH ONE', id.toUpperCase(), num('size', 1024)); console.log('! prepare ms ' + Math.round(performance.now() - t0));
function draw(tier = (q.get('tier') ?? 'gold') as Tier, t = num('t', 3), o: Partial<typeof T.goal> = {}) {
  Object.assign(T.goal, { x: 0, y: 0, size: 0.27 }, o); T.strike(tier); const step = 1 / 60; while (T.t < t) T.update(step, step * 60);
  const s = r.outputColorSpace; r.setRenderTarget(rt); r.render(scene, cam); r.setRenderTarget(null); r.outputColorSpace = s; r.render(scene, cam);
  T.render({ renderer: r, w: innerWidth, h: innerHeight, dpr: 1, hdr: q.has('low') ? null : rt.texture, u: 1, v: 1, exposure: 1 });
}
draw(); Object.assign(window, { lab: { draw, T, r }, __ready: true });
