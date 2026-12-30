/**
 * The look of the loading film. Two kinds of light meet in the door: inside, lines of lamps on the ceiling and the daylight that falls in; outside, the sky,
 * the sun and the lamps of the circuit as the race has them (render/engine/looks.ts). Both are sums over the shape of the hall (plot.ts, HALL), so a car
 * that rolls out of it leaves the lamps behind on its lacquer and gets the sky, without a single map of shadows or reflections being drawn.
 */
import { FILMIC_GLSL } from '../render/engine/filmic';
import { STEERING_GLSL } from '../render/car/arms';
import { JACKET_GLSL } from '../render/car/person';
import { SW } from '../render/car/layout';
import { PRINT } from './garage';
import { HALL } from './plot';

const f = (v: number) => { const s = v.toFixed(4); return s.includes('.') ? s : s + '.0'; }, v3 = (a: readonly number[]) => `vec3(${a.map(f).join(',')})`, v4 = (a: readonly number[]) => `vec4(${a.map((x) => x.toFixed(6)).join(',')})`;
/** size of the texture with the shapes of the fitted parts */
export const SHAPE_W = 512;
/** people, and boxes on the floor, that keep the light off it */
export const MEN = 14, FEET = 14;

const HEAD = /* glsl */ `#version 300 es
precision highp float; precision highp int;
uniform vec2 uRes; uniform vec3 uCam; uniform float uTime, uNight, uRain;
uniform vec3 uZenith, uHaze, uHazeSun, uSun, uSunDir, uGround; uniform float uExp;
uniform mat4 uW2G; uniform vec3 uSunG; uniform vec4 uRow; uniform vec3 uTeamA, uTeamB, uTrimA, uTrimB; // x from, x to, height of the building, metres from door to door
uniform vec4 uBank; uniform vec2 uGap; // the lamps on the ceiling, back, middle and front of the hall, and the lines along its walls · how high the shutters stand open, x < 0 and x > 0
const float X = ${f(HALL.half)}, DOOR = ${f(HALL.door)}, H = ${f(HALL.h)}, D = ${f(HALL.depth)}, SLAB = ${f(HALL.slab)}, EAVE = ${f(HALL.eave)};
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.03 + 7.1) * 0.27 + vn(p * 4.1 + 3.7) * 0.15 + vn(p * 8.3) * 0.08; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
/** the air in one direction, without sun disc and hills; also what everything shiny mirrors */
vec3 air(vec3 d){
  float h = max(d.y, 0.0), a = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
  vec3 low = mix(uHaze, uHazeSun, pow(a, 5.0) * 0.9); return mix(low, uZenith, 1.0 - exp(-h * 4.2));
}
/** white of the lamps on the ceiling: the same on the screen whatever the camera is set to outside */
vec3 lamp(){ return vec3(1.0, 1.015, 1.05) / uExp; }
float open(vec2 q, float s, float top){ float a = abs(q.x); return (1.0 - smoothstep(X - s, X + s, a)) * (1.0 - smoothstep(top - s, top + s, q.y)) * smoothstep(0.36 - s, 0.36 + s, a) * smoothstep(0.0, 0.12, top); }
float gap(float x){ return x < 0.0 ? uGap.x : uGap.y; }
/** how much of the day comes in on this side of the hall; the lamps at one place along it, and all of them together */
float ajar(float x){ float k = smoothstep(-3.0, 3.0, x); return mix(uGap.x, uGap.y, 0.15 + 0.7 * k) / DOOR; }
float bank(float z, float s){ return mix(mix(uBank.x, uBank.y, smoothstep(-10.1 - s, -10.1 + s, z)), uBank.z, smoothstep(-5.5 - s, -5.5 + s, z)); }
float lit(){ return (uBank.x + uBank.y + uBank.z) / 3.0; }
/** does the sun get here? Through the door, past the eave, over the building */
float sunAt(vec3 p){
  if (p.x < uRow.x || p.x > uRow.y) return 1.0; vec3 s = uSunG; float e = 1.0;
  if (p.z < 0.0) { if (s.z < 0.03) return 0.0; float t = -p.z / s.z; vec2 q = (p + s * t).xy; e = open(q, 0.03 + t * 0.012, gap(q.x)); }
  if (s.z > 0.0) { if (p.z < EAVE && p.y < SLAB) { float t = (EAVE - p.z) / max(s.z, 0.02), y = p.y + s.y * t; e *= 1.0 - smoothstep(SLAB - 0.03 - t * 0.012, SLAB + 0.03 + t * 0.012, y); } }
  else { float t = p.z / max(-s.z, 1e-3), y = p.y + s.y * t; e *= smoothstep(uRow.z - 0.05 - t * 0.012, uRow.z + 0.05 + t * 0.012, y); if (p.y < SLAB) { float q = max(p.z - EAVE, 0.0) / max(-s.z, 1e-3); y = p.y + s.y * q; if (y < SLAB) e = 0.0; } }
  return e;
}
/** how far inside a place is: 1 in the hall, 0 out on the lane */
float inside(vec3 p){ return (1.0 - smoothstep(-1.1, 0.9, p.z)) * (1.0 - smoothstep(X, X + 0.6, abs(p.x))); }
/** light on something in the hall */
vec3 hallLight(vec3 p, vec3 n){
  float e = 0.0; for (int i = 0; i < 4; i++) { vec3 l = vec3((i < 2 ? -1.0 : 1.0) * ${f(HALL.bay)} + (i % 2 == 0 ? -1.62 : 1.62), 4.07, clamp(p.z, -14.7, -1.0)) - p; float d = length(l); l /= d; e += max(dot(n, l) * 0.80 + 0.20, 0.0) * max(l.y, 0.05) / (d * 0.60 + 0.25); }
  float z = max(-p.z, 0.0); vec3 o = normalize(vec3(clamp(p.x, -5.0, 5.0) - p.x, 1.9 - p.y, z + 1.2)); vec3 day = ajar(p.x) * (uZenith * 0.7 + uHaze * 0.8 + uSun * max(uSunDir.y, 0.0) * 0.025 * (1.0 - uNight)) * (0.30 + 0.70 * max(dot(n, o), 0.0)) / (1.0 + z * z * 0.045);
  // with the lamps off there is only what the lines along the walls give, in the colour of the team, and the screens
  vec3 dim = vec3(0.0); float off = 1.0 - lit(); if (off > 0.0) { for (int i = 0; i < 2; i++) { vec2 l = vec2(i == 0 ? -X + 0.1 : X - 0.1, 3.35) - p.xy; float d = length(l); dim += mix(vec3(0.75), i == 0 ? uTrimA : uTrimB, 0.7) * max(dot(n.xy, l / d) * 0.65 + 0.35, 0.0) / (d * d * 0.35 + 0.8); } dim = dim * 0.20 + vec3(0.030, 0.038, 0.055) * (0.65 + 0.35 * n.y); }
  return lamp() * (e * 0.56 * bank(clamp(p.z, -14.7, -1.0), 1.5) + 0.18 * lit() + dim * off) + day * 0.62;
}
/** light that falls out of the doors onto the lane */
vec3 spill(vec3 p, vec3 n){ if (p.z < 0.0 || p.x < uRow.x || p.x > uRow.y) return vec3(0.0); float a = p.x - uRow.w * floor(p.x / uRow.w + 0.5), w = max(abs(a) - 6.3, 0.0); return lamp() * 0.34 * (abs(p.x) < uRow.w * 0.5 ? lit() * ajar(p.x) : 1.0) * exp(-w * w / (1.0 + p.z * p.z * 0.4)) / (1.0 + p.z * p.z * 0.10) * (0.35 + 0.65 * max(dot(n, normalize(vec3(-a * 0.1, 1.6 - p.y, -p.z - 0.6))), 0.0)); }
/** at night the lane is lit from the edge of the roof */
vec3 flood(vec3 p, vec3 n){ if (uNight < 0.05 || p.z < -0.1 || p.x < uRow.x || p.x > uRow.y) return vec3(0.0); return uNight * vec3(0.94, 0.97, 1.04) / uExp * 0.62 * (0.42 + 0.58 * max(dot(n, normalize(vec3(0.0, 1.0, p.z < 7.0 ? 0.9 : -0.5))), 0.0)) * exp(-max(p.z - 10.0, 0.0) * 0.12); }
/** light under the sky, beside the building */
vec3 openLight(vec3 p, vec3 n, float ao, float sun){
  vec3 up = uZenith * 1.15 + uHaze * 0.55, a = mix(uGround * 0.9 + uHaze * 0.22, up, n.y * 0.5 + 0.5); if (p.x > uRow.x && p.x < uRow.y) { float near = exp(-max(p.z, 0.0) * 0.16); a *= 1.0 - near * (0.22 + 0.33 * max(-n.z, 0.0)); if (p.z < EAVE && p.y < SLAB) a *= 0.72 + 0.28 * smoothstep(0.0, EAVE, p.z); }
  return a * ao + uSun * max(dot(n, uSunG), 0.0) * 0.318 * (1.0 - uNight * 0.65) * sun + spill(p, n) + flood(p, n);
}
/** what somebody in the hall sees when looking along r (rw in the world): lamps, walls, the floor, and the day in the door */
vec3 hallEnv(vec3 p, vec3 r, vec3 rw, float ro){
  vec3 g = max(abs(r), 1e-4) * mix(vec3(-1.0), vec3(1.0), step(0.0, r)); p.z = min(p.z, -0.02); float tx = ((r.x > 0.0 ? X : -X) - p.x) / g.x, ty = ((r.y > 0.0 ? H : 0.0) - p.y) / g.y, tz = ((r.z > 0.0 ? 0.0 : -D) - p.z) / g.z, t = max(min(tx, min(ty, tz)), 0.0), s = 0.03 + ro * t * 0.55; vec3 q = p + r * t, L = lamp();
  if (tz <= tx && tz <= ty && r.z > 0.0) { vec3 o = mix(uGround * 1.2 + uHaze * 0.12, air(vec3(rw.x, max(rw.y, 0.0), rw.z)), smoothstep(-0.06 - ro * 0.4, 0.10 + ro * 0.4, rw.y - 0.05)); return mix(L * (0.012 + 0.10 * uBank.z), o, open(q.xy, s, gap(q.x))); }
  if (ty <= tx && ty <= tz) {
    if (r.y < 0.0) return L * (0.003 + 0.10 * bank(q.z, 1.5)) + uHaze * 0.10 * ajar(q.x) / (1.0 + q.z * q.z * 0.1);
    float e = 0.0; for (int i = 0; i < 4; i++) { float a = abs(q.x - (i < 2 ? -1.0 : 1.0) * ${f(HALL.bay)} - (i % 2 == 0 ? -1.62 : 1.62)); e += (1.0 - smoothstep(0.11 - min(s, 0.1), 0.11 + s, a)) * 0.11 / (0.11 + s * 0.45); } e *= smoothstep(-14.75 - s, -14.75 + s, q.z) * (1.0 - smoothstep(-0.95 - s, -0.95 + s, q.z)); return L * (0.003 + 0.012 * lit() + e * 5.5 * bank(q.z, 0.05 + s));
  }
  float b = s * 0.6 + 0.02, m = smoothstep(1.18 - b, 1.18 + b, q.y) * (1.0 - smoothstep(3.34 - b, 3.34 + b, q.y)); vec3 w = mix(vec3(0.03), q.x < 0.0 ? uTeamA : uTeamB, m) * (0.35 + 0.16 * q.y) * (0.03 + 0.97 * bank(q.z, 1.5)); return L * (w + 1.3 * uBank.w * (1.0 - smoothstep(0.01, 0.03 + s, abs(q.y - 3.35))) * 0.05 / (0.05 + s));
}
`;

// ───────────────────────── the sky: a triangle behind everything
export const SKY_V = `#version 300 es
layout(location=0) in vec2 p; out vec2 vN; void main(){ vN = p; gl_Position = vec4(p, 0.999999, 1.0); }`;
export const SKY_F = HEAD + /* glsl */ `
in vec2 vN; out vec4 o; uniform vec3 uRx, uRy, uRz; uniform int uTheme; uniform float uMirror;
float hill(float a, float n, float s){ return vn(vec2(a * n, s)) * 0.6 + vn(vec2(a * n * 2.7, s + 9.0)) * 0.28 + vn(vec2(a * n * 7.0, s + 5.0)) * 0.12; }
void main(){
  vec3 d = normalize(uRx * vN.x + uRy * vN.y + uRz); d.y *= uMirror; float az = atan(d.x, d.z), y = d.y;
  vec3 c = air(d); float k = 1.0 - smoothstep(0.02, 0.2, y);
  vec2 q = d.xz / (max(y, 0.02) + 0.16); float cl = smoothstep(0.50, 0.80, fbm(q * vec2(1.1, 1.6) + uTime * 0.01) + uRain * 0.25), lit = pow(max(dot(d, uSunDir), 0.0), 3.0);
  c = mix(c, mix(uHaze * 1.5, uHazeSun * 1.25, lit), cl * (1.0 - k) * mix(0.62, 0.92, uRain) * smoothstep(0.0, 0.08, y));
  float sd = max(dot(d, uSunDir), 0.0); c += (1.0 - uRain) * uSun * (pow(sd, 1400.0) * 9.0 + pow(sd, 90.0) * 0.16 + pow(sd, 12.0) * 0.045) * (1.0 - 0.9 * step(0.5, uNight) * step(1.5, float(uTheme)) * step(float(uTheme), 2.5));
  // hills, headlands, or the skyline, in three layers of haze
  for (int i = 0; i < 3; i++) {
    float f = float(i), h; vec3 col; float win = 0.0;
    if (uTheme == 2) { float n = 26.0 + f * 17.0, id = floor(az * n), r = h21(vec2(id, f + 3.0)); h = (0.20 - f * 0.035) * r * r + 0.035; vec2 w = floor(vec2(az * n * 7.0, y * 260.0)); win = step(0.72, h21(w + f * 31.0)) * step(0.02, y); col = vec3(0.42, 0.45, 0.55); }
    else if (uTheme == 3) { h = (0.27 - f * 0.05) * pow(hill(az, 2.6 + f, f * 3.0 + 1.0), 1.7) + 0.012; col = mix(vec3(0.26, 0.36, 0.40), vec3(0.20, 0.33, 0.25), f * 0.5); if (i == 0) col = mix(col, vec3(0.93, 0.95, 0.98), smoothstep(0.55, 0.75, y / 0.16 + vn(vec2(az * 40.0, y * 90.0)) * 0.3)); }
    else if (uTheme == 4) { h = (0.10 - f * 0.018) * hill(az, 1.7 + f * 1.3, f * 5.0) + 0.004; col = mix(vec3(0.72, 0.53, 0.42), vec3(0.76, 0.58, 0.40), f * 0.5); }
    else { h = (0.13 - f * 0.022) * pow(hill(az, 2.1 + f, f * 4.0 + 2.0), 1.4) + 0.004; col = mix(vec3(0.44, 0.58, 0.62), vec3(0.35, 0.52, 0.38), f * 0.5); }
    float on = smoothstep(h + 0.0012, h - 0.0012, y); if (on <= 0.0 || y < -0.02) continue;
    vec3 fl = lin(col) * (0.8 + 0.2 * f), al = fl * (0.35 + 0.4 * f) * (uZenith * 1.4 + uHaze * 0.5 + uSun * 0.10 * (1.0 - uNight)); vec3 re = mix(al, uHaze, 0.62 - f * 0.2 + uRain * 0.25);
    c = mix(c, re + win * vec3(1.0, 0.72, 0.42) * 0.11 * (0.4 + f * 0.3), on);
  }
  o = vec4(c, 1.0);
}`;

// ───────────────────────── how a glossy floor mirrors the picture that was drawn from below it
const MIRROR = /* glsl */ `
uniform sampler2D uRefl; uniform float uGloss; uniform int uTaps;
vec3 mirrored(vec4 clip, vec2 w, float ln){ vec2 sp = clip.xy / clip.w * 0.5 + 0.5; vec3 c = vec3(0.0); float ws = 0.0; for (int i = 0; i < uTaps; i++) { float t = (float(i) + h21(gl_FragCoord.xy + float(i))) / float(uTaps) - 0.35, a = 1.0 - abs(t) * 0.8; c += min(textureLod(uRefl, clamp(sp + w + vec2(w.y * t * 0.4, t * ln), 0.002, 0.998), 0.0).rgb, vec3(6.0)) * a; ws += a; } return c / ws; }
/** the light a car keeps off the ground below it. car: place and direction in the garage's space */
uniform vec4 uCar[2]; uniform float uTwo;
vec2 toCar(vec2 p, vec4 c){ vec2 e = p - c.xy; return vec2(e.x * c.w - e.y * c.z, dot(e, c.zw)); }
float under(vec2 p){ float k = 1.0; for (int i = 0; i < 2; i++) { if (i == 1 && uTwo < 0.5) break; vec2 z = toCar(p, uCar[i]), a = max(abs(z - vec2(0.0, 0.25)) - vec2(0.55, 2.1), 0.0), b = max(abs(z - vec2(0.0, 0.1)) - vec2(0.9, 2.3), 0.0); k *= (1.0 - 0.82 * exp(-dot(a, a) * 5.5)) * (1.0 - 0.34 * exp(-dot(b, b) * 1.6)); } return k; }
/** its rear light, on the ground */
uniform float uRear;
/** the rubber they leave: a map of the hall and the lane, painted once, that says how black it gets and after how many metres (film.ts, rubberMap) */
uniform sampler2D uSkid; uniform vec4 uRun; // metres driven by both, side of our bay, what a wet lane takes on
float skid(vec2 p){ vec2 q = vec2(-uRun.z * p.x + 5.0, p.y + 9.0) / 28.0; if (uRun.x <= 0.0 || q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0; vec4 s = texture(uSkid, q); return 1.0 - 0.86 * max(s.r * step(s.g * 40.0, uRun.x), s.b * step(s.a * 40.0, uRun.y)) * (p.y > 0.0 ? uRun.w : 1.0); }
vec3 redOn(vec2 p){ vec4 c = uCar[0]; vec2 q = p - (c.xy - c.zw * 2.9); return vec3(1.0, 0.05, 0.02) * 0.7 * uRear * exp(-dot(q, q) * 0.8); }
`;

// ───────────────────────── everything that stands or lies in the world outside
export const WORLD_V = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 p; layout(location=1) in vec2 uv; layout(location=2) in float base; layout(location=3) in vec4 n; layout(location=4) in vec4 col; layout(location=5) in vec4 dat;
uniform mat4 uVP; uniform vec3 uSunDir; uniform float uShadow, uTime;
out vec3 vP; out vec2 vU; out vec3 vN; out vec4 vC; flat out ivec3 vK; out vec4 vClip;
void main(){
  vec3 q = p; if (dat.x == 8.0) q.xz += vec2(sin(uTime * 1.3 + p.x * 0.3), cos(uTime * 1.1 + p.z * 0.3)) * 0.05 * max(p.y - base - 2.0, 0.0) * 0.4;
  if (uShadow > 0.5) { float h = max(q.y - base, 0.0); q = vec3(q.x - uSunDir.x / uSunDir.y * h, base + 0.05, q.z - uSunDir.z / uSunDir.y * h); }
  vP = q; vU = uv; vN = n.xyz; vC = col; vK = ivec3(dat.xyz); vClip = gl_Position = uVP * vec4(q, 1.0);
}`;
export const WORLD_F = HEAD + MIRROR + /* glsl */ `
in vec3 vP; in vec2 vU; in vec3 vN; in vec4 vC; flat in ivec3 vK; in vec4 vClip; out vec4 o;
uniform float uShadow, uHw, uSpeed, uFar; uniform vec4 uPlane; uniform vec3 uKerbB, uLampCol; uniform vec2 uLamps; // spacing, strength
uniform vec3 uMen[${MEN}]; uniform vec4 uPit, uPit2, uPit3; uniform vec3 uBoxCol[10]; // side, wall, lane, boxes · garages, first box, box to box, own box · limit from, to, paint goes on for
/** light of the lamps standing along the road, on something at (offset, distance) */
vec3 pools(float d, float s){ if (uLamps.y <= 0.0) return vec3(0.0); vec3 c = vec3(0.0); for (int e = 0; e < 2; e++) { float sg = e == 0 ? 1.0 : -1.0, k = mod(s + (e == 0 ? 0.0 : -uLamps.x * 0.5) + uLamps.x * 0.5 - 10.0 + 470.0, uLamps.x) - uLamps.x * 0.5, x = d - sg * uHw * 0.86; c += exp(-(k * k * 0.012 + x * x * 0.022)); } return c * uLampCol * uLamps.y; }
float ln(float a, float at, float w, float fw){ return 1.0 - smoothstep(w, w + fw, abs(a - at)); }
void main(){
  if (dot(uPlane.xyz, vP) + uPlane.w < -0.02) discard;
  vec3 g = (uW2G * vec4(vP, 1.0)).xyz;
  // the land does not reach into the building
  if (g.z < 0.02 && g.z > -17.0 && g.x > uRow.x && g.x < uRow.y && g.y > -1.5) discard;
  if (uShadow > 0.5) { o = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - uNight * 0.6) * (1.0 - uRain) * sunAt(g) * exp(-distance(vP, uCam) * 0.0035)); return; }
  int k = vK.x; float seed = float(vK.y) / 255.0, glow = float(vK.z) / 255.0; bool road = k == 0;
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN), alb = lin(vC.rgb);
  if (dot(N, V) < 0.0 && k != 0 && k != 2) N = -N;
  float fw = max(fwidth(vU.x), fwidth(vU.y)), rough = 0.9, spec = 0.04, ao = 1.0; vec3 em = vec3(0.0); float dRoad = 0.0;
  if (k <= 4) {
    float fine = 1.0 - smoothstep(6.0, 60.0, dist); vec2 st = vec2(vU.x * 9.0, vU.y * mix(9.0, 0.7, clamp(uSpeed / 40.0, 0.0, 1.0))); float gr = mix(0.5, vn(st) * 0.6 + vn(st * 2.7) * 0.4, fine), m = fbm(vU * vec2(0.35, 0.06));
    if (road) {
      float a = abs(vU.x), lx = vU.x - (vC.a - 0.5) * 24.0; float rub = exp(-pow(abs(lx) - 0.78, 2.0) * 2.4) * 0.55 + exp(-lx * lx * 0.22) * 0.25;
      alb = vec3(0.105, 0.108, 0.113) * (0.72 + 0.5 * gr + 0.3 * (m - 0.5)) * (1.0 - 0.52 * rub); float edge = smoothstep(uHw - 0.29, uHw - 0.27, a) * smoothstep(uHw - 0.07, uHw - 0.09, a); alb = mix(alb, vec3(0.62) * (0.8 + 0.3 * gr), edge); rough = mix(0.62, 0.45, rub); spec = 0.05; dRoad = 1.0 - edge * 0.4;
    } else if (k == 1) { float e = 0.02 + fwidth(vU.x) * 0.25; float b = fract(vU.x / 4.0), w = smoothstep(0.5 - e, 0.5 + e, b) - smoothstep(1.0 - e, 1.0, b); alb = mix(alb, uKerbB, w) * (0.75 + 0.35 * gr) * (0.8 + 0.2 * m); rough = 0.5; }
    else if (k == 2) { float a = vn(vP.xz * 0.6) * fine + 0.5 * (1.0 - fine), b = fbm(vP.xz * 0.05); alb = alb * (0.55 + 0.42 * a + 0.55 * b); alb = mix(alb, alb * vec3(1.25, 1.08, 0.7), smoothstep(0.45, 0.75, b) * 0.6); }
    else if (k == 3) { float a = vn(vP.xz * 5.0); alb *= 0.7 + 0.5 * mix(0.5, a, fine); }
    else alb *= 0.75 + 0.35 * gr + 0.2 * (m - 0.5);
    // the pit lane: its own tarmac, the lines of the limit, a box for everybody
    float a = vU.x * uPit.x, s = vU.y; if (k != 1 && k != 0 && a > uPit.y - 0.1 && a < uPit2.x + 0.3 && s > uPit3.x - 12.0 && s < uPit3.y + uPit3.z) {
      vec2 gp = g.xz * 7.0; gr = mix(0.5, vn(gp) * 0.6 + vn(gp * 2.7) * 0.4, fine); alb = vec3(0.112, 0.114, 0.119) * (0.70 + 0.5 * gr + 0.35 * (m - 0.5)); float ew = fwidth(vU.x), es = fwidth(vU.y), rub = exp(-pow(abs(a - uPit.z) - 0.8, 2.0) * 3.0) * 0.6; alb *= 1.0 - 0.45 * rub; float pn = 0.75 + 0.3 * gr;
      float w = max(max(ln(a, uPit.z - 3.05, 0.07, ew), ln(a, uPit.z + 3.4, 0.07, ew)), ln(a, (uPit.z + uPit.w) * 0.5 - 0.2, 0.08, ew));
      float id = floor((s - uPit2.y) / uPit2.z + 0.5), q = s - uPit2.y - id * uPit2.z; if (id >= 0.0 && id < 10.0) {
        vec3 bc = uBoxCol[int(id)]; vec2 e = vec2(q + 1.4, a - uPit.w), h = vec2(4.0, 1.85), z = abs(e) - h; float in1 = (1.0 - smoothstep(-es, es, z.x)) * (1.0 - smoothstep(-ew, ew, z.y)), rim = in1 * max(smoothstep(-0.18 - es, -0.18, z.x), smoothstep(-0.18 - ew, -0.18, z.y)), st2 = smoothstep(0.32, 0.32 + (es + ew) * 1.1, abs(fract((e.x + e.y) * 1.1) - 0.5) * 2.0);
        alb = mix(alb, bc * 0.8 * pn, in1 * (0.18 + 0.30 * st2) * (1.0 - rim)); alb = mix(alb, bc * pn, rim); w = max(w * (1.0 - in1), in1 * ln(q, 1.87, 0.17, es) * (1.0 - smoothstep(1.35, 1.35 + ew, abs(e.y)))); }
      alb = mix(alb, vec3(0.62) * pn, w); rough = 0.55; spec = 0.05; dRoad = 1.0 - w * 0.4;
    }
  }
  else if (k == 5) { float seam = smoothstep(0.03, 0.0, abs(fract(vU.x / 2.5) - 0.5) * 2.5 - 1.21); alb *= (1.0 - 0.35 * seam * exp(-fw * 8.0)) * mix(0.68, 1.0, smoothstep(0.0, 0.5, vU.y)) * (0.86 + 0.2 * vn(vU * vec2(0.7, 3.0))); rough = 0.45; float sl = fract(vU.x / 10.0 * 3.0 + vU.y * 0.35 + seed); alb = mix(alb, alb * 0.55, step(0.72, seed) * step(0.6, sl)); }
  else if (k == 6) {
    vec2 z = seed < 0.5 ? vec2(3.1, 3.4) : vec2(3.4, 2.9), q = vU / z, id = floor(q), w = fract(q); float a = 1.0 - smoothstep(0.25, 0.7, fw / 3.0);
    float win = smoothstep(0.18, 0.22, w.x) * smoothstep(0.82, 0.78, w.x) * smoothstep(0.24, 0.28, w.y) * smoothstep(0.84, 0.80, w.y) * step(0.5, id.y + step(0.5, seed)); win = mix(0.34, win, a);
    float on = step(seed < 0.5 ? 0.52 : 0.6, h21(id + floor(seed * 90.0))); vec3 gl = mix(alb * 0.18, air(reflect(-V, N)) * 0.55, 0.65);
    alb *= 0.82 + 0.25 * fbm(vU * 0.6); alb = mix(alb, vec3(0.0), win); em += gl * win; em += win * on * uNight * mix(vec3(1.0, 0.62, 0.30), vec3(0.75, 0.85, 1.0), step(0.84, h21(id + 5.0))) * 0.75; ao = mix(0.45, 1.0, smoothstep(0.0, 5.0, vU.y));
  }
  else if (k == 7) { float tile = 0.5 + 0.5 * sin(vU.x * 16.0); alb *= mix(0.86, 0.62 + 0.5 * tile, exp(-fw * 7.0)) * (0.8 + 0.4 * vn(vU * 1.3)); rough = 0.7; }
  else if (k == 8) {
    vec2 q = vec2(atan(N.x, N.z) * 7.0, vP.y * 2.2); float a = vn(q + seed * 40.0), b = vn(vP.xz * 2.6 + vP.y * 3.1), rim = max(dot(N, V), 0.0); float hang = glow > 0.4 ? 1.0 : 0.0; if (hang > 0.5) { a = vn(vec2(vU.x * 60.0, vU.y * 1.6)); if (a < (1.0 - vU.y) * 0.75 * exp(-dist * 0.006) + 0.12) discard; }
    else if (rim < a * 0.42 * exp(-dist * 0.004)) discard; alb *= 0.42 + 0.95 * a * b + 0.35 * max(N.y, 0.0); ao = 0.6 + 0.4 * max(N.y, 0.0); em += alb * uSun * 0.10 * pow(max(dot(-V, uSunDir), 0.0), 3.0); glow = 0.0;
  }
  else if (k == 9) { float pat = 1.0; if (abs(glow - 0.42) < 0.01) { vec2 q = vU / vec2(2.3, 1.0), w = fract(q), id = floor(q); float fr = smoothstep(0.03, 0.05, w.x) * smoothstep(0.97, 0.95, w.x), sh = vn(vec2(vU.x * 1.7, floor(vU.y * 2.2) * 5.0)), r = h21(id.xx + 3.0); pat = mix(0.06, (0.16 + 0.5 * sh * sh) * mix(0.35, 1.0, r), fr); alb *= mix(vec3(1.0), vec3(1.0, 0.82, 0.62), r); } em += alb * glow * (uNight > 0.3 ? 3.4 : 1.0) * pat; alb *= 0.7; }
  else if (k == 10) { vec2 q = vU * vec2(1.9, 1.35), id = floor(q), w = fract(q) - 0.5; float r = h21(id + seed * 77.0), r2 = h21(id.yx + 11.0), a = exp(-fw * 1.6); w += vec2(r2 - 0.5, r - 0.5) * vec2(0.16, 0.12); float body = smoothstep(0.05, -0.05, length(max(abs(w - vec2(0.0, -0.24)) - vec2(0.16, 0.16), 0.0)) - 0.12), head = smoothstep(0.17, 0.13, length((w - vec2(0.0, 0.20)) * vec2(1.35, 1.0))); vec3 cl = mix(alb * 1.2, mix(vec3(0.80), vec3(0.70, 0.09, 0.05), step(0.78, r)), step(0.45, r)) * (0.45 + 0.6 * r2), sk = mix(vec3(0.50, 0.30, 0.20), vec3(0.16, 0.08, 0.05), step(0.7, r2)); vec3 who = mix(mix(vec3(0.045, 0.05, 0.062), cl, body), sk, head); who = mix(vec3(0.045, 0.05, 0.062) + alb * 0.12, who, step(0.08, r2)); alb = mix(alb * 0.55 + 0.05, who, a); }
  else if (k == 11) { vec2 q = vP.xz; vec2 w = vec2(vn(q * 0.35 + uTime * 0.5) - 0.5, vn(q.yx * 0.31 - uTime * 0.4) - 0.5) * 0.22 * exp(-dist * 0.004); vec3 n = normalize(vec3(w.x, 1.0, w.y)); float F = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0); vec3 R = reflect(-V, n); R.y = abs(R.y); em += air(R) * F * 1.25 + uSun * pow(max(dot(R, uSunDir), 0.0), 220.0) * 2.2 * (1.0 - uNight); alb *= 0.22 * (1.0 - F); rough = 0.1; }
  else alb *= 0.90 + 0.12 * vn(vP.xz * 0.5 + vP.y * 1.1);
  vec3 up = uZenith * 1.15 + uHaze * 0.55, amb = mix(uGround * 0.9 + uHaze * 0.22, up, N.y * 0.5 + 0.5), pl = pools(k <= 4 ? vU.x : uHw * 1.25, k <= 4 ? vU.y : vU.x);
  if (k == 2 || k > 5) pl = uLampCol * uLamps.y * 0.10 * exp(-max(vP.y - uCam.y, 0.0) * 0.06);
  if (g.z > 0.0 && g.z < 14.0 && g.x > uRow.x && g.x < uRow.y) pl *= 0.35; float nl = max(dot(N, uSunDir), 0.0), sun = sunAt(g); if (k <= 5 && g.x > uRow.x && g.x < uRow.y && g.z > 0.0) amb *= 1.0 - 0.30 * exp(-g.z * 0.16);
  vec3 m = alb * (amb * ao + uSun * nl * 0.318 * (1.0 - uNight * 0.65) * sun + pl + spill(g, mat3(uW2G) * N) + flood(g, mat3(uW2G) * N)) + em;
  vec3 R = reflect(-V, N); float ndv = max(dot(N, V), 0.0), fr = spec + (1.0 - spec) * pow(1.0 - ndv, 5.0); if (k != 11 && k != 8 && k != 6) m += air(vec3(R.x, abs(R.y), R.z)) * fr * (1.0 - rough) * (1.0 - rough) * 0.8;
  if (k <= 4) { m *= under(g.xz) * mix(1.0, skid(g.xz), 0.9); if (g.z < 3.0 && abs(g.x) < 9.0) for (int i = 0; i < ${MEN}; i++) { vec2 e = g.xz - uMen[i].xy; float q = max(1.0 - dot(e, e) * 5.6, 0.0); m *= 1.0 - 0.5 * q * q * q; } m += alb * redOn(g.xz); }
  // a road that mirrors: whole in the puddles, drawn out everywhere else
  if (dRoad > 0.0 && uGloss > 0.0) {
    float pud = smoothstep(0.50, 0.68, fbm(vec2(vU.x * 0.16 + 4.0, vU.y * 0.045))), rip = mix(1.0, 0.16, pud) * mix(0.10, 0.62, uRain); vec2 w = vec2(vn(vU * vec2(5.0, 1.6)) - 0.5, vn(vU * vec2(4.0, 1.2) + 9.0) - 0.5) * rip * 0.055 * exp(-dist * 0.012);
    // drops: rings that open and fade
    if (uRain > 0.1 && dist < 26.0) { vec2 c = g.xz * 3.1, id = floor(c), q = fract(c) - 0.5; float r = h21(id), t = fract(uTime * 1.7 + r * 9.0), d = length(q - (vec2(h21(id + 3.0), h21(id + 7.0)) - 0.5) * 0.5); w += q * smoothstep(0.05, 0.0, abs(d - t * 0.42)) * (1.0 - t) * 0.10 * uRain * step(0.35, r); }
    vec3 rf = uTaps > 0 ? mirrored(vClip, w, mix(0.055, 0.010, pud) * exp(-dist * 0.010)) : air(normalize(vec3(R.x + w.x * 4.0, abs(R.y) + 0.02, R.z + w.y * 4.0))); float F = mix(0.10, 0.17, pud) + 0.83 * pow(1.0 - ndv, 3.2), wet = uGloss * dRoad; m = m * mix(1.0, mix(0.62, 0.38, pud), wet) + rf * F * wet * mix(0.85, 1.05, pud);
  }
  float fg = 1.0 - exp(-dist * uFar); o = vec4(mix(m, air(-V * vec3(1.0, 0.0, 1.0) + vec3(0.0, 0.03, 0.0)), fg), 1.0);
}`;

// ───────────────────────── the hall, the building it is part of, the stands on the pit wall
export const HALL_V = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 p; layout(location=1) in vec4 n; layout(location=2) in vec4 col; layout(location=3) in vec4 mat; layout(location=4) in vec2 uv;
uniform mat4 uVP, uG2W; uniform vec3 uSunG; uniform float uShadow, uLift; uniform vec2 uGap;
out vec3 vG; out vec3 vN; out vec3 vC; out vec4 vM; out vec2 vU; out vec4 vClip; out vec3 vP;
void main(){ vec3 q = p; if (mat.z * 255.0 > 12.5) q.y = min(q.y + (p.x < 0.0 ? uGap.x : uGap.y), ${f(HALL.door + .3)}); if (n.w > 0.001) q.y += uLift * (1.0 + 0.4 * (3.3 - p.y)); if (uShadow > 0.5) q = vec3(q.x - uSunG.x / uSunG.y * q.y, 0.04, q.z - uSunG.z / uSunG.y * q.y);
  vG = q; vN = n.xyz; vC = col.rgb * col.rgb * (col.a * 15.9375); vM = vec4(mat.xy, floor(mat.z * 255.0 + 0.5), mat.w); vU = uv; vec4 w = uG2W * vec4(q, 1.0); vP = w.xyz; vClip = gl_Position = uVP * w; }`;
export const HALL_F = HEAD + MIRROR + /* glsl */ `
in vec3 vG; in vec3 vN; in vec3 vC; in vec4 vM; in vec2 vU; in vec4 vClip; in vec3 vP; out vec4 o;
uniform sampler2D uPrint; uniform mat4 uG2W; uniform float uShadow, uWarm, uPark; uniform vec4 uPlane, uFeet[${FEET}]; uniform vec3 uMen[${MEN}]; uniform ivec2 uN;
void main(){
  if (dot(uPlane.xyz, vP) + uPlane.w < -0.02) discard;
  if (uShadow > 0.5) { o = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - uNight * 0.6) * (1.0 - uRain) * sunAt(vG)); return; }
  float kd = floor(vM.z + 0.5), rough = vM.x, metal = vM.y, ao = vM.w; vec3 alb = vC, em = vec3(0.0), Vw = uCam - vP; float dist = length(Vw); Vw /= dist; mat3 toG = mat3(uW2G); vec3 V = toG * Vw, N = normalize(vN), team = vG.x < 0.0 ? uTeamA : uTeamB, trim = vG.x < 0.0 ? uTrimA : uTrimB, L = lamp(); if (dot(N, V) < 0.0) N = -N;
  bool out1 = kd > 8.5 && kd < 10.5 || kd > 11.5;
  if (kd == 1.0) alb *= team; else if (kd == 2.0) alb *= trim; else if (kd == 3.0) { o = vec4(mix(vec3(1.0), trim, 0.75) * L * 2.6 * uBank.w, 1.0); return; }
  else if (kd == 4.0) alb *= texture(uPrint, vU).rgb; else if (kd == 5.0) { em = texture(uPrint, vU).rgb * L * 1.25; alb = vec3(0.01); rough = 0.15; } else if (kd == 6.0) { o = vec4(L * (0.02 + 5.2 * (vG.z > 0.0 || abs(vG.x) > X ? 1.0 : bank(vG.z, 0.01))), 1.0); return; }
  else if (kd == 11.0) { o = vec4(alb * L * (0.42 + 0.30 * smoothstep(-6.5, 0.0, -abs(vG.y - 2.0) * 1.4)), 1.0); return; }
  else if (kd == 12.0) { alb *= texture(uPrint, vU).rgb; em = alb * (0.10 + 0.75 * uNight) * L; }
  vec3 Rw = reflect(-Vw, normalize(transpose(toG) * N)), R = toG * Rw; float ndv = max(dot(N, V), 0.0), fr = pow(1.0 - ndv, 5.0);
  if (kd == 13.0) {
    // steel slats; the mark of the team on the side that looks at the lane, rubber and a warning along the edge
    float y = vU.y * (DOOR + 0.04), s = fract(y / 0.115), fw = fwidth(y) / 0.115, a = exp(-fw * 2.5), front = step(0.0, V.z); N = normalize(vec3(0.0, (s - 0.5) * 1.1 * a, front * 2.0 - 1.0)); vec2 m = vec2(vG.x - (vG.x < 0.0 ? -1.0 : 1.0) * ${f(HALL.bay)}, y - 1.95) / 2.3 + 0.5;
    alb = mix(vec3(0.30, 0.31, 0.33), team, front * 0.88) * (1.0 - 0.55 * a * smoothstep(0.86, 0.97, s)); if (front > 0.5 && m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) { vec4 r = vG.x < 0.0 ? ${v4(PRINT.mark[0])} : ${v4(PRINT.mark[1])}; alb = textureGrad(uPrint, vec2(mix(r.x, r.z, m.x), mix(r.w, r.y, m.y)), dFdx(vU) * 0.2, dFdy(vU) * 0.2).rgb * (1.0 - 0.45 * a * smoothstep(0.86, 0.97, s)); }
    if (y < 0.20) alb = y < 0.05 ? vec3(0.012) : mix(vec3(0.015), vec3(0.75, 0.52, 0.03), step(0.5, fract((vG.x + y) / 0.36)));
    vec3 Rw = reflect(-Vw, normalize(transpose(toG) * N)), R = toG * Rw; vec3 c = front > 0.5 ? alb * openLight(vG, N, 0.9, sunAt(vG + vec3(0.0, 0.0, 0.25))) + air(vec3(Rw.x, abs(Rw.y), Rw.z)) * 0.05 : alb * hallLight(vG, N) + hallEnv(vG, R, Rw, 0.45) * 0.16;
    o = vec4(c, 1.0); return;
  }
  if (out1) {
    float sun = sunAt(vG), low = smoothstep(-0.1, 2.0, vG.y); if (kd == 9.0) alb *= 0.90 + 0.16 * vn(vG.xy * vec2(0.8, 2.3)) - 0.06 * (1.0 - low);
    vec3 c = alb * openLight(vG, N, ao, sun) * (1.0 - metal * 0.6) + em; if (kd == 10.0) { vec3 r = Rw.y > 0.0 ? air(Rw) : uGround; c = alb * 0.12 * openLight(vG, N, 1.0, sun) + r * (0.10 + 0.75 * fr) + uWarm * vec3(1.0, 0.72, 0.42) * 0.5 * (0.5 + 0.5 * step(0.3, h21(floor(vG.xy / vec2(5.2, 4.0)))));
    } else c += air(vec3(Rw.x, abs(Rw.y), Rw.z)) * (0.04 + 0.96 * fr) * (1.0 - rough) * (1.0 - rough) * 0.6; o = vec4(c, 1.0); return;
  }
  if (kd == 8.0) {
    // resin floor: joints, the way out marked for each car, the team's colour along the walls and between the bays
    vec2 q = vG.xz; float fw = max(length(dFdx(q)), length(dFdy(q))), fine = 1.0 - smoothstep(4.0, 16.0, dist), a = abs(q.x), u = abs(a - ${f(HALL.bay)}); alb = vec3(0.262, 0.270, 0.280) * (0.90 + 0.12 * vn(q * 1.7) + 0.10 * fine * vn(q * 23.0));
    vec2 jq = abs(fract(q / 1.36 + 0.5) - 0.5) * 1.36; alb *= 1.0 - 0.45 * (1.0 - smoothstep(0.004, 0.007 + fw, min(jq.x, jq.y))) * exp(-fw * 26.0);
    float edge = smoothstep(4.95 - fw, 4.95 + fw, a) + (1.0 - smoothstep(1.62 - fw, 1.62 + fw, a)); alb = mix(alb, mix(vec3(0.15, 0.155, 0.162), team, 0.27) * (0.92 + 0.12 * vn(q * 1.1)), clamp(edge, 0.0, 1.0));
    float z = -q.y, li = max((1.0 - smoothstep(0.05, 0.05 + fw, abs(u - 1.50))) * (1.0 - smoothstep(9.6, 9.6 + fw, z)), (1.0 - smoothstep(0.05, 0.05 + fw, abs(z - 9.55))) * (1.0 - smoothstep(1.50, 1.50 + fw, u))); li = max(li, (1.0 - smoothstep(0.05, 0.05 + fw, abs(z - uPark))) * smoothstep(0.62, 0.62 + fw, u) * (1.0 - smoothstep(1.35, 1.35 + fw, u))); alb = mix(alb, vec3(0.66), li * 0.92);
    // rubber where every car has gone out before
    alb *= 1.0 - 0.30 * exp(-pow((u - 0.82) / 0.17, 2.0)) * (0.5 + 0.7 * vn(vec2(q.x * 9.0, q.y * 1.3)));
    float mark = skid(q); alb *= mark; float sill = 1.0 - smoothstep(0.22, 0.22 + fw, z); alb = mix(alb, trim * 0.9, sill); float wetIn = uRain * smoothstep(-2.6, -0.2, q.y + 0.7 * vn(vec2(q.x * 1.3, 2.0))); alb *= 1.0 - 0.45 * wetIn;
    float k = under(q); for (int i = 0; i < uN.x; i++) { vec4 b = uFeet[i]; vec2 e = max(abs(q - b.xy) - b.zw, 0.0); float g = max(1.0 - dot(e, e) * 3.6, 0.0); k *= 1.0 - 0.62 * g * g * g; } for (int i = 0; i < uN.y; i++) { vec2 e = q - uMen[i].xy; float g = max(1.0 - dot(e, e) * 5.2, 0.0); k *= 1.0 - 0.45 * g * g * g; }
    vec3 c = alb * hallLight(vG, vec3(0.0, 1.0, 0.0)) * k + alb * uSun * uSunG.y * 0.318 * (1.0 - uNight * 0.65) * sunAt(vG) * (0.25 + 0.75 * k) + alb * redOn(q) * 1.4;
    float F = (0.045 + 0.62 * pow(1.0 - ndv, 3.6) + 0.10 * wetIn) * (0.45 + 0.55 * mark); vec3 rf; if (uTaps > 0) { vec2 w = (vec2(vn(q * 1.9), vn(q * 1.9 + 5.0)) - 0.5) * 0.004; rf = mirrored(vClip, w, 0.012 + 0.030 * exp(-dist * 0.05) * (1.0 - wetIn)); } else rf = hallEnv(vG, R, Rw, 0.12) * mix(0.35, 1.0, k); c = c * (1.0 - F * 0.6) + rf * F * mix(0.55, 1.0, k); o = vec4(c, 1.0); return;
  }
  vec3 E = hallLight(vG, N), F0 = mix(vec3(0.04), alb, metal); float sun = sunAt(vG); vec3 c = alb * (1.0 - metal) * (E * ao + uSun * max(dot(N, uSunG), 0.0) * 0.318 * (1.0 - uNight * 0.65) * sun) + hallEnv(vG, R, Rw, rough) * (F0 + (1.0 - F0) * fr * (1.0 - rough)) * mix(1.0, 0.55, rough) * ao + em; o = vec4(c, 1.0);
}`;

// ───────────────────────── the car: body and wheels from the game's own meshes and paint
const LIT = /* glsl */ `
/** paint, metal, cloth: the light of the hall and of the sky, by where it is */
vec3 shade(vec3 g, vec3 N, vec3 V, vec3 alb, float rough, float metal, float coat, float ao){
  mat3 toG = mat3(uW2G); vec3 n = toG * N, Rw = reflect(-V, N), R = toG * Rw; float ndv = max(dot(N, V), 0.0), fr = pow(1.0 - ndv, 5.0), so = clamp(ao * 1.1, 0.0, 1.0), in1 = inside(g), sun = sunAt(g); vec3 F0 = mix(vec3(0.04), alb, metal), E = vec3(0.0), env = vec3(0.0), envC = vec3(0.0);
  if (in1 > 0.001) { E += hallLight(g, n) * in1; env += hallEnv(g, R, Rw, rough) * in1; envC += hallEnv(g, R, Rw, 0.015) * in1; }
  if (in1 < 0.999) {
    float o1 = 1.0 - in1; E += openLight(g, n, 1.0, 0.0) * o1; vec3 up = uZenith * 1.15 + uHaze * 0.55, road = vec3(0.10) * up * 0.7, a = air(normalize(vec3(Rw.x, max(Rw.y, 0.02) + rough * 0.3, Rw.z))), b = air(vec3(Rw.x, max(Rw.y, 0.0), Rw.z));
    // beside the building half of the sky is its front, with the bright doors in it
    if (R.z < 0.0 && g.z > 0.0 && g.x > uRow.x && g.x < uRow.y) { float t = g.z / max(-R.z, 0.02), y = g.y + R.y * t, x = g.x + R.x * t, d = x - uRow.w * floor(x / uRow.w + 0.5); float on = (1.0 - smoothstep(uRow.z - 0.4, uRow.z + 0.4, y)) * step(0.0, y); vec3 w = up * 0.30 + open(vec2(d, y), 0.10 + rough, abs(x) < uRow.w * 0.5 ? gap(x) : DOOR) * lamp() * 0.55 * (abs(x) < uRow.w * 0.5 ? lit() : 1.0); a = mix(a, w, on); b = mix(b, w, on); }
    env += mix(road, a, smoothstep(-0.05 - rough * 0.6, 0.08 + rough * 0.6, Rw.y)) * o1; envC += mix(road, b, smoothstep(-0.03, 0.05, Rw.y)) * o1;
  }
  vec3 Hh = normalize(V + uSunDir); float nl = max(dot(N, uSunDir), 0.0), nh = max(dot(N, Hh), 0.0), a2 = pow(max(rough, 0.08), 4.0), Dd = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)); vec3 S = uSun * (1.0 - uNight * 0.55) * sun;
  vec3 m = alb * (1.0 - metal) * (E * ao + S * nl * 0.318 * mix(1.0, ao, 0.35)) + env * (F0 + (1.0 - F0) * fr * (1.0 - rough)) * so * mix(1.0, 0.55, rough) + S * nl * Dd * 0.25 * mix(vec3(0.04), alb, metal);
  return m + coat * (0.045 + 0.955 * fr) * (envC * 1.1 + S * nl * 0.25 * (0.0006 / (3.1416 * pow(nh * nh * (0.0006 - 1.0) + 1.0, 2.0)))) * so;
}
`;
export const CAR_V = /* glsl */ `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 p; layout(location=1) in vec4 n; layout(location=2) in vec4 uv; layout(location=3) in vec4 mat; layout(location=4) in vec4 part;
uniform mat4 uVP, uM, uW2G; uniform vec4 uSpin; uniform float uSeat, uShadow, uWheel, uTurn, uBrake; uniform vec3 uSunDir; uniform vec4 uGroundP; uniform highp sampler2D uShape; uniform int uKit;
out vec3 vP; out vec3 vG; out vec3 vN; out vec3 vL; out vec4 vM; out vec3 vO;
vec3 rotAx(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
${STEERING_GLSL}
void main(){
  vec3 q = p, m = n.xyz; float pt = floor(part.x * 255.0 + 0.5); vM = mat; vL = vec3(mix(uv.xy, uv.zw, uSeat), 0.0);
  if (uWheel > 0.5) {
    vL.xy = uv.xy; if (pt == 254.0) q.x -= 0.028 * smoothstep(0.35, 0.9, uSpin.y); if (pt == 1.0) { float k = uBrake == 1.0 ? 1.55 : uBrake == 4.0 ? 1.3 : 1.0; q.yz = vec2(0.02, 0.05) + (q.yz - vec2(0.02, 0.05)) * k; q.x = -0.159 + (q.x + 0.159) * k; } vO = q;
    if (part.x > 0.5) { float c = cos(uSpin.x), s = sin(uSpin.x); q.yz = vec2(c * q.y - s * q.z, s * q.y + c * q.z); m.yz = vec2(c * m.y - s * m.z, s * m.y + c * m.z); }
  } else {
    // the parts from the garage this car has on: the same table the race reads
    int k = int(part.z * 255.0 + 0.5) + 256 * int(part.w * 255.0 + 0.5), slot = int(part.y * 255.0 + 0.5), v = k == 0 ? 0 : (uKit >> (3 * slot - 3)) & 7;
    if (v > 0) { int i = (k - 1) * 8 + (v - 1) * 2; ivec2 at = ivec2(i % ${SHAPE_W}, i / ${SHAPE_W}); vec4 a = texelFetch(uShape, at, 0), b = texelFetch(uShape, at + ivec2(1, 0), 0); q = a.xyz; m = b.xyz; vM.w = a.w;
      if (b.w > 0.5) { int t = int(b.w + 0.5) - 1; vM = vec4(float((t >> 5) & 31) / 31.0, float((t >> 10) & 31) / 31.0, float(t >> 15) / 255.0, a.w); t &= 31; vL.xy = (vec2(${f(SW.x)}, ${f(SW.y)}) + (vec2(float(t % ${SW.cols}), float(t / ${SW.cols})) + 0.5) * ${f(SW.size)}) / 1024.0; } }
    if (pt == 2.0) steerDriver(q, m, uTurn, part.y); vO = q;
  }
  vec4 w = uM * vec4(q, 1.0); if (uShadow > 0.5) { float h = dot(uGroundP.xyz, w.xyz) + uGroundP.w; w.xyz -= uSunDir * h / max(dot(uSunDir, uGroundP.xyz), 0.12); w.y += 0.03; }
  vP = w.xyz; vG = (uW2G * w).xyz; vN = mat3(uM) * m; gl_Position = uVP * w;
}`;
export const CAR_F = HEAD + LIT + /* glsl */ `
in vec3 vP; in vec3 vG; in vec3 vN; in vec3 vL; in vec4 vM; in vec3 vO; out vec4 o;
uniform sampler2D uLivery, uTyre; uniform vec4 uFinish, uRoadS; uniform float uWheel, uShadow, uHw, uBrake, uOn, uTread; uniform vec4 uSpin, uPlane; uniform vec3 uBand, uAccent, uLampCol, uAlong; uniform vec2 uLamps, uRev; // turns 0..1, wet
void main(){
  if (dot(uPlane.xyz, vP) + uPlane.w < -0.02) discard;
  if (uShadow > 0.5) { o = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - uNight * 0.6) * (1.0 - uRain) * sunAt(vG)); return; }
  float kind = floor(vM.z * 255.0 + 0.5), rough = vM.x, metal = vM.y, ao = vM.w, coat = 0.0, wet = uRev.y; vec3 alb, em = vec3(0.0), V = normalize(uCam - vP), N = normalize(vN), L = lamp(); if (dot(N, V) < 0.0) N = normalize(N - 2.0 * dot(N, V) * V * 0.5);
  if (uWheel > 0.5) {
    float r = length(vO.yz); if (kind <= 2.0) {
      vec4 t = texture(uTyre, vec2(vL.x * 2.0, vL.y)); if (uSpin.y > 0.02) t = mix(t, textureLod(uTyre, vec2(0.5, vL.y), 5.0), uSpin.y); vec3 b = pow(max(vec3(t.r), vec3(1e-4)), vec3(2.2));
      if (kind == 0.0) { float gv = t.b * step(0.25, uTread) * mix(0.75, 1.0, uTread); alb = mix(b, vec3(0.030, 0.028, 0.026), 0.35) * (1.0 - 0.85 * gv); ao *= 1.0 - 0.6 * gv; rough = 0.66; }
      else if (kind == 1.0) { alb = mix(b * 0.8, uBand, t.g * 0.92); rough = mix(0.82, 0.55, t.g); }
      else { alb = mix(b, uAccent, t.a); metal = mix(metal, 0.1, t.a); float gap = t.b; alb *= 1.0 - 0.93 * gap; metal *= 1.0 - gap; rough = mix(rough, 0.9, gap); ao *= 1.0 - 0.7 * gap;
        if (uBrake > 0.5 && gap > 0.0) { float an = atan(vO.z, vO.y), px = fwidth(r), ring = smoothstep(0.088, 0.088 + px, r) * (1.0 - smoothstep(0.198 - px, 0.198, r)), grip = smoothstep(0.60, 0.62, cos(an + uSpin.x)) * smoothstep(0.098, 0.101, r) * (1.0 - smoothstep(0.212, 0.215, r));
          vec3 dc = uBrake == 1.0 ? vec3(0.30, 0.31, 0.33) : uBrake == 2.0 ? vec3(0.075) : uBrake == 3.0 ? vec3(0.10, 0.105, 0.11) : vec3(0.50, 0.47, 0.41), cal = uBrake == 1.0 ? vec3(0.03, 0.20, 0.85) : uBrake == 2.0 ? vec3(0.80, 0.012, 0.012) : uBrake == 3.0 ? vec3(0.02, 0.62, 0.36) : vec3(0.90, 0.55, 0.05); float k = gap * max(ring, grip); alb = mix(alb, mix(dc, cal, grip), k); ao = mix(ao, 0.85, k); rough = mix(rough, 0.45, k); } }
    } else if (kind == 5.0) alb = uAccent * 0.9; else { alb = vec3(0.02); rough = 0.6; }
  } else {
    alb = texture(uLivery, vL.xy).rgb;
    if (kind == 8.0) { vec3 h = ${v3([0, .79, .30])} - vO; if (dot(cross(dFdx(vO), dFdy(vO)) * sign(dot(cross(dFdx(vP), dFdy(vP)), V)), h) > 0.0) { kind = 2.0; alb = vec3(0.006); rough = 0.72; metal = 0.0; } else kind = 0.0; }
    if (kind == 0.0) { float bare = 1.0 - smoothstep(0.0048, 0.0070, dot(alb, vec3(0.3, 0.6, 0.1))), own = step(0.02, abs(vM.x - 0.30)); rough = mix(mix(uFinish.x, vM.x, own), 0.44, bare); metal = mix(uFinish.y * (1.0 - own), 0.0, bare); coat = uFinish.z * (1.0 - bare); }
    else if (kind == 4.0) { vec2 q = abs(fract(vO.xy * vec2(110.0, 95.0)) - 0.5); float led = 1.0 - smoothstep(0.26, 0.42, length(q)); em = vec3(1.0, 0.03, 0.02) * uOn * (2.0 + 9.0 * led) / max(uExp, 0.6); alb = mix(vec3(0.02, 0.002, 0.002), vec3(0.10, 0.004, 0.004), led); }
    else if (kind == 7.0) { alb = vec3(0.004); ao *= 0.25; } else if (kind == 3.0) { alb = vec3(0.01); rough = 0.05; coat = 1.0; }
    else if (kind == 5.0) { vec2 q = vL.xy; alb = vec3(0.01); em = (vec3(0.05, 0.16, 0.24) + vec3(0.9, 0.95, 1.0) * step(0.40, q.x) * step(q.x, 0.60) * step(0.22, q.y) * step(q.y, 0.80) * 0.8) * L * uRev.x * 1.2; }
    else if (kind == 6.0) { float i = floor(vL.x * 15.0), on = step((i + 0.5) / 15.0, (uRev.x - 0.12) / 0.75), d = length((fract(vec2(vL.x * 15.0, vL.y)) - 0.5) * vec2(1.0, 0.9)); alb = vec3(0.02); em = (i < 5.0 ? vec3(0.05, 1.0, 0.25) : i < 10.0 ? vec3(1.0, 0.08, 0.05) : vec3(0.15, 0.25, 1.0)) * on * (1.0 - smoothstep(0.36, 0.5, d)) * 2.2 * L; }
    else if (kind > 8.5) { alb = vec3(0.006); em = vec3(0.12, 0.7, 0.9) * 0.25 * L * step(0.01, uRev.x); }
    if (kind == 2.0 && abs(vO.x) < 0.24 && vO.y > 0.28 && vO.y < 0.74 && vO.z > -0.14 && vO.z < 1.02) ao = max(ao, 0.42);
  }
  if (wet > 0.0) { float w = wet * (1.0 - inside(vG)); alb *= 1.0 - w * 0.25; rough = mix(rough, 0.2, w * 0.6); }
  vec3 m = shade(vG, N, V, alb, rough, metal, coat, ao);
  // lamps slide over the lacquer as the car runs below them
  if (uLamps.y > 0.0 && vG.z > 3.0) {
    vec3 T = uAlong, B = vec3(T.z, 0.0, -T.x), R = reflect(-V, N); float fr = pow(1.0 - max(dot(N, V), 0.0), 5.0), so = clamp(ao * 1.1, 0.0, 1.0), far = smoothstep(3.0, 7.0, vG.z); vec3 r = vec3(dot(R, B), R.y, dot(R, T)), q = vec3(dot(vP - uRoadS.xyz, B), 0.0, dot(vP - uRoadS.xyz, T)); vec3 ls = vec3(0.0), F0 = mix(vec3(0.04), alb, metal);
    if (r.y > 0.02) { float t = 8.0 / r.y, px = uRoadS.w + q.x + r.x * t, pz = q.z + r.z * t; for (int e = 0; e < 2; e++) { float sg = e == 0 ? 1.0 : -1.0, k = mod(uSpin.z + pz + (e == 0 ? 0.0 : -uLamps.x * 0.5) + uLamps.x * 0.5 + 460.0, uLamps.x) - uLamps.x * 0.5, x = px - sg * uHw * 0.86; float w = 0.7 + rough * 5.0; ls += exp(-(k * k * 0.25 + x * x * 0.10) / (w * w)) / w; } }
    m += ls * uLampCol * uLamps.y * (coat * (0.05 + 0.95 * fr) * 9.0 + F0 * 5.0) * so * far;
  }
  o = vec4(m + em, 1.0);
}`;

// ───────────────────────── the crew
export const MAN_V = /* glsl */ `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec3 p; layout(location=1) in vec4 n; layout(location=3) in vec4 mat; layout(location=4) in vec4 part;
layout(location=5) in vec4 iA; layout(location=6) in vec3 iB; layout(location=7) in vec3 iC; layout(location=8) in vec3 iD;
${JACKET_GLSL}
uniform mat4 uVP, uG2W; uniform highp sampler2D uBones; uniform float uShadow; uniform vec3 uSunG; out vec3 vP, vG, vN, vC; out vec4 vM;
void main(){
  int b = int(part.x * 255.0 + 0.5) * 3, r = int(iA.w + 0.5); vec4 x = texelFetch(uBones, ivec2(b, r), 0), y = texelFetch(uBones, ivec2(b + 1, r), 0), z = texelFetch(uBones, ivec2(b + 2, r), 0), q = vec4(b == 0 ? jacketFold(p, part.y, y.y) : p, 1.0); vG = vec3(dot(x, q), dot(y, q), dot(z, q)); vec3 m = vec3(dot(x.xyz, n.xyz), dot(y.xyz, n.xyz), dot(z.xyz, n.xyz));
  if (uShadow > 0.5) vG = vec3(vG.x - uSunG.x / uSunG.y * vG.y, 0.03, vG.z - uSunG.z / uSunG.y * vG.y);
  float k = floor(mat.z * 255.0 + 0.5); vC = k == 10.0 ? mix(vec3(0.95), iB, 0.12) : k == 0.0 ? iA.rgb : k == 1.0 ? iB : k == 2.0 || k == 9.0 ? iC : k == 8.0 ? iD : k == 3.0 ? vec3(0.018) : k == 4.0 ? vec3(0.010, 0.011, 0.014) : vec3(0.42, 0.43, 0.45);
  if (b == 0) vC *= jacketShade(part.y, y.y);
  vM = mat; vec4 w = uG2W * vec4(vG, 1.0); vP = w.xyz; vN = mat3(uG2W) * m; gl_Position = uVP * w;
}`;
export const MAN_F = HEAD + LIT + /* glsl */ `
in vec3 vP, vG, vN, vC; in vec4 vM; out vec4 o; uniform vec4 uPlane; uniform float uShadow;
void main(){ if (dot(uPlane.xyz, vP) + uPlane.w < -0.02) discard; if (uShadow > 0.5) { o = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - uNight * 0.6) * (1.0 - uRain) * sunAt(vG)); return; }
  vec3 V = normalize(uCam - vP), N = normalize(vN); float low = 0.55 + 0.45 * smoothstep(0.0, 0.9, vG.y); if (dot(N, V) < 0.0) N = -N; o = vec4(shade(vG, N, V, vC, max(vM.x, 0.12), vM.y, 0.0, vM.w * low), 1.0); }`;

// ───────────────────────── light in the air: halos, cones under the lamps, the breath of the engine
export const GLOW_V = HEAD + /* glsl */ `
layout(location=0) in vec2 q; layout(location=1) in vec4 at; layout(location=2) in vec4 tint;
uniform mat4 uVP; uniform vec3 uRight, uUp; out vec2 vQ; out vec4 vT; out float vFade;
void main(){ vec3 p = at.xyz; float s = at.w; vQ = q; vT = tint;
  // smoke of the tyres and spray: lit by where it is, thick enough to hide what is behind it. tint: how thick, how white, where in the noise, 6 + metres above the road: it rests on it and is not cut off by it
  if (tint.a > 5.5) { p += (uRight * q.x + uUp * q.y) * s; p.y = max(p.y, at.y - tint.a + 6.03); vec3 g = (uW2G * vec4(at.xyz, 1.0)).xyz, up = normalize(vec3(0.0, 1.0, 0.0) + (uW2G * vec4(uRight * q.x + uUp * q.y, 0.0)).xyz * 0.8); float in1 = inside(g); vec3 E = hallLight(g, up) * in1 + openLight(g, up, 1.0, sunAt(g)) * (1.0 - in1); vT = vec4(E * tint.y, tint.z); vFade = -tint.x * smoothstep(1.2, 3.6, distance(uCam, at.xyz)); gl_Position = vFade > -0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : uVP * vec4(p, 1.0); return; }
  if (tint.a > 3.5) { p += (uRight * q.x + uUp * q.y) * s; vFade = smoothstep(0.6, 2.4, distance(uCam, at.xyz)); gl_Position = uVP * vec4(p, 1.0); return; }
  if (tint.a > 1.5) p += uRight * q.x * s + uUp * q.y * s; else if (tint.a > 0.5 && gl_InstanceID % 2 == 1) p += uRight * q.x * s * 0.95 + vec3(0.0, (q.y - 1.0) * 4.6, 0.0); else p += (uRight * q.x + uUp * q.y) * s * 0.5;
  if (tint.a > 0.5 && tint.a < 1.5 && gl_InstanceID % 2 == 1) vT.a = 3.0; float d = distance(uCam, at.xyz); vFade = smoothstep(2.0, 9.0, d) * exp(-d * 0.0022); gl_Position = uVP * vec4(p, 1.0); }`;
export const GLOW_F = HEAD + /* glsl */ `
in vec2 vQ; in vec4 vT; in float vFade; out vec4 o; uniform float uMist;
void main(){ float a, r = length(vQ);
  if (vFade < 0.0) { if (r > 1.0) { o = vec4(0.0); return; } float n = vn(vQ * 1.7 + vT.a * 13.0) * 0.6 + vn(vQ * 4.1 - vT.a * 7.0 + uTime * 0.5) * 0.4; a = min(-vFade * pow(max(1.0 - r, 0.0), 1.1) * (0.25 + 1.5 * n), 0.94); o = vec4(vT.rgb * a * (0.80 + 0.35 * n), a); return; }
  if (vT.a > 4.5 && vFade > 0.0 && vT.a < 5.5) { o = vec4(vT.rgb * vFade * (pow(max(1.0 - r, 0.0), 3.0) * 0.7 + exp(-r * r * 22.0)), 0.0); return; }
  if (vT.a > 3.5) { o = vec4(vT.rgb * vFade * pow(max(1.0 - r, 0.0), 1.6) * (0.55 + 0.9 * vn(vQ * 2.6 + vT.a * 7.0 + uTime * 0.6)), 0.0); return; }
  if (vT.a > 2.5) { float y = 1.0 - (vQ.y * 0.5 + 0.5), w = 0.10 + 0.9 * y; a = exp(-pow(vQ.x / w, 2.0) * 3.5) * exp(-y * 1.7) * 0.10 * uMist * smoothstep(1.0, 0.8, y); } else a = exp(-r * r * 26.0) * 1.6 + pow(max(1.0 - r, 0.0), 3.0) * 0.16 * (0.35 + uMist);
  o = vec4(vT.rgb * a * vFade * mix(0.4, 1.0, max(uNight, uMist)), 0.0); }`;

// ───────────────────────── rain: streaks that fall on the lane, not into the hall
export const RAIN_V = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 q; uniform mat4 uVP, uG2W, uW2G; uniform vec3 uCam, uRight; uniform vec4 uRow; uniform float uTime, uDrift; out vec2 vQ; out float vA;
float h(float n){ return fract(sin(n * 91.3458) * 47453.5453); }
void main(){
  float i = float(gl_InstanceID); vec3 s = vec3(h(i + 0.1), h(i + 7.7), h(i + 3.3)), box = vec3(26.0, 9.0, 26.0), c = (uW2G * vec4(uCam, 1.0)).xyz, m = vec3(c.x, 3.4, max(c.z, 11.0)); float v = 8.5 + 3.0 * s.y;
  vec3 g = m + (fract(s + vec3(0.0, -uTime * v / box.y, 0.0) - m / box) - 0.5) * box; float len = 0.34 + 0.22 * s.x; vec3 a = g + vec3(0.05, 1.0, 0.03) * len * (q.y * 0.5 + 0.5); bool dry = g.z < 1.9 && g.x > uRow.x && g.x < uRow.y && g.y < uRow.z || g.y < 0.0;
  vec4 w = uG2W * vec4(a, 1.0); float d = distance(w.xyz, uCam); w.xyz += uRight * q.x * (0.0022 + 0.0007 * d); vQ = q; vA = dry ? 0.0 : smoothstep(0.5, 2.0, d) * (1.0 - smoothstep(16.0, 26.0, d)); gl_Position = dry ? vec4(2.0, 2.0, 2.0, 1.0) : uVP * w;
}`;
export const RAIN_F = HEAD + /* glsl */ `
in vec2 vQ; in float vA; out vec4 o; void main(){ o = vec4((uHaze * 0.9 + vec3(0.03)) * vA * 0.34 * (1.0 - vQ.x * vQ.x) * (1.0 - vQ.y * vQ.y), 0.0); }`;

// ───────────────────────── the lens
export const FS_V = `#version 300 es
layout(location=0) in vec2 p; out vec2 vN; void main(){ vN = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
export const BLUR_F = /* glsl */ `#version 300 es
precision highp float; in vec2 vN; out vec4 o; uniform sampler2D uSrc; uniform vec2 uDir; uniform float uCut;
void main(){ vec3 c = vec3(0.0); float w = 0.0; for (int i = -5; i <= 5; i++) { float f = float(i), g = exp(-f * f * 0.09); vec3 s = min(texture(uSrc, vN + uDir * f).rgb, vec3(12.0)); if (uCut > 0.0) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(uCut * 0.55, uCut * 1.6, l); } c += s * g; w += g; } o = vec4(c / w, 1.0); }`;
export const COMP_F = HEAD + FILMIC_GLSL + /* glsl */ `
in vec2 vN; out vec4 o; uniform sampler2D uSrc, uBloomA, uBloomB; uniform float uBloom, uSat, uContrast, uVig, uGrain, uSpeed; uniform vec3 uShadowTint, uLightTint, uBloomTint; uniform vec4 uSunAt; uniform vec2 uFocus;
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main(){
  vec3 c = texture(uSrc, vN).rgb;
  // speed: only the rim of the picture is drawn out, the car stays sharp
  vec2 d = vN - uFocus; float rim = smoothstep(0.24, 0.66, length(d * vec2(uRes.x / uRes.y, 1.0) * 0.62)) * uSpeed; if (rim > 0.01) { vec3 s = c; for (int i = 1; i < 7; i++) s += texture(uSrc, vN - d * rim * 0.075 * (float(i) + h21(gl_FragCoord.xy) - 0.5) / 6.0).rgb; c = s / 7.0; }
  c += (texture(uBloomA, vN).rgb * 0.55 + texture(uBloomB, vN).rgb * 0.75) * uBloomTint * uBloom;
  if (uSunAt.w > 0.0) { vec2 q = (vN - uSunAt.xy) * vec2(uRes.x / uRes.y, 1.0); float r = length(q); c += uSun * uSunAt.w * (0.05 * exp(-r * 2.6) + 0.10 * exp(-r * 9.0)); }
  // the curve, tints and grain of the race
  vec3 g = c * uExp; vec2 v = (vN - 0.5) * vec2(mix(1.0, uRes.x / uRes.y, 0.35), 1.0); g *= 1.0 - uVig * smoothstep(0.22, 0.95, dot(v, v) * 2.0); g = 0.18 * pow(max(g, 0.0) / 0.18, vec3(uContrast));
  g *= mix(uShadowTint, uLightTint, smoothstep(0.015, 0.55, lum(g))); g = max(mix(vec3(lum(g)), g, uSat), 0.0); g = max(flashFilmic(g), 0.0); g = mix(g * 12.92, 1.055 * pow(g, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), g));
  o = vec4(g + (h21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (1.6 / 255.0 + uGrain), 1.0);
}`;
