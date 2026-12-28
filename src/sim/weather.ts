import { Rng, clamp01, damp, lerp, smoothstep } from '../core/math';
import type { WeatherMode, WeatherState } from '../core/types';

/** from here on (s) a race has a day's weather, not one event */
const LONG = 1200;

/** Rain timeline plus the water that ends up on the road. */
export class Weather implements WeatherState {
  rain = 0; cloud = 0.25; wet = 0; wetLine = 0;
  forecast: number[] = [];
  nextChange = Infinity;
  nextKind: 'rain' | 'dry' | 'none' = 'none';
  windX = 2; windZ = 1;
  private keys: { t: number; rain: number }[] = [];
  private rng: Rng;
  private lastKind: 'dry' | 'wet';
  /** fired by update() */
  onEvent: (e: { kind: 'forecast' | 'start' | 'heavier' | 'easing' | 'stop' | 'dryline'; inSeconds?: number }) => void = () => {};
  private warned = -1;
  private toldDry = false;

  constructor(mode: WeatherMode, rainChance: number, duration: number, seed: number) {
    const r = (this.rng = new Rng(seed ^ 0x51ab));
    const a = r.range(0, 6.28), w = r.range(1, 4);
    this.windX = Math.cos(a) * w; this.windZ = Math.sin(a) * w;
    const k = this.keys;
    if (mode === 'dry') k.push({ t: 0, rain: 0 });
    else if (duration > LONG) this.day(mode, rainChance, duration);
    else if (mode === 'rain') {
      k.push({ t: 0, rain: 0.5 }, { t: duration * 0.35, rain: 0.62 }, { t: duration * 0.62, rain: r.range(0.3, 0.7) }, { t: duration, rain: 0.4 });
      this.wet = 0.5; this.wetLine = 0.44; this.cloud = 0.9;
    } else if (mode === 'storm') {
      k.push({ t: 0, rain: 0.75 }, { t: duration * 0.3, rain: 1 }, { t: duration * 0.7, rain: 0.85 }, { t: duration, rain: 0.9 });
      this.wet = 0.85; this.wetLine = 0.8; this.cloud = 1;
    } else if (r.chance(Math.max(0.35, rainChance))) {
      const wetFirst = r.chance(0.28);
      if (wetFirst) {
        const end = duration * r.range(0.22, 0.42);
        k.push({ t: 0, rain: 0.5 }, { t: end, rain: 0.42 }, { t: end + 18, rain: 0 });
        this.wet = 0.48; this.wetLine = 0.42; this.cloud = 0.85;
      } else {
        const on = duration * r.range(0.22, 0.5), peak = r.range(0.45, 0.95), len = duration * r.range(0.25, 0.6);
        k.push({ t: 0, rain: 0 }, { t: on, rain: 0 }, { t: on + 26, rain: peak * 0.6 }, { t: on + 60, rain: peak }, { t: on + len, rain: peak * 0.8 }, { t: on + len + 25, rain: 0 });
      }
    } else {
      // dry after all, but maybe a few clouds to worry about
      k.push({ t: 0, rain: 0 });
      this.cloud = r.range(0.2, 0.6);
    }
    this.rain = this.at(0);
    this.lastKind = this.rain > 0.05 ? 'wet' : 'dry';
    this.refreshForecast(0);
  }
  /** an hour or two of sky: showers that come and go, each with its own strength and length, and some that are only a scare */
  private day(mode: WeatherMode, rainChance: number, duration: number) {
    const k = this.keys, r = this.rng, end = duration * 1.4, add = (t: number, rain: number) => k.push({ t, rain });
    if (mode === 'rain' || mode === 'storm') {
      // it never stops, but it never stays the same either: cloudbursts, and lulls in which the lighter tyre is suddenly the right one
      const storm = mode === 'storm', lo = storm ? 0.55 : 0.12, hi = storm ? 1 : 0.8; let t = 0, was = storm ? 0.8 : 0.5;
      this.wet = storm ? 0.85 : 0.5; this.wetLine = storm ? 0.8 : 0.44; this.cloud = storm ? 1 : 0.9; add(0, was);
      while (t < end) { t += r.range(240, 660); let next = r.range(lo, hi); if (Math.abs(next - was) < 0.25 * (hi - lo)) next = lo + hi - was; add(t, was); t += r.range(30, 90); add(t, next); was = next; }
      return;
    }
    let t = r.range(150, 900); add(0, 0);
    if (!r.chance(Math.min(0.9, 0.35 + 0.6 * rainChance))) { this.cloud = r.range(0.2, 0.6); return; }
    if (r.chance(0.2)) { // the tail of the night's rain: the grid is wet and the road dries
      const stop = r.range(120, 600); k.length = 0; add(0, 0.5); add(stop, 0.42); add(stop + 18, 0); this.wet = 0.48; this.wetLine = 0.42; this.cloud = 0.85; t = stop + r.range(700, 1500);
    }
    while (t < end) {
      // every third one only wets the visors
      const scare = r.chance(0.3), peak = scare ? r.range(0.1, 0.2) : r.range(0.4, 0.95), len = scare ? r.range(80, 200) : r.range(260, 900) * (1.15 - 0.4 * peak);
      add(t, 0); add(t + 26, peak * 0.6); add(t + 60, peak); if (len > 400 && r.chance(0.4)) add(t + len * r.range(0.35, 0.65), clamp01(peak * r.range(0.45, 1.3))); add(t + 60 + len, peak * 0.8); add(t + 85 + len, 0);
      t += len + 85 + r.range(900, 3000) * (1.3 - 0.5 * rainChance);
    }
  }
  /** scheduled rain at race time t */
  at(t: number): number {
    const k = this.keys;
    if (t <= k[0].t) return k[0].rain;
    for (let i = 1; i < k.length; i++) if (t <= k[i].t) return lerp(k[i - 1].rain, k[i].rain, (t - k[i - 1].t) / (k[i].t - k[i - 1].t || 1));
    return k[k.length - 1].rain;
  }
  /** how wet the racing line will be `ahead` seconds after race time t, by the same rule as update() */
  expectLine(t: number, ahead: number): number {
    let w = this.wetLine;
    for (let q = 0; q < ahead; q += 2) {
      const r = this.at(t + q), cap = smoothstep(0, 0.9, r) * 0.98 * 0.93;
      w = w < cap ? Math.min(cap, w + r * 0.0135 * 0.92 * 2) : Math.max(cap, w - 0.0052 * 2);
    }
    return clamp01(w);
  }
  private refreshForecast(t: number) {
    this.forecast = [];
    for (let i = 0; i < 8; i++) this.forecast.push(this.at(t + i * 30));
    const nowWet = this.at(t) > 0.05;
    this.nextChange = Infinity; this.nextKind = 'none';
    for (let q = 2; q < 420; q += 2) {
      const w = this.at(t + q) > 0.05;
      if (w !== nowWet) { this.nextChange = q; this.nextKind = w ? 'rain' : 'dry'; break; }
    }
  }
  private acc = 1;
  update(dt: number, t: number) {
    const gust = 0.92 + 0.08 * Math.sin(t * 0.7);
    this.rain = damp(this.rain, this.at(t) * gust, 1.5, dt);
    if (this.rain < 0.004) this.rain = 0;
    const soon = this.at(t + 40);
    this.cloud = damp(this.cloud, Math.max(this.rain > 0.02 ? 0.75 + 0.25 * this.rain : 0, soon > 0.05 ? 0.8 : 0.22 + 0.2 * this.wet), 0.08, dt);
    const cap = smoothstep(0, 0.9, this.rain) * 0.98;
    const fill = this.rain * 0.0135;
    this.wet = this.wet < cap ? Math.min(cap, this.wet + fill * dt) : Math.max(cap, this.wet - 0.0026 * dt);
    const capL = cap * 0.93;
    this.wetLine = this.wetLine < capL ? Math.min(capL, this.wetLine + fill * 0.92 * dt) : Math.max(capL, this.wetLine - 0.0052 * dt);
    this.wet = clamp01(this.wet); this.wetLine = clamp01(this.wetLine);
    this.acc += dt;
    if (this.acc > 1) {
      this.acc = 0;
      this.refreshForecast(t);
      // twice: once to start thinking, once when it is time to decide
      const call = this.nextKind !== 'rain' ? 0 : this.nextChange < 44 ? 2 : this.nextChange < 80 ? 1 : 0;
      if (call > 0 && call > this.warned) { this.warned = call; this.onEvent({ kind: 'forecast', inSeconds: this.nextChange }); }
      const kind = this.rain > 0.06 ? 'wet' : 'dry';
      if (kind !== this.lastKind) { this.lastKind = kind; this.onEvent({ kind: kind === 'wet' ? 'start' : 'stop' }); this.toldDry = false; if (kind === 'dry') this.warned = -1; }
      if (!this.toldDry && kind === 'dry' && this.wetLine > 0.03 && this.wetLine < 0.15) { this.toldDry = true; this.onEvent({ kind: 'dryline' }); }
    }
  }
}
