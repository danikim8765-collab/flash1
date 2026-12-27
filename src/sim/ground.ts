import { clamp, clamp01, fbm2, lerp, smoothstep } from '../core/math';
import type { CarState, Compound } from '../core/types';
import { Surface, type Track } from '../track/track';

/**
 * What the cars and the weather have done to the ground, for the whole race. One grid in track space, 2 m along the lap and half a
 * metre across, 20 m to each side; the tyres, the computer drivers, the shader, the particles and the sound all read the same cells,
 * so whatever is slippery can be seen. Reference: dry, clean racing line = 1. Nothing here may change that number by more than a hair.
 */
export const GW = 80, CELL = 0.5, HALF = (GW * CELL) / 2;
const SOFT_GRASS = 1, SOFT_GRAVEL = 2;
/** what the worst of each costs in grip */
const LOSS = { crumb: 0.19, soil: 0.24, wetRubber: 0.13, green: 0.012, dirt: 0.17, pick: 0.075, flat: 0.05 };
/** friction of a tyre on loose ground against the same tyre on the line: dry, soaked */
const GRASS: Record<'slick' | 'I' | 'W', [number, number]> = { slick: [0.43, 0.15], I: [0.47, 0.32], W: [0.48, 0.37] };
const GRAVEL: Record<'slick' | 'I' | 'W', [number, number]> = { slick: [0.56, 0.42], I: [0.58, 0.48], W: [0.58, 0.5] };
const tread = (c: Compound) => (c === 'I' || c === 'W' ? c : 'slick');

/** grip left in a tyre by what sticks to it and by the flat it has been worn to; 1 = clean and round */
export function tyreState(dirt: number, pick: number, flat: number): number { return (1 - LOSS.dirt * dirt) * (1 - LOSS.pick * pick) * (1 - LOSS.flat * flat); }

/** the lie of the land does not change from race to race */
const surveys = new WeakMap<Track, { basin: Float32Array; soft: Uint8Array }>();

export class Ground {
  readonly n: number;
  /** rubber laid down in this session, on top of what the circuit starts with */
  readonly rub: Float32Array;
  /** hard ground: crumbs of rubber. Loose ground: how far the grass is pressed down (it gets up again) */
  readonly crumb: Float32Array;
  /** hard ground: soil and stones carried onto it. Loose ground: how far it is torn open (that stays) */
  readonly soil: Float32Array;
  /** 0..1 how much sooner than its surroundings this bit is dry, because tyres carry the water off */
  readonly swept: Float32Array;
  /** 0..1 how low it lies: where water stands first and longest */
  readonly basin: Float32Array;
  /** 0 hard, 1 grass, 2 gravel */
  readonly soft: Uint8Array;
  /** what the shader sees: rubber, crumbs | pressed, water (128 = as wet as the sky made it, above: standing, below: swept), soil | torn */
  readonly bytes: Uint8Array;
  wet = 0; wetLine = 0; rain = 0;
  /** share of all this that reaches the tyres: none in the driving school, less for beginners */
  bite = 1;
  /** rubber per passing wheel; crumbs and rubber stay as they are found when false (time trial: every lap the same road) */
  rate = 0.03; evolve = true;
  private row = 0; private carry = 0; private dice = 0x1f2e3d;

  constructor(readonly track: Track) {
    const n = (this.n = track.n), N = n * GW, f = () => new Float32Array(N);
    this.rub = f(); this.crumb = f(); this.soil = f(); this.swept = f(); this.bytes = new Uint8Array(N * 4);
    const known = surveys.get(track); this.basin = known?.basin ?? f(); this.soft = known?.soft ?? new Uint8Array(N);
    if (!known) { this.survey(); surveys.set(track, { basin: this.basin, soft: this.soft }); }
    this.clear();
  }

  /** where is it hard, where is it low */
  private survey() {
    const t = this.track, n = this.n, low = new Float32Array(n), R = 30;
    // against the road 60 m either way; a slope lets nothing stand
    let sum = 0; for (let q = -R; q <= R; q++) sum += t.y[(q + n) % n];
    for (let i = 0; i < n; i++) { low[i] = sum / (2 * R + 1) - t.y[i] - Math.abs(t.slope[i]) * 14; sum += t.y[(i + R + 1) % n] - t.y[(i - R + n) % n]; }
    const order = Array.from(low.keys()).sort((a, b) => low[a] - low[b]), rank = new Float32Array(n); order.forEach((i, k) => { rank[i] = k / n; });
    for (let i = 0; i < n; i++) for (let k = 0; k < GW; k++) {
      const d = (k + 0.5) * CELL - HALF, o = i * GW + k, sf = t.surfaceAt((i + 0.5) * t.ds, d), hw = t.hw[i], fall = clamp(Math.tan(t.bank[i]) * d / (0.03 * hw), -1, 1);
      this.soft[o] = sf === Surface.Grass ? SOFT_GRASS : sf === Surface.Gravel ? SOFT_GRAVEL : 0;
      const x = Math.abs(d) / hw, dip = fbm2(i * t.ds * 0.11, d * 0.27, 3, 77);
      // the lower edge of a cambered road, the bottom of a dip, and the small hollows every road has
      this.basin[o] = sf === Surface.Kerb ? 0 : clamp01(0.43 * smoothstep(0.35, 1, rank[i]) + 0.18 * fall + 0.11 * smoothstep(0.55, 1, x) + 1.03 * dip + 0.075 - 0.13 * Math.exp(-((d - t.line[i]) ** 2) / 2.5));
    }
  }
  clear() { this.rub.fill(0); this.crumb.fill(0); this.soil.fill(0); this.swept.fill(0); this.first(); this.paint(0, this.n); }
  /** the crumbs Friday and Saturday have left outside the corners */
  private first() {
    const t = this.track;
    for (let i = 0; i < this.n; i++) {
      const bend = smoothstep(0.004, 0.014, Math.abs(t.kappa[i])), side = -Math.sign(t.kappa[i]);
      if (bend > 0) for (let k = 0; k < GW; k++) { const o = i * GW + k; if (this.soft[o]) continue; const x = ((k + 0.5) * CELL - HALF - t.line[i]) * side; this.crumb[o] = 0.16 * bend * smoothstep(2.6, 3.8, x) * (1 - smoothstep(6.5, 9, x)); }
    }
  }

  cellAt(s: number, d: number): number {
    const i = this.track.idx(s), k = Math.floor((d + HALF) / CELL);
    return i * GW + (k < 0 ? 0 : k >= GW ? GW - 1 : k);
  }
  /** depth of standing water 0..1 */
  poolAt(o: number): number {
    const w = this.wet; if (w < 0.15) return 0;
    const th = 1.04 - 0.62 * w; return smoothstep(th, th + 0.16, this.basin[o]) * smoothstep(0.15, 0.4, w) * (1 - 0.5 * this.swept[o]);
  }
  /** water film at sample i, x metres from the racing line */
  filmAt(o: number, x: number): number {
    const b = lerp(this.wetLine, this.wet, smoothstep(1.3, 3.6, Math.abs(x))), sw = this.swept[o];
    return Math.max(0, b * (1 - 0.5 * sw) - 0.05 * sw);
  }
  /** grip of hard ground, 1 = the dry racing line. Water itself is not in it, that depends on the tyre */
  hardAt(o: number, x: number, film: number, bite = this.bite): number {
    const dry = 1 - smoothstep(0.08, 0.4, film), ax = Math.abs(x);
    let g = 1 - LOSS.green * smoothstep(3, 4.6, ax) * dry - LOSS.crumb * Math.pow(this.crumb[o], 0.75) * (0.25 + 0.75 * dry) - LOSS.soil * this.soil[o];
    // rubber polishes the stones and floats the water: once it is wet, the dark line is the slippery one
    if (film > 0.04) g *= 1 - LOSS.wetRubber * smoothstep(0.04, 0.24, film) * Math.min(1, 0.78 * Math.exp(-(x * x) / 3.6) + 0.5 * this.rub[o]);
    return 1 - (1 - g) * bite;
  }
  /** the same anywhere on the road, for whoever plans ahead */
  ahead(i: number, d: number): number {
    const k = Math.floor((d + HALF) / CELL), o = i * GW + (k < 0 ? 0 : k >= GW ? GW - 1 : k), x = d - this.track.line[i];
    if (this.soft[o]) return 0.5;
    return this.hardAt(o, x, this.filmAt(o, x)) * (1 - 0.22 * this.poolAt(o) * this.bite);
  }
  /** grip on grass and gravel; old = what beginners get */
  looseAt(o: number, sf: number, c: Compound, old: number, bite = this.bite): number {
    const w = smoothstep(0, 0.6, this.wet), q = (sf === Surface.Gravel ? GRAVEL : GRASS)[tread(c)], g = lerp(q[0], q[1], w) * (sf === Surface.Grass ? 1 - lerp(0.06, 0.2, w) * this.soil[o] : 1);
    return lerp(old, g, bite);
  }

  private rnd() { let s = this.dice; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.dice = s; return (s >>> 0) / 4294967296; }

  /**
   * One wheel rolls (or slides, or spins) over a cell for a moment. `work` = share of its grip in use.
   * Slowly over grass presses it down; speed brushes it; sliding, locking and spinning tear it open.
   */
  roll(c: CarState, j: number, s: number, d: number, work: number, dt: number) {
    if (d < -HALF + CELL || d >= HALF - CELL) return;
    const o = this.cellAt(s, d), rear = j > 1 ? 1 : 0, v = c.speed, spin = rear ? c.spin : 0, lock = c.lock[rear], slip = c.slip[j], m = Math.min(1, (v * dt) / this.track.ds), sf = c.surf[j], still = dt * spin * 3;
    if (m < 1e-5 && still < 1e-5) return;
    if (sf === Surface.Grass || sf === Surface.Gravel) {
      const w = smoothstep(0.05, 0.5, this.wet), slow = 1 - smoothstep(6, 24, v);
      if (sf === Surface.Grass) {
        this.crumb[o] = Math.min(1, this.crumb[o] + (m + still) * lerp(0.16, 0.55, slow));
        const tear = m * (0.012 * (1 - slow) + 0.05 * w + 0.75 * slip * slip + 0.5 * lock) + still * 0.5;
        this.soil[o] = Math.min(1, this.soil[o] + tear);
        if (slip > 0.35 || lock > 0.4) for (let q = o - 1; q <= o + 1; q += 2) if (this.soft[q]) this.soil[q] = Math.min(1, this.soil[q] + tear * 0.45);
      } else { this.crumb[o] = Math.min(1, this.crumb[o] + m); this.soil[o] = Math.min(1, this.soil[o] + m * (0.35 + 0.9 * slip) + still * 0.6); }
      // it sticks, and wet soil sticks better
      c.dirt[j] = Math.min(1, c.dirt[j] + (1 - c.dirt[j]) * ((v * dt) / lerp(20, 11, w) + still * 0.4) * (0.6 + 0.4 * this.soil[o]));
      return;
    }
    // hard ground: what sticks comes off again, some of it onto the road
    const i = (o / GW) | 0, go = v * dt, x = d - this.track.line[i], film = this.filmAt(o, x), dirt = c.dirt[j], crumb = this.crumb[o];
    if (dirt > 0.004) {
      this.soil[o] = Math.min(1, this.soil[o] + (1 - this.soil[o]) * dirt * m * 0.42);
      c.dirt[j] = dirt * Math.exp(-(go / 250) * (0.65 + 0.9 * work + 2 * slip + 1.2 * film));
    } else c.dirt[j] = 0;
    const pick = c.pick[j]; c.pick[j] = clamp01(pick * Math.exp(-(go / 420) * (0.7 + 0.8 * work + 2 * slip)) + (1 - pick) * crumb * (go / 45) * (1 - smoothstep(0.1, 0.4, film)));
    // a passing tyre clears its path
    this.crumb[o] = crumb * (1 - 0.32 * m); this.soil[o] *= 1 - 0.05 * m;
    if (film > 0.015) this.swept[o] = Math.min(1, this.swept[o] + (1 - this.swept[o]) * m * 0.075 * (1 - smoothstep(0.02, 0.3, this.rain)));
    const dry = 1 - smoothstep(0.05, 0.3, film), lay = this.rate * m * (0.45 + 0.9 * work * work + 5 * slip) + (lock * 0.16 * m + still * 0.1);
    this.rub[o] = Math.min(1, this.rub[o] + (1 - this.rub[o]) * lay * dry);
    if (!this.evolve || dry < 0.1) return;
    // worn off in crumbs and flung to the outside of the corner; under braking to both sides
    const out = Math.abs(c.ay) > 7 ? -Math.sign(c.ay) : this.rnd() < 0.5 ? -1 : 1, far = o + Math.round(out * (3 + 5.5 * this.rnd()));
    if (((far / GW) | 0) === i && !this.soft[far] && far % GW > 0 && far % GW < GW - 1) this.crumb[far] = Math.min(0.95, this.crumb[far] + this.rate * m * dry * (0.95 * work * work * work + 2.4 * slip));
  }

  /** the slow part: grass gets up, rain rinses. One row after the other, the whole lap once a second */
  relax(dt: number) {
    this.carry += dt * this.n; let rows = Math.min(this.n, this.carry | 0); this.carry -= rows;
    const r = this.rain, up = 1 / 22, wash = Math.exp(-r / 45), rinse = Math.exp(-r / 160), fill = r / 7;
    for (; rows > 0; rows--) {
      const a = this.row * GW; this.row = (this.row + 1) % this.n;
      for (let o = a; o < a + GW; o++) {
        if (this.soft[o]) { const p = this.crumb[o]; if (p > 0) this.crumb[o] = Math.max(0, p - up * (1 - 0.75 * this.soil[o])); }
        else if (r > 0.01) { this.crumb[o] *= wash; this.soil[o] *= rinse; this.rub[o] *= rinse; this.swept[o] = Math.max(0, this.swept[o] - fill); }
      }
    }
  }

  /** bring the picture up to date for some rows of the grid */
  paint(row: number, rows: number) {
    const b = this.bytes;
    for (let q = 0; q < rows; q++) {
      const a = ((row + q) % this.n) * GW;
      for (let k = 0; k < GW; k++) {
        const o = a + k, p = o * 4; if (k === 0 || k === GW - 1) { b[p] = b[p + 1] = b[p + 3] = 0; b[p + 2] = 128; continue; }
        b[p] = this.rub[o] * 255; b[p + 1] = this.crumb[o] * 255; b[p + 2] = clamp(128 + 127 * (this.poolAt(o) - this.swept[o] * smoothstep(0, 0.02, this.wet)), 0, 255); b[p + 3] = this.soil[o] * 255;
      }
    }
  }

  // ───────────────────────── for the replay: how it all looked back then
  static snap(n: number) { return new Uint8Array(n * GW * 4); }
  /** some rows at a time, so that no frame has to carry it all */
  save(to: Uint8Array, row = 0, rows = this.n) { for (let o = row * GW, p = o * 4, e = Math.min(this.n, row + rows) * GW; o < e; o++) { to[p++] = this.rub[o] * 255; to[p++] = this.crumb[o] * 255; to[p++] = this.soil[o] * 255; to[p++] = this.swept[o] * 255; } }
  load(from: Uint8Array) { for (let o = 0, p = 0; o < this.rub.length; o++) { this.rub[o] = from[p++] / 255; this.crumb[o] = from[p++] / 255; this.soil[o] = from[p++] / 255; this.swept[o] = from[p++] / 255; } this.rev++; }
  /** goes up when the whole picture has changed at once */
  rev = 0;
}
