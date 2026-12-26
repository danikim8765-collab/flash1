/** Tiny DOM toolkit. Writers cache their last value so per-frame code only touches the DOM on change. */
export type Kid = Node | string | number | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}
export const div = (cls?: string, ...kids: Kid[]) => el('div', cls, ...kids);
export const span = (cls?: string, ...kids: Kid[]) => el('span', cls, ...kids);
/** element from an HTML/SVG string (trusted, built in code only) */
export function raw(html: string, cls?: string): HTMLElement { const e = document.createElement('span'); if (cls) e.className = cls; e.innerHTML = html; return e; }
export const lamps = (n: number, cls = ''): HTMLElement => { const e = span('lamps ' + cls); for (let i = 0; i < n; i++) e.append(el('i')); e.setAttribute('aria-hidden', 'true'); return e; };
/** lights the first n lamps of a lamps() element */
export function setLamps(e: HTMLElement, n: number) { const k = e.children; for (let i = 0; i < k.length; i++) k[i].classList.toggle('on', i < n); }

/** cached text writer */
export class Txt {
  private v = '';
  private readonly n: Text;
  constructor(readonly el: HTMLElement) { this.n = document.createTextNode(''); el.textContent = ''; el.append(this.n); }
  set(v: string) { if (v !== this.v) { this.v = v; this.n.data = v; } }
}
/** cached className modifier: swaps one class out of a family */
export class Cls {
  private v = '';
  constructor(readonly el: Element) {}
  get now() { return this.v; }
  set(v: string) { if (v !== this.v) { if (this.v) this.el.classList.remove(this.v); if (v) this.el.classList.add(v); this.v = v; } }
}
/** cached boolean class */
export class Flag {
  private v = false;
  constructor(readonly el: Element, readonly cls: string) {}
  set(v: boolean) { if (v !== this.v) { this.v = v; this.el.classList.toggle(this.cls, v); } }
  get on() { return this.v; }
}
/** cached inline style, for transforms and colours */
export class Sty {
  private v = '';
  constructor(readonly el: HTMLElement | SVGElement, readonly prop: string) {}
  set(v: string) { if (v !== this.v) { this.v = v; this.el.style.setProperty(this.prop, v); } }
}
/** quantised scale along one axis */
export class Bar {
  private q = -1;
  constructor(readonly el: HTMLElement, readonly axis: 'X' | 'Y' = 'X', readonly steps = 200) {}
  set(v: number) { const q = Math.round((v < 0 ? 0 : v > 1 ? 1 : v) * this.steps); if (q !== this.q) { this.q = q; this.el.style.transform = `scale${this.axis}(${q / this.steps})`; } }
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** restart a CSS animation class */
export function replay(e: HTMLElement, cls: string) { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
