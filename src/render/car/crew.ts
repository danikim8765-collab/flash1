/**
 * Pit crew: 14 low-poly people per stop, one draw call for everybody including wheel guns, jacks and the release light.
 * Each person is a row of bone matrices in a float texture; poses are solved every frame with two-bone IK in car space.
 */
import * as THREE from 'three';
import { clamp01, smoothstep } from '../../core/math';
import type { CarState, Compound, QualityTier } from '../../core/types';
import { TEAMS } from '../../data/teams';
import type { Track } from '../../track/track';
import { MeshBuilder, type V3 } from './mesh';
import { toGeometry } from './material';

const PEOPLE = 14, BONES = 15, TW = BONES * 3, STOPS = 3, NOMINAL = 2.3;
const B = { torso: 0, head: 1, uaL: 2, faL: 3, uaR: 4, faR: 5, thL: 6, shL: 7, thR: 8, shR: 9, ftL: 10, ftR: 11, gun: 12, jack: 13, stand: 14 };
const UA = .29, FA = .27, TH = .43, SH = .42;
const WX = [.81, -.81, .78, -.78], WZ = [1.95, 1.95, -1.55, -1.55], HUB = .356;

function personGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder(), k = (kind: number, rough = .8, metal = 0) => { b.surf = { rough, metal, kind }; };
  const rings = (bone: number, r: [number, number, number, number, number][], n: number, kind: (i: number) => number, rough = .8) => { // [y, rx, rz, dz, dx]
    b.part = bone;
    for (let i = 0; i < r.length - 1; i++) { k(kind(i), rough); b.grid(2, n + 1, (q, j) => { const s = r[i + q], a = (j / n) * Math.PI * 2; return [s[4] + Math.cos(a) * s[1], s[0], s[3] + Math.sin(a) * s[2]]; }, { group: 'b' + bone, crease: 75, from: [(r[i][4] + r[i + 1][4]) / 2, (r[i][0] + r[i + 1][0]) / 2, (r[i][3] + r[i + 1][3]) / 2] }); }
  };
  // torso with a coloured yoke, belt line and hip block
  rings(B.torso, [[-.13, .03, .03, 0, 0], [-.11, .135, .10, 0, 0], [.02, .150, .110, 0, 0], [.06, .148, .108, 0, 0], [.24, .168, .118, .01, 0], [.36, .195, .118, .005, 0], [.45, .165, .095, -.005, 0], [.50, .075, .075, 0, 0], [.55, .06, .06, .01, 0]], 10, (i) => (i === 2 ? 3 : i >= 5 ? 1 : 0));
  // helmet: shell, visor band, chin
  b.part = B.head; k(2, .3); b.ellipsoid([0, .135, .01], [.122, .142, .148], 7, 11, {});
  k(4, .1); b.ellipsoid([0, .135, .015], [.125, .140, .151], 2, 7, { range: [-.22, .42, -1.15, 1.15] });
  for (const [u, f] of [[B.uaL, B.faL], [B.uaR, B.faR]]) {
    rings(u, [[-.055, .02, .02, 0, 0], [-.03, .055, .055, 0, 0], [.05, .062, .060, 0, 0], [.20, .050, .050, 0, 0], [UA + .02, .043, .043, 0, 0]], 7, (i) => (i < 2 ? 1 : 0));
    rings(f, [[-.02, .043, .043, 0, 0], [.06, .046, .046, 0, 0], [.19, .034, .034, 0, 0], [.20, .044, .044, 0, 0], [.235, .046, .040, 0, 0], [.31, .042, .032, 0, 0], [.345, .015, .015, 0, 0]], 7, (i) => (i > 1 ? 3 : 0));
  }
  for (const [t, s, ft] of [[B.thL, B.shL, B.ftL], [B.thR, B.shR, B.ftR]]) {
    rings(t, [[-.06, .03, .03, 0, 0], [-.03, .085, .088, 0, 0], [.10, .088, .092, 0, 0], [.32, .064, .066, 0, 0], [TH + .02, .056, .058, 0, 0]], 8, () => 0);
    rings(s, [[-.05, .02, .02, .01, 0], [-.03, .060, .066, .012, 0], [.05, .062, .070, .012, 0], [.07, .056, .058, 0, 0], [.16, .056, .060, -.008, 0], [SH, .042, .044, 0, 0]], 8, (i) => (i < 2 ? 3 : i === 3 ? 0 : 0));
    b.part = ft; k(3, .7); b.ellipsoid([0, -.015, .055], [.050, .060, .135], 4, 8, { e: .7 });
  }
  // wheel gun: axis +Y points at the nut
  b.part = B.gun; k(7, .35, .8); b.tube([[0, -.06, 0], [0, -.04, 0], [0, .15, 0], [0, .17, 0]], 8, (t) => (t < .1 || t > .9 ? .030 : .048), (t) => (t < .1 || t > .9 ? .030 : .048), [1, 0, 0], { cap: true });
  k(3, .5); b.tube([[0, .16, 0], [0, .27, 0]], 8, .034, .034, [1, 0, 0], { cap: true }); b.box([0, .0, -.085], [.020, 0, 0], [0, .026, 0], [0, 0, .060]); k(1, .6); b.box([0, .06, .052], [.018, 0, 0], [0, .06, 0], [0, 0, .008]);
  // lever jack: rails from the lifting pad to the handle
  b.part = B.jack; k(7, .4, .7); for (const s of [-1, 1]) b.tube([[s * .07, 0, 0], [s * .11, .35, 0], [s * .16, .93, 0]], 6, .015, .015, [1, 0, 0]);
  b.tube([[-.19, .93, 0], [.19, .93, 0]], 6, .017, .017, [0, 1, 0], { cap: true }); b.tube([[-.10, .30, 0], [.10, .30, 0]], 6, .012, .012, [0, 1, 0]); k(1, .5); b.box([0, .0, .03], [.12, 0, 0], [0, .05, 0], [0, 0, .035]);
  k(3, .7); for (const s of [-1, 1]) b.tube([[s * .13, .20, -.03], [s * .165, .20, -.03]], 10, .075, .075, [0, 1, 0], { cap: true });
  // release light on a stand, facing the driver
  b.part = B.stand; k(3, .5); b.tube([[0, 0, 0], [0, 1.45, 0]], 6, .022, .022, [1, 0, 0]); b.box([0, .02, 0], [.20, 0, 0], [0, .02, 0], [0, 0, .20]); b.box([0, 1.50, 0], [.105, 0, 0], [0, .20, 0], [0, 0, .045]);
  const lens = (y: number, kind: number) => { k(kind, .3); b.fan(Array.from({ length: 12 }, (_, i): V3 => [Math.cos((i / 12) * 6.2832) * .072, y + Math.sin((i / 12) * 6.2832) * .072, -.047]), { dir: [0, 0, -1] }); }; lens(1.595, 5); lens(1.41, 6);
  return toGeometry(b.build());
}

interface Stop { car: number; on: boolean; lit: number; /** seconds since release, <0 while busy */ gone: number; m: THREE.Matrix4; yaw: number; x: number; z: number; p: number; k: number; /** livery colours: suit, trim, helmet A, helmet B */ rgb: Float32Array }
/** wheel batch of the fleet; used for the tyres in people's hands */
interface WheelSink { push(m: Float32Array, mo: number, a: Float32Array, b: Float32Array, c: Float32Array, o: number): void }

const mM = new THREE.Matrix4(), mW = new THREE.Matrix4(), mE = new THREE.Euler(0, 0, 0, 'YXZ'), mQ = new THREE.Quaternion(), mP = new THREE.Vector3(), mS = new THREE.Vector3(), sph = new THREE.Sphere(new THREE.Vector3(), 4.2);
const ease = (a: number, b: number, v: number) => smoothstep(a, b, v);

export class PitCrew {
  readonly mesh: THREE.InstancedMesh;
  private stops: Stop[] = []; private data = new Float32Array(TW * 4 * PEOPLE * STOPS); private tex: THREE.DataTexture; private geo: THREE.BufferGeometry; private mat: THREE.MeshStandardMaterial; private depth: THREE.MeshDepthMaterial;
  private c1: THREE.InstancedBufferAttribute; private c2: THREE.InstancedBufferAttribute; private c3: THREE.InstancedBufferAttribute; private track: Track | null = null; private t = 0; private tris: number;
  /** tyres carried by hand: matrix + channels, 4 per stop */
  private hm = new Float32Array(16 * 4 * STOPS); private ha = new Float32Array(16 * STOPS); private hb = new Float32Array(16 * STOPS); private hc = new Float32Array(16 * STOPS); private cars: CarState[] = [];
  private people: number; private col = new THREE.Color();
  /** which side the garage is on when there is no pit lane */
  side = -1;
  constructor(private parent: THREE.Group, tier: QualityTier) {
    this.people = PEOPLE; this.geo = personGeometry(); this.tris = this.geo.index!.count / 3;
    this.tex = new THREE.DataTexture(this.data, TW, PEOPLE * STOPS, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true;
    const at = (n: string) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(PEOPLE * STOPS * 4), 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(n, a); return a; };
    this.c1 = at('iA'); this.c2 = at('iB'); this.c3 = at('iC');
    const uB = { value: this.tex }, head = 'attribute vec4 aMat; attribute vec4 aPart; attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; uniform highp sampler2D uBones;\nvarying vec4 vC;\nmat4 crewBone(){ int b = int(aPart.x * 255.0 + 0.5) * 3, r = int(iA.w + 0.5); vec4 x = texelFetch(uBones, ivec2(b, r), 0), y = texelFetch(uBones, ivec2(b + 1, r), 0), z = texelFetch(uBones, ivec2(b + 2, r), 0); return transpose(mat4(x, y, z, vec4(0.0, 0.0, 0.0, 1.0))); }';
    this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff });
    this.mat.onBeforeCompile = (s) => {
      s.uniforms.uBones = uB;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head + '\nvarying vec2 vRM;').replace('#include <beginnormal_vertex>', 'mat4 cb = crewBone(); vec3 objectNormal = mat3(cb) * normal;')
        .replace('#include <begin_vertex>', `vec3 transformed = (cb * vec4(position, 1.0)).xyz; float kd = floor(aMat.z * 255.0 + 0.5); vRM = aMat.xy; vC = vec4(0.0);
if (kd == 0.0) vC.rgb = iA.rgb; else if (kd == 1.0) vC.rgb = iB.rgb; else if (kd == 2.0) vC.rgb = iC.rgb; else if (kd == 3.0) vC.rgb = vec3(0.016); else if (kd == 4.0) vC.rgb = vec3(0.01, 0.011, 0.014); else if (kd == 5.0) vC = vec4(0.5, 0.01, 0.01, iB.w < 0.5 ? 6.0 : 0.05); else if (kd == 6.0) vC = vec4(0.01, 0.45, 0.08, iB.w > 0.5 ? 6.0 : 0.05); else vC.rgb = vec3(0.42, 0.43, 0.45);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vC; varying vec2 vRM;').replace('#include <map_fragment>', 'diffuseColor.rgb = vC.rgb;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vRM.x, 0.05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vC.rgb * vC.a;');
    };
    this.mat.customProgramCacheKey = () => 'flash-crew';
    this.depth = new THREE.MeshDepthMaterial(); this.depth.onBeforeCompile = (s) => { s.uniforms.uBones = uB; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + head).replace('#include <begin_vertex>', 'vec3 transformed = (crewBone() * vec4(position, 1.0)).xyz;'); }; this.depth.customProgramCacheKey = () => 'flash-crew-d';
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, PEOPLE * STOPS); this.mesh.name = 'pit-crew'; this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.customDepthMaterial = this.depth; this.mesh.castShadow = tier !== 'low'; this.mesh.receiveShadow = tier !== 'low'; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.visible = false; parent.add(this.mesh);
    for (let i = 0; i < STOPS; i++) this.stops.push({ car: -1, on: false, lit: 0, gone: -1, m: new THREE.Matrix4(), yaw: 0, x: 0, z: 0, p: 0, k: 0, rgb: new Float32Array(12) });
  }
  /** lets the crew stand ready before their car stops */
  attachTrack(t: Track) { this.track = t; }

  private carOf(id: number): CarState | null { for (const c of this.cars) if (c.id === id) return c; return null; }
  private stopOf(c: CarState): Stop | null { for (const s of this.stops) if (s.on && s.car === c.id && s.gone < 0) return s; return null; }
  /** 0..1 choreography clock: opening moves run from the start, closing moves are pinned to the end */
  private clock(c: CarState): number { if (c.pit.phase !== 'box') return c.pit.phase === 'release' ? 1 : 0; const T = Math.max(c.pit.total, .1), a = Math.min(.66, c.pit.t / NOMINAL), z = 1 - (T - c.pit.t) / NOMINAL; return clamp01(Math.max(a, z)); }
  /** jack height in metres */
  lift(c: CarState): number { if (c.pit.phase !== 'box') return 0; const p = this.clock(c); return .085 * (ease(.02, .11, p) - ease(.80, .88, p)); }
  /** true once the new set is on its way in: the fleet shows pit.next from here on */
  swapped(c: CarState): boolean { return c.pit.phase === 'box' && this.clock(c) > .37; }
  /** offset of the mounted wheel from its hub: x outwards, y up, z along the car */
  wheelOffset(c: CarState, w: number, out: THREE.Vector3): boolean {
    if (c.pit.phase !== 'box' || !this.stopOf(c)) return false;
    const p = this.clock(c), l = w * .012; const f = w < 2 ? 1 : -1;
    if (p < .37) { const a = ease(.17 + l, .25 + l, p), b = ease(.22 + l, .36, p); if (a <= 0) return false; out.set(a * .30 + b * .30, b * .06, b * .62 * f); }
    else { const a = ease(.38, .50 + l, p), b = ease(.48, .60 + l, p); if (b >= 1) return false; out.set((1 - a) * .30 + (1 - b) * .30, (1 - a) * .06, (1 - a) * -.62 * f); }
    return true;
  }

  update(dt: number, cars: CarState[]) {
    this.t += dt; this.cars = cars; let any = false;
    for (const c of cars) {
      const ph = c.pit.phase; if (ph !== 'box' && !(ph === 'lane' && this.track)) continue;
      if (this.stopOf(c)) continue;
      // a free slot, else the one that has been empty-handed longest
      let s: Stop | null = null; for (const q of this.stops) if (!q.on) { s = q; break; } if (!s) for (const q of this.stops) if (q.gone >= 0 && (!s || q.gone > s.gone)) s = q; if (!s) continue;
      s.on = true; s.car = c.id; s.gone = -1; s.lit = 0; s.k = 0;
      { const t = c.team, dark = t.id === 'noctis' || t.id === 'graphen'; this.col.set(t.primary).toArray(s.rgb, 0); this.col.set(t.secondary).toArray(s.rgb, 3); this.col.set(t.accent).toArray(s.rgb, 6); this.col.set(dark ? t.accent : t.secondary).toArray(s.rgb, 9); }
      if (ph === 'box') this.place(s, c.x, c.y, c.z, c.yaw, c.roadPitch, c.roadRoll);
      else { const T = this.track!, bs = T.pit.boxS[Math.max(0, TEAMS.findIndex((t) => t.id === c.team.id))], a = T.at(bs, T.pit.side * T.pit.boxD); this.place(s, a.x, a.y, a.z, Math.atan2(a.tx, a.tz), Math.atan(a.slope), Math.atan(Math.sin(a.bank))); }
    }
    for (let i = 0; i < STOPS; i++) {
      const s = this.stops[i]; if (!s.on) continue; const c = this.carOf(s.car); if (!c) { s.on = false; continue; }
      const ph = c.pit.phase; if (s.gone < 0 && (ph === 'none' || ph === 'exit' || c.retired)) s.gone = 0;
      if (s.gone >= 0) { s.gone += dt; if (s.gone > 6) { s.on = false; continue; } }
      if ((ph === 'box' || ph === 'release') && s.k === 0) { s.k = 1; this.place(s, c.x, c.y, c.z, c.yaw, c.roadPitch, c.roadRoll); }
      s.p = s.gone >= 0 ? 1 : this.clock(c); s.lit = s.p > .955 ? 1 : 0; any = true; this.solve(i, s, c, i * PEOPLE);
    }
    if (any) this.tex.needsUpdate = true; this.mesh.visible = any; if (!any) this.mesh.count = 0;
  }
  private place(s: Stop, x: number, y: number, z: number, yaw: number, rp: number, rr: number) { mE.set(-rp, yaw, -rr); s.m.compose(mP.set(x, y, z), mQ.setFromEuler(mE), mS.set(1, 1, 1)); s.x = x; s.z = z; s.yaw = yaw; }

  // ───────── posing
  private bone(row: number, b: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, fx: number, fy: number, fz: number) {
    let yx = bx - ax, yy = by - ay, yz = bz - az; const l = Math.hypot(yx, yy, yz) || 1; yx /= l; yy /= l; yz /= l;
    let k = fx * yx + fy * yy + fz * yz, zx = fx - yx * k, zy = fy - yy * k, zz = fz - yz * k, m = Math.hypot(zx, zy, zz); if (m < 1e-3) { zx = 1 - yx * yx; zy = -yx * yy; zz = -yx * yz; m = Math.hypot(zx, zy, zz) || 1; } zx /= m; zy /= m; zz /= m; k = 0;
    const o = (row * TW + b * 3) * 4, d = this.data; d[o] = yy * zz - yz * zy; d[o + 1] = yx; d[o + 2] = zx; d[o + 3] = ax; d[o + 4] = yz * zx - yx * zz; d[o + 5] = yy; d[o + 6] = zy; d[o + 7] = ay; d[o + 8] = yx * zy - yy * zx; d[o + 9] = yz; d[o + 10] = zz; d[o + 11] = az;
  }
  private hide(row: number, b: number) { const o = (row * TW + b * 3) * 4; this.data.fill(0, o, o + 12); }
  /** two-bone chain from a to t; (px,py,pz) = direction the joint bends to */
  private limb(row: number, b1: number, b2: number, ax: number, ay: number, az: number, tx: number, ty: number, tz: number, l1: number, l2: number, px: number, py: number, pz: number) {
    let dx = tx - ax, dy = ty - ay, dz = tz - az; const r = Math.hypot(dx, dy, dz) || 1e-3, d = Math.min(r, l1 + l2 - .004); dx /= r; dy /= r; dz /= r;
    const k = px * dx + py * dy + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; const pl = Math.hypot(px, py, pz) || 1, co = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), si = Math.sqrt(Math.max(0, 1 - co * co));
    const jx = ax + dx * l1 * co + (px / pl) * l1 * si, jy = ay + dy * l1 * co + (py / pl) * l1 * si, jz = az + dz * l1 * co + (pz / pl) * l1 * si, ex = ax + dx * d, ey = ay + dy * d, ez = az + dz * d;
    this.bone(row, b1, ax, ay, az, jx, jy, jz, px, py, pz); this.bone(row, b2, jx, jy, jz, ex, ey, ez, px, py, pz);
  }
  /** feet are local (left, forward, height of the heel); hands are in car space */
  private person(row: number, bx: number, bz: number, yaw: number, h: number, lean: number, fl: number, ff: number, fh: number, gl: number, gf: number, gh: number, lx: number, ly: number, lz: number, rx: number, ry: number, rz: number, look: number) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sl = Math.sin(lean), cl = Math.cos(lean), hy = h, nx = bx + sy * sl * .5, ny = hy + cl * .5, nz = bz + cy * sl * .5;
    this.bone(row, B.torso, bx, hy, bz, nx, ny, nz, sy, 0, cy); const hl = lean * .35 + look; this.bone(row, B.head, nx, ny, nz, nx + sy * Math.sin(hl), ny + Math.cos(hl), nz + cy * Math.sin(hl), sy, 0, cy);
    const ox = cy, oz = -sy, sx = nx - sy * sl * .07, syy = ny - cl * .07, sz = nz - cy * sl * .07;
    this.limb(row, B.uaL, B.faL, sx + ox * .19, syy, sz + oz * .19, lx, ly, lz, UA, FA, ox * .7 - sy * .35, -.75, oz * .7 - cy * .35); this.limb(row, B.uaR, B.faR, sx - ox * .19, syy, sz - oz * .19, rx, ry, rz, UA, FA, -ox * .7 - sy * .35, -.75, -oz * .7 - cy * .35);
    const leg = (s: number, l: number, f: number, y: number, t: number, q: number, ft: number) => { const ax = bx + ox * l + sy * f, az = bz + oz * l + cy * f, ay = y + .075; this.limb(row, t, q, bx + ox * .092 * s, hy - .05, bz + oz * .092 * s, ax, ay, az, TH, SH, sy + ox * s * .25, .15, cy + oz * s * .25); const tip = y > .02 ? .9 : 0; this.bone(row, ft, ax, ay, az, ax + sy * tip, ay + 1 - tip * .4, az + cy * tip, sy, -tip, cy); };
    leg(1, fl, ff, fh, B.thL, B.shL, B.ftL); leg(-1, gl, gf, gh, B.thR, B.shR, B.ftR); this.hide(row, B.gun); this.hide(row, B.jack); this.hide(row, B.stand);
  }

  private solve(slot: number, s: Stop, c: CarState, row: number) {
    const p = s.p, lift = s.gone < 0 ? this.lift(c) : 0, g = Math.max(0, s.gone), up = ease(.86, .95, p) * (1 - ease(1.2, 2.2, g)), rest = ease(1.0, 2.4, g), T = this.t;
    let r = row; const swap = p > .37;
    for (let w = 0; w < 4; w++) {
      const sg = w % 2 ? -1 : 1, f = w < 2 ? 1 : -1, wx = WX[w], wz = WZ[w], hubY = HUB + lift, face = -sg * Math.PI / 2, n = Math.sin(T * 2.1 + w * 1.7) * .006;
      // ── gunner: kneels square to the wheel, leans in to loosen, in again to tighten
      const inn = Math.max(ease(.05, .10, p) * (1 - ease(.17, .22, p)), ease(.58, .64, p) * (1 - ease(.80, .85, p))), rattle = inn > .9 ? Math.sin(T * 95 + w) * .003 : 0, nut = wx + sg * (.16 + (1 - inn) * .30), gy = hubY + (1 - inn) * .08 + n + rattle, gx = nut + sg * .27, bx = wx + sg * (1.02 - .10 * inn + rest * .5);
      this.person(r, bx, wz - .12 * f, face, .50 + .28 * rest + .05 * up, .42 - .1 * inn - .25 * up - .3 * rest, .15, .30, 0, -.12, -.34 + .3 * rest, .06 * (1 - rest), gx + sg * .10, gy - .02 + up * .9, wz + (up * -.25) * sg, gx + sg * .02, gy - .10 - rest * .1, wz + .02 * sg, .12);
      if (up < .5) this.bone(r, B.gun, gx, gy, wz, gx - sg, gy, wz, 0, 1, 0); else this.bone(r, B.gun, gx, gy - .06, wz, gx - sg, gy - .5, wz, 0, 1, 0); r++;
      // ── carriers: one pulls the worn wheel away, the other feeds the new one in
      for (let q = 0; q < 2; q++) {
        const off = q === 0, dz = (off ? .62 : -.62) * f; let ox = .60, oy = .06, oz = dz;
        if (off && p < .37) { const a = ease(.17 + w * .012, .25 + w * .012, p), b = ease(.22 + w * .012, .36, p); ox = a * .30 + b * .30; oy = b * .06; oz = b * dz; } else if (!off && swap) { const a = ease(.38, .50 + w * .012, p), b = ease(.48, .60 + w * .012, p); ox = (1 - a) * .30 + (1 - b) * .30; oy = (1 - a) * .06; oz = (1 - a) * dz; }
        const holds = off ? p > .17 : p < .60, cx = wx + sg * ox, cy = HUB + lift * (1 - Math.min(1, ox * 1.6)) + oy, cz = wz + oz, back = off ? 0 : ease(.62, .72, p);
        // stand outboard of the wheel, a step towards their own side
        const px = cx + sg * (.50 + back * .32 + (off && p < .17 ? .10 : 0)), pz = cz + dz * (off && p < .17 ? .62 : .16) + dz * back * .55, yaw = Math.atan2(cx - px, cz - pz), hs = .30, free = holds ? 0 : 1, lean = .62 - .35 * free - .1 * rest, hh = .66 + .16 * free + .06 * rest;
        const hy = cy + .06 + free * .25, hx = cx + sg * (.02 + free * .18);
        const lz = -Math.sin(yaw), lxx = Math.cos(yaw);
        this.person(r, px, pz, yaw, hh + n, lean, .20, .12, 0, -.20, -.14, 0, hx + lxx * hs, hy, cz + lz * hs, hx - lxx * hs, hy, cz - lz * hs, .1); r++;
      }
      // the wheel in somebody's hands (worn set after the swap, fresh set before)
      const h = slot * 4 + w, dz = (swap ? .62 : -.62) * f, yv = swap ? HUB + .06 : HUB + .06; mE.set(0, w % 2 ? Math.PI : 0, (w % 2 ? -1 : 1) * .06); mM.compose(mP.set(wx + sg * .60, yv, wz + dz), mQ.setFromEuler(mE), mS.set((w < 2 ? .30 : .38) / .30, 1, 1)); mW.multiplyMatrices(s.m, mM); mW.toArray(this.hm, h * 16);
      this.ha[h * 4] = .4 + w; this.ha[h * 4 + 1] = 0; this.ha[h * 4 + 2] = 0; this.ha[h * 4 + 3] = swap ? .9 : .02;
    }
    // ── jacks
    const side = this.track ? this.track.pit.side : this.side; // towards the garage
    for (let q = 0; q < 2; q++) {
      const fr = q === 0, sg = fr ? 1 : -1, z0 = fr ? 2.92 : -2.32, down = 1 - ease(.02, .11, p) + ease(.80, .88, p), hy = .72 + down * .30, len = .93, hz = z0 + sg * Math.sqrt(Math.max(.05, len * len - (hy - .10) * (hy - .10))), away = side * (fr ? ease(.88, .97, p) : s.gone < 0 ? 1 - ease(0, .06, p) : 0), n = Math.sin(T * 1.8 + q) * .006;
      const jx = away * 1.55, jz = hz + sg * Math.abs(away) * .15, bz = jz + sg * (.30 + (1 - down) * .05), ry = fr ? Math.PI : 0;
      this.person(r, jx, bz, ry + away * .5, .84 + n - .05 * (1 - down), .22 + .16 * (1 - down), .15, .16, 0, -.15, -.18, 0, jx + (fr ? -.16 : .16), hy, jz, jx - (fr ? -.16 : .16), hy, jz, -.1);
      this.bone(r, B.jack, jx, .10, z0 + sg * Math.abs(away) * .15, jx, hy, jz, 0, .5, sg);
      if (fr) this.bone(r, B.stand, -side * 1.72, 0, 3.55, -side * 1.72, 1, 3.55, .32, 0, 1); r++;
    }
  }

  /** choose visible stops and fill instance data; adds hand-held tyres to the fleet's wheel batch */
  prepare(cam: THREE.Vector3, fr: THREE.Frustum, wheels: WheelSink, rgb: Record<Compound, [number, number, number]>) {
    if (!this.mesh.visible) return; let n = 0;
    for (let i = 0; i < STOPS; i++) {
      const s = this.stops[i]; if (!s.on) continue; const dx = s.x - cam.x, dz = s.z - cam.z; if (dx * dx + dz * dz > 95 * 95) continue; sph.center.setFromMatrixPosition(s.m); sph.center.y += .8; if (!fr.intersectsSphere(sph)) continue;
      const c = this.carOf(s.car); if (!c) continue; const g = s.rgb;
      for (let k = 0; k < this.people; k++, n++) {
        this.mesh.setMatrixAt(n, s.m); const h = k % 3 === 0 ? 6 : 9; this.c1.setXYZW(n, g[0], g[1], g[2], i * PEOPLE + k); this.c2.setXYZW(n, g[3], g[4], g[5], s.lit); this.c3.setXYZW(n, g[h], g[h + 1], g[h + 2], 0);
      }
      const busy = s.gone < 0, late = busy ? s.p > .37 : true, cc = rgb[late ? (busy ? c.compound : (c.pit.history[c.pit.history.length - 2]?.compound ?? c.compound)) : c.pit.next], cm = late ? (busy ? c.compound : (c.pit.history[c.pit.history.length - 2]?.compound ?? c.compound)) : c.pit.next;
      for (let w = 0; w < 4; w++) { const o = (i * 4 + w) * 4; this.hb[o] = cc[0]; this.hb[o + 1] = cc[1]; this.hb[o + 2] = cc[2]; this.hb[o + 3] = cm === 'W' ? 1 : cm === 'I' ? .5 : 0; this.hc[o] = .3; this.hc[o + 1] = .3; this.hc[o + 2] = .32; wheels.push(this.hm, (i * 4 + w) * 16, this.ha, this.hb, this.hc, o); }
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.c1.needsUpdate = this.c2.needsUpdate = this.c3.needsUpdate = true;
  }
  /** everybody back to work at once: the next stop starts from the beginning */
  reset() { for (const s of this.stops) { s.on = false; s.gone = -1; } }
  /** where every shoe of the first stop stands */
  shoes(f: (x: number, z: number) => void) { if (this.stops[0].on) for (let r = 0; r < this.people; r++) for (const b of [B.ftL, B.ftR]) { const o = (r * TW + b * 3) * 4; f(this.data[o + 3], this.data[o + 11]); } }
  get stats() { return { tris: this.mesh.visible ? this.mesh.count * this.tris : 0, calls: this.mesh.visible && this.mesh.count ? 1 : 0 }; }
  dispose() { this.parent.remove(this.mesh); this.mesh.dispose(); this.geo.dispose(); this.mat.dispose(); this.depth.dispose(); this.tex.dispose(); }
}
