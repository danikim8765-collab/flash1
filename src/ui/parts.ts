/** Menu building blocks. Everything focusable is a slab that inverts to flash white. */
import type { UIHost } from './contract';
import { div, el, lamps, raw, setLamps, span, type Kid } from './dom';
import { ICON, PIC } from './icons';
import { nudge, pop, roll } from './motion';
import type { Focusable } from './nav';
import type { Assists } from '../core/types';
import { MEDAL_NAME } from './text';
import { logoSvg } from '../data/logos';
import { COMPOUNDS, teamById, type Compound, type TeamDef } from '../data/teams';

export const teamLogo = (t: TeamDef, mono?: string, cls = 'logo') => raw(logoSvg(t.id, { primary: t.ui, secondary: t.secondary, accent: t.accent }, mono), cls);
export const emblem = (cls = 'emblem') => raw(logoSvg('series', { primary: '#ff3d14', secondary: '#f7f6f2', accent: '#f7f6f2' }), cls);
export const tyreDot = (c: Compound, cls = '') => { const e = span('tyre ' + cls, c); e.style.setProperty('--c', COMPOUNDS[c].color); e.title = COMPOUNDS[c].nameKo; return e; };
export const teamVar = (e: HTMLElement, id: string) => { const t = teamById(id); e.style.setProperty('--team', t.ui); e.style.setProperty('--team2', t.secondary === '#15171c' || t.secondary === '#0b2540' || t.secondary === '#141a3a' || t.secondary === '#1c2126' ? t.accent : t.secondary); return e; };

export const bigMedal = (k: 'gold' | 'silver' | 'bronze') => { const e = div(`bigmedal bigmedal--${k}`, span('bigmedal__l'), span('bigmedal__k', MEDAL_NAME[k])); e.dataset.in = 'z'; e.dataset.at = '520'; return e; };

/** The wordmark with its five lamps. */
export function brand(cls = ''): HTMLElement {
  const b = div('brand ' + cls, lamps(5, 'brand__l'), span('brand__w', 'FLASH ONE'));
  b.setAttribute('aria-label', 'FLASH ONE'); return b;
}

export function button(text: string, onClick: () => void, cls = '', extra?: Kid): HTMLElement {
  const b = div('btn f ' + cls, span('btn__t', text), extra);
  b.tabIndex = 0; b.setAttribute('role', 'button'); b.addEventListener('click', () => { if (!b.hasAttribute('aria-disabled')) onClick(); });
  return b;
}
/** Primary start button: focusing it lights the five lamps in order. */
export function goButton(text: string, onClick: () => void): HTMLElement { return button(text, onClick, 'btn--go', lamps(5, 'btn__l')); }

/** one big thing to press: a picture, a name and at most one live figure. Nothing else fits on it, on purpose */
export function tile(name: string, pic: Kid, onClick: () => void, cls = '', live?: Kid): HTMLElement {
  const e = div('tile f ' + cls, div('tile__pic', pic), live ? div('tile__live', live) : null, span('tile__k', name), span('tile__lamp'));
  e.tabIndex = 0; e.setAttribute('role', 'button'); e.setAttribute('aria-label', name); e.addEventListener('click', onClick);
  return e;
}
/** The shape and accessible name travel with the amount, even in compact price tags. */
export function purse(n: number, cls = '', kind: 'gold' | 'points' = 'gold'): HTMLElement & { set(n: number, roll?: boolean): void } {
  const t = document.createTextNode(n.toLocaleString('en-US')), e = span('purse ' + cls, raw(kind === 'points' ? ICON.point : ICON.coin), span('purse__n', t)); let now = n;
  const label = kind === 'points' ? '포인트' : '골드';
  e.title = label;
  e.setAttribute('aria-label', n + ' ' + label);
  if (e.classList.contains('purse--top') || e.classList.contains('pot-balance')) e.append(span('purse__unit', label));
  return Object.assign(e, { set(v: number, rolling = false) { e.setAttribute('aria-label', v + ' ' + label); if (rolling && v !== now) { roll(t, v, (q) => Math.round(q).toLocaleString('en-US'), { from: now, ms: 520 }); pop(e, 1.16, 300); } else t.data = v.toLocaleString('en-US'); now = v; } });
}
/** a medal the size of a coin; null = the place where one could be */
export const disc = (k: 'gold' | 'silver' | 'bronze' | null, cls = '') => { const e = span('disc disc--' + (k ?? 'none') + ' ' + cls); if (k) e.setAttribute('aria-label', MEDAL_NAME[k]); return e; };
/** what is left for the player to do, as pictures: the wheel always, then the brake, the gas and the gears */
export const hands = (a: Assists, cls = 'hands') => span(cls, raw(PIC.wheel), a.autoBrake ? null : raw(PIC.brake), a.autoGas ? null : raw(PIC.gas), a.autoGear ? null : raw(PIC.gate));

export interface Row { el: Focusable; sync(): void }
interface RowBase { label: string }
function rowShell(host: UIHost, o: RowBase, cls: string, role: string): { el: Focusable; v: HTMLElement } {
  const v = span('opt__v');
  const e: Focusable = div('opt f ' + cls, span('opt__k', o.label), v);
  e.tabIndex = 0; e.setAttribute('role', role); e.setAttribute('aria-label', o.label); void host;
  return { el: e, v };
}
/** ◀ value ▶ with one lamp per value */
export function choice<T>(host: UIHost, o: RowBase & { values: readonly T[]; get: () => T; /** way: -1 turned left, 1 turned right */ set: (v: T, way: -1 | 1) => void; show: (v: T) => Kid; aria?: (v: T) => string; marks?: boolean; wrap?: boolean; open?: () => void; sound?: (v: T) => void }): Row {
  const { el: e, v } = rowShell(host, o, 'opt--choice', 'spinbutton');
  const L = raw(ICON.left, 'opt__a opt__a--l'), R = raw(ICON.right, 'opt__a opt__a--r'), t = span('opt__t');
  const marks = o.marks !== false && o.values.length <= 6 ? lamps(o.values.length, 'opt__m') : null;
  v.append(L, t, R); if (marks) e.append(marks); else e.classList.add('opt--nomark');
  const idx = () => Math.max(0, o.values.findIndex((q) => q === o.get()));
  const sync = () => {
    const i = idx(), val = o.values[i], k = o.show(val); t.replaceChildren(k instanceof Node ? k : String(k ?? ''));
    e.setAttribute('aria-valuetext', o.aria ? o.aria(val) : t.textContent ?? '');
    if (marks) for (let q = 0; q < marks.children.length; q++) marks.children[q].classList.toggle('on', q === i);
    L.classList.toggle('off', !o.wrap && i === 0); R.classList.toggle('off', !o.wrap && i === o.values.length - 1);
  };
  const change = (value: T, way: -1 | 1) => {
    o.set(value, way);
    if (o.sound) o.sound(value); else host.uiSound('toggle');
    sync();
  };
  const go = (d: number) => {
    const i = idx(), n = o.values.length; let j = i + d;
    if (o.wrap) j = (j + n) % n; else if (j < 0 || j >= n) return;
    change(o.values[j], d < 0 ? -1 : 1);
    nudge(t, d * 1.5); const a = d < 0 ? L : R; pop(a, 1.7, 260);
  };
  e.adjust = (d) => { go(d); return true; };
  e.addEventListener('click', (ev) => {
    const tgt = (ev.target as Element).closest?.('.opt__a');
    if (tgt === L) go(-1); else if (tgt === R) go(1);
    else if (o.open) { if (!o.sound) host.uiSound('select'); o.open(); }
    else { const i = idx(); if (i === o.values.length - 1 && !o.wrap) change(o.values[0], 1); else go(1); }
  });
  sync();
  return { el: e, sync };
}
export function toggle(host: UIHost, o: RowBase & { get: () => boolean; set: (v: boolean) => void; on?: string; off?: string }): Row {
  const { el: e, v } = rowShell(host, o, 'opt--toggle', 'switch');
  const t = span('opt__t'), lamp = lamps(1, 'opt__lamp'); v.append(t, lamp);
  const sync = () => { const b = o.get(); t.textContent = b ? o.on ?? '켬' : o.off ?? '끔'; setLamps(lamp, b ? 1 : 0); e.setAttribute('aria-checked', String(b)); };
  const flip = (b: boolean) => { if (b !== o.get()) { o.set(b); host.uiSound('toggle'); sync(); pop(lamp, b ? 1.9 : 0.5, 340); nudge(t, b ? 0.7 : -0.7); } };
  e.adjust = (d) => { flip(d > 0); return true; };
  e.addEventListener('click', () => flip(!o.get()));
  sync(); return { el: e, sync };
}
export function slider(host: UIHost, o: RowBase & { min: number; max: number; step: number; get: () => number; set: (v: number) => void; show: (v: number) => string }): Row {
  const { el: e, v } = rowShell(host, o, 'opt--slider', 'slider');
  const fill = el('b'), track = span('opt__s', fill), t = span('opt__t'); v.append(track, t);
  e.setAttribute('aria-valuemin', String(o.min)); e.setAttribute('aria-valuemax', String(o.max));
  const sync = () => { const x = o.get(); fill.style.transform = `scaleX(${(x - o.min) / (o.max - o.min)})`; t.textContent = o.show(x); e.setAttribute('aria-valuenow', String(+x.toFixed(3))); e.setAttribute('aria-valuetext', o.show(x)); };
  const put = (x: number) => { x = Math.min(o.max, Math.max(o.min, Math.round((x - o.min) / o.step) * o.step + o.min)); x = +x.toFixed(4); if (x !== o.get()) { o.set(x); sync(); return true; } return false; };
  e.adjust = (d) => { if (put(o.get() + d * o.step)) host.uiSound('toggle'); return true; };
  const at = (x: number) => { const r = track.getBoundingClientRect(); return o.min + ((x - r.left) / r.width) * (o.max - o.min); };
  track.addEventListener('pointerdown', (ev) => { track.setPointerCapture(ev.pointerId); put(at(ev.clientX)); });
  track.addEventListener('pointermove', (ev) => { if (track.hasPointerCapture(ev.pointerId)) put(at(ev.clientX)); });
  sync(); return { el: e, sync };
}
/** free text; Enter moves on */
export function field(host: UIHost, o: { label: string; max: number; get: () => string; set: (v: string) => void; code?: boolean; placeholder: string }): { el: HTMLElement; input: HTMLInputElement; sync(): void } {
  const i = el('input', 'fld__i f'); i.maxLength = o.max; i.spellcheck = false; i.autocomplete = 'off'; i.placeholder = o.placeholder; i.setAttribute('aria-label', o.label);
  if (o.code) i.classList.add('fld__i--code');
  const e = el('label', 'fld', span('fld__k', o.label), i);
  i.addEventListener('input', () => {
    if (o.code) { const v = i.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3); if (v !== i.value) i.value = v; }
    o.set(i.value.trim());
  });
  i.addEventListener('blur', () => { i.value = o.get(); });
  void host; i.value = o.get();
  return { el: e, input: i, sync: () => { i.value = o.get(); } };
}

/** keycap */
export const cap = (t: string, wide = false) => el('kbd', 'cap' + (wide ? ' cap--w' : ''), t);
/** keys on the keyboard, or the buttons with the same job while a gamepad is in use */
export const keycaps = (...list: [keys: string[], pad: string][]) => span('kcs', ...list.map(([k, q]) => span('kc', span('hint__k', ...k.map((t) => cap(t))), span('hint__p', span('padk' + (q.length > 1 ? ' padk--w' : ''), q)))));
export type Hint = [keys: string[], pad: string, text: string];
export function hints(list: Hint[]): HTMLElement {
  const e = div('hints');
  for (const [keys, pad, text] of list) e.append(span('hint', span('hint__k', ...keys.map((k) => cap(k))), span('hint__p', span('padk padk--' + pad.toLowerCase(), pad)), span('hint__t', text)));
  return e;
}
export const H_OK: Hint = [['Enter'], 'A', '선택'];
export const H_BACK: Hint = [['Esc'], 'B', '뒤로'];

/** Standard full page: title line, body, hint line. */
export function page(cls: string, title: string | null, hintList: Hint[], ...body: Kid[]): HTMLElement {
  return div('scr ' + cls, title ? el('h1', 'scr__title', title) : null, ...body, hints(hintList));
}
/** 0..1 bar with a rating up to 99, for car strengths */
export function meter(label: string, v: number): HTMLElement {
  const b = el('b'); b.style.transform = `scaleX(${v})`;
  return div('meter', span('meter__k', label), span('meter__b', b), span('meter__v', String(Math.round(60 + v * 39))));
}
/** scale big latin display text so that it fits its box */
export function fit(e: HTMLElement, maxRem: number) {
  const run = () => {
    const box = e.parentElement; if (!box || !e.isConnected) return;
    e.style.fontSize = maxRem + 'rem';
    const w = e.scrollWidth, cs = getComputedStyle(box), avail = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (w > avail) e.style.fontSize = ((maxRem * avail) / w).toFixed(3) + 'rem';
  };
  requestAnimationFrame(run); document.fonts?.load('900 20px "Flash Latin"').then(run, run);
}
