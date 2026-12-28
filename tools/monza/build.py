import sys, json, math, base64
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d as g1, percentile_filter
from scipy.spatial import cKDTree
SRC, OUT = sys.argv[1].rstrip('/'), sys.argv[2]
OFFICIAL = 5793.0

# ───────────── a flat map in metres round LON0, LAT0
LON0, LAT0, RM = 9.288, 45.622, 6378137.0
def merc(lon, lat): return np.radians(lon) * RM, np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) * RM
E0, N0 = merc(LON0, LAT0)
_f = 1 / 298.257223563; _e2 = _f * (2 - _f); _s = math.sin(math.radians(LAT0)); _W = math.sqrt(1 - _e2 * _s * _s)
KE = RM / _W * math.cos(math.radians(LAT0)) / RM; KN = RM * (1 - _e2) / _W ** 3 * math.cos(math.radians(LAT0)) / RM
def to_en(lon, lat): x, y = merc(np.asarray(lon), np.asarray(lat)); return (x - E0) * KE, (y - N0) * KN
def to_merc(e, n): return np.asarray(e) / KE + E0, np.asarray(n) / KN + N0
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
T = np.genfromtxt(f'{SRC}/Monza.csv', delimiter=',', comments='#')
geo = np.array(json.load(open(f'{SRC}/it-1922.geojson'))['features'][0]['geometry']['coordinates']); ge, gn = to_en(geo[:, 0], geo[:, 1])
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
# Register the qualifying trace to the survey. Use only its vertical channel for the road.
tel = json.load(open(f'{SRC}/11_tel.json'))['tel']
xy = np.c_[tel['x'], tel['y']] / 10
dist = np.array(tel['distance']) * OFFICIAL / tel['distance'][-1]
ij = np.round(dist / OFFICIAL * n).astype(int) % n
for _ in range(35):
    a, b = xy.mean(0), C[ij].mean(0)
    U, _, V = np.linalg.svd((xy-a).T @ (C[ij]-b))
    trace = (xy-a) @ U @ V + b
    err, ij = cKDTree(C).query(trace)
print('timing line',S[ij[0]],'median lateral error',np.median(err))
# 309 m between timing and grid. Smooth out decimetre quantisation and GPS spikes.
r = int(ij[0]) + round(309 / 4)
ro = lambda a: np.roll(a, -r, axis=0)
y = g1(np.interp(S, S[ij], np.array(tel['z']) / 10 - 187, period=OFFICIAL), 8, mode='wrap')
# Restore the margins of the narrow satellite trace, retaining the measured variation.
HW += 1.5
cross = np.zeros(n)
print('grid',S[r], 'height span',np.ptp(y),'width',2*HW.min(),2*HW.max())
# Hand-planned run-off and fences. Distances here use the csv origin.
side = {}
for name, spans in [('L', [(860,955,24),(1420,1610,13),(2180,2250,19),(2490,2650,29),(2850,2960,25),(4030,4110,19),(5100,5350,36)]),
                    ('R', [(950,1030,17),(2090,2170,25),(3930,4020,30),(4140,4250,23)])]:
    wall = np.full(n, 6.)
    run = np.ones(n)
    for a,b,w in spans:
        wall = np.maximum(wall, np.interp(S,[a-80,a,b,b+65],[6,w,w,6]))
        run[(S>a-30)&(S<b+35)] = 2
    for a,b in [(908,980),(2120,2225),(3920,4180)]:
        run[(S>a)&(S<b)] = 2
    side[name] = dict(wall=wall, run=run, apron=np.where(run==2,1.6,.7))
LANE, BOX, GARAGE, WALL = 14.2, 19.6, 24.6, 10.6
u = (S-S[r]+2800)%OFFICIAL-2800
# Complete the move off the track before the divider starts. Keep the
# fast lane straight beyond the end of the wall before merging back.
entry, limit, release, exit_s = -560, -400, 170, 420
wall0, wall1 = -410, 200
def blend(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)
weight = blend((u-entry)/140) * blend((exit_s-u)/200)
lane = (1-weight) * (HW-1.6) + weight * LANE
pitD = np.where((u >= entry-4) & (u <= exit_s+4), lane, 0)
dwall = np.where((u >= wall0) & (u <= wall1), WALL, 0)
assert np.all(pitD[dwall > 0] >= WALL + 3.4)
right = side['R']
right['wall'] = np.interp(u, [entry-70,wall0,wall1,exit_s+20], [6,19,19,6])
# Same paved width for the shader and wheel surface queries, including the boxes.
paved = np.interp(u, [wall0-50,wall0,wall1,wall1+50], [0,GARAGE,GARAGE,0])
shoulder = np.interp(u, [entry-45,entry-15,entry+15,entry+45], [0,2.6,2.6,0])
right['apron'] = np.maximum.reduce([right['apron'], shoulder, np.maximum(paved, pitD+4.2)-HW])
EO = np.array([2.5,6,10,15,21,28,38])
tab = {k:np.zeros((n,len(EO))) for k in side}
# Flat park with clearings and avenues of mature hardwoods in the Valfagne canopy grid.
x0,z0,WC,CELL = -950,-1400,5,10
ww,wh = 400,560
tw,th = ww//2,wh//2
gx,gz = np.meshgrid(x0+np.arange(ww)*WC,z0+np.arange(wh)*WC)
d,i = cKDTree(C).query(np.c_[gx.ravel(),-gz.ravel()])
d,i = d.reshape(gx.shape),i.reshape(gx.shape)
LANDH = g1(g1(y[i],5,axis=0),5,axis=1)[::2,::2]
clear = (gx < -340)&(gz > -230)&(gz < 945)
grove = np.sin(gx/43)+np.cos(gz/37)+np.sin((gx+gz)/24)
trees = (d<240)&(d>17)&(~clear)&((grove>-.95)|(d<46))
WOOD = np.where(trees, np.where(grove>.6,5,4),0)
COVER = np.where(clear & (gx>-480)&(gz>0)&(gz<710),5,0)
AZ = 64
FAR = np.zeros((2,AZ))
FARR = np.repeat([2400,4100],AZ)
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
    'exit': {'x': '', 'z': ''}, 'offs': EO.tolist(), 'tabL': pack(ro(tab['L']).T * 20), 'tabR': pack(ro(tab['R']).T * 20),
    'land': {'x0': x0, 'z0': z0, 'cell': CELL, 'w': tw, 'h': th, 'y': pack(LANDH * 8)}, 'wood': {'x0': x0, 'z0': z0, 'cell': WC, 'w': ww, 'h': wh, 'rle': runs(WOOD), 'cover': runs(COVER)}, 'lots': [],
    'far': {'n': AZ, 'cx': 0, 'cz': 0, 'h': pack(FAR), 'r': pack(FARR / 10)}, 'buildings': [], 'roads': [],
    'pit': dict(s0=OFFICIAL+entry,s1=OFFICIAL+limit,s2=release,s3=exit_s,box0=5510,box1=110,wall0=OFFICIAL+wall0,wall1=wall1,laneD=LANE,boxD=BOX,garageD=GARAGE,wallD=WALL)
}
head = '// Made by tools/monza/build.py from open survey data; do not edit. Sources and licences: tools/monza/README.md\n/* eslint-disable */\n'
open(OUT, 'w').write(head + 'export const MONZA_DATA = ' + json.dumps(f, separators=(',', ':')) + ' as const;\n')
import os; print('bytes', os.path.getsize(OUT), {k: len(v) if isinstance(v, str) else len(json.dumps(v)) for k, v in f.items() if len(json.dumps(v)) > 1500})
