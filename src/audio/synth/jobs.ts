/** Ordered list of everything that is synthesised at start-up. Menu sounds come first, race sounds after. */
import type { Sample } from './dsp';
import * as car from './carFx';
import * as world from './worldFx';
import * as ins from './instruments';
import { ENGINE_RPM, enginePoint, packBed } from './engineLoops';

export type Job = () => Sample | Sample[];

export function makeJobs(): Job[] {
  let brass: Sample, bell: Sample, boom: Sample, mid: Sample;
  const point = (i: number): Job => () => { const p = enginePoint(i); if (i === 4) mid = p; return p; };
  return [
    world.uiSounds,
    ins.kick, ins.clap, () => ins.hat(false), () => ins.hat(true), () => (boom = ins.boom()), ins.bass, ins.pad, ins.pluck, () => (bell = ins.bell()), () => ins.riser((60 / ins.BPM) * 4),
    ...ENGINE_RPM.map((_, i) => point(i)), () => packBed(mid),
    car.turbo, car.mgu, car.gearWhine, car.wind, car.buffet, car.slideSqueal, car.lockSqueal, car.scrub, car.spray, car.gravel, car.grass, car.kerb, car.swish, car.tear, car.mud, car.crumbs, car.flatSpot,
    () => [0, 1, 2].map(car.shiftCrack), () => [0, 1, 2, 3].map(car.pop), car.clunk, () => [0, 1, 2].map(car.thud), () => [0, 1].map(car.crunch), car.bottoming,
    () => [car.tap(0), car.tap(1), car.snap()], car.wreck, () => [0, 1, 2].map(car.clatter), car.rattle, car.drag, car.grind,
    () => [car.wheelGun(false), car.wheelGun(true), car.jack(false), car.jack(true), car.tyreThump()], () => [car.cutPattern('cutRev'), car.cutPattern('cutPit')],
    world.crowd, () => world.rain(false), () => world.rain(true), () => world.thunder(0), () => world.thunder(1),
    world.lightBeep, world.lightsOutHit, () => [world.radio(true), world.radio(false)], () => [world.chimeGood(), world.chimeWarn(), world.chimeInfo(), world.chimePurple()],
    world.openAirIr, () => (brass = ins.brass()), () => ins.stings(brass, bell, boom),
  ];
}
