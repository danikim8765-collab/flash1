/** One cursor for keyboard, mouse and gamepad: DOM focus. Focusable things carry class "f". */
import type { UiSound } from './contract';
import { reducedMotion } from './dom';
import { SNAP } from './motion';
export type NavDir = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'start';
export interface Focusable extends HTMLElement {
  /** Focus itself plays a preview in place of the usual move sound. */
  ownFocusSound?: boolean;
  /** handles left/right itself (steppers, sliders); return false to let the cursor move on */
  adjust?: (dir: -1 | 1) => boolean;
  /** explicit neighbours, for places where geometry is ambiguous */
  go?: Partial<Record<'up' | 'down' | 'left' | 'right', () => HTMLElement | null | undefined>>;
}
export interface Page {
  id: string; el: HTMLElement;
  /** element that gets the cursor first */
  first?: () => HTMLElement | null | undefined;
  back?: () => void;
  /** the Start button / a global accept */
  start?: () => void;
  padInput?: () => void;
  key?: (e: KeyboardEvent) => boolean;
  leave?: () => void;
  /** how far the dark panes reach in from the left and the right edge (rem), and how solid they are */
  pane?: [left: number, right: number, solid?: number];
  /** covers the whole screen with a picture of its own: the 3D behind it need not be drawn */
  full?: boolean;
  /** how deep in the menus: decides which way screens slide */
  depth?: number;
}

export class Nav {
  page: Page | null = null;
  shownAt = 0;
  /** last kind of input used, switches the key hints */
  device: 'key' | 'pad' | 'mouse' = 'key';
  onDevice: (d: 'key' | 'pad' | 'mouse') => void = () => {};
  private moved = false;
  constructor(private sound: (k: UiSound) => void) {
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) { this.moved = true; if (e.pointerType === 'mouse') this.setDevice('mouse'); this.hover(e); } });
    window.addEventListener('focusin', (e) => { const f = (e.target as Element).closest?.<HTMLElement>('.f'); if (f) this.cursor(f); });
    window.addEventListener('click', (e) => { const f = (e.target as Element).closest?.<HTMLElement>('.f'); if (f && this.page?.el.contains(f)) press(f); }, true);
    window.addEventListener('pointerdown', (e) => {
      if (!this.page) return;
      // a click on empty space must not drop the cursor
      if (!(e.target as Element).closest?.('.f, input')) e.preventDefault();
    });
  }
  /** the white slab travels: it leaves the old row on the side it is heading for and comes into the new one from the other */
  private at: HTMLElement | null = null;
  private cursor(f: HTMLElement) {
    const to = f.closest<HTMLElement>('.fld') ?? f, from = this.at; if (to === from) return; this.at = to;
    let x = 1, y = 0; const near = !!from?.isConnected && !!this.page?.el.contains(from);
    if (near) { const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(), dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top + b.height / 2 - a.top - a.height / 2; if (Math.abs(dy) > Math.abs(dx) * 0.6) { x = 0; y = Math.sign(dy); } else x = Math.sign(dx) || 1; }
    for (const e of [from, to]) if (e) { e.style.setProperty('--dx', String(x)); e.style.setProperty('--dy', String(y)); }
    to.classList.remove('lost');
    if (near) { from.classList.add('lost'); setTimeout(() => { if (this.at !== from) from.classList.remove('lost'); }, 200); }
  }
  private setDevice(d: 'key' | 'pad' | 'mouse') { if (d !== this.device) { this.device = d; this.onDevice(d); } }
  private hover(e: PointerEvent) {
    if (!this.page || !this.moved || document.activeElement instanceof HTMLInputElement) return;
    const f = (e.target as Element).closest?.<HTMLElement>('.f');
    if (f && f !== document.activeElement && this.page.el.contains(f) && !f.hasAttribute('aria-disabled')) { f.focus({ preventScroll: true }); this.moveSound(f); }
  }
  open(p: Page | null) {
    if (this.page && this.page !== p) this.page.leave?.();
    this.page = p; this.shownAt = performance.now(); this.moved = false;
    if (p) this.focusFirst(); else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }
  focusFirst() {
    const p = this.page; if (!p) return;
    const f = p.first?.() ?? this.items()[0];
    f?.focus({ preventScroll: true });
  }
  items(): HTMLElement[] {
    if (!this.page) return [];
    return [...this.page.el.querySelectorAll<HTMLElement>('.f')].filter((e) => !e.hasAttribute('aria-disabled') && e.offsetParent !== null);
  }

  private key(e: KeyboardEvent) {
    const p = this.page;
    // the key press that opened this page may still be bubbling
    if (!p || e.isComposing || e.timeStamp < this.shownAt) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (p.key?.(e)) { e.preventDefault(); return; }
    const typing = document.activeElement instanceof HTMLInputElement;
    const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', NumpadEnter: 'ok', Escape: 'back' } as Record<string, NavDir>)[e.code]
      ?? (typing ? undefined : ({ KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Space: 'ok', Backspace: 'back' } as Record<string, NavDir>)[e.code]);
    if (e.code === 'Tab') { this.setDevice('key'); this.trapTab(e); return; }
    if (!dir) return;
    // the caret has the arrows until it reaches the end of the name
    if (typing && (dir === 'left' || dir === 'right')) { const f = document.activeElement as HTMLInputElement, n = f.selectionStart, all = f.selectionEnd !== n; if (all || (dir === 'left' ? n !== 0 : n !== f.value.length)) return; }
    if (e.repeat && (dir === 'ok' || dir === 'back')) { e.preventDefault(); return; }
    this.setDevice('key');
    e.preventDefault();
    this.act(dir);
  }
  /** from the gamepad */
  pad(dir: NavDir) {
    if (!this.page) return;
    if (performance.now() - this.shownAt < 120 && (dir === 'ok' || dir === 'back' || dir === 'start')) return;
    this.setDevice('pad'); this.act(dir);
  }
  private trapTab(e: KeyboardEvent) {
    const it = this.items(); if (!it.length) return;
    const i = it.indexOf(document.activeElement as HTMLElement), n = (i + (e.shiftKey ? -1 : 1) + it.length) % it.length;
    e.preventDefault(); it[n].focus(); this.reveal(it[n]); this.moveSound(it[n]);
  }

  private act(dir: NavDir) {
    const p = this.page!; let cur = document.activeElement as Focusable | null;
    if (dir === 'back') { if (cur instanceof HTMLInputElement) { cur.blur(); (cur.closest('.f') as HTMLElement | null)?.focus(); } if (p.back) { this.sound('back'); p.back(); } return; }
    if (dir === 'start') { if (p.start) p.start(); else cur?.click(); return; }
    if (!cur || !p.el.contains(cur) || cur === document.body) { this.focusFirst(); if (dir !== 'ok') return; cur = document.activeElement as Focusable | null; }
    if (!cur) return;
    if (dir === 'ok') {
      if (cur instanceof HTMLInputElement) { this.step(cur, 'down'); return; }
      cur.click(); return;
    }
    if ((dir === 'left' || dir === 'right') && cur.adjust && cur.adjust(dir === 'left' ? -1 : 1)) return;
    this.step(cur, dir);
  }
  private step(cur: Focusable, dir: 'up' | 'down' | 'left' | 'right') {
    const t = cur.go?.[dir]?.() ?? this.find(cur, dir);
    if (t && t !== cur) { t.focus({ preventScroll: true }); this.reveal(t); this.moveSound(t); }
  }
  private moveSound(t: Focusable) {
    if (!t.ownFocusSound) this.sound('move');
  }
  private reveal(t: HTMLElement) { t.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  /** nearest neighbour in a direction; wraps inside a column */
  private find(cur: HTMLElement, dir: 'up' | 'down' | 'left' | 'right'): HTMLElement | null {
    const a = cur.getBoundingClientRect(), vert = dir === 'up' || dir === 'down', sgn = dir === 'down' || dir === 'right' ? 1 : -1;
    let best: HTMLElement | null = null, bs = Infinity, wrap: HTMLElement | null = null, ws = -Infinity;
    for (const e of this.items()) {
      if (e === cur) continue;
      const b = e.getBoundingClientRect();
      const ac = vert ? a.top + a.height / 2 : a.left + a.width / 2, bc = vert ? b.top + b.height / 2 : b.left + b.width / 2;
      const over = vert ? Math.min(a.right, b.right) - Math.max(a.left, b.left) : Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const edge = vert ? (sgn > 0 ? b.top - a.bottom : a.top - b.bottom) : (sgn > 0 ? b.left - a.right : a.left - b.right);
      if ((bc - ac) * sgn > 4 && edge > -Math.min(vert ? a.height : a.width, vert ? b.height : b.width) * 0.5) {
        const s = Math.max(0, edge) + (over > 0 ? 0 : -over * 2.4 + 60) + Math.abs(vert ? a.left - b.left : a.top - b.top) * 0.05;
        if (s < bs) { bs = s; best = e; }
      } else if (vert && over > 0) { const s = -(bc - ac) * sgn; if (s > ws) { ws = s; wrap = e; } }
    }
    return best ?? wrap;
  }
}

/** the answer to a press, on the thing that was pressed, before anything else happens */
export function press(f: HTMLElement) {
  if (reducedMotion()) return;
  f.classList.remove('hit'); void f.offsetWidth; f.classList.add('hit'); setTimeout(() => f.classList.remove('hit'), 320);
  f.animate([{ scale: '.965' }, { scale: '1' }], { duration: 300, easing: SNAP });
}
