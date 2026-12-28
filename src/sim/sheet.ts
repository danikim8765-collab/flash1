import { lerp, smoothstep } from '../core/math';
import { downOf, type Build } from '../data/parts';
import { CAR, G } from './spec';
import { HIGH, LOW } from './vehicle';

/** What a car can do, in numbers one can picture. Worked out from the same constants it drives with. */
export interface Sheet {
  /** top speed, km/h, and with the rear wing open */ top: number; open: number;
  /** 80 -> 200 and 200 -> 300 km/h, seconds */ low: number; high: number;
  /** speed through a wide and a tight bend, km/h */ fast: number; slow: number;
  /** 300 -> 80 km/h, metres */ stop: number;
  /** one full battery: seconds, and its thrust in horsepower; how quickly the brakes fill it, 100 = standard */ boost: number; push: number; fill: number;
  /** how far a set of tyres goes, 100 = standard */ life: number;
}
export type Figure = keyof Sheet;
export const FIGURES: Record<Figure, { name: string; unit: string; digits: number; /** more is better */ up: boolean }> = {
  top: { name: '최고 속도', unit: 'km/h', digits: 0, up: true }, open: { name: 'DRS 최고 속도', unit: 'km/h', digits: 0, up: true }, low: { name: '80→200', unit: '초', digits: 2, up: false }, high: { name: '200→300', unit: '초', digits: 2, up: false },
  fast: { name: '빠른 코너', unit: 'km/h', digits: 0, up: true }, slow: { name: '느린 코너', unit: 'km/h', digits: 1, up: true }, stop: { name: '300→80 제동', unit: 'm', digits: 0, up: false },
  boost: { name: '부스트', unit: '초', digits: 0, up: true }, push: { name: '부스트 힘', unit: '마력', digits: 0, up: true }, fill: { name: '충전', unit: '%', digits: 0, up: true }, life: { name: '타이어 수명', unit: '%', digits: 0, up: true },
};
export function sheetOf(b: Build, power = 1, aero = 1): Sheet {
  const m = CAR.mass, kd = CAR.kDown * aero * (1 + downOf(b)), drag = (u: number) => (CAR.kDrag * (1 + b.drag) * u * u) / m + G * 0.011, engine = (u: number) => (CAR.power * power * 0.95 * (1 + lerp(b.low, b.high, smoothstep(LOW, HIGH, u)))) / (m * u);
  const grip = (u: number) => CAR.mu * (1 + lerp(b.slow, b.fast, smoothstep(34, 60, u))) * (G + (kd * u * u) / m), run = (from: number, to: number) => { let t = 0; for (let u = from; u < to; u += 0.05) t += 0.05 / Math.max(0.05, Math.min(engine(u), grip(u) * 0.62) - drag(u)); return t; };
  const flat = (wing: number) => { let u = 60; while (u < 97.8 && engine(u) > drag(u) * wing) u += 0.02; return u * 3.6; };
  const bend = (r: number) => { let u = 10; while (u < 97.8 && (u * u) / r < grip(u)) u += 0.01; return u * 3.6; };
  let stop = 0; for (let u = 300 / 3.6; u > 80 / 3.6; u -= 0.05) stop += (u * 0.05) / (Math.min(grip(u) * 0.93 * (1 + b.stop), CAR.maxBrakeDecel * (1 + b.stop)) + drag(u));
  return { top: flat(1), open: flat(0.8 - b.drs), low: run(80 / 3.6, 200 / 3.6), high: run(200 / 3.6, 300 / 3.6), fast: bend(100), slow: bend(28), stop, boost: (CAR.boostEnergy * (1 + b.hold)) / (CAR.boostPower * (1 + b.push)), push: (CAR.boostPower * (1 + b.push)) / 735.5, fill: 100 * (1 + b.fill), life: 100 / (1 + b.wear) };
}
