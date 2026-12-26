/**
 * Planar reflection. The road under the car is flat enough within a mirror's reach (all circuits: < 0.5 m of sag in 60 m), so one
 * picture taken from below the road plane shows everything a wet road reflects: cars, their lights, signs, lamps, trees, the sky.
 * The ground shader looks it up by DIRECTION (reflected ray), not by position. That keeps it right on a road that leans or bends
 * away from the plane, and lets every ripple push the ray around.
 *
 * Left out of the picture: whatever has `userData.noMirror`, and in the scenery whatever is thin or far (ViewLod reads
 * `camera.userData.mirror`).
 */
import * as THREE from 'three';

export interface MirrorUniforms { uMirror: { value: THREE.Texture | null }; uMirrorVP: { value: THREE.Matrix4 }; uMirrorOn: { value: number }; uMirrorLod: { value: number }; uAirVP: { value: THREE.Matrix4 }; uAirTex: { value: THREE.Texture | null }; uAirUv: { value: THREE.Vector3 } }
export function mirrorUniforms(): MirrorUniforms {
  return { uMirror: { value: null }, uMirrorVP: { value: new THREE.Matrix4() }, uMirrorOn: { value: 0 }, uMirrorLod: { value: 0 }, uAirVP: { value: new THREE.Matrix4() }, uAirTex: { value: null }, uAirUv: { value: new THREE.Vector3() } };
}
/** room around the view so that a rippled ray still lands inside the picture */
const WIDER = 1.12;

export class Mirror {
  private rt: THREE.WebGLRenderTarget | null = null;
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly p = new THREE.Vector3(); private readonly n = new THREE.Vector3(); private readonly e = new THREE.Vector3(); private readonly t = new THREE.Vector3();
  private readonly plane = new THREE.Plane(); private readonly clip = new THREE.Vector4(); private readonly q = new THREE.Vector4();
  private readonly hidden: THREE.Object3D[] = [];
  constructor() { this.cam.userData.mirror = true; }

  private target(w: number, h: number): THREE.WebGLRenderTarget {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (!this.rt || Math.abs(this.rt.width - w) > 2 || Math.abs(this.rt.height - h) > 2) {
      this.rt?.dispose();
      this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
      this.rt.texture.name = 'flash-mirror';
    }
    return this.rt;
  }

  /** point and normal describe the road under the followed car */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, view: THREE.PerspectiveCamera, point: THREE.Vector3, normal: THREE.Vector3, w: number, h: number, u: MirrorUniforms): void {
    const rt = this.target(w, h), c = this.cam, e = view.matrixWorld.elements, { p, n, t } = this;
    n.copy(normal); this.e.set(e[12], e[13], e[14]);
    const height = this.e.sub(point).dot(n);
    if (height < 0.05) { u.uMirrorOn.value = 0; return; }
    this.e.set(e[12], e[13], e[14]);
    // eye, target and up vector mirrored in the plane: an ordinary picture taken from below, no flipped winding
    c.position.copy(this.e).addScaledVector(n, -2 * height);
    p.set(-e[8], -e[9], -e[10]); p.addScaledVector(n, -2 * p.dot(n));
    c.up.set(e[4], e[5], e[6]); c.up.addScaledVector(n, -2 * c.up.dot(n));
    t.copy(c.position).add(p); c.lookAt(t);
    c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(view.fov) / 2) * WIDER)); c.aspect = view.aspect; c.near = 0.2; c.far = view.far;
    c.updateProjectionMatrix(); c.updateMatrixWorld();
    u.uMirrorVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);

    // near plane = road plane (Lengyel): nothing below the asphalt gets into the picture
    this.plane.setFromNormalAndCoplanarPoint(n, t.copy(point).addScaledVector(n, 0.015)).applyMatrix4(c.matrixWorldInverse);
    const k = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), m = c.projectionMatrix.elements, q = this.q;
    q.set((Math.sign(k.x) + m[8]) / m[0], (Math.sign(k.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    k.multiplyScalar(2 / k.dot(q)); m[2] = k.x; m[6] = k.y; m[10] = k.z + 1; m[14] = k.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();

    this.hidden.length = 0; this.hide(scene, 0);
    const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    u.uMirrorOn.value = 0; u.uMirror.value = null;      // never read what is being written
    r.setRenderTarget(rt); r.render(scene, c);
    r.shadowMap.autoUpdate = auto;
    for (const o of this.hidden) o.visible = true;
    u.uMirror.value = rt.texture; u.uMirrorOn.value = 1; u.uMirrorLod.value = Math.log2(Math.max(1, h / 300));
  }
  /** flags sit on groups near the root, no need to walk the whole tree */
  private hide(o: THREE.Object3D, depth: number): void {
    for (const c of o.children) if (c.visible) { if (c.userData.noMirror) { c.visible = false; this.hidden.push(c); } else if (depth < 2) this.hide(c, depth + 1); }
  }
  dispose(): void { this.rt?.dispose(); this.rt = null; }
}
