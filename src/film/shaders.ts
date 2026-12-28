/**
 * Five looks of one picture. Every shader knows all of them and shows, left of a slanted edge that runs across the screen, the next
 * one: `L(k)` is 1 where act k has already passed. uAct holds how far each edge has come (−0.3 not begun, 1.3 through).
 *   1 flat colours · 2 materials · 3 a road that mirrors · 4 sun, lamps, shadows · 5 the grade of the finished game
 */
import { FILMIC_GLSL } from '../render/engine/filmic';

const HEAD = /* glsl */ `#version 300 es
precision highp float; precision highp int;
uniform vec4 uAct; uniform vec2 uRes; uniform vec3 uCam; uniform float uTime, uNight, uRain;
uniform vec3 uZenith, uHaze, uHazeSun, uSun, uSunDir, uGround, uFlatSky; uniform float uExp;
float edgeAt(){ vec2 q = gl_FragCoord.xy / uRes; return q.x + (q.y - 0.5) * 0.2126 * uRes.y / uRes.x; }
vec4 acts(){ return smoothstep(vec4(-0.004), vec4(0.004), uAct - edgeAt()); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.03 + 7.1) * 0.27 + vn(p * 4.1 + 3.7) * 0.15 + vn(p * 8.3) * 0.08; }
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
/** light before the lamps come on: an overcast hour, so that night and dusk have a day to come from */
vec3 zen(float l4){ return mix(mix(uZenith, vec3(0.16, 0.21, 0.29), uNight), uZenith, l4); }
vec3 haz(float l4){ return mix(mix(uHaze, vec3(0.32, 0.36, 0.42), uNight), uHaze, l4); }
/** the air in one direction, without sun disc and hills; also what everything shiny mirrors */
vec3 air(vec3 d, float l4){
  float h = max(d.y, 0.0), a = max(dot(normalize(vec3(d.x, 0.0, d.z) + 1e-5), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
  vec3 low = mix(haz(l4), uHazeSun, pow(a, 5.0) * l4 * 0.9); return mix(low, zen(l4), 1.0 - exp(-h * 4.2));
}
`;

// ───────────────────────── the sky: a triangle behind everything
export const SKY_V = `#version 300 es
layout(location=0) in vec2 p; out vec2 vN; void main(){ vN = p; gl_Position = vec4(p, 0.99999, 1.0); }`;
export const SKY_F = HEAD + /* glsl */ `
in vec2 vN; out vec4 o; uniform vec3 uRx, uRy, uRz; uniform int uTheme; uniform float uMirror;
float hill(float a, float n, float s){ return vn(vec2(a * n, s)) * 0.6 + vn(vec2(a * n * 2.7, s + 9.0)) * 0.28 + vn(vec2(a * n * 7.0, s + 5.0)) * 0.12; }
void main(){
  vec4 l = acts(); vec3 d = normalize(uRx * vN.x + uRy * vN.y + uRz); d.y *= uMirror; float az = atan(d.x, d.z), y = d.y;
  vec3 c = mix(uFlatSky * 1.12, uFlatSky * 0.82, step(0.12, y)); c = mix(c, uFlatSky * 0.66, step(0.30, y));
  if (l.x > 0.0) {
    vec3 s = air(d, l.z); float k = 1.0 - smoothstep(0.02, 0.2, y);
    vec2 q = d.xz / (max(y, 0.02) + 0.16); float cl = smoothstep(0.50, 0.80, fbm(q * vec2(1.1, 1.6) + uTime * 0.01) + uRain * 0.25), lit = pow(max(dot(d, uSunDir), 0.0), 3.0);
    vec3 cc = mix(haz(l.z) * 1.5, uHazeSun * 1.25, lit * l.z); s = mix(s, cc, cl * (1.0 - k) * mix(0.62, 0.92, uRain) * smoothstep(0.0, 0.08, y));
    float sd = max(dot(d, uSunDir), 0.0); s += l.z * (1.0 - uRain) * uSun * (pow(sd, 1400.0) * 9.0 + pow(sd, 90.0) * 0.16 + pow(sd, 12.0) * 0.045) * (1.0 - 0.9 * step(0.5, uNight) * step(1.5, float(uTheme)) * step(float(uTheme), 2.5));
    c = mix(c, s, l.x);
  }
  // hills, headlands, or the skyline, in three layers of haze
  for (int i = 0; i < 3; i++) {
    float f = float(i), h; vec3 col; float win = 0.0;
    if (uTheme == 2) { float n = 26.0 + f * 17.0, id = floor(az * n), r = h21(vec2(id, f + 3.0)); h = (0.20 - f * 0.035) * r * r + 0.035; vec2 w = floor(vec2(az * n * 7.0, y * 260.0)); win = step(0.72, h21(w + f * 31.0)) * step(0.02, y); col = vec3(0.42, 0.45, 0.55); }
    else if (uTheme == 3) { h = (0.27 - f * 0.05) * pow(hill(az, 2.6 + f, f * 3.0 + 1.0), 1.7) + 0.012; col = mix(vec3(0.26, 0.36, 0.40), vec3(0.20, 0.33, 0.25), f * 0.5); if (i == 0) col = mix(col, vec3(0.93, 0.95, 0.98), smoothstep(0.55, 0.75, y / 0.16 + vn(vec2(az * 40.0, y * 90.0)) * 0.3)); }
    else if (uTheme == 4) { h = (0.10 - f * 0.018) * hill(az, 1.7 + f * 1.3, f * 5.0) + 0.004; col = mix(vec3(0.72, 0.53, 0.42), vec3(0.76, 0.58, 0.40), f * 0.5); }
    else { h = (0.13 - f * 0.022) * pow(hill(az, 2.1 + f, f * 4.0 + 2.0), 1.4) + 0.004; col = mix(vec3(0.44, 0.58, 0.62), vec3(0.35, 0.52, 0.38), f * 0.5); }
    float on = smoothstep(h + 0.0012, h - 0.0012, y); if (on <= 0.0 || y < -0.02) continue;
    vec3 fl = lin(col) * (0.8 + 0.2 * f), al = fl * (0.35 + 0.4 * f) * (zen(l.z) * 1.4 + haz(l.z) * 0.5 + uSun * 0.10 * l.z * (1.0 - uNight)); vec3 re = mix(al, haz(l.z), 0.62 - f * 0.2 + uRain * 0.25);
    re += win * l.z * vec3(1.0, 0.72, 0.42) * 0.11 * (0.4 + f * 0.3); c = mix(c, mix(fl + (uFlatSky - fl) * (0.45 - f * 0.15), re, l.x), on);
  }
  o = vec4(c, 1.0);
}`;

// ───────────────────────── everything that stands or lies in the world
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
export const WORLD_F = HEAD + /* glsl */ `
in vec3 vP; in vec2 vU; in vec3 vN; in vec4 vC; flat in ivec3 vK; in vec4 vClip; out vec4 o;
uniform sampler2D uRefl; uniform float uGloss, uShadow, uHw, uSpeed, uFar; uniform vec4 uPlane; uniform vec3 uKerbB, uLampCol; uniform vec4 uCar, uCar2; uniform vec2 uRearY; uniform vec2 uLamps; // spacing, strength
/** light of the lamps standing along the road, on something at (offset, distance) */
vec3 pools(float d, float s){ if (uLamps.y <= 0.0) return vec3(0.0); vec3 c = vec3(0.0); for (int e = 0; e < 2; e++) { float sg = e == 0 ? 1.0 : -1.0, k = mod(s + (e == 0 ? 0.0 : -uLamps.x * 0.5) + uLamps.x * 0.5 - 10.0 + 470.0, uLamps.x) - uLamps.x * 0.5, x = d - sg * uHw * 0.86; c += exp(-(k * k * 0.012 + x * x * 0.022)); } return c * uLampCol * uLamps.y; }
/** a car (middle, tail) keeps the light off the road right below it, and its rear lamp glows on it */
vec3 under(vec3 m, vec3 alb, vec4 car, float l4){ vec2 f = (car.xy - car.zw) / 3.1, e = vP.xz - car.xy, z = vec2(e.x * f.y - e.y * f.x, dot(e, f)); vec2 b = max(abs(z - vec2(0.0, 0.25)) - vec2(0.55, 2.1), 0.0); m *= 1.0 - 0.82 * exp(-dot(b, b) * 5.5); vec3 q = vP - vec3(car.z, uRearY.x + 0.35, car.w); return m + alb * vec3(1.0, 0.05, 0.02) * 1.6 * l4 * exp(-dot(q, q) * 0.35) * (0.35 + uNight); }
void main(){
  if (dot(uPlane.xyz, vP) + uPlane.w < -0.02) discard;
  vec4 l = acts();
  if (uShadow > 0.5) { if (l.z < 0.5) discard; o = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - uNight * 0.6) * (1.0 - uRain) * exp(-distance(vP, uCam) * 0.0035)); return; }
  int k = vK.x; float seed = float(vK.y) / 255.0, glow = float(vK.z) / 255.0;
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN), alb = lin(vC.rgb);
  if (dot(N, V) < 0.0 && k != 0 && k != 2) N = -N;
  // ── act one: plain shapes, one colour and three tones
  vec3 f = alb; bool road = k == 0;
  if (road) { f = vec3(0.115, 0.125, 0.15); float a = abs(vU.x); f = mix(f, vec3(0.78), step(uHw - 0.28, a) * step(a, uHw - 0.08)); float cl = step(a, 0.09) * step(fract(vU.y / 12.0), 0.42); f = mix(f, vec3(0.42), cl); }
  else if (k == 1) f = mix(alb, uKerbB, step(0.5, fract(vU.x / 4.0)));
  else if (k == 2) f = alb * 1.25; else if (k == 4) f = alb * 0.9;
  float tone = k <= 4 ? 1.0 : N.y > 0.55 ? 1.12 : dot(N, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))) > 0.1 ? 0.92 : 0.60; f *= tone; if (k == 9) f = alb * (0.85 + 0.15 * tone);
  f = mix(f, uFlatSky * 1.05, clamp(1.0 - exp(-dist * 0.0016), 0.0, 0.92));
  vec3 c = f;
  if (l.x > 0.0) {
    // ── act two: what the shapes are made of
    float fw = max(fwidth(vU.x), fwidth(vU.y)), rough = 0.9, spec = 0.04, ao = 1.0; vec3 em = vec3(0.0); float dRoad = 0.0;
    if (k <= 4) {
      vec2 st = vec2(vU.x * 9.0, vU.y * mix(9.0, 0.7, clamp(uSpeed / 40.0, 0.0, 1.0))); float fine = 1.0 - smoothstep(6.0, 60.0, dist), g = mix(0.5, vn(st) * 0.6 + vn(st * 2.7) * 0.4, fine), m = fbm(vU * vec2(0.35, 0.06));
      if (road) {
        float a = abs(vU.x), lx = vU.x - (vC.a - 0.5) * 24.0; float rub = exp(-pow(abs(lx) - 0.78, 2.0) * 2.4) * 0.55 + exp(-lx * lx * 0.22) * 0.25;
        alb = vec3(0.105, 0.108, 0.113) * (0.72 + 0.5 * g + 0.3 * (m - 0.5)) * (1.0 - 0.52 * rub); float edge = smoothstep(uHw - 0.29, uHw - 0.27, a) * smoothstep(uHw - 0.07, uHw - 0.09, a); alb = mix(alb, vec3(0.62) * (0.8 + 0.3 * g), edge); rough = mix(0.62, 0.45, rub); spec = 0.05; dRoad = 1.0 - edge * 0.4;
      } else if (k == 1) { float e = 0.02 + fwidth(vU.x) * 0.25; float b = fract(vU.x / 4.0), w = smoothstep(0.5 - e, 0.5 + e, b) - smoothstep(1.0 - e, 1.0, b); alb = mix(alb, uKerbB, w) * (0.75 + 0.35 * g) * (0.8 + 0.2 * m); rough = 0.5; }
      else if (k == 2) { float a = vn(vP.xz * 0.6) * fine + 0.5 * (1.0 - fine), b = fbm(vP.xz * 0.05); alb = alb * (0.55 + 0.42 * a + 0.55 * b); alb = mix(alb, alb * vec3(1.25, 1.08, 0.7), smoothstep(0.45, 0.75, b) * 0.6); }
      else if (k == 3) { float a = vn(vP.xz * 5.0); alb *= 0.7 + 0.5 * mix(0.5, a, fine); }
      else alb *= 0.75 + 0.35 * g + 0.2 * (m - 0.5);
    }
    else if (k == 5) { float seam = smoothstep(0.03, 0.0, abs(fract(vU.x / 2.5) - 0.5) * 2.5 - 1.21); alb *= (1.0 - 0.35 * seam * exp(-fw * 8.0)) * mix(0.68, 1.0, smoothstep(0.0, 0.5, vU.y)) * (0.86 + 0.2 * vn(vU * vec2(0.7, 3.0))); rough = 0.45; float sl = fract(vU.x / 10.0 * 3.0 + vU.y * 0.35 + seed); alb = mix(alb, alb * 0.55, step(0.72, seed) * step(0.6, sl)); }
    else if (k == 6) {
      vec2 g = seed < 0.5 ? vec2(3.1, 3.4) : vec2(3.4, 2.9), q = vU / g, id = floor(q), w = fract(q); float a = 1.0 - smoothstep(0.25, 0.7, fw / 3.0);
      float win = smoothstep(0.18, 0.22, w.x) * smoothstep(0.82, 0.78, w.x) * smoothstep(0.24, 0.28, w.y) * smoothstep(0.84, 0.80, w.y) * step(0.5, id.y + step(0.5, seed)); win = mix(0.34, win, a);
      float on = step(seed < 0.5 ? 0.52 : 0.6, h21(id + floor(seed * 90.0))); vec3 gl = mix(alb * 0.18, air(reflect(-V, N), l.z) * 0.55, 0.65);
      alb *= 0.82 + 0.25 * fbm(vU * 0.6); alb = mix(alb, vec3(0.0), win); em += gl * win; em += win * on * l.z * uNight * mix(vec3(1.0, 0.62, 0.30), vec3(0.75, 0.85, 1.0), step(0.84, h21(id + 5.0))) * 0.75; ao = mix(0.45, 1.0, smoothstep(0.0, 5.0, vU.y));
    }
    else if (k == 7) { float tile = 0.5 + 0.5 * sin(vU.x * 16.0); alb *= mix(0.86, 0.62 + 0.5 * tile, exp(-fw * 7.0)) * (0.8 + 0.4 * vn(vU * 1.3)); rough = 0.7; }
    else if (k == 8) {
      vec2 q = vec2(atan(N.x, N.z) * 7.0, vP.y * 2.2); float a = vn(q + seed * 40.0), b = vn(vP.xz * 2.6 + vP.y * 3.1), rim = max(dot(N, V), 0.0); float hang = glow > 0.4 ? 1.0 : 0.0; if (hang > 0.5) { a = vn(vec2(vU.x * 60.0, vU.y * 1.6)); if (a < (1.0 - vU.y) * 0.75 * exp(-dist * 0.006) + 0.12) discard; }
      else if (rim < a * 0.42 * exp(-dist * 0.004)) discard; alb *= 0.42 + 0.95 * a * b + 0.35 * max(N.y, 0.0); ao = 0.6 + 0.4 * max(N.y, 0.0); em += alb * uSun * 0.10 * pow(max(dot(-V, uSunDir), 0.0), 3.0) * l.z; glow = 0.0;
    }
    else if (k == 9) { float pat = 1.0; if (abs(glow - 0.42) < 0.01) { vec2 q = vU / vec2(2.3, 1.0), w = fract(q), id = floor(q); float fr = smoothstep(0.03, 0.05, w.x) * smoothstep(0.97, 0.95, w.x), sh = vn(vec2(vU.x * 1.7, floor(vU.y * 2.2) * 5.0)), r = h21(id.xx + 3.0); pat = mix(0.06, (0.16 + 0.5 * sh * sh) * mix(0.35, 1.0, r), fr); alb *= mix(vec3(1.0), vec3(1.0, 0.82, 0.62), r); } em += alb * glow * mix(0.25, uNight > 0.3 ? 3.4 : 1.0, l.z) * pat; alb *= 0.7; }
    else if (k == 10) { vec2 q = vU * vec2(1.9, 1.35), id = floor(q), w = fract(q) - 0.5; float r = h21(id + seed * 77.0), a = exp(-fw * 1.6), man = smoothstep(0.42, 0.30, length(w * vec2(1.0, 0.8))); vec3 cl = mix(alb * 1.2, mix(vec3(0.85), vec3(0.75, 0.10, 0.06), step(0.78, r)), step(0.45, r)); alb = mix(alb * 0.7, mix(vec3(0.05, 0.055, 0.07), cl * (0.5 + 0.7 * r), man), a); }
    else if (k == 11) { vec2 q = vP.xz; vec2 w = vec2(vn(q * 0.35 + uTime * 0.5) - 0.5, vn(q.yx * 0.31 - uTime * 0.4) - 0.5) * 0.22 * exp(-dist * 0.004); vec3 n = normalize(vec3(w.x, 1.0, w.y)); float F = 0.03 + 0.97 * pow(1.0 - max(dot(n, V), 0.0), 5.0); vec3 R = reflect(-V, n); R.y = abs(R.y); em += air(R, l.z) * F * mix(1.0, 1.25, l.y) + l.z * uSun * pow(max(dot(R, uSunDir), 0.0), 220.0) * 2.2 * (1.0 - uNight); alb *= 0.22 * (1.0 - F); rough = 0.1; }
    else alb *= 0.8 + 0.3 * vn(vP.xz * 1.4 + vP.y * 2.0);
    vec3 up = zen(l.z) * 1.15 + haz(l.z) * 0.55, amb = mix(uGround * 0.9 + haz(l.z) * 0.22, up, N.y * 0.5 + 0.5) * mix(1.5, 1.0, l.z), pl = pools(k <= 4 ? vU.x : uHw * 1.25, k <= 4 ? vU.y : vU.x) * l.z;
    if (k == 2 || k > 5) pl = uLampCol * uLamps.y * 0.10 * l.z * exp(-max(vP.y - uCam.y, 0.0) * 0.06);
    float nl = max(dot(N, uSunDir), 0.0); vec3 m = alb * (amb * ao + uSun * nl * 0.318 * l.z * (1.0 - uNight * 0.65) + pl) + em;
    vec3 R = reflect(-V, N); float ndv = max(dot(N, V), 0.0), fr = spec + (1.0 - spec) * pow(1.0 - ndv, 5.0); if (k != 11 && k != 8 && k != 6) m += air(vec3(R.x, abs(R.y), R.z), l.z) * fr * (1.0 - rough) * (1.0 - rough) * 0.8;
    // the car keeps the light off the road right below it, and its lamp glows on it
    if (k <= 4) { m = under(m, alb, uCar, l.z); if (uRearY.y > 0.5) m = under(m, alb, uCar2, l.z); }
    // ── act three: the road becomes a mirror, whole in the puddles, drawn out everywhere else
    if (l.y > 0.0 && dRoad > 0.0 && uGloss > 0.0) {
      vec2 sp = vClip.xy / vClip.w * 0.5 + 0.5; float pud = smoothstep(0.50, 0.68, fbm(vec2(vU.x * 0.16 + 4.0, vU.y * 0.045))), rip = mix(1.0, 0.16, pud) * (0.5 + 0.35 * uRain);
      vec2 w = vec2(vn(vU * vec2(5.0, 1.6)) - 0.5, vn(vU * vec2(4.0, 1.2) + 9.0) - 0.5) * rip * 0.055 * exp(-dist * 0.012); float ln = mix(0.055, 0.010, pud) * exp(-dist * 0.010); vec3 rf = vec3(0.0); float ws = 0.0;
      for (int i = 0; i < 6; i++) { float t = (float(i) + h21(gl_FragCoord.xy + float(i))) / 6.0 - 0.35, a = 1.0 - abs(t) * 0.8; rf += min(textureLod(uRefl, clamp(sp + w + vec2(w.y * t * 0.4, t * ln), 0.002, 0.998), 0.0).rgb, vec3(5.0)) * a; ws += a; } rf /= ws;
      float F = mix(0.10, 0.17, pud) + 0.83 * pow(1.0 - ndv, 3.2); float wet = uGloss * l.y * dRoad; m = m * mix(1.0, mix(0.62, 0.38, pud), wet) + rf * F * wet * mix(0.85, 1.05, pud);
    }
    float fg = 1.0 - exp(-dist * uFar); m = mix(m, air(-V * vec3(1.0, 0.0, 1.0) + vec3(0.0, 0.03, 0.0), l.z) , fg);
    c = mix(c, m, l.x);
  }
  o = vec4(c, 1.0);
}`;

// ───────────────────────── the car: body and wheels from the game's own meshes and paint
export const CAR_V = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 p; layout(location=1) in vec4 n; layout(location=2) in vec4 uv; layout(location=3) in vec4 mat; layout(location=4) in vec4 part;
uniform mat4 uVP, uM; uniform vec4 uSpin; uniform float uSeat, uShadow, uWheel; uniform vec3 uSunDir; uniform vec4 uGroundP;
out vec3 vP; out vec3 vN; out vec2 vU; out vec4 vM; out vec3 vO;
void main(){
  vec3 q = p, m = n.xyz; float pt = floor(part.x * 255.0 + 0.5);
  if (uWheel > 0.5 && part.x > 0.5) { if (pt == 254.0) q.x -= 0.028 * smoothstep(0.35, 0.9, uSpin.y); float c = cos(uSpin.x), s = sin(uSpin.x); vO = q; q.yz = vec2(c * q.y - s * q.z, s * q.y + c * q.z); m.yz = vec2(c * m.y - s * m.z, s * m.y + c * m.z); } else vO = q;
  vec4 w = uM * vec4(q, 1.0); if (uShadow > 0.5) { float h = dot(uGroundP.xyz, w.xyz) + uGroundP.w; w.xyz -= uSunDir * h / max(dot(uSunDir, uGroundP.xyz), 0.12); w.y += 0.03; }
  vP = w.xyz; vN = mat3(uM) * m; vU = mix(uv.xy, uv.zw, uSeat); vM = mat; gl_Position = uVP * w;
}`;
export const CAR_F = HEAD + /* glsl */ `
in vec3 vP; in vec3 vN; in vec2 vU; in vec4 vM; in vec3 vO; out vec4 o;
uniform sampler2D uLivery; uniform vec4 uFinish, uRoadS; uniform float uWheel, uShadow, uHw; uniform vec4 uSpin, uPlane; uniform vec3 uBand, uAccent, uFlatA, uLampCol, uAlong; uniform vec2 uLamps;
void main(){
  if (dot(uPlane.xyz, vP) + uPlane.w < -0.02) discard;
  vec4 l = acts(); if (uShadow > 0.5) { if (l.z < 0.5) discard; o = vec4(0.0, 0.0, 0.0, 0.62 * (1.0 - uNight * 0.6) * (1.0 - uRain)); return; }
  float kind = floor(vM.z * 255.0 + 0.5), rough = vM.x, metal = vM.y, ao = vM.w, coat = 0.0; vec3 alb, em = vec3(0.0), fl, V = normalize(uCam - vP), N = normalize(vN); if (dot(N, V) < 0.0) N = normalize(N - 2.0 * dot(N, V) * V * 0.5);
  if (uWheel > 0.5) {
    float r = length(vO.yz);
    if (kind <= 1.0) { alb = vec3(0.020); float band = smoothstep(0.262, 0.266, r) * smoothstep(0.322, 0.318, r) * step(0.5, kind) * step(0.0, vO.x); float a = atan(vO.y, vO.z), gap = mix(smoothstep(0.62, 0.66, abs(cos(a))), 0.72, uSpin.y); alb = mix(alb, uBand, band * gap * 0.9); rough = kind < 0.5 ? 0.62 : 0.8; fl = mix(vec3(0.035, 0.038, 0.045), uBand, band); }
    else if (kind == 2.0) { alb = vec3(0.13); metal = 0.7; rough = 0.34; float lip = smoothstep(0.222, 0.226, r); alb = mix(alb * mix(0.45, 0.7, vn(vec2(atan(vO.y, vO.z) * 3.0, r * 40.0)) ), vec3(0.4), lip); alb = mix(alb, uAccent, smoothstep(0.2265, 0.228, r) * smoothstep(0.232, 0.2305, r)); fl = vec3(0.16); }
    else if (kind == 5.0) { alb = uAccent * 0.9; fl = uAccent; } else { alb = vec3(0.03); fl = vec3(0.04); }
  } else {
    alb = kind > 2.5 && kind < 7.5 ? vec3(0.012) : texture(uLivery, vU).rgb; vec3 flat3 = textureLod(uLivery, vU, 5.0).rgb;
    // flat act: one team colour, one dark one
    float lum = dot(flat3, vec3(0.3, 0.6, 0.1)), dark = 1.0 - smoothstep(0.018, 0.03, lum); if (kind != 0.0 && kind != 8.0) dark = 1.0; fl = mix(mix(uFlatA, flat3, 0.35), vec3(0.045, 0.05, 0.06), dark);
    float li = dot(alb, vec3(0.3, 0.6, 0.1)), bare = 1.0 - smoothstep(0.0048, 0.0070, li); if (kind == 0.0 || kind == 8.0) { float own = step(0.02, abs(vM.x - 0.30)); rough = mix(mix(uFinish.x, vM.x, own), 0.44, bare); metal = mix(uFinish.y * (1.0 - own), 0.0, bare); coat = uFinish.z * (1.0 - bare); if (bare > 0.5) kind = 1.0; }
    if (kind == 4.0) { vec2 q = abs(fract(vO.xy * vec2(110.0, 95.0)) - 0.5); float led = 1.0 - smoothstep(0.26, 0.42, length(q)); em = vec3(1.0, 0.03, 0.02) * (0.5 + 0.5 * step(0.4, fract(uTime * 3.0))) * (2.0 + 9.0 * led) * l.z; alb = vec3(0.09, 0.004, 0.004); fl = vec3(0.6, 0.03, 0.02); }
    else if (kind == 7.0) { alb = vec3(0.004); ao *= 0.25; } else if (kind == 3.0) { alb = vec3(0.01); rough = 0.05; coat = 1.0; }
  }
  vec3 Nf = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(Nf, V) < 0.0) Nf = -Nf;
  float tone = Nf.y > 0.5 ? 1.12 : dot(Nf, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))) > 0.15 ? 0.86 : 0.56; vec3 c = fl * tone;
  if (l.x > 0.0) {
    vec3 R = reflect(-V, N); float ndv = max(dot(N, V), 0.0), fr = pow(1.0 - ndv, 5.0), so = clamp(ao * 1.1, 0.0, 1.0);
    vec3 up = zen(l.z) * 1.15 + haz(l.z) * 0.55, amb = mix(uGround + haz(l.z) * 0.10, up, N.y * 0.5 + 0.5) * mix(1.4, 1.0, l.z), F0 = mix(vec3(0.04), alb, metal);
    // what the paint sees: sky above, road below, blurred by its roughness
    vec3 skyR = air(normalize(vec3(R.x, max(R.y, 0.02) + rough * 0.3, R.z)), l.z), road = vec3(0.10) * up * 0.7; float hz = smoothstep(-0.05 - rough * 0.6, 0.08 + rough * 0.6, R.y); vec3 env = mix(road, skyR, hz), envC = mix(road, air(vec3(R.x, max(R.y, 0.0), R.z), l.z), smoothstep(-0.03, 0.05, R.y));
    vec3 H = normalize(V + uSunDir); float nl = max(dot(N, uSunDir), 0.0), nh = max(dot(N, H), 0.0), a2 = pow(max(rough, 0.08), 4.0), D = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)); vec3 S = uSun * l.z * (1.0 - uNight * 0.55);
    vec3 m = alb * (1.0 - metal) * (amb * ao + S * nl * 0.318 * mix(1.0, ao, 0.35)) + env * (F0 + (1.0 - F0) * fr * (1.0 - rough)) * so * mix(1.0, 0.55, rough) + S * nl * D * 0.25 * mix(vec3(0.04), alb, metal);
    m += coat * (0.045 + 0.955 * fr) * (envC * 1.15 + S * nl * 0.25 * (0.0006 / (3.1416 * pow(nh * nh * (0.0006 - 1.0) + 1.0, 2.0)))) * so;
    // lamps slide over the lacquer as the car runs below them
    if (uLamps.y > 0.0 && l.z > 0.0) {
      vec3 T = uAlong, B = vec3(T.z, 0.0, -T.x); vec3 r = vec3(dot(R, B), R.y, dot(R, T)), q = vec3(dot(vP - uRoadS.xyz, B), 0.0, dot(vP - uRoadS.xyz, T)); vec3 ls = vec3(0.0);
      if (r.y > 0.02) { float t = 8.0 / r.y, px = uRoadS.w + q.x + r.x * t, pz = q.z + r.z * t; for (int e = 0; e < 2; e++) { float sg = e == 0 ? 1.0 : -1.0, k = mod(uSpin.z + pz + (e == 0 ? 0.0 : -uLamps.x * 0.5) + uLamps.x * 0.5 + 460.0, uLamps.x) - uLamps.x * 0.5, x = px - sg * uHw * 0.86; float w = 0.7 + rough * 5.0; ls += exp(-(k * k * 0.25 + x * x * 0.10) / (w * w)) / w; } }
      m += ls * uLampCol * uLamps.y * l.z * (coat * (0.05 + 0.95 * fr) * 9.0 + F0 * 5.0) * so;
      float below = 0.0; for (int e = 0; e < 2; e++) { float k = mod(uSpin.z + q.z + (e == 0 ? 0.0 : -uLamps.x * 0.5) + uLamps.x * 0.5 + 460.0, uLamps.x) - uLamps.x * 0.5; below += exp(-k * k * 0.02); } m += alb * (1.0 - metal) * uLampCol * uLamps.y * below * 0.30 * (0.25 + 0.75 * max(N.y, 0.0)) * ao * l.z;
    }
    c = mix(c, m + em, l.x);
  }
  o = vec4(c, 1.0);
}`;

// ───────────────────────── light in the air: halos, cones under the lamps, spray
export const GLOW_V = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec2 q; layout(location=1) in vec4 at; layout(location=2) in vec4 tint;
uniform mat4 uVP; uniform vec3 uRight, uUp, uCam; out vec2 vQ; out vec4 vT; out float vFade;
void main(){ vec3 p = at.xyz; float s = at.w; vQ = q; vT = tint;
  if (tint.a > 1.5) p += uRight * q.x * s + uUp * q.y * s; else if (tint.a > 0.5 && gl_InstanceID % 2 == 1) p += uRight * q.x * s * 0.95 + vec3(0.0, (q.y - 1.0) * 4.6, 0.0); else p += (uRight * q.x + uUp * q.y) * s * 0.5;
  if (tint.a > 0.5 && tint.a < 1.5 && gl_InstanceID % 2 == 1) vT.a = 3.0; float d = distance(uCam, at.xyz); vFade = smoothstep(2.0, 9.0, d) * exp(-d * 0.0022); gl_Position = uVP * vec4(p, 1.0); }`;
export const GLOW_F = HEAD + /* glsl */ `
in vec2 vQ; in vec4 vT; in float vFade; out vec4 o; uniform float uMist;
void main(){ vec4 l = acts(); if (l.z <= 0.0) discard; float a;
  if (vT.a > 2.5) { float y = 1.0 - (vQ.y * 0.5 + 0.5), w = 0.10 + 0.9 * y; a = exp(-pow(vQ.x / w, 2.0) * 3.5) * exp(-y * 1.7) * 0.10 * uMist * smoothstep(1.0, 0.8, y); } else { float r = length(vQ); a = exp(-r * r * 26.0) * 1.6 + pow(max(1.0 - r, 0.0), 3.0) * 0.16 * (0.35 + uMist); }
  o = vec4(vT.rgb * a * vFade * l.z * mix(0.4, 1.0, max(uNight, uMist)), 0.0); }`;

// ───────────────────────── the lens
export const FS_V = `#version 300 es
layout(location=0) in vec2 p; out vec2 vN; void main(){ vN = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
export const BLUR_F = /* glsl */ `#version 300 es
precision highp float; in vec2 vN; out vec4 o; uniform sampler2D uSrc; uniform vec2 uDir; uniform float uCut;
void main(){ vec3 c = vec3(0.0); float w = 0.0; for (int i = -5; i <= 5; i++) { float f = float(i), g = exp(-f * f * 0.09); vec3 s = min(texture(uSrc, vN + uDir * f).rgb, vec3(12.0)); if (uCut > 0.0) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(uCut * 0.55, uCut * 1.6, l); } c += s * g; w += g; } o = vec4(c / w, 1.0); }`;
export const COMP_F = HEAD + FILMIC_GLSL + /* glsl */ `
in vec2 vN; out vec4 o; uniform sampler2D uSrc, uBloomA, uBloomB; uniform float uBloom, uSat, uContrast, uVig, uGrain, uSpeed, uFrom; uniform vec3 uShadowTint, uLightTint, uBloomTint; uniform vec4 uSunAt; uniform vec2 uFocus;
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float rain(vec2 q, float s, float v){ q *= vec2(s, s * 0.16); q.y += uTime * v; q.x += q.y * 0.06; vec2 i = floor(q), f = fract(q); float r = h21(i); return step(0.86, r) * smoothstep(0.5, 0.0, abs(f.x - 0.5) * 7.0) * smoothstep(0.0, 0.25, f.y) * smoothstep(1.0, 0.4, f.y); }
void main(){
  vec4 l = acts(); vec3 c = texture(uSrc, vN).rgb;
  // speed: only the rim of the picture is drawn out, the car stays sharp
  vec2 d = vN - uFocus; float rim = smoothstep(0.24, 0.66, length(d * vec2(uRes.x / uRes.y, 1.0) * 0.62)) * uSpeed * l.w; if (rim > 0.01) { vec3 s = c; for (int i = 1; i < 7; i++) s += texture(uSrc, vN - d * rim * 0.075 * (float(i) + h21(gl_FragCoord.xy) - 0.5) / 6.0).rgb; c = s / 7.0; }
  vec3 b = texture(uBloomA, vN).rgb * 0.55 + texture(uBloomB, vN).rgb * 0.75; c += b * uBloomTint * uBloom * l.z;
  if (uSunAt.w > 0.0) { vec2 q = (vN - uSunAt.xy) * vec2(uRes.x / uRes.y, 1.0); float r = length(q); c += uSun * l.z * uSunAt.w * (0.05 * exp(-r * 2.6) + 0.10 * exp(-r * 9.0)); }
  if (uRain > 0.1) c += vec3(0.55, 0.62, 0.7) * (haz(l.z) + 0.05) * (rain(vN * vec2(uRes.x / uRes.y, 1.0), 46.0, 5.0) + 0.6 * rain(vN * vec2(uRes.x / uRes.y, 1.0) + 3.1, 78.0, 7.0)) * 0.5 * l.y;
  // plain picture: straight to the screen with a soft top. Graded: the curve, tints and grain of the race
  vec3 p = c * mix(1.0, uExp, l.x); p = mix(p, 1.0 - exp(-p * 1.12), l.x * 0.85); p = pow(clamp(p, 0.0, 1.0), vec3(1.0 / 2.2));
  if (l.w > 0.0) {
    vec3 g = c * uExp; vec2 v = (vN - 0.5) * vec2(mix(1.0, uRes.x / uRes.y, 0.35), 1.0); g *= 1.0 - uVig * smoothstep(0.22, 0.95, dot(v, v) * 2.0); g = 0.18 * pow(max(g, 0.0) / 0.18, vec3(uContrast));
    g *= mix(uShadowTint, uLightTint, smoothstep(0.015, 0.55, lum(g))); g = max(mix(vec3(lum(g)), g, uSat), 0.0); g = max(flashFilmic(g), 0.0); g = mix(g * 12.92, 1.055 * pow(g, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), g));
    g += (h21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * (1.6 / 255.0 + uGrain); p = mix(p, g, l.w);
  }
  // the edge itself: a thin line of light with a red skirt
  float e = edgeAt(); for (int i = 0; i < 4; i++) { float a = uAct[i]; if (a > -0.02 && a < 1.2) { float x = (a - e) * uRes.x / uRes.y; p += vec3(1.0, 0.96, 0.9) * smoothstep(0.0045, 0.0, abs(x)) + vec3(1.0, 0.24, 0.08) * 0.42 * exp(-max(x, 0.0) * 26.0) * step(0.0, x); } }
  o = vec4(mix(p, vec3(0.0), uFrom), 1.0);
}`;
