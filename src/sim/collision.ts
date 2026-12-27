import { clamp, loopDelta, smoothstep } from '../core/math';
import { CAR } from './spec';
import type { Vehicle } from './vehicle';

const HL = (CAR.noseX + CAR.tailX) / 2, OFF = (CAR.noseX - CAR.tailX) / 2, HW = CAR.halfWidth;

export interface Contact {
  a: Vehicle; b: Vehicle; force: number; x: number; z: number;
  /** where the bodywork meets, the direction from a to b, how much of a's and of b's side is touching (0..1), and the speed they slide past each other */
  px: number; pz: number; nx: number; nz: number; flatA: number; flatB: number; slide: number;
}
/** corners of one car inside the other: where the bodywork really meets */
const meet = { x: 0, z: 0, n: 0 };
function corners(x: number, z: number, s: number, c: number, ox: number, oz: number, os: number, oc: number) {
  for (let k = 0; k < 4; k++) {
    const f = k & 1 ? HL : -HL, l = k & 2 ? HW : -HW, X = x + s * f + c * l, Z = z + c * f - s * l, dx = X - ox, dz = Z - oz;
    if (Math.abs(dx * os + dz * oc) <= HL && Math.abs(dx * oc - dz * os) <= HW) { meet.x += X; meet.z += Z; meet.n++; }
  }
}

/**
 * Oriented-box contacts between cars. Side-by-side rubbing is deliberately forgiving:
 * impulses move the cars apart but only a fraction of the spin reaches them.
 */
export function solveCarContacts(cars: Vehicle[], length: number, onContact: (c: Contact) => void) {
  const n = cars.length;
  for (let i = 0; i < n; i++) {
    const A = cars[i], a = A.st;
    if (a.retired || A.ghost > 0) continue;
    for (let j = i + 1; j < n; j++) {
      const B = cars[j], b = B.st;
      if (b.retired || B.ghost > 0) continue;
      if (Math.abs(loopDelta(a.s, b.s, length)) > 9) continue;
      const pa = a.pit.phase, pb = b.pit.phase;
      if ((pa !== 'none' && pa !== 'requested') || (pb !== 'none' && pb !== 'requested')) continue;
      pair(A, B, onContact);
    }
  }
}

function pair(A: Vehicle, B: Vehicle, onContact: (c: Contact) => void) {
  const a = A.st, b = B.st;
  const sa = Math.sin(a.yaw), ca = Math.cos(a.yaw), sb = Math.sin(b.yaw), cb = Math.cos(b.yaw);
  const ax = a.x + sa * OFF, az = a.z + ca * OFF, bx = b.x + sb * OFF, bz = b.z + cb * OFF;
  const dx = bx - ax, dz = bz - az;
  if (dx * dx + dz * dz > 4 * (HL * HL + HW * HW)) return;
  // axes: forward/left of both
  const axes = [sa, ca, ca, -sa, sb, cb, cb, -sb];
  let best = 1e9, nx = 0, nz = 0;
  for (let k = 0; k < 8; k += 2) {
    const X = axes[k], Z = axes[k + 1];
    const ra = Math.abs(sa * X + ca * Z) * HL + Math.abs(ca * X - sa * Z) * HW;
    const rb = Math.abs(sb * X + cb * Z) * HL + Math.abs(cb * X - sb * Z) * HW;
    const dist = dx * X + dz * Z, over = ra + rb - Math.abs(dist);
    if (over <= 0) return;
    if (over < best) { best = over; const s = dist < 0 ? -1 : 1; nx = X * s; nz = Z * s; }
  }
  // contact point: midpoint of the overlap along the centre line, clamped into A's box
  const la = clamp((dx * sa + dz * ca) * 0.5, -HL, HL), lb = clamp((dx * ca - dz * sa) * 0.5, -HW, HW);
  const cx = ax + sa * la + ca * lb, cz = az + ca * la - sa * lb;
  meet.x = meet.z = meet.n = 0; corners(ax, az, sa, ca, bx, bz, sb, cb); corners(bx, bz, sb, cb, ax, az, sa, ca);
  const px = meet.n ? meet.x / meet.n : cx, pz = meet.n ? meet.z / meet.n : cz;

  // separate
  const push = Math.min(best, 0.8) * 0.52;
  a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
  // nose-to-tail with only a corner overlapping: let the cars slide off each other instead of hooking up
  const side = (dx * ca - dz * sa), hook = 2 * HW - Math.abs(side);
  if (Math.abs(nx * sa + nz * ca) > 0.8 && hook > 0 && hook < 0.55) {
    const k = 0.014 * (side < 0 ? -1 : 1);
    a.x -= ca * k; a.z += sa * k; b.x += ca * k; b.z -= sa * k;
  }

  const avx = a.u * sa + a.v * ca, avz = a.u * ca - a.v * sa, bvx = b.u * sb + b.v * cb, bvz = b.u * cb - b.v * sb;
  const rel = (bvx - avx) * nx + (bvz - avz) * nz;
  if (rel >= 0) return;
  const imp = -rel, m = CAR.mass;
  const jn = ((1 + 0.12) * imp * m) / 2;
  const jx = nx * jn, jz = nz * jn;
  const apply = (V: Vehicle, sx: number, s: number, c: number) => {
    const st = V.st;
    let vx = st.u * s + st.v * c + (jx * sx) / m, vz = st.u * c - st.v * s + (jz * sx) / m;
    // light tangential scrub
    st.u = vx * s + vz * c; st.v = vx * c - vz * s;
    const rx = cx - st.x, rz = cz - st.z;
    // yaw is atan2(x,z): torque about +Y = rz*Fx - rx*Fz
    const tq = (rz * jx - rx * jz) * sx;
    const share = V.st.player >= 0 ? 0.16 : 0.2;
    st.r = clamp(st.r + (tq / CAR.izz) * share, -1.6, 1.6);
    st.v = clamp(st.v, -9, 9);
  };
  apply(A, -1, sa, ca); apply(B, 1, sb, cb);
  if (imp > 0.8) {
    const turn = Math.abs(sa * cb - ca * sb), square = 1 - smoothstep(0.04, 0.3, Math.min(turn, Math.abs(sa * sb + ca * cb))), ends = Math.abs(nx * sa + nz * ca) > 0.7;
    // across each other: the whole nose of one, a short piece of the other's flank
    const cross = turn > 0.7, flat = square * clamp(ends ? 1 - Math.abs(side) / (2 * HW) : 1 - Math.abs(dx * sa + dz * ca) / (2 * HL), 0, 1), flatA = cross ? square * (ends ? 1 : 0.3) : flat, flatB = cross ? square * (ends ? 0.3 : 1) : flat;
    onContact({ a: A, b: B, force: imp, x: cx, z: cz, px, pz, nx, nz, flatA, flatB, slide: Math.abs((bvx - avx) * nz - (bvz - avz) * nx) });
  }
}
