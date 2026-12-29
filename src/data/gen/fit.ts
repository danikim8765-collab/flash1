/** Written by tools/fit.ts: seconds a lap changes when a property of the car grows by 100 %, per circuit. Do not edit. */
export const CIRCUIT_FIT: Record<string, Record<string, number>> = {
  beodeul: { low: -0.61, high: -10.04, front: -4.4, rear: -5.38, drag: 8.61, drs: -2.98, stop: -0.1, slow: 0, fast: -16.31, wear: 0, push: 0, hold: 0, fill: -0.1, worn: 0.0403, lap: 45.4 },
  marea: { low: -3.66, high: -6.38, front: -8.55, rear: -10.45, drag: 6.68, drs: -3.25, stop: -1.68, slow: -20.09, fast: -23.85, wear: 0, push: 0, hold: 0, fill: -0.36, worn: 0.1018, lap: 81.7 },
  hanbit: { low: -4.61, high: -4.9, front: -5.52, rear: -6.75, drag: 5.31, drs: -2.86, stop: -2.2, slow: -25.17, fast: -10.47, wear: 0, push: 0, hold: 0, fill: -0.39, worn: 0.0827, lap: 76.4 },
  eisental: { low: -4.37, high: -7.04, front: -9.63, rear: -11.78, drag: 7.13, drs: -2.38, stop: -1.56, slow: -12.98, fast: -27.8, wear: 0, push: 0, hold: 0, fill: -0.36, worn: 0.117, lap: 86.3 },
  sarab: { low: -6.11, high: -9.83, front: -7.88, rear: -9.64, drag: 9.53, drs: -4.69, stop: -2.22, slow: -20.62, fast: -22.63, wear: 0, push: 0, hold: 0, fill: -0.44, worn: 0.1596, lap: 100.8 },
  spa: { low: -4.35, high: -13.67, front: -6.82, rear: -8.36, drag: 13.21, drs: -2.9, stop: -2.46, slow: -24.33, fast: -16.05, wear: 0, push: 0, hold: 0, fill: -0.5, worn: 0.1812, lap: 108.7 },
  monza: { low: -3.88, high: -12.52, front: -4.9, rear: -5.99, drag: 11.43, drs: -4.1, stop: -1.5, slow: -11.04, fast: -16.02, wear: 0, push: 0, hold: 0, fill: -0.32, worn: 0.1251, lap: 82.1 },
  silverstone: { low: -3.8, high: -10.35, front: -6.82, rear: -8.24, drag: 9.74, drs: -2.91, stop: -1.54, slow: -20.8, fast: -16.66, wear: 0, push: 0, hold: 0, fill: -0.43, worn: 0.1393, lap: 90.6 },
  suzuka: { low: -4.33, high: -8.94, front: -7.17, rear: -8.79, drag: 9.06, drs: -1.64, stop: -2.03, slow: -21.25, fast: -18.42, wear: 0, push: 0, hold: 0, fill: -0.43, worn: 0.139, lap: 91.8 },
  interlagos: { low: -3.3, high: -5.91, front: -4.76, rear: -5.83, drag: 6.06, drs: -2.82, stop: -2.07, slow: -23.2, fast: -8.57, wear: 0, push: 0, hold: 0, fill: -0.42, worn: 0.0827, lap: 73.7 },
};
