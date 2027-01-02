/**
 * The photographs the race is dressed with: leaves, bark, ground, walls, clouds (sources: public/credits.html, prepared by tools/photo).
 * A picture that cannot be had gives null and whoever asked paints a plain stand-in: no race is lost over a leaf.
 */
export type Photo = HTMLImageElement;

const once = (url: string) => new Promise<Photo | null>((ok) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; });

export async function photo(name: string): Promise<Photo | null> {
  const url = new URL(`./photo/${name}.webp`, import.meta.url).href;
  return (await once(url)) ?? (await new Promise((r) => setTimeout(r, 400)), await once(url)); // one more try: a train, a tunnel
}
export async function photos<K extends string>(names: readonly K[]): Promise<Record<K, Photo | null>> {
  const all = await Promise.all(names.map(photo)); return Object.fromEntries(names.map((n, i) => [n, all[i]])) as Record<K, Photo | null>;
}
/** the pixels of a picture at the size asked for, RGBA from the top row down */
export function pixels(i: Photo, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, w, h); return x.getImageData(0, 0, w, h).data;
}

/** surfaces that are photographs in parts: for each layer lightness, a second property and height, 0..255, `n` x `n`, one after the other */
export interface Relief { n: number; light(layer: number, i: number): number; second(layer: number, i: number): number; height(layer: number, i: number): number }
export async function relief(name: string, layers: number, n: number): Promise<Relief | null> {
  const i = await photo(name); if (!i) return null; const d = pixels(i, n, n * 3 * layers), N = n * n, at = (k: number) => (l: number, q: number) => d[((l * 3 + k) * N + q) * 4];
  return { n, light: at(0), second: at(1), height: at(2) };
}
