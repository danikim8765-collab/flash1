import * as THREE from 'three';
import { clamp, clamp01, damp, lerp, smoothstep } from '../../core/math';
import { PART, type CarState, type Crash, type Piece, type QualityTier, type WeatherState } from '../../core/types';
import type { Ground } from '../../sim/ground';
import { CAR } from '../../sim/spec';
import { Surface, blankSample, type Track } from '../../track/track';
import { CELL, buildAtlas } from './atlas';
import { EnvReader, makeEnv, type FxView, type FxWorld } from './env';
import { KIND, Particles } from './particles';
import { Rain } from './rain';
import { MARK, Skids, WAY } from './skids';
import { Sparks } from './streaks';
export type { FxView, FxWorld } from './env';

interface TierSpec { parts: number; sparks: number; skids: number; drops: number; cell: number; rate: number; confetti: number; maxSize: number; /** largest expected screen area per sprite, (half-height)² */ cover: number }
const TIERS: Record<QualityTier, TierSpec> = {
  low: { parts: 500, sparks: 350, skids: 500, drops: 500, cell: 128, rate: 0.5, confetti: 130, maxSize: 0.45, cover: 0.03 },
  medium: { parts: 1600, sparks: 1000, skids: 1400, drops: 1300, cell: 256, rate: 0.8, confetti: 320, maxSize: 0.62, cover: 0.042 },
  high: { parts: 3000, sparks: 2000, skids: 3000, drops: 2600, cell: 256, rate: 1, confetti: 520, maxSize: 0.8, cover: 0.062 },
  ultra: { parts: 5000, sparks: 3200, skids: 5000, drops: 4200, cell: 256, rate: 1.35, confetti: 800, maxSize: 0.95, cover: 0.085 },
};
interface Palette { dust: number[]; gravel: number[]; blade: number[]; soil: number[] }
const PALETTE: Record<string, Palette> = {
  coast: { dust: [0.5, 0.44, 0.33], gravel: [0.62, 0.55, 0.44], blade: [0.14, 0.2, 0.05], soil: [0.2, 0.15, 0.095] },
  city: { dust: [0.4, 0.39, 0.37], gravel: [0.5, 0.48, 0.45], blade: [0.12, 0.18, 0.06], soil: [0.16, 0.14, 0.12] },
  airfield: { dust: [0.46, 0.41, 0.31], gravel: [0.66, 0.58, 0.44], blade: [0.12, 0.2, 0.05], soil: [0.19, 0.14, 0.085] },
  forest: { dust: [0.38, 0.33, 0.25], gravel: [0.52, 0.49, 0.44], blade: [0.09, 0.17, 0.04], soil: [0.14, 0.1, 0.065] },
  ardennes: { dust: [0.40, 0.35, 0.26], gravel: [0.64, 0.58, 0.47], blade: [0.10, 0.19, 0.045], soil: [0.16, 0.115, 0.07] },
  paulista: { dust: [0.61, 0.33, 0.21], gravel: [0.63, 0.51, 0.38], blade: [0.12, 0.25, 0.04], soil: [0.31, 0.086, 0.04] },
  satoyama: { dust: [0.50, 0.42, 0.30], gravel: [0.60, 0.51, 0.39], blade: [0.17, 0.22, 0.05], soil: [0.24, 0.17, 0.105] },
  desert: { dust: [0.68, 0.5, 0.32], gravel: [0.7, 0.53, 0.35], blade: [0.3, 0.28, 0.12], soil: [0.42, 0.29, 0.17] },
};
const MAXV = 4;
const WX = [CAR.a, CAR.a, -CAR.b, -CAR.b], WY = [0.79, -0.79, 0.76, -0.76];
const WHALF = [0.135, 0.135, 0.18, 0.18];

let seed = 0x2f6e2b1;
/** cheap uniform 0..1, allocation free */
function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
const rr = (a: number, b: number) => a + (b - a) * rnd();
const sr = (a: number) => (rnd() * 2 - 1) * a;

/** what the emitters remember about one car */
class CarFx {
  ok = false;
  readonly wx = new Float64Array(4); readonly wy = new Float64Array(4); readonly wz = new Float64Array(4);
  readonly px = new Float64Array(4); readonly py = new Float64Array(4); readonly pz = new Float64Array(4);
  cx = 0; cy = 0; cz = 0; // previous body origin
  // skid strips: last laid point, its normal, strength; kind -1 = not laying
  readonly sx = new Float64Array(4); readonly sy = new Float64Array(4); readonly sz = new Float64Array(4);
  readonly nx = new Float32Array(4); readonly nz = new Float32Array(4); readonly sa = new Float32Array(4);
  readonly kind = new Int16Array(4).fill(-1); readonly run = new Float32Array(4);
  // fractional births carried to the next frame
  readonly smoke = new Float32Array(4); readonly dust = new Float32Array(4); readonly chips = new Float32Array(4); readonly jet = new Float32Array(4);
  mist = 0; spark = 0; brake = 0; heat = 0; rub = 0; drag = 0;
  shiftT = 9; gear = 1;
  tipX = new Float64Array(2); tipY = new Float64Array(2); tipZ = new Float64Array(2); tipOn = false;
  hot = 0; // recent skid-block contact, keeps showers coherent
}

export class RaceFx {
  /** seconds since creation on the effects clock (stops when the game is paused) */
  private t = 0;
  private spec: TierSpec;
  private readonly env = makeEnv();
  private readonly reader: EnvReader;
  private readonly group = new THREE.Group();
  private parts!: Particles; private skids!: Skids; private prints!: Skids; private spk!: Sparks; private rain!: Rain;
  private atlas!: THREE.DataTexture; private atlasCell = 0;
  private readonly cf: CarFx[] = [];
  private readonly pal: Palette;
  /** two colours of each car, for its splinters */
  private readonly paint: number[][];
  /** where the floor touches down at speed, 0..1 per track sample */
  private readonly touch: Float32Array;
  // views seen since the last update
  private readonly vPos = Array.from({ length: MAXV }, () => new THREE.Vector3());
  private readonly vFwd = Array.from({ length: MAXV }, () => new THREE.Vector3(0, 0, 1));
  private readonly vVel = Array.from({ length: MAXV }, () => new THREE.Vector3());
  private readonly vZoom = new Float32Array(MAXV).fill(1);
  private readonly vT = new Float64Array(MAXV).fill(-1);
  private readonly vHint = new Int32Array(MAXV).fill(-1);
  private readonly smp = blankSample();
  private readonly v4 = new THREE.Vector4();
  private readonly tmp = new THREE.Vector3();
  private demand = 0; private demandRate = 0; private scale = 1;
  private wind = { x: 0, z: 0 };
  private night = 0;

  constructor(private readonly scene: THREE.Scene, private readonly track: Track, private readonly cars: CarState[], tier: QualityTier, world: FxWorld, private readonly ground: Ground | null = null) {
    this.spec = TIERS[tier];
    this.reader = new EnvReader(this.env, world, track.def.night);
    this.pal = PALETTE[track.def.theme] ?? PALETTE.coast;
    this.group.name = 'fx'; this.group.matrixAutoUpdate = false;
    for (let i = 0; i < cars.length; i++) this.cf.push(new CarFx());
    const rgb = (h: string) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; this.paint = cars.map((c) => [...rgb(c.team.primary), ...rgb(c.team.secondary)]);
    this.touch = touchMap(track);
    this.build();
    scene.add(this.group);
  }

  private build() {
    const s = this.spec;
    if (this.atlasCell !== s.cell) { this.atlas?.dispose(); this.atlas = buildAtlas(s.cell); this.atlasCell = s.cell; }
    this.parts = new Particles(s.parts, this.env, this.atlas);
    this.parts.mat.uniforms.uMaxSize.value = s.maxSize; this.parts.mat.uniforms.uCover.value = s.cover;
    this.skids = new Skids(s.skids, this.env, this.pal.soil, this.pal.blade, this.pal.gravel); this.prints = new Skids(s.skids >> 1, this.env, this.pal.soil, this.pal.blade, this.pal.gravel); this.prints.mesh.renderOrder = 1.5; // pressed grass lies under torn earth
   
    this.spk = new Sparks(s.sparks, this.env);
    this.rain = new Rain(s.drops, this.env);
    this.group.add(this.prints.mesh, this.skids.mesh, this.parts.mesh, this.spk.mesh, this.rain.mesh);
    this.skids.mesh.userData.noMirror = this.prints.mesh.userData.noMirror = this.rain.mesh.userData.noMirror = this.parts.mesh.userData.noMirror = true;
    // the pixel height of the current viewport is only known when the draw happens
    const size = (r: THREE.WebGLRenderer) => { r.getCurrentViewport(this.v4); this.env.uViewport.value.set(this.v4.z, this.v4.w); };
    this.spk.mesh.onBeforeRender = size; this.rain.mesh.onBeforeRender = size;
  }
  private drop() {
    this.group.clear();
    this.parts.dispose(); this.skids.dispose(); this.prints.dispose(); this.spk.dispose(); this.rain.dispose();
  }

  setTier(t: QualityTier): void {
    if (this.spec === TIERS[t]) return;
    this.spec = TIERS[t]; this.drop(); this.build(); this.reset();
  }
  clear(): void { this.parts.pool.clear(); this.skids.pool.clear(); this.prints.pool.clear(); this.spk.pool.clear(); this.reset(); }
  private reset() { for (const f of this.cf) { f.ok = false; f.kind.fill(-1); f.tipOn = false; } this.vT.fill(-1); this.demandRate = 0; this.scale = 1; }
  dispose(): void { this.drop(); this.atlas.dispose(); this.scene.remove(this.group); }

  /** live numbers for the dev page */
  get stats() { return { parts: this.parts.pool.used, born: this.parts.pool.born, sparks: this.spk.pool.used, skids: this.skids.pool.used, rain: this.rain.mesh.visible ? this.rain.geo.instanceCount : 0, scale: this.scale, demand: this.demandRate }; }

  // ───────────────────────── frame
  update(dt: number, time: number, weather: WeatherState): void {
    void time;
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);
    this.t += dt;
    this.env.uT.value = this.t;
    this.reader.update(weather);
    this.night = this.env.uNight.value;
    this.wind.x = weather.windX; this.wind.z = weather.windZ;
    (this.parts.mat.uniforms.uWind.value as THREE.Vector2).set(weather.windX, weather.windZ);
    this.rain.setRain(weather.rain);
    (this.rain.mat.uniforms.uFall.value as THREE.Vector3).set(weather.windX * 1.3, -9.2, weather.windZ * 1.3);
    this.rain.mat.uniforms.uRainA.value = lerp(0.55, 1, weather.rain);

    this.demand = 0;
    for (let i = 0; i < this.cars.length; i++) this.car(this.cars[i], this.cf[i], dt, weather);
    // steady state of the ring: births per second × mean life must fit in the pool
    this.demandRate = damp(this.demandRate, this.demand / dt, 5, dt);
    this.scale = Math.min(1, (this.spec.parts * 0.6) / Math.max(1, this.demandRate));
    this.parts.pool.flush(); this.skids.pool.flush(); this.prints.pool.flush(); this.prints.mesh.visible = this.prints.pool.used > 0; this.spk.pool.flush();
    this.skids.mesh.visible = this.skids.pool.used > 0;
    this.parts.mesh.visible = this.parts.pool.used > 0;
    this.spk.mesh.visible = this.spk.pool.used > 0;
  }

  prepareView(camera: THREE.PerspectiveCamera, view: FxView, index: number): void {
    const i = Math.min(index, MAXV - 1), p = this.vPos[i], v = this.vVel[i];
    camera.updateMatrixWorld();
    this.tmp.setFromMatrixPosition(camera.matrixWorld);
    const e = this.t - this.vT[i];
    if (this.vT[i] < 0) v.set(0, 0, 0);
    else if (e > 1e-4) {
      v.copy(this.tmp).sub(p).divideScalar(e);
      if (v.lengthSq() > 130 * 130) v.set(0, 0, 0); // camera cut
    }
    if (e > 1e-4 || this.vT[i] < 0) { p.copy(this.tmp); this.vT[i] = this.t; }
    camera.getWorldDirection(this.vFwd[i]);
    this.vZoom[i] = Math.tan((camera.fov * Math.PI) / 360) / 0.7;
    this.env.uFocus.value = view.focusCar < 0 ? -9 : view.focusCar; // -1 is the owner of loose debris
    (this.spk.mat.uniforms.uCamVel.value as THREE.Vector3).copy(v);
    if (this.rain.mesh.visible) {
      const u = this.rain.mat.uniforms, q = this.track.project(p.x, p.z, this.vHint[i], this.smp);
      if (Math.abs(q.d) > 60) this.track.project(p.x, p.z, -1, q, p.y);
      this.vHint[i] = q.i;
      const f = this.vFwd[i], along = f.x * q.tx + f.z * q.tz;
      this.track.at(q.s + along * 11, q.d + (f.x * q.lx + f.z * q.lz) * 11, q);
      (u.uCamVel.value as THREE.Vector3).copy(v);
      (u.uGround.value as THREE.Vector3).set(q.x, q.y + 0.01, q.z);
      const b = -Math.sin(q.bank);
      (u.uGrad.value as THREE.Vector2).set(q.tx * q.slope + q.lx * b, q.tz * q.slope + q.lz * b);
    }
  }

  /** 1 = right in front of a lens, falling to ~0.03 far away or behind every camera */
  private weight(c: CarState): number {
    let best = 0, any = false;
    for (let i = 0; i < MAXV; i++) {
      if (this.vT[i] < 0 || this.t - this.vT[i] > 0.6) continue;
      any = true;
      const p = this.vPos[i], f = this.vFwd[i], dx = c.x - p.x, dy = c.y - p.y, dz = c.z - p.z;
      let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const ahead = dx * f.x + dy * f.y + dz * f.z;
      d = d * Math.min(1.3, this.vZoom[i]);
      if (ahead < -9) d = d * 2 + 40;
      const w = 1 / (1 + (d * d) / 3000);
      if (w > best) best = w;
    }
    return any ? Math.max(0.03, best) : 0.5;
  }

  /** births this frame for an emitter with a fractional carry */
  private count(acc: Float32Array, k: number, rate: number, dt: number): number {
    this.demand += rate * dt;
    acc[k] += rate * this.scale * dt;
    const n = Math.floor(acc[k]); acc[k] -= n;
    return n;
  }
  private readonly one = new Float32Array(1);
  private count1(carry: number, rate: number, dt: number): number { this.one[0] = carry; const n = this.count(this.one, 0, rate, dt); this.left = this.one[0]; return n; }
  private left = 0;

  private car(c: CarState, f: CarFx, dt: number, w: WeatherState) {
    const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), tp = Math.tan(c.roadPitch), tr = Math.tan(c.roadRoll);
    for (let j = 0; j < 4; j++) {
      f.px[j] = f.wx[j]; f.py[j] = f.wy[j]; f.pz[j] = f.wz[j];
      f.wx[j] = c.x + WX[j] * sy + WY[j] * cy; f.wz[j] = c.z + WX[j] * cy - WY[j] * sy;
      f.wy[j] = c.y + WX[j] * tp - WY[j] * tr;
    }
    const jump = Math.abs(c.x - f.cx) + Math.abs(c.z - f.cz) > 25 || !f.ok;
    f.cx = c.x; f.cy = c.y; f.cz = c.z;
    if (jump) { f.ok = true; f.kind.fill(-1); f.tipOn = false; f.shiftT = c.shiftT; f.gear = c.gear; return; }

    const V = c.speed, vx = c.u * sy + c.v * cy, vz = c.u * cy - c.v * sy;
    const off = Math.abs(c.d - this.track.line[c.ti < 0 ? 0 : c.ti]);
    const water = lerp(w.wetLine, w.wet, smoothstep(1.3, 3.6, off));
    const wt = this.weight(c), q = this.spec.rate * wt;
    // fewer but larger puffs far away
    const big = 1 + (1 - wt) * 0.55, thick = 1 + (1 - wt) * 0.45;
    const dry = 1 - smoothstep(0.08, 0.4, water);

    this.marks(c, f, water, dry, wt, sy, cy);
    if (V > 0.6 || c.spin > 0.05) this.tyreSmoke(c, f, dt, q, dry, big, thick, vx, vz, sy, cy, w.wet);
    if (V > 1.5 || c.spin > 0.1) this.loose(c, f, dt, q, big, vx, vz, sy, cy, w.wet);
    if (water > 0.03 && V > 9) this.spray(c, f, dt, q, water, big, thick, vx, vz, sy, cy);
    if (V > 30) this.floor(c, f, dt, wt, water, vx, vz, sy, cy, tp, tr);
    if (wt > 0.05) this.grind(c, f, dt, wt, water, vx, vz, sy, cy);
    this.exhaust(c, f, dt, q, vx, vz, sy, cy);
    this.vortex(c, f, wt, water, w, vx, vz, sy, cy);
  }

  private tyreSmoke(c: CarState, f: CarFx, dt: number, q: number, dry: number, big: number, thick: number, vx: number, vz: number, sy: number, cy: number, wet: number) {
    const P = this.parts, V = c.speed;
    for (let j = 0; j < 4; j++) {
      const sf = c.surf[j]; if (sf === Surface.Grass || sf === Surface.Gravel) continue;
      let m = clamp01((c.slip[j] - 0.2) / 0.62) * smoothstep(3, 14, V + c.spin * 14 * (j >> 1));
      if (j < 2) m = Math.max(m, clamp01((c.lock[0] - 0.2) * 1.6) * smoothstep(8, 22, V));
      // standing starts (grid and pit box) pour off the rears whatever the traction control says
      const launch = j > 1 && c.throttle > 0.4 && c.gear <= 3 ? clamp01(0.42 + c.spin * 2.6) * smoothstep(0.6, 3, V) * (1 - smoothstep(13, 27, V)) : 0;
      m = Math.max(m, launch) * lerp(0.12, 1, dry);
      if (m < 0.03) continue;
      const n = this.count(f.smoke, j, (34 + 62 * m) * Math.sqrt(m) * q * (1 - launch * 0.48), dt);
      for (let k = 0; k < n; k++) {
        const e = rnd(), age = e * dt, hard = rr(0.55, 1) * m;
        const x = lerp(f.wx[j], f.px[j], e) - sy * 0.2 + sr(0.12), z = lerp(f.wz[j], f.pz[j], e) - cy * 0.2 + sr(0.12), g = lerp(f.wy[j], f.py[j], e);
        const carry = rr(0.12, 0.34) - launch * 0.45, sp = launch ? rr(2, 6) : 0, life = (rr(0.8, 1.5) + hard * 0.9 + launch * 0.8);
        P.add(this.t, age, x, g + 0.14, z, vx * carry + sr(1.1) - sy * sp, rr(0.5, 1.7) + launch * 0.6, vz * carry + sr(1.1) - cy * sp, life,
          rr(0.28, 0.42) * big, (rr(1.5, 2.5) + hard * 1.3 + launch * 0.7) * big, rnd() * 6.283, sr(0.7), 1.7, 0.55, g, (rnd() < 0.22 ? CELL.wisp : rnd() * 3 | 0) + 0.12,
          0.82, 0.83, 0.85, (0.3 + 0.46 * hard) * thick * (1 - 0.4 * wet), 0, c.id + 0.25, 0, 0.7);
      }
    }
    // hot dust shed by the front brakes
    if (c.brake > 0.65 && V > 42 && dry > 0.5 && q > 0.12) {
      const n = this.count1(f.brake, 15 * q * c.brake, dt); f.brake = this.left;
      for (let k = 0; k < n; k++) {
        const j = rnd() < 0.5 ? 0 : 1, e = rnd(), s = WY[j] > 0 ? 1 : -1;
        P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) + cy * s * 0.12, f.wy[j] + rr(0.25, 0.5), lerp(f.wz[j], f.pz[j], e) - sy * s * 0.12,
          vx * 0.6 + cy * s * 1.6, rr(-0.2, 0.7), vz * 0.6 - sy * s * 1.6, rr(0.3, 0.55), 0.12, rr(0.5, 0.9), rnd() * 6, 0, 3, 0, f.wy[j], CELL.wisp, 0.09, 0.08, 0.075, 0.2, 0, c.id, 0, 1);
      }
    }
  }

  /**
   * What flies off loose ground, and what a tyre throws that has been there. Rolling slowly lifts next to nothing, speed blows up
   * dust and blades, a sliding wheel ploughs clods out sideways, a spinning one shoots them backwards; wet earth comes as mud.
   */
  private loose(c: CarState, f: CarFx, dt: number, q: number, big: number, vx: number, vz: number, sy: number, cy: number, wet: number) {
    const P = this.parts, V = c.speed, pal = this.pal, sp = smoothstep(4, 45, V), mud = smoothstep(0.12, 0.5, wet), v1 = Math.max(V, 0.5), hx = vx / v1, hz = vz / v1;
    for (let j = 0; j < 4; j++) {
      const sf = c.surf[j], grav = sf === Surface.Gravel, grass = sf === Surface.Grass, out = Math.sign(WY[j]);
      if (!grav && !grass) { this.shed(c, f, j, dt, q, vx, vz, sy, cy, mud); }
      const film = sf === Surface.Runoff && this.track.def.theme === 'desert';
      if (!grav && !grass && !film) continue;
      const spin = j > 1 ? c.spin : 0, lock = c.lock[j > 1 ? 1 : 0], slide = clamp01(Math.max(c.slip[j], lock) * smoothstep(1.5, 9, V)), work = Math.max(slide, spin);
      const dust = (grav ? 1 : grass ? 0.3 + 0.55 * work : 0.35) * (1 - mud), col = grav ? pal.gravel : grass && work > 0.35 ? pal.soil : grass ? pal.dust : pal.gravel, lift = grass && work > 0.35 ? 1.7 : 1;
      let n = this.count(f.dust, j, 34 * dust * (sp * 1.2 + work * 0.75) * q, dt);
      for (let k = 0; k < n; k++) {
        const e = rnd(), t = rr(0.86, 1.1) * lift, a = rr(0.1, 0.42), back = spin * rr(1, 6);
        P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) + sr(0.2), f.wy[j] + 0.12, lerp(f.wz[j], f.pz[j], e) + sr(0.2),
          vx * a + sr(1.7) - sy * back, rr(0.6, 2.6) * (0.5 + sp), vz * a + sr(1.7) - cy * back, rr(1.1, 2.3) * (0.7 + sp * 0.5 + work * 0.3), rr(0.3, 0.55) * big, rr(1.9, 3.8) * (0.5 + 0.6 * sp) * big,
          rnd() * 6.283, sr(0.6), 1.5, -0.25, f.wy[j], rnd() * 3 | 0, col[0] * t, col[1] * t, col[2] * t, (grav ? 0.62 : 0.3 + 0.2 * work) * rr(0.6, 1), 0, c.id, 0, 0.8);
      }
      if (film) continue;
      // solid bits
      n = this.count(f.chips, j, (grav ? 34 : 40) * (0.02 + 0.55 * sp + 1.15 * work) * q, dt);
      for (let k = 0; k < n; k++) {
        const e = rnd(), a = rr(0.18, 0.5), blade = grass && rnd() > 0.15 + 0.75 * work + 0.2 * mud, bit = grav ? pal.gravel : blade ? pal.blade : pal.soil, t = rr(0.45, 0.95) * lerp(1, 0.62, mud), hard = blade ? 0.6 : 1;
        // sideways: a bow wave ahead of the wheel. Spinning: a fan behind it
        const push = slide * rr(0.5, 4.5) * (blade ? 0.4 : 1), back = spin * rr(3, 13), up = rr(1.2, 4.4) * (0.35 + 0.7 * sp + 0.55 * work) * hard;
        P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e), f.wy[j] + 0.1, lerp(f.wz[j], f.pz[j], e),
          vx * a + hx * push + sr(1.5) + cy * out * 0.8 - sy * back, up, vz * a + hz * push + sr(1.5) - sy * out * 0.8 - cy * back, rr(0.6, 1.15), blade ? rr(0.16, 0.3) : rr(0.2, 0.3 + 0.2 * work), blade ? rr(0.6, 1.4) : rr(0.6, 1.2 + 0.7 * work),
          rnd() * 6.283, sr(5), blade ? 1.4 : 0.5, blade ? -5 : -9.8, f.wy[j] - 0.15, blade ? CELL.grass : CELL.clods, bit[0] * t, bit[1] * t, bit[2] * t, 1, grav ? 0.35 : 0, -1, 0, blade ? 0.6 : 0.2);
      }
      // mud: heavy brown jets that fall straight back
      if (mud > 0.05) {
        n = this.count(f.jet, j, 46 * mud * (0.05 + 0.6 * sp + 0.9 * work) * q, dt); const m = grav ? pal.gravel : pal.soil, tone = grav ? 0.5 : 0.62;
        for (let k = 0; k < n; k++) {
          const e = rnd(), a = rr(0.25, 0.6), back = spin * rr(2, 11), t = rr(0.7, 1.15) * tone;
          P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) - sy * 0.2, f.wy[j] + 0.12, lerp(f.wz[j], f.pz[j], e) - cy * 0.2,
            vx * a + cy * out * rr(0, 2.4) + sr(0.8) - sy * back, rr(1.4, 5) * (0.35 + 0.6 * sp + 0.4 * work), vz * a - sy * out * rr(0, 2.4) + sr(0.8) - cy * back, rr(0.4, 0.8), rr(0.2, 0.32), rr(0.8, 1.5),
            rnd() * 6.283, sr(1.5), 0.9, -9.8, f.wy[j] - 0.1, rnd() < 0.6 ? CELL.spray : CELL.clods, m[0] * t, m[1] * t, m[2] * t, 0.95, rr(0.8, 1.7), -1, 0, 0.1);
        }
      }
    }
  }
  /** back on the road: soil falls off the tread, crumbs of rubber flick up, a puddle is thrown aside in a sheet */
  private shed(c: CarState, f: CarFx, j: number, dt: number, q: number, vx: number, vz: number, sy: number, cy: number, mud: number) {
    const P = this.parts, V = c.speed, pal = this.pal, out = Math.sign(WY[j]), dirt = c.dirt[j];
    if (dirt > 0.08) {
      const n = this.count(f.chips, j, 30 * dirt * smoothstep(3, 30, V) * q, dt);
      for (let k = 0; k < n; k++) {
        const e = rnd(), a = rr(0.25, 0.65), t = rr(0.6, 1.1) * lerp(1, 0.6, mud), puff = rnd() < 0.35 * (1 - mud);
        if (puff) P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e), f.wy[j] + 0.15, lerp(f.wz[j], f.pz[j], e), vx * a * 0.6 + sr(1), rr(0.3, 1.4), vz * a * 0.6 + sr(1), rr(0.6, 1.2), 0.25, rr(1, 2), rnd() * 6.283, sr(0.6), 1.6, 0, f.wy[j], rnd() * 3 | 0, pal.dust[0], pal.dust[1], pal.dust[2], 0.3 * dirt, 0, c.id, 0, 0.8);
        else P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) - sy * 0.25, f.wy[j] + rr(0.05, 0.4), lerp(f.wz[j], f.pz[j], e) - cy * 0.25, vx * a + sr(1), rr(0.5, 3.4), vz * a + sr(1), rr(0.4, 0.85), rr(0.1, 0.22), rr(0.3, 0.8), rnd() * 6.283, sr(6), 0.5, -9.8, f.wy[j] - 0.08, CELL.clods, pal.soil[0] * t, pal.soil[1] * t, pal.soil[2] * t, 1, 0, -1, 0, 0.1);
      }
    } else if (c.crumbs[j] > 0.2 && V > 12 && q > 0.1) {
      const n = this.count(f.chips, j, 26 * c.crumbs[j] * smoothstep(12, 45, V) * q, dt);
      for (let k = 0; k < n; k++) {
        const e = rnd(), a = rr(0.35, 0.8);
        P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) - sy * 0.25, f.wy[j] + 0.06, lerp(f.wz[j], f.pz[j], e) - cy * 0.25, vx * a + cy * out * rr(0, 2.6), rr(0.6, 3), vz * a - sy * out * rr(0, 2.6), rr(0.35, 0.7), rr(0.07, 0.12), rr(0.18, 0.4), rnd() * 6.283, sr(9), 0.4, -9.8, f.wy[j] - 0.05, CELL.clods, 0.02, 0.02, 0.02, 1, 0, -1, 0, 0.1);
      }
    }
    const pool = c.pool[j]; if (pool < 0.15 || V < 5) return;
    const n = this.count(f.dust, j, 60 * pool * smoothstep(5, 30, V) * q, dt), brown = 0.75 * clamp01(dirt * 1.5);
    for (let k = 0; k < n; k++) {
      const e = rnd(), w = rr(1.5, 4 + V * 0.12), a = rr(0.35, 0.7);
      P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) + cy * out * 0.15, f.wy[j] + 0.06, lerp(f.wz[j], f.pz[j], e) - sy * out * 0.15, vx * a + cy * out * w, rr(1, 2.2 + V * 0.055), vz * a - sy * out * w, rr(0.4, 0.8), rr(0.22, 0.4), rr(1.1, 2.4),
        0, 0, 1.1, -9.8, f.wy[j] - 0.12, CELL.spray, lerp(0.88, pal.soil[0], brown), lerp(0.92, pal.soil[1], brown), lerp(0.96, pal.soil[2], brown), 0.4 + 0.35 * pool, rr(1.4, 2.8), c.id, 0, 0.2);
    }
  }

  private spray(c: CarState, f: CarFx, dt: number, q: number, water: number, big: number, thick: number, vx: number, vz: number, sy: number, cy: number) {
    const P = this.parts, V = c.speed, film = smoothstep(0.02, 0.5, water), v2 = clamp((V / 74) ** 2, 0, 1.25), amt = film * (0.12 + v2) * smoothstep(8, 22, V);
    if (amt < 0.02) return;
    const near = q > 0.2 ? 1 : q * 5;
    // jets of solid water off the tread
    for (let j = 0; j < 4; j++) {
      const rear = j > 1;
      const n = this.count(f.jet, j, (rear ? 40 : 18) * Math.sqrt(amt) * q * near, dt), side = Math.sign(WY[j]);
      for (let k = 0; k < n; k++) {
        const e = rnd(), a = rr(0.3, 0.42), up = rr(1.4, 5.2) * (0.35 + 0.65 * v2) * (rear ? 1 : 0.5);
        P.add(this.t, e * dt, lerp(f.wx[j], f.px[j], e) - sy * 0.3, f.wy[j] + rr(0.08, 0.3), lerp(f.wz[j], f.pz[j], e) - cy * 0.3,
          vx * a + cy * side * rr(-0.3, 1.9), up, vz * a - sy * side * rr(-0.3, 1.9), rr(0.28, 0.55), rr(0.2, 0.34), rr(0.7, 1.35),
          0, 0, 1.8, -7, f.wy[j] - 0.1, CELL.spray, lerp(0.9, this.pal.soil[0], c.dirt[j]), lerp(0.93, this.pal.soil[1], c.dirt[j]), lerp(0.97, this.pal.soil[2], c.dirt[j]), clamp01(0.3 + 0.42 * amt), rr(1.2, 2.4), c.id, 0, 0.3);
      }
    }
    // the cloud: lifted by the diffuser, dragged along by the wake, left hanging over the road
    const n = this.count1(f.mist, 84 * Math.sqrt(amt) * q, dt); f.mist = this.left;
    const g = (f.wy[2] + f.wy[3]) / 2, tall = 0.55 + 0.45 * v2;
    for (let k = 0; k < n; k++) {
      const e = rnd(), a = rr(0.2, 0.5), lat = sr(1), core = 1 - Math.abs(lat), roost = rnd() < 0.26;
      const bx = c.x - sy * 2.4 - vx * dt * e + cy * lat * 0.95, bz = c.z - cy * 2.4 - vz * dt * e - sy * lat * 0.95;
      const life = rr(1.3, 2.6) * (0.65 + 0.4 * v2);
      P.add(this.t, e * dt, bx, g + rr(0.3, 0.8), bz,
        vx * a + cy * lat * rr(2, 5.6), (roost ? rr(3.4, 6.6) : rr(0.2, 2.8)) * tall * (0.4 + 0.6 * core), vz * a - sy * lat * rr(2, 5.6), life,
        rr(0.9, 1.35) * big, rr(3.2, 5.8) * (0.66 + 0.34 * v2) * big, rnd() * 6.283, sr(0.5), 1.2, -0.5, g, (rnd() < 0.3 ? CELL.wisp : rnd() * 3 | 0) + 0.25,
        0.86, 0.885, 0.92, clamp01((0.78 + 0.3 * amt) * thick * rr(0.8, 1.1)), 0, c.id, rnd() < 0.7 ? 0.35 + 0.7 * this.night : 0, 0.9);
    }
  }

  /** titanium skid blocks touching the road, kerb strikes */
  private floor(c: CarState, f: CarFx, dt: number, wt: number, water: number, vx: number, vz: number, sy: number, cy: number, tp: number, tr: number) {
    const V = c.speed, i = c.ti < 0 ? 0 : c.ti;
    let hit = this.touch[i] * smoothstep(52, 74, V);
    if (c.pitch > 0.014 && V > 66) hit = Math.max(hit, 0.35);
    // at the bottom of a real dip the whole floor grinds along the road
    hit = Math.max(hit, smoothstep(1.3, 1.75, (c.press[0] + c.press[1]) / 2) * smoothstep(42, 62, V)); if (c.air[0] + c.air[1] > 0.02) hit = 0;
    const kerb = (c.surf[0] === Surface.Kerb || c.surf[1] === Surface.Kerb || c.surf[2] === Surface.Kerb || c.surf[3] === Surface.Kerb) && V > 38;
    if (kerb && rnd() < dt * 5) f.hot = Math.max(f.hot, 0.5);
    if (hit > 0.05 && rnd() < dt * 14 * hit) f.hot = Math.max(f.hot, 0.45 + 0.55 * hit);
    f.hot = Math.max(0, f.hot - dt * 5.5);
    const k = f.hot * (1 - 0.7 * smoothstep(0.1, 0.5, water)) * lerp(0.6, 1, this.night);
    if (k < 0.04 || wt < 0.05) return;
    f.spark += 1900 * k * dt * Math.min(1, wt * 1.6) * (this.spec.sparks / 2000);
    const n = Math.floor(f.spark); f.spark -= n;
    const gx = sy * tp - cy * tr, gz = cy * tp + sy * tr, side = kerb && hit < 0.2 ? (c.surf[0] === Surface.Kerb || c.surf[2] === Surface.Kerb ? 0.5 : -0.5) : 0;
    for (let m = 0; m < n; m++) {
      const e = rnd(), lx = -rr(0.9, 1.9), ly = side + sr(0.34), a = rr(0.42, 0.88), fan = sr(1), up = rnd();
      const x = c.x + lx * sy + ly * cy - vx * dt * e, z = c.z + lx * cy - ly * sy - vz * dt * e, y = c.y + lx * tp - ly * tr - c.speed * dt * e * Math.sin(c.roadPitch);
      // most grains burn out within a few metres, one in six is a flyer that skips down the road
      const fly = rnd() < 0.17, spread = fly ? 3.6 : 2.2;
      this.spk.add(this.t, e * dt, x, y + 0.03, z, vx * a + cy * fan * spread, 0.3 + up * up * up * (fly ? 7 : 3.6), vz * a - sy * fan * spread, fly ? rr(0.45, 1.15) : rr(0.08, 0.4),
        0.03, gx, gz, fly ? rr(4, 9) : rr(1.6, 6), fly ? rr(0.006, 0.011) : rr(0.003, 0.007), rr(0.01, 0.034), rr(0.9, 2.4), rr(0.25, 0.55));
    }
  }

  private exhaust(c: CarState, f: CarFx, dt: number, q: number, vx: number, vz: number, sy: number, cy: number) {
    const down = c.gear < f.gear && c.gear > 0; f.gear = c.gear;
    const x = c.x - sy * 2.2, z = c.z - cy * 2.2, y = c.y + 0.6;
    if (down && c.speed > 18 && q > 0.12 && rnd() < 0.6) {
      const s = rr(0.7, 1.25);
      for (let k = 0; k < 3; k++) {
        const a = k === 0 ? 1 : rr(0.92, 1);
        this.parts.add(this.t, 0, x, y, z, vx * a, 0.2, vz * a, rr(0.05, 0.1) + k * 0.02, 0.05 * s, rr(0.1, 0.17) * s, 0, 0, 0.01, 0, c.y, CELL.flame,
          k === 2 ? 0.2 : 1, k === 2 ? 0.35 : 0.4, k === 2 ? 1 : 0.08, 0.95, 1.5, -1, rr(0.8, 1.7) * lerp(0.6, 1, this.night), 0);
      }
    }
    void dt;
  }

  /** condensation ropes from the wing tips when the car is loaded up in humid air */
  private vortex(c: CarState, f: CarFx, wt: number, water: number, w: WeatherState, vx: number, vz: number, sy: number, cy: number) {
    const humid = clamp01(w.cloud * 0.35 + water * 0.8 + w.rain * 0.5);
    const a = smoothstep(17, 34, Math.abs(c.ay)) * smoothstep(44, 66, c.speed) * smoothstep(0.24, 0.7, humid) * (c.drsOpen ? 0 : 1);
    if (a < 0.05 || wt < 0.3) { f.tipOn = false; return; }
    for (let s = 0; s < 2; s++) {
      const l = s ? -0.49 : 0.49, x = c.x - sy * 2.2 + cy * l, z = c.z - cy * 2.2 - sy * l, y = c.y + 0.86 - l * Math.tan(c.roadRoll);
      if (f.tipOn) this.parts.add(this.t, 0, f.tipX[s], f.tipY[s], f.tipZ[s], x - f.tipX[s], y - f.tipY[s], z - f.tipZ[s], 0.12 + 0.16 * a, 0.012, 0.075, 0, 0, 0, 0.5, c.y, KIND.trail,
        0.9, 0.93, 0.97, a * rr(0.16, 0.28) * (ayOuter(c, s) ? 1 : 0.55), 0, -1, 0, 0);
      f.tipX[s] = x; f.tipY[s] = y; f.tipZ[s] = z;
    }
    f.tipOn = true; void vx; void vz;
  }

  /** rubber and ruts */
  /** which mark each wheel is leaving right now, and in which way: slow, fast, locked, sideways and spinning all look different */
  private marks(c: CarState, f: CarFx, water: number, dry: number, wt: number, sy: number, cy: number) {
    const V = c.speed, tread = c.compound === 'W' ? 2 : c.compound === 'I' ? 1 : 0;
    for (let j = 0; j < 4; j++) {
      const sf = c.surf[j], slip = c.slip[j], lock = c.lock[j > 1 ? 1 : 0], spin = j > 1 ? c.spin : 0, bad = Math.max(slip, lock, spin);
      const way = lock > 0.3 && V > 2 ? WAY.lock : spin > 0.3 ? WAY.spin : slip > 0.25 ? WAY.side : WAY.roll;
      let kind: number = MARK.rubber, a = 0;
      if (sf === Surface.Grass) {
        const tear = clamp01((bad - 0.2) * 1.5 + 0.45 * smoothstep(0.2, 0.6, water) * smoothstep(4, 16, V));
        const open = this.ground ? this.ground.soil[this.ground.cellAt(c.s + WX[j], c.d + WY[j])] : 0;
        if (tear > 0.14 || open > 0.3) { kind = MARK.torn; a = Math.max(0.3, 0.45 + 0.55 * tear - 0.3 * open); if (way === WAY.spin) a = Math.max(a, 0.85); } else { kind = MARK.pressed; a = lerp(0.85, 0.34, smoothstep(5, 24, V)); }
        if (V < 0.8 && spin < 0.2) a = 0;
      } else if (sf === Surface.Gravel) { kind = MARK.gravel; a = V < 0.8 && spin < 0.2 ? 0 : 0.7 + 0.3 * bad; }
      else {
        a = clamp01((slip - 0.1) * 1.15) * 0.82; if (way === WAY.lock) a = Math.max(a, clamp01(lock * 1.5) * 0.92); if (way === WAY.spin) a = Math.max(a, clamp01(spin * 1.4) * 0.92);
        if (V < 0.4) a = 0;
        if (water > 0.05 && dry < 0.6) { // wet: no rubber comes off, the tyre pushes the water aside
          kind = MARK.water; a = wt > 0.22 && V > 1 ? Math.max(a * 0.95, 0.5 * smoothstep(0.05, 0.16, water) * (1 - 0.65 * smoothstep(0.55, 0.95, water))) * (1 - 0.7 * c.pool[j]) : 0;
        } else a *= dry;
        const soil = c.dirt[j]; if (soil > 0.06 && soil > a * 0.8 && V > 0.8) { kind = MARK.soil; a = Math.min(0.95, 0.12 + soil * 1.3); }
      }
      const on = a > 0.03, was = f.kind[j], code = kind * 64 + tread * 16 + way;
      if (!on && was < 0) continue;
      const x = f.wx[j], y = f.wy[j] + 0.012, z = f.wz[j];
      if (was < 0 || was >> 6 !== kind) { // begin a strip
        if (was >= 0) this.lay(f, j, x, y, z, 0, sy, cy);
        f.kind[j] = on ? code : -1; f.sx[j] = x; f.sy[j] = y; f.sz[j] = z; f.sa[j] = kind === MARK.rubber || kind === MARK.water ? 0 : a * 0.6; f.nx[j] = 0; f.nz[j] = 0; f.run[j] = rnd() * 50;
        continue;
      }
      if (!on) { this.lay(f, j, x, y, z, 0, sy, cy); f.kind[j] = -1; continue; }
      const dx = x - f.sx[j], dz = z - f.sz[j], d = dx * dx + dz * dz;
      if (d > (kind === MARK.water && way === WAY.roll ? 9 : kind === MARK.soil || kind === MARK.pressed ? 1.8 : 0.72)) { f.kind[j] = code; this.lay(f, j, x, y, z, a, sy, cy); }
    }
  }
  private lay(f: CarFx, j: number, x: number, y: number, z: number, a: number, sy: number, cy: number) {
    let dx = x - f.sx[j], dz = z - f.sz[j]; const l = Math.hypot(dx, dz);
    if (l > 14) { f.sx[j] = x; f.sy[j] = y; f.sz[j] = z; f.sa[j] = 0; f.nx[j] = f.nz[j] = 0; return; } // the car was put somewhere else: carry on from there
    if (l < 0.02) return;
    dx /= l; dz /= l;
    // contact patch seen across the direction of travel: wide when the tyre goes sideways
    const code = Math.max(0, f.kind[j]), kind = code >> 6, cr = Math.abs(dx * sy + dz * cy), side = Math.sqrt(1 - Math.min(1, cr * cr));
    const half = (WHALF[j] * cr + 0.16 * side + 0.01) * (kind === MARK.torn ? 1.35 + 0.5 * side : kind === MARK.gravel ? 1.7 + 0.8 * side : 1);
    const nx = dz, nz = -dx, n0x = f.nx[j] || nx, n0z = f.nx[j] || f.nz[j] ? f.nz[j] : nz;
    // what fades by itself soon goes into its own ring, so that a lap in the rain does not wipe out the marks that stay
    (kind === MARK.pressed || kind === MARK.water ? this.prints : this.skids).add(this.t, f.sx[j], f.sy[j], f.sz[j], f.sa[j], x, y, z, a, n0x, n0z, nx, nz, half, code, f.run[j]);
    f.sx[j] = x; f.sy[j] = y; f.sz[j] = z; f.sa[j] = a; f.nx[j] = nx; f.nz[j] = nz; f.run[j] += l;
  }

  // ───────────────────────── one-shots
  /** two cars, or a car and a barrier: sparks from where they touch, dust, and bits of their paintwork. Everything grows with the blow */
  crash(e: Crash): void {
    const A = e.a, B = e.b, vx = B ? (A.vx + B.vx) / 2 : A.vx, vz = B ? (A.vz + B.vz) / 2 : A.vz, sy = Math.sin(A.yaw), cy = Math.cos(A.yaw), nx = cy * A.nx + sy * A.nz, nz = -sy * A.nx + cy * A.nz;
    const T = this.spec, k = clamp01((e.force - 1) / 21), slide = clamp01(e.slide / 50), q = this.track.project(e.x, e.z, -1, this.smp, e.y), g = q.y, h = Math.max(0.05, e.y - g);
    const gx = q.tx * q.slope - q.lx * Math.sin(q.bank), gz = q.tz * q.slope - q.lz * Math.sin(q.bank), all = T.sparks / 2000;
    if (e.rub) return; // the grinding itself is drawn while it lasts
    const n = Math.round((3 + 34 * k + 230 * k * k + 46 * slide * Math.min(1, e.force / 3)) * all);
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, c = rr(0.6, 2 + 9 * k), f = rr(0.3, 0.95), out = rr(0, 1.5 + 7 * k), hh = Math.max(0.02, h + sr(0.12 + 0.12 * k)), up = rnd();
      this.spk.add(this.t, 0, e.x + sr(0.1 + 0.2 * k), g + hh, e.z + sr(0.1 + 0.2 * k), vx * f + nx * out + Math.cos(a) * c, 0.3 + up * up * (1.5 + 8 * k), vz * f + nz * out + Math.sin(a) * c, rr(0.18, 0.4 + 0.75 * k), hh, gx, gz,
        rr(1.8, 3.5 + 4 * k), rr(0.004, 0.006 + 0.006 * k), rr(0.012, 0.03), rr(1, 2.4), rr(0.25, 0.5));
    }
    if (e.force < 3.5) return;
    // carbon dust, and at the hardest a cloud that hangs over the place
    const m = Math.round((1 + 12 * k + 8 * k * k) * T.rate);
    for (let i = 0; i < m; i++) this.parts.add(this.t, 0, e.x + sr(0.3 + 0.4 * k), e.y + sr(0.2), e.z + sr(0.3 + 0.4 * k), vx * rr(0.1, 0.4) + nx * rr(0, 2) + sr(1.2 + 1.6 * k), rr(0.3, 1.2 + 1.6 * k), vz * rr(0.1, 0.4) + nz * rr(0, 2) + sr(1.2 + 1.6 * k), rr(0.5, 1.1 + 1.6 * k),
      0.2 + 0.15 * k, rr(0.8, 1.4 + 2.2 * k), rnd() * 6, sr(0.8), 1.8, 0.05, g, rnd() * 3 | 0, 0.36, 0.35, 0.34, 0.14 + 0.3 * k, 0, -1, 0, 0.8);
    const bits = Math.round((3 + 50 * k) * T.rate / (B ? 2 : 1)); for (const t of B ? [A, B] : [A]) if (e.force > 5) this.shards(e.x, e.y, e.z, vx * 0.55 + nx * (1 + 4 * k), vz * 0.55 + nz * (1 + 4 * k), 1.5 + 6.5 * k, bits, 0.05 + 0.11 * k, t.car, g);
  }
  /** splinters: bare carbon, and some still in their team's colours */
  private shards(x: number, y: number, z: number, vx: number, vz: number, spread: number, n: number, size: number, car: number, g: number) {
    const rgb = this.paint[car];
    for (let i = 0; i < n; i++) {
      const p = rnd() < 0.42 && rgb ? (rnd() < 0.7 ? 0 : 3) : -1, t = p < 0 ? rr(0.012, 0.035) : 0, f = rr(0.5, 1.25);
      this.parts.add(this.t, 0, x + sr(0.25), y + sr(0.15), z + sr(0.25), vx * f + sr(spread), rr(0.6, 1.6 + spread * 0.6), vz * f + sr(spread), rr(1.6, 3.8),
        rr(0.4, 1) * size, rr(0.35, 1), rnd() * 6, rr(7, 22), 0.75, -9.8, g, KIND.shard, p < 0 ? t : rgb[p], p < 0 ? t : rgb[p + 1], p < 0 ? t : rgb[p + 2], 1, 0, -1, 0, 0);
    }
  }
  /** a part tears off */
  torn(p: Piece, force: number): void { const g = this.track.project(p.x, p.z, p.ti, this.smp, p.y).y, big = p.mask & 16 ? 1.6 : p.mask & 96 ? 0.5 : 1; this.shards(p.x, p.y, p.z, p.vx * 0.8, p.vz * 0.8, 2 + force * 0.12, Math.round((5 + force * 0.4) * big * this.spec.rate), 0.07, p.car, g); }
  /** it hits the road: a few sparks if it is quick, or it goes to pieces under a wheel */
  clatter(p: Piece, speed: number, broken: boolean): void {
    const q = this.track.project(p.x, p.z, p.ti, this.smp, p.y), g = q.y;
    if (broken) { this.shards(p.x, p.y + 0.1, p.z, p.vx, p.vz, 4.5, Math.round(22 * this.spec.rate), 0.13, p.car, g); return; }
    const v = Math.hypot(p.vx, p.vz); if (v < 5) return; const n = Math.round(Math.min(26, 2 + v * 0.35 + speed) * this.spec.sparks / 2000 * (Math.abs(q.d) < this.track.hw[q.i] + 1.5 ? 1 : 0));
    for (let i = 0; i < n; i++) this.spk.add(this.t, 0, p.x + sr(0.2), g + 0.03, p.z + sr(0.2), p.vx * rr(0.4, 1) + sr(1.6), rr(0.2, 2.6), p.vz * rr(0.4, 1) + sr(1.6), rr(0.12, 0.5), 0.03, 0, 0, rr(1.6, 4.5), rr(0.003, 0.007), rr(0.012, 0.03), rr(1, 2.4), rr(0.25, 0.5));
    if (speed > 5 && rnd() < 0.6) this.shards(p.x, p.y, p.z, p.vx * 0.7, p.vz * 0.7, 1.5, 2, 0.05, p.car, g);
  }
  /** while a car grinds along a barrier, and while a wing hangs down to the road */
  private grind(c: CarState, f: CarFx, dt: number, wt: number, water: number, vx: number, vz: number, sy: number, cy: number) {
    const m = c.dmg, rate = 1500 * Math.min(1, wt * 1.6) * (this.spec.sparks / 2000) * lerp(1, 0.35, smoothstep(0.1, 0.5, water)), V = c.speed;
    if (m.rub > 0 && V > 5) {
      const side = Math.sign(m.rubX), k = m.rub * smoothstep(5, 20, V); f.rub += rate * k * dt; const n = Math.floor(f.rub); f.rub -= n;
      for (let i = 0; i < n; i++) {
        // the widest places take turns: wing tip, sidepod, tail
        const e = rnd(), at = rnd(), lz = at < 0.4 ? rr(2.4, 2.8) : at < 0.75 ? rr(-0.3, 0.5) : rr(-2.3, -1.9), lx = side * (at < 0.4 ? 0.96 : at < 0.75 ? 0.82 : 0.6), hh = at < 0.4 ? rr(0.08, 0.3) : rr(0.3, 0.6), a = rr(0.45, 0.95), out = rr(0.2, 3.2);
        this.spk.add(this.t, e * dt, c.x + cy * lx + sy * lz - vx * dt * e, c.y + hh, c.z - sy * lx + cy * lz - vz * dt * e, vx * a - cy * side * out, rr(0.1, 2.8), vz * a + sy * side * out, rr(0.1, 0.5), hh, 0, 0, rr(1.8, 5.5), rr(0.004, 0.008), rr(0.012, 0.034), rr(1, 2.4), rr(0.25, 0.5));
      }
    }
    if (V > 9 && c.surf[0] !== Surface.Grass && c.surf[1] !== Surface.Grass) for (let s = 0; s < 2; s++) {
      const l = m.part[PART.WingL + s]; if (l < 0.4 || l >= 1) continue;
      f.drag += rate * 0.42 * (l - 0.3) * smoothstep(9, 45, V) * (rnd() < 0.55 ? 1.6 : 0.2) * dt; const n = Math.floor(f.drag); f.drag -= n; const lx = s ? -0.94 : 0.94;
      for (let i = 0; i < n; i++) { const e = rnd(), lz = rr(2.4, 2.8), a = rr(0.4, 0.85); this.spk.add(this.t, e * dt, c.x + cy * lx + sy * lz - vx * dt * e, c.y + 0.03, c.z - sy * lx + cy * lz - vz * dt * e, vx * a + sr(1.4), rr(0.1, 1.9), vz * a + sr(1.4), rr(0.08, 0.38), 0.03, 0, 0, rr(1.6, 5), rr(0.003, 0.007), rr(0.012, 0.034), rr(1, 2.4), rr(0.25, 0.5)); }
    }
  }

  /** a cannon burst of paper; call it a few times from both sides of the finish line or podium */
  confetti(x: number, y: number, z: number): void {
    const n = this.spec.confetti, g = this.track.project(x, z, -1, this.smp, y).y;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, o = rr(0.5, 5.5), c = PAPER[rnd() * PAPER.length | 0];
      this.parts.add(this.t, -rnd() * 0.25, x + sr(0.5), y + rr(0, 0.6), z + sr(0.5), Math.cos(a) * o, rr(7, 17), Math.sin(a) * o, rr(4.5, 8.5), rr(0.035, 0.07), rr(0.45, 0.85),
        rnd() * 6.283, rr(3, 9) * (rnd() < 0.5 ? -1 : 1), 1.7, -3.4, g, KIND.confetti, c[0], c[1], c[2], 1, 0, -1, 0, 0.8);
    }
  }
}

const PAPER = [[0.9, 0.05, 0.06], [0.95, 0.62, 0.06], [0.95, 0.95, 0.95], [0.05, 0.28, 0.85], [0.9, 0.9, 0.92], [0.8, 0.68, 0.32]];
const ayOuter = (c: CarState, s: number) => (c.ay > 0 ? s === 1 : s === 0);

/** 0..1 how hard the floor is pressed into the road at racing speed: this circuit's worst compressions plus fixed bumps on the fast bits */
function touchMap(t: Track): Float32Array {
  const n = t.n, o = new Float32Array(n), press = new Float32Array(n);
  for (let i = 0; i < n; i++) press[i] = Math.max(0, (t.slope[(i + 4) % n] - t.slope[(i + n - 4) % n]) / (8 * t.ds)) * t.vRef[i] * t.vRef[i];
  const top = Math.max(0.12, Float32Array.from(press).sort()[Math.floor(n * 0.985)]);
  for (let i = 0; i < n; i++) {
    const h = Math.sin(i * 0.071 + 1.3) * Math.sin(i * 0.0233 + 0.4) + Math.sin(i * 0.157) * 0.35;
    o[i] = clamp01(smoothstep(0.55, 1, press[i] / top) * 0.9 + smoothstep(0.75, 1.15, h) * 0.75);
  }
  return o;
}
