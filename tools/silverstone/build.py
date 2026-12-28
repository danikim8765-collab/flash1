#!/usr/bin/env python3
"""
Turns open survey data of the real Silverstone into src/track/silverstone.data.ts. See README.md in this folder for the sources and their licences.

  python3 tools/silverstone/build.py <data folder> src/track/silverstone.data.ts

The data folder holds (names as used below):
  Silverstone.csv TUMFTM racetrack-database: centre line and widths to both white lines
  gb-1948.geojson bacinger/f1-circuits: the same lap in lon/lat, only used to put the csv on the map
  dtm15.npz      height of the bare ground, Environment Agency LIDAR DTM 2 m as tiled in Terrain Tiles on AWS, zoom 15 (dem.py)
  far.npz        wide, coarse heights for the skyline (Terrain Tiles on AWS, zoom 12; dem.py)
  chm.npz        canopy height 2.4 m (Meta / WRI; chm.py)
  s2.npz         evergreen or bare in March, crop or stubble (sentinel.py: Copernicus Sentinel-2)
  ov_*.parquet   Overture Maps extracts: buildings, land, land_use, infrastructure, transportation (OpenStreetMap; overture.py)
Needs numpy, scipy, shapely 2, duckdb.
"""
import sys, json, math, base64, warnings
import numpy as np
import duckdb
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d as g1, map_coordinates, median_filter, percentile_filter
from scipy.spatial import cKDTree
from shapely import STRtree, LineString, Point, Polygon, contains_xy, transform, unary_union, wkb
warnings.filterwarnings('ignore')
SRC, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
START = 134.0            # the start line, metres after the first point of the csv (which is the timing line)
DATUM = 145.0            # metres above sea level that become y = 0
OFFICIAL = 5891.0

# ───────────── a flat map in metres round LON0, LAT0
LON0, LAT0, RM = -1.0165, 52.0712, 6378137.0
def merc(lon, lat): return np.radians(lon) * RM, np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * RM
E0, N0 = merc(LON0, LAT0)
_f = 1 / 298.257223563; _e2 = _f * (2 - _f); _s = math.sin(math.radians(LAT0)); _W = math.sqrt(1 - _e2 * _s * _s)
KE = RM / _W * math.cos(math.radians(LAT0)) / RM; KN = RM * (1 - _e2) / _W ** 3 * math.cos(math.radians(LAT0)) / RM
def to_en(lon, lat): x, y = merc(np.asarray(lon), np.asarray(lat)); return (x - E0) * KE, (y - N0) * KN
def to_merc(e, n): return np.asarray(e) / KE + E0, np.asarray(n) / KN + N0
class Dem:
    def __init__(s, p):
        z = np.load(p); s.H = z['H']; S = int(z['S']); s.R = 2 ** int(z['z']) * S; s.X = int(z['x0']) * S; s.Y = int(z['y0']) * S; s.m = 2 * math.pi * RM / s.R * KE
    def at(s, e, n, H=None):
        x, y = to_merc(e, n); c = (x / (2 * math.pi * RM) + .5) * s.R - s.X - .5; r = (.5 - y / (2 * math.pi * RM)) * s.R - s.Y - .5
        return map_coordinates(s.H if H is None else H, [np.ravel(r), np.ravel(c)], order=1, mode='nearest').reshape(np.shape(c))

# ───────────── output
def pack(a, delta=True):
    v = np.rint(np.asarray(a, float)).astype(np.int64).ravel(); v = np.diff(v, prepend=0) if delta else v
    b = bytearray()
    for q in v.tolist():
        u = (q << 1) ^ (q >> 63)
        while u > 127: b.append(u & 127 | 128); u >>= 7
        b.append(u)
    return base64.b64encode(bytes(b)).decode()

# ───────────── 1. the road
T = np.genfromtxt(f'{SRC}/Silverstone.csv', delimiter=',', comments='#')
geo = np.array(json.load(open(f'{SRC}/gb-1948.geojson'))['features'][0]['geometry']['coordinates']); ge, gn = to_en(geo[:, 0], geo[:, 1])
def dens(P, st=1.0):
    P = np.vstack([P, P[:1]]); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; q = np.arange(0, d[-1], st); return np.c_[np.interp(q, d, P[:, 0]), np.interp(q, d, P[:, 1])]
A, B = dens(T[:, :2]), dens(np.c_[ge, gn]); tree, best = cKDTree(B), None
for sh in range(-60, 61, 20):     # rigid fit, the worst 15 % do not count
    R, t = np.eye(2), B[sh % len(B)] - A[0]
    for _ in range(60):
        P = A @ R.T + t; d, i = tree.query(P); w = d < np.percentile(d, 85) + 1e-6; a0, b0 = A[w].mean(0), B[i[w]].mean(0)
        U, _, V = np.linalg.svd((A[w] - a0).T @ (B[i[w]] - b0)); R = (U @ V).T; t = b0 - R @ a0
    m = np.median(tree.query(A @ R.T + t)[0])
    if best is None or m < best[0]: best = (m, R, t)
P = T[:, :2] @ best[1].T + best[2]; wr, wl = T[:, 2], T[:, 3]
def normals(P): d = np.roll(P, -1, 0) - np.roll(P, 1, 0); d /= np.hypot(*d.T)[:, None]; return d, np.c_[-d[:, 1], d[:, 0]]
P = P + normals(P)[1] * ((wl - wr) / 2)[:, None]; hw = (wl + wr) / 2                 # middle between the white lines
Q = np.vstack([P, P[:1]]); s = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]; L0 = s[-1]; DS = 2.0; n = int(round(L0 / DS))
S = np.arange(n) * L0 / n; C = np.c_[CubicSpline(s, Q[:, 0], bc_type='periodic')(S), CubicSpline(s, Q[:, 1], bc_type='periodic')(S)]
def curv(C): a = np.unwrap(np.arctan2(*(np.roll(C, -1, 0) - C).T[::-1])); d = np.roll(a, -1) - a; d = (d + np.pi) % (2 * np.pi) - np.pi; return np.roll(d, 1) / DS
# the csv wobbles by a few decimetres: slow corners stay as they are, fast ones are drawn with a longer pen
S3, S9 = g1(C, 1.5, axis=0, mode='wrap'), g1(C, 4.2, axis=0, mode='wrap')
w = np.clip((np.abs(g1(curv(S3), 6, mode='wrap')) - 1 / 95) / (1 / 45 - 1 / 95), 0, 1); w = g1(percentile_filter(w, 100, size=15, mode='wrap'), 5, mode='wrap')[:, None]; C = S3 * w + S9 * (1 - w)
L1 = np.hypot(*(np.roll(C, -1, 0) - C).T).sum(); SC = OFFICIAL / L1; C *= SC; KE *= SC; KN *= SC
Q = np.vstack([C, C[:1]]); s1 = np.r_[0, np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]; n = int(round(OFFICIAL / 4)); S = np.arange(n) * OFFICIAL / n; K = OFFICIAL / L0   # nodes every 4 m, s measured from the csv's start
C = np.c_[CubicSpline(s1, Q[:, 0], bc_type='periodic')(S), CubicSpline(s1, Q[:, 1], bc_type='periodic')(S)]; tan, nor = normals(C)
sq = np.r_[s, L0 + s[1]] * K; HW = g1(np.interp(S, sq, np.r_[hw, hw[:2]]), 1.2, mode='wrap')
print(f'fit {best[0]:.2f} m, length before scaling {L1:.1f} m, width {2 * HW.min():.1f}-{2 * HW.max():.1f} m')

dem = Dem(f'{SRC}/dtm15.npz')
dd = np.linspace(-.85, .85, 23); X = C[:, :1] + nor[:, :1] * dd * HW[:, None]; Y = C[:, 1:] + nor[:, 1:] * dd * HW[:, None]; H = dem.at(X, Y)
A2 = np.vstack([np.ones_like(dd), dd]).T; co = np.linalg.lstsq(A2, H.T, rcond=None)[0]; y = g1(co[0], 2.0, mode='wrap') - DATUM; cross = g1(co[1] / HW, 2.6, mode='wrap')      # cross > 0: the left side is higher
sl = (np.roll(y, -1) - np.roll(y, 1)) / 8
print(f'height {y.min() + DATUM:.1f}-{y.max() + DATUM:.1f} m = {np.ptp(y):.1f} m, steepest +{sl.max() * 100:.1f} % at {S[sl.argmax()] - START:.0f}, {sl.min() * 100:.1f} % at {S[sl.argmin()] - START:.0f}')

# ───────────── 2. what lies beside it
con = duckdb.connect()
def load(kind, cols):
    out = []
    for r in con.execute(f"select {cols}, geometry from read_parquet('{SRC}/ov_{kind}.parquet')").fetchall():
        g = wkb.loads(bytes(r[-1])) if not hasattr(r[-1], 'geom_type') else r[-1]; out.append((r[:-1], transform(g, lambda c: np.c_[to_en(c[:, 0], c[:, 1])])))
    return out
land, use, inf = load('base_land', 'class'), load('base_land_use', 'class'), load('base_infrastructure', 'class'); bld = load('buildings_building', 'names.primary, height, class'); seg = load('transportation_segment', 'class, names.primary, road_surface')
poly = lambda g: g.buffer(0) if 'olygon' in g.geom_type else Polygon()
grav = unary_union([poly(g) for (c,), g in land if c in ('shingle', 'sand')]); turf = unary_union([poly(g) for (c,), g in use + land if c in ('grass', 'grassland', 'meadow')])
hard = [g for (c,), g in inf if c in ('wall', 'guard_rail', 'retaining_wall')]; soft = [g for (c,), g in inf if c == 'fence']; TH, TF = STRtree(hard), STRtree(soft)
def first(tr, items, a, b):
    ln, m = LineString([a, b]), 1e9
    for k in tr.query(ln):
        q = ln.intersection(items[k])
        if not q.is_empty: m = min(m, Point(a).distance(q))
    return m
R = 70; ee = np.arange(.25, 46, .5); side = {}
for sg, nm in ((1, 'L'), (-1, 'R')):
    edge = C + nor * sg * HW[:, None]; wall = np.empty(n)
    for i in range(n):
        a, b = tuple(edge[i]), tuple(edge[i] + nor[i] * sg * R); h, f = first(TH, hard, a, b), first(TF, soft, a, b); wall[i] = min(h, f - .8)
    seen = wall < 60; wall[~seen] = 26; idx = np.arange(n)
    # holes in the mapped barrier: carry its line on
    runs = np.where(~seen)[0]
    for i in runs:
        a = next((k for k in range(1, 26) if seen[(i - k) % n]), 0); b = next((k for k in range(1, 26) if seen[(i + k) % n]), 0)
        if a and b: wall[i] = wall[(i - a) % n] + (wall[(i + b) % n] - wall[(i - a) % n]) * a / (a + b)
    wall = np.clip(median_filter(wall, 5, mode='wrap'), 1.6, 44)
    Xs, Ys = edge[:, :1] + nor[:, :1] * sg * ee, edge[:, 1:] + nor[:, 1:] * sg * ee; G, F = contains_xy(grav, Xs, Ys), contains_xy(turf, Xs, Ys)
    run, apron = np.zeros(n, int), np.zeros(n)
    for i in range(n):
        lim = ee < wall[i] - .6; g, f = np.where(G[i] & lim)[0], np.where(F[i] & lim)[0]; ng, nf = len(g), len(f)
        if ng + nf < 3: run[i] = 0; apron[i] = wall[i]
        elif ng >= 3 or not nf: run[i] = 2; apron[i] = ee[g[0]] - .25
        else: run[i] = 1; apron[i] = ee[f[0]] - .25
    run = np.array([np.bincount(np.take(run, range(i - 2, i + 3), mode='wrap'), minlength=3).argmax() for i in range(n)])
    apron = g1(median_filter(apron, 5, mode='wrap'), .8, mode='wrap')
    side[nm] = dict(sg=sg, wall=wall, run=run, apron=apron)


# ───────────── 3. drawn by hand over the map: the way into the pits, the lane, the way out
def along(pts, step=.5):
    P = np.array(pts, float) * SC; q = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; u = np.arange(0, q[-1], step); return np.c_[CubicSpline(q, P[:, 0])(u), CubicSpline(q, P[:, 1])(u)]
nk = lambda sv: int(round(sv * K / 4)) % n
def off(sv, d): i = nk(sv); return tuple((C[i] - nor[i] * d) / SC)
def nodes(a, b):
    i, e, o = nk(a), nk(b), []
    while True:
        o.append(i)
        if i == e: return o
        i = (i + 1) % n
WALL, LANE, BOX, GARAGE = 9.6, 14.0, 20.2, 26.6
# leaves the straight before the last complex on its right, runs along the paddock wall behind a strip of grass, cuts across the inside of the
# last corner and turns in under the southern tip of the pit building
ENTRY = [off(v, d) for v, d in ((5270, 3.2), (5296, 3.6), (5314, 4.6), (5332, 7.4), (5350, 11.6))] + [(-273, -613.4), (-293.6, -579.6), (-314.5, -545.6), (-341.6, -513), (-366.5, -485), (-391.4, -457), (-411, -437), (-430.5, -418), (-446.5, -402.6), (-460.5, -387.5), (-469.3, -375.5), (-471.6, -365.5), (-468.6, -355.6), (-461.8, -347.2)] + [off(v, d) for v, d in ((5885, 24.9), (10, 22.4), (26, 19.8), (42, 17.3), (58, 15.3), (74, 14.2), (90, LANE), (100, LANE))]
# out of the lane behind the wall, round the inside of the first corner, back onto the road before the second
LEAVE = [off(v, LANE) for v in (300, 316, 330)] + [off(346, 15.2), (-229.5, -35.2), (-218.6, -26.9), (-207, -22.4), (-194, -20.4), (-178, -19.4), (-150, -17.4), (-120, -15.0), (-92, -12.6), (-68, -10.2)] + [off(590, 6.2), off(612, 4.4), off(634, 3.2), off(660, 3.0)]
A_, B_ = nk(5440), nk(5876)      # between these two places the entry is a road of its own, far from the lap
pitD = np.zeros(n); fine = cKDTree(C)
def meet(pts, a, b):
    ln, o = LineString(along(pts)), {}
    for i in nodes(a, b):
        g = LineString([C[i], C[i] - nor[i] * 46]).intersection(ln)
        if not g.is_empty: o[i] = Point(C[i]).distance(g)
    return o
way = meet(ENTRY, 5296, 92)
for i in nodes(5304, 5440): pitD[i] = way[i]
for i in nodes(5876, 88): pitD[i] = way[i]
for i in nodes(88, 320): pitD[i] = LANE
for i, d in meet(LEAVE, 320, 640).items(): pitD[i] = d
E = along(ENTRY, .25); ia = np.hypot(*(E - (C[A_] - nor[A_] * pitD[A_])).T).argmin(); ib = np.hypot(*(E - (C[B_] - nor[B_] * pitD[B_])).T).argmin(); E = E[ia:ib + 1:8]; E = np.vstack([E, C[B_] - nor[B_] * pitD[B_]])
print('entry on its own', len(E) * 2, 'm instead of', round((S[B_] - S[A_]) % OFFICIAL), 'd', pitD[A_], pitD[B_])
rw, rrun, rapr = side['R']['wall'], side['R']['run'], side['R']['apron']; dwall = np.zeros(n)
# the barrier on the lap's side of the entry
for i, d in meet(ENTRY, 5440, 5876).items():
    if i != A_ and i != B_: rw[i] = min(rw[i], max(d - 5.0 - HW[i], 1.8))
for i in nodes(5304, 5436): rw[i] = max(pitD[i] + 4.6 - HW[i], 1.8)
for i in nodes(5440, 5448): rw[i] = pitD[A_] + 4.6 - HW[i]
for i in nodes(5452, 5464): rw[i] = min(rw[i], 14)
# … of the pits: from the nose of the rail to the end of the wall inside the first corner
nat = {i: HW[i] + rw[i] for i in nodes(5834, 460)}
for i in nodes(5834, 5891): dwall[i] = np.clip(nat[i], HW[i] + 2.2, WALL + 1.2)
for i in nodes(0, 336): dwall[i] = max(WALL, HW[i] + 2.0)
for i in nodes(340, 456): dwall[i] = np.clip(nat[i], HW[i] + 2.0, pitD[i] - 4.6)
dwall[dwall > 0] = g1(dwall, 1.2, mode='wrap')[dwall > 0]; dwall[nk(5834)] = dwall[nk(5838)]; dwall[nk(456)] = dwall[nk(452)]
for i in nodes(5852, 5872): rw[i] = 36 - HW[i]
for i in nodes(5876, 40): rw[i] = max(pitD[i] + 7.0, GARAGE) - HW[i]
for i in nodes(40, 344): rw[i] = GARAGE - HW[i]
for i in nodes(348, 480): rw[i] = pitD[i] + 4.4 - HW[i]
for i in nodes(484, 640): rw[i] = max(rw[i], pitD[i] + 4.4 - HW[i]) if pitD[i] else rw[i]
for i in nodes(5304, 5436) + nodes(5834, 40) + nodes(344, 480): rrun[i] = 1; rapr[i] = .7          # grass between the road and the lane, as it is
for i in nodes(44, 340): rrun[i] = 0; rapr[i] = rw[i]
rw[:] = np.maximum(rw, 1.6)

# ───────────── 4. the shape of the ground beside the road, to 40 m past the white line
EO = np.array([2.5, 6, 10, 15, 21, 28, 38]); tab = {}
soft_dem = gaussian_filter(dem.H, 1.2 / dem.m)
for nm, d in side.items():
    sg = d['sg']; dist = HW[:, None] + EO; H = dem.at(C[:, :1] + nor[:, :1] * sg * dist, C[:, 1:] + nor[:, 1:] * sg * dist, soft_dem) - DATUM
    plane = (y + sg * cross * HW)[:, None]; tab[nm] = np.clip(g1(H - plane, 1.2, axis=0, mode='wrap'), -14, 16)
EY = g1(dem.at(E[:, 0], E[:, 1], soft_dem) - DATUM, 4, mode='nearest')
for q, i in ((0, A_), (-1, B_)):
    e = np.interp(pitD[i] - HW[i], np.r_[0, EO], np.r_[0, tab['R'][i]]) + y[i] - cross[i] * HW[i]; k = np.arange(len(E)) if q == 0 else np.arange(len(E))[::-1]; EY += (e - EY[q]) * np.clip(1 - k / 12, 0, 1)

# ───────────── 5. the land
PAD, CELL = 460, 16; x0, x1, z0, z1 = C[:, 0].min() - PAD, C[:, 0].max() + PAD, -C[:, 1].max() - PAD, -C[:, 1].min() + PAD; x0, z0 = math.floor(x0), math.floor(z0)
tw, th = int((x1 - x0) / CELL) + 2, int((z1 - z0) / CELL) + 2; gx, gz = np.meshgrid(x0 + np.arange(tw) * CELL, z0 + np.arange(th) * CELL); broad = gaussian_filter(dem.H, 4.0 / dem.m); LANDH = dem.at(gx, -gz, broad) - DATUM
ed, ei = cKDTree(E).query(np.c_[gx.ravel(), -gz.ravel()]); ed, ei = ed.reshape(gx.shape), ei.reshape(gx.shape); LANDH = np.where(ed < 24, np.minimum(LANDH, EY[ei] - .3), LANDH)      # the land dips under the pit entry
chm = np.load(f'{SRC}/chm.npz'); CA, cb = chm['A'], chm['b']; WC = 10; ww, wh = int((x1 - x0) / WC) + 1, int((z1 - z0) / WC) + 1
def canopy(e, nn): mx, my = to_merc(e, nn); c = (mx - cb[0]) / (cb[2] - cb[0]) * CA.shape[1] - .5; r = (cb[3] - my) / (cb[3] - cb[1]) * CA.shape[0] - .5; return map_coordinates(CA, [np.ravel(r), np.ravel(c)], order=0, cval=0).reshape(np.shape(c))
o = (np.arange(4) + .5) / 4 * WC; wx = x0 + np.arange(ww)[:, None] * WC + o; wz = z0 + np.arange(wh)[:, None] * WC + o
smp = np.stack([canopy(*np.meshgrid(wx[:, a], -wz[:, b])) for a in range(4) for b in range(4)]); tall = np.percentile(smp, 75, axis=0); fillr = (smp > 3).mean(0); WOOD = np.where((tall > 3.5) & (fillr > .3), np.clip(np.rint(median_filter(tall, 3) / 5), 1, 6), 0).astype(int); WOOD = np.where((median_filter(WOOD > 0, 3)) | (fillr > .8), WOOD, 0)
ROW = np.where((WOOD == 0) & (fillr > .18) & (np.percentile(smp, 92, axis=0) > 3.5), np.clip(np.rint(np.percentile(smp, 92, axis=0) / 5), 1, 4), 0).astype(int)      # too thin for a wood: hedgerow trees and single oaks
far = Dem(f'{SRC}/far.npz'); cx, cz = (C[:, 0].min() + C[:, 0].max()) / 2, -(C[:, 1].min() + C[:, 1].max()) / 2; AZ = 160; bands = [(1700, 2300), (2300, 3200), (3200, 4600), (4600, 6600), (6600, 9000)]; FAR = np.zeros((len(bands), AZ)); FARR = np.zeros((len(bands), AZ))
for q, (r0, r1) in enumerate(bands):
    rr = np.arange(r0, r1, 40)
    for k in range(AZ):
        a = k / AZ * 2 * np.pi; h = far.at(cx + np.sin(a) * rr, -(cz + np.cos(a) * rr)) - DATUM; e = (h - 12) / rr; m = e.argmax(); FAR[q, k] = h[m]; FARR[q, k] = rr[m]          # what stands highest against the sky from the lap
FAR += 11   # hedges and copses on top

# ───────────── 6. buildings and roads near enough to be seen
KIND = {'Silverstone Wing': 1, 'Hilton Garden Inn Silverstone': 2, 'BRDC Clubhouse': 3, 'Silverstone Sports Engineering Hub': 4}
STAND = {'Hamilton Straight A': 10, 'Hamilton Straight B': 10, 'Abbey': 11, 'Farm Curve': 11, 'The View': 11, 'Village A': 11, 'Village B': 11, 'International Paddock': 11, 'Luffield': 10, 'Luffield Corner': 11, 'Woodcote A': 10, 'Woodcote B': 10, 'National Pit Straight': 10, 'Copse A': 11, 'Copse B': 11, 'Copse C': 11, 'Copse D': 11, 'Becketts': 10, 'Chapel': 11, 'Stowe A': 11, 'Stowe B': 11, 'Stowe C': 11, 'Vale': 11, 'Club A': 11, 'Club B': 11, 'Stirling A': 11, 'Stirling B': 11, 'Silverstone Six': 12, 'Wellington': 11, 'Jim Clark': 11}
BL, NAMES = [], []
for (nm, h, cl), g in bld:
    g = poly(g); c = np.array(g.centroid.coords[0]) if not g.is_empty else None
    if c is None or g.geom_type != 'Polygon': continue
    d = fine.query(c)[0]; kind = KIND.get(nm, 0) or STAND.get(nm, 11 if cl == 'grandstand' else 0)
    if not kind and (d > 330 or g.area < (22 if d < 60 else 60) or d < 9): continue
    q = np.array(g.simplify(.9).exterior.coords)[:-1]; q = q if Polygon(q).exterior.is_ccw else q[::-1]; e = dem.at(q[:, 0], q[:, 1]) - DATUM
    BL.append([kind, int(round((h or 0) * 10)), int(round(np.percentile(e, 20) * 10))] + [int(round(v)) for p in q for v in (p[0] * 10, -p[1] * 10)]); NAMES.append((nm, kind, round(float(S[fine.query(c)[1]] / K - START)), round(float(d)), round(g.area)))
WIDTH = {'trunk': 9, 'primary': 8, 'secondary': 7.5, 'tertiary': 6.5, 'unclassified': 5.5, 'residential': 5.5, 'service': 4.5, 'track': 3}
RD = []
wallL, wallR = side['L']['wall'], side['R']['wall']; ent = cKDTree(E)
for (cl, nm, sf), g in seg:
    if cl not in WIDTH or g.geom_type != 'LineString' or g.length < 25 or (nm and 'unnel' in nm): continue
    q = np.array([g.interpolate(v).coords[0] for v in np.arange(0, g.length, 5)] + [g.coords[-1]]); d, i = fine.query(q); lat = ((q - C[i]) * nor[i]).sum(1); wl_ = np.where(lat > 0, wallL[i], wallR[i]) + HW[i]; ok = ((np.abs(lat) > wl_ + WIDTH[cl] / 2 + .6) & (d < 420) | (d > 60) & (d < 420)) & (ent.query(q)[0] > 9)
    k = 0
    while k < len(q):
        if not ok[k]: k += 1; continue
        e = k
        while e + 1 < len(q) and ok[e + 1]: e += 1
        if e - k >= 5:
            p = np.array(LineString(q[k:e + 1]).simplify(.8).coords); RD.append([int(WIDTH[cl] * 10), 1 if cl == 'track' else 0] + [int(round(v)) for a in p for v in (a[0] * 10, -a[1] * 10)])
        k = e + 1
print(len(BL), 'buildings', len(RD), 'roads', sum(len(r) for r in RD) // 2, 'road points', int((WOOD > 0).sum()), 'wooded cells of', WOOD.size, int((ROW > 0).sum()), 'cells with single trees')

# ───────────── 6b. what grows and what is bare, from two seasons of satellite views (sentinel.py)
S2 = np.load(f'{SRC}/s2.npz'); sb = S2['bounds']
def sat(k, e, nn): A = S2[k]; mx, my = to_merc(e, nn); return map_coordinates(A, [(sb[3] - my) / (sb[3] - sb[1]) * A.shape[0] - .5, (mx - sb[0]) / (sb[2] - sb[0]) * A.shape[1] - .5], order=1)
gx, gz = np.meshgrid(x0 + (np.arange(ww) + .5) * WC, z0 + (np.arange(wh) + .5) * WC); V = {k: sat(k, gx.ravel(), -gz.ravel()).reshape(wh, ww) for k in S2.files if k != 'bounds'}
green = {t: (V[t + '_B08'] - V[t + '_B04']) / (V[t + '_B08'] + V[t + '_B04'] + 1e-6) for t in ('summer', 'spring')}
SPRUCE = median_filter(((WOOD > 0) & (green['spring'] > .62) & (V['summer_B08'] < .30)).astype(int), 3)       # green in March and dark in July
veg = np.maximum(green['summer'], green['spring']); red = V['summer_B04'] / np.maximum(V['summer_B02'], 1e-3)
BARE = np.digitize(-veg, [-.55, -.40, -.25]); TAN = red > 1.32; dry = (BARE > 0) & (BARE < 3) & (red > 1.5); BARE[dry] = 1; TAN[dry] = True        # green in neither season and yellow: ripe corn and hay, not bare ground
COVER = np.where(BARE > 0, BARE * 2 - 1 + TAN, 0); COVER[WOOD > 0] = 0
qd, qi = fine.query(np.c_[gx.ravel(), -gz.ravel()]); ql = ((np.c_[gx.ravel(), -gz.ravel()] - C[qi]) * nor[qi]).sum(1); rim = (np.where(ql > 0, side['L']['wall'][qi], side['R']['wall'][qi]) + HW[qi] + 9 - qd).reshape(wh, ww)   # the lap itself is not landscape: carry its surroundings in under it
near = distance_transform_edt(rim > 0, return_distances=False, return_indices=True); COVER = COVER[near[0], near[1]]; print('evergreen', round(float(SPRUCE[WOOD > 0].mean()), 2), 'cover', np.bincount(COVER.ravel(), minlength=7))
flat = lambda g, tol: [int(round(v * 10)) for q in np.array(g.simplify(tol).exterior.coords)[:-1] for v in (q[0], -q[1])]
one = lambda g: poly(g).geom_type == 'Polygon'
LOTS = [flat(poly(g), 1.2) for (c,), g in inf if c == 'parking' and one(g) and poly(g).area > 60 and fine.query(np.array(g.centroid.coords[0]))[0] < 430]
def meadow(q):       # a car park for one weekend a year: a field that the satellite sees green
    p = Polygon(np.array(q).reshape(-1, 2) / 10); a, b, c, d = p.bounds; X, Z = np.meshgrid(np.arange(a + 5, c, 10), np.arange(b + 5, d, 10)); m = [p.contains(Point(u, v)) for u, v in zip(X.ravel(), Z.ravel())]
    return sum(m) > 20 and float(np.median(veg[np.clip((Z.ravel()[m] - z0) / WC, 0, wh - 1).astype(int), np.clip((X.ravel()[m] - x0) / WC, 0, ww - 1).astype(int)])) > .5
MEADOWS = [q for q in LOTS if meadow(q)]; LOTS = [q for q in LOTS if q not in MEADOWS]
CAMP = [flat(poly(g), 2) for (c,), g in use if c == 'camp_site' and one(g) and fine.query(np.array(g.centroid.coords[0]))[0] < 700]
HEDGE = [[int(round(v * 10)) for q in np.array(g.simplify(1.5).coords) for v in (q[0], -q[1])] for (c,), g in inf if c == 'hedge' and g.geom_type == 'LineString' and g.length > 12 and fine.query(np.array(g.centroid.coords[0]))[0] < 620]
print(len(LOTS), 'car parks', len(MEADOWS), 'on grass', len(CAMP), 'camp sites', len(HEDGE), 'hedges', round(sum(g.length for (c,), g in inf if c == 'hedge')))

# ───────────── 7. start the lap at the start line and write
r = int(round(START * K / 4)); ro = lambda a: np.roll(a, -r, axis=0); at = lambda sv: round((sv * K - r * 4) % OFFICIAL, 1)
print('start line at', C[r])
def runs(a):
    a = a.ravel(); o = []; k = 0
    while k < len(a):
        e = k
        while e < len(a) and a[e] == a[k]: e += 1
        o += [int(a[k]), e - k]; k = e
    return pack(o, False)
C2 = ro(C); f = {
    'n': n, 'length': OFFICIAL, 'x': pack(C2[:, 0] * 1000), 'z': pack(-C2[:, 1] * 1000), 'y': pack(ro(y) * 1000), 'hw': pack(ro(HW) * 100), 'cross': pack(ro(cross) * 2000),
    **{f'{k}{nm}': pack(ro(d[k]) * m) for nm, d in side.items() for k, m in (('wall', 10), ('apron', 10), ('run', 1))}, 'pitD': pack(ro(pitD) * 100), 'pitWall': pack(ro(dwall) * 100), 'loop': [0, 0],
    'exit': {'x': '', 'z': ''}, 'entry': {'a': int((A_ - r) % n), 'b': int((B_ - r) % n), 'x': pack(E[:, 0] * 100), 'z': pack(-E[:, 1] * 100), 'y': pack(EY * 100)}, 'offs': EO.tolist(), 'tabL': pack(ro(tab['L']).T * 20), 'tabR': pack(ro(tab['R']).T * 20),
    'land': {'x0': x0, 'z0': z0, 'cell': CELL, 'w': tw, 'h': th, 'y': pack(LANDH * 8)}, 'wood': {'x0': x0, 'z0': z0, 'cell': WC, 'w': ww, 'h': wh, 'rle': runs(WOOD + 8 * SPRUCE), 'cover': runs(COVER), 'rows': runs(ROW)}, 'lots': LOTS, 'meadows': MEADOWS, 'camps': CAMP, 'hedges': HEDGE,
    'far': {'n': AZ, 'cx': round(cx, 1), 'cz': round(cz, 1), 'h': pack(FAR), 'r': pack(FARR / 10)}, 'buildings': BL, 'roads': RD,
    'pit': {'s0': at(5312), 's1': at(5884), 's2': at(338), 's3': at(604), 'box0': at(66), 'box1': at(314), 'wall0': at(5834), 'wall1': at(456), 'laneD': LANE, 'boxD': BOX, 'garageD': GARAGE, 'wallD': WALL},
}
print('csv s 0 = game', at(0), f['pit'], 'entry nodes', f['entry']['a'], f['entry']['b'])
head = '// Made by tools/silverstone/build.py from open survey data; do not edit. Sources and licences: tools/silverstone/README.md\n/* eslint-disable */\n'
open(OUT, 'w').write(head + 'export const SILVERSTONE_DATA = ' + json.dumps(f, separators=(',', ':')) + ' as const;\n')
import os; print('bytes', os.path.getsize(OUT), {k: len(v) if isinstance(v, str) else len(json.dumps(v)) for k, v in f.items() if len(json.dumps(v)) > 1500})
if len(sys.argv) > 3: import pickle; pickle.dump(dict(C=C, nor=nor, HW=HW, S=S, K=K, SC=SC, side=side, y=y, cross=cross, pitD=pitD, dwall=dwall, E=E, names=NAMES, WOOD=WOOD, ROW=ROW, COVER=COVER, x0=x0, z0=z0), open(sys.argv[3], 'wb'))
