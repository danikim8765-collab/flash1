/** Circuit outlines for menus (pre-generated) and helpers to draw them. */
import { circuitById, type CircuitDef } from '../track/circuits';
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
  /** where the lap crosses over itself: the stretch of the upper road, as a point index range */
  over?: [number, number];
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
    drs: t.drs.map((d) => [at(d.s0), at(d.s1)]), sectors: t.sectors.map(at), stop, ...(t.deck ? { over: [at(t.deck.above - 54), at(t.deck.above + 54)] as [number, number] } : {}),
    box: [Math.round(b.minX), Math.round(b.minZ), Math.round(b.maxX), Math.round(b.maxZ)],
  };
}

const cache = new Map<string, CircuitMap>();
/** the outline if it is there already; null: it was not generated for the circuit as it is now (`make-maps.ts`), and mapOf has to build the whole track for it, half a second or more */
export function mapReady(id: string): CircuitMap | null {
  const had = cache.get(id); if (had) return had;
  const hash = circuitHash(circuitById(id)), m = MAPS.find((q) => q.id === id && q.hash === hash) ?? null;
  if (m) cache.set(id, m); return m;
}
export function mapOf(id: string): CircuitMap {
  const had = mapReady(id); if (had) return had;
  const def = circuitById(id), m = outline(new Track(def), circuitHash(def));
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
  let s = `<svg class="map" viewBox="${x0 - pad} ${y0 - pad} ${w} ${h}" role="img" aria-label="${o.label ?? '서킷 지도'}"><path class="map__bed" d="${d}"/>`;
  // the road below stops short of the one that crosses over it
  const up = m.over ? pathD(m.p, m.over[0], m.over[1], false) : '';
  if (up) s += `<mask id="over-${id}" maskUnits="userSpaceOnUse" x="${x0 - pad}" y="${y0 - pad}" width="${w}" height="${h}"><rect x="${x0 - pad}" y="${y0 - pad}" width="${w}" height="${h}" fill="#fff"/><path d="${up}" style="stroke:#000;stroke-width:50"/></mask><g mask="url(#over-${id})">`;
  s += `<path class="map__road" pathLength="1" d="${d}"/>`; if (up) s += `</g><path class="map__up" d="${up}"/>`;
  if (o.drs !== false) for (const [a, b] of m.drs) s += `<path class="map__drs" d="${pathD(m.p, a, b, false)}"/>`;
  s += `<path class="map__start" d="M${sx - nx * 34} ${sy - ny * 34}L${sx + nx * 34} ${sy + ny * 34}"/>`;
  // direction of travel
  const ax = sx + (dx / l) * 60 + nx * 58, ay = sy + (dy / l) * 60 + ny * 58;
  s += `<path class="map__dir" d="M${ax - (dx / l) * 50 - nx * 0} ${ay - (dy / l) * 50}L${ax + (dx / l) * 40} ${ay + (dy / l) * 40}M${ax + (dx / l) * 14 - nx * 20} ${ay + (dy / l) * 14 - ny * 20}L${ax + (dx / l) * 40} ${ay + (dy / l) * 40}L${ax + (dx / l) * 14 + nx * 20} ${ay + (dy / l) * 14 + ny * 20}"/>`;
  if (o.corners !== false) for (const [n, i, ox, oy] of m.corners) s += `<text class="map__n" x="${m.p[i * 2] + ox * 52}" y="${m.p[i * 2 + 1] + oy * 52}" dy=".35em">${n}</text>`;
  return s + '</svg>';
}

/** Elevation profile, 0..1 wide, with sector marks. */
export function profileSvg(id: string): string {
  const m = mapOf(id), n = m.h.length, lo = Math.min(...m.h), hi = Math.max(...m.h), k = 46 / Math.max(44, hi - lo);
  let d = 'M0 100';
  for (let i = 0; i <= n; i++) d += `L${((i / n) * 1000).toFixed(1)} ${(50 - (m.h[i % n] - lo) * k).toFixed(1)}`;
  return `<svg class="profile" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L1000 100Z"/>${m.sectors.slice(1).map((q) => `<path class="profile__sec" d="M${(q / n) * 1000} ${(50 - (m.h[q] - lo) * k).toFixed(1)}V58"/>`).join('')}</svg>`;
}
export const climb = (id: string) => { const h = mapOf(id).h; return Math.round(Math.max(...h) - Math.min(...h)); };
