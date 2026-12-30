import { add, cross, mix3, mul, norm, Kind, Part, sub, type MeshBuilder, type Surf, type V3 } from './mesh';
import type { Swatch } from './layout';

export const STEER_PIVOT: V3 = [0, .600, .735];
/** Column points at the driver. +X is the driver's left. */
export const STEER_AXIS = norm([0, .36, -1]);
export const wheelPoint = (x: number, y: number, d: number): V3 =>
  add(STEER_PIVOT, add([x, -STEER_AXIS[2]*y, STEER_AXIS[1]*y], mul(STEER_AXIS, d)));

const shoulder: V3 = [.124, .525, .235];
const wrist = wheelPoint(.123, -.010, .064);
const elbow: V3 = [.133, .441, .432];
const vector = (p: V3) => 'vec3(' + p.map(x => x.toFixed(7)).join(',') + ')';

// Both renderers use the same packed byte. 255 locks the glove to the rim.
// 0..120 runs from shoulder to elbow, 120..240 from elbow to wrist.
// Move the centres of the sleeve sections, then swing their cross sections
// (including normals) onto the new directions without flattening the cloth.
export const STEERING_GLSL = /* glsl */ `
vec3 swing(vec3 v, vec3 k, float inv) {
  vec3 d = cross(k, v);
  return v + d + cross(k, d)*inv;
}
void steerDriver(inout vec3 p, inout vec3 n, float turn, float weight) {
  const vec3 axis = ${vector(STEER_AXIS)}, pivot = ${vector(STEER_PIVOT)};
  if (weight > 0.99) {
    p = pivot + rotAx(p - pivot, axis, turn);
    n = rotAx(n, axis, turn);
    return;
  }
  vec3 mirror = vec3(sign(p.x), 1.0, 1.0);
  vec3 a = mirror*${vector(shoulder)}, b = mirror*${vector(elbow)}, c = mirror*${vector(wrist)};
  vec3 w = pivot + rotAx(c - pivot, axis, turn);
  // The elbow tucks in as the hand crosses the centreline. Its travel
  // downwards is limited by the seat, outwards by the cockpit wall.
  vec3 delta = w - c;
  float reach = -mirror.x*delta.x;
  vec3 e = b + vec3(0.28*delta.x, 0.31*delta.y + 0.34*reach, 0.42*delta.y + 0.24*reach);
  float t = weight * (255.0 / 120.0);
  vec3 rest = mix(a, b, min(t,1.0)) + (c-b)*max(t-1.0,0.0);
  vec3 pose = mix(a, e, min(t,1.0)) + (w-e)*max(t-1.0,0.0);
  float joint = smoothstep(0.78, 1.22, t);
  vec3 u = normalize(mix(b-a, c-b, joint)), v = normalize(mix(e-a, w-e, joint));
  vec3 k = cross(u,v);
  float inv = 1.0/(1.0+dot(u,v));
  float twist = -turn * 0.54 * smoothstep(1.0, 2.0, t);
  p = pose + rotAx(swing(p-rest, k, inv), v, twist);
  n = rotAx(swing(n, k, inv), v, twist);
}`;

type Paint = (s: Surf, c: Swatch, part: number) => void;
const cloth: Surf = { rough: .92, metal: 0, kind: Kind.Plain };

/** Rings along the arm, radius, diagonal gather and colour of the next band. */
const cut: [number,number,number,Swatch][] = [
  [0,.053,0,'primary'], [78,.048,0,'primary'], [106,.049,0,'primary'],
  [120,.046,0,'primary'], [135,.048,.005,'primary'], [151,.047,.007,'primary'],
  [159,.049,.009,'primary'], [165,.044,.008,'primary'], [172,.047,.005,'primary'],
  [185,.043,-.003,'primary'], [192,.046,-.005,'primary'], [198,.041,-.005,'primary'],
  [204,.044,-.002,'primary'], [210,.039,.002,'primary'], [215,.041,.003,'primary'],
  [219,.037,0,'black'], [221,.038,0,'accent'], [224,.038,0,'glove'],
  [229,.034,0,'black'], [231,.034,0,'black'], [236,.032,0,'glove'], [240,.029,0,'glove'],
];

export function sleeve(b: MeshBuilder, paint: Paint, hi: boolean) {
  const rings = hi ? cut : cut.filter(([t]) => [0,106,120,151,219,224,240].includes(t));
  const n = hi ? 12 : 6;
  const centres = rings.map(([t]) => t < 120 ? mix3(shoulder,elbow,t/120) : mix3(elbow,wrist,t/120-1));
  const sections = rings.map(([,r,fold],i) => {
    const tangent = norm(sub(centres[Math.min(i+1,rings.length-1)], centres[Math.max(0,i-1)]));
    const up = norm(cross(tangent,[1,0,0])), out = cross(up,tangent);
    return Array.from({length:n}, (_,j) => {
      const a = 2*Math.PI*j/n, x = Math.cos(a), y = Math.sin(a);
      return add(centres[i], add(mul(tangent,fold*(x-.45*y)), add(mul(out,r*.94*x),mul(up,r*y+fold*.32*x*y))));
    });
  });
  for (let i = 0; i+1 < rings.length; i++) {
    const stripe = hi && rings[i][0] < 219;
    const panel = (start: number, end: number, color: Swatch) => {
      paint(cloth,color,Part.Steer);
      b.grid(2,end-start+1,(q,j) => sections[i+q][(start+j)%n], {
        from: mix3(centres[i],centres[i+1],.5), group: 'sleeve', crease: 68,
        weight: q => rings[i+q][0]/255,
      });
    };
    if (stripe) {
      panel(0,1,'secondary');
      panel(1,2,'primary');
    }
    panel(stripe ? 2 : 0,n,rings[i][3]);
  }
}

export function glove(b: MeshBuilder, paint: Paint, hi: boolean) {
  const S = wheelPoint;
  paint(cloth,'glove',Part.Steer);
  // Heel of the hand surrounds the end of the cuff in every pose.
  b.tube([S(.123,-.010,.073),wrist,S(.126,-.004,.046),S(.132,.003,.031),S(.14,.003,.012)],
    hi ? 14 : 7, t => .028-.013*t, t => .029+.016*t, [1,0,0],{cap:true});
  if (!hi) return;
  // A knuckle pad and narrow contrasting piping follow the back of the hand.
  paint(cloth,'black',Part.Steer);
  b.tube([S(.133,-.024,.067),S(.139,.001,.061),S(.140,.025,.045),S(.139,.033,.027)],
    8,.011,.006,[1,0,0],{cap:true});
  paint(cloth,'secondary',Part.Steer);
  b.tube([S(.128,-.017,.073),S(.130,.003,.067),S(.130,.024,.051),S(.13,.037,.03)],
    5,.0024,.0024,[1,0,0]);
  for (let i = 0; i < 4; i++) {
    const y = .032-i*.020, x = .119-.003*(i-1)**2;
    paint(cloth,'glove',Part.Steer);
    b.tube([S(x+.016,y,.023),S(x+.033,y,.01),S(x+.028,y,-.009),S(x+.013,y,-.022)],
      8,.010,.012,[0,1,0]);
    paint(cloth,'black',Part.Steer);
    b.tube([S(x+.013,y,-.022),S(x-.004,y,-.025),S(x-.016,y,-.017)],
      6,.009,.009,[0,1,0],{cap:true});
  }
  // Opposing thumb lies on the inside of the handle, beside the buttons.
  paint(cloth,'glove',Part.Steer);
  b.tube([S(.118,.002,.047),S(.107,.020,.043),S(.099,.029,.037),S(.088,.032,.031),S(.082,.031,.029),S(.08,.031,.028)],
    9, t => .017-.014*t*t, t => .014-.011*t*t,[0,1,0],{cap:true});
  paint(cloth,'black',Part.Steer);
  b.tube([S(.11,.021,.055),S(.1,.031,.05),S(.09,.034,.041)],6,.002,.002,[0,1,0]);
}
