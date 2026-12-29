import { dress, rim } from '../data/look';
import type { Look as CarLook } from '../game/career';
/** The loading film's renderer: a few hundred lines of WebGL2 of its own, so nothing here waits for the engine that is being loaded. */
import { TAU, clamp, clamp01, lerp, mod, wrapAngle } from '../core/math';
import { Spring } from '../core/spring';
import { teamById } from '../data/teams';
import { bakedAO } from '../render/car/ao';
import { buildBody } from '../render/car/body';
import { FINISH, paintTeam } from '../render/car/livery';
import type { MeshData } from '../render/car/mesh';
import { WHEEL_HW, buildWheel } from '../render/car/wheel';
import { LOOKS, cloneLook, mixLook, type Look } from '../render/engine/looks';
import { PALETTES } from '../render/engine/palette';
import { circuitById, type ThemeId } from '../track/circuits';
import { Track, blankSample } from '../track/track';
import type { Shot } from '../render/shot';
import { STRIDE, buildSet, type FilmSet } from './build';
import * as S from './shaders';

type M4 = Float32Array;
type U = WebGLUniformLocation | null;
interface Prog { p: WebGLProgram; u: Record<string, U> }
interface Mesh { vao: WebGLVertexArrayObject; n: number; type: number; flat: number; buf: WebGLBuffer[] }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number; rb: WebGLRenderbuffer | null; ms: { fb: WebGLFramebuffer; rb: WebGLRenderbuffer[] } | null }

const KEYS = ['az', 'el', 'r', 'fov', 'tx', 'ty', 'tz', 'x', 'y'] as const;
/** low behind the car, so that it stands in the lower middle of the picture with the road running away above it */
const RIDE: Shot = { az: Math.PI, el: 0.115, r: 9.6, fov: 52, tx: 0, ty: 0.95, tz: 1.6, x: 0, y: -0.16 };
/** the race's own first look from behind a standing car (game/cameras.ts, CHASE) */
export const CHASE: Shot = { az: Math.PI, el: Math.atan2(2.15 - 1.12, 13.6), r: Math.hypot(13.6, 2.15 - 1.12), fov: 60, tx: 0, ty: 1.12, tz: 7.5, x: 0, y: 0 };
const FLATSKY: Record<ThemeId, [number, number, number]> = { river: [0.52, 0.72, 0.74], coast: [0.50, 0.71, 0.80], airfield: [0.58, 0.70, 0.79], forest: [0.55, 0.70, 0.78], desert: [0.84, 0.62, 0.42], city: [0.36, 0.38, 0.56], ardennes: [0.56, 0.69, 0.76], paulista: [0.51, 0.73, 0.81], satoyama: [0.62, 0.75, 0.84] };
const THEMES: ThemeId[] = ['river', 'coast', 'city', 'forest', 'desert'];
const mul = (a: M4, b: M4, o: M4) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const hex = (h: string) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));

/** who drives: one car, or both of a duel side by side */
export interface FilmCar { look?:CarLook; team: string; seat: number }
interface Coat { key: string; tex: WebGLTexture; finish: number[]; accent: number[]; flat: number[]; seat: number }
interface Place { x: number; y: number; z: number; tx: number; tz: number; slope: number; d: number; s: number; yaw: number }
const place = (): Place => ({ x: 0, y: 0, z: 0, tx: 0, tz: 1, slope: 0, d: 0, s: 0, yaw: 0 });

export interface FilmTick { act: number; kmh: number; x: number; shot: Shot }

export class FilmStage {
  private sky!: Prog; private world!: Prog; private car!: Prog; private glow!: Prog; private blur!: Prog; private comp!: Prog;
  private set: FilmSet | null = null; private track: Track | null = null; private setId = ''; private mesh: Mesh | null = null; private glowVao: WebGLVertexArrayObject | null = null; private glowBuf: WebGLBuffer | null = null; private glowN = 0;
  private body!: Mesh; private wheel!: Mesh; private coats: Coat[] = []; private cars = [place(), place()]; private side = 0;
  private main: Target | null = null; private refl: Target | null = null; private bl: Target[] = []; private tri: WebGLVertexArrayObject; private quad: WebGLVertexArrayObject; private w = 0; private h = 0;
  private look: Look = cloneLook(LOOKS.river.clear); private sun = [0, 1, 0]; private rain = 0; private wet = 0.32; private float: boolean;
  // the ride
  t = 0; s = 0; u = 62; private x = 0; private goal = 0; private act = new Float32Array([-0.3, -0.3, -0.3, -0.3]); private shot: Shot = { ...RIDE }; private sp = KEYS.map(() => new Spring()); private end = false; private quick = false; private endT = 0; private steer = 0; private spin = 0; private d = 0; private yaw = 0; private lean = 0;
  private vp = new Float32Array(16); private vm = new Float32Array(16); private pj = new Float32Array(16); private mv = new Float32Array(16); private cam = [0, 0, 0]; private right = [1, 0, 0]; private upv = [0, 1, 0]; private fwd = [0, 0, 1];
  private smp = blankSample();

  constructor(private gl: WebGL2RenderingContext, readonly tier: 'low' | 'medium' | 'high') {
    this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    const jobs: [string, string][] = [[S.SKY_V, S.SKY_F], [S.WORLD_V, S.WORLD_F], [S.CAR_V, S.CAR_F], [S.GLOW_V, S.GLOW_F], [S.FS_V, S.BLUR_F], [S.FS_V, S.COMP_F]];
    // all compiles are handed over first and asked about afterwards: drivers work on them side by side
    const ps = jobs.map(([v, f]) => { const p = gl.createProgram(), a = gl.createShader(gl.VERTEX_SHADER)!, b = gl.createShader(gl.FRAGMENT_SHADER)!; gl.shaderSource(a, v); gl.shaderSource(b, f); gl.compileShader(a); gl.compileShader(b); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return { p, a, b }; });
    this.pending = ps;
    this.tri = gl.createVertexArray(); gl.bindVertexArray(this.tri); this.vbo(new Float32Array([-1, -1, 3, -1, -1, 3])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad); this.vbo(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.sp[0].z = 1;
  }
  private pending: { p: WebGLProgram; a: WebGLShader; b: WebGLShader }[] | null;
  /** true as soon as the driver is through with the shaders; asking does not hold anything up where the driver can tell */
  compiled(): boolean {
    const gl = this.gl, q = this.pending; if (!q) return true; const ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
    if (ext && !q.every((j) => gl.getProgramParameter(j.p, ext.COMPLETION_STATUS_KHR))) return false;
    const out = q.map(({ p, a, b }) => { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('film shader: ' + (gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p))); const u: Record<string, U> = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; for (let i = 0; i < n; i++) { const k = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, k); } return { p, u }; });
    [this.sky, this.world, this.car, this.glow, this.blur, this.comp] = out; this.pending = null; return true;
  }
  private vbo(d: ArrayBufferView, target: number = this.gl.ARRAY_BUFFER) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, d, gl.STATIC_DRAW); return b; }
  private carMesh(m: MeshData): Mesh {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); const buf: WebGLBuffer[] = [];
    const at = (i: number, d: ArrayBufferView, n: number, type: number, norm: boolean) => { buf.push(this.vbo(d)); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 0, 0); };
    at(0, m.position, 3, gl.FLOAT, false); at(1, m.normal, 4, gl.SHORT, true); at(2, m.uv, 4, gl.UNSIGNED_SHORT, true); at(3, m.mat, 4, gl.UNSIGNED_BYTE, true); at(4, m.part, 4, gl.UNSIGNED_BYTE, true);
    buf.push(this.vbo(m.index, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null); return { vao, n: m.index.length, type: m.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, flat: 0, buf };
  }
  /** geometry of the car: once */
  loadCar() { if (this.body) return; this.body = this.carMesh(bakedAO('body0', buildBody(0))); this.wheel = this.carMesh(bakedAO('wheel0', buildWheel(0))); }
  /** the game's own painter, on a sheet of its own. Two cars: the second takes the seat and the team the players gave it */
  paint(cars: FilmCar[]) {
    const gl = this.gl, size = this.tier === 'low' ? 768 : 1024, old = this.coats;
    this.coats = cars.slice(0, 2).map(({ team, seat,look }) => {
      const key=team+JSON.stringify(look), same = old.find((c) => c.key === key) ?? null, t = dress(teamById(team),look), f = FINISH[t.finish], coat = { key, finish: [f[0], f[1], f[2], 0], accent: hex(rim(t,look)), flat: hex(t.ui), seat };
      if (same) return { ...coat, tex: same.tex };
      const c = new OffscreenCanvas(size, size), x = c.getContext('2d', { alpha: false })!; paintTeam(x as unknown as CanvasRenderingContext2D, size, t, [t.drivers[0], t.drivers[1]]);
      const q = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, q); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      return { ...coat, tex: q };
    });
    for (const c of old) if (!this.coats.some((n) => n.tex === c.tex)) gl.deleteTexture(c.tex);
  }
  /** the circuit, a kilometre and a half of it */
  place(id: string) {
    if (this.setId === id) return; const gl = this.gl; this.track = new Track(circuitById(id)); const q = (this.set = buildSet(this.track, this.tier === 'low'));
    if (this.mesh) { gl.deleteVertexArray(this.mesh.vao); this.mesh.buf.forEach((b) => gl.deleteBuffer(b)); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = this.vbo(q.verts), at = (i: number, n: number, type: number, norm: boolean, o: number) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, STRIDE, o); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 2, gl.FLOAT, false, 12); at(2, 1, gl.FLOAT, false, 20); at(3, 4, gl.BYTE, true, 24); at(4, 4, gl.UNSIGNED_BYTE, true, 28); at(5, 4, gl.UNSIGNED_BYTE, false, 32);
    const ib = this.vbo(q.index, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); this.mesh = { vao, n: q.index.length, type: gl.UNSIGNED_INT, flat: q.flat, buf: [vb, ib] };
    // every glow twice: the halo and, for lamps on masts, the light standing under it
    if (this.glowVao) { gl.deleteVertexArray(this.glowVao); gl.deleteBuffer(this.glowBuf); } this.glowN = q.glows.length / 8; const two = new Float32Array(this.glowN * 16); for (let i = 0; i < this.glowN; i++) for (let k = 0; k < 2; k++) two.set(q.glows.subarray(i * 8, i * 8 + 8), (i * 2 + k) * 8);
    this.glowVao = gl.createVertexArray(); gl.bindVertexArray(this.glowVao); this.vbo(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); this.glowBuf = this.vbo(two); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1); gl.bindVertexArray(null);
    this.setId = id; const def = this.track.def, look = LOOKS[def.theme], e = ((look.lightElevation ?? def.sun.elevation) * Math.PI) / 180, a = ((look.lightAzimuth ?? def.sun.azimuth) * Math.PI) / 180; this.sun = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  }
  get ready() { return !!this.set && this.coats.length > 0 && !!this.body && !this.pending; }

  /** `rain` 0..1: how the race itself will begin */
  start(o: { rain: number; shot: Shot | null; quick?: boolean }) {
    this.quick = !!o.quick;
    const look = LOOKS[this.track!.def.theme]; mixLook(look.clear, look.rain, o.rain, this.look); this.rain = o.rain; this.wet = o.rain > 0.2 ? 1 : 0.24;
    // six seconds at this pace end on the start straight
    const q = this.set!; this.s = clamp(-400, q.from, q.to); this.u = 62; this.t = 0; this.x = this.goal = 0; this.act.fill(-0.3); this.end = false; this.endT = 0; this.d = this.track!.line[this.track!.idx(mod(this.s, this.track!.length))]; this.steer = this.lean = 0;
    const f = o.shot ?? RIDE; KEYS.forEach((k, i) => { this.shot[k] = f[k]; this.sp[i].set(f[k]); });
  }
  /** one picture with every act half way across: whatever the driver wants to build on first use, it builds now */
  trial() { this.start({ rain: 0, shot: null }); this.step(1 / 60, { act: 0, kmh: 0, x: 0, shot: { ...RIDE } }); this.act.fill(0.5); this.draw(); this.act.fill(-0.3); }
  set progress(x: number) { this.goal = Math.max(this.goal, x); if (x >= 1) this.end = true; }

  /** returns what the screen around the picture has to say. `real`: seconds since the last picture; after a hiccup the ride goes on softly, but the acts catch up */
  step(dt: number, o: FilmTick, real = dt): FilmTick {
    const T = this.track!, L = T.length, q = this.set!; this.t += dt;
    // progress comes in jumps, the film glides: quickly to what is known, then on at a crawl
    const gap = this.goal - this.x; this.x = this.end ? Math.min(1, this.x + real * Math.max(1.1, gap * 5)) : Math.min(this.x + Math.max(gap, 0) * (1 - Math.exp(-real * 6)) + real * 0.022, Math.max(this.goal + 0.10, this.x));
    this.x = clamp01(this.x); const fast = this.end || this.quick, pace = fast ? 3.4 : 1.8, gate = fast ? 0.3 : 0.6;
    for (let k = 0; k < 4; k++) { const due = this.x >= (k + 1) * 0.2 - 1e-4 && (k === 0 || this.act[k - 1] > gate); if ((due || this.act[k] > -0.3) && this.act[k] < 1.35) this.act[k] = Math.min(1.4, this.act[k] < -0.12 ? -0.12 : this.act[k] + real * pace); }
    // drive: the racing line at the pace of the circuit
    const i = T.idx(mod(this.s + this.u * 0.35, L)), want = Math.min(T.vRef[i] * 0.93, 80); this.u += clamp(want - this.u, -34 * dt, 9 * dt); this.s += this.u * dt; if (this.s > q.to) this.s = q.from;
    const j = T.idx(mod(this.s, L)), line = T.line[j]; this.d += clamp((line - this.d) * dt * 2.2, -4 * dt, 4 * dt); const ahead = T.idx(mod(this.s + 6, L)), dl = (T.line[ahead] - line) / 6;
    const turn = Math.atan(dl) * 0.8 + T.lineK[j] * 1.2; this.put(this.cars[0], this.s, this.d, turn);
    // the other car of a duel runs beside this one, on whichever side has the room, half a length up and never quite still
    if (this.coats.length > 1) { const w = this.d > 0.6 ? -1 : this.d < -0.6 ? 1 : this.side || -1; this.side = this.side || w; this.side += clamp(w - this.side, -dt * 0.7, dt * 0.7); const hw = T.half(0) - 1.3; this.put(this.cars[1], this.s + 2.4 + Math.sin(this.t * 0.7) * 1.5, clamp(this.d + this.side * 3.9, -hw, hw), turn); }
    this.yaw = this.cars[0].yaw; this.steer += (clamp(T.lineK[T.idx(mod(this.s + 8, L))] * 5.2, -0.3, 0.3) - this.steer) * (1 - Math.exp(-dt * 6)); this.lean += (clamp(-T.lineK[j] * this.u * this.u * 0.0011, -0.03, 0.03) - this.lean) * (1 - Math.exp(-dt * 5)); this.spin = (this.spin + (this.u / 0.36) * dt) % TAU;
    // the camera: out of the picture that was there before, in behind the car, and at the end to where the race looks from
    if (this.end) this.endT += dt; const g = this.end ? CHASE : RIDE, w = this.end ? 5.5 : 2.3, sway = this.end ? 0 : Math.sin(this.t * 0.55) * 0.10 - clamp(T.lineK[j] * 9, -0.16, 0.16);
    KEYS.forEach((k, n) => { const s = this.sp[n], v = k === 'az' ? s.x + wrapAngle(g.az + sway - s.x) : g[k]; this.shot[k] = s.step(v, dt, w); });
    o.x = this.x; o.kmh = this.u * 3.6; let a = 0; for (let k = 0; k < 4; k++) if (this.act[k] > 0.05) a = k + 1; o.act = a; Object.assign(o.shot, this.shot); return o;
  }

  private put(o: Place, s: number, d: number, turn: number) { const L = this.track!.length, p = this.track!.at(mod(s, L), d, this.smp); o.x = p.x; o.y = p.y; o.z = p.z; o.tx = p.tx; o.tz = p.tz; o.slope = p.slope; o.d = d; o.s = mod(s + L / 2, L) - L / 2; o.yaw = Math.atan2(p.tx, p.tz) + turn; }

  // ───────────────────────── targets
  private target(w: number, h: number, depth: boolean, samples: number): Target {
    const gl = this.gl, tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); const [I, T] = this.float ? [gl.RGBA16F, gl.HALF_FLOAT] : [gl.RGBA8, gl.UNSIGNED_BYTE]; gl.texImage2D(gl.TEXTURE_2D, 0, I, w, h, 0, gl.RGBA, T, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); let rb: WebGLRenderbuffer | null = null, ms: Target['ms'] = null;
    if (depth && !samples) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, rb); }
    if (samples) { const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, I, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH24_STENCIL8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, d); ms = { fb: f, rb: [c, d] }; }
    return { fb, tex, w, h, rb, ms };
  }
  private drop(t: Target | null) { if (!t) return; const gl = this.gl; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.rb) gl.deleteRenderbuffer(t.rb); if (t.ms) { gl.deleteFramebuffer(t.ms.fb); t.ms.rb.forEach((r) => gl.deleteRenderbuffer(r)); } }
  size(w: number, h: number) {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.drop(this.main); this.drop(this.refl); this.bl.forEach((t) => this.drop(t));
    const gl = this.gl, ms = this.tier === 'low' ? 0 : Math.min(4, this.float ? (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array)[0] ?? 0 : 4);
    this.main = this.target(w, h, true, ms); this.refl = this.target(w >> 1, h >> 1, true, 0); this.bl = [this.target(w >> 2, h >> 2, false, 0), this.target(w >> 2, h >> 2, false, 0), this.target(w >> 4, h >> 4, false, 0), this.target(w >> 4, h >> 4, false, 0)];
  }

  // ───────────────────────── the picture
  private use(p: Prog, w: number, h: number) {
    const gl = this.gl, u = p.u, l = this.look, th = this.track!.def.theme, look = LOOKS[th]; gl.useProgram(p.p); gl.uniform4fv(u.uAct, this.act); gl.uniform2f(u.uRes, w, h); gl.uniform3fv(u.uCam, this.cam); gl.uniform1f(u.uTime, this.t); gl.uniform1f(u.uNight, look.night); gl.uniform1f(u.uRain, this.rain);
    gl.uniform3fv(u.uZenith, l.zenith); gl.uniform3fv(u.uHaze, l.haze); gl.uniform3fv(u.uHazeSun, l.hazeSun); gl.uniform3fv(u.uSun, l.sun); gl.uniform3fv(u.uSunDir, this.sun); gl.uniform3fv(u.uGround, l.ground); gl.uniform3fv(u.uFlatSky, FLATSKY[th]); gl.uniform1f(u.uExp, l.exposure);
    return u;
  }
  private tex(i: number, t: WebGLTexture, loc: U) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, i); }
  private lampsOf(th: ThemeId): [number, number, number[]] { return th === 'city' ? [32, 1.25, [1.0, 0.70, 0.40]] : th === 'desert' ? [64, 0.8, [1.0, 0.86, 0.62]] : [32, 0, [1, 1, 1]]; }

  private scene(w: number, h: number, vp: M4, mirror: boolean, plane: number[]) {
    const gl = this.gl, T = this.track!, th = T.def.theme, hw = T.half(0), [gap, power, lampCol] = this.lampsOf(th), pal = PALETTES[th]; gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clearStencil(0); gl.disable(gl.BLEND); gl.depthMask(true); gl.stencilMask(255); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    // sky
    let u = this.use(this.sky, w, h); const tf = Math.tan((this.shot.fov * Math.PI) / 360), as = w / h, r = this.right, y = this.upv, f = this.fwd; gl.disable(gl.DEPTH_TEST);
    gl.uniform3f(u.uRx, r[0] * tf * as, r[1] * tf * as, r[2] * tf * as); gl.uniform3f(u.uRy, y[0] * tf, y[1] * tf, y[2] * tf); gl.uniform3f(u.uRz, f[0] - r[0] * tf * as * this.shot.x - y[0] * tf * this.shot.y, f[1] - r[1] * tf * as * this.shot.x - y[1] * tf * this.shot.y, f[2] - r[2] * tf * as * this.shot.x - y[2] * tf * this.shot.y); gl.uniform1i(u.uTheme, THEMES.indexOf(th === 'ardennes' ? 'forest' : th === 'airfield' ? 'river' : th)); gl.uniform1f(u.uMirror, mirror ? -1 : 1); gl.bindVertexArray(this.tri); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    // world
    u = this.use(this.world, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uPlane, plane); gl.uniform1f(u.uGloss, mirror ? 0 : this.gloss()); gl.uniform1f(u.uHw, hw); gl.uniform1f(u.uSpeed, this.u); gl.uniform1f(u.uFar, this.look.fogDensity * 1.5 + 0.00035); gl.uniform3fv(u.uKerbB, pal.kerbB); gl.uniform3fv(u.uLampCol, lampCol); gl.uniform2f(u.uLamps, gap, power);
    const n = Math.min(2, this.coats.length), c0 = this.cars[0], c1 = this.cars[n - 1]; gl.uniform4f(u.uCar, c0.x, c0.z, c0.x - Math.sin(c0.yaw) * 3.1, c0.z - Math.cos(c0.yaw) * 3.1); gl.uniform4f(u.uCar2, c1.x, c1.z, c1.x - Math.sin(c1.yaw) * 3.1, c1.z - Math.cos(c1.yaw) * 3.1); gl.uniform2f(u.uRearY, c0.y, n > 1 ? 1 : 0); this.tex(0, this.refl!.tex, u.uRefl); if (mirror) gl.bindTexture(gl.TEXTURE_2D, this.coats[0].tex);
    gl.uniform1f(u.uShadow, 0); gl.bindVertexArray(this.mesh!.vao); const M = this.mesh!, from = mirror ? M.flat : 0; gl.drawElements(gl.TRIANGLES, M.n - from, M.type, from * 4);
    const sunny = this.act[2] > -0.05 && this.rain < 0.9 && this.sun[1] > 0.05;
    if (!mirror && sunny && this.tier !== 'low') { this.shade(true); gl.uniform1f(u.uShadow, 1); gl.drawElements(gl.TRIANGLES, M.n - M.flat, M.type, M.flat * 4); this.shade(false); }
    // car
    u = this.use(this.car, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uPlane, plane); gl.uniform1f(u.uHw, hw); gl.uniform3fv(u.uBand, hex('#ff3b30')); gl.uniform3fv(u.uLampCol, lampCol); gl.uniform2f(u.uLamps, gap, power);
    for (let q = 0; q < n; q++) {
      const at = this.cars[q], coat = this.coats[q], gx = -at.slope * at.tx, gz = -at.slope * at.tz; gl.uniform4fv(u.uFinish, coat.finish); gl.uniform1f(u.uSeat, coat.seat); gl.uniform3fv(u.uAccent, coat.accent); gl.uniform3fv(u.uFlatA, coat.flat); gl.uniform4f(u.uRoadS, at.x, at.y, at.z, at.d); gl.uniform3f(u.uAlong, at.tx, 0, at.tz); this.tex(0, coat.tex, u.uLivery); gl.uniform4f(u.uGroundP, gx, 1, gz, -(gx * at.x + at.y + gz * at.z));
      for (let sh = 0; sh < (!mirror && sunny ? 2 : 1); sh++) {
        gl.uniform1f(u.uShadow, sh); if (sh) this.shade(true);
        gl.uniform1f(u.uWheel, 0); gl.uniform4f(u.uSpin, this.spin, 0, at.s, 0); gl.uniformMatrix4fv(u.uM, false, this.pose(at, 0, 0, 0, 0, 1, this.lean)); gl.bindVertexArray(this.body.vao); gl.drawElements(gl.TRIANGLES, this.body.n, this.body.type, 0);
        gl.uniform1f(u.uWheel, 1); gl.bindVertexArray(this.wheel.vao);
        for (let k = 0; k < 4; k++) { const fr = k < 2, sg = k % 2 ? -1 : 1; gl.uniform4f(u.uSpin, this.spin * sg, clamp01(this.u / 30), at.s, 0); gl.uniformMatrix4fv(u.uM, false, this.pose(at, (sg * (fr ? 1.62 : 1.56)) / 2, 0.356, fr ? 1.95 : -1.55, (fr ? this.steer : 0) + (sg < 0 ? Math.PI : 0), (fr ? 0.3 : 0.38) / (WHEEL_HW * 2), sg * (fr ? 0.045 : 0.018))); gl.drawElements(gl.TRIANGLES, this.wheel.n, this.wheel.type, 0); }
        if (sh) this.shade(false);
      }
    }
    // light in the air
    if (this.act[2] > -0.05 && this.glowN) { u = this.use(this.glow, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uRight, r); gl.uniform3f(u.uUp, y[0], y[1], y[2]); gl.uniform1f(u.uMist, Math.min(1, this.look.mist)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.glowVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.glowN * 2); gl.disable(gl.BLEND); gl.depthMask(true); }
  }
  /** shadows are laid down once per pixel, however many faces throw them */
  private shade(on: boolean) { const gl = this.gl; if (on) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -6); } else { gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.POLYGON_OFFSET_FILL); } }
  private gloss() { const e = clamp01((this.act[3] - 0.2) / 1.1); return lerp(1, this.wet, e * e * (3 - 2 * e)); }
  /** car space to world: a part at x, y, z, turned, its own x scaled */
  private pose(at: Place, x: number, y: number, z: number, turn: number, sx: number, roll: number): M4 {
    const p = at, m = this.mv, f = [Math.sin(p.yaw), p.slope, Math.cos(p.yaw)], n = Math.hypot(f[0], f[1], f[2]); f[0] /= n; f[1] /= n; f[2] /= n; const lx = Math.cos(p.yaw), lz = -Math.sin(p.yaw), up = [f[1] * lz, f[2] * lx - f[0] * lz, -f[1] * lx];
    const ct = Math.cos(turn), st = Math.sin(turn), cr = Math.cos(roll), sr = Math.sin(roll), bob = 0.004 * Math.sin(this.t * 31) + 0.003 * Math.sin(this.t * 47);
    // columns in car space, then into the world
    const X = [ct * cr * sx, sr * sx, -st * cr * sx], Y = [-ct * sr, cr, st * sr], Z = [st, 0, ct], P = [x, y + bob, z];
    [X, Y, Z, P].forEach((c, i) => { m[i * 4] = lx * c[0] + up[0] * c[1] + f[0] * c[2]; m[i * 4 + 1] = up[1] * c[1] + f[1] * c[2]; m[i * 4 + 2] = lz * c[0] + up[2] * c[1] + f[2] * c[2]; m[i * 4 + 3] = 0; }); m[12] += p.x; m[13] += p.y; m[14] += p.z; m[15] = 1; return m;
  }
  private camera(w: number, h: number) {
    const s = this.shot, p = this.cars[0], sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), a = this.yaw + s.az, q = Math.cos(s.el) * s.r, tx = p.x + s.tx * cy + s.tz * sy, ty = p.y + s.ty + s.tz * p.slope * Math.max(0, 1 - this.endT * 3), tz = p.z - s.tx * sy + s.tz * cy;
    const c = this.cam, hill = p.slope * Math.max(0, 1 - this.endT * 3); c[0] = tx + Math.sin(a) * q; c[1] = p.y + s.ty + Math.sin(s.el) * s.r + hill * (Math.cos(s.az) * q + s.tz) + 0.004 * Math.sin(this.t * 23); c[2] = tz + Math.cos(a) * q;
    const f = this.fwd; f[0] = tx - c[0]; f[1] = ty - c[1]; f[2] = tz - c[2]; const l = Math.hypot(f[0], f[1], f[2]); f[0] /= l; f[1] /= l; f[2] /= l; const r = this.right, rl = Math.hypot(f[0], f[2]); r[0] = -f[2] / rl; r[1] = 0; r[2] = f[0] / rl; const u = this.upv; u[0] = r[1] * f[2] - r[2] * f[1]; u[1] = r[2] * f[0] - r[0] * f[2]; u[2] = r[0] * f[1] - r[1] * f[0];
    const v = this.vm; for (let i = 0; i < 3; i++) { v[i * 4] = r[i]; v[i * 4 + 1] = u[i]; v[i * 4 + 2] = -f[i]; v[i * 4 + 3] = 0; } v[12] = -(r[0] * c[0] + r[1] * c[1] + r[2] * c[2]); v[13] = -(u[0] * c[0] + u[1] * c[1] + u[2] * c[2]); v[14] = f[0] * c[0] + f[1] * c[1] + f[2] * c[2]; v[15] = 1;
    const t = 1 / Math.tan((s.fov * Math.PI) / 360), n = 0.3, F = 2600, P = this.pj; P.fill(0); P[0] = t / (w / h); P[5] = t; P[8] = -s.x; P[9] = -s.y; P[10] = (F + n) / (n - F); P[11] = -1; P[14] = (2 * F * n) / (n - F); mul(P, v, this.vp);
  }
  private rv = new Float32Array(16); private rvp = new Float32Array(16);
  draw() {
    const gl = this.gl, M = this.main!, R = this.refl!, [w, h] = [this.w, this.h], p = this.cars[0]; this.camera(w, h);
    // the road under the car as a mirror: everything once more from below it
    if (this.act[1] > -0.05) {
      const n = [-p.slope * p.tx, 1, -p.slope * p.tz], l = Math.hypot(n[0], n[1], n[2]); n[0] /= l; n[1] /= l; n[2] /= l; const d = -(n[0] * p.x + n[1] * p.y + n[2] * p.z), m = this.rv;
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = (c === r ? 1 : 0) - 2 * n[r] * n[c]; m[3] = m[7] = m[11] = 0; m[12] = -2 * d * n[0]; m[13] = -2 * d * n[1]; m[14] = -2 * d * n[2]; m[15] = 1;
      mul(this.vp, m, this.rvp); gl.bindFramebuffer(gl.FRAMEBUFFER, R.fb); this.scene(R.w, R.h, this.rvp, true, [n[0], n[1], n[2], d]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, M.ms ? M.ms.fb : M.fb); this.scene(w, h, this.vp, false, [0, 0, 0, 1]);
    if (M.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, M.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, M.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.tri);
    if (this.act[2] > -0.05) { const u = this.blur.u; gl.useProgram(this.blur.p); const pass = (src: Target, dst: Target, dx: number, dy: number, cut: number) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h); gl.uniform2f(u.uDir, dx, dy); gl.uniform1f(u.uCut, cut); this.tex(0, src.tex, u.uSrc); gl.drawArrays(gl.TRIANGLES, 0, 3); }; const [a, b, c, d] = this.bl, cut = 1.1 / this.look.exposure; pass(M, a, 1.1 / a.w, 0, cut); pass(a, b, 0, 1.1 / a.h, 0); pass(b, c, 1.2 / c.w, 0, 0); pass(c, d, 0, 1.2 / c.h, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); const u = this.use(this.comp, w, h), l = this.look; this.tex(0, M.tex, u.uSrc); this.tex(1, this.bl[1].tex, u.uBloomA); this.tex(2, this.bl[3].tex, u.uBloomB);
    gl.uniform1f(u.uBloom, l.bloom * 4.4); gl.uniform1f(u.uSat, l.saturation); gl.uniform1f(u.uContrast, l.contrast); gl.uniform1f(u.uVig, l.vignette); gl.uniform1f(u.uGrain, l.grain); gl.uniform1f(u.uSpeed, clamp01(this.u / 75) * (this.end ? Math.max(0, 1 - this.endT * 3) : 1)); gl.uniform1f(u.uFrom, 0); gl.uniform3fv(u.uShadowTint, l.shadowTint); gl.uniform3fv(u.uLightTint, l.lightTint); gl.uniform3fv(u.uBloomTint, l.bloomTint); gl.uniform2f(u.uFocus, 0.5 + this.shot.x * 0.5, 0.44 + this.shot.y * 0.5);
    const c = this.vp, sx = this.sun, W = c[3] * sx[0] + c[7] * sx[1] + c[11] * sx[2], X = (c[0] * sx[0] + c[4] * sx[1] + c[8] * sx[2]) / W, Y = (c[1] * sx[0] + c[5] * sx[1] + c[9] * sx[2]) / W, vis = W > 0 && LOOKS[this.track!.def.theme].night < 0.9 ? clamp01(1.6 - Math.max(Math.abs(X), Math.abs(Y))) * (1 - this.rain) : 0; gl.uniform4f(u.uSunAt, X * 0.5 + 0.5, Y * 0.5 + 0.5, 0, vis);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
}
