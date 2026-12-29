/** Colours of the pit building of each country: the race builds it (pit.ts), the loading film looks at it from the garage (film/garage.ts). */
import type { ThemeId } from '../../track/circuits';

export interface PitLook { wall: string; trim: string; dark: string; roof: string; glassGlow: number; upperH: number }
export const PIT_LOOK: Record<ThemeId, PitLook> = {
  river: { wall: '#f6f2e7', trim: '#7a4f33', dark: '#5b4636', roof: '#49525a', glassGlow: 0, upperH: 3.6 },
  coast: { wall: '#f3eee3', trim: '#c9693f', dark: '#8d8474', roof: '#c0603a', glassGlow: 0, upperH: 3.6 },
  airfield: { wall: '#e6eaec', trim: '#c3cad0', dark: '#2c3640', roof: '#dfe4e7', glassGlow: 0.08, upperH: 5.2 },
  city: { wall: '#2b2e38', trim: '#e8ecf6', dark: '#15171d', roof: '#1d2028', glassGlow: 0.9, upperH: 4.2 },
  forest: { wall: '#8a6a4a', trim: '#e9e3d4', dark: '#4b3827', roof: '#39423c', glassGlow: 0.12, upperH: 3.6 },
  desert: { wall: '#d6b68a', trim: '#f0e2c6', dark: '#8c6c48', roof: '#c79f6e', glassGlow: 0.55, upperH: 3.8 },
  ardennes: { wall: '#e3e6e6', trim: '#b7bdc1', dark: '#39424a', roof: '#667077', glassGlow: 0.08, upperH: 4.4 },
  paulista: { wall: '#ebece5', trim: '#069675', dark: '#253942', roof: '#eeeede', glassGlow: 0.06, upperH: 5.6 },
  satoyama: { wall: '#eff0ec', trim: '#c9cdcc', dark: '#3b4348', roof: '#dfe2e0', glassGlow: 0.08, upperH: 4.6 },
};
