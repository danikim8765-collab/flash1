#!/usr/bin/env python3
"""
Turns open survey data of the real Suzuka into src/track/suzuka.data.ts. See README.md in this folder for the sources and their licences.

  python3 tools/suzuka/build.py <data folder> src/track/suzuka.data.ts

The data folder holds (names as used below):
  Suzuka.csv     TUMFTM racetrack-database: centre line and widths to both white lines
  jp-1962.geojson bacinger/f1-circuits: the same lap in lon/lat, only used to put the csv on the map
  dtm16.npz      height of the bare ground, laser survey of the Geospatial Information Authority of Japan as tiled by Mapterhorn, zoom 16 (ground.py)
  far.npz        wide, coarse heights for the skyline (Terrain Tiles on AWS, zoom 12; dem.py)
  chm.npz        canopy height 2.4 m (Meta / WRI; chm.py)
  s2.npz         evergreen or bare in March, field or tarmac (sentinel.py: Copernicus Sentinel-2)
  ov_*.parquet   Overture Maps extracts: buildings, land, land_use, infrastructure, transportation (OpenStreetMap; overture.py)
  VER_*.json     position traces of one afternoon's laps (TracingInsights, 2024 qualifying): the height of the road where it runs over a bridge,
                 and the way through the pits. Laps 2 5 8 11 are timed laps, 3 6 9 12 end in the pits, 1 starts there
Needs numpy, scipy, shapely 2, duckdb.
"""
import sys, json, math, base64, warnings
import numpy as np
import duckdb
from scipy.interpolate import CubicSpline
from scipy.ndimage import binary_closing, binary_opening, distance_transform_edt, gaussian_filter, gaussian_filter1d as g1, label, map_coordinates, maximum_filter1d, median_filter, minimum_filter1d, percentile_filter
from scipy.spatial import cKDTree
from shapely import STRtree, LineString, Point, Polygon, contains_xy, transform, unary_union, wkb
warnings.filterwarnings('ignore')
SRC, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
START = 320.0            # the grid's start line, metres after the timing line, which is the first point of the csv
DATUM = 17.0             # metres above sea level that become y = 0
OFFICIAL = 5807.0

# ───────────── a flat map in metres round LON0, LAT0
LON0, LAT0, RM = 136.5327, 34.8437, 6378137.0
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
T = np.genfromtxt(f'{SRC}/Suzuka.csv', delimiter=',', comments='#')
geo = np.array(json.load(open(f'{SRC}/jp-1962.geojson'))['features'][0]['geometry']['coordinates']); ge, gn = to_en(geo[:, 0], geo[:, 1])
def dens(P, st=1.0):
    P = np.vstack([P, P[:1]]); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; q = np.arange(0, d[-1], st); return np.c_[np.interp(q, d, P[:, 0]), np.interp(q, d, P[:, 1])]
A, B = dens(T[:, :2]), dens(np.c_[ge, gn]); tree, best = cKDTree(B), None
for sh in range(-120, 121, 20):     # rigid fit, the worst 15 % do not count
    R, t = np.eye(2), B[sh % len(B)] - A[0]
    for _ in range(60):
        P = A @ R.T + t; d, i = tree.query(P); w = d < np.percentile(d, 85) + 1e-6; a0, b0 = A[w].mean(0), B[i[w]].mean(0)
        U, _, V = np.linalg.svd((A[w] - a0).T @ (B[i[w]] - b0)); R = (U @ V).T; t = b0 - R @ a0
    m = np.median(tree.query(A @ R.T + t)[0])
    if best is None or m < best[0]: best = (m, R, t)
P = T[:, :2] @ best[1].T + best[2]; wr, wl = T[:, 2], T[:, 3]
def normals(P): d = np.roll(P, -1, 0) - np.roll(P, 1, 0); d /= np.hypot(*d.T)[:, None]; return d, np.c_[-d[:, 1], d[:, 0]]
P = P + normals(P)[1] * ((wl - wr) / 2)[:, None]; hw = (wl + wr) / 2                 # middle between the white lines
hw = 5 + (hw - hw.min()) * 3 / np.ptp(hw)                                            # traced a little narrow from above: the circuit gives its road as 10 to 16 m wide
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

dem = Dem(f'{SRC}/dtm16.npz'); fine = cKDTree(C)
dd = np.linspace(-.85, .85, 23); X = C[:, :1] + nor[:, :1] * dd * HW[:, None]; Y = C[:, 1:] + nor[:, 1:] * dd * HW[:, None]; H = dem.at(X, Y)
A2 = np.vstack([np.ones_like(dd), dd]).T; co = np.linalg.lstsq(A2, H.T, rcond=None)[0]; laser = co[0]
# four timed laps, laid on the road: they run over the bridges, the laser saw the ground below them
def trace(lap): t = json.load(open(f'{SRC}/VER_{lap}.json'))['tel']; return np.c_[t['x'], t['y']] / 10, np.array(t['z']) / 10, np.array(t['distance']), np.array(t['speed'], float), np.array(t['time'], float)
fits = []
for lap in (2, 5, 8, 11):
    xy, z, dist, _, _ = trace(lap); b = None
    for sh in (0, 20, 40):
        ij = np.round((dist / dist[-1] * OFFICIAL + sh) / OFFICIAL * n).astype(int) % n
        for _ in range(50):
            ma, mb = xy.mean(0), C[ij].mean(0); U, _, V = np.linalg.svd((xy - ma).T @ (C[ij] - mb)); tr = (xy - ma) @ U @ V + mb
            cand = (ij[:, None] + np.arange(-12, 13)) % n; q = np.hypot(*(C[cand] - tr[:, None]).transpose(2, 0, 1)); ij = cand[np.arange(len(ij)), q.argmin(1)]; e = q.min(1)     # in order: near the crossing the nearest road can be the wrong one
        if b is None or np.median(e) < b[0]: b = (np.median(e), ij, U @ V, ma, mb)
    o = np.argsort(b[1]); fits.append((z - np.median(z - laser[b[1]]), *b))
ride = g1(np.mean([np.interp(S, S[f[2]][np.argsort(S[f[2]])], f[0][np.argsort(S[f[2]])], period=OFFICIAL) for f in fits], axis=0), 2.6, mode='wrap')
dz = laser - ride; good = maximum_filter1d((np.abs(dz) > .85).astype(float), 9, mode='wrap') < .5; idx = np.arange(n)
fix = np.interp(idx, idx[good], g1(dz, 1.5, mode='wrap')[good], period=n)            # where the laser saw the road it has the last word
y = g1(ride + fix, 1.6, mode='wrap') - DATUM
cx_ = median_filter(co[1] / HW, 5, mode='wrap'); cross = np.clip(g1(np.interp(idx, idx[good], cx_[good], period=n), 3.2, mode='wrap'), -.095, .095)      # cross > 0: the left side is higher
sl = (np.roll(y, -1) - np.roll(y, 1)) / 8; k4 = g1(np.interp(S, np.arange(len(curv(C))) * 4., curv(C) / 2), 2, mode='wrap')
print('trace against laser (rms, m):', round(float(np.sqrt(np.mean(dz[good] ** 2))), 2), 'bridges and other gaps at', [int(S[i]) for i in idx if not good[i] and good[i - 1]], 'corners lean in:', round(float(np.mean((-cross * np.sign(k4))[np.abs(k4) > 1 / 250] > 0)), 2))
print(f'height {y.min() + DATUM:.1f}-{y.max() + DATUM:.1f} m = {np.ptp(y):.1f} m, steepest +{sl.max() * 100:.1f} % at {S[sl.argmax()] - START:.0f}, {sl.min() * 100:.1f} % at {S[sl.argmin()] - START:.0f}')
# where the lap runs over itself
LOW, TOP = (S > 2300) & (S < 2800), (S > 4700) & (S < 5200); X_ = LineString(C[LOW]).intersection(LineString(C[TOP])); X_ = np.array([X_.x, X_.y])
il = idx[LOW][np.hypot(*(C[LOW] - X_).T).argmin()]; iu = idx[TOP][np.hypot(*(C[TOP] - X_).T).argmin()]
print('crossing: below at', round(S[il] - START), 'above at', round(S[iu] - START), 'angle', round(float(np.degrees(np.arccos(tan[il] @ tan[iu])))), 'heights', round(y[il], 2), round(y[iu], 2), 'apart', round(y[iu] - y[il], 2))

# ───────────── 2. what lies beside it
con = duckdb.connect()
def load(kind, cols):
    out = []
    for r in con.execute(f"select {cols}, geometry from read_parquet('{SRC}/ov_{kind}.parquet')").fetchall():
        g = wkb.loads(bytes(r[-1])) if not hasattr(r[-1], 'geom_type') else r[-1]; out.append((r[:-1], transform(g, lambda c: np.c_[to_en(c[:, 0], c[:, 1])])))
    return out
land, use, inf = load('base_land', 'class'), load('base_land_use', 'class'), load('base_infrastructure', 'class'); bld = load('buildings_building', 'names.primary, height, class'); seg = load('transportation_segment', 'class, names.primary, road_surface'); wat = load('base_water', 'class')
poly = lambda g: g.buffer(0) if 'olygon' in g.geom_type else Polygon()
grav = unary_union([poly(g) for (c,), g in land if c in ('shingle', 'sand')]); turf = unary_union([poly(g) for (c,), g in use + land if c in ('grass', 'grassland', 'meadow')])
line = lambda g: g.boundary if 'olygon' in g.geom_type else g
hard = [line(g) for (c,), g in inf if c in ('wall', 'guard_rail', 'retaining_wall')]; soft = [line(g) for (c,), g in inf if c == 'fence'] + [line(poly(g)) for (c,), g in land if c in ('forest', 'wood') and poly(g).area > 60]; TH, TF = STRtree(hard), STRtree(soft)
def first(tr, items, a, b):
    ln, m = LineString([a, b]), 1e9
    for k in tr.query(ln):
        q = ln.intersection(items[k])
        if not q.is_empty: m = min(m, Point(a).distance(q))
    return m
R = 70; ee = np.arange(.25, 46, .5); side = {}; DECK = np.abs((idx - iu + n // 2) % n - n // 2) * 4 < 22      # on the bridge
soft_dem = gaussian_filter(dem.H, 1.2 / dem.m)
for sg, nm in ((1, 'L'), (-1, 'R')):
    edge = C + nor * sg * HW[:, None]; wall = np.empty(n); plane = (y + sg * cross * HW)[:, None]
    bank = g1(np.where(good[:, None], dem.at(edge[:, :1] + nor[:, :1] * sg * ee, edge[:, 1:] + nor[:, 1:] * sg * ee, soft_dem) - DATUM - plane, 0), 1, axis=0, mode='wrap')
    for i in range(n):
        a, b = tuple(edge[i] + nor[i] * sg * 1.2), tuple(edge[i] + nor[i] * sg * R); h, f = first(TH, hard, a, b) + 1.2, first(TF, soft, a, b) + .6
        off = np.where((bank[i] < -1.7) | (bank[i] > 2.6))[0]; wall[i] = min(h, f, (ee[off[0]] - .6) if len(off) else 1e9)      # a rail stands where the hill begins to rise or fall
    seen = wall < 44; wall[~seen] = 15
    wall = np.clip(median_filter(wall, 7, mode='wrap'), 2.6, 44)
    Xs, Ys = edge[:, :1] + nor[:, :1] * sg * ee, edge[:, 1:] + nor[:, 1:] * sg * ee; G, F = contains_xy(grav, Xs, Ys), contains_xy(turf, Xs, Ys)
    side[nm] = dict(sg=sg, wall=wall, G=G, F=F, bank=bank)
exec(open(__file__.replace('build.py', 'hand.py')).read()); rails(side)
for sg, nm in ((1, 'L'), (-1, 'R')):
    d = side[nm]; wall, G, F = d['wall'], d['G'], d['F']
    # rails run in long lines: over short dents, never closer than the road needs
    wall = median_filter(minimum_filter1d(maximum_filter1d(wall, 7, mode='wrap'), 7, mode='wrap'), 9, mode='wrap'); wall = g1(wall, 2.4, mode='wrap')
    run, apron, strip = np.zeros(n, int), np.zeros(n), np.zeros(n)
    for i in range(n):
        lim = ee < wall[i] - .6; g, f = np.where(G[i] & lim)[0], np.where(F[i] & lim)[0]; ng, nf = len(g), len(f)
        if ng >= 5: run[i] = 2; apron[i] = min(ee[g[0]], ee[f[0]] if nf else 99) - .25; strip[i] = ee[g[0]] - .25
        elif ng + nf < 3: run[i] = 1; apron[i] = 1.1
        else: run[i] = 1; apron[i] = ee[f[0]] - .25 if nf else ee[g[0]] - .25
    run = np.array([np.bincount(np.take(run, range(i - 2, i + 3), mode='wrap'), minlength=3).argmax() for i in range(n)])
    apron = np.clip(g1(median_filter(apron, 5, mode='wrap'), .8, mode='wrap'), .5, 9)
    apron = np.clip(apron, .5, 6); strip = np.where(run == 2, np.maximum(median_filter(strip, 5, mode='wrap'), 0), 0); s_ = strip > 0; strip = np.where(s_, g1(np.interp(idx, idx[s_], strip[s_], period=n), 1.5, mode='wrap') if s_.any() else 0, 0); strip = np.where(strip > apron + 1, strip, 0)
    d.update(wall=wall, run=run, apron=apron, strip=strip)
finish(side)

# ───────────── 3. the pits, as they were driven: laps that ended there and one that began there
_, _, _, ROT, MA, MB = fits[3]; PA, PD = [], []
for lap in (1, 3, 4, 6, 7, 9, 10, 12):
    xy = (trace(lap)[0] - MA) @ ROT + MB; q, i = fine.query(xy); lat = ((xy - C[i]) * nor[i]).sum(1); ok = (q < 24) & (lat < -6) & ((S[i] > 5560) | (S[i] < 480)); PA += S[i][ok].tolist(); PD += (-lat[ok]).tolist()
u = (np.array(PA) + 1000) % OFFICIAL - 1000; o = np.argsort(u); un, inv = np.unique(np.round(u[o] / 4), return_inverse=True); med = np.array([np.median(np.array(PD)[o][inv == k]) for k in range(len(un))]); U_ = (S + 1000) % OFFICIAL - 1000
P0, P1, P2, P3 = PIT['s0'], PIT['s1'], PIT['s2'], PIT['s3']                           # on the scale of U_: metres round the timing line, negative before it
ease = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
way = g1(np.interp(U_, un * 4, med), 2.4, mode='wrap'); LANE, BOX, GARAGE, WALL = PIT['lane'], PIT['box'], PIT['garage'], PIT['wall']
rim = HW - 1.6; way = np.where(U_ < P0 + 60, rim + (way - rim) * ease((U_ - P0) / 60), way); way = np.where(U_ > P3 - 90, rim + (way - rim) * ease((P3 - U_) / 90), way)
flat_ = ease((U_ - (P1 - 30)) / 70) * ease((PIT['w1'] + 12 - U_) / 60); way = way * (1 - flat_) + LANE * flat_                                   # dead straight along the garages
dwall = np.where((U_ >= PIT['w0']) & (U_ <= PIT['w1']), WALL, 0.); way = np.where(dwall > 0, np.maximum(way, WALL + 3.7), way); way = np.where((U_ > P0) & (U_ < P3), g1(way, 2, mode='wrap'), 0); pitD = np.where((U_ >= P0 - 2) & (U_ <= P3 + 2), way, 0)
rw, rrun, rapr = side['R']['wall'], side['R']['run'], side['R']['apron']; outer = np.interp(U_, *PIT['outer']); inpit = pitD > 0
rw[inpit] = np.maximum(outer, pitD + np.interp(U_, [P0, P0 + 90, P1, P2 + 40, P3 - 40, P3], [3.4, 5.4, 6.2, 5.4, 4.4, 3.4]))[inpit] - HW[inpit]
bays = (U_ >= PIT['g0']) & (U_ <= PIT['g1']); rw[bays] = GARAGE - HW[bays]
for i in idx[inpit]: rrun[i] = 1; rapr[i] = pitD[i] + 4.2 - HW[i] if not dwall[i] else max(PIT['strip'], .7)
for i in idx[bays | (dwall > 0)]: rrun[i] = 0; rapr[i] = rw[i]
near = np.minimum.reduce([np.abs(idx - i) for i in idx[inpit][:1]]); rw[:] = np.maximum(rw, 1.6)
for a, b in ((P0 - 60, P0), (P3, P3 + 60)):                                            # the rails lead into it without a step
    m = (U_ >= a) & (U_ <= b); e = rw[idx[inpit][U_[inpit].argmin() if a < P0 else U_[inpit].argmax()]]; t = ease((U_[m] - a) / (b - a)) if a < P0 else ease((b - U_[m]) / (b - a)); rw[m] = rw[m] * (1 - t) + e * t
print('pits: lane', round(pitD[inpit].min(), 1), '-', round(pitD.max(), 1), 'closest to its wall', round(float((pitD - dwall)[dwall > 0].min()), 2), 'width behind it', round(float((rw + HW - pitD)[inpit].min()), 2))

# ───────────── 4. the shape of the ground beside the road, to 40 m past the white line
EO = np.array([2.5, 6, 10, 15, 21, 28, 38]); tab = {}
for nm, d in side.items():
    sg = d['sg']; dist = HW[:, None] + EO; H = dem.at(C[:, :1] + nor[:, :1] * sg * dist, C[:, 1:] + nor[:, 1:] * sg * dist, soft_dem) - DATUM - fix[:, None] * 0
    plane = (y + sg * cross * HW)[:, None]; t = H - plane
    t = np.stack([np.interp(idx, idx[good], t[good, k], period=n) for k in range(len(EO))], 1)                       # over bridges and where the road has been lowered since: as before and after
    # inside the rails nothing falls away faster than a car could stand on
    for k in range(len(EO)): inner = EO[k] < d['wall'] + 1; t[inner, k] = np.clip(t[inner, k], -.16 * EO[k], .30 * EO[k])
    tab[nm] = np.clip(g1(t, 1.2, axis=0, mode='wrap'), -14, 16)
    tab[nm][(S > DECKS[0] - 4) & (S < DECKS[1] + 4)] = 0                                                              # the bridge is a plate

# ───────────── 5. the land
# round the crossing the laser's own grain: a bank six metres high does not fit through the wide mesh of the rest
PC, PN = 4, 44; px0, pz0 = round(X_[0] - PC * (PN - 1) / 2), round(-X_[1] - PC * (PN - 1) / 2); pgx, pgz = np.meshgrid(px0 + np.arange(PN) * PC, pz0 + np.arange(PN) * PC); PATCH = dem.at(pgx, -pgz, gaussian_filter(dem.H, 1.2 / dem.m)) - DATUM
PAD, CELL = 460, 16; x0, x1, z0, z1 = C[:, 0].min() - PAD, C[:, 0].max() + PAD, -C[:, 1].max() - PAD, -C[:, 1].min() + PAD; x0, z0 = math.floor(x0), math.floor(z0)
tw, th = int((x1 - x0) / CELL) + 2, int((z1 - z0) / CELL) + 2; gx, gz = np.meshgrid(x0 + np.arange(tw) * CELL, z0 + np.arange(th) * CELL); broad = gaussian_filter(dem.H, 4.0 / dem.m); LANDH = dem.at(gx, -gz, broad) - DATUM
chm = np.load(f'{SRC}/chm.npz'); CA, cb = chm['A'], chm['b']; WC = 10; ww, wh = int((x1 - x0) / WC) + 1, int((z1 - z0) / WC) + 1
def canopy(e, nn): mx, my = to_merc(e, nn); c = (mx - cb[0]) / (cb[2] - cb[0]) * CA.shape[1] - .5; r = (cb[3] - my) / (cb[3] - cb[1]) * CA.shape[0] - .5; return map_coordinates(CA, [np.ravel(r), np.ravel(c)], order=0, cval=0).reshape(np.shape(c))
o = (np.arange(4) + .5) / 4 * WC; wx = x0 + np.arange(ww)[:, None] * WC + o; wz = z0 + np.arange(wh)[:, None] * WC + o
smp = np.stack([canopy(*np.meshgrid(wx[:, a], -wz[:, b])) for a in range(4) for b in range(4)]); tall = np.percentile(smp, 75, axis=0); fillr = (smp > 3).mean(0); WOOD = np.where((tall > 3.5) & (fillr > .3), np.clip(np.rint(median_filter(tall, 3) / 5), 1, 6), 0).astype(int)
ROW = np.where((WOOD == 0) & (fillr > .18) & (np.percentile(smp, 92, axis=0) > 3.5), np.clip(np.rint(np.percentile(smp, 92, axis=0) / 5), 1, 4), 0).astype(int)      # too thin for a wood: single trees
far = Dem(f'{SRC}/far.npz'); cx, cz = (C[:, 0].min() + C[:, 0].max()) / 2, -(C[:, 1].min() + C[:, 1].max()) / 2; AZ = 160; bands = [(1700, 2300), (2300, 3200), (3200, 4600), (4600, 6600), (6600, 9000), (9000, 26000)]; FAR = np.zeros((len(bands), AZ)); FARR = np.zeros((len(bands), AZ))
for q, (r0, r1) in enumerate(bands):
    rr = np.arange(r0, r1, 40 if q < 5 else 120)
    for k in range(AZ):
        a = k / AZ * 2 * np.pi; h = far.at(cx + np.sin(a) * rr, -(cz + np.cos(a) * rr)) - DATUM; h = h - rr ** 2 / (2 * 7.4e6); e = (h - 25) / rr; m = e.argmax(); FAR[q, k] = h[m]; FARR[q, k] = rr[m]          # what stands highest against the sky from the lap; the earth is round
FAR[:4] += 9   # woods and roofs on top
print('skyline', [(round(float(f.min())), round(float(f.max()))) for f in FAR])

# ───────────── 6. buildings and roads near enough to be seen
NAMED = {'ピットビル': 1, 'V2': 2, 'VIP': 3, 'センターハウス': 4, 'チームオフィス': 5, '西コントロールタワー': 6, 'レーシングシアター': 7}
gate = Polygon([(560, 330), (700, 230), (850, 120), (1130, 120), (1130, 700), (560, 640)])     # the amusement park
BL, NAMES = [], []
for (nm, h, cl), g in bld:
    g = poly(g); c = np.array(g.centroid.coords[0]) if not g.is_empty else None
    if c is None or g.geom_type != 'Polygon': continue
    d, i = fine.query(c); kind = NAMED.get(nm, 0) or (11 if cl == 'grandstand' else 0); lat = (c - C[i]) @ nor[i]; park = gate.contains(Point(c))
    if not kind and (d > (520 if park else 420 if g.area > 900 else 300) or g.area < (22 if d < 70 else 60) or d < 9): continue
    if not kind and park: kind = 20
    q = np.array(g.simplify(.9).exterior.coords)[:-1]; q = q if Polygon(q).exterior.is_ccw else q[::-1]; e = dem.at(q[:, 0], q[:, 1]) - DATUM
    BL.append([kind, int(round((h or 0) * 10)), int(round(np.percentile(e, 20) * 10))] + [int(round(v)) for p in q for v in (p[0] * 10, -p[1] * 10)]); NAMES.append((nm, kind, round(float(S[i] - START)), round(float(lat)), round(g.area)))
WIDTH = {'trunk': 9, 'primary': 8, 'secondary': 7.5, 'tertiary': 6.5, 'unclassified': 5.5, 'residential': 5.5, 'service': 4.5, 'track': 3}
RD = []
wallL, wallR = side['L']['wall'], side['R']['wall']
for (cl, nm, sf), g in seg:
    if cl not in WIDTH or g.geom_type != 'LineString' or g.length < 25: continue
    q = np.array([g.interpolate(v).coords[0] for v in np.arange(0, g.length, 5)] + [g.coords[-1]]); d, i = fine.query(q); lat = ((q - C[i]) * nor[i]).sum(1); wl_ = np.where(lat > 0, wallL[i], wallR[i]) + HW[i]; ok = ((np.abs(lat) > wl_ + WIDTH[cl] / 2 + .6) & (d < 760)) | ((d > 60) & (d < 760))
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
# the canopy model misses low and young woods: what is dark, dense green in July and no field belongs to them too, as high as the trees beside it
GROVE = (green['summer'] > .60) & (V['summer_B03'] < .064) & (V['summer_B04'] < .042); GROVE = binary_closing(binary_opening(GROVE | (WOOD > 0)) | (WOOD > 0)) & (green['summer'] > .5)
lab, cnt = label(GROVE); big = np.bincount(lab.ravel()) >= 9; big[0] = False; keep = np.zeros(cnt + 1, bool); keep[np.unique(lab[WOOD > 0])] = True; keep[0] = False
wk = gaussian_filter((WOOD > 0).astype(float), 3); hh = gaussian_filter(WOOD.astype(float), 3) / np.maximum(wk, 1e-6); add = (WOOD == 0) & big[lab] & keep[lab]; WOOD = np.where(add, np.clip(np.rint(np.where(wk > .02, hh, 2)), 2, 4), WOOD).astype(int); ROW[WOOD > 0] = 0; print('woods', int(add.sum()), 'cells more')
q = green['spring'][WOOD > 0]; SPRUCE = median_filter(((WOOD > 0) & (green['spring'] > np.percentile(q, 62))).astype(int), 3)       # cedar, cypress and evergreen oak: still dark green in March
veg = green['summer']; red = V['summer_B04'] / np.maximum(V['summer_B02'], 1e-3)
BARE = np.digitize(-veg, [-.42, -.29, -.17]); TAN = red > 1.25
COVER = np.where(BARE > 0, BARE * 2 - 1 + TAN, 0); COVER[WOOD > 0] = 0
qd, qi = fine.query(np.c_[gx.ravel(), -gz.ravel()]); ql = ((np.c_[gx.ravel(), -gz.ravel()] - C[qi]) * nor[qi]).sum(1); rim = (np.where(ql > 0, side['L']['wall'][qi], side['R']['wall'][qi]) + HW[qi] + 9 - qd).reshape(wh, ww)   # the lap itself is not landscape:
near = distance_transform_edt(rim > 0, return_distances=False, return_indices=True); COVER = COVER[near[0], near[1]]; print('evergreen', round(float(SPRUCE[WOOD > 0].mean()), 2), 'cover', np.bincount(COVER.ravel(), minlength=7))
flat = lambda g, tol: [int(round(v * 10)) for q in np.array(g.simplify(tol).exterior.coords)[:-1] for v in (q[0], -q[1])]
one = lambda g: poly(g).geom_type == 'Polygon'
LOTS = [flat(poly(g), 1.2) for (c,), g in inf if c == 'parking' and one(g) and poly(g).area > 60 and fine.query(np.array(g.centroid.coords[0]))[0] < 480]
POND = [flat(poly(g), 2) for (c,), g in wat if one(g) and poly(g).area > 700 and fine.query(np.array(g.centroid.coords[0]))[0] < 700]
print(len(LOTS), 'car parks', len(POND), 'ponds')

# ───────────── 7. start the lap at the start line and write
r = int(round(START / 4)); ro = lambda a: np.roll(a, -r, axis=0); at = lambda sv: round((sv - r * 4 * OFFICIAL / n / 4 * 1) % OFFICIAL, 1); at = lambda sv: round(float((sv - S[r]) % OFFICIAL), 1)
def runs(a):
    a = a.ravel(); o = []; k = 0
    while k < len(a):
        e = k
        while e < len(a) and a[e] == a[k]: e += 1
        o += [int(a[k]), e - k]; k = e
    return pack(o, False)
C2 = ro(C); f = {
    'n': n, 'length': OFFICIAL, 'x': pack(C2[:, 0] * 1000), 'z': pack(-C2[:, 1] * 1000), 'y': pack(ro(y) * 1000), 'hw': pack(ro(HW) * 100), 'cross': pack(ro(cross) * 2000),
    **{f'{k}{nm}': pack(ro(d[k]) * m) for nm, d in side.items() for k, m in (('wall', 10), ('apron', 10), ('run', 1), ('strip', 10))}, 'pitD': pack(ro(pitD) * 100), 'pitWall': pack(ro(dwall) * 100), 'loop': [0, 0],
    'exit': {'x': '', 'z': ''}, 'offs': EO.tolist(), 'tabL': pack(ro(tab['L']).T * 20), 'tabR': pack(ro(tab['R']).T * 20),
    # [below: metres from the start line, above, from, to]: the lap runs over itself on a bridge between `from` and `to`
    'over': [at(S[il]), at(S[iu]), at(DECKS[0]), at(DECKS[1])],
    'land': {'x0': x0, 'z0': z0, 'cell': CELL, 'w': tw, 'h': th, 'y': pack(LANDH * 8)}, 'patch': {'x0': px0, 'z0': pz0, 'cell': PC, 'w': PN, 'h': PN, 'y': pack(PATCH * 20)}, 'wood': {'x0': x0, 'z0': z0, 'cell': WC, 'w': ww, 'h': wh, 'rle': runs(WOOD + 8 * SPRUCE), 'cover': runs(COVER), 'rows': runs(ROW)}, 'lots': LOTS, 'ponds': POND,
    'far': {'n': AZ, 'cx': round(cx, 1), 'cz': round(cz, 1), 'h': pack(FAR), 'r': pack(FARR / 10)}, 'buildings': BL, 'roads': RD,
    'pit': {'s0': at(P0), 's1': at(P1), 's2': at(P2), 's3': at(P3), 'box0': at(PIT['b0']), 'box1': at(PIT['b1']), 'wall0': at(PIT['w0']), 'wall1': at(PIT['w1']), 'laneD': LANE, 'boxD': BOX, 'garageD': GARAGE, 'wallD': WALL},
}
print('timing line = game', at(0), 'over', f['over'], f['pit'])
head = '// Made by tools/suzuka/build.py from open survey data; do not edit. Sources and licences: tools/suzuka/README.md\n/* eslint-disable */\n'
open(OUT, 'w').write(head + 'export const SUZUKA_DATA = ' + json.dumps(f, separators=(',', ':'), ensure_ascii=False) + ' as const;\n')
import os; print('bytes', os.path.getsize(OUT), {k: len(v) if isinstance(v, str) else len(json.dumps(v)) for k, v in f.items() if len(json.dumps(v)) > 1500})
if len(sys.argv) > 3: import pickle; pickle.dump(dict(C=C, nor=nor, HW=HW, S=S, side=side, y=y, cross=cross, k4=k4, tab=tab, pitD=pitD, dwall=dwall, names=NAMES, WOOD=WOOD, ROW=ROW, COVER=COVER, SPRUCE=SPRUCE, x0=x0, z0=z0, LANDH=LANDH, good=good, start=START, X=X_), open(sys.argv[3], 'wb'))
