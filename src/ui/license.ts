/**
 * The racing licence: a card one can hold. Painted on a canvas (so it can be saved as a picture), it lies in space, leans toward the
 * pointer and has a foil that only shows when the light catches it. Every lesson passed puts a medal into its slot; the class goes up with them.
 */
import { clamp } from '../core/math';
import { GRADES, gradeOf, passed, type Grade } from '../game/career';
import { dress } from '../data/look';
import { teamById, type TeamDef } from '../data/teams';
import { LESSONS, SCHOOL, type LessonId } from '../sim/school';
import type { SchoolRecords } from './contract';
import type { Ctx } from './ctx';
import { div, el, reducedMotion } from './dom';
import { scoreText } from './lessons';
import { mapOf } from './maps';
import { SNAP } from './motion';
import type { Page } from './nav';
import { H_BACK, H_OK, button, page } from './parts';

type Rank = 'gold' | 'silver' | 'bronze';
export const CARD = { w: 1712, h: 1080 };
const W = CARD.w, H = CARD.h, R = 62;
/** paper, ink on it, the accent, and the big letter */
const LOOK: Record<Grade['k'], { a: string; b: string; ink: string; soft: string; mark: string; letter: [string, string, string]; line: string }> = {
  L: { a: '#20262f', b: '#13171d', ink: '#f7f6f2', soft: '#aab2be', mark: '#aab2be', letter: ['#59636f', '#39414c', '#59636f'], line: '247,246,242' },
  C: { a: '#1c222b', b: '#090b0e', ink: '#f7f6f2', soft: '#aab2be', mark: '#ff3d14', letter: ['#ff7a55', '#ff3d14', '#b52404'], line: '247,246,242' },
  B: { a: '#fdfcf9', b: '#d9d8d2', ink: '#0b0d11', soft: '#5f6875', mark: '#ff3d14', letter: ['#3a424e', '#0b0d11', '#2a313c'], line: '11,13,17' },
  A: { a: '#ff5a2f', b: '#d32a06', ink: '#ffffff', soft: '#ffd9cc', mark: '#0b0d11', letter: ['#ffffff', '#ffe9e0', '#ffc9b6'], line: '255,255,255' },
  S: { a: '#1a1812', b: '#050506', ink: '#fff6dc', soft: '#cdb47a', mark: '#f0bb3f', letter: ['#fff3c8', '#e2a92f', '#8d5c12'], line: '240,187,63' },
};
const METAL: Record<Rank, [string, string, string]> = { gold: ['#fff3c8', '#f0bb3f', '#8d5c12'], silver: ['#ffffff', '#c2cad4', '#5d6672'], bronze: ['#ffd9b4', '#c67c44', '#5f3113'] };
const LAT = "'Flash Latin', 'Flash Korean', sans-serif", KOR = "'Flash Korean', 'Flash Latin', sans-serif";
const SLOT = { y: 868, r: 78, x: (i: number) => 76 + ((W - 152) / 7) * (i + 0.5) };

interface Data { records: SchoolRecords; grade: Grade; name: string; code: string; number: number; team: TeamDef; no: string; issued: string; photo: HTMLCanvasElement | null }
/** the last photograph taken: behind the wheel there is no garage to take a new one */
let photo: HTMLCanvasElement | null = null;
function dataOf(c: Ctx, records = c.host.lessons()): Data {
  const p = c.profile.players[0], t = teamById(p.teamId), d = t.drivers[p.seat], w = c.host.career; photo = c.host.portrait() ?? photo;
  let h = 7; for (const q of p.code + p.name + (w.issued ?? '')) h = (Math.imul(h, 31) + q.charCodeAt(0)) >>> 0; const g = gradeOf(records);
  return { records, grade: g, name: p.name || d.nameKo, code: p.code || d.code, number: d.number, team: dress(t, w.look), no: `F1-${String(h % 10000).padStart(4, '0')}-${String((h >>> 13) % 1000).padStart(3, '0')}${g.k}`, issued: (w.issued || new Date().toISOString().slice(0, 10)).replace(/-/g, '.'), photo };
}

type G = CanvasRenderingContext2D;
const font = (g: G, w: number, px: number, f = LAT, wide = false) => { g.font = `${w} ${px}px ${f}`; g.letterSpacing = `${-px * (f === KOR ? 0.05 : 0.035)}px`; if ('fontStretch' in g) (g as unknown as { fontStretch: string }).fontStretch = wide ? 'expanded' : 'normal'; };
const put = (g: G, t: string, x: number, y: number, max?: number) => { if (max) { const w = g.measureText(t).width; if (w > max) { g.save(); g.translate(x, y); g.scale(max / w, max / w); g.fillText(t, 0, 0); g.restore(); return; } } g.fillText(t, x, y); };
const card = (g: G) => { g.beginPath(); g.roundRect(0, 0, W, H, R); };
/** turned metal with a raised rim and a number struck into it */
export function coin(g: G, x: number, y: number, r: number, k: Rank, n: string) {
  const [a, b, c] = METAL[k], cone = (q: number) => { const f = g.createConicGradient(q, x, y); [a, b, c, b, a, b, c, b, a].forEach((s, i) => f.addColorStop(i / 8, s)); return f; }, disc = (q: number, f: string | CanvasGradient) => { g.beginPath(); g.arc(x, y, q, 0, 7); g.fillStyle = f; g.fill(); };
  g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = r * 0.24; g.shadowOffsetY = r * 0.08; disc(r, cone(0.5)); g.restore();
  const inner = g.createLinearGradient(x - r, y - r, x + r, y + r); inner.addColorStop(0, c); inner.addColorStop(0.5, b); inner.addColorStop(1, a); disc(r * 0.86, inner);
  const face = g.createLinearGradient(x - r * 0.7, y - r * 0.35, x + r * 0.7, y + r * 0.35); face.addColorStop(0, b); face.addColorStop(0.34, a); face.addColorStop(0.5, b); face.addColorStop(0.62, a); face.addColorStop(0.68, c); face.addColorStop(0.74, b); face.addColorStop(1, b); disc(r * 0.79, face);
  // beads round the edge
  g.fillStyle = c; for (let i = 0; i < 40; i++) { const q = (i / 40) * Math.PI * 2; g.beginPath(); g.arc(x + Math.cos(q) * r * 0.925, y + Math.sin(q) * r * 0.925, r * 0.022, 0, 7); g.fill(); }
  font(g, 900, r * 1.02, LAT, true); g.textAlign = 'center'; g.textBaseline = 'middle'; const ty = y + r * 0.06; g.fillStyle = a; g.fillText(n, x + r * 0.022, ty + r * 0.03); g.fillStyle = c; g.fillText(n, x, ty); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
/** fine waves, as on everything nobody should copy */
function waves(g: G, rgb: string, alpha: number) {
  g.lineWidth = 1.4; g.strokeStyle = `rgba(${rgb},${alpha})`;
  for (let k = 0; k < 46; k++) { g.beginPath(); for (let x = -10; x <= W + 10; x += 14) { const y = 90 + k * 21 + Math.sin(x * 0.0052 + k * 0.21) * 64 + Math.sin(x * 0.0127 - k * 0.13) * 22; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
}
function road(g: G, x: number, y: number, w: number, h: number) {
  const { p, box: [x0, y0, x1, y1] } = mapOf(SCHOOL), k = Math.min(w / (x1 - x0), h / (y1 - y0)), ox = x + (w - k * (x1 - x0)) / 2, oy = y + (h - k * (y1 - y0)) / 2;
  g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(ox + (p[i] - x0) * k, oy + (p[i + 1] - y0) * k); g.closePath(); g.stroke();
}
const slant = (g: G, x: number, y: number, w: number, h: number) => { const s = h * 0.2126; g.beginPath(); g.moveTo(x + s, y); g.lineTo(x + w + s, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); };

function front(g: G, d: Data) {
  const q = LOOK[d.grade.k]; g.save(); card(g); g.clip();
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, q.a); bg.addColorStop(1, q.b); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // the slash of the series, tone in tone
  g.fillStyle = `rgba(${q.line},.045)`; slant(g, 1010, -20, 900, H + 40); g.fill(); g.fillStyle = `rgba(${q.line},.05)`; slant(g, 900, -20, 62, H + 40); g.fill();
  waves(g, q.line, d.grade.k === 'B' ? 0.055 : 0.05); g.lineJoin = 'round'; g.strokeStyle = `rgba(${q.line},.11)`; g.lineWidth = 15; road(g, 560, 210, 700, 520);
  // head
  for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(94 + i * 43, 92, 15, 0, 7); g.fillStyle = i < Math.ceil((passed(d.records) / 7) * 5) ? (d.grade.k === 'A' ? '#fff' : q.mark) : `rgba(${q.line},.2)`; g.fill(); }
  g.fillStyle = q.ink; font(g, 900, 62, LAT, true); put(g, 'FLASH ONE', 76, 176); g.textAlign = 'right'; font(g, 900, 58, KOR); put(g, d.grade.name, W - 76, 152); font(g, 700, 25); g.letterSpacing = '3px'; g.fillStyle = q.soft; put(g, 'RACING LICENCE', W - 74, 96); g.textAlign = 'left';
  // the picture
  const px = 76, py = 232, pw = 385, ph = 494; g.save(); g.beginPath(); g.moveTo(px, py); g.lineTo(px + pw, py); g.lineTo(px + pw, py + ph - 70); g.lineTo(px + pw - 70, py + ph); g.lineTo(px, py + ph); g.closePath(); g.save(); g.clip(); g.fillStyle = '#0b0d11'; g.fillRect(px, py, pw, ph);
  if (d.photo) { const k = Math.max(pw / d.photo.width, ph / d.photo.height), w = d.photo.width * k, h = d.photo.height * k; g.drawImage(d.photo, px + (pw - w) / 2, py + (ph - h) / 2, w, h); } else { g.fillStyle = d.team.ui; g.globalAlpha = 0.5; g.fillRect(px, py, pw, ph); g.globalAlpha = 1; }
  g.restore(); g.lineWidth = 5; g.strokeStyle = q.ink; g.stroke(); g.restore();
  // who
  const x = 520; g.fillStyle = q.ink; font(g, 900, 124, /[ㄱ-힝]/.test(d.name) ? KOR : LAT); put(g, d.name, x - 5, 350, 720);
  g.fillStyle = q.mark; slant(g, x, 392, 196, 74); g.fill(); g.fillStyle = q.mark === '#0b0d11' ? '#fff' : '#0b0d11'; font(g, 900, 56, LAT, true); g.textAlign = 'center'; put(g, d.code, x + 104, 449); g.textAlign = 'left'; g.fillStyle = q.ink; font(g, 900, 68, LAT, true); put(g, String(d.number), x + 236, 453);
  const field = (k: string, v: string, a: number, b: number, f = LAT) => { g.fillStyle = q.soft; font(g, 700, 25, KOR); put(g, k, a, b); g.fillStyle = q.ink; font(g, 800, 43, f); put(g, v, a, b + 49, 330); };
  field('팀', d.team.nameKo, x, 540, KOR); field('발급일', d.issued, x + 350, 540); field('면허 번호', d.no, x, 656);
  // the class
  const l = g.createLinearGradient(1270, 230, 1640, 720); q.letter.forEach((s, i) => l.addColorStop(i / 2, s)); g.fillStyle = l; g.textAlign = 'center'; font(g, 900, 560, LAT, true); g.save(); g.shadowColor = 'rgba(0,0,0,.3)'; g.shadowBlur = 26; g.shadowOffsetY = 8; g.fillText(d.grade.k, 1440, 690); g.restore(); g.textAlign = 'left';
  // seven slots
  g.fillStyle = d.grade.k === 'B' ? 'rgba(11,13,17,.09)' : 'rgba(0,0,0,.28)'; g.fillRect(0, 764, W, H - 764);
  LESSONS.forEach((m, i) => {
    const r = d.records[m.id]?.medal, a = SLOT.x(i); if (r) coin(g, a, SLOT.y, SLOT.r, r, String(i + 1)); else {
      g.beginPath(); g.arc(a, SLOT.y, SLOT.r - 4, 0, 7); g.fillStyle = `rgba(${q.line},.05)`; g.fill(); g.setLineDash([11, 9]); g.lineWidth = 4; g.strokeStyle = `rgba(${q.line},.34)`; g.stroke(); g.setLineDash([]); g.fillStyle = `rgba(${q.line},.34)`; font(g, 900, 64, LAT, true); g.textAlign = 'center'; put(g, String(i + 1), a, SLOT.y + 23);
    }
    g.textAlign = 'center'; g.fillStyle = r ? q.ink : q.soft; font(g, 800, 31, KOR); put(g, m.name, a, 1010); g.textAlign = 'left';
  });
  edge(g); g.restore();
}
/** the card has a cut edge that catches light */
function edge(g: G) { const e = g.createLinearGradient(0, 0, W, H); e.addColorStop(0, 'rgba(255,255,255,.55)'); e.addColorStop(0.35, 'rgba(255,255,255,.05)'); e.addColorStop(0.75, 'rgba(0,0,0,.2)'); e.addColorStop(1, 'rgba(255,255,255,.25)'); g.beginPath(); g.roundRect(2.5, 2.5, W - 5, H - 5, R - 2); g.lineWidth = 5; g.strokeStyle = e; g.stroke(); }

function back(g: G, d: Data) {
  const q = LOOK[d.grade.k]; g.save(); card(g); g.clip(); const bg = g.createLinearGradient(W, 0, 0, H); bg.addColorStop(0, q.a); bg.addColorStop(1, q.b); g.fillStyle = bg; g.fillRect(0, 0, W, H); waves(g, q.line, 0.05);
  const m = g.createLinearGradient(0, 80, 0, 262); m.addColorStop(0, '#17181b'); m.addColorStop(0.5, '#26282d'); m.addColorStop(1, '#0c0d0f'); g.fillStyle = m; g.fillRect(0, 80, W, 182);
  LESSONS.forEach((l, i) => {
    const r = d.records[l.id], a = i < 4 ? 76 : 900, b = 372 + (i % 4) * 132; if (r?.medal) coin(g, a + 44, b, 44, r.medal, String(i + 1)); else { g.beginPath(); g.arc(a + 44, b, 41, 0, 7); g.lineWidth = 4; g.strokeStyle = `rgba(${q.line},.3)`; g.stroke(); }
    g.fillStyle = r ? q.ink : q.soft; font(g, 800, 46, KOR); put(g, l.name, a + 116, b + 17); g.textAlign = 'right'; font(g, 900, 46, /[ㄱ-힝]/.test(r ? scoreText(l, r.score) : '') ? KOR : LAT); put(g, r ? scoreText(l, r.score) : '–', a + 730, b + 17); g.textAlign = 'left';
  });
  // bars made from the number of the licence
  let h = 11; for (const s of d.no) h = (Math.imul(h, 33) + s.charCodeAt(0)) >>> 0; g.fillStyle = q.ink; for (let x = 900; x < 1470;) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const w = 3 + ((h >>> 16) % 4) * 3; g.fillRect(x, 830, w, 112); x += w + 4 + ((h >>> 21) % 3) * 3; } font(g, 700, 30); put(g, d.no, 900, 986);
  g.fillStyle = q.soft; font(g, 700, 30); put(g, 'FLASH ONE RACING SCHOOL', 76, 986); edge(g); g.restore();
}
/** what the foil covers: the letter, the road, a rosette and lines of small print */
function foil(g: G, d: Data) {
  g.save(); card(g); g.clip(); g.fillStyle = g.strokeStyle = '#fff'; g.globalAlpha = d.grade.k === 'S' ? 0.6 : 0.32; g.textAlign = 'center'; font(g, 900, 560, LAT, true); g.fillText(d.grade.k, 1440, 690); g.textAlign = 'left'; g.lineJoin = 'round'; g.lineWidth = 9; g.globalAlpha = 0.75; road(g, 560, 210, 700, 520);
  g.lineWidth = 2.2; g.globalAlpha = 0.55; for (let k = 0; k < 30; k++) { g.beginPath(); for (let i = 0; i <= 90; i++) { const t = (i / 90) * Math.PI * 2, r = 250 + 58 * Math.sin(t * 6 + (k / 30) * Math.PI * 2), x = 1440 + Math.cos(t) * r, y = 490 + Math.sin(t) * r; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  g.save(); g.transform(1, 0, -0.2126, 1, 0, 0); g.globalAlpha = 0.24; font(g, 800, 26, LAT, true); for (let y = 40; y < H; y += 62) for (let x = -200 + ((y / 62) % 2) * 130; x < W + 300; x += 260) g.fillText('FLASH ONE', x, y); g.restore();
  // a medal keeps its own colour
  g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; LESSONS.forEach((m, i) => { if (d.records[m.id]?.medal) { g.beginPath(); g.arc(SLOT.x(i), SLOT.y, SLOT.r, 0, 7); g.fill(); } });
  g.restore();
}
const canvas = (w = W, h = H) => { const c = el('canvas', 'lic__f') as HTMLCanvasElement; c.width = w; c.height = h; return c; };
const ready = (d: Data) => Promise.all([document.fonts.load('900 60px "Flash Latin"', 'FLASH'), document.fonts.load('900 60px "Flash Korean"', '라이센스' + d.name + d.team.nameKo)]).catch(() => []);

const soon = (f: () => void) => { setTimeout(f, 24); };

/** the card in space. Painted piece by piece over a few frames, so nothing stops while it is made */
export class LicenseCard {
  readonly el: HTMLElement; readonly body = div('lic__b'); private f: HTMLCanvasElement; private b: HTMLCanvasElement; private rain = el('i'); private foilE = div('lic__foil', this.rain); private flat = false; private glare = div('lic__glare');
  private x = 0; private y = 0; private vx = 0; private vy = 0; private tx = 0; private ty = 0; private turn = 0; private side = 0; private t = 0; private kick = 0; private raf = 0; private last = 0; private free = 0; private off: () => void; private spun = 0; private next: (() => void) | null = null; private url = ''; private job = 0;
  d: Data;
  constructor(private c: Ctx, cls = '', private lean = 1, private res = 1, records?: SchoolRecords) {
    this.d = dataOf(c, records); this.f = canvas(W * res, H * res); this.b = canvas(W * res, H * res);
    this.body.append(...[-0.08, 0.08].map((z) => { const e = div('lic__edge'); e.style.transform = `translateZ(${z}rem)`; return e; }), div('lic__face', this.f, this.foilE, this.glare), div('lic__face lic__face--b', this.b, div('lic__glare'))); this.el = div('lic ' + cls, this.body);
    // a machine that struggles with the race gets a card without the foil
    this.flat = c.host.perf?.().tier === 'low'; if (this.flat) this.el.classList.add('lic--flat');
    this.foilE.style.visibility = 'hidden'; void ready(this.d).then(() => this.paint());
    const move = (e: PointerEvent) => { this.free = 2.2; this.tx = clamp((e.clientX / innerWidth - 0.5) * 2, -1, 1); this.ty = clamp((e.clientY / innerHeight - 0.5) * 2, -1, 1); }; window.addEventListener('pointermove', move); this.off = () => window.removeEventListener('pointermove', move);
    this.pose(0); if (!reducedMotion()) this.raf = requestAnimationFrame(this.loop);
  }
  private draw(c: HTMLCanvasElement, f: (g: G, d: Data) => void) { const g = c.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.scale(this.res, this.res); f(g, this.d); }
  paint() {
    const my = ++this.job; this.el.dataset.k = this.d.grade.k; this.draw(this.f, front); soon(() => { if (my === this.job) this.draw(this.b, back); });
    if (!this.flat) soon(() => soon(() => {
      if (my !== this.job) return; const m = canvas(W / 2, H / 2), q = m.getContext('2d')!; q.scale(0.5, 0.5); foil(q, this.d);
      m.toBlob((z) => { if (!z || my !== this.job) return; const old = this.url; this.url = URL.createObjectURL(z); this.foilE.style.maskImage = `url(${this.url})`; this.foilE.style.visibility = ''; if (old) setTimeout(() => URL.revokeObjectURL(old), 400); });
    }));
  }
  /** what stands on it now; with `grade` it still wears the colours of that class */
  fill(records = this.c.host.lessons(), grade?: Grade) { this.d = dataOf(this.c, records); if (grade) this.d.grade = grade; this.paint(); }
  flip() { this.side = 1 - this.side; if (reducedMotion()) { this.turn = this.side * 180; this.pose(0); } }
  /** once round its axis; `at` happens while nobody sees the front */
  spin(at: () => void) { if (reducedMotion()) { at(); return; } this.spun = 1e-3; this.next = at; }
  /** something hit it at this place (-1..1) */
  hit(x: number, y: number, k = 1) { this.vx += y * 260 * k; this.vy -= x * 260 * k; this.kick = k; }
  private loop = (now: number) => {
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; if (!this.el.isConnected && this.t > 1) { this.dispose(); return; }
    this.t += dt; this.free = Math.max(0, this.free - dt); this.pose(dt); this.raf = requestAnimationFrame(this.loop);
  };
  private pose(dt: number) {
    const own = Math.min(1, this.free), wx = Math.sin(this.t * 0.7) * 0.55 * (1 - own) + this.tx * own, wy = Math.sin(this.t * 0.53 + 1) * 0.4 * (1 - own) + this.ty * own, gx = -wy * 9 * this.lean, gy = wx * 15 * this.lean;
    for (let q = dt; q > 1e-6; q -= 0.017) { const h = Math.min(q, 0.017); this.vx += (gx - this.x) * 60 * h - this.vx * 9 * h; this.vy += (gy - this.y) * 60 * h - this.vy * 9 * h; this.x += this.vx * h; this.y += this.vy * h; }
    this.turn += (this.side * 180 - this.turn) * (1 - Math.exp(-dt * 8)); this.kick *= Math.exp(-dt * 6);
    let round = 0; if (this.spun) { this.spun = Math.min(1, this.spun + dt / 0.82); const k = this.spun < 0.5 ? 4 * this.spun ** 3 : 1 - (-2 * this.spun + 2) ** 3 / 2; round = k * 360; if (this.next && k > 0.42) { const f = this.next; this.next = null; f(); } if (this.spun >= 1) this.spun = 0; }
    // light only slides over the card, nothing is painted again
    const a = this.y / 15 / this.lean, b = this.x / 9 / this.lean; this.body.style.transform = `rotateX(${this.x.toFixed(2)}deg) rotateY(${(this.y + this.turn + round).toFixed(2)}deg)`;
    this.glare.style.transform = `translate(${(a * 23).toFixed(2)}%, ${(b * 26).toFixed(2)}%)`; if (this.flat) return;
    this.rain.style.transform = `translateX(${(a * 26 + b * 11).toFixed(2)}%)`; this.foilE.style.opacity = ((0.42 + 0.4 * Math.min(1, Math.abs(a) + Math.abs(b) + this.kick)) * (this.d.grade.k === 'B' ? 0.8 : 1)).toFixed(3);
  }
  dispose() { cancelAnimationFrame(this.raf); this.off(); this.job++; if (this.url) URL.revokeObjectURL(this.url); this.url = ''; }
  /** where a slot is on the screen: middle and radius, px; and -1..1 across the card */
  slot(i: number) { const q = this.el.getBoundingClientRect(), k = q.width / W; return { x: q.left + SLOT.x(i) * k, y: q.top + SLOT.y * k, r: SLOT.r * k, u: (SLOT.x(i) / W) * 2 - 1, v: (SLOT.y / H) * 2 - 1 }; }
  /** as a picture for others */
  async save() {
    await ready(this.d); const c = canvas(1920, 1300), g = c.getContext('2d')!, bg = g.createLinearGradient(0, 0, 1920, 1300); bg.addColorStop(0, '#171b22'); bg.addColorStop(1, '#0b0d11'); g.fillStyle = bg; g.fillRect(0, 0, 1920, 1300); g.fillStyle = '#ff3d14'; slant(g, 1180, 0, 240, 1300); g.fill(); g.fillStyle = 'rgba(255,61,20,.4)'; slant(g, 1450, 0, 46, 1300); g.fill();
    g.save(); g.translate(104, 110); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 70; g.shadowOffsetY = 34; g.fillStyle = '#000'; card(g); g.fill(); g.shadowColor = 'transparent'; front(g, this.d);
    // the foil stands still in a picture: one angle of it
    const f = canvas(), q = f.getContext('2d')!; foil(q, this.d); q.globalCompositeOperation = 'source-in'; const r = q.createLinearGradient(200, 0, W, H); RAINBOW.forEach((s, i) => r.addColorStop(i / (RAINBOW.length - 1), s)); q.fillStyle = r; q.fillRect(0, 0, W, H); g.globalCompositeOperation = this.d.grade.k === 'B' ? 'multiply' : 'screen'; g.globalAlpha = 0.34; g.drawImage(f, 0, 0); g.restore();
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png')); if (!blob) return; const u = URL.createObjectURL(blob), a = el('a') as HTMLAnchorElement; a.href = u; a.download = 'flash-one-license.png'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  }
}
const RAINBOW = ['#ff5ea8', '#ffd45e', '#6dffb0', '#5ec8ff', '#b07bff', '#ff5ea8'];

/** the small one in the corner of the school: the way to the big one */
export function licenseTile(c: Ctx, open: () => void): HTMLElement {
  const k = new LicenseCard(c, 'lic--s', 0.7, 0.4), e = div('lict f', k.el); e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', k.d.grade.name); e.addEventListener('click', () => { c.host.uiSound('select'); open(); }); return e;
}
/** a medal that flies into its slot and stays there; the class goes up if it was the one that was missing */
export function stamping(c: Ctx, lesson: LessonId, before: { medal: Rank | null; score: number } | null, medal: Rank) {
  const now = c.host.lessons(), was: SchoolRecords = { ...now }; if (before) was[lesson] = before; else delete was[lesson];
  const old = gradeOf(was), next = gradeOf(now), i = LESSONS.findIndex((l) => l.id === lesson), k = new LicenseCard(c, 'lic--f', 0.8, 0.62, was), layer = div('trp__fly'), up = old !== next;
  return {
    el: k.el, layer, up: up ? next.name : '',
    /** from there (px) into the slot, spinning on edge on the way; `done` when it is in */
    go(from: { x: number; y: number; r: number }, ms: number, done: () => void) {
      const to = k.slot(i), q = Math.round(Math.min(320, from.r * 2.6)), m = canvas(q, q); m.className = 'trp__coin'; coin(m.getContext('2d')!, q / 2, q / 2, q * 0.42, medal, String(i + 1));
      const size = to.r / 0.42; m.style.width = m.style.height = size + 'px'; m.style.left = to.x - size / 2 + 'px'; m.style.top = to.y - size / 2 + 'px'; layer.append(m);
      const g = from.r / to.r, dx = from.x - to.x, dy = from.y - to.y;
      m.animate([{ transform: `translate(${dx}px,${dy}px) scale(${g}) rotateY(0)` }, { transform: `translate(${dx * 0.9}px,${dy - from.r * 0.3}px) scale(${g * 1.08}) rotateY(180deg)`, offset: 0.3 }, { transform: 'translate(0,0) scale(1) rotateY(720deg)' }], { duration: ms, easing: 'cubic-bezier(.5,0,.9,.55)', fill: 'both' }).onfinish = () => {
        k.fill(now, old); k.hit(to.u, to.v, 1.1); const ring = div('trp__ring'); ring.style.left = to.x + 'px'; ring.style.top = to.y + 'px'; ring.style.setProperty('--r', to.r + 'px'); layer.replaceChildren(ring); done();
        if (up) setTimeout(() => { c.host.uiSound('sweep'); k.spin(() => { k.fill(now); c.host.uiSound('gain'); }); }, 260);
      };
    },
    /** as if it had always been there */
    set() { layer.replaceChildren(); k.fill(now); },
  };
}
/** the card in the hand */
export function licensePage(c: Ctx, back: () => void): Page {
  const { host } = c, k = new LicenseCard(c, 'lic--l'), n = passed(k.d.records), up = GRADES.find((g) => g.at > n);
  const flip = button('뒤집기', () => { host.uiSound('sweep'); k.flip(); }), save = button('이미지 저장', () => { host.uiSound('select'); void k.save().then(() => host.uiSound('coin')); }, 'btn--main');
  const steps = div('lics', ...GRADES.slice(1).map((g) => div('lics__g' + (n >= g.at ? ' on' : '') + (g === k.d.grade ? ' is-now' : '') + (g === up ? ' is-next' : ''), el('b', '', g.k), el('i', '', `${Math.min(n, g.at)}/${g.at}`))));
  host.showCar(c.profile.players[0].teamId, c.profile.players[0].seat); host.stage('school');
  const e = page('licp', '면허증', [H_OK, H_BACK], k.el, steps, div('licp__a', save, flip));
  k.el.addEventListener('click', () => flip.click());
  if (!reducedMotion()) k.el.animate([{ transform: 'translateY(34rem) rotate(-9deg) scale(.8)' }, { transform: 'none' }], { duration: 760, easing: SNAP });
  return { id: 'license', el: e, pane: [104, 0, 0.84], depth: 3, first: () => save, back, leave: () => k.dispose() };
}
