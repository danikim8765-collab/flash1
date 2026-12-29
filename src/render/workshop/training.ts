import * as THREE from 'three';
import type { QualityTier, TeamDef } from '../../core/types';
import { keys, levelsOf, tierColor, total, type Potential, type Skill } from '../../data/potential';
import { wheelData, wheelTextures } from '../car/assets';
import { PitCrew } from '../car/crew';
import { toGeometry, wheelMaterial } from '../car/material';
import type { ShowroomCar } from '../car/showroom';
import type { Shot, ShotRig } from '../shot';
import { displays, panel } from './displays';
import { Kit, S } from './kit';
import { roomGeometry, shopMaterial } from './set';
import { movingSled, station } from './stations';

export interface Visit { levels: Potential; focus: Skill | null; upgrade: boolean }
export const overview: Shot = { az: .74, el: .15, r: 8.32, fov: 48, tx: 0, ty: .69, tz: 0, x: -.025, y: .36 };
// Local +Z looks into the central aisle. Both the equipment and its shot use the same anchor.
const left = Math.PI / 2;
const bays: Record<Skill, [number, number, number]> = {
  warm: [-5.66, 4.28, left], wear: [-5.66, 1.26, left], mistake: [-5.66, -1.48, left], chase: [-5.66,-3.88,left],
  wake: [-4.02,-5.55,0], wing: [-1.56,-5.55,0], sponsor: [1.04,-5.55,0], rescue: [3.52,-4.24,-.42],
  defence: [5.66,-3.19,-left], rain: [5.66,-.53,-left], strength: [5.66,2.12,-left], start: [5.66,4.76,-left],
  crew: [0,0,0],
};
function framing(key: Skill | null, level: number, close: boolean): Shot {
  if (!key) return overview;
  if (key === 'crew' && close && level % 3) {
    return { ...overview, az: 1.22, el: .72, r: 2.6, tx: 1.93, tz: 0, ty: .12 };
  }
  if (key === 'crew') return close ? { ...overview, az: 1.05, el: .38, r: 4.2, tx: 1.56, tz: 1.82, ty: .59 }
    : { ...overview, r: 8.6, el: .17 };
  const [tx,tz,yaw] = bays[key];
  const low = key === 'wing' && level >= 3 && level < 6;
  const ty = low ? .48 : key === 'sponsor' || key === 'defence' ? 1.51 : key === 'rescue' ? 1.05 : 1.29;
  return { ...overview, tx, tz, ty, y: .185, az: yaw + (key === 'rescue' || key === 'start' ? -.59 : .18),
    el: low ? .64 : key === 'rescue' || key === 'start' ? .34 : .235,
    r: close ? (low ? 2.47 : 4.35) : low ? 3.96 : 5.86 };
}

function wheels(tier: QualityTier) {
  const textures = wheelTextures(tier === 'low' ? 'medium' : 'high');
  const g = toGeometry(wheelData(1)), material = wheelMaterial({ uWheel: { value: textures.map }, uWheelAvg: { value: textures.avg } });
  const mesh = new THREE.InstancedMesh(g, material, 8);
  const channel = (key: string) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(32),4);
    g.setAttribute(key, a); return a;
  };
  const a = channel('iA'), b = channel('iB'), c = channel('iC');
  for (let i = 0; i < 8; i++) {
    const col = new THREE.Color(['#ff3926','#ffd232','#eeeeee','#14b653','#2a8cff'][i%5]);
    const column = i < 4 ? i : [1,2,0,3][i-4];
    mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(-left).setPosition((column-1.5)*.72, .476 + Math.floor(i/4)*.814, 0));
    a.setXYZW(i,i*1.6,0,0,.04); b.setXYZW(i,col.r,col.g,col.b,i===4?1:i===3?.5:0); c.setXYZW(i,.6,.61,.64,0);
  }
  // Bound all eight slots before hiding any.
  mesh.computeBoundingSphere();
  return mesh;
}

/** Floor contact shadows in one batch, including the mechanics' feet. */
function shadows() {
  return new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-left), new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader: 'varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 p; void main(){gl_FragColor=vec4(0.,0.,0.,.7*(1.-smoothstep(.2,1.,length(p))));}',
  }), 32);
}
/** A short scan across the equipment, with an extra pair of expanding rings on delivery. */
function reveal() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6,4.6), new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, accent: { value: new THREE.Color() }, big: { value: 0 } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
    vertexShader: 'varying vec2 p; void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p; uniform float t, big; uniform vec3 accent;
      void main(){
        float d=length(p), f=1.-smoothstep(.0,1.,t);
        float ray=exp(-55.*abs(p.y-t*1.4+.52))*(1.-smoothstep(.26,.7,abs(p.x)));
        float r=d-sqrt(t)*.92;
        float halo=exp(-80.*abs(r))+.6*exp(-40.*abs(r+.13));
        float spark=pow(max(0.,cos(atan(p.y,p.x)*30.+d*5.)),20.)*exp(-20.*abs(r));
        gl_FragColor=vec4(accent*(ray+exp(-d*4.)+big*(halo*.5+spark)),f);
      }`,
  }));
  mesh.visible = false; mesh.renderOrder = 8; return mesh;
}
function flow() {
  const geo = new THREE.BufferGeometry(), pts = new Float32Array(7*64*3);
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const mesh = new THREE.Points(geo, new THREE.PointsMaterial({ size:.023, color:0xc5eaff, transparent:true, opacity:.54, depthWrite:false, blending:THREE.AdditiveBlending }));
  mesh.frustumCulled = false;
  return mesh;
}

export class Training {
  readonly group = new THREE.Group();
  private bays = new Map<Skill, THREE.Group>();
  private levels = levelsOf();
  private selected: Skill | null = null;
  private visit: Visit | null = null;
  private time = 0;
  private nextPose = 0;
  private readonly motion = typeof matchMedia === 'undefined' || !matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly nearWall = new THREE.Group();
  private age = 0;
  private disposed: {dispose():void}[] = [];
  private crew: PitCrew;
  private lamps = new Float32Array(5);
  private smoke = flow();
  private flash = reveal();
  private shadow = shadows();
  private contacts = 0;
  private bayShadows = 0;
  private wheels: ReturnType<typeof wheels>;
  private noses: THREE.Object3D[];
  private mat: THREE.MeshStandardMaterial;
  private boom: THREE.Mesh;
  private sled: THREE.Mesh;
  private sign: THREE.Mesh;
  private teamColor = new THREE.Color();
  private secondary = "";
  private trim = new THREE.Color();
  private atlas: {value: THREE.CanvasTexture};
  private team = '';
  private prop = new Map<Skill,THREE.Mesh>();
  constructor(car: ShowroomCar, tier: QualityTier, team: TeamDef) {
    this.atlas = { value: displays(team) };
    this.mat = shopMaterial({uLit:{value:this.lamps}, uAtlas:this.atlas, uTeam:{value:this.teamColor}, uTrim:{value:this.trim},
      uFit:{value:99},uHeat:{value:0},uKey:{value:.43},uLampK:{value:.73}});
    const shell = new THREE.Mesh(roomGeometry('shell'),this.mat);
    this.boom = new THREE.Mesh(roomGeometry('boom'),this.mat);
    const sign = new Kit();
    sign.use('#fff',.19,.3,S.screen).box(-2.55,3.015,-6.091,3.64,.76,.085,.026,panel(15));
    this.sign = new THREE.Mesh(sign.build(),this.mat);
    this.group.add(shell,this.boom,this.sign,this.shadow,this.flash,this.nearWall);
    for (const k of keys) {
      const [x,z,yaw] = bays[k], bay = new THREE.Group();
      bay.name = 'training-' + k; bay.position.set(x,0,z); bay.rotation.y = yaw;
      (yaw === -left ? this.nearWall : this.group).add(bay); this.bays.set(k,bay);
    }
    this.sled = new THREE.Mesh(movingSled(),this.mat);
    this.bays.get('rescue')!.add(this.sled);
    this.disposed.push(this.sled.geometry);
    this.wheels = wheels(tier); this.bays.get('wear')!.add(this.wheels);
    this.noses = [0,1,2].map((_,i) => {
      const nose = car.spare();
      nose.position.set(0,.386+i*.61,-2.75); this.bays.get('wing')!.add(nose); return nose;
    });
    this.bays.get('wake')!.add(this.smoke);
    this.crew = new PitCrew(this.group,tier);
    this.disposed.push(this.crew, shell.geometry, this.boom.geometry, this.sign.geometry, this.mat,
      this.wheels, this.wheels.geometry, this.wheels.material, this.shadow, this.shadow.geometry, this.shadow.material,
      this.flash.material, this.flash.geometry, this.smoke.material, this.smoke.geometry);
    this.setTeam(team);
  }
  setTeam(t: TeamDef) {
    if (this.team && this.team !== t.name) { this.atlas.value.dispose(); this.atlas.value = displays(t); }
    this.team = t.name; this.secondary = t.secondary; this.teamColor.set(t.primary); this.trim.set(t.accent);
    if (this.prop.size) this.arrange();
  }
  private arrange() {
    const p = this.levels;
    this.lamps.fill(1.02 + .12*Math.sqrt(total(p)/117));
    this.wheels.count = p.wear < 3 ? 6 : 8;
    this.sled.visible = p.rescue === 9;
    this.smoke.visible = p.wake === 9;
    this.noses.forEach((m,i) => m.visible = p.wing >= (i ? 6 : 3));
    const feet = this.crew.lineup(p.crew,'#'+this.teamColor.getHexString(),'#'+this.trim.getHexString(),this.secondary);
    let count = 0;
    for (const k of keys) if (k !== 'crew') {
      const [x,z,yaw] = bays[k];
      this.shadow.setMatrixAt(count++,new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(3.26,1,2)).setPosition(x,.008,z));
    }
    this.bayShadows = count;
    for (const [x,z] of feet) this.shadow.setMatrixAt(count++,new THREE.Matrix4().makeScale(1.23,1,.87).setPosition(x,.009,z));
    this.contacts = count;
    this.shadow.count = count; this.shadow.instanceMatrix.needsUpdate = true; this.shadow.frustumCulled = false;
  }
  private apply(p: Potential, focus: Skill | null) {
    let changed = false;
    for (const k of keys) {
      const old = this.prop.get(k);
      if (p[k] === this.levels[k] && old) continue;
      if (old) { old.geometry.dispose(); old.removeFromParent(); this.prop.delete(k); }
      const m = new THREE.Mesh(station(k,p[k]),this.mat);
      this.bays.get(k)!.add(m); this.prop.set(k,m);
      changed = true;
    }
    this.levels = { ...p }; this.selected = focus;
    if (changed) this.arrange();
  }
  look(v: Visit, rig: ShotRig) {
    const { focus, levels, upgrade } = v;
    if (this.visit) this.apply(this.visit.levels,this.visit.focus);
    const skip = !!this.visit && !upgrade && focus === this.visit.focus;
    this.flash.visible = false; this.visit = null;
    const n = focus ? levels[focus] : 0;
    if (upgrade && focus) {
      this.visit = v; this.age = 0;
      this.flash.material.uniforms.accent.value.set(tierColor(n));
      this.flash.material.uniforms.big.value = n%3 === 0 ? 1 : 0;
      const target = framing(focus,n,true);
      this.flash.position.set(target.tx,target.ty,target.tz);
      this.flash.rotation.y = target.az;
      rig.to(target,23);
    } else {
      this.apply(levels,focus);
      const to = framing(focus,n,false);
      if (skip) rig.cut(to); else rig.to(to,9);
    }
  }
  update(dt: number, rig: ShotRig) {
    this.time += dt;
    if (this.visit) {
      const { levels, focus } = this.visit, n = levels[focus!], duration = n%3 === 0 ? 1.38 : .94;
      const was = this.age; this.age += dt;
      if (was < .23 && this.age >= .23) this.apply(levels,focus);
      const u = (this.age-.23)/(duration-.23);
      this.flash.visible = u >= 0 && u < 1;
      this.flash.material.uniforms.t.value = Math.max(0,u);
      if (u > .55) rig.to(framing(focus,n,false),13);
      if (u >= 1) this.visit = null;
    }
    // Keep the overhead hoses and mechanics out of the line of sight along the walls.
    const focus = this.visit?.focus ?? this.selected;
    const centre = !focus || focus === 'crew';
    this.boom.visible = centre;
    this.crew.mesh.visible = centre;
    // Shadow instances for the crew are last in the batch.
    this.shadow.count = centre ? this.contacts : this.bayShadows;
    this.bays.get('crew')!.visible = centre;
    this.sign.visible = centre;
    // Cut away the camera-side wall of equipment only for the overview.
    this.nearWall.visible = !centre;
    if (centre && this.motion && this.time >= this.nextPose) {
      this.crew.rehearse(this.time);
      this.nextPose = this.time + 1 / 15;
    }
    if (this.smoke.visible && (centre || focus === 'wake')) {
      const p = this.smoke.geometry.attributes.position;
      for (let i=0;i<p.count;i++) {
        const j = Math.floor(i/64), x = ((i/64+this.time*.84)%1-.5)*1.24;
        p.setXYZ(i,x,1.24+j*.026+.096*Math.exp(-((x-.1)**2)*13)+.012*Math.sin(18*x-this.time*9+j),.12*Math.sin(j));
      }
      p.needsUpdate = true;
    }
    if (this.sled.visible) {
      this.sled.rotation.z = Math.sin(this.time*2.2)*.048;
      this.sled.rotation.x = Math.sin(this.time*3.4)*.017;
    }
    return this.lamps[0];
  }
  dispose() {
    this.group.removeFromParent(); this.atlas.value.dispose();
    for (const m of this.prop.values()) m.geometry.dispose();
    for (const d of this.disposed) d.dispose();
  }
}
