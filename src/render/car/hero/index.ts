/**
 * The car as one sees it close up: in the menus, in the garage, and later in the film. It has the skins and the measures of the race car
 * (shape.ts, front-wings.ts) but is built the way a real one is, out of parts that come off. Each of them is a mesh of its own, so
 * a screen can pull them apart, and each depends only on the slots of the garage it names: a new front wing is an entry in
 * front-wings.ts and nothing else.
 */
import { SLOTS, type Slot } from '../../../data/parts';
import { CAR } from '../../../sim/spec';
import { FRONT_WINGS } from '../front-wings';
import type { MeshData, V3 } from '../mesh';
import { Hero } from './builder';
import { front, rear } from './arms';
import { chassis, cockpit, driver } from './chassis';
import { airbox, cover, pod } from './cover';
import { floor } from './floor';
import { battery, cooling, engine } from './inside';
import { frontWing, nose } from './front';
import { rearWing, tail } from './rear';
import { Shade } from './shade';
import { brake } from './wheel';

/** number of the part in every slot */
export type Fit = Record<Slot, number>;
export const stockFit = (): Fit => Object.fromEntries(SLOTS.map((s) => [s, 0])) as Fit;

export type AssemblyId = 'nose' | 'frontWing' | 'chassis' | 'driver' | 'cockpit' | 'cover' | 'podL' | 'podR' | 'floor' | 'rearWing' | 'tail' | 'armFL' | 'armFR' | 'armRL' | 'armRR' | 'brakeFL' | 'brakeFR' | 'brakeRL' | 'brakeRR' | 'cooling' | 'battery' | 'engine';
export interface Assembly {
  id: AssemblyId;
  /** what it is called on the screen that takes the car apart */
  name: string;
  /** slots of the garage that change its shape */
  slots: Slot[];
  /** the way it comes off the car */
  pull: V3;
  /** behind the covers: only worth drawing when one of them is off */
  inner?: boolean;
  /** turns and tilts with this wheel (front left, front right, rear left, rear right) */
  hub?: 0 | 1 | 2 | 3;
  make(b: Hero, f: Fit): void;
}
/** middle of the front and the rear wheel on the left */
export const HUB: [V3, V3] = [[CAR.trackF / 2, .356, CAR.a], [CAR.trackR / 2, .356, -CAR.b]];
/** built on the left (1) or the right (-1) only */
const on = (s: 1 | -1, f: (b: Hero, k: Fit) => void) => (b: Hero, k: Fit) => { b.side = s; f(b, k); b.side = 1; };
export const ASSEMBLIES: readonly Assembly[] = [
  { id: 'nose', name: '노즈', slots: [], pull: [0, 0, 1], make: nose },
  { id: 'frontWing', name: '앞날개', slots: ['front'], pull: [0, -.15, 1], make: (b, f) => frontWing(b, FRONT_WINGS[f.front] ?? FRONT_WINGS[0]) },
  { id: 'chassis', name: '차체', slots: [], pull: [0, 0, 0], make: (b) => { chassis(b); airbox(b); } },
  { id: 'driver', name: '드라이버', slots: [], pull: [0, 1, 0], make: driver },
  { id: 'cockpit', name: '핸들', slots: [], pull: [0, 1, 0], make: cockpit },
  { id: 'cover', name: '엔진 커버', slots: ['engine', 'battery'], pull: [0, 1, 0], make: (b, f) => cover(b, f.engine, f.battery) },
  { id: 'podL', name: '왼쪽 사이드포드', slots: [], pull: [1, .1, 0], make: on(1, pod) },
  { id: 'podR', name: '오른쪽 사이드포드', slots: [], pull: [-1, .1, 0], make: on(-1, pod) },
  { id: 'floor', name: '바닥', slots: [], pull: [0, -1, 0], make: floor },
  { id: 'rearWing', name: '뒷날개', slots: ['rear'], pull: [0, .5, -1], make: (b, f) => rearWing(b, f.rear) },
  { id: 'tail', name: '충격 흡수 구조와 배기관', slots: ['engine'], pull: [0, 0, -1], make: (b, f) => tail(b, f.engine) },
  { id: 'armFL', name: '왼쪽 앞 서스펜션', slots: ['susp'], pull: [1, 0, .2], make: on(1, (b, f) => front(b, f.susp)) },
  { id: 'armFR', name: '오른쪽 앞 서스펜션', slots: ['susp'], pull: [-1, 0, .2], make: on(-1, (b, f) => front(b, f.susp)) },
  { id: 'armRL', name: '왼쪽 뒤 서스펜션', slots: ['susp'], pull: [1, 0, -.2], make: on(1, (b, f) => rear(b, f.susp)) },
  { id: 'armRR', name: '오른쪽 뒤 서스펜션', slots: ['susp'], pull: [-1, 0, -.2], make: on(-1, (b, f) => rear(b, f.susp)) },
  ...(['FL', 'FR', 'RL', 'RR'] as const).map((w, i): Assembly => ({ id: `brake${w}`, name: `${i % 2 ? '오른쪽' : '왼쪽'} ${i < 2 ? '앞' : '뒤'} 브레이크`, slots: ['brake'], pull: [i % 2 ? -1 : 1, 0, 0], hub: i as 0, make: on(i % 2 ? -1 : 1, (b, f) => brake(b, f.brake, i < 2 ? HUB[0] : HUB[1], i < 2 ? .15 : .19, i > 1)) })),
  { id: 'cooling', name: '라디에이터', slots: [], pull: [0, 0, 0], make: cooling },
  { id: 'battery', name: '배터리', slots: ['battery'], pull: [1, .3, 0], inner: true, make: on(1, (b, f) => battery(b, f.battery)) },
  { id: 'engine', name: '엔진', slots: ['engine'], pull: [0, 1, 0], inner: true, make: (b, f) => engine(b, f.engine) },
];

/** the wheels are no meshes of this list (hero/wheel.ts: one shape in front, one behind, all four turn). ShowroomCar.pose() takes them off */
export const WHEELS: readonly { name: string; pull: V3 }[] = [{ name: '왼쪽 앞바퀴', pull: [1, 0, 0] }, { name: '오른쪽 앞바퀴', pull: [-1, 0, 0] }, { name: '왼쪽 뒷바퀴', pull: [1, 0, 0] }, { name: '오른쪽 뒷바퀴', pull: [-1, 0, 0] }];

/** a mesh and the shade its modeller gave it */
interface Made { data: MeshData; own: Uint8Array }
/** all meshes of one car; asks for a part again when what is fitted in its slots changes */
export class HeroParts {
  private made = new Map<string, Made>(); private shade = new Shade(); private now = new Map<AssemblyId, string>();
  /** the meshes that are new since the last time, for this kit; `inside`: also what the covers hide */
  fit(f: Fit, inside = false): Map<AssemblyId, MeshData> {
    const fresh = ASSEMBLIES.filter((a) => (inside || !a.inner) && this.now.get(a.id) !== this.key(a, f)); if (!fresh.length) return new Map();
    for (const a of fresh) { const k = this.key(a, f); this.now.set(a.id, k); if (!this.made.has(k)) { const b = new Hero(); a.make(b, f); const data = b.build(), own = new Uint8Array(data.mat.length / 4); for (let i = 0; i < own.length; i++) own[i] = data.mat[i * 4 + 3]; this.made.set(k, { data, own }); } }
    const s = this.shade, of = (a: Assembly) => this.made.get(this.key(a, f))!;
    // the car as it stands, then what is under its covers with them off. Brakes sit in their wheels, they bring their own shade
    for (const inner of [false, true]) {
      const lit = fresh.filter((a) => !!a.inner === inner && a.hub === undefined); if (!lit.length) continue; s.clear();
      for (const a of ASSEMBLIES) if (a.hub === undefined && (inner ? a.inner || UNDER.has(a.id) : !a.inner)) s.add(of(a).data); if (!inner) { s.wheel(...HUB[0], .15, .36); s.wheel(...HUB[1], .19, .36); } s.done(); for (const a of lit) { const m = of(a); s.light(m.data, m.own); }
    }
    return new Map(fresh.map((a) => [a.id, of(a).data]));
  }
  private key(a: Assembly, f: Fit) { return a.id + a.slots.map((s) => '/' + f[s]).join(''); }
}
/** stays when the covers are off */
const UNDER = new Set<AssemblyId>(['chassis', 'floor', 'cooling']);
