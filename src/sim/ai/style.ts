import { Rng, clamp, lerp } from '../../core/math';
import type { Difficulty } from '../../core/types';
import type { DriverDef } from '../../data/teams';

/** Everything the difficulty setting changes. The cars themselves are identical on every level. */
export interface Level {
  /** share of the available grip a perfect driver uses */
  grip: number;
  /** nobody uses more than this share, however good the day: beyond it lies the gravel */
  max: number;
  /** how far apart the quickest and slowest drivers are (1 = full traits) */
  spread: number;
  /** how far the throttle opens on straights */
  power: number;
  /** scales willingness to attack and defend */
  craft: number;
  /** scales the number of mistakes */
  errors: number;
  /** seconds added to the reaction at the start */
  react: number;
  /** 0..1 how well the battery is used */
  boost: number;
  /** scales everything that varies from corner to corner, lap to lap and day to day */
  vary: number;
  /** share of the grip left unused by a car that has got far away from the best-placed player */
  wait: number;
}
export const LEVELS: Record<Difficulty, Level> = {
  0: { grip: 0.775, max: 0.875, spread: 1, power: 0.93, craft: 0.55, errors: 1.35, react: 0.16, boost: 0.25, vary: 1, wait: 0.48 },
  1: { grip: 0.885, max: 0.96, spread: 1, power: 0.97, craft: 0.8, errors: 1.1, react: 0.07, boost: 0.55, vary: 1, wait: 0 },
  2: { grip: 0.945, max: 0.967, spread: 0.7, power: 1, craft: 1, errors: 0.8, react: 0.02, boost: 0.85, vary: 0.6, wait: 0 },
  3: { grip: 0.988, max: 0.995, spread: 0.3, power: 1, craft: 1.12, errors: 0.5, react: 0, boost: 1, vary: 0.3, wait: 0 },
};

/** A driver's traits turned into numbers the race-craft code can use, plus the form of the day. */
export interface Style {
  /** multiplies the grip used in corners */
  pace: number;
  /** metres braked later than the sensible point when attacking */
  lateBrake: number;
  /** overlap (m, distance my centre may be behind the rival's) at which this driver believes the corner is theirs */
  dive: number;
  /** lead (m) at which this driver simply closes the door on a car alongside */
  shut: number;
  /** air left between the cars when side by side, m */
  gap: number;
  /** 0..1 how likely and how fully they cover the inside */
  cover: number;
  /** value of a position in metres of progress: drives attack */
  hunger: number;
  /** seconds in somebody's exhaust before taking a risk */
  patience: number;
  /** multiplies the gap kept to the car ahead */
  tuck: number;
  /** 0..1 attack trait after difficulty */
  bold: number;
  /** same for losing one: drives defence */
  pride: number;
  /** mistakes per braking zone before pressure, tyres and weather */
  error: number;
  /** wet-weather confidence, 1 = as in the dry */
  wet: number;
  /** repeatability of braking points, 0 = robot */
  scatter: number;
  /** preferred deviation from the text-book line, -1..1 of a lane */
  bias: number;
}

export function makeStyle(def: DriverDef, level: Level, rng: Rng): Style {
  const t = def.traits, craft = level.craft;
  // the grid's traits span about 0.42..1: stretch them so the gentlest and the wildest really are 0 and 1
  const attack = clamp((t.attack - 0.42) / 0.55, 0, 1) * lerp(0.5, 1, Math.min(1, craft)), defence = clamp((t.defence - 0.5) / 0.42, 0, 1) * lerp(0.6, 1, Math.min(1, craft));
  const form = rng.gauss() * 0.021 * level.vary; // grip share; ±1 sigma is about ±0.9 % of a lap
  return {
    pace: Math.min(level.max / level.grip, 1 + ((t.pace - 0.91) * 0.34 + form) * level.spread),
    lateBrake: lerp(0, 13, Math.pow(attack, 1.2)),
    dive: lerp(-0.6, 4, attack),
    shut: lerp(6, 2.6, Math.pow(defence, 1.5)),
    gap: lerp(0.62, 0.3, Math.max(attack, defence) * 0.8),
    cover: Math.pow(defence, 1.1),
    hunger: lerp(1.5, 24, attack),
    patience: lerp(13, 1, attack),
    tuck: lerp(2.2, 0.7, attack),
    bold: attack,
    pride: lerp(0, 9, defence),
    error: 0.045 * level.errors * Math.pow(1 - t.consistency + 0.012, 1.15),
    wet: lerp(0.93, 1.012, t.wet),
    scatter: lerp(0.034, 0.005, Math.pow(t.consistency, 1.5)) * level.vary,
    bias: rng.range(-0.1, 0.1) * (1.6 - t.consistency),
  };
}
