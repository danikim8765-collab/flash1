import { wheelTexture } from '../render/car/wheel';

/** What is printed on the tyres. It is read back from canvases, which on the film's own thread means waiting for the graphics card (half a second while the menu is drawing); the page has it in a moment and hands it over. */
export interface TyrePicture { data: Uint8Array<ArrayBuffer>; width: number; height: number }
export const tyrePicture = (tier: 'low' | 'medium' | 'high'): TyrePicture => { const { data, width, height } = wheelTexture(tier === 'low' ? 256 : 1024).map.image as TyrePicture; return { data, width, height }; };
