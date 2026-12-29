/** The garage itself, in car space: the nose points at the shutter (+z), the bench stands along the right wall (-x), cabinets and the lit sign at the back (-z). */
import * as THREE from 'three';
import type { TeamDef } from '../../core/types';
import { drawLogo } from '../../data/logos';
import { LATIN } from '../car/livery';
import { bend, Kit, S, type Rect, type V3 } from './kit';

export const ROOM = { x: 6.3, back: -6.2, front: 7.4, h: 4.3, lamp: 3.9, gap: 2.3 };
const A = 1024, at = (x: number, y: number, w: number, h: number): Rect => [x / A, y / A, (x + w) / A, (y + h) / A];
const PRINT = { sign: at(0, 0, 1024, 224), s0: at(0, 228, 340, 200), s1: at(342, 228, 340, 200), s2: at(684, 228, 340, 200), board: at(0, 432, 720, 300), label: at(724, 432, 300, 60), haz: at(724, 496, 300, 40), door: at(724, 540, 200, 200), floor: at(0, 740, 1024, 150) };
/** things that stand on the floor and take its light: centre x, z, half width, half depth */
export const FOOT: [number, number, number, number][] = [[-2.72, -5.86, 2.85, .34], [-5.92, -2.6, .38, 2.05], [-5.88, 2.25, .36, 1.72], [2.3, -5.0, .95, .62]];

export function roomGeometry(section: 'shell' | 'boom' | 'all' = 'all'): THREE.BufferGeometry {
  const k = new Kit(), { x: X, back: B, front: F, h: H } = ROOM; k.shade(0, .5, .55);
  if (section !== 'boom') {
    // ── shell. Every wall faces in only: from outside you look through it
    const wall = (len: number, put: (u: number, y: number) => [number, number, number, number]) => {
      const n = Math.round(len / 1.36), w = len / n;
      for (let i = 0; i < n; i++) {
        const u = -len / 2 + (i + .5) * w, panel = (y0: number, y1: number, d: number) => { const [x, y, z, ry] = put(u, (y0 + y1) / 2); k.at(x, y, z, 0, ry).box(0, 0, 0, w - .014, y1 - y0 - .014, d, .012); };
        k.use('#0b0c0f', .6); panel(0, .16, .10); k.use('#31353c', .42, .1); panel(.16, 1.30, .06); k.use('#4a5059', .4, .1); panel(1.30, 2.92, .06); k.use('#ffffff', .3, .05, S.team, .8); panel(2.92, 3.30, .075); k.use('#15171b', .6); panel(3.30, H, .05);
      }
      k.at();
    };
    k.wall = true; wall(X * 2, (u, y) => [u, y, B, 0]); wall(F - B, (u, y) => [-X, y, (F + B) / 2 - u, Math.PI / 2]); wall(F - B, (u, y) => [X, y, (F + B) / 2 + u, -Math.PI / 2]); k.wall = false;
    k.use('#101216', .8); k.quad([-X, H, B], [X, H, B], [X, H, F], [-X, H, F]);
    // shutter: slats in a frame
    for (let i = 0; i < 34; i++) { const y = .05 + i * .095; k.use('#6e747d', .34, .75); k.quad([4.4, y, F - .02], [-4.4, y, F - .02], [-4.4, y + .07, F - .05], [4.4, y + .07, F - .05]); k.use('#30343a', .5, .5); k.quad([4.4, y + .07, F - .05], [-4.4, y + .07, F - .05], [-4.4, y + .095, F - .02], [4.4, y + .095, F - .02]); }
    k.use('#fff', .35, 0, S.team, .8); for (const s of [-1, 1]) k.box(s * 4.6, 1.8, F - .1, .4, 3.6, .2, .02); k.box(0, 3.55, F - .16, 9.6, .5, .32, .03); k.use('#23262c', .5); for (const s of [-1, 1]) k.box(s * 5.55, 2.1, F - .05, 1.5, 4.2, .1, .02);
    // ── ceiling: five lamps in channels, a truss across them
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * ROOM.gap; k.use('#4a4f57', .4, .8).box(x, ROOM.lamp + .07, .4, .24, .09, 11.4, .012);
      k.use('#fff', .5, 0, S.lamp); const y = ROOM.lamp + .022, w = .085; k.quad([x - w, y, 6.0], [x - w, y, -5.2], [x + w, y, -5.2], [x + w, y, 6.0], [i, i, i, i]);
    }
    k.use('#2b2e34', .45, .8); for (const z of [-4.2, -.6, 3.0]) { for (const y of [4.02, 4.22]) k.pipe([[-X, y, z], [X, y, z]], .03, 6, false); for (let i = 0; i < 14; i++) k.pipe([[-X + i * .9, 4.02, z], [-X + .45 + i * .9, 4.22, z], [-X + .9 + i * .9, 4.02, z]], .012, 5, false); }
    if (section === 'shell') return k.build();
  }
  // the boom over the car: air lines come down from it to the four corners
  k.use('#9aa0a8', .3, 1); for (const s of [-1, 1]) k.box(s * 1.62, 3.02, .1, .09, .13, 6.2, .015); for (const z of [-2.7, 0.1, 2.9]) k.box(0, 3.02, z, 3.2, .09, .09, .012);
  k.use('#3a3f47', .4, .8); for (const s of [-1, 1]) for (const z of [-2.2, 2.4]) k.pipe([[s * 1.62, 3.08, z], [s * 1.62, 3.98, z]], .018, 6, false);
  for (const s of [-1, 1]) for (const z of [-1.7, 2.2]) {
    k.use('#15171b', .4).box(s * 1.62, 2.90, z, .16, .14, .2, .02); k.use('#fff', .35, 0, S.accent);
    k.pipe(Array.from({ length: 97 }, (_, i) => { const a = i * .55; return [s * 1.62 + Math.cos(a) * .062, 2.84 - i * .0052, z + Math.sin(a) * .062] as V3; }), .0095, 5, false);
    k.use('#c9ced6', .25, 1).at(s * 1.62, 2.16, z).lathe([[0, 0], [.034, 0], [.05, .03], [.05, .15], [.03, .17], [0, .17]], 14); k.use('#0f1114', .4).box(0, .08, .09, .045, .05, .15, .01).box(0, -.02, .14, .04, .14, .05, .01); k.use('#ff3d14', .4).box(0, .165, 0, .06, .012, .06, .004); k.at();
  }

  if (section === 'boom') return k.build();
  // ── a run of cabinets under the sign, steel top, tools and screens on it
  k.shade(0, .5, .35);
  const cabinet = (x: number, z: number, ry: number, w: number, n: number) => {
    k.at(x, 0, z, 0, ry); k.use('#0b0c0e', .6).box(0, .05, -.02, w - .04, .10, .54, .004); k.use('#fff', .24, 0, S.team, .92).box(0, .50, 0, w - .008, .80, .60, .014);
    for (let i = 0; i < n; i++) { const h = .74 / n, y = .125 + h * (i + .5); k.use('#fff', .22, 0, S.team).box(0, y, .306, w - .07, h - .016, .022, .007); k.use('#c6cbd2', .22, 1).box(0, y + h * .5 - .028, .324, w - .13, .018, .022, .006); }
  };
  for (let i = 0; i < 6; i++) { cabinet(-5.06 + i * .945, -5.86, 0, .945, i % 3 === 1 ? 3 : 5); k.use('#dfe3e8', .3, 0, S.print).box(.30, .855, .311, .20, .036, .004, .001, PRINT.label); }
  k.at(); k.use('#a9afb8', .26, 1).box(-2.70, .925, -5.85, 5.72, .045, .66, .012);
  // on the top: guns in their cradles, a helmet box, reels, a laptop
  k.shade(.94, 1.2, .55); for (let i = 0; i < 4; i++) { const x = -5.1 + i * .34; k.use('#17191d', .5).box(x, .985, -5.78, .16, .07, .26, .012); k.use('#c9ced6', .22, 1).at(x, 1.07, -5.90, Math.PI / 2).lathe([[0, 0], [.036, 0], [.052, .03], [.052, .16], [.032, .19], [.032, .27], [0, .27]], 14); k.use('#ff3d14', .35).lathe([[.053, .05], [.056, .05], [.056, .09], [.053, .09]], 14); k.at(); }
  k.use('#22262c', .35, .3).box(-3.35, 1.06, -5.9, .46, .22, .34, .02); k.use('#ff3d14', .35).box(-3.35, 1.06, -5.726, .30, .02, .006, .002); k.use('#c9ced6', .3, 1).box(-3.35, 1.185, -5.9, .16, .03, .03, .008);
  for (let i = 0; i < 3; i++) { k.use(['#2f6bff', '#ff7a18', '#e8ebef'][i], .5).at(-2.72 + i * .20, .955, -5.9).lathe([[.02, 0], [.085, 0], [.085, .012], [.05, .014], [.05, .07], [.085, .072], [.085, .084], [.02, .084]], 16); } k.at();
  k.use('#2a2e35', .3, .8).box(-1.55, .962, -5.80, .40, .022, .27, .005); k.at(-1.55, .975, -5.93, -.28).use('#2a2e35', .3, .8).box(0, .135, 0, .40, .27, .014, .004); k.use('#fff', .2, 0, S.screen).box(0, .135, .008, .37, .24, .003, .001, PRINT.s1); k.at();
  k.use('#c3131f', .3, .2).box(-.55, 1.07, -5.88, .42, .24, .26, .03); k.use('#c9ced6', .25, 1).pipe(bend([[-.68, 1.19, -5.88], [-.66, 1.26, -5.88], [-.44, 1.26, -5.88], [-.42, 1.19, -5.88]], 4), .010, 7);
  // the sign: the team in light on a black slab
  k.shade(0, 0, 1); k.use('#08090b', .25, .4).box(-3.0, 2.12, -6.10, 4.62, 1.06, .10, .02); k.use('#fff', .3, 0, S.screen).box(-3.0, 2.12, -6.045, 4.5, .984, .006, .002, PRINT.sign);
  // rack of electronics, two lit columns
  k.shade(0, .6, .4); k.use('#0f1114', .4, .3).box(.86, 1.06, -5.88, .74, 2.1, .58, .02); k.use('#1b1e23', .3, .4); for (let i = 0; i < 9; i++) k.box(.86, .22 + i * .205, -5.585, .64, .18, .02, .006);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const on = (i * 7 + j * 5) % 4; k.use(on === 0 ? '#ff3d14' : on === 1 ? '#25e08a' : '#7fb4ff', .4, 0, S.glow, on === 3 ? .12 : 2.2).box(.62 + j * .034, .255 + i * .205, -5.572, .016, .009, .004, .001); }
  k.use('#fff', .3, 0, S.screen).box(1.0, 1.655, -5.572, .26, .13, .004, .001, PRINT.s2);

  // ── right wall: bench with drawers, tool board, three screens on arms
  k.shade(0, .5, .35); for (let i = 0; i < 4; i++) cabinet(-5.92, -4.12 + i * 1.02, Math.PI / 2, 1.02, i % 2 ? 4 : 3); k.at(); k.use('#a9afb8', .26, 1).box(-5.91, .925, -2.59, .66, .045, 4.16, .012);
  k.shade(.9, 1.5, .6); k.at(-6.235, 0, 0, 0, Math.PI / 2); k.use('#14161a', .55).box(2.62, 1.92, 0, 3.0, 1.30, .05, .012); k.use('#fff', .35, .3, S.print).box(2.62, 1.92, .027, 2.94, 1.225, .006, .002, PRINT.board); k.at();
  k.shade(0, 0, 1); for (let i = 0; i < 2; i++) { k.at(-5.93, 1.34, -3.95 + i * .92, 0, Math.PI / 2 - .14 + i * .28); k.use('#0c0d10', .3, .2).box(0, 0, 0, .82, .50, .035, .01); k.use('#fff', .2, 0, S.screen).box(0, .004, .019, .785, .462, .003, .001, i ? PRINT.s2 : PRINT.s0); k.use('#3a3f47', .4, .8).box(0, -.32, -.03, .05, .18, .04, .008).box(0, -.385, .02, .26, .016, .18, .005); }
  k.at(); k.shade(.94, 1.2, .55); k.use('#c9ced6', .24, 1); // a torque wrench and sockets lie on the bench
  k.pipe([[-5.78, .965, -1.5], [-5.72, .965, -.92]], .013, 8); k.at(-5.78, .95, -1.52).lathe([[0, 0], [.035, 0], [.035, .04], [0, .04]], 14); for (let i = 0; i < 7; i++) k.at(-5.98, .95, -1.5 + i * .075).lathe([[0, 0], [.012 + i * .0028, 0], [.012 + i * .0028, .055], [0, .055]], 10); k.at(); k.use('#1b1e23', .5).box(-5.98, .945, -1.27, .09, .014, .60, .004);

  // ── rack for ten wheels: two floors of rails
  k.shade(0, .5, .5); k.use('#5b616a', .32, .9); for (const z of [.52, 2.25, 3.98]) { k.box(-6.12, .84, z, .05, 1.68, .05, .008).box(-5.60, .84, z, .05, 1.68, .05, .008).box(-5.86, 1.66, z, .55, .05, .05, .008).box(-5.86, .06, z, .60, .06, .06, .008); }
  for (const y of [.12, .92]) for (const x of [-6.0, -5.68]) k.pipe([[x, y, .50], [x, y, 4.0]], .022, 8); k.use('#fff', .35, 0, S.team).box(-5.58, 1.72, 2.25, .03, .15, 3.5, .006);

  // ── stand for the spare nose, back right
  k.use('#2c3037', .4, .7); for (const s of [-1, 1]) { k.pipe([[2.3 + s * .52, .09, -5.35], [2.3 + s * .34, .60, -5.16], [2.3 + s * .52, .09, -4.62]], .022, 8); k.use('#15171b', .5).at(2.3 + s * .52, .05, -5.35, 0, 0, Math.PI / 2).lathe([[0, -.02], [.05, -.02], [.05, .02], [0, .02]], 14).at(2.3 + s * .52, .05, -4.62, 0, 0, Math.PI / 2).lathe([[0, -.02], [.05, -.02], [.05, .02], [0, .02]], 14); k.at(); k.use('#2c3037', .4, .7); }
  k.box(2.3, .60, -5.16, .72, .05, .10, .01).box(2.3, .60, -4.86, .60, .04, .05, .01);
  return k.build();
}

/** everything printed or shown on a screen, for one team */
export class ShopPrint {
  readonly texture: THREE.CanvasTexture; private c: CanvasRenderingContext2D;
  constructor() {
    const e = document.createElement('canvas'); e.width = e.height = A; this.c = e.getContext('2d')!; this.c.fillStyle = '#0a0b0d'; this.c.fillRect(0, 0, A, A);
    this.texture = new THREE.CanvasTexture(e); const t = this.texture; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.board(); this.screens();
  }
  sign(t: TeamDef) {
    const c = this.c; c.save(); c.beginPath(); c.rect(0, 0, 1024, 224); c.clip(); c.fillStyle = '#060709'; c.fillRect(0, 0, 1024, 224);
    const g = c.createLinearGradient(0, 0, 1024, 0); g.addColorStop(0, t.ui + '55'); g.addColorStop(.5, t.ui + '14'); g.addColorStop(1, t.ui + '00'); c.fillStyle = g; c.fillRect(0, 0, 1024, 224);
    drawLogo(c, t.id, 40, 37, 150, { primary: t.ui, secondary: t.secondary === '#15171c' ? '#f7f6f2' : t.secondary, accent: t.accent });
    c.fillStyle = '#f7f6f2'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fontStretch = 'expanded'; let s = 118; const word = t.name.split(' ')[0].toUpperCase(); do c.font = `900 ${s}px ${LATIN}`; while (c.measureText(word).width > 760 && --s > 40); c.fillText(word, 216, 122);
    c.restore(); this.texture.needsUpdate = true;
  }
  private board() {
    const c = this.c; c.save(); c.translate(0, 432); c.fillStyle = '#1d2026'; c.fillRect(0, 0, 720, 300); c.fillStyle = '#0d0f12'; for (let y = 10; y < 300; y += 14) for (let x = 10; x < 720; x += 14) { c.beginPath(); c.arc(x, y, 1.9, 0, 7); c.fill(); }
    const steel = (x: number, y: number, w: number) => { const g = c.createLinearGradient(x - w, y, x + w, y); g.addColorStop(0, '#6d737c'); g.addColorStop(.35, '#eef1f5'); g.addColorStop(.6, '#aab0b9'); g.addColorStop(1, '#5c626b'); return g; };
    const shade = (f: () => void) => { c.shadowColor = 'rgba(0,0,0,.75)'; c.shadowBlur = 9; c.shadowOffsetX = 5; c.shadowOffsetY = 7; f(); c.shadowColor = 'transparent'; };
    for (let i = 0; i < 9; i++) { const x = 40 + i * 33, h = 236 - i * 17, r = 14 - i * .7; shade(() => { c.fillStyle = steel(x, 0, r); c.beginPath(); c.roundRect(x - r * .36, 26, r * .72, h - 20, 4); c.fill(); c.beginPath(); c.arc(x, 28, r, 0, 7); c.arc(x, 28, r * .5, 0, 7, true); c.fill(); c.beginPath(); c.arc(x, h, r * 1.12, 2.3, 7.1); c.lineTo(x + r * .2, h - 2); c.lineTo(x - r * .3, h + 2); c.fill(); }); }
    for (let i = 0; i < 6; i++) { const x = 372 + i * 30; shade(() => { c.fillStyle = i % 2 ? '#ff3d14' : '#22262d'; c.beginPath(); c.roundRect(x - 9, 24, 18, 78, 7); c.fill(); c.fillStyle = steel(x, 0, 4); c.fillRect(x - 3, 102, 6, 88 - i * 8); }); }
    for (let i = 0; i < 2; i++) { const x = 590 + i * 74; shade(() => { c.fillStyle = steel(x, 0, 12); c.save(); c.translate(x, 40); c.rotate(.12 * (i ? -1 : 1)); c.beginPath(); c.roundRect(-6, 0, 12, 180, 6); c.fill(); c.beginPath(); c.roundRect(-26, -14, 52, 34, 6); c.fill(); c.restore(); }); }
    for (let i = 0; i < 9; i++) { const x = 366 + i * 24; shade(() => { c.strokeStyle = steel(x, 0, 5); c.lineWidth = 6 - i * .35; c.lineCap = 'round'; c.beginPath(); c.moveTo(x, 214); c.lineTo(x, 276 - i * 3); c.lineTo(x + 14, 276 - i * 3); c.stroke(); }); }
    c.restore(); c.fillStyle = '#e8ebef'; c.fillRect(724, 432, 300, 60); c.fillStyle = '#15171b'; for (let i = 0; i < 24; i++) c.fillRect(740 + i * 6, 444, i % 3 ? 2 : 4, 36); c.font = `800 34px ${LATIN}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('F1-07', 900, 464);
  }
  private screens() {
    const c = this.c, W = 340, H = 200, frame = (x: number, f: () => void) => { c.save(); c.translate(x, 228); c.beginPath(); c.rect(0, 0, W, H); c.clip(); c.fillStyle = '#070b12'; c.fillRect(0, 0, W, H); f(); c.restore(); };
    const line = (y: number, h: number, col: string, s: number) => { c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); for (let x = 0; x <= W; x += 3) { const q = x / W * 17 + s, v = Math.max(0, Math.min(1, .5 + .42 * Math.sin(q) + .3 * Math.sin(q * 2.7 + s) + .12 * Math.sin(q * 7))); if (x) c.lineTo(x, y + h * (1 - v)); else c.moveTo(x, y + h * (1 - v)); } c.stroke(); };
    frame(0, () => { c.strokeStyle = '#152033'; c.lineWidth = 1; for (let x = 0; x < W; x += 28) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); } line(10, 58, '#f7f6f2', 1); line(76, 50, '#25e08a', 4); line(134, 50, '#ff3d14', 9); });
    frame(342, () => { c.fillStyle = '#f7f6f2'; c.font = `900 56px ${LATIN}`; c.textBaseline = 'alphabetic'; c.fillText('1:18.4', 16, 68); for (let i = 0; i < 3; i++) { c.fillStyle = ['#b061ff', '#25e08a', '#ffc81e'][i]; c.fillRect(16 + i * 104, 84, 98, 9); } for (let i = 0; i < 22; i++) { c.fillStyle = i < 15 ? '#2f6bff' : '#1b2a45'; c.fillRect(16 + i * 14, 180 - 12 - 44 * Math.abs(Math.sin(i * .7)), 10, 12 + 44 * Math.abs(Math.sin(i * .7))); } });
    frame(684, () => { for (let i = 0; i < 8; i++) { c.fillStyle = i === 2 ? '#f7f6f2' : '#101a2a'; c.fillRect(10, 10 + i * 23, W - 20, 20); c.fillStyle = i === 2 ? '#0b0d11' : '#c9d3e2'; c.font = `800 15px ${LATIN}`; c.textBaseline = 'middle'; c.fillText(String(i + 1), 20, 21 + i * 23); c.fillRect(48, 17 + i * 23, 60 + ((i * 37) % 60), 7); c.fillText('+' + (i * .412).toFixed(3), 250, 21 + i * 23); } });
  }
  dispose() { this.texture.dispose(); }
}

/** light of the five ceiling lamps at a place in the room, without shadows; shared by the set and the floor */
export const LAMPS = /* glsl */ `
float shopLight(vec3 p, vec3 n){
  float e = 0.0;
  for (int i = 0; i < 5; i++) { vec3 l = vec3((float(i) - 2.0) * ${ROOM.gap.toFixed(2)}, ${ROOM.lamp.toFixed(2)}, clamp(p.z, -5.2, 6.0)) - p; float d = length(l); l /= d; e += uLit[i] * max(dot(n, l) * 0.82 + 0.18, 0.0) * max(l.y, 0.06) / (d * 0.55 + 0.25); }
  return e * 0.62;
}`;
export interface ShopUniforms { uLit: { value: Float32Array }; uAtlas: { value: THREE.Texture }; uTeam: { value: THREE.Color }; uTrim: { value: THREE.Color }; /** the fitting: parts with a step below this are in place */ uFit: { value: number }; /** how hot the pipes are */ uHeat: { value: number }; /** share of the hard studio lights this thing takes */ uKey: { value: number }; /** the lamps themselves, dimmer in the floor's mirror */ uLampK: { value: number } }
export function shopMaterial(u: ShopUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, emissive: 0xffffff }); m.name = 'workshop';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aC; attribute vec4 aM; attribute vec2 aT; attribute float aF; uniform float uFit; varying vec3 vC; varying vec4 vM; varying vec2 vT; varying vec3 vP; varying vec3 vN2;')
      .replace('#include <begin_vertex>', 'float fk = clamp(uFit - aF, 0.0, 1.0); fk = 1.0 - fk; vec3 transformed = position + vec3(0.0, fk * fk * 0.9, 0.0); vC = aC; vM = aM; vT = aT; vP = transformed; vN2 = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform float uLit[5]; uniform sampler2D uAtlas; uniform vec3 uTeam, uTrim; uniform float uHeat, uKey, uLampK; varying vec3 vC; varying vec4 vM; varying vec2 vT; varying vec3 vP; varying vec3 vN2;${LAMPS}`)
      .replace('#include <map_fragment>', `float kd = floor(vM.z + 0.5); vec3 al = vC, gl = vec3(0.0);
if (kd == 1.0) al *= uTeam; else if (kd == 2.0) al *= uTrim; else if (kd == 3.0) gl = vC; else if (kd == 4.0) al *= texture2D(uAtlas, vT).rgb; else if (kd == 5.0) { gl = texture2D(uAtlas, vT).rgb * 1.5 * (0.12 + 0.88 * uLit[2]); al = vec3(0.01); } else if (kd == 6.0) { gl = vec3(5.2, 5.3, 5.6) * uLit[int(vT.x + 0.5)] * uLampK; al = vec3(0.2); }
float hz = 0.0; if (kd == 7.0) { hz = smoothstep(-0.36, -1.2, vP.z); float bl = smoothstep(0.02, 0.5, hz) * (1.0 - 0.6 * smoothstep(0.6, 1.0, hz)); al = mix(al, mix(al * vec3(0.55, 0.62, 1.25), al * vec3(1.05, 0.72, 0.85), 0.5 + 0.5 * sin(vP.z * 23.0)), bl * uKey * step(0.3, al.r)); gl = (vec3(1.0, 0.10, 0.010) * hz * hz + vec3(0.9, 0.35, 0.04) * hz * hz * hz * hz) * uHeat * 0.9; }
diffuseColor.rgb = al;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vM.x, 0.05);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;')
      .replace('#include <emissivemap_fragment>', 'float sl = shopLight(vP, normalize(vN2)); totalEmissiveRadiance = gl + al * (1.0 - 0.85 * vM.y) * (sl + 0.035) * vM.w;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 0.0; reflectedLight.directDiffuse *= uKey * vM.w; reflectedLight.directSpecular *= uKey * vM.w; reflectedLight.indirectSpecular *= vM.w * mix(min(1.0, 0.25 + sl), 1.0, uKey);');
  };
  m.customProgramCacheKey = () => 'flash-workshop'; return m;
}
