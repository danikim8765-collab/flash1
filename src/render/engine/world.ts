import * as THREE from 'three';
import { DEG, clamp01, lerp, smoothstep } from '../../core/math';
import type { QualityTier, WeatherState } from '../../core/types';
import type { ThemeId } from '../../track/circuits';
import type { Ground } from '../../sim/ground';
import { blankSample, type Track } from '../../track/track';
import { buildDecals, DecalAtlas } from './decals';
import { GROUND_FRAG, GROUND_VERT } from './groundShader';
import { buildHorizon, buildTerrain, heightTexture, HORIZON_FRAG, HORIZON_VERT, SEA_FRAG, SEA_VERT } from './landscape';
import { TrackLights, type ReflectedLight } from './lightmaps';
import { cloneLook, LOOKS, mixLook, type Look, type ThemeLook } from './looks';
import { mirrorUniforms, type MirrorUniforms } from './mirror';
import type { TierParams } from './quality';
import { buildRibbon, prepareRibbon } from './ribbon';
import { RoadState } from './roadState';
import { createWorldUniforms, FOG, fogUniforms, type WorldUniforms } from './shared';
import { Sky, type SkyState } from './sky';
import { sharedTextures } from './textures';

type RGB = [number, number, number];
/** linear albedos per theme */
interface Palette { grassA: RGB; grassB: RGB; soil: RGB; rock: RGB; gravel: RGB; bandA: RGB; bandB: RGB; kerbA: RGB; kerbB: RGB; tar: RGB; patchy: number; cracks: number; dust: number; canyon: number; /** film of moisture that never dries off the racing line */ damp?: number;
  /** strength of the rubbered-in groove, sheen of dry asphalt toward the light, softness of puddle edges, sheen of grass and soil, length of mirrored tail lights */
  groove?: number; sheen?: number; puddle?: number; turf?: number; streak?: number }
const PALETTES: Record<ThemeId, Palette> = {
  river: { grassA: [0.058, 0.112, 0.024], grassB: [0.128, 0.168, 0.045], soil: [0.17, 0.125, 0.075], rock: [0.24, 0.225, 0.19], gravel: [0.42, 0.38, 0.31], bandA: [0.012, 0.20, 0.15], bandB: [0.66, 0.15, 0.075], kerbA: [0.62, 0.035, 0.026], kerbB: [0.72, 0.71, 0.68], tar: [0.138, 0.141, 0.145], patchy: 0.55, cracks: 0.12, dust: 0.05, canyon: 28, groove: 1.2, sheen: 1.7, puddle: 0.26, turf: 0.6, streak: 1.6 },
  coast: { grassA: [0.102, 0.122, 0.040], grassB: [0.245, 0.205, 0.092], soil: [0.33, 0.235, 0.14], rock: [0.40, 0.345, 0.27], gravel: [0.50, 0.42, 0.30], bandA: [0.008, 0.155, 0.235], bandB: [0.62, 0.115, 0.055], kerbA: [0.62, 0.028, 0.022], kerbB: [0.70, 0.69, 0.66], tar: [0.138, 0.142, 0.149], patchy: 0.8, cracks: 0.25, dust: 0.07, canyon: 24, groove: 1.4, sheen: 2.3, puddle: 0.3, streak: 1.8 },
  forest: { grassA: [0.043, 0.079, 0.024], grassB: [0.092, 0.118, 0.040], soil: [0.085, 0.070, 0.045], rock: [0.165, 0.165, 0.155], gravel: [0.34, 0.325, 0.30], bandA: [0.012, 0.12, 0.07], bandB: [0.55, 0.53, 0.47], kerbA: [0.60, 0.022, 0.022], kerbB: [0.70, 0.70, 0.68], tar: [0.122, 0.126, 0.13], patchy: 0.72, cracks: 0.22, dust: 0.08, canyon: 26, puddle: 0.24, turf: 0.35, streak: 1.6 },
  desert: { grassA: [0.46, 0.335, 0.215], grassB: [0.37, 0.25, 0.15], soil: [0.44, 0.325, 0.215], rock: [0.27, 0.165, 0.11], gravel: [0.55, 0.37, 0.22], bandA: [0.028, 0.055, 0.21], bandB: [0.66, 0.33, 0.05], kerbA: [0.028, 0.055, 0.24], kerbB: [0.72, 0.68, 0.60], tar: [0.165, 0.157, 0.15], patchy: 0.86, cracks: 0.12, dust: 0.4, canyon: 22 },
  city: { grassA: [0.082, 0.083, 0.09], grassB: [0.115, 0.113, 0.112], soil: [0.10, 0.10, 0.105], rock: [0.14, 0.14, 0.15], gravel: [0.25, 0.25, 0.25], bandA: [0.0, 0.34, 0.33], bandB: [0.52, 0.03, 0.22], kerbA: [0.62, 0.022, 0.05], kerbB: [0.72, 0.72, 0.72], tar: [0.128, 0.129, 0.134], patchy: 0.58, cracks: 0.22, dust: 0.08, canyon: 13, damp: 0.34 },
};

export const MAX_CAR_LIGHTS = 8;

/** What a car body needs to mirror the street: same maps and scale as the wet road. Live uniform objects. */
export interface StreetLight { uNeon: THREE.IUniform; uPool: THREE.IUniform; uStreet: { value: THREE.Vector4 } }

export interface WorldStats { road: number; decals: number; terrain: number; triangles: number }

export class World {
  readonly group = new THREE.Group();
  private readonly ground = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly uniforms: WorldUniforms;
  /** current blended look (exposure, grade …), read by the composite pass */
  readonly look: Look;
  /** position of the visible sun disc; null at night. The composite pass draws glare from it. */
  readonly sunDisc: THREE.Vector3 | null;
  /** 0..1 how strongly the disc shines through right now */
  sunGlare = 0;
  /**
   * Red rear lights mirrored in the wet road: up to 8 × (x, y, z, brightness). Write positions of the cars near the
   * camera (y ≈ road + 0.35, brightness 0..1, blink it for the rain light), then set `carLightCount.value`.
   */
  readonly carLights: THREE.Vector4[] = Array.from({ length: MAX_CAR_LIGHTS }, () => new THREE.Vector4());
  readonly carLightCount = { value: 0 };
  /** planar reflection and mirrored mist, written by the engine before each view */
  readonly mirror: MirrorUniforms = mirrorUniforms();
  /** neon walls and light pools for the car paint (uStreet = lap length, distance of the walls, strength, light pools) */
  readonly street: StreetLight;
  readonly stats: WorldStats = { road: 0, decals: 0, terrain: 0, triangles: 0 };

  /** what the race has done to the ground, for every shader that shows it */
  readonly road: RoadState;
  private readonly rows = new Int32Array(2).fill(-1);
  private readonly theme: ThemeLook;
  private readonly rainLook: Look;
  private readonly sky: Sky;
  private readonly noise: THREE.Texture;
  private readonly lights: TrackLights;
  private readonly trash: { dispose(): void }[] = [];
  private readonly state: SkyState = { zenith: new THREE.Color(), sunRad: new THREE.Color(), cloudLit: new THREE.Color(), cloudShade: new THREE.Color(), ground: new THREE.Color(), cover: 0, stars: 0, flood: 0, night: 0 };
  private envKey = -9;
  private envFresh = false;
  private readonly focus: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  private focusN = 0;
  private readonly sx = new THREE.Vector3(); private readonly sy = new THREE.Vector3(); private readonly v = new THREE.Vector3();
  private readonly uFlood = { value: 0 };
  private readonly uGlow = { value: 0 };

  private constructor(readonly track: Track, private readonly scene: THREE.Scene, private readonly renderer: THREE.WebGLRenderer, private params: TierParams) {
    const def = track.def, u = (this.uniforms = createWorldUniforms());
    this.theme = LOOKS[def.theme];
    this.look = cloneLook(this.theme.clear); this.rainLook = this.theme.rain;
    this.group.name = 'world';
    const tex = sharedTextures(params.detailTex, params.anisotropy);
    this.noise = tex.noise;
    this.sky = new Sky(tex.noise, params.rich, u);
    this.lights = new TrackLights(track); this.road = new RoadState(renderer, track.length);
    this.street = { uNeon: { value: this.lights.neon }, uPool: { value: this.lights.pool }, uStreet: { value: new THREE.Vector4(track.length, PALETTES[def.theme].canyon, 0, 0) } };
    u.uAirMap.value = this.lights.air; u.uAirRect.value.copy(this.lights.airRect);
    u.uEnv.value = this.sky.env.texture; u.uEnvMaxLod.value = this.sky.envMaxLod;
    u.uNight.value = this.theme.night;

    dirFrom(def.sun.azimuth, def.sun.elevation, this.sky.discDir);
    dirFrom(this.theme.lightAzimuth ?? def.sun.azimuth, this.theme.lightElevation ?? def.sun.elevation, u.uSunDir.value);
    this.sunDisc = def.night ? null : this.sky.discDir;
    // light basis for texel snapping
    this.sx.set(0, 1, 0).cross(u.uSunDir.value).normalize(); this.sy.copy(u.uSunDir.value).cross(this.sx).normalize();
    this.sun.name = 'sun';
    const sh = this.sun.shadow;
    sh.bias = -0.0006; sh.normalBias = 0.035; sh.radius = 1.6;
    sh.camera.near = 1; sh.camera.far = 420;
    this.applyShadow(params, true);
    this.ground.name = 'ground'; this.ground.userData.noMirror = true;
    this.group.add(this.sky.mesh, this.sun, this.sun.target, this.ground);
  }

  get envMap(): THREE.Texture { return this.sky.env.texture; }
  get tier(): QualityTier { return this.params.tier; }

  /** Builds in slices so that the loading bar can move. */
  static async create(track: Track, scene: THREE.Scene, renderer: THREE.WebGLRenderer, params: TierParams, shadows: boolean, step: (p: number, label: string) => Promise<void>): Promise<World> {
    await step(0.02, '하늘 그리는 중');
    const w = new World(track, scene, renderer, params);
    w.applyShadow(params, shadows);
    const { theme } = track.def, pal = PALETTES[theme], tex = sharedTextures(params.detailTex, params.anisotropy), u = w.uniforms;
    await step(0.2, '아스팔트 까는 중');
    const data = prepareRibbon(track);
    await step(0.3, '아스팔트 까는 중');
    const chunks = buildRibbon(track, data, 128, params.roadStep);
    await step(0.46, '연석 칠하는 중');
    const atlas = new DecalAtlas(track, params.anisotropy);
    const decals = buildDecals(track, data, atlas, 400);
    await step(0.56, '지형 올리는 중');
    const tiles = buildTerrain(track, params.terrainNear, params.terrainFar);
    await step(0.74, '지형 올리는 중');

    const c3 = (c: RGB) => ({ value: new THREE.Vector3(...c) }), p = track.pit;
    const shared: Record<string, THREE.IUniform> = {
      uNoise: { value: tex.noise }, uDetail: { value: tex.detail }, uEnv: u.uEnv, uEnvMaxLod: u.uEnvMaxLod,
      uTime: u.uTime, uWet: u.uWet, uWetLine: u.uWetLine, uRain: u.uRain, uNight: u.uNight, uFlood: w.uFlood, uSunDir: u.uSunDir, uSunColor: u.uSunColor,
      uGrassA: c3(pal.grassA), uGrassB: c3(pal.grassB), uSoil: c3(pal.soil), uRock: c3(pal.rock), uGravelC: c3(pal.gravel),
      uBandA: c3(pal.bandA), uBandB: c3(pal.bandB), uKerbA: c3(pal.kerbA), uKerbB: c3(pal.kerbB), uTar: c3(pal.tar),
      uHalf: { value: track.def.halfWidth }, uLen: { value: track.length }, uCanyon: { value: pal.canyon }, uGlow: w.uGlow,
      uPit: { value: new THREE.Vector4(p.s0, p.s1, p.s2, p.s3) }, uPitD: { value: new THREE.Vector4(p.side, p.wallD, p.laneD, p.garageD) },
      uPool: { value: w.lights.pool }, uNeon: { value: w.lights.neon }, uCarLight: { value: w.carLights }, uCarLights: w.carLightCount,
      uAtlas: { value: atlas.texture }, uRoad: w.road.uRoad, uRoadK: w.road.uRoadK, ...w.mirror,
    };
    const material = (name: string, defines: Record<string, string>, extra: THREE.ShaderMaterialParameters = {}) => {
      const m = new THREE.ShaderMaterial({
        name, vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, lights: true, fog: true,
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...fogUniforms(), ...shared },
        defines: { ['THEME_' + theme.toUpperCase()]: '', PATCHY: pal.patchy.toFixed(3), CRACKS: pal.cracks.toFixed(3), DUST: pal.dust.toFixed(3), DAMP: (params.tier === 'low' ? 0 : pal.damp ?? 0).toFixed(3), GROOVE: (pal.groove ?? 1).toFixed(3), SHEEN: (pal.sheen ?? 1).toFixed(3), PUDDLE: (pal.puddle ?? 0.12).toFixed(3), TURF: (pal.turf ?? 1).toFixed(3), ...(pal.streak ? { STREAK: pal.streak.toFixed(3) } : {}), ...(params.rich ? { RICH: '' } : {}), ...(params.tier === 'low' ? { CHEAP: '' } : {}), ...(params.mirror ? { MIRROR: '' } : {}), ...defines },
        ...extra,
      });
      w.trash.push(m);
      return m;
    };
    const road = material('flash-road', { RIBBON: '' });
    const paint = material('flash-paint', { DECAL: '' }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const land = material('flash-land', { TERRAIN: '' });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string, order: number, receive = true) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.name = name; mesh.renderOrder = order; mesh.receiveShadow = receive; mesh.matrixAutoUpdate = false;
      // the ground is what mirrors, so it stays out of the mirrored picture
      (name === 'horizon' ? w.group : w.ground).add(mesh); w.trash.push(g);
      w.stats.triangles += (g.index?.count ?? 0) / 3;
      return mesh;
    };
    chunks.forEach((c, i) => add(c.geometry, road, 'road-' + i, 1));
    decals.forEach((g, i) => add(g, paint, 'paint-' + i, -5));
    tiles.forEach((t, i) => add(t.geometry, land, 'land-' + i, 2));
    w.stats.road = chunks.length; w.stats.decals = decals.length; w.stats.terrain = tiles.length;
    w.trash.push(atlas.texture);
    await step(0.84, '수평선 그리는 중');

    const horizon = new THREE.ShaderMaterial({
      name: 'flash-horizon', vertexShader: HORIZON_VERT, fragmentShader: HORIZON_FRAG, fog: true, side: THREE.DoubleSide,
      uniforms: { ...fogUniforms(), uNoise: { value: tex.noise }, uSunDir: u.uSunDir, uSunColor: u.uSunColor, uAmbSky: u.uAmbSky, uAmbGround: u.uAmbGround, uNight: { value: def01(track.def.night) }, uTime: u.uTime, uFade: { value: theme === 'city' ? 0.5 : theme === 'forest' ? 0.3 : 0.42 } },
    });
    w.trash.push(horizon);
    add(buildHorizon(track, theme, params.rich), horizon, 'horizon', 20, false).frustumCulled = false;
    if (theme === 'coast' || theme === 'river') {
      const h = heightTexture(track), t = track.terrain;
      const sea = new THREE.ShaderMaterial({
        name: 'flash-sea', vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, fog: true,
        uniforms: { ...fogUniforms(), uNoise: { value: tex.noise }, uHeight: { value: h }, uEnv: u.uEnv, uEnvMaxLod: u.uEnvMaxLod, uSunDir: { value: w.sky.discDir }, uSunColor: u.uSunColor, uAmbSky: u.uAmbSky, uTime: u.uTime, uRain: u.uRain, uDeep: { value: new THREE.Vector3(0.006, 0.042, 0.062) }, uShallow: { value: new THREE.Vector3(0.05, 0.24, 0.22) }, uHeightMap: { value: new THREE.Vector4(t.x0, t.z0, 1 / (t.w * t.cell), 1 / (t.h * t.cell)) } },
      });
      const canal = theme === 'river'; if (canal) { sea.uniforms.uDeep.value.set(0.012, 0.050, 0.046); sea.uniforms.uShallow.value.set(0.035, 0.115, 0.085); sea.defines = { CALM: '' }; }
      const g = canal ? new THREE.PlaneGeometry((t.w - 1) * t.cell, (t.h - 1) * t.cell, 8, 8) : new THREE.RingGeometry(1, 9000, 48, 10); g.rotateX(-Math.PI / 2);
      g.translate((track.bounds.minX + track.bounds.maxX) / 2, 0, (track.bounds.minZ + track.bounds.maxZ) / 2);
      w.trash.push(h, sea);
      add(g, sea, 'sea', 10, false).frustumCulled = false;
    }
    // default floodlights until the scenery reports real ones
    if (track.def.night) w.lights.setMasts(36, 11, 3.0, [0.93, 0.97, 1.0]);
    else if (theme === 'desert') w.lights.setMasts(48, 14, 3.4, [1.0, 0.95, 0.86]);
    await step(0.92, '조명 켜는 중');

    scene.add(w.group);
    scene.fog = new THREE.FogExp2(0xffffff, 0.0004);
    scene.environment = w.envMap;
    scene.background = null;
    w.applyLook(0.25, 0);
    w.refreshEnvNow();
    await step(1, '준비 완료');
    return w;
  }

  /** shows the ground of a new race; null = a circuit nobody has driven on */
  bindGround(g: Ground | null): void { this.road.bind(g); }

  /** Real light positions (scenery.lights): wet-road reflections and light pools on the asphalt. Call once after buildScenery. */
  setReflectedLights(list: readonly ReflectedLight[]): void { if (list.length) this.lights.set(list); }

  /** short name for setReflectedLights */
  setLights(list: readonly ReflectedLight[]): void { this.setReflectedLights(list); }

  applyShadow(p: TierParams, enabled: boolean): void {
    this.params = p;
    const on = enabled && p.shadowMap > 0, sh = this.sun.shadow, cam = sh.camera;
    this.sun.castShadow = on;
    if (!on) return;
    if (sh.mapSize.x !== p.shadowMap) { sh.mapSize.set(p.shadowMap, p.shadowMap); sh.map?.dispose(); sh.map = null; }
    cam.left = cam.bottom = -p.shadowHalf; cam.right = cam.top = p.shadowHalf; cam.updateProjectionMatrix();
  }

  update(dt: number, time: number, weather: WeatherState, focus: THREE.Vector3[]): void {
    const u = this.uniforms;
    u.uTime.value = time % 3600;
    u.uWet.value = weather.wet; u.uWetLine.value = weather.wetLine; u.uRain.value = weather.rain;
    u.uWind.value.set(weather.windX, weather.windZ);
    this.applyLook(weather.cloud, weather.rain);
    this.focusN = Math.min(2, focus.length);
    for (let i = 0; i < this.focusN; i++) { this.focus[i].copy(focus[i]); this.rows[i] = this.track.project(focus[i].x, focus[i].z, this.rows[i], this.smp).i; }
    if (dt > 0) this.road.update(this.rows, this.focusN);
  }

  /** gloomy 0..1: how far we are between the theme's clear look and its rain look */
  private applyLook(cloud: number, rain: number): void {
    const u = this.uniforms, s = this.state, th = this.theme;
    const k = clamp01(Math.max(smoothstep(0.42, 0.95, cloud) * 0.85, rain * 1.6));
    const cover = Math.max(th.minCover, lerp(cloud * 0.8, 1, smoothstep(0.55, 0.95, cloud)));
    const l = mixLook(th.clear, this.rainLook, k, this.look);
    u.uCloud.value = cover;
    s.zenith.setRGB(...l.zenith); s.cloudLit.setRGB(...l.cloudLit); s.cloudShade.setRGB(...l.cloudShade); s.ground.setRGB(...l.ground);
    s.sunRad.setRGB(...l.sun);
    s.cover = cover; s.stars = th.stars * (1 - k); s.flood = Math.min(l.flood, 1.1); s.night = this.track.def.night ? 1 : 0;
    this.sky.set(s);
    this.sunGlare = (1 - k) * (1 - 0.6 * cover);
    const m = Math.max(l.sun[0], l.sun[1], l.sun[2], 1e-3);
    this.sun.color.setRGB(l.sun[0] / m, l.sun[1] / m, l.sun[2] / m); this.sun.intensity = m;
    u.uSunColor.value.setRGB(...l.sun);
    // cheap stand-ins for the environment's irradiance, for materials that do not sample it
    for (let q = 0; q < 3; q++) {
      const sky = l.zenith[q] * 0.75 + l.haze[q] * 0.34 + l.hazeSun[q] * 0.06, cl = l.cloudLit[q] * 0.35 + l.cloudShade[q] * 0.65;
      const up = lerp(sky, cl, cover * 0.7) + s.flood * 0.16, c = q === 0 ? 'r' : q === 1 ? 'g' : 'b';
      u.uAmbSky.value[c] = up; u.uAmbGround.value[c] = l.ground[q] * 0.8 + l.haze[q] * 0.12;
    }
    this.uFlood.value = l.flood; this.uGlow.value = l.mirror ?? l.flood;
    const st = this.street.uStreet.value; st.z = l.mirror ?? l.flood; st.w = l.flood;
    u.uExposure.value = l.exposure;
    u.uFogColor.value.setRGB(...l.haze); u.uFogSun.value.setRGB(...l.hazeSun); u.uFogDensity.value = l.fogDensity * (1 + 0.5 * rain);
    FOG[0] = l.haze[0]; FOG[1] = l.haze[1]; FOG[2] = l.haze[2]; FOG[3] = u.uFogDensity.value;
    FOG[4] = l.hazeSun[0]; FOG[5] = l.hazeSun[1]; FOG[6] = l.hazeSun[2]; FOG[7] = l.fogFalloff;
    const d = this.sky.discDir; FOG[8] = d.x; FOG[9] = d.y; FOG[10] = d.z; FOG[11] = l.fogBase;
    const f = this.scene.fog;
    if (f instanceof THREE.FogExp2) { f.color.copy(u.uFogColor.value).lerp(u.uFogSun.value, 0.15); f.density = u.uFogDensity.value; }
    // the environment is re-captured only when the light has visibly changed, a few small draws per frame
    const key = k * 2 + cover;
    if (Math.abs(key - this.envKey) > 0.07 && !this.sky.busy) { this.envKey = key; this.sky.requestEnv(); }
  }

  /** Called by the engine once per frame before any view. */
  beginFrame(): void {
    if (!this.envFresh) this.refreshEnvNow();
    else this.sky.advanceEnv(this.renderer, 2);
  }
  private refreshEnvNow(): void { this.sky.requestEnv(true); this.sky.advanceEnv(this.renderer, 99); this.envFresh = true; }
  /** GPU contents were lost with the WebGL context */
  contextRestored(): void { this.envFresh = false; }

  /** Fits the sun's shadow frustum around what this view looks at. Snapped to shadow texels: static shadows never crawl. */
  prepareView(index: number, camera: THREE.PerspectiveCamera): void {
    const half = this.params.shadowHalf || 50, map = this.params.shadowMap || 1024, dir = this.uniforms.uSunDir.value, c = this.v;
    const e = camera.matrixWorld.elements, fx = -e[8], fz = -e[10], fl = Math.hypot(fx, fz) || 1;
    if (this.focusN > 0) c.copy(this.focus[Math.min(index, this.focusN - 1)]); else { c.setFromMatrixPosition(camera.matrixWorld); c.y = this.track.groundHeight(c.x, c.z); }
    c.x += (fx / fl) * half * 0.62; c.z += (fz / fl) * half * 0.62;
    const texel = (2 * half) / map, a = Math.round(c.dot(this.sx) / texel) * texel, b = Math.round(c.dot(this.sy) / texel) * texel, d = Math.round(c.dot(dir) / 4) * 4;
    this.sun.target.position.set(0, 0, 0).addScaledVector(this.sx, a).addScaledVector(this.sy, b).addScaledVector(dir, d);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 200);
    this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld();
  }

  /** is there enough water on the road for a real mirror image? */
  get wantsMirror(): boolean { return this.uniforms.uWet.value > 0.02; }
  /** road plane under the car this view follows */
  mirrorPlane(index: number, camera: THREE.PerspectiveCamera, p: THREE.Vector3, n: THREE.Vector3): void {
    const t = this.track, q = this.smp;
    if (this.focusN > 0) p.copy(this.focus[Math.min(index, this.focusN - 1)]); else p.setFromMatrixPosition(camera.matrixWorld);
    t.project(p.x, p.z, -1, q); t.at(q.s, 0, q);
    const b = -Math.sin(q.bank); p.set(q.x, q.y, q.z);
    n.set(-(q.slope * q.tx + b * q.lx), 1, -(q.slope * q.tz + b * q.lz)).normalize();
  }
  /** uniforms of the lit-mist pass (air.ts) */
  fillMist(u: Record<string, THREE.IUniform>, camera: THREE.PerspectiveCamera): void {
    const e = camera.matrixWorld.elements, w = this.uniforms;
    u.uAir.value = this.lights.air; (u.uAirRect.value as THREE.Vector4).copy(this.lights.airRect); u.uNoise.value = this.noise;
    // level of the street a little way ahead of the lens
    this.track.project(e[12] - e[8] * 30, e[14] - e[10] * 30, -1, this.smp);
    u.uGroundY.value = this.groundY = this.groundY + (this.smp.y - this.groundY) * (Math.abs(this.smp.y - this.groundY) > 3 ? 1 : 0.1);
    u.uDensity.value = this.look.mist * 0.2; u.uTime.value = w.uTime.value; u.uRain.value = w.uRain.value;
  }
  private groundY = 0;
  private readonly smp = blankSample();

  dispose(): void {
    this.scene.remove(this.group);
    if (this.scene.environment === this.envMap) this.scene.environment = null;
    this.scene.fog = null;
    for (const t of this.trash) t.dispose();
    this.trash.length = 0;
    this.group.clear();
    this.sun.shadow.map?.dispose(); this.sun.dispose();
    this.sky.dispose(); this.lights.dispose(); this.road.dispose();
  }
}
const def01 = (b: boolean) => (b ? 1 : 0);
/** compass bearing (0 = north = -z, clockwise) and elevation in degrees → unit vector toward the light */
function dirFrom(az: number, el: number, out: THREE.Vector3): THREE.Vector3 {
  const a = az * DEG, e = el * DEG;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}
