/**
 * World engine: renderer, views, dynamic resolution, post. See shared.ts for fog/uniform notes for material authors.
 *
 * It draws two things that never share a frame: the world of a race, and the garage of the menus (`ViewSpec.scene`). Each has its own
 * quality (`tier`, `homeTier`), targets and dynamic resolution; `use` changes over, which happens behind a held picture.
 *
 * Per frame: world.update(...) → engine.render(views, dt).
 *  medium+  on a wet road the scene is drawn once more from below the road plane at reduced size (mirror.ts). Then every view renders into its own HDR target (a corner of a fixed-size buffer when dynamic resolution
 *           scales down), then a small bloom pyramid and ONE composite pass draw it to its rectangle on the canvas.
 *  low      views render straight to the canvas with the same tone curve.
 */
import * as THREE from 'three';
import type { QualityTier, Settings } from '../../core/types';
import type { Track } from '../../track/track';
import { Mirror } from './mirror';
import { Post, type PostOptions, type ViewTarget } from './post';
import type { Pace } from '../glance';
import { autoCap, gpuName, handheld, homeTier, ResolutionGovernor, resolveTier, setAutoCap, tierBelow, TIER_PARAMS, TURNING, urlTier, type TierParams } from './quality';
import './shared';
import { World } from './world';

export { World } from './world';
export type { WorldUniforms } from './shared';
export { fogUniforms } from './shared';
export type { ReflectedLight } from './lightmaps';

export interface ViewSpec {
  /** the engine sets aspect from rect */
  camera: THREE.PerspectiveCamera;
  /** fractions of the canvas, origin top-left */
  rect: { x: number; y: number; w: number; h: number };
  /** car id the view follows, -1 none */
  focusCar: number;
  /** m/s, drives radial blur / vignette */
  speed: number;
  /** 0..1 rain on lens */
  wetLens: number;
  /**
   * Onboard cameras: metres around the camera taken up by the player's own car. That part is never speed-blurred nor
   * smeared over the road. 0 / absent for cameras outside the car.
   */
  ownCar?: number;
  /** a fast pan or cut: how far the picture is dragged this frame (screen widths); hold 1 = the subject at screen x `cx` stays sharp */
  whip?: { x: number; y: number; hold: number; cx: number };
  /**
   * Render another scene (showroom) instead of the world. Optional `scene.userData`:
   * exposure (1), bloom (0.05), saturation (1), contrast (1.04), vignette (0.25).
   */
  scene?: THREE.Scene;
  /** with `scene`: at rest the picture stays for a while, so it gets every pixel, however slow the machine; while the camera turns round it, fewer will do */
  pace?: Pace;
  /** what the finale does to the picture: how much colour and light is left, 1 = untouched */
  grade?: { sat: number; light: number; vignette: number };
}
/** the finished race view, for whatever is laid over it on the canvas */
export interface FinishedFrame { renderer: THREE.WebGLRenderer; /** canvas in CSS pixels */ w: number; h: number; dpr: number; /** the picture before the tone curve; null where a view goes straight to the canvas */ hdr: THREE.Texture | null; /** the part of it that is used */ u: number; v: number; exposure: number }
export interface PrepareHook { (camera: THREE.PerspectiveCamera, view: ViewSpec, index: number): void }
export interface EngineStats { fps: number; frameMs: number; calls: number; triangles: number; scale: number }

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly beforeView = new Set<PrepareHook>();
  /** drawn over the finished frame, right before it is shown */
  overlay: ((f: FinishedFrame) => void) | null = null;
  private readonly frame: FinishedFrame;
  readonly stats: EngineStats = { fps: 60, frameMs: 16.7, calls: 0, triangles: 0, scale: 1 };
  /** true while the WebGL context is gone; render() is a no-op then */
  contextLost = false;
  world: World | null = null;
  /** set by dev pages to freeze dynamic resolution */
  lockScale = 0;
  /** the canvas does not show what it should any more (resized, other settings, context lost): draw again even if nothing has moved */
  stale = true;
  /** frames drawn so far */
  drawn = 0;

  private settings: Settings;
  /** of the races, and of the garage; `params` are those in use */
  private race: TierParams; private home: TierParams; private params: TierParams;
  private showing = false; private sparing = false;
  private post: Post | null = null;
  private targets: ViewTarget[] = [];
  private readonly mirror = new Mirror();
  private readonly mp = new THREE.Vector3(); private readonly mn = new THREE.Vector3(0, 1, 0);
  private split = 1;
  private readonly worldGov = new ResolutionGovernor(1, 60); private readonly homeGov = new ResolutionGovernor(1, 60);
  private goal = 60;
  private readonly size = new THREE.Vector2(1, 1);
  private pr = 1;
  private lowScale = 1;
  private last = 0;
  private emaMs = 16.7;
  private time = 0;
  private loadToken = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(readonly canvas: HTMLCanvasElement, settings: Settings) {
    this.settings = { ...settings };
    // the context decides about canvas anti-aliasing once; only the direct path profits from it
    const probe = document.createElement('canvas').getContext('webgl2');
    const first = probe ? resolveTier(settings, probe) : 'low';
    probe?.getExtension('WEBGL_lose_context')?.loseContext();
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: first === 'low', alpha: false, stencil: false, depth: true, powerPreference: 'high-performance' }));
    this.frame = { renderer: r, w: 1, h: 1, dpr: 1, hdr: null, u: 1, v: 1, exposure: 1 };
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.info.autoReset = false;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0x000000, 1);
    this.params = this.race = this.home = TIER_PARAMS[first]; this.goal = settings.targetFps;
    canvas.addEventListener('webglcontextlost', this.onLost, false);
    canvas.addEventListener('webglcontextrestored', this.onRestored, false);
    this.applySettings(settings);
  }

  /** what the races are drawn with */
  get tier(): QualityTier { return this.race.tier; }
  /** what the garage is drawn with: does not go down with the races */
  get homeTier(): QualityTier { return this.home.tier; }
  private get gov(): ResolutionGovernor { return this.showing ? this.homeGov : this.worldGov; }
  /** share of the pixel ratio the targets are made for. The garage at rest has all of it */
  private get top(): number { return this.showing ? 1 : this.worldGov.max; }
  /** unmasked GPU string, for a settings page or bug report */
  get gpu(): string { return gpuName(this.renderer.getContext() as WebGL2RenderingContext); }

  private onLost = (e: Event) => { e.preventDefault(); this.contextLost = true; };
  /** called after a lost WebGL context came back: rebuild whatever dropped its CPU copy (car liveries do) */
  readonly afterRestore = new Set<() => void>();
  private onRestored = () => { this.contextLost = false; this.last = 0; this.stale = true; this.world?.contextRestored(); this.resize(); for (const f of this.afterRestore) f(); };

  applySettings(s: Settings): void {
    if (s.targetFps !== this.settings.targetFps) this.goal = s.targetFps;
    this.settings = { ...s };
    const race = resolveTier(s, this.renderer.getContext() as WebGL2RenderingContext), gpu = this.gpu;
    const fit = (p: TierParams) => (s.postfx || !p.post ? p : { ...p, bloom: false, ao: 0, air: 0 });
    this.race = fit(TIER_PARAMS[race]); this.home = fit(TIER_PARAMS[homeTier(race, gpu, handheld(gpu))]);
    this.worldGov.configure(Math.min(1, Math.max(0.5, s.renderScale)), this.goal, s.dynamicRes); this.homeGov.configure(1, this.goal, s.dynamicRes);
    // turning the garage at less than the full pixel ratio is for machines that were not said to be fast
    this.sparing = s.dynamicRes && this.race.tier !== 'high' && this.race.tier !== 'ultra';
    this.setUp();
  }
  /** pictures per second that can be had here: the player's wish, or less where the screen shows no more */
  aim(fps: number): void { this.goal = this.worldGov.target = this.homeGov.target = fps; }
  /** the targets, passes and switches for one of the two pictures */
  private setUp(): void {
    const s = this.settings, p = (this.params = this.showing ? this.home : this.race);
    this.renderer.shadowMap.enabled = s.shadows && p.shadowMap > 0;
    // HDR path: the curve lives in the composite. Direct path: in every material.
    this.renderer.toneMapping = p.post ? THREE.NoToneMapping : THREE.CustomToneMapping;
    const opt: PostOptions = { edgeAA: p.fxaa, ao: p.ao, air: p.air };
    if (p.post) { if (!this.post) this.post = new Post(opt); else { this.dropTargets(); this.post.configure(opt); } this.post.prepare(this.renderer); }
    else if (this.post) { this.dropTargets(); this.post.dispose(); this.post = null; }
    this.world?.applyShadow(this.shadowParams(), s.shadows && this.race.shadowMap > 0);
    this.lowScale = 1; this.last = 0;
    this.resize();
  }
  /** change over between the garage and the world */
  private use(garage: boolean): void {
    if (garage === this.showing) return; this.showing = garage; this.last = 0;
    if (this.race.tier !== this.home.tier || this.worldGov.max < 1) this.setUp(); // or else everything is right as it is
  }
  setSplit(viewCount: number): void {
    const n = Math.max(1, Math.min(2, viewCount));
    if (n === this.split) return;
    this.split = n;
    this.world?.applyShadow(this.shadowParams(), this.settings.shadows && this.race.shadowMap > 0);
    this.dropTargets(); this.bindTarget(); this.stale = true;
  }
  private shadowParams(): TierParams {
    // two views draw the shadow map twice: keep the same texel density over a smaller area
    const p = this.race; return this.split > 1 && p.shadowMap ? { ...p, shadowMap: 1024, shadowHalf: p.shadowHalf * (1024 / p.shadowMap) * 1.15 } : p;
  }

  resize(): void {
    const c = this.canvas, w = Math.max(1, c.clientWidth || window.innerWidth), h = Math.max(1, c.clientHeight || window.innerHeight), p = this.params;
    this.pr = Math.min(window.devicePixelRatio || 1, p.dpr, Math.sqrt(p.maxPixels / (w * h)));
    this.size.set(w, h);
    this.stale = true; if (!p.post) this.pr *= this.lowScale * this.top;
    this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false);
    this.dropTargets(); this.bindTarget();
  }
  private dropTargets(): void { if (this.post) for (const t of this.targets) this.post.disposeTarget(t); this.targets.length = 0; }
  private target(i: number, w: number, h: number): ViewTarget {
    let t = this.targets[i];
    if (!t || Math.abs(t.w - w) > 2 || Math.abs(t.h - h) > 2) {
      if (t) this.post!.disposeTarget(t);
      t = this.targets[i] = this.post!.createTarget(w, h, this.params.msaa, this.params.bloom);
    }
    return t;
  }
  /** Leaves the HDR target bound so that renderer.compile()/compileAsync() called from outside builds the right shader variants. */
  private bindTarget(): void {
    if (!this.post) { this.renderer.setRenderTarget(null); return; }
    const [w, h] = this.viewPixels(1 / this.split, 1);
    this.renderer.setRenderTarget(this.target(0, this.split > 1 && this.settings.splitDir === 'horizontal' ? Math.round(this.size.x * this.pr * this.top) : w, this.split > 1 && this.settings.splitDir === 'horizontal' ? Math.round((this.size.y * this.pr * this.top) / 2) : h).hdr);
  }
  private viewPixels(fw: number, fh: number): [number, number] {
    return [Math.max(8, Math.round(this.size.x * this.pr * fw * this.top)), Math.max(8, Math.round(this.size.y * this.pr * fh * this.top))];
  }

  /** Compile every shader of a scene for the current output path, without blocking where the driver supports it. */
  async compile(camera: THREE.PerspectiveCamera, scene: THREE.Scene = this.scene): Promise<void> {
    this.use(scene !== this.scene); this.bindTarget();
    await this.renderer.compileAsync(scene, camera).catch(() => undefined);
  }

  async loadWorld(track: Track, onProgress?: (p: number, label: string) => void): Promise<World> {
    const token = ++this.loadToken; this.use(false);
    this.world?.dispose(); this.world = null;
    this.renderer.renderLists.dispose();
    const w = await World.create(track, this.scene, this.renderer, this.shadowParams(), this.settings.shadows && this.race.shadowMap > 0, async (p, label) => {
      onProgress?.(p, label);
      await new Promise<void>((r) => setTimeout(r, 0)); // let the loading screen paint
    });
    if (token !== this.loadToken) { w.dispose(); throw new Error('loadWorld: superseded by a newer call'); }
    this.world = w;
    this.last = 0;
    return w;
  }

  render(views: ViewSpec[], dt: number): void {
    if (this.contextLost || !views.length) return;
    const garage = !!views[0].scene, pace = garage ? views[0].pace : undefined; this.use(garage); this.stale = false; this.drawn++;
    const r = this.renderer, now = performance.now(), st = this.stats;
    if (this.last) {
      const ms = now - this.last;
      if (ms < 250) this.emaMs += (ms - this.emaMs) * 0.08;
      if (this.settings.dynamicRes && !this.lockScale && pace !== 'rest') this.governor(ms);
    }
    this.last = now;
    this.time = (this.time + dt) % 3600;
    r.info.reset();
    const world = this.world, usesWorld = views.some((v) => !v.scene);
    if (world && usesWorld) world.beginFrame();

    const scale = this.lockScale || (pace === 'rest' ? 1 : Math.min(this.gov.scale, pace === 'turn' && this.sparing ? TURNING / this.pr : 1)), W = this.size.x, H = this.size.y;
    for (let i = 0; i < views.length; i++) {
      const v = views[i], cam = v.camera, gap = views.length > 1 ? 2 / this.pr : 0;
      // rectangle on the canvas in CSS pixels, trimmed by a hairline where two views meet
      const x0 = v.rect.x * W + (v.rect.x > 0.001 ? gap : 0), x1 = (v.rect.x + v.rect.w) * W - (v.rect.x + v.rect.w < 0.999 ? gap : 0);
      const y0 = v.rect.y * H + (v.rect.y > 0.001 ? gap : 0), y1 = (v.rect.y + v.rect.h) * H - (v.rect.y + v.rect.h < 0.999 ? gap : 0);
      const cw = x1 - x0, ch = y1 - y0;
      cam.aspect = cw / ch;
      if (cam.far < 3200) cam.far = 3200;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      const scene = v.scene ?? this.scene;
      if (!v.scene && world) world.prepareView(i, cam);
      for (const h of this.beforeView) h(cam, v, i);

      if (!this.post) {
        r.toneMappingExposure = v.scene ? num(v.scene.userData.exposure, 1) : (world?.look.exposure ?? 1);
        r.setRenderTarget(null);
        r.setViewport(x0, H - y1, cw, ch); r.setScissor(x0, H - y1, cw, ch); r.setScissorTest(true);
        r.render(scene, cam);
        continue;
      }
      const [tw, th] = this.viewPixels(v.rect.w, v.rect.h), t = this.target(i, tw, th), k = scale / this.top;
      const uw = Math.max(8, Math.round((t.w * k) / 2) * 2), uh = Math.max(8, Math.round((t.h * k) / 2) * 2);
      const pw = Math.min(uw, t.w), ph = Math.min(uh, t.h);
      const wet = !v.scene && !!world && this.params.mirror > 0 && (views.length === 1 || this.params.rich) && world.wantsMirror;
      if (!v.scene && world) {
        const m = world.mirror; m.uMirrorOn.value = 0;
        if (wet) {
          world.mirrorPlane(i, cam, this.mp, this.mn);
          // follows the dynamic resolution in three coarse steps, a new size means a new target
          const q = this.params.mirror * (k > 0.84 ? 1 : k > 0.68 ? 0.82 : 0.66);
          this.mirror.render(r, scene, cam, this.mp, this.mn, t.w * q, t.h * q, m);
          // comes in with the water, not with a jump when the first drops fall
          if (m.uMirrorOn.value) m.uMirrorOn.value = Math.max(0.001, THREE.MathUtils.smoothstep(world.uniforms.uWet.value, 0.02, 0.2));
        }
        // last frame's lit mist is mirrored too
        m.uAirVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); m.uAirTex.value = t.air?.texture ?? null; m.uAirUv.value.set(t.air && this.airOn ? 1 : 0, 0, 0);
      }
      t.hdr.viewport.set(0, 0, pw, ph); t.hdr.scissor.set(0, 0, pw, ph); t.hdr.scissorTest = pw < t.w || ph < t.h;
      r.setRenderTarget(t.hdr);
      // the mirror pass has already brought every matrix up to date
      const auto = scene.matrixWorldAutoUpdate; if (wet) scene.matrixWorldAutoUpdate = false;
      r.render(scene, cam);
      scene.matrixWorldAutoUpdate = auto;
      const look = v.scene ? null : world?.look ?? null, ud = scene.userData;
      const exposure = look ? look.exposure : num(ud.exposure, 1);
      this.airOn = this.depthPasses(v, t, pw, ph);
      this.post.bloom(r, t, pw, ph, exposure);
      this.composite(v, t, pw, ph, exposure, x0, H - y1, cw, ch);
    }
    r.setScissorTest(false);
    if (this.overlay) {
      const f = this.frame, t = this.post ? this.targets[0] : null, k = scale / this.top; f.w = W; f.h = H; f.dpr = this.pr; f.hdr = t?.hdr.texture ?? null;
      f.u = t ? Math.min(1, Math.round((t.w * k) / 2) * 2 / t.w) : 1; f.v = t ? Math.min(1, Math.round((t.h * k) / 2) * 2 / t.h) : 1; f.exposure = world?.look.exposure ?? 1; this.overlay(f);
    }
    st.calls = r.info.render.calls; st.triangles = r.info.render.triangles;
    st.frameMs = this.emaMs; st.fps = 1000 / this.emaMs; st.scale = this.post ? scale : this.lowScale * this.top;
    if (this.post && this.targets[0]) r.setRenderTarget(this.targets[0].hdr);
  }

  /** nothing was drawn this time, on purpose: the time until the next frame says nothing about the machine */
  rest(): void { this.last = 0; }
  get resting(): boolean { return !this.last; }

  /** copy what was just drawn into a flat picture. Only valid right after render(), before the browser takes the frame away */
  still(to: HTMLCanvasElement, max = 1600): boolean {
    const c = this.renderer.domElement, k = Math.min(1, max / Math.max(1, c.width)), g = to.getContext('2d', { alpha: false });
    if (!g || this.contextLost || !c.width) return false;
    const w = Math.round(c.width * k), h = Math.round(c.height * k); if (to.width !== w || to.height !== h) { to.width = w; to.height = h; }
    g.drawImage(c, 0, 0, w, h); return true;
  }

  private airOn = false;
  /** contact shade and lit mist, both from the resolved depth buffer. Returns whether there is any mist. */
  private depthPasses(v: ViewSpec, t: ViewTarget, pw: number, ph: number): boolean {
    const r = this.renderer, post = this.post!, a = post.air, d = t.hdr.depthTexture, world = v.scene ? null : this.world, x = pw / t.w, y = ph / t.h, cam = v.camera;
    if (!d) return false;
    if (t.ao) { a.setup(a.ao, d, cam, x, y); post.pass(r, t.rawAo!, a.ao); post.blur(r, t.rawAo!, t.ao, a.blurAo); }
    if (!t.air || !world) return false;
    const look = world.look;
    if (look.mist > 0.01) {
      const u = a.lamps.uniforms, e = cam.matrixWorld.elements;
      a.setup(a.lamps, d, cam, x, y); world.fillMist(u, cam);
      (u.uBasis.value as THREE.Matrix3).set(e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]); (u.uEye.value as THREE.Vector3).set(e[12], e[13], e[14]);
      post.pass(r, t.rawAir!, a.lamps); post.blur(r, t.rawAir!, t.air, a.blurAir); return true;
    }
    const sun = world.sunDisc; if (!sun || look.shafts * world.sunGlare < 0.02) return false;
    const e = cam.matrixWorld.elements, facing = -(e[8] * sun.x + e[9] * sun.y + e[10] * sun.z); if (facing < 0.12) return false;
    this.tmp.set(e[12] + sun.x * 1000, e[13] + sun.y * 1000, e[14] + sun.z * 1000).project(cam);
    a.setup(a.shafts, d, cam, x, y);
    const u = a.shafts.uniforms, k = look.shafts * world.sunGlare * Math.min(1, (facing - 0.12) * 2.2);
    (u.uSunPos.value as THREE.Vector2).set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5); (u.uTint.value as THREE.Color).setRGB(look.hazeSun[0] * k, look.hazeSun[1] * k, look.hazeSun[2] * k);
    post.pass(r, t.rawAir!, a.shafts); post.blur(r, t.rawAir!, t.air, a.blurAir); return true;
  }

  private composite(v: ViewSpec, t: ViewTarget, pw: number, ph: number, exposure: number, x: number, y: number, cw: number, ch: number): void {
    const r = this.renderer, post = this.post!, u = post.comp.uniforms, world = v.scene ? null : this.world, look = world?.look, ud = v.scene?.userData ?? {};
    u.tHdr.value = t.hdr.texture; u.tBloom.value = post.bloomTexture(t);
    (u.uUv.value as THREE.Vector2).set(pw / t.w, ph / t.h);
    (u.uTexel.value as THREE.Vector2).set(1 / pw, 1 / ph);
    const gr = v.grade; u.uExposure.value = exposure * (gr?.light ?? 1); u.uTime.value = this.time; u.uAspect.value = cw / ch;
    u.uBloom.value = this.params.bloom ? (look ? look.bloom : num(ud.bloom, 0.05)) : 0;
    u.uSat.value = (look ? look.saturation : num(ud.saturation, 1)) * (gr?.sat ?? 1); u.uContrast.value = look ? look.contrast : num(ud.contrast, 1.04);
    u.tAir.value = t.air?.texture ?? post.black; u.uAir.value = this.airOn ? 1 : 0; if (t.air) (u.uAirTexel.value as THREE.Vector2).set(0.6 / t.air.width, 0.6 / t.air.height);
    u.uAo.value = t.ao ? (look ? look.shade : num(ud.shade, 0.7)) : 0;
    if (t.ao) { u.tAo.value = t.ao.texture; u.tDepth.value = t.hdr.depthTexture; (u.uAoTexel.value as THREE.Vector2).set(1 / t.ao.width, 1 / t.ao.height); (u.uProj.value as THREE.Vector4).set(v.camera.near, v.camera.far, 0, 0); }
    u.uGrain.value = this.settings.postfx ? (look ? look.grain : num(ud.grain, 0.008)) : 0;
    const bt = u.uBloomTint.value as THREE.Vector3; if (look) bt.set(...look.bloomTint); else bt.set(1, 1, 1);
    const a = u.uShadowTint.value as THREE.Vector3, b = u.uLightTint.value as THREE.Vector3;
    if (look) { a.set(...look.shadowTint); b.set(...look.lightTint); } else { a.set(1, 1, 1); b.set(1, 1, 1); }
    const fx = this.settings.postfx, sp = Math.min(1, Math.max(0, (v.speed - 28) / 62));
    u.uBlur.value = fx && !v.scene ? this.settings.motionBlur * sp * sp * 0.066 : 0;
    const wh = v.whip, wk = fx && wh ? Math.min(1, this.settings.motionBlur * 2.2) : 0, wq = u.uWhip.value as THREE.Vector4;
    if (wh && wk > 0) wq.set(THREE.MathUtils.clamp(wh.x * wk, -0.3, 0.3), THREE.MathUtils.clamp(wh.y * wk, -0.3, 0.3), wh.hold, wh.cx); else wq.set(0, 0, 0, 0.5);
    u.uOwn.value = v.scene ? 0 : (v.ownCar ?? 0) / 16;
    u.uWetLens.value = fx ? Math.min(1, Math.max(0, v.wetLens)) : 0;
    u.uVignette.value = (look ? look.vignette : num(ud.vignette, 0.25)) + 0.12 * sp + (gr?.vignette ?? 0);
    // upscaled images want a little more bite
    u.uSharp.value = this.params.msaa >= 4 ? 0.22 : 0.3 + 0.35 * (1 - pw / Math.max(1, cw * this.pr));
    const s = u.uSun.value as THREE.Vector4, c = u.uCentre.value as THREE.Vector2;
    s.set(0.5, 2, 0, 0); c.set(0.5, 0.5);
    // the blur opens from where the view is heading: a point far down the road, level with the camera
    const e = v.camera.matrixWorld.elements;
    this.tmp.set(e[12] - e[8] * 400, e[13], e[14] - e[10] * 400).project(v.camera);
    if (this.tmp.z < 1) c.set(0.5, THREE.MathUtils.clamp(this.tmp.y * 0.5 + 0.5, 0.25, 0.8));
    if (world?.sunDisc && world.sunGlare > 0.02 && fx) {
      const d = world.sunDisc; this.tmp.set(e[12] + d.x * 1000, e[13] + d.y * 1000, e[14] + d.z * 1000);
      const facing = -(e[8] * d.x + e[9] * d.y + e[10] * d.z);
      this.tmp.project(v.camera);
      if (facing > 0.05 && Math.abs(this.tmp.x) < 1 && Math.abs(this.tmp.y) < 1) {
        s.set(this.tmp.x * 0.5 + 0.5, this.tmp.y * 0.5 + 0.5, world.sunGlare, 1);
        (u.uSunTint.value as THREE.Color).setRGB(...look!.sun);
      }
    }
    r.setRenderTarget(null);
    r.setViewport(x, y, cw, ch); r.setScissor(x, y, cw, ch); r.setScissorTest(true);
    const auto = r.autoClear; r.autoClear = false;
    post.fs.draw(r, post.comp);
    r.autoClear = auto;
  }

  // ───────────── automatic quality: when even the smallest picture is too slow, take the next tier down
  /** a step down that is being judged: did it help? */
  private trial: { was: QualityTier | null; p: number } | null = null;
  private undo: { was: QualityTier | null } | null = null;
  private settled = false;
  /** auto mode only: this machine cannot hold the current tier */
  get struggling(): boolean { return !this.showing && this.gov.struggling && !this.settled && !this.trial && this.settings.quality === 'auto' && !urlTier() && this.tier !== 'low'; }
  /** struggling below 30 frames a second: worth one hitch in the middle of a race */
  get crawling(): boolean { return this.struggling && this.gov.p > 36; }
  /** One tier down, remembered for the next visit. Recompiles shaders, so call it where a hitch does not hurt. */
  lowerTier(): boolean {
    const next = tierBelow(this.tier); if (!next) return false;
    this.trial = { was: autoCap(), p: this.gov.p };
    setAutoCap(next); this.applySettings(this.settings);
    return true;
  }
  /** Give the picture back if the last step down changed nothing (a browser capped at 30 fps, say). Call between races. */
  settle(): boolean {
    if (!this.undo) return false;
    setAutoCap(this.undo.was); this.undo = null; this.settled = true; this.applySettings(this.settings);
    return true;
  }
  /** forget what was learned, e.g. when the player picks "auto" again */
  resetAuto(): void { setAutoCap(null); this.trial = this.undo = null; this.settled = false; }

  private governor(ms: number): void {
    this.gov.push(ms);
    if (!this.showing && this.trial && this.gov.windows >= 5) { if (this.gov.p > this.trial.p * 0.95) this.undo = { was: this.trial.was }; this.trial = null; }
    if (this.post) return;
    // the direct path can only change the canvas itself: few, coarse steps
    const want = this.gov.scale / this.top, step = want > 0.93 ? 1 : want > 0.8 ? 0.86 : want > 0.68 ? 0.74 : 0.62;
    if (step < this.lowScale || (step > this.lowScale && want > this.lowScale + 0.1)) { this.lowScale = step; this.resize(); }
  }

  dispose(): void {
    this.loadToken++;
    this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.world?.dispose(); this.world = null;
    this.dropTargets(); this.post?.dispose(); this.post = null; this.mirror.dispose();
    this.renderer.dispose();
  }
}
const num = (v: unknown, d: number): number => (typeof v === 'number' ? v : d);
