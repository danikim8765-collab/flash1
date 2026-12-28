/** Circuit outlines for menus (pre-generated) and helpers to draw them. */
import { circuitById, YARD, type CircuitDef } from '../track/circuits';
import { HILLS, yardPlan } from '../track/yard';
import { surveyOf } from '../track/survey';
import { Track } from '../track/track';
import { MAPS } from './gen/maps';

export interface CircuitMap {
  id: string; hash: number;
  /** flat x,y pairs in metres, every ~12 m, starting at the start line; y grows downwards on the map */
  p: number[];
  /** height above sea level per point */
  h: number[];
  length: number; ref: number; vmax: number;
  /** [number, point index, outward x, outward y, apex km/h] */
  corners: [number, number, number, number, number][];
  /** open-wing zones as point index ranges */
  drs: [number, number][];
  sectors: number[];
  /** heaviest braking point: [point index, km/h in, km/h out] */
  stop: [number, number, number];
  box: [number, number, number, number];
}

export function circuitHash(c: CircuitDef): number {
  const s = JSON.stringify([c.verts, c.startEdge, c.startFrac, c.halfWidth, c.elevation, c.mirror, c.smooth, c.pitEntry, c.pitExit, ...(c.relief ? [c.relief] : []), ...(c.survey ? [surveyOf(c.survey).stamp] : [])]);
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

export function outline(t: Track, hash: number): CircuitMap {
  const step = Math.max(1, Math.round(12 / t.ds)), m = Math.floor(t.n / step);
  const at = (s: number) => Math.min(m - 1, Math.floor((((s % t.length) + t.length) % t.length) / t.length * m));
  const p: number[] = [], h: number[] = [];
  for (let k = 0; k < m; k++) { const i = Math.floor((k / m) * t.n); p.push(Math.round(t.x[i]), Math.round(t.z[i])); h.push(Math.round(t.y[i] * 10) / 10); }
  let stop: [number, number, number] = [0, 0, 0];
  for (const b of t.brakeZones) if (b.vIn - b.vOut > (stop[1] - stop[2]) / 3.6) stop = [at(b.s), Math.round(b.vIn * 3.6), Math.round(b.vOut * 3.6)];
  let vmax = 0; for (let i = 0; i < t.n; i++) vmax = Math.max(vmax, t.vRef[i]);
  const b = t.bounds;
  return {
    id: t.def.id, hash, p, h, length: Math.round(t.length), ref: Math.round(t.refLap * 100) / 100, vmax: Math.round(vmax * 3.6),
    corners: t.corners.map((c) => { const i = t.idx(c.apex); return [c.number, at(c.apex), +(-t.lx[i] * c.dir).toFixed(2), +(-t.lz[i] * c.dir).toFixed(2), Math.round(c.speed * 3.6)]; }),
    drs: t.drs.map((d) => [at(d.s0), at(d.s1)]), sectors: t.sectors.map(at), stop,
    box: [Math.round(b.minX), Math.round(b.minZ), Math.round(b.maxX), Math.round(b.maxZ)],
  };
}

const cache = new Map<string, CircuitMap>();
export function mapOf(id: string): CircuitMap {
  const def = circuitById(id), hash = circuitHash(def);
  let m = cache.get(id) ?? MAPS.find((q) => q.id === id && q.hash === hash);
  if (!m) m = outline(new Track(def), hash);
  cache.set(id, m);
  return m;
}
/** use the already built track of a running session instead of the generated file */
export function mapFromTrack(t: Track): CircuitMap {
  const m = outline(t, circuitHash(t.def));
  cache.set(t.def.id, m);
  return m;
}

export const pathD = (p: number[], from = 0, to = p.length / 2 - 1, close = true): string => {
  const n = p.length / 2; let d = '';
  for (let i = from, k = 0; ; i = (i + 1) % n, k++) { d += `${k ? 'L' : 'M'}${p[i * 2]} ${p[i * 2 + 1]}`; if (i === to || k > n) break; }
  return close ? d + 'Z' : d;
};

/** Large map for posters: road, start line, open-wing zones, corner numbers. Styled by CSS (.map*). */
export function mapSvg(id: string, o: { corners?: boolean; pad?: number; drs?: boolean; label?: string } = {}): string {
  const m = mapOf(id), pad = o.pad ?? 90, [x0, y0, x1, y1] = m.box;
  const w = x1 - x0 + pad * 2, h = y1 - y0 + pad * 2, d = pathD(m.p);
  const dx = m.p[4] - m.p[0], dy = m.p[5] - m.p[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  const sx = m.p[0], sy = m.p[1];
  let s = `<svg class="map" viewBox="${x0 - pad} ${y0 - pad} ${w} ${h}" role="img" aria-label="${o.label ?? '서킷 지도'}"><path class="map__bed" d="${d}"/><path class="map__road" pathLength="1" d="${d}"/>`;
  if (o.drs !== false) for (const [a, b] of m.drs) s += `<path class="map__drs" d="${pathD(m.p, a, b, false)}"/>`;
  s += `<path class="map__start" d="M${sx - nx * 34} ${sy - ny * 34}L${sx + nx * 34} ${sy + ny * 34}"/>`;
  // direction of travel
  const ax = sx + (dx / l) * 60 + nx * 58, ay = sy + (dy / l) * 60 + ny * 58;
  s += `<path class="map__dir" d="M${ax - (dx / l) * 50 - nx * 0} ${ay - (dy / l) * 50}L${ax + (dx / l) * 40} ${ay + (dy / l) * 40}M${ax + (dx / l) * 14 - nx * 20} ${ay + (dy / l) * 14 - ny * 20}L${ax + (dx / l) * 40} ${ay + (dy / l) * 40}L${ax + (dx / l) * 14 + nx * 20} ${ay + (dy / l) * 14 + ny * 20}"/>`;
  if (o.corners !== false) for (const [n, i, ox, oy] of m.corners) s += `<text class="map__n" x="${m.p[i * 2] + ox * 52}" y="${m.p[i * 2 + 1] + oy * 52}" dy=".35em">${n}</text>`;
  return s + '</svg>';
}

/** The practice ground from above: the loop, its cones and what each corner of it is for. */
export function yardSvg(): string {
  const m = mapOf(YARD.id), y = yardPlan(), pad = 46, [x0, y0, x1, y1] = m.box, X = (s: number) => m.p[0] + s, Y = (d: number) => m.p[1] - d;
  let s = `<svg class="map ymap" viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + pad * 2} ${y1 - y0 + pad * 2}" role="img" aria-label="${YARD.nameKo}"><path class="ymap__in" d="${pathD(m.p)}"/><path class="map__bed" d="${pathD(m.p)}"/><path class="map__road" pathLength="1" d="${pathD(m.p)}"/>`;
  for (const [a, b] of m.drs) s += `<path class="map__drs" d="${pathD(m.p, a, b, false)}"/>`;
  for (const r of y.rings) s += `<circle class="ymap__r" cx="${X(r.s)}" cy="${Y(r.d)}" r="${r.r}"/>`;
  for (const [a, d] of y.cones) s += `<circle class="ymap__c" cx="${X(a).toFixed(1)}" cy="${Y(d).toFixed(1)}" r="3.6"/>`;
  for (const [t, a, d] of [['슬라롬', 4, 70], ['원 돌기', -147, 155], ['S자', 117, 100], ['급제동', 60, 188]] as const) s += `<text class="ymap__t" x="${X(a)}" y="${Y(d)}" dy=".35em">${t}</text>`;
  const n = m.p.length / 2, at = (f: number) => Math.round((f / m.length) * n) % n, mid = at((HILLS.s0 + HILLS.s1) / 2) * 2;
  s += `<path class="ymap__h" d="${pathD(m.p, at(HILLS.s0), at(HILLS.s1), false)}"/><text class="ymap__t" x="${m.p[mid]}" y="${m.p[mid + 1] + 34}" dy=".35em">${HILLS.name}</text>`;
  return s + `<path class="map__start" d="M${X(0)} ${Y(-26)}V${Y(26)}"/></svg>`;
}

/** Elevation profile, 0..1 wide, with sector marks. */
export function profileSvg(id: string): string {
  const m = mapOf(id), n = m.h.length, lo = Math.min(...m.h), hi = Math.max(...m.h), k = 46 / Math.max(44, hi - lo);
  let d = 'M0 100';
  for (let i = 0; i <= n; i++) d += `L${((i / n) * 1000).toFixed(1)} ${(50 - (m.h[i % n] - lo) * k).toFixed(1)}`;
  return `<svg class="profile" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L1000 100Z"/>${m.sectors.slice(1).map((q) => `<path class="profile__sec" d="M${(q / n) * 1000} ${(50 - (m.h[q] - lo) * k).toFixed(1)}V58"/>`).join('')}</svg>`;
}
export const climb = (id: string) => { const h = mapOf(id).h; return Math.round(Math.max(...h) - Math.min(...h)); };
