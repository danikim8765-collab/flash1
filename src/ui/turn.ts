/** Mouse, finger and two fingers on a page, as a hand on the car behind it (CarHand). One finger or the mouse turns, two fingers or the wheel go nearer, a short press is a press. */
import type { CarHand } from './contract';

export interface Turning {
  /** may one go nearer here? */
  zoom: boolean;
  /** does it run on when let go */
  glide: () => boolean;
  /** a short press that moved nothing; was it on the car? */
  tap?: (car: boolean) => void;
  /** something has been moved, once per touch */
  used?: () => void;
}
/** what is pressed for its own sake */
const OWN = '.f, .tiles, input';
/** how far a press may stray (px), and how long it may take */
const SLOP = { mouse: 4, touch: 9 }, SHORT = 450;
/** the speed of a finger is that of its last moments (ms): one that waited before it let go has none */
const LAST = 90;

/** `drop` lets go; call it when the page is left */
export function turnable(el: HTMLElement, hand: CarHand, o: Turning): { drop(): void } {
  const at = new Map<number, { x: number; y: number }>(); let moved = false, t0 = 0, sx = 0, sy = 0, pressed: boolean | null = null, scale = 1; let way: { t: number; x: number; y: number }[] = [];
  const box = () => el.getBoundingClientRect(), place = (x: number, y: number): [number, number] => { const b = box(); return [(2 * (x - b.left)) / b.width - 1, 1 - (2 * (y - b.top)) / b.height]; };
  const use = () => { if (!moved) { moved = true; o.used?.(); } }, end = (vx = 0, vy = 0) => { at.clear(); way = []; el.classList.toggle('turning', false); hand.release(vx, vy); };
  const speed = (now: number): [number, number] => { const a = way.find((q) => now - q.t < LAST), b = way[way.length - 1]; if (!a || a === b) return [0, 0]; const s = Math.max(.016, (now - a.t) / 1000) * box().height; return [(b.x - a.x) / s, (b.y - a.y) / s]; };
  const pair = () => { const [a, b] = [...at.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  el.addEventListener('pointerdown', (e) => {
    if (!at.size) pressed = null; if (e.button > 0 || at.size >= (o.zoom ? 2 : 1) || (e.target as Element | null)?.closest?.(OWN)) return;
    // the finger belongs to the car now, wherever it goes
    try { el.setPointerCapture(e.pointerId); } catch { /* it is gone already */ }
    at.set(e.pointerId, { x: e.clientX, y: e.clientY }); way = []; if (at.size > 1) { use(); return; }
    moved = false; t0 = performance.now(); sx = e.clientX; sy = e.clientY; el.classList.toggle('turning', true); hand.grab();
  });
  el.addEventListener('pointermove', (e) => {
    const p = at.get(e.pointerId); if (!p) return;
    if (!moved) { if (Math.hypot(e.clientX - sx, e.clientY - sy) < (e.pointerType === 'mouse' ? SLOP.mouse : SLOP.touch)) return; use(); p.x = e.clientX; p.y = e.clientY; way = [{ t: e.timeStamp, x: p.x, y: p.y }]; return; }
    const H = box().height;
    if (at.size > 1) { const a = pair(); p.x = e.clientX; p.y = e.clientY; const b = pair(); hand.pinch(b.d / a.d, ...place(b.x, b.y)); hand.slide((b.x - a.x) / H, (b.y - a.y) / H); return; }
    hand.drag((e.clientX - p.x) / H, (e.clientY - p.y) / H); p.x = e.clientX; p.y = e.clientY; way.push({ t: e.timeStamp, x: p.x, y: p.y }); if (way.length > 40) way.shift();
  });
  el.addEventListener('pointerup', (e) => {
    if (!at.delete(e.pointerId)) return; if (at.size) { way = []; return; } if (!moved && performance.now() - t0 < SHORT) pressed = hand.hits(...place(sx, sy)); end(...(o.glide() ? speed(e.timeStamp) : [0, 0] as const));
  });
  for (const k of ['pointercancel', 'lostpointercapture'] as const) el.addEventListener(k, (e) => { if (at.delete((e as PointerEvent).pointerId) && !at.size) end(); });
  // the click comes last of all. Acting any sooner would let it fall on whatever the next page has in this place
  el.addEventListener('click', () => { const p = pressed; pressed = null; if (p !== null) o.tap?.(p); });
  el.addEventListener('wheel', (e) => {
    if (!o.zoom) return; e.preventDefault(); const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1); moved = false; use(); hand.pinch(Math.exp(-Math.max(-160, Math.min(160, px)) * (e.ctrlKey ? .01 : .0018)), ...place(e.clientX, e.clientY));
  }, { passive: false });
  // two fingers on the touchpad of a Mac (Safari). On an iPad the fingers themselves have been counted already
  for (const k of ['gesturestart', 'gesturechange'] as const) el.addEventListener(k, (ev) => {
    const e = ev as Event & { scale: number; clientX: number; clientY: number }; e.preventDefault(); if (k === 'gesturechange' && o.zoom && !at.size) { moved = false; use(); hand.pinch(e.scale / scale, ...place(e.clientX, e.clientY)); } scale = k === 'gesturestart' ? 1 : e.scale;
  }, { passive: false });
  return { drop() { pressed = null; if (at.size) end(); } };
}
