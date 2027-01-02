import type { QualityTier, Settings } from '../../core/types';

/** What each quality tier spends inside the world engine. */
export interface TierParams {
  tier: QualityTier;
  /** upper bound of devicePixelRatio and of rendered pixels for the whole canvas */
  dpr: number;
  maxPixels: number;
  /** HDR target + composite; false = straight to the canvas */
  post: boolean;
  msaa: number;
  /** edge AA inside the composite (used when msaa is low) */
  fxaa: boolean;
  bloom: boolean;
  shadowMap: number;
  /** half size (m) of the sun's shadow frustum */
  shadowHalf: number;
  anisotropy: number;
  detailTex: number;
  /** terrain grid step near / far from the track, m */
  terrainNear: number;
  terrainFar: number;
  /** samples of the track per road segment on straights */
  roadStep: number;
  /** animated rain rings, second cloud layer, neon mirror … */
  rich: boolean;
  /** planar reflection of a wet road: size of the mirror picture relative to the view, 0 = lights only (lightmaps.ts) */
  mirror: number;
  /** ambient occlusion: pairs of depth probes per pixel at half resolution, 0 = off */
  ao: number;
  /** steps through the lit mist (street lamps at night, sun shafts by day) at quarter resolution, 0 = off */
  air: number;
}

export const TIER_PARAMS: Record<QualityTier, TierParams> = {
  low: { tier: 'low', dpr: 1, maxPixels: 1280 * 720 * 1.1, post: false, msaa: 0, fxaa: false, bloom: false, shadowMap: 0, shadowHalf: 0, anisotropy: 4, detailTex: 256, terrainNear: 24, terrainFar: 48, roadStep: 4, rich: false, mirror: 0, ao: 0, air: 0 },
  medium: { tier: 'medium', dpr: 1.25, maxPixels: 1792 * 1008, post: true, msaa: 2, fxaa: true, bloom: true, shadowMap: 1536, shadowHalf: 46, anisotropy: 8, detailTex: 512, terrainNear: 12, terrainFar: 36, roadStep: 2, rich: false, mirror: 0.34, ao: 3, air: 10 },
  high: { tier: 'high', dpr: 1.5, maxPixels: 2560 * 1440, post: true, msaa: 4, fxaa: false, bloom: true, shadowMap: 2048, shadowHalf: 58, anisotropy: 16, detailTex: 512, terrainNear: 12, terrainFar: 24, roadStep: 2, rich: true, mirror: 0.5, ao: 4, air: 14 },
  ultra: { tier: 'ultra', dpr: 2, maxPixels: 3840 * 2160, post: true, msaa: 4, fxaa: false, bloom: true, shadowMap: 2048, shadowHalf: 58, anisotropy: 16, detailTex: 512, terrainNear: 8, terrainFar: 24, roadStep: 1, rich: true, mirror: 0.5, ao: 6, air: 20 },
};

const TIERS: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];

/** `?q=` in the address bar always wins, so a friend can be sent a link that is known to run. */
export function urlTier(): QualityTier | null {
  if (typeof location === 'undefined') return null;
  const q = new URLSearchParams(location.search).get('q') as QualityTier | null;
  return q && TIERS.includes(q) ? q : null;
}

export function gpuName(gl: WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  return typeof raw === 'string' ? raw : '';
}

const SOFT = /swiftshader|llvmpipe|softpipe|software|basic render/;
/** what the browser tells about the machine beside the name of its graphics card */
export interface Machine { /** fingers on the screen: a phone or a tablet */ touch: boolean; cores: number }
/** Guess a tier from the GPU string, the number of pixels to fill and the memory hint. */
export function guessTier(gpu: string, pixels: number, memoryGb: number | undefined, m: Machine = { touch: false, cores: 8 }): QualityTier {
  const s = gpu.toLowerCase();
  let level: number;
  if (SOFT.test(s)) return 'low';
  if (/apple m\d/.test(s)) level = 2;
  // Safari says no more than this, on a ten year old iPad and on the newest Mac alike. Nor does it tell the memory. Whoever has a fast tablet says so (ui/spec.ts)
  else if (/apple gpu/.test(s)) level = m.touch || m.cores < 8 ? 1 : 2;
  else if (/rtx|radeon rx|rx \d{4}|gtx 1[06-9]|gtx 2|arc\(?(tm\))? ?a[57]|quadro|geforce/.test(s)) level = 2;
  else if (/iris|xe|intel|uhd|hd graphics|vega|radeon|adreno|mali|powervr/.test(s)) level = 1;
  else level = 1;
  // very old integrated parts
  if (/hd graphics [2-5]\d{2,3}\b|hd graphics [2-5]\d{3}|mali-[gt][1-6]\d\b|adreno \(tm\) [2-5]\d\d/.test(s)) level = 0;
  if (level === 1 && pixels > 2560 * 1600 && /hd graphics|uhd/.test(s)) level = 0;
  if (memoryGb !== undefined && memoryGb <= 2) level = Math.min(level, 0);
  else if (memoryGb !== undefined && memoryGb <= 4) level = Math.min(level, 1);
  return TIERS[level];
}

/** Highest tier this machine has proved able to hold in auto mode. The guess from the GPU name is only a first guess. */
const CAP_KEY = 'flash1.autoCap';
let cap: QualityTier | null | undefined;
export function autoCap(): QualityTier | null {
  if (cap === undefined) { cap = null; try { const v = localStorage.getItem(CAP_KEY) as QualityTier | null; if (v && TIERS.includes(v)) cap = v; } catch { /* storage blocked */ } }
  return cap;
}
export function setAutoCap(t: QualityTier | null): void { cap = t; try { if (t) localStorage.setItem(CAP_KEY, t); else localStorage.removeItem(CAP_KEY); } catch { /* fine */ } }
export const tierBelow = (t: QualityTier): QualityTier | null => TIERS[TIERS.indexOf(t) - 1] ?? null;

/** what the races are drawn with. "Auto" begins with what the player has said about the machine, or else with a guess, and goes down from there if it has to */
export function resolveTier(s: Pick<Settings, 'quality' | 'spec'>, gl: WebGL2RenderingContext): QualityTier {
  const forced = urlTier();
  if (forced) return forced;
  if (s.quality !== 'auto') return s.quality;
  const g = s.spec ?? guess(gl), c = autoCap();
  return c && TIERS.indexOf(c) < TIERS.indexOf(g) ? c : g;
}
/**
 * What the garage behind the menus is drawn with. It is the picture one sees every day, so it does not go down with the races: a tablet
 * keeps the sharpness it always had, a computer draws every pixel of its screen. What that costs is saved elsewhere: a garage in which
 * nothing moves is hardly ever drawn (render/car/showroom.ts). Only a machine without a graphics card, or a link with `?q=`, gets less.
 */
export function homeTier(race: QualityTier, gpu: string, touch: boolean, forced = urlTier()): QualityTier {
  if (forced || SOFT.test(gpu.toLowerCase())) return race;
  return touch && race !== 'ultra' ? 'high' : 'ultra';
}
/** pixel ratio at which the garage is drawn while it turns, where the races are not drawn at the full one either. At rest it is sharp again */
export const TURNING = 1.5;
/** a phone or a tablet, also one with a trackpad; not a laptop that happens to have a touch screen */
export const handheld = (gpu: string): boolean => navigator.maxTouchPoints > 1 && (matchMedia('(pointer: coarse)').matches || /apple gpu/i.test(gpu));
/** the first guess, before anybody has been asked */
export function guess(gl: WebGL2RenderingContext): QualityTier {
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
  const px = typeof screen === 'undefined' ? 1920 * 1080 : screen.width * screen.height * dpr * dpr;
  return guessTier(gpuName(gl), px, (navigator as Navigator & { deviceMemory?: number }).deviceMemory, { touch: navigator.maxTouchPoints > 1, cores: navigator.hardwareConcurrency || 4 });
}

/**
 * Dynamic resolution. Feed it real frame times; it answers with the render scale to use.
 * Works on the 60th-percentile of a short window so that single hitches (GC, tab switch) are ignored,
 * steps down quickly, up slowly, and remembers scales that proved too expensive.
 */
export class ResolutionGovernor {
  scale: number;
  private readonly win = new Float32Array(48);
  private readonly sorted = new Float32Array(48);
  private n = 0;
  private cool = 1.5;
  private ceiling = 1;
  private ceilingT = 0;
  /** seconds a scale that proved too expensive stays off limits; doubles every time it fails again */
  private hold = 20;
  /** frame time and scale before the first step down, to notice when fewer pixels do not help */
  private p0 = 0;
  private s0 = 1;
  /** frame time (ms) of the last full window, and how many windows were judged */
  p = 0; windows = 0;
  /** true once the smallest picture still misses the target clearly: a lower tier is the only thing left */
  struggling = false;
  constructor(public max: number, public target: number, public min = 0.55) { this.scale = max; }

  configure(max: number, target: number, enabled: boolean): void {
    this.max = max; this.target = target;
    this.min = enabled ? Math.min(0.55, max) : max;
    this.scale = enabled ? Math.min(this.scale, max) : max;
    this.ceiling = max; this.n = 0; this.cool = 1; this.p0 = 0; this.hold = 20; this.struggling = false; this.windows = 0;
  }
  /** ms = time between two animation frames */
  push(ms: number): void {
    if (ms > 250 || ms <= 0) { this.n = 0; return; } // tab was hidden, loading …
    this.win[this.n++] = ms;
    this.cool -= ms / 1000;
    this.ceilingT -= ms / 1000;
    if (this.ceilingT <= 0) this.ceiling = this.max;
    if (this.n < this.win.length) return;
    this.n = 0;
    this.sorted.set(this.win);
    this.sorted.sort();
    const p = this.sorted[Math.floor(this.sorted.length * 0.6)];
    const budget = 1000 / this.target;
    this.p = p; this.windows++;
    if (this.cool > 0) return;
    if (p < budget * 1.08) this.struggling = false;
    if (p > budget * 1.12) {
      if (this.scale <= this.min + 1e-3) {
        if (p > budget * 1.25) this.struggling = true;
        // at the floor and no faster than at the start: the CPU is the bottleneck, so give the sharpness back
        if (this.p0 > 0 && p > this.p0 * 0.93 && this.s0 > this.scale) { this.scale = this.s0; this.ceiling = this.max; this.cool = this.hold; this.hold = 160; }
        this.p0 = 0;
        return;
      }
      if (this.p0 === 0) { this.p0 = p; this.s0 = this.scale; }
      // fill-rate cost goes with scale²; never drop more than one clear step at a time
      const want = this.scale * Math.max(0.82, Math.sqrt((budget * 1.02) / p));
      const next = Math.max(this.min, Math.round(want * 40) / 40);
      if (next < this.scale) { this.ceiling = Math.max(this.min, this.scale - 0.05); this.ceilingT = this.hold; this.hold = Math.min(160, this.hold * 2); this.scale = next; this.cool = 0.7; }
    } else if (p < budget * 1.04 && this.scale < this.ceiling) {
      this.p0 = 0;
      this.scale = Math.min(this.ceiling, this.max, Math.round((this.scale + 0.05) * 40) / 40);
      this.cool = 2.5;
      if (this.scale >= this.max) this.hold = 20;
    }
  }
}
