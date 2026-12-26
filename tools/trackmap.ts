import { writeFileSync, mkdirSync } from 'node:fs';
import { CIRCUITS } from '../src/track/circuits';
import { Track } from '../src/track/track';
mkdirSync('shots', { recursive: true });
let out = '';
CIRCUITS.forEach((c, q) => {
  const t0 = performance.now();
  const t = new Track(c);
  const ms = performance.now() - t0;
  const b = t.bounds, ox = (q % 2) * 1000, oy = Math.floor(q / 2) * 760;
  const sc = 0.46, X = (x: number) => ox + 70 + (x - b.minX) * sc, Z = (z: number) => oy + 80 + (z - b.minZ) * sc;
  const poly = (off: (i: number) => number, col: string, w: number, a = 0, n = t.n) => {
    let p = '';
    for (let k = 0; k <= n; k += 1) { const i = (a + k) % t.n, o = off(i); p += `${X(t.x[i] + t.lx[i] * o).toFixed(1)},${Z(t.z[i] + t.lz[i] * o).toFixed(1)} `; }
    out += `<polyline points="${p}" fill="none" stroke="${col}" stroke-width="${w}"/>`;
  };
  poly((i) => t.wallL[i], '#a33', 0.8); poly((i) => -t.wallR[i], '#a33', 0.8);
  poly((i) => t.hw[i], '#555', 1); poly((i) => -t.hw[i], '#555', 1);
  for (let i = 0; i < t.n; i += 3) { const v = t.vRef[i] / 92, o = t.line[i]; const j = (i + 3) % t.n; out += `<line x1="${X(t.x[i] + t.lx[i] * o)}" y1="${Z(t.z[i] + t.lz[i] * o)}" x2="${X(t.x[j] + t.lx[j] * t.line[j])}" y2="${Z(t.z[j] + t.lz[j] * t.line[j])}" stroke="hsl(${v * 130},90%,42%)" stroke-width="2.4"/>`; }
  const pi = t.idx(t.pit.s0), pn = Math.round((t.length - t.pit.s0 + t.pit.s3) / t.ds);
  poly((i) => t.pit.side * t.pitPathD(i * t.ds), '#06f', 1.5, pi, pn);
  t.corners.forEach((c2) => { const i = t.idx(c2.apex); out += `<text x="${X(t.x[i] - t.lx[i] * 40 * c2.dir)}" y="${Z(t.z[i] - t.lz[i] * 40 * c2.dir)}" font-size="13" text-anchor="middle">${c2.number} ${(c2.speed * 3.6).toFixed(0)}</text>`; });
  t.drs.forEach((d) => { const i = t.idx(d.s0); out += `<circle cx="${X(t.x[i])}" cy="${Z(t.z[i])}" r="6" fill="#0a0"/>`; });
  out += `<circle cx="${X(t.x[0])}" cy="${Z(t.z[0])}" r="6" fill="#000"/>`;
  out += `<text x="${ox + 20}" y="${oy + 40}" font-size="22">${c.name} L=${t.length.toFixed(0)} ref=${t.refLap.toFixed(1)}s corners=${t.corners.length} build=${ms.toFixed(0)}ms vmax=${(Math.max(...t.vRef) * 3.6).toFixed(0)}</text>`;
  console.log(c.id, t.length.toFixed(0), 'ref', t.refLap.toFixed(2), 'corners', t.corners.map((k) => `${k.number}${k.dir > 0 ? 'L' : 'R'}${k.radius.toFixed(0)}@${(k.speed * 3.6).toFixed(0)}`).join(' '), 'brake', t.brakeZones.length, 'drs', t.drs.map((d) => `${d.s0.toFixed(0)}-${d.s1.toFixed(0)}`).join(' '), ms.toFixed(0) + 'ms');
});
writeFileSync('shots/maps.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1500"><rect width="100%" height="100%" fill="#fff"/>${out}</svg>`);
