/** Shared physical constants of the FLASH ONE car. SI units. */
export const EXIT_POWER_PERCENT = 3;
/** how much slower the tyres of the garage wear, per level */
export const TYRE_LIFE_PERCENT = 8;
export const CAR = {
  mass: 790,
  /** CG to front / rear axle */
  a: 1.95,
  b: 1.55,
  wheelbase: 3.5,
  trackF: 1.62,
  trackR: 1.56,
  halfWidth: 0.98,
  /** collision box: distance CG -> nose / tail */
  noseX: 2.95,
  tailX: 2.35,
  cgH: 0.3,
  /** yaw inertia */
  izz: 1050,
  wheelRadiusF: 0.36,
  wheelRadiusR: 0.36,
  /** aero: F = k * v^2 */
  kDrag: 0.93,
  kDown: 2.4,
  aeroFront: 0.438,
  /** engine power at the wheels (W) without boost */
  power: 640e3,
  /** extra power while deploying the battery */
  boostPower: 125e3,
  boostEnergy: 2.9e6,
  /** peak tyre friction on a dry, clean, warm track (reference = fresh medium) */
  mu: 1.78,
  maxBrakeDecel: 58,
  redline: 12600,
  idle: 4200,
} as const;
export const G = 9.81;
