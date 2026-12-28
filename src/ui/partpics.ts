/** Small pictures of the parts: one drawing per slot, changed by what makes the part different. */
import { partById, type Slot } from '../data/parts';

const svg = (s: string) => `<svg class="pic" viewBox="0 0 64 64" aria-hidden="true" fill="currentColor">${s}</svg>`;
const S = 'var(--signal)', line = (d: string, w: number, c = 'currentColor') => `<path fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="square" d="${d}"/>`;
const bolt = (x: number, y: number, k: number, c = S) => `<path fill="${c}" transform="translate(${x} ${y}) scale(${k})" d="M7 0L0 13h6l-2 11L13 9H7z"/>`;

const FRONT = [[3, 0], [2, 0], [4, 0], [3, 1], [4, 1]] as const;
/** seen from in front: the nose, the planes to both sides, the end plates */
function front(n: number): string {
  const [planes, out] = FRONT[n], g = n === 1 ? 6.4 : 5.6, y0 = 50; let s = '';
  for (let i = 0; i < planes; i++) { const y = y0 - i * g, x = 5 + i * 1.6, w = i ? 2.6 : 3.6, c = (n === 2 && i === 3) || (n === 1 && !i) || (n > 2 && i === planes - 1) || (!n && !i) ? S : 'currentColor'; s += line(`M${x} ${y - i * 1.2}Q17 ${y - i * 2.2} 27 ${y - 1}M${64 - x} ${y - i * 1.2}Q47 ${y - i * 2.2} 37 ${y - 1}`, w, c); }
  const h = y0 - planes * g - 3; s += out ? `<path d="M8 54L2 54Q1 40 6 ${h - 3}L10 ${h - 3}Q6 42 8 54zM56 54L62 54Q63 40 58 ${h - 3}L54 ${h - 3}Q58 42 56 54z"/>` : `<path d="M2 ${h}h5v${54 - h}H2zM57 ${h}h5v${54 - h}h-5z"/>`;
  return s + '<path d="M26 10h12l3 40q-9 7-18 0z"/>';
}
/** seen from behind: end plates, main plane, flap */
function rear(n: number): string {
  const [top, main, flap] = [[18, 7, 6], [24, 4, 3.4], [9, 11, 9], [16, 6, 9], [13, 8, 7]][n]; let s = `<path d="M4 ${top - 3}h6v${54 - top}H4zM54 ${top - 3}h6v${54 - top}h-6z"/><path fill="${S}" d="M11 ${top}h42v${flap}H11z"/><path d="M11 ${top + flap + (n === 3 ? 8 : 3)}h42v${main}H11z"/>`;
  if (n === 3) s += line(`M20 ${top + flap + 4}h24`, 1.6);
  if (n === 4) s += `<path d="M14 45h36v4H14z"/><path fill="${S}" d="M14 51h36v3H14z"/>`; else s += `<path d="M29.500 ${top + flap + main + 4}h5V56h-5z"/>`;
  return s;
}
function brake(n: number): string {
  const r = 26, holes = [6, 14, 8, 6, 0][n]; let s = `<path fill-rule="evenodd" d="M30 ${32 - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 0 1 0-${2 * r}zM30 21.500a10.500 10.500 0 1 0 0 21a10.500 10.500 0 0 0 0-21z`;
  for (let i = 0; i < holes; i++) { const a = (i / holes) * Math.PI * 2 + 0.4, q = n === 1 && i % 2 ? 14.4 : n === 1 ? 21.4 : 18, k = n === 1 ? 1.9 : 2.6, x = 30 + Math.cos(a) * q, y = 32 + Math.sin(a) * q; s += `M${(x - k).toFixed(1)} ${y.toFixed(1)}a${k} ${k} 0 1 0 ${2 * k} 0a${k} ${k} 0 1 0-${2 * k} 0z`; }
  s += '"/>'; if (n === 4) s += `<circle cx="30" cy="32" r="18" fill="none" stroke="${S}" stroke-width="3"/>`;
  const [a, b] = n === 2 ? [-62, 62] : [-38, 38], p = (d: number, q: number) => `${(30 + Math.cos((d * Math.PI) / 180) * q).toFixed(1)} ${(32 + Math.sin((d * Math.PI) / 180) * q).toFixed(1)}`;
  s += `<path fill="${S}" d="M${p(a, 32)}A32 32 0 0 1 ${p(b, 32)}L${p(b, 15)}A15 15 0 0 0 ${p(a, 15)}z"/>`; return n === 3 ? s + bolt(38, 20, 1, '#0b0d11') : s;
}
/** a coil over a damper */
function susp(n: number): string {
  const coils = [5, 3, 8, 5, 5][n], w = [4.4, 3.8, 4.6, 4.2, 4.2][n], x0 = 17, x1 = 47; let s = `<circle cx="32" cy="6" r="4.500"/><circle cx="32" cy="58" r="4.500"/><path d="M20 10h24v5H20zM20 49h24v5H20z"/><path d="M29 15h6v34h-6z" opacity=".55"/>`;
  for (let i = 0; i < coils; i++) { const y = 18 + (i * 29) / coils, h = 29 / coils; s += line(`M${x0} ${y + h * 0.75}L${x1} ${y + h * 0.25}`, w, n === 4 || i === (coils >> 1) || n === 2 ? S : 'currentColor'); }
  if (n === 3) s += `<path fill="${S}" d="M51 16h9v32h-9z"/>` + line('M46 13h9v4', 2.6);
  if (n === 4) s += line('M8 20v24M4 26l4-6 4 6M4 38l4 6 4-6M56 20v24M52 26l4-6 4 6M52 38l4 6 4-6', 2.6);
  return s;
}
function battery(n: number): string {
  const [x, w] = n === 2 ? [3, 58] : n === 1 ? [13, 38] : [8, 48]; let s = `<path fill-rule="evenodd" d="M${x} 16h${w}v38H${x}zM${x + 5} 21v28h${w - 10}V21z"/><path d="M${x + 7} 10h9v6h-9zM${x + w - 16} 10h9v6h-9z"/>`;
  if (n === 2) for (let i = 0; i < 4; i++) s += `<path fill="${i < 3 ? 'currentColor' : S}" d="M${x + 8 + i * 11} 24h8.500v22h-8.500z"/>`;
  else if (n === 0) s += `<path fill="${S}" d="M16 24h10v22H16z"/><path d="M28 24h10v22H28z" opacity=".5"/>`;
  else if (n === 4) s += `<path fill="${S}" d="M16 24h32v22H16z"/>` + bolt(25.500, 23, 1, '#0b0d11');
  else s += bolt(n === 3 ? 21 : 25.500, n === 3 ? 20 : 23, n === 3 ? 1.55 : 1); return s;
}
function engine(n: number): string {
  const block = '<path d="M6 21l13-8 9 15-13 8zM58 21l-13-8-9 15 13 8zM18 38l11-6h6l11 6v11H18z"/><path d="M11 52h42v6H11z"/>';
  if (n === 1) return '<path d="M6 33l11-7 7 11-11 7zM58 33l-11-7-7 11 11 7zM20 44l9-4h6l9 4v7H20z"/><path d="M11 53h42v6H11z"/>' + `<path fill="${S}" fill-rule="evenodd" d="M32 4a14 14 0 0 1 14 14h9V9h-8.500A17 17 0 0 0 32 1zM32 6a12 12 0 1 0 0 24a12 12 0 0 0 0-24zM32 13a5 5 0 1 1 0 10a5 5 0 0 1 0-10z"/>`;
  if (n === 2) return block + `<g fill="${S}"><path d="M15 1h8l-2 10h-4zM28 1h8l-2 15h-4zM41 1h8l-2 10h-4z"/></g>`;
  if (n === 3) return block + `<path fill="${S}" d="M32 3q8 10 8 15a8 8 0 0 1-16 0q0-5 8-15z"/>`;
  if (n === 4) return `<g fill="${S}"><path d="M6 21l13-8 9 15-13 8zM58 21l-13-8-9 15 13 8z"/></g><path d="M18 38l11-6h6l11 6v11H18z"/><path d="M11 52h42v6H11z"/><circle cx="32" cy="12" r="8"/><circle cx="32" cy="12" r="3.500" fill="${S}"/>`;
  return block + `<circle cx="32" cy="16" r="6" fill="${S}"/>`;
}
const DRAW: Record<Slot, (n: number) => string> = { engine, front, rear, brake, susp, battery };
export function partPic(id: string): string { const p = partById(id); return p ? svg(DRAW[p.slot](+id.slice(p.slot.length))) : ''; }
