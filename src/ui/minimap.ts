/** Circuit map on a small canvas. The road is painted once per state, only the dots move. */
import { yardCones } from '../track/yard';
import type { SessionLike } from '../core/types';
import { el } from './dom';

export class MiniMap {
  readonly el: HTMLCanvasElement;
  private g: CanvasRenderingContext2D; private bg: HTMLCanvasElement;
  private k = 1; private ox = 0; private oy = 0; private key = ''; private w = 0; private h = 0; private dpr = 1;
  yellow = -1;
  constructor(private s: SessionLike, private me: number) {
    this.el = el('canvas', 'mini'); this.g = this.el.getContext('2d')!; this.bg = document.createElement('canvas');
    this.el.setAttribute('role', 'img'); this.el.setAttribute('aria-label', '서킷 지도');
  }
  resize() { this.w = 0; }
  private layout(): boolean {
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return false;
    this.dpr = Math.min(2, devicePixelRatio || 1); this.w = w; this.h = h;
    for (const c of [this.el, this.bg]) { c.width = Math.round(w * this.dpr); c.height = Math.round(h * this.dpr); }
    const b = this.s.track.bounds, pad = 10;
    this.k = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxZ - b.minZ));
    this.ox = (w - (b.maxX - b.minX) * this.k) / 2 - b.minX * this.k; this.oy = h - pad - b.maxZ * this.k;
    this.key = ''; return true;
  }
  private road(wet: number) {
    const t = this.s.track, g = this.bg.getContext('2d')!; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    const line = (a: number, b: number) => { g.beginPath(); for (let i = a; i <= b; i += 5) { const q = i % t.n, x = t.x[q] * this.k + this.ox, y = t.z[q] * this.k + this.oy; if (i === a) g.moveTo(x, y); else g.lineTo(x, y); } };
    g.lineJoin = 'round'; g.lineCap = 'butt';
    line(0, t.n + 5); g.strokeStyle = 'rgba(11,13,17,.72)'; g.lineWidth = 7.5; g.stroke();
    const tone = wet > 0.12 ? (wet > 0.6 ? '#5aa9ff' : '#a9cdf2') : '#f7f6f2'; g.strokeStyle = tone; g.lineWidth = 3; g.stroke();
    if (this.yellow >= 0) {
      const a = t.idx(t.sectors[this.yellow]), b = this.yellow < 2 ? t.idx(t.sectors[this.yellow + 1]) : t.n;
      line(a, b); g.strokeStyle = '#ffd21f'; g.lineWidth = 4.5; g.stroke();
    }
    if (t.deck) { // the road on the bridge lies over the other one: clear its bed, then draw it again
      const r = 8 / this.k / t.ds, a = t.idx(t.deck.above), s = this.yellow < 0 ? -1 : t.deck.above - t.sectors[this.yellow], hot = s >= 0 && (this.yellow === 2 || t.deck.above < t.sectors[this.yellow + 1]);
      line(Math.round(a - r), Math.round(a + r)); g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; g.lineWidth = 7.5; g.stroke(); g.globalCompositeOperation = 'source-over';
      g.strokeStyle = 'rgba(11,13,17,.72)'; g.stroke(); g.strokeStyle = hot ? '#ffd21f' : tone; g.lineWidth = hot ? 4.5 : 3; g.stroke();
    }
    if (t.inner) { g.fillStyle = '#ff7a45'; for (const c of yardCones(t)) { g.beginPath(); g.arc(c.x * this.k + this.ox, c.z * this.k + this.oy, 1.3, 0, 6.2832); g.fill(); } }
    const x = t.x[0] * this.k + this.ox, y = t.z[0] * this.k + this.oy, lx = t.lx[0] * 6, ly = t.lz[0] * 6;
    g.beginPath(); g.moveTo(x - lx, y - ly); g.lineTo(x + lx, y + ly); g.strokeStyle = '#ff3d14'; g.lineWidth = 2.5; g.stroke();
  }
  /** ≤ 20 Hz */
  draw() {
    if (!this.w && !this.layout()) return;
    const w = this.s.weather.wetLine, wk = w > 0.6 ? 0.7 : w > 0.12 ? 0.3 : 0, key = `${wk}|${this.yellow}`;
    if (key !== this.key) { this.key = key; this.road(wk); }
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.el.width, this.el.height); g.drawImage(this.bg, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const cars = this.s.cars, st = this.s.standings;
    g.lineWidth = 1.5; g.strokeStyle = '#0b0d11';
    for (let i = st.length - 1; i >= 0; i--) {
      const c = cars[st[i].car]; if (c.player >= 0 || c.retired) continue;
      g.beginPath(); g.arc(c.x * this.k + this.ox, c.z * this.k + this.oy, i === 0 ? 4 : 3.2, 0, 6.2832); g.fillStyle = c.team.ui; g.fill(); g.stroke();
    }
    for (const c of cars) if (c.player >= 0) {
      const x = c.x * this.k + this.ox, y = c.z * this.k + this.oy, mine = c.id === this.me, sx = Math.sin(c.yaw), cz = Math.cos(c.yaw), r = mine ? 7.5 : 5.5;
      // an arrow head pointing along the car: +x right, +z down on the map
      g.beginPath(); g.moveTo(x + sx * r * 1.25, y + cz * r * 1.25); g.lineTo(x - sx * r * 0.8 + cz * r * 0.85, y - cz * r * 0.8 - sx * r * 0.85); g.lineTo(x - sx * r * 0.3, y - cz * r * 0.3); g.lineTo(x - sx * r * 0.8 - cz * r * 0.85, y - cz * r * 0.8 + sx * r * 0.85); g.closePath();
      g.fillStyle = mine ? '#ff3d14' : c.team.ui; g.fill(); g.strokeStyle = mine ? '#f7f6f2' : '#0b0d11'; g.stroke();
    }
  }
}
