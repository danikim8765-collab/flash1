import { brakesOf } from '../data/parts';
import { dress, rim } from '../data/look';
import type { Look as CarLook } from '../game/career';
/** The loading film's renderer: a few hundred lines of WebGL2 of its own, so nothing here waits for the engine that is being loaded. What happens is written in plot.ts, who does it in cast.ts, where in garage.ts and build.ts. */
import { TAU, clamp, clamp01, lerp, mod, smoothstep, wrapAngle } from '../core/math';
import { COMPOUNDS, TEAMS, teamById } from '../data/teams';
import { bakedAO } from '../render/car/ao';
import { buildBody } from '../render/car/body';
import { FINISH, paintTeam } from '../render/car/livery';
import type { MeshData } from '../render/car/mesh';
import { TW, personMesh } from '../render/car/person';
import { WHEEL_HW, buildWheel } from '../render/car/wheel';
import { LOOKS, cloneLook, mixLook, type Look } from '../render/engine/looks';
import { PALETTES } from '../render/engine/palette';
import { PIT_LOOK } from '../render/scenery/pitLook';
import { circuitById, type ThemeId } from '../track/circuits';
import { Track } from '../track/track';
import type { Shot } from '../render/shot';
import { STRIDE, buildSet, type FilmSet } from './build';
import { Cast } from './cast';
import { ROW, buildHall, paintPrints, trimOf, wallOf, type HallSet } from './garage';
import { CATCH, HALL, Plot, Route, blankSpot, drive, engine, gapOf, hallOf, lamps, pushes, spinning, stand, type Cues, type Hall, type Spot, type View } from './plot';
import * as S from './shaders';
import { tyrePicture, type TyrePicture } from './tyre';

type M4 = Float32Array;
type U = WebGLUniformLocation | null;
type V = [number, number, number];
interface Prog { p: WebGLProgram; u: Record<string, U> }
interface Mesh { vao: WebGLVertexArrayObject; n: number; type: number; flat: number; buf: WebGLBuffer[] }
interface Target { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number; rb: WebGLRenderbuffer | null; ms: { fb: WebGLFramebuffer; rb: WebGLRenderbuffer[] } | null }

/** behind the parked car, where the menu's camera ends when a race is chosen (game/showroom.ts, STAGES.launch) */
const BEHIND: Shot = { az: Math.PI, el: 0.12, r: 9.2, fov: 40, tx: 0, ty: 0.75, tz: 0.6, x: 0, y: 0.34 };
const THEMES: ThemeId[] = ['river', 'coast', 'city', 'forest', 'desert'];
const SKIN: V[] = [[0.56, 0.33, 0.22], [0.42, 0.22, 0.13], [0.20, 0.10, 0.06], [0.62, 0.40, 0.28]];
const mul = (a: M4, b: M4, o: M4) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const hex = (h: string): V => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)) as V;
const mixShot = (a: Shot, b: Shot, k: number): Shot => { const o = {} as Shot; for (const q of ['az', 'el', 'r', 'fov', 'tx', 'ty', 'tz', 'x', 'y'] as const) o[q] = q === 'az' ? a.az + wrapAngle(b.az - a.az) * k : lerp(a[q], b[q], k); return o; };

/** who drives: our car, and in a duel the other one, which has the second bay. `kit`: fitted parts (data/parts.ts, kitCode), `tyre`: letter of the compound */
export interface FilmCar { look?: CarLook; team: string; seat: number; kit?: number; tyre?: string }
interface Coat { key: string; tex: WebGLTexture; finish: number[]; accent: V; seat: number; kit: number; tyre: V; tread: number }
/** a car on its way: metres, speed, turn of the wheels in front and behind, by how much those behind are too fast, smoke they still owe */
interface Run { m: number; v: number; spin: number; rear: number; slip: number; owe: number; at: Spot }
const run = (): Run => ({ m: 0, v: 0, spin: 0, rear: 0, slip: 0, owe: 0, at: blankSpot() });
/** a cloud of tyre smoke, or of spray */
interface Cloud { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; grow: number; thick: number; white: number; seed: number; /** height of the road under it */ road: number }

/** what the page has to know: speed, share of the bar, the camera as seen from the car (only while it stands behind it: then the race can take the picture over), and what the sound goes by */
export interface FilmTick extends Cues { x: number; shot: Shot | null; view: View }
export interface FilmStart { rain: number; /** the picture on the screen now, as seen from the car: the film's camera starts there */ shot: Shot | null; quick?: boolean; /** seconds loading took here last time */ hint?: number; /** seconds since loading began */ lead?: number }

export class FilmStage {
  private sky!: Prog; private world!: Prog; private hallP!: Prog; private car!: Prog; private man!: Prog; private glow!: Prog; private rainP!: Prog; private blur!: Prog; private comp!: Prog;
  private track: Track | null = null; private setId = ''; private mesh: Mesh | null = null; private glowVao: WebGLVertexArrayObject | null = null; private glowBuf: WebGLBuffer[] = []; private glowN = 0;
  private hall!: Hall; private hs: HallSet | null = null; private hallId = ''; private hallMesh: Mesh | null = null; private g2w = new Float32Array(16); private w2g = new Float32Array(16); private sunG = [0, 1, 0]; private print: WebGLTexture | null = null; private printId = '';
  private body!: Mesh; private wheel!: Mesh; private people: Mesh[] = []; private crew: { from: number; n: number }[] = []; private who: WebGLBuffer[] = []; private bones: WebGLTexture | null = null; private tyre!: WebGLTexture; private shape!: WebGLTexture;
  private coats: Coat[] = []; private cars: FilmCar[] = []; private cast: Cast | null = null; private men = new Float32Array(S.MEN * 3); private feet = new Float32Array(S.FEET * 4);
  private main: Target | null = null; private refl: Target | null = null; private bl: Target[] = []; private tri: WebGLVertexArrayObject; private puffVao!: WebGLVertexArrayObject; private puffBuf!: WebGLBuffer; private puffs: Float32Array; private puffN = 0; private clouds: Cloud[] = []; private born = 0; private lag = 0; private skid: WebGLTexture | null = null; private drops: WebGLVertexArrayObject; private w = 0; private h = 0;
  private look: Look = cloneLook(LOOKS.river.clear); private sun = [0, 1, 0]; private rain = 0; private wet = 0.32; private float: boolean;
  /** without the mirror under the floor: for machines that cannot draw everything twice */
  lite = false;
  /** Further cut overdraw and post-processing while the race is busy. */
  economy = false;
  // the story
  plot: Plot | null = null; private routes: Route[] = []; private runs = [run(), run()]; private go2 = -99; private from: Shot | null = null; private t = 0; private x = 0; private shot: Shot | null = null;
  private vp = new Float32Array(16); private vm = new Float32Array(16); private pj = new Float32Array(16); private mv = new Float32Array(16); private cam: V = [0, 0, 0]; private right = [1, 0, 0]; private upv = [0, 1, 0]; private fwd = [0, 0, 1]; private lens = { fov: 40, x: 0, y: 0 }; private eye = blankSpot();

  constructor(private gl: WebGL2RenderingContext, readonly tier: 'low' | 'medium' | 'high', private rubber: TyrePicture | null = null) {
    this.float = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    const jobs: [string, string][] = [[S.SKY_V, S.SKY_F], [S.WORLD_V, S.WORLD_F], [S.HALL_V, S.HALL_F], [S.CAR_V, S.CAR_F], [S.MAN_V, S.MAN_F], [S.GLOW_V, S.GLOW_F], [S.RAIN_V, S.RAIN_F], [S.FS_V, S.BLUR_F], [S.FS_V, S.COMP_F]];
    // all compiles are handed over first and asked about afterwards: drivers work on them side by side
    const ps = jobs.map(([v, f]) => { const p = gl.createProgram(), a = gl.createShader(gl.VERTEX_SHADER)!, b = gl.createShader(gl.FRAGMENT_SHADER)!; gl.shaderSource(a, v); gl.shaderSource(b, f); gl.compileShader(a); gl.compileShader(b); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); return { p, a, b }; });
    this.pending = ps;
    this.tri = gl.createVertexArray(); gl.bindVertexArray(this.tri); this.vbo(new Float32Array([-1, -1, 3, -1, -1, 3])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.drops = gl.createVertexArray(); gl.bindVertexArray(this.drops); this.vbo(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.puffs = new Float32Array((9 + (tier === 'low' ? 24 : 40)) * 8); [this.puffVao, this.puffBuf] = this.sprites(this.puffs, true);
  }
  private pending: { p: WebGLProgram; a: WebGLShader; b: WebGLShader }[] | null;
  /** true as soon as the driver is through with the shaders; asking does not hold anything up where the driver can tell */
  compiled(): boolean {
    const gl = this.gl, q = this.pending; if (!q) return true; const ext = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
    if (ext && !q.every((j) => gl.getProgramParameter(j.p, ext.COMPLETION_STATUS_KHR))) return false;
    const out = q.map(({ p, a, b }) => { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('film shader: ' + (gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p))); const u: Record<string, U> = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number; for (let i = 0; i < n; i++) { const k = gl.getActiveUniform(p, i)!.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, k); } return { p, u }; });
    [this.sky, this.world, this.hallP, this.car, this.man, this.glow, this.rainP, this.blur, this.comp] = out; this.pending = null; return true;
  }
  // ───────────────────────── things on the graphics card
  private vbo(d: ArrayBufferView, target: number = this.gl.ARRAY_BUFFER, use: number = this.gl.STATIC_DRAW) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, d, use); return b; }
  private carMesh(m: MeshData): Mesh {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); const buf: WebGLBuffer[] = [];
    const at = (i: number, d: ArrayBufferView, n: number, type: number, norm: boolean) => { buf.push(this.vbo(d)); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, 0, 0); };
    at(0, m.position, 3, gl.FLOAT, false); at(1, m.normal, 4, gl.SHORT, true); at(2, m.uv, 4, gl.UNSIGNED_SHORT, true); at(3, m.mat, 4, gl.UNSIGNED_BYTE, true); at(4, m.part, 4, gl.UNSIGNED_BYTE, true);
    buf.push(this.vbo(m.index, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null); return { vao, n: m.index.length, type: m.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, flat: 0, buf };
  }
  private data(w: number, h: number, d: Float32Array | null): WebGLTexture { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, d); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; }
  private sheet(c: TexImageSource, srgb = true): WebGLTexture {
    const gl = this.gl, q = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, q); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, this.tier === 'low' ? 2 : 8); return q;
  }
  private sprites(d: Float32Array, live = false): [WebGLVertexArrayObject, WebGLBuffer] { const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); this.vbo(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); const b = this.vbo(d, gl.ARRAY_BUFFER, live ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); for (const k of [1, 2]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, (k - 1) * 16); gl.vertexAttribDivisor(k, 1); } gl.bindVertexArray(null); return [vao, b]; }

  /** geometry of car and people: once */
  loadCar() {
    if (this.body) return; const gl = this.gl, b = bakedAO('body0', buildBody(0)), m = b.morph ?? new Float32Array(0), h = Math.max(1, Math.ceil(m.length / 4 / S.SHAPE_W)), d = new Float32Array(S.SHAPE_W * h * 4); d.set(m); this.shape = this.data(S.SHAPE_W, h, d); this.body = this.carMesh(b); this.wheel = this.carMesh(bakedAO('wheel0', buildWheel(0)));
    for (const bare of [false, true]) { const q = this.carMesh(personMesh(bare, this.tier !== 'low')); gl.bindVertexArray(q.vao); const w = this.vbo(new Float32Array(S.MEN * 13), gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); for (const [i, n, o] of [[5, 4, 0], [6, 3, 16], [7, 3, 28], [8, 3, 40]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, o); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null); this.people.push(q); this.who.push(w); }
  }
  /** the game's own painter, on a sheet of its own */
  paint(cars: FilmCar[]) {
    const gl = this.gl, size = this.tier === 'low' ? 768 : 1024, old = this.coats; this.cars = cars.slice(0, 2);
    if (!this.tyre) { const im = this.rubber ?? tyrePicture(this.tier); this.tyre = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tyre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, im.width, im.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, im.data); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    this.coats = this.cars.map(({ team, seat, look, kit, tyre }) => {
      const key = team + JSON.stringify(look), same = old.find((c) => c.key === key) ?? null, t = dress(teamById(team), look), f = FINISH[t.finish], k = (tyre ?? 'M') as keyof typeof COMPOUNDS, coat = { key, finish: [f[0], f[1], f[2], 0], accent: hex(rim(t, look)), seat, kit: kit ?? 0, tyre: hex((COMPOUNDS[k] ?? COMPOUNDS.M).color), tread: k === 'W' ? 1 : k === 'I' ? 0.5 : 0 };
      if (same) return { ...coat, tex: same.tex };
      const c = new OffscreenCanvas(size, size), x = c.getContext('2d', { alpha: false, willReadFrequently: true })!; paintTeam(x as unknown as CanvasRenderingContext2D, size, t, [t.drivers[0], t.drivers[1]]); return { ...coat, tex: this.sheet(c) };
    });
    for (const c of old) if (!this.coats.some((n) => n.tex === c.tex)) gl.deleteTexture(c.tex);
  }
  /** the circuit, a kilometre and a half of it */
  place(id: string) {
    if (this.setId === id) return; const gl = this.gl; this.track = new Track(circuitById(id)); const q: FilmSet = buildSet(this.track, this.tier === 'low');
    if (this.mesh) { gl.deleteVertexArray(this.mesh.vao); this.mesh.buf.forEach((b) => gl.deleteBuffer(b)); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = this.vbo(q.verts), at = (i: number, n: number, type: number, norm: boolean, o: number) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, norm, STRIDE, o); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 2, gl.FLOAT, false, 12); at(2, 1, gl.FLOAT, false, 20); at(3, 4, gl.BYTE, true, 24); at(4, 4, gl.UNSIGNED_BYTE, true, 28); at(5, 4, gl.UNSIGNED_BYTE, false, 32);
    const ib = this.vbo(q.index, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); this.mesh = { vao, n: q.index.length, type: gl.UNSIGNED_INT, flat: q.flat, buf: [vb, ib] };
    // every glow twice: the halo and, for lamps on masts, the light standing under it
    if (this.glowVao) { gl.deleteVertexArray(this.glowVao); this.glowBuf.forEach((b) => gl.deleteBuffer(b)); } this.glowN = q.glows.length / 8; const two = new Float32Array(this.glowN * 16); for (let i = 0; i < this.glowN; i++) for (let k = 0; k < 2; k++) two.set(q.glows.subarray(i * 8, i * 8 + 8), (i * 2 + k) * 8); const [gv, gb] = this.sprites(two); this.glowVao = gv; this.glowBuf = [gb];
    this.setId = id; this.hallId = this.printId = ''; const def = this.track.def, look = LOOKS[def.theme], e = ((look.lightElevation ?? def.sun.elevation) * Math.PI) / 180, a = ((look.lightAzimuth ?? def.sun.azimuth) * Math.PI) / 180; this.sun = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  }
  /** the garage of our team in it, the people, what is printed there */
  furnish() {
    const gl = this.gl, t = this.track!, own = this.cars[0], i = Math.max(0, TEAMS.findIndex((q) => q.id === own.team)), id = this.setId + i, duel = this.cars.length > 1;
    if (this.hallId !== id) {
      this.hallId = id; const h = (this.hall = hallOf(t, i)), s = (this.hs = buildHall(t, h, i, this.tier === 'low')); if (this.hallMesh) { gl.deleteVertexArray(this.hallMesh.vao); this.hallMesh.buf.forEach((b) => gl.deleteBuffer(b)); }
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = this.vbo(s.rows), at = (k: number, n: number, type: number, norm: boolean, o: number) => { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, type, norm, ROW, o); }; at(0, 3, gl.FLOAT, false, 0); at(1, 4, gl.BYTE, true, 12); at(2, 4, gl.UNSIGNED_BYTE, true, 16); at(3, 4, gl.UNSIGNED_BYTE, true, 20); at(4, 2, gl.UNSIGNED_SHORT, true, 24); gl.bindVertexArray(null); this.hallMesh = { vao, n: s.n, type: 0, flat: 6, buf: [vb] }; this.feet.fill(0); this.feet.set(s.feet.slice(0, S.FEET * 4));
      // the hall lies in the lane: tilted along it, level out of the door
      const g = h.side, m = this.g2w, l = Math.hypot(1, h.slope), X = [(g * h.lx) / l, (g * h.slope) / l, (g * h.lz) / l], Z = [h.ox, 0, h.oz], Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], w = this.w2g; [X, Y, Z].forEach((c, k) => { for (let r = 0; r < 3; r++) { m[k * 4 + r] = c[r]; w[r * 4 + k] = c[r]; } m[k * 4 + 3] = 0; w[k * 4 + 3] = 0; w[12 + k] = -(c[0] * h.x + c[1] * h.y + c[2] * h.z); }); m[12] = h.x; m[13] = h.y; m[14] = h.z; m[15] = w[15] = 1; const n = this.sun; this.sunG = [X, Y, Z].map((c) => c[0] * n[0] + c[1] * n[1] + c[2] * n[2]);
      this.routes = [new Route(t, h, 1), new Route(t, h, -1)]; if (this.skid) gl.deleteTexture(this.skid); this.skid = this.rubberMap();
    }
    const pid = id + JSON.stringify(this.cars.map((c) => [c.team, c.seat])); if (this.printId === pid) return; this.printId = pid;
    // our bay is the one the race runs away from; the other has our team mate's car, or that of whoever we race against
    const b = -this.hall.side as 1 | -1, k = this.tier === 'low' ? 1 : 2, c = new OffscreenCanvas(1024 * k, 1024 * k), mate = duel ? this.cars[1] : { team: own.team, seat: 1 - own.seat }, bays = [{ team: teamById(own.team), seat: own.seat }, { team: teamById(mate.team), seat: mate.seat }]; if (b > 0) bays.reverse();
    paintPrints(c.getContext('2d', { alpha: false, willReadFrequently: true })!, k, bays, teamById(own.team), t); if (this.print) gl.deleteTexture(this.print); this.print = this.sheet(c);
    this.cast = new Cast(b, this.tier === 'low', duel); if (this.bones) gl.deleteTexture(this.bones); this.bones = this.data(TW, this.cast.actors.length, null); this.crew = [];
    for (const bare of [false, true]) { const d: number[] = []; this.cast.actors.forEach((a, r) => { if (a.bare !== bare) return; const q = teamById(a.other ? mate.team : own.team), dark = q.id === 'noctis' || q.id === 'graphen', shirt = hex(bare ? (r % 2 ? '#e8eaed' : wallOf(q)) : wallOf(q)), yoke = hex(bare ? trimOf(q) : q.secondary), top = hex(bare ? wallOf(q) : r % 2 ? (dark ? q.accent : q.secondary) : trimOf(q)), sk = SKIN[Math.min(3, Math.floor(a.skin * 4))]; d.push(...shirt, r, ...yoke, ...top, ...sk); }); gl.bindBuffer(gl.ARRAY_BUFFER, this.who[+bare]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(d)); this.crew.push({ from: 0, n: d.length / 13 }); }
  }
  get ready() { return !!this.hs && this.coats.length > 0 && !!this.body && !this.pending; }

  // ───────────────────────── the story
  start(o: FilmStart) {
    const look = LOOKS[this.track!.def.theme]; mixLook(look.clear, look.rain, o.rain, this.look); this.rain = o.rain; this.wet = o.rain > 0.2 ? 1 : look.night ? 0.16 : 0.07; this.from = o.shot; this.t = 0; this.x = 0; this.go2 = -99;
    this.plot = new Plot({ hint: o.hint ?? 8, quick: !!o.quick, lead: o.lead ?? 0, out: this.routes[0].out }); this.runs.forEach((r, i) => { r.m = r.v = r.spin = r.rear = r.slip = r.owe = 0; this.routes[i].car(0, r.at); }); this.clouds = []; this.born = this.lag = 0; this.pose();
  }
  /** one picture with everything in it: whatever the driver wants to build on first use, it builds now */
  trial() { const o = this.tick(); this.start({ rain: 1, shot: null }); this.step(1 / 60, o); this.draw(); }
  tick(): FilmTick { return { kmh: 0, wet: 0, x: 0, shot: null, fire: -1, call: -1, door: -1, go: -1, view: 'launch' }; }
  /** The rear has settled after both swings of Route.slip. */
  get out() { return this.runs[0].m >= this.routes[0].lane + 15.5; }
  set progress(x: number) { this.plot?.feed(x); }

  /** `dt` moves the picture, `real` the clock: after a hiccup everybody goes on softly, but the plot knows how late it is */
  step(dt: number, o: FilmTick, real = dt): FilmTick {
    const p = this.plot!, r = this.runs[0], R = this.routes[0]; this.t += dt; p.step(real);
    this.drive(r, R, p.go, dt); if (this.coats.length > 1 && p.go > 0) { if (this.go2 < -90 && r.m > R.lane - 4) this.go2 = -2; if (this.go2 > -90) { this.go2 += dt; this.drive(this.runs[1], this.routes[1], this.go2, dt, 0.92); } }
    for (const c of this.clouds) { const k = Math.exp(-dt * 1.7); c.age += dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.vx *= k; c.vy *= k; c.vz *= k; }
    this.lag += (clamp(r.v * 0.32, 0, 2.6) * (1 - smoothstep(R.lane - 2, R.lane + 34, r.m)) - this.lag) * (1 - Math.exp(-dt * 5));
    this.x = Math.max(this.x, this.x + (p.part - this.x) * (1 - Math.exp(-real * (p.over >= 0 ? 14 : 5)))); if (p.over >= 0) this.x = Math.max(this.x, Math.min(1, this.x + real * 1.6));
    this.pose(); this.camera(); o.kmh = r.v * 3.6; o.wet = this.rain; o.x = this.x; o.shot = this.shot; o.fire = p.fire; o.call = p.call; o.door = p.door; o.go = p.go; o.view = p.view; return o;
  }
  private drive(r: Run, R: Route, go: number, dt: number, k = 1) {
    if (go < 0) return; const back = pushes(go) && drive(r, R, dt, k); r.slip = spinning(R, r.m, go); r.spin = (r.spin + (r.v / 0.36) * dt) % TAU; r.rear = (r.rear + ((r.v + r.slip) / 0.36) * dt) % TAU; if (back && r === this.runs[0]) this.plot!.again(); R.car(r.m, r.at);
    // what the rear tyres throw up: smoke where it is dry, spray on a wet lane
    const a = r.at, low = this.tier === 'low', wet = this.rain > 0.3 && a.gz > 0.5, max = this.economy ? 14 : low ? 24 : 40, s = Math.sin(a.yaw), c = Math.cos(a.yaw), h = (n: number) => { const q = Math.sin(this.born * 127.1 + n * 311.7) * 43758.5453; return q - Math.floor(q); };
    if (this.clouds.length > max) this.clouds.length = max;
    r.owe = Math.min(4, r.owe + r.slip * (this.economy ? 0.9 : low ? 1.4 : 2.3) * dt); while (r.owe >= 1) {
      r.owe--; const side = this.born % 2 ? 1 : -1, x = side * (0.72 + 0.2 * h(1)), z = -1.72 - 0.25 * h(2), jet = -r.slip * (0.05 + 0.13 * h(3)) + r.v * (a.gz < 0 ? 0.35 : 0.12), off = (h(4) - 0.5) * 1.5 + side * 0.3; const q: Cloud = { x: a.x + c * x + s * z, y: a.y + 0.16 + 0.1 * h(5), z: a.z - s * x + c * z, vx: s * jet + c * off, vy: (wet ? 0.9 : 0.45) + 0.6 * h(6), vz: c * jet - s * off, age: 0, life: (wet ? 0.7 : 1.0) + 0.9 * h(7), size: 0.22 + 0.10 * h(8), grow: (wet ? 0.8 : 1.0) + 0.5 * h(9), thick: (wet ? 0.30 : a.gz < 0 ? 0.32 : 0.36) * Math.min(1, 0.4 + r.slip / 12), white: wet ? 0.8 : 0.62, seed: h(10), road: a.y };
      if (this.clouds.length < max) this.clouds.push(q); else this.clouds[this.born % max] = q; this.born++;
    }
  }
  /** The black lines both cars draw, painted once: 28 metres square of the hall and the lane, how dark, and after how many metres (shaders.ts, skid). Every colour is a number: red and green for the first car, blue and alpha for the second */
  private rubberMap(): WebGLTexture {
    const gl = this.gl, N = 512, px = N / 28, d = new Uint8Array(N * N * 4), o = blankSpot(), way = -this.hall.side;
    this.routes.forEach((R, i) => {
      const put = (x: number, z: number, r: number, f: (e: number, k: number) => void) => { const u = (5 - way * x) * px, v = (z + 9) * px, n = Math.ceil(r * px); for (let b = Math.max(0, Math.floor(v) - n); b <= Math.min(N - 1, Math.floor(v) + n); b++) for (let a = Math.max(0, Math.floor(u) - n); a <= Math.min(N - 1, Math.floor(u) + n); a++) { const e = Math.hypot(a + 0.5 - u, b + 0.5 - v) / px; if (e <= r) f(e, (b * N + a) * 4 + i * 2); } };
      const at = (m: number, w: number) => { R.car(m, o); const s = Math.sin(o.turn) * this.hall.side, c = Math.cos(o.turn); return [o.gx - s * 1.55 + c * w * this.hall.side * 0.78, o.gz - c * 1.55 - s * w * this.hall.side * 0.78]; }, end = R.lane + 13;
      // the metres reach further than the black, so that no edge shows before its time
      for (let m = end; m >= 0; m -= 0.2) for (const w of [1, -1]) { const [x, z] = at(m, w); put(x, z, 0.62, (_, k) => { d[k + 1] = Math.max(1, Math.round((m / 40) * 255)); }); }
      for (let m = 0; m < end; m += 0.05) { const dark = Math.max(1 - m / 2.2, lerp(0.55, 0.92, smoothstep(R.bend + 0.5, R.bend + 4, m))) * (1 - smoothstep(R.lane + 1, end, m)) * (0.88 + 0.12 * Math.sin(m * 9) * Math.sin(m * 3.1)); for (const w of [1, -1]) { const [x, z] = at(m, w); put(x, z, 0.2, (e, k) => { d[k] = Math.max(d[k], Math.round(255 * dark * (1 - smoothstep(0.11, 0.2, e)))); }); } }
    });
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t;
  }
  private pose() {
    const p = this.plot!, c = this.cast!, e = engine(p.fire, p.go, this.runs[0].v * 3.6, p.call); c.update({ t: this.t, fire: p.fire, call: p.call, door: p.door, go: p.go, rpm: e.rpm, go2: this.go2 }); const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.bones); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TW, c.actors.length, gl.RGBA, gl.FLOAT, c.data); this.men.fill(0); c.shoes((r, x, z) => { this.men[r * 3] += x / 2; this.men[r * 3 + 1] += z / 2; });
    // the first breath: a few puffs out of the tail when it catches and when it is let go
    const f = p.fire - CATCH, a = this.runs[0].at, s = Math.sin(a.yaw), q = Math.cos(a.yaw), L = 1 / this.look.exposure; for (let i = 0; i < 8; i++) { const T = 1.7, u = (this.t * 0.9 + i * T / 8) % T, born = u, alive = f - u > 0 ? Math.max(Math.exp(-(f - u) * 1.1), 0.12) : 0, back = 2.45 + born * 0.9, k = Math.sin((born / T) * Math.PI) * 0.055 * alive * L * (this.rain > 0.3 ? 1.5 : 1); this.puffs.set([a.x - s * back + 0.05 * Math.sin(i * 3), a.y + 0.55 + born * 0.38, a.z - q * back + 0.05 * Math.cos(i * 5), 0.16 + born * 0.55, k, k * 1.02, k * 1.06, 4 + i * 0.05], i * 8); }
    // a flame out of the tail as the engine catches, then the clouds the tyres have made
    const bang = f > 0 && f < 0.22 ? Math.sin((f / 0.22) * Math.PI) ** 0.5 * L : 0; this.puffs.set([a.x - s * 2.5, a.y + 0.56, a.z - q * 2.5, 0.18 + f * 1.3, 2.6 * bang, 0.85 * bang, 0.16 * bang, 5], 64); this.puffN = 9;
    for (const c of this.clouds) { if (c.age >= c.life) continue; this.puffs.set([c.x, c.y + c.age * 0.12, c.z, c.size + c.grow * Math.sqrt(c.age), c.thick * smoothstep(0, 0.07, c.age) * (1 - c.age / c.life) ** 1.4, c.white, c.seed, 6 + clamp(c.y + c.age * 0.12 - c.road, 0, 9)], this.puffN++ * 8); }
  }

  // ───────────────────────── cameras
  private toWorld(p: readonly number[], o: V): V { const m = this.g2w; for (let i = 0; i < 3; i++) o[i] = m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]; return o; }
  private camera() {
    const p = this.plot!, c = this.cam, w = this.w || 16, h = this.h || 9, tall = clamp01((1.5 - w / h) / 0.5), f = this.fwd; let to: V = [0, 0, 0];
    if (p.view === 'launch' || p.view === 'trail') {
      // behind the car on the way it has come: through the door, round the corner, down the lane. Said as seen from the car, the way the race's cameras speak
      const R = this.routes[0], r = this.runs[0], a = r.at, far = smoothstep(R.lane - 6, R.lane + 30, r.m), away = lerp(8.6, 9.4, far) + this.lag, up = lerp(1.78, 1.95, far), e = R.at(r.m - away, this.eye), sy = Math.sin(a.yaw), cy = Math.cos(a.yaw), side = Math.sin(this.t * 0.42) * 0.42 * (p.go < 0 ? 1 : Math.exp(-p.go * 1.3));
      const ex = e.x + Math.cos(e.yaw) * side, ez = e.z - Math.sin(e.yaw) * side, ey = Math.max(e.y, a.y - 0.2) + up, tz = lerp(0.9, 2.4, far), ty = 0.82, tx = a.x + sy * tz, tzz = a.z + cy * tz, dx = ex - tx, dy = ey - (a.y + ty), dz = ez - tzz, r3 = Math.hypot(dx, dy, dz);
      const goal: Shot = { az: wrapAngle(Math.atan2(dx, dz) - a.yaw), el: Math.asin(clamp(dy / r3, -1, 1)), r: r3, fov: lerp(43, 52, far), tx: 0, ty, tz, x: 0, y: lerp(0.10, -0.06, far) }; if (goal.az < 0) goal.az += TAU;
      const s = p.view === 'launch' ? mixShot(this.from ?? BEHIND, goal, smoothstep(0, 2.2, p.t)) : goal; this.shot = s;
      const az = a.yaw + s.az, q = Math.cos(s.el) * s.r; to = [a.x + s.tx * cy + s.tz * sy, a.y + s.ty, a.z - s.tx * sy + s.tz * cy]; c[0] = to[0] + Math.sin(az) * q; c[1] = to[1] + Math.sin(s.el) * s.r + 0.003 * Math.sin(this.t * 23) * Math.min(1, r.v / 10) + (0.007 * Math.sin(this.t * 61) + 0.005 * Math.sin(this.t * 97)) * r.slip / 15; c[2] = to[2] + Math.cos(az) * q; this.lens.fov = s.fov; this.lens.x = s.x; this.lens.y = s.y;
    } else if (p.view === 'front') {
      const R = this.routes[0], r = this.runs[0], e = R.at(r.m + 8.2 - 0.35 * p.seen, this.eye); c[0] = e.x + Math.cos(e.yaw) * 1.5; c[1] = e.y + 0.95; c[2] = e.z - Math.sin(e.yaw) * 1.5; to = [r.at.x, r.at.y + 0.75, r.at.z]; this.shot = null; this.lens.fov = 42 * (1 + tall * 0.22); this.lens.x = this.lens.y = 0;
    } else { const a = this.runs[0].at, s = stand(p.view, p.seen, -this.hall.side, this.hall.d - this.track!.pit.laneD, a.gx, a.gz, p.shut, p.go); this.toWorld(s.p, c); this.toWorld(s.q, to); this.shot = null; this.lens.fov = s.fov * (1 + tall * 0.22); this.lens.x = 0; this.lens.y = 0; }
    f[0] = to[0] - c[0]; f[1] = to[1] - c[1]; f[2] = to[2] - c[2]; const l = Math.hypot(f[0], f[1], f[2]); f[0] /= l; f[1] /= l; f[2] /= l;
  }
  private frame(w: number, h: number) {
    const f = this.fwd, c = this.cam, s = this.lens, r = this.right, rl = Math.hypot(f[0], f[2]); r[0] = -f[2] / rl; r[1] = 0; r[2] = f[0] / rl; const u = this.upv; u[0] = r[1] * f[2] - r[2] * f[1]; u[1] = r[2] * f[0] - r[0] * f[2]; u[2] = r[0] * f[1] - r[1] * f[0];
    const v = this.vm; for (let i = 0; i < 3; i++) { v[i * 4] = r[i]; v[i * 4 + 1] = u[i]; v[i * 4 + 2] = -f[i]; v[i * 4 + 3] = 0; } v[12] = -(r[0] * c[0] + r[1] * c[1] + r[2] * c[2]); v[13] = -(u[0] * c[0] + u[1] * c[1] + u[2] * c[2]); v[14] = f[0] * c[0] + f[1] * c[1] + f[2] * c[2]; v[15] = 1;
    const t = 1 / Math.tan((s.fov * Math.PI) / 360), n = 0.15, F = 2600, P = this.pj; P.fill(0); P[0] = t / (w / h); P[5] = t; P[8] = -s.x; P[9] = -s.y; P[10] = (F + n) / (n - F); P[11] = -1; P[14] = (2 * F * n) / (n - F); mul(P, v, this.vp);
  }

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
  size(w: number, h: number, anew = false) {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (!anew && w === this.w && h === this.h) return; this.w = w; this.h = h; this.drop(this.main); this.drop(this.refl); this.bl.forEach((t) => this.drop(t));
    const gl = this.gl, ms = this.tier === 'low' || this.lite ? 0 : Math.min(4, this.float ? (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array)[0] ?? 0 : 4);
    this.main = this.target(w, h, true, ms); this.refl = this.lite ? null : this.target(Math.round(w * 0.42), Math.round(h * 0.42), true, 0); this.bl = [this.target(w >> 2, h >> 2, false, 0), this.target(w >> 2, h >> 2, false, 0)];
    if (!this.economy) this.bl.push(this.target(w >> 4, h >> 4, false, 0), this.target(w >> 4, h >> 4, false, 0));
  }

  // ───────────────────────── the picture
  private use(p: Prog, w: number, h: number) {
    const gl = this.gl, u = p.u, l = this.look, th = this.track!.def.theme, s = this.hs!, own = teamById(this.cars[0].team), other = teamById((this.cars[1] ?? this.cars[0]).team), b = this.hall.side > 0 ? [own, other] : [other, own]; gl.useProgram(p.p); gl.uniform2f(u.uRes, w, h); gl.uniform3fv(u.uCam, this.cam); gl.uniform1f(u.uTime, this.t); gl.uniform1f(u.uNight, LOOKS[th].night); gl.uniform1f(u.uRain, this.rain);
    gl.uniform3fv(u.uZenith, l.zenith); gl.uniform3fv(u.uHaze, l.haze); gl.uniform3fv(u.uHazeSun, l.hazeSun); gl.uniform3fv(u.uSun, l.sun); gl.uniform3fv(u.uSunDir, this.sun); gl.uniform3fv(u.uGround, l.ground); gl.uniform1f(u.uExp, l.exposure);
    gl.uniformMatrix4fv(u.uW2G, false, this.w2g); gl.uniformMatrix4fv(u.uG2W, false, this.g2w); gl.uniform3fv(u.uSunG, this.sunG); const bx = this.track!.pit.boxS; gl.uniform4f(u.uRow, s.x0, s.x1, s.top, mod(bx[1] - bx[0], this.track!.length)); gl.uniform3fv(u.uTeamA, hex(wallOf(b[0]))); gl.uniform3fv(u.uTeamB, hex(wallOf(b[1]))); gl.uniform3fv(u.uTrimA, hex(trimOf(b[0]))); gl.uniform3fv(u.uTrimB, hex(trimOf(b[1])));
    const now = this.plot!, [l0, l1, l2] = lamps(now.fire), ours = gapOf(now.door), theirs = gapOf(this.go2 > -90 ? this.go2 + 1.5 : -1), left = this.hall.side > 0; gl.uniform4f(u.uBank, l0, l1, l2, lerp(0.75, 1, l1)); gl.uniform2f(u.uGap, left ? ours : theirs, left ? theirs : ours);
    return u;
  }
  private tex(i: number, t: WebGLTexture | null, loc: U) { if (!loc) return; const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, i); }
  private lampsOf(th: ThemeId): [number, number, V] { return th === 'city' ? [32, 1.25, [1.0, 0.70, 0.40]] : th === 'desert' ? [64, 0.8, [1.0, 0.86, 0.62]] : [32, 0, [1, 1, 1]]; }
  /** what every floor needs that mirrors and lies under cars */
  private under(u: Record<string, U>, mirror: boolean, gloss: number) { const gl = this.gl, two = this.sister, a = this.runs[0].at, b = this.runs[1].at, d = (q: Spot): number[] => { const g = this.hall.side; return [q.gx, q.gz, Math.sin(q.turn) * g, Math.cos(q.turn)]; }; const f = this.plot!.fire, bang = f - CATCH, flash = f > 0 ? 0.35 + 0.65 * +((this.t * 3) % 1 > 0.4) + (bang > 0 && bang < 0.22 ? 2.5 * Math.sin((bang / 0.22) * Math.PI) : 0) : 0; this.tex(2, this.skid, u.uSkid); gl.uniform4f(u.uRun, this.runs[0].m, this.runs[1].m, this.hall.side > 0 ? -1 : 1, 1 - 0.75 * this.rain); gl.uniform4fv(u.uCar, [...d(a), ...d(b)]); gl.uniform1f(u.uTwo, two ? 1 : 0); gl.uniform1f(u.uRear, flash / Math.max(0.6, this.look.exposure) * 0.5); const m = !mirror && !!this.refl; gl.uniform1i(u.uTaps, m ? (this.tier === 'low' ? 4 : 6) : 0); gl.uniform1f(u.uGloss, mirror ? 0 : gloss); this.tex(1, m ? this.refl!.tex : this.coats[0].tex, u.uRefl); }
  /** is there a car in the other bay? */
  private get sister() { return this.coats.length > 1 || this.tier !== 'low'; }

  private scene(w: number, h: number, vp: M4, mirror: boolean, plane: number[]) {
    const gl = this.gl, T = this.track!, th = T.def.theme, hw = T.half(0), [gap, power, lampCol] = this.lampsOf(th), pal = PALETTES[th], pit = T.pit, L = T.length, r0 = this.runs[0], p = this.plot!, rel = (s: number) => T.rel(s), night = LOOKS[th].night; gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clearStencil(0); gl.disable(gl.BLEND); gl.depthMask(true); gl.stencilMask(255); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    const sunny = !mirror && this.rain < 0.9 && this.sun[1] > 0.05 && this.tier !== 'low' && !this.lite && this.sunG[1] > 0.05, near = r0.m < 90;
    // what stands in front goes first, so that the big surfaces behind are only worked out where they are seen
    const cars = (shadow: boolean) => {
      const n = this.sister ? 2 : 1, u = this.use(this.car, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uPlane, plane); gl.uniform1f(u.uHw, hw); gl.uniform3fv(u.uLampCol, lampCol); gl.uniform2f(u.uLamps, gap, power); this.tex(2, this.tyre, u.uTyre); this.tex(3, this.shape, u.uShape); gl.uniform1f(u.uShadow, +shadow);
      for (let q = 0; q < n; q++) {
        const car = this.runs[q], at = car.at, coat = this.coats[q] ?? { ...this.coats[0], seat: 1 - this.coats[0].seat, kit: 0 }, nl = Math.hypot(1, at.slope), N = [(-at.slope * at.tx) / nl, 1 / nl, (-at.slope * at.tz) / nl], e = q === 0 ? engine(p.fire, p.go, car.v * 3.6, p.call) : this.coats.length > 1 ? engine(p.fire - 1.4, this.go2 > 0 ? this.go2 : -1, car.v * 3.6, this.go2 > -0.6 ? this.go2 + 0.6 : -1) : { rpm: 0, on: 0, crank: 0 };
        if (q === 1 && !near && car.m === 0) continue; if (shadow && ((q && car.m === 0) || at.gz < -9)) continue;
        gl.uniform4fv(u.uFinish, coat.finish); gl.uniform1f(u.uSeat, coat.seat); gl.uniform3fv(u.uAccent, coat.accent); gl.uniform3fv(u.uBand, coat.tyre); gl.uniform1f(u.uTread, coat.tread); gl.uniform1i(u.uKit, coat.kit); gl.uniform1f(u.uBrake, brakesOf(coat.kit)); gl.uniform4f(u.uRoadS, at.x, at.y, at.z, this.hall.side * (this.hall.d - at.gz)); gl.uniform3f(u.uAlong, at.tx, 0, at.tz); this.tex(0, coat.tex, u.uLivery); gl.uniform4f(u.uGroundP, N[0], N[1], N[2], -(N[0] * at.x + N[1] * at.y + N[2] * at.z)); gl.uniform1f(u.uTurn, at.steer * 2.1); gl.uniform2f(u.uRev, e.rpm, this.rain); gl.uniform1f(u.uOn, e.on * (0.12 + 0.88 * +((this.t * 3 + q * 0.4) % 1 > 0.4)));
        const buzz = e.crank * 0.0022 + e.on * (0.0011 + 0.0016 * e.rpm);
        gl.uniform1f(u.uWheel, 0); gl.uniform4f(u.uSpin, car.spin, 0, at.s, 0); gl.uniformMatrix4fv(u.uM, false, this.place3(at, N, 0, 0, 0, 0, 1, 0, buzz)); gl.bindVertexArray(this.body.vao); gl.drawElements(gl.TRIANGLES, this.body.n, this.body.type, 0);
        gl.uniform1f(u.uWheel, 1); gl.bindVertexArray(this.wheel.vao);
        for (let k = 0; k < 4; k++) { const fr = k < 2, sg = k % 2 ? -1 : 1; gl.uniform4f(u.uSpin, (fr ? car.spin : car.rear) * sg, clamp01((car.v + (fr ? 0 : car.slip * 1.5)) / 30), at.s, 0); gl.uniformMatrix4fv(u.uM, false, this.place3(at, N, (sg * (fr ? 1.62 : 1.56)) / 2, 0.356, fr ? 1.95 : -1.55, (fr ? at.steer : 0) + (sg < 0 ? Math.PI : 0), (fr ? 0.3 : 0.38) / (WHEEL_HW * 2), sg * (fr ? 0.045 : 0.018), 0)); gl.drawElements(gl.TRIANGLES, this.wheel.n, this.wheel.type, 0); }
      }
    };
    const people = (shadow: boolean) => { if (!near) return; const u = this.use(this.man, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uPlane, plane); this.tex(0, this.bones, u.uBones); gl.uniform1f(u.uShadow, +shadow); this.people.forEach((m, i) => { if (!this.crew[i].n) return; gl.bindVertexArray(m.vao); gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.type, 0, this.crew[i].n); }); };
    cars(false); people(false);
    // the hall and the building
    let u = this.use(this.hallP, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uPlane, plane); gl.uniform1f(u.uWarm, PIT_LOOK[th].glassGlow * (night > 0.3 ? 1 : 0.4)); gl.uniform1f(u.uPark, -(HALL.park + 2.95)); gl.uniform1f(u.uLift, smoothstep(-0.1, 0.55, p.fire) * 2.4); gl.uniform4fv(u.uFeet, this.feet); gl.uniform3fv(u.uMen, this.men); gl.uniform2i(u.uN, Math.min(S.FEET, this.hs!.feet.length / 4), Math.min(S.MEN, this.cast!.actors.length)); this.under(u, mirror, 1); this.tex(0, this.print, u.uPrint);
    gl.uniform1f(u.uShadow, 0); gl.bindVertexArray(this.hallMesh!.vao); const s = this.hs!, a0 = mirror ? 6 : 0; if (near) gl.drawArrays(gl.TRIANGLES, a0, s.n - a0); else gl.drawArrays(gl.TRIANGLES, s.inside, s.n - s.inside);
    // world
    u = this.use(this.world, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uPlane, plane); gl.uniform1f(u.uHw, hw); gl.uniform1f(u.uSpeed, r0.v); gl.uniform1f(u.uFar, this.look.fogDensity * 1.5 + 0.00035); gl.uniform3fv(u.uKerbB, pal.kerbB); gl.uniform3fv(u.uLampCol, lampCol); gl.uniform2f(u.uLamps, gap, power); this.under(u, mirror, this.wet);
    gl.uniform4f(u.uPit, pit.side, pit.wallD, pit.laneD, pit.boxD); gl.uniform4f(u.uPit2, pit.garageD, rel(pit.boxS[0]), mod(pit.boxS[1] - pit.boxS[0], L), 0); gl.uniform4f(u.uPit3, rel(pit.s1), rel(pit.s2), this.track!.survey ? 4 : 40, 0); gl.uniform3fv(u.uMen, this.men); gl.uniform3fv(u.uBoxCol, TEAMS.flatMap((q) => hex(q.ui)));
    gl.uniform1f(u.uShadow, 0); gl.bindVertexArray(this.mesh!.vao); const M = this.mesh!, from = mirror ? M.flat : 0; gl.drawElements(gl.TRIANGLES, M.n - from, M.type, from * 4);
    // shadows of everything on whatever lies flat
    if (sunny) { this.shade(true); gl.uniform1f(u.uShadow, 1); gl.drawElements(gl.TRIANGLES, M.n - M.flat, M.type, M.flat * 4); u = this.use(this.hallP, w, h); gl.uniform1f(u.uShadow, 1); gl.bindVertexArray(this.hallMesh!.vao); gl.drawArrays(gl.TRIANGLES, s.row, s.n - s.row); cars(true); people(true); this.shade(false); }
    // the sky, where nothing else is
    u = this.use(this.sky, w, h); const l = this.lens, tf = Math.tan((l.fov * Math.PI) / 360), as = this.w / this.h, r = this.right, y = this.upv, f = this.fwd;
    gl.uniform3f(u.uRx, r[0] * tf * as, r[1] * tf * as, r[2] * tf * as); gl.uniform3f(u.uRy, y[0] * tf, y[1] * tf, y[2] * tf); gl.uniform3f(u.uRz, f[0] + r[0] * tf * as * l.x + y[0] * tf * l.y, f[1] + r[1] * tf * as * l.x + y[1] * tf * l.y, f[2] + r[2] * tf * as * l.x + y[2] * tf * l.y); gl.uniform1i(u.uTheme, THEMES.indexOf(th === 'ardennes' ? 'forest' : th === 'airfield' ? 'river' : th)); gl.uniform1f(u.uMirror, mirror ? -1 : 1); gl.bindVertexArray(this.tri); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // light in the air, the breath of the engine, rain
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = this.use(this.glow, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uRight, r); gl.uniform3f(u.uUp, y[0], y[1], y[2]); gl.uniform1f(u.uMist, Math.min(1, this.look.mist)); if (this.glowN) { gl.bindVertexArray(this.glowVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.glowN * 2); }
    if (!mirror && p.fire > CATCH) { gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffs, 0, this.puffN * 8); gl.bindVertexArray(this.puffVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.puffN); }
    if (!mirror && this.rain > 0.05) { u = this.use(this.rainP, w, h); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uRight, r); gl.bindVertexArray(this.drops); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round((this.economy ? 300 : { low: 500, medium: 1100, high: 1700 }[this.tier]) * this.rain)); }
    gl.disable(gl.BLEND); gl.depthMask(true);
  }
  /** shadows are laid down once per pixel, however many faces throw them */
  private shade(on: boolean) { const gl = this.gl; if (on) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -6); } else { gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.POLYGON_OFFSET_FILL); } }
  /** car space to world on ground with the normal N: a part at x, y, z, turned, its own x scaled */
  private place3(p: Spot, N: number[], x: number, y: number, z: number, turn: number, sx: number, roll: number, buzz: number): M4 {
    const m = this.mv, h = [Math.sin(p.yaw), 0, Math.cos(p.yaw)], k = h[0] * N[0] + h[2] * N[2], f = [h[0] - N[0] * k, -N[1] * k, h[2] - N[2] * k], n = Math.hypot(f[0], f[1], f[2]); f[0] /= n; f[1] /= n; f[2] /= n; const lf = [N[1] * f[2] - N[2] * f[1], N[2] * f[0] - N[0] * f[2], N[0] * f[1] - N[1] * f[0]];
    const ct = Math.cos(turn), st = Math.sin(turn), cr = Math.cos(roll), sr = Math.sin(roll), bob = buzz * (Math.sin(this.t * 131) + 0.6 * Math.sin(this.t * 173));
    // columns in car space, then into the world
    const X = [ct * cr * sx, sr * sx, -st * cr * sx], Y = [-ct * sr, cr, st * sr], Z = [st, 0, ct], P = [x, y + bob, z];
    [X, Y, Z, P].forEach((c, i) => { for (let r = 0; r < 3; r++) m[i * 4 + r] = lf[r] * c[0] + N[r] * c[1] + f[r] * c[2]; m[i * 4 + 3] = 0; }); m[12] += p.x; m[13] += p.y; m[14] += p.z; m[15] = 1; return m;
  }
  private rv = new Float32Array(16); private rvp = new Float32Array(16);
  draw() {
    const gl = this.gl, M = this.main!, R = this.refl, [w, h] = [this.w, this.h], p = this.runs[0].at; this.frame(w, h);
    // the floor as a mirror: everything once more from below it
    if (R) {
      const n = [-p.slope * p.tx, 1, -p.slope * p.tz], l = Math.hypot(n[0], n[1], n[2]); n[0] /= l; n[1] /= l; n[2] /= l; const d = -(n[0] * p.x + n[1] * p.y + n[2] * p.z), m = this.rv;
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) m[c * 4 + r] = (c === r ? 1 : 0) - 2 * n[r] * n[c]; m[3] = m[7] = m[11] = 0; m[12] = -2 * d * n[0]; m[13] = -2 * d * n[1]; m[14] = -2 * d * n[2]; m[15] = 1;
      mul(this.vp, m, this.rvp); gl.bindFramebuffer(gl.FRAMEBUFFER, R.fb); this.scene(R.w, R.h, this.rvp, true, [n[0], n[1], n[2], d]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, M.ms ? M.ms.fb : M.fb); this.scene(w, h, this.vp, false, [0, 0, 0, 1]);
    if (M.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, M.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, M.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.tri);
    { const u = this.blur.u; gl.useProgram(this.blur.p); const pass = (src: Target, dst: Target, dx: number, dy: number, cut: number) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb); gl.viewport(0, 0, dst.w, dst.h); gl.uniform2f(u.uDir, dx, dy); gl.uniform1f(u.uCut, cut); this.tex(0, src.tex, u.uSrc); gl.drawArrays(gl.TRIANGLES, 0, 3); }; const [a, b, c, d] = this.bl, cut = 1.1 / this.look.exposure; pass(M, a, 1.1 / a.w, 0, cut); pass(a, b, 0, 1.1 / a.h, 0); if (c && d) { pass(b, c, 1.2 / c.w, 0, 0); pass(c, d, 0, 1.2 / c.h, 0); } }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); const u = this.use(this.comp, w, h), l = this.look; this.tex(0, M.tex, u.uSrc); this.tex(1, this.bl[1].tex, u.uBloomA); this.tex(2, (this.bl[3] ?? this.bl[1]).tex, u.uBloomB);
    gl.uniform1f(u.uBloom, l.bloom * 3.4); gl.uniform1f(u.uSat, l.saturation); gl.uniform1f(u.uContrast, l.contrast); gl.uniform1f(u.uVig, l.vignette); gl.uniform1f(u.uGrain, l.grain); gl.uniform1f(u.uSpeed, !this.economy && this.shot ? clamp01((this.runs[0].v - 8) / 60) : 0); gl.uniform3fv(u.uShadowTint, l.shadowTint); gl.uniform3fv(u.uLightTint, l.lightTint); gl.uniform3fv(u.uBloomTint, l.bloomTint); gl.uniform2f(u.uFocus, 0.5 + this.lens.x * 0.5, 0.44 + this.lens.y * 0.5);
    const c = this.vp, sx = this.sun, W = c[3] * sx[0] + c[7] * sx[1] + c[11] * sx[2], X = (c[0] * sx[0] + c[4] * sx[1] + c[8] * sx[2]) / W, Y = (c[1] * sx[0] + c[5] * sx[1] + c[9] * sx[2]) / W, out = smoothstep(-2, 3, this.w2g[2] * this.cam[0] + this.w2g[6] * this.cam[1] + this.w2g[10] * this.cam[2] + this.w2g[14]), vis = W > 0 && LOOKS[this.track!.def.theme].night < 0.9 ? clamp01(1.6 - Math.max(Math.abs(X), Math.abs(Y))) * (1 - this.rain) * out : 0; gl.uniform4f(u.uSunAt, X * 0.5 + 0.5, Y * 0.5 + 0.5, 0, vis);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
}
